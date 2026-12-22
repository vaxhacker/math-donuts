/* The profile of a list on a spread round the pin, small enough to hand to the graphics card on every
   step of a run (SPEC 77). Pure: no three.js.

   On a spread every row depends on one number at each place, g (core/rings.ts), so the stored pair is
   one curve F(g) = Σ amount × cis(n × g). The curve is kept at a few points for each time the fastest
   number goes round, each with its slope, and read between them along a cubic (Hermite) curve. With
   PROFILE_PER_TURN points a turn that is within 0.0001 of the sum for each unit of amount (tested),
   from about 1,000 points where straight lines (grid.ts ringTable) need 30,000.

   The card reads it for every corner of the mesh (card.ts, the same curve in GLSL); `profileAt` reads
   it here for the few corners the page itself needs (the dots, the pointer), so the two agree. */

import type { Term } from './sum';
import { SPREAD, type Shape } from './shapes';
import { spreadNow, ringCentre } from './rings';
import { lineSamples, type LineAxis } from './lines';

export const PROFILE_PER_TURN = 16;
/** A row of the picture the card reads the curve from, in points. */
export const PROFILE_WIDE = 1024;

export interface Profile {
  /** [x, y, slope of x, slope of y] at each point; the slopes are for one step along. As long as whole
   *  rows of PROFILE_WIDE points need. */
  data: Float32Array;
  /** Points in use, g at the first, and points for each degree of g. */
  len: number; lo: number; inv: number;
  maxAbsX: number; maxAbsY: number; maxLen: number;
}
export const makeProfile = (): Profile => ({ data: new Float32Array(0), len: 0, lo: 0, inv: 1, maxAbsX: 0, maxAbsY: 0, maxLen: 0 });

const R = Math.PI / 180;

/** How many points the curve needs from lo to hi. */
export function profileLength(terms: readonly Pick<Term, 'n' | 'amount'>[], lo: number, hi: number): number {
  let most = 0;
  for (const t of terms) if (t.amount.x !== 0 || t.amount.y !== 0) most = Math.max(most, Math.abs(t.n));
  return Math.max(2, Math.ceil(((hi - lo) * most * PROFILE_PER_TURN) / 360) + 1);
}

/** Fill `p` with the curve of `terms` from g = lo to hi, and the largest x, y and length on it. */
export function fillProfile(p: Profile, terms: readonly Pick<Term, 'n' | 'amount'>[], lo: number, hi: number): Profile {
  const len = profileLength(terms, lo, hi);
  const size = Math.ceil(len / PROFILE_WIDE) * PROFILE_WIDE * 4;
  if (p.data.length !== size) p.data = new Float32Array(size);
  const D = p.data;
  D.fill(0);
  const step = Math.max(1e-9, hi - lo) / (len - 1);
  for (const t of terms) {
    const ax = t.amount.x, ay = t.amount.y;
    if (ax === 0 && ay === 0) continue;
    const w = t.n * step * R;
    const cx = Math.cos(w), cy = Math.sin(w);
    let zx = 0, zy = 0;
    for (let k = 0, o = 0; k < len; k++, o += 4) {
      if ((k & 63) === 0) {
        // worked out afresh every 64 points, so no error builds up
        const at = t.n * (lo + k * step) * R, c = Math.cos(at), s = Math.sin(at);
        zx = ax * c - ay * s; zy = ax * s + ay * c;
      }
      D[o] = D[o]! + zx; D[o + 1] = D[o + 1]! + zy;
      D[o + 2] = D[o + 2]! - w * zy; D[o + 3] = D[o + 3]! + w * zx;
      const nx = zx * cx - zy * cy;
      zy = zx * cy + zy * cx; zx = nx;
    }
  }
  p.len = len; p.lo = lo; p.inv = 1 / step;
  // the largest values: at the points and three places between each two
  let mx = 0, my = 0, ml = 0;
  const see = (x: number, y: number) => {
    const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, l = x * x + y * y;
    if (ax > mx) mx = ax;
    if (ay > my) my = ay;
    if (l > ml) ml = l;
  };
  for (let k = 0, o = 0; k < len; k++, o += 4) {
    see(D[o]!, D[o + 1]!);
    if (k === len - 1) break;
    for (let q = 0; q < 3; q++) {
      const h = BETWEEN[q]!;
      see(h[0]! * D[o]! + h[1]! * D[o + 2]! + h[2]! * D[o + 4]! + h[3]! * D[o + 6]!,
        h[0]! * D[o + 1]! + h[1]! * D[o + 3]! + h[2]! * D[o + 5]! + h[3]! * D[o + 7]!);
    }
  }
  p.maxAbsX = mx; p.maxAbsY = my; p.maxLen = Math.sqrt(ml);
  return p;
}

/** The cubic's four weights at a share w between two points: value, slope, next value, next slope. */
const weights = (w: number): [number, number, number, number] => {
  const w2 = w * w, w3 = w2 * w;
  return [2 * w3 - 3 * w2 + 1, w3 - 2 * w2 + w, 3 * w2 - 2 * w3, w3 - w2];
};
const BETWEEN = [0.25, 0.5, 0.75].map(weights);

/** F(g), into out[0] and out[1]. */
export function profileAt(p: Profile, g: number, out: Float64Array | number[]): void {
  const f = Math.max(0, Math.min(p.len - 1, (g - p.lo) * p.inv));
  const i = Math.min(p.len - 2, Math.floor(f)), w = f - i, o = i * 4, D = p.data;
  const w2 = w * w, w3 = w2 * w;
  const a = 2 * w3 - 3 * w2 + 1, b = w3 - 2 * w2 + w, c = 1 - a, d = w3 - w2;
  out[0] = a * D[o]! + b * D[o + 2]! + c * D[o + 4]! + d * D[o + 6]!;
  out[1] = a * D[o + 1]! + b * D[o + 3]! + c * D[o + 5]! + d * D[o + 7]!;
}

/* ---- a line of pairs for a run's beat ---- */

const LINE_FROM = 8;
const line = { shape: null as Shape | null, axis: 'u' as LineAxis, fixed: NaN, count: 0, spread: '', cu: NaN, cv: NaN, g: new Float64Array(0), lo: 0, hi: 0, curve: makeProfile() };

/** The pairs along a line for a figure that is moved on every frame of a run: read off the curve on a
 *  spread with a list of LINE_FROM rows or more (29 rows at 1,200 places took 6 ms added up, over a
 *  third of a frame), else the sums the figures share (lines.ts). For drawing only: within 0.0001 for
 *  each unit of amount. */
export function lineForRun(shape: Shape, terms: Term[], axis: LineAxis, fixed: number, count: number): { x: ArrayLike<number>; y: ArrayLike<number> } {
  const angle = SPREAD.angle;
  if (!angle || terms.length < LINE_FROM || count < 2) return lineSamples(shape, terms, axis, fixed, count);
  const c = ringCentre(), L = line, spread = spreadNow();
  if (L.shape !== shape || L.axis !== axis || L.fixed !== fixed || L.count !== count || L.spread !== spread || L.cu !== c.u || L.cv !== c.v) {
    const co = axis === 'u' ? shape.u : shape.v, g = new Float64Array(count);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < count; j++) {
      const t = co.min + ((co.max - co.min) * j) / (count - 1);
      const a = (g[j] = axis === 'u' ? angle(shape, t, fixed) : angle(shape, fixed, t));
      if (a < lo) lo = a;
      if (a > hi) hi = a;
    }
    Object.assign(L, { shape, axis, fixed, count, spread, cu: c.u, cv: c.v, g, lo, hi });
  }
  const P = fillProfile(L.curve, terms, L.lo, L.hi), x = new Float64Array(count), y = new Float64Array(count), out = [0, 0];
  for (let j = 0; j < count; j++) { profileAt(P, L.g[j]!, out); x[j] = out[0]!; y[j] = out[1]!; }
  return { x, y };
}
