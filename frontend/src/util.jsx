import { STR, riskHi, useLang, useT } from "./i18n.js";

export const STAGES = ["data", "firewall", "facts", "debate", "skeptic", "judge", "portfolio"];

/** "What does this mean?" definition, as a native details element next to the term. */
export function Define({ k }) {
  const t = useT();
  return (
    <details className="define">
      <summary>{t("def.q")} ({t("term." + k)})</summary>
      <p>{t("def." + k)}</p>
    </details>
  );
}

const na = (lang) => STR[lang].na;
export const pct = (x, d = 1, lang = "en") => (x == null ? na(lang) : `${(x * 100).toFixed(d)}%`);
export const rs = (x, lang = "en") => (x == null ? na(lang) : `${lang === "hi" ? "₹" : "Rs "}${Math.round(x).toLocaleString("en-IN")}`);

export function when(iso, lang = "en") {
  if (!iso) return STR[lang]["when.unknown"];
  const d = new Date(iso);
  return isNaN(d) ? String(iso) : d.toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function Time({ iso }) {
  const lang = useLang();
  return iso && !isNaN(new Date(iso)) ? <time className="stamp" dateTime={iso}>{when(iso, lang)}</time> : <span className="stamp">{when(iso, lang)}</span>;
}

/** Text from risk.py: Hindi from its pattern in Hindi mode; unmatched text stays English, marked lang="en". */
export function Loc({ kind, s, extra }) {
  const lang = useLang();
  if (lang !== "hi" || s == null) return <>{s}</>;
  const hi = riskHi(kind, s, extra);
  return hi ? <>{hi}</> : <span lang="en">{s}</span>;
}

/** A translated sentence with one English slot ({r}, or the named slot): only the slot is marked lang="en". */
export function Mixed({ k, slot = "r", v, en }) {
  const t = useT();
  const [a, b] = t(k, { ...v, [slot]: "@@" }).split("@@");
  return <>{a}<span lang="en">{en}</span>{b}</>;
}

/** A link that says where it goes; external links announce the new tab. Only http(s) URLs become links. */
export function ExtLink({ href, children }) {
  const t = useT();
  if (!/^https?:\/\//i.test(href || "")) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}<span className="sr-only">{t("new.tab")}</span>
    </a>
  );
}

// Each status has its own icon shape (circle+tick, triangle, square+cross) as well as a word.
const ICONS = {
  passed: <path d="M4 12l5 5L20 6" fill="none" />,
  watch: <path d="M12 3L2 21h20z M12 10v5 M12 18v.5" fill="none" />,
  blocked: <path d="M4 4h16v16H4z M8 8l8 8 M16 8l-8 8" fill="none" />,
  failed: <path d="M4 4h16v16H4z M8 8l8 8 M16 8l-8 8" fill="none" />,
  done: <path d="M4 12l5 5L20 6" fill="none" />,
  running: <path d="M12 3a9 9 0 1 0 9 9 M12 7v5l3 2" fill="none" />,
  waiting: <circle cx="12" cy="12" r="8" fill="none" />,
};

export function Status({ kind, label }) {
  return (
    <span className={`status status-${kind}`}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">{ICONS[kind]}</svg>
      {label}
    </span>
  );
}

export function ErrorBox({ message, onRetry }) {
  const t = useT();
  return (
    <div className="error-box" role="alert">
      <p><strong>{t("wrong")}</strong> {message}</p>
      {onRetry && <button type="button" onClick={onRetry}>{t("retry")}</button>}
    </div>
  );
}
