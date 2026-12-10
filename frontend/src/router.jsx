import { createContext, useContext, useEffect, useState } from "react";

// A tiny History-API router (no dependency). Links are real <a href>, so open-in-new-tab and the server catch-all work.
const clean = (p) => p.replace(/\/+$/, "") || "/";
export const PathCtx = createContext(clean(location.pathname));

export function usePath() {
  const [path, setPath] = useState(() => clean(location.pathname));
  useEffect(() => {
    const on = () => setPath(clean(location.pathname));
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export function go(to) {
  if (to === location.pathname + location.hash) return;
  history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** `prefix` keeps the link current on every page below it (Results on /results/debate). */
export function Link({ to, prefix, onClick, children, ...rest }) {
  const path = useContext(PathCtx);
  const base = clean(to.split("#")[0]);
  const current = path === base || (prefix && path.startsWith(base + "/"));
  const click = (e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} onClick={click} aria-current={current ? "page" : undefined} {...rest}>{children}</a>;
}
