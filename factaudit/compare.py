"""Everything after extraction is plain code: no model is called here.

    python -m factaudit.compare --case case --extraction runs/gemini/extraction.json --out runs/gemini/report

Produces report.json (conflicts, timeline, gaps, questions, summary) + timeline.md + questions.md.
"""
import argparse, datetime as dt, json, os, re
from collections import Counter, defaultdict
from .common import (parse_date, compare_dates, name_relation, name_tokens, norm_text, norm_address, address_same,
                     is_transposition, edit_distance, strip_accents, D)

LOW_CONF = 0.6
TODAY = dt.date(2026, 11, 30)
LIST_DOCS = {"i130", "i485", "i864", "i765", "n400", "declaration"}
SCALAR = ["date_of_birth", "place_of_birth", "mother_name", "passport_number", "marriage_date", "entry_date", "full_name"]
DATE_ATTRS = {"date_of_birth", "marriage_date", "entry_date"}
SEVERITY = {"date_of_birth": "high", "marriage_date": "high", "entry_date": "high", "passport_number": "high", "child": "high",
            "employment": "medium", "residence": "medium", "place_of_birth": "medium", "full_name": "medium", "mother_name": "medium"}
LABEL = {"date_of_birth": "Date of birth", "marriage_date": "Marriage date", "entry_date": "Entry into the U.S.", "passport_number": "Passport number",
         "place_of_birth": "Place of birth", "mother_name": "Mother's name", "full_name": "Name", "child": "Children listed",
         "employment": "Employment dates", "residence": "Address / residence"}

FILENAME_TYPES = [("i-130", "i130"), ("i130", "i130"), ("i-485", "i485"), ("i485", "i485"), ("i-864", "i864"), ("declaration", "declaration"),
                  ("lease", "lease"), ("utility", "utility_bill"), ("i-94", "i94"), ("passport", "passport"), ("birth", "birth_certificate")]

def doc_type_of(file, model_types):
    c = Counter(t for t in model_types if t and t != "other")
    if c:
        t = c.most_common(1)[0][0]
        for k, v in FILENAME_TYPES:   # filename beats a model guess for the form types we rely on
            if k in file.lower() and v in LIST_DOCS:
                return v
        return t
    for k, v in FILENAME_TYPES:
        if k in file.lower():
            return v
    return "other"

# ---------------- ledger ----------------
def build_ledger(extraction, manifest):
    docs = {d["id"]: d for d in manifest}
    facts, unreadable = [], []
    for pid, pg in extraction["pages"].items():
        did = pid.split("_p")[0]
        d = docs.get(did, {"file": did, "lang": "en"})
        if not pg.get("legible", True):
            unreadable.append(pid)
        for f in pg["facts"]:
            facts.append(dict(f, page=pid, doc=did, file=d["file"], lang=pg.get("language") or d.get("lang", "en")))
    types = defaultdict(list)
    for pid, pg in extraction["pages"].items():
        types[pid.split("_p")[0]].append(pg.get("doc_type"))
    dtype = {did: doc_type_of(docs.get(did, {"file": did})["file"], types[did]) for did in types}
    for f in facts:
        f["doc_type"] = dtype.get(f["doc"], "other")
    return facts, dtype, unreadable

JOINT = re.compile(r"\s(?:and|&|y)\s", re.I)

def cluster_people(facts):
    """Group the printed names into people (accents, case, initials, missing middle names tolerated; spelling variants kept together).
    Order-independent: names are linked when they are the same/variant of each other and the clusters are the connected components.
    A joint subject naming two people ("Daniel J. Whitmore and Elena Vargas") must never link them, so it is kept out of the
    clustering and mapped to the person named first."""
    # subjects AND printed full names: a model may use a row label ("Sponsor") as the subject, so the printed name must cluster too
    allnames = {f["subject"] for f in facts if f["subject"]} | {f["value"] for f in facts if f["attribute"] == "full_name" and f["value"]}
    joint = sorted(n for n in allnames if JOINT.search(n))
    names = sorted((n for n in allnames if not JOINT.search(n)), key=lambda n: (-len(name_tokens(n)), n))
    parent = list(range(len(names)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            if name_relation(names[i], names[j]) in ("same", "variant"):
                parent[find(j)] = find(i)
    groups = {}
    for i, n in enumerate(names):
        groups.setdefault(find(i), []).append(n)
    clusters = [groups[k] for k in sorted(groups, key=lambda k: min(i for i in range(len(names)) if find(i) == k))]
    idx = {n: i for i, c in enumerate(clusters) for n in c}
    for jn in joint:   # attribute a joint subject to the first person it names (never merges anyone)
        for part in JOINT.split(jn):
            hit = next((i for i, c in enumerate(clusters) if any(name_relation(part, m) in ("same", "variant") for m in c)), None)
            if hit is not None:
                idx[jn] = hit; break
    return clusters, idx

# ---------------- value comparison ----------------
def place_key(s):
    t = norm_text(s).split(",")[0] if "," in str(s) else norm_text(s)
    t = re.sub(r"\b(jal|jalisco|mexico|mx)\b", "", norm_text(str(s).split(",")[0]))
    return re.sub(r"\s+", " ", t).strip()

def pass_key(s):
    return re.sub(r"[^A-Z0-9]", "", strip_accents(str(s)).upper())

def relate(attr, a, b):
    """Return (relation, kind). relation: 'same' | 'diff'."""
    if attr in DATE_ATTRS or attr == "date_of_birth":
        da, db = parse_date(a["value"], a["lang"]), parse_date(b["value"], b["lang"])
        if da and db:
            r = compare_dates(da, db)
            return ("same", "") if r in ("same", "compatible") else ("diff", "day_month_swap" if r == "swap" else "different_date")
        return ("same", "") if norm_text(a["value"]) == norm_text(b["value"]) else ("diff", "unreadable_date")
    if attr == "place_of_birth":
        pa, pb = place_key(a["value"]), place_key(b["value"])
        return ("same", "") if (pa == pb or pa in pb or pb in pa) else ("diff", "different_place")
    if attr in ("full_name", "mother_name"):
        r = name_relation(a["value"], b["value"])
        return ("same", "") if r == "same" else ("diff", "spelling_variant" if r == "variant" else "different_name")
    if attr == "passport_number":
        pa, pb = pass_key(a["value"]), pass_key(b["value"])
        if pa == pb:
            return "same", ""
        if is_transposition(pa, pb):
            return "diff", "transposed_digits"
        return "diff", "different_number" if edit_distance(pa, pb) > 2 else "digit_differs"
    return ("same", "") if norm_text(a["value"]) == norm_text(b["value"]) else ("diff", "different")

def classes_for(attr, fs):
    """Split facts into agreement classes. Unambiguous facts first so they anchor each class."""
    fs = sorted(fs, key=lambda f: (bool((parse_date(f["value"], f["lang"]) or D()).alt) if attr in DATE_ATTRS else False, -f["confidence"]))
    classes = []
    for f in fs:
        for c in classes:
            rels = [relate(attr, f, m)[0] for m in c]
            # join only if it agrees with someone AND contradicts no one: a vague date ("October 2016") is "compatible"
            # with two different exact dates and must not bridge them into one class (tuned on case 2, K3)
            if "same" in rels and "diff" not in rels:
                c.append(f); break
        else:
            classes.append([f])
    return classes

def fmt_value(f):
    v = f["value"]
    s_, e_ = f.get("start"), f.get("end")
    if s_ and e_:
        return f"{v} ({s_} to {e_})"
    if s_:
        return f"{v} (from {s_})"
    if e_:
        return f"{v} (until {e_})"
    return v

def cites(fs):
    out = defaultdict(set)
    for f in fs:
        out[f["file"]].add(int(f["page"].split("_p")[1]))
    return [f"{fn} p.{','.join(map(str, sorted(pg)))}" for fn, pg in sorted(out.items())]

def mk_conflict(attr, kind, classes, extra=None):
    pages = sorted({f["page"] for c in classes for f in c})
    low = any(all(f["confidence"] < LOW_CONF for f in c) for c in classes)
    c = dict(category=attr, kind=kind, severity=SEVERITY.get(attr, "medium"), status="needs_look" if low else "conflict",
             classes=[dict(value=fmt_value(cl[0]), pages=sorted({f["page"] for f in cl}), cites=cites(cl),
                           quote=cl[0]["quote"], min_confidence=min(f["confidence"] for f in cl)) for cl in classes],
             pages=pages)
    if extra:
        c.update(extra)
    return c

# ---------------- conflict rules ----------------
def date_range(s, lang, is_end=False):
    d = parse_date(s, lang)
    if not d or d.raw == "present":
        return d
    return d

def to_date(t):
    return dt.date(*t)

def find_conflicts(facts, dtype):
    clusters, idx = cluster_people(facts)
    conflicts = []
    # ---- scalar attributes, per person
    for attr in SCALAR:
        by_person = defaultdict(list)
        for f in facts:
            if f["attribute"] == attr and f["value"]:
                key = idx.get(f["subject"], -1) if attr != "full_name" else idx.get(f["value"], idx.get(f["subject"], -1))
                if attr == "marriage_date":
                    key = -2     # a marriage belongs to the couple; the model may name either spouse as subject
                by_person[key].append(f)
        for pk, fs in by_person.items():
            cls = classes_for(attr, fs)
            if len(cls) > 1:
                # pair each later class with the biggest class so the kind is meaningful
                main = max(cls, key=len)
                for c in cls:
                    if c is main:
                        continue
                    _, kind = relate(attr, c[0], main[0])
                    conflicts.append(mk_conflict(attr, kind, [main, c], dict(person=clusters[pk][0] if pk >= 0 else ("the couple" if pk == -2 else "?"))))

    # ---- residence
    res = []
    for f in facts:
        if f["attribute"] != "residence" or not f["value"]:
            continue
        s = parse_date(f["start"], f["lang"]) if f.get("start") else None
        e = parse_date(f["end"], f["lang"]) if f.get("end") else None
        res.append(dict(f=f, s=s, e=e))
    def span(r):
        if not r["s"] or r["s"].raw == "present":
            return None
        lo = to_date(r["s"].lo())
        if r["e"] is None:
            return lo, lo, True      # a point in time (e.g. a bill showing service start)
        hi = TODAY if r["e"].raw == "present" else to_date(r["e"].hi())
        return lo, hi, False
    for i in range(len(res)):
        for j in range(i + 1, len(res)):
            a, b = res[i], res[j]
            if address_same(a["f"]["value"], b["f"]["value"]):
                continue
            sa, sb = span(a), span(b)
            if not sa or not sb:
                continue
            lo, hi = max(sa[0], sb[0]), min(sa[1], sb[1])
            ov = (hi - lo).days
            if (sa[2] or sb[2]) and ov >= 0 or ov > 31:
                cl = [[a["f"]], [b["f"]]]
                conflicts.append(mk_conflict("residence", "overlapping_addresses", cl))
    by_addr = []
    for r in res:
        for g in by_addr:
            if address_same(g[0]["f"]["value"], r["f"]["value"]):
                g.append(r); break
        else:
            by_addr.append([r])
    for g in by_addr:
        for field in ("s", "e"):
            vs = [r for r in g if r[field] is not None and r[field].raw != "present"]
            cls = []
            for r in sorted(vs, key=lambda r: r[field].prec != "day"):
                for c in cls:
                    if any(compare_dates(r[field], m[field]) in ("same", "compatible") for m in c):
                        c.append(r); break
                else:
                    cls.append([r])
            if len(cls) > 1:
                conflicts.append(mk_conflict("residence", "start_date_differs" if field == "s" else "end_date_differs",
                                             [[r["f"] for r in c] for c in cls]))

    # ---- employment
    emp = [f for f in facts if f["attribute"] == "employment" and f["value"]]
    groups = []
    for f in emp:
        for g in groups:
            if norm_text(g[0]["value"]) == norm_text(f["value"]) or address_same(g[0]["value"], f["value"]):
                g.append(f); break
        else:
            groups.append([f])
    for g in groups:
        for field in ("start", "end"):
            vs = [(f, parse_date(f.get(field), f["lang"])) for f in g if f.get(field)]
            vs = [(f, d) for f, d in vs if d]
            cls = []
            for f, d in sorted(vs, key=lambda x: x[1].prec != "day"):
                for c in cls:
                    if any(compare_dates(d, m[1]) in ("same", "compatible") for m in c):
                        c.append((f, d)); break
                else:
                    cls.append([(f, d)])
            if len(cls) > 1:
                conflicts.append(mk_conflict("employment", f"{field}_date_differs", [[f for f, _ in c] for c in cls]))

    # ---- children omitted from a form that lists children
    child_facts = [f for f in facts if f["attribute"] == "child" and f["value"]]
    # a child's birth certificate names the mother: derive "child of X" when X is a parent on a form that lists children
    parents = [f["subject"] for f in child_facts if f["subject"]]
    for f in facts:
        if (f["attribute"] == "mother_name" and f["doc_type"] == "birth_certificate" and f["value"] and f["subject"]
                and any(name_relation(f["value"], p) in ("same", "variant") for p in parents)):
            child_facts.append(dict(f, attribute="child", subject=f["value"], value=f["subject"], derived=True))
    ch_clusters = []
    for f in sorted(child_facts, key=lambda f: -len(name_tokens(f["value"]))):
        for c in ch_clusters:
            if any(name_relation(f["value"], m["value"]) in ("same", "variant") for m in c):
                c.append(f); break
        else:
            ch_clusters.append([f])
    docs_with_children = defaultdict(list)
    for f in child_facts:
        if f["doc_type"] in LIST_DOCS:
            docs_with_children[f["doc"]].append(f)
    # the model sometimes returns a listed child only as full_name / date_of_birth (e.g. "Household member 2: ...").
    # If that name is a child already known from child facts, count it as listed on that form (never creates a new child).
    for f in facts:
        if f["doc_type"] in LIST_DOCS and f["attribute"] in ("date_of_birth", "full_name"):
            nm = f["subject"] if f["attribute"] == "date_of_birth" else f["value"]
            if not nm:
                continue
            for c in ch_clusters:
                if any(name_relation(nm, m["value"]) in ("same", "variant") for m in c):
                    docs_with_children[f["doc"]].append(dict(f, attribute="child", value=nm)); break
    for did, fs in docs_with_children.items():
        for c in ch_clusters:
            if not any(name_relation(f["value"], c[0]["value"]) in ("same", "variant") for f in fs):
                conflicts.append(mk_conflict("child", "child_missing", [c, fs], dict(missing=c[0]["value"])))
    # dedupe: same category and shared page -> merge
    merged = []
    for c in conflicts:
        for m in merged:
            # never merge conflicts of different people (a form that names both spouses carries both of their dates of birth)
            if m["category"] == c["category"] and m.get("person") == c.get("person") and set(m["pages"]) & set(c["pages"]):
                m["pages"] = sorted(set(m["pages"]) | set(c["pages"]))
                m["classes"] += [k for k in c["classes"] if k not in m["classes"]]
                m["kind"] = m["kind"] if c["kind"] in m["kind"] else m["kind"] + "+" + c["kind"]
                if m["status"] == "needs_look" and c["status"] == "conflict":
                    m["status"] = "conflict"
                break
        else:
            merged.append(c)
    order = {"high": 0, "medium": 1, "low": 2}
    merged.sort(key=lambda c: (c["status"] != "conflict", order[c["severity"]], c["category"]))
    for i, c in enumerate(merged, 1):
        c["id"] = f"K{i}"
    return merged, clusters

# ---------------- timeline + gaps ----------------
def build_timeline(facts, conflicts, clusters):
    cpairs = set()
    for c in conflicts:
        for p in c["pages"]:
            cpairs.add((p, c["category"], c.get("person")))
    ATTR_CAT = {"date_of_birth": "date_of_birth", "marriage_date": "marriage_date", "entry_date": "entry_date",
                "residence_start": "residence", "residence_end": "residence", "employment_start": "employment", "employment_end": "employment"}
    raw = []
    def add(label, d, who, f, kind):
        if not d or d.raw == "present":
            return
        cat = ATTR_CAT[kind]
        disputed = (f["page"], cat, who) in cpairs or (f["page"], cat, None) in cpairs
        raw.append(dict(d=d, kind=kind, label=label, who=who, page=f["page"], disputed=disputed))
    idx = cluster_people(facts)[1]
    for f in facts:
        who = clusters[idx[f["subject"]]][0] if f["subject"] in idx else f["subject"]
        a = f["attribute"]
        if a == "marriage_date":
            who = "the couple"
        if a in DATE_ATTRS:
            add({"date_of_birth": "Born", "marriage_date": "Marriage", "entry_date": "Entered the U.S."}[a], parse_date(f["value"], f["lang"]), who, f, a)
        elif a == "residence":
            addr = f["value"]
            add("Moved to " + addr, parse_date(f.get("start"), f["lang"]), who, f, "residence_start")
            add("Left " + addr, parse_date(f.get("end"), f["lang"]), who, f, "residence_end")
        elif a == "employment":
            add("Started at " + f["value"], parse_date(f.get("start"), f["lang"]), who, f, "employment_start")
            add("Ended at " + f["value"], parse_date(f.get("end"), f["lang"]), who, f, "employment_end")
    merged = []
    for r in sorted(raw, key=lambda r: (r["d"].prec != "day", bool(r["d"].alt))):   # precise dates first
        for m in merged:
            if m["kind"] != r["kind"] or m["who"] != r["who"]:
                continue
            if r["kind"] in DATE_ATTRS:
                same_thing = True
            elif r["kind"].startswith("residence"):
                same_thing = address_same(m["label"].split(" ", 2)[-1], r["label"].split(" ", 2)[-1])
            else:
                same_thing = norm_text(m["label"]) == norm_text(r["label"])
            if same_thing and compare_dates(m["d"], r["d"]) in ("same", "compatible"):
                m["pages"].add(r["page"]); m["disputed"] |= r["disputed"]; break
        else:
            merged.append(dict(r, pages={r["page"]}))
    ev = {i: dict(date=m["d"].iso(), kind=m["kind"], label=m["label"], who=m["who"], pages=m["pages"], disputed=m["disputed"]) for i, m in enumerate(merged)}
    events = sorted((dict(e, pages=sorted(e["pages"])) for e in ev.values()), key=lambda e: e["date"])
    # gaps in documented addresses (only stays with a start and an end/present)
    spans = []
    for f in facts:
        if f["attribute"] == "residence" and f.get("start") and f.get("end"):
            s, e = parse_date(f["start"], f["lang"]), parse_date(f["end"], f["lang"])
            if s and e and s.raw != "present":
                spans.append((to_date(s.lo()), TODAY if e.raw == "present" else to_date(e.hi()), f["page"]))
    spans.sort()
    gaps, cur_end, cur_pg = [], None, None
    for s, e, pg in spans:
        if cur_end and (s - cur_end).days > 30:
            gaps.append(dict(category="residence", start=str(cur_end + dt.timedelta(days=1)), end=str(s - dt.timedelta(days=1)),
                             days=(s - cur_end).days - 1, pages=[cur_pg, pg]))
        if cur_end is None or e > cur_end:
            cur_end, cur_pg = e, pg
    return events, gaps

# ---------------- questions (templates; no model) ----------------
def cite(c, i):
    return "; ".join(c["classes"][i]["cites"][:3])

def question_for(c):
    a, b = c["classes"][0], c["classes"][1]
    va, vb, ca, cb = a["value"], b["value"], cite(c, 0), cite(c, 1)
    cat, kind = c["category"], c["kind"]
    if cat == "child" or kind == "child_missing":
        return f"One document leaves out {c.get('missing', 'a child')}, but others list them. Is the omission an error, and should the form be corrected before filing? ({cb} vs {ca})"
    if "day_month_swap" in kind:
        return f"The {LABEL[cat].lower()} appears as {vb} in {cb}, which can be read with day and month swapped relative to {va} in {ca}. Which date is correct, and what does the original record show?"
    if cat == "passport_number":
        return f"Two passport numbers appear: {va} ({ca}) and {vb} ({cb}). Can you send a clear copy of the passport photo page so we can confirm the correct number?"
    if cat == "residence":
        return f"The address history does not line up: {va} ({ca}) and {vb} ({cb}). Where did you live during that period, and what documents can show it?"
    if cat == "employment":
        return f"Your employment dates differ: {va} ({ca}) and {vb} ({cb}). What was your actual last day of work, and is there a final pay stub or termination letter?"
    if cat == "full_name":
        return f"Your name is spelled two ways: {va} ({ca}) and {vb} ({cb}). Which matches your passport exactly?"
    return f"{LABEL.get(cat, cat)} differs between documents: {va} ({ca}) vs {vb} ({cb}). Which is correct, and can you provide a document that shows it?"

def gap_question(g):
    return f"We have no address on record from {g['start']} to {g['end']} ({g['days']} days). Where did you live then, and do you have a lease, bill or letter for that period?"

# ---------------- role labels ----------------
# A model sometimes uses a row label ("Petitioner", "Household member 2") as a subject. Those facts still take part in the comparison,
# but a label is not a person, so a cluster made only of labels is neither listed nor counted as a person.
ROLE_LABEL = re.compile(r"^(the )?(petitioner|beneficiary|sponsor|joint sponsor|applicant|principal( applicant)?|derivative( beneficiary)?|spouse|husband|wife|"
                        r"child|son|daughter|mother|father|parent|self|dependent|household member|taxpayer|primary taxpayer|filer|declarant|affiant|employee|"
                        r"peticionario|beneficiario|solicitante|patrocinador|esposo|esposa|conyuge|hijo|hija|madre|padre)( \d+)?$")

# ...and a form heading or document title used as a subject ("Form I-130, Part 4: Children", "Residential Lease Agreement", "Premises")
NOT_A_NAME = re.compile(r"\b(form|part \d|section|agreement|certificate|lease|premises|statement|declaration|affidavit|history|children of|marriage)\b")

def is_role_label(name):
    t = norm_text(name)
    return bool(ROLE_LABEL.match(re.sub(r" name$", "", t)) or NOT_A_NAME.search(t))

def real_people(clusters):
    return [c for c in clusters if not all(is_role_label(n) for n in c)]

# ---------------- main ----------------
def analyze(extraction, manifest):
    facts, dtype, unreadable = build_ledger(extraction, manifest)
    conflicts, clusters = find_conflicts(facts, dtype)
    events, gaps = build_timeline(facts, conflicts, clusters)
    for c in conflicts:
        c["question"] = question_for(c)
    for g in gaps:
        g["question"] = gap_question(g)
    people = real_people(clusters)
    summary = dict(files=len(manifest), pages=len(extraction["pages"]), facts=len(facts), people=len(people), unreadable_pages=len(unreadable),
                   conflicts=sum(c["status"] == "conflict" for c in conflicts), needs_look=sum(c["status"] == "needs_look" for c in conflicts),
                   high=sum(c["severity"] == "high" and c["status"] == "conflict" for c in conflicts), gaps=len(gaps), timeline_events=len(events))
    return dict(summary=summary, conflicts=conflicts, gaps=gaps, timeline=events, people=people)

def write_reports(rep, out):
    os.makedirs(out, exist_ok=True)
    json.dump(rep, open(os.path.join(out, "report.json"), "w"), indent=1, ensure_ascii=False)
    with open(os.path.join(out, "timeline.md"), "w") as f:
        f.write("# Master timeline\n\n")
        for e in rep["timeline"]:
            f.write(f"- {e['date']}  {e['label']} ({e['who']})  [{', '.join(e['pages'])}]{'  ⚠ disputed' if e['disputed'] else ''}\n")
        for g in rep["gaps"]:
            f.write(f"- ⚠ GAP {g['start']} to {g['end']} ({g['days']} days): no documented address\n")
    with open(os.path.join(out, "questions.md"), "w") as f:
        f.write("# Questions for the client\n\n")
        for c in rep["conflicts"]:
            f.write(f"{c['id']}. [{c['severity']}{'/unverified' if c['status'] == 'needs_look' else ''}] {c['question']}\n\n")
        for g in rep["gaps"]:
            f.write(f"- {g['question']}\n\n")
    s = rep["summary"]
    with open(os.path.join(out, "summary.txt"), "w") as f:
        f.write(f"{s['files']} files, {s['pages']} pages, {s['facts']} facts read, {s['people']} people.\n"
                f"{s['conflicts']} conflicts ({s['high']} high), {s['needs_look']} low-confidence readings to eyeball, {s['gaps']} timeline gaps.\n")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default="case")
    ap.add_argument("--extraction", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    rep = analyze(json.load(open(a.extraction)), json.load(open(os.path.join(a.case, "manifest.json"))))
    write_reports(rep, a.out)
    print(open(os.path.join(a.out, "summary.txt")).read())

if __name__ == "__main__":
    main()
