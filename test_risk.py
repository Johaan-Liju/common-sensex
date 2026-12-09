"""Offline tests for risk.py with synthetic prices. Run: python test_risk.py"""
import copy
import json
import tempfile
from datetime import date, timedelta
from pathlib import Path

import numpy as np

import agents
import data
import risk

N = 300
DATES = [(date(2025, 1, 1) + timedelta(days=i)).isoformat() for i in range(N)]
SYMS = list(data.UNIVERSE)


def walk(seed, daily_vol, drift=0.0003, n=N):
    r = np.random.default_rng(seed).normal(drift, daily_vol, n - 1)
    return np.concatenate([[100.0], 100 * np.exp(np.cumsum(r))])


def prices_from(nifty, stocks):
    nc = dict(zip(DATES, map(float, nifty)))
    return {s: {"last_price": float(c[-1]), "closes": dict(zip(DATES, map(float, c))), "nifty_closes": nc,
                "fetched_at": "t", "stale": False, "error": None} for s, c in stocks.items()}


def market(vol=0.008):  # ~13% annual vol, all five stocks
    return prices_from(walk(0, 0.007), {s: walk(i + 1, vol) for i, s in enumerate(SYMS)})


def shock(prices, f):
    """Multiply the latest close of every stock and the Nifty by f."""
    p = copy.deepcopy(prices)
    last = max(next(iter(p.values()))["nifty_closes"])
    next(iter(p.values()))["nifty_closes"][last] *= f  # the Nifty dict is shared by all symbols
    for x in p.values():
        x["closes"][last] *= f
        x["last_price"] = x["closes"][last]
    return p


def weights(pf, prices):
    h, v = risk._holdings(pf, prices), risk._value(pf, prices)
    return {s: x / v for s, x in h.items()}, pf["cash"] / v


# 1. caps and cash floor
px = market()
w, _, bound = risk._targets({s: 0.9 for s in SYMS}, px)
assert all(w[s] <= 0.2 + 1e-9 for s in SYMS) and bound["stock_cap"]
w, _, _ = risk._targets({"TCS": 0.6, "INFY": 0.6}, px)  # raw 40% each -> capped 20% -> IT 40% -> cut to 30%
assert abs(w["TCS"] + w["INFY"] - 0.30) < 1e-9 and abs(w["TCS"] - 0.15) < 1e-9
pf = risk.build({s: 0.9 for s in SYMS}, px)
ww, cash = weights(pf, px)
assert cash >= 0.05 - 1e-9, cash
assert max(x for s, x in ww.items() if s != "NIFTY50") <= 0.2 + 1e-9
sec = {}
for s, x in ww.items():
    if s != "NIFTY50":
        sec[data.UNIVERSE[s]["sector"]] = sec.get(data.UNIVERSE[s]["sector"], 0) + x
assert max(sec.values()) <= 0.30 + 1e-9

# 2. p below 0.52 -> no stock
w, _, _ = risk._targets({s: 0.519 for s in SYMS}, px)
assert all(w[s] == 0 for s in SYMS) and abs(w["NIFTY50"] - 0.95) < 1e-9

# 3. volatility scaling: 50% annual vol halves the weight (p 0.55 -> 20% -> 10%)
d = 0.5 / np.sqrt(252) * np.sqrt(59 / 60)  # alternating +/-d gives sample stdev 0.5/sqrt(252) over 60 returns
c = 100 * np.exp(np.concatenate([[0], np.cumsum([d, -d] * 30)] ))
hv = dict(px)
hv["RELIANCE"] = prices_from(walk(0, 0.007), {"RELIANCE": np.concatenate([walk(9, 0.008)[:N - 61], c])})["RELIANCE"]
assert abs(risk._vol(hv["RELIANCE"]) - 0.5) < 1e-6
w, _, _ = risk._targets({"RELIANCE": 0.55}, hv)
assert abs(w["RELIANCE"] - 0.10) < 1e-6, w["RELIANCE"]

# 4. costs deducted
pf = risk.build({"TCS": 0.55, "HDFCBANK": 0.55}, px)
v0 = risk._value(pf, px)
assert abs(v0 - (1_000_000 - pf["costs_paid"])) < 1e-6
invested = v0 - pf["cash"]
assert abs(pf["costs_paid"] - 0.001 * invested) < 2, (pf["costs_paid"], invested)

# 5. mark to market and peak
up = shock(px, 1.05)
m = risk.mark_to_market(pf, up)
assert m["rule_fired"] is None and pf["peak_value"] == m["value"] and m["drawdown"] == 0
m = risk.mark_to_market(pf, px)
assert abs(m["peak"] - risk._value(pf, up)) < 1e-6 and 0 < m["drawdown"] < 0.08 and m["rule_fired"] is None

# 6. 8% drawdown halves everything into cash; 12% moves all to cash
pf = risk.build({"TCS": 0.55, "HDFCBANK": 0.55}, px)
before = {p["symbol"]: p["units"] for p in pf["positions"]}
m = risk.mark_to_market(pf, shock(px, 0.91))  # ~0.95 invested x 9% ~ 8.6% down
assert m["rule_fired"].startswith("8%"), m
after = {p["symbol"]: p["units"] for p in pf["positions"]}
assert all(abs(after[s] - before[s] / 2) < 1e-9 for s in before)
assert risk.mark_to_market(pf, shock(px, 0.91))["rule_fired"] is None  # does not fire twice
pf = risk.build({"TCS": 0.55, "HDFCBANK": 0.55}, px)
m = risk.mark_to_market(pf, shock(px, 0.87))
assert m["rule_fired"].startswith("12%") and pf["positions"] == [] and pf["cash"] > 0.85 * 1_000_000

# 7. beta stress: beta 2 stock loses 20% in a 10% market fall
n = walk(3, 0.01)
two = 100 * np.exp(2 * np.log(n / n[0]))
bp = prices_from(n, {"TCS": two})
bpf = {"cash": 0.0, "peak_value": 1000.0, "positions": [{"symbol": "TCS", "units": 10, "entry_price": 100, "entry_time": "t"}]}
assert abs(risk._beta("TCS", bp) - 2) < 1e-6
t = {x["name"]: x for x in risk.stress_test(bpf, bp)}
assert abs(t["Market falls 10%"]["loss_pct"] - 20) < 1e-6 and t["Market falls 10%"]["kind"] == "hypothetical"
assert abs(t["Market falls 5%"]["loss_pct"] - 10) < 1e-6 and t["Market falls 5%"]["breaches_8pct_rule"]
assert t["Market falls 10%"]["breaches_12pct_rule"]
assert abs(t["IT sector falls 15%"]["loss_pct"] - 15) < 1e-6 and t["Energy sector falls 10%"]["loss_pct"] == 0

# 8. worst 4 weeks uses the real minimum
c = walk(5, 0.02)
worst = min(c[i + 20] / c[i] - 1 for i in range(N - 20))
wp = prices_from(walk(6, 0.01), {"TCS": c})
t = {x["name"]: x for x in risk.stress_test(bpf | {"positions": [{"symbol": "TCS", "units": 10, "entry_price": 1, "entry_time": "t"}]}, wp)}
cur = 10 * c[-1]
assert abs(t["Worst real 4 weeks"]["loss_rs"] - (-worst * cur)) < 1e-6 and t["Worst real 4 weeks"]["kind"] == "historical"

# 9. VaR equals the 5th percentile of overlapping 20-day returns
nf = walk(7, 0.01)
vp = prices_from(nf, {"TCS": walk(8, 0.01)})
vpf = {"cash": 0.0, "peak_value": 1.0, "positions": [{"symbol": "NIFTY50", "units": 5, "entry_price": 1, "entry_time": "t"}]}
r = risk.var_95(vpf, vp)
exp = -np.percentile(nf[20:] / nf[:-20] - 1, 5) * 100
assert abs(r["pct"] - max(exp, 0)) < 1e-9 and "19 of every 20" in r["sentence"] and "overlap" in r["note"]

# 10. fallback to base rate when the log is empty / has only test runs; real forecasts win
real = {s: {"last_price": 1, "closes": {}, "nifty_closes": {}} for s in SYMS} | market()
orig = data.get_prices
data.get_prices = lambda s: real[s]
try:
    tmp = Path(tempfile.mkdtemp())
    out = risk.latest_probabilities(path=tmp / "none.jsonl")
    assert all(x["source"] == "historical base rate" for x in out.values())
    assert abs(out["TCS"]["p"] - agents.base_rate(real["TCS"])["p"]) < 1e-12
    log = tmp / "f.jsonl"
    log.write_text("\n".join(json.dumps(x) for x in [
        {"run_at": "a", "symbol": "TCS", "probability": 0.7},                  # no test field -> test run
        {"run_at": "b", "symbol": "TCS", "probability": 0.6, "test": False},
        {"run_at": "c", "symbol": "TCS", "probability": 0.1, "test": True}]) + "\nnot json\n")
    out = risk.latest_probabilities(path=log)
    assert out["TCS"] == {"p": 0.6, "source": "forecast at b"} and out["INFY"]["source"] == "historical base rate"
    assert risk.latest_probabilities(include_test=True, path=log)["TCS"]["p"] == 0.1
finally:
    data.get_prices = orig

# summary and persistence
pf = risk.build({"TCS": 0.62, "INFY": 0.6, "ITC": 0.4}, px)
sm = risk.summary(pf, px, {"TCS": {"p": 0.62, "source": "x"}, "INFY": 0.6, "ITC": 0.4})
assert abs(sum(r["weight"] for r in sm["positions"]) + sm["cash_weight"] - 1) < 1e-9
assert sm["disclaimer"].startswith("Paper portfolio for education only") and len(sm["stress_tests"]) == 8
p = Path(tempfile.mkdtemp()) / "p.json"
risk.save(pf, p)
assert risk.load(p) == pf

print("all tests passed")
