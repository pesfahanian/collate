# Fact Audit web app (v0.1, working name)

A static single-page app. AI reads the pages, plain code finds conflicts between documents, the lawyer decides. Everything runs in the browser: there is no server of ours. Page images go only to the model provider you choose, with a key you paste.

**Synthetic files only.** The demo has not been cleared for real client files (see "Data handling").

## Run it

```bash
cd webapp
npm install
npm run dev        # development
npm run build      # production build into dist/ (static files, host anywhere)
npm run preview    # serve the build locally
npm test           # parity tests against the Python reference
```

`npm run dev` and `build` first copy the synthetic sample case from `../case3` into `public/sample` (ignored by git) so "Open the sample results" works.

## How it is organised

```
src/core/      common.ts compare.ts types.ts       the comparison logic: TypeScript port of factaudit/common.py + compare.py
src/extract/   prompt.ts parse.ts providers.ts      the only step that calls a model (prompt text identical to Python, version p3)
               pipeline.ts files.ts cache.ts        batching, caching, PDF/image loading
src/export/    csv.ts docx.ts                       exports
src/ui/        app.ts styles.css service.ts review.ts   screens, tokens (all colours in styles.css), privacy text, decisions
tests/         parity.test.ts edge.test.ts + golden/   exact-match tests against Python output
scripts/       make_golden.py sync-sample.mjs
```

## The model is one setting

`<provider>:<model id>`, for example `gemini:gemini-3.5-flash-lite` or `openrouter:anthropic/claude-haiku-5.5`. Adapters live in `src/extract/providers.ts`. Every OpenRouter request carries `provider: {zdr: true}`; if no zero-data-retention endpoint exists the run stops and nothing is sent without it. The run log always shows the model and "ZDR on".

## Python is the reference

`factaudit/` (repo root) defines the behaviour. The TypeScript port must reproduce its output exactly:

```bash
npm run golden     # Python writes tests/golden/* from the stored extractions
npm test           # TypeScript must match, byte for byte, on 11 stored runs, the prompt text and the JSON repair
```

If you change `compare.py` or `common.py`: regenerate the golden files, fix the TS port until the tests pass, and commit both.

## Keys and data handling

- Keys are typed into the page and kept in memory only: never in code, files, storage or a URL. (A planned build-time capped key must come from an untracked `.env` file; `.env*` is git-ignored.)
- The saved case lives only in this browser's IndexedDB: one case at a time, deleted on close and after 7 days, never sent anywhere (`src/store/casestore.ts`).
- A key used from the browser is visible to anyone with developer tools on that browser. A shared demo key must not ship in client code: use a proxy or a tightly capped key. For real use, each user brings their own key.
- Free-tier Gemini keys may be used for training and human review. Paid Gemini and OpenRouter ZDR have their own caveats (abuse monitoring, safety retention): see `describeService` in `src/ui/service.ts` and HANDOVER.md. Re-read the providers' current terms before any real file.

## Not done yet

Word and HEIC files, handwriting and non-Latin scripts (untested), a proper visual design (the interface is deliberately plain), the household-list model-side fix, the paid-model benchmark.
