/* How many steps the 3D mesh takes along each coordinate, and the patterns worked out as one factor
   along each coordinate (SPEC.md section 24). No three.js here, so it can be tested on its own.

   A pattern that goes round n times along a coordinate needs at least MESH_STEPS_PER_CYCLE mesh steps
   for each time round, or the mesh shows a slower pattern that is not there. The mesh therefore takes
   its size from what is in the shape, in a few fixed sizes. Angle sizes are multiples of 24 and
   distance sizes multiples of 12, so the mesh lines (every 15° or every 1/12) still fall on grid lines.

   Every pattern on every shape is a factor that depends only on the first coordinate times one that
   depends only on the second:
     donut   cis(n·A) · cis(m·B)
     tube    cis(n·A) · cis(m·360·h)
     sheet   cis(n·360·x) · cis(m·360·y)
     disc family (disc, saddle, inverted saddle, the two conoids)   cis(n·A) · r^|n|
     (the horn torus is the donut family: its patterns are the donut's)
     sphere  cis(n·A) · (sin T)^|n|
     Möbius strip   cis(n·A) · (2·s − 1) for a half number, cis(n·A) · 1 for any other
   so the sum over many terms costs one pass along each coordinate per term, then a few multiplies per
   corner for each distinct second factor. The factors depend only on the shape's family. */

import { SHAPES, isHalf, spreadField, spreadRange, spreadWalk, type ShapeId, type Term, type Spread, type DotSpread } from '../core';
import { MESH_STEPS_PER_CYCLE } from '../core/limits';

const familyOf = (id: ShapeId) => SHAPES[id].family;
/** The patterns have a second number (the donut, tube and sheet families). */
const hasSecond = (id: ShapeId) => SHAPES[id].m !== 'unused';

/** Today's mesh (the opening state uses exactly this): [steps along u, steps along v]. */
export const GRID: Record<ShapeId, [number, number]> = {
  donut: [240, 96],
  tube: [168, 60],
  sheet: [120, 120],
  disc: [240, 72],
  saddle: [240, 72],
  saddleinv: [240, 72],
  sphere: [240, 120],
  mobius: [240, 24],
  conoid: [240, 72],
  conoid3: [240, 72],
  // 96 steps round the tube put B = 180°, where every A meets, on a grid row (so do 240, 480, 960)
  horn: [240, 96],
};

/** The fixed sizes each coordinate may take, smallest (today's) first. */
export const SIZES: Record<ShapeId, [number[], number[]]> = {
  donut: [[240, 480, 960], [96, 240, 480, 960]],
  tube: [[168, 240, 480, 960], [60, 120, 240]],
  sheet: [[120, 240, 480, 960], [120, 240, 480, 960]],
  // r^|n| rises from almost 0 to 1 over the last 1/|n| of the radius: 1.5 steps per |n| is plenty,
  // and 144 is the most it ever needs for numbers up to 99 (it is not a cycle, so never a false pattern).
  disc: [[240, 480, 960], [72, 144]],
  saddle: [[240, 480, 960], [72, 144]],
  saddleinv: [[240, 480, 960], [72, 144]],
  // (sin T)^|n| narrows to a band about 1/√|n| radians wide: 120 steps over 180° keep 4 steps across
  // it for |n| up to 99.
  sphere: [[240, 480, 960], [120]],
  // across the strip a pattern is 1, or the straight line 2·s − 1 (a half number): never a cycle, so
  // 24 steps (two to each mesh line every 1/12) are always enough
  mobius: [[240, 480, 960], [24]],
  conoid: [[240, 480, 960], [72, 144]],
  conoid3: [[240, 480, 960], [72, 144]],
  horn: [[240, 480, 960], [96, 240, 480, 960]],
};

export interface MeshSize {
  NU: number;
  NV: number;
  /** Times round along each coordinate of the fastest pattern in the list. */
  cyclesU: number;
  cyclesV: number;
  /** The largest size is still too few steps for the fastest pattern along that coordinate. */
  shortU: boolean;
  shortV: boolean;
}

const pick = (sizes: number[], need: number): [number, boolean] => {
  for (const s of sizes) if (s >= need) return [s, false];
  return [sizes[sizes.length - 1]!, true];
};

/** On Rings (SPEC 58.6) the second coordinate may need more steps than any stripe does: these are its
 *  sizes there (the first coordinate's are the same as on Stripes). */
export const RING_SIZES_V: Record<ShapeId, number[]> = {
  donut: [96, 240, 480, 960],
  tube: [60, 120, 240, 480],
  sheet: [120, 240, 480, 960],
  disc: [72, 144, 288, 480],
  saddle: [72, 144, 288, 480],
  saddleinv: [72, 144, 288, 480],
  sphere: [120, 240, 480],
  mobius: [24, 48, 96, 192],
  conoid: [72, 144, 288, 480],
  conoid3: [72, 144, 288, 480],
  horn: [96, 240, 480, 960],
};

/** The mesh on a spread round the white dot (SPEC 58.6, 60.6): the fastest number n goes round about
 *  n × (the most g changes along a coordinate ÷ 360°) times along it (rings.ts spreadWalk; on Rings
 *  ringWalk). Where the second coordinate is a single size on Stripes, today's size stays the least. */
function ringMeshSize(id: ShapeId, terms: readonly Pick<Term, 'n' | 'm'>[], spread: DotSpread): MeshSize {
  let most = 0;
  for (const t of terms) most = Math.max(most, Math.abs(t.n));
  const walk = spreadWalk(spread, SHAPES[id]);
  const cu = (most * walk.u) / 360, cv = (most * walk.v) / 360;
  const [NU, shortU] = pick(SIZES[id][0], Math.ceil(MESH_STEPS_PER_CYCLE * cu));
  const [NV, shortV] = pick(RING_SIZES_V[id], Math.ceil(MESH_STEPS_PER_CYCLE * cv));
  return { NU, NV, cyclesU: cu, cyclesV: cv, shortU, shortV };
}

/** The mesh for a list of terms: along each coordinate at least MESH_STEPS_PER_CYCLE steps for each
 *  time the fastest pattern goes round, never fewer than today's GRID, in the fixed SIZES. Every term in
 *  the list counts, even one at amount 0 (one easing in or out), so the size does not flip back and
 *  forth during an ease. */
export function meshSize(id: ShapeId, terms: readonly Pick<Term, 'n' | 'm'>[], spread: Spread = 'stripes'): MeshSize {
  if (spread !== 'stripes') return ringMeshSize(id, terms, spread);
  let cu = 0, cv = 0;
  const usesM = hasSecond(id);
  for (const t of terms) {
    cu = Math.max(cu, Math.abs(t.n));
    if (usesM) cv = Math.max(cv, Math.abs(t.m));
  }
  const [su, sv] = SIZES[id];
  const [NU, shortU] = pick(su, Math.ceil(MESH_STEPS_PER_CYCLE * cu));
  let NV: number, shortV = false;
  if (usesM) [NV, shortV] = pick(sv, Math.ceil(MESH_STEPS_PER_CYCLE * cv));
  else if (familyOf(id) === 'disc') NV = pick(sv, Math.ceil(1.45 * cu))[0];
  else NV = sv[0]!;
  return { NU, NV, cyclesU: cu, cyclesV: usesM ? cv : 0, shortU, shortV };
}

/** How many level lines `step` apart cross the busiest row (along u) or column (along v) of a
 *  (nu + 1) × (nv + 1) field, from a sample of rows and columns. */
export function contourCrossings(field: ArrayLike<number>, nu: number, nv: number, step: number): number {
  const W = nu + 1;
  let most = 0;
  const rowStep = Math.max(1, Math.floor(nv / 24)), colStep = Math.max(1, Math.floor(nu / 48));
  // a row that lies along a level (the Möbius strip's middle line, length exactly 1 there) wobbles in
  // the last digits of its 32-bit numbers: a hair of slack keeps that from counting as crossings
  const band = (v: number) => Math.floor(v / step + 1e-6);
  for (let j = 0; j <= nv; j += rowStep) {
    let c = 0, prev = band(field[j * W]!);
    for (let i = 1; i <= nu; i++) { const b = band(field[j * W + i]!); c += Math.abs(b - prev); prev = b; }
    if (c > most) most = c;
  }
  for (let i = 0; i <= nu; i += colStep) {
    let c = 0, prev = band(field[i]!);
    for (let j = 1; j <= nv; j++) { const b = band(field[j * W + i]!); c += Math.abs(b - prev); prev = b; }
    if (c > most) most = c;
  }
  return most;
}

/** The second factors of two terms are the same (so their first factors can be added first). */
export function secondKey(id: ShapeId, n: number, m: number): number {
  // on the Möbius strip there are only two second factors: 1, or (2·s − 1) for a half number
  const family = familyOf(id);
  if (family === 'strip') return isHalf(n) ? 1 : 0;
  // (asked of the family, as secondFactor does, not of `m: 'unused'`: since SPEC 66 no shape offers a
  // second number, and keyed by |n| the donut, the tube and the sheet made one group for every row and
  // lost the one-row path: 1 to 99 summed about 20 times slower)
  return family === 'donut' || family === 'tube' || family === 'sheet' ? m : Math.abs(n);
}

const D2R = Math.PI / 180;
/** cis(d) into out[i] (exact at multiples of 90°, as the shared cis), without making an object. */
function cisInto(d: number, ox: Float64Array, oy: Float64Array, i: number) {
  const r = ((d % 360) + 360) % 360;
  if (r === 0) { ox[i] = 1; oy[i] = 0; } else if (r === 90) { ox[i] = 0; oy[i] = 1; }
  else if (r === 180) { ox[i] = -1; oy[i] = 0; } else if (r === 270) { ox[i] = 0; oy[i] = -1; }
  else { ox[i] = Math.cos(d * D2R); oy[i] = Math.sin(d * D2R); }
}

/** The first factor of pattern (n, m) at each u: written into fx, fy. */
export function firstFactor(id: ShapeId, n: number, us: ArrayLike<number>, fx: Float64Array, fy: Float64Array): void {
  const k = familyOf(id) === 'sheet' ? 360 * n : n;
  for (let i = 0; i < us.length; i++) cisInto(k * us[i]!, fx, fy, i);
}

/** The second factor of pattern (n, m) at each v: written into gx, gy (gy is 0 where it is a plain
 *  number). Returns true when every gy is 0. */
export function secondFactor(id: ShapeId, n: number, m: number, vs: ArrayLike<number>, gx: Float64Array, gy: Float64Array): boolean {
  const family = familyOf(id);
  switch (family) {
    case 'donut':
    case 'tube':
    case 'sheet': {
      const k = family === 'donut' ? m : 360 * m;
      for (let j = 0; j < vs.length; j++) cisInto(k * vs[j]!, gx, gy, j);
      return m === 0;
    }
    case 'disc': {
      const a = Math.abs(n);
      for (let j = 0; j < vs.length; j++) { gx[j] = Math.pow(vs[j]!, a); gy[j] = 0; }
      return true;
    }
    case 'sphere': {
      const a = Math.abs(n);
      for (let j = 0; j < vs.length; j++) {
        const T = vs[j]!;
        // the same exact zero at the poles as the shape's own pattern
        const s = T % 180 === 0 ? 0 : Math.max(0, Math.sin((T * Math.PI) / 180));
        gx[j] = Math.pow(s, a); gy[j] = 0;
      }
      return true;
    }
    case 'strip': {
      const half = isHalf(n);
      for (let j = 0; j < vs.length; j++) { gx[j] = half ? 2 * vs[j]! - 1 : 1; gy[j] = 0; }
      return true;
    }
  }
}

/** Outward normals of the Möbius strip's two faces drawn as a band (SPEC.md section 32), from where the
 *  corners are now: the first face's corners in P[0 … count), the second's in P[count … 2·count), each
 *  a (NU + 1) × (NV + 1) grid of the same positions (u fastest). Across the 0° line each face carries on
 *  as the other face on the mirrored row ((360°, s) is (0°, 1 − s)), so the neighbour of a face's end
 *  column is the other face's second column on that row: the shading runs on across the join with no
 *  line, and two corners that meet there get the same normal. `outward` is the shape's: the first face's
 *  normal is outward × (along u) × (along v); the second face's points the other way. Only the two
 *  faces are written (anything after them in N, such as a rim, is left alone). */
export function bandNormals(P: ArrayLike<number>, N: Float32Array, NU: number, NV: number, outward: 1 | -1): void {
  const W = NU + 1, count = W * (NV + 1);
  for (let f = 0; f < 2; f++) {
    const off = f * count, g = (1 - f) * count;
    const sign = f === 0 ? outward : -outward;
    for (let j = 0; j <= NV; j++) {
      const jp = Math.min(NV, j + 1), jm = Math.max(0, j - 1);
      for (let i = 0; i <= NU; i++) {
        const ip = i < NU ? off + j * W + i + 1 : g + (NV - j) * W + 1;
        const im = i > 0 ? off + j * W + i - 1 : g + (NV - j) * W + NU - 1;
        const a = ip * 3, b = im * 3, c = (off + jp * W + i) * 3, d = (off + jm * W + i) * 3;
        const ux = P[a]! - P[b]!, uy = P[a + 1]! - P[b + 1]!, uz = P[a + 2]! - P[b + 2]!;
        const vx = P[c]! - P[d]!, vy = P[c + 1]! - P[d + 1]!, vz = P[c + 2]! - P[d + 2]!;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const s = sign / (Math.hypot(nx, ny, nz) || 1);
        const k = (off + j * W + i) * 3;
        N[k] = nx * s; N[k + 1] = ny * s; N[k + 2] = nz * s;
      }
    }
  }
}

interface Factor { x: Float64Array; y: Float64Array; real: boolean }

/** Scratch space for sumPatterns, kept between calls on one grid, so a repaint allocates nothing once
 *  warm. The one-coordinate factors are kept by number (a few kB each, at most FACTOR_CACHE of them),
 *  so an ease, which repaints every frame, does no trigonometry at all. */
export interface SumScratch {
  id: ShapeId | null; W: number; H: number;
  first: Map<number, Factor>;
  second: Map<number, Factor>;
  groups: { key: number; Fx: Float64Array; Fy: Float64Array; g: Factor }[];
}

const FACTOR_CACHE = 512;
/** A second factor below this (r^|n| near the disc's centre, (sin T)^|n| near the poles, for a large n)
 *  adds less than the surface's own number precision (it is stored as 32-bit floats): it is skipped. */
const NEGLIGIBLE = 1e-8;

export function makeScratch(): SumScratch {
  return { id: null, W: -1, H: -1, first: new Map(), second: new Map(), groups: [] };
}

function cached(map: Map<number, Factor>, key: number, len: number, fill: (f: Factor) => void): Factor {
  let f = map.get(key);
  if (f) return f;
  if (map.size >= FACTOR_CACHE) map.clear();
  f = { x: new Float64Array(len), y: new Float64Array(len), real: true };
  fill(f);
  map.set(key, f);
  return f;
}

/**
 * The stored pair at every corner of a (us.length) × (vs.length) grid, u fastest, for a list of terms:
 * written into sx, sy. Terms sharing a second factor have their amounts × first factors added along u
 * first; then each corner costs one multiply (or one complex multiply) per distinct second factor.
 * Returns true when every row came out the same (one second factor, and it is 1 everywhere: the
 * donut, tube or sheet with every second number 0), so a caller may work on the first row only.
 */
export function sumPatterns(
  id: ShapeId, terms: readonly Pick<Term, 'n' | 'm' | 'amount'>[], us: ArrayLike<number>, vs: ArrayLike<number>,
  sx: Float32Array, sy: Float32Array, scratch: SumScratch,
): boolean {
  const W = us.length, Hn = vs.length;
  if (scratch.id !== id || scratch.W !== W || scratch.H !== Hn) {
    scratch.id = id; scratch.W = W; scratch.H = Hn; scratch.groups = []; scratch.first.clear(); scratch.second.clear();
  }
  const used: SumScratch['groups'] = [];
  for (const t of terms) {
    const ax = t.amount.x, ay = t.amount.y;
    if (ax === 0 && ay === 0) continue;
    const key = secondKey(id, t.n, t.m);
    let g = used.find((q) => q.key === key);
    if (!g) {
      // reuse a scratch group
      g = scratch.groups[used.length];
      if (!g) {
        g = { key, Fx: new Float64Array(W), Fy: new Float64Array(W), g: null as unknown as Factor };
        scratch.groups[used.length] = g;
      }
      g.key = key;
      g.Fx.fill(0); g.Fy.fill(0);
      const n = t.n, m = t.m;
      g.g = cached(scratch.second, key, Hn, (f) => { f.real = secondFactor(id, n, m, vs, f.x, f.y); });
      used.push(g);
    }
    const n = t.n;
    const f = cached(scratch.first, n, W, (q) => firstFactor(id, n, us, q.x, q.y));
    const fx = f.x, fy = f.y, { Fx, Fy } = g;
    for (let i = 0; i < W; i++) {
      Fx[i] = Fx[i]! + ax * fx[i]! - ay * fy[i]!;
      Fy[i] = Fy[i]! + ax * fy[i]! + ay * fx[i]!;
    }
  }
  if (!used.length) { sx.fill(0); sy.fill(0); return true; }
  if (used.length === 1 && used[0]!.g.real && used[0]!.g.x.every((v) => v === 1)) {
    // every row is the same: work out one, copy it
    const { Fx, Fy } = used[0]!;
    for (let i = 0; i < W; i++) { sx[i] = Fx[i]!; sy[i] = Fy[i]!; }
    for (let j = 1; j < Hn; j++) { sx.copyWithin(j * W, 0, W); sy.copyWithin(j * W, 0, W); }
    return true;
  }
  for (let q = 0; q < used.length; q++) {
    const { Fx, Fy, g } = used[q]!;
    const gx = g.x, gy = g.y, real = g.real;
    const first = q === 0;
    for (let j = 0; j < Hn; j++) {
      const a = gx[j]!, b = gy[j]!, row = j * W;
      if (real && Math.abs(a) < NEGLIGIBLE) {
        // r^97 or (sin T)^97 away from the rim or the equator: nothing this term adds there shows
        if (first) { sx.fill(0, row, row + W); sy.fill(0, row, row + W); }
        continue;
      }
      if (real) {
        if (first) for (let i = 0; i < W; i++) { sx[row + i] = Fx[i]! * a; sy[row + i] = Fy[i]! * a; }
        else for (let i = 0; i < W; i++) { sx[row + i] = sx[row + i]! + Fx[i]! * a; sy[row + i] = sy[row + i]! + Fy[i]! * a; }
      } else if (first) {
        for (let i = 0; i < W; i++) { sx[row + i] = Fx[i]! * a - Fy[i]! * b; sy[row + i] = Fx[i]! * b + Fy[i]! * a; }
      } else {
        for (let i = 0; i < W; i++) {
          sx[row + i] = sx[row + i]! + Fx[i]! * a - Fy[i]! * b;
          sy[row + i] = sy[row + i]! + Fx[i]! * b + Fy[i]! * a;
        }
      }
    }
  }
  return false;
}

/* ---- Rings (SPEC 58.3) ----
   On Rings every row depends on d alone, so the whole stored pair is one profile F(d), the rows added
   up at distance d. The mesh works d out at each corner (rings.ts ringField), then reads F from a table
   filled once for the list (kept while only the pin moves) and read between its steps along a
   straight line. The step is small enough for the fastest number that the table and the plain sum
   differ by less than 1e-4 (tested). */

/** The table's step for a fastest number n: n × step ≤ RING_STEP_TURN degrees. */
const RING_STEP_TURN = 0.75;

export interface RingTable { terms: readonly Pick<Term, 'n' | 'amount'>[] | null; lo: number; hi: number; step: number; x: Float64Array; y: Float64Array }
/** `d` holds g at every corner, and `field` says what it was worked out for (the shape, the grid's two
 *  arrays, the spread and the pin) with its least and most: kept while only the list changes (a run's
 *  every step), worked out again when one of those changes. */
export interface RingField { id: ShapeId; us: ArrayLike<number>; vs: ArrayLike<number>; spread: DotSpread; cu: number; cv: number; lo: number; hi: number }
export interface RingScratch { d: Float64Array; table: RingTable; field: RingField | null }
export const makeRingScratch = (): RingScratch => ({ d: new Float64Array(0), table: { terms: null, lo: 0, hi: 0, step: 1, x: new Float64Array(0), y: new Float64Array(0) }, field: null });

/** F(g) = Σ amount × cis(n × g) at g = lo, lo + step, lo + 2·step, … up to `hi`, into the table (kept
 *  when the list is the same array as last time and the table already reaches from lo to hi). Each
 *  row turns its amount by cis(n × step) a step, worked out afresh every 256 steps so no error builds
 *  up. On Rings lo is 0 and hi the largest d on the shape. */
export function ringTable(t: RingTable, terms: readonly Pick<Term, 'n' | 'amount'>[], hi: number, lo = 0): RingTable {
  // (a table from 0 is only ever reused by a table from 0: Rings reads the same samples it always did)
  if (t.terms === terms && t.lo <= lo && t.hi >= hi && (lo !== 0 || t.lo === 0)) return t;
  let most = 0;
  for (const r of terms) if (r.amount.x !== 0 || r.amount.y !== 0) most = Math.max(most, Math.abs(r.n));
  const step = most > 0 ? Math.min(0.5, RING_STEP_TURN / most) : 1;
  const len = Math.ceil((hi - lo) / step) + 2;
  if (t.x.length !== len) { t.x = new Float64Array(len); t.y = new Float64Array(len); }
  const X = t.x, Y = t.y;
  X.fill(0, 0, len); Y.fill(0, 0, len);
  const R = Math.PI / 180;
  for (const r of terms) {
    const ax = r.amount.x, ay = r.amount.y;
    if (ax === 0 && ay === 0) continue;
    const cx = Math.cos(r.n * step * R), cy = Math.sin(r.n * step * R);
    let zx = ax, zy = ay;
    if (lo !== 0) {
      const c = Math.cos(r.n * lo * R), s = Math.sin(r.n * lo * R);
      zx = ax * c - ay * s; zy = ax * s + ay * c;
    }
    for (let k = 0; k < len; k++) {
      if ((k & 255) === 0 && k) {
        // (on Rings, lo = 0, the same products in the same order as before Cross came)
        const at = lo === 0 ? r.n * k * step * R : r.n * (lo + k * step) * R;
        const c = Math.cos(at), s = Math.sin(at);
        zx = ax * c - ay * s; zy = ax * s + ay * c;
      }
      X[k] = X[k]! + zx; Y[k] = Y[k]! + zy;
      const nx = zx * cx - zy * cy;
      zy = zx * cy + zy * cx; zx = nx;
    }
  }
  t.terms = terms; t.step = step; t.lo = lo; t.hi = lo + (len - 2) * step;
  return t;
}

/** The stored pair on a spread round the pin (SPEC 58.3, 60.6) at every corner of a
 *  (us.length) × (vs.length) grid, u fastest, centred on the pin c: written into sx, sy. g at
 *  each corner, then F(g) from the table. On Rings the table runs from 0 to the largest d on the
 *  shape; on the other spreads it covers the g on the mesh now with a tenth to spare each side, so
 *  a move of the pin seldom makes it again. */
export function sumRings(
  id: ShapeId, terms: readonly Pick<Term, 'n' | 'amount'>[], us: ArrayLike<number>, vs: ArrayLike<number>, c: { u: number; v: number },
  sx: Float32Array, sy: Float32Array, scratch: RingScratch, spread: DotSpread = 'rings',
): void {
  const shape = SHAPES[id];
  const count = us.length * vs.length;
  if (scratch.d.length !== count) { scratch.d = new Float64Array(count); scratch.field = null; }
  const d = scratch.d;
  // g at every corner: worked out again only when the shape, the grid, the spread or the pin changed
  const F = scratch.field;
  let got: { lo: number; hi: number };
  if (F && F.id === id && F.us === us && F.vs === vs && F.spread === spread && F.cu === c.u && F.cv === c.v) got = F;
  else {
    got = spreadField(spread, shape, us, vs, c, d);
    scratch.field = { id, us, vs, spread, cu: c.u, cv: c.v, lo: got.lo, hi: got.hi };
  }
  let t: RingTable;
  if (spread === 'rings') t = ringTable(scratch.table, terms, spreadRange(spread, shape).hi);
  else {
    const T = scratch.table;
    if (T.terms === terms && T.lo <= got.lo && T.hi >= got.hi) t = T;
    else {
      const all = spreadRange(spread, shape), pad = (got.hi - got.lo) / 10 + 1;
      t = ringTable(T, terms, Math.min(all.hi, got.hi + pad), Math.max(all.lo, got.lo - pad));
    }
  }
  const X = t.x, Y = t.y, inv = 1 / t.step, last = X.length - 2, lo = t.lo;
  for (let k = 0; k < count; k++) {
    const f = (d[k]! - lo) * inv;
    let i = Math.floor(f);
    if (i < 0) i = 0;
    if (i > last) i = last;
    const w = f - i;
    sx[k] = X[i]! + (X[i + 1]! - X[i]!) * w;
    sy[k] = Y[i]! + (Y[i + 1]! - Y[i]!) * w;
  }
}
