/* Pure maths behind the Views section: sampling the stored pairs along one coordinate, reading the
   amounts back, unwrapping a direction so it climbs instead of jumping at 360°, finding pits, and
   histograms over the whole surface. No DOM. Angles are in degrees. */

import { cis, lengthOf, directionOf, mul, ZERO, add, scale, type Pair } from './pair';
import { fades as fadesOn, type Coord, type Shape } from './shapes';
import { storedPair, isWhole, type Term } from './sum';
import { POSITIONS_PER_CYCLE } from './limits';
import { spreadNow, spreadWalk } from './rings';
import { linePart, lineSamples, lineValues, type LineSamples } from './lines';
import { amountsFromSamples, nextPow2 } from './fft';

export type Axis = 'u' | 'v';

export interface Sample { t: number; pair: Pair }

/* ---------- how many positions a figure needs (SPEC.md section 23.2) ---------- */

/** The most positions any line takes: enough for a pattern going round 400 times. */
export const POSITIONS_CEILING = POSITIONS_PER_CYCLE * 400 + 1;

/**
 * How many times the fastest pattern in the list goes round going once along the line (the first
 * coordinate, or the second): pattern 97 round the hole goes round 97 times. A line where the
 * patterns only fade (out from the centre of the disc, down from the sphere's pole) counts 0.
 */
export function cyclesAlong(shape: Shape, terms: Term[], axis: Axis): number {
  const c = axis === 'u' ? shape.u : shape.v;
  let most = 0;
  // on a spread round the white dot (SPEC 58, 60): about n × (the most g changes along the line ÷ 360°)
  const spread = spreadNow();
  const walk = spread !== 'stripes' ? spreadWalk(spread, shape)[axis] / 360 : 0;
  for (const t of terms) {
    if (lengthOf(t.amount) <= 1e-12) continue;
    if (walk) { most = Math.max(most, Math.abs(t.n) * walk); continue; }
    const p = linePart(shape, t, axis, c.min);
    const cyc = p ? (p.kind === 'turn' ? (Math.abs(p.w) * (c.max - c.min)) / 360 : 0) : Math.max(Math.abs(t.n), Math.abs(t.m));
    if (cyc > most) most = cyc;
  }
  return most;
}

/**
 * Positions a line along a coordinate needs for this list: at least POSITIONS_PER_CYCLE for each time
 * the fastest pattern goes round along it, never fewer than `least` (what the figure took before),
 * at most POSITIONS_CEILING. `inclusive`: both ends counted (a drawn curve), so one more.
 */
export function positionsFor(shape: Shape, terms: Term[], axis: Axis, least: number, inclusive = true): number {
  const cyc = cyclesAlong(shape, terms, axis);
  const need = Math.ceil(POSITIONS_PER_CYCLE * cyc) + (inclusive ? 1 : 0);
  return Math.min(Math.max(least, POSITIONS_CEILING), Math.max(least, need));
}

/** Do the figures' lines hold every pattern in the list truthfully (none faster than the ceiling)? */
export function lineHoldsAll(shape: Shape, terms: Term[], axis: Axis): boolean {
  return POSITIONS_PER_CYCLE * cyclesAlong(shape, terms, axis) + 1 <= POSITIONS_CEILING;
}

/**
 * Cells for a figure made from the whole surface: along each coordinate at least POSITIONS_PER_CYCLE
 * for each time the fastest pattern goes round along it, never fewer than `least`, at most
 * POSITIONS_CEILING along one coordinate.
 */
export function surfaceCounts(shape: Shape, terms: Term[], least: { nu: number; nv: number }): { nu: number; nv: number } {
  // Past `least`, a prime count: no whole number up to the count then goes round a whole number of
  // times per cell, so the cells never all land on the same few values of a fast pattern (12 cells a
  // cycle exactly would see pattern 97 at only 12 directions).
  const fit = (n: number, l: number) => (n <= l ? n : nextPrime(n));
  return {
    nu: fit(positionsFor(shape, terms, 'u', least.nu, false), least.nu),
    nv: fit(positionsFor(shape, terms, 'v', least.nv, false), least.nv),
  };
}

function nextPrime(n: number): number {
  for (let p = Math.max(2, Math.ceil(n)); ; p++) {
    let ok = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) { ok = false; break; }
    if (ok) return p;
  }
}

/** Keep a coordinate value inside its range: wrap round where it wraps, clamp where it does not. */
export function fitCoord(c: Coord, t: number): number {
  const span = c.max - c.min;
  if (c.wraps) {
    let r = (t - c.min) % span;
    if (r < 0) r += span;
    return c.min + r;
  }
  return Math.min(c.max, Math.max(c.min, t));
}

/**
 * Positions along one coordinate, the other held at `fixed`.
 * `inclusive`: count positions from min to max, both ends included (for drawing a curve).
 * Otherwise count evenly spaced positions starting at min, the end left out (for sampling a loop).
 */
export function positionsAlong(c: Coord, count: number, inclusive: boolean): number[] {
  const span = c.max - c.min;
  const out: number[] = [];
  if (count <= 0) return out;
  if (inclusive) {
    if (count === 1) return [c.min];
    for (let i = 0; i < count; i++) out.push(c.min + (span * i) / (count - 1));
  } else {
    for (let i = 0; i < count; i++) out.push(c.min + (span * i) / count);
  }
  return out;
}

export function sampleAlong(
  shape: Shape, terms: Term[], axis: Axis, fixed: number, count: number, inclusive = true,
): Sample[] {
  const c = axis === 'u' ? shape.u : shape.v;
  const ts = positionsAlong(c, count, inclusive);
  const L = lineSamples(shape, terms, axis, fixed, count, inclusive);
  return ts.map((t, i) => ({ t, pair: { x: L.x[i]!, y: L.y[i]! } }));
}

/** The shared samples along a line (src/core/lines.ts), the same object while the line holds the same
 *  pairs: a figure keys its curves on it, so nothing is redone when only an unrelated value changes. */
export function lineAlong(shape: Shape, terms: Term[], axis: Axis, fixed: number, count: number, inclusive = true): LineSamples {
  return lineSamples(shape, terms, axis, fixed, count, inclusive);
}

/**
 * The angle used to read amounts back along the first coordinate: the coordinate itself where it is
 * an angle, otherwise one trip across counted as 360° (the flat sheet: pattern n there is cis(360 n x)).
 */
export function loopAngle(c: Coord, t: number): number {
  if (c.unit === '°') return t;
  return (360 * (t - c.min)) / (c.max - c.min);
}

export interface ReadBack { k: number; pair: Pair; length: number }

/** The coordinate a line runs along, and the stored pair at t on that line with the other held at `fixed`. */
export function lineOf(shape: Shape, axis: Axis): Coord {
  return axis === 'u' ? shape.u : shape.v;
}
export function pairOnLine(shape: Shape, terms: Term[], axis: Axis, t: number, fixed: number): Pair {
  return axis === 'u' ? storedPair(shape, terms, t, fixed) : storedPair(shape, terms, fixed, t);
}

/**
 * The pair averaged along a line, once for each whole number k: every stored pair on the line (the
 * first coordinate by default, the other held at `fixed`) turned back by k × (its angle), then
 * averaged. Midpoint samples, so the result is exact for whole numbers whose difference is less than
 * `count`. It measures this one line: it equals the amount put in only where nothing else changes
 * the pattern along it (see `readBackReasons`).
 */
/** How many positions the read-back averages over: a power of two, at least `count` and at least
 *  4 × (the widest of the bars and of the patterns on the line) + 4 (shown in "The maths used"). */
export function readBackCount(shape: Shape, terms: Term[], kMin = -8, kMax = 8, count = 720, axis: Axis = 'u'): number {
  const widest = Math.max(Math.abs(kMin), Math.abs(kMax), Math.ceil(cyclesAlong(shape, terms, axis)));
  return nextPow2(Math.max(count, 4 * widest + 4));
}

export function readBack(shape: Shape, terms: Term[], fixed: number, kMin = -8, kMax = 8, count = 720, axis: Axis = 'u'): ReadBack[] {
  // All the bars from ONE pass: the midpoint samples (a power of two of them, at least `count` and
  // enough for every whole number in the list and every bar), then one fast transform.
  const c = lineOf(shape, axis);
  const span = c.max - c.min;
  const N = readBackCount(shape, terms, kMin, kMax, count, axis);
  const step = span / N;
  const L = lineValues(shape, terms, axis, fixed, c.min + step / 2, step, N);
  const a0 = loopAngle(c, c.min + step / 2), da = loopAngle(c, c.min + step) - loopAngle(c, c.min);
  const bins = amountsFromSamples(L.x, L.y, a0, da, kMin, kMax);
  const out: ReadBack[] = [];
  for (let k = kMin; k <= kMax; k++) {
    const pair = { x: bins.x[k - kMin]!, y: bins.y[k - kMin]! };
    out.push({ k, pair, length: lengthOf(pair) });
  }
  return out;
}

/** The read-back one bar at a time, one pass over the positions per bar (the reference the fast one
 *  is tested against). */
export function readBackPlain(shape: Shape, terms: Term[], fixed: number, kMin = -8, kMax = 8, count = 720, axis: Axis = 'u'): ReadBack[] {
  const c = lineOf(shape, axis);
  const span = c.max - c.min;
  const pairs: Pair[] = [];
  const angles: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = c.min + (span * (i + 0.5)) / count;
    pairs.push(pairOnLine(shape, terms, axis, t, fixed));
    angles.push(loopAngle(c, t));
  }
  const out: ReadBack[] = [];
  for (let k = kMin; k <= kMax; k++) {
    let s: Pair = ZERO;
    for (let i = 0; i < count; i++) s = add(s, mul(pairs[i]!, cis(-k * angles[i]!)));
    const pair = scale(s, 1 / count);
    out.push({ k, pair, length: lengthOf(pair) });
  }
  return out;
}

/** What was put in for whole number k: the amounts of the terms whose first number (or second, `by` 'm') is k, added. */
export function putIn(terms: Term[], k: number, by: 'n' | 'm' = 'n'): Pair {
  let s: Pair = ZERO;
  for (const t of terms) if ((by === 'n' ? t.n : t.m) === k) s = add(s, t.amount);
  return s;
}

/**
 * Why the read-back on a line differs from what was put in, as plain reasons:
 * - 'fade': the pattern fades towards the centre or a pole (disc family and sphere, along the angle);
 * - 'cancel': two or more terms share this whole number but differ in the other number, so on this
 *   line their pairs turn by different amounts and can cancel or add;
 * - 'other': the line runs along a coordinate whose patterns are not waves round a circle.
 * Returns the reasons that apply to whole number k, given which number the line reads.
 */
export function readBackReasons(shape: Shape, terms: Term[], k: number, axis: Axis): ('fade' | 'cancel' | 'other')[] {
  const out: ('fade' | 'cancel' | 'other')[] = [];
  const fades = fadesOn(shape);
  if (axis === 'u') {
    const same = terms.filter((t) => t.n === k && lengthOf(t.amount) > 1e-12);
    if (fades && k !== 0 && same.length) out.push('fade');
    if (shape.m !== 'unused' && new Set(same.map((t) => t.m)).size > 1) out.push('cancel');
  } else {
    if (shape.m === 'unused') out.push('other');
    const same = terms.filter((t) => t.m === k && lengthOf(t.amount) > 1e-12);
    if (new Set(same.map((t) => t.n)).size > 1) out.push('cancel');
  }
  return out;
}

/** Terms whose number is not whole: they have no bar of their own in the read-back. */
export function notWhole(terms: Term[]): Term[] {
  return terms.filter((t) => !isWhole(t.n) && lengthOf(t.amount) > 1e-12);
}

/**
 * Unwrap a run of directions (degrees 0–360, null where the pair is (0, 0)) so that each one is the
 * value equal to it, up to whole multiples of 360°, nearest the one before. Nulls stay null and the
 * run carries on from the last known value.
 */
export function unwrap(dirs: (number | null)[]): (number | null)[] {
  const out: (number | null)[] = [];
  let prev: number | null = null;
  for (const d of dirs) {
    if (d === null) { out.push(null); continue; }
    if (prev === null) { out.push(d); prev = d; continue; }
    const step: number = ((((d - prev) % 360) + 540) % 360) - 180;
    prev = prev + step;
    out.push(prev);
  }
  return out;
}

/** Total change of an unwrapped run: last known value minus first known value (0 if none). */
export function totalChange(unwrapped: (number | null)[]): number {
  let first: number | null = null, last: number | null = null;
  for (const d of unwrapped) {
    if (d === null) continue;
    if (first === null) first = d;
    last = d;
  }
  return first === null || last === null ? 0 : last - first;
}

/** Directions of the stored pair along a line (the first coordinate by default), unwrapped, with the total change. */
export function directionAlong(shape: Shape, terms: Term[], fixed: number, count?: number, axis: Axis = 'u') {
  const n = count ?? positionsFor(shape, terms, axis, 721);
  const samples = sampleAlong(shape, terms, axis, fixed, n, true);
  const raw = samples.map((s) => directionOf(s.pair));
  const up = unwrapAlong((t) => pairOnLine(shape, terms, axis, t, fixed), samples);
  return { samples, raw, unwrapped: up, total: totalChange(up) };
}

/**
 * The change of direction going from pair a (at t0) to pair b (at t1), following the pair between
 * them: a step of more than 45° is split in two (the pair worked out half-way) until every piece is
 * small, so a turn is never missed where the pair runs close to (0, 0) and its direction swings fast.
 * null when the pair passes through (0, 0) on the way (then there is no turn to count).
 */
export function turnAlong(f: (t: number) => Pair, t0: number, t1: number, a: Pair, b: Pair, depth = 0): number | null {
  const da = directionOf(a), db = directionOf(b);
  if (da === null || db === null) return null;
  const d = ((((db - da) % 360) + 540) % 360) - 180;
  if (Math.abs(d) <= 45 || depth >= 30) return d;
  const tm = (t0 + t1) / 2, m = f(tm);
  if (lengthOf(m) < 1e-12) return null;
  const l = turnAlong(f, t0, tm, a, m, depth + 1);
  const r = l === null ? null : turnAlong(f, tm, t1, m, b, depth + 1);
  return l === null || r === null ? null : l + r;
}

/** unwrap, with every step followed by turnAlong (f gives the pair at any position between samples). */
export function unwrapAlong(f: (t: number) => Pair, samples: Sample[]): (number | null)[] {
  const out: (number | null)[] = [];
  let prev: number | null = null, prevI = -1;
  for (let i = 0; i < samples.length; i++) {
    const d = directionOf(samples[i]!.pair);
    if (d === null) { out.push(null); continue; }
    if (prev === null) { out.push(d); prev = d; prevI = i; continue; }
    const s0 = samples[prevI]!, s1 = samples[i]!;
    const step: number = turnAlong(f, s0.t, s1.t, s0.pair, s1.pair) ?? (((((d - prev) % 360) + 540) % 360) - 180);
    prev = prev + step; prevI = i;
    out.push(prev);
  }
  return out;
}

/**
 * Positions where f reaches 0 (pits), searched on [a, b]: sampled at `count` + 1 points, then every
 * low local minimum is narrowed down. Returns the positions where f is below `tol`.
 */
export function findZeros(f: (t: number) => number, a: number, b: number, count = 360, tol = 1e-4): number[] {
  const ts: number[] = [], fs: number[] = [];
  for (let i = 0; i <= count; i++) { const t = a + ((b - a) * i) / count; ts.push(t); fs.push(f(t)); }
  // f is 0 everywhere (nothing stored on this line): that is not a set of separate pits
  if (fs.every((x) => x < tol)) return [];
  const top = Math.max(1, ...fs);
  const found: number[] = [];
  for (let i = 0; i <= count; i++) {
    const l = i > 0 ? fs[i - 1]! : Infinity, r = i < count ? fs[i + 1]! : Infinity, m = fs[i]!;
    if (!(m <= l && m <= r) || m > 0.08 * top) continue;
    let lo = ts[Math.max(0, i - 1)]!, hi = ts[Math.min(count, i + 1)]!;
    // golden-section search for the minimum inside [lo, hi]
    const g = (Math.sqrt(5) - 1) / 2;
    let c = hi - g * (hi - lo), d = lo + g * (hi - lo);
    let fc = f(c), fd = f(d);
    for (let it = 0; it < 44; it++) {
      if (fc < fd) { hi = d; d = c; fd = fc; c = hi - g * (hi - lo); fc = f(c); }
      else { lo = c; c = d; fc = fd; d = lo + g * (hi - lo); fd = f(d); }
    }
    let t = (lo + hi) / 2, ft = f(t);
    if (m < ft) { t = ts[i]!; ft = m; }
    if (ft < tol && !found.some((q) => Math.abs(q - t) < (b - a) / count)) found.push(t);
  }
  return found;
}

/** Does every position on this line store (0, 0)? (For example, nothing is in the shape.) */
export function lineIsZero(shape: Shape, terms: Term[], fixed: number, axis: Axis = 'u', tol = 1e-9): boolean {
  const L = lineSamples(shape, terms, axis, fixed, positionsFor(shape, terms, axis, 181), true);
  for (let i = 0; i < L.count; i++) if (Math.hypot(L.x[i]!, L.y[i]!) >= tol) return false;
  return true;
}

/* pits are kept per line samples object: a figure asking again for the same line costs nothing */
const pitsMemo = new WeakMap<LineSamples, number[]>();

/** Pits on a line (the first coordinate by default, the other held at `fixed`): positions where the
    stored pair is (0, 0). A line that is (0, 0) everywhere has no separate pits: check `lineIsZero`.
    Searched on the line's own samples (POSITIONS_PER_CYCLE for each time the fastest pattern goes
    round, at least 721), so the pits of a fast pattern are found too. */
export function pitsAlong(shape: Shape, terms: Term[], fixed: number, axis: Axis = 'u'): number[] {
  const c = lineOf(shape, axis);
  const L = lineSamples(shape, terms, axis, fixed, positionsFor(shape, terms, axis, 721), true);
  const hit = pitsMemo.get(L);
  if (hit) return hit;
  let zero = true;
  for (let i = 0; i < L.count; i++) if (Math.hypot(L.x[i]!, L.y[i]!) >= 1e-9) { zero = false; break; }
  if (zero) { pitsMemo.set(L, []); return []; }
  const zs = zerosOnSamples(L.t, (i) => Math.hypot(L.x[i]!, L.y[i]!), (t) => lengthOf(pairOnLine(shape, terms, axis, t, fixed)), 1e-4);
  // on a wrapping coordinate the two ends are one position
  const out = c.wraps ? zs.filter((t, i) => !(t >= c.max - 1e-6 && zs.some((q, j) => j !== i && q <= c.min + 1e-6))) : zs;
  pitsMemo.set(L, out);
  return out;
}

/** findZeros, on values already sampled at the positions ts (fAt(i) is the value at ts[i]); f is used
 *  only to narrow each low local minimum down. */
export function zerosOnSamples(ts: ArrayLike<number>, fAt: (i: number) => number, f: (t: number) => number, tol = 1e-4): number[] {
  const n = ts.length;
  if (n < 2) return [];
  const fs = new Float64Array(n);
  let top = 1, all0 = true;
  for (let i = 0; i < n; i++) { fs[i] = fAt(i); if (fs[i]! > top) top = fs[i]!; if (fs[i]! >= tol) all0 = false; }
  if (all0) return [];
  const a = ts[0]!, b = ts[n - 1]!, spacing = (b - a) / (n - 1);
  const found: number[] = [];
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < n; i++) {
    const l = i > 0 ? fs[i - 1]! : Infinity, r = i < n - 1 ? fs[i + 1]! : Infinity, m = fs[i]!;
    if (!(m <= l && m <= r) || m > 0.08 * top) continue;
    let lo = ts[Math.max(0, i - 1)]!, hi = ts[Math.min(n - 1, i + 1)]!;
    let c = hi - g * (hi - lo), d = lo + g * (hi - lo);
    let fc = f(c), fd = f(d);
    for (let it = 0; it < 44; it++) {
      if (fc < fd) { hi = d; d = c; fd = fc; c = hi - g * (hi - lo); fc = f(c); }
      else { lo = c; c = d; fc = fd; d = lo + g * (hi - lo); fd = f(d); }
    }
    let t = (lo + hi) / 2, ft = f(t);
    if (m < ft) { t = ts[i]!; ft = m; }
    if (ft < tol && !found.some((q) => Math.abs(q - t) < spacing)) found.push(t);
  }
  return found;
}

/* ---------- the whole surface ---------- */

export interface SurfaceSamples { u: Float64Array; v: Float64Array; x: Float64Array; y: Float64Array; w: Float64Array; total: number }

/**
 * The stored pair at the centre of every cell of a nu × nv grid over the whole surface, each with a
 * weight equal to the area of its patch on the 3D surface (so a big patch counts more than a small
 * one, and the crowded cells near a pole count little).
 */
export function surfaceSamples(shape: Shape, terms: Term[], nu = 120, nv = 60): SurfaceSamples {
  const N = nu * nv;
  const X = new Float64Array(N), Y = new Float64Array(N);
  const du = (shape.u.max - shape.u.min) / nu, dv = (shape.v.max - shape.v.min) / nv;
  // the pairs, one row along the first coordinate at a time (src/core/lines.ts); a row that holds the
  // same pairs as the row before (no pattern changes along the second coordinate) is copied
  let prevKey = '', prev = -1;
  for (let j = 0; j < nv; j++) {
    const v = shape.v.min + dv * (j + 0.5);
    const key = rowKey(shape, terms, v);
    if (key === prevKey && prev >= 0) { X.copyWithin(j * nu, prev * nu, prev * nu + nu); Y.copyWithin(j * nu, prev * nu, prev * nu + nu); continue; }
    const row = lineValues(shape, terms, 'u', v, shape.u.min + du / 2, du, nu);
    X.set(row.x, j * nu); Y.set(row.y, j * nu);
    prevKey = key; prev = j;
  }
  const g = surfaceGrid(shape, nu, nv);
  return { u: g.u, v: g.v, x: X, y: Y, w: g.w, total: g.total };
}

function rowKey(shape: Shape, terms: Term[], v: number): string {
  let s = '';
  for (const t of terms) {
    const p = linePart(shape, t, 'u', v);
    if (!p) return `plain${v}`;
    s += `${p.w}:${p.c.x},${p.c.y}|`;
  }
  return s;
}

/* the cell centres and their areas depend only on the shape and the grid: kept */
const gridCache = new Map<string, { u: Float64Array; v: Float64Array; w: Float64Array; total: number }>();

function surfaceGrid(shape: Shape, nu: number, nv: number) {
  const key = `${shape.id}|${nu}|${nv}`;
  const hit = gridCache.get(key);
  if (hit) return hit;
  const N = nu * nv;
  const U = new Float64Array(N), V = new Float64Array(N), W = new Float64Array(N);
  const du = (shape.u.max - shape.u.min) / nu, dv = (shape.v.max - shape.v.min) / nv;
  let total = 0;
  for (let j = 0; j < nv; j++) {
    const v = shape.v.min + dv * (j + 0.5);
    for (let i = 0; i < nu; i++) {
      const u = shape.u.min + du * (i + 0.5);
      const k = j * nu + i;
      const a0 = shape.point(u - du / 2, v), a1 = shape.point(u + du / 2, v);
      const b0 = shape.point(u, v - dv / 2), b1 = shape.point(u, v + dv / 2);
      const ex = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
      const ey = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
      const area = Math.hypot(
        ex[1]! * ey[2]! - ex[2]! * ey[1]!,
        ex[2]! * ey[0]! - ex[0]! * ey[2]!,
        ex[0]! * ey[1]! - ex[1]! * ey[0]!,
      );
      U[k] = u; V[k] = v; W[k] = area;
      total += area;
    }
  }
  const out = { u: U, v: V, w: W, total };
  if (gridCache.size > 6) gridCache.clear();
  gridCache.set(key, out);
  return out;
}

export interface Histogram { lo: number; hi: number; edges: number[]; share: number[] }

/** Share of the total weight falling in each of `bins` equal bins from lo to hi (hi goes in the last bin). */
export function histogram(values: ArrayLike<number>, bins: number, lo: number, hi: number, weights?: ArrayLike<number>): Histogram {
  const share = new Array<number>(bins).fill(0);
  const width = (hi - lo) / bins;
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    const val = values[i]!, w = weights ? weights[i]! : 1;
    if (!Number.isFinite(val) || val < lo || val > hi) continue;
    let b = width > 0 ? Math.floor((val - lo) / width) : 0;
    if (b >= bins) b = bins - 1;
    share[b] = share[b]! + w;
    total += w;
  }
  if (total > 0) for (let b = 0; b < bins; b++) share[b] = share[b]! / total;
  const edges = Array.from({ length: bins + 1 }, (_, b) => lo + width * b);
  return { lo, hi, edges, share };
}

/** Lengths over the whole surface, as a histogram from 0 to a round top. */
/**
 * The largest length found on the surface: the cell centres, plus every edge of the coordinate
 * rectangle walked finely (the disc's rim, the sphere's poles, the sheet's sides), where cell centres
 * never reach. Still a search, so a figure should call it the largest length found.
 */
export function largestLength(shape: Shape, terms: Term[], s: SurfaceSamples, steps = 720): number {
  let max = 0;
  for (let i = 0; i < s.x.length; i++) max = Math.max(max, Math.hypot(s.x[i]!, s.y[i]!));
  // each edge walked with at least POSITIONS_PER_CYCLE positions for each time its fastest pattern goes round
  const edge = (axis: Axis, fixed: number, least: number) => {
    const n = positionsFor(shape, terms, axis, least + 1);
    const L = lineSamples(shape, terms, axis, fixed, n, true);
    for (let i = 0; i < n; i++) max = Math.max(max, Math.hypot(L.x[i]!, L.y[i]!));
  };
  edge('u', shape.v.min, steps); edge('u', shape.v.max, steps);
  edge('v', shape.u.min, steps); edge('v', shape.u.max, steps);
  return max;
}

export function lengthSpread(s: SurfaceSamples, bins = 24, maxFound?: number) {
  const lens = new Float64Array(s.x.length);
  let max = 0;
  for (let i = 0; i < lens.length; i++) { lens[i] = Math.hypot(s.x[i]!, s.y[i]!); if (lens[i]! > max) max = lens[i]!; }
  if (maxFound !== undefined) max = Math.max(max, maxFound);
  const top = niceTop(Math.max(1, max));
  return { hist: histogram(lens, bins, 0, top, s.w), max };
}

/** Below this length a sampled pair counts as "nearly (0, 0)": too short to give a direction. */
export const NEAR_ZERO = 1e-6;

export interface Rose { bins: number; share: number[]; zeroShare: number }

/** Directions over the whole surface in `bins` equal slices of the circle (bin 0 is centred on 0°). */
export function directionSpread(s: SurfaceSamples, bins = 24): Rose {
  const share = new Array<number>(bins).fill(0);
  const width = 360 / bins;
  let zero = 0, total = 0;
  for (let i = 0; i < s.x.length; i++) {
    const w = s.w[i]!;
    total += w;
    const d = directionOf({ x: s.x[i]!, y: s.y[i]! });
    if (d === null || Math.hypot(s.x[i]!, s.y[i]!) < NEAR_ZERO) { zero += w; continue; }
    const b = Math.floor(((d + width / 2) % 360) / width) % bins;
    share[b] = share[b]! + w;
  }
  if (total > 0) for (let b = 0; b < bins; b++) share[b] = share[b]! / total;
  return { bins, share, zeroShare: total > 0 ? zero / total : 0 };
}

/* ---------- level lines ---------- */

export type ContourQ = 'x' | 'y' | 'length' | 'direction';

/**
 * Which quantity the lines follow (SPEC 9, 53): Relief's quantity; with Relief none, the paint's:
 * x, y, length or direction (lines of equal direction); painted by multiplicity, length.
 */
export function contourQuantity(relief: 'none' | 'x' | 'y' | 'length' | 'direction', paint: 'direction' | 'x' | 'y' | 'length' | 'multiplicity'): ContourQ {
  if (relief !== 'none') return relief;
  return paint === 'multiplicity' ? 'length' : paint;
}

/** The quantity at every point of an (nu + 1) × (nv + 1) grid over the shape, row by row (the layout
    contourSegments expects), with its smallest and largest value. */
export function contourField(shape: Shape, terms: Term[], q: ContourQ, nu: number, nv: number) {
  const W = nu + 1;
  const field = new Float64Array(W * (nv + 1));
  let min = Infinity, max = -Infinity;
  for (let j = 0; j <= nv; j++) {
    const v = shape.v.min + ((shape.v.max - shape.v.min) * j) / nv;
    const row = lineValues(shape, terms, 'u', v, shape.u.min, (shape.u.max - shape.u.min) / nu, W);
    for (let i = 0; i <= nu; i++) {
      const px = row.x[i]!, py = row.y[i]!;
      const val = q === 'x' ? px : q === 'y' ? py : Math.hypot(px, py);
      field[j * W + i] = val;
      if (val < min) min = val;
      if (val > max) max = val;
    }
  }
  return { field, min, max };
}

/** A round number at or above v: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10 … */
export function niceTop(v: number): number {
  // (a value that is not a finite number above 0: 1)
  if (!(v > 0) || !Number.isFinite(v)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v - 1e-9) return m * p;
  return 10 * p;
}

/* (evenSamples, for the Samples panel, went to mothball/src/core/analyse.ts with the panel: SPEC 63.1.) */
