"""Step 5: paper portfolio sized from the desk's forecasts, hard limits, drawdown rule, stress tests. No LLM calls."""
import json
import math
import sys
from pathlib import Path

import numpy as np

import agents
import data

PORTFOLIO_PATH = Path(__file__).parent / "data" / "portfolio.json"
CAPITAL = 1_000_000
MIN_P, TARGET_VOL = 0.52, 0.25
STOCK_CAP, SECTOR_CAP, CASH_FLOOR = 0.20, 0.30, 0.05
COST = 0.001
DD_HALF, DD_ALL = 0.08, 0.12
H = agents.HORIZON  # 20 trading days = 4 weeks
INDEX = "NIFTY50"
# Our universe calls the banking sector "Financials"; the Banking shock is applied to it.
SECTOR_SHOCKS = {"IT": -0.15, "Financials": -0.12, "Energy": -0.10, "FMCG": -0.08}
SHOCK_LABEL = {"Financials": "Banking"}
DISCLAIMER = ("Paper portfolio for education only. Not investment advice. No real money is invested. "
              "Past performance does not predict future returns.")


# ---------- helpers ----------
def _nifty(prices_by_symbol):
    for p in prices_by_symbol.values():
        if p.get("nifty_closes"):
            return p["nifty_closes"]
    raise ValueError("no Nifty closes in the price data")


def _price(sym, prices_by_symbol):
    if sym == INDEX:
        n = _nifty(prices_by_symbol)
        return n[max(n)]
    p = (prices_by_symbol.get(sym) or {}).get("last_price")
    if not p:
        raise ValueError(f"no price for {sym}")
    return p


def _series(sym, prices_by_symbol):
    return _nifty(prices_by_symbol) if sym == INDEX else prices_by_symbol[sym]["closes"]


def _p(x):
    return x["p"] if isinstance(x, dict) else x


def _vol(prices, days=60):
    """Annualized volatility of the last `days` daily log returns (None if too little history)."""
    c = [v for _, v in sorted((prices.get("closes") or {}).items())][-(days + 1):]
    if len(c) < 3:
        return None
    return float(np.std(np.diff(np.log(c)), ddof=1) * math.sqrt(252))


def _holdings(pf, prices):
    return {p["symbol"]: p["units"] * _price(p["symbol"], prices) for p in pf["positions"]}


def _value(pf, prices):
    return pf["cash"] + sum(_holdings(pf, prices).values())


# ---------- forecasts ----------
def latest_probabilities(include_test=False, path=None, prices_by_symbol=None):
    """{symbol: {"p", "source"}}: latest logged forecast, else the historical base rate (no LLM)."""
    path = Path(path or agents.LOG_PATH)
    latest = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            is_test = r.get("test", True)  # no "test" field counts as a test run
            if r.get("symbol") in data.UNIVERSE and isinstance(r.get("probability"), (int, float)) \
                    and (include_test or not is_test):
                latest[r["symbol"]] = r
    out = {}
    for sym in data.UNIVERSE:
        if sym in latest:
            out[sym] = {"p": latest[sym]["probability"], "source": f"forecast at {latest[sym].get('run_at')}"}
        else:
            px = (prices_by_symbol or {}).get(sym) or data.get_prices(sym)
            out[sym] = {"p": agents.base_rate(px)["p"], "source": "historical base rate"}
    return out


# ---------- sizing ----------
def _targets(probs, prices):
    """Target weights after all hard limits, plus per-symbol notes and which limits bound."""
    w, notes, bound = {}, {s: [] for s in data.UNIVERSE}, {"vol": False, "stock_cap": False, "sector_cap": False, "cash_floor": False}
    for s in data.UNIVERSE:
        p = _p(probs.get(s)) if probs.get(s) is not None else None
        if p is None or p < MIN_P:
            w[s] = 0.0
            continue
        x = 4 * (p - 0.5)
        v = _vol(prices[s])
        if v and v > TARGET_VOL:
            x *= TARGET_VOL / v
            bound["vol"] = True
            notes[s].append(f"sized down for high volatility ({v:.0%} a year vs the {TARGET_VOL:.0%} target)")
        if x > STOCK_CAP:
            x = STOCK_CAP
            bound["stock_cap"] = True
            notes[s].append(f"held at the {STOCK_CAP:.0%} one-stock limit")
        w[s] = x
    for sec in {u["sector"] for u in data.UNIVERSE.values()}:
        members = [s for s in w if data.UNIVERSE[s]["sector"] == sec]
        tot = sum(w[s] for s in members)
        if tot > SECTOR_CAP:
            bound["sector_cap"] = True
            for s in members:
                w[s] *= SECTOR_CAP / tot
                if w[s]:
                    notes[s].append(f"trimmed so {sec} stays within the {SECTOR_CAP:.0%} sector limit")
    tot = sum(w.values())
    if tot > 1 - CASH_FLOOR:
        bound["cash_floor"] = True
        for s in w:
            w[s] *= (1 - CASH_FLOOR) / tot
            if w[s]:
                notes[s].append(f"trimmed to keep {CASH_FLOOR:.0%} in cash")
        tot = 1 - CASH_FLOOR
    w[INDEX] = 1 - CASH_FLOOR - tot
    return w, notes, bound


def _trade(pf, targets, prices, now):
    """Move holdings to target values (dict symbol -> rupees), paying COST on every trade out of cash."""
    cur = _holdings(pf, prices)
    v = _value(pf, prices)
    # Costs shrink the pot we can allocate, so iterate (converges in a few steps).
    pot = v
    for _ in range(6):
        tv = {s: x * pot for s, x in targets.items()}
        pot = v - COST * sum(abs(tv.get(s, 0) - cur.get(s, 0)) for s in set(tv) | set(cur))
    tv = {s: x * pot for s, x in targets.items()}
    cost = v - pot
    old = {p["symbol"]: p for p in pf["positions"]}
    new = []
    for s, val in tv.items():
        if val <= 0:
            continue
        px, units = _price(s, prices), val / _price(s, prices)
        o = old.get(s)
        if o and units > o["units"]:
            entry = (o["units"] * o["entry_price"] + (units - o["units"]) * px) / units
            new.append(dict(o, units=units, entry_price=entry))
        elif o:
            new.append(dict(o, units=units))
        else:
            new.append({"symbol": s, "units": units, "entry_price": px, "entry_time": now})
    pf["positions"] = new
    pf["cash"] = v - cost - sum(tv.values())
    pf["costs_paid"] = pf.get("costs_paid", 0) + cost
    return cost


def build(probabilities, prices_by_symbol, capital=CAPITAL):
    now = data.now_ist()
    pf = {"created_at": now, "capital": capital, "cash": capital, "positions": [], "peak_value": capital,
          "history": [{"time": now, "value": capital}], "risk_mode": "normal", "costs_paid": 0.0}
    w, _, _ = _targets(probabilities, prices_by_symbol)
    _trade(pf, w, prices_by_symbol, now)
    pf["history"].append({"time": now, "value": _value(pf, prices_by_symbol)})
    return pf


def rebalance(portfolio, probabilities, prices_by_symbol):
    w, _, _ = _targets(probabilities, prices_by_symbol)
    f = {"normal": 1.0, "half": 0.5, "cash": 0.0}[portfolio.get("risk_mode", "normal")]
    _trade(portfolio, {s: x * f for s, x in w.items()}, prices_by_symbol, data.now_ist())
    return portfolio


def mark_to_market(portfolio, prices_by_symbol):
    """Value, peak and drawdown; applies the 8% (half to cash) and 12% (all to cash) rules."""
    now = data.now_ist()
    v = _value(portfolio, prices_by_symbol)
    if v >= portfolio["peak_value"]:
        portfolio["peak_value"] = v
        portfolio["risk_mode"] = "normal"  # shortcut: de-risking only resets at a new peak
    peak = portfolio["peak_value"]
    dd = 1 - v / peak
    rule = None
    mode = portfolio.get("risk_mode", "normal")
    if dd >= DD_ALL and mode != "cash":
        rule, frac, mode = "12% drawdown rule: everything moved to cash", 1.0, "cash"
    elif dd >= DD_HALF and mode == "normal":
        rule, frac, mode = "8% drawdown rule: half of every position moved to cash", 0.5, "half"
    if rule:
        sold = 0.0
        for p in portfolio["positions"]:
            amt = p["units"] * frac * _price(p["symbol"], prices_by_symbol)
            sold += amt
            p["units"] *= 1 - frac
        portfolio["positions"] = [p for p in portfolio["positions"] if p["units"] > 1e-12]
        portfolio["cash"] += sold * (1 - COST)
        portfolio["costs_paid"] = portfolio.get("costs_paid", 0) + sold * COST
        portfolio["risk_mode"] = mode
    value = _value(portfolio, prices_by_symbol)
    portfolio["history"].append({"time": now, "value": value})
    return {"value": value, "peak": peak, "drawdown": dd, "rule_fired": rule, "risk_mode": mode}


def load(path=PORTFOLIO_PATH):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def save(portfolio, path=PORTFOLIO_PATH):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(portfolio, indent=2), encoding="utf-8")


# ---------- stress tests ----------
def _beta(sym, prices):
    s, n = prices[sym]["closes"], _nifty(prices)
    ds = sorted(d for d in s if d in n)[-253:]
    rs = np.diff(np.log([s[d] for d in ds]))
    rn = np.diff(np.log([n[d] for d in ds]))
    return float(np.cov(rs, rn)[0, 1] / np.var(rn, ddof=1))


def _scenario(name, kind, desc, losses, pf, prices):
    """losses: {symbol: return}. Loss is in rupees (positive number = money lost)."""
    hold, v = _holdings(pf, prices), _value(pf, prices)
    loss = 0.0 - sum(val * losses.get(s, 0.0) for s, val in hold.items())
    dd = 1 - (v - loss) / max(pf["peak_value"], v)
    return {"name": name, "kind": kind, "description": desc, "loss_rs": loss, "loss_pct": loss / v * 100,
            "breaches_8pct_rule": dd >= DD_HALF, "breaches_12pct_rule": dd >= DD_ALL}


def stress_test(portfolio, prices_by_symbol):
    hold = _holdings(portfolio, prices_by_symbol)
    out = []
    betas = {s: (1.0 if s == INDEX else _beta(s, prices_by_symbol)) for s in hold}
    for shock in (0.05, 0.10, 0.20):
        out.append(_scenario(
            f"Market falls {shock:.0%}", "hypothetical",
            f"The Nifty 50 drops {shock:.0%}; each stock moves by its beta (how much it swings with the market) times that.",
            {s: -shock * b for s, b in betas.items()}, portfolio, prices_by_symbol))
    worst = {}
    for s in hold:
        c = [v for _, v in sorted(_series(s, prices_by_symbol).items())]
        worst[s] = min((c[i + H] / c[i] - 1 for i in range(len(c) - H)), default=0.0)
    out.append(_scenario(
        "Worst real 4 weeks", "historical",
        "Every holding has its own worst 20-trading-day fall from its price history, all at the same time (deliberately pessimistic).",
        worst, portfolio, prices_by_symbol))
    for sec, shock in SECTOR_SHOCKS.items():
        label = SHOCK_LABEL.get(sec, sec)
        out.append(_scenario(
            f"{label} sector falls {-shock:.0%}", "hypothetical",
            f"Only {label} stocks fall {-shock:.0%}; everything else is unchanged." + (" (Banking is mapped to our Financials sector.)" if label != sec else ""),
            {s: shock for s in hold if s != INDEX and data.UNIVERSE[s]["sector"] == sec}, portfolio, prices_by_symbol))
    return out


def var_95(portfolio, prices_by_symbol):
    hold = _holdings(portfolio, prices_by_symbol)
    v = _value(portfolio, prices_by_symbol)
    series = {s: _series(s, prices_by_symbol) for s in hold}
    ds = sorted(set.intersection(*(set(x) for x in series.values()))) if series else []
    if len(ds) <= H + 20:
        return {"pct": None, "rupees": None, "sentence": "Not enough overlapping price history to estimate value at risk."}
    rets = np.zeros(len(ds) - H)
    for s, val in hold.items():
        c = np.array([series[s][d] for d in ds])
        rets += val / v * (c[H:] / c[:-H] - 1)
    q = float(np.percentile(rets, 5))
    pct = max(0.0, -q * 100)
    sentence = (f"In 19 of every 20 past 4-week periods, this mix lost less than {pct:.1f}%." if pct > 0
                else "In 19 of every 20 past 4-week periods, this mix did not lose money.")
    return {"pct": pct, "rupees": pct / 100 * v, "windows": len(rets), "sentence": sentence,
            "note": "The 4-week windows overlap (they start one day apart), so they are not independent samples."}


# ---------- output for the app ----------
def summary(portfolio, prices_by_symbol, probabilities):
    v = _value(portfolio, prices_by_symbol)
    hold = _holdings(portfolio, prices_by_symbol)
    _, notes, bound = _targets(probabilities, prices_by_symbol)
    mode = portfolio.get("risk_mode", "normal")
    rows = []
    for s, u in data.UNIVERSE.items():
        p = probabilities.get(s)
        pv = _p(p) if p is not None else None
        if s in hold:
            why = f"{pv:.0%} chance of beating the Nifty" + "".join("; " + n for n in notes[s])
        else:
            why = (f"No position: {pv:.0%} chance of beating the Nifty is below the {MIN_P:.0%} bar, so that money stays in the index"
                   if pv is not None else "No position: no forecast")
        rows.append({"name": u["name"], "symbol": s, "weight": hold.get(s, 0) / v, "value": hold.get(s, 0), "why": why,
                     "source": p.get("source") if isinstance(p, dict) else None})
    iw = hold.get(INDEX, 0)
    rows.append({"name": "Nifty 50 index (paper)", "symbol": INDEX, "weight": iw / v, "value": iw,
                 "why": "Kept in the index: money we are not confident enough to put in single stocks" +
                        ("; reduced by the drawdown rule" if mode != "normal" else "")})
    w = {s: hold.get(s, 0) / v for s in hold}
    stocks = [x for s, x in w.items() if s != INDEX]
    secs = {}
    for s, x in w.items():
        if s != INDEX:
            secs[data.UNIVERSE[s]["sector"]] = secs.get(data.UNIVERSE[s]["sector"], 0) + x
    limits = [
        {"name": "Largest single stock", "limit": f"at most {STOCK_CAP:.0%}", "current": max(stocks, default=0), "binding": bound["stock_cap"]},
        {"name": "Largest sector", "limit": f"at most {SECTOR_CAP:.0%}", "current": max(secs.values(), default=0), "binding": bound["sector_cap"]},
        {"name": "Cash", "limit": f"at least {CASH_FLOOR:.0%}", "current": portfolio["cash"] / v, "binding": bound["cash_floor"]},
        {"name": "Volatility target", "limit": f"{TARGET_VOL:.0%} a year per stock", "current": None, "binding": bound["vol"]},
        {"name": "Drawdown", "limit": f"half to cash at {DD_HALF:.0%} below peak, all at {DD_ALL:.0%}",
         "current": 1 - v / portfolio["peak_value"], "binding": mode != "normal"},
    ]
    return {"positions": rows, "limits": limits, "cash": portfolio["cash"], "cash_weight": portfolio["cash"] / v,
            "total_value": v, "peak_value": portfolio["peak_value"], "drawdown": 1 - v / portfolio["peak_value"],
            "risk_mode": mode, "costs_paid": portfolio.get("costs_paid", 0),
            "stress_tests": stress_test(portfolio, prices_by_symbol), "var_95": var_95(portfolio, prices_by_symbol),
            "disclaimer": DISCLAIMER}


if __name__ == "__main__":
    prices = {s: data.get_prices(s) for s in data.UNIVERSE}
    for s, p in prices.items():
        print(f"{s}: last {p['last_price']} ({'STALE' if p['stale'] else 'LIVE'}, fetched {p['fetched_at']}) {p['error'] or ''}")
    probs = latest_probabilities(prices_by_symbol=prices)
    for s, x in probs.items():
        print(f"{s}: p={x['p']:.3f} ({x['source']})")
    pf = build(probs, prices)
    save(pf)
    sm = summary(pf, prices, probs)
    print(f"\nTotal value Rs {sm['total_value']:,.0f}, cash Rs {sm['cash']:,.0f} ({sm['cash_weight']:.1%}), costs paid Rs {sm['costs_paid']:,.0f}, drawdown {sm['drawdown']:.1%}")
    for r in sm["positions"]:
        print(f"  {r['name']}: {r['weight']:.1%} (Rs {r['value']:,.0f}) - {r['why']}"[:200])
    print("\nLimits:")
    for l in sm["limits"]:
        cur = "" if l["current"] is None else f", now {l['current']:.1%}"
        print(f"  {l['name']}: {l['limit']}{cur}, binding: {l['binding']}")
    print("\nStress tests:")
    for t in sm["stress_tests"]:
        print(f"  [{t['kind']}] {t['name']}: -Rs {t['loss_rs']:,.0f} ({t['loss_pct']:.1f}%), breaches 8% rule: {t['breaches_8pct_rule']}, 12% rule: {t['breaches_12pct_rule']}"[:200])
    print("\n" + sm["var_95"]["sentence"], f"(Rs {sm['var_95']['rupees'] or 0:,.0f}; {sm['var_95'].get('note', '')})"[:200])
    print("\n" + sm["disclaimer"])
