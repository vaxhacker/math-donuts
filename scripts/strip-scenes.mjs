/* The Möbius strip's pictures for scripts/strip-shots.mjs (SPEC.md section 26.3). Each runs on a freshly
   loaded page; `clip` screenshots one element instead of the whole window. */

const S = 'Möbius strip';
const radio = (group, name) => `role=radiogroup[name="${group}"] >> role=radio[name="${name}"]`;
const click = (page, sel) => page.locator(sel).first().click();
const empty = (page) => click(page, '.tray-allout'); // the list's "All out" (it was "Empty")
const chip = (page, n) => click(page, `.chip >> text="${n}"`);
const paint = (page, p) => click(page, radio('Paint by', p));
const relief = (page, p) => click(page, radio('Relief', p));
const typed = async (page, text) => { await page.locator('#type-num-box').fill(text); await page.locator('#type-num-box').press('Enter'); };
// 2.5 is the fourteenth chip on every shape; 0.5 and 1.5 are typed (SPEC 62.2)
const half = (page, n) => (n === '2.5' ? click(page, '.chip-odd') : typed(page, n));
/** Turn the view so the 0° line (the join) faces the camera: drag on the background. */
const turnTo0 = async (page) => {
  const b = await page.locator('.stagebox').boundingBox();
  const x0 = b.x + 70, y0 = b.y + b.height - 70;
  await page.mouse.move(x0, y0); await page.mouse.down();
  for (let k = 1; k <= 16; k++) { await page.mouse.move(x0 + (-290 * k) / 16, y0); await page.waitForTimeout(16); }
  await page.mouse.up();
};
const strip = async (page, h) => { await h.shape(page, S); await h.settle(page, 500); };
/** Bring a part into view (a panel builds its body only while it is near the view). */
const inView = async (page, sel) => { await page.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: 'start' })); await page.waitForTimeout(700); };
/** Type the angle round the strip into the Position panel. */
const setA = async (page, a) => {
  const f = page.locator('#fold-position input').first();
  await f.click(); await page.waitForTimeout(150); await f.fill(a); await f.press('Enter'); await page.waitForTimeout(600);
};
/** Drag the white dot by (dx, dy) px, in small steps (it is found from its data tip). */
const dragDot = async (page, dx, dy) => {
  const b = await page.locator('.lbl-tip').first().boundingBox();
  const x = b.x - 12, y = b.y + b.height + 12;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let k = 1; k <= 24; k++) { await page.mouse.move(x + (dx * k) / 24, y + (dy * k) / 24); await page.waitForTimeout(20); }
  await page.mouse.up();
  await page.mouse.move(4, 1070); // off the figure, so no pointer tip is left over the dot
};
const fig = '.fig-panel';

/* Relief on the strip: a band, never torn (SPEC.md section 32). Lists by name; sizes by pressing +. */
const LISTS = {
  '1': async (p) => { await chip(p, '1'); },
  '3': async (p) => { await chip(p, '3'); },
  '25': async (p) => { await half(p, '2.5'); },
  '1-25': async (p) => { await chip(p, '1'); await half(p, '2.5'); },
  '123': async (p) => { for (const n of ['1', '2', '3']) await chip(p, n); },
  pit: async (p) => { await click(p, 'button[aria-label^="Presets"]'); await p.getByRole('button', { name: /^\(1 \+ z\)²/ }).click(); },
  // no list that fails to join can be made on the strip from the page (the typed box takes whole and
  // half numbers only, and the one not-whole chip, 2.5, joins here), so there is no picture of one
};
const size = async (page, n) => { for (let k = 1; k < n; k++) await click(page, 'role=button[name="Relief size: more"]'); };
/** The strip, a list, a relief at a size. */
const band = async (p, h, list, rel, sz = 2) => { await strip(p, h); await empty(p); await LISTS[list](p); await relief(p, rel); await size(p, sz); await p.waitForTimeout(400); };
/** Turn the view until the 0° line is seen edge on from the side (the rim shows). */
const turnSide = async (page) => {
  const b = await page.locator('.stagebox').boundingBox();
  const x0 = b.x + 70, y0 = b.y + b.height - 70;
  await page.mouse.move(x0, y0); await page.mouse.down();
  for (let k = 1; k <= 16; k++) { await page.mouse.move(x0 + (-150 * k) / 16, y0 - (110 * k) / 16); await page.waitForTimeout(16); }
  await page.mouse.up();
};
const BAND_SHOTS = [
  ...['x', 'y', 'Length'].flatMap((rel) => ['3', '25', '1-25', '123', 'pit'].map((list) => ({
    name: `band-${rel.toLowerCase()}-${list}`, theme: 'dark', clip: '.stagebox',
    run: async (p, h) => { await band(p, h, list, rel, 3); await turnTo0(p); await p.mouse.move(4, 1070); },
  }))),
  ...[1, 2, 3].map((sz) => ({ name: `band-size${sz}`, theme: 'dark', clip: fig, run: async (p, h) => { await band(p, h, '1-25', 'Length', sz); } })),
  { name: 'band-light', clip: fig, run: async (p, h) => { await band(p, h, '1-25', 'x', 3); } },
  { name: 'band-side', theme: 'dark', clip: '.stagebox', run: async (p, h) => { await band(p, h, '1-25', 'Length', 3); await turnSide(p); await p.mouse.move(4, 1070); } },
  { name: 'band-four', theme: 'dark', clip: '.stagebox', run: async (p, h) => { await band(p, h, '1-25', 'Length', 3); await click(p, 'text=Four at once'); await turnTo0(p); await p.mouse.move(4, 1070); } },
  { name: 'band-contours', theme: 'dark', clip: '.stagebox', run: async (p, h) => { await band(p, h, '1-25', 'Length', 3); await click(p, 'text=Contours'); await turnTo0(p); await p.mouse.move(4, 1070); } },
  {
    name: 'band-multi', theme: 'dark', clip: '.stagebox',
    run: async (p, h) => { await strip(p, h); await empty(p); for (const n of ['1', '2', '3']) await chip(p, n); for (const n of ['0.5', '1.5', '2.5']) await half(p, n); await paint(p, 'Multiplicity'); await relief(p, 'Length'); await size(p, 3); await turnTo0(p); await p.mouse.move(4, 1070); },
  },
  ...[['band-loop', null], ['band-loop-side', turnSide]].map(([name, turn]) => ({
    name, theme: 'dark', clip: '.stagebox', wait: 1500,
    run: async (p, h) => { await band(p, h, '1', 'Length', 2); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(600); await click(p, '#fold-measure .measure-run'); if (turn) await turn(p); await p.mouse.move(4, 1070); },
  })),
  {
    name: 'band-loop-0', theme: 'dark', clip: '.stagebox', wait: 1500,
    run: async (p, h) => { await band(p, h, '25', 'x', 3); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(600); await click(p, '#fold-measure .measure-run'); await turnTo0(p); await p.mouse.move(4, 1070); },
  },
  {
    name: 'band-drag', theme: 'dark', clip: '.stagebox',
    run: async (p, h) => { await band(p, h, '1-25', 'Length', 3); await setA(p, '350'); await dragDot(p, -40, -40); },
  },
  {
    name: 'band-between', theme: 'dark', clip: '.stagebox', wait: 1500,
    run: async (p, h) => { await band(p, h, '1-25', 'Length', 3); await click(p, 'role=radio[name="Between two positions"]'); await p.mouse.move(4, 1070); },
  },
];

export const STRIP_SHOTS = [
  ...BAND_SHOTS,
  { name: 'opening', run: strip },
  { name: 'opening-3d', clip: '.stagebox', run: strip },
  { name: 'p3-direction', clip: fig, run: async (p, h) => { await strip(p, h); await empty(p); await chip(p, '3'); } },
  ...['Direction', 'x', 'Length'].map((pt) => ({
    name: `half25-${pt.toLowerCase()}`, clip: fig,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await paint(p, pt); },
  })),
  ...['Direction', 'x', 'Length'].map((pt) => ({
    name: `donut25-${pt.toLowerCase()}`, clip: fig,
    run: async (p) => { await empty(p); await chip(p, '2.5'); await paint(p, pt); },
  })),
  ...['Direction', 'x', 'y', 'Length', 'Multiplicity'].map((pt) => ({
    name: `join-${pt.toLowerCase()}`, clip: '.stagebox',
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await chip(p, '1'); await paint(p, pt); await turnTo0(p); },
  })),
  { name: 'join-four', clip: '.stagebox', run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await chip(p, '1'); await click(p, 'text=Four at once'); await turnTo0(p); } },
  { name: 'relief-x-3', clip: fig, run: async (p, h) => { await strip(p, h); await empty(p); await chip(p, '3'); await relief(p, 'x'); } },
  { name: 'relief-x-25', clip: fig, run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await relief(p, 'x'); } },
  { name: 'contours', clip: fig, run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await chip(p, '1'); await click(p, 'text=Contours'); } },
  { name: 'four', clip: fig, run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await click(p, 'text=Four at once'); } },
  {
    name: 'multiplicity', clip: fig,
    run: async (p, h) => { await strip(p, h); await empty(p); for (const n of ['1', '2', '3', '4', '5', '6']) await chip(p, n); await half(p, '2.5'); await paint(p, 'Multiplicity'); },
  },
  { name: 'tray', clip: '.bench-left', run: strip },
  { name: 'typed-15', clip: '.bench-left', run: async (p, h) => { await strip(p, h); await typed(p, '1.5'); } },
  { name: 'typed-23', clip: '.bench-left', run: async (p, h) => { await strip(p, h); await typed(p, '2.3'); } },
  { name: 'donut-tray-25', clip: '.bench-left', run: async (p, h) => { await strip(p, h); await half(p, '1.5'); await h.shape(p, 'Donut'); } },
  // (the two function panels, #fold-fn and #fold-fn-here, are off the page: SPEC 34, 63.1)
  { name: 'topbar', clip: '.top', wait: 1500, run: async (p, h) => { await strip(p, h); await half(p, '2.5'); } },
  {
    name: 'line-figures', clip: '.views-group', wait: 2500,
    run: async (p, h) => {
      await strip(p, h); await empty(p); await chip(p, '1'); await half(p, '2.5');
      for (const b of ['Length', 'Direction']) await p.locator('.views-strip').first().locator('button', { hasText: new RegExp('^' + b + '$') }).click();
      await inView(p, '.views-group');
    },
  },
  {
    name: 'line-figures-2', clip: '.views-group', wait: 2500,
    run: async (p, h) => {
      await strip(p, h); await empty(p); await chip(p, '1'); await half(p, '2.5');
      for (const b of ['Length', 'Direction']) await p.locator('.views-strip').first().locator('button', { hasText: new RegExp('^' + b + '$') }).click();
      // (since SPEC section 36 "x and y" and the figures that were hidden here are off the page)
      await inView(p, '[data-view="direction"]');
    },
  },
  {
    name: 'line-figures-middle', clip: '.views-group', wait: 2500,
    run: async (p, h) => {
      await strip(p, h); await empty(p); await chip(p, '1'); await half(p, '2.5');
      await p.locator('#fold-position input').nth(1).fill('0.5'); await p.locator('#fold-position input').nth(1).press('Enter');
      await inView(p, '.views-group');
    },
  },
  {
    name: 'measure-loop', clip: '#fold-measure', wait: 1500,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await click(p, 'role=radio[name="Round a loop"]'); await inView(p, '#fold-measure'); },
  },
  {
    name: 'loop-dash', clip: '.views-dash', wait: 2500,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(500); await click(p, '#fold-measure .measure-run'); await inView(p, '.views-dash'); },
  },
  {
    name: 'pull-25', clip: '#fold-pull', wait: 1800,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await inView(p, '#fold-pull'); await click(p, '#fold-pull .pull-chip >> text="2.5"'); },
  },
  {
    name: 'pull-3', clip: '#fold-pull', wait: 1800,
    run: async (p, h) => { await strip(p, h); await empty(p); await chip(p, '3'); await chip(p, '1'); await inView(p, '#fold-pull'); await click(p, '#fold-pull .pull-chip >> text="3"'); },
  },
  { name: 'drag-before', run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await setA(p, '350'); } },
  { name: 'drag-after', run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await setA(p, '350'); await dragDot(p, -40, -40); } },
  { name: 'keys-across', run: async (p, h) => { await strip(p, h); await setA(p, '355'); await p.locator('.stagebox').focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); } },
  ...['2.5', '3'].map((n) => ({
    name: `b-loop-${n}`, wait: 1500,
    run: async (p, h) => { await strip(p, h); await empty(p); if (n === '3') await chip(p, '3'); else await half(p, n); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(600); await click(p, '#fold-measure .measure-run'); },
  })),
  {
    name: 'b-loop-3d', clip: '.stagebox', wait: 1500,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(600); await click(p, '#fold-measure .measure-run'); await turnTo0(p); await p.mouse.move(4, 1070); },
  },
  {
    name: 'b-loop-dash', clip: '.views-dash', wait: 2500,
    run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); await click(p, 'role=radio[name="Round a loop"]'); await p.waitForTimeout(500); await click(p, '#fold-measure .measure-run'); await inView(p, '.views-dash'); },
  },
  ...[['light', 'b-multi'], ['dark', 'b-multi-dark']].map(([theme, name]) => ({
    name, theme, clip: fig, wait: 1500,
    run: async (p, h) => { await strip(p, h); await empty(p); for (const n of ['1', '2', '3']) await chip(p, n); for (const n of ['0.5', '1.5', '2.5']) await half(p, n); await paint(p, 'Multiplicity'); },
  })),
  {
    name: 'b-multi-figures', clip: '.views', wait: 2500,
    run: async (p, h) => {
      await strip(p, h); await empty(p); for (const n of ['1', '2', '3']) await chip(p, n); for (const n of ['0.5', '1.5', '2.5']) await half(p, n); await paint(p, 'Multiplicity');
      for (const b of ['Each input, and the sum', 'Corkscrew']) await p.locator('.views-strip').first().locator('button', { hasText: new RegExp('^' + b + '$') }).click();
      await inView(p, '.views');
    },
  },
  { name: 'dark', theme: 'dark', run: async (p, h) => { await strip(p, h); await empty(p); await half(p, '2.5'); } },
  { name: 'shape-strip-1920', clip: '.strip', run: strip },
  { name: 'shape-strip-1440', size: [1440, 900], clip: '.strip', run: strip },
];
