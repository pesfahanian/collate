/** The case summary as a PDF. Same content as the Word summary; the PDF library loads only when someone asks for it. */
import type { Report } from "../core/types";
import { pageRefs } from "./refs";
import { summaryGroups, type DocxMeta, type SummaryRow } from "./docx";

export async function buildSummaryPdf(report: Report, rows: SummaryRow[], meta: DocxMeta): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const { confirmed, single } = summaryGroups(rows);
  const app = meta.appName ?? "Collate", s = report.summary;
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const W = doc.internal.pageSize.getWidth(), M = 48;
  let y = 56;
  const text = (t: string, size = 10, bold = false, gap = 6) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    const lines = doc.splitTextToSize(t, W - M * 2) as string[];
    if (y + lines.length * (size + 3) > 740) { doc.addPage(); y = 56; }
    doc.text(lines, M, y); y += lines.length * (size + 3) + gap;
  };
  const tbl = (head: string[], body: string[][], widths: number[]) => {
    autoTable(doc, { startY: y, head: head.some(Boolean) ? [head] : undefined, body, margin: { left: M, right: M }, theme: "grid", styles: { fontSize: 8.5, cellPadding: 4, textColor: 20, lineColor: 200 },
      headStyles: { fillColor: [235, 237, 240], textColor: 20, fontStyle: "bold" }, columnStyles: Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w }])) });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  };
  text(`${app} case summary`, 20, true, 8);
  text(`${meta.caseName}${meta.sample ? " (synthetic sample)" : ""}`, 12, true, 2);
  text(meta.reviewer.trim() ? `Reviewed by ${meta.reviewer.trim()}` : "Reviewer not named", 10, false, 2);
  text(`Generated ${new Date().toISOString().slice(0, 10)}.`, 9, false, 10);
  tbl(["", ""], [["Files read", String(meta.manifest.length)], ["Pages read", String(meta.pageIds.length)], ["People", String(s.people)], ["Values compared", String(s.facts)], ["Conflicts found", String(s.conflicts)], ["Timeline gaps", String(s.gaps)]], [200, W - M * 2 - 200]);
  text(s.conflicts ? `${s.conflicts} conflict${s.conflicts === 1 ? " was" : "s were"} found. They are listed in the Word report.` : "No conflicts were found: no value disagreed between documents.", 10, true, 12);
  const w3 = [90, 150, W - M * 2 - 240];
  text("Confirmed in more than one document", 13, true, 8);
  confirmed.length ? tbl(["Item", "Value", "Where it appears"], confirmed.map((g) => [g.fact, g.value, g.where.join("; ")]), w3) : text("None.");
  text("Appears in one document only (not compared)", 13, true, 2);
  text("These values have nothing to be compared with. Check anything that matters against the page.", 9, false, 8);
  single.length ? tbl(["Item", "Value", "Where"], single.map((g) => [g.fact, g.value, g.where.join("; ")]), w3) : text("None.");
  text("Timeline", 13, true, 8);
  tbl(["Date", "Event", "Who", "Pages"], report.timeline.map((e) => [e.date, e.label, e.who, pageRefs(e.pages, meta.manifest)]), [60, 150, 100, W - M * 2 - 310]);
  report.gaps.forEach((g) => text(`GAP ${g.start} to ${g.end} (${g.days} days): no documented address`, 10, true, 4));
  text("How to read this: software copied each value from the pages and compared the values by fixed rules. Values not flagged are not guaranteed correct.", 9, false, 0);
  return doc.output("blob");
}
