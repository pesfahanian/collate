/** Conflicts: list on the left, two pages side by side in the middle, details and the decision on the right. */
import type { Conflict, Fact } from "../../core/types";
import { ctl } from "../ctl";
import { buildItems, ITEM_LABEL, type Item, type Src } from "../derive";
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
  cache = { items, cur };
  return cache;
}

const pageUrl = (id: string) => S.folder?.pages.find((p) => p.id === id)?.url ?? "";
const segsHtml = (s: Src) => s.segs.map((g) => (g.d ? `<span class="diff">${esc(g.t)}</span>` : esc(g.t))).join("");

function listHtml(items: Item[], cur: Item | null): string {
  const nAll = items.length, nDone = items.filter((i) => i.decision).length;
  const rows = items.map((it) => `<button class="li" data-action="pick" data-key="${esc(it.key)}" ${cur && it.key === cur.key && !showNone(items) ? 'aria-current="true"' : ""}>
    <span class="li-top"><b>${esc(it.title)}</b><span class="mono small muted">${it.nDocs} doc${it.nDocs === 1 ? "" : "s"}</span></span>
    <span class="muted" style="font-size:14px;line-height:20px">${esc(it.sub)}</span>
    <span class="chip ${it.mark}">${markIcon(it.mark)}${esc(it.chip)}</span></button>`).join("");
  return `<aside class="cf-list" aria-label="Conflicts list"><div class="cf-listhead"><div class="title-row" style="justify-content:space-between">
    <h2 class="h-section title-row" style="gap:2px">Conflicts ${tip("keys", "Keyboard shortcuts", "Keyboard J and K: next and previous conflict. 1, 2, 3: decide. E: correct a reading. U: undo.")}</h2><span class="small muted">${nDone} of ${nAll} reviewed</span></div>
    <span class="progress" aria-hidden="true"><span style="width:${nAll ? Math.round((nDone / nAll) * 100) : 0}%"></span></span></div>
    <div class="cf-items" data-scroll="list">${rows || `<p class="muted" style="padding:16px">No conflicts in the pages read so far.</p>`}</div>
    <div class="cf-listfoot">${AMBER}${tip("flag", "About unflagged values", "Check anything that matters against the page.")}</div></aside>`;
}

const showNone = (items: Item[]) => !S.sel && !items.some((i) => !i.unverified && !i.resolved);

function noneHtml(items: Item[]): string {
  const r = S.report!, f = S.folder!;
  const nUn = items.filter((i) => i.unverified).length, nGap = r.gaps.length;
  const extra = nGap || nUn ? `<div class="stack">${nGap ? `<div class="title-row"><span class="chip plain" style="padding:0 6px">${SHAPE.gap()}</span><b>${nGap} gap${nGap === 1 ? "" : "s"} found</b><button class="link" data-action="go" data-tab="timeline">See them on the timeline</button></div>` : ""}
    ${nUn ? `<div class="title-row">${SHAPE.unver()}<b>${nUn} value${nUn === 1 ? " is" : "s are"} unverified</b><span class="muted">Check ${nUn === 1 ? "it" : "them"} in the list.</span></div>` : ""}</div>` : "";
  return `<section aria-labelledby="none-title" class="card" style="max-width:680px;padding:40px 44px;gap:16px">
    ${nGap || nUn ? "" : SHAPE.conf(40)}<h1 class="h-display" id="none-title">No conflicts found</h1>
    <p>Collate compared ${r.summary.facts} facts across ${f.manifest.length} files (${f.pages.length} pages) and found no values that disagree.</p>
    <div class="title-row" style="align-items:flex-start;gap:10px">${SHAPE.note(18)}<span>This does not mean every value is right. <b>${oneSource().length} values appear in only one document</b>, so there was nothing to compare them with.</span></div>${extra}
    <div class="amber" role="note">${SHAPE.note()}<span>Values not flagged are not guaranteed correct.</span></div>
    <div class="foot"><button class="btn primary big" data-action="go" data-tab="export">Export report</button><button class="btn big" data-action="go" data-tab="timeline">Open the timeline</button>
    <button class="btn big" data-action="go" data-tab="questions">Questions for the client</button><button class="btn big" data-action="go" data-tab="values">See values with one source</button></div></section>`;
}

function summaryHtml(items: Item[]): string {
  const rows = (["real", "explained", "reading_error"] as ReviewState[]).map((k) => {
    const xs = items.filter((i) => i.decision === k);
    return `<div class="sum-row"><span class="chip dec">${SHAPE.dec()}${REVIEW_LABEL[k]}</span><b>${xs.length}</b><span class="muted">${esc(xs.map((x) => x.title).join(", ") || "None")}</span></div>`;
  }).join("");
  const nq = items.filter((i) => i.decision === "real").length;
  return `<section aria-label="Review finished" class="card" style="max-width:680px;padding:40px 44px;gap:20px"><div class="title-row" style="color:var(--moss);font-weight:600">${SHAPE.conf(20)}Review finished</div>
    <h2 class="h-display title-row">All ${items.length} conflicts reviewed ${tip("done", "About changing a decision", "To change a decision, choose the conflict in the list.")}</h2>
    <div class="stack">${rows}</div><div class="foot"><button class="btn primary big" data-action="go" data-tab="questions">Check ${nq} question${nq === 1 ? "" : "s"} for the client</button><button class="btn big" data-action="go" data-tab="export">Export report</button></div></section>`;
}

function paneHtml(side: "Left" | "Right", s: Src): string {
  const rot = S.rot[side] ?? 0;
  const sel = side === "Left" ? S.srcSel === S.placed.left : S.srcSel === S.placed.right;
  const body = S.mode === "image"
    ? (pageUrl(s.page) ? `<div class="well"><img src="${pageUrl(s.page)}" alt="${esc(s.file)}, page ${s.page.split("_p")[1]}" style="width:${S.zoom}%;transform:rotate(${rot}deg)"></div>` : `<div class="well muted" style="padding:16px">Page image not available.</div>`)
    : textHtml(s);
  return `<section class="pane${sel ? " sel" : ""}" aria-label="${side} page"><div class="pane-head"><span class="side-tag">${side}</span>
    <span class="grow" style="min-width:0;display:flex;flex-direction:column"><span class="mono small" style="overflow:hidden;text-overflow:ellipsis">${esc(s.file)}</span><span class="small muted">${esc(s.typeLine)} of ${s.pageOf}${s.lang ? " · " + esc(s.lang) : ""}</span></span>
    <button class="btn sm sq" data-action="rot" data-state="${side}" data-i="-90" aria-label="Rotate ${side} page left">⟲</button><button class="btn sm sq" data-action="rot" data-state="${side}" data-i="90" aria-label="Rotate ${side} page right">⟳</button></div>
    ${body}<span class="small">Quote: <span class="mono">“${esc(s.quote)}”</span></span></section>`;
}

function textHtml(s: Src): string {
  const facts = (S.extraction?.pages[s.page]?.facts ?? []) as Fact[];
  return `<div class="well" style="padding:12px;display:flex;flex-direction:column;gap:6px;align-items:stretch"><div class="small muted" style="font-weight:600">Facts read from this page</div>
    ${facts.length ? facts.map((f) => `<div class="mono" style="font-size:14px;line-height:21px;padding:3px 6px;${f.value === s.value || f.quote === s.quote ? "background:var(--indigo-100);outline:1px solid var(--indigo-700)" : ""}">${esc(f.attribute.replace(/_/g, " "))}: ${esc(f.value)}${f.start || f.end ? ` (${esc(f.start ?? "")} to ${esc(f.end ?? "")})` : ""}</div>`).join("") : `<span class="muted">No facts read from this page.</span>`}</div>`;
}

function viewerHtml(it: Item): string {
  const n = it.sources.length;
  const L = Math.min(S.placed.left, n - 1), R = Math.min(S.placed.right, n - 1);
  const tabs = it.sources.map((s, j) => `<div class="stab${j === L || j === R ? " on" : ""}">${markIcon(s.mark)}<span class="mono small" style="white-space:nowrap">${esc(s.file)}</span><span class="small muted" style="white-space:nowrap">${esc(s.typeLine)}</span>
    ${j === L || j === R ? `<span class="shown">${j === L ? "Left" : "Right"}</span>` : ""}
    ${!(j === L || j === R) && n > 2 ? `<button class="btn sm" data-action="place" data-state="left" data-i="${j}" aria-label="Show ${esc(s.file)} on the left">Show left</button><button class="btn sm" data-action="place" data-state="right" data-i="${j}" aria-label="Show ${esc(s.file)} on the right">Show right</button>` : ""}</div>`).join("");
  return `<div class="viewer"><div role="group" aria-label="Documents in this conflict" class="stabs">${tabs}</div>
    ${n > 2 ? `<span class="small muted">Showing 2 of ${n} documents. Use “Show left” or “Show right” to swap.</span>` : ""}
    <div role="toolbar" aria-label="Page viewer" class="toolbar"><span class="seg"><button data-action="mode" data-state="image" aria-pressed="${S.mode === "image"}">Page images</button><button data-action="mode" data-state="text" aria-pressed="${S.mode === "text"}">Extracted text</button></span>
      <span class="vsep" aria-hidden="true"></span><button class="btn sm sq" data-action="zoom" data-i="-25" aria-label="Zoom out">−</button><span class="mono small" style="min-width:44px;text-align:center">×${S.zoom / 100}</span><button class="btn sm sq" data-action="zoom" data-i="25" aria-label="Zoom in">+</button></div>
    <div class="panes">${paneHtml("Left", it.sources[L])}${paneHtml("Right", it.sources[R])}</div>
    ${S.mode === "text" ? `<span class="title-row small muted">Facts read from the page ${tip("text", "About the extracted text", "The page image is the evidence. Switch back to check.")}</span>` : ""}</div>`;
}

function detailHtml(it: Item): string {
  const cur = it.sources[Math.min(S.srcSel, it.sources.length - 1)];
  const srcCards = it.sources.map((s, j) => `<button class="srccard${j === S.srcSel ? " sel" : ""}" data-action="src" data-i="${j}"><span class="title-row" style="gap:6px;width:100%;min-width:0">${markIcon(s.mark)}<span class="mono" style="flex:1;min-width:0;font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.file)}</span></span>
    <span class="small muted" style="white-space:nowrap">${esc(s.typeLine)}</span><span class="mono" style="font-size:15px;font-weight:500">${segsHtml(s)}</span>
    ${s.value !== s.origValue && !s.corrected ? "" : ""}
    <span class="small"><span class="muted">Quote:</span> <span class="mono">“${esc(s.quote)}”</span></span>
    <span class="small" style="${s.mark === "dec" ? "color:var(--indigo-700);font-weight:600" : s.mark === "conflict" ? "color:var(--brick)" : s.mark === "unver" ? "color:var(--ochre)" : "color:var(--moss)"}">${esc(s.note)}</span></button>`).join("");
  const edit = S.editing ? `<div class="stack" style="gap:8px"><label for="fa-fix" class="lab">What does page ${cur.page.split("_p")[1]} of ${esc(cur.file)} say?</label>
    <input class="input mono" id="fa-fix" value="${esc(S.draft)}" autocomplete="off" spellcheck="false">
    <span class="small muted">The app read <span class="mono">${esc(cur.origValue)}</span>. ${tip("fix", "About corrections", "Your correction is marked as yours in the report.")}</span>
    <div class="foot"><button class="btn primary" data-action="save-fix">Save correction</button><button class="btn" data-action="cancel-fix">Cancel</button></div></div>`
    : `<button class="link" data-action="start-fix" style="align-self:flex-start">Correct this reading <span class="key" aria-hidden="true">E</span></button>`;
  const dec = DECISIONS.map((d) => { const on = it.decision === d.k; return `<button class="dec${on ? " on" : ""}" data-action="decide" data-state="${d.k}" aria-pressed="${on}"><span class="keycap">${d.key}</span>
    <span style="display:flex;flex-direction:column;flex:1"><span style="font-weight:600">${d.label}</span><span class="small muted" style="${on ? "color:var(--indigo-700)" : ""}">${d.help}</span></span>${on ? markIcon("dec") : ""}</button>`; }).join("");
  const qState = it.decision === "explained" || it.decision === "reading_error" ? "Left out of questions" : it.decision === "real" ? "Included in questions" : "Included in questions unless you mark it Explained or Reading error";
  const last = S.hist[S.hist.length - 1];
  return `<aside class="cf-detail" aria-label="Conflict details"><div class="stack" style="gap:8px"><span class="chip ${it.mark}">${markIcon(it.mark)}${esc(it.chip)}</span><h2 class="h-title">${esc(it.title)}</h2></div>
    ${it.fixNote ? `<div class="title-row" style="padding:8px 12px;border:1px solid rgba(40,94,54,.45);background:var(--moss-bg);border-radius:8px;gap:10px">${SHAPE.conf(16)}<span>${esc(it.fixNote)}</span></div>` : ""}
    <div class="stack"><div class="eyebrow">Values found</div>${srcCards}${edit}</div>
    <fieldset class="stack" style="border:0;margin:0;padding:0;gap:6px"><legend class="eyebrow" style="padding:0 0 6px">Your decision</legend>${dec}</fieldset>
    <div class="stack" style="gap:6px"><label for="fa-note" class="eyebrow">Note for the report</label><textarea class="input" id="fa-note" rows="2" placeholder="Optional. For example: client confirmed by phone.">${esc(S.reviews[it.key]?.note ?? "")}</textarea></div>
    <div class="stack" style="gap:4px"><div class="eyebrow">Question for the client</div><p style="font:16px/23px var(--serif)">${esc(it.question)}</p><span class="small muted">${qState} · <button class="link" style="min-height:0;font-size:13px" data-action="go" data-tab="questions">Edit in Questions</button></span></div>
    <div class="grow"></div><div class="foot" style="justify-content:space-between;border-top:1px solid var(--hair);padding-top:12px">
    ${last ? `<span role="status" class="small muted" style="flex:1;min-width:0">${esc(last.label)}</span><button class="btn" data-action="undo">Undo <span class="key" aria-hidden="true">U</span></button>` : `<span></span>`}
    <button class="btn" data-action="next">Next conflict <span class="key" aria-hidden="true">J</span></button></div></aside>`;
}

export function conflictsHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p></main>`;
  const { items, cur } = model();
  const allDone = items.length > 0 && items.every((i) => i.decision || i.unverified && false);
  const none = showNone(items);
  const mid = none ? noneHtml(items) : S.summary && allDone ? summaryHtml(items) : cur ? viewerHtml(cur) : "";
  const nBad = problems().length;
  const partial = nBad && !S.reading ? `<div class="band" role="status" style="width:100%">${SHAPE.warn()}<b>${nBad} file${nBad === 1 ? "" : "s"} could not be read.</b><span class="grow">The conflicts below come from the other ${(S.folder?.manifest.length ?? 0) - nBad} files.</span><button class="link" data-action="go" data-tab="files">See the ${nBad} file${nBad === 1 ? "" : "s"}</button></div>` : "";
  return `<div style="flex:1;display:flex;flex-direction:column">${partial}<div class="cf" style="flex:1">${listHtml(items, cur)}<main class="cf-main">${mid}</main>${!none && cur && !(S.summary && allDone) ? detailHtml(cur) : none ? "" : cur ? detailHtml(cur) : ""}</div></div>`;
}

// ------------------------------------------------------------------ actions
const snap = (label: string) => ({ label, reviews: JSON.parse(JSON.stringify(S.reviews)), corrections: [...S.corrections], resolved: [...S.resolved] });
const saveAll = () => ctl.persist({ reviews: S.reviews, corrections: S.corrections, resolved: S.resolved });

function select(key: string): void { S.sel = key; S.srcSel = 0; S.placed = { left: 0, right: 1 }; S.rot = {}; S.editing = false; S.summary = false; }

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
