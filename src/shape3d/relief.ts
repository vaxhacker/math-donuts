/* The relief rule, in one place (SPEC.md sections 6 and 32): how far a position is pushed off the
   true shape. The engine moves the mesh by it; the maths box (section 33.2) writes it out with the
   white dot's numbers. Pure: no three.js here, so it can be tested and used anywhere. */

import { SHAPES, directionOf, roundFlips, type ShapeId } from '../core';

/** What relief can be worked from (the store's Relief without 'none'). */
export type ReliefOf = 'x' | 'y' | 'length' | 'direction';

/** Largest relief push per shape: below the tube's thickness, so the surface never folds through itself. */
export const RELIEF_LIMIT: Record<ShapeId, number> = {
  donut: 0.3, tube: 0.38, sheet: 0.42, disc: 0.42, saddle: 0.42, saddleinv: 0.42, sphere: 0.45, mobius: 0.3,
  conoid: 0.42, conoid3: 0.42, horn: 0.3,
};

/** Shapes that meet the upright axis at a place where "up" is not one direction (SPEC.md section 44.2):
 *  the conoids' pole, a straight piece of line where the surface turns round (and passes through
 *  itself), and the horn torus's point, where every A meets. Pushed along its up, the surface would
 *  fold or tear there, so the push is held near the axis (`reliefHeld`): never more than k × (the
 *  distance from the axis)^p, from [k, p] here (null: no hold).
 *  - Horn torus, 0.8 × distance: every position stays on its own side of the axis.
 *  - Conoids, k × distance²: along the two lines of greatest height and least height (every line, with
 *    three folds) the surface is bent tighter the nearer the pole, its bend about 0.5 × distance²
 *    across (0.22 × distance² with three folds); a push deeper than that folds the relief surface
 *    through itself. With these values no triangle of the relief mesh turns over at size 3 (checked on
 *    the opening list and on pattern 0 at amount 2, relief x, y and Length). */
export const RELIEF_AXIS_HOLD: Record<ShapeId, [number, number] | null> = {
  donut: null, tube: null, sheet: null, disc: null, saddle: null, saddleinv: null, sphere: null, mobius: null,
  conoid: [0.4, 2], conoid3: [0.18, 2], horn: [0.8, 1],
};

/** The push after the hold near the axis: `d` itself on every shape without one; on a shape with one
 *  (RELIEF_AXIS_HOLD), eased so it is never more than the cap k × axisDist^p, where `axisDist` is the
 *  position's distance from the upright axis on the true shape: 0 at the pole or the point, and within
 *  a quarter of a percent of `d` where the cap is four times the push.
 *  (d ÷ (1 + (d ÷ cap)⁴)^¼: smooth, and never past the cap.) */
export function reliefHeld(shapeId: ShapeId, d: number, axisDist: number): number {
  const h = RELIEF_AXIS_HOLD[shapeId];
  if (!h || d === 0) return d;
  const cap = reliefCap(shapeId, axisDist);
  if (cap <= 0) return 0;
  const q = d / cap, q2 = q * q;
  return d / Math.sqrt(Math.sqrt(1 + q2 * q2));
}

/** The most a push may be at this distance from the axis (Infinity on a shape without a hold). */
export function reliefCap(shapeId: ShapeId, axisDist: number): number {
  const h = RELIEF_AXIS_HOLD[shapeId];
  return h ? h[0] * Math.pow(axisDist, h[1]) : Infinity;
}

/** The hold written out: "0.8 × distance", "0.4 × distance²". Empty without one. */
export function reliefCapText(shapeId: ShapeId): string {
  const h = RELIEF_AXIS_HOLD[shapeId];
  return h ? `${h[0]} × distance${h[1] === 2 ? '²' : ''}` : '';
}

/** The distance of a position from the upright axis, on the true shape. */
export function axisDistance(shapeId: ShapeId, u: number, v: number): number {
  const p = SHAPES[shapeId].point(u, v);
  return Math.hypot(p[0], p[1]);
}

/** The push for size 1 and a value of 1, before the easing. */
export const RELIEF_STEP = 0.11;
/** A value is held within ± this before the push is worked out. */
export const RELIEF_HOLD = 1.5;

const hold = (v: number) => Math.max(-RELIEF_HOLD, Math.min(RELIEF_HOLD, v));

/** The value relief works from at one position, from the stored pair (x, y) there.
 *
 *  x or y: that part of the pair, held within ±1.5.
 *  Length, on every shape but the Möbius strip: (length − 1), held within ±1.5, so a single pattern
 *  (length 1 everywhere) leaves the shape as it is, a pit dips and a peak rises.
 *  Length, on the Möbius strip (section 32): length ÷ maxLen, 0 to 1. The strip has no up or down,
 *  so relief makes it thick; a pit must close the band up, not open it, so the value there is 0.
 *
 *  Direction (section 55): direction ÷ 360, from 0 to just under 1, so 0° stays on the grey mesh and
 *  359° is a whole storey up. The pair (0, 0) has no direction: 0. A direction within 0.001° of 360°
 *  counts as 0°, so a flat part at 0° is not thrown between the foot and the top by rounding (pattern
 *  0 alone; the last mesh column of a shape that joins up). Nothing to hold: it is under 1 already.
 *
 *  `maxLen`: the largest length on the shape, or 1 if that is smaller (what the Length paint divides by). */
export function reliefValue(shapeId: ShapeId, relief: ReliefOf, x: number, y: number, maxLen: number): number {
  if (relief === 'direction') return directionValue(x, y);
  if (relief === 'x') return hold(x);
  if (relief === 'y') return hold(y);
  const len = Math.sqrt(x * x + y * y);
  if (roundFlips(SHAPES[shapeId])) return len / Math.max(1, maxLen);
  return hold(len - 1);
}

/** Within this of 360° a direction counts as 0° (relief Direction). */
export const DIRECTION_SEAM = 0.001;
/** Relief Direction's value: direction ÷ 360, 0 for the pair (0, 0) and within DIRECTION_SEAM of 360°. */
export function directionValue(x: number, y: number): number {
  const d = directionOf({ x, y });
  if (d === null || 360 - d < DIRECTION_SEAM) return 0;
  return d / 360;
}

/** How far the position is moved along the surface's normal: size × 0.11 × value, eased off so it
 *  never passes the shape's limit. On the Möbius strip the surface is drawn at +push and at −push
 *  (its two faces), so the band is 2 × |push| thick there. */
export function reliefPush(shapeId: ShapeId, size: number, value: number): number {
  const lim = RELIEF_LIMIT[shapeId];
  return lim * Math.tanh((size * RELIEF_STEP * value) / lim);
}

/* The same push for every corner of the mesh, on every step of a run: tanh from a table (4096 steps
   up to 6, straight lines between; off by less than 3 in ten million, far under a pixel). Math.tanh
   itself was the largest single cost of a step with relief on the finest mesh. */
export const TANH_TOP = 6, TANH_STEPS = 4096;
export const TANH_TABLE = (() => {
  const t = new Float64Array(TANH_STEPS + 2);
  for (let i = 0; i < t.length; i++) t[i] = Math.tanh((i * TANH_TOP) / TANH_STEPS);
  return t;
})();
export function tanhFast(x: number): number {
  const a = x < 0 ? -x : x;
  if (!(a < TANH_TOP)) return x < 0 ? -1 : x > 0 ? 1 : x;
  const f = a * (TANH_STEPS / TANH_TOP), i = f | 0;
  const v = TANH_TABLE[i]! + (TANH_TABLE[i + 1]! - TANH_TABLE[i]!) * (f - i);
  return x < 0 ? -v : v;
}
/** reliefPush for the mesh's own loops (see TANH_TABLE). */
export function reliefPushFast(lim: number, size: number, value: number): number {
  return lim * tanhFast((size * RELIEF_STEP * value) / lim);
}
