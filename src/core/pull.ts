/* Pulling a number out (SPEC.md sections 20 and 21). The shape stores only the added-up pair at each
   position. A number k comes out by testing for it along the line through your position: turn every
   stored pair back by k × its angle, then average the turned-back pairs. Pattern k's share then
   points the same way at every position and survives the average; every other pattern's share still
   goes round and averages to (0, 0).

   Pure maths, no DOM. Angles are in degrees. The angle of a position on the line is `loopAngle`:
   the coordinate itself where it is an angle, otherwise once along the line counted as 360°. */

import { add, cis, lengthOf, mul, scale, ZERO, type Pair } from './pair';
import { fades as fadesOn, isHalf, roundFlips, type Coord, type Shape } from './shapes';
import { isWhole, termPair, type Term } from './sum';
import { POSITIONS_PER_CYCLE } from './limits';
import { loopAngle, pairOnLine, positionsAlong, type Axis } from './analyse';

/** Turn a pair back by k × angle (degrees): the pair times (cos, sin) of −k × angle. */
export function turnBack(p: Pair, k: number, angle: number): Pair {
  return mul(p, cis(-k * angle));
}

export interface Pulled {
  /** The positions used, evenly spaced from the start of the line, the end not repeated. */
  ts: number[];
  /** The angle of each position on the line (degrees). */
  angles: number[];
  /** The stored pair at each position. */
  stored: Pair[];
  /** Each stored pair turned back by k × its angle. */
  turned: Pair[];
  /** soFar[i]: the average of turned[0] … turned[i]. */
  soFar: Pair[];
  /** The average of all the turned-back pairs. (0, 0) when count is 0. */
  average: Pair;
}

/** The turned-back pairs of `count` evenly spaced positions along `c` (once along the line), the
 *  average so far at each, and the final average. `at(t)` gives the stored pair at t. */
export function pullAlong(at: (t: number) => Pair, c: Coord, k: number, count: number): Pulled {
  const ts = positionsAlong(c, Math.max(0, Math.floor(count)), false);
  const angles: number[] = [], stored: Pair[] = [], turned: Pair[] = [], soFar: Pair[] = [];
  let sum: Pair = ZERO;
  ts.forEach((t, i) => {
    const a = loopAngle(c, t);
    const p = at(t);
    const q = turnBack(p, k, a);
    sum = add(sum, q);
    angles.push(a); stored.push(p); turned.push(q); soFar.push(scale(sum, 1 / (i + 1)));
  });
  const average = ts.length ? scale(sum, 1 / ts.length) : ZERO;
  return { ts, angles, stored, turned, soFar, average };
}

/** The same along the line through a position: running along `axis`, the other coordinate held at `fixed`. */
export function pullOnLine(shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number, count: number): Pulled {
  const c = axis === 'u' ? shape.u : shape.v;
  return pullAlong((t) => pairOnLine(shape, terms, axis, t, fixed), c, k, count);
}

/** The turned-back pair at one position t of the line. */
export function turnedAt(shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number, t: number): Pair {
  const c = axis === 'u' ? shape.u : shape.v;
  return turnBack(pairOnLine(shape, terms, axis, t, fixed), k, loopAngle(c, t));
}

/** Does the trace of turned-back pairs join up: is the turned-back pair at the end of the line the
 *  same as at its start? (It does not when k is not whole on a coordinate that wraps, or when
 *  something in the shape is not whole there.) */
export function lineJoins(shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number): boolean {
  const c = axis === 'u' ? shape.u : shape.v;
  const a = turnedAt(shape, terms, axis, fixed, k, c.min);
  const b = turnedAt(shape, terms, axis, fixed, k, c.max);
  return lengthOf({ x: a.x - b.x, y: a.y - b.y }) < 1e-6;
}

/** Does the line come back to the position it started from? Not once round the Möbius strip, away from
 *  its middle line: it arrives on the other side (SPEC 26.3). Every other line that wraps does. */
export function lineCloses(shape: Pick<Shape, 'family'>, axis: Axis, fixed: number): boolean {
  return !(roundFlips(shape) && axis === 'u' && Math.abs(fixed - 0.5) > 1e-9);
}

/** On a line that does not close (once round the Möbius strip), a half number (k, or one in the
 *  shape) makes the average something other than an amount: it joins up only across the middle line,
 *  which this line never reaches again. */
export function openForHalves(shape: Pick<Shape, 'family'>, terms: Term[], axis: Axis, fixed: number, k: number): boolean {
  if (lineCloses(shape, axis, fixed)) return false;
  return isHalf(k) || terms.some((t) => lengthOf(t.amount) > 1e-12 && isHalf(lineNumber(t, axis)));
}

/** The number a term has on this line: the first number going along the first coordinate, the
 *  second number going along the second. */
export const lineNumber = (t: Pick<Term, 'n' | 'm'>, axis: Axis): number => (axis === 'u' ? t.n : t.m);
/** The term's other number (the one this line does not read). */
export const otherNumber = (t: Pick<Term, 'n' | 'm'>, axis: Axis): number => (axis === 'u' ? t.m : t.n);

/** The least number of positions "every position" uses, and the most a drawn line is ever given. */
export const EVERY_MIN = 360;

/**
 * How many evenly spaced positions "every position" uses, and how many a drawn line takes: at least
 * POSITIONS_PER_CYCLE for each time the fastest thing drawn goes round once along the line (the
 * stored pattern n goes round |n| times, after turning back by k it goes round |n − k| times), and
 * never fewer than EVERY_MIN. The average over these positions is exact for every whole n and k
 * whose difference is less than the count (with numbers up to ±99 the difference is at most 198).
 */
export function positionsFor(terms: Term[], k: number, axis: Axis): number {
  let fastest = 0;
  for (const t of terms) {
    if (lengthOf(t.amount) < 1e-12) continue;
    const n = lineNumber(t, axis);
    fastest = Math.max(fastest, Math.abs(n), Math.abs(n - k));
  }
  return Math.max(EVERY_MIN, Math.ceil(fastest) * POSITIONS_PER_CYCLE);
}

/** Positions per round for the line of turned-back pairs on graph paper: enough that a line going
 *  round many times lies on itself to within half a pixel on a sheet a few hundred pixels wide. */
export const SHEET_PER_CYCLE = 48;
/** The most positions that line is ever given (48 a round for 198 rounds is 9504). */
export const SHEET_MAX = 9600;

/**
 * How many positions the line of turned-back pairs on graph paper takes: SHEET_PER_CYCLE for each
 * time the fastest thing goes round after turning back (|n − k|), never fewer than EVERY_MIN.
 * A coarse polygon would sit a little differently on each round and draw a thick ring.
 */
export function sheetPositions(terms: Term[], k: number, axis: Axis): number {
  let fastest = 0;
  for (const t of terms) {
    if (lengthOf(t.amount) < 1e-12) continue;
    fastest = Math.max(fastest, Math.abs(lineNumber(t, axis) - k));
  }
  return Math.min(SHEET_MAX, Math.max(EVERY_MIN, Math.ceil(fastest * SHEET_PER_CYCLE)));
}

export interface TermAverage {
  term: Term;
  /** The average of this term alone, turned back by k × the angle, over the same positions. */
  average: Pair;
}

/** Each term with an amount, pulled out alone over the same `count` evenly spaced positions. The
 *  averages add up to the whole average (the turning and the averaging both go term by term). */
export function termAverages(shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number, count: number): TermAverage[] {
  const c = axis === 'u' ? shape.u : shape.v;
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const ts = positionsAlong(c, Math.max(0, Math.floor(count)), false);
  const sums = live.map(() => ({ x: 0, y: 0 }));
  for (const t of ts) {
    const r = cis(-k * loopAngle(c, t));
    const u = axis === 'u' ? t : fixed, v = axis === 'u' ? fixed : t;
    for (let i = 0; i < live.length; i++) {
      const p = termPair(shape, live[i]!, u, v);
      const s = sums[i]!;
      s.x += p.x * r.x - p.y * r.y;
      s.y += p.x * r.y + p.y * r.x;
    }
  }
  const n = ts.length || 1;
  return live.map((term, i) => ({ term, average: { x: sums[i]!.x / n, y: sums[i]!.y / n } }));
}

/** `pullOnLine` and `termAverages` over the same positions in one pass (each term's pair is worked
 *  out once per position and used for both), for the panel, which needs both on every change. */
export function pullWithParts(shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number, count: number): { pulled: Pulled; parts: TermAverage[] } {
  const c = axis === 'u' ? shape.u : shape.v;
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const ts = positionsAlong(c, Math.max(0, Math.floor(count)), false);
  const sums = live.map(() => ({ x: 0, y: 0 }));
  const angles: number[] = [], stored: Pair[] = [], turned: Pair[] = [], soFar: Pair[] = [];
  let tx = 0, ty = 0;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]!;
    const a = loopAngle(c, t);
    const r = cis(-k * a);
    const u = axis === 'u' ? t : fixed, v = axis === 'u' ? fixed : t;
    let px = 0, py = 0;
    for (let j = 0; j < live.length; j++) {
      const p = termPair(shape, live[j]!, u, v);
      px += p.x; py += p.y;
      const s = sums[j]!;
      s.x += p.x * r.x - p.y * r.y;
      s.y += p.x * r.y + p.y * r.x;
    }
    const q = { x: px * r.x - py * r.y, y: px * r.y + py * r.x };
    tx += q.x; ty += q.y;
    angles.push(a); stored.push({ x: px, y: py }); turned.push(q); soFar.push({ x: tx / (i + 1), y: ty / (i + 1) });
  }
  const n = ts.length || 1;
  const average = ts.length ? { x: tx / n, y: ty / n } : { x: 0, y: 0 };
  return {
    pulled: { ts, angles, stored, turned, soFar, average },
    parts: live.map((term, j) => ({ term, average: { x: sums[j]!.x / n, y: sums[j]!.y / n } })),
  };
}

/**
 * The same, made cheap to redo when only the line's other coordinate (`fixed`) changes, as it does
 * on every move while the white dot is dragged. Every pattern on every shape is one factor that
 * depends on the first coordinate times one that depends on the second (SPEC.md section 24), so a
 * term's pairs along the line at one value of the other coordinate are its pairs at another value
 * times one fixed pair. `lineRows` works out each term's pairs once, at a value of the other
 * coordinate where the term is not (0, 0); `pullFromRows` then needs one division per term and one
 * multiplication per term and position. Each term is checked against the direct sum at two
 * positions; one that does not agree (a shape that does not split like that) is worked out directly.
 */
export interface LineRows {
  axis: Axis; k: number;
  ts: number[]; angles: number[];
  /** (cos, sin) of −k × each position's angle. */
  backX: Float64Array; backY: Float64Array;
  live: Term[];
  /** Term j's pair at position i, the other coordinate at ref[j]: (rowX[j][i], rowY[j][i]). */
  rowX: Float64Array[]; rowY: Float64Array[];
  /** Each row turned back by k × the angle and added up over the positions. */
  rowBack: Pair[];
  ref: number[];
  /** The position where row j is largest (where the fixed pair is read). */
  at: number[];
}

export function lineRows(shape: Shape, terms: Term[], axis: Axis, k: number, count: number): LineRows {
  const c = axis === 'u' ? shape.u : shape.v;
  const held = axis === 'u' ? shape.v : shape.u;
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const ts = positionsAlong(c, Math.max(0, Math.floor(count)), false);
  const n = ts.length;
  const angles = ts.map((t) => loopAngle(c, t));
  const backX = new Float64Array(n), backY = new Float64Array(n);
  angles.forEach((a, i) => { const r = cis(-k * a); backX[i] = r.x; backY[i] = r.y; });
  const pairAt = (term: Term, t: number, o: number) => termPair(shape, term, axis === 'u' ? t : o, axis === 'u' ? o : t);
  const mid = ts[Math.floor(n / 2)] ?? c.min;
  const tries = Array.from({ length: 9 }, (_, i) => held.min + ((held.max - held.min) * (i + 0.5)) / 9);
  const ref: number[] = [], rowX: Float64Array[] = [], rowY: Float64Array[] = [], rowBack: Pair[] = [], at: number[] = [];
  for (const term of live) {
    let best = tries[0]!, bl = -1;
    for (const o of tries) { const l = lengthOf(pairAt(term, mid, o)); if (l > bl) { bl = l; best = o; } }
    const X = new Float64Array(n), Y = new Float64Array(n);
    let ai = 0, al = -1, sx = 0, sy = 0;
    for (let i = 0; i < n; i++) {
      const p = pairAt(term, ts[i]!, best);
      X[i] = p.x; Y[i] = p.y;
      const l = p.x * p.x + p.y * p.y;
      if (l > al) { al = l; ai = i; }
      sx += p.x * backX[i]! - p.y * backY[i]!;
      sy += p.x * backY[i]! + p.y * backX[i]!;
    }
    ref.push(best); rowX.push(X); rowY.push(Y); rowBack.push({ x: sx, y: sy }); at.push(ai);
  }
  return { axis, k, ts, angles, backX, backY, live, rowX, rowY, rowBack, ref, at };
}

export function pullFromRows(shape: Shape, R: LineRows, fixed: number): { pulled: Pulled; parts: TermAverage[] } {
  const { axis, ts, angles, backX, backY, live, rowX, rowY, rowBack, at } = R;
  const pairAt = (term: Term, t: number) => termPair(shape, term, axis === 'u' ? t : fixed, axis === 'u' ? fixed : t);
  const n = ts.length, m = n || 1;
  const SX = new Float64Array(n), SY = new Float64Array(n);
  const parts: TermAverage[] = [];
  for (let j = 0; j < live.length; j++) {
    const term = live[j]!, X = rowX[j]!, Y = rowY[j]!;
    // the term's fixed pair: its pair here over its pair in the row, at the row's largest position
    const i0 = at[j]!;
    const bx = X[i0] ?? 0, by = Y[i0] ?? 0, bb = bx * bx + by * by;
    let fx = 0, fy = 0, ok = bb < 1e-24; // a row of (0, 0) all along the line stays (0, 0)
    if (!ok && n) {
      const a = pairAt(term, ts[i0]!);
      fx = (a.x * bx + a.y * by) / bb; fy = (a.y * bx - a.x * by) / bb;
      ok = true;
      // check two other positions against the direct sum
      for (const q of [Math.floor(n / 3), Math.floor((2 * n) / 3)]) {
        const d = pairAt(term, ts[q]!);
        const ex = X[q]! * fx - Y[q]! * fy - d.x, ey = X[q]! * fy + Y[q]! * fx - d.y;
        if (Math.hypot(ex, ey) > 1e-9 * (1 + lengthOf(d))) ok = false;
      }
    }
    if (ok) {
      for (let i = 0; i < n; i++) { const x = X[i]!, y = Y[i]!; SX[i] = SX[i]! + x * fx - y * fy; SY[i] = SY[i]! + x * fy + y * fx; }
      const s = rowBack[j]!;
      parts.push({ term, average: { x: (s.x * fx - s.y * fy) / m, y: (s.x * fy + s.y * fx) / m } });
    } else {
      // this term does not split: work it out directly
      let sx = 0, sy = 0;
      for (let i = 0; i < n; i++) {
        const d = pairAt(term, ts[i]!);
        SX[i] = SX[i]! + d.x; SY[i] = SY[i]! + d.y;
        sx += d.x * backX[i]! - d.y * backY[i]!; sy += d.x * backY[i]! + d.y * backX[i]!;
      }
      parts.push({ term, average: { x: sx / m, y: sy / m } });
    }
  }
  const stored: Pair[] = new Array(n), turned: Pair[] = new Array(n), soFar: Pair[] = new Array(n);
  let tx = 0, ty = 0;
  for (let i = 0; i < n; i++) {
    const px = SX[i]!, py = SY[i]!, rx = backX[i]!, ry = backY[i]!;
    const qx = px * rx - py * ry, qy = px * ry + py * rx;
    tx += qx; ty += qy;
    stored[i] = { x: px, y: py }; turned[i] = { x: qx, y: qy }; soFar[i] = { x: tx / (i + 1), y: ty / (i + 1) };
  }
  return { pulled: { ts, angles, stored, turned, soFar, average: n ? { x: tx / m, y: ty / m } : { x: 0, y: 0 } }, parts };
}

/** Whole numbers n that look the same as k when only N evenly spaced positions are used: n ≡ k
 *  (mod N), n ≠ k. The terms in the shape (with an amount) that land on k this way. */
export function landsOn(terms: Term[], k: number, N: number, axis: Axis = 'u'): Term[] {
  if (!isWhole(k) || N < 1) return [];
  return terms.filter((t) => {
    const n = lineNumber(t, axis);
    if (!isWhole(n) || lengthOf(t.amount) < 1e-12) return false;
    const d = Math.round(n - k);
    return d !== 0 && d % N === 0;
  });
}

/** Do n and k look the same with N positions? */
export function sameWithN(n: number, k: number, N: number): boolean {
  if (!isWhole(n) || !isWhole(k) || N < 1) return false;
  return Math.round(n - k) % N === 0;
}

/**
 * The turn at one position: back by k × A. `total` is k × A as written (A rounded to 0.1°, as it is
 * shown); `turns` the whole turns in it and `rest` what is left (0 ≤ rest < 360), both counted on
 * the size of the turn; `back` is false when k × A is below 0 (then the turn goes forward).
 */
export interface Turn { k: number; A: number; total: number; turns: number; rest: number; back: boolean }

const r1 = (v: number) => Math.round(v * 10) / 10;

export function turnOf(k: number, angle: number): Turn {
  const A = r1(angle);
  const total = r1(k * A);
  const size = Math.abs(total);
  let turns = Math.floor(size / 360 + 1e-9);
  let rest = r1(size - turns * 360);
  if (rest >= 360) { turns += 1; rest = 0; }
  return { k, A, total, turns, rest, back: total >= 0 };
}

/** Why "take it out" is not exact here, or null when it is. In order of what to say first. */
export type TakeOutBlock = 'no-close' | 'not-whole' | 'positions' | 'no-wrap' | 'fades' | 'other-number' | 'no-join' | 'nothing';

/**
 * Taking pattern k out is offered only when the test is exact: k is whole, every position is
 * averaged, the line's coordinate wraps, the shape's patterns do not fade, every term's other number
 * is 0, the line joins up, and the average is not (0, 0).
 */
export function takeOutBlock(
  shape: Shape, terms: Term[], axis: Axis, fixed: number, k: number, everyPosition: boolean, average: Pair,
): TakeOutBlock | null {
  const c = axis === 'u' ? shape.u : shape.v;
  const fades = fadesOn(shape);
  if (openForHalves(shape, terms, axis, fixed, k)) return 'no-close';
  if (!isWhole(k)) return 'not-whole';
  if (!everyPosition) return 'positions';
  if (!c.wraps) return 'no-wrap';
  if (fades) return 'fades';
  if (terms.some((t) => lengthOf(t.amount) > 1e-12 && otherNumber(t, axis) !== 0)) return 'other-number';
  if (!lineJoins(shape, terms, axis, fixed, k)) return 'no-join';
  if (lengthOf(average) < 1e-6) return 'nothing';
  return null;
}

/** Remove what the test found: every term whose number on this line is k. Returns what is left and
 *  what was taken out. */
export function takeOut(terms: Term[], k: number, axis: Axis = 'u'): { left: Term[]; taken: Term[] } {
  const taken = terms.filter((t) => lineNumber(t, axis) === k && lengthOf(t.amount) > 1e-12);
  const left = terms.filter((t) => !taken.includes(t));
  return { left, taken };
}

/** Put terms back: each one's amount is added to a term with the same two numbers, or it comes back
 *  as a term of its own (with the id `newId` gives). */
export function putBack(terms: Term[], back: Pick<Term, 'n' | 'm' | 'amount'>[], newId: () => string): Term[] {
  const out = terms.map((t) => ({ ...t }));
  for (const b of back) {
    const same = out.find((t) => t.n === b.n && t.m === b.m);
    if (same) same.amount = add(same.amount, b.amount);
    else out.push({ id: newId(), n: b.n, m: b.m, amount: { ...b.amount } });
  }
  return out;
}
