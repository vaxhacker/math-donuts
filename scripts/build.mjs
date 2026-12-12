#!/usr/bin/env node
/* Build the Donut Simulator into ONE self-contained file, dist/donut-sim.html, then copy it to
   ../share/donut-sim.html. Everything is inline: the bundle (React, three, the app), the CSS and the
   fonts (as data URIs). No outside requests.

   node scripts/build.mjs          production build
   node scripts/build.mjs --dev    rebuild on change and serve dist/ on http://localhost:5173/ */

import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEV = process.argv.includes('--dev');
// --perf: the production build, but not minified, as dist/donut-sim.perf.html, so that a CPU profile
// (scripts/perf.mjs --profile) shows real function names. Never released.
const PERF = process.argv.includes('--perf');
const DIST = join(ROOT, 'dist');
const OUT = join(DIST, PERF ? 'donut-sim.perf.html' : 'donut-sim.html');
const SHARE = resolve(ROOT, '..', 'share', 'donut-sim.html');

// Font families and the weights the CSS uses (latin subset only).
const FONTS = [
  { pkg: 'ibm-plex-sans', family: 'IBM Plex Sans', weights: [400, 500, 600, 700] },
  { pkg: 'ibm-plex-mono', family: 'IBM Plex Mono', weights: [400, 500, 600] },
];

function fontFaces() {
  const out = [];
  for (const f of FONTS) {
    for (const w of f.weights) {
      const file = join(ROOT, 'node_modules', '@fontsource', f.pkg, 'files', `${f.pkg}-latin-${w}-normal.woff2`);
      const b64 = readFileSync(file).toString('base64');
      out.push(
        `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${w};font-display:swap;` +
          `src:url(data:font/woff2;base64,${b64}) format("woff2");` +
          'unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD}',
      );
    }
  }
  return out.join('\n');
}

// The stylesheets that go first, in this order (SPEC.md section 65): the tokens (the only place a raw
// size, space or colour is written), the page's base and layout, then the kit (the shared controls,
// styled once), so that a kit rule wins over the base and every part's sheet wins over the kit.
// src/app/css.test.ts reads this list and NOT_MOUNTED from this file.
const FIRST = ['app/tokens.css', 'app/styles.css', 'ui/kit.css'];


const NOT_MOUNTED = [];

async function css() {
  // FIRST, then every other .css file one folder down in src/, in name order, so each part of the page
  // keeps its styles in its own folder.
  const first = FIRST.map((f) => join(ROOT, 'src', f));
  const rest = [];
  for (const dir of readdirSync(join(ROOT, 'src'), { withFileTypes: true })) {
    if (!dir.isDirectory() || NOT_MOUNTED.includes(dir.name)) continue;
    for (const f of readdirSync(join(ROOT, 'src', dir.name)).sort()) {
      const full = join(ROOT, 'src', dir.name, f);
      if (f.endsWith('.css') && !first.includes(full)) rest.push(full);
    }
  }
  const src = [...first, ...rest.sort()].map((f) => readFileSync(f, 'utf8')).join('\n');
  const r = await esbuild.transform(src, { loader: 'css', minify: !DEV });
  return fontFaces() + '\n' + r.code;
}

function page(js, style) {
  // A "</script" or "<!--" inside the bundle would end or confuse the inline script element.
  const safe = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Donut Simulator</title>',
    '<meta name="description" content="A big 3D shape you drop whole numbers into, with tools to read what each position stores.">',
    `<style>\n${style}\n</style>`,
    '</head>',
    '<body>',
    '<div id="app"></div>',
    `<script>\n${safe}\n</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

const options = {
  entryPoints: [join(ROOT, 'src', 'main.tsx')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  jsx: 'automatic',
  minify: !DEV && !PERF,
  write: false,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': DEV ? '"development"' : '"production"' },
  logLevel: 'warning',
};

async function emit(result) {
  const file = result.outputFiles?.[0];
  if (!file) return;
  mkdirSync(DIST, { recursive: true });
  writeFileSync(OUT, page(file.text, await css()));
}

if (!DEV) {
  const result = await esbuild.build(options);
  await emit(result);
  // Only `npm run release` (the --share flag) replaces the copy the owner's Funnel serves.
  if (process.argv.includes('--share') && !PERF && existsSync(dirname(SHARE))) copyFileSync(OUT, SHARE);
  const size = readFileSync(OUT).length;
  console.log(`wrote ${OUT} (${size} bytes)` + (process.argv.includes('--share') && existsSync(SHARE) ? `\ncopied to ${SHARE}` : '\n(not copied to ../share: use npm run release for that)'));
} else {
  let last = null;
  const ctx = await esbuild.context({
    ...options,
    plugins: [{
      name: 'emit',
      setup(b) {
        b.onEnd(async (r) => {
          if (r.errors.length) return;
          last = r;
          await emit(r);
          console.log(`rebuilt ${new Date().toLocaleTimeString()}`);
        });
      },
    }],
  });
  await ctx.watch();
  watch(join(ROOT, 'src'), { recursive: true }, (_, f) => { if (last && String(f).endsWith('.css')) emit(last).then(() => console.log('restyled')); });
  createServer((req, res) => {
    // (the page is read first: the answer's head is written once, 200 with the page or 503 without it)
    let page;
    try { page = readFileSync(OUT); } catch { page = null; }
    if (page) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(page);
    } else {
      res.writeHead(503);
      res.end('building');
    }
  }).listen(5173, () => console.log('dev: http://localhost:5173/ (reload the page after a rebuild)'));
}
