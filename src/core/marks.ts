/* Multiplicity (SPEC.md section 27): where each pattern stores (1, 0) along the line round the first
   coordinate, and how many patterns do at each place. Pure: no React, no three.js.

   The words on screen: a pattern n is "back at its start" at a position when the pair it stores
   there points the same way as the pair it stores at the start of the line (0°). Going round, that
   is at n evenly spaced places: 0, 1/n, 2/n … of the way round. On the donut, the tube and the sheet
   the pair there is exactly (1, 0); on the disc family and the sphere it is shorter than 1 but points
   along (1, 0). Only the first coordinate matters: a pattern whose second number is 0 does not turn
   along the second coordinate (patterns with another second number are left out: their places are
   spirals).

   Places are kept as exact fractions of the way round (p / q, in lowest terms), never as rounded
   degrees, so 1/3 and 2/6 are one place and 360°/7 is not mistaken for anything else. */

import { lengthOf } from './pair';
import { isPrime } from './primes';
import { fades, isHalf, type Shape } from './shapes';
import type { Term } from './sum';

/** A fraction of the way round, p / q in lowest terms, q > 0. */
export interface Frac { p: number; q: number }

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}

/** p / q in lowest terms. */
export function frac(p: number, q: number): Frac {
  if (q < 0) { p = -p; q = -q; }
  const g = gcd(p, q) || 1;
  return { p: p / g, q: q / g };
}

export const fracValue = (f: Frac): number => f.p / f.q;
export const fracKey = (f: Frac): string => `${f.p}/${f.q}`;

/** A number as an exact fraction, from its decimal form (numbers on this page are typed or picked:
 *  whole numbers, halves, a few decimals). Null for a number that is not a fraction with a
 *  denominator up to `maxDen`. */
export function rational(x: number, maxDen = 1000): Frac | null {
  if (!Number.isFinite(x)) return null;
  if (Number.isInteger(x)) return { p: x, q: 1 };
  for (let q = 1; q <= maxDen; q++) {
    const p = Math.round(x * q);
    if (Math.abs(p / q - x) < 1e-9 * Math.max(1, Math.abs(x))) return frac(p, q);
  }
  return null;
}

/**
 * The places of pattern n along its line, as fractions of the way round: k / |n| for k = 0, 1, 2 …
 * while below 1 (a line that closes: 1 is the start again) or up to 1 (`endIncluded`: a line with two
 * ends, the sheet's distance across). Pattern 0 stores (1, 0) everywhere and has no places of its own:
 * it gives []. A number that is not a fraction also gives [].
 */
export function placesOf(n: number, endIncluded = false): Frac[] {
  const r = rational(Math.abs(n));
  if (!r || r.p === 0) return [];
  // k / (a / b) = k·b / a
  const out: Frac[] = [];
  for (let k = 0; endIncluded ? k * r.q <= r.p : k * r.q < r.p; k++) out.push(frac(k * r.q, r.p));
  return out;
}

/** Is the place f one of pattern n's places? (f × |n| is a whole number.) */
export function isPlaceOf(f: Frac, n: number): boolean {
  const r = rational(Math.abs(n));
  if (!r || r.p === 0) return false;
  return (f.p * r.p) % (f.q * r.q) === 0;
}

/** Distinct patterns, smallest first: by size (|n|), then −n before n. */
export function sortPatterns(ns: readonly number[]): number[] {
  return [...new Set(ns)].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}

/** One place on the line with the patterns that store (1, 0) there, smallest first. */
export interface PlaceAt { f: Frac; t: number; ns: number[] }

/** Every distinct place of a list of patterns, in order along the line, each with its patterns. */
export function distinctPlaces(ns: readonly number[], endIncluded = false): PlaceAt[] {
  const map = new Map<string, PlaceAt>();
  for (const n of sortPatterns(ns)) {
    for (const f of placesOf(n, endIncluded)) {
      const k = fracKey(f);
      const at = map.get(k);
      if (at) at.ns.push(n);
      else map.set(k, { f, t: fracValue(f), ns: [n] });
    }
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}

/** Pattern n's places after the start (and, on a line with two ends, before the far end: every
 *  pattern is back at its start at both ends), split into its own (no smaller pattern in the list stores
 *  (1, 0) there) and shared. "Smaller" is by size: −3 and 3 are the same size. */
export interface OwnPlaces { n: number; after: Frac[]; own: Frac[]; shared: Frac[] }

export function ownPlaces(n: number, ns: readonly number[], endIncluded = false): OwnPlaces {
  const smaller = sortPatterns(ns).filter((m) => Math.abs(m) < Math.abs(n));
  const after = placesOf(n, endIncluded).filter((f) => f.p > 0 && f.p < f.q);
  const own: Frac[] = [], shared: Frac[] = [];
  for (const f of after) (smaller.some((m) => isPlaceOf(f, m)) ? shared : own).push(f);
  return { n, after, own, shared };
}

/** The patterns that have places after the start and all of them their own. */
export function allOwn(ns: readonly number[], endIncluded = false): number[] {
  return sortPatterns(ns).filter((n) => {
    const o = ownPlaces(n, ns, endIncluded);
    return o.after.length > 0 && o.shared.length === 0;
  });
}

/** Is every whole number from 1 to the largest size in the list there (by size)? Only then do the
 *  patterns whose places are all their own pick out the primes. */
export function everySmallerIn(ns: readonly number[]): boolean {
  const sizes = new Set(ns.map((n) => Math.abs(n)));
  const top = Math.max(0, ...[...sizes].filter((a) => Number.isInteger(a)));
  if (top < 2) return false;
  for (let k = 1; k <= top; k++) if (!sizes.has(k)) return false;
  return true;
}

/** Is the list of all-own patterns exactly the primes up to the largest (sizes only)? */
export function areThePrimes(own: readonly number[], ns: readonly number[]): boolean {
  if (!everySmallerIn(ns)) return false;
  const top = Math.max(...ns.map((n) => Math.abs(n)).filter((a) => Number.isInteger(a)));
  const sizes = new Set(own.map((n) => Math.abs(n)));
  for (let k = 2; k <= top; k++) if (isPrime(k) !== sizes.has(k)) return false;
  return own.every((n) => isPrime(Math.abs(n)));
}

/* ---------------- what the shape holds ---------------- */

/** The patterns counted in a shape: amount not 0, second number 0 (where the shape uses one), and
 *  not pattern 0 (it stores (1, 0) at every position). Says what was left out, for the figure's
 *  one-line notes. */
export interface Counted { ns: number[]; second: boolean; zero: boolean; halves?: number[] }

/** On the Möbius strip a half number is counted on its own (`halves`): it is times (2·s − 1) across the
 *  strip, so it stores exactly (1, 0) only at points on the two edges (halfDots), never along a line. */
export function countedPatterns(shape: Pick<Shape, 'm'> & Partial<Pick<Shape, 'n'>>, terms: readonly Pick<Term, 'n' | 'm' | 'amount'>[]): Counted {
  const ns: number[] = [], halves: number[] = [];
  let second = false, zero = false;
  for (const t of terms) {
    if (lengthOf(t.amount) <= 1e-12) continue;
    if (shape.m !== 'unused' && t.m !== 0) { second = true; continue; }
    if (t.n === 0) { zero = true; continue; }
    if (shape.n === 'half' && isHalf(t.n)) { halves.push(t.n); continue; }
    ns.push(t.n);
  }
  return halves.length ? { ns: sortPatterns(ns), second, zero, halves: sortPatterns(halves) } : { ns: sortPatterns(ns), second, zero };
}

/**
 * Where a half number n stores exactly (1, 0) on the Möbius strip. Its pair is (2·s − 1) × (cos n·A,
 * sin n·A): the factor is +1 only at the edge s = 1 and −1 only at the edge s = 0, and between them it
 * is shorter than 1. So: at the edge s = 1 where n·A is a whole number of 360° (A = k/|n| of the way
 * round), and at the edge s = 0 where n·A is 180° more (A = (k + ½)/|n| of the way round). Points, not
 * lines: 2|n| of them, evenly spaced along the strip's one edge, which goes twice round.
 */
export function halfDots(n: number): { f: Frac; edge: 0 | 1 }[] {
  const p = Math.round(Math.abs(n) * 2); // |n| = p / 2, p odd
  const out: { f: Frac; edge: 0 | 1 }[] = [];
  for (let j = 0; j < p; j++) out.push({ f: frac(j, p), edge: j % 2 === 0 ? 1 : 0 });
  // j even: A/360 = j/p = (j/2)/|n| on the edge s = 1; j odd: (j/2)/|n| = (k + ½)/|n| on the edge s = 0
  return out;
}

/** One point on an edge of the Möbius strip with the half numbers that store (1, 0) there, and the
 *  whole numbers whose line crosses it (they store (1, 0) there too). */
export interface DotAt { f: Frac; t: number; edge: 0 | 1; halves: number[]; wholes: number[]; count: number }

export function distinctDots(halves: readonly number[], wholes: readonly number[]): DotAt[] {
  const map = new Map<string, DotAt>();
  for (const n of sortPatterns(halves)) {
    for (const d of halfDots(n)) {
      const k = `${fracKey(d.f)}@${d.edge}`;
      const at = map.get(k);
      if (at) at.halves.push(n);
      else map.set(k, { f: d.f, t: fracValue(d.f), edge: d.edge, halves: [n], wholes: [], count: 0 });
    }
  }
  for (const d of map.values()) {
    d.wholes = sortPatterns(wholes).filter((m) => isPlaceOf(d.f, m));
    d.count = d.halves.length + d.wholes.length;
  }
  return [...map.values()].sort((a, b) => a.t - b.t || a.edge - b.edge);
}

/** The one line a multiplicity figure carries when half numbers are in (the Möbius strip). */
export const HALF_DOTS_WORDS = 'A half number stores exactly (1, 0) only at points on the two edges (dots), not along lines: across the strip it is times (2·s − 1), which is 1 only at the edge s = 1 and −1 only at the edge s = 0. It has 2 × |n| such points, evenly spaced along the strip’s one edge, which goes twice round.';

/** Everything the paint and the figure draw, worked out once per list and shape. */
export interface MarkSet {
  /** Same key, same set: lets a caller skip a rebuild when only the amounts changed. */
  key: string;
  endIncluded: boolean;
  patterns: number[];
  places: PlaceAt[];
  /** The largest count at one place (1 if there are no places). */
  maxCount: number;
  /** The largest count away from the start / end place (isStartEnd; 1 if there is none): the top of
   *  the 3D figure's colour scale, where the start / end line is plain grey and not counted. */
  lineMax: number;
  second: boolean;
  zero: boolean;
  /** The half numbers counted (the Möbius strip), smallest first; [] elsewhere. */
  halves: number[];
  /** Their points on the strip's two edges, each with its count (whole numbers' lines crossing it too). */
  dots: DotAt[];
}

type MarkShape = Pick<Shape, 'm' | 'u'> & Partial<Pick<Shape, 'n'>>;

export function markKey(shape: MarkShape, terms: readonly Pick<Term, 'n' | 'm' | 'amount'>[]): string {
  const c = countedPatterns(shape, terms);
  return `${shape.u.wraps ? 'c' : 'e'}|${c.second ? 1 : 0}${c.zero ? 1 : 0}|${c.ns.join(',')}${c.halves ? `|h${c.halves.join(',')}` : ''}`;
}

export function markSet(shape: MarkShape, terms: readonly Pick<Term, 'n' | 'm' | 'amount'>[]): MarkSet {
  const c = countedPatterns(shape, terms);
  const endIncluded = !shape.u.wraps;
  const places = distinctPlaces(c.ns, endIncluded);
  const halves = c.halves ?? [];
  const dots = halves.length ? distinctDots(halves, c.ns) : [];
  let maxCount = 1, lineMax = 1;
  for (const p of places) {
    if (p.ns.length > maxCount) maxCount = p.ns.length;
    if (!isStartEnd(p.f) && p.ns.length > lineMax) lineMax = p.ns.length;
  }
  for (const d of dots) {
    if (d.count > maxCount) maxCount = d.count;
    if (!isStartEnd(d.f) && d.count > lineMax) lineMax = d.count;
  }
  return { key: markKey(shape, terms), endIncluded, patterns: c.ns, places, maxCount, lineMax, second: c.second, zero: c.zero, halves, dots };
}

/** The start / end place: 0, where every pattern is back at its start (n × 0° = 0° for every n), and
 *  on a line with two ends the far end 1, where every whole number is. True of every list, so it says
 *  nothing about the list: the 3D figure draws it plain grey and leaves it off the colour scale. On the
 *  Möbius strip a half number's point at 0 (on the edge s = 1) is the same place. */
export const isStartEnd = (f: Frac): boolean => f.p === 0 || f.p === f.q;

/** The dot nearest to (t, s) on the Möbius strip's edges, if within `tol` round and 0.06 across. */
export function nearestDot(ms: Pick<MarkSet, 'dots'>, t: number, s: number, tol: number): DotAt | null {
  let best: DotAt | null = null, bd = Infinity;
  for (const d of ms.dots) {
    if (Math.abs(s - d.edge) > 0.06) continue;
    let dt = Math.abs(d.t - t);
    dt = Math.min(dt, 1 - dt);
    if (dt < bd) { bd = dt; best = d; }
  }
  return bd <= tol ? best : null;
}

/** The place nearest to t (a fraction of the way round), if it is within `tol` of it. On a line that
 *  closes, a place near 0 is also near 1. */
export function nearestPlace(ms: Pick<MarkSet, 'places' | 'endIncluded'>, t: number, tol: number): PlaceAt | null {
  const ps = ms.places;
  if (!ps.length) return null;
  let lo = 0, hi = ps.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ps[mid]!.t < t) lo = mid + 1; else hi = mid; }
  let best: PlaceAt | null = null, bd = Infinity;
  const cand = [ps[lo - 1], ps[lo]];
  if (!ms.endIncluded) cand.push(ps[0]);
  for (const p of cand) {
    if (!p) continue;
    let d = Math.abs(p.t - t);
    if (!ms.endIncluded) d = Math.min(d, 1 - d);
    if (d < bd) { bd = d; best = p; }
  }
  return bd <= tol ? best : null;
}

/* ---------------- words ---------------- */

/** "patterns that store (1, 0)" on the donut, tube and sheet; on the disc family and the sphere the
 *  pair there is shorter than 1 but points the same way. */
export function storesWords(shape: Pick<Shape, 'family'>): { many: string; here: string; none: string; verb: string; count(n: number): string } {
  return fades(shape)
    ? {
      many: 'patterns whose pair points along (1, 0)', here: 'patterns whose pair points along (1, 0) here',
      none: 'no pattern’s pair points along (1, 0) here', verb: 'point along (1, 0)',
      count: (n) => `${n} ${n === 1 ? 'pattern’s pair points' : 'patterns’ pairs point'} along (1, 0)`,
    }
    : {
      many: 'patterns that store (1, 0)', here: 'patterns that store (1, 0) here', none: 'no pattern stores (1, 0) here', verb: 'store (1, 0)',
      count: (n) => `${n} ${n === 1 ? 'pattern stores' : 'patterns store'} (1, 0)`,
    };
}

/** "1/2 of the way round", "the start", or "1/3 of the way across" for a line that does not wrap. */
export function fracWords(f: Frac, wraps: boolean): string {
  if (f.p === 0) return 'the start';
  if (f.p === f.q) return 'the far end';
  return `${f.p}/${f.q} of the way ${wraps ? 'round' : 'across'}`;
}

/* ---------------- the colour scale ---------------- */

/** One hue, light to dark (a plum-magenta: not blue, orange, or the aqua of worked-out marks). */
const STOPS: [number, number, number][] = [[0xe3, 0x8c, 0xb8], [0xc4, 0x3c, 0x86], [0x8a, 0x16, 0x5e], [0x4f, 0x06, 0x36]];

/** Where a count sits on the scale, 0 … 1: by its logarithm, so 1, 2, 3 stay apart when the largest
 *  count is 99. */
export function countPos(count: number, max: number): number {
  if (max <= 1) return 1;
  return Math.max(0, Math.min(1, Math.log(Math.max(1, count)) / Math.log(max)));
}

/** The colour of a count, light (1) to dark (the largest). */
export function marksRGB(count: number, max: number): [number, number, number] {
  const t = countPos(count, max) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i;
  const a = STOPS[i]!, b = STOPS[i + 1]!;
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}

export const marksCSS = (count: number, max: number): string => {
  const c = marksRGB(count, max);
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

/** The whole-number steps the colour bar names: every one up to 12, else a few round ones. */
export function countTicks(max: number): number[] {
  if (max <= 12) return Array.from({ length: max }, (_, i) => i + 1);
  const out = [1, 2, 3, 5, 10, 20, 50, 100, 200].filter((v) => v < max * 0.8);
  out.push(max);
  return out;
}
