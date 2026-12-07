/** Export: Word report, all values (CSV), questions letter. Same code builds the preview and the download. */
import { APP_NAME, READER } from "../../config";
import { buildSummaryPdf } from "../../export/summarypdf";
import { download } from "../../export/csv";
import { buildDocx, buildQuestionsDocx, buildSummaryDocx, summaryGroups } from "../../export/docx";
import { buildValuesCsv, valueRows } from "../../export/valuescsv";
import { ctl } from "../ctl";
import { applyCorrections, buildItems } from "../derive";
import { esc, SHAPE, tip } from "../dom";
import { greeting, LETTER_INTRO, questions } from "../qmodel";
import { REVIEW_LABEL } from "../review";
import { S, unreadCount } from "../state";
import { buildMarks, timelinePeople } from "../tlmodel";
import { fileRows, problems } from "./files";

const FORMATS = [
  { k: "summary", label: "Case summary (.docx)", help: "What was compared, what agreed across documents, and the timeline. Works for any case." },
  { k: "summarypdf", label: "Case summary (.pdf)", help: "The same summary as a PDF, to print or attach." },
  { k: "word", label: "Word report (.docx)", help: "Summary, conflicts with your decisions, timeline and source index." },
  { k: "csv", label: "All values (.csv)", help: "Every value found, with its quote, file and page. For a spreadsheet." },
  { k: "questions", label: "Questions for the client (.docx)", help: "The questions you included, ready to send." },
] as const;
const SECTIONS = [["cover", "Cover summary", true], ["conflicts", "Conflicts with decisions", false], ["timeline", "Timeline", false], ["index", "Source index", false], ["notes", "Your notes", false]] as const;

const base = () => (S.name.trim().replace(/[^A-Za-z0-9]+/g, "_") || "case") + "_" + APP_NAME;
const fileName = (f: string) => ({ word: base() + "_report.docx", summary: base() + "_summary.docx", summarypdf: base() + "_summary.pdf", csv: base() + "_values.csv", questions: base() + "_questions.docx" }[f]!);

/** The report with the neutral question wording, so the Word file and the screen say the same thing. */
function reportForExport() {
  const r = S.report!;
  const items = buildItems();
  const q = new Map(items.map((i) => [i.key, i.question]));
  const byKey = new Map(items.map((i) => [i.key, i]));
  /** Each class lists the wordings its documents actually printed (not just one representative), so the table says what the pages say. */
  const printed = (c: (typeof r.conflicts)[number]) => {
    const it = byKey.get(`${c.category}|${c.pages.join(",")}`);
    if (!it) return c.classes;
    return c.classes.map((k, ci) => {
      const seen = [...new Set(it.sources.filter((x) => x.cls === ci && !x.corrected).map((x) => x.printed))];
      return seen.length > 1 ? { ...k, value: seen.join(" / ") } : k;
    });
  };
  const gaps = buildMarks(timelinePeople()[0] ?? "").filter((m) => m.kind === "gap");
  return { ...r, conflicts: r.conflicts.map((c) => ({ ...c, classes: printed(c), question: q.get(`${c.category}|${c.pages.join(",")}`) ?? c.question })), gaps: r.gaps.map((g, i) => ({ ...g, question: gaps[i]?.question ?? g.question })) };
}

export async function runExport(fmt: "word" | "csv" | "questions" | "summary" | "summarypdf", allSections = false): Promise<string> {
  if (!S.report || !S.extraction) return "";
  const name = fileName(fmt);
  if (fmt === "csv") {
    const ex = applyCorrections(S.extraction, S.corrections);
    download(name, buildValuesCsv(valueRows(ex, S.report, S.reviews, S.folder?.manifest ?? [], S.corrections)), "text/csv;charset=utf-8");
  } else if (fmt === "summary" || fmt === "summarypdf") {
    const ex = applyCorrections(S.extraction, S.corrections);
    const rows = valueRows(ex, S.report, S.reviews, S.folder?.manifest ?? [], S.corrections);
    const blob = await (fmt === "summarypdf" ? buildSummaryPdf : buildSummaryDocx)(reportForExport(), rows, {
      caseName: S.name || "Case", model: String(S.extraction.model ?? READER), zdr: !!S.extraction.zdr, sample: !!S.folder?.sample, appName: APP_NAME,
      manifest: S.folder?.manifest ?? [], pageIds: S.folder?.pages.map((p) => p.id) ?? Object.keys(S.extraction.pages), pages: S.extraction.pages, skipped: S.folder?.skipped ?? [], reviewer: S.reviewer,
    });
    download(name, blob, fmt === "summarypdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  } else if (fmt === "questions") {
    const qs = questions().filter((q) => q.include).map((q) => q.text);
    download(name, await buildQuestionsDocx(greeting(), LETTER_INTRO, qs, APP_NAME), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  } else {
    const ex = S.extraction;
    const blob = await buildDocx(reportForExport(), S.reviews, {
      caseName: S.name || "Case", model: String(ex.model ?? READER), zdr: !!ex.zdr, sample: !!S.folder?.sample, appName: APP_NAME,
      manifest: S.folder?.manifest ?? [], pageIds: S.folder?.pages.map((p) => p.id) ?? Object.keys(ex.pages), pages: ex.pages, skipped: S.folder?.skipped ?? [], reviewer: S.reviewer,
      sections: allSections ? { conflicts: true, timeline: true, index: true, notes: true } : S.exSec, corrections: S.corrections,
    });
    download(name, blob, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  }
  return name;
}

function preview(): string {
  const items = buildItems().filter((i) => !i.resolved);
  const nOpen = unreadCount();
  const tally = (k: string) => items.filter((i) => i.decision === k).length;
  const marks = buildMarks(timelinePeople()[0] ?? "");
  const nGO = marks.filter((m) => m.kind === "gap" || m.status === "overlap").length;
  const rows = fileRows();
  const f = S.folder!;
  const filesRead = rows.filter((r) => r.status === "done").length, filesAll = rows.length + (f.skipped?.length ?? 0);
  const notRead = problems().map((p) => p.name);
  const pagesRead = Object.values(S.extraction?.pages ?? {}).filter((p) => !p.parse_failed).length;
  if (S.exFmt === "questions") {
    const qs = questions().filter((q) => q.include);
    return `<section class="letter" style="max-width:720px" aria-label="Questions letter"><p>${esc(greeting())}</p><p>${esc(LETTER_INTRO)}</p><ol>${qs.map((q) => `<li>${esc(q.text)}</li>`).join("")}</ol><p>Thank you.</p></section>`;
  }
  if (S.exFmt === "summary" || S.exFmt === "summarypdf") {
    const g = summaryGroups(valueRows(applyCorrections(S.extraction!, S.corrections), S.report!, S.reviews, f.manifest, S.corrections));
    const tbl = (h: string, xs: typeof g.confirmed) => xs.length ? `<h2 class="h-section">${h}</h2>${xs.slice(0, 8).map((x) => `<div class="small" style="border-top:1px solid var(--rule);padding-top:6px"><b>${esc(x.fact)}</b> · <span class="mono">${esc(x.value)}</span><br><span class="muted">${esc(x.where.slice(0, 3).join("; "))}${x.where.length > 3 ? ` and ${x.where.length - 3} more` : ""}</span></div>`).join("")}${xs.length > 8 ? `<span class="small muted">and ${xs.length - 8} more in the file</span>` : ""}` : "";
    return `<section class="sheet" aria-label="Case summary"><span class="small muted">${APP_NAME} case summary</span><h2 class="h-title">${esc(S.name)}</h2>
      <div class="kv"><span>Files read</span><b>${f.manifest.length}</b><span>Pages read</span><b>${f.pages.length}</b><span>Conflicts found</span><b>${items.length}</b></div>
      ${tbl("Confirmed in more than one document", g.confirmed)}${tbl("Appears in one document only", g.single)}</section>`;
  }
  if (S.exFmt === "csv") {
    const rowsC = valueRows(applyCorrections(S.extraction!, S.corrections), S.report!, S.reviews, f.manifest, S.corrections);
    return `<div class="ruled" style="overflow:auto"><table class="tbl"><thead><tr>${["fact", "value_as_printed", "date_iso", "status", "decision", "file", "page", "quote"].map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>
      ${rowsC.slice(0, 10).map((r) => `<tr><td>${esc(r.fact)}</td><td class="mono small">${esc(r.value)}</td><td class="mono small" style="white-space:nowrap">${esc(r.date_iso)}</td><td>${esc(r.status)}</td><td>${esc(r.decision)}</td><td class="mono small">${esc(r.file)}</td><td class="num">${esc(r.page)}</td><td class="small">${esc(r.quote)}</td></tr>`).join("")}</tbody></table></div>
      <p class="small muted title-row">First 10 of ${rowsC.length} rows ${tip("csv", "About the values file", "One row per value found, including values that were not flagged. Opens in any spreadsheet app.")}</p>`;
  }
  const date = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const page = (n: number, body: string) => `<section class="sheet" aria-label="Page ${n}">${body}<span class="grow"></span><span class="small muted mono" style="text-align:center;font-size:12px">Page ${n}</span></section>`;
  const cover = page(1, `<span class="small muted">${APP_NAME} report · prepared ${date}</span><h2 class="h-title">${esc(S.name)}</h2><span>${S.reviewer.trim() ? "Reviewed by " + esc(S.reviewer.trim()) : "Reviewer not named"}</span>
    <div class="kv"><span>Files read</span><b>${filesRead} of ${filesAll}</b><span>Pages read</span><b>${pagesRead} of ${f.pages.length}</b><span>Conflicts found</span><b>${items.length}</b><span>Real conflicts</span><b>${tally("real")}</b>
    <span>Explained</span><b>${tally("explained")}</b><span>Reading errors</span><b>${tally("reading_error")}</b><span>Not reviewed</span><b>${nOpen}</b><span>Gaps and overlaps</span><b>${nGO}</b></div>
    <div class="small" style="border:1px solid var(--rule);border-radius:2px;padding:10px 12px"><b>How to read this report.</b> Facts were read from the pages by software and compared by fixed rules. Every value is quoted with its file and page. Values not flagged are not guaranteed correct. Decisions are the reviewer’s. This report is not legal advice.</div>
    <span class="small">Not read: ${notRead.length ? esc(notRead.join(", ")) : "nothing, every file and page was read"}.</span>`);
  const conf = S.exSec.conflicts ? page(2, `<h2 class="h-section">1. Conflicts and decisions</h2>${items.slice(0, 4).map((i) => `<div class="stack" style="gap:2px;border-top:1px solid var(--rule);padding-top:8px"><div class="foot" style="justify-content:space-between"><b>${esc(i.title)}</b><span class="small">${i.decision ? REVIEW_LABEL[i.decision] : "Not reviewed"}</span></div>
    ${i.sources.slice(0, 3).map((s) => `<span class="small"><span class="mono">${esc(s.printed)}</span> · ${esc(s.file)}, ${esc(s.typeLine)}</span>`).join("")}${S.exSec.notes && S.reviews[i.key]?.note ? `<span class="small">Note: ${esc(S.reviews[i.key].note)}</span>` : ""}</div>`).join("")}${items.length > 4 ? `<span class="small muted">and ${items.length - 4} more in the file</span>` : ""}`) : "";
  const third = S.exSec.timeline || S.exSec.index ? page(3, `${S.exSec.timeline ? `<h2 class="h-section">2. Timeline</h2>${marks.slice(0, 6).map((m) => `<div class="small">${esc(m.facet)} · ${esc(m.title)} · ${esc(m.from)} to ${esc(m.to)} · ${esc(m.status)}</div>`).join("")}<span class="small muted">Hatched: no document covers the period. Dashed: documents disagree. Full table follows in the report.</span>` : ""}
    ${S.exSec.index ? `<h2 class="h-section">3. Source index</h2>${rows.slice(0, 8).map((r) => `<div class="foot small" style="justify-content:space-between"><span class="mono">${esc(r.name)}${r.type ? " · " + esc(r.type) : ""}</span><span>${r.status === "bad" ? "not read" : r.pages + (r.pages === 1 ? " page" : " pages")}</span></div>`).join("")}<span class="small muted">… ${Math.max(0, rows.length - 8)} more files</span>` : ""}`) : "";
  return `<div class="stack" style="gap:16px">${cover}${conf}${third}</div>`;
}

export function exportHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p></main>`;
  const nOpen = unreadCount();
  const label = { summarypdf: "Download case summary (.pdf)", summary: "Download case summary", word: "Download Word report", csv: "Download values (.csv)", questions: "Download questions (.docx)" }[S.exFmt];
  const nq = questions().filter((q) => q.include).length;
  const blocked = S.exFmt === "questions" && !nq;
  return `<div class="ex"><aside class="ex-side" aria-label="Export settings"><h1 class="h-display">Export</h1>
    <fieldset><legend class="eyebrow">What to export</legend><div class="opts">
    ${FORMATS.map((f) => `<label class="opt${S.exFmt === f.k ? " on" : ""}"><input type="radio" name="fmt" value="${f.k}" ${S.exFmt === f.k ? "checked" : ""}><span><b>${f.label}</b><br><span class="small muted">${f.help}</span></span></label>`).join("")}</div></fieldset>
    ${S.exFmt === "word" ? `<fieldset class="secs"><legend class="eyebrow">Sections</legend>
      ${SECTIONS.map(([k, l, locked]) => `<label><input type="checkbox" data-sec="${k}" ${locked || S.exSec[k as keyof typeof S.exSec] ? "checked" : ""} ${locked ? "disabled" : ""}>${l}${locked ? ` <span class="small muted">always included</span>` : ""}</label>`).join("")}</fieldset>
      <div class="stack" style="gap:4px"><span class="title-row" style="gap:2px"><label for="reviewer" class="lab">Reviewed by</label>${tip("reviewer", "About the reviewer name", "If left empty, the report says “Reviewer not named”.")}</span>
      <input class="input" id="reviewer" value="${esc(S.reviewer)}" placeholder="Your name, as it should appear" autocomplete="off"></div>` : ""}
    ${nOpen && S.exFmt !== "questions" ? `<div class="notebox warn">${SHAPE.warn()}<span><b>${nOpen} conflict${nOpen === 1 ? " is" : "s are"} not decided yet.</b> ${nOpen === 1 ? "It" : "They"} will be listed as Not reviewed. <button class="link" style="min-height:0;display:inline" data-action="go" data-tab="conflicts">Review ${nOpen === 1 ? "it" : "them"} first</button></span></div>` : ""}
    <button class="btn primary big" data-action="ex-download" ${blocked ? "disabled" : ""}>${blocked ? "Download questions (no questions included)" : label}</button>
    <span role="status" class="small muted">${S.exSaved ? `Saved ${esc(S.exSaved)} to your Downloads folder.` : ""}</span><div class="grow"></div></aside>
    <main class="ex-main" aria-label="Preview"><div class="eyebrow">Preview · ${S.exFmt === "summary" || S.exFmt === "summarypdf" ? "case summary, first part" : S.exFmt === "word" ? "Word report, first 3 pages" : S.exFmt === "csv" ? "values table" : "questions letter"}</div>${preview()}</main></div>`;
}

export async function exportAction(t: HTMLElement): Promise<void> {
  if (t.dataset.action === "ex-download") { S.exSaved = await runExport(S.exFmt); ctl.render(); }
  else if (t.dataset.action === "ex-summary") { S.exFmt = "summary"; S.exSaved = await runExport("summary"); ctl.render(); }
}
export function exportChange(t: HTMLInputElement): boolean {
  if (t.name === "fmt") { S.exFmt = t.value as typeof S.exFmt; S.exSaved = ""; ctl.render(); return true; }
  if (t.dataset.sec) { S.exSec[t.dataset.sec as keyof typeof S.exSec] = t.checked; S.exSaved = ""; ctl.render(); return true; }
  return false;
}
