import { ALLOW_REAL_FILES, APP_NAME, PROVIDER_NAME } from "../../config";
import { ageText, EXPIRY_DAYS } from "../../store/casestore";
import { AMBER, esc, SHAPE, tip } from "../dom";
import { isSafari, S } from "../state";

export const STORE_MSG = {
  fail: "This browser can't keep your case. Export your report before you close the page.",
  maybe: "This browser may clear your case. Export your report before you close the page.",
};

export const DIALOGS = {
  close: { title: "Close and delete this case?", text: "The case, your decisions and your notes will be deleted from this browser.", confirm: "Delete the case", canExport: true },
  "delete-all": { title: "Delete everything in this browser?", text: `Every saved case, decision and note in ${APP_NAME} will be deleted from this browser.`, confirm: "Delete everything", canExport: true },
  reset: { title: "Reset and start over?", text: "The saved case will be deleted from this browser so you can start again.", confirm: "Reset and start over", canExport: false },
} as const;

export const ageLine = () => S.caseAt ? `Case age: ${ageText(S.caseAt)}. Deleted when you close the case, or after ${EXPIRY_DAYS} days when you next open the page.` : "";

export function storeBand(): string {
  const msg = S.storeWarn === "fail" ? STORE_MSG.fail : S.storeWarn === "maybe" ? STORE_MSG.maybe : isSafari && S.folder ? "Export your report before you close this page." : "";
  if (!msg) return "";
  return `<div class="band" role="status" id="storewarn">${SHAPE.warn()}<span class="grow">${esc(msg)}</span>${S.report ? `<button class="btn sm" data-action="go" data-tab="export">Export report</button>` : ""}</div>`;
}

export function startHtml(): string {
  const demo = !ALLOW_REAL_FILES;
  const hasCase = !!S.folder && S.caseAt != null;
  const read = !!S.extraction && !S.stopped && !S.reading;
  const status = S.reading ? "Reading" : read ? "Read" : S.extraction ? "Partly read" : "Not read yet";
  const total = S.folder?.pages.length ?? 0;
  const body: string[] = [];
  if (S.notice) body.push(`<div class="band ok" style="border-radius:12px;border:1px solid var(--hair)" role="status">${SHAPE.note()}<span class="grow">${esc(S.notice)}</span><button class="btn sm" data-action="dismiss-notice">Dismiss</button></div>`);
  if (S.deleted) body.push(`<p role="status" class="muted">${esc(S.deleted)}</p>`);
  if (S.locked) body.push(`<section class="card" aria-label="Case open elsewhere"><h2 class="h-title">This case is open in another tab</h2><p>Use that one, or close it first.</p>
    <div class="foot"><button class="btn" data-action="try-again">Try again</button><span role="status" id="tried" class="muted"></span></div></section>`);
  else if (S.fatal) body.push(`<section class="card err" aria-label="Saved case could not be opened"><div class="title-row"><h2 class="h-title">The saved case could not be opened</h2>${tip("broken", "About resetting", "Resetting deletes the saved case from this browser. The files in your folder are not touched.")}</div>
    <p>Start over to keep using ${APP_NAME}.</p><div class="foot"><button class="btn primary" data-action="ask" data-dlg="reset">Reset and start over</button></div></section>`);
  else if (hasCase) body.push(`<section class="card" aria-label="Case in this browser">
    <div class="title-row" style="justify-content:space-between"><h2 class="h-title">${esc(S.name)}</h2><span class="chip ${read ? "conf" : "plain"}">${read ? SHAPE.conf() : ""}${status}</span></div>
    <span class="muted">${S.folder!.manifest.length} files · ${total} pages</span>
    <p class="muted small">${esc(ageLine())}</p>
    ${isSafari ? `<p class="small">Export your report before you close this page.</p>` : ""}
    <div class="foot">${S.extraction ? `<button class="btn primary big" data-action="go" data-tab="${S.reading ? "files" : "conflicts"}">Continue</button>` : `<button class="btn primary big" data-action="read">Read the pages</button>`}
      ${isSafari && S.report ? `<button class="btn big" data-action="go" data-tab="export">Export report</button>` : ""}
      <button class="btn big" data-action="ask" data-dlg="close">Close and delete this case</button></div></section>`);
  else {
    if (S.noRead.length) {
      const count = (re: RegExp) => S.noRead.filter((x) => re.test(x)).length;
      const word = count(/\.docx?\b/i), heic = count(/\.hei[cf]\b/i), other = S.noRead.length - word - heic;
      const found = [word ? `${word} Word file${word === 1 ? "" : "s"}` : "", heic ? `${heic} HEIC photo${heic === 1 ? "" : "s"}` : "", other ? `${other} other file${other === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
      body.push(`<section class="card" aria-label="No readable files"><h2 class="h-title">Nothing in this folder can be read</h2><p>Found ${found}. ${APP_NAME} reads PDF, JPG and PNG.</p>
        <p>Save Word files as PDF and convert HEIC photos to JPG, then drop the folder again.</p></section>`);
    }
    if (S.error) body.push(`<div class="card err" role="alert"><div class="title-row">${SHAPE.err()}<span>${esc(S.error)}</span></div></div>`);
    body.push(`<div class="card" data-drop ${demo ? 'aria-disabled="true" style="background:var(--n75);border:2px dashed var(--ctl);border-radius:16px;align-items:center;text-align:center;padding:44px 32px"' : 'style="border:2px dashed var(--ctl);border-radius:16px;align-items:center;text-align:center;padding:44px 32px"'}>
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 30V10m0 0-8 8m8-8 8 8M8 33h24" fill="none" stroke="${demo ? "#878683" : "#3A4FD1"}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h2 class="h-title">Drop the client folder here</h2>
      <p class="muted">${demo ? "This demo reads the sample case only." : "PDF, JPG and PNG. Scans and phone photos work."}</p>
      <div class="foot" style="justify-content:center">
        ${demo ? `<button class="btn primary big" data-action="open-sample">Use the sample case</button>`
               : `<label class="btn primary big" tabindex="0" data-action="choose">Choose a folder<input id="folder" type="file" webkitdirectory multiple hidden></label>
                  <button class="btn big" data-action="open-sample">Use the sample case</button>`}
      </div><p class="muted small">The sample case is fictional.</p>${S.status ? `<p role="status" class="muted" id="filestatus">${esc(S.status)}</p>` : ""}
    </div>`);
  }
  body.push(`<section class="card" aria-label="Where your files go" style="flex-direction:row;gap:14px;align-items:flex-start">${SHAPE.note(20)}<div style="display:flex;flex-direction:column;gap:6px">
    <b>Where your files go</b>
    <span>Each page is sent from your browser to an online service, <b>${esc(PROVIDER_NAME)}</b>, for reading, with routine storage switched off. A provider may keep flagged requests to check for misuse. Your decisions, notes and reports stay in this browser.</span>
    <span>Only use files you are allowed to send to an outside service. If unsure, use the sample case.</span></div></section>`);
  return `<header class="hdr"><span class="brand">${APP_NAME}</span><span class="grow"></span><span class="mode ${demo ? "demo" : ""}">${demo ? "Demo: sample case only" : "Reads with an online service"}</span></header>
    ${hasCase ? storeBand() : ""}
    <main class="page narrow"><div><div class="title-row"><h1 class="h-display">Check a client folder</h1>${tip("how", `How ${APP_NAME} works`, "It reads every page, including Spanish and phone photos. Each value keeps its quote and page. Code compares. Plain rules find values that differ, gaps in dates and overlaps. No guessing. You decide. " + APP_NAME + " gives no legal advice and writes no citations.")}</div>
    <p class="lede" style="margin-top:6px">Each value is shown with its exact words and page. You decide where documents disagree.</p></div>
    ${body.join("")}
    <div class="amber" role="note">${SHAPE.note()}<span style="display:flex;flex-direction:column"><span>Don't use a private window. The case would disappear when you close it.</span><span>Values not flagged are not guaranteed correct.</span></span></div></main>`;
}
export { AMBER };
