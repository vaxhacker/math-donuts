#!/usr/bin/env node
/* Contact sheets of the scenes (SPEC.md section 39): every scene in the Presets menu, chosen from the
   menu on a freshly loaded page (dark theme, 1920 x 1080, headless Chrome with SwiftShader), the 3D
   figure alone (.stagebox) saved as shots/scene-<id>.png, then laid out in a grid with each name under
   its picture. Run `npm run build` first.

     node scripts/scene-sheet.mjs                       every scene: shots/scene-<id>.png and shots/scenes-1.png, -2.png
     node scripts/scene-sheet.mjs --only d-lobes,s-roof just these (and a sheet of them: shots/scenes-only.png)
     node scripts/scene-sheet.mjs --sheet-only          no new pictures: lay out the ones already in shots/
     node scripts/scene-sheet.mjs --dropped notes.json  a sheet of pictures already taken, each with a word on
                                                        why it was dropped: [{ "id", "name", "why" }] -> shots/scenes-dropped.png
     --per 20      pictures per sheet (default 20, five across)
     --file x.html the page (default dist/donut-sim.html)

   Prints, for each scene, any line the figure shows (a "not to be trusted" line must never appear) and
   fails on console errors or uncaught exceptions. */

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const flag = (name) => argv.includes('--' + name);
const ONLY = (opt('only', '') || '').split(',').filter(Boolean);
const FILE = resolve(ROOT, opt('file', 'dist/donut-sim.html'));
const DROPPED = opt('dropped', '');
const PER = Number(opt('per', '20'));
const OUT = resolve(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: 'dark' });
const page = await ctx.newPage();
page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') problems.push(`CONSOLE ${t}: ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`UNCAUGHT: ${e.message}`));

async function load() {
  await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
  await page.waitForSelector('.stagebox canvas', { timeout: 15000 });
  await page.waitForTimeout(600);
}
const openMenu = async () => {
  await page.locator('button[aria-label^="Presets"]').click();
  await page.locator('.menu-presets').waitFor({ timeout: 3000 });
};

/** The scenes in the menu, in menu order: [{ id, name }]. */
async function scenesInMenu() {
  await load();
  await openMenu();
  const list = await page.$$eval('.menu-presets .pm-scenes button[data-preset]', (bs) =>
    bs.map((b) => ({ id: b.dataset.preset, name: b.querySelector('.menu-name').textContent.trim() })));
  await page.keyboard.press('Escape');
  return list;
}

/** Choose one scene from the menu on a fresh page and save the 3D figure. Returns the figure's note. */
async function shoot(sc) {
  await load();
  await openMenu();
  await page.locator(`.menu-presets button[data-preset="${sc.id}"]`).click();
  await page.mouse.move(4, 1070); // off the figure, so no pointer tip is left on it
  await page.waitForTimeout(1600); // the terms ease in
  const note = await page.locator('.stagebox .fig-note, .fig-panel .fig-note').first().textContent({ timeout: 300 }).catch(() => null);
  await page.locator('.stagebox').first().screenshot({ path: `${OUT}/scene-${sc.id}.png` });
  return note;
}

/** Lay pictures out in a grid, five across, each with its name (and a word on why) under it. */
async function sheet(items, path, title) {
  const cells = items.map((it) => {
    const f = `${OUT}/scene-${it.id}.png`;
    const src = existsSync(f) ? 'data:image/png;base64,' + readFileSync(f).toString('base64') : '';
    return `<figure><img src="${src}"><figcaption><b>${it.name}</b>${it.why ? `<span>${it.why}</span>` : ''}</figcaption></figure>`;
  }).join('');
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15171a;color:#e8e8e8;font:15px/1.3 system-ui,sans-serif;padding:16px;width:${5 * 372 + 16}px}
    h1{font-size:18px;font-weight:600;margin:0 0 12px}
    .g{display:grid;grid-template-columns:repeat(5,360px);gap:12px}
    figure{margin:0}
    img{width:360px;display:block;border:1px solid #333;background:#000}
    figcaption{padding:4px 2px 0;display:grid}
    figcaption span{color:#e0a060;font-size:13px}
  </style><h1>${title}</h1><div class="g">${cells}</div>`;
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 5 * 372 + 48, height: 800 });
  await p.setContent(html, { waitUntil: 'load' });
  await p.screenshot({ path, fullPage: true });
  await p.close();
  console.log(`sheet: ${path}`);
}

if (DROPPED) {
  const items = JSON.parse(readFileSync(resolve(ROOT, DROPPED), 'utf8'));
  await sheet(items, `${OUT}/scenes-dropped.png`, `Scenes dropped (${items.length})`);
} else {
  let scenes = await scenesInMenu();
  if (ONLY.length) scenes = scenes.filter((s) => ONLY.includes(s.id));
  if (!flag('sheet-only')) {
    for (const sc of scenes) {
      const note = await shoot(sc);
      const bad = note && /not to be trusted/.test(note);
      console.log(`${bad ? 'UNTRUE ' : ''}${sc.id.padEnd(14)} ${sc.name}${note ? `   [figure says: ${note}]` : ''}`);
      if (bad) problems.push(`${sc.id}: ${note}`);
    }
  }
  if (ONLY.length) await sheet(scenes, `${OUT}/scenes-only.png`, `Scenes (${scenes.length})`);
  else {
    const n = Math.ceil(scenes.length / PER);
    for (let k = 0; k < n; k++) {
      const part = scenes.slice(Math.round((k * scenes.length) / n), Math.round(((k + 1) * scenes.length) / n));
      await sheet(part, `${OUT}/scenes-${k + 1}.png`, `Scenes ${k + 1} of ${n} (${scenes.length} in all)`);
    }
  }
}

await browser.close();
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
