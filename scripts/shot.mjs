#!/usr/bin/env node
/* Screenshot dist/donut-sim.html in headless Chrome (WebGL through SwiftShader) and report problems.

   node scripts/shot.mjs --out shots/name.png [--size 1440x900] [--theme light|dark] [--dpr 1]
        [--do "action; action; ..."] [--full] [--file dist/donut-sim.html] [--scrollbars]

   Actions, run in order after the page has loaded:
     click:<selector>          Playwright selector, e.g. click:role=radio[name="Sphere"]  click:text=Start over
     press:<key>               keyboard, e.g. press:Enter  press:Tab
     focus:<selector>
     wait:<ms>
     hover:<x>,<y>             move the mouse to a viewport point
     drag:<selector>-><x>,<y>  drag an element to a viewport point and drop it
     hold:<selector>-><x>,<y>  the same, but do not let go (for a mid-drag screenshot)
     dragxy:<x1>,<y1>-><x2>,<y2>  press at one viewport point, move, let go at another
     turn:<dx>,<dy>           drag on the middle of the 3D view by dx, dy px (turns the shape)
     wheel:<dy>                mouse wheel over the 3D view

   Fails (exit 1) on any request that is not file:// or data:, on console errors or warnings, on
   uncaught exceptions, and on sideways page overflow. */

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
if (!args.out) {
  console.error('usage: node scripts/shot.mjs --out shots/x.png [--size 1440x900] [--theme dark] [--do "click:...; wait:300"]');
  process.exit(2);
}
const [W, H] = String(args.size || '1440x900').split('x').map(Number);
const file = resolve(ROOT, String(args.file || 'dist/donut-sim.html'));
const out = resolve(ROOT, String(args.out));
mkdirSync(dirname(out), { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  // --scrollbars (SPEC 62.6): Chrome's own 15 px scrollbars drawn, as on a desktop (headless hides them)
  ...(args.scrollbars ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}),
});
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: Number(args.dpr || 1),
  colorScheme: args.theme === 'dark' ? 'dark' : 'light',
});
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning') problems.push(`CONSOLE ${t}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`UNCAUGHT: ${e.message}`));
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('file://') && !u.startsWith('data:')) problems.push(`OUTSIDE REQUEST: ${u}`);
});

await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
await page.waitForSelector('.stagebox', { timeout: 15000 });
await page.waitForTimeout(700);

const stageCentre = async () => {
  const b = await page.locator('.stagebox').boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const dragTo = async (sel, x, y, release) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('no element for ' + sel);
  const sx = b.x + b.width / 2, sy = b.y + b.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 18;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(sx + ((x - sx) * i) / steps, sy + ((y - sy) * i) / steps);
    await page.waitForTimeout(16);
  }
  if (release) await page.mouse.up();
};

for (const raw of String(args.do || '').split(';')) {
  const step = raw.trim();
  if (!step) continue;
  const i = step.indexOf(':');
  const kind = step.slice(0, i), rest = step.slice(i + 1).trim();
  if (kind === 'click') await page.locator(rest).first().click();
  else if (kind === 'press') await page.keyboard.press(rest);
  else if (kind === 'focus') await page.locator(rest).first().focus();
  else if (kind === 'wait') await page.waitForTimeout(Number(rest));
  else if (kind === 'hover') { const [x, y] = rest.split(',').map(Number); await page.mouse.move(x, y); }
  else if (kind === 'drag' || kind === 'hold') {
    const cut = rest.lastIndexOf('->');
    const sel = rest.slice(0, cut), pt = rest.slice(cut + 2);
    const [x, y] = pt.split(',').map(Number);
    await dragTo(sel.trim(), x, y, kind === 'drag');
  } else if (kind === 'dragxy') {
    const [a, b] = rest.split('->');
    const [x1, y1] = a.split(',').map(Number);
    const [x2, y2] = b.split(',').map(Number);
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    for (let k = 1; k <= 20; k++) { await page.mouse.move(x1 + ((x2 - x1) * k) / 20, y1 + ((y2 - y1) * k) / 20); await page.waitForTimeout(20); }
    await page.mouse.up();
  } else if (kind === 'turn') {
    const [dx, dy] = rest.split(',').map(Number);
    const c = await stageCentre();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) { await page.mouse.move(c.x + (dx * k) / 12, c.y + (dy * k) / 12); await page.waitForTimeout(16); }
    await page.mouse.up();
  } else if (kind === 'wheel') {
    const c = await stageCentre();
    await page.mouse.move(c.x, c.y);
    await page.mouse.wheel(0, Number(rest));
  } else throw new Error('unknown action ' + step);
}
await page.waitForTimeout(Number(args.wait || 900));

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (overflow > 0) problems.push(`SIDEWAYS OVERFLOW: ${overflow}px`);
const gl = await page.evaluate(() => !document.querySelector('.nogl') && !!document.querySelector('.stagebox canvas'));
if (!gl) problems.push('NO WEBGL CANVAS');

await page.screenshot({ path: out, fullPage: !!args.full });
await browser.close();
console.log(`saved ${out}`);
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log('no problems');
