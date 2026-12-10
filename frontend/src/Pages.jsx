import { useT } from "./i18n.js";
import { Link } from "./router.jsx";
import { SCORE } from "./Sections.jsx";
import { Status } from "./util.jsx";

/** Every page: one h1 (focused on route change), then a one-sentence lede. */
export function Page({ h1, lede, children }) {
  return (
    <>
      <h1 tabIndex={-1}>{h1}</h1>
      <p className="lede">{lede}</p>
      {children}
    </>
  );
}

export const SUB = [["/results", "nav.summary"], ["/results/firewall", "nav.firewall"], ["/results/evidence", "nav.evidence"], ["/results/debate", "nav.debate"], ["/results/forecast", "nav.forecast"]];

export function SubNav() {
  const t = useT();
  return (
    <nav aria-label={t("nav.sub")} className="subnav">
      <ul>{SUB.map(([to, k]) => <li key={to}><Link to={to}>{t(k)}</Link></li>)}</ul>
    </nav>
  );
}

export function PrevNext({ at }) {
  const t = useT();
  const prev = SUB[at - 1], next = SUB[at + 1];
  return (
    <nav aria-label={t("pn.label")} className="prevnext">
      {prev ? <Link to={prev[0]} rel="prev">{t("pn.prev", { p: t(prev[1]) })}</Link> : <span />}
      {next && <Link to={next[0]} rel="next">{t("pn.next", { p: t(next[1]) })}</Link>}
    </nav>
  );
}

export function Home() {
  const t = useT();
  return (
    <Page h1={t("home.h1")} lede={t("home.lede")}>
      <section aria-labelledby="h-who">
        <h2 id="h-who">{t("home.who.h")}</h2>
        <p>{t("home.who.p")}</p>
      </section>
      <section aria-labelledby="h-how">
        <h2 id="h-how">{t("home.how.h")}</h2>
        <ol className="how">{[1, 2, 3, 4, 5].map((n) => <li key={n}>{t("home.s" + n)}</li>)}</ol>
      </section>
      <p className="actions">
        <Link to="/analyse" className="button">{t("cta.start")}</Link>
        <Link to="/help" className="button secondary">{t("cta.help")}</Link>
      </p>
    </Page>
  );
}

export function Help() {
  const t = useT();
  // The definition strings start with the term and a colon; the term is the <dt>, so drop it from the <dd>.
  const def = (k) => t("def." + k).replace(/^[^:：]*[:：]\s*/, "");
  return (
    <Page h1={t("help.h1")} lede={t("help.lede")}>
      <section aria-labelledby="h-terms">
        <h2 id="h-terms">{t("help.terms")}</h2>
        <dl className="glossary">
          {["tier", "corr", "base", "drawdown", "var"].map((k) => <div key={k}><dt>{t("term." + k)}</dt><dd>{def(k)}</dd></div>)}
        </dl>
      </section>
      <section aria-labelledby="h-tags">
        <h2 id="h-tags">{t("help.tags")}</h2>
        <dl className="glossary">
          <div><dt><Status kind="passed" label={t("passed")} /></dt><dd>{t("help.tag.passed")}</dd></div>
          <div><dt><Status kind="watch" label={t("watch")} /></dt><dd>{t("fw.watch.p")}</dd></div>
          <div><dt><Status kind="blocked" label={t("blocked")} /></dt><dd>{t("fw.blocked.p")}</dd></div>
          <div><dt><Status kind="failed" label={t("struck")} /></dt><dd>{t("help.tag.struck")}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="h-rate">
        <h2 id="h-rate">{t("help.rate")}</h2>
        <dl className="glossary">
          <div><dt>{t("sc.safety")}</dt><dd>{t("help.rate.safety")}</dd></div>
          <div><dt>{t("sc.evidence")}</dt><dd>{t("help.rate.evidence", { s: SCORE.strong, m: SCORE.some })}</dd></div>
          <div><dt>{t("sc.debate")}</dt><dd>{t("help.rate.debate")}</dd></div>
          <div><dt>{t("sc.forecast")}</dt><dd>{t("help.rate.forecast", { p: SCORE.points })}</dd></div>
          <div><dt>{t("sc.risk")}</dt><dd>{t("help.rate.risk")}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="h-data">
        <h2 id="h-data">{t("help.data")}</h2>
        <p>{t("foot.data")}</p>
        <p>{t("help.fetched")}</p>
        <p>{t("foot.models")}</p>
      </section>
      <section aria-labelledby="h-rem">
        <h2 id="h-rem">{t("help.remember")}</h2>
        <ul>{[1, 2, 3].map((n) => <li key={n}>{t("help.r" + n)}</li>)}</ul>
        <p>{t("foot.disc")}</p>
      </section>
    </Page>
  );
}

export function NotFound() {
  const t = useT();
  return (
    <Page h1={t("nf.h1")} lede={t("nf.lede")}>
      <p><Link to="/" className="button">{t("nf.home")}</Link></p>
    </Page>
  );
}
