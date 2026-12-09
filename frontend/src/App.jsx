import { useEffect, useRef, useState } from "react";
import { streamAnalyze } from "./sse.js";
import { useFetch } from "./useFetch.js";
import { ErrorBox, STAGES, Status } from "./util.jsx";
import { Debate, Evidence, Firewall, Forecast, Portfolio, Speech, TrackRecord } from "./Sections.jsx";

const MAX_ITEMS = 5;
const EMPTY_RUN = { status: "idle", stages: {}, dataEv: null, fw: null, facts: null, args: null, result: null, error: null };

const clock = (s) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;

function Field({ id, label, required, error, hint, children }) {
  const described = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label} <span className="req">{required ? "(required)" : "(optional)"}</span></label>
      {hint && <p id={`${id}-hint`} className="muted hint">{hint}</p>}
      {children({ "aria-describedby": described, "aria-invalid": error ? "true" : undefined })}
      {error && <p id={`${id}-err`} className="field-error" role="alert"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" style={{flex:"none",alignSelf:"center",stroke:"currentColor",strokeWidth:2.2,fill:"none"}}><path d="M12 3L2 21h20z M12 10v5 M12 18v.5" /></svg><span>Error: {error}</span></p>}
    </div>
  );
}

export default function App() {
  const universe = useFetch("/api/universe");
  const [symbol, setSymbol] = useState("INFY");
  const demos = useFetch(`/api/demo-items?symbol=${symbol}`);
  const portfolio = useFetch("/api/portfolio");
  const track = useFetch("/api/forecasts");

  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ text: "", source: "", url: "" });
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState("");
  const [run, setRun] = useState(EMPTY_RUN);
  const [live, setLive] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const progressRef = useRef(null);
  const forecastRef = useRef(null);
  const abortRef = useRef(null);
  const running = run.status === "running";

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => { if (run.status === "done") forecastRef.current?.focus(); }, [run.status]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const addItem = (it) => {
    if (items.length >= MAX_ITEMS) return setNote(`You can add at most ${MAX_ITEMS} items. Remove one first.`);
    setItems((l) => [...l, it]);
    setNote(`Added: ${it.title}.`);
  };
  const removeItem = (i) => { setNote(`Removed: ${items[i].title}.`); setItems((l) => l.filter((_, j) => j !== i)); };

  const submitOwn = (e) => {
    e.preventDefault();
    const err = {};
    if (!form.text.trim()) err.text = "Enter the news text, for example a rumour or headline you want checked.";
    if (form.text.length > 2000) err.text = "The text is too long. Use 2000 characters or fewer.";
    if (form.url.trim() && !/^https?:\/\/\S+$/i.test(form.url.trim())) err.url = "The link must start with http:// or https://.";
    setErrors(err);
    const bad = Object.keys(err)[0];
    if (bad) return document.getElementById(`own-${bad}`).focus();
    addItem({ key: crypto.randomUUID(), title: form.text.trim().slice(0, 60), text: form.text.trim(), source: form.source.trim(), url: form.url.trim(), demo: false });
    setForm({ text: "", source: "", url: "" });
  };

  const start = async () => {
    abortRef.current?.abort();
    const ctl = (abortRef.current = new AbortController());
    const t0 = Date.now();
    setElapsed(0);
    setRun({ ...EMPTY_RUN, status: "running", stages: { data: "running" } });
    setLive("Analysis started. This takes about 2 minutes.");
    progressRef.current?.focus();
    let finished = false;
    const fail = (msg) => {
      finished = true;
      setRun((r) => ({ ...r, status: "error", error: msg, stages: Object.fromEntries(STAGES.map(([k]) => [k, r.stages[k] === "running" ? "failed" : r.stages[k]])) }));
      setLive("The analysis failed. " + msg);
    };
    const onEvent = ({ name, payload }) => {
      if (name === "error") return fail(payload.error);
      if (name === "result") finished = true;
      const i = STAGES.findIndex(([k]) => k === name);
      setRun((r) => {
        const stages = { ...r.stages };
        if (i >= 0) {
          STAGES.forEach(([k], j) => { if (j <= i) stages[k] = "done"; else if (j === i + 1) stages[k] = "running"; });
        }
        const next = { ...r, stages };
        if (name === "data") next.dataEv = payload;
        if (name === "firewall") next.fw = payload;
        if (name === "facts") next.facts = payload.facts;
        if (name === "debate" || name === "skeptic") next.args = payload.arguments;
        if (name === "result") {
          next.status = "done"; next.result = payload; next.args = payload.arguments; next.facts = payload.facts;
          STAGES.forEach(([k]) => { next.stages[k] = "done"; });
        }
        return next;
      });
      if (name === "portfolio") portfolio.setData(payload);
      if (i >= 0) setLive(`${STAGES[i][1]} finished.`);
      if (name === "result") setLive(`Analysis complete in ${clock(Math.round((Date.now() - t0) / 1000))}. The forecast is below.`);
    };
    try {
      await streamAnalyze("", { symbol, items: items.map(({ text, source, url }) => ({ text, source, url })) }, onEvent, ctl.signal);
      if (!finished) fail("The connection closed before the analysis finished.");
    } catch (e) {
      if (e.name !== "AbortError") fail(e.message || "The analysis could not be started.");
    }
  };

  const stocks = universe.data?.stocks || [];
  const stockName = stocks.find((s) => s.symbol === symbol)?.name || symbol;
  const { result, fw, facts, args } = run;

  return (
    <>
      <a className="skip" href="#main">Skip to main content</a>
      <header>
        <h1>Common Sensex</h1>
        <p className="lede">Research for first-time investors. Pick a large Indian company. We check the news, argue both sides, and estimate the chance it beats the Nifty 50 over the next 4 weeks.</p>
        <p className="notice"><strong>Education, not investment advice. Paper trading only.</strong></p>
      </header>
      <nav aria-label="Page sections">
        <ul>
          <li><a href="#run">Run an analysis</a></li>
          <li><a href="#progress">Progress</a></li>
          {fw && <li><a href="#h-firewall">Firewall</a></li>}
          {facts && <li><a href="#h-evidence">Evidence</a></li>}
          {args && <li><a href="#h-debate">Debate</a></li>}
          {result && <li><a href="#h-forecast">Forecast</a></li>}
          <li><a href="#h-portfolio">Portfolio</a></li>
          <li><a href="#h-track">Track record</a></li>
        </ul>
      </nav>
      <main id="main" tabIndex={-1}>
        <section id="run" aria-labelledby="h-run">
          <h2 id="h-run">Run an analysis</h2>
          {universe.error && <ErrorBox message={universe.error} onRetry={universe.reload} />}
          {universe.loading && <p>Loading companies…</p>}
          {stocks.length > 0 && (
            <fieldset>
              <legend>Company</legend>
              {stocks.map((s) => (
                <label key={s.symbol} className="radio">
                  <input type="radio" name="stock" value={s.symbol} checked={symbol === s.symbol} onChange={() => setSymbol(s.symbol)} disabled={running} />
                  {s.name} ({s.symbol}), {s.sector}
                </label>
              ))}
            </fieldset>
          )}

          <h3>Test the firewall</h3>
          <p>Add a made-up or real item and see whether the firewall catches it. Runs with added items are not saved to the track record.</p>
          {demos.error && <ErrorBox message={demos.error} onRetry={demos.reload} />}
          {demos.loading && !demos.data && <p>Loading demo items…</p>}
          <ul className="plain actions">
            {demos.data?.items.map((d) => {
              const added = items.some((i) => i.key === d.id);
              return (
                <li key={d.id}>
                  <button type="button" className="secondary" disabled={added || running}
                    onClick={() => addItem({ key: d.id, title: `${d.title} (demo test item)`, text: d.text, source: d.source, url: "", demo: true })}>
                    Add demo test item: {d.title}
                  </button>
                </li>
              );
            })}
          </ul>

          <h3 id="h-own">Add your own news item</h3>
          <form onSubmit={submitOwn} noValidate aria-labelledby="h-own">
            <Field id="own-text" label="News text" required error={errors.text} hint="A headline, WhatsApp message or tip. Up to 2000 characters.">
              {(p) => <textarea id="own-text" rows={4} maxLength={2100} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} disabled={running} {...p} />}
            </Field>
            <Field id="own-source" label="Source" hint="Where it came from, such as a newspaper or WhatsApp.">
              {(p) => <input id="own-source" type="text" maxLength={100} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} disabled={running} {...p} />}
            </Field>
            <Field id="own-url" label="Link" error={errors.url} hint="Starting with http:// or https://. A link to a trusted site makes the item more believable to the firewall.">
              {(p) => <input id="own-url" type="url" maxLength={500} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} disabled={running} {...p} />}
            </Field>
            <button type="submit" className="secondary" disabled={running}>Add this item</button>
          </form>
          <p role="status" className="muted">{note}</p>

          <h3>Added to the feed ({items.length} of {MAX_ITEMS})</h3>
          {items.length === 0 ? <p>Nothing added. The analysis uses live news and filings only.</p> : (
            <ul className="plain">
              {items.map((it, i) => (
                <li key={it.key} className="card item-row">
                  <span>{it.demo && <strong>Demo test item: </strong>}{it.demo ? it.title.replace(" (demo test item)", "") : it.title}</span>
                  <button type="button" className="secondary" disabled={running} onClick={() => removeItem(i)}>
                    Remove<span className="sr-only"> item: {it.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p><button type="button" onClick={start} disabled={running || !stocks.length}>{running ? "Analysis running…" : `Run analysis for ${stockName}`}</button></p>
        </section>

        <section id="progress" aria-labelledby="h-progress">
          <h2 id="h-progress" ref={progressRef} tabIndex={-1}>Progress</h2>
          <p role="status" className="sr-only">{live}</p>
          {run.status === "idle" && <p>No analysis yet. Choose a company and run it. A full run takes about 2 minutes.</p>}
          {run.status !== "idle" && (
            <>
              <p>Elapsed: <strong>{clock(elapsed)}</strong>{running && " of about 2 minutes"}</p>
              <ol className="stages">
                {STAGES.map(([k, label]) => {
                  const s = run.stages[k] || "waiting";
                  return <li key={k}><span>{label}</span> <Status kind={s} label={{ waiting: "Waiting", running: "Running", done: "Done", failed: "Failed" }[s]} /></li>;
                })}
              </ol>
            </>
          )}
          {run.status === "error" && <ErrorBox message={run.error} onRetry={start} />}
        </section>

        {fw && <Firewall fw={fw} dataEv={run.dataEv} />}
        {facts && <Evidence facts={facts} priceFacts={result?.price_facts} />}
        {args && <Debate args={args} />}
        {result && <Forecast result={result} headingRef={forecastRef} />}
        {result && <Speech summary={result.forecast.summary} />}
        <Portfolio state={portfolio} onRetry={portfolio.reload} />
        <TrackRecord state={track} />
      </main>
      <footer>
        <h2>About this desk</h2>
        <p><strong>Education, not investment advice. Paper trading only.</strong> Forecasts are estimates and can be wrong. Past performance does not predict future returns. Never invest money you cannot afford to lose.</p>
        <p>Data sources: Yahoo Finance (via yfinance) for prices, Google News for headlines, and NSE (National Stock Exchange of India) for company filings.</p>
        <p>Models, run on NVIDIA's API: Nemotron 3.5 Lightning 30B (facts and debate) and Nemotron 3.5 Super 120B (judge).</p>
      </footer>
    </>
  );
}
