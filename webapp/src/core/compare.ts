/**
 * Everything after extraction is plain code: no model is called here.
 * Faithful port of factaudit/compare.py (the reference). Keep tests/parity.test.ts green when touching anything.
 * Insertion order of Maps and the stable sorts matter: they mirror Python's dict order and sorted().
 */
import {
  D, parseDate, compareDates, nameRelation, nameTokens, normText, addressSame, isTransposition, editDistance, stripAccents,
} from "./common";
import type { BaseFact, Conflict, ConflictClass, Extraction, Fact, Gap, ManifestDoc, Report, TimelineEvent } from "./types";

const LOW_CONF = 0.6;
const TODAY = Date.UTC(2026, 10, 30);          // 2026-11-30, same fixed date as the Python reference
const DAY = 86400000;
const LIST_DOCS = new Set(["i130", "i485", "i864", "i765", "n400", "declaration"]);
const SCALAR = ["date_of_birth", "place_of_birth", "mother_name", "passport_number", "marriage_date", "entry_date", "full_name"];
const DATE_ATTRS = new Set(["date_of_birth", "marriage_date", "entry_date"]);
const SEVERITY: Record<string, "high" | "medium" | "low"> = {
  date_of_birth: "high", marriage_date: "high", entry_date: "high", passport_number: "high", child: "high",
  employment: "medium", residence: "medium", place_of_birth: "medium", full_name: "medium", mother_name: "medium",
};
const LABEL: Record<string, string> = {
  date_of_birth: "Date of birth", marriage_date: "Marriage date", entry_date: "Entry into the U.S.", passport_number: "Passport number",
  place_of_birth: "Place of birth", mother_name: "Mother's name", full_name: "Name", child: "Children listed",
  employment: "Employment dates", residence: "Address / residence",
};
const FILENAME_TYPES: [string, string][] = [
  ["i-130", "i130"], ["i130", "i130"], ["i-485", "i485"], ["i485", "i485"], ["i-864", "i864"], ["declaration", "declaration"],
  ["lease", "lease"], ["utility", "utility_bill"], ["i-94", "i94"], ["passport", "passport"], ["birth", "birth_certificate"],
];

// ---- small helpers that mirror Python behaviour ----
function cmp<T extends string | number | boolean>(a: T, b: T): number { return a < b ? -1 : a > b ? 1 : 0; }
function cmpTuple(a: (string | number | boolean)[], b: (string | number | boolean)[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
  return a.length - b.length;
}
function fmtDay(ms: number): string { return new Date(ms).toISOString().slice(0, 10); }
function toMs(t: [number, number, number]): number { return Date.UTC(t[0], t[1] - 1, t[2]); }
function sortedUnique(xs: Iterable<string>): string[] { return [...new Set(xs)].sort(cmp); }
/** Python: label.split(" ", 2)[-1] (split at most twice, take the last piece) */
function lastAfter2(label: string): string {
  const parts: string[] = [];
  let rest = label;
  for (let i = 0; i < 2; i++) {
    const k = rest.indexOf(" ");
    if (k < 0) break;
    parts.push(rest.slice(0, k));
    rest = rest.slice(k + 1);
  }
  return rest;
}

export function docTypeOf(file: string, modelTypes: (string | undefined)[]): string {
  const counts = new Map<string, number>();
  for (const t of modelTypes) if (t && t !== "other") counts.set(t, (counts.get(t) ?? 0) + 1);
  if (counts.size) {
    // Counter.most_common(1): highest count, first inserted wins ties
    let best = "", bestN = -1;
    for (const [t, n] of counts) if (n > bestN) { best = t; bestN = n; }
    for (const [k, v] of FILENAME_TYPES) if (file.toLowerCase().includes(k) && LIST_DOCS.has(v)) return v;
    return best;
  }
  for (const [k, v] of FILENAME_TYPES) if (file.toLowerCase().includes(k)) return v;
  return "other";
}

// ---------------- ledger ----------------
export function buildLedger(extraction: Extraction, manifest: ManifestDoc[]) {
  const docs = new Map(manifest.map((d) => [d.id, d]));
  const facts: Fact[] = [];
  const unreadable: string[] = [];
  const types = new Map<string, (string | undefined)[]>();
  for (const [pid, pg] of Object.entries(extraction.pages)) {
    const did = pid.split("_p")[0];
    const d = docs.get(did) ?? { id: did, file: did, lang: "en" };
    if (pg.legible === false) unreadable.push(pid);
    for (const f of pg.facts) {
      facts.push({ ...f, page: pid, doc: did, file: d.file, lang: pg.language || d.lang || "en", doc_type: "" });
    }
    if (!types.has(did)) types.set(did, []);
    types.get(did)!.push(pg.doc_type);
  }
  const dtype = new Map<string, string>();
  for (const [did, ts] of types) dtype.set(did, docTypeOf((docs.get(did) ?? { id: did, file: did }).file, ts));
  for (const f of facts) f.doc_type = dtype.get(f.doc) ?? "other";
  return { facts, dtype, unreadable };
}

// ---------------- people ----------------
const JOINT = /\s(?:and|&|y)\s/i;

/**
 * Group the printed names into people (accents, case, initials, missing middle names tolerated; spelling variants kept together).
 * Order-independent connected components. A joint subject naming two people never links them: it is kept out of the clustering
 * and mapped to the person named first.
 */
export function clusterPeople(facts: Fact[]): { clusters: string[][]; idx: Map<string, number> } {
  const all = new Set<string>();
  for (const f of facts) {
    if (f.subject) all.add(f.subject);
    if (f.attribute === "full_name" && f.value) all.add(f.value);
  }
  const joint = [...all].filter((n) => JOINT.test(n)).sort(cmp);
  const names = [...all].filter((n) => !JOINT.test(n)).sort((a, b) => cmpTuple([-nameTokens(a).length, a], [-nameTokens(b).length, b]));
  const parent = names.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const r = nameRelation(names[i], names[j]);
      if (r === "same" || r === "variant") parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, string[]>();
  names.forEach((n, i) => {
    const k = find(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(n);
  });
  const minIdx = (k: number) => Math.min(...names.map((_, i) => i).filter((i) => find(i) === k));
  const clusters = [...groups.keys()].sort((a, b) => minIdx(a) - minIdx(b)).map((k) => groups.get(k)!);
  const idx = new Map<string, number>();
  clusters.forEach((c, i) => c.forEach((n) => idx.set(n, i)));
  for (const jn of joint) {
    for (const part of jn.split(/\s(?:and|&|y)\s/i)) {
      const hit = clusters.findIndex((c) => c.some((m) => { const r = nameRelation(part, m); return r === "same" || r === "variant"; }));
      if (hit >= 0) { idx.set(jn, hit); break; }
    }
  }
  return { clusters, idx };
}

// ---------------- value comparison ----------------
function placeKey(s: string): string {
  const first = String(s).split(",")[0];
  const t = normText(first).replace(/\b(jal|jalisco|mexico|mx)\b/g, "");
  return t.replace(/\s+/g, " ").trim();
}
function passKey(s: string): string {
  return stripAccents(String(s)).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function relate(attr: string, a: Fact, b: Fact): ["same" | "diff", string] {
  if (DATE_ATTRS.has(attr) || attr === "date_of_birth") {
    const da = parseDate(a.value, a.lang), db = parseDate(b.value, b.lang);
    if (da && db) {
      const r = compareDates(da, db);
      return r === "same" || r === "compatible" ? ["same", ""] : ["diff", r === "swap" ? "day_month_swap" : "different_date"];
    }
    return normText(a.value) === normText(b.value) ? ["same", ""] : ["diff", "unreadable_date"];
  }
  if (attr === "place_of_birth") {
    const pa = placeKey(a.value), pb = placeKey(b.value);
    return pa === pb || pb.includes(pa) || pa.includes(pb) ? ["same", ""] : ["diff", "different_place"];
  }
  if (attr === "full_name" || attr === "mother_name") {
    const r = nameRelation(a.value, b.value);
    return r === "same" ? ["same", ""] : ["diff", r === "variant" ? "spelling_variant" : "different_name"];
  }
  if (attr === "passport_number") {
    const pa = passKey(a.value), pb = passKey(b.value);
    if (pa === pb) return ["same", ""];
    if (isTransposition(pa, pb)) return ["diff", "transposed_digits"];
    return ["diff", editDistance(pa, pb) > 2 ? "different_number" : "digit_differs"];
  }
  return normText(a.value) === normText(b.value) ? ["same", ""] : ["diff", "different"];
}

/** Split facts into agreement classes. Unambiguous facts first so they anchor each class. */
function classesFor(attr: string, fs: Fact[]): Fact[][] {
  const keyed = fs.map((f) => ({ f, k: [DATE_ATTRS.has(attr) ? ((parseDate(f.value, f.lang) ?? new D()).alt ? 1 : 0) : 0, -f.confidence] as number[] }));
  keyed.sort((x, y) => cmpTuple(x.k, y.k));
  const classes: Fact[][] = [];
  for (const { f } of keyed) {
    let placed = false;
    for (const c of classes) {
      const rels = c.map((m) => relate(attr, f, m)[0]);
      // join only if it agrees with someone AND contradicts no one (a vague date must not bridge two different exact dates)
      if (rels.includes("same") && !rels.includes("diff")) { c.push(f); placed = true; break; }
    }
    if (!placed) classes.push([f]);
  }
  return classes;
}

function fmtValue(f: BaseFact): string {
  const v = f.value, s = f.start, e = f.end;
  if (s && e) return `${v} (${s} to ${e})`;
  if (s) return `${v} (from ${s})`;
  if (e) return `${v} (until ${e})`;
  return v;
}

function cites(fs: Fact[]): string[] {
  const out = new Map<string, Set<number>>();
  for (const f of fs) {
    if (!out.has(f.file)) out.set(f.file, new Set());
    out.get(f.file)!.add(Number(f.page.split("_p")[1]));
  }
  return [...out.entries()].sort((a, b) => cmp(a[0], b[0])).map(([fn, pg]) => `${fn} p.${[...pg].sort((x, y) => x - y).join(",")}`);
}

function mkConflict(attr: string, kind: string, classes: Fact[][], extra?: Partial<Conflict>): Conflict {
  const pages = sortedUnique(classes.flatMap((c) => c.map((f) => f.page)));
  const low = classes.some((c) => c.every((f) => f.confidence < LOW_CONF));
  const c: Conflict = {
    category: attr, kind, severity: SEVERITY[attr] ?? "medium", status: low ? "needs_look" : "conflict",
    classes: classes.map((cl): ConflictClass => ({
      value: fmtValue(cl[0]), pages: sortedUnique(cl.map((f) => f.page)), cites: cites(cl),
      quote: cl[0].quote, min_confidence: Math.min(...cl.map((f) => f.confidence)),
    })),
    pages, id: "", question: "",
  };
  if (extra) Object.assign(c, extra);
  return c;
}

// ---------------- conflict rules ----------------
interface Res { f: Fact; s: D | null; e: D | null }

export function findConflicts(facts: Fact[]): { conflicts: Conflict[]; clusters: string[][] } {
  const { clusters, idx } = clusterPeople(facts);
  const conflicts: Conflict[] = [];

  // ---- scalar attributes, per person
  for (const attr of SCALAR) {
    const byPerson = new Map<number, Fact[]>();
    for (const f of facts) {
      if (f.attribute !== attr || !f.value) continue;
      let key = attr !== "full_name" ? (idx.get(f.subject) ?? -1) : (idx.get(f.value) ?? idx.get(f.subject) ?? -1);
      if (attr === "marriage_date") key = -2;   // a marriage belongs to the couple; the model may name either spouse as subject
      if (!byPerson.has(key)) byPerson.set(key, []);
      byPerson.get(key)!.push(f);
    }
    for (const [pk, fs] of byPerson) {
      const cls = classesFor(attr, fs);
      if (cls.length > 1) {
        let main = cls[0];
        for (const c of cls) if (c.length > main.length) main = c;     // max(): first of the largest
        for (const c of cls) {
          if (c === main) continue;
          const [, kind] = relate(attr, c[0], main[0]);
          conflicts.push(mkConflict(attr, kind, [main, c], { person: pk >= 0 ? clusters[pk][0] : pk === -2 ? "the couple" : "?" }));
        }
      }
    }
  }

  // ---- residence
  const res: Res[] = [];
  for (const f of facts) {
    if (f.attribute !== "residence" || !f.value) continue;
    res.push({ f, s: f.start ? parseDate(f.start, f.lang) : null, e: f.end ? parseDate(f.end, f.lang) : null });
  }
  const span = (r: Res): [number, number, boolean] | null => {
    if (!r.s || r.s.raw === "present") return null;
    const lo = toMs(r.s.lo());
    if (r.e === null) return [lo, lo, true];        // a point in time (e.g. a bill showing service start)
    const hi = r.e.raw === "present" ? TODAY : toMs(r.e.hi());
    return [lo, hi, false];
  };
  for (let i = 0; i < res.length; i++) {
    for (let j = i + 1; j < res.length; j++) {
      const a = res[i], b = res[j];
      if (addressSame(a.f.value, b.f.value)) continue;
      const sa = span(a), sb = span(b);
      if (!sa || !sb) continue;
      const lo = Math.max(sa[0], sb[0]), hi = Math.min(sa[1], sb[1]);
      const ov = Math.round((hi - lo) / DAY);
      if (((sa[2] || sb[2]) && ov >= 0) || ov > 31) conflicts.push(mkConflict("residence", "overlapping_addresses", [[a.f], [b.f]]));
    }
  }
  const byAddr: Res[][] = [];
  for (const r of res) {
    const g = byAddr.find((x) => addressSame(x[0].f.value, r.f.value));
    if (g) g.push(r); else byAddr.push([r]);
  }
  for (const g of byAddr) {
    for (const field of ["s", "e"] as const) {
      const vs = g.filter((r) => r[field] !== null && (r[field] as D).raw !== "present");
      const sorted = [...vs].sort((x, y) => cmp((x[field] as D).prec !== "day", (y[field] as D).prec !== "day"));
      const cls: Res[][] = [];
      for (const r of sorted) {
        const c = cls.find((cc) => cc.some((m) => { const rel = compareDates(r[field] as D, m[field] as D); return rel === "same" || rel === "compatible"; }));
        if (c) c.push(r); else cls.push([r]);
      }
      if (cls.length > 1) conflicts.push(mkConflict("residence", field === "s" ? "start_date_differs" : "end_date_differs", cls.map((c) => c.map((r) => r.f))));
    }
  }

  // ---- employment
  const emp = facts.filter((f) => f.attribute === "employment" && f.value);
  const groups: Fact[][] = [];
  for (const f of emp) {
    const g = groups.find((x) => normText(x[0].value) === normText(f.value) || addressSame(x[0].value, f.value));
    if (g) g.push(f); else groups.push([f]);
  }
  for (const g of groups) {
    for (const field of ["start", "end"] as const) {
      const vs: [Fact, D][] = [];
      for (const f of g) {
        const v = f[field];
        if (!v) continue;
        const d = parseDate(v, f.lang);
        if (d) vs.push([f, d]);
      }
      vs.sort((x, y) => cmp(x[1].prec !== "day", y[1].prec !== "day"));
      const cls: [Fact, D][][] = [];
      for (const fd of vs) {
        const c = cls.find((cc) => cc.some((m) => { const rel = compareDates(fd[1], m[1]); return rel === "same" || rel === "compatible"; }));
        if (c) c.push(fd); else cls.push([fd]);
      }
      if (cls.length > 1) conflicts.push(mkConflict("employment", `${field}_date_differs`, cls.map((c) => c.map(([f]) => f))));
    }
  }

  // ---- children omitted from a form that lists children
  const childFacts: Fact[] = facts.filter((f) => f.attribute === "child" && f.value);
  // a child's birth certificate names the mother: derive "child of X" when X is a parent on a form that lists children
  const parents = childFacts.filter((f) => f.subject).map((f) => f.subject);
  const sameOrVariant = (a: string, b: string) => { const r = nameRelation(a, b); return r === "same" || r === "variant"; };
  for (const f of facts) {
    if (f.attribute === "mother_name" && f.doc_type === "birth_certificate" && f.value && f.subject && parents.some((p) => sameOrVariant(f.value, p))) {
      childFacts.push({ ...f, attribute: "child", subject: f.value, value: f.subject, derived: true });
    }
  }
  const chClusters: Fact[][] = [];
  const sortedChildren = [...childFacts].sort((a, b) => nameTokens(b.value).length - nameTokens(a.value).length);
  for (const f of sortedChildren) {
    const c = chClusters.find((cc) => cc.some((m) => sameOrVariant(f.value, m.value)));
    if (c) c.push(f); else chClusters.push([f]);
  }
  const docsWithChildren = new Map<string, Fact[]>();
  const addTo = (doc: string, f: Fact) => { if (!docsWithChildren.has(doc)) docsWithChildren.set(doc, []); docsWithChildren.get(doc)!.push(f); };
  for (const f of childFacts) if (LIST_DOCS.has(f.doc_type)) addTo(f.doc, f);
  // the model sometimes returns a listed child only as full_name / date_of_birth (e.g. "Household member 2: ...").
  // If that name is a child already known from child facts, count it as listed on that form (never creates a new child).
  for (const f of facts) {
    if (LIST_DOCS.has(f.doc_type) && (f.attribute === "date_of_birth" || f.attribute === "full_name")) {
      const nm = f.attribute === "date_of_birth" ? f.subject : f.value;
      if (!nm) continue;
      if (chClusters.some((c) => c.some((m) => sameOrVariant(nm, m.value)))) addTo(f.doc, { ...f, attribute: "child", value: nm });
    }
  }
  for (const [, fs] of docsWithChildren) {
    for (const c of chClusters) {
      if (!fs.some((f) => sameOrVariant(f.value, c[0].value))) {
        conflicts.push(mkConflict("child", "child_missing", [c, fs], { missing: c[0].value }));
      }
    }
  }

  // dedupe: same category and shared page -> merge
  const merged: Conflict[] = [];
  for (const c of conflicts) {
    // never merge conflicts of different people (a form naming both spouses carries both of their dates of birth)
    const m = merged.find((x) => x.category === c.category && x.person === c.person && x.pages.some((p) => c.pages.includes(p)));
    if (m) {
      m.pages = sortedUnique([...m.pages, ...c.pages]);
      // Python builds the filtered list against the ORIGINAL m.classes before extending it
      const fresh = c.classes.filter((k) => !m.classes.some((e) => JSON.stringify(e) === JSON.stringify(k)));
      m.classes.push(...fresh);
      m.kind = m.kind.includes(c.kind) ? m.kind : m.kind + "+" + c.kind;
      if (m.status === "needs_look" && c.status === "conflict") m.status = "conflict";
    } else merged.push(c);
  }
  const order = { high: 0, medium: 1, low: 2 };
  merged.sort((a, b) => cmpTuple([a.status !== "conflict", order[a.severity], a.category], [b.status !== "conflict", order[b.severity], b.category]));
  merged.forEach((c, i) => { c.id = `K${i + 1}`; });
  return { conflicts: merged, clusters };
}

// ---------------- timeline + gaps ----------------
interface RawEvent { d: D; kind: string; label: string; who: string; page: string; disputed: boolean }
interface MergedEvent extends RawEvent { pages: Set<string> }

export function buildTimeline(facts: Fact[], conflicts: Conflict[], clusters: string[][]): { events: TimelineEvent[]; gaps: Gap[] } {
  const pk = (p: string, cat: string, who: string | null) => JSON.stringify([p, cat, who]);
  const cpairs = new Set<string>();
  for (const c of conflicts) for (const p of c.pages) cpairs.add(pk(p, c.category, c.person ?? null));
  const ATTR_CAT: Record<string, string> = {
    date_of_birth: "date_of_birth", marriage_date: "marriage_date", entry_date: "entry_date",
    residence_start: "residence", residence_end: "residence", employment_start: "employment", employment_end: "employment",
  };
  const raw: RawEvent[] = [];
  const add = (label: string, d: D | null, who: string, f: Fact, kind: string) => {
    if (!d || d.raw === "present") return;
    const cat = ATTR_CAT[kind];
    const disputed = cpairs.has(pk(f.page, cat, who)) || cpairs.has(pk(f.page, cat, null));
    raw.push({ d, kind, label, who, page: f.page, disputed });
  };
  const { idx } = clusterPeople(facts);
  for (const f of facts) {
    let who = idx.has(f.subject) ? clusters[idx.get(f.subject)!][0] : f.subject;
    const a = f.attribute;
    if (a === "marriage_date") who = "the couple";
    if (DATE_ATTRS.has(a)) {
      add({ date_of_birth: "Born", marriage_date: "Marriage", entry_date: "Entered the U.S." }[a]!, parseDate(f.value, f.lang), who, f, a);
    } else if (a === "residence") {
      add("Moved to " + f.value, parseDate(f.start, f.lang), who, f, "residence_start");
      add("Left " + f.value, parseDate(f.end, f.lang), who, f, "residence_end");
    } else if (a === "employment") {
      add("Started at " + f.value, parseDate(f.start, f.lang), who, f, "employment_start");
      add("Ended at " + f.value, parseDate(f.end, f.lang), who, f, "employment_end");
    }
  }
  const merged: MergedEvent[] = [];
  const sortedRaw = [...raw].sort((x, y) => cmpTuple([x.d.prec !== "day", !!x.d.alt], [y.d.prec !== "day", !!y.d.alt]));   // precise dates first
  for (const r of sortedRaw) {
    let done = false;
    for (const m of merged) {
      if (m.kind !== r.kind || m.who !== r.who) continue;
      let sameThing: boolean;
      if (DATE_ATTRS.has(r.kind)) sameThing = true;
      else if (r.kind.startsWith("residence")) sameThing = addressSame(lastAfter2(m.label), lastAfter2(r.label));
      else sameThing = normText(m.label) === normText(r.label);
      const rel = compareDates(m.d, r.d);
      if (sameThing && (rel === "same" || rel === "compatible")) {
        m.pages.add(r.page); m.disputed = m.disputed || r.disputed; done = true; break;
      }
    }
    if (!done) merged.push({ ...r, pages: new Set([r.page]) });
  }
  const events: TimelineEvent[] = merged
    .map((m) => ({ date: m.d.iso(), kind: m.kind, label: m.label, who: m.who, pages: [...m.pages].sort(cmp), disputed: m.disputed }))
    .sort((x, y) => cmp(x.date, y.date));

  // gaps in documented addresses (only stays with a start and an end/present)
  const spans: [number, number, string][] = [];
  for (const f of facts) {
    if (f.attribute === "residence" && f.start && f.end) {
      const s = parseDate(f.start, f.lang), e = parseDate(f.end, f.lang);
      if (s && e && s.raw !== "present") spans.push([toMs(s.lo()), e.raw === "present" ? TODAY : toMs(e.hi()), f.page]);
    }
  }
  spans.sort((x, y) => cmpTuple(x, y));
  const gaps: Gap[] = [];
  let curEnd: number | null = null, curPg: string | null = null;
  for (const [s, e, pg] of spans) {
    if (curEnd !== null && Math.round((s - curEnd) / DAY) > 30) {
      gaps.push({
        category: "residence", start: fmtDay(curEnd + DAY), end: fmtDay(s - DAY),
        days: Math.round((s - curEnd) / DAY) - 1, pages: [curPg as string, pg], question: "",
      });
    }
    if (curEnd === null || e > curEnd) { curEnd = e; curPg = pg; }
  }
  return { events, gaps };
}

// ---------------- questions (templates; no model) ----------------
const cite = (c: Conflict, i: number) => c.classes[i].cites.slice(0, 3).join("; ");

export function questionFor(c: Conflict): string {
  const a = c.classes[0], b = c.classes[1];
  const va = a.value, vb = b.value, ca = cite(c, 0), cb = cite(c, 1);
  const cat = c.category, kind = c.kind;
  if (cat === "child" || kind === "child_missing") {
    return `One document leaves out ${c.missing ?? "a child"}, but others list them. Is the omission an error, and should the form be corrected before filing? (${cb} vs ${ca})`;
  }
  if (kind.includes("day_month_swap")) {
    return `The ${LABEL[cat].toLowerCase()} appears as ${vb} in ${cb}, which can be read with day and month swapped relative to ${va} in ${ca}. Which date is correct, and what does the original record show?`;
  }
  if (cat === "passport_number") return `Two passport numbers appear: ${va} (${ca}) and ${vb} (${cb}). Can you send a clear copy of the passport photo page so we can confirm the correct number?`;
  if (cat === "residence") return `The address history does not line up: ${va} (${ca}) and ${vb} (${cb}). Where did you live during that period, and what documents can show it?`;
  if (cat === "employment") return `Your employment dates differ: ${va} (${ca}) and ${vb} (${cb}). What was your actual last day of work, and is there a final pay stub or termination letter?`;
  if (cat === "full_name") return `Your name is spelled two ways: ${va} (${ca}) and ${vb} (${cb}). Which matches your passport exactly?`;
  return `${LABEL[cat] ?? cat} differs between documents: ${va} (${ca}) vs ${vb} (${cb}). Which is correct, and can you provide a document that shows it?`;
}

export function gapQuestion(g: Gap): string {
  return `We have no address on record from ${g.start} to ${g.end} (${g.days} days). Where did you live then, and do you have a lease, bill or letter for that period?`;
}

// ---------------- role labels ----------------
// A model sometimes uses a row label ("Petitioner", "Household member 2") as a subject. Those facts still take part in the comparison,
// but a label is not a person, so a cluster made only of labels is neither listed nor counted as a person.
const ROLE_LABEL = new RegExp("^(the )?(petitioner|beneficiary|sponsor|joint sponsor|applicant|principal( applicant)?|derivative( beneficiary)?|spouse|husband|wife|" +
  "child|son|daughter|mother|father|parent|self|dependent|household member|taxpayer|primary taxpayer|filer|declarant|affiant|employee|" +
  "peticionario|beneficiario|solicitante|patrocinador|esposo|esposa|conyuge|hijo|hija|madre|padre)( \\d+)?$");
// ...and a form heading or document title used as a subject
const NOT_A_NAME = /\b(form|part \d|section|agreement|certificate|lease|premises|statement|declaration|affidavit|history|children of|marriage)\b/;
export function isRoleLabel(name: string): boolean {
  const t = normText(name);
  return ROLE_LABEL.test(t.replace(/ name$/, "")) || NOT_A_NAME.test(t);
}
export const realPeople = (clusters: string[][]) => clusters.filter((c) => !c.every((n) => isRoleLabel(n)));

// ---------------- main ----------------
export function analyze(extraction: Extraction, manifest: ManifestDoc[]): Report {
  const { facts, unreadable } = buildLedger(extraction, manifest);
  const { conflicts, clusters } = findConflicts(facts);
  const { events, gaps } = buildTimeline(facts, conflicts, clusters);
  for (const c of conflicts) c.question = questionFor(c);
  for (const g of gaps) g.question = gapQuestion(g);
  const sure = conflicts.filter((c) => c.status === "conflict");
  const people = realPeople(clusters);
  return {
    summary: {
      files: manifest.length, pages: Object.keys(extraction.pages).length, facts: facts.length, people: people.length,
      unreadable_pages: unreadable.length, conflicts: sure.length, needs_look: conflicts.filter((c) => c.status === "needs_look").length,
      high: sure.filter((c) => c.severity === "high").length, gaps: gaps.length, timeline_events: events.length,
    },
    conflicts, gaps, timeline: events, people,
  };
}
