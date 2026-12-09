from verify import check_argument, check_quote, numbers_in

SRC = "Infosys raised its FY27 revenue guidance to 3-5%— citing strong large-deal wins.  The board approved a ‘buyback’."

assert check_quote("raised its FY27 revenue guidance", SRC)
assert check_quote("RAISED   ITS fy27\nrevenue guidance", SRC)  # case and whitespace
assert check_quote("approved a 'buyback'", SRC)  # curly quotes
assert check_quote("guidance to 3-5%- citing strong", SRC)  # em dash
assert check_quote("raised its FY27... large-deal wins", SRC)  # ellipsis, in order
assert check_quote("raised its FY27… large-deal wins", SRC)
assert not check_quote("large-deal wins... raised its FY27", SRC)  # wrong order
assert not check_quote("Infosys cut its guidance sharply", SRC)  # invented
assert check_quote("Q&amp;A session on AT&amp;T deal", "Q&A session on AT&T deal")  # html entities
assert check_quote("Q&A session on AT&T deal", "Q&amp;A session on AT&amp;T deal")
assert check_quote("rose to ₹1,200 crore", "Stock rose to ₹1,200 crore")  # non-breaking space
assert not check_quote("raised", SRC)  # too short
assert not check_quote("", SRC)

assert numbers_in("Revenue rose 1,234.50 crore") == {"1234.5"}
assert numbers_in("RBI hikes 50 bps") == numbers_in("RBI hikes 50 basis points") == {"50"}
assert numbers_in("in 4 weeks of Q3") == set()
assert numbers_in("up 12% in 2026") == {"12", "2026"}

F = {"f1": {"verified": True, "quote": "guidance to 3-5%", "fact": "Guidance was raised to 3-5%."},
     "f2": {"verified": False, "quote": "x", "fact": "y"}}
assert check_argument({"claim": "Guidance of 3-5% helps.", "fact_ids": ["f1"]}, F)[0]
assert check_argument({"claim": "Guidance of 9.5% helps.", "fact_ids": ["f1"]}, F) == (False, "number not found in cited sources")
assert not check_argument({"claim": "ok", "fact_ids": ["f9"]}, F)[0]
assert not check_argument({"claim": "ok", "fact_ids": ["f1", "f2"]}, F)[0]
assert not check_argument({"claim": "ok", "fact_ids": []}, F)[0]

def ok(claim, fact):
    return check_argument({"claim": claim, "fact_ids": ["x"]}, {"x": {"verified": True, "quote": "", "fact": fact}})[0]


assert ok("up 53%", "up 52.9%") and ok("up 32%", "volatility 31.8%") and ok("up 1,253", "price 1,252.80")
assert ok("price 1,252.8", "price 1,252.80") and ok("return 6.0%", "return 6.04%")
assert not ok("up 53%", "up 52.4%")  # rounds to 52, not 53
assert not ok("up 52.9%", "up 53%")  # claim more precise than source
assert not ok("up 13.41%", "up 6.04%")
assert ok("about 35 windows", "~35 windows") and ok("~35 windows", "about 35 independent")
print("all tests passed")
