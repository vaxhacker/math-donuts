#!/usr/bin/env node
/* Screenshots of the "Pull a number out" panel in the built page, one per state, at a chosen dock
   width. The right dock's width is set the way the reader sets it (localStorage
   `donut-sim.dock.w`, read by App.tsx into `--dock-w` on `.bench`); the page is let grow to its full
   height (injected CSS) so the whole panel can be photographed in one piece.

   node scripts/pull-shots.mjs [--only name,name] [--file dist/donut-sim.html]

   Writes shots/pull-<name>.png. Fails (exit 1) on console errors or warnings, uncaught exceptions,
   outside requests, sideways overflow inside the panel, or the word "trip" anywhere in the panel's
   text or labels. */

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) args[a.slice(2)] = true;
  else { args[a.slice(2)] = next; i++; }
}
const only = args.only ? String(args.only).split(',') : null;
const file = resolve(ROOT, String(args.file || 'dist/donut-sim.html'));
mkdirSync(resolve(ROOT, 'shots'), { recursive: true });

const P = '#fold-pull';
const chip = (k) => `${P} >> role=radio[name=/^Pull out ${k.replace('.', '\\.')}(,| |$)/]`;
/** The panel's body is built only while it is in view: bring it into view first. */
const near = async (page) => {
  // the page can still be growing (a long list on the left), so scroll until the panel's top stays in view
  for (let i = 0; i < 6; i++) {
    await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), P);
    await page.waitForTimeout(350);
    const top = await page.evaluate((sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? 0, P);
    if (top > -50 && top < 400) break;
  }
};
const steps = {
  k: (k) => async (page) => { await near(page); await page.locator(chip(String(k).replace('-', '−'))).first().click(); },
  type: (text) => async (page) => {
    await near(page);
    const box = page.locator(`${P} input.pull-type-in`);
    await box.fill(String(text));
    await box.press('Enter');
  },
  nMode: async (page) => { await near(page); await page.locator(`${P} >> role=radio[name="N positions"]`).click(); },
  nDown: async (page) => { await near(page); await page.locator(`${P} >> role=button[name="N, how many positions: less"]`).click(); },
  preset: (name) => async (page) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('role=button[name="Presets: fill the shape with a ready-made list"]').click();
    // the menu can run past the bottom of the window: click its item without scrolling to it
    await page.locator('.menu button', { hasText: name }).first().evaluate((el) => el.click());
  },
  take: async (page) => { await near(page); await page.locator(`${P} button`, { hasText: /^Take / }).click(); },
  putBack: async (page) => { await near(page); await page.locator(`${P} button`, { hasText: 'Put them all back' }).click(); },
  shape: (name) => async (page) => page.locator(`role=radio[name="${name}"]`).first().click(),
  line: (name) => async (page) => page.locator(`[aria-label="The line runs"] >> role=radio[name="${name}"]`).click(),
  /** Set the white dot's coordinate (by its plain name, "round the hole") in the Position panel. */
  dot: (plain, value) => async (page) => {
    // the Position panel builds its body only while it is in view, like this one
    await page.evaluate(() => document.querySelector('#fold-position')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    const f = page.locator(`input.coord-field[aria-label="White dot: ${plain}"]`).first();
    await f.scrollIntoViewIfNeeded();
    await f.click();
    await f.fill(String(value));
    await f.press('Enter');
  },
  click: (sel) => async (page) => { if (sel.startsWith(P)) await near(page); await page.locator(sel).first().click({ timeout: 8000 }); },
  dark: async (page) => page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }),
  wait: (ms) => async (page) => page.waitForTimeout(ms),
  /** Press a button (found by its text) n times. */
  times: (text, n) => async (page) => { const b = page.locator('button', { hasText: text }).first(); for (let i = 0; i < n; i++) await b.evaluate((el) => el.click()); },
  /** Start counting how often each name on the sheet changes side. */
  resetSides: async (page) => page.evaluate(() => { window.__pullSides = {}; }),
};
const S = steps;

/* The scenes of SPEC.md section 21, then the older ones of section 20. */
const SCENES = {
  opening: [S.k(3)],
  'k-1': [S.k(1)],
  'k-2': [S.k(2)],
  'one-3': [S.preset('One whole number (3)'), S.k(3)],
  'dot-120': [S.k(3), S.dot('round the hole', 120)],
  'dot-300': [S.k(3), S.dot('round the hole', 300)],
  'dot-200': [S.k(3), S.dot('round the hole', 200)],
  'k-minus-3': [S.k(-3)],
  'square-n4': [S.preset('Square wave'), S.nMode, S.k(3)],
  'chip-2.5': [S.k(2.5)],
  'odd-in-donut': [S.click('button.chip-odd'), S.k(3)],
  disc: [S.shape('Disc'), S.k(3)],
  sphere: [S.shape('Sphere'), S.k(1)],
  sheet: [S.shape('Flat sheet'), S.k(3)],
  'tube-0': [S.line('round the tube'), S.k(0)],
  'primes-97': [S.preset('Primes up to 97'), S.k(97)],
  // 97 alone, and six numbers 86 to 97 (the presets for big numbers are held back in this copy):
  // "One whole number (3)" or "Primes only", then "× pattern 1" pressed until the numbers are big
  'alone-97': [S.preset('One whole number (3)'), S.times('× pattern 1', 94), S.k(3)],
  'big-97': [S.preset('Primes only'), S.times('× pattern 1', 84), S.type(97)],
  'big-96': [S.preset('Primes only'), S.times('× pattern 1', 84), S.type(96)],
  'primes-96': [S.preset('Primes up to 97'), S.type(96)],
  'all99-3': [S.preset('Every whole number from 1 to 99'), S.k(3)],
  'typed-bad': [S.type('2.5')],
  'walk-half': [S.k(3), S.click(`${P} button:has-text("Go once round")`), S.wait(2400)],
  'walk-1': [S.k(3), S.click(`${P} button:has-text("Go once round")`), S.wait(700)],
  'walk-2': [S.k(3), S.click(`${P} button:has-text("Go once round")`), S.wait(1700)],
  'walk-3': [S.k(3), S.click(`${P} button:has-text("Go once round")`), S.wait(3200)],
  'walk-4': [S.k(3), S.click(`${P} button:has-text("Go once round")`), S.wait(4300)],
  'walk-full': [S.k(3), S.resetSides, S.click(`${P} button:has-text("Go once round")`), S.wait(5600)],
  dark: [S.dark, S.k(3)],
  // section 20's scenes, kept
  'square-7': [S.preset('Square wave'), S.k(7)],
  'square-7-out': [S.preset('Square wave'), S.k(7), S.take],
  'square-empty': [S.preset('Square wave'), S.k(7), S.take, S.k(5), S.take, S.k(3), S.take, S.k(1), S.take],
  'square-back': [S.preset('Square wave'), S.k(7), S.take, S.k(5), S.take, S.k(3), S.take, S.k(1), S.take, S.putBack],
  'odd-chip': [S.click('button.chip-odd'), S.k(2.5)],
  'shifted': [S.click('button:has-text("Shift 30°")'), S.k(3)],
  'disc-out': [S.shape('Disc'), S.line('out from the centre'), S.k(3)],
};

// each scene at 460 px; the first three also at 340 and 700
const RUNS = [];
for (const [name, todo] of Object.entries(SCENES)) RUNS.push({ name, todo, width: 460 });
for (const name of ['opening', 'k-1', 'k-2']) for (const width of [340, 700]) RUNS.push({ name: `${name}-${width}`, todo: SCENES[name], width });
RUNS.push({ name: 'square-n4-340', todo: SCENES['square-n4'], width: 340 });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = false;
for (const run of RUNS) {
  if (only && !only.includes(run.name)) continue;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const problems = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') problems.push(`CONSOLE ${t}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`UNCAUGHT: ${e.message}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('file://') && !u.startsWith('data:')) problems.push(`OUTSIDE REQUEST: ${u}`); });
  await page.addInitScript((w) => { try { localStorage.setItem('donut-sim.dock.w', String(w)); localStorage.setItem('donut-sim.fold.pull', '1'); } catch { /* none */ } }, run.width);
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.waitForSelector('.stagebox', { timeout: 15000 });
  await page.addStyleTag({ content: '.screen{height:auto!important;max-height:none!important}.bench-col{overflow:visible!important}' });
  await page.waitForTimeout(500);
  try {
    for (const step of run.todo) { await step(page); await page.waitForTimeout(250); }
  } catch (e) { problems.push(`STEP FAILED: ${String(e).slice(0, 200)}`); }
  const panel = page.locator(P);
  if (!run.name.startsWith('walk')) { await near(page); await page.waitForTimeout(600); }
  const info = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const labels = [...el.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' | ');
    return { over: el.scrollWidth - el.clientWidth, width: el.getBoundingClientRect().width, text: el.textContent ?? '', labels };
  }, P);
  if (!info) problems.push('NO PANEL');
  else {
    if (info.over > 0) problems.push(`OVERFLOW IN PANEL: ${info.over}px`);
    if (/\btrips?\b/i.test(info.text + ' ' + info.labels)) problems.push('THE WORD "trip" IS ON SCREEN');
  }
  const out = resolve(ROOT, 'shots', `pull-${run.name}.png`);
  if (run.name.startsWith('walk')) console.log('  names changed side: ' + JSON.stringify(await page.evaluate(() => window.__pullSides ?? {})));
  await panel.screenshot({ path: out });
  // the sheet alone, at twice the size, for looking at mark by mark
  if (args.sheets) await page.locator(`${P} .pull-sheet`).screenshot({ path: out.replace(/\.png$/, '-sheet.png'), scale: 'css' });
  const text = await page.evaluate((sel) => document.querySelector(`${sel} .pull-result`)?.textContent ?? '', P);
  console.log(`${run.name} (${Math.round(info?.width ?? 0)} px): ${text.slice(0, 240)}`);
  if (problems.length) { failed = true; console.log('  ' + problems.join('\n  ')); }
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
