/** "All values": one row per value the reader found, flagged or not, with its quote, file and page. For a spreadsheet. */
import { normText, parseDate } from "../core/common";
import type { Extraction, ManifestDoc, Report } from "../core/types";
import { conflictKey, REVIEW_LABEL, type Correction, type Review } from "../ui/review";

const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
const DATE_ATTRS = new Set(["date_of_birth", "marriage_date", "entry_date"]);

export interface ValueRow { fact: string; value: string; date_iso: string; status: string; decision: string; file: string; page: string; quote: string; corrected: string }

/** `ex` is the reading with the reviewer's corrections applied; `corrections` says which values are hers. */
export function valueRows(ex: Extraction, report: Report, reviews: Record<string, Review>, manifest: ManifestDoc[], corrections: Correction[]): ValueRow[] {
  const rows: ValueRow[] = [];
  const inConf = new Map<string, { status: string; decision: string }>();
  for (const c of report.conflicts) {
    const decision = REVIEW_LABEL[reviews[conflictKey(c)]?.state ?? ""] === "Not reviewed" ? "" : REVIEW_LABEL[reviews[conflictKey(c)]?.state ?? ""];
    for (const p of c.pages) inConf.set(`${p}|${c.category}`, { status: c.status === "needs_look" ? "unverified" : "conflict", decision });
  }
  /** Two dates that are the same day count as the same value, however each document prints them. */
  const canon = (f: { attribute: string; value: string }, lang: string) => `${f.attribute}|${(DATE_ATTRS.has(f.attribute) ? parseDate(f.value, lang || "en")?.iso() : "") || normText(f.value)}`;
  const docsFor = new Map<string, Set<string>>();
  for (const [pid, r] of Object.entries(ex.pages)) for (const f of r.facts) {
    const k = canon(f, r.language);
    if (!docsFor.has(k)) docsFor.set(k, new Set());
    docsFor.get(k)!.add(pid.split("_p")[0]);
  }
  const file = (pid: string) => manifest.find((d) => d.id === pid.split("_p")[0])?.file ?? pid;
  for (const d of manifest) for (const pid of Object.keys(ex.pages).filter((p) => p.startsWith(d.id + "_p")).sort((a, b) => Number(a.split("_p")[1]) - Number(b.split("_p")[1]))) {
    for (const f of ex.pages[pid].facts) {
      const c = inConf.get(`${pid}|${f.attribute}`);
      const fix = corrections.find((x) => x.page === pid && x.attribute === f.attribute && x.to === f.value);
      const status = c ? c.status : f.confidence < 0.6 ? "unverified" : (docsFor.get(canon(f, ex.pages[pid].language))?.size ?? 1) > 1 ? "confirmed" : "not_flagged";
      const iso = DATE_ATTRS.has(f.attribute) ? parseDate(f.value, ex.pages[pid].language || "en")?.iso() ?? "" : "";
      rows.push({
        fact: f.attribute + (f.start || f.end ? ` (${f.start ?? ""} to ${f.end ?? ""})` : ""), value: f.value, date_iso: iso, status, decision: c?.decision ?? "",
        file: file(pid), page: pid.split("_p")[1], quote: f.quote, corrected: fix ? `yes, the reader had ${fix.from}` : "",
      });
    }
  }
  return rows;
}

export function buildValuesCsv(rows: ValueRow[]): string {
  const head = ["fact", "value_as_printed", "date_iso", "status", "decision", "file", "page", "quote", "corrected_by_reviewer"];
  return "﻿" + [head, ...rows.map((r) => [r.fact, r.value, r.date_iso, r.status, r.decision, r.file, r.page, r.quote, r.corrected])].map((r) => r.map(cell).join(",")).join("\r\n");
}
