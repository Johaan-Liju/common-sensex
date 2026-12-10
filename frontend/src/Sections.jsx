import { useEffect, useState } from "react";
import { useLang, useT } from "./i18n.js";

const STR_CONF = ["low", "medium", "high"]; // agents.py clamps confidence to these
import { Link } from "./router.jsx";
import { Define, ErrorBox, ExtLink, Loc, Mixed, Status, Time, pct, rs } from "./util.jsx";

function FeedItem({ it, fresh }) {
  const t = useT();
  return (
    <li className="card">
      <p className="item-head">
        <Status kind={it.status} label={t(it.status)} />{" "}
        <strong>{it.title ? <span lang="en">{it.title}</span> : t("untitled")}</strong>
      </p>
      <dl className="meta">
        <div><dt>{t("m.source")}</dt><dd>{it.source ? <span lang="en">{it.source}</span> : t("unknown")}{it.url && <> (<ExtLink href={it.url}>{t("original")}</ExtLink>)</>}</dd></div>
        <div><dt>{t("m.reliable")}</dt><dd>{t("tier." + (it.tier || 0))}</dd></div>
        <div><dt>{t("m.published")}</dt><dd><Time iso={it.published_at} /></dd></div>
        <div><dt>{t("m.fetched")}</dt><dd>{fresh.fetched_at ? <Time iso={fresh.fetched_at} /> : t("na")}{fresh.stale && t("fw.stale")}</dd></div>
      </dl>
      {it.reasons?.length > 0 && <p><strong>{t("why")}</strong> <span lang="en">{it.reasons.join(" ")}</span></p>}
      {it.status === "watch" && it.claim && <p><strong>{t("claim")}</strong> <span lang="en">{it.claim}</span></p>}
      {it.status === "blocked" && it.preview && <p className="muted"><Mixed k="preview.p" slot="p" en={it.preview} /></p>}
    </li>
  );
}

/** Company header: shown as soon as the data event arrives. */
export function StockHeader({ stock, symbol, prices }) {
  const t = useT();
  const lang = useLang();
  const ch = prices?.change_1d_pct;
  const move = ch == null ? null : ch > 0 ? ["▲", t("stk.up", { p: ch.toFixed(1) })] : ch < 0 ? ["▼", t("stk.down", { p: Math.abs(ch).toFixed(1) })] : [null, t("stk.flat")];
  return (
    <section id="stock" aria-labelledby="h-stock">
      <h2 id="h-stock"><span lang="en">{stock?.name || symbol} ({symbol})</span></h2>
      <dl className="meta">
        {stock?.sector && <div><dt>{t("stk.sector")}</dt><dd lang="en">{stock.sector}</dd></div>}
        <div><dt>{t("stk.last")}</dt><dd>{rs(prices?.last_price, lang)}</dd></div>
        {move && <div><dt>{t("stk.change")}</dt><dd>{move[0] && <span aria-hidden="true">{move[0]} </span>}{move[1]}</dd></div>}
        <div><dt>{t("fw.prices")}</dt><dd><Time iso={prices?.fetched_at} />{prices?.stale && t("fw.stale")}</dd></div>
      </dl>
    </section>
  );
}

// Scorecard thresholds in one place: verified facts for Strong / Some, and whole percentage points either side of the base rate.
export const SCORE = { strong: 5, some: 2, points: 3 };

export function Scorecard({ fw, facts, args, result, portfolio, headingRef }) {
  const t = useT();
  const lang = useLang();
  const c = fw.counts;
  const okFacts = facts.filter((f) => f.verified).length + (result.price_facts?.length || 0);
  const verified = (side) => args.filter((a) => a.side === side && a.verified).length;
  const bull = verified("bull"), bear = verified("bear");
  const f = result.forecast;
  const [fp, bp] = [Math.round(f.probability * 100), Math.round(result.base_rate.p * 100)];
  const diff = fp - bp;
  const known = STR_CONF.includes(f.confidence);
  const p = portfolio;
  const rows = [
    { id: "safety", to: "/results/firewall",
      kind: c.blocked > 0 ? "blocked" : c.watch > 0 ? "watch" : "passed",
      word: t(c.blocked > 0 ? "sc.r.threats" : c.watch > 0 ? "sc.r.unconf" : "sc.r.clean"),
      text: t("sc.s.safety", { b: c.blocked, w: c.watch, p: c.passed }) },
    { id: "evidence", to: "/results/evidence",
      kind: okFacts >= SCORE.strong ? "passed" : okFacts >= SCORE.some ? "watch" : "blocked",
      word: t(okFacts >= SCORE.strong ? "sc.r.strong" : okFacts >= SCORE.some ? "sc.r.some" : "sc.r.thin"),
      text: t("sc.s.evidence", { v: okFacts, r: facts.filter((x) => !x.verified).length }) },
    // Direction words are neutral: a lean is not good or bad news, so they use the grey tag.
    { id: "debate", to: "/results/debate", kind: "waiting",
      word: t(bull > bear ? "sc.r.pos" : bull < bear ? "sc.r.neg" : "sc.r.bal"),
      text: t("sc.s.debate", { b: bull, r: bear, s: args.filter((a) => !a.verified).length }) },
    { id: "forecast", to: "/results/forecast", kind: "waiting",
      word: t(diff > SCORE.points ? "sc.r.above" : diff < -SCORE.points ? "sc.r.below" : "sc.r.near"),
      text: t(known ? "sc.s.forecast" : "sc.s.forecast.nc", { p: `${fp}%`, b: `${bp}%`, d: `${diff > 0 ? "+" : ""}${diff}`, c: known ? t("conf." + f.confidence) : "" }) },
    { id: "risk", to: "/portfolio",
      kind: !p ? "waiting" : p.risk_mode === "normal" ? "passed" : "watch",
      word: !p ? t("na") : ["normal", "half", "cash"].includes(p.risk_mode) ? t({ normal: "sc.r.normal", half: "sc.r.half", cash: "sc.r.cash" }[p.risk_mode]) : p.risk_mode,
      text: p ? t("sc.s.risk", { d: pct(p.drawdown, 1, lang), c: pct(p.cash_weight, 0, lang) }) : t("sc.s.risk.none") },
  ];
  return (
    <section aria-labelledby="h-scorecard">
      <h2 id="h-scorecard" ref={headingRef} tabIndex={-1}>{t("h.scorecard")}</h2>
      <ul className="score">
        {rows.map((r) => {
          const area = t("sc." + r.id);
          return (
            <li key={r.id} className="score-row">
              <strong>{area}</strong>
              <span><Status kind={r.kind} label={r.word} /></span>
              <span>{r.text}</span>
              <span className="score-link"><Link to={r.to}>{t("sc.see")}<span className="sr-only"> {area}</span></Link></span>
            </li>
          );
        })}
      </ul>
      <p className="muted">{t("sc.foot")}</p>
    </section>
  );
}

export function Firewall({ fw, dataEv }) {
  const t = useT();
  const items = fw.items;
  const freshOf = (it) => {
    if (it.kind === "user") return { fetched_at: null, stale: false };
    return dataEv?.sources?.[it.kind === "filing" ? "filings" : "news"] || {};
  };
  const group = (s) => items.filter((i) => i.status === s);
  const list = (rows) => <ul className="plain feed">{rows.map((it) => <FeedItem key={it.id} it={it} fresh={freshOf(it)} />)}</ul>;
  const blocked = group("blocked"), watch = group("watch"), passed = group("passed");
  return (
    <section aria-labelledby="h-firewall">
      <h2 id="h-firewall">{t("h.firewall")}</h2>
      <ul className="counts" aria-label={t("fw.counts")}>
        {["passed", "watch", "blocked"].map((s) => (
          <li key={s}><Status kind={s} label={t(s)} /> <strong>{fw.counts[s]}</strong> {t(fw.counts[s] === 1 ? "item" : "items")}</li>
        ))}
      </ul>
      <Define k="tier" />
      <Define k="corr" />
      {dataEv && (
        <p className="muted">
          {t("fw.prices")} <Time iso={dataEv.prices.fetched_at} />{dataEv.prices.stale && t("fw.stale")}.
          {dataEv.prices.last_price != null && <> {t("fw.last", { p: dataEv.prices.last_price })}</>}
        </p>
      )}
      <div className="not-verified">
        <h3>{t("fw.blocked", { n: blocked.length })}</h3>
        {blocked.length ? <><p>{t("fw.blocked.p")}</p>{list(blocked)}</> : <p>{t("fw.blocked.none")}</p>}
        <h3>{t("fw.watch", { n: watch.length })}</h3>
        {watch.length ? <><p>{t("fw.watch.p")}</p>{list(watch)}</> : <p>{t("fw.watch.none")}</p>}
      </div>
      <details>
        <summary>{t("fw.passed", { n: passed.length })}</summary>
        {passed.length ? list(passed) : <p>{t("fw.passed.none")}</p>}
      </details>
    </section>
  );
}

export function Evidence({ facts, priceFacts }) {
  const t = useT();
  const good = [...(priceFacts || []), ...facts.filter((f) => f.verified)];
  const bad = facts.filter((f) => !f.verified);
  return (
    <section aria-labelledby="h-evidence">
      <h2 id="h-evidence">{t("h.evidence")}</h2>
      {good.length === 0 && <p>{t("ev.none")}</p>}
      <ul className="plain facts">
        {good.map((f) => (
          <li key={f.id} id={`fact-${f.id}`} className="card" tabIndex={-1}>
            <p><strong>{t("fact", { id: f.id })}</strong> <span lang="en">{f.fact}</span></p>
            {f.quote && <blockquote lang="en">{f.quote}</blockquote>}
            <p className="muted cites">
              {t("ev.src")} {f.url ? <ExtLink href={f.url}>{f.source ? <span lang="en">{f.source}</span> : t("m.source")}</ExtLink> : f.source ? <span lang="en">{f.source}</span> : t("unknown")}
              {f.published_at && <>{t("ev.published")}<Time iso={f.published_at} /></>}
              {f.tier && <>, {t("tier." + f.tier)}</>}
            </p>
          </li>
        ))}
      </ul>
      {bad.length > 0 && (
        <details>
          <summary>{t("ev.bad", { n: bad.length })}</summary>
          <ul>{bad.map((f) => <li key={f.id} id={`fact-${f.id}`}><Mixed k="ev.rejected" v={{ id: f.id }} en={f.reason || t("ev.unverified")} /></li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Argument({ a }) {
  const t = useT();
  return (
    <li className="card" id={`arg-${a.id}`}>
      <p className={a.verified ? undefined : "struck"}><strong>{a.id}:</strong> <span lang="en">{a.claim}</span></p>
      {!a.verified && <p className="struck-note"><Status kind="failed" label={t("struck")} /> <Mixed k="struck.by" en={a.reason || t("struck.default")} /></p>}
      <p className="cites">
        {t("cites")}{" "}
        {a.fact_ids.length ? a.fact_ids.map((id, i) => <span key={id}>{i > 0 && ", "}<Link to={`/results/evidence#fact-${id}`}>{t("cites.fact", { id })}</Link></span>) : t("cites.none")}
      </p>
      {a.critiques?.length > 0 && (
        <div className="critique">
          <p><strong>{t("critique")}</strong></p>
          <ul>{a.critiques.map((c, i) => <li key={i} lang="en">{c}</li>)}</ul>
        </div>
      )}
    </li>
  );
}

export function Debate({ args }) {
  const t = useT();
  const box = (side) => {
    const rows = args.filter((a) => a.side === side);
    return (
      <section key={side} className={`case case-${side}`} aria-labelledby={`h-${side}`}>
        <h3 id={`h-${side}`}>{t("side." + side)}</h3>
        {rows.length ? <ul className="plain">{rows.map((a) => <Argument key={a.id} a={a} />)}</ul> : <p>{t("debate.none")}</p>}
      </section>
    );
  };
  return (
    <section aria-labelledby="h-debate">
      <h2 id="h-debate">{t("h.debate")}</h2>
      <div className="pair">{box("bull")}{box("bear")}</div>
      {box("skeptic")}
    </section>
  );
}

/** The headline: big figure, one plain sentence, and the gauge against the historical base rate. */
export function Verdict({ result }) {
  const t = useT();
  const lang = useLang();
  const f = result.forecast;
  return (
    <>
      <div className="forecast-head">
        <p className="big" aria-hidden="true">{pct(f.probability, 1, lang)}</p>
        <p className="big-cap"><strong>{t("fc.chance", { p: pct(f.probability, 1, lang) })}</strong> {t("fc.cap", { n: result.name })}</p>
      </div>
      <div className="gauge" aria-hidden="true">
        <div className="gauge-track">
          <div className="gauge-fill" style={{ width: `${Math.min(100, Math.max(0, f.probability * 100))}%` }} />
          <span className="gauge-tick" style={{ left: `${result.base_rate.p * 100}%` }} />
        </div>
        <span className="gauge-label" style={{ left: `${result.base_rate.p * 100}%` }}>{t("gauge.base", { p: pct(result.base_rate.p, 0, lang) })}</span>
      </div>
    </>
  );
}

export function Forecast({ result, hi }) {
  const t = useT();
  const lang = useLang();
  const f = result.forecast;
  const showHi = lang === "hi" && hi.data?.ok;
  return (
    <section aria-labelledby="h-forecast">
      <h2 id="h-forecast">{t("h.forecast")}</h2>
      <Verdict result={result} />
      <p>
        <strong>{t("base.rate")}</strong> {t("fc.base", { w: result.base_rate.windows, a: result.base_rate.start, b: result.base_rate.end, n: result.name, p: pct(result.base_rate.p, 0, lang) })}
      </p>
      <Define k="base" />
      {f.note && <p className="notice" lang="en">{f.note}</p>}
      <h3>{t("adjustments")}</h3>
      {f.adjustments.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("adj.table")}>
          <table>
            <caption>{t("adj.cap")}</caption>
            <thead><tr><th scope="col">{t("adj.arg")}</th><th scope="col" className="num">{t("adj.pts")}</th><th scope="col">{t("adj.reason")}</th></tr></thead>
            <tbody>
              {f.adjustments.map((a) => (
                <tr key={a.argument_id}>
                  <th scope="row">{a.argument_id}</th>
                  <td className="num">{a.points > 0 ? "+" : ""}{a.points}</td>
                  <td lang="en">{a.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>{t("adj.none")}</p>}
      <p><strong>{t("confidence")}</strong> {STR_CONF.includes(f.confidence) ? t("conf." + f.confidence) : <span lang="en">{f.confidence}</span>}</p>
      {f.summary && (
        <>
          <h3>{t("summary")}</h3>
          {lang === "hi" && hi.loading && <p>{t("summary.hi.wait")}</p>}
          {lang === "hi" && (hi.error || (hi.data && !hi.data.ok)) && <p className="notice">{t("summary.hi.fail")}</p>}
          <p lang={showHi ? "hi" : "en"}>{showHi ? hi.data.text : f.summary}</p>
        </>
      )}
      {f.what_would_change_my_mind && <><h3>{t("mind")}</h3><p lang="en">{f.what_would_change_my_mind}</p></>}
      <h3>{t("h.ifc")}</h3>
      {f.if_confirmed.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("ifc.table")}>
          <table>
            <caption>{t("ifc.cap")}</caption>
            <thead><tr><th scope="col">{t("ifc.claim")}</th><th scope="col" className="num">{t("ifc.move")}</th><th scope="col" className="num">{t("ifc.then")}</th><th scope="col">{t("adj.reason")}</th></tr></thead>
            <tbody>
              {f.if_confirmed.map((c) => (
                <tr key={c.item_id}>
                  <th scope="row" lang="en">{c.claim}</th>
                  <td className="num">{c.points > 0 ? "+" : ""}{c.points}</td>
                  <td className="num">{pct(c.probability, 1, lang)}</td>
                  <td lang="en">{c.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>{t("ifc.none")}</p>}
      {result.guardrails?.length > 0 && (
        <>
          <h3>{t("safety")}</h3>
          <p>{t("safety.p")}</p>
          <ul>{result.guardrails.map((g, i) => <li key={i} lang="en">{g.field}: {g.issue} ({g.action}).</li>)}</ul>
        </>
      )}
    </section>
  );
}

export function Speech({ summary, hi, explain }) {
  const t = useT();
  const lang = useLang();
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [msg, setMsg] = useState("");
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => supported && window.speechSynthesis.cancel(), [supported]);

  const speak = (text, l) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = l;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(l.slice(0, 2)));
    if (voice) u.voice = voice;
    else if (l === "hi-IN") setMsg(t("listen.novoice"));
    u.onend = () => { setSpeaking(false); setMsg(t("listen.finished")); };
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
    if (voice || l !== "hi-IN") setMsg(t("listen.on"));
  };
  const stop = () => { window.speechSynthesis.cancel(); setSpeaking(false); setMsg(t("listen.stopped")); };

  return (
    <section aria-labelledby="h-listen">
      <h2 id="h-listen">{t("h.listen")}</h2>
      {supported ? (
        <p className="actions">
          <button type="button" onClick={() => speak(lang === "hi" && hi.data?.ok ? hi.data.text : summary, lang === "hi" && hi.data?.ok ? "hi-IN" : "en-IN")} disabled={!summary}>{t("listen.read")}</button>
          <button type="button" className="secondary" onClick={stop} disabled={!speaking}>{t("listen.stop")}</button>
        </p>
      ) : <p className="notice">{t("listen.nosupport")}</p>}
      <p className="actions">
        <button type="button" onClick={explain} disabled={!summary || hi.loading}>{hi.loading ? t("listen.translating") : t("listen.hi")}</button>
      </p>
      {speaking && <p className="reading" aria-hidden="true">{t("listen.reading")}</p>}
      <p role="status" className="muted">{hi.loading ? t("listen.translating.s") : msg}</p>
      {hi.error && <ErrorBox message={hi.error} onRetry={explain} />}
      {hi.data && (
        <div>
          {!hi.data.ok && <p className="notice">{t("listen.unsafe", { n: hi.data.note })}</p>}
          <p lang={hi.data.ok ? "hi" : "en"} className="hindi">{hi.data.text}</p>
          {supported && hi.data.ok && (
            <p className="actions"><button type="button" onClick={() => speak(hi.data.text, "hi-IN")}>{t("listen.hi.read")}</button></p>
          )}
        </div>
      )}
    </section>
  );
}

export function Portfolio({ state, onRetry }) {
  const t = useT();
  const lang = useLang();
  const { data: p, loading, error } = state;
  return (
    <section>
      {loading && !p && <p>{t("loading.pf")}</p>}
      {error && <ErrorBox message={error} onRetry={onRetry} />}
      {p && (
        <>
          {p.preview && <p className="notice"><Status kind="watch" label={t("preview")} /> {t("pf.preview")}</p>}
          <dl className="stats">
            <div><dt>{t("pf.total").replace(/[:：]$/, "")}</dt><dd>{rs(p.total_value, lang)}</dd></div>
            <div><dt>{t("pf.cash").replace(/[:：]$/, "")}</dt><dd>{pct(p.cash_weight, 1, lang)}</dd></div>
            <div><dt>{t("pf.fall").replace(/[:：]$/, "")}</dt><dd>{pct(p.drawdown, 1, lang)}</dd></div>
            <div><dt>{t("pf.mode").replace(/[:：]$/, "")}</dt><dd><Loc kind="mode" s={p.risk_mode} /></dd></div>
          </dl>
          <Define k="drawdown" />
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("pos.table")}>
            <table>
              <caption>{t("pos.cap")}</caption>
              <thead><tr><th scope="col">{t("pos.holding")}</th><th scope="col" className="num">{t("pos.share")}</th><th scope="col" className="num">{t("pos.value")}</th><th scope="col">{t("pos.reason")}</th></tr></thead>
              <tbody>{p.positions.map((r) => <tr key={r.symbol}><th scope="row" lang="en">{r.name}</th><td className="num">{pct(r.weight, 1, lang)}</td><td className="num">{rs(r.value, lang)}</td><td><Loc kind="why" s={r.why} /></td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("lim.table")}>
            <table>
              <caption>{t("lim.cap")}</caption>
              <thead><tr><th scope="col">{t("lim.limit")}</th><th scope="col">{t("lim.rule")}</th><th scope="col" className="num">{t("lim.now")}</th><th scope="col">{t("lim.binding")}</th></tr></thead>
              <tbody>{p.limits.map((l) => (
                <tr key={l.name}><th scope="row"><Loc kind="limitName" s={l.name} /></th><td><Loc kind="limitRule" s={l.limit} /></td><td className="num">{pct(l.current, 1, lang)}</td>
                  <td>{l.binding ? <Status kind="watch" label={t("lim.yes")} /> : <Status kind="passed" label={t("lim.no")} />}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("str.table")}>
            <table>
              <caption>{t("str.cap")}</caption>
              <thead><tr><th scope="col">{t("str.scn")}</th><th scope="col">{t("str.assume")}</th><th scope="col" className="num">{t("str.loss")}</th><th scope="col">{t("str.breaks")}</th></tr></thead>
              <tbody>{p.stress_tests.map((s) => (
                <tr key={s.name}><th scope="row"><Loc kind="name" s={s.name} /> <span className="muted">({t("kind." + s.kind)})</span></th><td><Loc kind="desc" s={s.description} /></td><td className="num">{s.loss_pct.toFixed(1)}% ({rs(s.loss_rs, lang)})</td>
                  <td>{s.breaches_12pct_rule ? t("str.12") : s.breaches_8pct_rule ? t("str.8") : t("str.no")}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p><strong>{t("var")}</strong> <Loc kind="var" s={p.var_95?.sentence} extra={p.var_95?.rupees != null ? Math.round(p.var_95.rupees).toLocaleString("en-IN") : null} /></p>
          <Define k="var" />
          <p className="muted"><Loc kind="disclaimer" s={p.portfolio_disclaimer || p.disclaimer} /></p>
        </>
      )}
    </section>
  );
}

export function TrackRecord({ state }) {
  const t = useT();
  const lang = useLang();
  const { data, loading, error, reload } = state;
  const rows = data?.forecasts || [];
  return (
    <section>
      {loading && <p>{t("loading.tr")}</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && !rows.length && <p>{t("tr.none")}</p>}
      {rows.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("tr.table")}>
          <table>
            <caption>{t("tr.cap")}</caption>
            <thead><tr><th scope="col">{t("tr.run")}</th><th scope="col">{t("tr.stock")}</th><th scope="col" className="num">{t("tr.fc")}</th><th scope="col" className="num">{t("tr.base")}</th><th scope="col">{t("tr.checked")}</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><th scope="row"><Time iso={r.run_at} /></th><td lang="en">{r.symbol}</td><td className="num">{pct(r.probability, 1, lang)}</td><td className="num">{pct(r.base_rate, 0, lang)}</td><td>{r.horizon_end}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
