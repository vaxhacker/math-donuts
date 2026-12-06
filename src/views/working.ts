/* The right-triangle working, written out with the numbers (SPEC.md section 31, "The maths used"):
   the length of a pair and how its direction is read from x and y. Pure: words only, no DOM.

   The length is written as a check that can be done on a calculator
   ("3 × 3 + 4 × 4 = 25, and 5 × 5 = 25"), and the direction by which quarter the pair is in and the
   tan of the angle, never with calculus words. */

import { directionOf, fmtDeg, fmtNum, type Pair } from '../core';

/** A number inside a product: negative numbers in brackets, "(−0.1)". */
export const inProduct = (v: number): string => { const s = fmtNum(v); return s.startsWith('−') ? `(${s})` : s; };

/** "x × x + y × y = s, and L × L = s". */
export function lengthWorking(p: Pair): string {
  const sq = (v: number) => `${inProduct(v)} × ${inProduct(v)}`;
  const L = Math.hypot(p.x, p.y);
  return `${sq(p.x)} + ${sq(p.y)} = ${fmtNum(p.x * p.x + p.y * p.y)}, and ${sq(L)} = ${fmtNum(L * L)}`;
}

/** Which quarter of the graph paper the pair is in, and the degrees that quarter spans. */
export function quarterWords(p: Pair): string {
  if (p.x >= 0 && p.y >= 0) return 'right of and above (0, 0): between 0° and 90°';
  if (p.x < 0 && p.y >= 0) return 'left of and above (0, 0): between 90° and 180°';
  if (p.x < 0) return 'left of and below (0, 0): between 180° and 270°';
  return 'right of and below (0, 0): between 270° and 360°';
}

/** How the direction is read from x and y: "tan = y ÷ x = 1.59 ÷ (−0.1) = −15.9; left of and above
 *  (0, 0): between 90° and 180°, so 93.6°". */
export function directionWorking(p: Pair): string {
  const d = directionOf(p);
  if (d === null) return 'the pair is (0, 0): it has no direction';
  const xs = fmtNum(p.x), ys = fmtNum(p.y);
  if (xs === '0' || ys === '0') {
    // on an axis: no division needed (and none by 0)
    const where = xs === '0' ? (p.y > 0 ? 'straight up' : 'straight down') : (p.x > 0 ? 'straight right' : 'straight left');
    return `${xs === '0' ? 'x' : 'y'} is 0 (to 2 decimals): the pair points ${where}, ${fmtDeg(d)}`;
  }
  return `tan = y ÷ x = ${ys} ÷ ${inProduct(p.x)} = ${fmtNum(p.y / p.x)}; ${quarterWords(p)}, so ${fmtDeg(d)}`;
}
