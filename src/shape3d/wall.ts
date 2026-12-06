/* Relief Direction's wall upright and on the 0° line (SPEC.md section 55.1), the pure part.

   The relief value v (direction ÷ 360, 0 to under 1) is known at every mesh point. A mesh edge is a
   cut edge when its two ends' values differ by more than 0.5: on the short way between them the
   direction passes 360° → 0°. The 0° line crosses it at t = (1 − v_high) ÷ ((1 − v_high) + v_low) from
   the high end. A cell with exactly two cut edges is a wall cell: the line runs through it from one
   crossing to the other. (One or three cut edges: a pit is in the cell; four: two walls. Both are left
   as they are.)

   Every corner of a wall cell is moved onto that cell's piece of the line, to the nearest point of it
   in mesh coordinates (the nearest of all, when it is a corner of several wall cells). A corner on the
   high side (v ≥ 0.5) then stands at the top of the wall, one on the low side at its foot; the engine
   reads the true shape and its normal there and pushes it by the push of value 1 or 0. All four
   corners of a wall cell stand on the line, so the cell is an upright curtain whose top edge and foot
   follow the line, and nothing else (lines, labels, the dot, picking) needs to know: it reads the
   moved mesh as it reads the mesh now.

   Grid layout: (NU + 1) × (NV + 1) points, row by row, point (i, j) at j × (NU + 1) + i. Where the
   shape joins up along a coordinate, the last column (row) is the same positions as the first: a
   corner there and its twin take the same move. Pure: no three.js. */

/** One corner to move: the mesh points it stands for (it and its twin across a join), the place on the
 *  line in mesh coordinates, and whether it goes to the top of the wall (value 1) or its foot (0). */
export interface WallMove { ks: number[]; fi: number; fj: number; top: boolean }

/** Is the edge from value a to value b cut by the 0° line? */
export const isCut = (a: number, b: number): boolean => Math.abs(a - b) > 0.5;

/** Where the 0° line crosses a cut edge, from its high end: t = (1 − v_high) ÷ ((1 − v_high) + v_low). */
export function crossT(vHigh: number, vLow: number): number {
  const up = 1 - vHigh, s = up + vLow;
  return s > 0 ? up / s : 0.5;
}

/** The nearest point to (x, y) on the segment (ax, ay) – (bx, by), and its squared distance. */
export function nearestOnSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): { x: number; y: number; d2: number } {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  const px = ax + t * dx, py = ay + t * dy;
  return { x: px, y: py, d2: (x - px) ** 2 + (y - py) ** 2 };
}

/**
 * Which corners move where. `v`: the value at every mesh point (direction ÷ 360, 0 to under 1).
 * `wrapU`, `wrapV`: the shape joins up along that coordinate (its last column, row, is its first).
 */
export function wallMoves(v: ArrayLike<number>, NU: number, NV: number, wrapU: boolean, wrapV: boolean): WallMove[] {
  const W = NU + 1, count = W * (NV + 1);
  // a mesh point and its twins across the joins: one name for all of them (the lowest index)
  const canon = (i: number, j: number) => (wrapV && j === NV ? 0 : j) * W + (wrapU && i === NU ? 0 : i);
  if (bestD.length < count) { bestD = new Float64Array(count); bestI = new Float64Array(count); bestJ = new Float64Array(count); }
  bestD.fill(Infinity, 0, count);
  const touched: number[] = [];
  const ci = [0, 0, 0, 0], cj = [0, 0, 0, 0], cv = [0, 0, 0, 0], cross = [0, 0, 0, 0];
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const v0 = v[j * W + i]!, v1 = v[j * W + i + 1]!, v2 = v[(j + 1) * W + i + 1]!, v3 = v[(j + 1) * W + i]!;
      // a corner with no direction (the pair (0, 0): a pit) leaves the cell as it is
      if (Number.isNaN(v0 + v1 + v2 + v3)) continue;
      // most cells hold no wall: two cut edges or none is the quick test
      const n = (isCut(v0, v1) ? 1 : 0) + (isCut(v1, v2) ? 1 : 0) + (isCut(v2, v3) ? 1 : 0) + (isCut(v3, v0) ? 1 : 0);
      if (n !== 2) continue; // no wall, a pit (one or three), or two walls (four)
      // corners round the cell: (i, j), (i+1, j), (i+1, j+1), (i, j+1); edge e joins corner e and e + 1
      ci[0] = i; ci[1] = i + 1; ci[2] = i + 1; ci[3] = i;
      cj[0] = j; cj[1] = j; cj[2] = j + 1; cj[3] = j + 1;
      cv[0] = v0; cv[1] = v1; cv[2] = v2; cv[3] = v3;
      let m = 0;
      for (let e = 0; e < 4; e++) {
        const a = cv[e]!, b = cv[(e + 1) % 4]!;
        if (!isCut(a, b)) continue;
        const hi = a >= b ? e : (e + 1) % 4, lo = hi === e ? (e + 1) % 4 : e;
        const t = crossT(cv[hi]!, cv[lo]!);
        cross[m++] = ci[hi]! + t * (ci[lo]! - ci[hi]!);
        cross[m++] = cj[hi]! + t * (cj[lo]! - cj[hi]!);
      }
      for (let c = 0; c < 4; c++) {
        const p = nearestOnSegment(ci[c]!, cj[c]!, cross[0]!, cross[1]!, cross[2]!, cross[3]!);
        const k = canon(ci[c]!, cj[c]!);
        if (bestD[k] === Infinity) touched.push(k);
        if (p.d2 < bestD[k]!) { bestD[k] = p.d2; bestI[k] = p.x; bestJ[k] = p.y; }
      }
    }
  }
  const out: WallMove[] = [];
  for (const k of touched) {
    const i = k % W, j = (k - i) / W;
    const ks = [k];
    if (wrapU && i === 0) ks.push(j * W + NU);
    if (wrapV && j === 0) ks.push(NV * W + i);
    if (wrapU && wrapV && i === 0 && j === 0) ks.push(NV * W + NU);
    out.push({ ks, fi: bestI[k]!, fj: bestJ[k]!, top: v[k]! >= 0.5 });
  }
  return out;
}
let bestD = new Float64Array(0), bestI = new Float64Array(0), bestJ = new Float64Array(0);

/** A point of the grid at fractional (fi, fj): the four points round it blended (as the engine's
 *  contour lines read the surface). `out` gets [x, y, z]. */
export function blendAt(P: ArrayLike<number>, NU: number, NV: number, fi: number, fj: number, out: number[]): number[] {
  const W = NU + 1;
  const i0 = Math.max(0, Math.min(NU - 1, Math.floor(fi))), j0 = Math.max(0, Math.min(NV - 1, Math.floor(fj)));
  const a = fi - i0, b = fj - j0;
  const ks = [j0 * W + i0, j0 * W + i0 + 1, (j0 + 1) * W + i0, (j0 + 1) * W + i0 + 1];
  const ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
  out[0] = 0; out[1] = 0; out[2] = 0;
  for (let t = 0; t < 4; t++) {
    const k = ks[t]! * 3, w = ws[t]!;
    out[0] += P[k]! * w; out[1] += P[k + 1]! * w; out[2] += P[k + 2]! * w;
  }
  return out;
}

/* ---- the engine's calls ---- */

import { reliefHeld, reliefPush, RELIEF_AXIS_HOLD } from './relief';
import type { ShapeId } from '../core';

let vals = new Float64Array(0);
let unmoved = new Float32Array(0);
let lastCount = -1;
const tmpP: number[] = [0, 0, 0], tmpN: number[] = [0, 0, 0];

/** The buffer the engine's push loop fills with each mesh point's relief value (direction ÷ 360),
 *  so `standWall` does not work it out again. */
export function wallValues(count: number): Float64Array {
  if (vals.length < count) vals = new Float64Array(count);
  return vals;
}

/** The place a point on the true shape at fractional (fi, fj), pushed by `d` along its normal. */
function placeAt(base: ArrayLike<number>, baseN: ArrayLike<number>, NU: number, NV: number, fi: number, fj: number, shapeId: ShapeId, d: number, out: number[]): number[] {
  blendAt(base, NU, NV, fi, fj, tmpP);
  blendAt(baseN, NU, NV, fi, fj, tmpN);
  const l = Math.hypot(tmpN[0]!, tmpN[1]!, tmpN[2]!) || 1;
  if (RELIEF_AXIS_HOLD[shapeId] && d) d = reliefHeld(shapeId, d, Math.hypot(tmpP[0]!, tmpP[1]!));
  out[0] = tmpP[0]! + (tmpN[0]! / l) * d; out[1] = tmpP[1]! + (tmpN[1]! / l) * d; out[2] = tmpP[2]! + (tmpN[2]! / l) * d;
  return out;
}

/** Stand relief Direction's wall upright on the 0° line, after the mesh has been pushed as usual
 *  (`wallValues` filled by that loop): move the corners of every wall cell (`wallMoves`) onto the
 *  line, at the push of value 1 (top) or 0 (foot), read off the true shape (`base`, `baseN`) there.
 *  A mesh point whose pair is (0, 0) (a pit) has no direction: a cell with one is left as it is.
 *  The places before the move are kept for the mesh lines (`wallMeshSegs`). Returns how many mesh
 *  points moved. */
export function standWall(
  shapeId: ShapeId, size: number, wrapU: boolean, wrapV: boolean,
  sx: ArrayLike<number>, sy: ArrayLike<number>, base: ArrayLike<number>, baseN: ArrayLike<number>, pos: Float32Array,
  NU: number, NV: number,
): number {
  const count = (NU + 1) * (NV + 1);
  const v = wallValues(count);
  for (let k = 0; k < count; k++) if (sx[k]! * sx[k]! + sy[k]! * sy[k]! < 1e-18) v[k] = NaN;
  if (unmoved.length < count * 3) unmoved = new Float32Array(count * 3);
  unmoved.set(pos.subarray(0, count * 3));
  lastCount = count;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const moves = wallMoves(v, NU, NV, wrapU, wrapV);
  const top = reliefPush(shapeId, size, 1);
  let n = 0;
  const p: number[] = [0, 0, 0];
  for (const m of moves) {
    placeAt(base, baseN, NU, NV, m.fi, m.fj, shapeId, m.top ? top : 0, p);
    for (const k of m.ks) { pos[k * 3] = p[0]!; pos[k * 3 + 1] = p[1]!; pos[k * 3 + 2] = p[2]!; n++; }
  }
  // a test's record of each call (only when a test has set window.__wallFrames to an array): when, how
  // long, and every corner moved, as [point, fi, fj, top]
  const rec = (globalThis as { __wallFrames?: unknown[] }).__wallFrames;
  if (rec) rec.push({ t: t0, ms: performance.now() - t0, NU, NV, moves: moves.map((m) => [m.ks[0]!, m.fi, m.fj, m.top ? 1 : 0]) });
  return n;
}

/**
 * The grey mesh lines with the wall stood up (SPEC 55.1): each line through the places its points had
 * before the move, so it stays straight; where an edge of it is a cut edge, in three pieces: from the
 * high end to the crossing at the top of the wall, straight down the wall to the crossing at its foot,
 * then on to the low end. `edges`: the mesh edges the lines are made of, as pairs of point indices.
 * Lifted off the surface by `lift` along `nrm`. Null when `standWall` has not run for this mesh.
 */
export function wallMeshSegs(
  edges: ArrayLike<number>, NU: number, NV: number, nrm: ArrayLike<number>, lift: number,
  base: ArrayLike<number>, baseN: ArrayLike<number>, shapeId: ShapeId, size: number,
): Float32Array | null {
  const W = NU + 1;
  if (lastCount !== W * (NV + 1)) return null;
  const out: number[] = [];
  const pt = (k: number) => out.push(unmoved[k * 3]! + nrm[k * 3]! * lift, unmoved[k * 3 + 1]! + nrm[k * 3 + 1]! * lift, unmoved[k * 3 + 2]! + nrm[k * 3 + 2]! * lift);
  const top = reliefPush(shapeId, size, 1);
  const a: number[] = [0, 0, 0], b: number[] = [0, 0, 0];
  for (let e = 0; e < edges.length; e += 2) {
    const k1 = edges[e]!, k2 = edges[e + 1]!;
    const v1 = vals[k1]!, v2 = vals[k2]!;
    if (!isCut(v1, v2)) { pt(k1); pt(k2); continue; }
    const hi = v1 >= v2 ? k1 : k2, lo = hi === k1 ? k2 : k1;
    const t = crossT(vals[hi]!, vals[lo]!);
    const ih = hi % W, jh = (hi - ih) / W, il = lo % W, jl = (lo - il) / W;
    const fi = ih + t * (il - ih), fj = jh + t * (jl - jh);
    placeAt(base, baseN, NU, NV, fi, fj, shapeId, top + lift, a);
    placeAt(base, baseN, NU, NV, fi, fj, shapeId, lift, b);
    pt(hi); out.push(a[0]!, a[1]!, a[2]!);
    out.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!);
    out.push(b[0]!, b[1]!, b[2]!); pt(lo);
  }
  return new Float32Array(out);
}
