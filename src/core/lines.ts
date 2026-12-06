/* The stored pairs along a line, worked out fast (SPEC.md section 23.2). Pure, no DOM.

   Every pattern on every shape is one factor that depends on the first coordinate times one that
   depends on the second (src/core/shapes.ts). On a line one coordinate is held, so its factor is a
   fixed pair per term, and the factor along the line is either a turn, cis(w × t), or a plain number
   (the fade of the disc, saddle and sphere going out from the centre or down from the pole). Turns at
   evenly spaced positions are worked out by multiplying by one fixed turn per step: no cos or sin per
   position, so 25 or 99 terms at 1,200 positions cost well under a millisecond.

   The pairs are the same numbers storedPair gives (tested against it on every shape, both lines). */

import type { Pair } from './pair';
import { SPREAD, isHalf, stripAcross, type Shape } from './shapes';
import { spreadOn, spreadNow, ringCentre } from './rings';
import { storedPair, type Term } from './sum';

export type LineAxis = 'u' | 'v';

const D = Math.PI / 180;

/** One term on one line: a fixed pair `c` (its amount times the held factor) times the factor along
 *  the line, which is cis(w × t) (kind 'turn') or g(t) (kind 'fade', a plain number). */
export interface LinePart { c: Pair; kind: 'turn' | 'fade'; w: number; g?: (t: number) => number }

const cisD = (d: number): Pair => ({ x: Math.cos(d * D), y: Math.sin(d * D) });
const mulP = (a: Pair, b: Pair): Pair => ({ x: a.x * b.x - a.y * b.y, y: a.x * b.y + a.y * b.x });
const scaleP = (a: Pair, k: number): Pair => ({ x: a.x * k, y: a.y * k });

/** sin T, exactly 0 at the poles (the sphere's own rule). */
const sinPole = (T: number) => (T % 180 === 0 ? 0 : Math.max(0, Math.sin(T * D)));

/**
 * The parts of a term on a line, or null when the shape is not one this module knows (then the
 * caller falls back to storedPair). Kept beside src/core/shapes.ts: the tests check every shape.
 */
export function linePart(shape: Shape, t: Term, axis: LineAxis, fixed: number): LinePart | null {
  // on a spread round the white dot (SPEC 58, 60) a row is not one factor along each coordinate: the plain way
  if (SPREAD.angle) return null;
  const { n, m, amount } = t;
  switch (shape.family) {
    case 'donut':
      return axis === 'u' ? { c: mulP(amount, cisD(m * fixed)), kind: 'turn', w: n } : { c: mulP(amount, cisD(n * fixed)), kind: 'turn', w: m };
    case 'tube':
      return axis === 'u' ? { c: mulP(amount, cisD(360 * m * fixed)), kind: 'turn', w: n } : { c: mulP(amount, cisD(n * fixed)), kind: 'turn', w: 360 * m };
    case 'sheet':
      return axis === 'u' ? { c: mulP(amount, cisD(360 * m * fixed)), kind: 'turn', w: 360 * n } : { c: mulP(amount, cisD(360 * n * fixed)), kind: 'turn', w: 360 * m };
    case 'disc': {
      const a = Math.abs(n);
      if (axis === 'u') return { c: scaleP(amount, Math.pow(fixed, a)), kind: 'turn', w: n };
      return { c: mulP(amount, cisD(n * fixed)), kind: 'fade', w: 0, g: (r) => Math.pow(r, a) };
    }
    case 'sphere': {
      const a = Math.abs(n);
      if (axis === 'u') return { c: scaleP(amount, Math.pow(sinPole(fixed), a)), kind: 'turn', w: n };
      return { c: mulP(amount, cisD(n * fixed)), kind: 'fade', w: 0, g: (T) => Math.pow(sinPole(T), a) };
    }
    case 'strip': {
      // a half number is times (2·s − 1) across the strip; every other number is the same across it
      const half = isHalf(n);
      if (axis === 'u') return { c: scaleP(amount, stripAcross(n, fixed)), kind: 'turn', w: n };
      if (!half) return { c: mulP(amount, cisD(n * fixed)), kind: 'turn', w: 0 };
      return { c: mulP(amount, cisD(n * fixed)), kind: 'fade', w: 0, g: (s) => 2 * s - 1 };
    }
  }
}

export interface LineValues {
  /** The positions along the line, and x and y of the stored pair at each. */
  t: Float64Array;
  x: Float64Array;
  y: Float64Array;
}

/**
 * The stored pair at count positions t_j = start + step × j along the line (the other coordinate
 * held at `fixed`), added up over `terms`.
 */
export function lineValues(shape: Shape, terms: Term[], axis: LineAxis, fixed: number, start: number, step: number, count: number): LineValues {
  const t = new Float64Array(count), x = new Float64Array(count), y = new Float64Array(count);
  for (let j = 0; j < count; j++) t[j] = start + step * j;
  addTerms(shape, terms, axis, fixed, t, x, y);
  return { t, x, y };
}

/** Add the stored pairs of `terms` at the positions `t` into x and y. */
export function addTerms(shape: Shape, terms: Term[], axis: LineAxis, fixed: number, t: Float64Array, x: Float64Array, y: Float64Array): void {
  const count = t.length;
  if (!count) return;
  const angle = SPREAD.angle;
  if (angle) {
    // on a spread round the white dot (SPEC 58, 60): g once at each position, then every row at that g
    for (let j = 0; j < count; j++) {
      const d = axis === 'u' ? angle(shape, t[j]!, fixed) : angle(shape, fixed, t[j]!);
      for (const term of terms) {
        const a = term.amount;
        if (a.x === 0 && a.y === 0) continue;
        const c = Math.cos(term.n * d * D), s = Math.sin(term.n * d * D);
        x[j] = x[j]! + a.x * c - a.y * s; y[j] = y[j]! + a.x * s + a.y * c;
      }
    }
    return;
  }
  const start = t[0]!, step = count > 1 ? t[1]! - start : 0;
  // turns with the same speed share one walk; fades with the same power share one g
  const turns = new Map<number, Pair>();
  const fades: { c: Pair; g: (t: number) => number; key: number }[] = [];
  for (const term of terms) {
    if (term.amount.x === 0 && term.amount.y === 0) continue;
    const p = linePart(shape, term, axis, fixed);
    if (!p) {
      // a shape this module does not know: the plain way
      for (let j = 0; j < count; j++) {
        const q = axis === 'u' ? storedPair(shape, [term], t[j]!, fixed) : storedPair(shape, [term], fixed, t[j]!);
        x[j] = x[j]! + q.x; y[j] = y[j]! + q.y;
      }
      continue;
    }
    if (p.kind === 'turn') {
      const old = turns.get(p.w);
      turns.set(p.w, old ? { x: old.x + p.c.x, y: old.y + p.c.y } : p.c);
    } else {
      const key = Math.abs(term.n);
      const f = fades.find((q) => q.key === key);
      if (f) f.c = { x: f.c.x + p.c.x, y: f.c.y + p.c.y };
      else fades.push({ c: p.c, g: p.g!, key });
    }
  }
  for (const [w, c] of turns) {
    if (c.x === 0 && c.y === 0) continue;
    if (w === 0) {
      for (let j = 0; j < count; j++) { x[j] = x[j]! + c.x; y[j] = y[j]! + c.y; }
      continue;
    }
    // z_j = c × cis(w t_j), stepped by cis(w × step); started again exactly every 64 positions so
    // rounding never builds up
    const sr = Math.cos(w * step * D), si = Math.sin(w * step * D);
    let zr = 0, zi = 0;
    for (let j = 0; j < count; j++) {
      if ((j & 63) === 0) {
        const a = w * t[j]! * D, cr = Math.cos(a), ci = Math.sin(a);
        zr = c.x * cr - c.y * ci; zi = c.x * ci + c.y * cr;
      }
      x[j] = x[j]! + zr; y[j] = y[j]! + zi;
      const nr = zr * sr - zi * si;
      zi = zr * si + zi * sr;
      zr = nr;
    }
  }
  for (const f of fades) {
    if (f.c.x === 0 && f.c.y === 0) continue;
    for (let j = 0; j < count; j++) { const g = f.g(t[j]!); x[j] = x[j]! + f.c.x * g; y[j] = y[j]! + f.c.y * g; }
  }
}

/** The stored pair at one position on the line, from the same parts (for narrowing down a pit). */
export function pairAt(shape: Shape, terms: Term[], axis: LineAxis, fixed: number, t: number): Pair {
  return axis === 'u' ? storedPair(shape, terms, t, fixed) : storedPair(shape, terms, fixed, t);
}

/**
 * A key for what the line holds: the parts of every term, which change with the held coordinate only
 * where a term's held factor does. Two lines with the same key store the same pairs everywhere, so a
 * figure along the hole does nothing new when the dot moves round a tube whose patterns all have
 * second number 0.
 */
export function lineKey(shape: Shape, terms: Term[], axis: LineAxis, fixed: number): string {
  let s = `${shape.id}|${axis}`;
  for (const term of terms) {
    if (term.amount.x === 0 && term.amount.y === 0) continue;
    const p = linePart(shape, term, axis, fixed);
    if (!p) return `${s}|plain|${fixed}|${spreadOn() ? `${spreadNow()}${ringCentre().u},${ringCentre().v}|` : ''}${terms.map((q) => `${q.n},${q.m},${q.amount.x},${q.amount.y}`).join(';')}`;
    s += `|${p.kind}${p.kind === 'turn' ? p.w : Math.abs(term.n)}:${p.c.x},${p.c.y}`;
  }
  return s;
}

/* ---------- a small shared cache: every figure along the same line gets the same arrays ---------- */

export interface LineSamples extends LineValues {
  key: string;
  count: number;
  inclusive: boolean;
  /** One term's own pairs at the same positions (worked out when first asked, then kept). */
  term(t: Term): { x: Float64Array; y: Float64Array };
}

const CACHE_MAX = 12;
const cache: LineSamples[] = [];

/**
 * The stored pair at `count` positions along the line: from the start to the end, both included
 * (`inclusive`, for drawing), or evenly spaced from the start with the end left out (for a loop).
 * The same object comes back while the line holds the same pairs (see lineKey), so a figure can key
 * its own work on it.
 */
export function lineSamples(shape: Shape, terms: Term[], axis: LineAxis, fixed: number, count: number, inclusive = true): LineSamples {
  const key = `${lineKey(shape, terms, axis, fixed)}#${count}${inclusive ? 'i' : 'e'}`;
  for (let i = 0; i < cache.length; i++) {
    const hit = cache[i]!;
    if (hit.key === key) {
      if (i) { cache.splice(i, 1); cache.unshift(hit); }
      return hit;
    }
  }
  const c = axis === 'u' ? shape.u : shape.v;
  const span = c.max - c.min;
  const step = count <= 1 ? 0 : inclusive ? span / (count - 1) : span / count;
  const v = lineValues(shape, terms, axis, fixed, c.min, step, Math.max(0, count));
  if (inclusive && count > 1) v.t[count - 1] = c.max;
  const perTerm = new Map<Term, { x: Float64Array; y: Float64Array }>();
  const out: LineSamples = {
    ...v, key, count, inclusive,
    term(tm: Term) {
      let r = perTerm.get(tm);
      if (!r) {
        const x = new Float64Array(count), y = new Float64Array(count);
        addTerms(shape, [tm], axis, fixed, v.t, x, y);
        r = { x, y };
        perTerm.set(tm, r);
      }
      return r;
    },
  };
  cache.unshift(out);
  if (cache.length > CACHE_MAX) cache.length = CACHE_MAX;
  return out;
}
