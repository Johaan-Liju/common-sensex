import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = path.join(here, 'raw'), shots = path.join(here, 'screenshots'), audio = path.join(here, 'audio');
// Cached Playwright ffmpeg is rev 1013 but this playwright wants 1011: same binary, copied under the expected name into a private browsers dir.
const pw = path.join(raw, 'pw');
// (the cached 1013 build crashes on vp8 here, so the system ffmpeg is used instead)
const src = 'C:/ProgramData/chocolatey/lib/ffmpeg/tools/ffmpeg/bin/ffmpeg.exe';
fs.mkdirSync(path.join(pw, 'ffmpeg-1011'), { recursive: true });
fs.copyFileSync(src, path.join(pw, 'ffmpeg-1011', 'ffmpeg-win64.exe'));
fs.writeFileSync(path.join(pw, 'ffmpeg-1011', 'INSTALLATION_COMPLETE'), '');
process.env.PLAYWRIGHT_BROWSERS_PATH = pw;
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/Johaan Liju/AppData/Local/npm-cache/_npx/a1722018f28f9df2/node_modules/playwright-core');

const FFMPEG = 'C:/ProgramData/chocolatey/bin/ffmpeg.exe', FFPROBE = 'C:/ProgramData/chocolatey/bin/ffprobe.exe';
const BASE = 'http://localhost:8000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dur = (id) => parseFloat(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(audio, id + '.wav')]).toString()) * 1000 + 700;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: raw, size: { width: 1280, height: 720 } } });
const t0 = Date.now();
const page = await ctx.newPage();
const now = () => Date.now() - t0;
const timeline = [];
const clips = []; // [wav id, start ms]
const shot = (name, full = false) => page.screenshot({ path: path.join(shots, name + '.png'), fullPage: full });

async function scrollTo(target, ms) {
  await page.evaluate(async ([target, ms]) => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const to = Math.max(0, Math.min(target === 'bottom' ? max : target, max));
    const from = scrollY, steps = Math.max(1, Math.round(ms / 40));
    for (let i = 1; i <= steps; i++) { scrollTo(0, from + (to - from) * i / steps); await new Promise((r) => setTimeout(r, 40)); }
  }, [target, ms]);
}
async function hl(loc) {
  await loc.scrollIntoViewIfNeeded();
  await loc.evaluate((e) => { e.style.outline = '3px solid #7a1f2b'; e.style.outlineOffset = '2px'; });
  await sleep(600);
  await loc.click();
  await loc.evaluate((e) => { e.style.outline = ''; }).catch(() => {});
  await sleep(300);
}

const cur = {};
async function scene(name, id, fn) {
  cur.id = id;
  const start = now();
  timeline.push({ scene: name, start_s: +(start / 1000).toFixed(1) });
  await fn(start);
  clips.push([cur.id, start]);
  const need = dur(cur.id);
  while (now() < start + need) await sleep(100);
  timeline.at(-1).end_s = +(now() / 1000).toFixed(1);
  timeline.at(-1).clip = cur.id;
}
const main = (n) => page.locator('nav.main-nav').getByRole('link', { name: n, exact: true });
const sub = (re) => page.getByRole('navigation', { name: 'Result pages' }).getByRole('link', { name: re });
const top0 = () => page.evaluate(() => scrollTo(0, 0));
// Slow read of the page, sized to the narration clip.
const read = async (id, lead = 1500) => { await sleep(lead); await scrollTo('bottom', Math.max(2500, dur(id) - lead - 1500)); };
let fwStatus = 'unknown';

await page.goto(BASE + '/');
await page.waitForSelector('h1');

await scene('Home', '01-home', async () => {
  await sleep(1200); await shot('01-home');
  const how = await page.getByRole('heading', { name: 'How one analysis works' }).evaluate((e) => e.getBoundingClientRect().top + scrollY);
  const total = dur('01-home') - 1200 - 3500;
  await scrollTo(how - 40, total * 0.45); await scrollTo('bottom', total * 0.55);
  await scrollTo(0, 1800);
});
await scene('Analyse', '02-analyse', async (start) => {
  await hl(main('Analyse'));
  await page.waitForSelector('input[name=stock]');
  await sleep(800); await shot('02-analyse');
  await hl(page.locator('label.radio', { hasText: 'Infosys' }));
  await hl(page.getByRole('button', { name: 'Add demo test item: Fake fraud rumour' }));
  await scrollTo('bottom', 3000);
  await shot('02b-analyse-ready');
});
await scene('Live progress', '03-progress', async (start) => {
  await hl(page.getByRole('button', { name: /^Run analysis for Infosys/ }));
  await page.waitForSelector('#h-progress');
  await sleep(3000); await shot('03-results-in-progress');
  let retried = 0;
  while (now() < start + 4 * 60 * 1000) {
    if (await page.locator('#h-scorecard').count()) break;
    const retry = page.getByRole('button', { name: 'Try again' });
    if (await retry.count()) {
      if (retried++) throw new Error('analysis errored twice');
      await hl(retry);
    }
    await sleep(1000);
  }
  if (!(await page.locator('#h-scorecard').count())) throw new Error('timed out waiting for scorecard');
});
await scene('Summary', '04-summary', async () => {
  await top0(); await sleep(1500); await shot('04-results-summary'); await shot('04b-results-summary-full', true);
  await scrollTo('bottom', dur('04-summary') - 4000);
});
await scene('Firewall', '05b-firewall-other', async () => {
  await top0();
  await hl(sub(/^Firewall/));
  await page.waitForSelector('#h-firewall');
  // the demo item's card, wherever it sits (blocked / watch / passed group)
  const txt = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('ul.feed').forEach((ul) => {
      const h = ul.closest('details')?.querySelector('summary') || [...document.querySelectorAll('.not-verified h3')].filter((x) => x.compareDocumentPosition(ul) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
      ul.querySelectorAll(':scope > li').forEach((li) => out.push((h?.textContent || '?') + ' || ' + li.textContent.replace(/\s+/g, ' ')));
    });
    return out.find((o) => /demo test item|fake fraud|SEBI raids/i.test(o)) || '';
  });
  fwStatus = /^[^|]*blocked/i.test(txt) ? 'Blocked' : /^[^|]*watch/i.test(txt) ? 'Watch' : /^[^|]*passed/i.test(txt) ? 'Passed' : 'not found';
  console.log('demo item:', JSON.stringify(txt.slice(0, 400)), '=>', fwStatus);
  cur.id = fwStatus === 'Blocked' ? '05a-firewall-blocked' : '05b-firewall-other';
  await sleep(1000); await shot('05-firewall');
  const t = await page.locator('.not-verified').evaluate((e) => e.getBoundingClientRect().top + scrollY).catch(() => 400);
  await scrollTo(t - 20, 1500);
  await sleep(500);
  await scrollTo('bottom', Math.max(2500, dur(cur.id) - 5000));
});
await scene('Evidence', '06-evidence', async () => {
  await top0(); await hl(sub(/Evidence/)); await page.waitForSelector('#h-evidence'); await sleep(800); await shot('06-evidence'); await scrollTo('bottom', 3500);
});
await scene('Debate', '07-debate', async () => {
  await top0(); await hl(sub(/Debate/)); await page.waitForSelector('#h-debate, .struck, h2'); await sleep(800); await shot('07-debate');
  const struck = await page.locator('.struck').count();
  console.log('struck claims on debate page:', struck);
  timeline.at(-1).struck = struck;
  if (struck) { const y = await page.locator('.struck').first().evaluate((e) => e.getBoundingClientRect().top + scrollY); await scrollTo(y - 150, 3000); await sleep(1500); await scrollTo('bottom', 3500); }
  else await scrollTo('bottom', 6000);
});
await scene('Forecast', '08-forecast', async () => {
  await top0(); await hl(sub(/Forecast/)); await page.waitForSelector('#h-forecast, h2'); await sleep(800); await shot('08-forecast'); await scrollTo('bottom', 5000);
});
await scene('Portfolio', '09-portfolio', async () => {
  await top0(); await hl(main('Portfolio')); await page.waitForSelector('h1'); await sleep(2000); await shot('09-portfolio'); await scrollTo('bottom', 6000);
});
await scene('Track record', '10-track', async () => {
  await top0(); await hl(main('Track record')); await page.waitForSelector('h1'); await sleep(2000); await shot('10-track-record'); await scrollTo('bottom', 2500);
});
await scene('Help', '11-help', async () => {
  await top0(); await hl(main('Help')); await page.waitForSelector('h1'); await sleep(1500); await shot('11-help');
  await scrollTo(700, 2500); await sleep(500);
  await top0(); await hl(main('Results')); await sleep(1200);
  await hl(page.locator('.toolbar button:text-is("हिन्दी")')); await sleep(2000); await shot('12-results-hindi');
  await hl(page.locator('.toolbar button:text-is("A+")')); await sleep(1500);
  await hl(page.locator('.toolbar button:text-is("A")'));
  await hl(page.locator('.toolbar button:text-is("English")'));
  await sleep(500);
});
await scene('Close', '12-close', async () => {
  await top0(); await hl(main('Home')); await page.waitForSelector('h1'); await sleep(500);
});

const lastEnd = timeline.at(-1).end_s;
const vid = page.video();
await ctx.close(); await browser.close();
const webm = await vid.path();
fs.writeFileSync(path.join(raw, 'timeline.json'), JSON.stringify({ timeline, clips, fwStatus, webm, lastEnd }, null, 1));

// Mix narration at scene starts and mux.
const args = ['-y', '-i', webm];
clips.forEach(([id]) => args.push('-i', path.join(audio, id + '.wav')));
const f = clips.map(([, st], i) => `[${i + 1}:a]aresample=44100,adelay=${Math.round(st)}:all=1[a${i}]`).join(';') +
  ';' + clips.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${clips.length}:normalize=0:duration=longest[a]`;
args.push('-filter_complex', f, '-map', '0:v', '-map', '[a]', '-t', String(lastEnd + 1.5),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', path.join(here, 'common-sensex-demo.mp4'));
execFileSync(FFMPEG, args, { stdio: 'inherit' });
console.log(JSON.stringify({ timeline, fwStatus }, null, 1));
