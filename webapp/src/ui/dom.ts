/** Small DOM helpers: escaping, status shapes, info buttons. No state of its own except which info text is open. */
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const svg = (inner: string, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 14 14" aria-hidden="true" focusable="false">${inner}</svg>`;
export const SHAPE = {
  conflict: (s = 14) => svg(`<path d="M7 1 13 7 7 13 1 7Z" fill="#B42318"/>`, s),
  unver: (s = 14) => svg(`<circle cx="7" cy="7" r="5.5" fill="none" stroke="#8A5A00" stroke-width="1.8" stroke-dasharray="1.6 2.2" stroke-linecap="round"/>`, s),
  conf: (s = 14) => svg(`<circle cx="7" cy="7" r="6" fill="#1E6B3A"/><path d="m4 7.2 2 2 4-4.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`, s),
  dec: (s = 14) => svg(`<rect x="2" y="2" width="10" height="10" rx="1.5" fill="#33415C"/>`, s),
  gap: (s = 14) => svg(`<rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="#5B616B" stroke-width="1.2"/><path d="M3 11 11 3M3 7l4-4M7 11l4-4" stroke="#5B616B" stroke-width="1.2"/>`, s),
  overlap: (s = 14) => svg(`<rect x="1.5" y="3" width="11" height="8" rx="1.5" fill="none" stroke="#B42318" stroke-width="1.8"/>`, s),
  disputed: (s = 14) => svg(`<rect x="1.5" y="3" width="11" height="8" rx="1.5" fill="none" stroke="#B42318" stroke-width="1.6" stroke-dasharray="3 2"/>`, s),
  event: (s = 14) => svg(`<path d="M7 1.5 13 12H1Z" fill="#16181D"/>`, s),
  warn: (s = 16) => svg(`<path d="M7 1.2 13.2 12.4H.8Z" fill="none" stroke="#8A5A00" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 5.4v3.2" stroke="#8A5A00" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="10.4" r=".9" fill="#8A5A00"/>`, s),
  err: (s = 16) => svg(`<circle cx="7" cy="7" r="6" fill="none" stroke="#8A5A00" stroke-width="1.6"/><path d="M7 3.8v4" stroke="#8A5A00" stroke-width="1.7" stroke-linecap="round"/><circle cx="7" cy="10.3" r=".95" fill="#8A5A00"/>`, s),
  note: (s = 16) => svg(`<circle cx="7" cy="7" r="6" fill="none" stroke="#8A5A00" stroke-width="1.5"/><path d="M7 6.2v4" stroke="#8A5A00" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="3.9" r=".95" fill="#8A5A00"/>`, s),
  file: (s = 16) => svg(`<path d="M3 1.5h5.5L11.5 4.5v8h-8.5Z" fill="none" stroke="#5B616B" stroke-width="1.3" stroke-linejoin="round"/>`, s),
  done: (s = 16) => SHAPE.conf(s),
  rotL: (s = 16) => svg(`<path d="M3.2 6.2A4.6 4.6 0 1 1 4 10.4" fill="none" stroke="#16181D" stroke-width="1.3" stroke-linecap="round"/><path d="M1.6 3.6 3.2 6.4 6 4.8" fill="none" stroke="#16181D" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`, s),
  rotR: (s = 16) => svg(`<path d="M10.8 6.2A4.6 4.6 0 1 0 10 10.4" fill="none" stroke="#16181D" stroke-width="1.3" stroke-linecap="round"/><path d="M12.4 3.6 10.8 6.4 8 4.8" fill="none" stroke="#16181D" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`, s),
};
export type Mark = "conflict" | "unver" | "conf" | "dec";
export const markChip = (m: Mark, label: string) => `<span class="chip ${m}">${SHAPE[m]()}${esc(label)}</span>`;
export const markIcon = (m: Mark) => SHAPE[m]();

/** The amber box that must appear on every screen. */
export const AMBER = `<div class="amber" role="note">${SHAPE.note()}<span>Values not flagged are not guaranteed correct.</span></div>`;

/** A 32 px "?" button with a short explanation: opens on hover and focus, stays on click, Esc closes. */
export function tip(id: string, label: string, text: string, right = false): string {
  return `<span class="tip${right ? " right" : ""}" data-tip="${esc(id)}"><button type="button" aria-label="${esc(label)}" aria-expanded="false" aria-controls="tip-${esc(id)}"><span aria-hidden="true">?</span></button><span class="pop" id="tip-${esc(id)}" role="tooltip" hidden>${esc(text)}</span></span>`;
}

let pinned: HTMLElement | null = null;
function setOpen(t: HTMLElement | null, open: boolean) {
  if (!t) return;
  (t.querySelector(".pop") as HTMLElement).hidden = !open;
  t.querySelector("button")!.setAttribute("aria-expanded", String(open));
  if (!open && pinned === t) pinned = null;
}
export function installTips(root: HTMLElement): void {
  const closeAll = (except?: HTMLElement) => root.querySelectorAll<HTMLElement>(".tip").forEach((t) => { if (t !== except) setOpen(t, false); });
  root.addEventListener("mouseover", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t) { closeAll(t); setOpen(t, true); } });
  root.addEventListener("mouseout", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t && t !== pinned && !t.contains(e.relatedTarget as Node) && !t.querySelector("button:focus-visible")) setOpen(t, false); });
  root.addEventListener("focusin", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t) { closeAll(t); setOpen(t, true); } });
  root.addEventListener("focusout", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t && t !== pinned) setOpen(t, false); });
  root.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(".tip");
    if (!t) { closeAll(); pinned = null; return; }
    if (!(e.target as HTMLElement).closest("button")) return;
    if (pinned === t) { setOpen(t, false); pinned = null; } else { closeAll(t); setOpen(t, true); pinned = t; }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const open = root.querySelector(".tip button[aria-expanded='true']"); if (open) { closeAll(); pinned = null; e.stopPropagation(); } } }, true);
}
