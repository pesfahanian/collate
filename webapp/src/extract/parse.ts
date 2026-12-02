/** JSON repair and cleaning of model answers. Port of parse_json / clean_page in factaudit/extract.py (tests compare both). */
import type { BaseFact, PageResult } from "../core/types";

type Obj = Record<string, unknown>;

function tryParse(s: string): unknown | undefined {
  try { return JSON.parse(s); } catch { return undefined; }
}

export function parseJson(text: string | null | undefined): Obj | null {
  let t = (text ?? "").trim();
  t = t.replace(/^```(?:json)?\s*|\s*```$/g, "");
  const brace = t.indexOf("{");
  const cands = [t, brace >= 0 ? t.slice(brace, t.lastIndexOf("}") + 1) : ""];
  for (const cand of cands) {
    if (!cand) continue;
    let v = tryParse(cand);
    if (v !== undefined) return v as Obj;
    v = tryParse(cand.replace(/,\s*([}\]])/g, "$1"));
    if (v !== undefined) return v as Obj;
  }
  // truncated output: close brackets
  if (brace >= 0) {
    let s = t.slice(brace);
    for (let i = 0; i < 6; i++) {
      s = s.replace(/\s+$/, "").replace(/,+$/, "");
      const count = (c: string) => s.split(c).length - 1;
      const opens: [number, number] = [count("{") - count("}"), count("[") - count("]")];
      if (opens[0] === 0 && opens[1] === 0) break;
      s += "]".repeat(Math.max(0, opens[1])) + "}".repeat(Math.max(0, opens[0]));
      const v = tryParse(s);
      if (v !== undefined) return v as Obj;
      s = s.includes("},") ? s.slice(0, s.lastIndexOf("},") + 1) : s;
    }
  }
  return null;
}

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
/** Python truthiness for the few JSON types that occur */
function pyTruthy(x: unknown): boolean {
  if (x === null || x === undefined || x === false || x === 0 || x === "") return false;
  if (Array.isArray(x)) return x.length > 0;
  if (isObj(x)) return Object.keys(x).length > 0;
  return true;
}
const pyStr = (x: unknown): string => (typeof x === "string" ? x : typeof x === "boolean" ? (x ? "True" : "False") : String(x));

function toConf(x: unknown): number {
  let c = 0.8;
  if (typeof x === "number") c = x;
  else if (typeof x === "boolean") c = x ? 1 : 0;
  else if (typeof x === "string" && x.trim() !== "" && !Number.isNaN(Number(x))) c = Number(x);
  return Math.max(0, Math.min(1, c));
}

/** Coerce whatever came back into the fixed schema. */
export function cleanPage(obj: unknown): Omit<PageResult, "raw" | "parse_failed"> {
  const o: Obj = isObj(obj) ? obj : {};
  const facts: BaseFact[] = [];
  const list = Array.isArray(o.facts) ? o.facts : [];
  for (const f of list) {
    if (!isObj(f) || !pyTruthy(f.attribute) || f.value === null || f.value === undefined || f.value === "") continue;
    const nul = (v: unknown) => v === null || v === undefined || v === "" || v === "null";
    facts.push({
      attribute: pyStr(f.attribute).trim().toLowerCase(),
      subject: (pyTruthy(f.subject) ? pyStr(f.subject) : "").trim(),
      value: pyStr(f.value).trim(),
      start: nul(f.start) ? null : pyStr(f.start),
      end: nul(f.end) ? null : pyStr(f.end),
      confidence: toConf("confidence" in f ? f.confidence : 0.8),
      quote: pyTruthy(f.quote) ? pyStr(f.quote) : "",
    });
  }
  return {
    doc_type: (pyTruthy(o.doc_type) ? pyStr(o.doc_type) : "other").toLowerCase(),
    language: (pyTruthy(o.language) ? pyStr(o.language) : "en").toLowerCase().slice(0, 2),
    legible: "legible" in o ? pyTruthy(o.legible) : true,
    facts,
  };
}

/** Map one model answer to per-page results (same rules as the Python runner, one call = 1..n consecutive pages). */
export function pagesFromAnswer(text: string, pids: string[]): Record<string, PageResult> {
  const out: Record<string, PageResult> = {};
  const obj = parseJson(text);
  if (obj === null) {
    for (const pid of pids) out[pid] = { doc_type: "other", language: "en", legible: false, facts: [], raw: text.slice(0, 300), parse_failed: true };
    return out;
  }
  if (pids.length === 1) {
    const first = Array.isArray(obj.pages) && obj.pages.length ? obj.pages[0] : {};
    out[pids[0]] = { ...cleanPage("facts" in obj ? obj : first), raw: "" };
    return out;
  }
  const items = Array.isArray(obj.pages) ? obj.pages : [];
  pids.forEach((pid, i) => {
    const byNumber = items.find((x) => isObj(x) && x.page === i + 1);
    const item = byNumber ?? (i < items.length && isObj(items[i]) ? items[i] : {});
    out[pid] = { ...cleanPage(item), raw: "" };
  });
  return out;
}
