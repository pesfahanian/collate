/**
 * The timeline as periods, gaps, overlaps and disputed ends. Built only from what the comparison step already found
 * (report.timeline events, report.gaps) plus the reading; the comparison itself stays in core/ untouched.
 */
import { addressSame, normText, parseDate } from "../core/common";
import { isRoleLabel } from "../core/compare";
import type { TimelineEvent } from "../core/types";
import { docTypeOf } from "./derive";
import { S, fileOf, pageNo } from "./state";

export type Facet = "Residence" | "Employment" | "Entries" | "Marriage";
export type MStatus = "ok" | "one" | "overlap" | "gap" | "disputed";
export interface TSource { file: string; type: string; page: string; pageNo: number; quote: string }
export interface TMark {
  id: string; facet: Facet; kind: "bar" | "gap" | "event" | "dispEvent"; lane: number; a: number; b: number;
  openStart?: boolean; disputeStart?: number; disputeEnd?: number; lastDoc?: string;
  title: string; from: string; to: string; status: MStatus; sources: TSource[]; question?: string; pages: string[];
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const parts = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return { y, m: m || 0, d: d || 0 }; };
export const monthIndex = (iso: string): number => { const p = parts(iso); return p.y * 12 + ((p.m || 1) - 1) + ((p.d || 1) - 1) / 30; };
export const fmtIso = (iso: string): string => { const p = parts(iso); return p.d ? `${MON[p.m - 1]} ${p.d}, ${p.y}` : p.m ? `${MON[p.m - 1]} ${p.y}` : String(p.y); };
const fmtLong = (iso: string): string => { const p = parts(iso); return p.d ? `${MONL[p.m - 1]} ${p.d}, ${p.y}` : p.m ? `${MONL[p.m - 1]} ${p.y}` : String(p.y); };

const tail = (label: string) => label.replace(/^(Moved to|Left|Started at|Ended at)\s+/i, "");

function sourcesFor(pages: string[], attr: string, needle: string): TSource[] {
  return pages.map((p) => {
    const facts = S.extraction?.pages[p]?.facts ?? [];
    const n = normText(needle);
    const f = facts.find((x) => x.attribute === attr && normText(x.value) === n) ?? facts.find((x) => x.attribute === attr && n && normText(x.value).includes(n.slice(0, 12))) ?? facts.find((x) => x.attribute === attr);
    return { file: fileOf(p), type: docTypeOf(p), page: p, pageNo: pageNo(p), quote: f?.quote ?? "" };
  });
}

/** Latest date any fact on these pages mentions: where "the last document" ends the period. */
function lastDate(pages: string[], from: string): string {
  let best = from;
  for (const p of pages) for (const f of S.extraction?.pages[p]?.facts ?? []) for (const v of [f.value, f.start, f.end]) {
    const d = parseDate(v ?? "", "en");
    if (d && d.y && d.raw !== "present" && d.prec !== "year" && d.iso() > best && d.iso() <= "2026-11-30") best = d.iso();
  }
  return best;
}

export function timelinePeople(): string[] {
  const n = new Map<string, number>();
  for (const e of S.report?.timeline ?? []) if (e.who && e.who !== "the couple" && !isRoleLabel(e.who) && /^(residence|employment|entry)/.test(e.kind)) n.set(e.who, (n.get(e.who) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
}

export function buildMarks(person: string): TMark[] {
  const r = S.report; if (!r) return [];
  // events with no named person (or only a role such as "Beneficiary") belong to whoever the timeline is shown for
  const ev = r.timeline.filter((e) => e.who === person || e.who === "the couple" || !e.who || isRoleLabel(e.who));
  const marks: TMark[] = [];
  let n = 0;
  const same = (facet: Facet, a: string, b: string) => facet === "Residence" ? addressSame(a, b) : (normText(a).startsWith(normText(b)) || normText(b).startsWith(normText(a)));
  /** drop a coarse date (2017-09) when a finer one (2017-09-01) says the same thing */
  const fine = (xs: string[]) => { const u = [...new Set(xs)].sort(); return u.filter((d) => !u.some((o) => o !== d && o.startsWith(d))); };
  for (const [facet, pre, attr] of [["Residence", "residence", "residence"], ["Employment", "employment", "employment"]] as [Facet, string, string][]) {
    const ents: { name: string; s: TimelineEvent[]; e: TimelineEvent[] }[] = [];
    for (const e of ev.filter((x) => x.kind === pre + "_start" || x.kind === pre + "_end")) {
      const t = tail(e.label);
      let ent = ents.find((x) => same(facet, x.name, t));
      if (!ent) { ent = { name: t, s: [], e: [] }; ents.push(ent); }
      (e.kind.endsWith("_start") ? ent.s : ent.e).push(e);
    }
    for (const ent of ents) {
      const sd = fine(ent.s.map((x) => x.date)), ed = fine(ent.e.map((x) => x.date));
      const pages = [...new Set([...ent.s, ...ent.e].flatMap((x) => x.pages))];
      const disputed = [...ent.s, ...ent.e].some((x) => x.disputed) || sd.length > 1 || ed.length > 1;
      const docs = new Set(pages.map((p) => p.split("_p")[0])).size;
      const start = sd.length ? sd[sd.length - 1] : "";
      const end = ed.length ? ed[0] : "";
      const last = !end ? lastDate(pages, start || sd[0] || "") : "";
      const bIso = end || last || start;
      if (!bIso) continue;
      const aIso = start || bIso;
      marks.push({
        id: `${pre[0].toUpperCase()}${++n}`, facet, kind: "bar", lane: 0, a: monthIndex(aIso), b: Math.max(monthIndex(bIso), monthIndex(aIso) + 0.6),
        openStart: !start, disputeStart: sd.length > 1 ? monthIndex(sd[0]) : undefined, disputeEnd: ed.length > 1 ? monthIndex(ed[ed.length - 1]) : undefined,
        lastDoc: !end && last ? fmtIso(last) : undefined, title: ent.name,
        from: !start ? "start not stated" : sd.length > 1 ? `${fmtIso(sd[0])} or ${fmtIso(sd[sd.length - 1])}` : fmtIso(start),
        to: end ? (ed.length > 1 ? `${fmtIso(ed[0])} or ${fmtIso(ed[ed.length - 1])}` : fmtIso(end)) : last ? fmtIso(last) : "not stated",
        status: disputed ? "disputed" : docs >= 2 ? "ok" : "one", sources: sourcesFor(pages, attr, ent.name), pages,
      });
    }
  }
  // entries and marriage: single dates; several different dates for the same thing are shown as one disputed mark
  const entries = ev.filter((x) => x.kind === "entry_date");
  const dispEntries = entries.filter((e) => e.disputed);
  for (const e of entries.filter((x) => !x.disputed)) marks.push({ id: `N${++n}`, facet: "Entries", kind: "event", lane: 0, a: monthIndex(e.date), b: monthIndex(e.date), title: "Entry", from: fmtIso(e.date), to: fmtIso(e.date),
    status: new Set(e.pages.map((p) => p.split("_p")[0])).size >= 2 ? "ok" : "one", sources: sourcesFor(e.pages, "entry_date", ""), pages: e.pages });
  if (dispEntries.length) {
    const ds = dispEntries.sort((a, b) => (a.date < b.date ? -1 : 1)), pages = [...new Set(ds.flatMap((x) => x.pages))];
    marks.push({ id: `N${++n}`, facet: "Entries", kind: "dispEvent", lane: 0, a: monthIndex(ds[0].date), b: monthIndex(ds[ds.length - 1].date), title: "Entry", from: fmtIso(ds[0].date), to: ds.length > 1 ? "or " + fmtIso(ds[ds.length - 1].date) : fmtIso(ds[0].date), status: "disputed", sources: sourcesFor(pages, "entry_date", ""), pages });
  }
  const marr = ev.filter((x) => x.kind === "marriage_date").sort((a, b) => (a.date < b.date ? -1 : 1));
  if (marr.length) {
    const pages = [...new Set(marr.flatMap((x) => x.pages))];
    const disp = marr.length > 1 || marr.some((x) => x.disputed);
    marks.push({ id: `F${++n}`, facet: "Marriage", kind: disp ? "dispEvent" : "event", lane: 0, a: monthIndex(marr[0].date), b: monthIndex(marr[marr.length - 1].date), title: "Marriage",
      from: fmtIso(marr[0].date), to: marr.length > 1 ? "or " + fmtIso(marr[marr.length - 1].date) : fmtIso(marr[0].date), status: disp ? "disputed" : new Set(pages.map((p) => p.split("_p")[0])).size >= 2 ? "ok" : "one",
      sources: sourcesFor(pages, "marriage_date", ""), pages });
  }
  // gaps (from the comparison step, residence only)
  for (const g of r.gaps) {
    const q = `We have no address on record from ${fmtLong(g.start.slice(0, 7))} to ${fmtLong(g.end.slice(0, 7))}. Where did you live then? A lease, bill or letter from that time would help.`;
    marks.push({ id: `G${++n}`, facet: "Residence", kind: "gap", lane: 0, a: monthIndex(g.start), b: monthIndex(g.end) + 1, title: "No address on record", from: fmtIso(g.start.slice(0, 7)), to: fmtIso(g.end.slice(0, 7)), status: "gap", sources: [], question: q, pages: g.pages });
  }
  // lanes and overlaps: periods of the same facet that share more than a month sit on separate lanes; residence overlaps are flagged
  for (const facet of ["Residence", "Employment"] as Facet[]) {
    const bars = marks.filter((m) => m.facet === facet && m.kind === "bar").sort((x, y) => x.a - y.a);
    const laneEnd: number[] = [];
    for (const m of bars) {
      let l = laneEnd.findIndex((e) => e <= m.a + 0.0001);
      if (l < 0) { l = laneEnd.length; laneEnd.push(0); }
      laneEnd[l] = m.b; m.lane = l;
    }
    if (facet === "Residence") for (const x of bars) for (const y of bars) if (x !== y && x.a < y.b - 1 && y.a < x.b - 1 && x.status !== "disputed") {
      x.status = "overlap";
      const lo = Math.max(x.a, y.a), hi = Math.min(x.b, y.b);
      const lab = (m: number) => `${MONL[Math.floor(m) % 12]} ${Math.floor(m / 12)}`;
      x.question = `From ${lab(lo)} to ${lab(hi)}, documents show two addresses: ${x.title} and ${y.title}. Which is correct?`;
    }
  }
  for (const m of marks) if (m.status === "disputed" && !m.question)
    m.question = m.kind === "bar" ? `The documents give different dates for ${m.title}: ${m.from} to ${m.to}. Which is correct?` : `The documents give ${m.from} ${m.to.startsWith("or ") ? m.to : "and " + m.to} for the ${m.title.toLowerCase()}. Which is correct?`;
  return marks;
}
