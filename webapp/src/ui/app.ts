/**
 * The whole interface: Start -> Running -> Results (Conflicts / Timeline / Questions / Files), with a page viewer.
 * Plain DOM, no framework. Inputs are never re-rendered while typing; only derived parts are updated.
 * Visual design is deliberately plain and lives in styles.css (tokens), so a real design can replace it without touching logic.
 */
import { analyze } from "../core/compare";
import type { Conflict, Extraction, Report } from "../core/types";
import { buildCsv, download } from "../export/csv";
import { buildDocx } from "../export/docx";
import { sha256 } from "../extract/cache";
import { loadFiles, loadSample, loadSampleExtraction, type CaseFolder } from "../extract/files";
import { runExtraction, type Progress } from "../extract/pipeline";
import { PROMPT_VERSION } from "../extract/prompt";
import { zdrOn } from "../extract/providers";
import { conflictKey, loadReviews, REVIEW_LABEL, saveReviews, type Review, type ReviewState } from "./review";
import { describeService } from "./service";

type Tab = "conflicts" | "timeline" | "questions" | "files";
interface State {
  view: "start" | "running" | "results";
  spec: string; key: string; synthetic: boolean;
  folder: CaseFolder | null; status: string; error: string;
  log: Progress[]; progress: Progress | null; abort: AbortController | null;
  extraction: Extraction | null; report: Report | null; stopped: string;
  tab: Tab; reviews: Record<string, Review>; caseKey: string;
  viewer: { page: string; quote: string } | null; replay: boolean;
}

// The first entry is the default reader (benchmark, HANDOVER.md step 5); the second is the fallback.
const SUGGESTED = ["openrouter:google/gemini-3.5-flash-lite", "openrouter:openai/gpt-5.4-mini", "openrouter:anthropic/claude-haiku-5.5", "gemini:gemini-3.5-flash-lite", "gemini:gemini-3.6-flash"];
const LABEL: Record<string, string> = {
  date_of_birth: "Date of birth", marriage_date: "Marriage date", entry_date: "Entry into the U.S.", passport_number: "Passport number",
  place_of_birth: "Place of birth", mother_name: "Mother's name", full_name: "Name", child: "Children listed",
  employment: "Employment dates", residence: "Address / residence",
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

const S: State = {
  view: "start", spec: safeGet("fa:spec") || SUGGESTED[0], key: "", synthetic: false, folder: null, status: "", error: "",
  log: [], progress: null, abort: null, extraction: null, report: null, stopped: "", tab: "conflicts", reviews: {}, caseKey: "", viewer: null, replay: false,
};
let root: HTMLElement;

export function mount(el: HTMLElement): void {
  root = el;
  root.addEventListener("click", onClick);
  root.addEventListener("change", onChange);
  root.addEventListener("input", onInput);
  root.addEventListener("dragover", (e) => { if ((e.target as HTMLElement).closest("[data-drop]")) e.preventDefault(); });
  root.addEventListener("drop", onDrop);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.viewer) { S.viewer = null; renderViewer(); } });
  render();
}

// ------------------------------------------------------------------ helpers
const pageLabel = (pid: string): string => {
  const doc = pid.split("_p")[0], n = pid.split("_p")[1];
  const f = S.folder?.manifest.find((d) => d.id === doc)?.file ?? doc;
  return `${f} p.${n}`;
};
const pageBtn = (pid: string, quote = "") =>
  `<button class="pagelink" data-action="view-page" data-page="${esc(pid)}" data-quote="${esc(quote)}">${esc(pageLabel(pid))}</button>`;
const unverified = (c: number) => (c < 0.6 ? ` <span class="chip warn" title="The model marked this reading as hard to read">unverified</span>` : "");

function setSpec(v: string) { S.spec = v; safeSet("fa:spec", v); }
function canRun(): boolean { return !!(S.folder && S.folder.pages.length && S.key.trim() && S.spec.includes(":") && S.synthetic); }

// ------------------------------------------------------------------ views
function render(): void {
  root.innerHTML = (S.view === "start" ? startView() : S.view === "running" ? runningView() : resultsView()) + `<div id="viewer"></div>`;
  renderViewer();
}

function startView(): string {
  const svc = describeService(S.spec);
  const n = S.folder ? S.folder.pages.length : 0;
  return `
  <header class="top"><div><span class="brand">Fact Audit</span><span class="tag">working name</span></div><span class="badge">Demo: synthetic files only</span></header>
  <main class="wrap">
    <h1>Find the conflicts between documents before the government does.</h1>
    <p class="lead">Drop a case folder. An AI model copies the facts from each page, with the exact quote. Plain code then compares them across documents. You decide what is real. Every value links back to its page.</p>

    <section class="card" aria-labelledby="s1"><h2 id="s1">1. Who reads the pages</h2>
      <label class="field"><span>Reader (one setting)</span>
        <input id="spec" list="specs" value="${esc(S.spec)}" spellcheck="false" autocomplete="off">
        <datalist id="specs">${SUGGESTED.map((s) => `<option value="${esc(s)}">`).join("")}</datalist></label>
      <label class="field"><span>API key (stays in this tab's memory; never stored, never in a URL)</span>
        <input id="key" type="password" value="${esc(S.key)}" autocomplete="off" spellcheck="false" placeholder="paste your key"></label>
      <div id="svc" class="svc ${svc.tone}">${svcHtml()}</div>
    </section>

    <section class="card" aria-labelledby="s2"><h2 id="s2">2. The files</h2>
      <div class="drop" data-drop tabindex="0">
        <p><strong>Drop images or PDFs here</strong> or choose them:</p>
        <p><label class="btn secondary">Choose files<input id="files" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" hidden></label>
           <label class="btn secondary">Choose a folder<input id="folder" type="file" webkitdirectory multiple hidden></label></p>
        <p class="muted">JPEG, PNG, WebP and PDF. Word files are not supported yet.</p>
      </div>
      <p id="filestatus" class="muted">${esc(S.status) || (n ? `${n} pages from ${S.folder!.manifest.length} files ready.` : "No files yet.")}</p>
      ${S.folder?.skipped.length ? `<p class="warnline">Skipped: ${esc(S.folder.skipped.join("; "))}</p>` : ""}
      <label class="check"><input id="synthetic" type="checkbox" ${S.synthetic ? "checked" : ""}> These are synthetic or sample files. They are not real client documents.</label>
      ${S.error ? `<p class="errline">${esc(S.error)}</p>` : ""}
      <div class="actions"><button class="btn primary" id="run" data-action="run" ${canRun() ? "" : "disabled"}>Read the pages and audit</button></div>
    </section>

    <section class="card" aria-labelledby="s3"><h2 id="s3">Or try the sample case</h2>
      <p>A fictional 64-page folder with planted inconsistencies. No key needed to look around.</p>
      <div class="actions"><button class="btn secondary" data-action="open-sample">Open the sample results (no key)</button>
      <button class="btn secondary" id="runsample" data-action="run-sample" ${S.key.trim() && S.spec.includes(":") ? "" : "disabled"}>Run the reader live on the sample</button></div>
    </section>

    <section class="card plain"><h2>What this does and does not do</h2><ul>
      <li>It lists differences between records. It does not give legal advice, cite law or score a case.</li>
      <li>The reader can miss a sentence or misread a character. Low-confidence readings are labelled <em>unverified</em>. Handwriting and non-Latin scripts have not been tested.</li>
      <li>Measured so far: synthetic documents only, about nine in ten planted conflicts found, no real client files.</li>
    </ul></section>
  </main>`;
}

function svcHtml(): string {
  const svc = describeService(S.spec);
  return `<strong>${esc(svc.name)}</strong><ul>${svc.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
}

function runningView(): string {
  const p = S.progress;
  const pct = p && p.callsTotal ? Math.round((p.callsDone / p.callsTotal) * 100) : 0;
  return `
  <header class="top"><div><span class="brand">Fact Audit</span></div><span class="badge">${esc(S.spec)} · ${zdrOn(S.spec) ? "ZDR on" : "direct"}</span></header>
  <main class="wrap"><h1>Reading the pages…</h1>
    <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div id="barfill" style="width:${pct}%"></div></div>
    <p id="progtext" class="muted">${p ? `${p.callsDone} of ${p.callsTotal} requests · ${p.pagesDone} of ${p.pagesTotal} pages` : "Starting…"}</p>
    <div class="actions"><button class="btn secondary" data-action="stop">Stop (what is read is kept)</button></div>
    <pre id="log" class="log" aria-live="polite">${esc(S.log.slice(-200).map((l) => l.line).join("\n"))}</pre>
  </main>`;
}

function updateRunning(): void {
  const p = S.progress; if (!p) return;
  const pct = p.callsTotal ? Math.round((p.callsDone / p.callsTotal) * 100) : 0;
  (document.getElementById("barfill") as HTMLElement | null)?.setAttribute("style", `width:${pct}%`);
  const t = document.getElementById("progtext"); if (t) t.textContent = `${p.callsDone} of ${p.callsTotal} requests · ${p.pagesDone} of ${p.pagesTotal} pages`;
  const log = document.getElementById("log"); if (log) { log.textContent = S.log.slice(-200).map((l) => l.line).join("\n"); log.scrollTop = log.scrollHeight; }
}

function resultsView(): string {
  const r = S.report!, s = r.summary, ex = S.extraction!;
  const reviewed = r.conflicts.filter((c) => (S.reviews[conflictKey(c)]?.state ?? "") !== "").length;
  const tabs: [Tab, string][] = [["conflicts", `Conflicts (${r.conflicts.length})`], ["timeline", "Timeline"], ["questions", "Questions"], ["files", "Files"]];
  const readPages = Object.values(ex.pages).filter((p) => !p.parse_failed).length;
  return `
  <header class="top"><div><span class="brand">Fact Audit</span><span class="tag">${esc(S.folder?.name ?? "")}</span></div>
    <div class="topr"><span class="badge">${esc(String(ex.model ?? "stored reading"))}${ex.zdr ? " · ZDR on" : ""}</span>
    <button class="btn secondary" data-action="new-case">New case</button></div></header>
  <main class="wrap">
    ${S.replay ? `<p class="note">Showing a stored reading of the synthetic sample (no model was called). Decisions you mark stay in this browser.</p>` : ""}
    ${S.stopped ? `<p class="warnline">${esc(S.stopped)} <button class="btn secondary" data-action="run-again">Continue reading</button></p>` : ""}
    <div class="stats">
      <div><b>${s.conflicts}</b><span>conflicts${s.high ? ` (${s.high} high)` : ""}</span></div>
      <div><b>${s.needs_look}</b><span>to eyeball</span></div>
      <div><b>${s.gaps}</b><span>timeline gaps</span></div>
      <div><b>${s.people}</b><span>name groups</span></div>
      <div><b>${readPages}/${S.folder?.pages.length ?? s.pages}</b><span>pages read</span></div>
      <div><b>${reviewed}/${r.conflicts.length}</b><span>reviewed</span></div>
    </div>
    <p class="muted">An AI model copied the facts; plain code compared them; you decide. A reading can be wrong, so check the page. This lists differences between records and is not legal advice.</p>
    <nav class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? "on" : ""}" data-action="tab" data-tab="${k}">${l}</button>`).join("")}</nav>
    <div class="exports"><button class="btn secondary" data-action="export-csv">Export CSV</button><button class="btn secondary" data-action="export-docx">Export Word</button></div>
    <section id="tabbody">${S.tab === "conflicts" ? conflictsHtml(r) : S.tab === "timeline" ? timelineHtml(r) : S.tab === "questions" ? questionsHtml(r) : filesHtml()}</section>
  </main>`;
}

function conflictsHtml(r: Report): string {
  if (!r.conflicts.length) return `<p class="card">No conflicts found between the pages that were read. That is not proof the records agree: the reader can miss facts.</p>`;
  return r.conflicts.map((c) => conflictCard(c)).join("");
}

function conflictCard(c: Conflict): string {
  const key = conflictKey(c);
  const rv = S.reviews[key] ?? { state: "" as ReviewState, note: "" };
  const states: ReviewState[] = ["real", "explained", "reading_error"];
  return `
  <article class="card conflict sev-${c.severity} ${rv.state ? "done" : ""}" data-key="${esc(key)}">
    <div class="chead"><h3>${esc(c.id)} · ${esc(LABEL[c.category] ?? c.category)}${c.person ? ` <span class="muted">(${esc(c.person)})</span>` : ""}</h3>
      <div><span class="chip sev">${esc(c.severity)}</span>${c.status === "needs_look" ? `<span class="chip warn">please eyeball</span>` : ""}<span class="chip">${esc(c.kind.replace(/_/g, " "))}</span></div></div>
    <div class="versions">${c.classes.map((k) => `
      <div class="ver"><div class="val">${esc(k.value)}${unverified(k.min_confidence)}</div>
        <blockquote>${esc(k.quote)}</blockquote>
        <div class="pages">${k.pages.map((p) => pageBtn(p, k.quote)).join(" ")}</div></div>`).join("")}</div>
    <p class="q"><strong>Question for the client:</strong> ${esc(c.question)}</p>
    <div class="review" role="group" aria-label="Your decision">${states.map((st) =>
      `<button class="seg ${rv.state === st ? "on" : ""}" data-action="review" data-key="${esc(key)}" data-state="${st}" aria-pressed="${rv.state === st}">${REVIEW_LABEL[st]}</button>`).join("")}
      <input class="note" data-note="${esc(key)}" value="${esc(rv.note)}" placeholder="Note (optional)" aria-label="Note"></div>
  </article>`;
}

function timelineHtml(r: Report): string {
  const rows: { date: string; html: string }[] = r.timeline.map((e) => ({
    date: e.date,
    html: `<tr class="${e.disputed ? "disp" : ""}"><td>${esc(e.date)}</td><td>${esc(e.label)}${e.disputed ? ` <span class="chip warn">disputed</span>` : ""}</td><td>${esc(e.who)}</td><td>${e.pages.map((p) => pageBtn(p)).join(" ")}</td></tr>`,
  }));
  for (const g of r.gaps) rows.push({ date: g.start, html: `<tr class="gap"><td>${esc(g.start)}</td><td colspan="3"><strong>Gap until ${esc(g.end)} (${g.days} days):</strong> no documented address.</td></tr>` });
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return `<div class="card tablewrap"><table><thead><tr><th>Date</th><th>Event</th><th>Who</th><th>Pages</th></tr></thead><tbody>${rows.map((x) => x.html).join("")}</tbody></table></div>`;
}

function questionsHtml(r: Report): string {
  const items = r.conflicts.map((c) => ({ c, off: (S.reviews[conflictKey(c)]?.state ?? "") === "reading_error" }));
  return `<div class="card"><div class="actions"><button class="btn secondary" data-action="copy-questions">Copy all</button></div>
    <ol class="qs">${items.map(({ c, off }) => `<li class="${off ? "off" : ""}">${esc(c.question)}${off ? ` <span class="chip">marked as reading error</span>` : ""}</li>`).join("")}
    ${r.gaps.map((g) => `<li>${esc(g.question)}</li>`).join("")}</ol></div>`;
}

function filesHtml(): string {
  const f = S.folder, ex = S.extraction!;
  if (!f) return "";
  return `<div class="card">${f.manifest.map((d) => {
    const pgs = f.pages.filter((p) => p.doc === d.id);
    return `<div class="filerow"><div><strong>${esc(d.file)}</strong> <span class="muted">${pgs.length} page${pgs.length === 1 ? "" : "s"}</span></div>
      <div class="thumbs">${pgs.map((p) => {
        const r = ex.pages[p.id];
        const bad = !r ? "not read" : r.parse_failed ? "could not be read" : r.legible === false ? "unreadable" : "";
        return `<button class="thumb ${bad ? "bad" : ""}" data-action="view-page" data-page="${esc(p.id)}" data-quote="" title="${esc(p.id)}${bad ? " - " + bad : ""}"><img src="${p.url}" alt="${esc(p.id)}" loading="lazy">${bad ? `<span>${bad}</span>` : ""}</button>`;
      }).join("")}</div></div>`;
  }).join("")}</div>`;
}

function renderViewer(): void {
  const el = document.getElementById("viewer"); if (!el) return;
  if (!S.viewer) { el.innerHTML = ""; return; }
  const pg = S.folder?.pages.find((p) => p.id === S.viewer!.page);
  const facts = S.extraction?.pages[S.viewer.page]?.facts ?? [];
  el.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Page viewer"><div class="mbox">
    <div class="mhead"><strong>${esc(pageLabel(S.viewer.page))}</strong><button class="btn secondary" data-action="close-viewer">Close</button></div>
    ${S.viewer.quote ? `<p class="quote">“${esc(S.viewer.quote)}”</p>` : ""}
    <div class="mbody">${pg ? `<img src="${pg.url}" alt="${esc(pageLabel(S.viewer.page))}">` : `<p class="muted">Page image not available.</p>`}
      <div class="read"><h4>What was read from this page</h4>${facts.length ? `<ul>${facts.map((f) => `<li><b>${esc(f.attribute)}</b>: ${esc(f.value)}${f.start || f.end ? ` (${esc(f.start ?? "")} – ${esc(f.end ?? "")})` : ""}${unverified(f.confidence)}</li>`).join("")}</ul>` : `<p class="muted">No facts read from this page.</p>`}</div></div>
  </div></div>`;
  (el.querySelector("[data-action=close-viewer]") as HTMLElement | null)?.focus();
}

// ------------------------------------------------------------------ actions
async function onClick(e: MouseEvent): Promise<void> {
  const t = (e.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
  if (!t) { if ((e.target as HTMLElement).classList.contains("modal")) { S.viewer = null; renderViewer(); } return; }
  const a = t.dataset.action;
  if (a === "tab") { S.tab = t.dataset.tab as Tab; render(); }
  else if (a === "view-page") { S.viewer = { page: t.dataset.page!, quote: t.dataset.quote ?? "" }; renderViewer(); }
  else if (a === "close-viewer") { S.viewer = null; renderViewer(); }
  else if (a === "review") { setReview(t.dataset.key!, t.dataset.state as ReviewState); }
  else if (a === "new-case") { S.view = "start"; S.report = null; S.extraction = null; S.folder = null; S.status = ""; S.stopped = ""; S.replay = false; render(); }
  else if (a === "stop") { S.abort?.abort(); }
  else if (a === "run") { if (canRun()) await startRun(S.folder!); }
  else if (a === "run-again") { if (S.folder && S.key.trim()) await startRun(S.folder); else { S.view = "start"; S.error = "Enter your key to continue reading."; render(); } }
  else if (a === "open-sample") { await openSample(); }
  else if (a === "run-sample") { await runSample(); }
  else if (a === "export-csv") { download("fact-audit-conflicts.csv", buildCsv(S.report!, S.reviews), "text/csv;charset=utf-8"); }
  else if (a === "export-docx") { await exportDocx(); }
  else if (a === "copy-questions") { await copyQuestions(t); }
}

function onInput(e: Event): void {
  const t = e.target as HTMLInputElement;
  if (t.id === "spec") { setSpec(t.value); const s = document.getElementById("svc"); if (s) { s.className = "svc " + describeService(S.spec).tone; s.innerHTML = svcHtml(); } updateRunButtons(); }
  else if (t.id === "key") { S.key = t.value; updateRunButtons(); }
}

function onChange(e: Event): void {
  const t = e.target as HTMLInputElement;
  if (t.id === "synthetic") { S.synthetic = t.checked; updateRunButtons(); }
  else if (t.id === "files" || t.id === "folder") { void takeFiles(Array.from(t.files ?? [])); }
  else if (t.dataset.note !== undefined) { const key = t.dataset.note; const cur = S.reviews[key] ?? { state: "" as ReviewState, note: "" }; S.reviews[key] = { ...cur, note: t.value }; saveReviews(S.caseKey, S.reviews); }
}

function onDrop(e: DragEvent): void {
  if (!(e.target as HTMLElement).closest("[data-drop]")) return;
  e.preventDefault();
  void takeFiles(Array.from(e.dataTransfer?.files ?? []));
}

function updateRunButtons(): void {
  const run = document.getElementById("run") as HTMLButtonElement | null; if (run) run.disabled = !canRun();
  const rs = document.getElementById("runsample") as HTMLButtonElement | null; if (rs) rs.disabled = !(S.key.trim() && S.spec.includes(":"));
}

async function takeFiles(files: File[]): Promise<void> {
  if (!files.length) return;
  S.error = "";
  const st = document.getElementById("filestatus");
  try {
    S.folder = await loadFiles(files, (m) => { S.status = m; if (st) st.textContent = m; });
    S.caseKey = (await sha256(S.folder.pages.map((p) => p.hash).join(","))).slice(0, 16);
    S.status = "";
  } catch (err) { S.error = "Could not read the files: " + (err as Error).message; }
  render();
}

function setReview(key: string, state: ReviewState): void {
  const cur = S.reviews[key] ?? { state: "" as ReviewState, note: "" };
  S.reviews[key] = { ...cur, state: cur.state === state ? "" : state };   // click again to clear
  saveReviews(S.caseKey, S.reviews);
  render();
}

async function startRun(folder: CaseFolder): Promise<void> {
  S.view = "running"; S.log = []; S.progress = null; S.error = ""; S.replay = false;
  S.abort = new AbortController();
  render();
  const res = await runExtraction(folder, {
    spec: S.spec.trim(), key: S.key.trim(), pagesPerCall: 3, paceMs: 1500, signal: S.abort.signal,
    onProgress: (p) => { S.progress = p; S.log.push(p); updateRunning(); },
  });
  S.abort = null;
  finishWith(folder, res.extraction, res.stopped ?? "");
}

function finishWith(folder: CaseFolder, extraction: Extraction, stopped: string): void {
  S.folder = folder; S.extraction = extraction; S.stopped = stopped;
  S.report = analyze(extraction, folder.manifest);
  S.reviews = loadReviews(S.caseKey);
  S.tab = "conflicts"; S.view = "results";
  render();
}

async function openSample(): Promise<void> {
  try {
    S.error = ""; S.status = "Loading the sample…";
    const folder = await loadSample(); S.caseKey = "sample";
    const ex = await loadSampleExtraction();
    S.replay = true;
    finishWith(folder, ex, "");
  } catch (err) { S.view = "start"; S.error = "Could not load the sample: " + (err as Error).message; render(); }
}

async function runSample(): Promise<void> {
  try { S.error = ""; const folder = await loadSample(); S.caseKey = "sample"; await startRun(folder); }
  catch (err) { S.view = "start"; S.error = "Could not run the sample: " + (err as Error).message; render(); }
}

async function exportDocx(): Promise<void> {
  const ex = S.extraction!;
  const blob = await buildDocx(S.report!, S.reviews, {
    caseName: S.folder?.name ?? "Case", model: String(ex.model ?? ""), zdr: !!ex.zdr, sample: !!S.folder?.sample,
    pagesRead: Object.values(ex.pages).filter((p) => !p.parse_failed).length, pagesTotal: S.folder?.pages.length ?? S.report!.summary.pages,
  });
  download("fact-audit.docx", blob, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

async function copyQuestions(btn: HTMLElement): Promise<void> {
  const r = S.report!;
  const lines = [
    ...r.conflicts.filter((c) => (S.reviews[conflictKey(c)]?.state ?? "") !== "reading_error").map((c, i) => `${i + 1}. ${c.question}`),
    ...r.gaps.map((g) => `- ${g.question}`),
  ];
  try { await navigator.clipboard.writeText(lines.join("\n\n")); btn.textContent = "Copied"; } catch { btn.textContent = "Copy failed"; }
  setTimeout(() => { btn.textContent = "Copy all"; }, 1500);
}

export const __version = PROMPT_VERSION;
