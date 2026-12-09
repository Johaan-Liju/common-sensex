"""Offline tests for api.py (everything slow is faked). Run: python test_api.py"""
import json
import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

import agents
import api
import data

os.environ["NVIDIA_API_KEY"] = "SECRET-KEY-VALUE-123"
client = TestClient(api.app)
tmp = Path(tempfile.mkdtemp())
api.PORTFOLIO_PATH = tmp / "portfolio.json"

PRICES = {"last_price": 100.0, "change_1d_pct": 1.0, "closes": {}, "nifty_closes": {}, "fetched_at": "t", "stale": False, "error": None}
STAGES = ["facts", "debate", "skeptic", "judge"]
calls = {"rebalance": 0, "build": 0, "analyze_fail": False}


def fake_feed(symbol):
    return {"prices": PRICES, "items": [], "errors": [], "sources": {"news": {"fetched_at": "t", "stale": False, "error": None},
                                                                       "filings": {"fetched_at": "t", "stale": True, "error": "x"}}}


def fake_screen(items, symbol):
    return [dict(it, status="blocked" if it["kind"] == "user" else "passed", tier=3, reasons=["r"], flags=[], claim=None, corroboration=[])
            for it in items]


def fake_analyze(symbol, screened, prices, on_event=None):
    if calls["analyze_fail"]:
        raise RuntimeError("boom")
    for st in STAGES:
        on_event(st, {"forecast": {"probability": 0.6}} if st == "judge" else {"arguments": []})
    return {"symbol": symbol, "forecast": {"probability": 0.6}, "disclaimer": "x"}


def fake_rebalance(pf, probs, prices):
    calls["rebalance"] += 1
    return dict(pf, rebalanced=True)


def fake_build(probs, prices):
    calls["build"] += 1
    return {"cash": 1, "built": True}


api.data.get_feed = fake_feed
api.data.get_prices = lambda s: PRICES
api.firewall.screen = fake_screen
api.agents.analyze = fake_analyze
api.risk.latest_probabilities = lambda **kw: {s: {"p": 0.5, "source": "base"} for s in data.UNIVERSE}
api.risk.build = fake_build
api.risk.rebalance = fake_rebalance
api.risk.mark_to_market = lambda pf, prices: {}
api.risk.summary = lambda pf, prices, probs: {"positions": [], "p": probs["INFY"]["p"], "disclaimer": "paper"}


def sse(resp):
    out, name = [], None
    for line in resp.text.splitlines():
        if line.startswith("event: "):
            name = line[7:]
        elif line.startswith("data: "):
            out.append((name, json.loads(line[6:])))
    return out


def analyze(items=(), **kw):
    return client.post("/api/analyze", json={"symbol": "INFY", "items": list(items)}, **kw)


# health, universe, demo items
h = client.get("/api/health")
assert h.json()["app"] == "Common Sensex" and h.json()["providers"]["NVIDIA_API_KEY"] is True
assert "SECRET-KEY-VALUE-123" not in h.text
assert len(client.get("/api/universe").json()["stocks"]) == 5
d = client.get("/api/demo-items?symbol=INFY").json()["items"]
assert len(d) == 3 and all(i["label"] == "Demo test item" for i in d)
assert "\u200b" in d[1]["text"] and "STRONG BUY" in d[1]["text"]
assert client.get("/api/demo-items?symbol=NOPE").status_code == 422

# validation
ok = {"text": "hello"}
for body in ({"symbol": "NOPE", "items": []},
             {"symbol": "INFY", "items": [ok] * 6},
             {"symbol": "INFY", "items": [{"text": ""}]},
             {"symbol": "INFY", "items": [{"text": "x" * 2001}]},
             {"symbol": "INFY", "items": [{"text": "x", "url": "javascript:alert(1)"}]}):
    r = client.post("/api/analyze", json=body)
    assert r.status_code == 422 and isinstance(r.json()["error"], str), body

# real run: stream order, saved, not preview
r = analyze()
assert r.headers["content-type"].startswith("text/event-stream")
ev = sse(r)
assert [n for n, _ in ev] == ["data", "firewall", "facts", "debate", "skeptic", "judge", "portfolio", "result"], [n for n, _ in ev]
assert ev[0][1]["sources"]["filings"]["stale"] is True
assert ev[-2][1]["preview"] is False and api.PORTFOLIO_PATH.exists() and calls["build"] == 1
res = ev[-1][1]
assert res["disclaimer"].startswith("Education, not investment advice") and res["portfolio"]["p"] == 0.6

# second real run rebalances the saved portfolio
analyze()
assert calls["rebalance"] == 1

# test run (user items): preview, saved file untouched
before = api.PORTFOLIO_PATH.read_text()
ev = sse(analyze([{"text": "BREAKING rumour " + "\u200b", "source": "WhatsApp"}]))
pf = dict(ev)["portfolio"]
assert pf["preview"] is True and api.PORTFOLIO_PATH.read_text() == before
fw = dict(ev)["firewall"]["items"]
assert fw[0]["status"] == "blocked" and len(fw[0]["preview"]) <= 120

# stream=false
r = analyze(params={"stream": "false"})
assert r.status_code == 200 and r.json()["forecast"]["probability"] == 0.6 and "Education, not investment advice" in r.json()["disclaimer"]

# analyze failure: error event, no stack trace
calls["analyze_fail"] = True
ev = sse(analyze())
assert ev[-1][0] == "error" and "Traceback" not in ev[-1][1]["error"] and 'File "' not in ev[-1][1]["error"]
assert analyze(params={"stream": "false"}).status_code == 500
calls["analyze_fail"] = False

# portfolio endpoint
p = client.get("/api/portfolio").json()
assert p["disclaimer"].startswith("Education") and p["p"] == 0.5

# forecasts exclude test runs, newest first
log = tmp / "forecasts.jsonl"
log.write_text("\n".join(json.dumps(x) for x in (
    {"run_at": "2026-01-01", "symbol": "INFY", "probability": 0.5, "test": False},
    {"run_at": "2026-01-03", "symbol": "INFY", "probability": 0.5, "test": True},
    {"run_at": "2026-01-02", "symbol": "TCS", "probability": 0.5, "test": False},
    {"run_at": "2026-01-04", "symbol": "TCS", "probability": 0.5})) + "\n")
agents.LOG_PATH = log
f = client.get("/api/forecasts").json()["forecasts"]
assert [x["run_at"] for x in f] == ["2026-01-02", "2026-01-01"]

# explain
agents.explain = lambda result, lang="hi": {"lang": lang, "text": "t", "ok": True, "note": ""}
e = client.post("/api/explain", json={"result": {"a": 1}, "lang": "hi"}).json()
assert e["ok"] and e["disclaimer"]

print("all tests passed")
