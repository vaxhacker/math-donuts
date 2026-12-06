/* Pure helpers for the graph-paper simulator. No DOM. */

import { add, storedPair, termPair, lengthOf, directionOf, fmtNum, fmtDeg, isWhole, amountName, patternName, type Pair, type Shape, type Term } from '../core';
import { termAt, plain, fmtAngle } from '../core/formula';

/** Each term's pattern (its pair before the amount) at every `stride`th place: [place][term] as x, y.
    Kept while only amounts change (every step of a Run), SPEC 52.5. */
export function patternTable(shape: Shape, places: { u: number; v: number }[], terms: Term[], stride = 4): Float64Array {
  const S = Math.ceil(places.length / stride), T = terms.length;
  const tab = new Float64Array(S * T * 2);
  for (let s = 0; s < S; s++) {
    const q = places[s * stride]!;
    for (let j = 0; j < T; j++) {
      const t = terms[j]!, p = shape.pattern(t.n, t.m, q.u, q.v), o = (s * T + j) * 2;
      tab[o] = p.x; tab[o + 1] = p.y;
    }
  }
  return tab;
}

/** The farthest any end of the tip-to-tail chain reaches at the places of a patternTable: the same sums
    as tipToTail of termPair (amount × pattern), in the same order, without allocating. */
export function chainReach(tab: Float64Array, terms: Term[]): number {
  const T = terms.length, S = T ? tab.length / (2 * T) : 0;
  // (the farthest end found by its square, its length taken once: a Run asks for this on every beat)
  let m2 = 0, bx = 0, by = 0;
  for (let s = 0; s < S; s++) {
    let sx = 0, sy = 0;
    for (let j = 0; j < T; j++) {
      const a = terms[j]!.amount, o = (s * T + j) * 2, px = tab[o]!, py = tab[o + 1]!;
      sx += a.x * px - a.y * py; sy += a.x * py + a.y * px;
      const l2 = sx * sx + sy * sy;
      if (l2 > m2) { m2 = l2; bx = sx; by = sy; }
    }
  }
  return Math.hypot(bx, by);
}

/** Sheet sizes to choose from: the sheet shows −extent … +extent. */
const MANTISSAS = [1, 1.25, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8];

/** The smallest sheet that shows a pair of this length with a little room round it. No upper cap:
    the sizes go 1.25, 1.5, 2 … 8, 10, 12.5 … 80, 100 … for any power of ten. Never below 1.25. */
export function niceExtent(maxLen: number): number {
  const need = Math.max(1.12, (Number.isFinite(maxLen) ? Math.max(0, maxLen) : 0) * 1.12);
  let p = Math.pow(10, Math.floor(Math.log10(need)));
  for (;;) {
    for (const m of MANTISSAS) if (m * p >= need - 1e-12) return Math.max(1.25, m * p);
    p *= 10;
  }
}

/** As niceExtent, for a figure whose arrows may all be short (on the disc, pattern n has length rⁿ,
    so away from the rim every arrow is short): the sheet goes down the same ladder of sizes below
    1.25 (1, 0.8, 0.6, 0.5, 0.4 … 0.1, 0.08 …), so the arrows still fill it. With nothing to show at
    all (every length 0, as at the disc's centre) it is the usual 1.25. */
export function fitExtent(maxLen: number): number {
  const len = Number.isFinite(maxLen) ? Math.max(0, maxLen) : 0;
  if (len < 1e-9) return 1.25;
  const need = len * 1.12;
  if (need >= 1.12) return niceExtent(len);
  let p = Math.pow(10, Math.floor(Math.log10(need)));
  for (;;) {
    for (const m of MANTISSAS) if (m * p >= need - 1e-12) return m * p;
    p *= 10;
  }
}

/** How many decimals a number on a sheet of this size is written with: two on an ordinary sheet,
    more on a small one, so a length of 0.001 does not read "0.00". */
export function decimalsFor(extent: number): number {
  if (!(extent > 0) || extent >= 0.5) return 2;
  return Math.min(8, 2 + Math.ceil(-Math.log10(extent / 0.5) - 1e-9));
}

/** fix2 with the decimals a sheet of this size needs. */
export function fixFor(v: number, extent: number): string {
  const d = decimalsFor(extent);
  const s = (Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).toFixed(d);
  return s.startsWith('-') ? '−' + s.slice(1) : s;
}

/** n + 1 evenly spaced values of the first coordinate, from its min to its max. */
export function alongFirst(shape: Shape, n: number): number[] {
  const { min, max } = shape.u;
  return Array.from({ length: n + 1 }, (_, i) => min + ((max - min) * i) / n);
}

/** The path the stored pair traces going once along the first coordinate, at second coordinate v. */
export function pathAlong(shape: Shape, terms: Term[], v: number, n = 240): Pair[] {
  return alongFirst(shape, n).map((u) => storedPair(shape, terms, u, v));
}

/** Where each arrow ends when the terms' pairs are laid tip to tail. */
export function tipToTail(pairs: Pair[]): Pair[] {
  const out: Pair[] = [];
  let s: Pair = { x: 0, y: 0 };
  for (const p of pairs) { s = add(s, p); out.push(s); }
  return out;
}

/** The farthest any tip-to-tail arrow end reaches anywhere along the first coordinate at v. */
export function reachAlong(shape: Shape, terms: Term[], v: number, n = 120): number {
  let m = 0;
  for (const u of alongFirst(shape, n)) {
    for (const e of tipToTail(terms.map((t) => termPair(shape, t, u, v)))) m = Math.max(m, lengthOf(e));
  }
  return m;
}

/** How far you turn going anticlockwise from direction a to direction b: 0 up to 360 (not 360). */
export function turnBetween(a: number, b: number): number {
  const d = (((b - a) % 360) + 360) % 360;
  return d >= 359.95 ? 0 : d;
}

/** Divide two pairs (lengths divide, directions subtract). null when w is (0, 0). */
export function div(z: Pair, w: Pair): Pair | null {
  const q = w.x * w.x + w.y * w.y;
  if (q < 1e-12) return null;
  return { x: (z.x * w.x + z.y * w.y) / q, y: (z.y * w.x - z.x * w.y) / q };
}


/** "3 times round", "1 time round", "2.5 times round". */
export function timesRound(k: number): string {
  const a = Math.abs(k);
  const word = a === 1 ? 'time' : 'times';
  const way = k < 0 ? ', clockwise' : '';
  return `${fmtNum(a)} ${word} round${way}`;
}

/** Two decimals kept (the table's columns line up): "0.88", "−0.10", "1.80". */
export function fix2(v: number): string {
  const s = (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  return s.startsWith('-') ? '−' + s.slice(1) : s;
}

/** One term as an arrow at a position (SPEC section 36): its length, where it points with the
 *  multiplication written ("3 × 64° = 192°"), and its pair. */
export interface ArrowRow { term: string; length: number; pointsAt: string; dir: number | null; pair: Pair }

export function arrowRow(shape: Shape, t: Term, u: number, v: number): ArrowRow {
  const a = termAt(shape, t, u, v);
  const pair = termPair(shape, t, u, v);
  const length = lengthOf(pair);
  const dir = directionOf(pair);
  // the angle of the pattern, then what the amount adds: its own direction, or 180° for a minus
  // (a plain amount below 0, or the Möbius strip's factor below 0 for a half number)
  let text = plain(a.angleText);
  let sum = a.angle;
  if (a.amount.turn !== null) { text += ` + ${fmtDeg(a.amount.turn)}`; sum += a.amount.turn; }
  if (a.amount.sign * a.length < 0) { text += ' + 180°'; sum += 180; }
  // the sum as it comes ("7 × 64° = 448°": a direction past 360° is the same as 360° less; the
  // table has no room for both, and the maths says so)
  const shown = text === fmtAngle(sum) ? '' : ` = ${fmtAngle(sum)}`;
  return {
    term: `${amountName(t.amount)} × ${patternName(shape, t)}`,
    length,
    pointsAt: length < 1e-12 ? 'none: length 0' : `${text}${shown}`,
    dir,
    pair,
  };
}

export { isWhole, directionOf };
