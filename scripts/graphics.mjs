#!/usr/bin/env node
/* Is the 3D figure drawn cleanly? (SPEC 74)

   Walks shapes × spreads × lists on the built page, with the real renderer, and measures each scene
   two ways: from the stored pair the engine worked out at every corner of its mesh (the canvas's
   fieldForChecks), and from the pixels of a still.

     TEAR     the share of mesh edges along which the stored pair moves more than 1.2 × the largest
              length on the shape: the pattern is finer than the mesh there, or it jumps (a seam).
              Drawn, it is dotted lines and noise.
     BEND     the share of mesh corners where the pair's change turns sharply from one edge to the
              next (second difference more than 1.2 × the first, on corners that are not tears): a
              crease. LINE is the fullest single mesh line of them: a crease running along a
              coordinate line fills one (the far-side creases did).
     SPECKLE  in the still, surface pixels that are brighter or darker than all eight neighbours by
              more than 45 levels, for each 100,000 surface pixels: single-pixel dots. (Where two of
              the faint mesh lines cross, the pixel is about 30 levels brighter than the lines: under
              the bar on purpose.)
     STILL    two stills 300 ms apart with nothing moving must be the same picture: the number of
              pixels that differ by more than 8 levels (flicker, shimmer).
     RUN      (the heaviest scene only) while a run is on, the mesh changes detail at most once, and
              is at full detail again after it stops.

   A scene fails when a measure is over its limit (LIMITS below) and the scene is not in KNOWN, the
   list of places where the measure is expected and why, and the page does not itself warn that the
   list makes more bands than the mesh has steps for. The exit code is 1 when a scene fails.

     nice -n 19 node scripts/graphics.mjs [--file dist/donut-sim.html] [--only horn/swirl/primes97]
                                          [--shapes horn,donut] [--spreads swirl,fan] [--lists opening,primes,primes97]
                                          [--sheet dir]   (a still of every scene, worst first in the table)
                                          [--gpu]         (the machine's graphics card, not software) */

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf('--' + name); return i < 0 ? null : argv[i + 1]; };
const has = (name) => argv.includes('--' + name);
const file = resolve(ROOT, opt('file') || 'dist/donut-sim.html');
const sheet = opt('sheet');
if (sheet) mkdirSync(sheet, { recursive: true });

const SHAPES = { horn: 'Horn torus', donut: 'Donut', tube: 'Tube', sheet: 'Flat sheet', sphere: 'Sphere', disc: 'Disc' };
const SPREADS = { stripes: 'Stripes', rings: 'Rings', diamonds: 'Diamonds', cross: 'Cross', fan: 'Fan', swirl: 'Swirl' };
// a list is the opening one, or a preset's
const LISTS = { opening: null, primes: 'primes', primes97: 'primes97' };
/** The lists walked when none are named: the plainest and the busiest. */
const USUAL_LISTS = ['opening', 'primes97'];

/** Over these a scene fails (unless KNOWN). */
const LIMITS = { tear: 0.5, bend: 1, line: 40, speckle: 60, still: 0 };

/** Where a measure is expected, and why: [what the scene's name must match, the measure, the reason]. */
const KNOWN = [
  [/\/(fan|swirl)\//, 'tear', 'every colour meets at the white dot (and at the far-side meeting places): finer than any mesh there'],
  [/\/(fan|swirl)\//, 'bend', 'the same meeting places'],
  [/\/(fan|swirl)\//, 'line', 'the same meeting places: the mesh line through one'],
  [/\/(fan|swirl)\//, 'speckle', 'the same meeting places'],
  [/^sphere\/(cross|diamonds)\//, 'tear', 'the bands meet in a point at the place opposite the white dot'],
  [/\/(rings|diamonds)\//, 'line', 'Rings and Diamonds keep the true offsets, which have a crease on the far side from the dot'],
  [/\/(rings|diamonds)\//, 'bend', 'the same crease'],
];

const pick = (name, all) => { const v = opt(name); return v ? v.split(',').filter((k) => k in all) : Object.keys(all); };
const only = opt('only')?.split('/') ?? [];
const shapes = only[0] ? [only[0]] : pick('shapes', SHAPES);
const spreads = only[1] ? [only[1]] : pick('spreads', SPREADS);
const lists = only[2] ? [only[2]] : opt('lists') ? pick('lists', LISTS) : USUAL_LISTS;

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: has('gpu') ? ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 }, deviceScaleFactor: 1, colorScheme: 'dark' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL(file).href);
await page.waitForSelector('.stagebox canvas');
await page.waitForTimeout(700);
// a page of its own to read pixels in
const lab = await ctx.newPage();
await lab.goto('about:blank');

const canvas = page.locator('.stagebox canvas').first();

/** TEAR, BEND and LINE from the engine's own field (worked out in the page: the arrays stay there). */
const fieldMeasures = () => canvas.evaluate((c) => {
  const f = c.fieldForChecks?.();
  if (!f) return null;
  const { NU, NV, sx, sy, wrapsU, wrapsV } = f;
  const W = NU + 1, rows = f.rows;
  let top = 0;
  for (let k = 0; k < W * rows; k++) { const l = Math.hypot(sx[k], sy[k]); if (l > top) top = l; }
  if (!(top > 0)) return { mesh: `${NU}x${NV}`, tear: 0, bend: 0, line: 0 };
  const lim = 1.2 * top, floor = 0.02 * top;
  let edges = 0, tears = 0, corners = 0, bends = 0;
  const colBends = new Uint32Array(W), rowBends = new Uint32Array(rows);
  const d = (a, b) => Math.hypot(sx[a] - sx[b], sy[a] - sy[b]);
  const second = (a, b, cc) => Math.hypot(sx[a] - 2 * sx[b] + sx[cc], sy[a] - 2 * sy[b] + sy[cc]);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < NU; i++) {
      const k = j * W + i;
      // along the row (the last column is the first again where the coordinate wraps)
      const e = d(k, k + 1);
      edges++; if (e > lim) tears++;
      const prev = i > 0 ? k - 1 : wrapsU ? j * W + NU - 1 : -1;
      if (prev >= 0) {
        const e0 = d(prev, k);
        if (e <= lim && e0 <= lim && Math.max(e, e0) > floor) {
          corners++;
          if (second(prev, k, k + 1) > 1.2 * Math.max(e, e0)) { bends++; colBends[i]++; }
        }
      }
      // down the column
      if (rows > 1 && j < NV) {
        const e2 = d(k, k + W);
        edges++; if (e2 > lim) tears++;
        const up = j > 0 ? k - W : wrapsV ? (NV - 1) * W + i : -1;
        if (up >= 0) {
          const e1 = d(up, k);
          if (e2 <= lim && e1 <= lim && Math.max(e2, e1) > floor) {
            corners++;
            if (second(up, k, k + W) > 1.2 * Math.max(e2, e1)) { bends++; rowBends[j]++; }
          }
        }
      }
    }
  }
  let line = 0;
  for (let i = 0; i < W; i++) line = Math.max(line, colBends[i] / Math.max(1, rows > 1 ? NV : 1));
  for (let j = 0; j < rows; j++) line = Math.max(line, rowBends[j] / NU);
  return { mesh: `${NU}x${NV}`, tear: (100 * tears) / Math.max(1, edges), bend: (100 * bends) / Math.max(1, corners), line: rows > 1 ? 100 * line : 0 };
});

/** SPECKLE and STILL from two stills of the figure. */
async function pixelMeasures() {
  const box = await canvas.boundingBox();
  const clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  const a = await page.screenshot({ clip });
  await page.waitForTimeout(300);
  const b = await page.screenshot({ clip });
  const m = await lab.evaluate(async ([A, B]) => {
    const load = async (b64) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + b64;
      await im.decode();
      const cv = document.createElement('canvas');
      cv.width = im.width; cv.height = im.height;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      return g.getImageData(0, 0, im.width, im.height);
    };
    const p = await load(A), q = await load(B);
    const w = p.width, h = p.height, P = p.data, Q = q.data;
    const L = new Float32Array(w * h), S = new Uint8Array(w * h);
    let moved = 0;
    for (let k = 0, o = 0; k < w * h; k++, o += 4) {
      const r = P[o], g = P[o + 1], bl = P[o + 2];
      const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
      L[k] = 0.299 * r + 0.587 * g + 0.114 * bl;
      // a painted surface pixel: coloured (the background, the lines and the words are not)
      S[k] = mx > 50 && (mx - mn) / mx > 0.25 ? 1 : 0;
      if (Math.abs(r - Q[o]) > 8 || Math.abs(g - Q[o + 1]) > 8 || Math.abs(bl - Q[o + 2]) > 8) moved++;
    }
    let surface = 0, speck = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (!S[k]) continue;
        let near = 0, hi = true, lo = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const n = k + dy * w + dx;
          near += S[n];
          if (!(L[k] - L[n] > 45)) hi = false;
          if (!(L[n] - L[k] > 45)) lo = false;
        }
        if (near < 6) continue; // an edge of the surface, or under a line or a word
        surface++;
        if (hi || lo) speck++;
      }
    }
    return { speckle: surface ? (100000 * speck) / surface : 0, still: moved, surface };
  }, [a.toString('base64'), b.toString('base64')]);
  return { ...m, png: a };
}

async function setScene(shape, spread, list) {
  await page.getByRole('radio', { name: SHAPES[shape], exact: true }).first().click();
  if (LISTS[list]) {
    await page.click('text=Presets ▾');
    const row = page.locator(`.menu-presets [data-preset="${LISTS[list]}"]`);
    if (await row.isDisabled()) { await page.keyboard.press('Escape'); return false; }
    await row.click();
  } else {
    await page.click('text=Start over');
    await page.getByRole('radio', { name: SHAPES[shape], exact: true }).first().click();
  }
  await page.getByRole('radio', { name: SPREADS[spread], exact: true }).first().click();
  // the list glides to its place, then the mesh comes back to full detail
  await page.waitForTimeout(1200);
  return true;
}

const known = (name, measure) => KNOWN.find(([re, m]) => m === measure && re.test(name));
const rows = [];
const spent = { set: 0, field: 0, pixels: 0 };
const clock = async (key, f) => { const t0 = Date.now(); const r = await f(); spent[key] += Date.now() - t0; return r; };
for (const shape of shapes) for (const spread of spreads) for (const list of lists) {
  const name = `${shape}/${spread}/${list}`;
  if (!(await clock('set', () => setScene(shape, spread, list)))) { rows.push({ name, skipped: true }); continue; }
  const f = await clock('field', fieldMeasures);
  const px = await clock('pixels', pixelMeasures);
  const m = { tear: f.tear, bend: f.bend, line: f.line, speckle: px.speckle, still: px.still };
  const over = Object.keys(LIMITS).filter((k) => m[k] > LIMITS[k]);
  // the page itself says when a list makes more bands than the mesh has steps for ("not to be
  // trusted"): what is over a limit there is the thing it warns of
  const warned = (await page.locator('text=more than this picture has steps for').count()) > 0;
  const bad = warned ? [] : over.filter((k) => !known(name, k));
  rows.push({ name, mesh: f.mesh, ...m, over, bad, warned });
  if (sheet) writeFileSync(resolve(sheet, name.replace(/\//g, '-') + '.png'), px.png);
}

/* RUN: the heaviest scene, a run on it */
let run = null;
if (!opt('only') && !opt('shapes') && !opt('spreads') && !opt('lists')) {
  await page.click('text=Presets ▾');
  await page.click('.menu-presets [data-preset="r-zeros"]');
  await page.waitForTimeout(1500);
  const before = await canvas.evaluate((c) => c.dataset.mesh);
  const flips0 = await canvas.evaluate((c) => (c.dataset.light ?? '').trim().split(/\s+/).filter(Boolean).length);
  await page.locator('button[data-slot="run:shift"]').click();
  await page.waitForTimeout(2500);
  const during = await canvas.evaluate((c) => c.dataset.mesh);
  const flips1 = await canvas.evaluate((c) => (c.dataset.light ?? '').trim().split(/\s+/).filter(Boolean).length);
  await page.locator('button[data-slot="run:shift"]').click();
  await page.waitForTimeout(1200);
  const after = await canvas.evaluate((c) => c.dataset.mesh);
  run = { before, during, after, flips: flips1 - flips0, ok: flips1 - flips0 <= 1 && after === before };
}

const n1 = (x) => (x >= 100 ? x.toFixed(0) : x.toFixed(2));
const score = (r) => (r.skipped ? -1 : r.tear / LIMITS.tear + r.bend / LIMITS.bend + r.line / LIMITS.line + r.speckle / LIMITS.speckle + r.still);
rows.sort((a, b) => score(b) - score(a));
console.log(`${'scene'.padEnd(28)} ${'mesh'.padEnd(9)} ${'tear %'.padStart(7)} ${'bend %'.padStart(7)} ${'line %'.padStart(7)} ${'speckle'.padStart(8)} ${'still'.padStart(6)}  verdict`);
for (const r of rows) {
  if (r.skipped) { console.log(`${r.name.padEnd(28)} (the preset is not offered on this shape)`); continue; }
  const verdict = r.bad.length ? `FAIL ${r.bad.join(', ')}` : r.over.length ? `${r.warned ? 'the page warns of it' : 'known'}: ${r.over.join(', ')}` : 'ok';
  console.log(`${r.name.padEnd(28)} ${r.mesh.padEnd(9)} ${n1(r.tear).padStart(7)} ${n1(r.bend).padStart(7)} ${n1(r.line).padStart(7)} ${n1(r.speckle).padStart(8)} ${String(r.still).padStart(6)}  ${verdict}`);
}
if (run) console.log(`RUN on Prime rings: mesh ${run.before} still, ${run.during} running, ${run.after} after; ${run.flips} change of detail while running: ${run.ok ? 'ok' : 'FAIL'}`);
const done = rows.filter((r) => !r.skipped);
const failed = done.filter((r) => r.bad.length);
console.log(`limits: tear ${LIMITS.tear}%, bend ${LIMITS.bend}%, line ${LIMITS.line}%, speckle ${LIMITS.speckle} per 100,000, still ${LIMITS.still}`);
if (has('time')) console.log(`time: setting scenes ${(spent.set / 1000).toFixed(1)} s, field ${(spent.field / 1000).toFixed(1)} s, pixels ${(spent.pixels / 1000).toFixed(1)} s`);
if (errors.length) console.log(`page errors:\n${errors.join('\n')}`);
console.log(failed.length || (run && !run.ok) || errors.length
  ? `${failed.length} of ${done.length} scenes fail${run && !run.ok ? '; the run fails' : ''}.`
  : `All ${done.length} scenes are drawn cleanly${done.some((r) => r.over.length) ? ' (known places apart)' : ''}.`);
await browser.close();
process.exit(failed.length || (run && !run.ok) || errors.length ? 1 : 0);
