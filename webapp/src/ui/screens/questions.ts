import { ctl } from "../ctl";
import { buildItems, defaultSource } from "../derive";
import { esc, markIcon, SHAPE, tip } from "../dom";
import { greeting, letterText, LETTER_INTRO, questions, type Q } from "../qmodel";
import { S } from "../state";

const chipCls = (q: Q) => (q.kind === "dec" ? "dec" : q.kind === "unver" ? "unver" : q.kind === "gap" ? "plain" : q.kind === "custom" ? "plain" : "conflict");
const chipIcon = (q: Q) => (q.kind === "dec" ? markIcon("dec") : q.kind === "unver" ? markIcon("unver") : q.kind === "gap" ? SHAPE.gap() : q.kind === "overlap" ? SHAPE.overlap() : q.kind === "conflict" ? markIcon("conflict") : "");

export function questionsHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p></main>`;
  const qs = questions();
  const inc = qs.filter((q) => q.include);
  const card = (q: Q) => `<article class="qitem${q.include ? "" : " off"}"><div class="foot" style="gap:4px 12px;flex-wrap:nowrap"><span class="chip ${chipCls(q)}">${chipIcon(q)}${esc(q.chip)}</span>
    ${q.sel ? `<button class="link" style="min-height:0" data-action="q-open" data-tab="${q.tab}" data-id="${esc(q.sel)}">${esc(q.topic)}</button>` : `<b>${esc(q.topic)}</b>`}
    <span class="grow"></span>
    <label><input type="checkbox" data-qkey="${esc(q.key)}" ${q.include ? "checked" : ""}>Include</label></div>
    <span class="mono muted" style="font-size:12px">${q.cites.map(esc).join(" · ")}</span>
    ${S.qEditing === q.key ? `<label class="lab" for="qw">Wording</label><textarea class="input" id="qw" rows="3">${esc(S.qDraft)}</textarea>
      <div class="foot"><button class="btn primary sm" data-action="q-save">Save wording</button><button class="btn sm" data-action="q-cancel">Cancel</button></div>`
    : `<p class="qtext">${esc(q.text)}</p>
      <div class="foot small" style="gap:4px 12px"><button class="link small" style="font-size:13px" data-action="q-edit" data-key="${esc(q.key)}">Edit wording</button>${q.edited ? `<span class="muted">Edited by you</span><button class="link small" style="font-size:13px" data-action="q-reset" data-key="${esc(q.key)}">Use original wording</button>` : ""}${q.note ? `<span class="muted">${esc(q.note)}</span>` : ""}</div>`}</article>`;
  const empty = `<div class="qitem"><p>No questions yet. Questions appear when Collate finds conflicts, gaps or overlaps, or when you add your own.</p></div>`;
  return `<div class="qwrap"><div class="q"><main class="q-main"><div class="foot" style="justify-content:space-between"><div class="title-row"><h1 class="h-display">Questions for the client</h1>
    ${tip("intro", "About these questions", "Each question is a plain template filled with values from the pages. It names no law and gives no advice. You choose which to send and can change any wording.")}
    ${qs.length ? `<span class="muted small">${inc.length} of ${qs.length} included</span>` : ""}</div>
    <div class="foot"><button class="btn ${inc.length ? "primary" : ""}" data-action="q-copy" ${inc.length ? "" : "disabled"}>${inc.length ? (S.copied ? "Copied" : "Copy all as text") : "Copy all as text (no questions included)"}</button>
    ${qs.length ? `<button class="btn" data-action="go" data-tab="export">Export as Word</button>` : ""}</div></div>
    ${S.copied ? `<span role="status" class="small muted">${inc.length} question${inc.length === 1 ? "" : "s"} copied. Paste them into an email or letter.</span>` : ""}
    <div class="qlist">${qs.length ? qs.map(card).join("") : empty}</div>
    <div class="foot"><button class="link" data-action="q-add">Add a question</button></div>${S.qEditing.startsWith("custom:") && !qs.some((q) => q.key === S.qEditing) ? `<article class="qitem ruled"><label class="lab" for="qw">Your question</label><textarea class="input" id="qw" rows="3">${esc(S.qDraft)}</textarea><div class="foot"><button class="btn primary sm" data-action="q-save">Save question</button><button class="btn sm" data-action="q-cancel">Cancel</button></div></article>` : ""}</main>
    <aside class="q-side" aria-label="Letter preview"><div class="letter"><span class="eyebrow title-row" style="gap:2px;padding-bottom:8px;border-bottom:1px solid var(--rule)">Preview · as the client will read it ${tip("preview", "About the letter", "Only the questions are written for you. The greeting and closing are plain templates you can change in Word.", true)}</span>
    ${inc.length ? `<p>${esc(greeting())}</p><p>${esc(LETTER_INTRO)}</p><ol>${inc.map((q) => `<li>${esc(q.text)}</li>`).join("")}</ol><p>Thank you.</p>` : `<p class="muted">Nothing to preview yet.</p>`}</div></aside></div></div>`;
}

export async function questionsAction(t: HTMLElement): Promise<boolean> {
  const a = t.dataset.action;
  if (a === "q-edit") { const q = questions().find((x) => x.key === t.dataset.key); if (q) { S.qEditing = q.key; S.qDraft = q.text; ctl.render(); (document.getElementById("qw") as HTMLTextAreaElement | null)?.focus(); } }
  else if (a === "q-add") { S.qEditing = "custom:" + Date.now(); S.qDraft = ""; ctl.render(); (document.getElementById("qw") as HTMLTextAreaElement | null)?.focus(); }
  else if (a === "q-cancel") { S.qEditing = ""; ctl.render(); }
  else if (a === "q-save") {
    const v = ((document.getElementById("qw") as HTMLTextAreaElement | null)?.value ?? S.qDraft).trim();
    if (v) { S.qedits[S.qEditing] = { ...S.qedits[S.qEditing], text: v }; void ctl.persist({ qedits: S.qedits }); }
    S.qEditing = ""; S.copied = false; ctl.render();
  }
  else if (a === "q-reset") { const k = t.dataset.key!; S.qedits[k] = { ...S.qedits[k], text: undefined }; void ctl.persist({ qedits: S.qedits }); ctl.render(); }
  else if (a === "q-copy") {
    try { await navigator.clipboard.writeText(letterText(questions())); S.copied = true; } catch { S.copied = false; }
    ctl.render();
  }
  else if (a === "q-open") { if (t.dataset.tab === "conflicts") { S.sel = t.dataset.id!; S.srcSel = defaultSource(buildItems().find((i) => i.key === t.dataset.id)); S.summary = false; } else S.tlSel = t.dataset.id!; ctl.go(t.dataset.tab as "conflicts" | "timeline"); }
  else return false;
  return true;
}

export function questionsChange(t: HTMLInputElement): void {
  if (t.dataset.qkey) { S.qedits[t.dataset.qkey] = { ...S.qedits[t.dataset.qkey], include: t.checked }; S.copied = false; void ctl.persist({ qedits: S.qedits }); ctl.render(); }
  else if (t.id === "qw") S.qDraft = t.value;
}
