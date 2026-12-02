/** The lawyer's decision on each conflict. Stored only in this browser (localStorage), never sent anywhere. */
import type { Conflict } from "../core/types";

export type ReviewState = "" | "real" | "explained" | "reading_error";
export interface Review { state: ReviewState; note: string }
export const REVIEW_LABEL: Record<ReviewState, string> = { "": "Not reviewed", real: "Real conflict", explained: "Explained", reading_error: "Reading error" };

export const conflictKey = (c: Conflict) => `${c.category}|${c.pages.join(",")}`;

export function loadReviews(caseKey: string): Record<string, Review> {
  try { return JSON.parse(localStorage.getItem("fa:review:" + caseKey) ?? "{}"); } catch { return {}; }
}
export function saveReviews(caseKey: string, r: Record<string, Review>): void {
  try { localStorage.setItem("fa:review:" + caseKey, JSON.stringify(r)); } catch { /* storage unavailable: decisions last for this session only */ }
}
