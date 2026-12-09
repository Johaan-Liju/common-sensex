# promptwaves

Hackathon build: a multi-agent AI research desk for Indian retail investors. The brief is `PromptWaves Participant Handbook_1.pdf` in this folder. Final submission closes 10 Dec 2026, 10:00 PM IST.

## The product

Name: Common Sensex (common sense for the common investor), a research desk with an immune system for India's first-time investors, who get stock tips from friends, WhatsApp groups and YouTube. One analysis runs in this order:

1. `data.py` fetches live prices, news and NSE filings for one of 5 Nifty stocks, each item timestamped.
2. `firewall.py` checks every item (source tier, corroboration, hidden instructions) and marks it passed, watch or blocked. Blocked items never reach an agent.
3. `agents.py` extracts facts with exact quotes, runs a bull / bear / skeptic debate, and a judge gives the probability of beating the Nifty 50 over 4 weeks, anchored to a historical base rate.
4. `verify.py` matches every claim's quote against its source; unmatched claims are struck out.
5. `risk.py` sizes a paper portfolio within position, sector and drawdown limits and stress-tests it.
6. `app.py` (Streamlit) shows it all in plain language, with the add-to-feed box for judges.

`llm.py` is the only way to call a model.

## Roles

- **Main session (Opus) is the planner.** It breaks work into briefs, decides interfaces and reviews results. It hands every code change, however small, to `builder`.
- **`builder` (Sonnet)** writes and edits code, then runs it to prove it works.
- **`checker` (Haiku)** does small read-only jobs: find where something lives, read files and summarise them, run a test or script and report the output.

A subagent starts cold, so each brief names the files to touch, the interfaces to keep, and what done looks like: a command whose output proves it.

## Handbook rules the code must follow

- Live data: every analysis fetches prices, news and filings at run time. A saved copy is only a fallback when a source is down, and the UI shows when each piece of data was fetched.
- Paper trades only; no brokerage connections.
- Every output carries "education, not investment advice" and risk disclosures; no promised returns.
- Judges must be able to add an item to the feed and re-run the analysis live.
- The README lists the data sources, the LLMs used and the AI coding assistants used.
- API keys come from environment variables; `.env` stays out of git.
