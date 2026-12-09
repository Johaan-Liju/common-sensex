"""Output guardrails: no promised returns, no direct trade instructions, no price targets. Plain regex, no LLM."""
import re

RULES = {
    "promised returns": [
        r"guarantee[ds]?", r"assured returns?", r"sure[- ]?shot", r"risk[- ]?free", r"(?:can'?t|cannot|can not) lose",
        r"will definitely", r"multi-?baggers?", r"double your money",
        r"will (?:give|deliver|return|yield|earn)\b[^.]{0,30}?\d+(?:\.\d+)?\s*%\s*returns?",
    ],
    "trade instruction": [
        r"buy now", r"sell now", r"you should (?:buy|sell)", r"invest all", r"borrow (?:money )?to invest",
    ],
    "price target": [r"target price"],
}
RULE_RE = [(kind, re.compile(r"\b(?:" + "|".join(p) + r")(?!\w)", re.I)) for kind, p in RULES.items()]


def check(text) -> list:
    """Issues found in text, e.g. ['promised returns ("risk-free")']."""
    return [f'{kind} ("{m.group(0)}")' for kind, r in RULE_RE for m in r.finditer(str(text or ""))]


def apply(result) -> dict:
    """Replace flagged summary / what_would_change_my_mind with code-built text; strike flagged arguments."""
    fc, log = result["forecast"], []
    p, b = fc["probability"] * 100, fc["base_rate"] * 100
    safe = {
        "summary": (f"In the past, this stock beat the Nifty 50 over a four-week period in about {b:.0f}% of cases. "
                    f"Our estimate for the next four weeks is {p:.0f}%, with {fc.get('confidence') or 'low'} confidence. "
                    "This is an estimate, not a promise. Education, not investment advice."),
        "what_would_change_my_mind": "New confirmed news about the company, or a clear change in how the stock moves compared with the Nifty 50.",
    }
    for field, text in safe.items():
        issues = check(fc.get(field))
        if issues:
            fc[field] = text
            log += [{"field": field, "issue": i, "action": "replaced with a safe sentence"} for i in issues]
    for a in result["arguments"]:
        issues = check(a["claim"])
        if issues:
            a["verified"], a["reason"] = False, f"guardrail: {issues[0]}"
            log += [{"field": a["id"], "issue": i, "action": "struck"} for i in issues]
    result["guardrails"] = log
    return result
