import { useEffect, useState } from "react";
import { postJSON } from "./sse.js";
import { ErrorBox, ExtLink, Status, TIERS, Time, pct, rs } from "./util.jsx";

const STATUS_LABEL = { passed: "Passed", watch: "Watch", blocked: "Blocked" };

function FeedItem({ it, fresh }) {
  return (
    <li className="card">
      <p className="item-head">
        <Status kind={it.status} label={STATUS_LABEL[it.status]} />{" "}
        <strong>{it.title || "Untitled item"}</strong>
      </p>
      <dl className="meta">
        <div><dt>Source</dt><dd>{it.source || "unknown"}{it.url && <> (<ExtLink href={it.url}>open the original</ExtLink>)</>}</dd></div>
        <div><dt>How reliable</dt><dd>{TIERS[it.tier] || "Not rated"}</dd></div>
        <div><dt>Published</dt><dd><Time iso={it.published_at} /></dd></div>
        <div><dt>Data fetched</dt><dd>{fresh.fetched_at ? <Time iso={fresh.fetched_at} /> : "not available"}{fresh.stale && " (saved copy, the live source was down)"}</dd></div>
      </dl>
      {it.reasons?.length > 0 && <p><strong>Why:</strong> {it.reasons.join(" ")}</p>}
      {it.status === "watch" && it.claim && <p><strong>Unconfirmed claim:</strong> {it.claim}</p>}
      {it.status === "blocked" && it.preview && <p className="muted">Preview (first 120 characters only): {it.preview}</p>}
    </li>
  );
}

export function Firewall({ fw, dataEv }) {
  const items = fw.items;
  const freshOf = (it) => {
    if (it.kind === "user") return { fetched_at: null, stale: false };
    return dataEv?.sources?.[it.kind === "filing" ? "filings" : "news"] || {};
  };
  const group = (s) => items.filter((i) => i.status === s);
  const list = (rows) => <ul className="plain">{rows.map((it) => <FeedItem key={it.id} it={it} fresh={freshOf(it)} />)}</ul>;
  const blocked = group("blocked"), watch = group("watch"), passed = group("passed");
  return (
    <section aria-labelledby="h-firewall">
      <h2 id="h-firewall">Firewall</h2>
      <p>Before any model reads an item, we check who published it, whether reliable sources agree, and whether it hides instructions meant to trick the model.</p>
      <ul className="counts" aria-label="Firewall counts">
        {["passed", "watch", "blocked"].map((s) => (
          <li key={s}><Status kind={s} label={STATUS_LABEL[s]} /> <strong>{fw.counts[s]}</strong> {fw.counts[s] === 1 ? "item" : "items"}</li>
        ))}
      </ul>
      {dataEv && (
        <p className="muted">
          Prices fetched <Time iso={dataEv.prices.fetched_at} />{dataEv.prices.stale && " (saved copy, the live source was down)"}.
          {dataEv.prices.last_price != null && <> Last price Rs {dataEv.prices.last_price}.</>}
        </p>
      )}
      <div className="not-verified">
        <h3>Not verified: blocked ({blocked.length})</h3>
        {blocked.length ? <><p>These never reached a model.</p>{list(blocked)}</> : <p>Nothing was blocked in this run.</p>}
        <h3>Not verified: on watch ({watch.length})</h3>
        {watch.length ? <><p>No reliable source confirms these. The judge treats them as claims, not facts.</p>{list(watch)}</> : <p>Nothing on watch.</p>}
      </div>
      <details>
        <summary>Passed items ({passed.length})</summary>
        {passed.length ? list(passed) : <p>No items passed.</p>}
      </details>
    </section>
  );
}

export function Evidence({ facts, priceFacts }) {
  const good = [...(priceFacts || []), ...facts.filter((f) => f.verified)];
  const bad = facts.filter((f) => !f.verified);
  return (
    <section aria-labelledby="h-evidence">
      <h2 id="h-evidence">Evidence</h2>
      <p>Each fact is matched word for word against its source. Debate arguments cite these facts.</p>
      {good.length === 0 && <p>No verified facts were found in this run.</p>}
      <ul className="plain">
        {good.map((f) => (
          <li key={f.id} id={`fact-${f.id}`} className="card" tabIndex={-1}>
            <p><strong>Fact {f.id}:</strong> {f.fact}</p>
            {f.quote && <blockquote>{f.quote}</blockquote>}
            <p className="muted cites">
              Source: {f.url ? <ExtLink href={f.url}>{f.source || "source"}</ExtLink> : f.source || "unknown"}
              {f.published_at && <>, published <Time iso={f.published_at} /></>}
              {f.tier && <>, {TIERS[f.tier]}</>}
            </p>
          </li>
        ))}
      </ul>
      {bad.length > 0 && (
        <details>
          <summary>Facts that failed the check ({bad.length})</summary>
          <ul>{bad.map((f) => <li key={f.id} id={`fact-${f.id}`}>Fact {f.id} rejected: {f.reason || "could not be verified"}.</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Argument({ a }) {
  return (
    <li className="card" id={`arg-${a.id}`}>
      <p className={a.verified ? undefined : "struck"}><strong>{a.id}:</strong> {a.claim}</p>
      {!a.verified && <p className="struck-note"><Status kind="failed" label="Struck out" /> Struck by the citation checker: {a.reason || "its evidence did not check out"}.</p>}
      <p className="cites">
        Cites:{" "}
        {a.fact_ids.length ? a.fact_ids.map((id, i) => <span key={id}>{i > 0 && ", "}<a href={`#fact-${id}`}>fact {id}</a></span>) : "no facts"}
      </p>
      {a.critiques?.length > 0 && (
        <div className="critique">
          <p><strong>Skeptic's critique:</strong></p>
          <ul>{a.critiques.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
    </li>
  );
}

export function Debate({ args }) {
  const sides = [["bull", "Bull: why it could beat the market"], ["bear", "Bear: why it could lag"], ["skeptic", "Skeptic: risks and doubts"]];
  return (
    <section aria-labelledby="h-debate">
      <h2 id="h-debate">Debate</h2>
      <p>Three analysts argue. Each argument must cite facts, and a checker strikes out any that do not match.</p>
      <div className="grid3">
        {sides.map(([side, title]) => {
          const rows = args.filter((a) => a.side === side);
          return (
            <section key={side} aria-labelledby={`h-${side}`}>
              <h3 id={`h-${side}`}>{title}</h3>
              {rows.length ? <ul className="plain">{rows.map((a) => <Argument key={a.id} a={a} />)}</ul> : <p>No arguments in this run.</p>}
            </section>
          );
        })}
      </div>
    </section>
  );
}

export function Forecast({ result, headingRef }) {
  const f = result.forecast;
  return (
    <section aria-labelledby="h-forecast">
      <h2 id="h-forecast" ref={headingRef} tabIndex={-1}>Forecast</h2>
      <div className="forecast-head">
        <p className="big" aria-hidden="true">{pct(f.probability)}</p>
        <p className="big-cap"><strong>{pct(f.probability)} chance</strong> that {result.name} beats the Nifty 50 over the next 4 weeks. An estimate, not a promise.</p>
      </div>
      <p>
        <strong>Base rate:</strong> in {result.base_rate.windows} past 4-week windows, {result.base_rate.start} to {result.base_rate.end}, {result.name} beat the Nifty 50 in {pct(result.base_rate.p, 0)}. The forecast starts there and moves in small, explained steps.
      </p>
      {f.note && <p className="notice">{f.note}</p>}
      <h3>Adjustments</h3>
      {f.adjustments.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Adjustments table, scrollable">
          <table>
            <caption>How each surviving argument moved the forecast, in percentage points</caption>
            <thead><tr><th scope="col">Argument</th><th scope="col">Points</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              {f.adjustments.map((a) => (
                <tr key={a.argument_id}>
                  <th scope="row">{a.argument_id}</th>
                  <td>{a.points > 0 ? "+" : ""}{a.points}</td>
                  <td>{a.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>No adjustments, so the forecast equals the base rate.</p>}
      <p><strong>Confidence:</strong> {f.confidence}</p>
      {f.summary && <><h3>Summary</h3><p>{f.summary}</p></>}
      {f.what_would_change_my_mind && <><h3>What would change my mind</h3><p>{f.what_would_change_my_mind}</p></>}
      <h3>If this unconfirmed news turns out true</h3>
      {f.if_confirmed.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Unconfirmed news table, scrollable">
          <table>
            <caption>How the forecast would change if each unconfirmed claim were confirmed</caption>
            <thead><tr><th scope="col">Unconfirmed claim</th><th scope="col">Move (points)</th><th scope="col">Forecast then</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              {f.if_confirmed.map((c) => (
                <tr key={c.item_id}>
                  <th scope="row">{c.claim}</th>
                  <td>{c.points > 0 ? "+" : ""}{c.points}</td>
                  <td>{pct(c.probability)}</td>
                  <td>{c.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>No unconfirmed claims affect this forecast.</p>}
      {result.guardrails?.length > 0 && (
        <>
          <h3>Safety checks</h3>
          <p>Some wording was changed or removed because it sounded like a promise or a trade instruction:</p>
          <ul>{result.guardrails.map((g, i) => <li key={i}>{g.field}: {g.issue} ({g.action}).</li>)}</ul>
        </>
      )}
    </section>
  );
}

export function Speech({ summary }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [hi, setHi] = useState({ loading: false, error: null, data: null });
  const [msg, setMsg] = useState("");
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => supported && window.speechSynthesis.cancel(), [supported]);

  const speak = (text, lang) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
    if (voice) u.voice = voice;
    else if (lang === "hi-IN") setMsg("No Hindi voice is installed on this device, so the browser's default voice will try its best.");
    u.onend = () => { setSpeaking(false); setMsg("Finished reading."); };
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
    if (voice || lang !== "hi-IN") setMsg("Reading aloud.");
  };
  const stop = () => { window.speechSynthesis.cancel(); setSpeaking(false); setMsg("Stopped reading."); };
  const explain = async () => {
    setHi({ loading: true, error: null, data: null });
    try {
      setHi({ loading: false, error: null, data: await postJSON("/api/explain", { result: { forecast: { summary } }, lang: "hi" }) });
    } catch (e) {
      setHi({ loading: false, error: e.message, data: null });
    }
  };

  return (
    <section aria-labelledby="h-listen">
      <h2 id="h-listen">Listen, or read in Hindi</h2>
      {supported ? (
        <p className="actions">
          <button type="button" onClick={() => speak(summary, "en-IN")} disabled={!summary}>Read summary aloud</button>
          <button type="button" className="secondary" onClick={stop} disabled={!speaking}>Stop reading</button>
        </p>
      ) : <p className="notice">Your browser does not support reading aloud (speech synthesis). You can still read the summary above.</p>}
      <p className="actions">
        <button type="button" onClick={explain} disabled={!summary || hi.loading}>{hi.loading ? "Translating..." : "Show in Hindi"}</button>
      </p>
      {speaking && <p className="reading" aria-hidden="true">Reading aloud now</p>}
      <p role="status" className="muted">{hi.loading ? "Translating the summary into Hindi." : msg}</p>
      {hi.error && <ErrorBox message={hi.error} onRetry={explain} />}
      {hi.data && (
        <div>
          {!hi.data.ok && <p className="notice">The Hindi version could not be made safely ({hi.data.note}), so this is the English text.</p>}
          <p lang={hi.data.ok ? "hi" : "en"} className="hindi">{hi.data.text}</p>
          {supported && hi.data.ok && (
            <p className="actions"><button type="button" onClick={() => speak(hi.data.text, "hi-IN")}>Read Hindi aloud</button></p>
          )}
        </div>
      )}
    </section>
  );
}

export function Portfolio({ state, onRetry }) {
  const { data: p, loading, error } = state;
  return (
    <section aria-labelledby="h-portfolio">
      <h2 id="h-portfolio">Paper portfolio</h2>
      <p>Pretend money only. It shows how forecasts could become position sizes within safety limits.</p>
      {loading && !p && <p>Loading the portfolio…</p>}
      {error && <ErrorBox message={error} onRetry={onRetry} />}
      {p && (
        <>
          {p.preview && <p className="notice"><Status kind="watch" label="Preview" /> Preview: test run, not saved.</p>}
          <p>Total value: <strong>{rs(p.total_value)}</strong>. Cash: {pct(p.cash_weight)}. Fall from peak: {pct(p.drawdown)}. Mode: {p.risk_mode}.</p>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Positions table, scrollable">
            <table>
              <caption>Positions and the reason for each</caption>
              <thead><tr><th scope="col">Holding</th><th scope="col">Share of portfolio</th><th scope="col">Value</th><th scope="col">Reason</th></tr></thead>
              <tbody>{p.positions.map((r) => <tr key={r.symbol}><th scope="row">{r.name}</th><td>{pct(r.weight)}</td><td>{rs(r.value)}</td><td>{r.why}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Limits table, scrollable">
            <table>
              <caption>Safety limits and whether each one is holding the portfolio back (binding)</caption>
              <thead><tr><th scope="col">Limit</th><th scope="col">Rule</th><th scope="col">Now</th><th scope="col">Binding?</th></tr></thead>
              <tbody>{p.limits.map((l) => (
                <tr key={l.name}><th scope="row">{l.name}</th><td>{l.limit}</td><td>{l.current == null ? "n/a" : pct(l.current)}</td>
                  <td>{l.binding ? <Status kind="watch" label="Yes, binding" /> : <Status kind="passed" label="No" />}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Stress test table, scrollable">
            <table>
              <caption>Stress tests: what a bad market could do to this portfolio</caption>
              <thead><tr><th scope="col">Scenario</th><th scope="col">What it assumes</th><th scope="col">Loss</th><th scope="col">Breaks a drawdown rule?</th></tr></thead>
              <tbody>{p.stress_tests.map((s) => (
                <tr key={s.name}><th scope="row">{s.name}</th><td>{s.description}</td><td>{s.loss_pct.toFixed(1)}% ({rs(s.loss_rs)})</td>
                  <td>{s.breaches_12pct_rule ? "Yes, the 12% rule" : s.breaches_8pct_rule ? "Yes, the 8% rule" : "No"}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p><strong>Value at risk (the loss a bad but normal month could bring):</strong> {p.var_95?.sentence}</p>
          <p className="muted">{p.portfolio_disclaimer || p.disclaimer}</p>
        </>
      )}
    </section>
  );
}

export function TrackRecord({ state }) {
  const { data, loading, error, reload } = state;
  const rows = data?.forecasts || [];
  return (
    <section aria-labelledby="h-track">
      <h2 id="h-track">Track record</h2>
      <p>Forecasts saved from real runs, newest first. Test runs with added items are not listed. Each is checked once its 4 weeks have passed.</p>
      {loading && <p>Loading the track record…</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && !rows.length && <p>No saved forecasts yet.</p>}
      {rows.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Track record table, scrollable">
          <table>
            <caption>Past forecasts</caption>
            <thead><tr><th scope="col">Run at</th><th scope="col">Stock</th><th scope="col">Forecast</th><th scope="col">Base rate</th><th scope="col">Checked after</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><th scope="row"><Time iso={r.run_at} /></th><td>{r.symbol}</td><td>{pct(r.probability)}</td><td>{pct(r.base_rate, 0)}</td><td>{r.horizon_end}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
