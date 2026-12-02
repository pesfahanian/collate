"""Scorer: compares a run against the answer key.

    python -m factaudit.score --case case --run runs/gemini            (reads extraction.json, runs the comparator, prints the scorecard)

Pass bar (from our agreement): conflict recall >= 90% on planted conflicts, < 1 false conflict per 20 pages.
"""
import argparse, json, os
from collections import defaultdict
from .common import parse_date, compare_dates, name_relation, norm_text, address_same, strip_accents, jaro_winkler
from . import compare

def fact_match(tf, ef, lang):
    """Does extracted fact ef correspond to ground-truth fact tf?"""
    if tf["attribute"] != ef["attribute"]:
        return False
    a = tf["attribute"]
    tv, ev = tf["value"], ef["value"]
    if a in compare.DATE_ATTRS:
        da, db = parse_date(tv, lang), parse_date(ev, lang)
        if da and db:
            return da.iso() == db.iso() or compare_dates(da, db) == "same" and da.prec == db.prec
        return norm_text(tv) == norm_text(ev)
    if a in ("full_name", "mother_name", "child"):
        return name_relation(tv, ev) == "same" or norm_text(tv) == norm_text(ev)
    if a in ("residence",):
        return address_same(tv, ev)
    if a == "employment":
        return norm_text(tv) == norm_text(ev) or jaro_winkler(norm_text(tv), norm_text(ev)) > 0.92
    if a == "passport_number":
        return compare.pass_key(tv) == compare.pass_key(ev)
    if a == "place_of_birth":
        return compare.place_key(tv) == compare.place_key(ev)
    return norm_text(tv) == norm_text(ev)

def date_field_match(t, e, lang):
    if t is None and e is None:
        return True
    if t is None or e is None:
        return False
    da, db = parse_date(t, lang), parse_date(e, lang)
    if da and db:
        return da.iso() == db.iso() or (da.raw == "present" and db.raw == "present")
    return norm_text(t) == norm_text(e)

def quote_ok(q, page_lines):
    if not q:
        return False
    nq = norm_text(q)
    return any(nq in norm_text(l) or norm_text(l) in nq and len(norm_text(l)) > 8 or jaro_winkler(nq, norm_text(l)) > 0.93 for l in page_lines)

def score(case_dir, extraction):
    truth = json.load(open(os.path.join(case_dir, "truth.json")))
    manifest = json.load(open(os.path.join(case_dir, "manifest.json")))
    out = {}
    # ---- extraction level
    by = defaultdict(lambda: [0, 0])      # key -> [found, total]
    tot_t = found_t = halluc = ext_total = quote_bad = 0
    date_field_bad = 0
    for pid, tp in truth["pages"].items():
        ep = extraction["pages"].get(pid, dict(facts=[], doc_type="other"))
        used = set()
        for tf in tp["facts"]:
            tot_t += 1
            hit = None
            for i, ef in enumerate(ep["facts"]):
                if i not in used and fact_match(tf, ef, tp["lang"]):
                    hit = (i, ef); break
            ok = hit is not None
            if ok:
                used.add(hit[0]); found_t += 1
                if tf["attribute"] in ("residence", "employment") and not (
                        date_field_match(tf.get("start"), hit[1].get("start"), tp["lang"]) and date_field_match(tf.get("end"), hit[1].get("end"), tp["lang"])):
                    date_field_bad += 1
            for key in (f"tier={tp['tier']}", f"lang={tp['lang']}", f"attr={tf['attribute']}"):
                by[key][1] += 1; by[key][0] += ok
        for i, ef in enumerate(ep["facts"]):
            ext_total += 1
            if i not in used:
                # unmatched: is it at least something that is really printed on the page?
                txt = " ".join(tp["text"])
                if norm_text(ef["value"]) not in norm_text(txt):
                    halluc += 1
            if not quote_ok(ef.get("quote", ""), tp["text"]):
                quote_bad += 1
    out["extraction"] = dict(recall=found_t / tot_t, found=found_t, total=tot_t, extracted=ext_total, values_not_on_page=halluc,
                             quotes_not_found=quote_bad, residence_employment_dates_wrong=date_field_bad,
                             by_group={k: round(v[0] / v[1], 3) for k, v in sorted(by.items())})
    out["extraction"]["unparseable_pages"] = sum(1 for p in extraction["pages"].values() if p.get("parse_failed"))
    # ---- conflicts
    rep = compare.analyze(extraction, manifest)
    detected = rep["conflicts"]
    matched_truth, matched_det = {}, set()
    for tc in truth["conflicts"]:
        for i, dc in enumerate(detected):
            if dc["category"] != tc["category"]:
                continue
            pg = set(dc["pages"])
            if pg & set(tc["side_a"]) and pg & set(tc["side_b"]):
                matched_truth.setdefault(tc["id"], []).append(dc["id"]); matched_det.add(i)
    sure = [d for d in detected if d["status"] == "conflict"]
    false = [d for i, d in enumerate(detected) if i not in matched_det]
    false_sure = [d for d in false if d["status"] == "conflict"]
    npages = len(truth["pages"])
    out["conflicts"] = dict(planted=len(truth["conflicts"]), found=len(matched_truth), recall=len(matched_truth) / len(truth["conflicts"]),
                            missed=[t["id"] + " " + t["desc"] for t in truth["conflicts"] if t["id"] not in matched_truth],
                            detected=len(detected), false_total=len(false), false_confident=len(false_sure),
                            false_per_20_pages=round(len(false_sure) * 20 / npages, 2),
                            false_details=[f"{d['id']} {d['category']}/{d['kind']}: " + " vs ".join(c['value'] for c in d['classes'][:2]) + f"  [{d['status']}]" for d in false])
    # ---- gaps
    tg = truth["gaps"]
    gf = 0
    for g in tg:
        if any(x["category"] == g["category"] and x["start"] <= g["end"] and x["end"] >= g["start"] for x in rep["gaps"]):
            gf += 1
    out["gaps"] = dict(planted=len(tg), found=gf, detected=len(rep["gaps"]))
    # ---- report quality: no person cluster may mix different real people (a clean score can hide this)
    tfacts = [dict(attribute=f["attribute"], subject=f["subject"], value=f["value"]) for tp in truth["pages"].values() for f in tp["facts"]]
    tclusters, _ = compare.cluster_people(tfacts)
    def truth_person(name):
        hits = {i for i, c in enumerate(tclusters) if any(compare.name_relation(name, m) in ("same", "variant") for m in c)}
        return hits
    merged = []
    for c in rep["people"]:
        owners = set()
        for n in c:
            owners |= truth_person(n)
        if len(owners) > 1:
            merged.append(c[:4])
    out["people"] = dict(clusters=len(rep["people"]), truth_people=len(tclusters), merged_clusters=len(merged), merged_examples=merged[:3])
    out["pass"] = dict(conflict_recall_ge_90=out["conflicts"]["recall"] >= 0.9, false_lt_1_per_20_pages=out["conflicts"]["false_per_20_pages"] < 1.0)
    out["run"] = dict(model=extraction.get("model"), prompt=extraction.get("prompt_version"), pages_per_call=extraction.get("pages_per_call"),
                      tokens=extraction.get("usage"), median_latency_s=round(extraction.get("median_latency_s", 0), 1), partial=extraction.get("partial"), verify=extraction.get("verify"), ocr=extraction.get("ocr"), ocr_hint=extraction.get("ocr_hint"))
    return out, rep

def render(o):
    e, c, g = o["extraction"], o["conflicts"], o["gaps"]
    L = []
    L.append(f"MODEL {o['run']['model']}  prompt={o['run']['prompt']}  pages/call={o['run']['pages_per_call']}  tokens={o['run']['tokens']}  median latency={o['run']['median_latency_s']}s")
    if o["run"].get("partial"):
        L.append("!! PARTIAL RUN (daily quota hit): numbers below undercount. Rerun the same command later to resume.")
    v = o["run"].get("verify")
    if v:
        L.append(f"OCR VERIFY   confirmed {v['verified']}  demoted-to-unverified {v['demoted']}  dropped-as-not-on-page {v['dropped']}  (ocr={o['run'].get('ocr')}, hint={o['run'].get('ocr_hint')})")
    L.append("")
    L.append(f"EXTRACTION   facts found {e['found']}/{e['total']}  recall {e['recall']:.1%}   extra facts returned {e['extracted'] - e['found']}   values not on page {e['values_not_on_page']}   quotes not found {e['quotes_not_found']}   unparseable pages {e['unparseable_pages']}")
    L.append("             " + "  ".join(f"{k} {v:.0%}" for k, v in e["by_group"].items()))
    L.append("")
    L.append(f"CONFLICTS    planted {c['planted']}  found {c['found']}  RECALL {c['recall']:.0%}   (bar: >= 90%)  {'PASS' if o['pass']['conflict_recall_ge_90'] else 'FAIL'}")
    L.append(f"             false conflicts (confident) {c['false_confident']} = {c['false_per_20_pages']} per 20 pages   (bar: < 1)  {'PASS' if o['pass']['false_lt_1_per_20_pages'] else 'FAIL'}   [+{c['false_total'] - c['false_confident']} low-confidence 'please eyeball' items]")
    for m in c["missed"]:
        L.append(f"   MISSED  {m}")
    for d in c["false_details"]:
        L.append(f"   FALSE   {d}")
    L.append(f"GAPS         planted {g['planted']}  found {g['found']}  (detected {g['detected']})")
    pe = o["people"]
    L.append(f"PEOPLE       clusters {pe['clusters']} (truth {pe['truth_people']} real people + role labels)   clusters mixing different real people: {pe['merged_clusters']}  (should be 0)")
    for m in pe["merged_examples"]:
        L.append(f"   MERGED  {m}")
    return "\n".join(L)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default="case")
    ap.add_argument("--run", required=True, help="run folder that contains extraction.json")
    a = ap.parse_args()
    ex = json.load(open(os.path.join(a.run, "extraction.json")))
    o, rep = score(a.case, ex)
    compare.write_reports(rep, os.path.join(a.run, "report"))
    json.dump(o, open(os.path.join(a.run, "scorecard.json"), "w"), indent=1, ensure_ascii=False)
    txt = render(o)
    open(os.path.join(a.run, "scorecard.txt"), "w").write(txt)
    print(txt)

if __name__ == "__main__":
    main()
