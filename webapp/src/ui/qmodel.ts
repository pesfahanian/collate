/** The questions for the client: one per conflict, gap or overlap, plus any the lawyer adds. Plain templates, no model. */
import { isRoleLabel } from "../core/compare";
import { buildItems } from "./derive";
import { S } from "./state";
import { buildMarks, timelinePeople } from "./tlmodel";
import { REVIEW_LABEL } from "./review";

export interface Q {
  key: string; kind: "conflict" | "unver" | "dec" | "gap" | "overlap" | "custom"; chip: string; topic: string; cites: string[]; text: string; original: string;
  include: boolean; note: string; tab: "conflicts" | "timeline"; edited: boolean; sel: string; defaultIn: boolean;
}

const cite = (file: string, pageNo: number) => `${file} p. ${pageNo}`;

export function questions(): Q[] {
  const out: Q[] = [];
  const add = (q: Omit<Q, "include" | "text" | "edited" | "original"> & { text: string }) => {
    const e = S.qedits[q.key];
    out.push({ ...q, original: q.text, text: e?.text?.trim() || q.text, edited: !!e?.text?.trim(), include: e?.include ?? q.defaultIn });
  };
  for (const it of buildItems()) {
    if (it.resolved) continue;
    const d = it.decision;
    const dropped = d === "explained" || d === "reading_error";
    add({
      key: it.key, kind: d ? "dec" : it.unverified ? "unver" : "conflict", chip: d ? REVIEW_LABEL[d] : it.unverified ? "Unverified" : "Conflict", topic: it.title + (it.conflict.person && it.conflict.person !== "?" && it.conflict.person !== "the couple" ? ` (${it.conflict.person})` : ""),
      cites: it.sources.slice(0, 3).map((s) => cite(s.file, Number(s.page.split("_p")[1]))), text: it.question, defaultIn: !dropped,
      note: dropped ? `Left out because you marked it ${REVIEW_LABEL[d]}.` : d ? "" : "You have not decided this conflict yet.", tab: "conflicts", sel: it.key,
    });
  }
  const people = timelinePeople();
  for (const m of buildMarks(people[0] ?? "")) {
    if (m.kind === "gap" || m.status === "overlap") {
      add({ key: `${m.status === "gap" ? "gap" : "overlap"}|${m.title}|${m.from}|${m.to}`, kind: m.status === "gap" ? "gap" : "overlap", chip: m.status === "gap" ? "Gap" : "Overlap",
        topic: m.status === "gap" ? `No address, ${m.from} to ${m.to}` : `Two addresses, ${m.from} to ${m.to}`, cites: m.sources.slice(0, 3).map((s) => cite(s.file, s.pageNo)), text: m.question ?? "", defaultIn: true, note: "", tab: "timeline", sel: m.id });
    }
  }
  for (const [k, e] of Object.entries(S.qedits)) if (k.startsWith("custom:") && e.text) out.push({ key: k, kind: "custom", chip: "Your question", topic: "Added by you", cites: [], text: e.text, original: e.text, include: e.include ?? true, note: "", tab: "conflicts", edited: false, sel: "", defaultIn: true });
  return out;
}

export function clientFirst(): string {
  const name = (S.report?.people ?? []).flat().find((n) => n && !isRoleLabel(n));
  const first = name?.trim().split(/\s+/)[0] ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
}

export const LETTER_INTRO = "While preparing your case we found a few places where your documents do not match. Please answer each question below. If you have a document that shows the answer, send it with your reply.";
export const greeting = () => (clientFirst() ? `Dear ${clientFirst()},` : "Hello,");

export function letterText(qs: Q[]): string {
  return [greeting(), LETTER_INTRO, ...qs.filter((q) => q.include).map((q, i) => `${i + 1}. ${q.text}`), "Thank you."].join("\n\n");
}
