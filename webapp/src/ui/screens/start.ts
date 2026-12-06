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
  if (S.notice) body.push(`<div class="notebox warn" style="align-items:center" role="status">${SHAPE.note()}<span class="grow">${esc(S.notice)}</span><button class="btn sm" data-action="dismiss-notice">Dismiss</button></div>`);
  if (S.deleted) body.push(`<p role="status" class="muted">${esc(S.deleted)}</p>`);
  if (S.locked) body.push(`<section class="card" aria-label="Case open elsewhere"><h2 class="h-title">This case is open in another tab</h2><p>Use that one, or close it first.</p>
    <div class="foot"><button class="btn" data-action="try-again">Try again</button><span role="status" id="tried" class="muted"></span></div></section>`);
  else if (S.fatal) body.push(`<section class="card err" aria-label="Saved case could not be opened"><div class="title-row"><h2 class="h-title">The saved case could not be opened</h2>${tip("broken", "About resetting", "Resetting deletes the saved case from this browser. The files in your folder are not touched.")}</div>
    <p>Start over to keep using ${APP_NAME}.</p><div class="foot"><button class="btn primary" data-action="ask" data-dlg="reset">Reset and start over</button></div></section>`);
  else if (hasCase) body.push(`<section class="card" aria-label="Case in this browser">
    <div class="title-row" style="justify-content:space-between"><h2 class="h-title">${esc(S.name)}</h2><span class="chip ${read ? "conf" : "plain"}">${read ? SHAPE.conf() : `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" stroke="#5B616B" stroke-width="1.5"/></svg>`}${status}</span></div>
    <span class="muted mono small">${S.folder!.manifest.length} files · ${total} pages</span>
    <p class="muted small">${esc(ageLine())}${S.storeWarn === "maybe" || isSafari ? " Kept in this browser only: export your report before you close the page." : ""}</p>
    ${isSafari ? `<p class="small">Export your report before you close this page.</p>` : ""}
    <div class="foot" style="padding-top:4px">${S.extraction ? `<button class="btn primary big" data-action="go" data-tab="${S.reading ? "files" : "conflicts"}">Continue</button>` : `<button class="btn primary big" data-action="read">Read the pages</button>`}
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
    if (S.error) body.push(`<div class="notebox warn" role="alert">${SHAPE.err()}<span>${esc(S.error)}</span></div>`);
    body.push(`<div class="card drop" data-drop ${demo ? 'aria-disabled="true"' : ""}>
      <h2 class="h-title">${demo ? "Start with the sample case" : "Choose a client folder"}</h2>
      <p class="muted">${demo ? "This demo reads the sample case only." : "PDF, JPG or PNG. Scans and phone photos work. You can also drop the folder here."}</p>
      <div class="foot" style="justify-content:center;margin-top:6px">
        ${demo ? `<button class="btn primary big" data-action="open-sample">Try the sample case</button>`
               : `<label class="btn primary big" tabindex="0" data-action="choose">Choose a folder<input id="folder" type="file" webkitdirectory multiple hidden></label>
                  <button class="btn big" data-action="open-sample">Try the sample case</button>`}
      </div><p class="muted small">The sample case is fictional.</p>${S.status ? `<p role="status" class="muted" id="filestatus">${esc(S.status)}</p>` : ""}
    </div>`);
  }
  return `<header class="hdr" style="border-bottom-color:var(--ink)"><span class="brand lg" style="cursor:default"><img class="brand-mk" src="/logo.svg" alt="" width="28" height="28">${APP_NAME}</span><span class="grow"></span><span class="mode ${demo ? "demo" : ""}">${demo ? "Demo: sample case only" : "Reads with an online service"}</span></header>
    ${hasCase && S.storeWarn === "fail" ? storeBand() : ""}
    <main class="page narrow home"><div><img class="hero-mk" src="/logo.svg" alt="" width="48" height="48"><div class="title-row"><h1 class="h-display">Find where your client's documents disagree</h1>${tip("how", `How ${APP_NAME} works`, "It reads every page, including Spanish and phone photos. Each value keeps its quote and page. Code compares. Plain rules find values that differ, gaps in dates and overlaps. No guessing. You decide. " + APP_NAME + " gives no legal advice and writes no citations.")}</div>
    <p class="lede" style="margin-top:6px">Add a client's documents. ${APP_NAME} reads every page and lists each date, name, number or address that differs from one document to another, with the page it came from. You review each one and decide what it means.</p></div>
    ${hasCase || S.fatal || S.locked ? "" : `<ol class="steps" aria-label="How it works">
      <li><span class="tile"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg></span><span class="st"><span class="n">Step 1</span><b>Add a folder</b><span>PDF, JPG or PNG scans and photos.</span></span></li>
      <li><span class="tile"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M9 11h6M9 14h6M9 17h4"/></svg></span><span class="st"><span class="n">Step 2</span><b>${APP_NAME} reads every page</b><span>Each value is kept with its quote and page.</span></span></li>
      <li><span class="tile"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M5 4h14v16H5z"/><path d="M8.5 9.5l1.5 1.5 3-3M8.5 15.5l1.5 1.5 3-3M15 10h1M15 16h1"/></svg></span><span class="st"><span class="n">Step 3</span><b>You review</b><span>Decide each difference, then export a report or questions for the client.</span></span></li></ol>`}
    ${body.join("")}
    <div class="privacy">Pages are sent to an online reading service to be read.${tip("privacy", "Where your files go", `Each page is sent from your browser to an online service, ${PROVIDER_NAME}, for reading, with routine storage switched off. A provider may keep flagged requests to check for misuse. Your decisions, notes and reports stay in this browser. Only use files you are allowed to send to an outside service. If unsure, use the sample case. Don't use a private window: the case would disappear when you close it.`)}</div>
</main>`;
}
export { AMBER };
