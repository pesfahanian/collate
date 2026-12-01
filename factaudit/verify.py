"""Non-AI check that every value a model returned is actually on the page.
A second, independent reader (OCR) must find the value in the page text.
  exact match            -> verified, confidence unchanged
  close (<= ~20% typos)  -> kept but confidence capped at 0.5  (shows up as 'please eyeball')
  not found              -> dropped as not on the page (a fabricated or badly misread value)
"""
import re
from .common import strip_accents

def squash(s):
    return re.sub(r"[\W_]+", "", strip_accents(str(s)).lower())

def approx_substring_distance(needle, hay):
    """Smallest edit distance between needle and any substring of hay (Sellers' algorithm)."""
    n = len(needle)
    if not n:
        return 0
    prev = list(range(n + 1))
    best = prev[n]
    for ch in hay:
        cur = [0]
        for i in range(1, n + 1):
            cur.append(min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (needle[i - 1] != ch)))
        best = min(best, cur[n])
        if best == 0:
            return 0
        prev = cur
    return best

def check(value, hay_squashed):
    v = squash(value)
    if not v:
        return "ok", 0
    if v in hay_squashed:
        return "ok", 0
    d = approx_substring_distance(v, hay_squashed)
    return ("weak" if d <= max(1, int(0.2 * len(v))) else "missing"), d

def verify_pages(pages, ocr_text):
    """pages: {pid: page dict}; ocr_text: {pid: str}. Returns (new_pages, stats)."""
    stats = dict(checked=0, verified=0, demoted=0, dropped=0, dropped_examples=[])
    out = {}
    for pid, pg in pages.items():
        hay = squash(ocr_text.get(pid, ""))
        keep = []
        for f in pg["facts"]:
            stats["checked"] += 1
            st, d = check(f["value"], hay)
            if st == "missing":
                stats["dropped"] += 1
                if len(stats["dropped_examples"]) < 15:
                    stats["dropped_examples"].append(f"{pid}: {f['attribute']} = {f['value']}")
                continue
            f = dict(f)
            if st == "weak":
                f["confidence"] = min(f["confidence"], 0.5); f["verify"] = "weak"; stats["demoted"] += 1
            else:
                f["verify"] = "ok"; stats["verified"] += 1
            for fld in ("start", "end"):      # a made-up date range inside an otherwise real fact
                if f.get(fld) and f[fld] not in ("present", "current"):
                    s2, _ = check(f[fld], hay)
                    if s2 == "missing":
                        f[fld] = None; f["confidence"] = min(f["confidence"], 0.5)
            keep.append(f)
        out[pid] = dict(pg, facts=keep)
    return out, stats
