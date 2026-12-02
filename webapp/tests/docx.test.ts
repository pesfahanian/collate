import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { analyze } from "../src/core/compare";
import { buildDocx } from "../src/export/docx";
import { pageRef, pageRefs, tidyCite } from "../src/export/refs";

const dir = "tests/golden/or_gemini_case3/";
const extraction = JSON.parse(readFileSync(dir + "extraction.json", "utf8"));
const manifest = JSON.parse(readFileSync(dir + "manifest.json", "utf8"));

async function text(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("string");
  // paragraphs and table cells run together, so a table row reads "Files read25 of 25"
  return xml.replace(/<[^>]+>/g, "");
}
const base = () => {
  const report = analyze(extraction, manifest);
  const pageIds = Object.keys(extraction.pages);
  return { report, meta: { caseName: "Test case", model: "m", zdr: true, sample: false, manifest, pageIds, pages: extraction.pages as any, skipped: [] as string[], reviewer: "" } };
};

describe("page references", () => {
  it("print file names and page numbers, never ids", () => {
    const m = [{ id: "D04", file: "04_I-130_petition.pdf", lang: "en" }, { id: "D05", file: "b.pdf", lang: "en" }];
    expect(pageRef("D04_p2", m)).toBe("04_I-130_petition.pdf, p. 2");
    expect(pageRefs(["D04_p1", "D04_p3", "D05_p2", "D04_p1"], m)).toBe("04_I-130_petition.pdf, pp. 1, 3; b.pdf, p. 2");
    expect(tidyCite("a.pdf p.1,2")).toBe("a.pdf, pp. 1, 2");
    expect(tidyCite("a.pdf p.4")).toBe("a.pdf, p. 4");
  });
});

describe("Word report", () => {
  it("has the cover counts, the decision tally, the source index and no internal page ids", async () => {
    const { report, meta } = base();
    const t = await text(await buildDocx(report, {}, meta));
    expect(t).toContain("Reviewer not named");
    expect(t).toContain(`Files read25 of 25`);
    expect(t).toContain(`Pages read64 of 64`);
    expect(t).toContain(`Decision: Not reviewed${report.conflicts.length}`);
    expect(t).toContain("Every file and page was read.");
    expect(t).toContain("Source index");
    expect(t).not.toMatch(/D\d\d_p\d/);
    expect(t).toMatch(/\.(pdf|jpg|png|jpeg), pp?\. \d/);
  });
  it("prints the reviewer name and counts each decision", async () => {
    const { report, meta } = base();
    const r = { [`${report.conflicts[0].category}|${report.conflicts[0].pages.join(",")}`]: { state: "real" as const, note: "n" } };
    const t = await text(await buildDocx(report, r, { ...meta, reviewer: "A. Lawyer" }));
    expect(t).toContain("Reviewed by A. Lawyer");
    expect(t).toContain("Decision: Real conflict1");
    expect(t).toContain(`Decision: Not reviewed${report.conflicts.length - 1}`);
  });
  it("lists what was not read, with the reason", async () => {
    const { report, meta } = base();
    const pages = { ...meta.pages };
    const [a, b] = Object.keys(pages).slice(0, 2);
    pages[a] = { ...pages[a], legible: false };
    delete (pages as any)[b];
    const t = await text(await buildDocx(report, {}, { ...meta, pages, skipped: ["lease.pdf (password-protected)", "tour.mp4 (video is not supported)"] }));
    expect(t).toContain("lease.pdf: password-protected");
    expect(t).toContain("tour.mp4: video is not supported");
    expect(t).toContain("unreadable (too faint or damaged)");
    expect(t).toContain("not read (the run was stopped before this page)");
    expect(t).toMatch(/Files read\d+ of 27/);
    expect(t).toMatch(/Pages read62 of 64/);
    expect(t).not.toMatch(/D\d\d_p\d/);
  });
});
