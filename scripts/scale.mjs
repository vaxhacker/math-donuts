#!/usr/bin/env node
/* The page fits itself to the window (src/app/scale.ts, UX.md section 5).

   Opens the built page as a person does (address ending "#scale": the shell is on under automation
   too) at each window size and checks:
     FRAME      there is one frame and it covers the window to within 1 px;
     WIDTH      the page inside is as wide as it should be: 2200 px in a window wider than that,
                1512 px in a narrower one, the window's own width in between;
     SHARP      inside, the device pixel ratio is the window's times the zoom (text and the 3D
                figure are drawn at the screen's own pixels, not stretched);
     PRESS      a press made at a place on the screen lands on what is drawn there: the mouse is
                pressed where "Sphere" is drawn, and Sphere becomes the shape;
     NO-SCROLL  the shell itself does not scroll (only the page inside does).
   With --shots <dir> it saves a still of each size. The exit code is 1 when something is wrong.

     nice -n 19 node scripts/scale.mjs [--file dist/donut-sim.html] [--shots dir] */

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf('--' + name); return i < 0 ? null : argv[i + 1]; };
const file = resolve(ROOT, opt('file') || 'dist/donut-sim.html');
// --url http://…: the page as a server gives it (the owner's link), instead of the file
const address = opt('url') || pathToFileURL(file).href;
const shots = opt('shots');
if (shots) mkdirSync(shots, { recursive: true });

const SIZES = [[3840, 2060], [2560, 1340], [2200, 1200], [1920, 1080], [1512, 982], [1280, 800]];
const want = (w) => (w > 2200 ? 2200 : w < 1512 ? 1512 : w);

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let bad = 0;
const say = (size, kind, text) => { bad++; console.log(`${size}  ${kind}  ${text}`); };
for (const [W, H] of SIZES) {
  const size = `${W}x${H}`;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(address + '#scale', { waitUntil: 'load' });
  const frames = await page.locator('iframe').count();
  if (frames !== 1) { say(size, 'FRAME', `${frames} frames on the shell`); await ctx.close(); continue; }
  const inner = page.frames().find((f) => f !== page.mainFrame());
  await inner.waitForSelector('.stagebox', { timeout: 20000 });
  await page.waitForTimeout(700);
  const box = await page.locator('iframe').boundingBox();
  if (Math.abs(box.x) > 1 || Math.abs(box.y) > 1 || Math.abs(box.width - W) > 1 || Math.abs(box.height - H) > 1) say(size, 'FRAME', `the frame is ${Math.round(box.width)} x ${Math.round(box.height)} at ${Math.round(box.x)}, ${Math.round(box.y)}`);
  const m = await inner.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, over: document.documentElement.scrollWidth > innerWidth + 1 }));
  const k = W / want(W);
  if (Math.abs(m.w - want(W)) > 1) say(size, 'WIDTH', `the page inside is ${m.w} px wide, not ${want(W)}`);
  if (Math.abs(m.dpr - k) > 0.01) say(size, 'SHARP', `device pixel ratio inside is ${m.dpr.toFixed(3)}, not ${k.toFixed(3)}`);
  if (m.over) say(size, 'WIDTH', 'the page inside scrolls sideways');
  const shell = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
  if (shell.sw > shell.w + 1 || shell.sh > shell.h + 1) say(size, 'NO-SCROLL', `the shell is ${shell.sw} x ${shell.sh} in a ${shell.w} x ${shell.h} window`);
  // a press on the screen where "Sphere" is drawn
  const r = await inner.evaluate(() => { const b = [...document.querySelectorAll('.strip-shape [role="radio"]')].find((e) => e.textContent.trim() === 'Sphere').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.mouse.click(r.x * k, r.y * k);
  await page.waitForTimeout(500);
  const shape = await inner.evaluate(() => document.querySelector('.strip-shape [role="radio"][aria-checked="true"]')?.textContent.trim());
  if (shape !== 'Sphere') say(size, 'PRESS', `pressed where Sphere is drawn; the shape is ${shape}`);
  // (first size only) the page inside has told the shell it is up: the frame is still there after the
  // six seconds the shell waits before it gives up on it
  if (W === SIZES[0][0]) { await page.waitForTimeout(6500); if ((await page.locator('iframe').count()) !== 1) say(size, 'FRAME', 'the shell gave up on the frame after six seconds'); }
  for (const p of problems) say(size, 'ERROR', p);
  if (shots) await page.screenshot({ path: resolve(shots, `scale-${size}.png`) });
  console.log(`${size}  zoom ${k.toFixed(3)}  page inside ${m.w} x ${m.h}  pixel ratio ${m.dpr.toFixed(3)}`);
  await ctx.close();
}
await browser.close();
console.log(bad ? `${bad} wrong` : 'The page fills every window, sharp, and presses land.');
process.exit(bad ? 1 : 0);
