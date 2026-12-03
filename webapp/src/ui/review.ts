/** The lawyer's decision on each conflict. Kept with the case in this browser's IndexedDB (store/casestore.ts), never sent anywhere. */
import type { Conflict } from "../core/types";

export type ReviewState = "" | "real" | "explained" | "reading_error";
export interface Review { state: ReviewState; note: string }
export const REVIEW_LABEL: Record<ReviewState, string> = { "": "Not reviewed", real: "Real conflict", explained: "Explained", reading_error: "Reading error" };

export const conflictKey = (c: Conflict) => `${c.category}|${c.pages.join(",")}`;

/** The lawyer typed what the page really says. Kept apart from the reading; the report marks it as hers. */
export interface Correction { page: string; attribute: string; subject: string; from: string; to: string; quote: string; at: number }
/** A conflict that disappeared because of a correction: kept so it can still be seen and undone. */
export interface Resolved { key: string; conflict: Conflict; correction: Correction }
/** Wording edits and include/exclude for a client question, by conflict key (or gap key). */
export interface QEdit { text?: string; include?: boolean }
