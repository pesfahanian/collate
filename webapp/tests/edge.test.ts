import { describe, expect, it } from "vitest";
import { compareDates, nameRelation, parseDate } from "../src/core/common";
import { analyze, clusterPeople } from "../src/core/compare";
import type { BaseFact, Extraction } from "../src/core/types";

const fact = (attribute: string, subject: string, value: string, extra: Partial<BaseFact> = {}): BaseFact =>
  ({ attribute, subject, value, start: null, end: null, confidence: 0.95, quote: `${attribute}: ${value}`, ...extra });
const page = (doc_type: string, facts: BaseFact[], language = "en") => ({ doc_type, language, legible: true, facts });
const man = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `D0${i + 1}`, file: `file${i + 1}.pdf`, lang: "en" }));

describe("dates", () => {
  it("a vague date never bridges two different exact dates", () => {
    const ex: Extraction = { pages: {
      D01_p1: page("i485", [fact("entry_date", "A B", "10/14/2016")]),
      D02_p1: page("i94", [fact("entry_date", "A B", "10/04/2016")]),
      D03_p1: page("declaration", [fact("entry_date", "A B", "October 2016")]),
    } };
    const r = analyze(ex, man(3));
    expect(r.conflicts.some((c) => c.category === "entry_date")).toBe(true);
  });
  it("US vs day-first slash dates: same day is not a conflict in Spanish pages", () => {
    const a = parseDate("03/04/1990", "es")!, b = parseDate("April 3, 1990", "en")!;
    expect(compareDates(a, b)).toBe("same");
  });
  it("swapped reading is reported as a swap", () => {
    expect(compareDates(parseDate("03/04/1990", "en")!, parseDate("April 3, 1990", "en")!)).toBe("swap");
  });
});

describe("names", () => {
  it("one initial cannot match two different tokens", () => {
    expect(nameRelation("Marcus D. Hollis", "Dev Hollis Deshmukh")).toBe("different");
  });
  it("legit short forms are the same person", () => {
    expect(nameRelation("Elena M. Vargas Ortiz", "Elena Marisol Vargas Ortiz")).toBe("same");
    expect(nameRelation("Gregory A. Pierce", "Gregory Alan Pierce")).toBe("same");
  });
  it("spelling variants are flagged", () => {
    expect(nameRelation("Helena Marisol Vargas Ortiz", "Elena Marisol Vargas Ortiz")).toBe("variant");
  });
  it("a joint subject does not merge two people", () => {
    const facts = [
      fact("full_name", "Daniel Whitmore", "Daniel Whitmore"),
      fact("full_name", "Elena Vargas Ortiz", "Elena Vargas Ortiz"),
      fact("residence", "Daniel Whitmore and Elena Vargas Ortiz", "1 Elm St"),
    ].map((f) => ({ ...f, page: "D01_p1", doc: "D01", file: "f.pdf", lang: "en", doc_type: "i130" }));
    const { clusters, idx } = clusterPeople(facts);
    expect(clusters.length).toBe(2);
    expect(idx.get("Daniel Whitmore and Elena Vargas Ortiz")).toBe(idx.get("Daniel Whitmore"));
  });
});

describe("children on a listing form", () => {
  it("a child shown only as name + birth date still counts as listed, and an omitted child is flagged", () => {
    const ex: Extraction = { pages: {
      D01_p1: page("i130", [fact("child", "Ana Ruiz", "Leo Ruiz"), fact("child", "Ana Ruiz", "Mia Ruiz")]),
      D02_p1: page("i864", [fact("full_name", "Household member 2", "Leo Ruiz"), fact("date_of_birth", "Leo Ruiz", "02/09/2020")]),
    } };
    const r = analyze(ex, man(2));
    const c = r.conflicts.find((x) => x.category === "child");
    expect(c?.missing).toBe("Mia Ruiz");
  });
});

describe("determinism", () => {
  it("same input gives the same report every time", () => {
    const ex: Extraction = { pages: {
      D01_p1: page("i130", [fact("full_name", "Gregory A. Pierce", "Gregory A. Pierce")]),
      D02_p1: page("i864", [fact("full_name", "Sponsor", "Gregory Alan Pearce")]),
      D03_p1: page("marriage_certificate", [fact("full_name", "Gregory Alan Pierce", "Gregory Alan Pierce")]),
    } };
    const a = JSON.stringify(analyze(ex, man(3)));
    for (let i = 0; i < 5; i++) expect(JSON.stringify(analyze(ex, man(3)))).toBe(a);
    expect(analyze(ex, man(3)).conflicts.some((c) => c.category === "full_name")).toBe(true);
  });
});
