import { ctl } from "../ctl";
import { AMBER, esc, SHAPE, tip } from "../dom";
import { S } from "../state";
import { buildMarks, timelinePeople, type Facet, type TMark } from "../tlmodel";

const FACETS: Facet[] = ["Residence", "Employment", "Entries", "Marriage"];
const STATUS: Record<TMark["status"], { label: string; cls: string; icon: string }> = {
  ok: { label: "Confirmed", cls: "conf", icon: SHAPE.conf() }, one: { label: "One source", cls: "plain", icon: "" },
  overlap: { label: "Overlap", cls: "conflict", icon: SHAPE.overlap() }, gap: { label: "Gap", cls: "plain", icon: SHAPE.gap() },
  disputed: { label: "Disputed", cls: "conflict", icon: SHAPE.disputed() },
};
const statusChip = (m: TMark) => `<span class="chip ${STATUS[m.status].cls}">${STATUS[m.status].icon}${STATUS[m.status].label}</span>`;

function model() {
  const people = timelinePeople();
  const person = people.includes(S.tlPerson) ? S.tlPerson : people[0] ?? "";
  const marks = buildMarks(person);
  const ys = marks.flatMap((m) => [m.a, m.b, m.disputeStart ?? m.a, m.disputeEnd ?? m.b]);
  const y0 = ys.length ? Math.floor(Math.min(...ys) / 12) : 2016, y1 = ys.length ? Math.floor(Math.max(...ys) / 12) + 1 : 2026;
  const close = y1 - y0 > 6;
  const win = S.tlZoom === "close" && close ? { s: (y1 - 5) * 12, e: y1 * 12 } : { s: y0 * 12, e: y1 * 12 };
  return { people, person, marks, y0, y1, close, win };
}

function bar(m: TMark, win: { s: number; e: number }): string {
  const span = win.e - win.s, P = (x: number) => ((x - win.s) / span) * 100;
  const l = Math.max(0, P(m.a)), r = Math.min(100, P(m.b));
  if (r <= 0 || l >= 100) return "";
  const top = m.lane * 38 + 6;
  const sel = S.tlSel === m.id ? " sel" : "";
  const aria = `${m.title}, ${m.from} to ${m.to}, ${STATUS[m.status].label}`;
  if (m.kind === "event" || m.kind === "dispEvent") {
    const x = Math.max(0, Math.min(100, P(m.a))), x2 = P(m.b);
    return `${m.kind === "dispEvent" && x2 > x ? `<span class="tl-dispspan" style="left:${x}%;width:${Math.min(100, x2) - x}%;top:${top + 6}px" aria-hidden="true"></span>` : ""}
      <button class="tl-mark ev${sel}" data-action="tl-pick" data-id="${m.id}" aria-label="${esc(aria)}" style="left:${x}%;top:${top}px">${m.status === "disputed" ? SHAPE.disputed(16) : SHAPE.event(16)}<span class="tl-text">${esc(m.title)} ${esc(m.from)}</span></button>`;
  }
  const dsL = m.disputeStart != null ? Math.max(0, P(m.disputeStart)) : null, deR = m.disputeEnd != null ? Math.min(100, P(m.disputeEnd)) : null;
  const cls = `tl-mark bar ${m.status}${m.openStart ? " openstart" : ""}${m.lastDoc ? " lastdoc" : ""}${m.kind === "gap" ? " gapbar" : ""}${sel}`;
  return `${dsL != null && dsL < l ? `<span class="tl-dispspan" style="left:${dsL}%;width:${l - dsL}%;top:${top + 6}px" aria-hidden="true"></span>` : ""}
    ${deR != null && deR > r ? `<span class="tl-dispspan" style="left:${r}%;width:${deR - r}%;top:${top + 6}px" aria-hidden="true"></span>` : ""}
    <button class="${cls}" data-action="tl-pick" data-id="${m.id}" aria-label="${esc(aria)}" style="left:${l}%;width:${Math.max(0.8, r - l)}%;top:${top}px"><span class="tl-text">${STATUS[m.status].icon}${esc(m.kind === "gap" ? m.title : m.title)}${m.lastDoc ? ` · last document ${esc(m.lastDoc)}` : ""}${m.openStart ? " · start not stated" : ""}</span></button>`;
}

function chart(ms: ReturnType<typeof model>, shown: TMark[]): string {
  const { win } = ms;
  const ticks: string[] = [], grid: string[] = [];
  for (let y = Math.ceil(win.s / 12); y * 12 < win.e; y++) {
    const p = ((y * 12 - win.s) / (win.e - win.s)) * 100;
    ticks.push(`<span class="tl-tick" style="left:${p}%">${y}</span><span class="tl-grid" style="left:${p}%" aria-hidden="true"></span>`);
    grid.push(`<span class="tl-grid" style="left:${p}%" aria-hidden="true"></span>`);
  }
  const rows = FACETS.filter((f) => !S.tlOff[f] && shown.some((m) => m.facet === f)).map((f) => {
    const mk = shown.filter((m) => m.facet === f);
    const lanes = Math.max(...mk.map((m) => m.lane)) + 1;
    return `<div class="tl-row"><div class="tl-name">${f}</div><div class="tl-lane" style="height:${lanes * 38 + 12}px">${grid.join("")}${mk.map((m) => bar(m, win)).join("")}</div></div>`;
  }).join("");
  const key = (cls: string, label: string) => `<span class="title-row" style="gap:6px"><span class="tl-key ${cls}" aria-hidden="true"></span>${label}</span>`;
  return `<div class="ruled" style="overflow:hidden"><div class="tl-scroll"><div class="tl-axis"><div class="tl-name muted" style="font-size:12px">Facet</div><div class="tl-lane" style="height:34px">${ticks.join("")}</div></div>${rows || `<p class="muted" style="padding:16px">Nothing to show for the facets selected.</p>`}</div></div>
    <div class="foot small muted" style="gap:6px 16px">${key("period", "Period")}${key("openstart", "Start not stated")}${key("lastdoc", "Last document")}${key("gapbar", "Gap")}${key("overlap", "Overlap")}${key("disputed", "Disputed")}<span class="title-row" style="gap:6px">${SHAPE.event(14)}Event</span>
      ${tip("legend", "What the marks mean", "Period: a span of time with a source. Start not stated: a document gives only the end date. Last document: the period ends at the last date a document supports. Gap: no document covers the period. Overlap: two periods of the same kind at once. Disputed: documents give different dates. Event: a single date, such as an entry.")}</div>`;
}

function table(shown: TMark[]): string {
  const rows = [...shown].sort((a, b) => a.a - b.a);
  return `<div class="ruled" style="overflow:auto"><table class="tbl"><thead><tr><th scope="col">Facet</th><th scope="col">What</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Status</th><th scope="col">Sources</th></tr></thead><tbody>
    ${rows.map((m) => `<tr><td>${m.facet}</td><td><button class="link" data-action="tl-pick" data-id="${m.id}">${esc(m.title)}</button></td><td class="mono" style="white-space:nowrap">${esc(m.from)}</td><td class="mono" style="white-space:nowrap">${esc(m.to)}</td><td>${statusChip(m)}</td>
      <td class="mono small">${m.sources.map((s) => `${esc(s.file)} p. ${s.pageNo}`).join("; ") || "None"}</td></tr>`).join("")}</tbody></table></div>`;
}

function aside(m: TMark | undefined): string {
  if (!m) return `<aside class="tl-aside" aria-label="Selected mark"><p class="muted">Choose a mark to see its sources.</p></aside>`;
  return `<aside class="tl-aside" aria-label="Selected mark">${statusChip(m)}<h2 class="h-title">${esc(m.title)}</h2><span class="muted mono small">${esc(m.from)}${m.to !== m.from ? " to " + esc(m.to) : ""}</span>
    <h3 class="eyebrow" style="margin-top:8px;padding-bottom:6px;border-bottom:1px solid var(--rule)">Sources</h3>
    ${m.sources.map((s) => `<button class="srccard" data-action="open-page" data-page="${esc(s.page)}" data-quote="${esc(s.quote)}"><span><span class="mono small" style="font-weight:600">${esc(s.file)}</span>${s.type ? `<span class="small muted"> · ${esc(s.type)}</span>` : ""} <span class="small mono">p. ${s.pageNo}</span></span>
      <span class="quote" style="border:0;padding:0"><q>${esc(s.quote)}</q></span><span class="link small" style="min-height:0;font-size:13px">Open the page</span></button>`).join("")}
    ${m.sources.length ? "" : `<p class="muted">No document covers this period.</p>`}
    ${m.question ? `<div class="stack" style="gap:4px;margin-top:8px"><h3 class="eyebrow">Question for the client</h3><p class="qtext">${esc(m.question)}</p><button class="link" style="align-self:flex-start;min-height:0;font-size:13px" data-action="go" data-tab="questions">Edit in Questions</button></div>` : ""}</aside>`;
}

export function timelineHtml(): string {
  if (!S.report) return `<main class="page"><p class="muted">Nothing has been read yet.</p>${AMBER}</main>`;
  const ms = model();
  const shown = ms.marks.filter((m) => !S.tlOff[m.facet]);
  const sel = ms.marks.find((m) => m.id === S.tlSel) ?? ms.marks.find((m) => m.status !== "ok" && m.status !== "one") ?? ms.marks[0];
  if (!ms.marks.length) return `<main class="page"><div class="title-row"><h1 class="h-display">Timeline</h1></div><p class="muted">No dated residences, jobs, entries or marriages were read.</p>${AMBER}</main>`;
  const seg = (name: string, label: string, on: boolean, a: string) => `<button data-action="${a}" data-state="${name}" aria-pressed="${on}">${label}</button>`;
  return `<div class="tl"><main class="tl-main"><div class="foot" style="justify-content:space-between"><div class="title-row"><h1 class="h-display">Timeline for ${ms.people.length > 1 ? `<select class="input" id="tl-person" aria-label="Person" style="width:auto;font:600 20px var(--sans);height:36px">${ms.people.map((p) => `<option ${p === ms.person ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>` : esc(ms.person)}</h1>
    ${tip("intro", "About the timeline", "Built from the dates on the pages. Each mark shows its sources. Gaps are stretches with no address on record. Nothing is guessed.")}</div>
    <div class="foot"><span class="seg" role="group" aria-label="View">${seg("chart", "Timeline", S.tlView === "chart", "tl-view")}${seg("table", "Table", S.tlView === "table", "tl-view")}</span>
    ${ms.close ? `<span class="seg" role="group" aria-label="Zoom">${seg("all", `${ms.y0} to ${ms.y1 - 1}`, S.tlZoom === "all", "tl-zoom")}${seg("close", `${ms.y1 - 5} to ${ms.y1 - 1}`, S.tlZoom === "close", "tl-zoom")}</span>` : ""}</div></div>
    <div class="foot small facets" style="gap:6px 16px" role="group" aria-label="Facets shown"><span class="eyebrow">Show</span>${FACETS.map((f) => `<label><input type="checkbox" data-facet="${f}" ${S.tlOff[f] ? "" : "checked"}>${f}</label>`).join("")}</div>
    ${S.tlView === "chart" ? chart(ms, shown) : table(shown)}${AMBER}</main>${aside(sel)}</div>`;
}

export function timelineAction(t: HTMLElement): boolean {
  const a = t.dataset.action;
  if (a === "tl-pick") { S.tlSel = t.dataset.id!; ctl.render(); }
  else if (a === "tl-view") { S.tlView = t.dataset.state as "chart" | "table"; ctl.render(); }
  else if (a === "tl-zoom") { S.tlZoom = t.dataset.state as "all" | "close"; ctl.render(); }
  else if (a === "open-page") { S.pageView = { page: t.dataset.page!, quote: t.dataset.quote ?? "" }; ctl.render(); }
  else return false;
  return true;
}
export function timelineChange(t: HTMLInputElement): boolean {
  if (t.dataset.facet) { S.tlOff[t.dataset.facet] = !t.checked; ctl.render(); return true; }
  if (t.id === "tl-person") { S.tlPerson = t.value; S.tlSel = ""; ctl.render(); return true; }
  return false;
}
