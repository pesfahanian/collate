import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { cacheGet, cachePut } from "../src/extract/cache";
import type { PageImage } from "../src/extract/files";
import { ageText, deleteCase, EXPIRY_DAYS, isExpired, loadCase, patchMeta, purgeExpired, readMeta, saveCase, wipeEverything, type CaseMeta } from "../src/store/casestore";

// Node has no FileReader; the app uses it to turn stored bytes back into base64.
(globalThis as any).FileReader = class {
  result: any; onload: any; onerror: any;
  readAsDataURL(b: Blob) { b.arrayBuffer().then((buf) => { this.result = "data:;base64," + Buffer.from(buf).toString("base64"); this.onload?.(); }, (e) => this.onerror?.(e)); }
};

const page = (id: string, bytes: number[]): PageImage => {
  const blob = new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
  return { id, doc: id.split("_")[0], file: "a.jpg", mime: "image/jpeg", b64: Buffer.from(bytes).toString("base64"), url: "blob:x", hash: "h" + id, blob };
};
const meta = (createdAt: number, ids: string[]): CaseMeta => ({
  name: "Test", createdAt, sample: false, replay: false, manifest: [{ id: "D01", file: "a.jpg", lang: "en" }], skipped: [], pageIds: ids,
  extraction: null, stopped: "", reviews: {},
});
const DAY = 86_400_000;

beforeEach(async () => { await wipeEverything(); });

describe("case store", () => {
  it("saves, reads back and reloads pages byte for byte", async () => {
    const r = await saveCase(meta(Date.now(), ["D01_p1", "D01_p2"]), [page("D01_p1", [1, 2, 3]), page("D01_p2", [9, 8])]);
    expect(r.ok).toBe(true);
    const c = await loadCase();
    expect(c!.pages.map((p) => p.id)).toEqual(["D01_p1", "D01_p2"]);
    expect(c!.pages[0].b64).toBe(Buffer.from([1, 2, 3]).toString("base64"));
    expect(c!.pages[1].hash).toBe("hD01_p2");
  });
  it("keeps decisions and notes after a reload", async () => {
    await saveCase(meta(Date.now(), ["D01_p1"]), [page("D01_p1", [1])]);
    expect(await patchMeta({ reviews: { "k": { state: "real", note: "ask client" } }, stopped: "x" })).toBe(true);
    const m = await readMeta();
    expect(m!.reviews.k).toEqual({ state: "real", note: "ask client" });
    expect(m!.stopped).toBe("x");
  });
  it("patching with no case reports failure instead of inventing one", async () => {
    expect(await patchMeta({ stopped: "x" })).toBe(false);
    expect(await readMeta()).toBeNull();
  });
  it("deletes a case older than 7 days and keeps a newer one", async () => {
    const now = Date.now();
    await saveCase(meta(now - 8 * DAY, ["D01_p1"]), [page("D01_p1", [1])]);
    expect(await purgeExpired(now)).toBe(true);
    expect(await readMeta()).toBeNull();
    await saveCase(meta(now - 6 * DAY, ["D01_p1"]), [page("D01_p1", [1])]);
    expect(await purgeExpired(now)).toBe(false);
    expect(await readMeta()).not.toBeNull();
  });
  it("closing the case also deletes the cached model answers", async () => {
    await saveCase(meta(Date.now(), ["D01_p1"]), [page("D01_p1", [1])]);
    await cachePut("k", { text: "read off a page" });
    expect(await cacheGet("k")).toBeDefined();
    await deleteCase();
    expect(await readMeta()).toBeNull();
    expect(await cacheGet("k")).toBeUndefined();
    expect(await loadCase()).toBeNull();
  });
  it("delete everything removes the case, the answers and the fa: settings", async () => {
    (globalThis as any).localStorage = (() => { const m: Record<string, string> = { "fa:spec": "x", other: "keep" }; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; }, removeItem: (k: string) => { delete m[k]; }, key: (i: number) => Object.keys(m)[i], get length() { return Object.keys(m).length; } }; })();
    // Object.keys(localStorage) must list the keys
    const ls: any = (globalThis as any).localStorage; Object.defineProperty(ls, "fa:spec", { value: "x", enumerable: true, configurable: true }); Object.defineProperty(ls, "other", { value: "keep", enumerable: true, configurable: true });
    await saveCase(meta(Date.now(), ["D01_p1"]), [page("D01_p1", [1])]);
    await cachePut("k", { text: "t" });
    await wipeEverything();
    expect(await readMeta()).toBeNull();
    expect(await cacheGet("k")).toBeUndefined();
    expect(ls.getItem("fa:spec")).toBeNull();
    expect(ls.getItem("other")).toBe("keep");
  });
  it("a second save replaces the first completely", async () => {
    await saveCase(meta(Date.now(), ["D01_p1", "D01_p2"]), [page("D01_p1", [1]), page("D01_p2", [2])]);
    await deleteCase();
    await saveCase(meta(Date.now(), ["D09_p1"]), [page("D09_p1", [7])]);
    const c = await loadCase();
    expect(c!.pages.map((p) => p.id)).toEqual(["D09_p1"]);
  });
});

describe("age and expiry", () => {
  it("counts days from creation", () => {
    const t = 1_000_000_000_000;
    expect(isExpired(t, t + 7 * DAY)).toBe(false);
    expect(isExpired(t, t + 7 * DAY + 1)).toBe(true);
    expect(EXPIRY_DAYS).toBe(7);
    expect(ageText(t, t + 30 * 60_000)).toBe("less than an hour");
    expect(ageText(t, t + 3 * 3_600_000)).toBe("3 hours");
    expect(ageText(t, t + DAY)).toBe("1 day");
    expect(ageText(t, t + 3 * DAY + 5)).toBe("3 days");
  });
});
