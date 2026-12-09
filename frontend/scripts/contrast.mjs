// Prints WCAG contrast ratios for the palette in src/styles.css and exits 1 if any pair is too low.
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const themes = {
  light: { bg: "#f8f5ee", surface: "#efeadd", text: "#1b1a17", muted: "#54503f", accent: "#7d1d2c", onAccent: "#fffdf8",
    border: "#7a7465", focus: "#1d3f8f", ok: "#1e5e30", warn: "#7a4700", bad: "#a3211c", noticeBg: "#f1e6c8" },
  dark: { bg: "#171613", surface: "#221f1a", text: "#ece8dd", muted: "#bcb6a6", accent: "#eba3ab", onAccent: "#1a1012",
    border: "#8d8777", focus: "#a9c0ff", ok: "#86d89f", warn: "#f2c46d", bad: "#ff9d97", noticeBg: "#33290f" },
};
// [foreground, background, minimum ratio]: 4.5 for text, 3 for UI parts and icons
const pairs = (t) => [
  ["text", "bg", 4.5], ["text", "surface", 4.5], ["muted", "bg", 4.5], ["muted", "surface", 4.5],
  ["accent", "bg", 4.5], ["accent", "surface", 4.5], ["onAccent", "accent", 4.5], ["text", "noticeBg", 4.5],
  ["ok", "bg", 4.5], ["ok", "surface", 4.5], ["warn", "bg", 4.5], ["warn", "surface", 4.5], ["bad", "bg", 4.5], ["bad", "surface", 4.5],
  ["border", "bg", 3], ["border", "surface", 3], ["focus", "bg", 3], ["focus", "surface", 3], ["focus", "noticeBg", 3], ["warn", "noticeBg", 4.5], ["bad", "noticeBg", 4.5], ["border", "noticeBg", 3],
];
let failed = false;
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n${name} theme`);
  for (const [f, b, min] of pairs(t)) {
    const r = ratio(t[f], t[b]);
    const ok = r >= min;
    failed ||= !ok;
    console.log(`  ${f} ${t[f]} on ${b} ${t[b]}: ${r.toFixed(2)}:1 (need ${min}) ${ok ? "ok" : "FAIL"}`);
  }
}
process.exit(failed ? 1 : 0);
