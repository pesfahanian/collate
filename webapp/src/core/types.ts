/** Shapes shared by the extraction step and the comparison step. Field names match the Python reference JSON exactly. */

export type Attribute =
  | "full_name" | "date_of_birth" | "place_of_birth" | "mother_name" | "passport_number"
  | "marriage_date" | "entry_date" | "residence" | "employment" | "child";

/** One fact as returned by the model for a page (value exactly as printed). */
export interface BaseFact {
  attribute: string;
  subject: string;
  value: string;
  start: string | null;
  end: string | null;
  confidence: number;
  quote: string;
  verify?: string;
}

export interface PageResult {
  doc_type: string;
  language: string;
  legible: boolean;
  facts: BaseFact[];
  parse_failed?: boolean;
  raw?: string;
}

export interface Extraction {
  model?: string;
  prompt_version?: string;
  pages: Record<string, PageResult>;
  [k: string]: unknown;
}

export interface ManifestDoc {
  id: string;        // "D01"
  file: string;      // original file name
  title?: string;
  lang?: string;
  pages?: string[];  // image file names (not used by the comparison)
}

/** A fact placed in the ledger: model fact + where it came from. */
export interface Fact extends BaseFact {
  page: string;      // "D04_p3"
  doc: string;       // "D04"
  file: string;
  lang: string;
  doc_type: string;
  derived?: boolean;
}

export interface ConflictClass {
  value: string;
  pages: string[];
  cites: string[];
  quote: string;
  min_confidence: number;
}

export interface Conflict {
  category: string;
  kind: string;
  severity: "high" | "medium" | "low";
  status: "conflict" | "needs_look";
  classes: ConflictClass[];
  pages: string[];
  person?: string;
  missing?: string;
  id: string;
  question: string;
}

export interface TimelineEvent {
  date: string;
  kind: string;
  label: string;
  who: string;
  pages: string[];
  disputed: boolean;
}

export interface Gap {
  category: string;
  start: string;
  end: string;
  days: number;
  pages: string[];
  question: string;
}

export interface Summary {
  files: number; pages: number; facts: number; people: number; unreadable_pages: number;
  conflicts: number; needs_look: number; high: number; gaps: number; timeline_events: number;
}

export interface Report {
  summary: Summary;
  conflicts: Conflict[];
  gaps: Gap[];
  timeline: TimelineEvent[];
  people: string[][];
}
