/* Standard common CSS (SPEC.md section 65.7). Reads every stylesheet the build puts in the page
   (scripts/build.mjs: FIRST, then every .css one folder down in src/, less the parts in NOT_MOUNTED)
   and fails on:
   - a font size that is not a token (`var(--fs-…)`), a weight other than 400, 500, 600;
   - a space (padding, margin, gap) that is not a token (`var(--sp-…)`); 0, 1px and -1px are allowed;
   - a control's height (a button, a field, a chip, a stepper) that is not `var(--ctl-h)`, the one
     height of everything he presses, unless GEOMETRY lists it with its reason;
   - a raw colour outside src/app/tokens.css;
   - `!important` outside IMPORTANT, which gives each one's reason;
   - a class defined in two sheets (a rule whose selector is that class alone, with its states, in
     each; a class laid out inside another, `.a .b`, is the inner part's place and not a second
     definition);
   - the format of 65.5 broken where a script can see it: a declaration on its selector's line, or
     two declarations on one line.
   While the work is in stages (65.9), PENDING names the sheets not yet brought to the standard. The
   list only shrinks: a sheet on it that has nothing left to fix fails, so that it is taken off. */

import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../', import.meta.url);
const BUILD = readFileSync(new URL('../../scripts/build.mjs', import.meta.url), 'utf8');

/** A list of strings written in scripts/build.mjs as `const NAME = [ … ];`. */
function buildList(name: string): string[] {
  const m = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(BUILD);
  if (!m) throw new Error(`scripts/build.mjs has no list ${name}`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

/** Sheets not yet brought to the standard (stage 2 of SPEC.md section 65.9). Only ever shrinks. */
const PENDING = [
  'app/styles.css',
  'app/mathsbox.css',
  'numbers/numbers.css',
  'inspect/inspect.css',
  'fn/fn.css',
  'views/dock.css',
  'shape3d/shape3d.css',
];

/** Heights of controls that are not the two control tokens, each with its reason. */
const GEOMETRY: { sheet: string; selector: string; prop: string; why: string }[] = [
  { sheet: 'learn/learn.css', selector: '.guide-tools .tbtn', prop: 'height', why: 'the guide bar is read from a metre away (SPEC 51): its buttons are 30 px, 38 px on the 3840 screen' },
];

/** Every `!important` allowed, each with its reason. */
const IMPORTANT: { sheet: string; selector: string; why: string }[] = [
  { sheet: 'learn/learn.css', selector: '[data-lit]', why: 'a light is put on any control by lights.ts and must win over that control\'s own outline and shadow, whatever its rules' },
  { sheet: 'learn/learn.css', selector: '[data-lit="out"]', why: 'the same light, its ring just outside the control' },
  { sheet: 'learn/learn.css', selector: '[data-lit="block"]', why: 'the same light, drawn inside a box or a figure' },
];

type Rule = { selector: string; decls: [string, string][]; important: string[] };

/** The rules of a sheet, at any depth of @media; the steps of @keyframes are left out. */
function rules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const walk = (body: string) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      for (; j < body.length && depth; j++) {
        if (body[j] === '{') depth++;
        else if (body[j] === '}') depth--;
      }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@keyframes')) { /* steps, not rules */ }
      else if (head.startsWith('@')) walk(inner);
      else {
        const decls: [string, string][] = [];
        const important: string[] = [];
        for (const d of inner.split(';')) {
          const k = d.indexOf(':');
          if (k < 0) continue;
          const prop = d.slice(0, k).trim().toLowerCase();
          let value = d.slice(k + 1).trim();
          if (/!important$/.test(value)) { important.push(prop); value = value.replace(/\s*!important$/, ''); }
          decls.push([prop, value]);
        }
        out.push({ selector: head.replace(/\s+/g, ' '), decls, important });
      }
      i = j;
    }
  };
  walk(text);
  return out;
}

/** The parts of a value, split on spaces that are not inside brackets. */
function parts(value: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const SPACE_PROP = /^(padding|margin)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(gap|row-gap|column-gap)$/;
const SPACE_OK = /^(0|1px|-1px|auto|inherit|var\(--sp-\d\))$/;
const LENGTH = /\d(px|em|rem|ch|vh|vw)\b/;
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\(|\b(white|black)\b/;
// the part of a selector a control's height belongs to: the last compound names a control
const CONTROL = /(^|[\s>+~])[^\s>+~]*(\b(button|input|select)\b|\.(tbtn|btn|chip|seg|stepper)(?![\w-])|-(btn|chip|in)(?![\w-]))[^\s>+~]*$/;

function problems(sheet: string, css: string): string[] {
  const out: string[] = [];
  const say = (sel: string, what: string) => out.push(`${sheet}  ${sel}  ${what}`);
  for (const r of rules(css)) {
    for (const [prop, value] of r.decls) {
      if (prop === 'font-size' && !/^(var\(--fs-[\w-]+\)|inherit)$/.test(value)) say(r.selector, `font-size: ${value}`);
      if (prop === 'font') {
        // weight size[/line-height] family: the size is what is left once the line height and the
        // family are taken off
        const size = value.replace(/\/\s*\S+/, '').replace(/var\(--font-[\w-]+\)/g, '');
        if (LENGTH.test(size)) say(r.selector, `font: ${value}`);
        if (/\b(700|800|900|bold)\b/.test(value)) say(r.selector, `weight in font: ${value}`);
      }
      if (prop === 'font-weight' && !/^(400|500|600|normal|inherit)$/.test(value)) say(r.selector, `font-weight: ${value}`);
      if (SPACE_PROP.test(prop)) {
        for (const p of parts(value)) {
          if (SPACE_OK.test(p)) continue;
          if (/^calc\(/.test(p) && !LENGTH.test(p.replace(/var\([^)]*\)/g, ''))) continue;
          say(r.selector, `${prop}: ${value}`);
          break;
        }
      }
      if ((prop === 'height' || prop === 'min-height') && r.selector.split(',').some((s) => !s.includes('::') && CONTROL.test(s.trim()))
        && !/^var\(--ctl-h\)$/.test(value) && !/^(auto|100%|0)$/.test(value)
        && !GEOMETRY.some((g) => g.sheet === sheet && g.selector === r.selector && g.prop === prop)) say(r.selector, `control ${prop}: ${value}`);
      if (sheet !== 'app/tokens.css' && COLOUR.test(value)) say(r.selector, `raw colour in ${prop}: ${value}`);
    }
    if (r.important.length && !IMPORTANT.some((x) => x.sheet === sheet && x.selector === r.selector)) say(r.selector, `!important on ${r.important.join(', ')}`);
  }
  // the format (65.5): a rule's declarations on lines of their own, one to a line
  const lines = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n');
  lines.forEach((line, i) => {
    if (/\{[^}]*\S[^}]*:/.test(line) && !/^\s*@/.test(line)) out.push(`${sheet}:${i + 1}  a declaration on the selector's line`);
    else if (/;\s*[^\s}]/.test(line)) out.push(`${sheet}:${i + 1}  two declarations on one line`);
  });
  return out;
}

/** The classes a sheet defines: rules whose selector is one class alone, with states or a pseudo-element. */
function defines(css: string): Set<string> {
  const out = new Set<string>();
  for (const r of rules(css)) {
    for (const s of r.selector.split(',')) {
      const m = /^\.([\w-]+)((\[[^\]]*\]|::?[\w-]+(\([^)]*\))?)*)$/.exec(s.trim());
      if (m) out.add(m[1]!);
    }
  }
  return out;
}

/** The sheets in the page, in the build's order. */
function sheets(): string[] {
  const first = buildList('FIRST');
  const off = buildList('NOT_MOUNTED');
  const rest: string[] = [];
  for (const d of readdirSync(SRC, { withFileTypes: true })) {
    if (!d.isDirectory() || off.includes(d.name)) continue;
    for (const f of readdirSync(new URL(d.name + '/', SRC)).sort()) {
      const name = `${d.name}/${f}`;
      if (f.endsWith('.css') && !first.includes(name)) rest.push(name);
    }
  }
  return [...first, ...rest.sort()];
}

const read = (sheet: string) => readFileSync(new URL(sheet, SRC), 'utf8');

describe('standard common CSS (SPEC.md section 65)', () => {
  const all = sheets();
  const done = all.filter((s) => !PENDING.includes(s));

  it('the build puts the tokens first, then the page\'s base, then the kit, then the parts', () => {
    expect(buildList('FIRST')).toEqual(['app/tokens.css', 'app/styles.css', 'ui/kit.css']);
  });

  it('every sheet waiting for stage 2 is in the page', () => {
    for (const s of PENDING) expect(all, s).toContain(s);
  });

  it('every sheet brought to the standard takes its sizes, spaces and colours from the tokens', () => {
    expect(done.flatMap((s) => problems(s, read(s)))).toEqual([]);
  });

  it('a sheet waiting for stage 2 still has something to fix (else take it off PENDING)', () => {
    for (const s of PENDING) expect(problems(s, read(s)).length, s).toBeGreaterThan(0);
  });

  it('no class is defined in two sheets', () => {
    const where = new Map<string, string>();
    const twice: string[] = [];
    for (const s of done) {
      for (const c of defines(read(s))) {
        const was = where.get(c);
        if (was) twice.push(`.${c} in ${was} and ${s}`);
        else where.set(c, s);
      }
    }
    expect(twice).toEqual([]);
  });

  it('the lists of exceptions name rules that are there', () => {
    for (const g of GEOMETRY) expect(rules(read(g.sheet)).some((r) => r.selector === g.selector), `${g.sheet} ${g.selector}`).toBe(true);
    for (const x of IMPORTANT) expect(rules(read(x.sheet)).some((r) => r.selector === x.selector && r.important.length > 0), `${x.sheet} ${x.selector}`).toBe(true);
  });
});
