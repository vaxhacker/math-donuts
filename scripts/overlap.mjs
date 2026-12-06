/* No text prints over other text, and no text is cut without saying so (SPEC.md section 33.4); and no
   part of the page holds more than 30 words of running text (section 38).

   On the built page, at each window size and in both themes, it checks:
     - each dock (left, right), scrolled through from top to bottom, a window-height at a time;
     - the top block (tool strip, formula bar, maths box) with each panel's maths and each settings
       row's maths shown in the box in turn;
     - what is under the workbench (the row of two, the line's figures, the two folded sections
       opened), scrolled through a window at a time; then with each part's "maths" opened in turn,
       scrolled through it; then the loop's figures with Measure on, and each of their maths.

   Then, once, the words of running text per part (WORDS lines): titles, captions, lines and
   sentences in sight; not inside a control, a table cell, a picture's label or an opened maths. A
   part over 30 is a WORDS-OVER line. The first screen's parts are counted too.

   For every piece of text (each line box of each text node) it finds:
     OVERLAP        two pieces of text that print over one another where both can be seen;
     OVERLAP-HIDDEN two pieces whose boxes overlap, where at least one part is out of sight in a box
                    that scrolls (not seen now; it would be once scrolled to);
     CUT            text cut by a box that hides what overflows, with no ellipsis and no scrolling;
     CUT-SILENT     text past the edge of a box that scrolls, where that box does not say so (only
                    the maths box's two parts are known to say so: "more below: scroll" in its bar,
                    and the list's box, whose header counts its rows; a dock column is the page's own
                    scrolling);
   and, for information only, ELLIPSIS: text ending in "…" whose whole is in a tip.

   A release needs it to print no OVERLAP, OVERLAP-HIDDEN, CUT, CUT-SILENT or WORDS-OVER line.

     node scripts/overlap.mjs                         1440x900, 1920x1080, 2560x1440, dark and light
     node scripts/overlap.mjs --size 1920x1080 --theme dark --file other.html --info (print ELLIPSIS
                                                      and every part's words too) --no-words
                                                      --guide N (the N-th guide open, its bar at the top)
                                                      --list (the Guides list opened and checked)
                                                      --presets (the Presets menu opened and checked)
                                                      --rings, --spread cross (the list on that spread)
                                                      --scrollbars (Chrome's own scrollbars drawn)

   The exit code is 1 when there is an offender. */

import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const FILE = process.env.SIM_FILE || opt('file', path.join(here, '..', 'dist', 'donut-sim.html'));
const SIZES = opt('size', '1440x900,1920x1080,2560x1440').split(',').map((s) => s.split('x').map(Number));
const THEMES = opt('theme', 'dark,light').split(',');
const INFO = argv.includes('--info');
// --list: the Guides list opened and checked once
const LIST = argv.includes('--list');
// --rings, or --spread <name> (SPEC 58, 60): every check with the list on that spread
const RINGS = argv.includes('--spread') ? opt('spread', 'rings') : argv.includes('--rings') ? 'rings' : null;
const PRESETS_MENU = argv.includes('--presets');
// --guide N: with the N-th guide of the list open (its bar at the top) all the way through
const GUIDE = argv.includes('--guide') ? (opt('guide', '1').startsWith('--') ? '1' : opt('guide', '1')) : null;
const WORDS = !argv.includes('--no-words');
let wordsDone = false, wordsOver = 0, wordsOverBelow = 0;
const wordTally = new Map();

/* ---- runs in the page: every offender inside `scopeSel` that can be seen now ---- */
function check(scopeSel) {
  const out = [];
  const scope = document.querySelector(scopeSel);
  if (!scope) return out;
  const VW = innerWidth, VH = innerHeight;
  const csCache = new Map();
  const cs = (e) => { let c = csCache.get(e); if (!c) { c = getComputedStyle(e); csCache.set(e, c); } return c; };
  const hiddenEl = (e) => {
    // text inside a list that is folded shut (a <details> not open, other than its summary line) is
    // laid out by the browser but never drawn: it is not on the page
    const shut = e.closest('details:not([open])');
    if (shut && !e.closest('summary')) return true;
    for (let x = e; x && x !== document.body; x = x.parentElement) {
      const c = cs(x);
      if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return true;
      if (x.classList.contains('sr') || x.getAttribute('aria-hidden') === 'true' && c.visibility === 'hidden') return true;
    }
    return false;
  };
  const clips = (c) => c.overflowX !== 'visible' || c.overflowY !== 'visible';
  const scrolls = (c) => /(auto|scroll)/.test(c.overflowY) || /(auto|scroll)/.test(c.overflowX);
  // (.fixtext-in and .mu-body show "more below: scroll" in their corner whenever they hold more)
  const says = (box) => box.matches('.mbox-scroll') || box.matches('.tray-scroll') || box.matches('.bench-col') || box.matches('.fn-terms') || box.matches('.fixtext-in') || box.matches('.mu-body');
  const name = (n) => {
    const e = n.parentElement;
    const p = e.closest('.panel, .mbox, .strip-group, .formula, .mrow');
    const where = p ? (p.id ? '#' + p.id : p.classList.contains('mrow') ? 'box row ' + p.dataset.row : (p.getAttribute('aria-label') || [...p.classList].join('.'))) : scopeSel;
    return `[${where}] "${n.textContent.trim().replace(/\s+/g, ' ').slice(0, 48)}"`;
  };
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const pieces = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!e || e.closest('svg, canvas, .labels, .datatip, .tip, .learn-list, script, style') || (e.closest('.menu') && !scope.closest('.menu')) || hiddenEl(e)) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((b) => b.width > 1 && b.height > 1);
    if (!rects.length) continue;
    // the boxes that clip it, nearest first
    const chain = [];
    for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const c = cs(x); if (clips(c)) chain.push(x); }
    for (const b of rects) {
      // vis: the part seen now (inside every clipping box and the window); own: the part its own
      // line keeps (inside the boxes that cut without scrolling: an ellipsis, a clamp), which is
      // what could print over another piece once scrolled to
      let vis = { l: Math.max(0, b.left), t: Math.max(0, b.top), r: Math.min(VW, b.right), b: Math.min(VH, b.bottom) };
      let own = { l: b.left, t: b.top, r: b.right, b: b.bottom };
      let scrolledOut = false, cut = null, ell = null, silent = null;
      for (const x of chain) {
        const c = cs(x), xb = x.getBoundingClientRect();
        const box = { l: xb.left + x.clientLeft, t: xb.top + x.clientTop, r: xb.left + x.clientLeft + x.clientWidth, b: xb.top + x.clientTop + x.clientHeight };
        // 1 px across, 3 px up and down: a glyph's box is taller than a tight line, and that is not a cut
        const past = b.left < box.l - 1 || b.right > box.r + 1 || b.top < box.t - 3 || b.bottom > box.b + 3;
        const sc = scrolls(c);
        if (past && !scrolledOut) {
          if (sc) { scrolledOut = true; if (!says(x) && (x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1)) silent = silent || x; }
          else if (c.textOverflow === 'ellipsis' || (c.webkitLineClamp !== 'none' && c.webkitLineClamp)) ell = ell || x;
          else cut = cut || x;
        }
        if (!sc && !scrolledOut) own = { l: Math.max(own.l, box.l), t: Math.max(own.t, box.t), r: Math.min(own.r, box.r), b: Math.min(own.b, box.b) };
        vis = { l: Math.max(vis.l, box.l), t: Math.max(vis.t, box.t), r: Math.min(vis.r, box.r), b: Math.min(vis.b, box.b) };
      }
      const seen = vis.r - vis.l > 1 && vis.b - vis.t > 1;
      if (!seen) continue;
      if (cut && seen) out.push(`CUT ${name(n)} by ${cut.className || cut.tagName}`);
      if (silent && seen) out.push(`CUT-SILENT ${name(n)} in ${silent.className || silent.tagName}`);
      if (ell) {
        let tip = false;
        for (let x = e; x && x !== document.body; x = x.parentElement) if (x.title) { tip = true; break; }
        out.push(`${tip ? 'ELLIPSIS' : 'CUT'} ${name(n)}${tip ? ' (whole in its tip)' : ' (ellipsis, no tip)'}`);
      }
      if (own.r - own.l > 1 && own.b - own.t > 1) pieces.push({ n, b: own, vis, scrolledOut });
    }
  }
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const A = pieces[i], B = pieces[j];
      if (A.n === B.n) continue;
      const ox = Math.min(A.b.r, B.b.r) - Math.max(A.b.l, B.b.l);
      const oy = Math.min(A.b.b, B.b.b) - Math.max(A.b.t, B.b.t);
      if (ox <= 2 || oy <= 2) continue;
      const vx = Math.min(A.vis.r, B.vis.r) - Math.max(A.vis.l, B.vis.l);
      const vy = Math.min(A.vis.b, B.vis.b) - Math.max(A.vis.t, B.vis.t);
      const both = vx > 2 && vy > 2;
      out.push(`${both ? 'OVERLAP' : 'OVERLAP-HIDDEN'} ${name(A.n)} >< ${name(B.n)} (${Math.round(ox)}x${Math.round(oy)})`);
    }
  }
  return out;
}

/* ---- runs in the page: the words of running text in each part (SPEC.md section 38) ----
   A part is the nearest of PARTS round a piece of text. Not counted: words inside a control, a table
   cell (td, th, and a property row's dt and dd), a picture (svg, canvas, the 3D labels), an opened
   maths (a part's maths under the workbench, the maths box at the top, any formula block), a tip or a
   menu, and anything hidden. Counted: titles, captions, lines and sentences. */
function countWords(partSel) {
  // (a control's own label beside it, "look from", "the line runs", counts as part of the control; a
  // key under a plot, .views-keyrow, is the picture's labels; a table built of rows of spans is still
  // table cells: [role="row"], and the term table of "The function at your position", .fnh-grid; the
  // function written out in the formula bar, .fnbar-part, is a formula block; the list "In the {noun}",
  // .terms, is a table of two-line rows built of divs, its header the table's headers, SPEC 62)
  const SKIP = 'button, input, select, textarea, label, [role="radio"], [role="button"], [role="radiogroup"], .panel-tools, .views-ctl, .views-ctl-l, .guide-where, .stepper, .fixtext-more, .mu-more, td, th, dt, dd, [role="row"], .fnh-grid, .terms, .fnbar-part, svg, canvas, .labels, .views-keyrow, .mfold-body, .mbox, .fx, .datatip, .tip, .gp-tip, .menu, .sr, .learn-list, script, style';
  const csCache = new Map();
  const cs = (e) => { let c = csCache.get(e); if (!c) { c = getComputedStyle(e); csCache.set(e, c); } return c; };
  const hidden = (e) => { if (e.closest('details:not([open])') && !e.closest('summary')) return true; for (let x = e; x && x !== document.body; x = x.parentElement) { const c = cs(x); if (c.display === 'none' || c.visibility === 'hidden') return true; } return false; };
  const parts = new Map();
  const nameOf = (p) => {
    if (p.id) return '#' + p.id;
    const t = p.querySelector('.panel-title, h2, h3');
    const title = t ? t.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
    return (title ? `[${title}]` : '') || '.' + [...p.classList].join('.');
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!e || !n.textContent.trim()) continue;
    const p = e.closest(partSel);
    if (!p || e.closest(SKIP) || hidden(e)) continue;
    const w = n.textContent.split(/\s+/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
    if (!w) continue;
    let rec = parts.get(p);
    if (!rec) { rec = { name: nameOf(p), below: !p.closest('.screen'), words: 0, text: [] }; parts.set(p, rec); }
    rec.words += w;
    rec.text.push(n.textContent.trim().replace(/\s+/g, ' '));
  }
  return [...parts.values()].map((r) => ({ ...r, text: r.text.join(' | ').slice(0, 160) }));
}
const PARTS = [
  '.strip', '.formula', '.status', '.learn-panel', '.fig-panel',
  '.bench-left .panel', '.bench-right .panel',
  '.views-strip', '.views-dash-head', '.views .panel', '#fold-sound-hear', '.sound-strip', '.guide-bar',
].join(', ');
const WORD_LIMIT = 30;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// --scrollbars (SPEC 62.6): Chrome's own 15 px scrollbars drawn, as on a desktop (headless hides them)
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(argv.includes('--scrollbars') ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}) });
let bad = 0;
const report = (tag, lines) => {
  const uniq = [...new Set(lines)];
  const off = uniq.filter((l) => !l.startsWith('ELLIPSIS'));
  const info = uniq.filter((l) => l.startsWith('ELLIPSIS'));
  bad += off.length;
  const counts = {};
  for (const l of uniq) { const k = l.split(' ')[0]; counts[k] = (counts[k] || 0) + 1; }
  console.log(`${tag}: ${off.length ? off.length + ' offender(s)' : 'none'}${Object.keys(counts).length ? ' ' + JSON.stringify(counts) : ''}`);
  for (const l of off) console.log('   ' + l);
  if (INFO) for (const l of info) console.log('   ' + l);
};

for (const [W, H] of SIZES) {
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: theme });
    // the two panels that open shut (UX.md): opened here, so their insides are checked
    await ctx.addInitScript(() => { try { localStorage.setItem('donut-sim.fold.pull', '1'); localStorage.setItem('donut-sim.fold.dock-readback', '1'); } catch {} });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
    await page.waitForSelector('.stagebox', { timeout: 20000 });
    await sleep(900);
    // --rings, --spread <name> (SPEC 58, 60, 62.4): every check with the list on that spread, set in the
    // tool strip (the pointer is then taken off the button: left there, the docks scroll under it and
    // it points at whatever passes, and that part's slot is counted with the words it says then)
    if (RINGS) { await page.locator(`.strip-group[aria-label="SPREAD"] button[data-slot="spread:${RINGS}"]`).click(); await page.mouse.move(1, 1); await sleep(400); }
    const T = `${W}x${H} ${theme}${GUIDE ? ` guide ${GUIDE}` : ''}${RINGS ? ` ${RINGS}` : ''}`;
    // the Guides list open (SPEC 51.6: every guide in one glance), checked as a part of its own
    if (LIST) {
      await page.locator('.guides-btn').click();
      await sleep(500);
      report(`${T} guides list`, await page.evaluate(check, '.menu-guides'));
      await page.keyboard.press('Escape');
      await sleep(300);
    }
    // --presets (SPEC 57.5): the Presets menu open, checked as a part of its own
    if (PRESETS_MENU) {
      await page.locator('.strip-group[aria-label="PRESETS"] button').first().click();
      await sleep(500);
      report(`${T} presets menu`, await page.evaluate(check, '.menu-presets'));
      await page.keyboard.press('Escape');
      await sleep(300);
    }
    // a guide open (SPEC 51): its bar at the top of the window, checked as a part of its own
    if (GUIDE) {
      await page.locator('.guides-btn').click();
      await page.locator('.menu-guides .guide-li').nth(Number(GUIDE) - 1).click();
      await sleep(1600);
      report(`${T} guide bar`, await page.evaluate(check, '.guide-bar'));
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(300);
    }
    // words are tallied in every window passed (a body is built only near the window): the most seen
    // for each part, once per run (they do not depend on the size or the theme)
    const counting = WORDS && !wordsDone;
    const tally = async (suffix) => {
      if (!counting) return;
      for (const r of await page.evaluate(countWords, PARTS)) {
        const name = r.below ? r.name + suffix : r.name;
        const was = wordTally.get(name);
        if (!was || was.words < r.words) wordTally.set(name, { ...r, name });
      }
    };
    await tally('');
    // the docks, scrolled through
    for (const dock of ['.bench-left', '.bench-right']) {
      const lines = [];
      let y = 0;
      for (let k = 0; k < 80; k++) {
        const m = await page.evaluate(([d, yy]) => { const e = document.querySelector(d); e.scrollTop = yy; return { sh: e.scrollHeight, ch: e.clientHeight, st: e.scrollTop }; }, [dock, y]);
        await sleep(350);
        lines.push(...await page.evaluate(check, dock));
        await tally('');
        if (m.st + m.ch >= m.sh - 1) break;
        y = m.st + Math.max(100, m.ch - 60);
      }
      await page.evaluate((d) => { document.querySelector(d).scrollTop = 0; }, dock);
      report(`${T} ${dock === '.bench-left' ? 'left dock' : 'right dock'}`, lines);
    }
    // the left dock again with a long list in it (25 terms: the list scrolls)
    await page.locator('.strip-group[aria-label="PRESETS"] button').first().click();
    await page.locator('.menu-presets button').filter({ hasText: 'Primes up to 97' }).first().click();
    await sleep(700);
    {
      const lines = [];
      for (const y of [0, 400, 800, 1200]) {
        await page.evaluate((yy) => { document.querySelector('.bench-left').scrollTop = yy; }, y);
        await sleep(350);
        lines.push(...await page.evaluate(check, '.bench-left'));
      }
      await page.evaluate(() => { document.querySelector('.bench-left').scrollTop = 0; });
      report(`${T} left dock, primes up to 97`, lines);
    }
    // the top block with each maths shown in the box
    const sources = await page.evaluate(() => [
      ...[...document.querySelectorAll('button.maths-btn[data-maths-for]')].map((b) => 'panel:' + b.dataset.mathsFor),
      ...[...document.querySelectorAll('.mrow[data-row]')].map((b) => 'row:' + b.dataset.row),
    ]);
    for (const s of [...new Set(sources)]) {
      await page.evaluate((src) => {
        const [k, id] = src.split(':');
        const b = k === 'panel' ? document.querySelector(`button.maths-btn[data-maths-for="${id}"]`) : document.querySelector(`.mrow[data-row="${id}"]`);
        if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
      }, s);
      await sleep(400);
      report(`${T} top block, box showing ${s}`, await page.evaluate(check, '.top'));
    }

    // under the workbench (SPEC 36, 38): back to the opening list, the two folded sections opened,
    // scrolled through a window at a time; then each part's maths opened in turn and scrolled through
    await page.locator('.strip-group[aria-label="PRESETS"] button').first().click();
    await page.locator('.menu-presets button').filter({ hasText: '2 × pattern 1 + 1 × pattern 3' }).first().click();
    await sleep(600);
    const BELOW = ['.views'];
    const scrollBelow = async (tag, from = '.views', to = null, suffix = '') => {
      const lines = [];
      const y0 = await page.evaluate((sel) => document.querySelector(sel).getBoundingClientRect().top + scrollY - 40, from);
      const y1 = await page.evaluate((sel) => { const e = sel && document.querySelector(sel); return e ? e.getBoundingClientRect().bottom + scrollY : document.querySelector('.views').getBoundingClientRect().bottom + scrollY; }, to);
      for (let y = y0, k = 0; k < 40; k++) {
        await page.evaluate((yy) => window.scrollTo(0, yy), y);
        await sleep(450);
        for (const s of BELOW) lines.push(...await page.evaluate(check, s));
        if (!to) await tally(suffix);
        if (y + H >= y1) break;
        y += H - 80;
      }
      report(tag, lines);
    };
    // a part's maths: the button is found once its part is near the window
    const eachMaths = async (ids, tag) => {
      for (const id of ids) {
        await page.evaluate((i) => document.getElementById('fold-' + i)?.scrollIntoView({ block: 'start' }), id);
        await sleep(500);
        const b = page.locator(`button[data-mfold="${id}"]`).first();
        if (!(await b.count())) { console.log(`${tag}, maths of ${id}: (no maths button found)`); continue; }
        await b.click();
        await sleep(500);
        await scrollBelow(`${tag}, maths of ${id} open`, `#mfold-${id}`, `#mfold-${id}`);
        await page.locator(`button[data-mfold="${id}"]`).first().click();
        await sleep(250);
      }
    };
    for (const id of ['sound-hear']) {
      if (!(await page.locator(`#fold-${id} .fold-btn`).count())) continue;
      const open = await page.locator(`#fold-${id} .fold-btn`).getAttribute('aria-expanded');
      if (open !== 'true') await page.locator(`#fold-${id} .fold-btn`).click();
    }
    await sleep(500);
    await scrollBelow(`${T} under the workbench`);
    // the maths of every part under the workbench that has one (the folds' ids are the parts' ids)
    const mathsIds = await page.evaluate(() => [...document.querySelectorAll('.views .panel.fold')].map((p) => p.id.replace(/^fold-/, '')));
    await eachMaths(mathsIds, `${T} under the workbench`);
    // the loop's figures, while Measure is on
    await page.locator('#fold-measure .measure-switch [role="radio"]').filter({ hasText: 'Round a loop' }).first().click();
    await sleep(900);
    await scrollBelow(`${T} under the workbench, Measure: round a loop`, '.views', null, ' (Measure on)');
    const loopIds = await page.evaluate(() => [...document.querySelectorAll('.views-dash .panel.fold')].map((p) => p.id.replace(/^fold-/, '')));
    await eachMaths(loopIds, `${T} under the workbench, Measure on`);
    await page.locator('#fold-measure .measure-switch [role="radio"]').filter({ hasText: /^Off$/ }).first().click();
    await sleep(500);
    if (counting) {
      wordsDone = true;
      // a part seen both with Measure off and on is listed once, as it is with Measure off
      const all = [...wordTally.values()].filter((r) => !(r.name.endsWith(' (Measure on)') && wordTally.has(r.name.slice(0, -' (Measure on)'.length))));
      console.log(`\nWords of running text in sight, per part (at most ${WORD_LIMIT}; ${W}x${H}, the opening list, both sections open):`);
      for (const r of all) {
        const over = r.words > WORD_LIMIT;
        if (over) { wordsOver += 1; if (r.below) wordsOverBelow += 1; }
        console.log(`${over ? 'WORDS-OVER' : 'words     '} ${String(r.words).padStart(4)}  ${r.below ? 'under the workbench' : 'first screen      '}  ${r.name}${over || INFO ? `  “${r.text}”` : ''}`);
      }
      console.log('');
    }
    await ctx.close();
  }
}
await browser.close();
console.log(bad ? `\n${bad} offender line(s).` : '\nNo offenders.');
if (WORDS) console.log(wordsOver ? `${wordsOver} part(s) over ${WORD_LIMIT} words (${wordsOverBelow} under the workbench, ${wordsOver - wordsOverBelow} on the first screen).` : `Every part at or under ${WORD_LIMIT} words.`);
process.exit(bad || wordsOver ? 1 : 0);
