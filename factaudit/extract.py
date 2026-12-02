"""Page extraction: the ONLY step where a model is used.
The model reads pages and returns facts exactly as printed. It never decides what conflicts.

    python -m factaudit.extract --case case --model gemini:gemini-2.5-flash --out runs/gemini
    python -m factaudit.extract --case case --model oracle --out runs/oracle
    python -m factaudit.extract --case case --model noisy:0.9 --out runs/noisy

Results are cached per page (model + prompt version + image hash), so a stopped run resumes where it left off.
"""
import argparse, hashlib, json, os, random, re, sys, time
from . import providers, ocr as ocr_mod, verify as verify_mod

PROMPT_VERSION = "p3"

SYSTEM = """You are a careful document reader for an immigration law office. You read ONE scanned or photographed page at a time and copy out specific facts exactly as they are printed or handwritten. You never guess, never correct, never convert and never decide whether documents agree with each other. Always answer with a single JSON object and nothing else."""

ATTRS = """Allowed values for "attribute" (use these exact words):
- full_name: a person's full name as printed (applicant, spouse, petitioner, child...)
- date_of_birth: a person's date of birth
- place_of_birth: city / state / country of birth
- mother_name: the mother's name, when listed as someone's mother or "Madre"
- passport_number: a passport number
- marriage_date: date of the marriage
- entry_date: date the person entered / arrived in the United States
- residence: a place the person lived (value = the address; start/end = dates lived there)
- employment: a job (value = employer name; start/end = dates worked there)
- child: a child of the person (value = the child's full name)"""

RULES = """RULES
1. Copy "value", "start" and "end" EXACTLY as printed: same digits, same order, same month words, same language, same punctuation. Do NOT reformat dates (03/04/1990 stays 03/04/1990; "3 de abril de 1990" stays as is). Do NOT translate.
2. "subject" is the person the fact is about, written as printed on this page (e.g. the applicant's name). For a child's date of birth, the subject is the child.
3. "quote" is the shortest exact snippet of the page that contains the fact (copy it character for character).
4. Only report facts that are actually on this page. A page with no such facts returns "facts": [].
5. For residence and employment, "start" and "end" are dates as printed. Use null if not printed. If the page says "present" or "current", write exactly that in "end".
6. "confidence" is 0.0 to 1.0. Use below 0.6 whenever a character is blurry, cut off, handwritten or hard to read. If the whole page is unreadable set "legible": false.
7. Do not invent facts from page headers, form numbers, page numbers or legal boilerplate.
8. "language" is the main language of the page: "en", "es" or the ISO code of another language.
9. "doc_type" is your best guess: passport, birth_certificate, marriage_certificate, i130, i485, i94, i693, i864, declaration, lease, utility_bill, bank_statement, tax_transcript, w2, employment_letter, pay_stub, translation, national_id, drivers_license, ead, i797, cover_letter, index, other."""

EXAMPLE = """EXAMPLE of the output format (different page, invented data):
{"doc_type":"lease","language":"en","legible":true,"facts":[
 {"attribute":"residence","subject":"Ana Ruiz","value":"12 Elm Road, Apt 4, Dallas, TX","start":"March 1, 2019","end":"February 28, 2020","confidence":0.95,"quote":"Lease term: March 1, 2019 to February 28, 2020"},
 {"attribute":"date_of_birth","subject":"Ana Ruiz","value":"05/06/1988","start":null,"end":null,"confidence":0.9,"quote":"DOB: 05/06/1988"}]}"""

def build_prompt(filename, n_pages, ocr=None):
    head = f"File name: {filename}\n" if filename else ""
    if n_pages == 1:
        which = "Read the attached page."
        fmt = '{"doc_type":...,"language":...,"legible":...,"facts":[...]}'
    else:
        which = f"There are {n_pages} attached images, in order. They are consecutive pages of ONE document, numbered 1 to {n_pages}."
        fmt = '{"pages":[{"page":1,"doc_type":...,"language":...,"legible":...,"facts":[...]}, ... one object per page ...]}'
    hint = ""
    if ocr:
        hint = ("\n\nA separate OCR program also read the page(s). It can contain errors, but it is independent evidence. "
                "Trust the image first; use the OCR text to resolve characters that are blurry or hard to read. "
                "Never report a value that is in neither the image nor the OCR text.\n"
                + "\n".join(f"--- OCR of page {i + 1} ---\n{t.strip()[:3000]}" for i, t in enumerate(ocr)))
    return f"{head}{which}{hint}\n\n{ATTRS}\n\n{RULES}\n\n{EXAMPLE}\n\nReturn this JSON shape: {fmt}"

# ---------- JSON repair ----------
def parse_json(text):
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    for cand in (t, t[t.find("{"): t.rfind("}") + 1] if "{" in t else ""):
        if not cand:
            continue
        try:
            return json.loads(cand)
        except Exception:
            pass
        c2 = re.sub(r",\s*([}\]])", r"\1", cand)
        try:
            return json.loads(c2)
        except Exception:
            pass
    # truncated output: close brackets
    if "{" in t:
        s = t[t.find("{"):]
        for _ in range(6):
            s = s.rstrip().rstrip(",")
            opens = s.count("{") - s.count("}"), s.count("[") - s.count("]")
            if opens == (0, 0):
                break
            s += "]" * max(0, opens[1]) + "}" * max(0, opens[0])
            try:
                return json.loads(s)
            except Exception:
                s = s[: s.rfind("},") + 1] if "}," in s else s
    return None

def clean_page(obj):
    """Coerce whatever came back into the fixed schema."""
    facts = []
    for f in (obj or {}).get("facts", []) or []:
        if not isinstance(f, dict) or not f.get("attribute") or f.get("value") in (None, ""):
            continue
        try:
            conf = float(f.get("confidence", 0.8))
        except (TypeError, ValueError):
            conf = 0.8
        facts.append(dict(attribute=str(f["attribute"]).strip().lower(), subject=str(f.get("subject") or "").strip(),
                          value=str(f["value"]).strip(), start=(None if f.get("start") in (None, "", "null") else str(f["start"])),
                          end=(None if f.get("end") in (None, "", "null") else str(f["end"])),
                          confidence=max(0.0, min(1.0, conf)), quote=str(f.get("quote") or "")))
    return dict(doc_type=str((obj or {}).get("doc_type") or "other").lower(), language=str((obj or {}).get("language") or "en").lower()[:2],
                legible=bool((obj or {}).get("legible", True)), facts=facts)

# ---------- mock providers (validate the non-AI half without any model) ----------
def mock_page(truth_page, mode, rng):
    facts = []
    for f in truth_page["facts"]:
        g = dict(attribute=f["attribute"], subject=f["subject"], value=f["value"],
                 start=f.get("start"), end=f.get("end"), confidence=0.95, quote=f["quote"])
        if mode:  # noisy
            if rng.random() > mode:
                continue
            if rng.random() < 0.05:  # OCR-style corruption
                v = g["value"]; idx = [i for i, c in enumerate(v) if c.isdigit()]
                if idx:
                    i = rng.choice(idx); g["value"] = v[:i] + str((int(v[i]) + 3) % 10) + v[i + 1:]
                    g["confidence"] = 0.4 if rng.random() < 0.7 else 0.9
        facts.append(g)
    return dict(doc_type=truth_page["doc_type"], language=truth_page["lang"], legible=True, facts=facts)

# ---------- runner ----------
def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default="case")
    ap.add_argument("--model", required=True, help="gemini:<id> | openrouter:<id> | anthropic:<id> | oracle | noisy:<recall>")
    ap.add_argument("--out", required=True)
    ap.add_argument("--pages-per-call", type=int, default=1)
    ap.add_argument("--pace", type=float, default=0.0, help="seconds to wait between calls (free tiers: try 6.5 for 10 req/min)")
    ap.add_argument("--limit", type=int, default=0, help="only the first N calls (smoke test)")
    ap.add_argument("--ocr", default="none", choices=["none", "tesseract", "rapid"], help="local OCR engine (needed for --ocr-hint / --verify)")
    ap.add_argument("--ocr-lang", default="eng+spa", help="tesseract languages, e.g. eng+spa+ara")
    ap.add_argument("--ocr-hint", action="store_true", help="give the model the OCR text as an extra hint")
    ap.add_argument("--verify", action="store_true", help="drop values that OCR cannot find on the page; cap confidence of near matches")
    ap.add_argument("--no-filename", action="store_true", help="do not tell the model the file name")
    a = ap.parse_args(argv)
    _env = {"gemini": "GEMINI_API_KEY", "openrouter": "OPENROUTER_API_KEY", "anthropic": "ANTHROPIC_API_KEY"}.get(a.model.split(":")[0])
    if _env and not os.environ.get(_env):
        raise SystemExit(f"{_env} is not set in this shell; nothing was sent.")
    print(f"MODEL: {a.model}   {'ZDR on' if providers.zdr_on(a.model) else 'ZDR n/a (direct provider)'}   prompt={PROMPT_VERSION}   pages/call={a.pages_per_call}   out={a.out}", flush=True)
    os.makedirs(a.out, exist_ok=True)
    cache_dir = os.path.join(a.out, "cache"); os.makedirs(cache_dir, exist_ok=True)
    manifest = json.load(open(os.path.join(a.case, "manifest.json")))
    truth = json.load(open(os.path.join(a.case, "truth.json")))["pages"]
    rng = random.Random(1)
    results, usage_tot, calls, fails, t0 = {}, {"in": 0, "out": 0}, 0, 0, time.time()
    ocr_text = {}
    if (a.ocr_hint or a.verify) and a.ocr == "none":
        sys.exit("--ocr-hint and --verify need an OCR engine: add --ocr tesseract (or --ocr rapid)")
    latencies = []

    for d in manifest:
        for s in range(0, len(d["pages"]), a.pages_per_call):
            chunk = d["pages"][s: s + a.pages_per_call]
            pids = [os.path.splitext(f)[0] for f in chunk]
            imgs = []
            for f in chunk:
                b = open(os.path.join(a.case, "pages", f), "rb").read()
                imgs.append((b, "image/png" if f.endswith(".png") else "image/jpeg"))
            ocrs = None
            if a.ocr != "none":
                ocrs = [ocr_mod.page_text(os.path.join(a.case, "pages", f), a.ocr, a.ocr_lang, os.path.join(a.out, "ocr")) for f in chunk]
                for pid, t in zip(pids, ocrs):
                    ocr_text[pid] = t
            if a.model == "oracle" or a.model.startswith("noisy"):
                mode = float(a.model.split(":")[1]) if ":" in a.model else 0
                for pid in pids:
                    results[pid] = dict(clean_page(mock_page(truth[pid], mode, rng)), raw="mock")
                continue
            key = hashlib.sha256((a.model + PROMPT_VERSION + str(a.no_filename) + a.ocr + str(a.ocr_hint) + "".join(hashlib.sha256(b).hexdigest() for b, _ in imgs)).encode()).hexdigest()[:24]
            cf = os.path.join(cache_dir, key + ".json")
            if os.path.exists(cf):
                rec = json.load(open(cf))
            else:
                if a.limit and calls + fails >= a.limit:
                    continue
                prompt = build_prompt(None if a.no_filename else d["file"], len(chunk), ocrs if a.ocr_hint else None)
                t1 = time.time()
                try:
                    text, u = providers.call(a.model, SYSTEM, prompt, imgs)
                except providers.ZDRUnavailable as e:
                    print(f"\nSTOPPING (ZDR on): '{a.model}' has no zero-data-retention endpoint, so nothing was sent without it. Cached results are kept.\n{str(e)[:400]}")
                    return finish(a, manifest, results, usage_tot, calls, fails, t0, latencies, ocr_text, partial=True)
                except providers.ModelUnavailable as e:
                    print(f"\nSTOPPING: model '{a.model}' is unavailable or the key is rejected; every call would fail. Cached results are kept.\n{str(e)[:300]}")
                    return finish(a, manifest, results, usage_tot, calls, fails, t0, latencies, ocr_text, partial=True)
                except providers.QuotaExhausted as e:
                    print(f"\nDAILY QUOTA REACHED after {calls} calls. Cached results are kept; rerun later to continue.\n{e}")
                    return finish(a, manifest, results, usage_tot, calls, fails, t0, latencies, ocr_text, partial=True)
                except Exception as e:
                    print(f"  ! {d['id']} {pids}: {str(e)[:200]}")
                    fails += 1
                    continue
                dt = time.time() - t1
                if u.get("finish") not in (None, "", "STOP") or not text.strip():
                    print(f"  ? {d['id']} {pids[0]}: finishReason={u.get('finish') or 'empty'}, thought tokens={u.get('thoughts', 0)}, output tokens={u.get('out')}  (truncated or blocked answer?)")
                rec = dict(text=text, usage=u, latency=dt, pids=pids)
                json.dump(rec, open(cf, "w"))
                calls += 1
                print(f"  {d['id']} {pids[0]}..{pids[-1]}  {dt:4.1f}s  in={u['in']} out={u['out']}", flush=True)
                if a.pace:
                    time.sleep(a.pace)
            usage_tot["in"] += rec["usage"]["in"]; usage_tot["out"] += rec["usage"]["out"]; latencies.append(rec["latency"])
            if providers.zdr_on(a.model):
                sb = rec["usage"].get("served_by") or "not logged (answer cached before logging existed)"
                SERVED[sb] = SERVED.get(sb, 0) + 1
            obj = parse_json(rec["text"])
            if obj is None:
                fails += 1
                print(f"  ! unparseable JSON for {pids}")
                for pid in pids:
                    results[pid] = dict(doc_type="other", language="en", legible=False, facts=[], raw=rec["text"][:300], parse_failed=True)
                continue
            if len(chunk) == 1:
                results[pids[0]] = dict(clean_page(obj if "facts" in obj else (obj.get("pages") or [{}])[0]), raw="")
            else:
                items = obj.get("pages") or []
                for i, pid in enumerate(pids):
                    item = next((x for x in items if isinstance(x, dict) and x.get("page") == i + 1), items[i] if i < len(items) and isinstance(items[i], dict) else {})
                    results[pid] = dict(clean_page(item), raw="")
    return finish(a, manifest, results, usage_tot, calls, fails, t0, latencies, ocr_text)

SERVED = {}   # provider that answered each call (OpenRouter only), counted over all calls of this run incl. cached ones

def finish(a, manifest, results, usage_tot, calls, fails, t0, latencies, ocr_text, partial=False):
    vstats = None
    if a.verify:
        json.dump(results, open(os.path.join(a.out, "extraction_raw_pages.json"), "w"), indent=1, ensure_ascii=False)
        results, vstats = verify_mod.verify_pages(results, ocr_text)
    out = dict(model=a.model, zdr=providers.zdr_on(a.model), ocr=a.ocr, ocr_hint=a.ocr_hint, verify=vstats, prompt_version=PROMPT_VERSION, pages_per_call=a.pages_per_call, partial=partial,
               calls_made_now=calls, failures=fails, usage=usage_tot, served_by=SERVED,
               median_latency_s=sorted(latencies)[len(latencies) // 2] if latencies else 0, pages=results)
    json.dump(out, open(os.path.join(a.out, "extraction.json"), "w"), indent=1, ensure_ascii=False)
    n = len(results)
    if SERVED: print("SERVED BY (zdr:true): " + ", ".join(f"{k} x{v}" for k, v in sorted(SERVED.items())))
    print(f"\nDone: {n} pages extracted ({'PARTIAL' if partial else 'complete'}), {fails} failed calls, tokens in/out {usage_tot['in']}/{usage_tot['out']}")
    if vstats:
        print(f"Verification: {vstats['verified']} values confirmed by OCR, {vstats['demoted']} near-matches demoted to 'unverified', {vstats['dropped']} dropped as not on the page")
        for e in vstats["dropped_examples"]:
            print("   dropped:", e)
    print(f"Wrote {os.path.join(a.out, 'extraction.json')}")
    return out

if __name__ == "__main__":
    main()
