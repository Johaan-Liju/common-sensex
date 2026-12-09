"""Deterministic claim checks (no LLM): quotes must appear in their source, numbers must come from cited facts."""
import html
from decimal import ROUND_HALF_UP, Decimal
import re
import unicodedata

MIN_QUOTE = 12
_TRANS = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"',
                        "–": "-", "—": "-", "−": "-"})


def _norm(s):
    s = unicodedata.normalize("NFKC", html.unescape(s or "")).lower().translate(_TRANS)
    return re.sub(r"\s+", " ", s).strip()


def check_quote(quote, source_text) -> bool:
    """True if quote is in source_text after normalization; "..." splits it into parts that must appear in order."""
    q = _norm(quote)  # NFKC turns the ellipsis character into "..."
    parts = [p.strip() for p in q.split("...") if p.strip()]
    if sum(len(p) for p in parts) < MIN_QUOTE or any(len(p) < 4 for p in parts):
        return False
    src, pos = _norm(source_text), 0
    for p in parts:
        i = src.find(p, pos)
        if i < 0:
            return False
        pos = i + len(p)
    return True


def numbers_in(text) -> set:
    """Significant numbers as strings: commas dropped, trailing .0 dropped, lone single digits skipped.
    "50 bps" and "50 basis points" both give "50"."""
    out = set()
    for m in re.findall(r"\d+(?:\.\d+)?", _norm(text).replace(",", "")):
        if "." in m:
            m = m.rstrip("0").rstrip(".")
        if len(m) > 1 or m == "":
            out.add(m)
    return out


def _decimals(n):
    return len(n.split(".")[1]) if "." in n else 0


def _covered(c, sources):
    """c equals a source number, or is that number rounded to fewer decimals (53 for 52.9, never 53 for 52.4)."""
    d = _decimals(c)
    return any(c == s or (d < _decimals(s) and Decimal(s).quantize(Decimal(1).scaleb(-d), ROUND_HALF_UP) == Decimal(c))
               for s in sources)


def check_argument(arg, facts_by_id) -> tuple:
    """(verified, reason). Every cited fact must exist and be verified; every number in the claim must be in them."""
    ids = arg.get("fact_ids") or []
    if not isinstance(ids, list) or not ids:
        return False, "no cited facts"
    cited = [facts_by_id.get(i) for i in ids]
    if any(f is None or not f.get("verified") for f in cited):
        return False, "cited fact not found or unverified"
    src = " ".join(f"{f.get('quote') or ''} {f.get('fact') or ''}" for f in cited)
    src_nums = numbers_in(src)
    if not all(_covered(c, src_nums) for c in numbers_in(arg.get("claim") or "")):
        return False, "number not found in cited sources"
    return True, ""
