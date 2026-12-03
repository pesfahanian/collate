/** The one shared state object and the small helpers every screen uses. */
import type { Conflict, Extraction, ManifestDoc, Report } from "../core/types";
import type { CaseFolder } from "../extract/files";
import type { Progress } from "../extract/pipeline";
import type { Correction, QEdit, Resolved, Review } from "./review";

export type Tab = "conflicts" | "timeline" | "questions" | "people" | "files" | "export" | "values";
export type Dlg = null | "close" | "delete-all" | "reset" | "stop";

export interface State {
  screen: "start" | "case";
  boot: boolean;                       // false until the saved case (if any) has been looked at
  locked: boolean;                     // the case is open in another tab
  folder: CaseFolder | null;
  caseAt: number | null;               // when the case was created
  name: string;
  extraction: Extraction | null;       // as read (never edited)
  report: Report | null;               // analysis of the extraction with corrections applied
  reviews: Record<string, Review>;
  corrections: Correction[];
  resolved: Resolved[];
  qedits: Record<string, QEdit>;
  qgreet: { open: string; close: string };
  reviewer: string;
  stopped: string;                     // why reading stopped, if it did
  replay: boolean;                     // showing a stored reading of the sample, no model called
  reading: boolean;
  progress: Progress | null;
  abort: AbortController | null;
  limit: "" | "quota" | "down";        // set when reading stopped because the service refused
  tab: Tab;
  dialog: Dlg;
  storeOn: boolean; storeWarn: "" | "fail" | "maybe";
  notice: string; deleted: string; error: string; fatal: string; status: string;
  // conflicts screen
  sel: string;                         // key of the selected conflict
  srcSel: number;                      // selected source in the detail panel
  mode: "image" | "text";
  zoom: number;
  rot: Record<string, number>;
  editing: boolean; draft: string;
  placed: { left: number; right: number };
  hist: { label: string; reviews: Record<string, Review>; corrections: Correction[]; resolved: Resolved[] }[];
  summary: boolean;
  tlPerson: string; tlView: "chart" | "table"; tlZoom: "all" | "close"; tlOff: Record<string, boolean>; tlSel: string;
  qEditing: string; qDraft: string; copied: boolean;
  exFmt: "word" | "csv" | "questions"; exSec: { conflicts: boolean; timeline: boolean; index: boolean; notes: boolean }; exSaved: string;
  noRead: string[];
  pageView: { page: string; quote: string } | null;
  allShown: boolean;
}

export const S: State = {
  screen: "start", boot: false, locked: false, folder: null, caseAt: null, name: "", extraction: null, report: null, reviews: {}, corrections: [], resolved: [],
  qedits: {}, qgreet: { open: "", close: "" }, reviewer: "", stopped: "", replay: false, reading: false, progress: null, abort: null, limit: "",
  tab: "conflicts", dialog: null, storeOn: true, storeWarn: "", notice: "", deleted: "", error: "", fatal: "", status: "",
  sel: "", srcSel: 0, mode: "image", zoom: 100, rot: {}, editing: false, draft: "", placed: { left: 0, right: 1 }, hist: [], summary: false, allShown: false,
  tlPerson: "", tlView: "chart", tlZoom: "all", tlOff: {}, tlSel: "", pageView: null, noRead: [], exFmt: "word", exSec: { conflicts: true, timeline: true, index: true, notes: true }, exSaved: "", qEditing: "", qDraft: "", copied: false,
};

export const manifest = (): ManifestDoc[] => S.folder?.manifest ?? [];
export const fileOf = (pageId: string): string => { const d = pageId.split("_p")[0]; return manifest().find((m) => m.id === d)?.file ?? d; };
export const pageNo = (pageId: string): number => Number(pageId.split("_p")[1]);
export const docPages = (pageId: string): number => { const d = pageId.split("_p")[0]; return S.folder?.pages.filter((p) => p.doc === d).length ?? 0; };

const LANG: Record<string, string> = { en: "English", es: "Spanish", pt: "Portuguese", fr: "French", ar: "Arabic", zh: "Chinese", ru: "Russian", fa: "Persian", hi: "Hindi", ko: "Korean", vi: "Vietnamese" };
export const langName = (c: string) => LANG[c.toLowerCase().slice(0, 2)] ?? c;
/** Languages found on the pages read so far, e.g. "English, Spanish". */
export function langsLine(): string {
  const set = new Set<string>();
  for (const r of Object.values(S.extraction?.pages ?? {})) if (r.language && !r.parse_failed) set.add(langName(r.language));
  return [...set].sort().join(", ");
}

export const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const isSafari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);

export const unreadCount = (): number => {
  // conflicts the lawyer has not decided
  return S.report ? S.report.conflicts.filter((c) => !(S.reviews[`${c.category}|${c.pages.join(",")}`]?.state)).length : 0;
};
export type { Conflict };
