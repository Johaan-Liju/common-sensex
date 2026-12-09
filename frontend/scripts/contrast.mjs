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
  light: { bg: "#ffffff", surface: "#f3f6f5", text: "#17201c", muted: "#46534d", link: "#0a4fb3", accent: "#0b5c4f", onAccent: "#ffffff",
    border: "#667871", focus: "#0a4fb3", ok: "#1b6a32", warn: "#7a4700", bad: "#a31f1c", noticeBg: "#fff4d6" },
  dark: { bg: "#111715", surface: "#1a2420", text: "#e9efec", muted: "#b7c3bd", link: "#8dbcff", accent: "#7fd8c4", onAccent: "#0d1411",
    border: "#80918a", focus: "#8dbcff", ok: "#86d89f", warn: "#f2c46d", bad: "#ff9d97", noticeBg: "#3a2f10" },
};
// [foreground, background, minimum ratio]: 4.5 for text, 3 for UI parts and icons
const pairs = (t) => [
  ["text", "bg", 4.5], ["text", "surface", 4.5], ["muted", "bg", 4.5], ["muted", "surface", 4.5],
  ["link", "bg", 4.5], ["link", "surface", 4.5], ["onAccent", "accent", 4.5], ["text", "noticeBg", 4.5],
  ["ok", "bg", 4.5], ["ok", "surface", 4.5], ["warn", "bg", 4.5], ["warn", "surface", 4.5], ["bad", "bg", 4.5], ["bad", "surface", 4.5],
  ["border", "bg", 3], ["border", "surface", 3], ["focus", "bg", 3], ["focus", "surface", 3], ["accent", "bg", 3],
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
