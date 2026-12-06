/* The guides walked step by step on the built page (SPEC.md section 51.5). One page, niced by the
   caller (`nice -n 19 node scripts/guides.mjs`), one window size after another, dark page.

   Each guide is started from the Guides list and walked with Next to its end. At every step it checks:
     MISSING        a target the step lights is not lit on the page (not found);
     TWICE          a target is lit on more than one element;
     OUT-OF-SIGHT   a lit target (or a ring in the 3D figure) is not inside the window below the bar;
     NO-RING        the step lights the white dot or names a place for it, and no ring shows in the figure;
     RING-OVER-TEXT the ring round a lit control, or a ring in the figure with its name, covers text;
     ARROW-OVER-TEXT the arrow covers text (a step with no room for an arrow has none: with --info, NO-ARROW);
     MOVED          something on the page changed place or size since the step before (the bar's parts,
                    the first screen's blocks and every panel on it), other than by the
                    window scrolling to the figure the step is about;
     PRESS-STUCK    pressing the lit control by hand did not go on to the next step;
     PRESS-DIFFERS  the page after his own press is not the page Next gives (the strip's choices, the
                    formula bar, the list, the Position readings, the corkscrew's view, the pulled
                    number, the step's line);
     REACH-STUCK    typing a place a little way from the ring (in the Position panel) did not go on;
     REACH-DIFFERS  the page after reaching by hand is not the page Next gives.
   It prints nothing else unless --info. The exit code is 1 when something is wrong.

     node scripts/guides.mjs                          1920x1080 and 3840x2060
     node scripts/guides.mjs --size 1920x1080 --file other.html --only talbot --shots [dir] --info
     node scripts/guides.mjs --scrollbars             with Chrome's own scrollbars drawn (a desktop) */

import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const FILE = process.env.SIM_FILE || opt('file', path.join(here, '..', 'dist', 'donut-sim.html'));
const SIZES = opt('size', '1920x1080,3840x2060').split(',').map((s) => s.split('x').map(Number));
const ONLY = opt('only', null);
const SHOTS = argv.includes('--shots') ? opt('shots', path.join(here, '..', 'shots', 'guides')) : null;
const INFO = argv.includes('--info');
let bad = 0;
const say = (kind, where, what = '') => { bad += 1; console.log(`${kind.padEnd(15)} ${where}${what ? '  ' + what : ''}`); };

/* ---- in the page ---- */

/** The step as the bar shows it. */
function barNow() {
  const b = document.querySelector('.guide-bar');
  if (!b) return null;
  return {
    guide: b.dataset.guide, step: Number(b.dataset.step), of: Number(b.dataset.of),
    light: (b.dataset.light || '').split(' ').filter(Boolean), press: b.dataset.press || null, reach: b.dataset.reach || null,
    line: b.querySelector('.guide-say')?.textContent ?? '', next: b.querySelector('.guide-next')?.textContent ?? '',
  };
}

/** What the page shows that a step sets: compared between his own press and Next. */
function pageNow() {
  if (document.activeElement instanceof HTMLElement && document.activeElement.matches('input')) document.activeElement.blur();
  const t = (sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim().replace(/\s+/g, ' ')).join(' | ');
  const checked = [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].map((e) => `${e.closest('[role="radiogroup"]')?.getAttribute('aria-label') || e.closest('[role="radiogroup"]')?.getAttribute('aria-labelledby')}=${e.textContent.trim()}`).join(' ');
  const fields = [...document.querySelectorAll('#fold-position .coord-field')].map((e) => e.value).join(' ');
  return { checked, formula: t('.formula-v'), list: t('.tray-list .term'), readings: t('#fold-position dd'), fields, line: document.querySelector('.guide-say')?.textContent ?? '', step: document.querySelector('.guide-bar')?.dataset.step };
}

/** Everything the checks of one step need, measured once. */
function measure() {
  const bar = document.querySelector('.guide-bar');
  const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
  const VW = innerWidth, VH = innerHeight;
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    let t = Math.max(r.top, barBottom), b = Math.min(r.bottom, VH), l = Math.max(r.left, 0), rr = Math.min(r.right, VW);
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
        const ar = a.getBoundingClientRect();
        t = Math.max(t, ar.top); b = Math.min(b, ar.bottom); l = Math.max(l, ar.left); rr = Math.min(rr, ar.right);
      }
    }
    // a small control must be in sight whole; a box or a figure at least in good part
    const need = el.getAttribute('data-lit') === 'block' ? Math.min(60, r.height) : r.height - 1;
    return b - t >= need && rr - l >= Math.min(r.width - 1, 60);
  };
  // every piece of text in sight, as boxes, with its element
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const e = n.parentElement;
    if (!e || e.closest('.guide-arrow, .sr, [aria-hidden="true"][style*="visibility: hidden"]')) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.bottom < barBottom || r.top > VH || r.right < 0 || r.left > VW) continue;
      // text out of sight inside a box that scrolls is not on the screen
      const top = document.elementFromPoint(Math.min(VW - 1, Math.max(0, r.left + r.width / 2)), Math.min(VH - 1, Math.max(0, r.top + r.height / 2)));
      // (text under an open menu is not on the screen)
      if (top && top.closest('.menu') && !e.closest('.menu')) continue;
      // (a label that takes no pointer events, as the 3D figure's are, is not found by pointing)
      if (cs.pointerEvents !== 'none' && (!top || !(top === e || e.contains(top) || top.contains(e) || top.closest('.ovl-ring, .guide-arrow')))) continue;
      texts.push({ ...box(r), el: e, s: n.textContent.trim().slice(0, 30) });
    }
  }
  const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const out = { targets: {}, ringOver: [], arrowOver: [], rings: 0, ringsSeen: 0, arrow: false };
  for (const el of document.querySelectorAll('[data-lit-id]')) {
    const id = el.getAttribute('data-lit-id');
    (out.targets[id] ??= []).push({ seen: visible(el) });
    if (el.getAttribute('data-lit') === 'block') continue;
    // the ring round a control: its outline, 2 px wide just inside its edge (the glow is drawn under
    // text); where the control's own words reach its edge the ring is outside it, 1 to 3 px out
    const r = el.getBoundingClientRect(), o = el.getAttribute('data-lit') === 'out' ? 3 : 0;
    const band = { l: r.left - o, t: r.top - o, r: r.right + o, b: r.bottom + o };
    for (const tx of texts) {
      // its own words: the ring is drawn over them where they come within its 2 px at a side
      if (el.contains(tx.el)) {
        if (o ? tx.l < r.left - 1 || tx.r > r.right + 1 : tx.l < r.left + 2 || tx.r > r.right - 2) out.ringOver.push(`${id} over its own "${tx.s}"`);
        continue;
      }
      if (tx.el.contains(el) || tx.el.closest('.guide-bar')) continue;
      // a menu is drawn over the page: what is under it is not covered by its rows
      if (el.closest('.menu') && !tx.el.closest('.menu')) continue;
      if (hit(band, tx) && !(tx.l >= r.left && tx.r <= r.right && tx.t >= r.top && tx.b <= r.bottom)) out.ringOver.push(`${id} over "${tx.s}"`);
    }
  }
  for (const ring of document.querySelectorAll('.ovl-ring')) {
    out.rings += 1;
    if (getComputedStyle(ring).visibility === 'hidden') continue;
    const parts = [...ring.children].map((c) => c.getBoundingClientRect());
    if (parts[0] && parts[0].top >= barBottom && parts[0].bottom <= VH) out.ringsSeen += 1;
    // a ring is drawn under the figure's labels: it covers a text only where it is on top of it
    for (const p of parts) for (const tx of texts) {
      if (ring.contains(tx.el) || !hit(box(p), tx)) continue;
      const x = Math.max(p.left, tx.l) + 1, y = (Math.max(p.top, tx.t) + Math.min(p.bottom, tx.b)) / 2;
      const top = document.elementFromPoint(x, y);
      if (top && ring.contains(top)) out.ringOver.push(`ring "${ring.textContent}" over "${tx.s}"`);
    }
    // and its name is not hidden under a label of the figure or another ring's name
    const name = ring.querySelector('.ovl-ring-t');
    if (name) {
      const nb = box(name.getBoundingClientRect());
      for (const tx of texts) if (!ring.contains(tx.el) && tx.el.closest('.stagebox') && hit(nb, tx)) out.ringOver.push(`ring name "${name.textContent}" under "${tx.s}"`);
    }
  }
  const arrow = document.querySelector('.guide-arrow');
  if (arrow && getComputedStyle(arrow).visibility !== 'hidden') {
    out.arrow = true;
    // the arrow as drawn: a band `half` wide each side of the line from its tail to its tip
    const [x0, y0, x1, y1, half] = (arrow.dataset.seg || '0 0 0 0 0').split(' ').map(Number);
    for (let i = 0; i <= 20; i++) {
      const x = x0 + ((x1 - x0) * i) / 20, y = y0 + ((y1 - y0) * i) / 20;
      for (const tx of texts) if (x > tx.l - half && x < tx.r + half && y > tx.t - half && y < tx.b + half && !out.arrowOver.includes(`"${tx.s}"`)) out.arrowOver.push(`"${tx.s}"`);
    }
  }
  return out;
}

/** Places and sizes that must not change between steps. */
function layout() {
  const y = scrollY, out = {};
  const put = (k, el, fixed) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    out[k] = { t: Math.round(r.top + (fixed ? 0 : y)), l: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const bar = document.querySelector('.guide-bar');
  put('bar', bar, true);
  bar?.querySelectorAll('.guide-name, .guide-where, .guide-say, .guide-again, .guide-back, .guide-next, .guide-close').forEach((e) => put('bar ' + e.className.split(' ').find((c) => c.startsWith('guide-')), e, true));
  put('top', document.querySelector('.top'));
  put('bench', document.querySelector('.bench'));
  put('3d', document.querySelector('.bench canvas'));
  document.querySelectorAll('.panel').forEach((p, i) => {
    const k = (p.closest('.screen') ? 'panel ' : 'below panel ') + (p.id || p.getAttribute('aria-label') || i);
    const r = p.getBoundingClientRect();
    out[k] = { w: Math.round(r.width), h: Math.round(r.height) };
  });
  document.querySelectorAll('.strip-group').forEach((g, i) => put('strip ' + (g.getAttribute('aria-label') || i), g));
  return out;
}

/* ---- the walk ---- */

// --scrollbars (SPEC 62.6): Chrome's own 15 px scrollbars drawn, as on a desktop (headless hides them)
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(argv.includes('--scrollbars') ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}) });
try {
  for (const [W, H] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: 'dark', reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { if (!sessionStorage.getItem('guides-init')) { try { localStorage.clear(); localStorage.setItem('donut-sim.theme', 'dark'); } catch {} sessionStorage.setItem('guides-init', '1'); } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => say('PAGE-ERROR', `${W}x${H}`, String(e.message || e).slice(0, 200)));
    await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    const titles = await page.evaluate(async () => {
      document.querySelector('.guides-btn').click();
      await new Promise((r) => setTimeout(r, 200));
      const t = [...document.querySelectorAll('.guide-li')].map((b) => b.getAttribute('aria-label'));
      document.querySelector('.guides-btn').click();
      return t;
    });
    const settle = async (dash) => page.waitForTimeout(dash ? 1300 : 750);
    /** The guide's step `n` set again: Back to it, or the guide started again for its first step. */
    let current = '';
    /** The list of guides, open. While a guide is open the lit Guides button closes that guide at the
     *  first press and the list opens at the next (SPEC 51.1, 2026-11-30). */
    const openList = async () => {
      await page.click('.guides-btn');
      await page.waitForTimeout(150);
      if (!(await page.locator('.menu-guides').count())) { await page.click('.guides-btn'); await page.waitForTimeout(150); }
    };
    const backTo = async (n) => {
      if (n > 1) { await page.click('.guide-back'); return; }
      await openList();
      await page.click(`.guide-li[aria-label="${current.replace(/"/g, '\\"')}"]`);
      await page.waitForTimeout(300);
    };
    const ids = [];
    for (let gi = 0; gi < titles.length; gi++) {
      await openList();
      current = titles[gi];
      await page.click(`.guide-li[aria-label="${titles[gi].replace(/"/g, '\\"')}"]`);
      await settle(true);
      let bar = await page.evaluate(barNow);
      ids.push(bar.guide);
      if (ONLY && !ONLY.split(',').includes(bar.guide)) continue;
      let before = await page.evaluate(layout), prevScroll = await page.evaluate(() => scrollY);
      for (;;) {
        bar = await page.evaluate(barNow);
        const where = `${W}x${H} ${bar.guide} step ${bar.step}`;
        const m = await page.evaluate(measure);
        for (const id of bar.light.concat(bar.press ? [bar.press] : [])) {
          if (id === 'dot') continue;
          const got = m.targets[id] || [];
          if (!got.length) say('MISSING', where, id);
          else if (got.length > 1) say('TWICE', where, id);
          else if (!got[0].seen) say('OUT-OF-SIGHT', where, id);
        }
        const wantRings = (bar.light.includes('dot') ? 1 : 0) + (bar.reach ? 1 : 0);
        if (wantRings && m.ringsSeen < wantRings) say(m.rings < wantRings ? 'NO-RING' : 'OUT-OF-SIGHT', where, `${m.ringsSeen} of ${wantRings} rings in sight`);
        for (const r of m.ringOver) say('RING-OVER-TEXT', where, r);
        for (const r of m.arrowOver) say('ARROW-OVER-TEXT', where, r);
        if ((bar.press || bar.reach) && !m.arrow && INFO) console.log(`NO-ARROW        ${where}  (no room beside the control that covers no text)`);
        if (INFO) console.log(`${where}: ${bar.line}`);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${W}x${H}-${bar.guide}-${bar.step}.png`) });
        // nothing moved since the step before (the window scrolling to a figure aside)
        const now = await page.evaluate(layout), scroll = await page.evaluate(() => scrollY);
        for (const k of Object.keys(now)) {
          const a = before[k], b = now[k];
          if (!a || !b) continue;
          const scrolled = scroll !== prevScroll && !k.startsWith('bar');
          // a panel under the first screen may change when the step changes what it shows (the loop's
          // figures follow the measure; a figure is built at its full height when first reached), as
          // stable.mjs allows for a guide's step; the first screen and the bar may not change at all
          if (k.startsWith('below ')) continue;
          if (a.w !== b.w || a.h !== b.h || (!scrolled && (a.t !== b.t || a.l !== b.l))) say('MOVED', where, `${k}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
        }
        before = now; prevScroll = scroll;
        if (bar.step >= bar.of) break;
        const dashNext = async () => page.waitForTimeout(800);
        if (bar.press) {
          // his own press of the lit control, then the same step again and Next: the same page
          await page.click(`[data-lit-id="${bar.press}"]`);
          await settle(false); await dashNext();
          const byHand = await page.evaluate(pageNow);
          if (Number(byHand.step) !== bar.step + 1) say('PRESS-STUCK', where, bar.press);
          await backTo(bar.step);
          await settle(false); await dashNext();
          await page.click('.guide-next');
          await settle(false); await dashNext();
          const byNext = await page.evaluate(pageNow);
          for (const k of Object.keys(byNext)) if (byNext[k] !== byHand[k]) say('PRESS-DIFFERS', where, `${k}: by hand "${String(byHand[k]).slice(0, 120)}" / Next "${String(byNext[k]).slice(0, 120)}"`);
        } else if (bar.reach) {
          // the place typed a little way off (the dot brought near the ring), then Back and Next
          const [u, v] = bar.reach.split(' ').map(Number);
          await page.evaluate(() => document.getElementById('fold-position')?.scrollIntoView({ block: 'nearest' }));
          await page.waitForTimeout(400);
          const fields = await page.$$('#fold-position .coord-field');
          for (const [i, val] of [[1, v], [0, u]]) {
            const f = fields[i];
            if (!f) { say('REACH-STUCK', where, 'no Position field to type the place in'); continue; }
            const was = await f.inputValue();
            if (Math.abs(parseFloat(was.replace('−', '-')) - val) < 1e-6) continue;
            // 2° past the place round an angle: near is enough
            const off = i === 0 && was.includes('°') ? 2 : 0;
            // typed key by key once the field has the focus (it selects its own text a frame later),
            // then Enter (the field reads what was typed on Enter)
            await f.click();
            await page.waitForTimeout(150);
            await page.keyboard.press('Control+A');
            await page.keyboard.type(String(Math.round((val + off) * 1000) / 1000));
            await page.waitForTimeout(100);
            await page.keyboard.press('Enter');
            await page.waitForTimeout(120);
          }
          await settle(false);
          const byHand = await page.evaluate(pageNow);
          if (Number(byHand.step) !== bar.step + 1) say('REACH-STUCK', where, bar.reach);
          await backTo(bar.step);
          await settle(false);
          await page.click('.guide-next');
          await settle(false);
          const byNext = await page.evaluate(pageNow);
          for (const k of Object.keys(byNext)) if (byNext[k] !== byHand[k]) say('REACH-DIFFERS', where, `${k}: by hand "${String(byHand[k]).slice(0, 120)}" / Next "${String(byNext[k]).slice(0, 120)}"`);
        } else {
          await page.click('.guide-next');
          await settle(true);
        }
        const nb = await page.evaluate(barNow);
        if (!nb || nb.guide !== bar.guide || nb.step !== bar.step + 1) { say('LOST', where, JSON.stringify(nb)); break; }
      }
      await page.click('.guide-close');
      await page.waitForTimeout(200);
    }
    if (INFO) console.log(`${W}x${H}: ${ids.length} guides`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
