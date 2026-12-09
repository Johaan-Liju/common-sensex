// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import App from "../src/App.jsx";
import fx from "./fixture.json";

const json = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const sse = (events) => {
  const bytes = new TextEncoder().encode(events.map(([n, p]) => `event: ${n}\ndata: ${JSON.stringify(p)}\n\n`).join(""));
  let sent = false;
  return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: bytes })) }) } });
};
const HI = "सारांश हिंदी में";

beforeEach(() => {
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

describe("accessibility", () => {
  it("empty state has no axe violations and the basic structure", async () => {
    const { container } = render(<App />);
    await loaded();
    structure(container);
    expect(await violations()).toEqual([]);
  });

  it("results state has no axe violations, labelled inputs and a Hindi block", async () => {
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /Run analysis for Infosys/ }));
    await screen.findByRole("heading", { name: "Forecast" });
    structure(container);
    fireEvent.click(screen.getByRole("button", { name: "Show in Hindi" }));
    await waitFor(() => expect(container.querySelector('[lang="hi"].hindi')).toBeTruthy());
    expect(container.querySelector('[lang="hi"].hindi').textContent).toBe(HI);
    expect(await violations()).toEqual([]);
  });

  it("language switch changes lang, labels and translates the summary", async () => {
    const { container } = render(<App />);
    await loaded();
    const hindi = screen.getByRole("button", { name: "हिन्दी" });
    expect(hindi.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(hindi);
    expect(document.documentElement.lang).toBe("hi");
    expect(localStorage.getItem("lang")).toBe("hi");
    expect(hindi.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "कॉमन सेंसेक्स", level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "जाँच चलाएँ", level: 2 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /के लिए जाँच चलाएँ/ }));
    await screen.findByRole("heading", { name: "अनुमान" });
    await waitFor(() => expect(container.querySelector('p[lang="hi"]:not(.hindi)')?.textContent).toBe(HI));
    structure(container);
    const stress = container.querySelector('[aria-label="तनाव परीक्षण की तालिका, स्क्रॉल करने योग्य"]').textContent;
    expect(stress).toContain("बाज़ार 10% गिरता है");
    expect(stress).toContain("बैंकिंग सेक्टर 12% गिरता है");
    expect(stress).toContain("₹50,000");
    for (const s of fx.portfolio.stress_tests) expect(stress).not.toContain(s.name);
    expect(stress).not.toMatch(/Nifty|Every holding|Only Banking/);
    expect(container.textContent).toContain("पिछली हर 20 में से 19 चार-हफ्ते की अवधियों में इस मिश्रण का नुकसान 6.2% से कम रहा");
    expect(container.textContent).not.toContain("In 19 of every 20");
    expect(container.textContent).not.toContain("chance of beating the Nifty");
    expect(await violations()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("heading", { name: "Common Sensex", level: 1 })).toBeTruthy();
  });

  it("Hindi mode marks English content lang=en and never shows n/a or unknown time", async () => {
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    fireEvent.click(screen.getByRole("button", { name: /के लिए जाँच चलाएँ/ }));
    await screen.findByRole("heading", { name: "अनुमान" });
    const inEn = (text) => [...container.querySelectorAll('[lang="en"]')].some((el) => el.textContent.includes(text));
    const arg = fx.result.arguments[0];
    expect(inEn(arg.claim)).toBe(true);
    expect(inEn(fx.result.facts[0].fact)).toBe(true);
    expect(inEn(fx.firewall.items[0].title)).toBe(true);
    expect(container.textContent).not.toContain("n/a");
    expect(container.textContent).not.toContain("unknown time");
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
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    const run = () => fireEvent.click(screen.getByRole("button", { name: /के लिए जाँच चलाएँ/ }));
    const shown = () => container.querySelector('p[lang="hi"]:not(.hindi)')?.textContent;
    run();
    await waitFor(() => expect(shown()).toBe("अनुवाद 1"));
    run();
    await waitFor(() => expect(shown()).toBe("अनुवाद 2"));
    expect(n).toBe(2);
    expect(container.textContent).not.toContain("अनुवाद 1");
  });

  it("scorecard has 5 rows, each linking to an existing section", async () => {
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /Run analysis for Infosys/ }));
    const h = await screen.findByRole("heading", { name: "Scorecard", level: 2 });
    await waitFor(() => expect(document.activeElement).toBe(h));
    const rows = h.closest("section").querySelectorAll(".score-row");
    expect(rows).toHaveLength(5);
    const names = new Set();
    for (const row of rows) {
      const a = within(row).getByRole("link", { name: /^See details/ });
      expect(container.querySelector(a.getAttribute("href")), a.textContent).toBeTruthy();
      names.add(a.textContent);
    }
    expect(names.size).toBe(5);
  });

  it("the stock header shows the last price and the day's move", async () => {
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /Run analysis for Infosys/ }));
    await screen.findByRole("heading", { name: "Scorecard" });
    const stock = container.querySelector("#stock");
    expect(stock.querySelector("h2").textContent).toBe("Infosys (INFY)");
    expect(stock.querySelector("h2 [lang=en]")).toBeTruthy();
    expect(stock.textContent).toContain("Rs 1,500");
    expect(stock.textContent).toContain("up 1.2% today");
  });

  it("the step indicator shows 7 complete segments after the run", async () => {
    const { container } = render(<App />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: /Run analysis for Infosys/ }));
    await screen.findByRole("heading", { name: "Forecast" });
    expect(container.querySelectorAll("ol.steps > li.steps-done")).toHaveLength(7);
    expect(container.querySelectorAll('ol.steps [aria-current]').length).toBeLessThanOrEqual(1);
    expect(container.querySelector(".steps-head").textContent).toBe("All 7 steps complete");
  });

  it("an empty submit shows an error summary, focuses it and links to the field", async () => {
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
