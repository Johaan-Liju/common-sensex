import { useEffect, useRef, useState } from "react";
import { postJSON, streamAnalyze } from "./sse.js";
import { LangCtx, useT } from "./i18n.js";
import { useFetch } from "./useFetch.js";
import { ErrorBox, STAGES, Status } from "./util.jsx";
import { Debate, Evidence, Firewall, Forecast, Portfolio, Speech, TrackRecord } from "./Sections.jsx";

const MAX_ITEMS = 5;
const EMPTY_RUN = { status: "idle", stages: {}, dataEv: null, fw: null, facts: null, args: null, result: null, error: null };


function Field({ id, label, required, error, hint, children }) {
  const t = useT();
  const described = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label} <span className="req">{required ? t("required") : t("optional")}</span></label>
      {hint && <p id={`${id}-hint`} className="muted hint">{hint}</p>}
      {children({ "aria-describedby": described, "aria-invalid": error ? "true" : undefined })}
      {error && <p id={`${id}-err`} className="field-error" role="alert"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" style={{flex:"none",alignSelf:"center",stroke:"currentColor",strokeWidth:2.2,fill:"none"}}><path d="M12 3L2 21h20z M12 10v5 M12 18v.5" /></svg><span>{t("error", { m: error })}</span></p>}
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
  const clock = (s) => t("clock", { m: Math.floor(s / 60), s: String(s % 60).padStart(2, "0") });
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
  const [hi, setHi] = useState({ loading: false, error: null, data: null });
  const summary = run.result?.forecast?.summary;
  const explain = async () => {
    setHi({ loading: true, error: null, data: null });
    try {
      setHi({ loading: false, error: null, data: await postJSON("/api/explain", { result: { forecast: { summary } }, lang: "hi" }) });
    } catch (e) {
      setHi({ loading: false, error: e.message, data: null });
    }
  };
  // In Hindi mode the summary is translated automatically, once per result.
  useEffect(() => { if (lang === "hi" && summary && !hi.data && !hi.loading && !hi.error) explain(); }, [lang, summary]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setHi({ loading: false, error: null, data: null }); }, [summary]);

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => { if (run.status === "done") forecastRef.current?.focus(); }, [run.status]);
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
    setLive(t("live.start"));
    progressRef.current?.focus();
    let finished = false;
    const fail = (msg) => {
      finished = true;
      setRun((r) => ({ ...r, status: "error", error: msg, stages: Object.fromEntries(STAGES.map((k) => [k, r.stages[k] === "running" ? "failed" : r.stages[k]])) }));
      setLive(t("live.fail", { m: msg }));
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
      if (i >= 0) setLive(t("live.stage", { s: t("stage." + STAGES[i]) }));
      if (name === "result") setLive(t("live.done", { c: clock(Math.round((Date.now() - t0) / 1000)) }));
    };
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

  return (
    <>
      <a className="skip" href="#main">{t("skip")}</a>
      <header>
        <div className="toolbar">
          <Switch label={t("lang.label")} value={lang} onChange={setLang} options={[["en", "English"], ["hi", "हिन्दी"]]} />
          <Switch label={t("size.label")} value={size} onChange={setSize} options={[["1", "A", t("size.name.1")], ["2", "A+", t("size.name.2")], ["3", "A++", t("size.name.3")]]} />
        </div>
        <h1>{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
        <p className="notice"><strong>{t("notice")}</strong></p>
      </header>
      <nav aria-label={t("nav.label")}>
        <ul>
          <li><a href="#run">{t("nav.run")}</a></li>
          <li><a href="#progress">{t("nav.progress")}</a></li>
          {fw && <li><a href="#h-firewall">{t("nav.firewall")}</a></li>}
          {facts && <li><a href="#h-evidence">{t("nav.evidence")}</a></li>}
          {args && <li><a href="#h-debate">{t("nav.debate")}</a></li>}
          {result && <li><a href="#h-forecast">{t("nav.forecast")}</a></li>}
          <li><a href="#h-portfolio">{t("nav.portfolio")}</a></li>
          <li><a href="#h-track">{t("nav.track")}</a></li>
        </ul>
      </nav>
      <main id="main" tabIndex={-1}>
        <section id="run" aria-labelledby="h-run">
          <h2 id="h-run">{t("h.run")}</h2>
          {universe.error && <ErrorBox message={universe.error} onRetry={universe.reload} />}
          {universe.loading && <p>{t("loading.companies")}</p>}
          {stocks.length > 0 && (
            <fieldset>
              <legend>{t("company")}</legend>
              {stocks.map((s) => (
                <label key={s.symbol} className="radio">
                  <input type="radio" name="stock" value={s.symbol} checked={symbol === s.symbol} onChange={() => setSymbol(s.symbol)} disabled={running} />
                  {s.name} ({s.symbol}), {s.sector}
                </label>
              ))}
            </fieldset>
          )}

          <h3>{t("h.testfw")}</h3>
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

          <h3 id="h-own">{t("h.own")}</h3>
          <form onSubmit={submitOwn} noValidate aria-labelledby="h-own">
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
          <p><button type="button" onClick={start} disabled={running || !stocks.length}>{running ? t("run.running") : t("run.btn", { n: stockName })}</button></p>
        </section>

        <section id="progress" aria-labelledby="h-progress">
          <h2 id="h-progress" ref={progressRef} tabIndex={-1}>{t("h.progress")}</h2>
          <p role="status" className="sr-only">{live}</p>
          {run.status === "idle" && <p>{t("progress.idle")}</p>}
          {run.status !== "idle" && (
            <>
              <p>{t("elapsed")} <strong>{clock(elapsed)}</strong>{running && t("elapsed.of")}</p>
              <ol className="stages">
                {STAGES.map((k) => {
                  const s = run.stages[k] || "waiting";
                  return <li key={k}><span>{t("stage." + k)}</span> <Status kind={s} label={t("st." + s)} /></li>;
                })}
              </ol>
            </>
          )}
          {run.status === "error" && <ErrorBox message={run.error} onRetry={start} />}
        </section>

        {fw && <Firewall fw={fw} dataEv={run.dataEv} />}
        {facts && <Evidence facts={facts} priceFacts={result?.price_facts} />}
        {args && <Debate args={args} />}
        {result && <Forecast result={result} headingRef={forecastRef} hi={hi} />}
        {result && <Speech summary={result.forecast.summary} hi={hi} explain={explain} />}
        <Portfolio state={portfolio} onRetry={portfolio.reload} />
        <TrackRecord state={track} />
      </main>
      <footer>
        <h2>{t("h.about")}</h2>
        <p><strong>{t("notice")}</strong> {t("foot.disc")}</p>
        <p>{t("foot.data")}</p>
        <p>{t("foot.models")}</p>
      </footer>
    </>
  );
}
