import { useT } from "./i18n.js";

export const STAGES = ["data", "firewall", "facts", "debate", "skeptic", "judge", "portfolio"];

/** "What does this mean?" definition, as a native details element next to the term. */
export function Define({ k }) {
  const t = useT();
  return (
    <details className="define">
      <summary>{t("def.q")}<span className="sr-only"> ({t("term." + k)})</span></summary>
      <p>{t("def." + k)}</p>
    </details>
  );
}

export const pct = (x, d = 1) => (x == null ? "n/a" : `${(x * 100).toFixed(d)}%`);
export const rs = (x) => (x == null ? "n/a" : `Rs ${Math.round(x).toLocaleString("en-IN")}`);

export function when(iso) {
  if (!iso) return "unknown time";
  const d = new Date(iso);
  return isNaN(d) ? String(iso) : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export const Time = ({ iso }) => (iso && !isNaN(new Date(iso)) ? <time dateTime={iso}>{when(iso)}</time> : <span>{when(iso)}</span>);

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
