import type { ManifestDoc, Report } from "../core/types";
import { conflictKey, REVIEW_LABEL, type Review } from "../ui/review";
import { pageRefs, tidyCite } from "./refs";

const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;

export function buildCsv(report: Report, reviews: Record<string, Review>, manifest: ManifestDoc[] = []): string {
  const head = ["id", "type", "severity", "reading", "category", "kind", "versions", "evidence", "review", "note", "question"];
  const rows: string[][] = [];
  for (const c of report.conflicts) {
    const r = reviews[conflictKey(c)] ?? { state: "", note: "" };
    rows.push([
      c.id, "conflict", c.severity, c.status === "needs_look" ? "unverified (low-confidence reading)" : "clear", c.category, c.kind,
      c.classes.map((k) => k.value).join("  ||  "), c.classes.map((k) => k.cites.map(tidyCite).join("; ")).join("  ||  "),
      REVIEW_LABEL[r.state], r.note, c.question,
    ]);
  }
  report.gaps.forEach((g, i) => rows.push([`G${i + 1}`, "gap", "medium", "clear", g.category, "no_address_documented", `${g.start} to ${g.end} (${g.days} days)`, pageRefs(g.pages, manifest), "", "", g.question]));
  return "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
