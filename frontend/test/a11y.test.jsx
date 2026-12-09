// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    expect(await violations()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("heading", { name: "Common Sensex", level: 1 })).toBeTruthy();
  });
});
