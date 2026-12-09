import agents
import guardrails
import llm

for bad in ["Returns are guaranteed", "assured returns of 20%", "a sure-shot winner", "this is risk-free", "you can't lose",
            "it will definitely rise", "a multibagger", "double your money", "It will give 40% returns in a month",
            "Buy now before it rises", "sell now!", "You should buy this", "invest all your savings", "borrow to invest",
            "Our target price is 1800"]:
    assert guardrails.check(bad), bad
for good in ["The stock beat the Nifty 50 in 53% of windows.", "Past returns do not predict future returns.",
             "Volatility of 31.8% means big swings.", "Education, not investment advice."]:
    assert guardrails.check(good) == [], good

fc = {"probability": 0.534, "base_rate": 0.529, "confidence": "medium",
      "summary": "This risk-free multibagger will definitely rise.", "what_would_change_my_mind": "Fresh results."}
r = guardrails.apply({"forecast": fc, "arguments": [
    {"id": "bull1", "claim": "Buy now for guaranteed gains.", "verified": True, "reason": ""},
    {"id": "bear1", "claim": "Volatility is high.", "verified": True, "reason": ""}]})
assert "53%" in fc["summary"] and "medium" in fc["summary"] and "risk-free" not in fc["summary"]
assert fc["what_would_change_my_mind"] == "Fresh results."
a = {x["id"]: x for x in r["arguments"]}
assert not a["bull1"]["verified"] and a["bull1"]["reason"].startswith("guardrail: ") and a["bear1"]["verified"]
assert {g["field"] for g in r["guardrails"]} == {"summary", "bull1"} and all({"field", "issue", "action"} <= set(g) for g in r["guardrails"])

# explain
EN = "Infosys beat the Nifty 50 in 52.9% of past windows; the estimate is 51.9%."
res = {"forecast": {"summary": EN}}
HI = "\u0907\u0928\u094d\u092b\u094b\u0938\u093f\u0938 \u0928\u0947 52.9% \u092a\u0930\u093f\u0938\u094d\u0925\u093f\u0924\u093f\u092f\u094b\u0902 \u092e\u0947\u0902 Nifty 50 \u0915\u094b \u0939\u0930\u093e\u092f\u093e; \u0905\u0928\u0941\u092e\u093e\u0928 51.9% \u0939\u0948\u0964"
llm.chat_json = lambda m, tier="small", **kw: {"hindi": HI}
e = agents.explain(res)
assert e["ok"] and e["lang"] == "hi" and e["text"].startswith(HI) and e["text"].endswith(agents.DISCLAIMER_HI)
llm.chat_json = lambda m, tier="small", **kw: {"hindi": HI.replace("52.9", "62.9")}
e = agents.explain(res)
assert not e["ok"] and e["text"] == EN and "number" in e["note"]
llm.chat_json = lambda m, tier="small", **kw: {"hindi": HI + " risk-free"}
assert not agents.explain(res)["ok"]
def boom(*a, **k): raise RuntimeError("down")
llm.chat_json = boom
assert not agents.explain(res)["ok"]
print("all tests passed")
