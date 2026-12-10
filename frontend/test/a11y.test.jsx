// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import App from "../src/App.jsx";
import { go } from "../src/router.jsx";
import fx from "./fixture.json";

const json = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const sse = (events) => {
  const bytes = new TextEncoder().encode(events.map(([n, p]) => `event: ${n}\ndata: ${JSON.stringify(p)}\n\n`).join(""));
  let sent = false;
  return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: bytes })) }) } });
};
const HI = "सारांश हिंदी में";

const sseHang = (events) => { // the stream sends these events and then stays open, so the run stays "running"
  const bytes = new TextEncoder().encode(events.map(([n, p]) => `event: ${n}\ndata: ${JSON.stringify(p)}\n\n`).join(""));
  let sent = false;
  return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: () => (sent ? new Promise(() => {}) : ((sent = true), Promise.resolve({ done: false, value: bytes }))) }) } });
};
const at = (path) => history.pushState(null, "", path);

beforeEach(() => {
  history.replaceState(null, "", "/");
  window.scrollTo = () => {}; // jsdom has none
  document.title = "";
  HTMLCanvasElement.prototype.getContext = () => null; // axe probes canvas; jsdom has none
  localStorage.clear();
  vi.stubGlobal("fetch", (url) => {
    if (url.startsWith("/api/universe")) return json(fx.universe);
    if (url.startsWith("/api/demo-items")) return json(fx.demos);
    if (url.startsWith("/api/portfolio")) return json(fx.portfolio);
    if (url.startsWith("/api/forecasts")) return json(fx.forecasts);
    if (url.startsWith("/api/explain")) return json({ ok: true, text: HI });
    if (url.startsWith("/api/analyze")) return sse([["data", fx.data], ["firewall", fx.firewall], ["result", fx.result]]);
    return Promise.reject(new Error("unmocked " + url));
  });
});
afterEach(cleanup);

// jsdom cannot compute colours, so color-contrast is off here; `npm run contrast` checks the palette.
const violations = async () => (await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations;
const structure = (container) => {
  expect(container.querySelectorAll("h1")).toHaveLength(1);
  expect(container.querySelector('a.skip[href="#main"]')).toBeTruthy();
  expect(container.querySelector('[role="status"], [aria-live]')).toBeTruthy();
  for (const el of container.querySelectorAll("input:not([type=radio]), textarea, select")) {
    expect(el.labels?.length, el.id).toBeGreaterThan(0);
  }
};
const loaded = () => screen.findByLabelText(/Infosys \(INFY\)/);
const nav = (path) => act(() => go(path));
const h1 = () => screen.getByRole("heading", { level: 1 });
const runBtn = (name = /Run analysis for Infosys/) => screen.getByRole("button", { name });
/** Open /analyse, run the analysis and wait for the finished summary (the run navigates to /results). */
const runDone = async (btn) => {
  at("/analyse");
  const view = render(<App />);
  await loaded();
  if (btn) fireEvent.click(screen.getByRole("button", { name: btn }));
  fireEvent.click(runBtn(btn ? /के लिए जाँच चलाएँ/ : undefined));
  await screen.findByRole("heading", { name: btn ? "स्कोरकार्ड" : "Scorecard", level: 2 });
  return view;
};
const PAGES = ["/", "/analyse", "/results", "/results/firewall", "/results/evidence", "/results/debate", "/results/forecast", "/portfolio", "/track-record", "/help", "/no-such-page"];


describe("accessibility", () => {
  it.each(PAGES)("%s with no run: one h1, labelled inputs, no axe violations", async (path) => {
    at(path);
    const { container } = render(<App />);
    if (path === "/analyse") await loaded();
    if (path === "/portfolio" || path === "/track-record") await waitFor(() => expect(container.querySelector("table")).toBeTruthy());
    structure(container);
    expect(await violations()).toEqual([]);
  });

  it("finished run: every result page has one h1 and no axe violations", async () => {
    const { container } = await runDone();
    for (const path of PAGES.filter((p) => p.startsWith("/results"))) {
      nav(path);
      structure(container);
      expect(await violations(), path).toEqual([]);
    }
  });

  it("results summary has labelled inputs, a Hindi block and no axe violations", async () => {
    const { container } = await runDone();
    structure(container);
    fireEvent.click(screen.getByRole("button", { name: "Show in Hindi" }));
    await waitFor(() => expect(container.querySelector('[lang="hi"].hindi')).toBeTruthy());
    expect(container.querySelector('[lang="hi"].hindi').textContent).toBe(HI);
    expect(await violations()).toEqual([]);
  });

  it("language switch changes lang, labels and translates the summary and the portfolio", async () => {
    at("/analyse");
    const { container } = render(<App />);
    await loaded();
    const hindi = screen.getByRole("button", { name: "हिन्दी" });
    expect(hindi.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(hindi);
    expect(document.documentElement.lang).toBe("hi");
    expect(localStorage.getItem("lang")).toBe("hi");
    expect(hindi.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: "कॉमन सेंसेक्स" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "जाँच चलाएँ", level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "3. जाँच चलाएँ", level: 2 })).toBeTruthy();
    expect(document.title).toBe("जाँच · कॉमन सेंसेक्स");
    fireEvent.click(screen.getByRole("button", { name: /के लिए जाँच चलाएँ/ }));
    await screen.findByRole("heading", { name: "स्कोरकार्ड" });
    nav("/results/forecast");
    await screen.findByRole("heading", { name: "अनुमान", level: 2 });
    await waitFor(() => expect(container.querySelector('p[lang="hi"]:not(.hindi)')?.textContent).toBe(HI));
    structure(container);
    expect(container.textContent).not.toContain("chance of beating the Nifty");
    expect(await violations()).toEqual([]);
    nav("/portfolio");
    structure(container);
    const stress = container.querySelector('[aria-label="तनाव परीक्षण की तालिका, स्क्रॉल करने योग्य"]').textContent;
    expect(stress).toContain("बाज़ार 10% गिरता है");
    expect(stress).toContain("बैंकिंग सेक्टर 12% गिरता है");
    expect(stress).toContain("₹50,000");
    for (const s of fx.portfolio.stress_tests) expect(stress).not.toContain(s.name);
    expect(stress).not.toMatch(/Nifty|Every holding|Only Banking/);
    expect(container.textContent).toContain("पिछली हर 20 में से 19 चार-हफ्ते की अवधियों में इस मिश्रण का नुकसान 6.2% से कम रहा");
    expect(container.textContent).not.toContain("In 19 of every 20");
    expect(await violations()).toEqual([]);
    nav("/results");
    expect(await violations()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(document.documentElement.lang).toBe("en");
    expect(h1().textContent).toContain("Results");
    expect(document.title).toBe("Results · Common Sensex");
    nav("/help");
    expect(screen.getByRole("link", { name: "Common Sensex" })).toBeTruthy();
  });

  it("Hindi mode marks English content lang=en and never shows n/a or unknown time", async () => {
    const { container } = await runDone("हिन्दी");
    const inEn = (text) => [...container.querySelectorAll('[lang="en"]')].some((el) => el.textContent.includes(text));
    const arg = fx.result.arguments[0];
    nav("/results/debate");
    expect(inEn(arg.claim)).toBe(true);
    expect(container.textContent).not.toContain("n/a");
    nav("/results/evidence");
    expect(inEn(fx.result.facts[0].fact)).toBe(true);
    expect(container.textContent).not.toContain("unknown time");
    nav("/results/firewall");
    expect(inEn(fx.firewall.items[0].title)).toBe(true);
    for (const path of ["/results", "/results/firewall", "/results/forecast"]) {
      nav(path);
      expect(container.textContent).not.toContain("n/a");
      expect(container.textContent).not.toContain("unknown time");
    }
  });

  it("a second run in Hindi mode re-translates and never shows the previous translation", async () => {
    let n = 0;
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", (url, o) => {
      if (url.startsWith("/api/explain")) { const i = ++n; return json({ ok: true, text: `अनुवाद ${i}` }); }
      if (url.startsWith("/api/analyze")) {
        const r = structuredClone(fx.result);
        r.forecast.summary = `${r.forecast.summary} (run ${n + 1})`;
        return sse([["data", fx.data], ["firewall", fx.firewall], ["result", r]]);
      }
      return base(url, o);
    });
    at("/analyse");
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    const run = () => fireEvent.click(screen.getByRole("button", { name: /के लिए जाँच चलाएँ/ }));
    const shown = () => container.querySelector("p.hindi")?.textContent;
    run();
    await waitFor(() => expect(shown()).toBe("अनुवाद 1"));
    nav("/analyse");
    run();
    await waitFor(() => expect(shown()).toBe("अनुवाद 2"));
    expect(n).toBe(2);
    expect(container.textContent).not.toContain("अनुवाद 1");
  });

  it("scorecard has 5 rows, each linking to a detail page", async () => {
    const { container } = await runDone();
    const h = screen.getByRole("heading", { name: "Scorecard", level: 2 });
    await waitFor(() => expect(document.activeElement).toBe(h));
    const rows = h.closest("section").querySelectorAll(".score-row");
    expect(rows).toHaveLength(5);
    const names = new Set();
    const routes = ["/results/firewall", "/results/evidence", "/results/debate", "/results/forecast", "/portfolio"];
    for (const row of rows) {
      const a = within(row).getByRole("link", { name: /^See details/ });
      expect(routes, a.textContent).toContain(a.getAttribute("href"));
      names.add(a.textContent);
    }
    expect(names.size).toBe(5);
    fireEvent.click(within(rows[2]).getByRole("link", { name: /^See details/ }));
    expect(location.pathname).toBe("/results/debate");
    expect(document.activeElement).toBe(h1());
    expect(container.querySelector("#h-debate")).toBeTruthy();
  });

  it("the results summary leads with the verdict, then the stock header shows the last price and the day's move", async () => {
    const { container } = await runDone();
    expect(h1().textContent).toBe("Results: Infosys (INFY)");
    const stock = container.querySelector("#stock");
    expect(stock.querySelector("h2").textContent).toBe("Infosys (INFY)");
    expect(stock.querySelector("h2 [lang=en]")).toBeTruthy();
    expect(stock.textContent).toContain("Rs 1,500");
    expect(stock.textContent).toContain("up 1.2% today");
    const short = screen.getByRole("heading", { name: "In short", level: 2 }).closest("section");
    expect(short.querySelector(".big")).toBeTruthy();
    expect(short.querySelector(".gauge")).toBeTruthy();
    expect(short.textContent).toContain("Confidence:");
  });

  it("while running, the step indicator shows progress and a status bar appears on other pages only", async () => {
    vi.stubGlobal("fetch", ((base) => (url, o) => (url.startsWith("/api/analyze") ? sseHang([["data", fx.data], ["firewall", fx.firewall]]) : base(url, o)))(globalThis.fetch));
    at("/analyse");
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(runBtn());
    await waitFor(() => expect(container.querySelector(".steps-head")?.textContent).toBe("Step 3 of 7: Facts"));
    expect(location.pathname).toBe("/results");
    expect(container.querySelectorAll("ol.steps > li.steps-done")).toHaveLength(2);
    expect(container.querySelectorAll("ol.steps [aria-current]")).toHaveLength(1);
    expect(screen.getByText("You can keep using the site; we will tell you when it is ready.")).toBeTruthy();
    const bar = () => container.querySelector(".runbar");
    expect(bar().getAttribute("role")).toBe("status");
    expect(bar().textContent).toBe("");
    nav("/portfolio");
    expect(bar().textContent).toContain("Analysis running: step 3 of 7 (Facts).");
    expect(within(bar()).getByRole("link", { name: "See progress" }).getAttribute("href")).toBe("/results");
    nav("/results/debate");
    expect(bar().textContent).toBe("");
  });

  it("after a finished run, the status bar offers the results on other pages but not on /results", async () => {
    const { container } = await runDone();
    const bar = () => container.querySelector(".runbar");
    expect(bar().textContent).toBe("");
    nav("/help");
    expect(bar().textContent).toContain("Results ready for Infosys.");
    expect(within(bar()).getByRole("link", { name: "See results" }).getAttribute("href")).toBe("/results");
    nav("/results/forecast");
    expect(bar().textContent).toBe("");
  });

  it("an empty submit shows an error summary, focuses it and links to the field", async () => {
    at("/analyse");
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Add this item" }));
    const sum = await screen.findByRole("group", { name: "There is a problem" });
    expect(document.activeElement).toBe(sum);
    const a = within(sum).getByRole("link");
    expect(a.getAttribute("href")).toBe("#own-text");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    fireEvent.click(a);
    expect(document.activeElement.id).toBe("own-text");
    expect(await violations()).toEqual([]);
  });
});

describe("pages and navigation", () => {
  it("first load sets the title and leaves focus alone", async () => {
    render(<App />);
    expect(document.title).toBe("Home · Common Sensex");
    expect(document.activeElement).toBe(document.body);
    expect(h1().textContent).toBe("Check a stock tip before you act on it");
  });

  it("a main-nav click changes the page, moves focus to the new h1 and updates the title; back works", async () => {
    render(<App />);
    const main = screen.getByRole("navigation", { name: "Main" });
    fireEvent.click(within(main).getByRole("link", { name: "Help" }));
    expect(location.pathname).toBe("/help");
    expect(h1().textContent).toBe("How to read the results");
    expect(document.activeElement).toBe(h1());
    expect(document.title).toBe("Help · Common Sensex");
    fireEvent.click(within(main).getByRole("link", { name: "Analyse" }));
    expect(document.title).toBe("Analyse · Common Sensex");
    expect(document.activeElement).toBe(h1());
    act(() => history.back());
    await waitFor(() => expect(h1().textContent).toBe("How to read the results"));
    expect(document.title).toBe("Help · Common Sensex");
  });

  it("modified clicks are left to the browser", () => {
    render(<App />);
    const a = within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Help" });
    expect(a.getAttribute("href")).toBe("/help");
    document.addEventListener("click", (e) => e.preventDefault(), { once: true }); // jsdom cannot navigate
    fireEvent.click(a, { ctrlKey: true });
    expect(location.pathname).toBe("/");
  });

  it("the active main-nav link has aria-current=page, and Results stays current below /results", () => {
    at("/results/debate");
    render(<App />);
    const main = screen.getByRole("navigation", { name: "Main" });
    expect(within(main).getByRole("link", { name: "Results" }).getAttribute("aria-current")).toBe("page");
    expect(main.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    const sub = screen.getByRole("navigation", { name: "Result pages" });
    expect(within(sub).getByRole("link", { name: "Debate" }).getAttribute("aria-current")).toBe("page");
    expect(sub.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Previous: Evidence" }).getAttribute("href")).toBe("/results/evidence");
    expect(screen.getByRole("link", { name: "Next: Forecast" }).getAttribute("href")).toBe("/results/forecast");
  });

  it("results with no run shows the empty state with a link to /analyse", () => {
    at("/results/evidence");
    render(<App />);
    expect(screen.getByRole("heading", { name: "No analysis yet", level: 2 })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start an analysis" }).getAttribute("href")).toBe("/analyse");
  });

  it("Home lists the 5 steps and Help has the glossary, tags and disclosures", () => {
    const { container, unmount } = render(<App />);
    expect(container.querySelectorAll("ol.how > li")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Start an analysis" }).getAttribute("href")).toBe("/analyse");
    expect(screen.getByRole("link", { name: "How to read the results" }).getAttribute("href")).toBe("/help");
    unmount();
    at("/help");
    const view = render(<App />);
    expect(view.container.querySelectorAll("dl.glossary dt")).toHaveLength(14);
    expect(view.container.textContent).toContain("Education, not investment advice.");
    expect(view.container.textContent).toContain("Paper trading only");
    expect(view.container.textContent).toContain("No promised returns");
  });

  it("an unknown path shows Not found with a link home", () => {
    at("/nope/nothing");
    render(<App />);
    expect(h1().textContent).toBe("Page not found");
    expect(document.title).toBe("Page not found · Common Sensex");
    expect(screen.getByRole("link", { name: "Go to the home page" }).getAttribute("href")).toBe("/");
  });
});
