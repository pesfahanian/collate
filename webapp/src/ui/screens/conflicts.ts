/** Conflicts: ledger list on the left; the value pair, values found, decision and the two pages on the right. */
import type { Conflict, Fact } from "../../core/types";
import { ctl } from "../ctl";
import { buildItems, defaultPair, ITEM_LABEL, type Item, type Src } from "../derive";
import { AMBER, esc, markChip, markIcon, SHAPE, tip } from "../dom";
import { conflictKey, REVIEW_LABEL, type Correction, type ReviewState } from "../review";
import { S, unreadCount } from "../state";
import { problems } from "./files";
import { oneSource } from "./people";

const DECISIONS: { k: ReviewState; key: string; label: string; help: string }[] = [
  { k: "real", key: "1", label: "Real conflict", help: "The documents truly differ. Ask the client." },
  { k: "explained", key: "2", label: "Explained", help: "There is a known reason. Add a note." },
  { k: "reading_error", key: "3", label: "Reading error", help: "The pages agree. The app misread one." },
];

let cache: { items: Item[]; cur: Item | null } = { items: [], cur: null };
function model(): { items: Item[]; cur: Item | null } {
  const items = buildItems();
  const cur = items.find((i) => i.key === S.sel) ?? items.find((i) => !i.decision && !i.resolved) ?? items[0] ?? null;
  if (cur && S.sel !== cur.key) { S.sel = cur.key; S.srcSel = 0; S.placed = defaultPair(cur); }
  cache = { items, cur };
  return cache;
}

const pageUrl = (id: string) => S.folder?.pages.find((p) => p.id === id)?.url ?? "";
const segsHtml = (s: Src) => s.segs.map((g) => (g.d ? `<span class="diff">${esc(g.t)}</span>` : esc(g.t))).join("");

function listHtml(items: Item[], cur: Item | null): string {
  const nAll = items.length, nDone = items.filter((i) => i.decision).length;
  const rows = items.map((it) => `<button class="li" data-action="pick" data-key="${esc(it.key)}" ${cur && it.key === cur.key && !showNone(items) ? 'aria-current="true"' : ""}>
    <span class="li-mk">${markIcon(it.mark)}</span><span class="li-body"><span class="li-t">${esc(it.title)}</span><span class="li-s">${esc(it.sub)}</span><span class="li-p">${it.nDocs} doc${it.nDocs === 1 ? "" : "s"}</span></span>
    <span class="li-stat s-${it.mark}">${esc(it.chip)}</span></button>`).join("");
  return `<aside class="cf-list" aria-label="Conflicts list"><div class="cf-listhead"><div class="title-row" style="justify-content:space-between">
    <h2 class="eyebrow">Conflicts</h2>${tip("keys", "Keyboard shortcuts", "Keyboard J and K: next and previous conflict. 1, 2, 3: decide. E: correct a reading. U: undo.")}</div>
    <div class="cf-prog"><b>${nDone}</b><span>of ${nAll} reviewed</span></div>
    <span class="progress" aria-hidden="true"><span style="width:${nAll ? Math.round((nDone / nAll) * 100) : 0}%"></span></span></div>
    <div class="cf-items" data-scroll="list">${rows || `<p class="muted" style="padding:16px">No conflicts in the pages read so far.</p>`}</div>
    <div class="cf-keys" aria-hidden="true"><span><kbd>J</kbd> <kbd>K</kbd> move</span><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> decide</span><span><kbd>E</kbd> correct</span><span><kbd>U</kbd> undo</span></div>
    <div class="cf-listfoot">${AMBER}${tip("flag", "About unflagged values", "Check anything that matters against the page.")}</div></aside>`;
}

const showNone = (items: Item[]) => !S.sel && !items.some((i) => !i.unverified && !i.resolved);

function noneHtml(items: Item[]): string {
  const r = S.report!, f = S.folder!;
  const nUn = items.filter((i) => i.unverified).length, nGap = r.gaps.length;
  const extra = nGap || nUn ? `<div class="stack" style="gap:0;border-top:1px solid var(--rule)">${nGap ? `<div class="title-row" style="min-height:36px;border-bottom:1px solid var(--rule)">${SHAPE.gap()}<b>${nGap} gap${nGap === 1 ? "" : "s"} found</b><button class="link" data-action="go" data-tab="timeline">See them on the timeline</button></div>` : ""}
    ${nUn ? `<div class="title-row" style="min-height:36px;border-bottom:1px solid var(--rule)">${SHAPE.unver()}<b style="color:var(--ochre)">${nUn} value${nUn === 1 ? " is" : "s are"} unverified</b><span class="muted">Check ${nUn === 1 ? "it" : "them"} in the list.</span></div>` : ""}</div>` : "";
  return `<section aria-labelledby="none-title" class="card" style="max-width:720px;padding:28px 32px;gap:14px">
    ${nGap || nUn ? "" : `<span class="chip conf">${SHAPE.conf()}Compared</span>`}<h1 class="h-display" id="none-title">No conflicts found</h1>
    <p>Collate compared <span class="mono">${r.summary.facts}</span> facts across <span class="mono">${f.manifest.length}</span> files (<span class="mono">${f.pages.length}</span> pages) and found no values that disagree.</p>
    <div class="notebox warn">${SHAPE.note()}<span>This does not mean every value is right. <b>${oneSource().length} values appear in only one document</b>, so there was nothing to compare them with.</span></div>${extra}
    <div class="amber" role="note">${SHAPE.note()}<span>Values not flagged are not guaranteed correct.</span></div>
    <div class="foot" style="padding-top:4px"><button class="btn primary big" data-action="go" data-tab="export">Export report</button><button class="btn big" data-action="go" data-tab="timeline">Open the timeline</button>
    <button class="btn big" data-action="go" data-tab="questions">Questions for the client</button><button class="btn big" data-action="go" data-tab="values">See values with one source</button></div></section>`;
}

function summaryHtml(items: Item[]): string {
  const rows = (["real", "explained", "reading_error"] as ReviewState[]).map((k) => {
    const xs = items.filter((i) => i.decision === k);
    return `<div class="sum-row"><span class="chip dec">${SHAPE.dec()}${REVIEW_LABEL[k]}</span><b>${xs.length}</b><span class="muted">${esc(xs.map((x) => x.title).join(", ") || "None")}</span></div>`;
  }).join("");
  const nq = items.filter((i) => i.decision === "real").length;
  return `<section aria-label="Review finished" class="card" style="max-width:720px;padding:28px 32px;gap:16px"><span class="chip conf">${SHAPE.conf()}Review finished</span>
    <h2 class="h-display title-row">All ${items.length} conflicts reviewed ${tip("done", "About changing a decision", "To change a decision, choose the conflict in the list.")}</h2>
    <div class="stack" style="gap:0;border-top:1px solid var(--ink)">${rows}</div><div class="foot" style="padding-top:4px"><button class="btn primary big" data-action="go" data-tab="questions">Check ${nq} question${nq === 1 ? "" : "s"} for the client</button><button class="btn big" data-action="go" data-tab="export">Export report</button></div></section>`;
}

const pgNo = (s: Src) => s.page.split("_p")[1];
const typeOnly = (s: Src) => s.typeLine.replace(/(^|\s·\s)p\.\s*\d+$/, "");

function paneHtml(side: "Left" | "Right", s: Src): string {
  const rot = S.rot[side] ?? 0;
  const sel = side === "Left" ? S.srcSel === S.placed.left : S.srcSel === S.placed.right;
  const body = S.mode === "image"
    ? (pageUrl(s.page) ? `<div class="well"><img src="${pageUrl(s.page)}" alt="${esc(s.file)}, page ${pgNo(s)}" style="width:${S.zoom}%;transform:rotate(${rot}deg)"></div>` : `<div class="well muted" style="padding:16px">Page image not available.</div>`)
    : textHtml(s);
  return `<section class="pane${sel ? " sel" : ""}" aria-label="${side} page"><div class="pane-head"><span class="side-tag">${side}</span>
    <span class="grow" style="min-width:0;display:flex;flex-direction:column"><span class="mono small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.file)}</span><span class="small muted">${esc(s.typeLine)} of ${s.pageOf}${s.lang ? " · " + esc(s.lang) : ""}</span></span>
    <button class="btn sm sq" data-action="rot" data-state="${side}" data-i="-90" aria-label="Rotate ${side} page left">${SHAPE.rotL()}</button><button class="btn sm sq" data-action="rot" data-state="${side}" data-i="90" aria-label="Rotate ${side} page right">${SHAPE.rotR()}</button></div>
    ${body}<div class="quote" style="border-top:0;padding-top:0">Quote: <q>${esc(s.quote)}</q></div></section>`;
}

function textHtml(s: Src): string {
  const facts = (S.extraction?.pages[s.page]?.facts ?? []) as Fact[];
  return `<div class="well text"><div class="eyebrow" style="padding:0 6px 6px">Facts read from this page</div>
    ${facts.length ? facts.map((f) => `<div class="factline${f.value === s.value || f.quote === s.quote ? " hit" : ""}">${esc(f.attribute.replace(/_/g, " "))}: ${esc(f.value)}${f.start || f.end ? ` (${esc(f.start ?? "")} to ${esc(f.end ?? "")})` : ""}</div>`).join("") : `<span class="muted">No facts read from this page.</span>`}</div>`;
}

function viewerHtml(it: Item): string {
  const n = it.sources.length;
  const L = Math.min(S.placed.left, n - 1), R = Math.min(S.placed.right, n - 1);
  const tabs = it.sources.map((s, j) => `<div class="stab${j === R ? " on" : ""}"><button class="stab-pick" data-action="src" data-i="${j}" aria-pressed="${j === R}" aria-label="Compare ${esc(s.file)}${j === L ? " (already on the left)" : ""}">${markIcon(s.mark)}<span class="stab-name"><span class="mono">${esc(s.file)}</span><span class="small muted">${esc(s.typeLine)}</span></span></button><span class="stab-acts">
    ${j === L ? `<span class="shown">Left</span>` : j === R ? `<span class="shown">Right</span>${n > 2 ? `<button class="btn sm" data-action="swap" aria-label="Move ${esc(s.file)} to the left">Move to left</button>` : ""}` : ""}</span></div>`).join("");
  return `<div class="viewer"><div class="vh"><h2 class="eyebrow">Pages</h2>
    <div role="toolbar" aria-label="Page viewer" class="toolbar"><span class="seg"><button data-action="mode" data-state="image" aria-pressed="${S.mode === "image"}">Page images</button><button data-action="mode" data-state="text" aria-pressed="${S.mode === "text"}">Extracted text</button></span>
      <span class="vsep" aria-hidden="true"></span><button class="btn sm sq" data-action="zoom" data-i="-25" aria-label="Zoom out">−</button><span class="mono small" style="min-width:40px;text-align:center">×${S.zoom / 100}</span><button class="btn sm sq" data-action="zoom" data-i="25" aria-label="Zoom in">+</button></div></div>
    <div role="group" aria-label="Documents in this conflict" class="stabs">${tabs}</div>
    ${n > 2 ? `<span class="small muted">Click a document to compare it with the one on the left.</span>` : ""}
    ${S.mode === "text" ? `<span class="title-row small muted">Facts read from the page ${tip("text", "About the extracted text", "The page image is the evidence. Switch back to check.", true)}</span>` : ""}
    <div class="panes">${paneHtml("Left", it.sources[L])}${paneHtml("Right", it.sources[R])}</div></div>`;
}

const noteColor = (s: Src) => s.mark === "dec" ? "color:var(--decided);font-weight:600" : s.mark === "conflict" ? "color:var(--brick)" : s.mark === "unver" ? "color:var(--ochre)" : "color:var(--moss)";

function detailHtml(it: Item): string {
  const n = it.sources.length;
  const L = Math.min(S.placed.left, n - 1), R = Math.min(S.placed.right, n - 1);
  const cur = it.sources[Math.min(S.srcSel, n - 1)];
  const side = (s: Src, label: string) => `<div class="side" aria-label="${label}"><div class="doc"><b>${esc(s.file)}</b><span>${esc(s.typeLine)}</span></div>
    <div class="val">${segsHtml(s)}</div><div class="quote"><q>${esc(s.quote)}</q></div></div>`;
  const pair = `<div class="pair">${side(it.sources[L], "Left document")}${side(it.sources[R], "Right document")}</div>`;
  const found = `<div class="found"><h2 class="eyebrow">Values found</h2><table class="tbl"><thead><tr><th scope="col">Document</th><th scope="col" class="num" style="width:48px">Page</th><th scope="col">Value as printed</th><th scope="col"><span class="sr">Status</span></th></tr></thead><tbody>
    ${it.sources.map((s, j) => `<tr class="${j === S.srcSel ? "on" : ""}"><td style="max-width:240px"><button class="srcbtn" data-action="src" data-i="${j}" aria-pressed="${j === S.srcSel}">${markIcon(s.mark)}<span class="mono">${esc(s.file)}</span></button>${typeOnly(s) ? `<div class="small muted">${esc(typeOnly(s))}</div>` : ""}</td>
      <td class="num">${pgNo(s)}</td><td class="mono" style="overflow-wrap:anywhere;min-width:160px">${segsHtml(s)}</td><td class="small" style="${noteColor(s)};max-width:200px">${esc(s.note)}</td></tr>`).join("")}</tbody></table></div>`;
  const edit = S.editing ? `<div class="stack ruled" style="gap:8px;padding:12px 16px"><label for="fa-fix" class="lab">What does page ${pgNo(cur)} of ${esc(cur.file)} say?</label>
    <input class="input mono" id="fa-fix" value="${esc(S.draft)}" autocomplete="off" spellcheck="false">
    <span class="small muted title-row" style="gap:4px">The app read <span class="mono">${esc(cur.origValue)}</span>. ${tip("fix", "About corrections", "Your correction is marked as yours in the report.")}</span>
    <div class="foot"><button class="btn primary" data-action="save-fix">Save correction</button><button class="btn" data-action="cancel-fix">Cancel</button></div></div>`
    : `<button class="link" data-action="start-fix" style="align-self:flex-start;gap:6px;margin-top:-8px">Correct this reading <span class="key" aria-hidden="true">E</span></button>`;
  const dec = DECISIONS.map((d) => { const on = it.decision === d.k; return `<button class="decbtn${on ? " on" : ""}" data-action="decide" data-state="${d.k}" aria-pressed="${on}"><span class="keycap">${d.key}</span>
    <span style="flex:1;min-width:0"><span class="t">${d.label}</span><small>${d.help}</small></span>${on ? `<span class="dec-mk">${markIcon("dec")}</span>` : ""}</button>`; }).join("");
  const qState = it.decision === "explained" || it.decision === "reading_error" ? "Left out of questions" : it.decision === "real" ? "Included in questions" : "Included in questions unless you mark it Explained or Reading error";
  const last = S.hist[S.hist.length - 1];
  return `<div class="cf-left">
    ${it.fixNote ? `<div class="notebox ok">${SHAPE.conf(16)}<span>${esc(it.fixNote)}</span></div>` : ""}
    ${pair}${found}${edit}
    <fieldset class="decide"><legend class="eyebrow">Your decision</legend>${dec}</fieldset>
    <div class="stack" style="gap:4px"><label for="fa-note" class="eyebrow">Note for the report</label><textarea class="input" id="fa-note" rows="2" placeholder="Optional. For example: client confirmed by phone.">${esc(S.reviews[it.key]?.note ?? "")}</textarea></div>
    <div class="stack" style="gap:4px"><h2 class="eyebrow">Question for the client</h2><p class="qtext">${esc(it.question)}</p><span class="small muted">${qState} · <button class="link" style="min-height:0;font-size:13px" data-action="go" data-tab="questions">Edit in Questions</button></span></div>
    <div class="cf-actions">
    ${last ? `<span role="status" class="small muted" style="flex:1;min-width:0">${esc(last.label)}</span><button class="btn" data-action="undo">Undo <span class="key" aria-hidden="true">U</span></button>` : `<span></span>`}
    <button class="btn" data-action="next">Next conflict <span class="key" aria-hidden="true">J</span></button></div></div>`;
}

function workHtml(items: Item[], it: Item): string {
  const i = items.findIndex((x) => x.key === it.key);
  return `<div class="cf-work"><div class="crumb"><div class="title-row" style="gap:12px;flex-wrap:wrap"><h1>${esc(it.title)}</h1><span class="chip ${it.mark}">${markIcon(it.mark)}${esc(it.chip)}</span></div>
    <span class="pg">${i + 1} of ${items.length} · ${esc(it.sub)}</span></div>${detailHtml(it)}<div class="cf-view">${viewerHtml(it)}</div></div>`;
}

export function conflictsHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p>${AMBER}</main>`;
  const { items, cur } = model();
  const allDone = items.length > 0 && items.every((i) => i.decision || i.unverified && false);
  const none = showNone(items);
  const mid = none ? noneHtml(items) : S.summary && allDone ? summaryHtml(items) : cur ? workHtml(items, cur) : "";
  const nBad = problems().length;
  const partial = nBad && !S.reading ? `<div class="band" role="status" style="width:100%">${SHAPE.warn()}<b>${nBad} file${nBad === 1 ? "" : "s"} could not be read.</b><span class="grow">The conflicts below come from the other ${(S.folder?.manifest.length ?? 0) - nBad} files.</span><button class="link" style="min-height:28px;font-size:13px" data-action="go" data-tab="files">See the ${nBad} file${nBad === 1 ? "" : "s"}</button></div>` : "";
  return `<div style="flex:1;display:flex;flex-direction:column">${partial}<div class="cf" style="flex:1"><div class="cf-listwrap">${listHtml(items, cur)}</div><main class="cf-main">${mid}</main></div></div>`;
}

// ------------------------------------------------------------------ actions
const snap = (label: string) => ({ label, reviews: JSON.parse(JSON.stringify(S.reviews)), corrections: [...S.corrections], resolved: [...S.resolved] });
const saveAll = () => ctl.persist({ reviews: S.reviews, corrections: S.corrections, resolved: S.resolved });

function select(key: string): void { S.sel = key; S.srcSel = 0; S.placed = defaultPair(cache.items.find((i) => i.key === key)); S.rot = {}; S.editing = false; S.summary = false; }

function decide(k: ReviewState): void {
  const { cur, items } = cache; if (!cur || cur.decision === k) return;
  S.sel = cur.key;
  S.hist.push(snap(`${cur.title} marked as ${REVIEW_LABEL[k]}.`));
  S.reviews[cur.key] = { state: k, note: S.reviews[cur.key]?.note ?? "" };
  S.summary = items.every((i) => i.key === cur.key || i.decision);
  void saveAll(); ctl.render();
}

function undo(): void {
  const h = S.hist.pop(); if (!h) return;
  S.reviews = h.reviews; S.corrections = h.corrections; S.resolved = h.resolved; S.summary = false; S.editing = false;
  ctl.recompute(); void saveAll(); ctl.render();
}

function move(dir: number): void {
  const { items, cur } = cache; if (!items.length) return;
  const i = Math.max(0, items.findIndex((x) => x.key === cur?.key));
  select(items[(i + dir + items.length) % items.length].key); ctl.render();
}

function rawFact(page: string, c: Conflict, value: string): Fact | undefined {
  const facts = (S.extraction?.pages[page]?.facts ?? []) as unknown as Fact[];
  return facts.find((f) => f.attribute === c.category && f.value === value) ?? facts.find((f) => f.attribute === c.category && (f.quote ?? "").includes(value)) ?? facts.find((f) => f.attribute === c.category);
}

function startFix(): void {
  const { cur } = cache; if (!cur) return;
  const s = cur.sources[Math.min(S.srcSel, cur.sources.length - 1)];
  const f = rawFact(s.page, cur.conflict, s.value);
  S.draft = f ? (S.corrections.find((x) => x.page === s.page && x.attribute === cur.conflict.category)?.to ?? f.value) : s.value;
  S.editing = true; ctl.render();
  (document.getElementById("fa-fix") as HTMLInputElement | null)?.select();
}

function saveFix(): void {
  const { cur } = cache; if (!cur) return;
  const s = cur.sources[Math.min(S.srcSel, cur.sources.length - 1)];
  const f = rawFact(s.page, cur.conflict, s.value);
  const to = S.draft.trim();
  if (!f || !to || to === s.value) { S.editing = false; ctl.render(); return; }
  const before = snap(`Corrected ${s.file} from ${s.origValue} to ${to}.`);
  const corr: Correction = { page: s.page, attribute: cur.conflict.category, subject: f.subject, from: f.value, to, quote: f.quote, at: Date.now() };
  const prev = S.report?.conflicts ?? [];
  S.corrections = [...S.corrections.filter((x) => !(x.page === corr.page && x.attribute === corr.attribute && x.subject === corr.subject)), corr];
  ctl.recompute();
  const now = new Set((S.report?.conflicts ?? []).map(conflictKey));
  let marked = false;
  for (const c of prev) {
    const k = conflictKey(c);
    if (now.has(k) || !c.pages.includes(corr.page)) continue;
    S.resolved = [...S.resolved.filter((r) => r.key !== k), { key: k, conflict: c, correction: corr }];
    if (!S.reviews[k]?.state) { S.reviews[k] = { state: "reading_error", note: S.reviews[k]?.note ?? "" }; marked = true; }
    select(k);
  }
  before.label += marked ? " Marked as Reading error." : "";
  S.hist.push(before);
  S.editing = false; void saveAll(); ctl.render();
}

export async function conflictsAction(t: HTMLElement, _e: Event): Promise<boolean> {
  const a = t.dataset.action;
  if (a === "pick") { select(t.dataset.key!); ctl.render(); }
  else if (a === "decide") decide(t.dataset.state as ReviewState);
  else if (a === "undo") undo();
  else if (a === "next") move(1);
  else if (a === "start-fix") startFix();
  else if (a === "save-fix") saveFix();
  else if (a === "cancel-fix") { S.editing = false; ctl.render(); }
  else if (a === "src") { const i = Number(t.dataset.i); S.srcSel = i; const { cur } = cache; if (cur && i !== S.placed.left && i !== S.placed.right) S.placed.right = i; S.editing = false; ctl.render(); }
  else if (a === "swap") { const { left, right } = S.placed; S.placed = { left: right, right: left }; S.srcSel = S.placed.left; ctl.render(); }
  else if (a === "place") { const i = Number(t.dataset.i); if (t.dataset.state === "left") S.placed.left = i; else S.placed.right = i; S.srcSel = i; ctl.render(); }
  else if (a === "mode") { S.mode = t.dataset.state as "image" | "text"; ctl.render(); }
  else if (a === "zoom") { S.zoom = Math.min(200, Math.max(75, S.zoom + Number(t.dataset.i))); ctl.render(); }
  else if (a === "rot") { const side = t.dataset.state!; S.rot[side] = (S.rot[side] ?? 0) + Number(t.dataset.i); ctl.render(); }
  else return false;
  return true;
}

export function conflictsChange(t: HTMLInputElement): boolean {
  if (t.id === "fa-note") {
    const { cur } = cache; if (!cur) return true;
    S.reviews[cur.key] = { state: S.reviews[cur.key]?.state ?? "", note: t.value };
    void saveAll(); return true;
  }
  if (t.id === "fa-fix") { S.draft = t.value; return true; }
  return false;
}

export function conflictsKey(e: KeyboardEvent): boolean {
  const k = e.key;
  const field = document.activeElement as HTMLElement | null;
  if (S.editing && field?.id === "fa-fix") { return false; }
  if (k === "j" || k === "J") move(1);
  else if (k === "k" || k === "K") move(-1);
  else if (k === "1") decide("real");
  else if (k === "2") decide("explained");
  else if (k === "3") decide("reading_error");
  else if (k === "e" || k === "E") startFix();
  else if (k === "u" || k === "U") undo();
  else return false;
  e.preventDefault();
  return true;
}

/** Enter and Escape inside the correction field. */
document.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement;
  if (el?.id !== "fa-fix") return;
  if (e.key === "Enter") { e.preventDefault(); S.draft = (el as HTMLInputElement).value; saveFix(); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); S.editing = false; ctl.render(); }
});

export { ITEM_LABEL, unreadCount };
