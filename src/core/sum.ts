/* What is in the shape: a list of terms, each "amount × pattern n". The stored pair at a position
   is the sum of amount × pattern over the terms. */

import { add, mul, lengthOf, directionOf, ZERO, type Pair } from './pair';
import { wrapPosition, numberJoins, type Shape } from './shapes';
import { fmtNum, fmtDeg } from './format';

export interface Term {
  id: string;
  n: number;
  m: number;
  amount: Pair;
}

export function storedPair(shape: Shape, terms: Term[], u: number, v: number): Pair {
  let s: Pair = ZERO;
  for (const t of terms) s = add(s, mul(t.amount, shape.pattern(t.n, t.m, u, v)));
  return s;
}

/** One term's pair at a position: amount × pattern. */
export function termPair(shape: Shape, t: Term, u: number, v: number): Pair {
  return mul(t.amount, shape.pattern(t.n, t.m, u, v));
}

export const isWhole = (k: number): boolean => Math.abs(k - Math.round(k)) < 1e-9;

/**
 * Which wrapping coordinates fail to join up: the stored pairs either side of the 0° / 360° line
 * differ somewhere. Checked numerically along the whole line, so an amount of 0 on a "not whole"
 * number joins up fine.
 */
export function joinFailures(shape: Shape, terms: Term[]): { u: boolean; v: boolean } {
  const out = { u: false, v: false };
  const steps = 24;
  const near = (a: Pair, b: Pair) => lengthOf({ x: a.x - b.x, y: a.y - b.y }) < 1e-6;
  // From a position at the start of a wrapping coordinate, go once round it: the pair the rule gives
  // there, against the pair stored at the position that is (wrapPosition: today the start again).
  const joins = (start: { u: number; v: number }, du: number, dv: number) => {
    const s = wrapPosition(shape, start);
    const past = { u: s.u + du, v: s.v + dv };
    const back = wrapPosition(shape, past);
    return near(storedPair(shape, terms, past.u, past.v), storedPair(shape, terms, back.u, back.v));
  };
  const ru = shape.u.max - shape.u.min, rv = shape.v.max - shape.v.min;
  for (let i = 0; i <= steps; i++) {
    const fv = shape.v.min + (rv * i) / steps;
    const fu = shape.u.min + (ru * i) / steps;
    if (shape.u.wraps && !joins({ u: shape.u.min, v: fv }, ru, 0)) out.u = true;
    if (shape.v.wraps && !joins({ u: fu, v: shape.v.min }, 0, rv)) out.v = true;
  }
  return out;
}

/** What joinFailures depends on, for a part that keeps its answer: the list itself; but while a run
 *  is on and every number in it joins up on its own, only which numbers are in (a run turns the
 *  amounts and keeps the numbers, and whole numbers join up at any phase). Numbers that do not join
 *  up on their own may cancel at one phase and not at another: then the list itself, every step. */
export function joinKey(shape: Shape, terms: Term[], running: boolean): unknown {
  if (!running || !terms.every((t) => numberJoins(shape, t.n) && isWhole(t.m))) return terms;
  return terms.map((t) => `${t.n},${t.m},${lengthOf(t.amount) > 0 ? 1 : 0}`).join(' ');
}

/** "pattern 3", or "pattern (3, 1)" where the shape uses a second number and it is not 0. */
export function patternName(shape: Shape, t: Pick<Term, 'n' | 'm'>): string {
  if (shape.m !== 'unused' && t.m !== 0) return `pattern (${fmtNum(t.n)}, ${fmtNum(t.m)})`;
  return `pattern ${fmtNum(t.n)}`;
}

/** Amount written for the sum: "2" for a plain amount, or "length 2 at 90°" when the amount is a pair
 *  with a direction (after an operation). A plain negative amount is "length 1 at 180°". */
export function amountName(a: Pair): string {
  if (Math.abs(a.y) < 1e-12 && a.x >= 0) return fmtNum(a.x);
  const d = directionOf(a);
  return `length ${fmtNum(lengthOf(a))} at ${d === null ? '0°' : fmtDeg(d)}`;
}

/** Is this amount a plain number 0 or more (no direction)? */
export const isPlainAmount = (a: Pair): boolean => Math.abs(a.y) < 1e-12 && a.x >= 0;

/** The whole thing written out: "2 × pattern 1 + 1 × pattern 3". Empty string for no terms. */
export function writeSum(shape: Shape, terms: Term[]): string {
  return terms.map((t) => `${amountName(t.amount)} × ${patternName(shape, t)}`).join(' + ');
}
