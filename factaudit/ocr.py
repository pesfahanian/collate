"""Local OCR used as an independent second reader (no model, no network).
engine 'tesseract' (needs the tesseract program: `brew install tesseract tesseract-lang`)
engine 'rapid'     (pure pip: `uv pip install rapidocr-onnxruntime`; drops spaces, fine for verification, weaker as a hint)
Results are cached on disk by image hash."""
import hashlib, json, os, shutil, subprocess

def _tesseract(path, lang):
    if not shutil.which("tesseract"):
        raise RuntimeError("tesseract not found. Install it (macOS: brew install tesseract tesseract-lang) or use --ocr rapid")
    outs = []
    for psm in ("6", "11"):          # block-of-text and sparse-text passes; both are kept
        r = subprocess.run(["tesseract", path, "stdout", "-l", lang, "--psm", psm], capture_output=True, text=True)
        outs.append(r.stdout)
    return "\n".join(outs)

_rapid = None
def _rapid_ocr(path):
    global _rapid
    if _rapid is None:
        from rapidocr_onnxruntime import RapidOCR
        _rapid = RapidOCR()
    res, _ = _rapid(path)
    return "\n".join(t for _, t, _ in (res or []))

def page_text(path, engine, lang, cache_dir):
    os.makedirs(cache_dir, exist_ok=True)
    h = hashlib.sha256(open(path, "rb").read()).hexdigest()[:20]
    cf = os.path.join(cache_dir, f"{engine}_{lang.replace('+', '-')}_{h}.json")
    if os.path.exists(cf):
        return json.load(open(cf))["text"]
    text = _tesseract(path, lang) if engine == "tesseract" else _rapid_ocr(path)
    json.dump({"text": text}, open(cf, "w"))
    return text
