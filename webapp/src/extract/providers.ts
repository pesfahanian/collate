/**
 * Model adapters. The model is ONE setting: a spec string "<provider>:<model id>", for example
 *   gemini:gemini-3.5-flash-lite        (direct to Google with the key the user pastes)
 *   openrouter:anthropic/claude-haiku-5.5   (through OpenRouter; every request carries provider.zdr = true)
 * Keys are passed in by the caller and live in memory only: never in code, never in storage, never in a URL.
 * Mirrors factaudit/providers.py.
 */
export interface ImageIn { mime: string; b64: string }
export interface CallResult { text: string; usage: { in: number; out: number }; finish: string; servedBy?: string }

/** Daily quota is gone: stop, keep what is cached, resume later or switch model. */
export class QuotaExhausted extends Error {}
/** Retired/unknown model (404), or the key is rejected (401/403): every later call would fail too, so the run stops. */
export class ModelUnavailable extends Error {}
/** The service did not answer after the retries (network down, or 5xx / rate limit that did not clear). */
export class ServiceDown extends Error {}
/** OpenRouter has no zero-data-retention endpoint for this model: stop. Never retried without zdr. */
export class ZDRUnavailable extends ModelUnavailable {}

export function parseSpec(spec: string): { provider: string; model: string } {
  const i = spec.indexOf(":");
  return i < 0 ? { provider: "", model: spec } : { provider: spec.slice(0, i), model: spec.slice(i + 1) };
}
export const zdrOn = (spec: string) => parseSpec(spec).provider === "openrouter";

/** The run screen shows why it is waiting (rate limits make a call look stuck otherwise). */
let waitHook: ((msg: string) => void) | null = null;
export function setWaitHook(fn: ((msg: string) => void) | null): void { waitHook = fn; }

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Aborted", "AbortError")); }, { once: true });
});

async function post(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal, tries = 6): Promise<any> {
  let delay = 6000;
  for (let k = 0; k < tries; k++) {
    let r: Response;
    try {
      r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      if (k === tries - 1) throw new ServiceDown("Network error (a blocked request or CORS problem looks like this): " + String(e));
      waitHook?.(`Network problem, retrying in ${Math.round(delay / 1000)}s…`);
      await sleep(delay, signal); delay = Math.min(delay * 2, 90000); continue;
    }
    if (r.status === 200) return r.json();
    const txt = (await r.text()).slice(0, 600);
    const low = txt.toLowerCase();
    if (r.status === 402) throw new QuotaExhausted(txt);          // credit limit reached
    if ([429, 500, 502, 503].includes(r.status)) {
      if (low.includes("per day") || low.includes("daily") || low.includes("free-models-per-day") || low.replace(/ /g, "").includes("perday")) {
        throw new QuotaExhausted(txt);
      }
      const ra = Number(r.headers.get("retry-after"));
      const wait = Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : delay, 120000);
      waitHook?.(`The service answered HTTP ${r.status} (busy or rate limit). Waiting ${Math.round(wait / 1000)}s, then retrying (attempt ${k + 2} of ${tries})…`);
      await sleep(wait, signal); delay = Math.min(delay * 2, 90000);
      if (k === tries - 1) throw new ServiceDown(`HTTP ${r.status}: ${txt}`);
      continue;
    }
    if ([401, 403, 404].includes(r.status)) throw new ModelUnavailable(`HTTP ${r.status}: ${txt}`);
    throw new Error(`HTTP ${r.status}: ${txt}`);
  }
  throw new Error("retries exhausted");
}

async function callGemini(model: string, key: string, system: string, prompt: string, images: ImageIn[], signal?: AbortSignal): Promise<CallResult> {
  // Thought tokens count against maxOutputTokens, so the cap is high. Gemini 3.x gets thinkingLevel "minimal".
  const gen: Record<string, unknown> = { temperature: 0, maxOutputTokens: 8192, responseMimeType: "application/json" };
  if (model.startsWith("gemini-3")) gen.thinkingConfig = { thinkingLevel: "minimal" };
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }, ...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.b64 } }))] }],
    generationConfig: gen,
  };
  const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": key, "content-type": "application/json" }, body, signal);
  const cand = j.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  const u = j.usageMetadata ?? {};
  return { text, usage: { in: u.promptTokenCount ?? 0, out: u.candidatesTokenCount ?? 0 }, finish: cand?.finishReason ?? (j.promptFeedback?.blockReason ?? "NO_CANDIDATE") };
}

async function callOpenRouter(model: string, key: string, system: string, prompt: string, images: ImageIn[], signal?: AbortSignal): Promise<CallResult> {
  const body = {
    model, temperature: 0, max_tokens: 4096,
    messages: [
      { role: "system", content: system },
      { role: "user", content: [{ type: "text", text: prompt }, ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.b64}` } }))] },
    ],
    provider: { zdr: true },       // route only to zero-data-retention endpoints; never removed, never retried without
  };
  const noEndpoint = (s: string) => /endpoint|zdr|zero data|data policy|retention/i.test(s);
  let j: any;
  try {
    j = await post("https://openrouter.ai/api/v1/chat/completions", { Authorization: `Bearer ${key}`, "content-type": "application/json" }, body, signal);
  } catch (e) {
    if (e instanceof ModelUnavailable || (e instanceof Error && /HTTP 400/.test(e.message))) {
      if (noEndpoint(String(e))) throw new ZDRUnavailable("No zero-data-retention endpoint for this model (provider.zdr = true). Nothing was sent without it. " + String(e).slice(0, 300));
    }
    throw e;
  }
  if (j.error) {
    if (noEndpoint(JSON.stringify(j.error))) throw new ZDRUnavailable("No zero-data-retention endpoint for this model (provider.zdr = true). " + JSON.stringify(j.error).slice(0, 300));
    throw new Error(JSON.stringify(j.error).slice(0, 400));
  }
  const ch = j.choices?.[0];
  const u = j.usage ?? {};
  // OpenRouter names the provider that actually answered; with zdr = true it is one of the ZDR-listed endpoints.
  return { text: ch?.message?.content ?? "", usage: { in: u.prompt_tokens ?? 0, out: u.completion_tokens ?? 0 }, finish: ch?.finish_reason ?? "", servedBy: j.provider || "unknown" };
}

async function callAnthropic(model: string, key: string, system: string, prompt: string, images: ImageIn[], signal?: AbortSignal): Promise<CallResult> {
  const body = {
    model, max_tokens: 4096, temperature: 0, system,
    messages: [{ role: "user", content: [...images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.b64 } })), { type: "text", text: prompt }] }],
  };
  const j = await post("https://api.anthropic.com/v1/messages",
    { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" }, body, signal);
  const u = j.usage ?? {};
  return { text: (j.content ?? []).map((b: any) => b.text ?? "").join(""), usage: { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0 }, finish: j.stop_reason ?? "" };
}

const ADAPTERS: Record<string, typeof callGemini> = { gemini: callGemini, openrouter: callOpenRouter, anthropic: callAnthropic };
export const PROVIDERS = Object.keys(ADAPTERS);

export async function callModel(spec: string, key: string, system: string, prompt: string, images: ImageIn[], signal?: AbortSignal): Promise<CallResult> {
  const { provider, model } = parseSpec(spec);
  const f = ADAPTERS[provider];
  if (!f) throw new ModelUnavailable(`Unknown provider "${provider}" in "${spec}". Use gemini:<id>, openrouter:<id> or anthropic:<id>.`);
  if (!key) throw new ModelUnavailable("No API key entered.");
  return f(model, key, system, prompt, images, signal);
}
