# Fact Audit accuracy kit

Tests whether "model reads pages, code finds conflicts" clears our bar on a **free** model, using a fictional case folder.
Needs Python 3.9+ with `Pillow` and `requests` (`pip install pillow requests`). No other dependencies.

> **Use synthetic data only.** Free tiers (Gemini free, OpenRouter `:free` models) may log or train on what you send.
> The generated case is fictional. Never point this at a real client file.

## 1. Generate the case (already included in `case/`; regenerate any time)

```
python -m factaudit.gen_case --out case --seed 7
```
25 files / 72 pages / English + Spanish / three image qualities (clean render, 150-DPI-style scan, phone-photo with perspective, shadow, blur, noise).
Planted: 9 conflicts (DOB day/month inversion, marriage month, address overlap, entry date, employment end, omitted child,
name variant Elena/Helena, passport digit transposition, birthplace) and 1 residence gap. Also planted: ~10 harmless differences
that must **not** be flagged (accents, "St." vs "Street", middle initials, "April 3, 1990" vs "03 ABR 1990", Spanish dd/mm vs US mm/dd).
`--tiers photo` forces every page to phone-photo quality (the hard mode).

## 2. Check the non-AI half first (no key, no cost)

```
python -m factaudit.extract --case case --model oracle --out runs/oracle
python -m factaudit.score   --case case --run runs/oracle
```
Expect 9/9 conflicts, 0 false alarms. `--model noisy:0.9` simulates a reader that misses 10% of facts and misreads a few digits.

## 3. Run a real model

Get a free key: Gemini (aistudio.google.com) and/or OpenRouter (openrouter.ai). Then:

```
export GEMINI_API_KEY=...            # or OPENROUTER_API_KEY / ANTHROPIC_API_KEY

# Gemini free tier (check the current free model ID in AI Studio)
python -m factaudit.extract --case case --model gemini:gemini-2.5-flash --out runs/gemini --pace 7
python -m factaudit.score   --case case --run runs/gemini

# OpenRouter free model with image input (pick any ":free" vision model from openrouter.ai/models?fmt=cards&input_modalities=image&max_price=0)
python -m factaudit.extract --case case --model "openrouter:<model-id>:free" --out runs/or1 --pages-per-call 3 --pace 4
python -m factaudit.score   --case case --run runs/or1

# Later, the smarter baseline
python -m factaudit.extract --case case --model anthropic:claude-haiku-5-5 --out runs/haiku
```

* Smoke test first: add `--limit 3` (only 3 calls) and read `runs/<name>/cache/*.json` to see the raw model answers.
* Free-tier limits: OpenRouter free models are roughly 20 requests/minute and 50/day (more after a small credit purchase). 72 pages at 1 page per call won't fit in 50/day: use `--pages-per-call 3` (about 37 calls) or run over two days. Gemini free tier has its own per-minute and per-day limits that change; `--pace` slows requests down.
* If the daily quota is hit the run stops cleanly, keeps everything so far in `runs/<name>/cache`, and **rerunning the same command resumes** (cached pages cost nothing). The scorecard is marked PARTIAL until all pages are in.
* Model IDs are never hard-coded: pass whatever is currently available. Compare models by using a different `--out` folder each time.


## 3b. Make free models safer: OCR hint + verification (recommended)

Free vision models sometimes **invent** a page's content or misread a letter, with high confidence. A local OCR engine acts as an independent second reader:

```
# macOS (once):  brew install tesseract tesseract-lang        # no pip package needed
#   no tesseract? use  --ocr rapid  and  uv pip install rapidocr-onnxruntime

uv run python -m factaudit.extract --case case --model "openrouter:particle-ai/particle-1:free" \
    --out runs/particle_v --pages-per-call 3 --pace 4 --ocr tesseract --ocr-hint --verify
uv run python -m factaudit.score --case case --run runs/particle_v
```
* `--ocr-hint`: the model also receives the OCR text as evidence for blurry characters.
* `--verify`: every returned value must appear in the OCR text of that page. Not found -> dropped (fabricated). Nearly found -> kept but marked unverified ("please eyeball"). Raw model output is saved as `extraction_raw_pages.json`.
* The scorecard prints an `OCR VERIFY` line with what was confirmed, demoted and dropped.
* Other languages (Arabic, Chinese...): add tesseract language packs and pass e.g. `--ocr-lang eng+spa+ara`.
* Compare runs with and without these flags (different `--out` folders) to see what the code-side checks buy you.

## 4. Read the scorecard

`runs/<name>/scorecard.txt` (and `.json`):
* **EXTRACTION recall**, split by quality tier, language and fact type. This tells you *where* a model is weak (e.g. photo tier, Spanish dates).
* **values not on page / quotes not found**: invented or misquoted facts. Should be ~0.
* **CONFLICTS recall** (bar 90%) and **false conflicts per 20 pages** (bar < 1). Missed and false conflicts are listed by name.
* "low-confidence please-eyeball" items are conflicts whose evidence the model itself marked as hard to read; they are reported separately and are not counted as false alarms.

`runs/<name>/report/` holds what the lawyer would see: `report.json`, `timeline.md`, `questions.md`, `summary.txt`.

## What is AI and what is code

| Step | How |
|---|---|
| Read each page into facts (value exactly as printed, quote, confidence) | **Model** (`extract.py`) |
| Date parsing (EN/ES months, dd/mm vs mm/dd), name/address/passport matching, conflict rules, overlaps, gaps | Code (`common.py`, `compare.py`) |
| Timeline | Code, built from the facts |
| Client questions | Code templates filled with the conflicting values and file/page cites |
| Summary counts | Code |

## Tuning knobs when a free model falls short
1. `PROMPT_VERSION` and the prompt text in `extract.py` (bump the version so the cache doesn't reuse old answers).
2. `--pages-per-call 1` (more accurate, more calls) vs 3 (fewer calls, slightly more mix-ups).
3. `--tiers photo` to see the worst case; regenerate `case` into a separate folder.
4. In `compare.py`: `LOW_CONF` (below this a conflict becomes "please eyeball").
