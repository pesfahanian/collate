"""Shared helpers: text normalisation, date parsing, name/address matching.
Everything here is plain deterministic code (no AI)."""
import re
import unicodedata

# ---------- text ----------
def strip_accents(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))

def norm_text(s: str) -> str:
    s = strip_accents(str(s or "")).lower()
    s = re.sub(r"[^a-z0-9#/ ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def jaro(a: str, b: str) -> float:
    if a == b:
        return 1.0
    la, lb = len(a), len(b)
    if not la or not lb:
        return 0.0
    md = max(la, lb) // 2 - 1
    ma, mb = [False] * la, [False] * lb
    m = 0
    for i in range(la):
        for j in range(max(0, i - md), min(lb, i + md + 1)):
            if not mb[j] and a[i] == b[j]:
                ma[i] = mb[j] = True
                m += 1
                break
    if not m:
        return 0.0
    t, k = 0, 0
    for i in range(la):
        if ma[i]:
            while not mb[k]:
                k += 1
            if a[i] != b[k]:
                t += 1
            k += 1
    t /= 2
    return (m / la + m / lb + (m - t) / m) / 3

def jaro_winkler(a: str, b: str) -> float:
    j = jaro(a, b)
    p = 0
    for x, y in zip(a[:4], b[:4]):
        if x != y:
            break
        p += 1
    return j + p * 0.1 * (1 - j)

def edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

def is_transposition(a: str, b: str) -> bool:
    if len(a) != len(b):
        return False
    d = [i for i in range(len(a)) if a[i] != b[i]]
    return len(d) == 2 and d[1] == d[0] + 1 and a[d[0]] == b[d[1]] and a[d[1]] == b[d[0]]

# ---------- names ----------
def name_tokens(s: str):
    return [t for t in norm_text(s).replace("/", " ").split() if t not in {"mr", "mrs", "ms", "sr", "sra", "jr", "dr"}]

def name_relation(a: str, b: str) -> str:
    """'same' (benign: case/accents/initials/missing middle names),
    'variant' (probably same person, spelled differently => flag), 'different'."""
    ta, tb = name_tokens(a), name_tokens(b)
    if not ta or not tb:
        return "different"
    if sorted(ta) == sorted(tb):
        return "same"
    def covered(small, big):  # every token in small appears in big (exact or initial); each token of big is used at most once
        pool = list(big)
        rest = []
        for t in small:                      # exact matches first, so initials cannot steal them
            if t in pool:
                pool.remove(t)
            else:
                rest.append(t)
        for t in rest:
            for u in pool:
                if (len(t) == 1 and u.startswith(t)) or (len(u) == 1 and t.startswith(u)):
                    pool.remove(u); break
            else:
                return False
        return True
    if covered(ta, tb) or covered(tb, ta):
        return "same"
    # token-wise fuzzy
    sa, sb = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    scores = [max(jaro_winkler(x, y) for y in sb) for x in sa]
    avg = sum(scores) / len(scores)
    if avg >= 0.90 and min(scores) >= 0.80:
        return "variant"
    return "different"

# ---------- addresses ----------
_ABBR = {"street": "st", "avenue": "ave", "road": "rd", "drive": "dr", "boulevard": "blvd", "lane": "ln",
         "apartment": "apt", "unit": "apt", "suite": "ste", "calle": "st", "avenida": "ave", "texas": "tx"}
_DROP = {"austin", "tx", "usa", "us", "united", "states", "mexico"}

def norm_address(s: str) -> str:
    t = norm_text(s).replace("#", " apt ")
    out = []
    for w in t.split():
        w = _ABBR.get(w, w)
        if w in _DROP or re.fullmatch(r"\d{5}", w):
            continue
        out.append(w)
    return " ".join(out)

def address_same(a: str, b: str) -> bool:
    na, nb = norm_address(a), norm_address(b)
    return na == nb or jaro_winkler(na, nb) >= 0.95

# ---------- dates ----------
MONTHS = {}
for i, names in enumerate([
    ("january", "jan", "enero", "ene"), ("february", "feb", "febrero"), ("march", "mar", "marzo"),
    ("april", "apr", "abril", "abr"), ("may", "mayo"), ("june", "jun", "junio"), ("july", "jul", "julio"),
    ("august", "aug", "agosto", "ago"), ("september", "sep", "sept", "septiembre", "setiembre"),
    ("october", "oct", "octubre"), ("november", "nov", "noviembre"), ("december", "dec", "diciembre", "dic")], 1):
    for n in names:
        MONTHS[n] = i

class D:
    """A date with precision. alt = alternative (y,m,d) reading when dd/mm vs mm/dd is ambiguous."""
    def __init__(self, y=None, m=None, d=None, alt=None, raw=""):
        self.y, self.m, self.d, self.alt, self.raw = y, m, d, alt, raw
    @property
    def prec(self):
        return "day" if self.d else "month" if self.m else "year" if self.y else "none"
    def key(self):
        return (self.y or 0, self.m or 0, self.d or 0)
    def iso(self):
        if not self.y:
            return ""
        return f"{self.y:04d}" + (f"-{self.m:02d}" if self.m else "") + (f"-{self.d:02d}" if self.d else "")
    def lo(self):  # earliest day covered
        return (self.y, self.m or 1, self.d or 1)
    def hi(self):  # latest day covered
        m = self.m or 12
        d = self.d or _dim(self.y, m)
        return (self.y, m, d)
    def __repr__(self):
        return f"D({self.iso()}{' ~' + str(self.alt) if self.alt else ''})"

def _dim(y, m):
    return [31, 29 if (y % 4 == 0 and (y % 100 or y % 400 == 0)) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]

def _valid(y, m, d):
    return 1 <= m <= 12 and 1 <= d <= _dim(y, m)

def parse_date(s, lang="en"):
    """Parse a date as printed. Returns D or None. 'present'/'current' -> D(raw='present')."""
    if s is None:
        return None
    raw = str(s).strip()
    t = norm_text(raw)
    if not t:
        return None
    if re.search(r"\b(present|current|actualidad|actual|presente|today|now)\b", t):
        return D(raw="present")
    m = re.fullmatch(r"(\d{4}) (\d{1,2}) (\d{1,2})", re.sub(r"[/-]", " ", raw.strip()))
    if m:
        y, mo, d = map(int, m.groups())
        return D(y, mo, d, raw=raw) if _valid(y, mo, d) else None
    m = re.fullmatch(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", raw.strip())
    if m:
        a, b, y = map(int, m.groups())
        if a > 12 and _valid(y, b, a):
            return D(y, b, a, raw=raw)
        if b > 12 and _valid(y, a, b):
            return D(y, a, b, raw=raw)
        if not (_valid(y, a, b) or _valid(y, b, a)):
            return None
        mdy, dmy = (y, a, b), (y, b, a)
        if a == b:
            return D(*mdy, raw=raw)
        primary, alt = (dmy, mdy) if lang == "es" else (mdy, dmy)
        return D(*primary, alt=alt, raw=raw)
    m = re.fullmatch(r"(\d{1,2})[/.-](\d{4})", raw.strip())
    if m:
        mo, y = map(int, m.groups())
        return D(y, mo, raw=raw) if 1 <= mo <= 12 else None
    toks = [w for w in t.replace("/", " ").split() if w not in {"de", "del", "the", "of", "on", "th", "st", "nd", "rd"}]
    mon = next((MONTHS[w] for w in toks if w in MONTHS), None)
    nums = [int(w) for w in toks if w.isdigit()]
    if mon:
        yrs = [n for n in nums if n >= 1900]
        days = [n for n in nums if 1 <= n <= 31]
        if yrs:
            y = yrs[0]
            if days and _valid(y, mon, days[0]):
                return D(y, mon, days[0], raw=raw)
            return D(y, mon, raw=raw)
    if len(toks) == 1 and re.fullmatch(r"(19|20)\d\d", toks[0]):
        return D(int(toks[0]), raw=raw)
    return None

def compare_dates(a: D, b: D) -> str:
    """'same' | 'swap' (day/month inverted reading) | 'diff' | 'compatible' (one is less precise but consistent)"""
    if a.raw == "present" or b.raw == "present":
        return "same" if a.raw == b.raw else "diff"
    if a.y == b.y and (a.m is None or b.m is None or a.m == b.m) and (a.d is None or b.d is None or a.d == b.d):
        return "same" if a.prec == b.prec else "compatible"
    for x, y in ((a, b), (b, a)):
        if x.alt and y.prec == "day" and tuple(x.alt) == y.key():
            return "swap"
    if a.d and b.d and a.y == b.y and a.m == b.d and a.d == b.m and a.m != a.d:
        return "swap"
    return "diff"
