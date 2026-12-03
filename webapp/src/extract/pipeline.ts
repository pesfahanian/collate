/**
 * The extraction run: pages -> model -> facts. The ONLY step that calls a model.
 * Same behaviour as factaudit/extract.py: pages go in groups of up to N consecutive pages of one document,
 * answers are cached per call, the run stops cleanly on a daily quota or a missing model, and never retries without ZDR.
 */
import type { Extraction, PageResult } from "../core/types";
import { cacheGet, cachePut, sha256 } from "./cache";
import type { CaseFolder, PageImage } from "./files";
import { pagesFromAnswer } from "./parse";
import { buildPrompt, PROMPT_VERSION, SYSTEM } from "./prompt";
import { callModel, ModelUnavailable, QuotaExhausted, ServiceDown, setWaitHook, zdrOn, ZDRUnavailable } from "./providers";

export interface RunOptions {
  spec: string;
  key: string;
  pagesPerCall?: number;
  paceMs?: number;
  signal?: AbortSignal;
  onProgress?: (p: Progress) => void;
}
export interface Progress {
  callsDone: number; callsTotal: number; pagesDone: number; pagesTotal: number;
  line: string; kind: "info" | "ok" | "warn" | "error";
  /** the group being read: file name, 1-based file index, first page number in the file, pages in the file */
  /** pages read so far (the same object the run keeps filling) so the screens can show conflicts from finished files */
  partial?: Record<string, PageResult>;
  at?: { file: string; fileIndex: number; fileCount: number; page: number; filePages: number };
}
export interface RunResult { extraction: Extraction; stopped?: string }

interface Cached { text: string; usage: { in: number; out: number }; finish: string; servedBy?: string }

export async function runExtraction(folder: CaseFolder, o: RunOptions): Promise<RunResult> {
  const ppc = o.pagesPerCall ?? 3;
  const groups: PageImage[][] = [];
  for (const d of folder.manifest) {
    const pgs = folder.pages.filter((p) => p.doc === d.id);
    for (let s = 0; s < pgs.length; s += ppc) groups.push(pgs.slice(s, s + ppc));
  }
  const pages: Record<string, PageResult> = {};
  const usage = { in: 0, out: 0 };
  const served: Record<string, number> = {};
  let calls = 0, fails = 0, pagesDone = 0, stopped: string | undefined;
  let cur: Progress["at"];
  const emit = (line: string, kind: Progress["kind"], done: number) =>
    o.onProgress?.({ callsDone: done, callsTotal: groups.length, pagesDone, pagesTotal: folder.pages.length, line, kind, at: cur, partial: pages });

  let done = 0;
  setWaitHook((m) => emit(m, "warn", done));
  emit(`Model: ${o.spec}   ${zdrOn(o.spec) ? "ZDR on" : "ZDR n/a (direct provider)"}   prompt ${PROMPT_VERSION}`, "info", 0);
  for (const g of groups) {
    if (o.signal?.aborted) { stopped = "Stopped by you. Pages read so far are kept; run again to continue (answers are cached)."; break; }
    const pids = g.map((p) => p.id);
    const file = g[0].file;
    cur = { file, fileIndex: folder.manifest.findIndex((d) => d.id === g[0].doc) + 1, fileCount: folder.manifest.length,
      page: Number(g[0].id.split("_p")[1]), filePages: folder.pages.filter((p) => p.doc === g[0].doc).length };
    const key = await sha256([o.spec, PROMPT_VERSION, ...g.map((p) => p.hash)].join("|"));
    let rec = await cacheGet<Cached>(key);
    if (!rec) {
      try {
        const t0 = performance.now();
        const r = await callModel(o.spec, o.key, SYSTEM, buildPrompt(file, g.length), g.map((p) => ({ mime: p.mime, b64: p.b64 })), o.signal);
        rec = { text: r.text, usage: r.usage, finish: r.finish, servedBy: r.servedBy };
        await cachePut(key, rec);
        calls++;
        emit(`${file} ${pids[0]}..${pids[pids.length - 1]}  ${((performance.now() - t0) / 1000).toFixed(1)}s  in=${r.usage.in} out=${r.usage.out}` +
          (r.finish && r.finish !== "STOP" && r.finish !== "stop" ? `  (finish: ${r.finish})` : ""), r.finish && !/^(STOP|stop)$/.test(r.finish) ? "warn" : "ok", done + 1);
        if (o.paceMs) await new Promise((res) => setTimeout(res, o.paceMs));
      } catch (e) {
        if ((e as Error).name === "AbortError") { stopped = "Stopped by you. Pages read so far are kept."; break; }
        if (e instanceof ZDRUnavailable) { stopped = `Stopped (ZDR on): ${(e as Error).message}`; break; }
        if (e instanceof ModelUnavailable) { stopped = `Stopped: the model is unavailable or the key was rejected. ${(e as Error).message}`; break; }
        if (e instanceof ServiceDown) { stopped = "Stopped: the reading service is not answering. What was read is kept. " + (e as Error).message.slice(0, 160); break; }
        if (e instanceof QuotaExhausted) { stopped = "Daily quota reached. What was read is kept; run again later to continue (answers are cached)."; break; }
        fails++;
        emit(`${file} ${pids[0]}: ${(e as Error).message.slice(0, 200)}`, "error", done + 1);
        for (const pid of pids) pages[pid] = { doc_type: "other", language: "en", legible: false, facts: [], parse_failed: true, raw: "call failed" };
        done++; pagesDone += g.length;
        continue;
      }
    } else {
      emit(`${file} ${pids[0]}..${pids[pids.length - 1]}  (cached)`, "info", done + 1);
    }
    if (zdrOn(o.spec)) { const sb = rec.servedBy ?? "not logged (answer cached before logging existed)"; served[sb] = (served[sb] ?? 0) + 1; }
    usage.in += rec.usage.in; usage.out += rec.usage.out;
    Object.assign(pages, pagesFromAnswer(rec.text, pids));
    for (const pid of pids) if (pages[pid].parse_failed) emit(`${pid}: the answer could not be parsed`, "warn", done + 1);
    done++; pagesDone += g.length;
  }
  setWaitHook(null);
  if (Object.keys(served).length) emit("Served by (ZDR on): " + Object.entries(served).map(([k, v]) => `${k} x${v}`).join(", "), "info", done);
  const partial = !!stopped;
  const extraction: Extraction = {
    model: o.spec, zdr: zdrOn(o.spec), prompt_version: PROMPT_VERSION, pages_per_call: ppc, partial, calls_made_now: calls, failures: fails, usage, served_by: served, pages,
  };
  return { extraction, stopped };
}
