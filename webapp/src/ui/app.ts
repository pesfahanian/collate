/**
 * The interface controller: shell (header, tabs, bands, dialogs), boot, reading, saving.
 * Plain DOM. Screens live in ./screens and only return HTML; every click goes through data-action below.
 */
import { analyze } from "../core/compare";
import type { Extraction } from "../core/types";
import { APP_NAME, ALLOW_REAL_FILES, READ_KEY, READER } from "../config";
import { loadFiles, loadSample, loadSampleExtraction, TooManyPages, type CaseFolder } from "../extract/files";
import { runExtraction } from "../extract/pipeline";
import { acquireTabLock, deleteCase, EXPIRY_DAYS, loadCase, patchMeta, purgeExpired, saveCase, storageAvailable, wipeEverything, type CaseMeta } from "../store/casestore";
import { ctl } from "./ctl";
import { applyCorrections } from "./derive";
import { esc, installTips, tip } from "./dom";
import { conflictsHtml, conflictsKey, conflictsAction, conflictsChange } from "./screens/conflicts";
import { exportHtml, exportAction, exportChange, runExport } from "./screens/exportscr";
import { filesHtml } from "./screens/files";
import { peopleHtml, peopleAction, valuesHtml } from "./screens/people";
import { questionsHtml, questionsAction, questionsChange } from "./screens/questions";
import { DIALOGS, startHtml, storeBand } from "./screens/start";
import { timelineHtml, timelineAction, timelineChange } from "./screens/timeline";
import { isSafari, langsLine, S, unreadCount, type Tab } from "./state";

let root: HTMLElement;

export function mount(el: HTMLElement): void {
  root = el;
  installTips(root);
  root.addEventListener("click", (e) => void onClick(e));
  root.addEventListener("change", onChange);
  root.addEventListener("dragover", (e) => { if (!ALLOW_REAL_FILES) return; if ((e.target as HTMLElement).closest("[data-drop]")) e.preventDefault(); });
  root.addEventListener("drop", onDrop);
  document.addEventListener("keydown", onKey);
  if (import.meta.env.DEV) void import("./devhook").then((m) => m.installDevHook());
  Object.assign(ctl, { render, persist, recompute, go, read, exportDocx, exportCsv, exportQuestions });
  render();
  void boot();
}

// ------------------------------------------------------------------ boot and saving
async function boot(): Promise<void> {
  if (!(await acquireTabLock())) { S.locked = true; S.boot = true; render(); return; }
  S.storeOn = await storageAvailable();
  if (!S.storeOn) { S.storeWarn = "fail"; S.boot = true; render(); return; }
  try {
    if (await purgeExpired()) S.notice = `The saved case was older than ${EXPIRY_DAYS} days and has been deleted.`;
    const c = await loadCase();
    if (c) {
      S.caseAt = c.meta.createdAt; S.name = c.meta.name;
      S.folder = { name: c.meta.name, manifest: c.meta.manifest, pages: c.pages, skipped: c.meta.skipped, sample: c.meta.sample };
      S.replay = c.meta.replay; S.reviews = c.meta.reviews ?? {}; S.reviewer = c.meta.reviewer ?? ""; S.stopped = c.meta.stopped ?? "";
      S.corrections = c.meta.corrections ?? []; S.resolved = c.meta.resolved ?? []; S.qedits = c.meta.qedits ?? {};
      S.qgreet = c.meta.qgreet ?? { open: "", close: "" };
      if (c.meta.extraction) { S.extraction = c.meta.extraction; recompute(); }
      let kept = false;
      try { kept = (await navigator.storage?.persisted?.()) === true || (await navigator.storage?.persist?.()) === true; } catch { kept = false; }
      S.storeWarn = kept ? "" : "maybe";
    }
  } catch (e) { S.fatal = "The saved case could not be opened (" + (e as Error).message + ")."; S.folder = null; S.caseAt = null; }
  S.boot = true;
  render();
}

/** Write a change to the saved case. A refusal from the browser is shown, never hidden. */
async function persist(patch: Partial<CaseMeta>): Promise<void> {
  if (S.caseAt == null || !S.storeOn) return;
  if (!(await patchMeta(patch))) { S.storeWarn = "fail"; render(); }
}

function recompute(): void {
  S.report = S.extraction && S.folder ? analyze(applyCorrections(S.extraction, S.corrections), S.folder.manifest) : null;
}

function go(t: Tab): void { S.tab = t; S.screen = "case"; S.editing = false; render(); window.scrollTo(0, 0); }

// ------------------------------------------------------------------ rendering
let softTimer = 0;
export function softRender(): void {
  if (softTimer) return;
  softTimer = window.setTimeout(() => {
    softTimer = 0;
    const a = document.activeElement as HTMLElement | null;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && root.contains(a)) return;   // never replace a field someone is typing in
    render();
  }, 400);
}

const fid = (el: Element | null): string => {
  if (!el) return "";
  const d = (el as HTMLElement).dataset ?? {};
  return el.id ? "#" + el.id : d.action ? [d.action, d.key, d.state, d.tab, d.i, d.id].filter(Boolean).join("|") : "";
};

function render(): void {
  const act = document.activeElement as HTMLElement | null;
  const want = act && root.contains(act) ? fid(act) : "";
  const scrolls = new Map<string, number>();
  root.querySelectorAll<HTMLElement>("[data-scroll]").forEach((e) => scrolls.set(e.dataset.scroll!, e.scrollTop));
  const winY = window.scrollY;
  root.innerHTML = `<div class="app">${S.screen === "start" || !S.folder ? startHtml() : caseHtml()}</div>${dialogHtml()}`;
  root.querySelectorAll<HTMLElement>("[data-scroll]").forEach((e) => { const y = scrolls.get(e.dataset.scroll!); if (y != null) e.scrollTop = y; });
  window.scrollTo(0, winY);
  if (want) {
    const el = [...root.querySelectorAll<HTMLElement>("[data-action],[id]")].find((x) => fid(x) === want);
    el?.focus({ preventScroll: true });
  }
  const dlg = root.querySelector<HTMLElement>(".dlg-cancel"); if (dlg && (S.pageView || (S.dialog && S.dialog !== "stop"))) dlg.focus();
}

function caseHtml(): string {
  const f = S.folder!;
  const pages = f.pages.length;
  const finished = !!S.extraction && !S.reading;
  const nOpen = unreadCount();
  const tabs: [Tab, string, string][] = [
    ["conflicts", "Conflicts", S.report ? (S.reading ? `${S.report.conflicts.length} so far` : `${nOpen} open`) : ""],
    ["timeline", "Timeline", ""], ["questions", "Questions for the client", ""], ["people", "People", ""], ["files", "Files", ""],
  ];
  const langs = langsLine();
  const screen = S.tab === "conflicts" ? conflictsHtml() : S.tab === "timeline" ? timelineHtml() : S.tab === "questions" ? questionsHtml()
    : S.tab === "people" ? peopleHtml() : S.tab === "values" ? valuesHtml() : S.tab === "export" ? exportHtml() : S.tab === "files" ? filesHtml() : conflictsHtml();
  const still = S.reading && S.tab !== "files" && S.progress?.at ? (() => { const a = S.progress!.at!; return `<div class="band ok" role="status"><b>Still reading</b><span class="mono small muted">File ${a.fileIndex} of ${a.fileCount} · ${esc(a.file)} · page ${a.page} of ${a.filePages}</span>
    <span class="grow">Conflicts from finished files are ready. New ones will be added to the list.</span><button class="link small" style="min-height:28px;font-size:13px" data-action="go" data-tab="files">See progress</button></div>`; })() : "";
  return `<header class="hdr"><button class="brand" data-action="home" aria-label="${APP_NAME}, start page"><img class="brand-mk" src="/logo.svg" alt="" width="22" height="22">${APP_NAME}</button><span class="sep" aria-hidden="true"></span>
    <input class="casename" id="casename" aria-label="Case name, from the folder name" value="${esc(S.name)}">
    ${f.sample ? `<span class="tag">Sample case, fictional</span>` : ""}<span class="grow"></span>
    ${S.storeWarn === "maybe" || isSafari ? `<span class="small muted keep">Kept in this browser only</span>${tip("keep", "About saving this case", "This browser has not promised to keep the case. It can clear it if space runs low or you clear site data. Export your report before you close the page. Closing the case deletes it.", true)}` : ""}
    <span class="small muted mono">${f.manifest.length} files · ${pages} pages${langs ? `</span><span class="small muted">${esc(langs)}` : ""}</span>
    ${finished ? `<button class="btn" data-action="go" data-tab="export" ${S.tab === "export" ? 'aria-current="page"' : ""}>Export</button>` : `<span class="btn" aria-disabled="true">Export after reading</span>`}
    <button class="btn" data-action="ask" data-dlg="close">Close case</button></header>
    <nav class="tabs" aria-label="Case sections">${tabs.map(([k, l, n]) => `<button class="tab" data-action="go" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ""}>${l}${n ? ` <span class="n">${n}</span>` : ""}</button>`).join("")}</nav>
    ${S.storeWarn === "fail" ? storeBand() : ""}${still}${screen}`;
}

function dialogHtml(): string {
  if (S.pageView) {
    const pg = S.folder?.pages.find((p) => p.id === S.pageView!.page);
    const id = S.pageView.page, doc = S.folder?.manifest.find((d) => d.id === id.split("_p")[0]);
    return `<div class="scrim" data-scrim><div class="dlg" style="width:760px;max-height:92vh" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <div class="dlg-head"><h2 class="h-section" id="dlg-title"><span class="mono" style="font-weight:500">${esc(doc?.file ?? id)}</span> <span class="muted" style="font-weight:400">· page <span class="mono">${id.split("_p")[1]}</span></span></h2><button class="btn sm dlg-cancel" data-action="close-page">Close</button></div>
      ${S.pageView.quote ? `<div class="quote" style="border-top:0;padding-top:0">Quote: <q>${esc(S.pageView.quote)}</q></div>` : ""}
      <div class="well" style="max-height:70vh">${pg ? `<img src="${pg.url}" alt="${esc(doc?.file ?? id)}, page ${id.split("_p")[1]}" style="width:100%">` : `<span class="muted">Page image not available.</span>`}</div></div></div>`;
  }
  if (!S.dialog || S.dialog === "stop") return "";
  const d = DIALOGS[S.dialog];
  return `<div class="scrim" data-scrim><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby="dlg-text">
    <h2 class="h-title" id="dlg-title">${d.title}</h2><p id="dlg-text">${d.text}</p>
    <div class="acts">${d.canExport && S.report ? `<button class="link" data-action="dialog-export">Export report first</button>` : ""}<span class="grow"></span>
    <button class="btn dlg-cancel" data-action="dialog-cancel">Cancel</button><button class="btn primary" data-action="dialog-confirm">${d.confirm}</button></div></div></div>`;
}

// ------------------------------------------------------------------ events
async function onClick(e: MouseEvent): Promise<void> {
  const el = e.target as HTMLElement;
  if (el.hasAttribute("data-scrim") && (S.dialog || S.pageView)) { S.dialog = null; S.pageView = null; render(); return; }
  const t = el.closest<HTMLElement>("[data-action]");
  if (!t || t.hasAttribute("disabled") || t.getAttribute("aria-disabled") === "true") return;
  const a = t.dataset.action!;
  if (a === "go") go(t.dataset.tab as Tab);
  else if (a === "home") { S.screen = "start"; S.deleted = ""; render(); }
  else if (a === "ask") { S.dialog = t.dataset.dlg as typeof S.dialog; render(); }
  else if (a === "close-page") { S.pageView = null; render(); }
  else if (a === "dialog-cancel") { S.dialog = null; render(); }
  else if (a === "dialog-export") { await exportDocx(); }
  else if (a === "dialog-confirm") await confirmDialog(t);
  else if (a === "dismiss-notice") { S.notice = ""; render(); }
  else if (a === "try-again") { const ok = await acquireTabLock(); if (ok) location.reload(); else { const x = document.getElementById("tried"); if (x) x.textContent = "Checked again. The case is still open in another tab."; } }
  else if (a === "read") await read();
  else if (a === "stop-now") { S.dialog = null; S.abort?.abort(); }
  else if (a === "keep-reading") { S.dialog = null; render(); }
  else if (a === "open-sample") await openSample();
  else if (a === "choose") { /* the label opens the file chooser */ }
  else if (await conflictsAction(t, e)) return;
  else if (await questionsAction(t)) return;
  else if (timelineAction(t) || peopleAction(t)) return;
  else await exportAction(t);
}

function onChange(e: Event): void {
  const t = e.target as HTMLInputElement;
  if (t.id === "casename") { S.name = t.value.trim() || S.name; void persist({ name: S.name }); }
  else if (t.id === "folder") { if (ALLOW_REAL_FILES) void takeFiles(Array.from(t.files ?? [])); }
  else if (t.id === "reviewer") { S.reviewer = t.value; void persist({ reviewer: t.value }); }
  else if (conflictsChange(t)) return;
  else if (timelineChange(t) || exportChange(t)) return;
  else questionsChange(t);
}

function onDrop(e: DragEvent): void {
  if (!ALLOW_REAL_FILES || !(e.target as HTMLElement).closest("[data-drop]")) return;
  e.preventDefault();
  void takeFiles(Array.from(e.dataTransfer?.files ?? []));
}

function onKey(e: KeyboardEvent): void {
  if (e.key === "Escape" && S.pageView) { S.pageView = null; render(); return; }
  if (e.key === "Escape" && S.dialog && S.dialog !== "stop") { S.dialog = null; render(); return; }
  if (e.key === "Tab" && (S.pageView || (S.dialog && S.dialog !== "stop"))) { trapFocus(e); return; }
  if (S.dialog || S.pageView || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target as HTMLElement).tagName;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  if (S.tab === "conflicts" && S.screen === "case") conflictsKey(e);
}

function trapFocus(e: KeyboardEvent): void {
  const box = root.querySelector<HTMLElement>(".dlg"); if (!box) return;
  const f = [...box.querySelectorAll<HTMLElement>("button,a[href],input")].filter((x) => !x.hasAttribute("disabled"));
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

async function confirmDialog(btn: HTMLElement): Promise<void> {
  const d = S.dialog; btn.setAttribute("disabled", "");
  S.abort?.abort();
  if (d === "close") await deleteCase(); else await wipeEverything();
  const store = d !== "close" ? await storageAvailable() : S.storeOn;
  S.folder?.pages.forEach((p) => URL.revokeObjectURL(p.url));
  Object.assign(S, {
    folder: null, caseAt: null, name: "", extraction: null, report: null, reviews: {}, corrections: [], resolved: [], qedits: {}, qgreet: { open: "", close: "" },
    reviewer: "", stopped: "", replay: false, reading: false, progress: null, abort: null, limit: "", tab: "conflicts", screen: "start", dialog: null,
    sel: "", srcSel: 0, hist: [], summary: false, editing: false, fatal: "", notice: "", error: "", status: "", storeOn: store, storeWarn: store ? "" : "fail",
    deleted: d === "reset" ? "The saved case was deleted. You can start a new one." : d === "close" ? "The case was deleted from this browser." : "Everything was deleted from this browser.",
  });
  render();
}

// ------------------------------------------------------------------ cases
async function takeFiles(files: File[]): Promise<void> {
  if (!files.length || S.caseAt != null || !S.boot) return;
  S.error = ""; S.deleted = "";
  try {
    const folder = await loadFiles(files, (m) => { S.status = m; const st = document.getElementById("filestatus"); if (st) st.textContent = m; });
    S.status = "";
    if (!folder.pages.length) { S.noRead = folder.skipped; render(); return; }
    S.noRead = [];
    await createCase(folder);
    await read();
    return;
  } catch (err) { S.status = ""; S.error = err instanceof TooManyPages ? err.message : "Could not read the files: " + (err as Error).message; }
  render();
}

/** Save the new case, read it back, and ask the browser to keep it. Any failure is shown, and the case still works in memory. */
async function createCase(folder: CaseFolder, replay = false): Promise<void> {
  const meta: CaseMeta = {
    name: folder.name, createdAt: Date.now(), sample: !!folder.sample, replay, manifest: folder.manifest, skipped: folder.skipped,
    pageIds: folder.pages.map((p) => p.id), extraction: null, stopped: "", reviews: {}, reviewer: "",
  };
  Object.assign(S, { folder, name: folder.name, caseAt: meta.createdAt, reviews: {}, reviewer: "", extraction: null, report: null, stopped: "", replay,
    corrections: [], resolved: [], qedits: {}, qgreet: { open: "", close: "" }, sel: "", limit: "" });
  if (!S.storeOn) { S.storeWarn = "fail"; return; }
  const r = await saveCase(meta, folder.pages);
  S.storeWarn = !r.ok ? "fail" : r.persistent ? "" : "maybe";
}

async function openSample(): Promise<void> {
  try {
    S.error = ""; S.deleted = ""; S.status = "Loading the sample";
    render();
    const folder = await loadSample();
    S.status = "";
    if (READ_KEY) { await createCase(folder); await read(); return; }
    // No reading key in this build: show the stored reading of the sample, and say so.
    const ex = await loadSampleExtraction();
    await createCase(folder, true);
    S.extraction = ex; S.stopped = ""; recompute(); S.tab = "conflicts"; S.screen = "case";
    void persist({ extraction: ex, stopped: "", replay: true });
    render();
  } catch (err) { S.status = ""; S.error = "Could not load the sample: " + (err as Error).message; render(); }
}

export async function read(): Promise<void> {
  const folder = S.folder; if (!folder) return;
  if (!READ_KEY) { S.limit = "down"; S.tab = "files"; S.screen = "case"; render(); return; }
  S.reading = true; S.limit = ""; S.stopped = ""; S.replay = false; S.tab = "files"; S.screen = "case"; S.progress = null;
  S.abort = new AbortController(); render();
  const res = await runExtraction(folder, {
    spec: READER, key: READ_KEY, pagesPerCall: 3, paceMs: 250, signal: S.abort.signal,
    onProgress: (p) => { S.progress = p; S.extraction = { pages: p.partial ?? {} } as Extraction; recompute(); softRender(); },
  });
  S.abort = null; S.reading = false; S.extraction = res.extraction; S.stopped = res.stopped ?? "";
  S.limit = /Daily quota/.test(S.stopped) ? "quota" : /unavailable|rejected|ZDR|not answering/.test(S.stopped) ? "down" : "";
  recompute();
  void persist({ extraction: res.extraction, stopped: S.stopped, replay: false });
  render();
}

// ------------------------------------------------------------------ exports
async function exportDocx(): Promise<void> { await runExport("word", true); }
function exportCsv(): void { void runExport("csv"); }
async function exportQuestions(): Promise<void> { await runExport("questions"); }
