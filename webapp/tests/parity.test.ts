import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { analyze } from "../src/core/compare";
import { buildPrompt, SYSTEM, PROMPT_VERSION } from "../src/extract/prompt";
import { cleanPage, parseJson } from "../src/extract/parse";

const G = join(__dirname, "golden");
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const runs = readdirSync(G, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

describe("comparison parity with the Python reference (factaudit/compare.py)", () => {
  it("has golden runs", () => { expect(runs.length).toBeGreaterThanOrEqual(8); });
  for (const name of runs) {
    it(`report is identical: ${name}`, () => {
      const ex = read(join(G, name, "extraction.json"));
      const man = read(join(G, name, "manifest.json"));
      const want = read(join(G, name, "report.json"));
      const got = JSON.parse(JSON.stringify(analyze(ex, man)));   // drop undefined fields like JSON would
      expect(got.summary).toEqual(want.summary);
      expect(got.people).toEqual(want.people);
      expect(got.gaps).toEqual(want.gaps);
      expect(got.timeline).toEqual(want.timeline);
      expect(got.conflicts).toEqual(want.conflicts);
    });
  }
});

describe("prompt parity", () => {
  const p = read(join(G, "prompts.json"));
  it("version and system text", () => {
    expect(PROMPT_VERSION).toBe(p.version);
    expect(SYSTEM).toBe(p.system);
  });
  for (const c of p.cases) {
    it(`build_prompt(${c.filename}, ${c.n_pages})`, () => { expect(buildPrompt(c.filename, c.n_pages)).toBe(c.prompt); });
  }
});

describe("JSON repair + cleaning parity", () => {
  const cases = read(join(G, "parse.json"));
  cases.forEach((c: any, i: number) => {
    it(`case ${i}`, () => {
      const obj = parseJson(c.text);
      if (c.parsed === null) { expect(obj).toBeNull(); return; }
      expect(obj).toEqual(c.parsed);
      const single = cleanPage(obj && "facts" in obj ? obj : ((obj as any).pages ?? [{}])[0]);
      expect(single).toEqual(c.cleaned);
    });
  });
});

describe("golden files exist", () => {
  it("prompts and parse files", () => {
    expect(existsSync(join(G, "prompts.json"))).toBe(true);
    expect(existsSync(join(G, "parse.json"))).toBe(true);
  });
});
