import { useEffect, useState } from "react";
import { useLang, useT } from "./i18n.js";
import { Define, ErrorBox, ExtLink, Status, Time, pct, rs } from "./util.jsx";

function FeedItem({ it, fresh }) {
  const t = useT();
  return (
    <li className="card">
      <p className="item-head">
        <Status kind={it.status} label={t(it.status)} />{" "}
        <strong>{it.title || t("untitled")}</strong>
      </p>
      <dl className="meta">
        <div><dt>{t("m.source")}</dt><dd>{it.source || t("unknown")}{it.url && <> (<ExtLink href={it.url}>{t("original")}</ExtLink>)</>}</dd></div>
        <div><dt>{t("m.reliable")}</dt><dd>{t("tier." + (it.tier || 0))}</dd></div>
        <div><dt>{t("m.published")}</dt><dd><Time iso={it.published_at} /></dd></div>
        <div><dt>{t("m.fetched")}</dt><dd>{fresh.fetched_at ? <Time iso={fresh.fetched_at} /> : t("na")}{fresh.stale && t("fw.stale")}</dd></div>
      </dl>
      {it.reasons?.length > 0 && <p><strong>{t("why")}</strong> {it.reasons.join(" ")}</p>}
      {it.status === "watch" && it.claim && <p><strong>{t("claim")}</strong> {it.claim}</p>}
      {it.status === "blocked" && it.preview && <p className="muted">{t("preview.p", { p: it.preview })}</p>}
    </li>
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
  const list = (rows) => <ul className="plain">{rows.map((it) => <FeedItem key={it.id} it={it} fresh={freshOf(it)} />)}</ul>;
  const blocked = group("blocked"), watch = group("watch"), passed = group("passed");
  return (
    <section aria-labelledby="h-firewall">
      <h2 id="h-firewall">{t("h.firewall")}</h2>
      <p>{t("fw.p")}</p>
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
      <p>{t("ev.p")}</p>
      {good.length === 0 && <p>{t("ev.none")}</p>}
      <ul className="plain">
        {good.map((f) => (
          <li key={f.id} id={`fact-${f.id}`} className="card" tabIndex={-1}>
            <p><strong>{t("fact", { id: f.id })}</strong> {f.fact}</p>
            {f.quote && <blockquote>{f.quote}</blockquote>}
            <p className="muted cites">
              {t("ev.src")} {f.url ? <ExtLink href={f.url}>{f.source || t("m.source")}</ExtLink> : f.source || t("unknown")}
              {f.published_at && <>{t("ev.published")}<Time iso={f.published_at} /></>}
              {f.tier && <>, {t("tier." + f.tier)}</>}
            </p>
          </li>
        ))}
      </ul>
      {bad.length > 0 && (
        <details>
          <summary>{t("ev.bad", { n: bad.length })}</summary>
          <ul>{bad.map((f) => <li key={f.id} id={`fact-${f.id}`}>{t("ev.rejected", { id: f.id, r: f.reason || t("ev.unverified") })}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Argument({ a }) {
  const t = useT();
  return (
    <li className="card" id={`arg-${a.id}`}>
      <p className={a.verified ? undefined : "struck"}><strong>{a.id}:</strong> {a.claim}</p>
      {!a.verified && <p className="struck-note"><Status kind="failed" label={t("struck")} /> {t("struck.by", { r: a.reason || t("struck.default") })}</p>}
      <p className="cites">
        {t("cites")}{" "}
        {a.fact_ids.length ? a.fact_ids.map((id, i) => <span key={id}>{i > 0 && ", "}<a href={`#fact-${id}`}>{t("cites.fact", { id })}</a></span>) : t("cites.none")}
      </p>
      {a.critiques?.length > 0 && (
        <div className="critique">
          <p><strong>{t("critique")}</strong></p>
          <ul>{a.critiques.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
    </li>
  );
}

export function Debate({ args }) {
  const t = useT();
  return (
    <section aria-labelledby="h-debate">
      <h2 id="h-debate">{t("h.debate")}</h2>
      <p>{t("debate.p")}</p>
      <div className="grid3">
        {["bull", "bear", "skeptic"].map((side) => {
          const rows = args.filter((a) => a.side === side);
          return (
            <section key={side} aria-labelledby={`h-${side}`}>
              <h3 id={`h-${side}`}>{t("side." + side)}</h3>
              {rows.length ? <ul className="plain">{rows.map((a) => <Argument key={a.id} a={a} />)}</ul> : <p>{t("debate.none")}</p>}
            </section>
          );
        })}
      </div>
    </section>
  );
}

export function Forecast({ result, headingRef, hi }) {
  const t = useT();
  const lang = useLang();
  const f = result.forecast;
  const showHi = lang === "hi" && hi.data?.ok;
  return (
    <section aria-labelledby="h-forecast">
      <h2 id="h-forecast" ref={headingRef} tabIndex={-1}>{t("h.forecast")}</h2>
      <div className="forecast-head">
        <p className="big" aria-hidden="true">{pct(f.probability)}</p>
        <p className="big-cap"><strong>{t("fc.chance", { p: pct(f.probability) })}</strong> {t("fc.cap", { n: result.name })}</p>
      </div>
      <p>
        <strong>{t("base.rate")}</strong> {t("fc.base", { w: result.base_rate.windows, a: result.base_rate.start, b: result.base_rate.end, n: result.name, p: pct(result.base_rate.p, 0) })}
      </p>
      <Define k="base" />
      {f.note && <p className="notice">{f.note}</p>}
      <h3>{t("adjustments")}</h3>
      {f.adjustments.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("adj.table")}>
          <table>
            <caption>{t("adj.cap")}</caption>
            <thead><tr><th scope="col">{t("adj.arg")}</th><th scope="col">{t("adj.pts")}</th><th scope="col">{t("adj.reason")}</th></tr></thead>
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
      ) : <p>{t("adj.none")}</p>}
      <p><strong>{t("confidence")}</strong> {f.confidence}</p>
      {f.summary && (
        <>
          <h3>{t("summary")}</h3>
          {lang === "hi" && hi.loading && <p>{t("summary.hi.wait")}</p>}
          {lang === "hi" && (hi.error || (hi.data && !hi.data.ok)) && <p className="notice">{t("summary.hi.fail")}</p>}
          <p lang={showHi ? "hi" : undefined}>{showHi ? hi.data.text : f.summary}</p>
        </>
      )}
      {f.what_would_change_my_mind && <><h3>{t("mind")}</h3><p>{f.what_would_change_my_mind}</p></>}
      <h3>{t("h.ifc")}</h3>
      {f.if_confirmed.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("ifc.table")}>
          <table>
            <caption>{t("ifc.cap")}</caption>
            <thead><tr><th scope="col">{t("ifc.claim")}</th><th scope="col">{t("ifc.move")}</th><th scope="col">{t("ifc.then")}</th><th scope="col">{t("adj.reason")}</th></tr></thead>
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
      ) : <p>{t("ifc.none")}</p>}
      {result.guardrails?.length > 0 && (
        <>
          <h3>{t("safety")}</h3>
          <p>{t("safety.p")}</p>
          <ul>{result.guardrails.map((g, i) => <li key={i}>{g.field}: {g.issue} ({g.action}).</li>)}</ul>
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
  const { data: p, loading, error } = state;
  return (
    <section aria-labelledby="h-portfolio">
      <h2 id="h-portfolio">{t("h.portfolio")}</h2>
      <p>{t("pf.p")}</p>
      {loading && !p && <p>{t("loading.pf")}</p>}
      {error && <ErrorBox message={error} onRetry={onRetry} />}
      {p && (
        <>
          {p.preview && <p className="notice"><Status kind="watch" label={t("preview")} /> {t("pf.preview")}</p>}
          <p>{t("pf.total")} <strong>{rs(p.total_value)}</strong>. {t("pf.cash")} {pct(p.cash_weight)}. {t("pf.fall")} {pct(p.drawdown)}. {t("pf.mode")} {p.risk_mode}.</p>
          <Define k="drawdown" />
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("pos.table")}>
            <table>
              <caption>{t("pos.cap")}</caption>
              <thead><tr><th scope="col">{t("pos.holding")}</th><th scope="col">{t("pos.share")}</th><th scope="col">{t("pos.value")}</th><th scope="col">{t("pos.reason")}</th></tr></thead>
              <tbody>{p.positions.map((r) => <tr key={r.symbol}><th scope="row">{r.name}</th><td>{pct(r.weight)}</td><td>{rs(r.value)}</td><td>{r.why}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("lim.table")}>
            <table>
              <caption>{t("lim.cap")}</caption>
              <thead><tr><th scope="col">{t("lim.limit")}</th><th scope="col">{t("lim.rule")}</th><th scope="col">{t("lim.now")}</th><th scope="col">{t("lim.binding")}</th></tr></thead>
              <tbody>{p.limits.map((l) => (
                <tr key={l.name}><th scope="row">{l.name}</th><td>{l.limit}</td><td>{l.current == null ? "n/a" : pct(l.current)}</td>
                  <td>{l.binding ? <Status kind="watch" label={t("lim.yes")} /> : <Status kind="passed" label={t("lim.no")} />}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t("str.table")}>
            <table>
              <caption>{t("str.cap")}</caption>
              <thead><tr><th scope="col">{t("str.scn")}</th><th scope="col">{t("str.assume")}</th><th scope="col">{t("str.loss")}</th><th scope="col">{t("str.breaks")}</th></tr></thead>
              <tbody>{p.stress_tests.map((s) => (
                <tr key={s.name}><th scope="row">{s.name}</th><td>{s.description}</td><td>{s.loss_pct.toFixed(1)}% ({rs(s.loss_rs)})</td>
                  <td>{s.breaches_12pct_rule ? t("str.12") : s.breaches_8pct_rule ? t("str.8") : t("str.no")}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p><strong>{t("var")}</strong> {p.var_95?.sentence}</p>
          <Define k="var" />
          <p className="muted">{p.portfolio_disclaimer || p.disclaimer}</p>
        </>
      )}
    </section>
  );
}

export function TrackRecord({ state }) {
  const t = useT();
  const { data, loading, error, reload } = state;
  const rows = data?.forecasts || [];
  return (
    <section aria-labelledby="h-track">
      <h2 id="h-track">{t("h.track")}</h2>
      <p>{t("tr.p")}</p>
      {loading && <p>{t("loading.tr")}</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && !rows.length && <p>{t("tr.none")}</p>}
      {rows.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t("tr.table")}>
          <table>
            <caption>{t("tr.cap")}</caption>
            <thead><tr><th scope="col">{t("tr.run")}</th><th scope="col">{t("tr.stock")}</th><th scope="col">{t("tr.fc")}</th><th scope="col">{t("tr.base")}</th><th scope="col">{t("tr.checked")}</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><th scope="row"><Time iso={r.run_at} /></th><td>{r.symbol}</td><td>{pct(r.probability)}</td><td>{pct(r.base_rate, 0)}</td><td>{r.horizon_end}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
