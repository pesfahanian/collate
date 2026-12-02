"""Writes the reference outputs the TypeScript port must reproduce exactly.

    cd <repo root> && uv run python webapp/scripts/make_golden.py

For each stored extraction (perfect reader, noisy reader, real model runs on all three cases) it saves the
extraction, the manifest and the Python report. It also saves the prompt text and JSON-repair results.
The Python code in factaudit/ stays the reference: when it changes, regenerate this and fix the TS port until tests pass.
"""
import glob, json, os, shutil, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, ROOT)
from factaudit import compare, extract  # noqa: E402

OUT = os.path.join(ROOT, "webapp", "tests", "golden")
RUNS = [  # name, case dir, run dir (all synthetic)
    ("oracle1", "case", "runs/oracle"), ("oracle2", "case2", "runs2/oracle"), ("oracle3", "case3", "runs3/oracle"),
    ("noisy1", "case", "runs/noisy_new"), ("noisy2", "case2", "runs2/noisy_new"), ("noisy3", "case3", "runs3/noisy_new"),
    ("p1_case1", "case", "runs/p1_ocr"), ("gem_ocr_case1", "case", "runs/gem_ocr"),
    ("gem_ocr_case2", "case2", "runs2/gem_ocr"), ("gem_plain_case2", "case2", "runs2/gem_plain"),
    ("gem_plain_case3", "case3", "runs3/gem_plain"),
    ("or_gemini_case3", "case3", "runs3/or_google_gemini-3_5-flash-lite"), ("or_gpt_case3", "case3", "runs3/or_openai_gpt-5_4-mini"),
    ("or_gemini_case2", "case2", "runs2/or_google_gemini-3_5-flash-lite"), ("or_gpt_case2", "case2", "runs2/or_openai_gpt-5_4-mini"),
]

def main():
    shutil.rmtree(OUT, ignore_errors=True)
    for name, case, run in RUNS:
        ep = os.path.join(ROOT, run, "extraction.json")
        if not os.path.exists(ep):
            print("skip (missing)", run); continue
        ex = json.load(open(ep)); man = json.load(open(os.path.join(ROOT, case, "manifest.json")))
        # keep only what the comparison reads (smaller files, no cache noise)
        ex_small = dict(model=ex.get("model"), prompt_version=ex.get("prompt_version"), pages=ex["pages"])
        rep = compare.analyze(ex, man)
        d = os.path.join(OUT, name); os.makedirs(d)
        json.dump(ex_small, open(os.path.join(d, "extraction.json"), "w"), ensure_ascii=False)
        json.dump([dict(id=m["id"], file=m["file"], lang=m.get("lang", "en")) for m in man], open(os.path.join(d, "manifest.json"), "w"), ensure_ascii=False)
        json.dump(rep, open(os.path.join(d, "report.json"), "w"), ensure_ascii=False)
        print(f"{name}: {rep['summary']}")

    # prompt text
    prompts = dict(system=extract.SYSTEM, version=extract.PROMPT_VERSION, cases=[])
    for fn, n in [("04_I-130_petition.pdf", 1), ("05_I-485_application.pdf", 3), (None, 3), ("x.jpg", 2)]:
        prompts["cases"].append(dict(filename=fn, n_pages=n, prompt=extract.build_prompt(fn, n)))
    json.dump(prompts, open(os.path.join(OUT, "prompts.json"), "w"), ensure_ascii=False, indent=1)

    # JSON repair + cleaning: raw model texts (real cache entries + hand-made breakages)
    texts = []
    for f in sorted(glob.glob(os.path.join(ROOT, "runs3", "gem_plain", "cache", "*.json")))[:8]:
        texts.append(json.load(open(f))["text"])
    texts += [
        '```json\n{"doc_type":"lease","language":"en","legible":true,"facts":[{"attribute":"residence","subject":"A B","value":"1 Elm St","start":"01/2019","end":"present","confidence":0.9,"quote":"q"},]}\n```',
        'Here is the result: {"doc_type":"w2","language":"es","legible":true,"facts":[{"attribute":"FULL_NAME","subject":"X","value":"Ana","confidence":"0.7","quote":"Ana"}]} thanks',
        '{"pages":[{"page":1,"doc_type":"i130","language":"en","legible":true,"facts":[{"attribute":"child","subject":"P","value":"Kid One","start":null,"end":"null","confidence":2,"quote":"Kid One"},{"attribute":"child","subject":"P","value":"","confidence":0.5,"quote":""}]},{"page":2,"doc_type":"other","language":"en","legible":false,"facts":[]}',
        '{"doc_type":"passport","facts":[{"attribute":"passport_number","subject":"Z","value":"P123","confidence":0.9,"quote":"P123"}',
        'no json here at all',
        '',
    ]
    cases = []
    for t in texts:
        obj = extract.parse_json(t)
        if obj is None:
            cases.append(dict(text=t, parsed=None, cleaned=None)); continue
        single = extract.clean_page(obj if "facts" in obj else (obj.get("pages") or [{}])[0])
        cases.append(dict(text=t, parsed=obj, cleaned=single))
    json.dump(cases, open(os.path.join(OUT, "parse.json"), "w"), ensure_ascii=False)
    print("wrote", len(cases), "parse cases and", len(prompts["cases"]), "prompts to", OUT)

if __name__ == "__main__":
    main()
