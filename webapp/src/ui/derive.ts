/** Everything the screens derive from the reading + corrections. Plain functions; the comparison itself stays in core/. */
import { compareDates, nameRelation, normText, parseDate } from "../core/common";
import type { BaseFact, Extraction } from "../core/types";
import type { Correction } from "./review";

/** The reading with the lawyer's corrections applied. The stored reading itself is never changed. */
export function applyCorrections(ex: Extraction, cs: Correction[]): Extraction {
  if (!cs.length) return ex;
  const pages: Extraction["pages"] = {};
  for (const [id, r] of Object.entries(ex.pages)) {
    const mine = cs.filter((c) => c.page === id);
    if (!mine.length) { pages[id] = r; continue; }
    const facts = r.facts.map((f): BaseFact => {
      const c = mine.find((c) => c.attribute === f.attribute && c.from === f.value && c.subject === f.subject);
      return c ? { ...f, value: c.to, confidence: 1, verify: undefined } : f;
    });
    pages[id] = { ...r, facts };
  }
  return { ...ex, pages };
}

// ------------------------------------------------------------------ conflicts view model
import type { Conflict, Fact } from "../core/types";
import { S, fileOf, pageNo } from "./state";
import { conflictKey, type Correction as Corr, type ReviewState } from "./review";
import type { Mark } from "./dom";

export const ITEM_LABEL: Record<string, string> = {
  date_of_birth: "Date of birth", marriage_date: "Marriage date", entry_date: "Entry into the U.S.", passport_number: "Passport number",
  place_of_birth: "Place of birth", mother_name: "Mother's name", full_name: "Name", child: "Children listed", employment: "Employment dates", residence: "Address / residence",
};
const ITEM_NOUN: Record<string, string> = {
  date_of_birth: "date of birth", marriage_date: "marriage date", entry_date: "entry date", passport_number: "passport number",
  place_of_birth: "place of birth", mother_name: "mother's name", full_name: "name", child: "children listed", employment: "employment dates", residence: "address",
};

export function docTypeOf(pageId: string): string {
  const t = S.extraction?.pages[pageId]?.doc_type ?? "";
  if (!t || t === "other" || t === "unknown") return "";
  if (/^i-?\d+/i.test(t)) return "I-" + t.replace(/^i-?/i, "").toUpperCase();
  return t.replace(/_/g, " ");
}
const cap = (t: string) => (/^I-/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1));
export const typeLine = (pageId: string) => (docTypeOf(pageId) ? cap(docTypeOf(pageId)) + " · " : "") + "p. " + pageNo(pageId);
export const docName = (pageId: string) => (docTypeOf(pageId) ? "the " + docTypeOf(pageId) : fileOf(pageId));
export const langOf = (pageId: string) => { const l = S.extraction?.pages[pageId]?.language; return l ? (l.toLowerCase().startsWith("es") ? "Spanish" : l.toLowerCase().startsWith("en") ? "English" : l) : ""; };
const docOf = (pageId: string) => pageId.split("_p")[0];

export interface Src {
  file: string; page: string; pages: string[]; value: string; printed: string; origValue: string; quote: string; typeLine: string; lang: string; pageOf: number;
  mark: Mark; note: string; segs: { t: string; d: boolean }[]; corrected: boolean; cls: number; name: string;
}
export interface Item {
  key: string; title: string; sub: string; nDocs: number; mark: Mark; chip: string; sources: Src[]; question: string; fixNote: string;
  conflict: Conflict; resolved: boolean; decision: ReviewState; unverified: boolean; correction?: Corr;
}

const DEC_LABEL: Record<string, string> = { real: "Real conflict", explained: "Explained", reading_error: "Reading error" };

/** Which pieces differ, shown bold + brick + underlined. Common start and end (by words) stay plain. */
export function diffSegs(value: string, other: string | null): { t: string; d: boolean }[] {
  if (other == null || other === value) return [{ t: value, d: false }];
  const a = value.split(/(\s+)/), b = other.split(/(\s+)/);
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const mid = a.slice(i, a.length - j).join("");
  if (!mid.trim()) return [{ t: value, d: true }];
  // inside a single token (like a date or a passport number) mark just the characters that differ
  if (a.length === 1 && b.length === 1) {
    let p = 0; while (p < value.length && p < other.length && value[p] === other[p]) p++;
    let q = 0; while (q < value.length - p && q < other.length - p && value[value.length - 1 - q] === other[other.length - 1 - q]) q++;
    const out = [{ t: value.slice(0, p), d: false }, { t: value.slice(p, value.length - q), d: true }, { t: value.slice(value.length - q), d: false }];
    return out.filter((x) => x.t);
  }
  return [{ t: a.slice(0, i).join(""), d: false }, { t: mid, d: true }, { t: a.slice(a.length - j).join(""), d: false }].filter((x) => x.t);
}

const DATE_ATTRS = new Set(["date_of_birth", "marriage_date", "entry_date"]);
function sameValue(attr: string, a: string, b: string, lang: string): boolean {
  if (a === b) return true;
  if (DATE_ATTRS.has(attr)) { const da = parseDate(a, lang), db = parseDate(b, lang); if (da && db) { const r = compareDates(da, db); return r === "same" || r === "compatible"; } }
  if (attr === "full_name" || attr === "mother_name") return nameRelation(a, b) === "same";
  return normText(a) === normText(b);
}

/** The fact this page itself printed for the conflict: the one that agrees with the group's value, so each document shows its own wording and quote. */
function ownFact(pageId: string, c: Conflict, groupValue: string, ex: Extraction | null): { value: string; quote: string } | undefined {
  const pg = ex?.pages[pageId]; if (!pg) return undefined;
  const facts = pg.facts.filter((x) => x.attribute === c.category);
  return facts.find((x) => sameValue(c.category, x.value, groupValue, pg.language || "en")) ?? facts[0];
}

/** The question for the client: plain template, names no law, always ends "Which is correct?". */
export function clientQuestion(c: Conflict, srcs: { value: string; pages: string[]; cls: number }[]): string {
  const noun = ITEM_NOUN[c.category] ?? c.category.replace(/_/g, " ");
  const parts: string[] = [];
  const byCls = new Map<number, { value: string; docs: string[] }>();
  for (const s of srcs) { const e = byCls.get(s.cls) ?? { value: s.value, docs: [] }; const n = docName(s.pages[0]); if (!e.docs.includes(n)) e.docs.push(n); byCls.set(s.cls, e); }
  for (const e of byCls.values()) {
    const names = e.docs.length > 2 ? `${e.docs[0]}, ${e.docs[1]} and ${e.docs.length - 2} more` : e.docs.join(" and ");
    parts.push(`${e.value} on ${names}`);
  }
  const list = parts.length > 2 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts.join(" and ");
  const who = c.person && c.person !== "?" && c.person !== "the couple" ? `For ${c.person}, the ${noun} appears as ` : `The ${noun} appears as `;
  return c.category === "child" ? `${list.replace(/ on /g, " is named on ")}. Which is correct?` : `${who}${list}. Which is correct?`;
}

function subFor(c: Conflict): string {
  if (c.status === "needs_look") return "Check the page";
  const k = c.kind;
  if (k.includes("day_month_swap")) return "Day and month may be swapped";
  if (k.includes("transposed")) return "Two characters may be swapped";
  if (k.includes("digit_differs")) return "One character differs";
  if (k.includes("spelling")) return "Spelling differs";
  if (k.includes("child_missing")) return "One document leaves a name out";
  return "The documents give different values";
}

function buildItem(c: Conflict, ex: Extraction | null, corr: Corr | undefined, resolved: boolean): Item {
  const key = conflictKey(c);
  const sources: Src[] = [];
  const major = c.classes.map((k, i) => ({ i, docs: new Set(k.pages.map(docOf)).size })).sort((a, b) => b.docs - a.docs)[0]?.i ?? 0;
  c.classes.forEach((k, ci) => {
    const docs = [...new Set(k.pages.map(docOf))];
    const otherCls = c.classes.find((_, j) => j !== ci && (ci === major ? true : j === major)) ?? c.classes.find((_, j) => j !== ci);
    for (const d of docs) {
      const pages = k.pages.filter((p) => docOf(p) === d);
      const page = pages[0];
      const isFix = !!corr && corr.page === page;
      const value = isFix ? corr!.to : k.value;
      const own = isFix ? undefined : ownFact(page, c, k.value, ex);
      const printed = isFix ? corr!.to : own?.value ?? k.value;
      const sameDocs = docs.length > 1 && !isFix;
      const unsure = k.min_confidence < 0.6;
      const mark: Mark = unsure && !isFix ? "unver" : sameDocs || (resolved && !isFix) ? "conf" : resolved && isFix ? "conf" : "conflict";
      const dec = S.reviews[key]?.state;
      const m2: Mark = mark === "conflict" && dec ? "dec" : mark;
      sources.push({
        file: fileOf(page), page, pages, value, printed, origValue: isFix ? corr!.from : printed, quote: isFix ? corr!.quote : own?.quote || k.quote,
        typeLine: typeLine(page), lang: langOf(page), pageOf: S.folder?.pages.filter((p) => p.doc === d).length ?? 0,
        mark: m2, corrected: isFix, cls: ci, name: docName(page),
        note: isFix ? `Corrected by you. The app read ${corr!.from}.` : m2 === "unver" ? "Unverified. Check the page" : m2 === "conf" ? "Confirmed: same value in another document" : m2 === "dec" ? DEC_LABEL[dec!] : "Conflict",
        segs: resolved || m2 === "conf" ? [{ t: value, d: false }] : diffSegs(k.value, otherCls?.value ?? null),
      });
    }
  });
  const decision = S.reviews[key]?.state ?? "";
  const unverified = c.status === "needs_look";
  const mark: Mark = decision ? "dec" : resolved ? "conf" : unverified ? "unver" : "conflict";
  const chip = decision ? DEC_LABEL[decision] : resolved ? "Values now match" : unverified ? "Unverified" : "Conflict";
  const pieces = sources.map((s) => ({ value: s.value, pages: s.pages, cls: s.cls }));
  return {
    key, title: (ITEM_LABEL[c.category] ?? c.category) + (c.person && c.person !== "?" && c.person !== "the couple" ? "" : ""), sub: resolved ? "You corrected the reading" : (c.person && c.person !== "?" ? c.person + " · " : "") + subFor(c),
    nDocs: sources.length, mark, chip, sources, question: clientQuestion(c, pieces),
    fixNote: resolved && corr ? `You corrected the reading of ${fileOf(corr.page)}. The values now match.` : "", conflict: c, resolved, decision, unverified, correction: corr,
  };
}

/** Which document to open first: the first one that is not already confirmed by another document, so the odd value is the first page she sees. */
export function defaultSource(it: Item | undefined): number {
  if (!it) return 0;
  const i = it.sources.findIndex((x) => x.mark !== "conf");
  return i >= 0 ? i : 0;
}

/** The conflicts list: what the comparison finds now, plus conflicts that disappeared because the lawyer corrected a reading. */
export function buildItems(): Item[] {
  const ex = S.extraction;
  const live = (S.report?.conflicts ?? []).map((c) => {
    const corr = S.corrections.find((x) => x.attribute === c.category && c.pages.includes(x.page));
    return buildItem(c, ex, corr, false);
  });
  const keys = new Set(live.map((i) => i.key));
  const gone = S.resolved.filter((r) => !keys.has(r.key)).map((r) => buildItem(r.conflict, ex, r.correction, true));
  return [...live, ...gone];
}
