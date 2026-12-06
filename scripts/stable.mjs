/* Nothing moves unless the reader moved it (SPEC.md section 28, rule 5).

   Presses, points at and types into every control on the built page, and records the left, top,
   width and height of every panel, tool-strip group, bar, figure box and section before and after
   (and, inside the part that was acted on, of every button, chip, stepper, box and line of text).
   Prints one line per action: "nothing moved", or what moved and by how many pixels, leaving out
   only what rule 1 allows for that action (each action says what it allows, in `allow`).

   Run it on the built page (npm run build writes dist/donut-sim.html):

     node scripts/stable.mjs                          every part, both sizes, all three lists
     node scripts/stable.mjs --only strip,left        only actions whose "part › name" contains a word
     node scripts/stable.mjs --size 1440x900          one size (1920x1080 and 1440x900 by default)
     node scripts/stable.mjs --list primes            one list: opening, primes, all99
     node scripts/stable.mjs --scrollbars             with Chrome's own scrollbars drawn (a desktop)
     node scripts/stable.mjs --file other.html --json out.json --quiet (only lines where something moved)

   The exit code is 1 when anything moved.

   How a measurement is taken: the target is brought into view first; the scroll of the page and of
   both docks is recorded; the action runs; the scrolls are put back (so a scroll is never reported as
   a shift); one snapshot is taken two frames later ("for a moment") and one after the page has
   settled (animations done, then two frames). Inside a box that scrolls by itself (the list, the
   function's terms) positions are taken against the box's content, so new rows and scrolling inside
   do not count, but a column that widens does. A line of text is a block that holds words (not a
   span inside a sentence); lines are compared by left, top and height (their own width may change
   with their words: what that pushes is caught on its neighbours); everything else by all four.
   Parts below the first screen are marked [below]. */

import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const flag = (name) => argv.includes('--' + name);
const FILE = opt('file', path.join(here, '..', 'dist', 'donut-sim.html'));
const ONLY = (opt('only', '') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const SIZES = (opt('size', '1920x1080,1440x900')).split(',').map((s) => s.split('x').map(Number));
const LISTS = (opt('list', 'opening,primes,all99')).split(',');
const QUIET = flag('quiet');
const JSON_OUT = opt('json', '');

/* The three lists the first-screen actions are run with. */
const LIST_PRESET = { opening: '2 × pattern 1 + 1 × pattern 3', primes: 'Primes up to 97', all99: 'Every whole number from 1 to 99' };
const LIST_COUNT = { opening: 2, primes: 25, all99: 99 };

/* ------------------------------------------------------------------------------------------------
   What is measured (runs in the page). */

function snapshotInPage(scopes) {
  const out = {};
  const R = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  const shown = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 || b.height > 0; };
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const put = (key, e, kind = 'box', name = key) => {
    let k = key, i = 2;
    while (out[k]) k = `${key} (${i++})`;
    out[k] = { r: R(e), kind, name: name === key ? k : name, below: !e.closest('.screen') };
  };
  const one = (key, sel) => { const e = document.querySelector(sel); if (e && shown(e)) put(key, e); };
  const panelName = (p) => {
    if (p.id) return '#' + p.id;
    const special = [...p.classList].find((c) => !['panel', 'fold', 'is-folded'].includes(c));
    if (special) return '.' + special;
    return '[' + (p.getAttribute('aria-label') || clean(p.querySelector('.panel-title')?.textContent).slice(0, 40)) + ']';
  };

  one('tool strip', '.strip');
  one('bar under the strip', '.formula');
  one('top block', '.top');
  for (const g of document.querySelectorAll('.strip-group')) put('strip group ' + g.getAttribute('aria-label'), g);
  one('guide bar', '.guide-bar');
  one('workbench', '.bench');
  one('left dock', '.bench-left');
  one('right dock', '.bench-right');
  one('3D figure', '.fig-panel');
  one('3D figure box', '.stagebox');
  one('status bar', '.status');
  one('sound strip', '.sound-strip');
  // the maths box (SPEC 33): the box, its bar and its two parts; what a part shows is its content
  one('maths box', '.mbox');
  one('maths box bar', '.mbox-bar');
  one('maths box settings part', '.mbox-settings');
  one('maths box right part', '.mbox-right');
  for (const p of document.querySelectorAll('.panel')) {
    if (!shown(p) || p.classList.contains('fig-panel')) continue;
    put('panel ' + panelName(p), p);
  }
  // the dashboard and the sections below
  [...document.querySelector('.wrap').children].forEach((c, i) => {
    if (c.classList.contains('screen') || !shown(c)) return;
    put('section ' + (c.getAttribute('data-gated') || [...c.classList][0] || 'n' + i), c);
  });
  for (const g of document.querySelectorAll('.views-group, .views-strip')) put([...g.classList][0], g);
  for (const f of document.querySelectorAll('.views .fig, .views .views-body, .bench-right .fig')) {
    const p = f.closest('.panel');
    put('figure box in ' + (p ? panelName(p) : '?'), f);
  }

  // inside the parts acted on: every control and every line of text
  const CTRL = 'button, input, select, textarea, .chip, .stepper, [role="radio"], .seg';
  const clipCache = new Map();
  const clipped = (e, root) => {
    for (let x = e; x && x !== root; x = x.parentElement) {
      if (!clipCache.has(x)) { const cs = getComputedStyle(x); clipCache.set(x, cs.overflowX === 'hidden' && (cs.whiteSpace === 'nowrap' || cs.textOverflow === 'ellipsis')); }
      if (clipCache.get(x)) return true;
    }
    return false;
  };
  for (const sel of scopes) {
    for (const root of document.querySelectorAll(sel)) {
      const rootName = root.matches('.panel') ? panelName(root) : sel;
      const boxes = new Set();
      for (const e of root.querySelectorAll('*')) {
        const cs = getComputedStyle(e);
        if (/(auto|scroll)/.test(cs.overflowY) || /(auto|scroll)/.test(cs.overflowX)) boxes.add(e);
      }
      const pathOf = (e) => { const p = []; for (let x = e; x && x !== root; x = x.parentElement) p.push(x.tagName.toLowerCase() + ':' + [...x.parentElement.children].indexOf(x)); return p.reverse().join('/'); };
      let n = 0;
      for (const e of root.querySelectorAll('*')) {
        if (n > 1500) break;
        // (the maths drawn in the box's right part is what a "maths" button is for: its content)
        if (e.closest('svg, canvas, .labels, .datatip, .tip, .sr, .menu, .mbox-target')) continue;
        const isCtrl = e.matches(CTRL);
        // a line of text is a block that holds words (a span inside a sentence moves with its words)
        const hasText = !isCtrl && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && getComputedStyle(e).display !== 'inline';
        if (!isCtrl && !hasText) continue;
        if (!isCtrl && e.closest('button')) continue;
        // pieces of one clipped line (the formula bar): their places are the words themselves
        if (!isCtrl && clipped(e, root)) continue;
        if (!shown(e)) continue;
        n++;
        const r = R(e);
        let frame = '';
        for (let x = e.parentElement; x && x !== root.parentElement; x = x.parentElement) {
          if (boxes.has(x)) { const b = x.getBoundingClientRect(); r[0] = r[0] - b.left + x.scrollLeft; r[1] = r[1] - b.top + x.scrollTop; frame = ' (in a scroll box)'; break; }
        }
        const label = clean(e.getAttribute('aria-label') || (e.tagName === 'INPUT' ? 'box ' + (e.id || e.getAttribute('aria-label') || '') : e.textContent)).slice(0, 34);
        const what = isCtrl ? (e.matches('.stepper') ? 'stepper' : e.matches('.chip') ? 'chip' : e.tagName === 'INPUT' ? 'box' : 'button') : 'text';
        // a control is known by its label (the n-th with that label); a line of text by its place in the tree
        let key;
        if (isCtrl) { const base = `in ${rootName}: ${what} "${label}"`; let i = 1; key = base; while (out[key]) key = `${base} #${++i}`; }
        else key = `in ${rootName}: ${pathOf(e)}`;
        if (!out[key]) out[key] = { r, kind: isCtrl ? 'ctrl' : 'text', name: `in ${rootName}: ${what} "${label}"${frame}`, below: !e.closest('.screen') };
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------
   Running one action. */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DOCKS = ['.bench-left', '.bench-right'];

async function scrolls(page) {
  return page.evaluate((D) => [window.scrollX, window.scrollY, ...D.map((s) => document.querySelector(s)?.scrollTop ?? 0)], DOCKS);
}
async function putScrolls(page, s) {
  // a smooth scroll the action started must finish first, or it carries on after being put back
  await page.evaluate(async (D) => {
    const read = () => [window.scrollY, ...D.map((sel) => document.querySelector(sel)?.scrollTop ?? 0)].join();
    let last = read(), still = 0;
    const t0 = performance.now();
    while (still < 4 && performance.now() - t0 < 2000) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = read();
      still = now === last ? still + 1 : 0;
      last = now;
    }
  }, DOCKS);
  await page.evaluate(([s, D]) => {
    window.scrollTo(s[0], s[1]);
    D.forEach((sel, i) => { const e = document.querySelector(sel); if (e) e.scrollTop = s[i + 2]; });
  }, [s, DOCKS]);
}
async function frames(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
async function settle(page) {
  await sleep(160);
  await page.evaluate(async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 2500) {
      const busy = document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity);
      if (!busy) break;
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  await frames(page);
}

const r1 = (v) => Math.round(v);
function diff(a, b, allowFn) {
  const moved = [];
  for (const k of Object.keys(a)) {
    if (k.startsWith('__') || !b[k]) continue;
    const A = a[k].r, B = b[k].r;
    const d = [r1(B[0]) - r1(A[0]), r1(B[1]) - r1(A[1]), r1(B[2]) - r1(A[2]), r1(B[3]) - r1(A[3])];
    if (a[k].kind === 'text') {
      // the words of a box that scrolls by itself are its content
      if (a[k].name.endsWith('(in a scroll box)')) continue;
      // a right-aligned or centred line whose own width changed has not moved
      if (Math.abs(d[0] + d[2]) < 1 || Math.abs(d[0] + d[2] / 2) < 1) d[0] = 0;
      d[2] = 0;
    }
    if (d.every((x) => Math.abs(x) < 1)) continue;
    const item = { key: k, name: a[k].name, d, top: A[1], left: A[0], h: A[3], below: !!a[k].below };
    if (allowFn && allowFn(item)) continue;
    moved.push(item);
  }
  return moved;
}
function words(item) {
  const [dl, dt, dw, dh] = item.d;
  const p = [];
  if (dt) p.push(`down ${dt > 0 ? '+' : ''}${dt}`);
  if (dl) p.push(`across ${dl > 0 ? '+' : ''}${dl}`);
  if (dw) p.push(`width ${dw > 0 ? '+' : ''}${dw}`);
  if (dh) p.push(`height ${dh > 0 ? '+' : ''}${dh}`);
  return `${item.below ? '[below] ' : ''}${item.name} ${p.join(' ')}`;
}

/** Mark the control an action works on, so it can be found again and checked. */
async function mark(page, loc) {
  await page.evaluate(() => document.querySelectorAll('[data-stable-t]').forEach((e) => e.removeAttribute('data-stable-t')));
  const n = await loc.count();
  if (!n) return false;
  await loc.first().evaluate((e) => e.setAttribute('data-stable-t', '1'));
  return true;
}
const T = '[data-stable-t]';

async function runAction(page, act, ctx) {
  // bring the target into view first (when it is not), and park the pointer off every control
  let loc = null;
  if (act.find) {
    if (!(await act.find(page))) return { name: act.name, skipped: 'control not found' };
    loc = page.locator(T);
  } else if (act.target) {
    loc = act.target(page);
    if (!(await mark(page, loc))) return { name: act.name, skipped: 'control not found' };
  }
  if (loc && await page.locator(T).evaluate((e) => !!e.disabled)) return { name: act.name, skipped: 'control is disabled' };
  if (loc) {
    // every box round it too (a list that scrolls inside), or the click would scroll it itself
    await page.locator(T).evaluate((e) => {
      // the middle of its box, clear of a sticky table header
      e.scrollIntoView({ block: 'center', inline: 'nearest' });
      const b = e.getBoundingClientRect();
      if (b.bottom > innerHeight - 40 || b.top < 0) e.scrollIntoView({ block: 'center' });
    });
    await frames(page);
  }
  if (!act.keepPointer) await page.mouse.move(2, 2);
  await settle(page);
  const scopes = [...new Set([...(act.scope || []), ...(loc ? await page.locator(T).evaluate((e) => {
    const p = e.closest('.panel, .strip-group, .formula, .views-strip');
    if (!p || p.closest('.top')) return [];
    if (p.id) return ['#' + p.id];
    const cls = [...p.classList].find((c) => !['panel', 'fold', 'is-folded'].includes(c));
    const al = p.getAttribute('aria-label');
    return [cls ? (al ? `.${cls}[aria-label="${al}"]` : '.' + cls) : `[aria-label="${al}"]`];
  }) : []), '.top', '.guide-bar'])];
  const s0 = await scrolls(page);
  const before = await page.evaluate(snapshotInPage, scopes);
  const tBefore = loc ? await page.locator(T).evaluate((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }) : null;

  await act.run(page, loc ? page.locator(T) : null, ctx);

  const allowFn = makeAllow(act, before);
  const results = [];
  const moments = act.moments || [0];
  for (const ms of moments) {
    if (ms) await sleep(ms);
    await putScrolls(page, s0);
    await frames(page);
    const early = await page.evaluate(snapshotInPage, scopes);
    results.push({ when: ms ? `at ${ms} ms` : 'for a moment', moved: diff(before, early, allowFn) });
  }
  if (act.after) await act.after(page, ctx);
  await settle(page);
  await putScrolls(page, s0);
  await frames(page);
  const after = await page.evaluate(snapshotInPage, scopes);
  const late = diff(before, after, allowFn);
  let self = null;
  if (tBefore && !act.allowSelf) {
    const tAfter = await page.locator(T).count() ? await page.locator(T).evaluate((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }) : null;
    if (tAfter && tAfter.some((v, i) => Math.abs(r1(v) - r1(tBefore[i])) >= 1)) self = tAfter.map((v, i) => r1(v) - r1(tBefore[i]));
  }
  // moments: keep only what is not already in the settled list
  const lateKeys = new Set(late.map((m) => m.key));
  const transient = [];
  for (const r of results) for (const m of r.moved) if (!lateKeys.has(m.key) && !transient.some((t) => t.key === m.key)) transient.push({ ...m, when: r.when });
  if (act.after2) await act.after2(page, ctx);
  return { name: act.name, late, transient, self };
}

/** What rule 1 allows for an action: `allow` is a list of words or patterns matched against what
 *  moved (by name), '*' for anything (opening or closing the guide bar, unfolding a panel), or a
 *  function of the moved item ({ name, top, below }), e.g. "anything below the first screen". */
function makeAllow(act, before) {
  const rules = act.allow || [];
  if (!rules.length) return null;
  return (item) => rules.some((r) => {
    if (r instanceof RegExp) return r.test(item.name);
    if (r === '*') return true;
    if (typeof r === 'function') return r(item);
    return item.name.includes(r);
  });
}

/* ------------------------------------------------------------------------------------------------
   Helpers to write the actions. */

const btn = (scope, text, nth = 0) => (page) => page.locator(scope).locator('button, [role="radio"]').filter({ hasText: text }).nth(nth);
const byLabel = (label) => (page) => page.locator(`[aria-label="${label}"]`);
const click = async (page, loc) => { await loc.click({ timeout: 4000 }); };
const press = (part, name, target, extra = {}) => ({ part, name, target, run: async (page, loc) => click(page, loc), ...extra });
const pressAny = press;
const point = (part, name, target, extra = {}) => ({ part, name, target, keepPointer: true, run: async (page, loc) => { await loc.hover({ timeout: 4000 }); }, ...extra });
const typeIn = (part, name, target, text, extra = {}) => ({
  part, name, target, keepPointer: true,
  run: async (page, loc) => { await loc.click(); await loc.fill(text); await loc.press('Enter'); }, ...extra,
});

async function openPresets(page) {
  await page.locator('.strip-group[aria-label="PRESETS"] button').first().click();
  await page.locator('.menu-presets').waitFor({ timeout: 3000 });
}
async function loadPreset(page, name) {
  await openPresets(page);
  await page.locator('.menu-presets button').filter({ hasText: name }).first().click();
  await settle(page);
}
async function ensureList(page, list) {
  const n = await page.locator('.tray-scroll .term[data-id]').count();
  const donut = await page.locator('.strip-group[aria-label="SHAPE"] [role="radio"][aria-checked="true"]').textContent();
  if (!/donut/i.test(donut || '')) await page.locator('.strip-group[aria-label="SHAPE"] [role="radio"]').first().click();
  if (n !== LIST_COUNT[list]) await loadPreset(page, LIST_PRESET[list]);
}

/** A sweep: at run time, every enabled button (not the fold arrows) inside a part, pressed in turn,
 *  each as its own action named by its label. */
function sweep(part, scope, extra = {}) {
  return { sweep: true, part, scope, ...extra };
}
async function expandSweep(page, s) {
  // a dock panel builds its body only near the view: bring the part into view first
  await page.evaluate((scope) => document.querySelector(scope)?.scrollIntoView({ block: 'nearest' }), s.scope);
  await sleep(400);
  const labels = await page.evaluate(([scope, skip]) => {
    const seen = {};
    const out = [];
    for (const root of document.querySelectorAll(scope)) {
      for (const e of root.querySelectorAll('button:not([disabled]), [role="radio"]')) {
        if (e.closest('svg') || e.classList.contains('fold-btn')) continue;
        const b = e.getBoundingClientRect();
        if (!b.width) continue;
        const l = (e.getAttribute('aria-label') || e.textContent || e.title || '').replace(/\s+/g, ' ').trim();
        if (!l || (skip && new RegExp(skip, 'i').test(l))) continue;
        seen[l] = (seen[l] || 0) + 1;
        out.push([l, seen[l] - 1]);
      }
    }
    return out;
  }, [s.scope, s.skip || '']);
  return labels.map(([l, i]) => ({
    part: s.part, name: `${s.prefix || ''}${l.slice(0, 60)}${i ? ` (${i + 1})` : ''}`, allow: s.allow, scope: s.scopes,
    find: (page) => page.evaluate(([scope, l, i]) => {
      document.querySelectorAll('[data-stable-t]').forEach((e) => e.removeAttribute('data-stable-t'));
      let k = 0;
      for (const root of document.querySelectorAll(scope)) {
        for (const e of root.querySelectorAll('button:not([disabled]), [role="radio"]')) {
          if (e.closest('svg') || e.classList.contains('fold-btn')) continue;
          const t = (e.getAttribute('aria-label') || e.textContent || e.title || '').replace(/\s+/g, ' ').trim();
          if (t !== l) continue;
          if (k++ === i) { e.setAttribute('data-stable-t', '1'); return true; }
        }
      }
      return false;
    }, [s.scope, l, i]),
    run: async (page, loc) => click(page, loc),
  }));
}

/* ------------------------------------------------------------------------------------------------
   The actions. */

const SHAPES = ['Donut', 'Tube', 'Disc', 'Sheet', 'Saddle', 'Sphere', 'Inverted saddle', 'Möbius'];

function stripActions() {
  const A = [];
  const G = (g) => `.strip-group[aria-label="${g}"]`;
  // Measure's one switch is in its panel's title bar, on the right (UX.md section 3)
  const MEASURE_SWITCH = '#fold-measure .measure-switch';
  const radios = (g) => async (page) => (await page.locator(G(g) + ' [role="radio"]').allTextContents()).map((s) => s.trim());
  A.push({ dyn: async (page) => (await radios('SHAPE')(page)).map((l) => press('strip', `SHAPE ${l}`, btn(G('SHAPE'), new RegExp('^' + l + '$')))).concat([press('strip', 'SHAPE back to the first', (p) => p.locator(G('SHAPE') + ' [role="radio"]').first())]) });
  A.push({ dyn: async (page) => (await radios('PAINT')(page)).map((l) => press('strip', `PAINT ${l}`, btn(G('PAINT'), new RegExp('^' + l + '$')))) });
  A.push(press('strip', 'Four at once (on)', btn(G('PAINT'), 'Four at once')));
  A.push(press('strip', 'Four at once (off)', btn(G('PAINT'), 'Four at once')));
  A.push({
    dyn: async (page) => {
      const out = [];
      for (const l of await radios('RELIEF')(page)) {
        out.push(press('strip', `RELIEF ${l}`, btn(G('RELIEF'), new RegExp('^' + l + '$'))));
        if (l !== 'None') {
          for (const w of ['more', 'more', 'more', 'less', 'less', 'less']) out.push(press('strip', `RELIEF ${l}: size ${w}`, byLabel(`Relief size: ${w}`)));
        }
      }
      out.push(press('strip', 'RELIEF None again', btn(G('RELIEF'), /^None$/)));
      return out;
    },
  });
  A.push(press('strip', 'Contours (on)', btn(G('RELIEF'), 'Contours')));
  A.push(press('strip', 'Contours (off)', btn(G('RELIEF'), 'Contours')));
  // MEASURE: each tool, and every option its Measure panel shows. The loop's Table panel is allowed
  // to appear at the bottom of the right dock (nothing above it moves); the loop dashboard below.
  A.push({
    dyn: async (page) => {
      const out = [];
      const ms = (await page.locator(MEASURE_SWITCH + ' [role="radio"]').allTextContents()).map((s) => s.trim());
      for (const l of ms) {
        out.push(press('strip', `MEASURE ${l}`, btn(MEASURE_SWITCH, new RegExp('^' + l + '$')), { allow: [(i) => i.below] }));
        // (the panel's own switch is left out here: it would change the tool under the sweep; the
        // right dock's own sweep presses it, rightActions)
        out.push(sweep('strip', '#fold-measure', { prefix: `MEASURE ${l} › `, skip: '^((Run|Stop) the travelling dot|Off|Between two positions|Round a loop)$' }));
        out.push(press('strip', `MEASURE ${l} › Run the travelling dot`, btn('#fold-measure', /^Run the travelling dot$/)));
        out.push(press('strip', `MEASURE ${l} › Stop the travelling dot`, btn('#fold-measure', /^Stop the travelling dot$/)));
      }
      out.push(press('strip', 'MEASURE Off again', btn(MEASURE_SWITCH, /^Off$/), { allow: [(i) => i.below] }));
      return out;
    },
  });
  A.push({ part: 'strip', name: 'Presets menu opened', target: btn(G('PRESETS'), 'Presets'), run: async (page, loc) => click(page, loc), after: async (page) => { await page.keyboard.press('Escape'); } });
  A.push({
    dyn: async (page) => {
      await openPresets(page);
      // the lists first (they keep the shape, so each is still offered), then the scenes (each sets its
      // own shape, after which a list for another shape would no longer be in the menu: SPEC 39)
      const names = [
        ...(await page.locator('.menu-presets .pm-lists .menu-name').allTextContents()),
        ...(await page.locator('.menu-presets .pm-scenes .menu-name').allTextContents()),
      ].map((s) => s.trim());
      await page.keyboard.press('Escape');
      await settle(page);
      return names.map((n) => ({
        part: 'strip', name: `preset "${n}"`, target: btn(G('PRESETS'), 'Presets'), allowSelf: false,
        // the whole name ("Spike" is part of "Spike, smeared")
        run: async (page) => { await openPresets(page); await page.locator('.menu-presets button').filter({ has: page.locator('.menu-name', { hasText: new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first().click(); },
      }));
    },
  });
  A.push(press('strip', 'Start over', btn(G('PAGE'), 'Start over')));
  A.push(press('strip', 'Dark (on)', btn(G('LOOK'), /^Dark$/)));
  A.push(press('strip', 'Dark (off)', btn(G('LOOK'), /^Dark$/)));
  // SHAPE "More ▾" (SPEC 44.1): opening its menu, and each further shape chosen from it (the button
  // then reads that shape's name: it must keep its width), then back to the first shape
  const more = (p) => p.locator(G('SHAPE') + ' .shape-more');
  A.push({ part: 'strip', name: 'SHAPE More menu opened', target: more, run: async (page, loc) => click(page, loc), after: async (page) => { await page.keyboard.press('Escape'); } });
  A.push({
    dyn: async (page) => {
      await more(page).click();
      await page.locator('.menu-shapes').waitFor({ timeout: 3000 });
      const names = (await page.locator('.menu-shapes .menu-name').allTextContents()).map((s) => s.trim());
      await page.keyboard.press('Escape');
      await settle(page);
      return names.map((n) => ({
        part: 'strip', name: `SHAPE More › ${n}`, target: more,
        run: async (pg) => { await more(pg).click(); await pg.locator('.menu-shapes button').filter({ has: pg.locator('.menu-name', { hasText: new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first().click(); },
      })).concat([press('strip', 'SHAPE back to the first (from More)', (p) => p.locator(G('SHAPE') + ' [role="radio"]').first())]);
    },
  });
  return A;
}

/* Guides (SPEC 37, 51): opening the bar at the top of the window moves the page down by its height
   (his press: allowed to move anything); Next and Back set a step (shape, list, paint, the white dot,
   a figure brought into view) or do the step's own press for him, which must move nothing but the
   bar's own words and what is below the first screen (the loop figures come and go with MEASURE, as
   for the strip's MEASURE buttons). The bar itself is checked: it is not "below" for these rules. */
/** The steps of all the guides together (33 guides since the nine that set a second number went to
    mothball/, 2026-12-01). A test in src/learn/learn.test.ts fails when a guide is added and this
    number is not put right: with too few presses the walk stops short and the last guides are never
    checked. */
const GUIDE_STEPS = 157;

function guideActions() {
  const A = [];
  const notBar = (i) => !/guide bar|\.guide-bar/.test(i.name);
  // a step may scroll the window to its figure and put the scroll right for up to two seconds while
  // the figures above it build: wait for that before the scroll is put back (a scroll is not a shift)
  const stepAllow = {
    // (a step that shows a dock panel never seen on this visit builds its body there, at its full
    // height, pushing only the dock panels under it: FoldPanel's first build, as when scrolling the
    // dock by hand. Allowed for panels in the right dock only.)
    allow: [/^in \.guide-bar: text/, (i) => i.below && notBar(i), (i) => /^panel #fold-/.test(i.name) && i.left > 900],
    run: async (page, loc) => { await click(page, loc); await sleep(2300); },
  };
  const G = '.strip-group[aria-label="VIEW"]';
  A.push({ part: 'guides', name: 'Guides list opened', target: (p) => p.locator('.guides-btn'), run: async (page, loc) => click(page, loc), after: async (page) => { await page.keyboard.press('Escape'); } });
  A.push({
    // (the bar opens at the top: the page, the Guides button with it, moves down by its height)
    part: 'guides', name: 'start the first guide (the bar opens)', target: (p) => p.locator(`${G} .guides-btn`), allow: ['*'], allowSelf: true,
    run: async (page) => { await page.locator('.guides-btn').click(); await page.locator('.menu-guides .guide-li').first().click(); },
  });
  // every step of every guide, in order (Next on a guide's last step starts the next guide):
  // one press fewer than there are steps reaches the last
  for (let i = 1; i < GUIDE_STEPS; i++) A.push(press('guides', `Next (${i})`, (p) => p.locator('.guide-next'), stepAllow));
  for (let i = 1; i <= 3; i++) A.push(press('guides', `Back (${i})`, (p) => p.locator('.guide-back'), stepAllow));
  // a change by hand greys the sentence and shows "Set again" in its kept place
  A.push(press('guides', 'a hand change during a guide (PAINT x)', btn('.strip-group[aria-label="PAINT"]', /^x$/), stepAllow));
  A.push(press('guides', 'Set again', (p) => p.locator('.guide-again'), stepAllow));
  // a guide goes off three ways (SPEC 51.1): the lit Guides button pressed again, Start over, and the
  // bar's close button. Each time the bar goes and the page moves up by its height.
  const startFromList = (name, nth) => ({
    part: 'guides', name, target: (p) => p.locator(`${G} .guides-btn`), allow: ['*'], allowSelf: true,
    run: async (page) => { await page.locator('.guides-btn').click(); await page.locator('.menu-guides .guide-li').nth(nth).click(); await sleep(2300); },
  });
  A.push({
    part: 'guides', name: 'guide off by the lit Guides button (the bar goes)', target: (p) => p.locator(`${G} .guides-btn`), allow: ['*'], allowSelf: true,
    run: async (page) => {
      await page.locator('.guides-btn').click();
      await sleep(400);
      if (await page.locator('.guide-bar').count()) throw new Error('the guide is still open after the lit Guides button was pressed');
      if (await page.locator('.menu-guides').count()) throw new Error('the list opened instead of the guide going off');
    },
  });
  A.push(startFromList('guide on again from the list (the bar opens)', 6));
  A.push({
    part: 'guides', name: 'guide off by Start over (the bar goes)', target: btn(G, 'Start over'), allow: ['*'], allowSelf: true,
    run: async (page, loc) => {
      await click(page, loc);
      await sleep(400);
      if (await page.locator('.guide-bar').count()) throw new Error('the guide is still open after Start over');
    },
  });
  A.push(startFromList('guide on once more (the bar opens)', 2));
  A.push(press('guides', 'close the guide (the bar goes)', (p) => p.locator('.guide-close'), { allow: ['*'] }));
  return A;
}

function leftActions() {
  const A = [];
  // (a chip is found by the key it is read by: its text now holds more than its number once it is in)
  const chip = (n) => (p) => p.locator(`.panel[aria-label="Numbers"] button.chip[data-slot="chip:${n}"]`).first();
  const L = '.tray-list';
  // what changes inside the list's own scroll box when a row comes or goes: its rows, and the strip
  // that says what is out of sight
  const inList = { allow: [/^in \.tray-list: .*\(in a scroll box\)$/] };
  // each chip, three times (its amount goes 1, 2, 3; it shows as in the shape, its bar grows), then
  // once more (stays 3)
  for (const n of ['0', '1', '2', '3', '4', '5', '6', '-1', '-2', '-3', '-4', '-5', '-6']) {
    for (let k = 1; k <= (['1', '4', '-6'].includes(n) ? 4 : 1); k++) A.push(press('left', `chip ${n} (press ${k})`, chip(n)));
  }
  // Undo takes back a change by hand too: the last chip pressed
  A.push(press('left', 'Undo after a chip', (p) => p.locator(`${L} .ops-undo`), inList));
  A.push(press('left', 'chip 2.5', (p) => p.locator('.panel[aria-label="Numbers"] .chip-odd')));
  const box = (p) => p.locator('#type-num-box');
  // the line that says why a number was refused is what typing a bad one is for (its room is kept)
  // (one slot serves the column: the list's, SPEC 62.2)
  const why = { allow: [/^in \.tray-list: text "/] };
  A.push(typeIn('left', 'typed 17 (good)', box, '17', why));
  A.push(typeIn('left', 'typed abc (bad)', box, 'abc', why));
  A.push(typeIn('left', 'typed 500 (bad)', box, '500', why));
  A.push(typeIn('left', 'typed 23 (good, after a bad one)', box, '23', why));
  // the list: each stepper of the first and last rows (a row is its number, its amount and "starts
  // at"), the names beside them, and taking a row out
  for (const row of [0, -1]) {
    const R = row === 0 ? 'first row' : 'last row';
    const nth = row === 0 ? 0 : 'last';
    const theRow = (p) => (nth === 'last' ? p.locator(`${L} .term[data-id]`).last() : p.locator(`${L} .term[data-id]`).first());
    const s = (which, w) => (p) => theRow(p).locator(`[aria-label^="${which}"][aria-label$="${w}"]`).first();
    for (const w of ['more', 'more', 'more', 'less', 'less', 'less', 'less', 'more']) A.push(press('left', `list ${R}: amount ${w}`, s('Amount', w)));
    // "starts at" (SPEC 40): 0° up to 30°, then down past 0° to 345° and back (its box has the room of "345°")
    for (const w of ['more', 'more', 'less', 'less', 'less', 'more']) A.push(press('left', `list ${R}: starts at ${w}`, s('Starts at', w)));
    // SPEC 57.2: each value typed into its box, one taken and one refused (the refusal is said in the
    // list's slot, whose room is kept)
    const f = (which) => (p) => theRow(p).locator(`input[aria-label^="${which}"]`).first();
    const said = { allow: [/^in \.tray-list: text "/] };
    for (const [which, good, bad] of [['Amount', '2.25', '3.5'], ['Starts at', '22.5', '19.63']]) {
      A.push(typeIn('left', `list ${R}: typed ${good} into ${which.toLowerCase()} (good)`, f(which), good, said));
      A.push(typeIn('left', `list ${R}: typed ${bad} into ${which.toLowerCase()} (bad)`, f(which), bad, said));
    }
    // pointed at, a row's two names and its wave say what they are in the slot: nothing else changes
    A.push(point('left', `list ${R}: point at "amount"`, (p) => theRow(p).locator('.term-l').first()));
    A.push(point('left', `list ${R}: point at "starts at"`, (p) => theRow(p).locator('.term-l').nth(1)));
    A.push(point('left', `list ${R}: point at its wave`, (p) => theRow(p).locator('.term-lane')));
    A.push(press('left', `list ${R}: Undo after typing`, (p) => p.locator(`${L} .ops-undo`), inList));
  }
  // what can be done to every row at once: point at each button, press each, Undo
  A.push({ dyn: async (page) => {
    // (the buttons by the key they are read by; the two Run toggles, SPEC 41, are measured on their
    // own below; In step is off while every row starts at 0°, and is pressed after Smear)
    const ids = await page.locator(`${L} .ops-row button[data-slot^="op:"]`).evaluateAll((es) => es.map((e) => e.dataset.slot.slice(3)));
    const op = (id) => (p) => p.locator(`${L} .ops-row button[data-slot="op:${id}"]`);
    const out = [];
    for (const id of ids) out.push(point('left', `point at ${id}`, op(id)));
    out.push(point('left', 'point at Code', (p) => p.locator(`${L} .ops-code button.op`)));
    out.push({ part: 'left', name: 'pointer leaves the operations', target: (p) => p.locator(`${L} .ops-row button`).first(), keepPointer: true, run: async (page) => { await page.mouse.move(2, 2); }, before: async (page, loc) => loc.hover() });
    // an operation (and its Undo) is for changing every row of the list: rows and columns inside the
    // list's own scroll box may change; nothing outside it, and not the buttons themselves
    const rows = inList;
    for (const id of ids.filter((x) => x !== 'instep')) {
      out.push(press('left', `operation ${id}`, op(id), rows));
      if (id === 'smear') out.push(press('left', 'operation instep (after Smear)', op('instep'), rows));
      out.push(press('left', `Undo after ${id}`, (p) => p.locator(`${L} .ops-undo`), rows));
    }
    // Code (SPEC 48.1): its divisor stepped, the button pressed, Undo
    for (const w of ['more', 'less']) out.push(press('left', `Code, the divisor: ${w}`, (p) => p.locator(`${L} .ops-code button[aria-label="Code, the divisor: ${w}"]`)));
    out.push(press('left', 'operation Code', (p) => p.locator(`${L} .ops-code button.op`), rows));
    out.push(press('left', 'Undo after Code', (p) => p.locator(`${L} .ops-undo`), rows));
    // Run beside Shift and beside Smear (SPEC 41): point at it; press it and watch while it runs (the
    // list's rows change and the button reads Stop in the same room: nothing else may move, not when
    // it starts, runs or stops); press it again to stop; Undo: Run
    for (const kind of ['shift', 'smear']) {
      const run = (p) => p.locator(`${L} button[data-slot="run:${kind}"]`);
      out.push(point('left', `point at Run (${kind})`, run));
      out.push({ ...press('left', `Run (${kind}) pressed: while it runs`, run, rows), moments: [0, 300, 700, 1200, 1800] });
      out.push(press('left', `Run (${kind}) pressed again: stops`, run, rows));
      out.push(press('left', `Undo after Run (${kind})`, (p) => p.locator(`${L} .ops-undo`), rows));
    }
    return out;
  } });
  // SPEC 58.4, 60.4, 62.4: SPREAD in the tool strip: point at each spread the strip lists (only the
  // column's slot changes), press each (the list's header names the waves anew and the white dot's
  // mark comes and goes: inside the list's box)
  const spreadIds = ['stripes', 'rings', 'diamonds', 'cross', 'fan', 'swirl'];
  const spread = (s) => (p) => p.locator(`.strip-group[aria-label="SPREAD"] button[data-slot="spread:${s}"]`);
  const inBox = { allow: [/^in \.tray-list: .*\(in a scroll box\)$/] };
  A.push({ dyn: async (page) => {
    const ids = await page.locator('.strip-group[aria-label="SPREAD"] button[data-slot^="spread:"]').evaluateAll((es) => es.map((e) => e.dataset.slot.slice(7)));
    const all = ids.length ? ids : spreadIds;
    const out = all.map((s) => point('strip', `point at SPREAD ${s}`, spread(s)));
    for (const s of [...all.slice(1), all[0]]) out.push(press('strip', `SPREAD ${s}`, spread(s), inBox));
    // off Stripes Shift's button carries another name in its own room (SPEC 60.5): pointed at, with its Run
    for (const s of all.slice(1)) {
      out.push(press('strip', `SPREAD ${s} (for Shift)`, spread(s), inBox));
      out.push(point('left', `point at Shift in SPREAD ${s}`, (p) => p.locator(`${L} button[data-slot="op:shift"]`)));
      out.push(point('left', `point at Run (shift) in SPREAD ${s}`, (p) => p.locator(`${L} button[data-slot="run:shift"]`)));
    }
    out.push(press('strip', `SPREAD ${all[0]} (back)`, spread(all[0]), inBox));
    return out;
  } });
  A.push(press('left', 'take the first row out', (p) => p.locator(`${L} .term[data-id]`).first().locator('.term-out'), { allow: [/\(in a scroll box\)/] }));
  A.push(press('left', 'Undo after taking a row out', (p) => p.locator(`${L} .ops-undo`), inList));
  // point at a thing, read what it is (SPEC 34): only the words in the column's slot change
  A.push(point('left', 'point at chip 3', chip('3')));
  A.push(point('left', 'point at the list\'s first row', (p) => p.locator(`${L} .term[data-id] .term-n`).first()));
  // the list's header: the name of the dot at each wave's left end, the ruler with the white dot's
  // mark, the 2.5 that stands apart, the title a number is added from, Undo and All out
  A.push(point('left', 'point at "● start" in the list\'s header', (p) => p.locator(`${L} .terms-key`)));
  A.push(point('left', 'point at the ruler in the list\'s header', (p) => p.locator(`${L} .terms-ticks`)));
  A.push(point('left', 'point at the chip that stands apart', (p) => p.locator('.panel[aria-label="Numbers"] .chip-odd')));
  A.push(point('left', 'point at the title a number is added from', (p) => p.locator('.panel[aria-label="Numbers"] .panel-title')));
  A.push(point('left', 'point at Undo', (p) => p.locator(`${L} .ops-undo`)));
  A.push(point('left', 'point at All out', (p) => p.locator(`${L} .tray-allout`)));
  // the chart is one bar, shut (SPEC 62.2): unfolded for its own actions, folded again after them
  // (what unfolding moves is under the bar: the chart's own body and the column's scroll)
  A.push({ part: 'left', name: 'unfold the Number chart', target: (p) => p.locator('#fold-chart .fold-btn'), run: async (page, loc) => click(page, loc), allow: [/#fold-chart/] });
  A.push(point('left', 'point at chart cell 12', (p) => p.locator('#fold-chart [data-n="12"]')));
  A.push(point('left', 'point at chart cell 97', (p) => p.locator('#fold-chart [data-n="97"]')));
  A.push(point('left', 'point at "wide"', (p) => p.locator('#fold-chart .nc-wide .stepper-l')));
  // "wide" is for changing the grid's rows (the chart grows or shrinks) (the chart's rules were cut,
  // 2026-12-01: mothball/src/numbers/Rules.tsx)
  A.push(sweep('left', '#fold-chart .panel-head', { prefix: 'chart title bar › ', allow: [/#fold-chart/] }));
  // (folded again, the column no longer scrolls: the scroll it had to show the chart is gone, so the
  // column's top comes back into view; that is the scroll's end, not a part moving)
  A.push({ part: 'left', name: 'fold the Number chart', target: (p) => p.locator('#fold-chart .fold-btn'), run: async (page, loc) => click(page, loc), allow: ['*'], allowSelf: true });
  const allOut = (p) => p.locator(`${L} .panel-tools .tray-allout`);
  A.push(press('left', 'All out', allOut, inList));
  A.push(press('left', 'Undo after All out', (p) => p.locator(`${L} .ops-undo`), inList));
  A.push(press('left', 'All out again', allOut, inList));
  A.push(press('left', 'chip 3 into the empty list', chip('3')));
  // the Möbius strip (SPEC 26.3): its half-number row takes the "2.5 (not whole)" chip's place, the
  // typed box takes half numbers, and "Start here" offers one more preset; nothing in the dock moves
  const shapeBtn = (name) => (p) => p.locator('.strip-group[aria-label="SHAPE"] [role="radio"]').filter({ hasText: new RegExp('^' + name + '$') }).first();
  A.push(press('left', 'shape Möbius strip (for its half numbers)', shapeBtn('Möbius strip')));
  // (2.5 keeps the fourteenth cell on every shape; 0.5 and 1.5 are typed, SPEC 62.2)
  A.push(press('left', 'half-number chip 2.5', (p) => p.locator('.panel[aria-label="Numbers"] .chip-odd')));
  A.push(typeIn('left', 'typed 1.5 on the strip (good)', box, '1.5', why));
  A.push(typeIn('left', 'typed 2.3 on the strip (bad)', box, '2.3', why));
  A.push({
    part: 'left', name: 'preset "A half number: 2.5" on the strip', target: (p) => p.locator('.strip-group[aria-label="PRESETS"] button').first(), allowSelf: false,
    run: async (page) => { await openPresets(page); await page.locator('.menu-presets button').filter({ has: page.locator('.menu-name', { hasText: 'A half number: 2.5' }) }).first().click(); },
  });
  A.push(press('left', 'shape Donut again (a half number in the list)', shapeBtn('Donut')));
  return A;
}

function rightActions() {
  const A = [];
  const P = '#fold-position';
  A.push({ dyn: async (page) => {
    const out = [];
    // (the hollow dot's rows are there but not pressable while MEASURE is not "Between two positions")
    const steps = await page.locator(`${P} .coord-step:not([disabled])`).evaluateAll((es) => es.map((e) => e.getAttribute('aria-label')));
    for (const l of steps) for (let k = 0; k < 2; k++) out.push(press('right', `Position: ${l}${k ? ' (again)' : ''}`, byLabel(l)));
    const inputs = await page.locator(`${P} input:not([disabled])`).evaluateAll((es) => es.map((e) => e.getAttribute('aria-label')));
    for (const l of inputs) {
      out.push(typeIn('right', `Position: typed into ${l} (good)`, byLabel(l), '1'));
      out.push(typeIn('right', `Position: typed into ${l} (bad)`, byLabel(l), 'zz'));
    }
    return out;
  } });
  A.push(sweep('right', P, { prefix: 'Position › ' }));
  // (the panel's own switch: Off, Between two positions, Round a loop, in that order; then Off again,
  // so what follows is measured as before, with nothing travelling)
  // (as for the strip's MEASURE buttons, the loop's figures may come and go below the first screen)
  A.push(sweep('right', '#fold-measure', { prefix: 'Measure › ', allow: [(i) => i.below] }));
  A.push(press('right', 'Measure › Off again', btn('#fold-measure', /^Off$/), { allow: [(i) => i.below] }));
  // the hollow dot's rows: in the Measure panel, with "Between two positions" (they were in Position).
  // Pressed here, while the panel is in view: its body is not built while it is far out of sight.
  A.push(press('right', 'Measure › Between two positions (for the hollow dot)', btn('#fold-measure', 'Between two positions'), { allow: [(i) => i.below] }));
  for (const l of ['Hollow dot: round the hole, less', 'Hollow dot: round the hole, more', 'Hollow dot: round the tube, less', 'Hollow dot: round the tube, more']) {
    A.push(press('right', `Measure: ${l}`, byLabel(l), { allow: [(i) => i.below] }));
  }
  A.push(typeIn('right', 'Measure: typed into Hollow dot: round the hole (good)', byLabel('Hollow dot: round the hole'), '200'));
  A.push(typeIn('right', 'Measure: typed into Hollow dot: round the hole (bad)', byLabel('Hollow dot: round the hole'), 'zz'));
  A.push(press('right', 'Measure › Run the travelling dot (between two positions)', btn('#fold-measure', /^Run the travelling dot$/), { allow: [(i) => i.below] }));
  A.push(press('right', 'Measure › Stop the travelling dot (between two positions)', btn('#fold-measure', /^Stop the travelling dot$/), { allow: [(i) => i.below] }));
  A.push(press('right', 'Measure › Off (after the hollow dot)', btn('#fold-measure', /^Off$/), { allow: [(i) => i.below] }));
  A.push({ dyn: async (page) => {
    const out = [];
    for (const f of [0.2, 0.5, 0.8]) out.push({ part: 'right', name: `point at the read-back bars (${Math.round(f * 100)}% across)`, keepPointer: true, target: (p) => p.locator('#fold-dock-readback .panel-body').first(), run: async (page, loc) => { const b = await loc.boundingBox(); await page.mouse.move(b.x + b.width * f, b.y + b.height * 0.5); } });
    return out;
  } });
  const PU = '#fold-pull';
  A.push(sweep('right', `${PU} .pull-chips`, { prefix: 'Pull › chip ' }));
  A.push(typeIn('right', 'Pull › typed 7 (good)', (p) => p.locator(`${PU} .pull-type input`), '7'));
  A.push(typeIn('right', 'Pull › typed x (bad)', (p) => p.locator(`${PU} .pull-type input`), 'x'));
  A.push(typeIn('right', 'Pull › typed 3 (good)', (p) => p.locator(`${PU} .pull-type input`), '3'));
  A.push(press('right', 'Pull › N positions', btn(PU, 'N positions')));
  for (const w of ['more', 'more', 'less', 'less']) A.push(press('right', `Pull › N ${w}`, byLabel(`N, how many positions: ${w}`)));
  A.push(press('right', 'Pull › every position', btn(PU, 'every position')));
  A.push({ ...press('right', 'Pull › Go once round (while it runs, then after it stops)', (p) => p.locator(`${PU} .pull-go`)), moments: [0, 500, 1000, 1500, 2000], after: async (page) => { await sleep(6000); } });
  A.push(press('right', 'Pull › take it out', (p) => p.locator(`${PU} .pull-take-tip button`).first()));
  A.push(press('right', 'Pull › take another out', (p) => p.locator(`${PU} .pull-take-tip button`).first()));
  A.push(press('right', 'Pull › Put them all back', btn(PU, 'Put them all back')));
  A.push(sweep('right', PU, { prefix: 'Pull › ', skip: '^(Pull out|Go once round|Stop|Put them all back|Take)' }));
  // (Samples and the loop's table went: SPEC 63.1. The hollow dot's rows are pressed above, with the
  // Measure panel they are now in.)
  return A;
}

function belowActions() {
  const A = [];
  // the dashboard: "the line runs", hear, the show buttons, then each figure's own controls
  A.push(sweep('below', '.views-strip', { prefix: 'dashboard bar › ', skip: '^(Each input|Corkscrew|x and y|Unrolled|How the|Where the)', allow: [] }));
  A.push({ dyn: async (page) => {
    const names = (await page.locator('.views-strip button').allTextContents()).map((s) => s.trim()).filter((s) => /^(Each input|Corkscrew|x and y|Unrolled|How the|Where the)/.test(s));
    const out = [];
    for (const n of names) {
      for (const k of ['hide', 'show']) {
        out.push({ part: 'below', name: `dashboard show button "${n}" (${k})`, target: btn('.views-strip', n), run: async (page, loc) => click(page, loc), allow: [(i) => i.below && /^(panel|figure|section|views|in #fold-dash)/.test(i.name)] });
      }
    }
    return out;
  } });
  A.push({ dyn: async (page) => {
    const ids = await page.locator('.views .panel.fold').evaluateAll((es) => es.map((e) => e.id));
    return ids.map((id) => sweep('below', `#${id} .panel-head`, { prefix: `${id} › ` }));
  } });
  A.push({ dyn: async (page) => {
    const ids = await page.locator('.views .panel.fold').evaluateAll((es) => es.map((e) => e.id));
    return ids.map((id) => ({ part: 'below', name: `point at the middle of ${id}`, keepPointer: true, target: (p) => p.locator(`#${id} .panel-body`), run: async (page, loc) => { const b = await loc.boundingBox(); await page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.5); } }));
  } });
  A.push({ dyn: async (page) => {
    const ids = await page.locator('.views .panel.fold').evaluateAll((es) => es.map((e) => e.id));
    // (the maths buttons are pressed on their own below: they open the maths under the figure)
    return ids.map((id) => sweep('below', `#${id} .panel-body`, { prefix: `${id} body › `, skip: '^maths' }));
  } });
  // a part's maths under the workbench (SPEC 38): it opens in place under the figure, so what is
  // under it may go straight down and the part may grow taller; nothing may move sideways or up
  A.push({ dyn: async (page) => {
    const ids = await page.locator('.views button[data-mfold]').evaluateAll((es) => es.map((e) => e.dataset.mfold));
    const out = [];
    for (const id of ids) for (const k of ['open', 'shut']) out.push(press('below', `maths of ${id} (${k})`, (p) => p.locator(`button[data-mfold="${id}"]`), { allow: [DOWN_OR_TALLER] }));
    return out;
  } });
  // the row of two: "Go once round" (it walks the white dot; the figures follow it, nothing moves)
  A.push(press('below', 'arrows › Go once round (runs 2 s)', (p) => p.locator('.plane-go'), { moments: [600, 1400], after: async (page) => { await sleep(600); const g = page.locator('.plane-go'); if (/Stop/.test((await g.textContent()) || '')) await g.click(); } }));
  return A;
}

/** Moved straight up or down, or changed height where it stands: what opening or shutting something
 *  above or inside does (nothing sideways, nothing on the first screen). */
const DOWN_OR_TALLER = (i) => i.below && i.d[0] === 0 && i.d[2] === 0 && (i.d[1] === 0 || i.d[3] === 0 || /^section page-end/.test(i.name));
// (the room at the foot of the page, src/app/App.tsx PageEnd, both moves and changes height: it is
// there to take up exactly what the part above gave or took)

/* The maths box (SPEC 33): each panel's "maths" button and each settings row, pressed (shown) and
   pressed again (put away); nothing may move but what the box's right part shows. Hide and Show give
   the box's room to the workbench and take it back (allowed to move everything under the box). */
function boxActions() {
  const A = [];
  A.push({ dyn: async (page) => {
    const ids = await page.locator('button.maths-btn[data-maths-for]').evaluateAll((es) => es.map((e) => e.dataset.mathsFor));
    const out = [];
    for (const id of ids) {
      for (const k of ['show', 'put away']) out.push(press('box', `maths button "${id}" (${k})`, (p) => p.locator(`button.maths-btn[data-maths-for="${id}"]`).first(), { scope: ['.mbox'] }));
    }
    return out;
  } });
  A.push({ dyn: async (page) => {
    const rows = await page.locator('.mrow[data-row]').evaluateAll((es) => es.map((e) => e.dataset.row));
    const out = [];
    for (const r of rows) for (const k of ['show', 'put away']) out.push(press('box', `settings row ${r} (${k})`, (p) => p.locator(`.mrow[data-row="${r}"]`), { scope: ['.mbox'] }));
    return out;
  } });
  A.push(press('box', 'maths button "list" again (the box shows it on a first visit)', (p) => p.locator('button.maths-btn[data-maths-for="list"]').first(), { scope: ['.mbox'] }));
  A.push(press('box', 'Hide', (p) => p.locator('.mbox-hide'), { allow: ['*'] }));
  A.push(press('box', 'Show', (p) => p.locator('.mbox-hide'), { allow: ['*'] }));
  return A;
}

const PARTS = [
  { id: 'strip', title: 'Tool strip', first: true, make: stripActions },
  { id: 'box', title: 'Maths box', first: true, make: boxActions },
  { id: 'guides', title: 'Guides', first: true, make: guideActions },
  { id: 'left', title: 'Left dock', first: true, make: leftActions },
  { id: 'right', title: 'Right dock', first: true, make: rightActions },
  { id: 'below', title: 'Below the first screen', first: false, make: belowActions },
];

/* ------------------------------------------------------------------------------------------------
   The run. */

const wanted = (part, name) => !ONLY.length || ONLY.some((w) => `${part} › ${name}`.toLowerCase().includes(w) || part === w);
// --scrollbars (SPEC 62.6): Chrome's own 15 px scrollbars drawn, as on a desktop (headless hides them)
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(flag('scrollbars') ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}) });
const report = [];
let anyMoved = false;
const errors = [];

async function freshPage(W, H) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('stable-init')) { try { localStorage.clear(); /* the two panels that open shut (UX.md): opened here, so their insides are checked */ localStorage.setItem('donut-sim.fold.pull', '1'); localStorage.setItem('donut-sim.fold.dock-readback', '1'); } catch {} sessionStorage.setItem('stable-init', '1'); } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
  await page.waitForSelector('.stagebox', { timeout: 20000 });
  await sleep(900);
  return { ctx, page };
}

for (const [W, H] of SIZES) {
  for (const part of PARTS) {
    const lists = part.first ? LISTS : [LISTS[0]];
    for (const list of lists) {
      const items = part.make();
      if (!items.some((it) => it.dyn || it.sweep || wanted(part.id, it.name)) ) continue;
      const { ctx, page } = await freshPage(W, H);
      await ensureList(page, list);
      const tag = `[${W}x${H} ${list}] ${part.title}`;
      const queue = [...items];
      while (queue.length) {
        const it = queue.shift();
        try {
          if (it.dyn) { queue.unshift(...(await it.dyn(page))); continue; }
          if (it.sweep) { queue.unshift(...(await expandSweep(page, it))); continue; }
          if (!wanted(part.id, it.name)) continue;
          if (it.before) { const l = it.target(page); if (await l.count()) await it.before(page, l.first()); }
          const res = await runAction(page, it, { list });
          if (res.skipped) { if (!QUIET) console.log(`${tag} › ${it.name}: (skipped: ${res.skipped})`); report.push({ tag, ...res }); continue; }
          const n = res.late.length + res.transient.length + (res.self ? 1 : 0);
          if (n) anyMoved = true;
          const lines = [];
          if (res.self) lines.push(`THE PRESSED CONTROL ITSELF ${res.self.join(',')}`);
          const sorted = [...res.late].sort((a, b) => (a.below - b.below) || (a.top - b.top));
          for (const m of sorted.slice(0, 10)) lines.push(words(m));
          if (sorted.length > 10) lines.push(`and ${sorted.length - 10} more`);
          for (const m of res.transient.slice(0, 5)) lines.push(`${m.when}: ${words(m)}`);
          if (res.transient.length > 5) lines.push(`and ${res.transient.length - 5} more for a moment`);
          if (n || !QUIET) console.log(`${tag} › ${it.name}: ${n ? lines.join('; ') : 'nothing moved'}`);
          report.push({ tag, size: `${W}x${H}`, list, part: part.id, name: it.name, late: res.late, transient: res.transient, self: res.self });
        } catch (e) {
          console.log(`${tag} › ${it.name || it.scope}: (could not run: ${String(e.message || e).split('\n')[0].slice(0, 140)})`);
          await page.keyboard.press('Escape').catch(() => {});
        }
      }
      await ctx.close();
    }
  }
}
await browser.close();
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 1));
const moved = report.filter((r) => (r.late && r.late.length) || (r.transient && r.transient.length) || r.self);
const firstMoved = moved.filter((r) => r.self || [...r.late, ...r.transient].some((m) => !m.below));
console.log(`\n${report.length} actions; ${moved.length} moved something (${firstMoved.length} on the first screen).`);
if (errors.length) console.log(`console errors or warnings (${errors.length}): ${[...new Set(errors)].slice(0, 8).join(' | ')}`);
process.exit(anyMoved ? 1 : 0);
