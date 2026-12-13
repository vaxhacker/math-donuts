#!/usr/bin/env node
/* A preset has no powers of its own (SPEC.md section 57.4). On the built page, for each of four
   presets: load it from the menu and read what the page shows (every row's number, amount and
   "starts at"; the shape, paint, relief, its size, the two toggles, the white dot, and on a spread
   the pin as the spread's line in the list's slot writes it); then
   on a fresh page rebuild it with the real controls only (the shape, All out, the type box, the row's
   boxes, the tool strip, the Position panel's boxes) from those texts. The rows must read the same, the
   settings must be the same, and a still of the 3D figure (its labels hidden) must differ from the
   loaded one by no more than two loads of the preset differ from each other; how much the still with
   its labels differs is printed as well. (Paint and relief are set before the shape is
   picked: the view is fitted when the shape changes, with room for the relief chosen by then. When
   the shape was changed, "Reset view" is pressed last: the fit is taken from the mesh that is there
   when the shape is picked, and a list of large numbers makes the mesh finer afterwards, which moves
   the fit by a pixel.)

     node scripts/by-hand.mjs                       Spike smeared, Six scrambled, Castle moat, Ghost donut
     node scripts/by-hand.mjs --only d-spike,r-hive just these: a preset's id (its data-preset in the
                                                    menu) or its name, comma between (a name that
                                                    holds a comma is given by its id)
     --size 1920x1080   --file other.html   --keep dir (save each loaded and rebuilt still there)

   Each row is made as the reader makes it: type its number, then give that row its amount and its
   start (a row is one number: a number is in a list once, so typing it always makes a new row). The
   spread is set like the rest. Run `npm run build` first. The exit code is 1 when a preset is not rebuilt. */

import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const FILE = opt('file', path.join(here, '..', 'dist', 'donut-sim.html'));
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const KEEP = opt('keep', '');
// (four with rows that start at other angles than 0°, on three shapes and two spreads: "Spike,
// smeared" on the donut, "Six, scrambled" on the disc, "Castle moat" in Rings on the flat sheet,
// "Ghost donut")
const NAMES = opt('only', 'd-smeared,c-scrambled,r-pits,q-white').split(',').map((s) => s.trim()).filter(Boolean);

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function fresh() {
  const page = await browser.newPage({ viewport: { width: W, height: H }, colorScheme: 'dark' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(FILE).href);
  await page.locator('.tray-list').waitFor();
  await page.waitForTimeout(800);
  return { page, errors };
}
const settle = (page) => page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 1200)));

/** Load a preset from the menu, by its id or its name; gives back the name the menu shows. */
async function loadPreset(page, name) {
  await page.locator('.strip-group[aria-label="PRESETS"] button').first().click();
  await page.locator('.menu-presets').waitFor({ timeout: 3000 });
  const byId = page.locator(`.menu-presets button[data-preset="${name.replace(/"/g, '')}"]`);
  const exact = new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
  const row = (await byId.count()) ? byId.first() : page.locator('.menu-presets button').filter({ has: page.locator('.menu-name', { hasText: exact }) }).first();
  const shown = ((await row.locator('.menu-name').first().textContent()) ?? name).trim();
  await row.click();
  return shown;
}

/** What the page shows: the rows and the picture's settings. */
const read = (page) => page.evaluate(() => {
  const checked = (label) => document.querySelector(`[role="radiogroup"][aria-label="${label}"] [role="radio"][aria-checked="true"]`)?.textContent?.trim() ?? null;
  const pressed = (group, text) => [...document.querySelectorAll(`.strip-group[aria-label="${group}"] button`)].find((b) => b.textContent.trim() === text)?.getAttribute('aria-pressed');
  const rows = [...document.querySelectorAll('.tray-list .term[data-id]')].map((tr) => {
    const box = (w) => tr.querySelector(`input[aria-label^="${w}"]`)?.value ?? null;
    return { n: tr.querySelector('.term-n').textContent.trim(), amount: box('Amount'), start: box('Starts at') };
  });
  return {
    rows,
    spread: document.querySelector('.tray-list')?.getAttribute('data-spread'),
    shape: checked('Shape') ?? document.querySelector('.shape-more')?.getAttribute('aria-label'),
    paint: checked('Paint by'), four: pressed('PAINT', 'Four at once'),
    relief: checked('Relief'), contours: pressed('RELIEF', 'Contours'),
    size: document.querySelector('.strip-group[aria-label="RELIEF"] .stepper-v')?.textContent?.trim(),
    dot: [...document.querySelectorAll('input.coord-field[aria-label^="White dot:"]')].map((e) => `${e.getAttribute('aria-label')} = ${e.value}`),
  };
});

/** The pin, as the page says it: on a spread round the pin, the spread's own line in the list's slot
 *  (pointed at its button) writes its formula with the pin's numbers in; null on Stripes. */
async function pinOf(page) {
  const spread = await page.evaluate(() => document.querySelector('.tray-list')?.getAttribute('data-spread'));
  if (!spread || spread === 'stripes') return null;
  await page.locator(`.strip-group[aria-label="SPREAD"] button[data-slot="spread:${spread}"]`).hover();
  await page.waitForTimeout(200);
  const t = await page.evaluate(() => [...document.querySelectorAll('.pslot')].map((e) => e.getAttribute('title') ?? '').find((s) => s.includes('angle = n ×')) ?? '');
  await page.mouse.move(2, 2);
  return t;
}

/** Put the pin where the white dot is, as a hand does: a double-click on the dot (its first press
 *  takes the dot to the pressed place, a fraction of a pixel off; the pin goes exactly there), then
 *  the dot typed back to its own place in the Position panel. */
async function pinAtDot(page, dot) {
  const at = await page.evaluate(() => {
    const cv = document.querySelector('.stagebox canvas');
    const r = cv.getBoundingClientRect();
    const d = (cv.dataset.dots || '').split('|')[1] || '-';
    if (d === '-') return null;
    const [x, y] = d.split(' ').map(Number);
    return { x: r.left + x, y: r.top + y };
  });
  if (!at) throw new Error('the white dot is not on the figure: the pin cannot be put there');
  await page.mouse.dblclick(at.x, at.y);
  await page.waitForTimeout(300);
  for (const d of dot) {
    const [label, value] = d.split(' = ');
    await put(page.locator(`input.coord-field[aria-label="${label}"]`), value.replace('°', ''));
  }
}

/** A still of the 3D figure with its labels, and one of the drawing alone (labels hidden). */
const figure = async (page) => {
  await settle(page);
  const all = (await page.locator('.stagebox').screenshot()).toString('base64');
  const tag = await page.addStyleTag({ content: '.stagebox .lbl{visibility:hidden!important}' });
  const bare = (await page.locator('.stagebox').screenshot()).toString('base64');
  await tag.evaluate((e) => e.remove());
  return { all, bare };
};

/** The share of pixels that differ by more than 24 in some colour, between two stills. */
async function differ(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const img = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
    const [A, B] = await Promise.all([img(a), img(b)]);
    if (A.width !== B.width || A.height !== B.height) return 1;
    const px = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const p = px(A), q = px(B);
    let n = 0;
    for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) > 24 || Math.abs(p[k + 1] - q[k + 1]) > 24 || Math.abs(p[k + 2] - q[k + 2]) > 24) n++;
    return n / (p.length / 4);
  }, [a, b]);
}

// (a box of the list or of the Position panel selects its text one frame after it is focused: two
// frames are let pass before typing, as a hand's time does. Typed and entered in the frame it was
// focused in, the box takes the focus back after Enter, and the next Enter can land in it.)
const put = async (loc, text) => {
  await loc.click();
  await loc.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await loc.fill(text);
  await loc.press('Enter');
};

async function rebuild(page, want) {
  // the picture first, then the shape (see the head)
  const radio = (label, text) => page.locator(`[role="radiogroup"][aria-label="${label}"] [role="radio"]`).filter({ hasText: new RegExp('^' + text + '$') }).first();
  await radio('Relief', want.relief).click();
  for (let k = 0; k < 4 && (await read(page)).size !== want.size; k++) {
    const by = Number(want.size.replace('size ', '')) > Number((await read(page)).size.replace('size ', '')) ? 'more' : 'less';
    await page.locator(`button[aria-label="Relief size: ${by}"]`).click();
  }
  const shapeWas = (await read(page)).shape;
  const shape =page.locator('[role="radiogroup"][aria-label="Shape"] [role="radio"]').filter({ hasText: new RegExp('^' + want.shape + '$') }).first();
  await shape.click();
  // the white dot, typed in the Position panel (on a spread it only reads the pattern: the pin, the
  // pattern's centre, is put after the spread, below)
  const dotNow = (await read(page)).dot;
  for (const d of want.dot) {
    // (a box that already reads the scene's value is left alone)
    if (dotNow.includes(d)) continue;
    const [label, value] = d.split(' = ');
    await put(page.locator(`input.coord-field[aria-label="${label}"]`), value.replace('°', ''));
  }
  // "All out" in the list's title bar: every number out
  const empty = page.locator('.tray-list .panel-head .tray-allout');
  if (await empty.isEnabled()) await empty.click();
  const rows = page.locator('.tray-list .term[data-id]');
  const box = (i, w) => rows.nth(i).locator(`input[aria-label^="${w}"]`);
  // Spread (SPEC 58, 62.4): in the tool strip
  if ((await read(page)).spread !== want.spread) await page.locator(`.strip-group[aria-label="SPREAD"] button[data-slot="spread:${want.spread}"]`).click();
  // the pin: a scene with a spread puts it where its white dot is (moving the dot does not move it;
  // a change of shape put it at the shape's start)
  if (want.spread !== 'stripes') await pinAtDot(page, want.dot);
  // each row: add its number (a number is in a list once, so typing it always makes a new row), then
  // give that row its amount and its start
  for (const r of want.rows) {
    const now = (await read(page)).rows;
    await put(page.locator('#type-num-box'), r.n);
    const i = now.length;
    if ((await rows.count()) !== i + 1) throw new Error(`typing ${r.n} did not add a row`);
    await put(box(i, 'Amount'), r.amount);
    if (r.amount !== '0') await put(box(i, 'Starts at'), r.start);
  }
  // the paint and the two toggles once the list is in (the contour labels keep their places while a
  // list is typed in row by row, so they are drawn for the finished list, as a load does)
  await radio('Paint by', want.paint).click();
  for (const [group, text, key] of [['PAINT', 'Four at once', 'four'], ['RELIEF', 'Contours', 'contours']]) {
    if ((await read(page))[key] !== want[key]) await page.locator(`.strip-group[aria-label="${group}"] button`).filter({ hasText: new RegExp('^' + text + '$') }).click();
  }
  // "Reset view" last, when the shape was changed: the view is fitted from the mesh that is there when
  // the shape is picked, and a list of large numbers (Riemann's harmonics: up to 98.83) makes the mesh
  // finer afterwards, which moves the fit by a pixel. A load that changes the shape fits the view with
  // the finished mesh, so the hand does the same. (A load that keeps the shape does not fit the view
  // again, and neither does the hand: Reset view there would add the relief's room.)
  if (shapeWas !== want.shape) {
    await page.locator('.fig-panel .panel-tools button').filter({ hasText: /^Reset view$/ }).first().click();
    await page.waitForTimeout(700);
  }
  await page.mouse.move(2, 2);
}

let bad = 0;
for (const name of NAMES) {
  const t0 = Date.now();
  const a = await fresh();
  // (named in the report as the menu names it)
  const shown = await loadPreset(a.page, name);
  const shotA = await figure(a.page);
  const want = await read(a.page);
  want.pin = await pinOf(a.page);
  const b = await fresh();
  await loadPreset(b.page, name);
  const shotB = await figure(b.page);
  await b.page.close();
  const c = await fresh();
  let got = null, why = '';
  try { await rebuild(c.page, want); got = await read(c.page); got.pin = await pinOf(c.page); } catch (e) { why = String(e.message ?? e); }
  const shotC = got ? await figure(c.page) : null;
  if (KEEP) {
    const f = name.replace(/\W+/g, '-').toLowerCase();
    writeFileSync(path.join(KEEP, `${f}-loaded.png`), Buffer.from(shotA.all, 'base64'));
    if (shotC) writeFileSync(path.join(KEEP, `${f}-by-hand.png`), Buffer.from(shotC.all, 'base64'));
  }
  // the drawing must match as two loads do; the labels laid over it are reported too (their places
  // can depend on what was drawn before: a contour label may sit a pixel apart)
  const twoLoads = await differ(a.page, shotA.bare, shotB.bare);
  const byHand = shotC ? await differ(a.page, shotA.bare, shotC.bare) : 1;
  const labels = shotC ? await differ(a.page, shotA.all, shotC.all) : 1;
  const same = got && JSON.stringify(got) === JSON.stringify(want);
  const ok = same && byHand <= twoLoads + 1e-9 && !a.errors.length && !c.errors.length;
  if (!ok) bad++;
  console.log(`${ok ? 'rebuilt ' : 'NOT     '} ${shown}: ${want.rows.length} rows, ${want.shape}, paint ${want.paint}${want.four === 'true' ? ' (four)' : ''}, relief ${want.relief} ${want.size}${want.contours === 'true' ? ', contours' : ''}; ` +
    `rows and settings ${same ? 'the same' : 'DIFFER'}; figure differs ${(byHand * 100).toFixed(3)}% (two loads: ${(twoLoads * 100).toFixed(3)}%), with its labels ${(labels * 100).toFixed(3)}%; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (why) console.log(`    ${why}`);
  if (got && !same) {
    want.rows.forEach((r, i) => { if (JSON.stringify(r) !== JSON.stringify(got.rows[i])) console.log(`    row ${i}: wanted ${JSON.stringify(r)}, got ${JSON.stringify(got.rows[i])}`); });
    for (const k of ['shape', 'spread', 'paint', 'four', 'relief', 'contours', 'size', 'dot', 'pin']) if (JSON.stringify(want[k]) !== JSON.stringify(got[k])) console.log(`    ${k}: wanted ${JSON.stringify(want[k])}, got ${JSON.stringify(got[k])}`);
  }
  for (const e of [...a.errors, ...c.errors]) console.log(`    page error: ${e}`);
  await a.page.close();
  await c.page.close();
}
await browser.close();
console.log(bad ? `\n${bad} of ${NAMES.length} not rebuilt.` : `\nAll ${NAMES.length} rebuilt by hand.`);
process.exit(bad ? 1 : 0);
