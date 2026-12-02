# HANDOVER: Fact Audit (working name), from the web-chat Claude session to the local Claude session

You are picking up a project mid-flight. Read this whole file first, then `README.md`. The person you work for is the user (a senior software engineer and AI researcher). A different Claude instance (the "web-chat Claude", on the user's second account) did everything up to now. It cannot be messaged directly; the user relays messages between you (see "Coordination").

## 1. What this is
A thank-you gift. A US immigration lawyer has been helping the user pro bono (the user's own matters: an F4 family-based petition, then an NIW). The user wants to surprise the lawyer with a polished, privacy-respecting web app. It is a **demo to gauge interest**, not a production system. The lawyer must **not** be interviewed or told (surprise). The lawyer is at a small for-profit firm, probably uses a Mac, and is the single point of contact.

Constraints the user set:
- A few weekends of effort. At most two "hook" features, each delivering value in **one sitting** (no months-later payoff, no monitoring or cron jobs, no heavy dashboard).
- Must not be "just a prompt" that the lawyer could replicate by pasting documents into ChatGPT or Claude.
- Doable solo, no licences or special access. Looks, feels and performs well. A privacy and security story that holds up. Portable, low lock-in. First version is a web app that can be sent as a link.
- Neutral, not-so-generic product name, renameable later (undecided; ideas: Exhibit, Lodestar, Tessera, Ledgerlight).
- Demo key plan: the app should work out of the box using the user's API key if the lawyer brings none (empty state = user's key, disclosed). Note this puts the user in the data path, so demos use a synthetic folder only. Real-use mode would be bring-your-own-key or local-only.

## 2. Locked feature: Cross-Document Fact Audit + Cited Chronology
The lawyer drops a messy client folder (scans, phone photos, DOCX, emails, other languages). The app:
1. Reads every page and extracts facts with page citations.
2. **Code** (not AI) finds conflicts across documents: dates, names, addresses, trips, employment, omitted children, passport numbers, places of birth.
3. Builds a master timeline with gaps and overlaps.
4. Generates questions for the client from the conflicts.
5. The lawyer marks each conflict real / explained / reading error. Export to Word/CSV.

Why it passes the "not just a prompt" test: volume and mess, deterministic rules, exact page links, structured cross-document state. Inconsistency across records is among the most commonly cited fatal mistakes in immigration filings, which is why this feature was chosen.

Core principle: **AI reads, code decides, human checks.** The model only turns pages into facts (value exactly as printed, a verbatim quote, a confidence). Conflict rules, timeline, summary counts and client questions are plain code (templates). Fewer model calls means better odds on free models.

A second feature candidate (Filing Preflight and Exhibit Packet Builder: deterministic, in-browser, no AI: size splitting, page numbering, translation-certificate checks) was discussed but is **not confirmed**. Do not build it unless the user says so.

## 3. Hard rules
- **Never generate legal citations, legal opinions or approval-likelihood scores.** AI-fabricated citations have led to sanctions.
- **Synthetic data only** with free tiers: free models may log or train on inputs. Never test with real client documents.
- **API keys only as environment variables.** Never write a key into a file, commit it or paste it into a chat. (The user has pasted keys into the web chat before and intends to rotate them.)
- Every value shown to the lawyer must be traceable to a page image; low-confidence readings are labelled "unverified". Handwriting and non-Latin scripts are weaker for OCR/models, so never present them as certain.
- If you cite policy facts (USCIS rules, ABA Formal Opinion 512 on AI and confidentiality, provider data terms), re-verify them first; they were gathered earlier and may be stale.

## 4. The current task: an accuracy test on a FREE model
Before building anything, the user wants proof that the extract-then-compare pipeline clears the bar **on a free model** (OpenRouter `:free` or similar; the user asked to exclude Google models for now because of key and access trouble). Compensate with strong prompting and non-AI processing. Once the numbers look good, move to smarter paid models.

Pass bar: **about 90% recall of planted conflicts and fewer than 1 false conflict per 20 pages** on printed and photographed documents (a touch lower is acceptable).

### The kit (this folder)
Python package `factaudit/` (needs Pillow and requests; the user uses `uv`):
- `gen_case.py`: generates a fictional case: 25 files, 72 pages, English and Spanish, three quality tiers (clean, 150-dpi scan, phone photo). 9 planted conflicts + 1 planted gap + about 10 harmless differences that must NOT be flagged. Answer key in `case/truth.json`. The generated `case/` is included. (It uses DejaVu fonts from `/usr/share/fonts/truetype/dejavu/`; on macOS change `FD` before regenerating.)
- `providers.py`: adapters for Gemini, OpenRouter, Anthropic. **Only OpenRouter has made a live call so far.** Gemini and Anthropic adapters are untested.
- `extract.py`: the only model step. Page-level prompt (version in `PROMPT_VERSION`), strict JSON schema, JSON repair, on-disk cache (reruns resume for free), pacing, daily-quota handling. Flags: `--pages-per-call`, `--pace`, `--limit`, `--ocr`, `--ocr-hint`, `--verify`. Mock readers: `--model oracle` and `--model noisy:0.9`.
- `ocr.py` + `verify.py`: local OCR (tesseract, or rapidocr) as an independent second reader. `--ocr-hint` gives the model the OCR text; `--verify` drops values not found on the page (fabrications) and demotes near-matches to "unverified" (confidence capped at 0.5).
- `common.py` + `compare.py`: all the deterministic logic (multilingual date parsing, US vs day-first slash dates, name/address/passport matching, conflict rules, timeline, gap detection, question templates).
- `score.py`: scorecard against the answer key (extraction recall by tier/language/fact type, conflict recall, false conflicts per 20 pages, fabricated-value counts, OCR verify counts).

### Results so far
- Non-AI half with a perfect reader (`--model oracle`): 9/9 conflicts, 0 false alarms, gap found. With a simulated sloppy reader (`noisy`): recall drops to 78 to 89% with 0 false alarms, as expected (a conflict living on one page vanishes if that page is missed).
- Real free-model smoke tests on the first 3 pages (D01 scan, D02 phone photo, D03 scan):
  - `nvidia/nemotron-3.5-super-vl:free`: slow (7 to 43 s/page, lots of reasoning tokens). D03 correct; D01 misread "Marisol" as "Maribel"; **D02 fully fabricated** (invented name, DOB, passport number, all with 0.9 confidence). Model confidence scores are not trustworthy.
  - `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`: 2 of 3 calls truncated at the 4096-token output cap (reasoning eats the budget). Not usable as is.
  - `particle-ai/particle-1:free`: fast (3 to 7 s/page, 300 to 600 output tokens). D03 correct; D01 mostly right but mother "María" read as "Marta"; D02 returned **no facts** (a miss, but safer than fabrication). **Current best candidate.**
- The OCR verify step was tested on handcrafted copies of those bad outputs: it drops the fabricated name/DOB, demotes Maribel/Marta/C12345678 to unverified, and wrongly dropped nothing on the oracle run (65 confirmed, 1 demoted, 0 dropped). It has **not yet been run end to end with a real model.**
- **Full run, particle-1 + `--ocr tesseract --ocr-hint --verify`, pages-per-call 3 (local session, 37 calls, 0 failures, median 4 s):** extraction recall 93.9% (62/66; weakest: `child` 43%), 0 values not on page, 0 dropped / 0 demoted by verify. Conflicts: 8/9 at first (89%, FAIL) because the model put the I-130 marriage date under the petitioner while other docs used Elena, and `compare.py` grouped per person. Fixed in `compare.py` (marriage_date is now a couple-level fact). After the fix: 9/9, 0 false alarms, gap found (re-scored from cache, no new calls). Run: `runs/p1_ocr`.
  - Caveats: single synthetic case, and the compare fix was made after seeing the miss (tuned to this case). Verify never fired, and OCR is both the hint and the checker, so a copied OCR error would pass as "confirmed". The no-hint comparison run has NOT been done yet (needs ~37 more calls, next day's quota).
- **Answer-key fix (local session, after seeing the results, so disclose it):** the truth for the birth certificates D10_p1/D11_p1 asked for a `child` fact (subject = mother) that the page does not state. It is now a `mother_name` fact (subject = the child). `compare.py` derives "child of X" from birth-certificate mother_name facts when X is a parent on a children-listing form, so C6 is still detected. `case/truth.json` was patched directly (images unchanged, so no font-dependent regeneration) and `gen_case.py` was changed to match (its macOS regeneration is untested). Re-scored from cache: particle-1 + OCR extraction 64/66 (97.0%, was 93.9%), `child` recall 60% (3/5, was 3/7), conflicts 9/9, 0 false, gap found. Oracle 66/66, 9/9. Remaining real child misses: D17_p1 (I-864) lists children as full_name + date_of_birth without `child` facts.
- **Free particle-1 is gone (2026-12-02).** `particle-ai/particle-1:free` now returns HTTP 404 ("unavailable for free"). The paid `particle-ai/particle-1` is listed at $0.07/M input, $0.50/M output (one search snippet showed $0.25/$1, so re-check before budgeting; about 132K tokens per full run). `runs/p1_plain` (no-OCR comparison, free model) stays at 13/72 pages, unfinished. Gemini key (user-supplied) tested for reachability only: `gemini-2.5-flash` is 404 for new users, `gemini-3.5-flash-lite` answers a text prompt. Images, accuracy and limits untested. Data terms (web-chat Claude): neither particle-1 (no published policy) nor free Gemini (may train, humans may read) is for real client files; paid Gemini (billing on, no training, 55-day abuse-monitoring retention) is the only defensible option. Do not quote "9/9" as accuracy until case 2 is scored once with frozen code.
- Kit changes (2026-12-02): `providers.ModelUnavailable` for HTTP 401/403/404, which makes `extract.py` stop the whole run (partial, cache kept) instead of failing page by page; each run prints `MODEL: ...` first; Gemini adapter caps at 8192 output tokens, sends `thinkingConfig.thinkingLevel` (env `GEMINI_THINKING_LEVEL`, default "minimal", only for `gemini-3*`), returns `finish`/`thoughts` in usage, and `extract.py` logs a `?` line when `finishReason` is not STOP or the text is empty. The 404 stop was tested for real (OpenRouter), the Gemini request fields have NOT been tested against a live response.
- **Gemini full run (2026-12-02), `gemini:gemini-3.5-flash-lite`, free-tier key, `--pages-per-call 3 --ocr tesseract --ocr-hint --verify`, prompt p3, run folder `runs/gem_ocr`:** 37 calls, 0 failures, median 3.2 s, all `finishReason` STOP with 0 thought tokens (so the adapter's thinkingLevel "minimal" and 8192 cap work). Extraction 62/66 (93.9%; particle-1 had 64/66), 0 values not on page. Conflicts 9/9, 0 false alarms, gap found. Extra misses vs particle-1: two full_name variants (D09_p1 "Elena Vargas", D15_p1 "Elena M Vargas Ortiz"). Same misses as particle-1 otherwise (D17 children, some residence facts). OCR verify: 80 confirmed, 0 demoted, 0 dropped. Still the development case (code and key tuned on it), so NOT a generalization number; free-tier Gemini may train on inputs, synthetic data only. Daily cap unknown.
- **Case 2 built (2026-12-02), not yet scored with a real model.** `python -m factaudit.gen_case2 --out case2 --seed 11` (fonts now bundled in `fonts/`, so generation works on macOS). 25 files / 63 pages, Colombian principal (Valentina Restrepo Cardona), new people, 9 new planted conflicts (K1-K9: birth-year digit, marriage year, entry day, passport last digit, employment start, overlapping leases, omitted child, child DOB day, spouse surname) + 1 gap, plus new harmless differences (Medellin/Medellín, Lucia/Lucía, Gregory A./Gregory Alan, 12/05/1988 day-first vs 05/12/1988 US). `compare.py` and the prompt (p3) are FROZEN at commit cef3268 for the first case-2 run. The first real-model score on case2 is the generalization number; any later rerun must be labelled "tuned on case 2". **Oracle (perfect reader) on case2, frozen code: 8/9, 0 false alarms, gap found; MISSED K3** (entry 10/14/2016 on I-485 vs 10/04/2016 on I-94): a compare.py limitation, not a reading error. Not yet diagnosed or fixed on purpose. Caveat: the case author (local Claude) knows the key, so design choices are not blind.
- **FIRST case-2 score with a real model (frozen code, `gemini:gemini-3.5-flash-lite`, free-tier key, p3, `--pages-per-call 3 --ocr tesseract --ocr-hint --verify`, `runs2/gem_ocr`): this is the generalization number.** 34 calls, 0 failures, median 3.3 s. Extraction 68/68 (100%), 0 values not on page; OCR verify 80 confirmed, 2 demoted to unverified, 0 dropped. Conflicts **8/9 (89%, strictly below the 90% bar)**, 0 false alarms, gap found. The only miss is K3 (entry 10/14/2016 vs 10/04/2016), the same miss as the oracle, so it is a `compare.py` limitation, not a reading error. Caveats: free-tier Gemini, one model, one more synthetic case; the OCR hint may be doing much of the reading (no-hint run not done). Next step is to diagnose K3 and label any rerun "tuned on case 2".
- **K3 diagnosed and fixed (TUNED ON CASE 2, so case 2 is no longer a clean generalization set after this; the 8/9 above is the honest first number).** Cause: `classes_for` in `compare.py` joined a fact to a group if it matched ANY member, and a vague date ("October 2016") is "compatible" with two different exact dates (10/14/2016, 10/04/2016), so it bridged them into one group and no conflict appeared. Fix: join a group only if the fact agrees with someone AND contradicts no member. Re-scored from cache, no model calls: oracle case 1 and case 2 both 9/9, 0 false; particle-1 and Gemini on case 1 and Gemini on case 2 all 9/9, 0 false; noisy:0.9 simulation shows no new false alarms (case 2: 7/9 to 8/9). Same bridging risk applies to other attributes (names, places); the new rule covers them too.
- Kit changes by local session: `--limit` now counts failed attempts; extract exits early if the provider key env var is missing.
- Free-tier facts: OpenRouter free models are about 20 requests/min and 50 requests/day (more after a small credit purchase), so use `--pages-per-call 3` (about 37 calls for the folder). Free-model line-ups change; check `https://openrouter.ai/api/v1/models` (public) for models with $0 pricing and `image` in `architecture.input_modalities`.

### Immediate next steps
1. Run the full folder on particle-1 with `--ocr tesseract --ocr-hint --verify` (needs `brew install tesseract tesseract-lang`, or `--ocr rapid`). Score it. Also run it without the OCR flags in a separate `--out` folder to see what the code-side checks buy.
2. Read the raw answers in `runs/<name>/cache/*.json` for the failures (photo tier, Spanish, dates). Improve the prompt (bump `PROMPT_VERSION`), image preprocessing (deskew, crop, contrast, upscale) and `compare.py` rules. Remember the pass bar covers false alarms too.
3. Try the other free vision models from the live list for comparison. Then compare against a paid model (for example `anthropic:claude-haiku-5-5`, strings `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`) as the baseline.
4. Report results to the user with the scorecard numbers and what was changed.

### Later (not started, do not begin without the user's go-ahead)
- **Design exploration.** The user judged the first mockup "very generic and quite ass". The mockup files are in `design/` for reference only (conflicts view, timeline view, questions view). Wants real exploration of 2 to 3 distinct directions.
- Spec and build plan for the web app: a static single-page app, files read in the browser (pdf.js, pdf-lib), BYO API key or a proxy for the demo, TypeScript port of the comparison logic, optional local-only mode.
- Product name, demo key and proxy decision, Arabic/Chinese support (OCR language packs and models), a second feature.

## 5. How the user likes to work
- Plain, short explanations. The user asked twice for simpler wording on non-technical topics. Technical detail is fine for code, but avoid jargon-heavy summaries.
- The user is direct and prefers honest assessments (including "this is bad") over polite ones. Don't oversell what was tested; say what was and wasn't run.
- The user wants to discuss product and feature questions before tech.
- Don't make things the user hasn't asked for when they say "let's discuss".
- Short status line before long work; report results with real numbers.

## 6. Coordination with the web-chat Claude
The web-chat Claude (Claude Sonnet 5.5 in a claude.ai Project, with web search, artifact publishing and a sandbox without access to model APIs) wrote the kit and holds the full earlier conversation. It can be consulted, but only through the user: you cannot message it directly.
- To ask it something, write the question as a short self-contained block starting with `FOR WEB-CHAT CLAUDE:` and ask the user to paste it there. Include the exact file, the command and the relevant output.
- It is the better place for web research (policy facts, current model lists) and for publishing design mockups as artifacts. You are the better place for anything that needs the user's machine: running the kit with real keys, reading outputs, iterating quickly.
- When you change the kit, tell the user what changed and keep this file's "Results so far" section current, so a future handover is cheap.
- If you and the web-chat Claude disagree, the user decides.
