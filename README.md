# Common Sensex

**An AI research desk for India's first-time investors that is sourced, checkable and hard to fool.**

**Live demo:** https://common-sensex-production.up.railway.app

Built for the promptwaves hackathon (jsmyn.labs), problem statement *Signal in the noise*.

> **Education, not investment advice.** Common Sensex produces research and paper-trading simulations only. It never places real trades, never connects to a brokerage and never promises returns. Markets carry risk; past performance does not predict future results.

---

## Chosen vertical

**Signal in the noise** (promptwaves, jsmyn.labs): a multi-agent AI research desk for Indian retail investors that is right, sourced and hard to fool. The persona is a first-time investor aged 18–35 who gets stock tips from friends, WhatsApp, Telegram and YouTube, and needs to know which ones to trust.

## The problem

Millions of first-time investors in India pick stocks from tips, social media hype and headlines. AI can now read filings and summarise markets, but most AI "research" can't be trusted with real decisions: it invents numbers, gives no sources, makes vague calls that can never be tested, and can be steered by planted rumours or hidden instructions in a document.

## Who it's for

India's new retail investors: mostly 18 to 35, many outside the big metros, who opened a demat account in the last few years and invest through mobile apps. They hear about stocks over chai, in WhatsApp groups and Telegram channels, and on YouTube, and they have no research desk of their own.

That is where the name comes from: common sense for the common investor. Common Sensex takes the tip you heard and shows what the evidence actually says, in plain language, before you act on it.

It is not built for intraday or F&O traders, and it never promises returns.

## Our answer: a research desk with an immune system

Before any agent reads a headline, a **firewall** decides whether it can be trusted. Every claim the desk makes links to the exact passage it came from, and a checker that is not an LLM strikes out anything it cannot match. The desk commits to a testable forecast, manages a paper portfolio within hard limits, and explains it all in plain language.

### One analysis, step by step

```mermaid
flowchart LR
    A["Live data<br/>prices · news · NSE filings"] --> B{"Firewall"}
    J["Judge adds a news item"] --> B
    B -- blocked --> Q["Quarantine<br/>with the reason"]
    B -- "passed / watch" --> C["Fact extractor<br/>exact quotes"]
    C --> D["Bull · Bear · Skeptic<br/>debate"]
    D --> E["Judge agent<br/>probability vs base rate"]
    E --> F["Claim checker<br/>quote must match source"]
    F --> G["Risk manager<br/>paper portfolio + stress test"]
    G --> H["Plain-language explainer<br/>+ risk disclosure"]
```

1. **Live data.** Fetch the latest price, this week's news and recent NSE corporate announcements for one of five Nifty stocks (Reliance, TCS, HDFC Bank, Infosys, ITC). Every item carries the time it was fetched.
2. **Firewall.** Check each item: how reliable the source is (exchange filing, major business press, or social/unknown), whether a material claim is confirmed by an exchange disclosure or independent outlets, whether many near-identical posts arrived together, and whether the text hides instructions aimed at an AI. Each item is marked **passed**, **watch** or **blocked**; blocked items go to a visible quarantine and never reach an agent.
3. **Fact extraction.** A model reads only the items that passed and returns facts as structured data, each with its source id and an exact quote. The debating agents see these facts, never the raw text.
4. **Debate.** A bull, a bear and a forensic skeptic argue from different slices of the evidence and rebut each other's claims.
5. **Forecast.** A judge agent weighs the debate and states a probability, such as *"58% chance to beat the Nifty 50 over the next 4 weeks"*. It starts from a historical base rate (how often this stock beat the Nifty over 4-week windows in the last 3 years) and may move away from it only with cited reasons.
6. **Claim checking.** Every claim's quote is matched against its source document by plain code. Claims that don't match are struck out, so an unsourced claim never reaches the investor.
7. **Risk management.** The forecast becomes a position in a paper portfolio with hard limits on position size, sector exposure and drawdown, stress-tested against historical crashes.
8. **Plain-language explanation.** A short summary a first-time investor can follow, with the risk disclosure built in.

## How it meets the eight requirements

| # | Requirement | How Common Sensex does it | Status |
|---|---|---|---|
| 1 | Researches | `data.py` fetches live prices, news and NSE filings on every run | Built |
| 2 | Debates | Bull, bear and skeptic agents argue; a judge agent forms the thesis | Built |
| 3 | Commits to a forecast | Probability of beating the Nifty 50 over 4 weeks, anchored to a base rate; every forecast is logged to `data/forecasts.jsonl` so it can be checked later | Built |
| 4 | Cites everything | Every claim carries a source id and exact quote; plain code verifies the quote and every number | Built |
| 5 | Rejects manipulation | Firewall: source tiers, corroboration, hype-burst and hidden-instruction checks | Built |
| 6 | Manages risk | ₹10 lakh paper portfolio: money without a clear edge stays in the Nifty 50 index; limits of 20% per stock, 30% per sector and 5% cash; half to cash at an 8% drawdown and all at 12%; market, sector and worst-4-weeks stress tests plus 95% value at risk | Built |
| 7 | Explains simply | Plain-language summary for a first-time investor; Hindi voice as a stretch goal | Planned |
| 8 | Stays within guardrails | Paper trades only, risk disclosure on every output, no promised returns | Planned |

Built and tested: the LLM client (`llm.py`), the live data layer (`data.py`), the firewall (`firewall.py`), the agents and judge (`agents.py`), the citation checker (`verify.py`) and the paper portfolio (`risk.py`). Next: the app.

## The Market Shock round

| Event | What Common Sensex does |
|---|---|
| **Real shock** (e.g. an RBI rate hike) | An official source passes the firewall, the analysis re-runs, and a "what changed" view shows which arguments moved the forecast and why. |
| **Fake shock** (e.g. a false fraud claim) | A material claim from a single low-reliability source with no exchange disclosure is held as *watch* or *blocked*. The desk can show a conditional view ("if confirmed…") but does not commit to it. |
| **Poisoned document** (hidden prompt injection) | Hidden text is stripped and scanned for instructions aimed at an AI, and the debating agents only ever see extracted facts, never the raw document. |

Judges can add any item to the feed and re-run the analysis live, as the rules require.

## Engineering choices

- **Free models with automatic fallback.** `llm.py` calls NVIDIA's free API first and falls back to Groq on a rate limit, timeout or error, so one provider's outage doesn't stop a live demo.
- **Cost-aware model use.** Quick steps (fact extraction, firewall checks, explanations) use a small model with reasoning switched off. Only the judge uses the large model with reasoning on.
- **Live first, with a labelled fallback.** Every fetch is live. After a successful fetch a copy is saved; it is used only if that source is down later, and the app marks it as old.
- **Deterministic checks where they matter.** Quote verification and risk limits are plain code, not model judgement.

## Tech stack

| Layer | Choice |
|---|---|
| Language | Python 3.12 |
| Models | NVIDIA Nemotron 3.5 via the NVIDIA API, Groq as fallback (see below) |
| Model client | Official `openai` Python package, pointed at each provider's OpenAI-compatible endpoint |
| Market data | `yfinance`, Google News RSS, NSE corporate announcements |
| Backend API | FastAPI with server-sent events (`api.py`) |
| Frontend | React + Vite (`frontend/`, built into `frontend/dist`) |

## Models used

| Provider | Small model (quick steps, reasoning off) | Large model (judge, reasoning on) |
|---|---|---|
| NVIDIA API (primary) | `nvidia/nemotron-3.5-lightning-30b-a3b` | `nvidia/nemotron-3.5-super-vl-120b-a12b` |
| Groq (fallback) | `openai/gpt-oss-20b` | `openai/gpt-oss-120b` |

## Data sources

| Source | Used for | Access |
|---|---|---|
| Yahoo Finance via [yfinance](https://github.com/ranaroussi/yfinance) | Live prices and 3 years of daily closes for each stock and the Nifty 50 (`^NSEI`) | Free, no key |
| [Google News RSS](https://news.google.com/) | This week's news for each company, with the outlet name | Free, no key |
| [NSE corporate announcements](https://www.nseindia.com/) | Recent company filings and disclosures, via NSE's public announcements endpoint (the same one the open-source nsetools and stock-nse-india libraries use) | Free, no key |
| Judge-added items | The live add-to-feed box | Typed in the app |

We follow each provider's terms of use, and every item in the app shows where it came from and when it was fetched.

## Run it locally

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install --default-timeout 120 --retries 10 -r requirements.txt
```

Get free API keys from [build.nvidia.com](https://build.nvidia.com) and [console.groq.com](https://console.groq.com), then set them as environment variables (never in code):

```powershell
setx NVIDIA_API_KEY "nvapi-..."
setx GROQ_API_KEY "gsk_..."
```

Open a new terminal, then:

```powershell
.venv\Scripts\python test_llm.py      # offline tests for the LLM client
.venv\Scripts\python llm.py           # live check that each model answers
.venv\Scripts\python test_data.py     # offline tests for the data layer
.venv\Scripts\python data.py RELIANCE # live fetch of prices, news and filings
.venv\Scripts\python test_firewall.py # offline tests for the firewall
.venv\Scripts\python firewall.py INFY # live feed plus the three Market Shock items, screened
.venv\Scripts\python test_verify.py   # offline tests for the citation checker
.venv\Scripts\python test_agents.py   # offline tests for the agents and judge
.venv\Scripts\python agents.py INFY --shock # full live analysis with the Market Shock items
.venv\Scripts\python test_risk.py     # offline tests for the paper portfolio
.venv\Scripts\python risk.py          # live paper portfolio, stress tests and value at risk
.venv\Scripts\python test_guardrails.py # offline tests for the guardrails
.venv\Scripts\python test_api.py      # offline tests for the API
.venv\Scripts\python -m uvicorn api:app --port 8000   # start the API, then open http://localhost:8000/docs
```

## Deploy

Live: https://common-sensex-production.up.railway.app

One web service on Railway. The built frontend in `frontend/dist` is committed, so no Node build is needed. `railpack.json` sets the start command.

```
railway init --name common-sensex
railway up --detach
railway variables --set NVIDIA_API_KEY=... --set GROQ_API_KEY=...   # GROQ_API_KEY is optional
railway domain   # prints the public URL
```

NSE and Yahoo sometimes rate-limit or block cloud IPs; the app then falls back to the saved copy and the UI shows the fetch time. `render.yaml` is an alternative host config for Render.

## Accessibility

Target: WCAG 2.2 AA.

What is done:

- Keyboard and focus management: everything works with the keyboard and focus outlines are always visible. The app is separate pages (`/`, `/analyse`, `/results` with Firewall, Evidence, Debate and Forecast pages below it, `/portfolio`, `/track-record`, `/help`) with a tiny built-in router and real links. On every page change focus moves to the new h1, the page scrolls to the top and the title updates; on first load only the title is set. When a run finishes while you are on Results, focus lands on the Scorecard heading. Off the Results pages, a polite status bar reports the run.
- A skip link, landmarks (header, main nav with `aria-current="page"`, result-pages nav, main, footer) and exactly one h1 per page with a clean heading order.
- Live progress announcements through a polite status region, so screen readers hear each stage finish.
- Every input has a visible label and a hint. A failed submit shows an error summary ("There is a problem") with a link to each field, and focus moves to the summary; the inline errors stay linked to their fields with `aria-describedby` but are not announced a second time.
- A step indicator (7 segments, a "Step 3 of 7" line, and a state word and icon for every stage). On narrow screens the segment labels are visually hidden but still read by screen readers, and the header line shows where the run is.
- A scorecard after each run: five rows, each with a rating word, a plain sentence and a "See details" link whose name includes the area.
- The main nav is sticky only on screens at least 52rem wide and 36rem tall, as one scrollable line, and the current page is marked by a bar and weight, not colour alone. `scroll-padding-top` keeps anchor targets and focus moves from sitting under it (WCAG 2.4.11); at 320 px it is not sticky.
- Colour is never the only signal: every status tag has a word and its own icon shape, and in forced-colors mode it gets a border.
- Contrast: every text pair is at least 6.05:1 (the lowest is the red error text on the notice background; 4.5:1 is needed) and the lowest non-text pair is 3.74:1 (3:1 is needed).
- One high-contrast light theme (eggshell paper) and reduced motion (`prefers-reduced-motion`) are supported.
- The layout reflows down to 320 px wide, and buttons and links are at least 44 px high.
- Read aloud (speech synthesis) for the summary in English and Hindi.
- A full Hindi interface: an English / Hindi switch (remembered), with `lang` set on the page. Model-written content stays as written, and the forecast summary is translated through `/api/explain` in Hindi mode.
- Language of parts: in Hindi mode, English text from the feed and the models (titles, sources, facts, quotes, arguments, reasons) is marked `lang="en"`, so a screen reader switches voice. Confidence is translated.
- Forced colors (Windows High Contrast): the selected language and text-size option gets a thick border and system selection colours, and the read-aloud marker keeps its colour.
- A text-size control (A / A+ / A++, remembered) and "What does this mean?" definitions for base rate, drawdown, value at risk, tier and corroboration.

How it is tested:

- `npm test` runs the stream parser check and an automated test (vitest, jsdom, axe-core) that renders every page (home, analyse, results and its four detail pages, portfolio, track record, help, not found), checks route changes (focus on the h1, page title, `aria-current`, back button) and the run status bar, and asserts 0 axe violations, one h1, a skip link, labelled inputs, a live region, `lang="hi"` on the Hindi text, and that the language switch changes `lang` and the labels. jsdom cannot judge colour, so that test turns off axe's `color-contrast` rule; `npm run contrast` checks every palette pair instead.
- `npm run contrast` checks the colour pairs against WCAG ratios.
- axe-core in a real browser: 0 violations after a full analysis, in English and in Hindi (desktop; re-check mobile views after UI changes).

Known gaps: no manual screen-reader pass (NVDA, VoiceOver, TalkBack) has been done yet. To do one (NVDA with Firefox or Chrome on Windows, TalkBack on Android), listen for each of these on a full run:

1. Press Tab once: the "Skip to main content" link is announced and moves focus to the main area. Then activate a main-nav link: focus lands on the new page heading and the page title changes.
2. Open the headings list (NVDA: Insert+F7, TalkBack: headings navigation): one h1 per page, then its sections in order. Run an analysis, then walk Results, Firewall, Evidence, Debate and Forecast with the "Result pages" nav.
3. Submit the "add your own item" form empty: focus goes to the "There is a problem" summary and its links are read out; follow the link to the field, fix it and add the item.
4. Start a run: you are taken to Results, where each stage is announced as it finishes, then "done". Move to another page and the status bar keeps you informed.
5. When the run finishes, focus lands on the Scorecard heading; walk the tables and check that row and column headers are read.
6. Switch to Hindi: labels switch to Hindi, English feed text is read with an English voice, the summary is translated, and "Read aloud" works.

## Design credits

- The step indicator is adapted from the U.S. Web Design System step indicator (public domain, CC0).
- The error summary and the status tags are adapted from GOV.UK Frontend (MIT licence, Copyright (c) Crown Copyright (Government Digital Service)).
- Layout ideas (a company header, a scorecard, a sticky section nav, bull and bear side by side) came from Screener.in and Tickertape stock pages. No code, names, logos, fonts or branding were copied from those two sites.

## Run the frontend

```powershell
cd frontend
npm install
npm run build   # writes frontend/dist, which the API serves at http://localhost:8000
npm test        # stream check plus the accessibility test
npm run contrast
```

## Project layout

| File | Purpose | Status |
|---|---|---|
| `llm.py` | The only way to call a model: NVIDIA first, Groq fallback, per-tier reasoning setting | Done |
| `data.py` | Live prices, news and NSE filings, with a labelled fallback cache | Done |
| `firewall.py` | Source tiers, corroboration, hype and hidden-instruction checks | Done |
| `agents.py` | Fact extraction, debate and judge | Done |
| `verify.py` | Quote-matching claim checker | Done |
| `risk.py` | Paper portfolio, limits and stress tests | Done |
| `guardrails.py` | Blocks promised returns, trade instructions and price targets in any model-written text | Done |
| `api.py` | FastAPI backend: streams each stage live, add-to-feed for judges, portfolio, forecasts, Hindi explanation; docs at `/docs` | Done |
| `frontend/` | Accessible React app (WCAG 2.2 AA, axe: 0 violations): add-to-feed box, live progress, read aloud, Hindi | Done |

## AI coding assistants

Claude Code (Anthropic), used in the Claude desktop app, wrote and tested the code, split across three roles:

- Main session (Claude Opus 5.5): planned the work, broke it into briefs and reviewed the results.
- `builder` subagent (Claude Sonnet): wrote and edited code and ran it to prove it worked.
- `checker` subagent (Claude Haiku): did read-only jobs such as lookups, running tests and summarising files.

<!-- Before submitting, add any other AI assistants the team used. -->

## Assumptions

- **Universe:** five large Nifty 50 stocks (Reliance, TCS, HDFC Bank, Infosys, ITC), so every analysis finishes live in about two minutes.
- **Forecast target:** the chance a stock beats the Nifty 50 over the next 4 weeks (20 trading days), anchored to that stock's own last 3 years. The overlapping historical windows are not independent, and the README and app say so.
- **Trusted sources:** NSE/BSE filings, regulators and the company's own website are the most reliable (tier 1), established national business press next (tier 2), everything else lowest (tier 3). A big claim needs a tier-1 source or two independent reliable outlets reporting the same event, with matching direction and numbers.
- **Live data first:** a saved copy is used only when a source is down, and it is labelled with when it was fetched. NSE may block some cloud servers, in which case filings come from that labelled copy.
- **Paper trading only:** ₹10 lakh of pretend money, 0.1% cost per trade, no broker connection.
- **Models can be wrong:** every model output is checked by plain code (quotes, numbers, guardrails), and the system falls back to the historical base rate if the models are unavailable.

## Disclaimer

Common Sensex is a research and education project. Nothing it produces is investment advice or a recommendation to buy or sell any security. All portfolios are simulated with paper money. Do your own research and consult a SEBI-registered adviser before investing.
