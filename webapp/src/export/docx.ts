import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { ManifestDoc, PageResult, Report } from "../core/types";
import { conflictKey, REVIEW_LABEL, type Correction, type Review } from "../ui/review";
import { pageRefs, tidyCite } from "./refs";

export interface DocxMeta {
  caseName: string; model: string; zdr: boolean; sample: boolean;
  manifest: ManifestDoc[]; pageIds: string[];            // every page of the case, in order
  pages: Record<string, PageResult>;                      // what the reader returned (missing = not read)
  skipped: string[];                                      // files that could not be turned into pages: "name (reason)"
  reviewer: string;
  appName?: string;                                       // shown in the title
  sections?: { conflicts: boolean; timeline: boolean; index: boolean; notes: boolean };   // the cover summary is always included
  corrections?: Correction[];                             // values the reviewer corrected: marked as hers
  gapsAndOverlaps?: string[];                             // plain lines for the cover and the timeline section
}

const p = (text: string, opts: { bold?: boolean; italics?: boolean; size?: number } = {}) =>
  new Paragraph({ children: [new TextRun({ text, bold: opts.bold, italics: opts.italics, size: opts.size })], spacing: { after: 80 } });
const cell = (text: string, w: number, bold = false) =>
  new TableCell({ width: { size: w, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })] });
const table = (rows: string[][], widths: number[], header = true) => new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  rows: rows.map((r, i) => new TableRow({ children: r.map((t, j) => cell(t, widths[j], header && i === 0)) })),
});

type PageState = { ok: true } | { ok: false; why: string };
function pageState(id: string, pages: Record<string, PageResult>): PageState {
  const r = pages[id];
  if (!r) return { ok: false, why: "not read (the run was stopped before this page)" };
  if (r.parse_failed) return { ok: false, why: "the reader's answer could not be understood" };
  if (r.legible === false) return { ok: false, why: "unreadable (too faint or damaged)" };
  return { ok: true };
}
const splitSkipped = (s: string) => { const m = /^(.*) \((.*)\)$/.exec(s); return m ? { file: m[1], why: m[2] } : { file: s, why: "could not be read" }; };

export async function buildDocx(report: Report, reviews: Record<string, Review>, meta: DocxMeta): Promise<Blob> {
  const s = report.summary;
  const tally: Record<string, number> = { real: 0, explained: 0, reading_error: 0, "": 0 };
  for (const c of report.conflicts) tally[reviews[conflictKey(c)]?.state ?? ""]++;

  // per file: which pages were read and which were not (and why)
  const perFile = meta.manifest.map((d) => {
    const ids = meta.pageIds.filter((id) => id.startsWith(d.id + "_p"));
    const bad = ids.map((id) => ({ id, st: pageState(id, meta.pages) })).filter((x): x is { id: string; st: { ok: false; why: string } } => !x.st.ok);
    return { d, total: ids.length, bad };
  });
  const filesFullyRead = perFile.filter((f) => f.bad.length === 0).length;
  const filesTotal = meta.manifest.length + meta.skipped.length;
  const pagesTotal = meta.pageIds.length;
  const pagesRead = pagesTotal - perFile.reduce((n, f) => n + f.bad.length, 0);
  const notRead: string[] = [
    ...meta.skipped.map((x) => { const k = splitSkipped(x); return `${k.file}: ${k.why}`; }),
    ...perFile.filter((f) => f.bad.length).map((f) => `${f.d.file}, ${f.bad.length > 1 ? "pp." : "p."} ${f.bad.map((b) => b.id.split("_p")[1]).join(", ")}: ${[...new Set(f.bad.map((b) => b.st.why))].join("; ")}`),
  ];

  const kids: (Paragraph | Table)[] = [
    new Paragraph({ text: `${meta.appName ?? "Collate"} report`, heading: HeadingLevel.TITLE }),
    p(`${meta.caseName}${meta.sample ? " (synthetic sample)" : ""}`, { bold: true }),
    p(meta.reviewer.trim() ? `Reviewed by ${meta.reviewer.trim()}` : "Reviewer not named", { bold: true }),
    p(`Read by: ${meta.model}${meta.zdr ? " (zero data retention on)" : ""}. Generated ${new Date().toISOString().slice(0, 10)}.`, { italics: true, size: 18 }),
    table([
      ["Files read", `${filesFullyRead} of ${filesTotal}`],
      ["Pages read", `${pagesRead} of ${pagesTotal}`],
      ["Conflicts found", `${s.conflicts}${s.high ? ` (${s.high} high)` : ""}`],
      ["Readings to eyeball", String(s.needs_look)],
      ["Timeline gaps", String(s.gaps)],
      ["Decision: Real conflict", String(tally.real)],
      ["Decision: Explained", String(tally.explained)],
      ["Decision: Reading error", String(tally.reading_error)],
      ["Decision: Not reviewed", String(tally[""])],
    ], [50, 50], false),
    new Paragraph({ text: "Not read", heading: HeadingLevel.HEADING_2 }),
    ...(notRead.length ? notRead.map((t) => p(`- ${t}`, { size: 20 })) : [p("Every file and page was read.", { size: 20 })]),
    p("How to read this: an AI model copied facts from each page. Plain code then compared those facts across documents. Every difference below needs a person to check it against the page image. Values not flagged are not guaranteed correct. This document lists differences between records; it is not legal advice.", { italics: true, size: 18 }),
  ];
  const sec = meta.sections ?? { conflicts: true, timeline: true, index: true, notes: true };
  if (meta.corrections?.length) {
    kids.push(new Paragraph({ text: "Corrections by the reviewer", heading: HeadingLevel.HEADING_2 }));
    for (const c of meta.corrections) kids.push(p(`${pageRefs([c.page], meta.manifest)}: the reader had ${c.from}; the reviewer entered ${c.to}.`, { size: 20 }));
  }
  if (sec.conflicts) {
  kids.push(new Paragraph({ text: "Conflicts", heading: HeadingLevel.HEADING_1 }));
  for (const c of report.conflicts) {
    const r = reviews[conflictKey(c)] ?? { state: "", note: "" };
    kids.push(new Paragraph({ text: `${c.id}. ${c.category.replace(/_/g, " ")}${c.person ? ` (${c.person})` : ""}  [${c.severity}${c.status === "needs_look" ? ", unverified reading" : ""}]`, heading: HeadingLevel.HEADING_2 }));
    kids.push(table([["Value", "Where", "Quote from the page"], ...c.classes.map((k) => [k.value, k.cites.map(tidyCite).join("; "), k.quote])], [30, 35, 35]));
    kids.push(p(`Review: ${REVIEW_LABEL[r.state]}${r.note && sec.notes ? ` - ${r.note}` : ""}`, { bold: true, size: 20 }));
    kids.push(p(`Question for the client: ${c.question}`, { size: 20 }));
  }
  kids.push(new Paragraph({ text: "Questions for the client", heading: HeadingLevel.HEADING_1 }));
  report.conflicts.filter((c) => (reviews[conflictKey(c)]?.state ?? "") !== "reading_error" && (reviews[conflictKey(c)]?.state ?? "") !== "explained").forEach((c, i) => kids.push(p(`${i + 1}. ${c.question}`)));
  report.gaps.forEach((g) => kids.push(p(`- ${g.question}`)));
  }
  if (sec.timeline) {
  kids.push(new Paragraph({ text: "Master timeline", heading: HeadingLevel.HEADING_1 }));
  kids.push(table([["Date", "Event", "Who", "Pages"], ...report.timeline.map((e) => [e.date + (e.disputed ? "  (disputed)" : ""), e.label, e.who, pageRefs(e.pages, meta.manifest)])], [15, 35, 20, 30]));
  report.gaps.forEach((g) => kids.push(p(`GAP ${g.start} to ${g.end} (${g.days} days): no documented address`, { bold: true })));
  }
  if (sec.index) {
  kids.push(new Paragraph({ text: "Source index", heading: HeadingLevel.HEADING_1 }));
  kids.push(table([
    ["File", "Pages", "Status"],
    ...perFile.map((f) => [f.d.file, String(f.total), f.bad.length === 0 ? "read" : f.bad.length === f.total ? `not read: ${[...new Set(f.bad.map((b) => b.st.why))].join("; ")}` : `partly read (${f.total - f.bad.length} of ${f.total}): ${[...new Set(f.bad.map((b) => b.st.why))].join("; ")}`]),
    ...meta.skipped.map((x) => { const k = splitSkipped(x); return [k.file, "-", `not read: ${k.why}`]; }),
  ], [45, 10, 45]));
  }
  const doc = new Document({ sections: [{ children: kids }], creator: meta.appName ?? "Collate", title: `${meta.appName ?? "Collate"} report` });
  return Packer.toBlob(doc);
}

/** The questions the reviewer included, as a letter the client can read. */
export async function buildQuestionsDocx(greeting: string, intro: string, questions: string[], appName = "Collate"): Promise<Blob> {
  const kids: Paragraph[] = [p(greeting), p(intro), ...questions.map((q, i) => p(`${i + 1}. ${q}`)), p("Thank you.")];
  return Packer.toBlob(new Document({ sections: [{ children: kids }], creator: appName, title: "Questions for the client" }));
}
