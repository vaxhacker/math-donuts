#!/usr/bin/env node
/* Relief on the Möbius strip is one closed surface with no tear (SPEC.md section 32). Reads the mesh the
   page built (the canvas's meshForChecks) and prints, for each relief and list:

     join   the largest distance between corners that are the same position on the same face of the
            band: the first face's 360° column against the second face's 0° column on the mirrored row
            ((360°, s) is (0°, 1 − s)), and the other way round; and each rim corner against the face
            corner it stands on. 0 means no gap.
     normal the largest difference between the normals of those corners (0: no shading line)
     wrong  corners whose normal points into the band instead of out of it (should be 0)
     thick  the largest thickness of the band (both faces apart), to show the relief is there

   node scripts/band-check.mjs [--file dist/donut-sim.html]   (npm run build first) */

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('/home/shane/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const FILE = resolve(ROOT, opt('file', 'dist/donut-sim.html'));

const radio = (group, name) => `role=radiogroup[name="${group}"] >> role=radio[name="${name}"]`;
const click = (page, sel) => page.locator(sel).first().click();
const LISTS = {
  '3': async (p) => { await click(p, '.chip >> text="3"'); },
  '2.5': async (p) => { await click(p, '.chip-odd'); },
  '1 and 2.5': async (p) => { await click(p, '.chip >> text="1"'); await click(p, '.chip-odd'); },
  '1, 2, 3': async (p) => { for (const n of ['1', '2', '3']) await click(p, `.chip >> text="${n}"`); },
  '(1 + z)² (a pit)': async (p) => { await click(p, 'button[aria-label^="Presets"]'); await p.getByRole('button', { name: /^\(1 \+ z\)²/ }).click(); },
};

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(pathToFileURL(FILE).href, { waitUntil: 'load' });
await page.waitForSelector('.stagebox canvas', { timeout: 15000 });
await page.waitForTimeout(800);
await click(page, 'role=radio[name="Möbius strip"]');
await page.waitForTimeout(500);

/** The four numbers above, worked out in the page from the mesh as built. */
const measure = () => page.evaluate(() => {
  const m = document.querySelector('.stagebox canvas').meshForChecks();
  if (!m || !m.band) return { band: false };
  const { NU, NV, count, pos, nrm, base } = m, W = NU + 1;
  const d3 = (A, a, B, b) => Math.hypot(A[a * 3] - B[b * 3], A[a * 3 + 1] - B[b * 3 + 1], A[a * 3 + 2] - B[b * 3 + 2]);
  let join = 0, normal = 0, wrong = 0, thick = 0;
  for (let j = 0; j <= NV; j++) {
    const aEnd = j * W + NU, bStart = count + (NV - j) * W; // first face at 360°, second face at 0° mirrored
    const bEnd = count + j * W + NU, aStart = (NV - j) * W; // second face at 360°, first face at 0° mirrored
    join = Math.max(join, d3(pos, aEnd, pos, bStart), d3(pos, bEnd, pos, aStart));
    normal = Math.max(normal, d3(nrm, aEnd, nrm, bStart), d3(nrm, bEnd, nrm, aStart));
  }
  const R = 2 * count;
  for (let e = 0; e < 2; e++) {
    for (let i = 0; i <= NU; i++) {
      const k = (e ? NV : 0) * W + i, r = R + (e * W + i) * 2;
      join = Math.max(join, d3(pos, r, pos, k), d3(pos, r + 1, pos, count + k));
    }
  }
  for (let k = 0; k < count; k++) {
    thick = Math.max(thick, d3(pos, k, pos, count + k));
    for (const f of [0, 1]) {
      const q = (f * count + k) * 3, b = k * 3;
      const ox = pos[q] - base[b], oy = pos[q + 1] - base[b + 1], oz = pos[q + 2] - base[b + 2];
      const ol = Math.hypot(ox, oy, oz);
      if (ol > 1e-4 && (ox * nrm[q] + oy * nrm[q + 1] + oz * nrm[q + 2]) / ol < 0.2) wrong++;
    }
  }
  return { band: true, mesh: `${NU}x${NV}`, join, normal, wrong, thick };
});

const fmt = (x) => (x === 0 ? '0' : x.toExponential(2));
console.log('relief\tsize\tlist\tmesh\tjoin\tnormal\twrong\tthick');
for (const rel of ['x', 'y', 'Length']) {
  for (const [name, fill] of Object.entries(LISTS)) {
    await click(page, '.tray-allout');
    await fill(page);
    await click(page, radio('Relief', rel));
    for (const size of [1, 2, 3]) {
      // set the size by pressing − / + from where it is
      for (let k = 0; k < 4; k++) {
        const now = Number((await page.locator('role=group[name="Relief size"]').first().innerText()).match(/size (\d)/)[1]);
        if (now === size) break;
        await click(page, `role=button[name="Relief size: ${now < size ? 'more' : 'less'}"]`);
      }
      await page.waitForTimeout(700); // the list eases in
      const r = await measure();
      console.log(r.band ? `${rel}\t${size}\t${name}\t${r.mesh}\t${fmt(r.join)}\t${fmt(r.normal)}\t${r.wrong}\t${r.thick.toFixed(3)}` : `${rel}\t${size}\t${name}\tNOT A BAND`);
    }
    await click(page, radio('Relief', 'None'));
  }
}
await browser.close();
if (problems.length) { console.log([...new Set(problems)].join('\n')); process.exit(1); }
