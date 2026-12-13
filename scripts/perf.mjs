#!/usr/bin/env node
/* Measure how smooth the built page is, with the real graphics card.

   node scripts/perf.mjs [--file dist/donut-sim.html] [--size 1440x900] [--gl gpu|swiftshader]
        [--only idle,turn,dot,...] [--profile <scenario>] [--json out.json]

   For each scenario it reports: frames per second, the longest gap between two frames, the share of
   frames later than 20 ms, and the main thread's work per frame (script, layout + style, all tasks).
   A frame budget at 60 a second is 16.7 ms: "task ms/frame" must sit well under that.
   --profile <scenario> also takes a CPU profile of that scenario and prints where the time goes
   (use it on dist/donut-sim.perf.html, built by `node scripts/build.mjs --perf`, for real names). */

import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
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
const [W, H] = String(args.size || '1440x900').split('x').map(Number);
const file = resolve(ROOT, String(args.file || 'dist/donut-sim.html'));
const GL = args.gl === 'swiftshader'
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];
const only = args.only ? String(args.only).split(',') : null;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: GL });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(args.dpr || 1) });

/** localStorage set before a scenario's page loads (sizes, folds): kept stable so the measured page is
 *  the same layout in every build. */
const PANELS = ['dock-readback', 'loop-scope', 'loop-paper', 'loop-cork', 'loop-length', 'loop-direction',
  ...['waves', 'corkscrew', 'arrows', 'along', 'length', 'direction', 'unrolled', 'lenspread', 'dirspread', 'land'].map((v) => `dash-${v}`)];
// the line's optional figures switched on: v7 is the key since SPEC section 36 (the corkscrew and the
// arrows are always there), v5 the key a build before it reads
const VIEWS_ON = {
  'donut-sim.views.on.v5': JSON.stringify(['waves', 'corkscrew', 'along', 'length', 'direction', 'unrolled', 'lenspread', 'dirspread', 'land']),
  'donut-sim.views.on.v7': JSON.stringify(['length', 'direction']),
};
const DOCK330 = { 'donut-sim.dock.w': '330' };
const PINNED = { ...DOCK330, 'donut-sim.bench.h': '520' };
// (the band starts hidden since the maths box, SPEC 33.1; "hidden-once" says that has been done, so
// the band stays shown for the scenarios that measure it)
const LEARN_OPEN = { 'donut-sim.learn.v1': '{"at":0,"done":[],"hidden":false}', 'donut-sim.learn.hidden-once': '1' };
const STORAGE = {
  dot: { ...DOCK330, ...LEARN_OPEN }, walk: LEARN_OPEN,
  'dot-guide': DOCK330, 'dot-relief': DOCK330, 'dot-panels': DOCK330,
  'walk-panels': PINNED,
  'all-panels': { ...PINNED, ...Object.fromEntries(PANELS.map((id) => [`donut-sim.fold.${id}`, '1'])), ...VIEWS_ON },
};

async function fresh(name) {
  const page = await ctx.newPage();
  if (STORAGE[name]) await page.addInitScript((kv) => { try { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); } catch { /* none */ } }, STORAGE[name]);
  if (INIT[name]) await page.addInitScript(INIT[name]);
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.waitForSelector('.stagebox canvas', { timeout: 15000 });
  await page.waitForTimeout(900);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.evaluate(() => {
    const P = (window.__perf = { t: [], long: [], on: false });
    const loop = (ts) => { if (P.on) P.t.push(ts); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    try { new PerformanceObserver((l) => { if (P.on) for (const e of l.getEntries()) P.long.push(e.duration); }).observe({ type: 'longtask' }); } catch { /* not supported */ }
  });
  return { page, cdp };
}
const metrics = async (cdp) => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

/** Where the white dot is on screen in the opening state at 1440x900 (it is drawn on the 3D canvas,
 *  not in the DOM). The dot scenarios check that the drag really moved the position. */
/** The white dot on screen, read from its data tip (the tool strip wraps to two rows at 1440 since the
 *  seventh shape, so the figure is no longer at a fixed place). */
let lastDot = null;
async function dotAt(page) {
  if (lastDot && !(await page.locator('.lbl-tip').first().isVisible())) return lastDot;
  return dotFromTip(page);
}
const positionText = (page) => page.evaluate(() => {
  const el = document.getElementById('fold-position') || [...document.querySelectorAll('.panel')].find((p) => /^Position/.test(p.textContent || ''));
  if (!el) return '';
  // the picker's fields hold the values
  const f = [...el.querySelectorAll('input')].map((i) => i.value).join('|');
  return f || (el.textContent || '').slice(0, 90);
});
/** Where the camera is (the 3D engine notes it on the canvas whenever it changes). */
const cameraView = (page) => page.evaluate(() => document.querySelector('.stagebox canvas')?.dataset.view || '');

const sleep = (page, ms) => page.waitForTimeout(ms);
/** Move the mouse along a path for `ms`, about 60 moves a second. */
async function sweep(page, ms, at) {
  const t0 = Date.now();
  for (;;) {
    const f = (Date.now() - t0) / ms;
    if (f >= 1) break;
    const p = at(f);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(12);
  }
}
const stage = async (page) => page.locator('.stagebox').boundingBox();

const SCENARIOS = {
  /** Nothing happening: the page should do no work at all. */
  idle: async (page) => { await sleep(page, 2000); },
  /** Turn the shape: drag on the white background, bottom left of the figure. */
  turn: async (page) => {
    const b = await stage(page);
    const x0 = b.x + 60, y0 = b.y + b.height - 60;
    const p0 = await positionText(page), c0 = await cameraView(page);
    await page.mouse.move(x0, y0); await page.mouse.down();
    await sweep(page, 2500, (f) => ({ x: x0 + 260 * Math.sin(f * 6.28), y: y0 - 90 * (1 - Math.cos(f * 6.28)) }));
    await page.mouse.up();
    if ((await positionText(page)) !== p0) throw new Error('a drag on the background moved the position');
    if ((await cameraView(page)) === c0) throw new Error('a drag on the background did not turn the shape');
  },
  /** Drag the white dot over the surface. */
  dot: async (page) => {
    const d = await dotAt(page);
    const before = await positionText(page);
    const cam0 = await cameraView(page);
    await page.mouse.move(d.x, d.y); await page.mouse.down();
    await sweep(page, 2500, (f) => ({ x: d.x + 170 * Math.sin(f * 6.28), y: d.y + 40 + 60 * Math.sin(f * 12.56) }));
    await page.mouse.move(d.x + 120, d.y + 60);
    await page.mouse.up();
    if ((await positionText(page)) === before) throw new Error('the drag did not move the position (the dot was missed)');
    if ((await cameraView(page)) !== cam0) throw new Error('the shape turned while the dot was dragged');
  },
  /** Double-click the shape again and again, at places round the white dot: each moves the pin, the
   *  centre of a spread round it, so the spread is worked out again for the whole mesh each time. */
  pin: async (page) => {
    const d = await dotAt(page);
    const cam0 = await cameraView(page);
    for (let k = 0; k < 24; k++) {
      const f = k / 24;
      await page.mouse.dblclick(d.x + 120 * Math.sin(f * 6.28), d.y + 40 + 50 * Math.sin(f * 12.56));
      await sleep(page, 80);
    }
    if ((await cameraView(page)) !== cam0) throw new Error('a double-click missed the shape (the view was reset)');
  },
  /** The marker walking round a loop by itself. */
  walk: async (page) => { await sleep(page, 3000); },
  /** Drop a number in (the surface eases to its new form). */
  drop: async (page) => {
    for (const n of ['5', '4', '6']) { await page.locator('.panel button', { hasText: new RegExp(`^${n}$`) }).first().click(); await sleep(page, 800); }
  },
  /** Point along a figure under the shape (its data tip follows). */
  hover: async (page) => {
    const el = page.locator('.views-cell').first();
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    await sweep(page, 2000, (f) => ({ x: b.x + 80 + (b.width - 160) * (0.5 + 0.5 * Math.sin(f * 6.28)), y: b.y + Math.min(b.height, 500) / 2 }));
  },
  /** Scroll the whole page down and back up. */
  scroll: async (page) => {
    await page.mouse.move(700, 40);
    for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 120); await sleep(page, 16); }
    for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, -120); await sleep(page, 16); }
  },
};
/** What to set up before measuring, per scenario. */
const BEFORE = {
  walk: async (page) => { await page.locator('role=radio[name="Round a loop"]').first().click(); await sleep(page, 400); },
  'dot-relief': async (page) => {
    await page.locator('role=radio[name="Length"]').nth(1).click();
    await page.locator('text=Contours').first().click(); await sleep(page, 600);
  },
  'walk-four': async (page) => {
    await page.locator('text=Four at once').first().click();
    await page.locator('role=radio[name="Round a loop"]').first().click(); await sleep(page, 600);
  },
  'dot-four': async (page) => { await page.locator('text=Four at once').first().click(); await sleep(page, 600); },
  between: async (page) => {
    // the white dot's tip is hidden between two positions: note where the dot is first
    lastDot = await dotFromTip(page);
    await page.locator('role=radio[name="Between two positions"]').first().click(); await sleep(page, 600);
  },
  'turn-contours': async (page) => {
    await page.locator('role=radio[name="Length"]').nth(1).click();
    await page.locator('text=Contours').first().click(); await sleep(page, 600);
  },
  'turn-four': async (page) => { await page.locator('text=Four at once').first().click(); await sleep(page, 600); },
  'walk-hidden': async (page) => { await page.locator('text=Hide').first().click(); await page.locator('role=radio[name="Round a loop"]').first().click(); await sleep(page, 400); },
  /** The same dot drag while y along the line is playing (the formula bar's hear y button). */
  'dot-hear': async (page) => {
    await page.locator('.formula-hear button:nth-of-type(2)').click();
    await page.waitForSelector('.sound-strip', { timeout: 3000 });
    await sleep(page, 400);
  },
  /** The opening list's trace round the hole does not depend on the angle round the tube, so the
   *  drag above only changes the label. In the scene Bullseye (8 in Rings round the pin, on the donut)
   *  the dot reads rings that stay where they are (the pin is their centre, and the dot no longer
   *  moves it): the trace being heard changes on every move. Measure it silent and playing. The cost
   *  of working the rings out again is pin-rings (below). (It was the list preset "A spiral",
   *  mothballed 2026-12-01.) */
  'dot-rings': async (page) => { await bullseye(page); },
  'dot-rings-hear': async (page) => { await bullseye(page); await BEFORE['dot-hear'](page); },
};
async function bullseye(page) {
  await page.locator('button[aria-label^="Presets"]').click();
  await page.getByRole('button', { name: /^Bullseye/ }).click();
  await sleep(page, 900);
}
/** The Möbius strip with relief Length is drawn as a band (SPEC section 32): both faces, the rim, the
 *  marks built on both faces. The marker walking round its loop (twice round the strip), and turning. */
const stripBand = async (page) => {
  await page.locator('[aria-label="Shape"]').getByRole('radio', { name: 'Möbius strip', exact: true }).click();
  await page.locator('role=radiogroup[name="Relief"] >> role=radio[name="Length"]').click();
  await page.locator('role=button[name="Relief size: more"]').click();
  await sleep(page, 800);
  // (a build before section 32 draws one torn sheet here: said, not refused, so the two can be compared)
  if (!(await page.evaluate(() => /band/.test(document.querySelector('.stagebox canvas')?.dataset.mesh || '')))) console.log('note: the strip is not drawn as a band in this build');
};
SCENARIOS['walk-strip-band'] = SCENARIOS.walk;
BEFORE['walk-strip-band'] = async (page) => { await stripBand(page); await BEFORE.walk(page); };
STORAGE['walk-strip-band'] = STORAGE.walk;
SCENARIOS['turn-strip-band'] = SCENARIOS.turn;
BEFORE['turn-strip-band'] = stripBand;
/** The Graph paper section in view while the marker walks round a loop. */
/* The arrows (the Graph paper section before SPEC 36, the row of two since) build only once near or in
   view: scroll its wrapper to the window first, then wait for the figure. */
const toPlane = async (page) => {
  await page.evaluate(() => document.querySelector('[data-gated="plane"], [data-view="arrows"]')?.scrollIntoView({ block: 'start' }));
  await page.waitForSelector('.plane .gp-svg', { timeout: 10000 });
  await page.locator('.plane').first().evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await sleep(page, 600);
};
BEFORE['walk-plane'] = async (page) => {
  await page.locator('role=radio[name="Round a loop"]').first().click();
  await toPlane(page);
};
SCENARIOS['walk-plane'] = SCENARIOS.walk;
/** Drag the stored pair along its path on the Graph paper section's sheet. */
BEFORE['plane-drag'] = toPlane;
SCENARIOS['plane-drag'] = async (page) => {
  const h = await page.locator('.plane .gp-handle').first().boundingBox();
  if (!h) throw new Error('no stored-pair handle on the Graph paper sheet');
  const sheet = await page.locator('.plane .gp-svg').first().boundingBox();
  const cx = sheet.x + sheet.width / 2, cy = sheet.y + sheet.height / 2, r = sheet.width * 0.3;
  const before = await page.locator('.plane .plane-status').first().textContent();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: cx + r * Math.cos(1.1 + f * 6.28), y: cy - r * Math.sin(1.1 + f * 6.28) }));
  await page.mouse.up();
  if ((await page.locator('.plane .plane-status').first().textContent()) === before) throw new Error('the drag did not move the position');
};
/* dot-lag (SPEC 52): how many frames after a pointer move the dragged dot is drawn at that move's place.
   The page writes where it drew the dots on each drawn frame (canvas `data-dots`, only when opened with
   `window.__dotMarks`); here every pointer move is noted with the last frame begun before it arrived.
   A drawn dot is matched to the nearest move (within 6 px) that arrived before that frame; its lag is
   the frames from the first frame after the move to the frame that drew it. 0 = the same frame. */
const INIT = {};
async function lagStart(page, which = 1) {
  await page.evaluate((k) => {
    // (0: whichever of the two dots the drag moves)
    const cv = document.querySelector('.stagebox canvas');
    const r = cv.getBoundingClientRect();
    const L = (window.__lag = { ticks: [], moves: [], draws: [], on: true });
    const loop = (ts) => { if (!L.on) return; L.ticks.push(ts); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    L.onMove = (e) => { if (L.on) L.moves.push({ x: e.clientX - r.left, y: e.clientY - r.top, after: L.ticks.length ? L.ticks[L.ticks.length - 1] : -1 }); };
    window.addEventListener('pointermove', L.onMove, true);
    L.mo = new MutationObserver(() => {
      const [ts, ...dots] = (cv.dataset.dots || '').split('|');
      if (!L.on) return;
      L.draws.push({ ts: Number(ts), at: dots.map((d) => (d && d !== '-' ? d.split(' ').map(Number) : null)), k });
    });
    L.mo.observe(cv, { attributes: true, attributeFilter: ['data-dots'] });
  }, which);
}
async function lagEnd(page, name) {
  const res = await page.evaluate(() => {
    const L = window.__lag;
    L.on = false; L.mo.disconnect(); window.removeEventListener('pointermove', L.onMove, true);
    const idx = new Map(L.ticks.map((t, i) => [t, i]));
    const lags = [];
    let far = 0;
    // which dot: the one asked for, else the one that moved the most over the drag
    let k = L.draws[0]?.k ?? 1;
    if (!k) {
      const travel = [0, 1].map((q) => { let s = 0; for (let i = 1; i < L.draws.length; i++) { const a = L.draws[i - 1].at[q], b = L.draws[i].at[q]; if (a && b) s += Math.hypot(a[0] - b[0], a[1] - b[1]); } return s; });
      k = travel[1] > travel[0] ? 2 : 1;
    }
    let prev = null;
    for (const dd of L.draws) {
      const p = dd.at[k - 1];
      // a frame drawn again with the dot where it already was says nothing about the lag
      if (!p || (prev && prev[0] === p[0] && prev[1] === p[1])) continue;
      prev = p;
      const d = { ts: dd.ts, x: p[0], y: p[1] };
      const di = idx.get(d.ts);
      if (di === undefined) continue;
      let best = null, bd = Infinity;
      for (const m of L.moves) {
        if (m.after >= d.ts) break; // arrived at or after this frame began: cannot be in it
        const mi = m.after < 0 ? 0 : (idx.get(m.after) ?? -1) + 1;
        if (di - mi > 8) continue;
        const dist = Math.hypot(m.x - d.x, m.y - d.y);
        if (dist < bd) { bd = dist; best = mi; }
      }
      if (best === null || bd > 6) { far++; continue; }
      lags.push(di - best);
    }
    return { lags, far, moves: L.moves.length, draws: L.draws.length, k, yield: document.documentElement.dataset.yield || '' };
  });
  const hist = {};
  for (const l of res.lags) hist[l] = (hist[l] || 0) + 1;
  const sorted = [...res.lags].sort((a, b) => a - b);
  const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : NaN;
  console.log(`${name}: ${res.k === 2 ? 'hollow' : 'white'} dot drawn ${med} frame(s) after the move (median of ${res.lags.length} matched frames; by lag ${JSON.stringify(hist)}; ${res.far} drawn frames matched no move; ${res.moves} moves, ${res.draws} drawn)${res.yield ? `; giving way, a level a second: ${res.yield}` : ''}`);
  return med;
}
/** The same for a dragged point drawn in the page (an SVG figure): the frames from a pointer move to the
 *  first change in that figure after it (each change is noted with the frame it will be painted in). */
async function domLagStart(page, sel) {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const L = (window.__lag = { ticks: [], ev: [], on: true });
    const loop = (ts) => { if (!L.on) return; L.ticks.push(ts); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    L.onMove = (e) => { if (L.on) L.ev.push({ move: true, first: L.ticks.length }); };
    window.addEventListener('pointermove', L.onMove, true);
    L.mo = new MutationObserver(() => { if (L.on) L.ev.push({ move: false, frame: L.ticks.length }); });
    L.mo.observe(el, { attributes: true, childList: true, subtree: true, characterData: true });
  }, sel);
}
async function domLagEnd(page, name) {
  const res = await page.evaluate(() => {
    const L = window.__lag;
    L.on = false; L.mo.disconnect(); window.removeEventListener('pointermove', L.onMove, true);
    const lags = [];
    let last = null;
    for (const e of L.ev) {
      if (e.move) { last = e; continue; }
      if (last) { lags.push(e.frame - last.first); last = null; }
    }
    return { lags, moves: L.ev.filter((e) => e.move).length };
  });
  const hist = {};
  for (const l of res.lags) hist[l] = (hist[l] || 0) + 1;
  const sorted = [...res.lags].sort((a, b) => a - b);
  const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : NaN;
  console.log(`${name}: figure changed ${med} frame(s) after the move (median of ${res.lags.length}; by lag ${JSON.stringify(hist)}; ${res.moves} moves)`);
  return med;
}
let lagOut = null;
SCENARIOS['dot-lag'] = async (page) => {
  await lagStart(page, 1);
  await SCENARIOS['dot-99'](page);
  lagOut = await lagEnd(page, 'dot-lag');
};
INIT['dot-lag'] = () => { window.__dotMarks = true; };
STORAGE['dot-lag'] = DOCK330;
/** The hollow dot of "Between two positions". */
SCENARIOS['between-lag'] = async (page) => {
  // pressed on the hollow dot itself, found from where the page drew it
  const b = await page.locator('.stagebox canvas').first().boundingBox();
  const at = await page.evaluate(() => (document.querySelector('.stagebox canvas').dataset.dots || '').split('|')[2] || '-');
  if (at === '-') throw new Error('no hollow dot drawn');
  const [hx, hy] = at.split(' ').map(Number);
  const d = { x: b.x + hx, y: b.y + hy };
  await lagStart(page, 2);
  await page.mouse.move(d.x, d.y); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: d.x + 120 * Math.sin(f * 6.28), y: d.y + 25 + 25 * Math.sin(f * 12.56) }));
  await page.mouse.up();
  lagOut = await lagEnd(page, 'between-lag');
};
INIT['between-lag'] = INIT['dot-lag'];
/** The stored pair dragged along its path on the arrows figure (the row of two). */
SCENARIOS['plane-lag'] = async (page) => {
  await domLagStart(page, '.plane .gp-svg');
  await SCENARIOS['plane-drag'](page);
  lagOut = await domLagEnd(page, 'plane-lag');
};
/** The corkscrew turned by a drag on its picture (the row of two). */
SCENARIOS['cork-lag'] = async (page) => {
  const b = await page.locator('.views-cork-svg').first().boundingBox();
  if (!b) throw new Error('no corkscrew');
  await domLagStart(page, '.views-cork-svg');
  const x0 = b.x + 30, y0 = b.y + b.height - 30;
  await page.mouse.move(x0, y0); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: x0 + 120 * Math.sin(f * 6.28), y: y0 - 20 * (1 - Math.cos(f * 6.28)) }));
  await page.mouse.up();
  lagOut = await domLagEnd(page, 'cork-lag');
};
BEFORE['between-lag'] = (page) => BEFORE.between(page);
BEFORE['plane-lag'] = (page) => BEFORE['plane-drag'](page);
BEFORE['cork-lag'] = (page) => toRow(page);
STORAGE['cork-lag'] = PINNED;
SCENARIOS['dot-relief'] = SCENARIOS.dot;
SCENARIOS['dot-hear'] = SCENARIOS.dot;
SCENARIOS['dot-rings'] = SCENARIOS.dot;
SCENARIOS['dot-rings-hear'] = SCENARIOS.dot;
/** Resize the 3D figure continuously, the way dragging the divider does (the stage's width changes). */
SCENARIOS.resize = async (page) => {
  await page.evaluate(async () => {
    const el = document.querySelector('.stagebox');
    const fig = el && el.closest('.panel');
    if (!fig) return;
    const w0 = fig.getBoundingClientRect().width;
    const t0 = performance.now();
    await new Promise((done) => {
      const step = (t) => {
        const f = (t - t0) / 2500;
        if (f >= 1) { fig.style.width = ''; fig.style.flex = ''; done(); return; }
        fig.style.width = `${Math.round(w0 * (0.75 + 0.25 * Math.cos(f * 6.28)))}px`;
        fig.style.flex = '0 0 auto';
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
};
/** Between two positions: drag the hollow dot (30° along from the white one) over the surface. */
SCENARIOS.between = async (page) => {
  const d = await dotAt(page);
  await page.mouse.move(d.x + 70, d.y + 6); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: d.x + 70 + 120 * Math.sin(f * 6.28), y: d.y + 30 + 50 * Math.sin(f * 12.56) }));
  await page.mouse.up();
};
SCENARIOS['walk-four'] = SCENARIOS.walk;
/** Drag the white dot in Four at once: press on the surface in the top left set of axes (a press on
 *  the surface takes the dot there). */
SCENARIOS['dot-four'] = async (page) => {
  const b = await stage(page);
  const c = { x: b.x + b.width * 0.22, y: b.y + b.height * 0.3 };
  const before = await positionText(page);
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: c.x + 60 * Math.sin(f * 6.28), y: c.y + 20 * Math.sin(f * 12.56) }));
  await page.mouse.up();
  if ((await positionText(page)) === before) throw new Error('the drag did not move the position (missed the surface)');
};
SCENARIOS['turn-contours'] = SCENARIOS.turn;
SCENARIOS['turn-four'] = SCENARIOS.turn;
SCENARIOS['walk-hidden'] = SCENARIOS.walk;
/* A guide open (SPEC 37): its bar pinned to the bottom of the window and its check for a hand change
   listening, for the same dot drag and walking loop (only builds with guides). */
SCENARIOS['dot-guide'] = SCENARIOS.dot;
SCENARIOS['walk-guide'] = SCENARIOS.walk;
async function guideOpen(page) {
  await page.locator('.guides-btn').click();
  await page.locator('.menu-guides .guide-li').first().click();
  // back to the opening list, so the drag is the same as in "dot" (the guide stays open)
  await page.locator('button[aria-label^="Presets"]').click();
  await page.getByRole('button', { name: /^2 × pattern 1/ }).click();
  await sleep(page, 600);
}
BEFORE['dot-guide'] = guideOpen;
BEFORE['walk-guide'] = async (page) => { await guideOpen(page); await BEFORE.walk(page); };

/* the dock round (SPEC sections 17 and 18) */
/** A walking loop with the default panels open, the workbench shortened so the dashboard's loop figures
 *  are on screen under the pinned shape. */
SCENARIOS['walk-panels'] = SCENARIOS.walk;
BEFORE['walk-panels'] = BEFORE.walk;
/** Dragging the dot with the default panels open (dock and dashboard as they open). */
SCENARIOS['dot-panels'] = SCENARIOS.dot;
/** Every panel open (dock and dashboard, every view on), a walking loop, the shape pinned. */
SCENARIOS['all-panels'] = SCENARIOS.walk;
BEFORE['all-panels'] = BEFORE.walk;
/* "Pull a number out" in view (SPEC section 21): the same dot drag and walking loop with the panel
   `#fold-pull` scrolled into view in the right dock (only the dock scrolls, so the shape stays put). */
const pullInView = async (page) => {
  await page.evaluate(() => {
    const el = document.querySelector('#fold-pull');
    const col = el?.closest('.bench-right');
    if (el && col) col.scrollTop += el.getBoundingClientRect().top - col.getBoundingClientRect().top;
    window.scrollTo(0, 0);
  });
  await sleep(page, 700);
  if (!(await page.evaluate(() => !!document.querySelector('#fold-pull .pull')))) throw new Error('the pull panel is not in view');
};
const pullLine = (page) => page.evaluate(() => document.querySelector('#fold-pull .pull-line-0')?.textContent ?? '');
STORAGE['dot-pull'] = { ...DOCK330, ...LEARN_OPEN, 'donut-sim.fold.pull': '1' };
BEFORE['dot-pull'] = pullInView;
SCENARIOS['dot-pull'] = async (page) => {
  // the Position panel is scrolled away with the dock, so the drag is checked by the pull panel's own line
  const d = await dotAt(page);
  const before = await pullLine(page);
  await page.mouse.move(d.x, d.y); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: d.x + 170 * Math.sin(f * 6.28), y: d.y + 40 + 60 * Math.sin(f * 12.56) }));
  await page.mouse.move(d.x + 120, d.y + 60);
  await page.mouse.up();
  await sleep(page, 120);
  if ((await pullLine(page)) === before) throw new Error('the drag did not move the position (the dot was missed)');
};
STORAGE['walk-pull'] = { ...LEARN_OPEN, 'donut-sim.fold.pull': '1' };
BEFORE['walk-pull'] = async (page) => { await BEFORE.walk(page); await pullInView(page); };
SCENARIOS['walk-pull'] = SCENARIOS.walk;
/** Drag the divider between the shape and the dock left and right (the 3D figure resizes). */
SCENARIOS.divider = async (page) => {
  const b = await page.locator('.bench-divider').boundingBox();
  if (!b) throw new Error('no divider');
  const x0 = b.x + b.width / 2, y0 = b.y + b.height / 2;
  await page.mouse.move(x0, y0); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: x0 - 220 * Math.sin(f * 6.28), y: y0 }));
  await page.mouse.up();
};
/** Scroll the side dock down and back up. */
SCENARIOS['dock-scroll'] = async (page) => {
  const b = await page.locator('.bench-right').boundingBox();
  if (!b) throw new Error('no dock');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 80); await sleep(page, 16); }
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, -80); await sleep(page, 16); }
};
BEFORE['dock-scroll'] = async (page) => {
  // (Samples, the one dock panel folded at first, went: SPEC 63.1; the dock has enough to scroll)
  await sleep(page, 300);
};

/* Larger numbers on the 3D shape (SPEC section 24): the same turn, dot drag and loop with "Primes up to
   97" (25 terms, up to 97 round the hole) and with every number 1 to 99 in the shape. */
async function loadPreset(page, re) {
  await page.locator('button[aria-label^="Presets"]').click();
  await page.getByRole('button', { name: re }).click();
  await sleep(page, 1200);
}
const PRIMES97 = /^Primes up to 97/, ALL99 = /^Every whole number from 1 to 99/;
/* Riemann's harmonics (the 29 zeros of zeta, numbers up to 98.83): the finest mesh the sheet has,
   960 × 120 in Stripes and 960 × 960 in Rings (presets.test.ts lets these two scenes off by name). */
const ZEROS = /^Riemann.s harmonics/, ZERO_RINGS = /^Prime rings/;
for (const [name, base, re] of [
  ['turn-primes', 'turn', PRIMES97], ['dot-primes', 'dot', PRIMES97], ['walk-primes', 'walk', PRIMES97],
  ['turn-99', 'turn', ALL99], ['dot-99', 'dot', ALL99], ['turn-four-primes', 'turn-four', PRIMES97],
  ['turn-zeros', 'turn', ZEROS], ['dot-zeros', 'dot', ZEROS],
  ['turn-zeros-rings', 'turn', ZERO_RINGS], ['dot-zeros-rings', 'dot', ZERO_RINGS],
]) {
  SCENARIOS[name] = SCENARIOS[base];
  BEFORE[name] = async (page) => {
    await loadPreset(page, re);
    if (BEFORE[base]) await BEFORE[base](page);
    // a long list makes the formula above the figure taller: bring the figure into view
    await page.locator('.stagebox').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(page, 400);
  };
  if (STORAGE[base]) STORAGE[name] = STORAGE[base];
}
/** The white dot's place on screen, wherever the figure is: its data tip sits 12 px right of it and
 *  12 px above it (engine.ts, label align 'tip'). */
async function dotFromTip(page) {
  // where the page drew it, when it says so (opened with __dotMarks): the tip moves under the dot
  // when the key printed over the figure is in its way (SPEC 53)
  const cv = await page.locator('.stagebox canvas').first().boundingBox();
  const marked = await page.evaluate(() => (document.querySelector('.stagebox canvas')?.dataset.dots || '').split('|')[1] || '-');
  if (cv && marked !== '-') { const [x, y] = marked.split(' ').map(Number); return { x: cv.x + x, y: cv.y + y }; }
  const b = await page.locator('.lbl-tip').first().boundingBox();
  if (!b) throw new Error('no data tip at the white dot');
  return { x: b.x - 12, y: b.y + b.height + 12 };
}
/* The Möbius strip (SPEC section 26.3): the same turn, dot drag and loop on the strip, with the opening
   list and the half number 2.5 added (so the half-number paths are measured too). */
async function toStrip(page) {
  await page.locator('role=radio[name="Möbius strip"]').first().click(); await sleep(page, 500);
  await page.locator('.chip-odd').first().click(); await sleep(page, 900);
}
/* the loop twice round the strip (stage B), with 2.5 and 40 in: 80 times round on the loop, so the walk
   takes 2880 steps */
SCENARIOS['walk-strip-loop'] = async (page) => { await sleep(page, 3000); };
BEFORE['walk-strip-loop'] = async (page) => {
  await toStrip(page);
  await page.locator('#type-num-box').fill('40'); await page.locator('#type-num-box').press('Enter'); await sleep(page, 900);
  await BEFORE.walk(page);
};
STORAGE['walk-strip-loop'] = STORAGE.walk;
for (const [name, base] of [['turn-strip', 'turn'], ['dot-strip', 'dot'], ['walk-strip', 'walk']]) {
  SCENARIOS[name] = SCENARIOS[base];
  BEFORE[name] = async (page) => { await toStrip(page); if (BEFORE[base]) await BEFORE[base](page); };
  if (STORAGE[base]) STORAGE[name] = STORAGE[base];
}

/** The dot drag of "dot", from wherever the dot is (the figure moves down under a long formula). */
SCENARIOS['dot-99'] = async (page) => {
  const d = await dotFromTip(page);
  const before = await positionText(page);
  const cam0 = await cameraView(page);
  await page.mouse.move(d.x, d.y); await page.mouse.down();
  await sweep(page, 2500, (f) => ({ x: d.x + 170 * Math.sin(f * 6.28), y: d.y + 40 + 60 * Math.sin(f * 12.56) }));
  await page.mouse.move(d.x + 120, d.y + 60);
  await page.mouse.up();
  if ((await positionText(page)) === before) throw new Error('the drag did not move the position (the dot was missed)');
  if ((await cameraView(page)) !== cam0) throw new Error('the shape turned while the dot was dragged');
};
SCENARIOS['dot-primes'] = SCENARIOS['dot-99'];
/** How long from a change to the list until the next frame is drawn: load "Primes up to 97" from the
 *  opening list, then step the amount of pattern 97 up and down. Prints the times; the row's frame
 *  numbers cover the eases that follow (every frame of an ease repaints the shape). */
async function clickToFrame(page, find) {
  return page.evaluate(async (src) => {
    const el = new Function(`return (${src})()`)();
    if (!el) return -1;
    const t0 = performance.now();
    el.click();
    // the frame that carries the work, then the end of that frame's callbacks
    return new Promise((done) => requestAnimationFrame(() => setTimeout(() => done(performance.now() - t0), 0)));
  }, find.toString());
}
SCENARIOS['repaint-primes'] = async (page) => {
  const times = {};
  await page.locator('button[aria-label^="Presets"]').click();
  times.load = await clickToFrame(page, () => [...document.querySelectorAll('button')].find((b) => /^Primes up to 97/.test(b.textContent || '')));
  await sleep(page, 1200);
  times.steps = [];
  for (const dir of ['more', 'less', 'more', 'less']) {
    const label = `Amount of pattern 97: ${dir}`;
    times.steps.push(await clickToFrame(page, new Function(`return () => document.querySelector('button[aria-label="${label}"]')`)()));
    await sleep(page, 700);
  }
  console.log(`repaint-primes: click to drawn frame, ms: load ${times.load.toFixed(1)}; amount steps ${times.steps.map((t) => t.toFixed(1)).join(', ')}`);
};
/* The same on the disc and the sphere, where every prime has its own second factor (r^|n|, (sin T)^|n|). */
for (const sh of ['Disc', 'Sphere']) {
  const name = `repaint-primes-${sh.toLowerCase()}`;
  SCENARIOS[name] = SCENARIOS['repaint-primes'];
  BEFORE[name] = async (page) => { await page.locator('[aria-label="Shape"]').getByRole('radio', { name: sh, exact: true }).click(); await sleep(page, 800); };
}
SCENARIOS['repaint-99'] = async (page) => {
  await page.locator('button[aria-label^="Presets"]').click();
  const t = await clickToFrame(page, () => [...document.querySelectorAll('button')].find((b) => /^Every whole number from 1 to 99/.test(b.textContent || '')));
  await sleep(page, 1200);
  console.log(`repaint-99: click to drawn frame, ms: load ${t.toFixed(1)}`);
};
/* Multiplicity (SPEC section 27): paint Multiplicity with every whole number from 1 to 12 in (the preset
   "A buzz: 1 to 12 equally"), and the figure "Where each pattern stores (1, 0)" (#fold-dash-marks) in
   view under the pinned shape: the same turn, dot drag and walking loop. */
for (const [name, base] of [['turn-marks', 'turn'], ['dot-marks', 'dot'], ['walk-marks', 'walk']]) {
  SCENARIOS[name] = base === 'dot' ? SCENARIOS['dot-99'] : SCENARIOS[base];
  STORAGE[name] = { ...PINNED, ...(STORAGE[base] || {}) };
  BEFORE[name] = async (page) => {
    await loadPreset(page, /^A buzz: 1 to 12/);
    await page.locator('[aria-label="Paint by"]').getByRole('radio', { name: 'Multiplicity', exact: true }).click();
    if (BEFORE[base]) await BEFORE[base](page);
    // the loop dashboard (walk) and the prime detector come before it: scroll by where the figure is,
    // again until it stays put (the figures passed on the way are built as they come into view, and
    // each one that is taller than the room it kept pushes the figure further down)
    // (since SPEC section 36 that figure is off the page: the row of two is in view instead)
    for (let i = 0; i < 10; i++) {
      const off = await page.evaluate(() => ((document.querySelector('#fold-dash-marks') || document.querySelector('.views-row'))?.getBoundingClientRect().top ?? 960) - 560);
      if (i > 0 && Math.abs(off) < 2) break;
      await page.evaluate((dy) => window.scrollBy(0, dy), off);
      await sleep(page, 400);
    }
    await sleep(page, 400);
    if (!(await page.evaluate(() => !!document.querySelector('#fold-dash-marks .views-body, .views-row .views-body')))) throw new Error('the multiplicity figure (or the row of two) is not in view');
  };
}
/* The row of two under the workbench (SPEC section 36): the corkscrew and the arrows at the white dot,
   in view under the pinned shape, while the white dot is dragged, while the marker walks round a loop,
   and while "Go once round" walks the dot. A build before section 36 has the corkscrew in the
   dashboard and the arrows in the Graph paper section: the corkscrew's figure is brought into view
   there, and its Go once round is pressed. */
const toRow = async (page, sel = '.views-row, #fold-dash-corkscrew') => {
  for (let i = 0; i < 10; i++) {
    const off = await page.evaluate((s) => (document.querySelector(s)?.getBoundingClientRect().top ?? 600) - 560, sel);
    if (i > 0 && Math.abs(off) < 2) break;
    await page.evaluate((dy) => window.scrollBy(0, dy), off);
    await sleep(page, 400);
  }
  await sleep(page, 400);
};
for (const [name, base] of [['dot-row', 'dot'], ['walk-row', 'walk']]) {
  SCENARIOS[name] = SCENARIOS[base];
  STORAGE[name] = { ...PINNED, ...(STORAGE[base] || {}) };
  BEFORE[name] = async (page) => { if (BEFORE[base]) await BEFORE[base](page); await toRow(page); };
}
SCENARIOS['go-row'] = async (page) => {
  await page.locator('.plane-go').first().click();
  await sleep(page, 3000);
  await page.locator('.plane-go').first().click();
};
STORAGE['go-row'] = PINNED;
BEFORE['go-row'] = async (page) => {
  // (a build before section 36 has the arrows in the Graph paper section, built only near the window)
  await toRow(page, '.views-row, [data-gated="plane"]');
  await page.waitForSelector('.plane-go', { timeout: 10000 });
};
/* Run (SPEC 41, 54): Run on Shift or on Smear for 10 seconds. Measured with the opening list, "Primes
   up to 97" and "Every whole number from 1 to 99", with the row of two (the corkscrew and the arrows)
   out of view and in view; and the white dot dragged while a run is on. The run scenarios also print
   the steps a second each figure got (the 3D figure: lists of the run it drew, from the canvas's
   `data-dots`; the corkscrew and the arrows: frames in which their picture changed) and what a frame
   costs. */
const RUN_MS = Number(args['run-ms'] || 10000);
const runPress = (page, kind) => page.locator(`button[data-slot="run:${kind}"]`).click();
async function stepsStart(page) {
  await page.evaluate(() => {
    const S = (window.__steps = { ticks: 0, on: true, cork: new Set(), arrows: new Set(), d0: null, d1: null, t0: performance.now() });
    const loop = () => { if (!S.on) return; S.ticks++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    S.mos = [];
    for (const [sel, set] of [['.views-cork-svg', S.cork], ['.plane .gp-svg', S.arrows]]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const mo = new MutationObserver(() => { if (S.on) set.add(S.ticks); });
      mo.observe(el, { attributes: true, childList: true, subtree: true, characterData: true });
      S.mos.push(mo);
    }
    const cv = document.querySelector('.stagebox canvas');
    const steps = () => Number((cv?.dataset.dots || '').split('|')[3] ?? NaN);
    S.d0 = steps();
    S.read = steps;
  });
}
async function stepsEnd(page, name) {
  const r = await page.evaluate(() => {
    const S = window.__steps;
    S.on = false;
    for (const mo of S.mos) mo.disconnect();
    const s = (performance.now() - S.t0) / 1000;
    const d = S.read() - S.d0;
    return { s, d3: Number.isFinite(d) ? d / s : null, cork: S.cork.size / s, arrows: S.arrows.size / s, corkOn: !!document.querySelector('.views-cork-svg'), arrowsOn: !!document.querySelector('.plane .gp-svg'), beats: document.documentElement.dataset.beats || '', yield: document.documentElement.dataset.yield || '' };
  });
  const f = (v, on = true) => (on && v !== null ? v.toFixed(1) : '–');
  console.log(`${name}: steps a second: 3D figure ${f(r.d3)}, corkscrew ${f(r.cork, r.corkOn)}, arrows ${f(r.arrows, r.arrowsOn)}${r.beats ? `; a beat costs (last second): ${r.beats}` : ''}${r.yield ? `; giving way, a level a second: ${r.yield}` : ''}`);
  return r;
}
const runFor = (kind, ms = RUN_MS) => async (page) => {
  await runPress(page, kind);
  await stepsStart(page);
  await sleep(page, ms);
  await stepsEnd(page, currentName);
  await runPress(page, kind);
  if (await page.locator(`button[data-slot="run:${kind}"][aria-pressed="true"]`).count()) throw new Error('Run did not stop');
};
let currentName = '';
const RUN_SCENES = new Set();
for (const [name, kind, re, row] of [
  ['run-shift', 'shift', null, false], ['run-shift-primes', 'shift', PRIMES97, false], ['run-shift-99', 'shift', ALL99, false],
  ['run-shift-row', 'shift', null, true], ['run-shift-primes-row', 'shift', PRIMES97, true], ['run-shift-99-row', 'shift', ALL99, true],
  ['run-smear-99', 'smear', ALL99, false], ['run-smear-primes-row', 'smear', PRIMES97, true], ['run-smear-99-row', 'smear', ALL99, true],
]) {
  SCENARIOS[name] = runFor(kind);
  RUN_SCENES.add(name);
  INIT[name] = () => { window.__dotMarks = true; };
  STORAGE[name] = row ? PINNED : DOCK330;
  BEFORE[name] = async (page) => {
    if (re) await loadPreset(page, re);
    // (with the 99 list the formula above the figure is tall: at the top of the page the figure is in
    // view and the row of two is not)
    if (row) await toRow(page);
    else await page.evaluate(() => window.scrollTo(0, 0));
    if (!row && await page.evaluate(() => (document.querySelector('.views-row')?.getBoundingClientRect().top ?? 9999) < innerHeight)) throw new Error('the row of two is in view');
    await sleep(page, 400);
  };
}
/* The same with relief x at size 3 (SPEC 54.1: the surface moves every step): run-shift-primes-relief-row, … */
for (const [name, kind, re] of [
  ['run-shift-primes-relief-row', 'shift', PRIMES97], ['run-shift-99-relief-row', 'shift', ALL99],
  ['run-smear-primes-relief-row', 'smear', PRIMES97], ['run-smear-99-relief-row', 'smear', ALL99],
]) {
  SCENARIOS[name] = runFor(kind);
  RUN_SCENES.add(name);
  INIT[name] = () => { window.__dotMarks = true; };
  STORAGE[name] = PINNED;
  BEFORE[name] = async (page) => {
    await loadPreset(page, re);
    await page.locator('role=radiogroup[name="Relief"] >> role=radio[name="x"]').click();
    for (let i = 0; i < 2; i++) await page.locator('role=button[name="Relief size: more"]').click();
    await sleep(page, 700);
    await toRow(page);
    await sleep(page, 400);
  };
}
/** The white dot dragged over the surface while a run is on (frames from a pointer move to the frame
 *  that draws the dot there, as dot-lag): on Shift and on Smear with primes up to 97 and with 1 to 99,
 *  and on Shift with the 99 list and relief x at size 3 (the surface moves under the dot). */
const reliefX3 = async (page) => {
  await page.locator('role=radiogroup[name="Relief"] >> role=radio[name="x"]').click();
  for (let i = 0; i < 2; i++) await page.locator('role=button[name="Relief size: more"]').click();
  await sleep(page, 700);
};
for (const [name, kind, re, relief] of [
  ['dot-run-99', 'shift', ALL99, false], ['dot-run-smear-99', 'smear', ALL99, false],
  ['dot-run-primes', 'shift', PRIMES97, false], ['dot-run-smear-primes', 'smear', PRIMES97, false],
  ['dot-run-relief-99', 'shift', ALL99, true], ['dot-run-smear-relief-99', 'smear', ALL99, true],
  ['dot-run-relief-primes', 'shift', PRIMES97, true], ['dot-run-smear-relief-primes', 'smear', PRIMES97, true],
]) {
  SCENARIOS[name] = async (page) => {
    await runPress(page, kind);
    await sleep(page, 300);
    try {
      await lagStart(page, 1);
      await SCENARIOS['dot-99'](page);
      lagOut = await lagEnd(page, name);
    } finally { await runPress(page, kind); }
  };
  INIT[name] = () => { window.__dotMarks = true; };
  STORAGE[name] = DOCK330;
  BEFORE[name] = async (page) => {
    await loadPreset(page, re);
    if (relief) await reliefX3(page);
    await page.locator('.stagebox').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(page, 400);
  };
}

/* Every dock panel open for the larger-number scenarios (SPEC section 23.2), so the figures in the
   dock are measured with the big lists too. */
const DOCK_ALL = Object.fromEntries(['dock-readback'].map((id) => [`donut-sim.fold.${id}`, '1']));
for (const n of ['dot-primes', 'walk-primes', 'turn-primes', 'dot-99']) STORAGE[n] = { ...(STORAGE[n] || {}), ...DOCK_ALL };

/* The shapes under "More ▾" (SPEC section 44): turning, and dragging the white dot (found from its data
   tip), on each, with the opening list: turn-conoid, dot-conoid, turn-conoid3, … */
for (const id of ['conoid', 'conoid3', 'horn']) {
  const pick = async (page) => {
    await page.locator('.shape-more').click();
    await page.locator(`.menu-shapes button[data-shape="${id}"]`).click();
    await sleep(page, 900);
  };
  SCENARIOS[`turn-${id}`] = SCENARIOS.turn;
  BEFORE[`turn-${id}`] = pick;
  SCENARIOS[`dot-${id}`] = SCENARIOS['dot-99'];
  BEFORE[`dot-${id}`] = pick;
  STORAGE[`dot-${id}`] = STORAGE.dot;
}

/* Rings (SPEC 58.6): dragging the white dot over rings that stay put (the dot only reads them),
   double-clicks that move the pin (the rings follow it: worked out again for the whole mesh each
   time), and Run on Shift, with the opening list and with "1 to 12 equally": dot-rings, dot-rings-12,
   pin-rings, pin-rings-12, run-shift-rings, run-shift-rings-12. The same for Cross, Fan and Swirl
   (SPEC 60.6): dot-cross, pin-cross, run-shift-cross, and so on. */
const toSpread = (s) => async (page) => { await page.locator(`.strip-group[aria-label="SPREAD"] button[data-slot="spread:${s}"]`).click(); await sleep(page, 600); };
const TWELVE = /1 to 12 equally/;
for (const sp of ['rings', 'cross', 'fan', 'swirl']) for (const [name, base, re] of [[`dot-${sp}`, 'dot', null], [`dot-${sp}-12`, 'dot', TWELVE], [`pin-${sp}`, 'pin', null], [`pin-${sp}-12`, 'pin', TWELVE], [`run-shift-${sp}`, 'run-shift', null], [`run-shift-${sp}-12`, 'run-shift', TWELVE]]) {
  SCENARIOS[name] = base === 'dot' ? SCENARIOS.dot : base === 'pin' ? SCENARIOS.pin : runFor('shift');
  if (base === 'pin') STORAGE.pin = STORAGE.dot;
  if (base === 'run-shift') { RUN_SCENES.add(name); INIT[name] = INIT['run-shift']; }
  STORAGE[name] = STORAGE[base];
  BEFORE[name] = async (page) => {
    if (re) await loadPreset(page, re);
    await toSpread(sp)(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(page, 400);
  };
}

const rows = [];
for (const [name, run] of Object.entries(SCENARIOS)) {
  if (only && !only.includes(name)) continue;
  currentName = name;
  const { page, cdp } = await fresh(name);
  try {
    if (BEFORE[name]) await BEFORE[name](page);
    const prof = args.profile === name;
    if (prof) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    lagOut = null;
    const m0 = await metrics(cdp);
    await page.evaluate(() => { __perf.t = []; __perf.long = []; __perf.on = true; });
    const w0 = Date.now();
    await run(page);
    const wall = Date.now() - w0;
    const P = await page.evaluate(() => { __perf.on = false; return { t: __perf.t, long: __perf.long }; });
    const m1 = await metrics(cdp);
    const gaps = P.t.slice(1).map((t, i) => t - P.t[i]).sort((a, b) => a - b);
    const n = Math.max(1, gaps.length);
    const d = (k) => (m1[k] - m0[k]) * 1000;
    const row = {
      scenario: name, wallMs: wall, frames: P.t.length, fps: +(P.t.length / (wall / 1000)).toFixed(1),
      p95GapMs: +(gaps[Math.floor(n * 0.95)] ?? 0).toFixed(1), maxGapMs: +(gaps[n - 1] ?? 0).toFixed(1),
      lateShare: +(gaps.filter((g) => g > 20).length / n).toFixed(3),
      scriptMsPerFrame: +(d('ScriptDuration') / n).toFixed(2),
      layoutStyleMsPerFrame: +((d('LayoutDuration') + d('RecalcStyleDuration')) / n).toFixed(2),
      taskMsPerFrame: +(d('TaskDuration') / n).toFixed(2),
      longTasks: P.long.length, longestTaskMs: +Math.max(0, ...P.long).toFixed(0),
      lagFrames: lagOut ?? '',
    };
    rows.push(row);
    if (RUN_SCENES.has(name)) {
      console.log(`${name}: a frame costs script ${row.scriptMsPerFrame} ms, layout + style ${row.layoutStyleMsPerFrame} ms, all tasks ${row.taskMsPerFrame} ms; ${(row.lateShare * 100).toFixed(1)} % of frames later than 20 ms, longest gap ${row.maxGapMs} ms, longest task ${row.longestTaskMs} ms`);
    }
    if (prof) {
      const { profile } = await cdp.send('Profiler.stop');
      const self = new Map();
      const dt = profile.timeDeltas, ids = profile.samples;
      const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]));
      for (let i = 0; i < ids.length; i++) {
        const nd = byId.get(ids[i]); if (!nd) continue;
        const cf = nd.callFrame;
        const key = `${cf.functionName || '(anonymous)'}:${cf.lineNumber + 1}`;
        self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
      }
      const total = [...self.values()].reduce((a, b) => a + b, 0);
      console.log(`\nCPU profile of "${name}" (self time, ms; total ${total.toFixed(0)} ms over ${wall} ms):`);
      for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 32)) console.log(`  ${v.toFixed(0).padStart(6)}  ${k}`);
      // and with what each calls (a function counted once per sample however deep it recurses)
      const parent = new Map();
      for (const nd of profile.nodes) for (const c of nd.children || []) parent.set(c, nd.id);
      const incl = new Map();
      for (let i = 0; i < ids.length; i++) {
        const seen = new Set();
        for (let id = ids[i]; id !== undefined; id = parent.get(id)) {
          const cf = byId.get(id)?.callFrame;
          if (!cf || !cf.functionName) continue;
          const key = `${cf.functionName}:${cf.lineNumber + 1}`;
          if (seen.has(key)) continue;
          seen.add(key);
          incl.set(key, (incl.get(key) || 0) + (dt[i] || 0) / 1000);
        }
      }
      console.log('\n  with what it calls:');
      for (const [k, v] of [...incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${v.toFixed(0).padStart(6)}  ${k}`);
    }
  } catch (e) {
    rows.push({ scenario: name, error: String(e).slice(0, 160) });
  }
  await page.close();
}
await browser.close();
const cols = ['scenario', 'fps', 'p95GapMs', 'maxGapMs', 'lateShare', 'scriptMsPerFrame', 'layoutStyleMsPerFrame', 'taskMsPerFrame', 'longTasks', 'longestTaskMs', 'lagFrames'];
console.log('\n' + cols.join('\t'));
for (const r of rows) console.log(r.error ? `${r.scenario}\tERROR ${r.error}` : cols.map((c) => r[c]).join('\t'));
if (args.json) writeFileSync(resolve(ROOT, String(args.json)), JSON.stringify(rows, null, 2));
