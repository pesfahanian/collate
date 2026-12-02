/**
 * Shared helpers: text normalisation, date parsing, name/address matching.
 * Faithful port of factaudit/common.py (the reference). Plain deterministic code, no AI.
 * Any change here must keep tests/parity.test.ts green against the Python output.
 */

// ---------- text ----------
export function stripAccents(s: string): string {
  return s.normalize("NFKD").replace(/\p{M}/gu, "");
}

export function normText(s: unknown): string {
  let t = stripAccents(String(s ?? "")).toLowerCase();
  t = t.replace(/[^a-z0-9#/ ]+/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

export function jaro(a: string, b: string): number {
  if (a === b) return 1.0;
  const la = a.length, lb = b.length;
  if (!la || !lb) return 0.0;
  const md = Math.floor(Math.max(la, lb) / 2) - 1;
  const ma = new Array<boolean>(la).fill(false);
  const mb = new Array<boolean>(lb).fill(false);
  let m = 0;
  for (let i = 0; i < la; i++) {
    for (let j = Math.max(0, i - md); j < Math.min(lb, i + md + 1); j++) {
      if (!mb[j] && a[i] === b[j]) {
        ma[i] = mb[j] = true;
        m++;
        break;
      }
    }
  }
  if (!m) return 0.0;
  let t = 0, k = 0;
  for (let i = 0; i < la; i++) {
    if (ma[i]) {
      while (!mb[k]) k++;
      if (a[i] !== b[k]) t++;
      k++;
    }
  }
  t /= 2;
  return (m / la + m / lb + (m - t) / m) / 3;
}

export function jaroWinkler(a: string, b: string): number {
  const j = jaro(a, b);
  let p = 0;
  const n = Math.min(4, a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) break;
    p++;
  }
  return j + p * 0.1 * (1 - j);
}

export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    }
    prev = cur;
  }
  return prev[prev.length - 1];
}

export function isTransposition(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const d: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
  return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
}

// ---------- names ----------
const TITLES = new Set(["mr", "mrs", "ms", "sr", "sra", "jr", "dr"]);

export function nameTokens(s: string): string[] {
  return normText(s).replace(/\//g, " ").split(" ").filter((t) => t && !TITLES.has(t));
}

function sortedEq(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const x = [...a].sort(), y = [...b].sort();
  return x.every((v, i) => v === y[i]);
}

/** every token in small appears in big (exact or initial); each token of big is used at most once */
function covered(small: string[], big: string[]): boolean {
  const pool = [...big];
  const rest: string[] = [];
  for (const t of small) {          // exact matches first, so initials cannot steal them
    const i = pool.indexOf(t);
    if (i >= 0) pool.splice(i, 1);
    else rest.push(t);
  }
  for (const t of rest) {
    let hit = -1;
    for (let k = 0; k < pool.length; k++) {
      const u = pool[k];
      if ((t.length === 1 && u.startsWith(t)) || (u.length === 1 && t.startsWith(u))) { hit = k; break; }
    }
    if (hit < 0) return false;
    pool.splice(hit, 1);
  }
  return true;
}

export type NameRelation = "same" | "variant" | "different";

/** 'same' (benign: case/accents/initials/missing middle names), 'variant' (probably same person, spelled differently => flag), 'different'. */
export function nameRelation(a: string, b: string): NameRelation {
  const ta = nameTokens(a), tb = nameTokens(b);
  if (!ta.length || !tb.length) return "different";
  if (sortedEq(ta, tb)) return "same";
  if (covered(ta, tb) || covered(tb, ta)) return "same";
  const [sa, sb] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const scores = sa.map((x) => Math.max(...sb.map((y) => jaroWinkler(x, y))));
  const avg = scores.reduce((p, c) => p + c, 0) / scores.length;
  if (avg >= 0.9 && Math.min(...scores) >= 0.8) return "variant";
  return "different";
}

// ---------- addresses ----------
const ABBR: Record<string, string> = {
  street: "st", avenue: "ave", road: "rd", drive: "dr", boulevard: "blvd", lane: "ln",
  apartment: "apt", unit: "apt", suite: "ste", calle: "st", avenida: "ave", texas: "tx",
};
const DROP = new Set(["austin", "tx", "usa", "us", "united", "states", "mexico"]);

export function normAddress(s: string): string {
  const t = normText(s).replace(/#/g, " apt ");
  const out: string[] = [];
  for (let w of t.split(" ").filter(Boolean)) {
    w = ABBR[w] ?? w;
    if (DROP.has(w) || /^\d{5}$/.test(w)) continue;
    out.push(w);
  }
  return out.join(" ");
}

export function addressSame(a: string, b: string): boolean {
  const na = normAddress(a), nb = normAddress(b);
  return na === nb || jaroWinkler(na, nb) >= 0.95;
}

// ---------- dates ----------
export const MONTHS: Record<string, number> = {};
[
  ["january", "jan", "enero", "ene"], ["february", "feb", "febrero"], ["march", "mar", "marzo"],
  ["april", "apr", "abril", "abr"], ["may", "mayo"], ["june", "jun", "junio"], ["july", "jul", "julio"],
  ["august", "aug", "agosto", "ago"], ["september", "sep", "sept", "septiembre", "setiembre"],
  ["october", "oct", "octubre"], ["november", "nov", "noviembre"], ["december", "dec", "diciembre", "dic"],
].forEach((names, i) => names.forEach((n) => { MONTHS[n] = i + 1; }));

export type Ymd = [number, number, number];

function dim(y: number, m: number): number {
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
function valid(y: number, m: number, d: number): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
}

/** A date with precision. alt = alternative (y,m,d) reading when dd/mm vs mm/dd is ambiguous. */
export class D {
  constructor(
    public y: number | null = null,
    public m: number | null = null,
    public d: number | null = null,
    public alt: Ymd | null = null,
    public raw: string = "",
  ) {}
  get prec(): "day" | "month" | "year" | "none" {
    return this.d ? "day" : this.m ? "month" : this.y ? "year" : "none";
  }
  key(): Ymd { return [this.y || 0, this.m || 0, this.d || 0]; }
  iso(): string {
    if (!this.y) return "";
    return String(this.y).padStart(4, "0") + (this.m ? "-" + String(this.m).padStart(2, "0") : "") + (this.d ? "-" + String(this.d).padStart(2, "0") : "");
  }
  lo(): Ymd { return [this.y as number, this.m || 1, this.d || 1]; }
  hi(): Ymd {
    const m = this.m || 12;
    const d = this.d || dim(this.y as number, m);
    return [this.y as number, m, d];
  }
}

export function parseDate(s: string | null | undefined, lang = "en"): D | null {
  if (s === null || s === undefined) return null;
  const raw = String(s).trim();
  const t = normText(raw);
  if (!t) return null;
  if (/\b(present|current|actualidad|actual|presente|today|now)\b/.test(t)) return new D(null, null, null, null, "present");
  let m = raw.replace(/[/-]/g, " ").match(/^(\d{4}) (\d{1,2}) (\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return valid(y, mo, d) ? new D(y, mo, d, null, raw) : null;
  }
  m = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (a > 12 && valid(y, b, a)) return new D(y, b, a, null, raw);
    if (b > 12 && valid(y, a, b)) return new D(y, a, b, null, raw);
    if (!(valid(y, a, b) || valid(y, b, a))) return null;
    const mdy: Ymd = [y, a, b], dmy: Ymd = [y, b, a];
    if (a === b) return new D(mdy[0], mdy[1], mdy[2], null, raw);
    const [primary, alt] = lang === "es" ? [dmy, mdy] : [mdy, dmy];
    return new D(primary[0], primary[1], primary[2], alt, raw);
  }
  m = raw.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const [mo, y] = [Number(m[1]), Number(m[2])];
    return mo >= 1 && mo <= 12 ? new D(y, mo, null, null, raw) : null;
  }
  const stop = new Set(["de", "del", "the", "of", "on", "th", "st", "nd", "rd"]);
  const toks = t.replace(/\//g, " ").split(" ").filter((w) => w && !stop.has(w));
  const monTok = toks.find((w) => Object.prototype.hasOwnProperty.call(MONTHS, w));
  const mon = monTok !== undefined ? MONTHS[monTok] : null;
  const nums = toks.filter((w) => /^\d+$/.test(w)).map(Number);
  if (mon) {
    const yrs = nums.filter((n) => n >= 1900);
    const days = nums.filter((n) => n >= 1 && n <= 31);
    if (yrs.length) {
      const y = yrs[0];
      if (days.length && valid(y, mon, days[0])) return new D(y, mon, days[0], null, raw);
      return new D(y, mon, null, null, raw);
    }
  }
  if (toks.length === 1 && /^(19|20)\d\d$/.test(toks[0])) return new D(Number(toks[0]), null, null, null, raw);
  return null;
}

export type DateRelation = "same" | "swap" | "diff" | "compatible";

/** 'same' | 'swap' (day/month inverted reading) | 'diff' | 'compatible' (one is less precise but consistent) */
export function compareDates(a: D, b: D): DateRelation {
  if (a.raw === "present" || b.raw === "present") return a.raw === b.raw ? "same" : "diff";
  if (a.y === b.y && (a.m === null || b.m === null || a.m === b.m) && (a.d === null || b.d === null || a.d === b.d)) {
    return a.prec === b.prec ? "same" : "compatible";
  }
  for (const [x, y] of [[a, b], [b, a]] as [D, D][]) {
    if (x.alt && y.prec === "day") {
      const k = y.key();
      if (x.alt[0] === k[0] && x.alt[1] === k[1] && x.alt[2] === k[2]) return "swap";
    }
  }
  if (a.d && b.d && a.y === b.y && a.m === b.d && a.d === b.m && a.m !== a.d) return "swap";
  return "diff";
}
