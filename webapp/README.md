# Collate (web app)

A static single-page app. AI reads the pages, plain code finds conflicts between documents, the lawyer decides. Everything runs in the browser: there is no server of ours. Page images go only to the reading service named in `src/config.ts`.

**Synthetic files only.** The demo has not been cleared for real client files (see "Data handling").

## Run it

```bash
cd webapp
npm install
npm run dev        # development
npm run build      # production build into dist/ (fails without VITE_OPENROUTER_API_KEY)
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
src/config.ts  app name, reader model, provider name, build-time key
src/ui/        app.ts styles.css screens/ derive.ts tlmodel.ts qmodel.ts review.ts   screens, tokens, decisions
tests/         parity.test.ts edge.test.ts + golden/   exact-match tests against Python output
scripts/       make_golden.py sync-sample.mjs
```

## The model is one setting

`<provider>:<model id>` in `src/config.ts` (`READER`), with its display name (`PROVIDER_NAME`). Adapters live in `src/extract/providers.ts`. Every OpenRouter request carries `provider: {zdr: true}`; if no zero-data-retention endpoint exists the run stops and nothing is sent without it. The run log always shows the model and "ZDR on".

## Python is the reference

`factaudit/` (repo root) defines the behaviour. The TypeScript port must reproduce its output exactly:

```bash
npm run golden     # Python writes tests/golden/* from the stored extractions
npm test           # TypeScript must match, byte for byte, on 15 stored runs, the prompt text and the JSON repair
```

If you change `compare.py` or `common.py`: regenerate the golden files, fix the TS port until the tests pass, and commit both.

## Key and data handling

- The key is read at build time from `VITE_OPENROUTER_API_KEY`, in an untracked `webapp/.env` (`.env*` is git-ignored) or the build environment. The production build fails without it. There is no key field in the app.
- The key ends up in the built JavaScript, so anyone with developer tools can read it. Use a capped key.
- Set `PROVIDER_CONFIRMED = true` in `src/config.ts` once the provider name shown to the user is confirmed; until then the build prints a warning.
- `ALLOW_REAL_FILES` stays false until the demo is cleared for real files.
- The saved case lives only in this browser's IndexedDB: one case at a time, deleted on close and after 7 days (`src/store/casestore.ts`). No routine storage on any server of ours.
- Deploy: Cloudflare Pages, build `npm run build`, output `dist`. `public/_headers` sets the CSP and no-index headers.

## Not done yet

Word and HEIC files, handwriting and non-Latin scripts (untested), the household-list model-side fix, the paid-model benchmark.
