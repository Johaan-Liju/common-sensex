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
  light: { bg: "#f0ead6", surface: "#f8f4e8", inputBg: "#fcfaf3", text: "#1b1a17", muted: "#565040", accent: "#7d1d2c", accentHover: "#63121f", onAccent: "#fffdf8",
    border: "#857e6a", focus: "#1d3f8f", ok: "#1e5e30", warn: "#7a4700", bad: "#a3211c", noticeBg: "#f3e9cc",
    tagOk: "#dcebdf", tagWarn: "#f3e3c3", tagBad: "#f6dbd8", tagNeutral: "#e6e1d3" },
};
// [foreground, background, minimum ratio]: 4.5 for text, 3 for UI parts and icons
const surfaces = ["bg", "surface", "inputBg"];
const pairs = () => [
  ...surfaces.flatMap((s) => ["text", "muted", "accent", "ok", "warn", "bad"].map((f) => [f, s, 4.5])),
  ["onAccent", "accent", 4.5], ["onAccent", "accentHover", 4.5], ["text", "noticeBg", 4.5], ["muted", "noticeBg", 4.5],
  ["warn", "noticeBg", 4.5], ["bad", "noticeBg", 4.5],
  ...surfaces.flatMap((s) => [["border", s, 3], ["focus", s, 3]]),
  ["focus", "noticeBg", 3], ["border", "noticeBg", 3],
  // status tags: text colour on its tag background, and the tag border-less edge against the card it sits on is decoration
  ["ok", "tagOk", 4.5], ["warn", "tagWarn", 4.5], ["bad", "tagBad", 4.5], ["muted", "tagNeutral", 4.5],
];
let failed = false;
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n${name} theme`);
  for (const [f, b, min] of pairs()) {
    const r = ratio(t[f], t[b]);
    const ok = r >= min;
    failed ||= !ok;
    console.log(`  ${f} ${t[f]} on ${b} ${t[b]}: ${r.toFixed(2)}:1 (need ${min}) ${ok ? "ok" : "FAIL"}`);
  }
}
process.exit(failed ? 1 : 0);
