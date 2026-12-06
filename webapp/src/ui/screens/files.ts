import { AMBER, esc, SHAPE, tip } from "../dom";
import { langName, S } from "../state";
import { ageLine } from "./start";

export type FileStatus = "done" | "now" | "wait" | "bad";
export interface FileRow { id: string; name: string; type: string; pages: number; lang: string; status: FileStatus; label: string }

const typeLabel = (t: string) => !t || t === "other" || t === "unknown" ? "" : /^i-?\d+/i.test(t) ? "I-" + t.replace(/^i-?/i, "").toUpperCase() : (t.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));

export function fileRows(): FileRow[] {
  const f = S.folder; if (!f) return [];
  const ex = S.extraction?.pages ?? {};
  const at = S.progress?.at;
  return f.manifest.map((d) => {
    const pids = f.pages.filter((p) => p.doc === d.id).map((p) => p.id);
    const res = pids.map((id) => ex[id]);
    const have = res.filter(Boolean).length;
    const allBad = have === pids.length && have > 0 && res.every((r) => r!.parse_failed);
    const first = res.find((r) => r && !r.parse_failed);
    const lang = first?.language ? langName(first.language) : "";
    const type = first?.doc_type ?? "";
    let status: FileStatus = "wait";
    if (allBad) status = "bad"; else if (have === pids.length && have > 0) status = "done";
    else if (S.reading && at && at.file === d.file) status = "now";
    const label = status === "done" ? "Done" : status === "bad" ? "Could not read" : status === "now" ? `Reading page ${at!.page} of ${pids.length}` : S.reading ? "Waiting" : "Not read";
    return { id: d.id, name: d.file, type: typeLabel(type), pages: pids.length, lang, status, label };
  });
}

/** "name (reason)" strings from loading, split into a name and a plain sentence plus what to do. */
export function problems(): { name: string; what: string; todo: string }[] {
  const out: { name: string; what: string; todo: string }[] = [];
  for (const s of S.folder?.skipped ?? []) {
    const m = /^(.*) \((.*)\)$/.exec(s); const name = m ? m[1] : s, why = m ? m[2] : "";
    if (/password/.test(why)) out.push({ name, what: "This PDF is locked with a password.", todo: "Ask the client for an unlocked copy, then add it again. It is listed in the report as not read." });
    else if (/video|not supported/.test(why)) out.push({ name, what: "This file type is not read.", todo: `${"Collate"} reads PDF, JPG and PNG. If the file matters, add a note. It is listed in the report as not read.` });
    else out.push({ name, what: "This file could not be opened.", todo: "Ask the client for another copy. It is listed in the report as not read." });
  }
  for (const r of fileRows()) if (r.status === "bad") out.push({ name: r.name, what: `No text could be read from its ${r.pages} page${r.pages === 1 ? "" : "s"}.`, todo: "Ask the client for a clearer copy, or read it yourself. It is listed in the report as not read." });
  return out;
}

export function filesHtml(): string {
  const f = S.folder!;
  const rows = fileRows();
  const nDone = rows.filter((r) => r.status === "done").length, nNow = rows.filter((r) => r.status === "now").length;
  const nWait = rows.filter((r) => r.status === "wait").length, nBadFiles = rows.filter((r) => r.status === "bad").length;
  const probs = problems();
  const nBad = probs.length;
  const total = f.pages.length;
  const pagesDone = S.progress?.pagesDone ?? (S.extraction ? Object.keys(S.extraction.pages).length : 0);
  const finished = !S.reading && !!S.extraction && !S.stopped;
  const stopped = !S.reading && !!S.stopped && !!S.extraction;
  const unread = !S.reading && !S.extraction;
  const at = S.progress?.at;
  const nConf = S.report?.conflicts.length ?? 0;
  const badPages = rows.filter((r) => r.status === "bad").reduce((n, r) => n + r.pages, 0);
  const nRead = nDone;
  let head = "";
  if (S.reading) head = `<h1 class="h-display">Reading page ${Math.min(pagesDone + 1, total)} of ${total}</h1>
    <span class="mono small muted">${at ? `File ${at.fileIndex} of ${at.fileCount} · ${esc(at.file)} · page ${at.page} of ${at.filePages}` : "Starting"}</span>`;
  else if (S.limit === "down" && S.extraction) head = `<h1 class="h-display">The reading service is not answering</h1>
    <span>Reading stopped at page ${Math.min(pagesDone + 1, total)} of ${total}. Nothing is lost: the ${nRead} files already read are saved, with their conflicts.</span>`;
  else if (S.limit === "quota" && S.extraction) head = `<h1 class="h-display">Reading limit reached</h1>
    <span>The reading service’s limit was reached. ${nRead} of ${rows.length} files were read. You can review them now. Try reading the rest later.</span>`;
  else if (finished) head = `<h1 class="h-display">All ${f.manifest.length - nBadFiles} files read</h1><span class="muted">${total} pages.</span>`;
  else if (stopped) head = `<h1 class="h-display">Reading stopped at page ${pagesDone} of ${total}</h1>
    <span class="muted">${nDone} files are read and kept. ${nWait + nNow} files were not read. You can review what is done or read the rest later.</span>`;
  else head = `<h1 class="h-display">${f.manifest.length} files, ${total} pages</h1><span class="muted">Not read yet.</span>`;
  const bar = S.reading || stopped || S.limit ? `<span class="progress" aria-hidden="true"><span style="width:${total ? Math.round((pagesDone / total) * 100) : 0}%"></span></span>
    <div class="foot small muted" style="gap:16px"><span>${nDone} done</span><span>${S.reading ? nNow : 0} reading</span><span>${nWait + (stopped ? nNow : 0)} ${stopped ? "not read" : "waiting"}</span><span>${nBad} could not be read</span>${nBad ? tip("pages", "About the page count", `${badPages} of the ${total} pages are in files that could not be read.`) : ""}</div>` : "";
  const reviewLabel = nConf ? `Review the ${nConf} conflicts${S.reading ? " found so far" : ""}` : "Open Conflicts (none found)";
  const primary = S.reading ? "" : unread ? `<button class="btn primary big" data-action="read">Read the pages</button>` : S.limit === "down" ? `<button class="btn primary big" data-action="read">Try again</button>` : S.limit === "quota" ? "" : stopped ? `<button class="btn primary big" data-action="read">Read the remaining ${nWait + nNow} files</button>` : "";
  const reviewText = S.limit && S.extraction ? `Review the ${nRead} files` : reviewLabel;
  const review = S.extraction ? `<button class="${(nConf || S.limit === "quota") && !primary ? "btn primary big" : S.limit ? "btn big" : "link"}" data-action="go" data-tab="conflicts">${reviewText}</button>` : "";
  const confirm = S.dialog === "stop" ? `<div role="alertdialog" aria-label="Stop reading?" class="card" style="box-shadow:inset 3px 0 0 var(--ink);gap:8px"><b>Stop reading?</b>
    <span>The ${nDone} files already read are kept, with their conflicts. The other files will not be read until you start again.</span>
    <div class="foot"><button class="btn" data-action="stop-now">Stop reading</button><button class="btn primary" data-action="keep-reading" id="keepbtn">Keep reading</button></div></div>` : "";
  const icon = (s: FileStatus) => s === "done" ? SHAPE.conf(16) : s === "bad" ? SHAPE.err(16) : s === "now" ? `<svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" stroke="#16181D" stroke-width="1.8"/><circle cx="7" cy="7" r="2.2" fill="#16181D"/></svg>` : `<svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" stroke="#8C9692" stroke-width="1.5"/></svg>`;
  const col = { done: "color:var(--moss)", now: "color:var(--ink);font-weight:600", wait: "color:var(--slate)", bad: "color:var(--ochre);font-weight:600" };
  const grid = "display:grid;grid-template-columns:20px minmax(0,1fr) 56px 96px 170px;gap:12px;align-items:center";
  const tbl = `<div class="rows" role="table" aria-label="Files"><div role="row" class="row head" style="${grid}"><span></span><span role="columnheader">File</span><span role="columnheader" style="text-align:right">Pages</span><span role="columnheader">Language</span><span role="columnheader">Status</span></div>
    ${rows.map((r) => `<div role="row" class="row${r.status === "now" ? " now" : ""}" style="${grid}"><span>${icon(r.status)}</span>
      <span role="cell" style="min-width:0;overflow-wrap:anywhere"><span class="mono small">${esc(r.name)}</span>${r.type ? `<span class="small muted"> · ${esc(r.type)}</span>` : ""}</span>
      <span role="cell" class="mono small" style="text-align:right">${r.pages || "–"}</span><span role="cell" class="small">${esc(r.lang || "–")}</span><span role="cell" class="small" style="${col[r.status]}">${esc(r.label)}</span></div>`).join("")}
    ${(S.folder?.skipped ?? []).map((s) => `<div role="row" class="row" style="${grid}"><span>${SHAPE.err(16)}</span><span role="cell" class="mono small">${esc(/^(.*) \(/.exec(s)?.[1] ?? s)}</span><span class="mono small" style="text-align:right">–</span><span class="small">–</span><span role="cell" class="small" style="${col.bad}">Could not read</span></div>`).join("")}</div>`;
  const side = nBad ? `<aside aria-label="Files that could not be read" class="card" style="width:340px;flex:none;align-self:flex-start;gap:10px">
    <div class="title-row"><h2 class="h-section">${nBad} file${nBad === 1 ? "" : "s"} could not be read</h2>${tip("bad", "About files that could not be read", "They are listed in the report as not read. Nothing in them is checked until you fix or replace them.", true)}</div>
    ${probs.map((p) => `<div style="display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--rule);padding-top:10px"><span class="title-row">${SHAPE.err(16)}<span class="mono small">${esc(p.name)}</span></span><b>${esc(p.what)}</b><span class="small muted">${esc(p.todo)}</span></div>`).join("")}</aside>` : "";
  return `<main class="page wide" style="flex-direction:row;gap:24px;align-items:flex-start"><section style="flex:1;min-width:0;display:flex;flex-direction:column;gap:16px">
    <div style="display:flex;flex-direction:column;gap:6px">${head}${S.replay ? `<span class="muted small">This is a stored reading of the sample case. No pages were sent anywhere.</span>` : ""}</div>${bar}
    <div class="foot">${primary}${review}${S.reading ? `<button class="btn" data-action="ask" data-dlg="stop">Stop reading</button>` : ""}</div>${confirm}
    ${tbl}
    <div class="foot small muted"><span>${esc(ageLine())}</span><button class="btn sm" data-action="ask" data-dlg="delete-all">Delete everything in this browser</button></div>
    ${AMBER}</section>${side}</main>`;
}

