import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { Report } from "../core/types";
import { conflictKey, REVIEW_LABEL, type Review } from "../ui/review";

export interface DocxMeta { caseName: string; model: string; zdr: boolean; sample: boolean; pagesRead: number; pagesTotal: number }

const p = (text: string, opts: { bold?: boolean; italics?: boolean; size?: number } = {}) =>
  new Paragraph({ children: [new TextRun({ text, bold: opts.bold, italics: opts.italics, size: opts.size })], spacing: { after: 80 } });
const cell = (text: string, w: number, bold = false) =>
  new TableCell({ width: { size: w, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })] });

export async function buildDocx(report: Report, reviews: Record<string, Review>, meta: DocxMeta): Promise<Blob> {
  const s = report.summary;
  const kids: (Paragraph | Table)[] = [
    new Paragraph({ text: "Cross-document fact audit", heading: HeadingLevel.TITLE }),
    p(`${meta.caseName}${meta.sample ? " (synthetic sample)" : ""}`, { bold: true }),
    p(`Read by: ${meta.model}${meta.zdr ? " (zero data retention on)" : ""}. Pages read: ${meta.pagesRead} of ${meta.pagesTotal}. Generated ${new Date().toISOString().slice(0, 10)}.`, { italics: true, size: 18 }),
    p("How to read this: an AI model copied facts from each page. Plain code then compared those facts across documents. Every difference below needs a person to check it against the page image. This document lists differences between records; it does not give legal advice or predict any outcome.", { italics: true, size: 18 }),
    new Paragraph({ text: "Summary", heading: HeadingLevel.HEADING_1 }),
    p(`${s.files} files, ${s.pages} pages, ${s.facts} facts read, ${s.people} people.`),
    p(`${s.conflicts} conflicts (${s.high} high), ${s.needs_look} low-confidence readings to eyeball, ${s.gaps} timeline gaps.`),
    new Paragraph({ text: "Conflicts", heading: HeadingLevel.HEADING_1 }),
  ];
  for (const c of report.conflicts) {
    const r = reviews[conflictKey(c)] ?? { state: "", note: "" };
    kids.push(new Paragraph({ text: `${c.id}. ${c.category.replace(/_/g, " ")}  [${c.severity}${c.status === "needs_look" ? ", unverified reading" : ""}]`, heading: HeadingLevel.HEADING_2 }));
    kids.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: [cell("Value", 30, true), cell("Where", 35, true), cell("Quote from the page", 35, true)] }),
        ...c.classes.map((k) => new TableRow({ children: [cell(k.value, 30), cell(k.cites.join("; "), 35), cell(k.quote, 35)] })),
      ],
    }));
    kids.push(p(`Review: ${REVIEW_LABEL[r.state]}${r.note ? ` - ${r.note}` : ""}`, { bold: true, size: 20 }));
    kids.push(p(`Question for the client: ${c.question}`, { size: 20 }));
  }
  kids.push(new Paragraph({ text: "Questions for the client", heading: HeadingLevel.HEADING_1 }));
  report.conflicts.filter((c) => (reviews[conflictKey(c)]?.state ?? "") !== "reading_error").forEach((c, i) => kids.push(p(`${i + 1}. ${c.question}`)));
  report.gaps.forEach((g) => kids.push(p(`- ${g.question}`)));
  kids.push(new Paragraph({ text: "Master timeline", heading: HeadingLevel.HEADING_1 }));
  kids.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: [cell("Date", 15, true), cell("Event", 40, true), cell("Who", 20, true), cell("Pages", 25, true)] }),
      ...report.timeline.map((e) => new TableRow({ children: [cell(e.date + (e.disputed ? "  (disputed)" : ""), 15), cell(e.label, 40), cell(e.who, 20), cell(e.pages.join(", "), 25)] })),
    ],
  }));
  report.gaps.forEach((g) => kids.push(p(`GAP ${g.start} to ${g.end} (${g.days} days): no documented address`, { bold: true })));
  const doc = new Document({ sections: [{ children: kids }], creator: "Fact Audit", title: "Cross-document fact audit" });
  void AlignmentType;
  return Packer.toBlob(doc);
}
