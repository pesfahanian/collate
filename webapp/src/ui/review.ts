/** The lawyer's decision on each conflict. Kept with the case in this browser's IndexedDB (store/casestore.ts), never sent anywhere. */
import type { Conflict } from "../core/types";

export type ReviewState = "" | "real" | "explained" | "reading_error";
export interface Review { state: ReviewState; note: string }
export const REVIEW_LABEL: Record<ReviewState, string> = { "": "Not reviewed", real: "Real conflict", explained: "Explained", reading_error: "Reading error" };

export const conflictKey = (c: Conflict) => `${c.category}|${c.pages.join(",")}`;
