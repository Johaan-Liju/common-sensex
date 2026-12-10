import { useCallback, useEffect, useRef, useState } from "react";
import { postJSON, streamAnalyze } from "./sse.js";
import { LangCtx, useT } from "./i18n.js";
import { useFetch } from "./useFetch.js";
import { ErrorBox, STAGES, Status } from "./util.jsx";
import { Debate, Evidence, Firewall, Forecast, Portfolio, Scorecard, Speech, StockHeader, TrackRecord, Verdict } from "./Sections.jsx";
import { Help, Home, NotFound, Page, PrevNext, SUB, SubNav } from "./Pages.jsx";
import { Link, PathCtx, go, usePath } from "./router.jsx";

const MAX_ITEMS = 5;
const NO_HI = { for: null, loading: false, error: null, data: null };
let ownSeq = 0; // keys for the judge's own items (randomUUID needs https)
const EMPTY_RUN = { status: "idle", stages: {}, symbol: null, dataEv: null, fw: null, facts: null, args: null, result: null, error: null };


function Field({ id, label, required, error, hint, children }) {
  const t = useT();
  const described = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label} <span className="req">{required ? t("required") : t("optional")}</span></label>
      {hint && <p id={`${id}-hint`} className="muted hint">{hint}</p>}
      {children({ "aria-describedby": described, "aria-invalid": error ? "true" : undefined })}
      {error && <p id={`${id}-err`} className="field-error"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M12 3L2 21h20z M12 10v5 M12 18v.5" /></svg><span>{t("error", { m: error })}</span></p>}
    </div>
  );
}

function Switch({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="switch">
      {options.map(([v, text, name]) => (
        <button key={v} type="button" className="secondary" aria-pressed={value === v} onClick={() => onChange(v)} lang={name ? undefined : v}>{text}{name && <span className="sr-only"> {name}</span>}</button>
      ))}
    </div>
  );
}

function liveText(t, live, clock) {
  if (!live) return "";
  if (live.k === "live.stage") return t(live.k, { s: t("stage." + live.stage) });
  if (live.k === "live.done") return t(live.k, { c: clock(live.sec) });
  return t(live.k, live.v);
}

function stepInfo(run) {
  const st = (k) => run.stages[k] || "waiting";
  const failed = STAGES.findIndex((k) => st(k) === "failed");
  const current = failed < 0 ? STAGES.findIndex((k) => st(k) === "running") : -1;
  const allDone = STAGES.every((k) => st(k) === "done");
  const at = failed >= 0 ? failed : current >= 0 ? current : STAGES.findIndex((k) => st(k) !== "done");
  return { st, failed, current, allDone, at, total: STAGES.length };
}

/** Step indicator, adapted from the U.S. Web Design System (CC0): segments, a header line, and the state as words. */
function Steps({ run }) {
  const t = useT();
  const { st, failed, current, allDone, at, total } = stepInfo(run);
  const head = allDone ? t("step.done", { total }) : t(failed >= 0 ? "step.fail" : "step.hdr", { n: at + 1, total, s: t("stage." + STAGES[at]) });
  return (
    <div>
      <p className="steps-head"><strong>{head}</strong></p>
      <ol className="steps" aria-label={t("step.label")}>
        {STAGES.map((k, i) => {
          const s = st(k);
          return (
            <li key={k} className={`steps-seg steps-${s}`} aria-current={i === current ? "step" : undefined}>
              <span className="steps-bar" aria-hidden="true" />
              <span className="steps-text"><span>{t("stage." + k)}</span><Status kind={s} label={t("st." + s)} /></span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Progress({ run, live, elapsed, onRetry }) {
  const t = useT();
  const clock = (s) => t("clock", { m: Math.floor(s / 60), s: String(s % 60).padStart(2, "0") });
  const running = run.status === "running";
  return (
    <section id="progress" aria-labelledby="h-progress">
      <h2 id="h-progress">{t("h.progress")}</h2>
      <p role="status" className="sr-only">{liveText(t, live, clock)}</p>
      <p>{t("elapsed")} <strong>{clock(elapsed)}</strong>{running && t("elapsed.of")}</p>
      <Steps run={run} />
      {running && <p>{t("res.wait")}</p>}
      {run.status === "error" && <ErrorBox message={run.error} onRetry={onRetry} />}
    </section>
  );
}

function OwnItemForm({ form, setForm, errors, errTick, running, onSubmit }) {
  const t = useT();
  const summaryRef = useRef(null);
  useEffect(() => { if (errTick) summaryRef.current?.focus(); }, [errTick]);
  const bad = ["text", "url"].filter((k) => errors[k]);
  // Error summary after the GOV.UK Frontend pattern (MIT): each link goes to its field.
  const goTo = (k) => (e) => {
    const el = document.getElementById(`own-${k}`);
    if (!el) return;
    e.preventDefault();
    el.focus();
    el.scrollIntoView?.({ block: "center" });
  };
  return (
    <>
      <h3 id="h-own">{t("h.own")}</h3>
      {bad.length > 0 && (
        <div className="error-summary" role="group" aria-labelledby="h-es" tabIndex={-1} ref={summaryRef}>
          <h4 id="h-es">{t("es.title")}</h4>
          <ul>{bad.map((k) => <li key={k}><a href={`#own-${k}`} onClick={goTo(k)}>{errors[k]}</a></li>)}</ul>
        </div>
      )}
      <form onSubmit={onSubmit} noValidate aria-labelledby="h-own">
        <Field id="own-text" label={t("f.text")} required error={errors.text} hint={t("f.text.hint")}>
          {(p) => <textarea id="own-text" rows={4} maxLength={2100} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} disabled={running} {...p} />}
        </Field>
        <Field id="own-source" label={t("f.source")} hint={t("f.source.hint")}>
          {(p) => <input id="own-source" type="text" maxLength={100} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} disabled={running} {...p} />}
        </Field>
        <Field id="own-url" label={t("f.url")} error={errors.url} hint={t("f.url.hint")}>
          {(p) => <input id="own-url" type="url" maxLength={500} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} disabled={running} {...p} />}
        </Field>
        <button type="submit" className="secondary" disabled={running}>{t("f.add")}</button>
      </form>
    </>
  );
}

const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

export default function App() {
  const [lang, setLang] = useState(() => stored("lang", "en"));
  const [size, setSize] = useState(() => stored("size", "1"));
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.style.fontSize = { 1: "100%", 2: "125%", 3: "150%" }[size];
    try { localStorage.setItem("lang", lang); localStorage.setItem("size", size); } catch { /* private mode */ }
  }, [lang, size]);
  return <LangCtx.Provider value={lang}><Main lang={lang} setLang={setLang} size={size} setSize={setSize} /></LangCtx.Provider>;
}

function Main({ lang, setLang, size, setSize }) {
  const t = useT();
  const path = usePath();
  const universe = useFetch("/api/universe");
  const [symbol, setSymbol] = useState("INFY");
  const demos = useFetch(`/api/demo-items?symbol=${symbol}`);
  const portfolio = useFetch("/api/portfolio");
  const track = useFetch("/api/forecasts");

  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ text: "", source: "", url: "" });
  const [errors, setErrors] = useState({});
  const [errTick, setErrTick] = useState(0);
  const [note, setNote] = useState("");
  const [run, setRun] = useState(EMPTY_RUN);
  const [live, setLive] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const scoreRef = useRef(null);
  const abortRef = useRef(null);
  const running = run.status === "running";
  const [hiRaw, setHi] = useState(NO_HI);
  const summary = run.result?.forecast?.summary;
  const hi = hiRaw.for === summary ? hiRaw : NO_HI; // a translation made for an older summary is never shown
  const explain = useCallback(async () => {
    setHi({ ...NO_HI, for: summary, loading: true });
    try {
      const data = await postJSON("/api/explain", { result: { forecast: { summary } }, lang: "hi" });
      setHi((h) => (h.for === summary ? { for: summary, loading: false, error: null, data } : h));
    } catch (e) {
      setHi((h) => (h.for === summary ? { for: summary, loading: false, error: e.message, data: null } : h));
    }
  }, [summary]);
  // In Hindi mode each new summary is translated once (a failure is not retried automatically).
  useEffect(() => { if (lang === "hi" && summary && hiRaw.for !== summary) explain(); }, [lang, summary, hiRaw.for, explain]);

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => { if (run.status === "done") scoreRef.current?.focus(); }, [run.status]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const addItem = (it) => {
    if (items.length >= MAX_ITEMS) return setNote(t("note.max", { n: MAX_ITEMS }));
    setItems((l) => [...l, it]);
    setNote(t("note.added", { t: it.title }));
  };
  const removeItem = (i) => { setNote(t("note.removed", { t: items[i].title })); setItems((l) => l.filter((_, j) => j !== i)); };

  const submitOwn = (e) => {
    e.preventDefault();
    const err = {};
    if (!form.text.trim()) err.text = t("e.text.empty");
    if (form.text.length > 2000) err.text = t("e.text.long");
    if (form.url.trim() && !/^https?:\/\/\S+$/i.test(form.url.trim())) err.url = t("e.url");
    setErrors(err);
    if (Object.keys(err).length) return setErrTick((n) => n + 1);
    addItem({ key: `own-${++ownSeq}`, title: form.text.trim().slice(0, 60), text: form.text.trim(), source: form.source.trim(), url: form.url.trim(), demo: false });
    setForm({ text: "", source: "", url: "" });
  };

  const start = async () => {
    abortRef.current?.abort();
    const ctl = (abortRef.current = new AbortController());
    const t0 = Date.now();
    setElapsed(0);
    setRun({ ...EMPTY_RUN, status: "running", symbol, stages: { data: "running" } });
    setLive({ k: "live.start" });
    let finished = false;
    const fail = (msg) => {
      finished = true;
      setRun((r) => ({ ...r, status: "error", error: msg, stages: Object.fromEntries(STAGES.map((k) => [k, r.stages[k] === "running" ? "failed" : r.stages[k]])) }));
      setLive({ k: "live.fail", v: { m: msg } });
    };
    const onEvent = ({ name, payload }) => {
      if (name === "error") return fail(payload.error);
      if (name === "result") finished = true;
      const i = STAGES.indexOf(name);
      setRun((r) => {
        const stages = { ...r.stages };
        if (i >= 0) {
          STAGES.forEach((k, j) => { if (j <= i) stages[k] = "done"; else if (j === i + 1) stages[k] = "running"; });
        }
        const next = { ...r, stages };
        if (name === "data") next.dataEv = payload;
        if (name === "firewall") next.fw = payload;
        if (name === "facts") next.facts = payload.facts;
        if (name === "debate" || name === "skeptic") next.args = payload.arguments;
        if (name === "result") {
          next.status = "done"; next.result = payload; next.args = payload.arguments; next.facts = payload.facts;
          STAGES.forEach((k) => { next.stages[k] = "done"; });
        }
        return next;
      });
      if (name === "portfolio") portfolio.setData(payload);
      if (i >= 0) setLive({ k: "live.stage", stage: STAGES[i] });
      if (name === "result") setLive({ k: "live.done", sec: Math.round((Date.now() - t0) / 1000) });
    };
    go("/results");
    try {
      await streamAnalyze("", { symbol, items: items.map(({ text, source, url }) => ({ text, source, url })) }, onEvent, ctl.signal);
      if (!finished) fail(t("err.conn"));
    } catch (e) {
      if (e.name !== "AbortError") fail(e.message || t("err.start"));
    }
  };

  const stocks = universe.data?.stocks || [];
  const stockName = stocks.find((s) => s.symbol === symbol)?.name || symbol;
  const { result, fw, facts, args } = run;
  const runName = stocks.find((x) => x.symbol === run.symbol)?.name || run.symbol;

  // Route table: path -> nav label key (document title) and, for result pages, its place in the sub-nav.
  const sub = SUB.findIndex(([to]) => to === path);
  const label = { "/": "nav.home", "/analyse": "nav.analyse", "/portfolio": "nav.portfolio", "/track-record": "nav.track", "/help": "nav.help" }[path] || (sub >= 0 ? SUB[sub][1] : "nf.h1");
  const labelKey = sub === 0 ? "nav.results" : label;
  useEffect(() => { document.title = `${t(labelKey)} \u00b7 ${t("title")}`; }, [labelKey, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // After the first load, a page change scrolls to the top and moves focus to the new h1 (or to a #fragment target).
  const prevPath = useRef(path);
  useEffect(() => {
    if (prevPath.current === path) return;
    prevPath.current = path;
    window.scrollTo?.(0, 0);
    const target = (location.hash && document.getElementById(location.hash.slice(1))) || document.querySelector("main h1");
    target?.focus({ preventScroll: !location.hash });
    if (location.hash) target?.scrollIntoView?.();
  }, [path]);

  const bar = (() => {
    if (run.status === "idle" || path.startsWith("/results")) return null;
    if (run.status === "done") return [t("bar.done", { n: runName }), t("bar.seeres")];
    if (run.status === "error") return [t("bar.fail"), t("bar.seefail")];
    const { at, total } = stepInfo(run);
    return [t("bar.running", { n: at + 1, total, s: t("stage." + STAGES[at]) }), t("bar.see")];
  })();

  const gate = (body) => {
    if (run.status === "done") return body;
    if (run.status === "idle") {
      return (
        <section aria-labelledby="h-none">
          <h2 id="h-none">{t("res.none.h")}</h2>
          <p>{t("res.none.p")}</p>
          <p><Link to="/analyse" className="button">{t("cta.start")}</Link></p>
        </section>
      );
    }
    return <Progress run={run} live={live} elapsed={elapsed} onRetry={start} />;
  };
  const results = (h1, lede, at, body) => (
    <Page h1={h1} lede={lede}>
      <SubNav />
      {gate(body)}
      {at > 0 && <PrevNext at={at} />}
    </Page>
  );
  const resultsH1 = <>{t("h.results")}{run.symbol && <>: <span lang="en">{runName} ({run.symbol})</span></>}</>;

  let page;
  if (path === "/") page = <Home />;
  else if (path === "/analyse") {
    page = (
      <Page h1={t("h.run")} lede={t("an.lede")}>
        <section aria-labelledby="h-s1">
          <h2 id="h-s1">{t("an.s1")}</h2>
          {universe.error && <ErrorBox message={universe.error} onRetry={universe.reload} />}
          {universe.loading && <p>{t("loading.companies")}</p>}
          {stocks.length > 0 && (
            <fieldset>
              <legend>{t("company")}</legend>
              <div className="picker">
                {stocks.map((s) => (
                  <label key={s.symbol} className="radio">
                    <input type="radio" name="stock" value={s.symbol} checked={symbol === s.symbol} onChange={() => setSymbol(s.symbol)} disabled={running} />
                    <span lang="en" className="co"><span className="nm">{s.name}<span className="sr-only"> (</span></span><span className="tkr">{s.symbol}</span><span className="sr-only">), </span><span className="sec">{s.sector}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </section>
        <section aria-labelledby="h-s2">
          <h2 id="h-s2">{t("an.s2")}</h2>
          <p>{t("testfw.p")}</p>
          {demos.error && <ErrorBox message={demos.error} onRetry={demos.reload} />}
          {demos.loading && !demos.data && <p>{t("loading.demos")}</p>}
          <ul className="plain actions">
            {demos.data?.items.map((d) => {
              const added = items.some((i) => i.key === d.id);
              return (
                <li key={d.id}>
                  <button type="button" className="secondary" disabled={added || running}
                    onClick={() => addItem({ key: d.id, title: `${d.title}${t("demo.suffix")}`, text: d.text, source: d.source, url: "", demo: true })}>
                    {t("demo.add", { t: d.title })}
                  </button>
                </li>
              );
            })}
          </ul>

          <OwnItemForm form={form} setForm={setForm} errors={errors} errTick={errTick} running={running} onSubmit={submitOwn} />
          <p role="status" className="muted">{note}</p>

          <h3>{t("h.added", { n: items.length, max: MAX_ITEMS })}</h3>
          {items.length === 0 ? <p>{t("added.none")}</p> : (
            <ul className="plain">
              {items.map((it, i) => (
                <li key={it.key} className="card item-row">
                  <span>{it.demo && <strong>{t("demo.tag")}: </strong>}{it.demo ? it.title.replace(t("demo.suffix"), "") : it.title}</span>
                  <button type="button" className="secondary" disabled={running} onClick={() => removeItem(i)}>
                    {t("remove")}<span className="sr-only">{t("remove.sr", { t: it.title })}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="h-s3">
          <h2 id="h-s3">{t("an.s3")}</h2>
          <p>{t("run.note")}{items.length > 0 && ` ${t("run.items", { n: items.length })}`}</p>
          <p><button type="button" onClick={start} disabled={running || !stocks.length}>{running ? t("run.running") : t("run.btn", { n: stockName })}</button></p>
        </section>
      </Page>
    );
  } else if (path === "/results") {
    page = results(resultsH1, t("res.lede"), 0, result && (
      <>
        <StockHeader stock={stocks.find((x) => x.symbol === run.symbol)} symbol={run.symbol} prices={run.dataEv?.prices} />
        <section aria-labelledby="h-short">
          <h2 id="h-short">{t("h.short")}</h2>
          <Verdict result={result} />
          <p><strong>{t("confidence")}</strong> {["low", "medium", "high"].includes(result.forecast.confidence) ? t("conf." + result.forecast.confidence) : <span lang="en">{result.forecast.confidence}</span>}</p>
        </section>
        <Scorecard fw={fw} facts={facts} args={args} result={result} portfolio={portfolio.data} headingRef={scoreRef} />
        <Speech summary={result.forecast.summary} hi={hi} explain={explain} />
      </>
    ));
  } else if (path === "/results/firewall") page = results(t("fw.h1"), t("fw.lede"), 1, fw && <Firewall fw={fw} dataEv={run.dataEv} />);
  else if (path === "/results/evidence") page = results(t("ev.h1"), t("ev.lede"), 2, facts && <Evidence facts={facts} priceFacts={result?.price_facts} />);
  else if (path === "/results/debate") page = results(t("db.h1"), t("db.lede"), 3, args && <Debate args={args} />);
  else if (path === "/results/forecast") page = results(t("fc.h1"), t("fc.lede"), 4, result && <Forecast result={result} hi={hi} />);
  else if (path === "/portfolio") page = <Page h1={t("h.portfolio")} lede={t("pf.p")}><Portfolio state={portfolio} onRetry={portfolio.reload} /></Page>;
  else if (path === "/track-record") page = <Page h1={t("h.track")} lede={t("tr.p")}><TrackRecord state={track} /></Page>;
  else if (path === "/help") page = <Help />;
  else page = <NotFound />;

  const NAV = [["/", "nav.home"], ["/analyse", "nav.analyse"], ["/results", "nav.results", true], ["/portfolio", "nav.portfolio"], ["/track-record", "nav.track"], ["/help", "nav.help"]];
  return (
    <PathCtx.Provider value={path}>
      <a className="skip" href="#main">{t("skip")}</a>
      <header>
        <div className="masthead">
          <div>
            <Link to="/" className="brand">{t("title")}</Link>
            <p className="tagline">{t("tagline")}</p>
          </div>
          <div className="toolbar">
            <Switch label={t("lang.label")} value={lang} onChange={setLang} options={[["en", "English"], ["hi", "हिन्दी"]]} />
            <Switch label={t("size.label")} value={size} onChange={setSize} options={[["1", "A", t("size.name.1")], ["2", "A+", t("size.name.2")], ["3", "A++", t("size.name.3")]]} />
          </div>
        </div>
        <p className="notice"><strong>{t("notice")}</strong></p>
      </header>
      <nav aria-label={t("nav.main")} className="main-nav">
        <ul>{NAV.map(([to, k, prefix]) => <li key={to}><Link to={to} prefix={prefix}>{t(k)}</Link></li>)}</ul>
      </nav>
      <div role="status" className="runbar">{bar && <p>{bar[0]} <Link to="/results">{bar[1]}</Link></p>}</div>
      <main id="main" tabIndex={-1}>{page}</main>
      <footer>
        <h2>{t("h.about")}</h2>
        <p><strong>{t("notice")}</strong> {t("foot.disc")}</p>
        <p>{t("foot.data")}</p>
        <p>{t("foot.models")}</p>
      </footer>
    </PathCtx.Provider>
  );
}
