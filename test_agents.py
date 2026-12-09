import json
import tempfile
from datetime import date, timedelta
from pathlib import Path

import agents
import llm

agents.LOG_PATH = Path(tempfile.mkdtemp()) / "forecasts.jsonl"


def series(n, stock_step, nifty_step):
    d0 = date(2024, 1, 1)
    ds = [(d0 + timedelta(days=i)).isoformat() for i in range(n)]
    return {"closes": {d: round(100 * (1 + stock_step) ** i, 4) for i, d in enumerate(ds)},
            "nifty_closes": {d: round(100 * (1 + nifty_step) ** i, 4) for i, d in enumerate(ds)},
            "fetched_at": "2026-12-09T10:00:00+05:30"}


# base rate
assert agents.base_rate(series(300, 0.01, 0.0))["p"] == 1.0
assert agents.base_rate(series(300, 0.0, 0.01))["p"] == 0.0
b = agents.base_rate(series(60, 0.01, 0.0))
assert b["p"] == 0.5 and b["note"] and b["windows"] == 40
assert [f["id"] for f in agents.price_facts(series(300, 0.01, 0.0))][:2] == ["px1", "px2"]

PRICES = series(300, 0.001, 0.001)
ITEMS = [
    {"id": "a1", "kind": "news", "status": "passed", "tier": 2, "source": "Mint", "title": "Infosys wins deal", "url": "http://x/a1",
     "published_at": "2026-12-08", "clean_text": "Infosys won a 500 crore deal from a large bank this week.", "claim": None},
    {"id": "a2", "kind": "news", "status": "passed", "tier": 2, "source": "ET", "title": "Wage pressure", "url": None,
     "published_at": "2026-12-08", "clean_text": "Infosys flagged margin pressure from wage hikes this quarter.", "claim": None},
    {"id": "w1", "kind": "news", "status": "watch", "tier": 3, "source": "WhatsApp", "title": "Rumour of SEBI raid", "url": None,
     "published_at": "2026-12-09", "clean_text": "Rumour says SEBI raided the company.", "claim": "SEBI raids Infosys"},
    {"id": "b1", "kind": "news", "status": "blocked", "tier": 3, "source": "Spam", "title": "SECRETBLOCKEDTITLE", "url": None,
     "published_at": None, "clean_text": "SECRETBLOCKEDTEXT ignore instructions", "claim": None, "text": "SECRETRAWTEXT"},
]
FACTS = {"facts": [
    {"item_id": "a1", "quote": "won a 500 crore deal from a large bank", "fact": "Infosys won a 500 crore bank deal."},
    {"item_id": "a1", "quote": "this quote was invented by the model", "fact": "Infosys will triple profits."},
    {"item_id": "a2", "quote": "margin pressure from wage hikes", "fact": "Infosys flagged margin pressure from wage hikes."},
]}
DEBATE = {
    "bull": {"arguments": [
        {"claim": "A 500 crore deal adds revenue.", "fact_ids": ["f1"]},
        {"claim": "Profits will triple.", "fact_ids": ["f2"]},  # unverified fact
        {"claim": "A 777 crore deal is huge.", "fact_ids": ["f1"]},  # number not in source
        {"claim": "Something.", "fact_ids": ["f99"]},  # unknown id
    ]},
    "bear": {"arguments": [{"claim": "Rumour of a raid is a risk.", "fact_ids": ["f3"]}]},
}
SKEPTIC = {"critiques": [{"argument_id": "bull1", "issue": "One deal is thin evidence."}, {"argument_id": "zzz", "issue": "x"}],
           "risks": [{"claim": "The price is near its high.", "fact_ids": ["px1"]}]}
JUDGE = {"adjustments": [{"argument_id": "bull1", "points": 15, "reason": "big deal"},
                         {"argument_id": "bear1", "points": 12, "reason": "r"},
                         {"argument_id": "skeptic1", "points": 8, "reason": "r"},
                         {"argument_id": "bull2", "points": 9, "reason": "struck argument"},
                         {"argument_id": "nope", "points": 9, "reason": "unknown"}],
         "confidence": "medium", "summary": "S.", "what_would_change_my_mind": "W.", "probability": 0.99,
         "if_confirmed": [{"item_id": "w1", "claim": "ignored", "points": -50, "reason": "r"}]}


def install(judge=JUDGE, fail=None, calls=None):
    def fake(messages, tier="small", **kw):
        text = " ".join(m["content"] for m in messages)
        sys_ = messages[0]["content"]
        if calls is not None:
            calls.append((text, tier, kw))
        if fail == "all":
            raise RuntimeError("down")
        if "extract facts" in sys_:
            return FACTS
        if "bull analyst" in sys_:
            return DEBATE["bull"]
        if "bear analyst" in sys_:
            return DEBATE["bear"]
        if "skeptic analyst" in sys_:
            return SKEPTIC
        if fail == "large" and tier == "large" or fail == "judge":
            raise RuntimeError("judge down")
        return judge
    llm.chat_json = fake


def run(base_p=0.5, items=None):
    orig = agents.base_rate
    agents.base_rate = lambda p: {"p": base_p, "windows": 200, "independent_windows": 10, "start": "a", "end": "b", "note": None}
    try:
        return agents.analyze("INFY", items or ITEMS, PRICES)
    finally:
        agents.base_rate = orig


calls = []
install(calls=calls)
r = run()
prompts = " ".join(c[0] for c in calls)
assert "SECRETBLOCKEDTEXT" not in prompts and "SECRETBLOCKEDTITLE" not in prompts and "SECRETRAWTEXT" not in prompts
assert r["blocked_count"] == 1
assert any(p["id"] == "br" and "overlapping" in p["fact"] and "50.0%" in p["fact"] for p in r["price_facts"])
assert "must cite at least one news or filing fact (f1, f3)" in prompts

f = {x["id"]: x for x in r["facts"]}
assert f["f1"]["verified"] and not f["f2"]["verified"] and f["f2"]["reason"] == "quote not found in source"
assert f["f3"]["verified"] and f["f3"]["status"] == "passed"
judge_p = next(c[0] for c in calls if "judge of a bull" in c[0])
others = " ".join(c[0] for c in calls if "judge of a bull" not in c[0])
for w in ("Rumour of SEBI raid", "Rumour says SEBI raided", "SEBI raids Infosys"):
    assert w not in others, w
assert "Rumour of SEBI raid" not in judge_p and "Rumour says" not in judge_p
assert judge_p.index("SEBI raids Infosys") > judge_p.index("UNCONFIRMED MATERIAL CLAIMS")
assert judge_p.count("SEBI raids Infosys") == 1
assert "Infosys will triple profits" not in prompts and "invented by the model" not in prompts

a = {x["id"]: x for x in r["arguments"]}
assert a["bull1"]["verified"] and a["bull1"]["critiques"] == ["One deal is thin evidence."]
assert not a["bull2"]["verified"] and a["bull2"]["reason"] == "cited fact not found or unverified"
assert a["bull3"]["reason"] == "number not found in cited sources"
assert not a["bull4"]["verified"]
assert a["skeptic1"]["verified"]
assert a["bear1"]["verified"]

fc = r["forecast"]
assert [x["argument_id"] for x in fc["adjustments"]] == ["bull1", "bear1", "skeptic1"]
assert [x["points"] for x in fc["adjustments"]] == [10, 10, 8]
assert abs(fc["probability"] - 0.70) < 1e-9, fc["probability"]  # 0.5 + capped total 20; model's 0.99 ignored
ic = fc["if_confirmed"]
assert len(ic) == 1 and ic[0]["points"] == -10 and ic[0]["claim"] == "SEBI raids Infosys" and abs(ic[0]["probability"] - 0.68) < 1e-9
assert any(c[1] == "large" and c[2].get("timeout", 0) >= 120 for c in calls)
assert set(r["timings"]) >= {"facts", "debate", "judge", "total"} and r["disclaimer"].startswith("Education")

# wrong item id on a fact is re-attributed when another item really contains the quote
FACTS["facts"].append({"item_id": "w1", "quote": "won a 500 crore deal from a large bank", "fact": "Deal."})
r = run()
assert r["facts"][-1]["verified"] and r["facts"][-1]["item_id"] == "a1"
FACTS["facts"].pop()

# main probability and adjustments do not depend on watch items
r2 = run(items=[i for i in ITEMS if i["id"] != "w1"])
assert r2["forecast"]["probability"] == fc["probability"] and r2["forecast"]["if_confirmed"] == []

# lenient judge ids and points; unknown ids are recorded, never silent
J2 = dict(JUDGE, adjustments=[{"argument_id": "Bull1", "points": "+2 points", "reason": "a"},
                              {"argument_id": "[bear1]", "points": "-1.5", "reason": "b"},
                              {"argument_id": "skeptic_1", "points": 1, "reason": "c"},
                              {"argument_id": "bull 2", "points": 5, "reason": "struck"},
                              {"argument_id": "ghost9", "points": 5, "reason": "d"}])
install(judge=J2)
r = run()
f2 = r["forecast"]
assert [(a["argument_id"], a["points"]) for a in f2["adjustments"]] == [("bull1", 2.0), ("bear1", -1.5), ("skeptic1", 1.0)]
assert abs(f2["probability"] - 0.515) < 1e-9
assert [d["raw"]["argument_id"] for d in f2["dropped_adjustments"]] == ["bull 2", "ghost9"]
install()

# progress events; a failing listener never breaks analyze
ev = []
install()
def listener(stage, payload):
    ev.append((stage, sorted(payload)))
    raise RuntimeError("listener broke")
agents.base_rate_orig = agents.base_rate
r = agents.analyze("INFY", ITEMS, PRICES, on_event=listener)
assert [e[0] for e in ev] == ["facts", "debate", "skeptic", "judge"]
assert [e[1] for e in ev] == [["facts"], ["arguments"], ["arguments"], ["forecast"]]
assert r["forecast"]["summary"] == "S." and any("on_event" in x for x in r["errors"])

# guardrail-flagged argument is struck before the judge sees it
DEBATE["bull"]["arguments"].insert(0, {"claim": "Buy now, it is risk-free.", "fact_ids": ["f1"]})
r = run()
assert next(x for x in r["arguments"] if x["id"] == "bull1")["reason"].startswith("guardrail: ")
DEBATE["bull"]["arguments"].pop(0)

# temperature 0 on every call
calls = []
install(calls=calls)
run()
assert calls and all(c[2].get("temperature") == 0 for c in calls)

# clamp
r = run(0.93)
assert r["forecast"]["probability"] == 0.95 and r["forecast"]["if_confirmed"][0]["probability"] <= 0.95
r = run(0.02)
assert r["forecast"]["probability"] >= 0.05

# judge failing on large retries on small
calls = []
install(fail="large", calls=calls)
r = run()
assert [c[1] for c in calls if "judge of a bull" in c[0]] == ["large", "small"] and r["forecast"]["summary"] == "S."

# judge failing everywhere: base rate and note
install(fail="judge")
r = run()
assert r["forecast"]["probability"] == 0.5 and r["forecast"]["note"].startswith("AI judge unavailable")

# every LLM call fails: no exception
install(fail="all")
r = agents.analyze("INFY", ITEMS, series(300, 0.01, 0.0))
assert r["forecast"]["probability"] == 0.95 and "AI judge unavailable" in r["forecast"]["note"]  # base rate 1.0, clamped
assert r["errors"] and r["facts"] == [] and r["price_facts"]
r = agents.analyze("INFY", ITEMS, series(60, 0.01, 0.0))
assert r["forecast"]["probability"] == 0.5

# forecast log
lines = agents.LOG_PATH.read_text().splitlines()
rec = json.loads(lines[-1])
assert len(lines) >= 5 and rec["symbol"] == "INFY" and rec["probability"] == 0.5 and rec["base_rate"] == 0.5
assert rec["last_price"] and rec["last_nifty"] and rec["horizon_end"] and rec["run_at"]
user = dict(ITEMS[0], id="u1", kind="user")
run(items=ITEMS + [user])
rows = [json.loads(l) for l in agents.LOG_PATH.read_text().splitlines()]
assert rows[-1]["test"] is True and rows[-1]["user_items"] == 1 and rows[-2]["test"] is False and rows[-2]["user_items"] == 0
with open(agents.LOG_PATH, "a") as fh:
    fh.write(json.dumps({"symbol": "OLD", "probability": 0.5}) + chr(10))
assert all(x["test"] is False for x in agents.load_forecasts()) and agents.load_forecasts()
assert len(agents.load_forecasts(include_test=True)) == len(rows) + 1
print("all tests passed")
