#!/usr/bin/env node
/* Screenshots for the Möbius strip (SPEC.md section 26.3), and the opening state of every shape before
   and after a change, in one browser. Run `npm run build` first.

   node scripts/strip-shots.mjs --set shapes --tag before   the opening of each shape: shots/shapes-<tag>-<id>.png
                                                            and the 3D figure cropped: shots/shapes-<tag>-<id>-3d.png
   node scripts/strip-shots.mjs --set compare               compares shots/shapes-before-* with shots/shapes-after-*
                                                            pixel for pixel (decoded in the browser)
   node scripts/strip-shots.mjs --set strip [--only name,name]   the strip's own pictures: shots/strip-<name>.png

   Each picture starts from a freshly loaded page at 1920x1080 (headless Chrome, SwiftShader). Fails on
   console errors or warnings and on uncaught exceptions. */

import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const SET = opt('set', 'shapes');
const TAG = opt('tag', 'before');
const ONLY = (opt('only', '') || '').split(',').filter(Boolean);
const FILE = resolve(ROOT, opt('file', 'dist/donut-sim.html'));
const OUT = resolve(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });

const SHAPES = [['donut', 'Donut'], ['tube', 'Tube'], ['sheet', 'Flat sheet'], ['disc', 'Disc'], ['saddle', 'Saddle'], ['saddleinv', 'Inverted saddle'], ['sphere', 'Sphere']];
/* Besides each opening: every shape but the strip with relief x and Length at size 3 (SPEC 32: their
   relief must not change by a pixel), and the strip with relief None in a few states. */
const radioIn = (group, name) => `role=radiogroup[name="${group}"] >> role=radio[name="${name}"]`;
const clickIn = (page, sel) => page.locator(sel).first().click();
const SIZE3 = async (page) => { await page.locator('role=button[name^="Relief size: more"]').first().click().catch(() => {}); await page.locator('role=button[name^="Relief size: more"]').first().click().catch(() => {}); };
const VARIANTS = [
  ...SHAPES.flatMap(([id, name]) => [
    { id: `${id}-rx`, name, run: async (p) => { await clickIn(p, radioIn('Relief', 'x')); await SIZE3(p); } },
    { id: `${id}-rl`, name, run: async (p) => { await clickIn(p, radioIn('Relief', 'Length')); await clickIn(p, 'text=Contours'); } },
  ]),
  { id: 'mobius', name: 'Möbius strip', run: async () => {} },
  { id: 'mobius-25', name: 'Möbius strip', run: async (p) => { await clickIn(p, '.tray-allout'); await clickIn(p, '.chip-odd'); await clickIn(p, 'text=Contours'); } },
  { id: 'mobius-multi', name: 'Möbius strip', run: async (p) => { await clickIn(p, '.tray-allout'); for (const n of ['1', '2', '3']) await clickIn(p, `.chip >> text="${n}"`); await p.locator('#type-num-box').fill('1.5'); await p.locator('#type-num-box').press('Enter'); await clickIn(p, radioIn('Paint by', 'Multiplicity')); } },
  { id: 'mobius-four', name: 'Möbius strip', run: async (p) => { await clickIn(p, 'text=Four at once'); } },
  // relief on and off again: the strip is as it was
  { id: 'mobius-back', name: 'Möbius strip', run: async (p) => { await clickIn(p, radioIn('Relief', 'Length')); await p.waitForTimeout(400); await clickIn(p, radioIn('Relief', 'None')); } },
];

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const problems = [];

async function open(size = [1920, 1080], theme = 'light') {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') problems.push(`CONSOLE ${t}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`UNCAUGHT: ${e.message}`));
  await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
  await page.waitForSelector('.stagebox canvas', { timeout: 15000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}

const shape = (page, name) => page.locator(`role=radio[name="${name}"]`).first().click();
const settle = (page, ms = 900) => page.waitForTimeout(ms);

if (SET === 'shapes') {
  for (const [id, name] of SHAPES) {
    const { ctx, page } = await open();
    if (id !== 'donut') await shape(page, name);
    await settle(page, 1200);
    await page.screenshot({ path: `${OUT}/shapes-${TAG}-${id}.png` });
    await page.locator('.stagebox').first().screenshot({ path: `${OUT}/shapes-${TAG}-${id}-3d.png` });
    console.log(`saved shapes-${TAG}-${id}`);
    await ctx.close();
  }
  for (const v of VARIANTS) {
    if (ONLY.length && !ONLY.includes(v.id)) continue;
    const { ctx, page } = await open();
    if (v.name !== 'Donut') await shape(page, v.name);
    await settle(page, 600);
    await v.run(page);
    await settle(page, 1200);
    await page.mouse.move(4, 1070);
    await settle(page, 300);
    await page.screenshot({ path: `${OUT}/shapes-${TAG}-${v.id}.png` });
    await page.locator('.stagebox').first().screenshot({ path: `${OUT}/shapes-${TAG}-${v.id}-3d.png` });
    console.log(`saved shapes-${TAG}-${v.id}`);
    await ctx.close();
  }
} else if (SET === 'compare') {
  const { ctx, page } = await open([400, 300]);
  for (const id of [...SHAPES.map((s) => s[0]), ...VARIANTS.map((v) => v.id)]) {
    for (const kind of ['-3d', '']) {
      const a = `${OUT}/shapes-before-${id}${kind}.png`, b = `${OUT}/shapes-after-${id}${kind}.png`;
      if (!existsSync(a) || !existsSync(b)) { console.log(`${id}${kind}: missing`); continue; }
      const same = readFileSync(a).equals(readFileSync(b));
      const r = await page.evaluate(async ([da, db]) => {
        const load = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = src; });
        const [ia, ib] = await Promise.all([load(da), load(db)]);
        if (ia.width !== ib.width || ia.height !== ib.height) return { size: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
        const px = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
        const pa = px(ia), pb = px(ib);
        let diff = 0;
        for (let i = 0; i < pa.length; i += 4) if (pa[i] !== pb[i] || pa[i + 1] !== pb[i + 1] || pa[i + 2] !== pb[i + 2] || pa[i + 3] !== pb[i + 3]) diff++;
        return { w: ia.width, h: ia.height, diff };
      }, [`data:image/png;base64,${readFileSync(a).toString('base64')}`, `data:image/png;base64,${readFileSync(b).toString('base64')}`]);
      console.log(`${id}${kind || ' (full page)'}: ${r.size ? 'different size ' + r.size : `${r.w}x${r.h}, ${r.diff} pixels differ`}${same ? ' (files identical)' : ''}`);
    }
  }
  await ctx.close();
} else if (SET === 'strip') {
  const { STRIP_SHOTS } = await import('./strip-scenes.mjs');
  for (const s of STRIP_SHOTS) {
    if (ONLY.length && !ONLY.includes(s.name)) continue;
    const { ctx, page } = await open(s.size || [1920, 1080], opt('theme', s.theme || 'light'));
    const before = problems.length;
    try {
      await s.run(page, { shape, settle });
      await settle(page, s.wait ?? 900);
      if (s.clip) await page.locator(s.clip).first().screenshot({ path: `${OUT}/strip-${s.name}.png` });
      else await page.screenshot({ path: `${OUT}/strip-${s.name}.png`, fullPage: !!s.full });
      console.log(`saved strip-${s.name}` + (problems.length > before ? ` (${problems.length - before} problems)` : ''));
    } catch (e) {
      problems.push(`${s.name}: ${e.message}`);
      console.log(`FAILED strip-${s.name}: ${e.message}`);
    }
    await ctx.close();
  }
}
await browser.close();
if (problems.length) { console.log([...new Set(problems)].join('\n')); process.exit(1); }
console.log('no problems');
