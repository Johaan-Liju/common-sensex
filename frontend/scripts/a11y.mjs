// Documents the accessibility check; it starts nothing itself.
import { existsSync } from "node:fs";

const axe = "node_modules/axe-core/axe.min.js";
console.log(`Accessibility check (axe-core, WCAG 2.2 AA):
 1. Start the API:   .venv/Scripts/python -m uvicorn api:app --port 8000   (from the repo root)
 2. Build the app:   npm run build
 3. Open http://localhost:8000 in a browser and inject ${axe}
 4. Run in the page console:  await axe.run(document, { runOnly: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa","best-practice"] })
 5. Repeat after one analysis run, with all results visible. Expected: zero violations both times.
Contrast of the palette: npm run contrast`);
if (!existsSync(axe)) { console.error("axe-core is not installed: run npm install"); process.exit(1); }
