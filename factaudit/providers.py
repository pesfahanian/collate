"""Model adapters. One function: call(spec, system, prompt, images) -> (text, usage).
spec looks like  gemini:gemini-2.5-flash | openrouter:google/gemma-3-27b-it:free | anthropic:claude-haiku-5-5
Keys come from env vars: GEMINI_API_KEY, OPENROUTER_API_KEY, ANTHROPIC_API_KEY.
Model IDs are never hard-coded in the pipeline: free-tier line-ups change, pass whatever is current."""
import base64, os, time, json
import requests

class QuotaExhausted(Exception):
    """Daily quota is gone: stop, results so far are cached, rerun tomorrow (or switch model)."""

class ModelUnavailable(Exception):
    """Retired/unknown model (404) or bad/forbidden key (401/403): every later call would fail too, so the run must stop."""

class ZDRUnavailable(ModelUnavailable):
    """OpenRouter has no zero-data-retention endpoint for this model/request. The run must stop: never retry without zdr."""

def zdr_on(spec):
    """Every OpenRouter request is sent with provider.zdr=true (not optional)."""
    return spec.startswith("openrouter:")

def _b64(b):
    return base64.b64encode(b).decode()

def _post(url, headers, body, tries=6, timeout=180):
    delay = 6
    for k in range(tries):
        try:
            r = requests.post(url, headers=headers, json=body, timeout=timeout)
        except requests.RequestException as e:
            if k == tries - 1:
                raise
            time.sleep(delay); delay = min(delay * 2, 90); continue
        if r.status_code == 200:
            return r.json()
        txt = r.text[:600]
        low = txt.lower()
        if r.status_code in (429, 503, 500, 502):
            if "per day" in low or "daily" in low or "free-models-per-day" in low or "perday" in low.replace(" ", ""):
                raise QuotaExhausted(txt)
            ra = r.headers.get("retry-after")
            wait = float(ra) if ra and ra.replace(".", "").isdigit() else delay
            time.sleep(min(wait, 120)); delay = min(delay * 2, 90)
            if k == tries - 1:
                raise RuntimeError(f"HTTP {r.status_code}: {txt}")
            continue
        if r.status_code in (401, 403, 404):
            raise ModelUnavailable(f"HTTP {r.status_code}: {txt}")
        raise RuntimeError(f"HTTP {r.status_code}: {txt}")
    raise RuntimeError("retries exhausted")

def call_gemini(model, system, prompt, images, max_tokens=8192):
    """Thought tokens count against maxOutputTokens, so the cap is higher than for other providers.
    Gemini 3.x models get thinkingLevel (env GEMINI_THINKING_LEVEL, default "minimal"; set to "" to omit).
    Older models are left alone because they reject thinkingLevel."""
    key = os.environ["GEMINI_API_KEY"]
    parts = [{"text": prompt}] + [{"inline_data": {"mime_type": m, "data": _b64(b)}} for b, m in images]
    gen = {"temperature": 0, "maxOutputTokens": max_tokens, "responseMimeType": "application/json"}
    level = os.environ.get("GEMINI_THINKING_LEVEL", "minimal")
    if level and model.startswith("gemini-3"):
        gen["thinkingConfig"] = {"thinkingLevel": level}
    body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": parts}],
            "generationConfig": gen}
    j = _post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
              {"x-goog-api-key": key, "content-type": "application/json"}, body)
    finish = ""
    try:
        cand = j["candidates"][0]
        finish = cand.get("finishReason", "")
        text = "".join(p.get("text", "") for p in cand["content"]["parts"])
    except (KeyError, IndexError):
        text = ""
        finish = finish or (j.get("promptFeedback", {}).get("blockReason") or "NO_CANDIDATE")
    u = j.get("usageMetadata", {})
    return text, {"in": u.get("promptTokenCount", 0), "out": u.get("candidatesTokenCount", 0),
                  "thoughts": u.get("thoughtsTokenCount", 0), "finish": finish}

def call_openrouter(model, system, prompt, images, max_tokens=4096):
    key = os.environ["OPENROUTER_API_KEY"]
    content = [{"type": "text", "text": prompt}] + [
        {"type": "image_url", "image_url": {"url": f"data:{m};base64,{_b64(b)}"}} for b, m in images]
    body = {"model": model, "temperature": 0, "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}]}
    body["provider"] = {"zdr": True}      # route only to zero-data-retention endpoints; this is never removed or retried without
    try:
        j = _post("https://openrouter.ai/api/v1/chat/completions",
                  {"Authorization": f"Bearer {key}", "content-type": "application/json"}, body)
    except (ModelUnavailable, RuntimeError) as e:
        low = str(e).lower()
        if "endpoint" in low or "zdr" in low or "zero data" in low or "data policy" in low or "retention" in low:
            raise ZDRUnavailable("no zero-data-retention endpoint for this request (provider.zdr=true): " + str(e)[:300]) from e
        raise
    if "error" in j:
        low = str(j["error"]).lower()
        if "endpoint" in low or "zdr" in low or "data policy" in low:
            raise ZDRUnavailable("no zero-data-retention endpoint for this request (provider.zdr=true): " + str(j["error"])[:300])
        raise RuntimeError(str(j["error"])[:400])
    text = j["choices"][0]["message"].get("content") or ""
    u = j.get("usage", {})
    # OpenRouter names the provider that actually answered; with zdr:true it is one of the ZDR-listed endpoints.
    return text, {"in": u.get("prompt_tokens", 0), "out": u.get("completion_tokens", 0), "served_by": j.get("provider") or "unknown"}

def call_anthropic(model, system, prompt, images, max_tokens=4096):
    key = os.environ["ANTHROPIC_API_KEY"]
    content = [{"type": "image", "source": {"type": "base64", "media_type": m, "data": _b64(b)}} for b, m in images]
    content.append({"type": "text", "text": prompt})
    body = {"model": model, "max_tokens": max_tokens, "temperature": 0, "system": system,
            "messages": [{"role": "user", "content": content}]}
    j = _post("https://api.anthropic.com/v1/messages",
              {"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"}, body)
    text = "".join(b.get("text", "") for b in j.get("content", []))
    u = j.get("usage", {})
    return text, {"in": u.get("input_tokens", 0), "out": u.get("output_tokens", 0)}

ADAPTERS = {"gemini": call_gemini, "openrouter": call_openrouter, "anthropic": call_anthropic}

def call(spec, system, prompt, images):
    prov, _, model = spec.partition(":")
    if prov not in ADAPTERS:
        raise ValueError(f"unknown provider '{prov}' in '{spec}'")
    return ADAPTERS[prov](model, system, prompt, images)
