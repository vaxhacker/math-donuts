/* Rings (SPEC.md section 58): the second way to spread a number over the shape. On Rings every row
   stores amount × cis(n × d), d the distance from the pin in degrees, so each number n is spread
   as rings round the pin (store.ts `pin`; the white dot only reads the pattern). One number per family, measured "the short way round" where a
   coordinate wraps (SPEC 58.2):

     donut    √(ΔA² + (k·ΔB)²)        k = the tube's radius ÷ the radius of the tube's middle circle
     tube     √(ΔA² + (k·Δh)²)        k = the tube's length ÷ the walk of one degree round it
     sheet    360° × √(Δacross² + Δup²)
     disc     360° × the straight distance in the disc's plane (rim radius 1)
     sphere   the angle between the two places seen from the sphere's centre
     strip    the shorter of √(ΔA² + (k·Δs)²) for the place as it is and for the place taken once
              round ((A ± 360°, 1 − s)); k = the strip's width ÷ the walk of one degree round its
              middle line

   The k are facts of each shape (shapes.ts ringScale, from its point()). The switch between the
   spreads is SPREAD in shapes.ts; this file sets it. Pure apart from that one switch.

   More spreads (SPEC 60): every spread but Stripes gives each place one angle g, worked out from the
   place's two offsets from the pin, a and b, in degrees (spreadOffsets); a row stores
   amount × cis(n × g). Rings is g = √(a² + b²) = d (ringDistance keeps its own exact formula, tested
   equal to the offsets' length); Cross is g = a × b ÷ CROSS_DEG. A new spread is one entry in RULES
   (its g from a and b, its most and least, how fast it can change) and one in SPREAD_WORDS. */

import { SPREAD, ringScale, type Shape, type ShapeFamily, type ShapeId } from './shapes';
import { fmtNum, fmtCoord } from './format';

/** How each number is spread over the shape (SPEC 58, 60). */
export type Spread = 'stripes' | 'rings' | 'diamonds' | 'cross' | 'fan' | 'swirl';
/** Every spread but Stripes: those that work an angle g out from the offsets from the pin. */
export type DotSpread = Exclude<Spread, 'stripes'>;
/** Cross: g = a × b ÷ this (SPEC 60.1). Chosen from the stills: with 180°, the number 6 on the flat
 *  sheet with the dot in the middle crosses the sheet's diagonal 3 times from the dot to a corner and
 *  runs 3 times along each edge from its middle to a corner, about as many as the rings of Rings
 *  (3 to an edge, 4 to a corner); with 90° it was twice that, and the disc (720° across) too busy. */
export const CROSS_DEG = 180;

const D = Math.PI / 180;
/** A difference of angles the short way: into −180° … 180°. */
export const shortWay = (x: number): number => x - 360 * Math.round(x / 360);

const scales = new Map<ShapeId, number>();
/** ringScale of a shape by id, worked out once. */
export function ringK(shape: Pick<Shape, 'id' | 'family' | 'point'>): number {
  let k = scales.get(shape.id);
  if (k === undefined) { k = ringScale(shape); scales.set(shape.id, k); }
  return k;
}

type UV = { u: number; v: number };

/** A place on the Möbius strip with its angle in 0° … 360°: each 360° taken off lands on the other
 *  side of the middle line ((A + 360°, s) is (A, 1 − s)). */
function stripInRange(u: number, v: number): UV {
  const k = Math.floor(u / 360);
  return { u: u - 360 * k, v: k % 2 !== 0 ? 1 - v : v };
}

/** d between the place (u, v) and the centre c, in degrees (SPEC 58.2). */
export function ringDistance(shape: Pick<Shape, 'id' | 'family' | 'point'>, u: number, v: number, c: UV): number {
  switch (shape.family) {
    case 'donut': case 'tube': {
      const a = shortWay(u - c.u);
      const b = ringK(shape) * (shape.family === 'donut' ? shortWay(v - c.v) : v - c.v);
      return Math.sqrt(a * a + b * b);
    }
    case 'sheet': return 360 * Math.hypot(u - c.u, v - c.v);
    case 'disc': {
      const x = v * Math.cos(u * D) - c.v * Math.cos(c.u * D), y = v * Math.sin(u * D) - c.v * Math.sin(c.u * D);
      return 360 * Math.hypot(x, y);
    }
    case 'sphere': {
      // the angle between the two places, worked out so that it stays exact near 0°
      const sT = Math.sin(((v - c.v) * D) / 2), sA = Math.sin(((u - c.u) * D) / 2);
      const h = sT * sT + Math.max(0, Math.sin(v * D) * Math.sin(c.v * D)) * sA * sA;
      return (2 * Math.asin(Math.min(1, Math.sqrt(h)))) / D;
    }
    case 'strip': {
      const k = ringK(shape);
      // both places named with an angle in 0° … 360° (each 360° brought back crosses the middle
      // line); then the place as it is, and the place once round (A ± 360°, 1 − s)
      const p = stripInRange(u, v), q = stripInRange(c.u, c.v);
      const a = p.u - q.u;
      const asIs = Math.hypot(a, k * (p.v - q.v));
      const once = Math.hypot(360 - Math.abs(a), k * (1 - p.v - q.v));
      return Math.min(asIs, once);
    }
  }
}

/** d at every corner of a (us.length) × (vs.length) grid, u fastest, into out. Each family works its
 *  pieces out once along each coordinate. */
export function ringField(shape: Pick<Shape, 'id' | 'family' | 'point'>, us: ArrayLike<number>, vs: ArrayLike<number>, c: UV, out: Float32Array | Float64Array): number {
  const W = us.length, H = vs.length;
  const a = new Float64Array(W), b = new Float64Array(H);
  let most = 0;
  const put = (k: number, d: number) => { out[k] = d; if (d > most) most = d; };
  switch (shape.family) {
    case 'donut': case 'tube': case 'sheet': {
      const k = ringK(shape);
      for (let i = 0; i < W; i++) { const x = shape.family === 'sheet' ? 360 * (us[i]! - c.u) : shortWay(us[i]! - c.u); a[i] = x * x; }
      for (let j = 0; j < H; j++) {
        const y = shape.family === 'sheet' ? 360 * (vs[j]! - c.v) : shape.family === 'donut' ? k * shortWay(vs[j]! - c.v) : k * (vs[j]! - c.v);
        b[j] = y * y;
      }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) put(j * W + i, Math.sqrt(a[i]! + b[j]!));
      return most;
    }
    case 'disc': {
      // |p − c|² = r² + r0² − 2·r·r0·cos(A − A0)
      const r0 = c.v;
      for (let i = 0; i < W; i++) a[i] = Math.cos((us[i]! - c.u) * D);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const r = vs[j]!;
        put(j * W + i, 360 * Math.sqrt(Math.max(0, r * r + r0 * r0 - 2 * r * r0 * a[i]!)));
      }
      return most;
    }
    case 'sphere': {
      const s0 = Math.sin(c.v * D);
      for (let i = 0; i < W; i++) { const s = Math.sin(((us[i]! - c.u) * D) / 2); a[i] = s * s; }
      const sT = new Float64Array(H);
      for (let j = 0; j < H; j++) { const s = Math.sin(((vs[j]! - c.v) * D) / 2); b[j] = s * s; sT[j] = Math.max(0, Math.sin(vs[j]! * D) * s0); }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        put(j * W + i, (2 * Math.asin(Math.min(1, Math.sqrt(b[j]! + sT[j]! * a[i]!)))) / D);
      }
      return most;
    }
    case 'strip': {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) put(j * W + i, ringDistance(shape, us[i]!, vs[j]!, c));
      return most;
    }
  }
}

/** The most d changes over the whole of each coordinate, in degrees, at its fastest (SPEC 58.6): a
 *  number n then goes round about n × this ÷ 360° times along it. On the disc family, round the rim
 *  d changes up to 2π degrees for each degree of angle. */
export function ringWalk(shape: Pick<Shape, 'id' | 'family' | 'point'>): { u: number; v: number } {
  const k = ringK(shape);
  const fam: ShapeFamily = shape.family;
  switch (fam) {
    case 'donut': return { u: 360, v: 360 * k };
    case 'tube': return { u: 360, v: k };
    case 'sheet': return { u: 360, v: 360 };
    case 'disc': return { u: 360 * 2 * Math.PI, v: 360 };
    case 'sphere': return { u: 360, v: 180 };
    case 'strip': return { u: 360, v: k };
  }
}

/** The largest d can be anywhere on the shape, from any white dot. */
export function ringTop(shape: Pick<Shape, 'id' | 'family' | 'point'>): number {
  const k = ringK(shape);
  switch (shape.family) {
    case 'donut': return Math.hypot(180, 180 * k);
    case 'tube': case 'strip': return Math.hypot(180, k);
    case 'sheet': return 360 * Math.SQRT2;
    case 'disc': return 720;
    case 'sphere': return 180;
  }
}

/* ---------------- the offsets a and b, and g (SPEC 60.1, 60.2) ---------------- */

type ShapeLike = Pick<Shape, 'id' | 'family' | 'point'>;
export interface AB { a: number; b: number }

/** sin T of the sphere, exactly 0 at the poles (as the sphere's own rule has it). */
const sinPole = (T: number): number => (T % 180 === 0 ? 0 : Math.sin(T * D));

/** The direction from the white dot to a place on the sphere (0° towards the north pole, growing
 *  eastward, that is with A) as the two sides (east, north) of a triangle, not yet of length 1:
 *  both 0 at the dot and at the place opposite it. */
function sphereBearing(T: number, A: number, T0: number, A0: number): { e: number; n: number } {
  const dA = (A - A0) * D, s = sinPole(T), s0 = sinPole(T0);
  return { e: Math.sin(dA) * s, n: s0 * Math.cos(T * D) - Math.cos(T0 * D) * s * Math.cos(dA) };
}

/** Is a place at distance d (degrees) from the dot, whose bearing's two sides have length h, the
 *  place opposite the dot, up to rounding? (There h is a rounding error, under 1e-9.) */
const sphereOpposite = (d: number, h: number): boolean => d > 90 && h < 1e-9;

/** The place's two offsets from the centre c, a and b, in degrees (SPEC 60.2). Their length is
 *  ringDistance (tested to 1e-9). */
export function spreadOffsets(shape: ShapeLike, u: number, v: number, c: UV): AB {
  switch (shape.family) {
    case 'donut': return { a: shortWay(u - c.u), b: ringK(shape) * shortWay(v - c.v) };
    case 'tube': return { a: shortWay(u - c.u), b: ringK(shape) * (v - c.v) };
    case 'sheet': return { a: 360 * (u - c.u), b: 360 * (v - c.v) };
    case 'disc': return {
      a: 360 * (v * Math.cos(u * D) - c.v * Math.cos(c.u * D)),
      b: 360 * (v * Math.sin(u * D) - c.v * Math.sin(c.u * D)),
    };
    case 'sphere': {
      const d = ringDistance(shape, u, v, c);
      const { e, n } = sphereBearing(v, u, c.v, c.u);
      const h = Math.hypot(e, n);
      // at the dot d is 0; at the place opposite it there is no one direction: 0° by rule (there e
      // and n are left as rounding errors, not 0: sphereOpposite)
      return h > 0 && !sphereOpposite(d, h) ? { a: (d * e) / h, b: (d * n) / h } : { a: 0, b: d };
    }
    case 'strip': {
      const k = ringK(shape);
      const p = stripInRange(u, v), q = stripInRange(c.u, c.v);
      const a = p.u - q.u;
      const asIs = { a, b: k * (p.v - q.v) };
      const once = { a: a > 0 ? a - 360 : a + 360, b: k * (1 - p.v - q.v) };
      // the nearer naming, as ringDistance takes it (on a tie, the place as it is)
      return Math.hypot(asIs.a, asIs.b) <= Math.hypot(once.a, once.b) ? asIs : once;
    }
  }
}

/* ---------------- offsets that join up on the far side (SPEC 60.8) ----------------
   Round a coordinate that wraps, an offset measured the short way jumps from +top to −top on the far
   side from the dot, and so did Cross (a product of the offsets) and the direction of Fan and Swirl:
   a hard edge across the shape. Those three read the offset through a sine instead,
       joined(x) = (top ÷ π) × sin(π × x ÷ top),
   which is x itself near the dot, has no jump anywhere and is 0 again on the far side. On the donut
   family both offsets wrap; on the tube the first does. Rings and Diamonds never jumped (a length
   and a sum of sizes) and keep the offsets as they are (Swirl's d is the length of the joined ones); so do the sheet, the disc and the sphere
   (nothing wraps), and the Möbius strip (its far side changes sides as well). */
const JOIN_DEG = 180 / Math.PI;
/** The offsets as Cross, Fan and Swirl's direction read them. */
export function joinedOffsets(shape: ShapeLike, o: AB): AB {
  switch (shape.family) {
    case 'donut': { const k = ringK(shape); return { a: JOIN_DEG * Math.sin(o.a * D), b: k * JOIN_DEG * Math.sin((o.b / k) * D) }; }
    case 'tube': return { a: JOIN_DEG * Math.sin(o.a * D), b: o.b };
    default: return o;
  }
}
/** Whether the offsets are joined on this shape (the words say so). */
export const joinsFar = (family: ShapeFamily): boolean => family === 'donut' || family === 'tube';
/** The largest the joined offsets can be. */
function joinedTops(shape: ShapeLike): AB {
  const t = offsetTops(shape);
  switch (shape.family) {
    case 'donut': return { a: t.a / Math.PI, b: t.b / Math.PI };
    case 'tube': return { a: t.a / Math.PI, b: t.b };
    default: return t;
  }
}

/** One spread's rule: g from the offsets; the least and most g can be on a shape (from any white
 *  dot); and the most g changes over the whole of each coordinate at its fastest. */
interface Rule {
  /** g from the offsets a and b, and from the joined offsets ja and jb (the same where nothing joins). */
  g: (a: number, b: number, ja: number, jb: number) => number;
  range: (shape: ShapeLike) => { lo: number; hi: number };
  walk: (shape: ShapeLike) => { u: number; v: number };
}

/** On the sphere the mesh is sized for a spread drawn true up to this distance from the dot (SPEC
 *  60.3: nearer the place opposite it the bands crowd into one point). */
export const SPHERE_TRUE_D = 150;

/** The largest a and b can be on each family (from any dot), in degrees. */
function offsetTops(shape: ShapeLike): AB {
  const k = ringK(shape);
  switch (shape.family) {
    case 'donut': return { a: 180, b: 180 * k };
    case 'tube': return { a: 180, b: k };
    case 'sheet': return { a: 360, b: 360 };
    case 'disc': return { a: 720, b: 720 };
    case 'sphere': return { a: 180, b: 180 };
    // the nearer naming keeps a within 180° + k²/720 (past that, once round is nearer)
    case 'strip': return { a: 180 + (k * k) / 720, b: k };
  }
}

const RULES: Record<DotSpread, Rule> = {
  rings: {
    g: (a, b) => Math.hypot(a, b),
    range: (s) => ({ lo: 0, hi: ringTop(s) }),
    walk: (s) => ringWalk(s),
  },
  cross: {
    g: (_a, _b, ja, jb) => (ja * jb) / CROSS_DEG,
    // |a × b| ≤ (a² + b²) ÷ 2 as well, which is tighter on the disc and the sphere
    range: (s) => {
      const t = joinedTops(s), top = ringTop(s);
      const hi = Math.min(t.a * t.b, (top * top) / 2) / CROSS_DEG;
      return { lo: -hi, hi };
    },
    // g changes along a coordinate as fast as b times the change of a plus a times the change of b
    walk: (s) => {
      // (a joined offset never changes faster than the offset itself)
      const k = ringK(s), t = joinedTops(s);
      switch (s.family) {
        case 'donut': return { u: (360 * t.b) / CROSS_DEG, v: (360 * k * t.a) / CROSS_DEG };
        case 'tube': case 'strip': return { u: (360 * t.b) / CROSS_DEG, v: (k * t.a) / CROSS_DEG };
        case 'sheet': return { u: (360 * t.b) / CROSS_DEG, v: (360 * t.a) / CROSS_DEG };
        // along A at the rim, a × b moves by at most 360² × (π/180) × (r² + r·r0) for each degree;
        // out along r, by at most 360² × (1 + r0)
        case 'disc': return { u: (360 * 360 * 2 * Math.PI * 2) / CROSS_DEG, v: (360 * 360 * 2) / CROSS_DEG };
        // a and b draw the sphere flat round the dot, stretched across by d ÷ sin d: g changes by at
        // most √((d/C)² + (π·d²/(180·C·sin d))²) for each degree walked, C = CROSS_DEG, which grows without end at
        // the place opposite the dot (the bands meet there in a point, SPEC 60.3). The mesh is sized
        // for d up to SPHERE_TRUE_D; nearer the opposite place than that it may not follow them.
        case 'sphere': {
          const d = SPHERE_TRUE_D, rate = Math.hypot(d / CROSS_DEG, (Math.PI * d * d) / (180 * CROSS_DEG * Math.sin(d * D)));
          return { u: 360 * rate, v: 180 * rate };
        }
      }
    },
  },
  diamonds: {
    g: (a, b) => Math.abs(a) + Math.abs(b),
    // |a| + |b| ≤ √2 × √(a² + b²) as well
    range: (s) => { const t = offsetTops(s); return { lo: 0, hi: Math.min(t.a + t.b, Math.SQRT2 * ringTop(s)) }; },
    // where a moves only with the first coordinate and b only with the second, g moves as fast as
    // they do (the walk of Rings); on the disc up to √2 times that; on the sphere see sphereRate
    walk: (s) => (s.family === 'disc' ? scaleWalk(ringWalk(s), Math.SQRT2)
      : s.family === 'sphere' ? scaleWalk(ringWalk(s), sphereRate('diamonds')) : ringWalk(s)),
  },
  fan: {
    g: (_a, _b, ja, jb) => dirOf(ja, jb),
    range: () => ({ lo: 0, hi: 360 }),
    // dir changes by 360° once round a circle of radius ρ (in degrees of a and b): 180/π ÷ ρ for each
    // degree walked, without end at the dot (every colour meets there, SPEC 60.3). The mesh is sized
    // for places at least FAN_TRUE_D from the dot.
    walk: (s) => scaleWalk(ringWalk(s), s.family === 'sphere' ? sphereRate('fan') : FAN_RATE),
  },
  swirl: {
    // (d is the length of the joined offsets: where they are joined the true distance has a crease
    // on the far side, and the arms bent sharply along it)
    g: (_a, _b, ja, jb) => Math.hypot(ja, jb) + dirOf(ja, jb),
    range: (s) => { const t = joinedTops(s); return { lo: 0, hi: (joinsFar(s.family) ? Math.hypot(t.a, t.b) : ringTop(s)) + 360 }; },
    // d changes outward, dir across: together at most √(1 + rate of dir²)
    // (where the offsets are joined, dir no longer changes squarely across d: the two add)
    walk: (s) => scaleWalk(ringWalk(s), s.family === 'sphere' ? sphereRate('swirl') : joinsFar(s.family) ? 1 + FAN_RATE : Math.hypot(1, FAN_RATE)),
  },
};

/** The direction from the dot to a place with offsets a and b, in degrees from 0 up to 360: 0° along
 *  +a, growing towards +b (90° along +b); 0° at the dot itself by rule (SPEC 60.1). */
export function dirOf(a: number, b: number): number {
  if (a === 0 && b === 0) return 0;
  const t = Math.atan2(b, a) / D;
  return t < 0 ? t + 360 : t;
}

/** Fan and Swirl draw true from this far from the dot (in degrees of a and b) outward: nearer, the
 *  colours crowd into the dot faster than any mesh can follow (SPEC 60.3). */
export const FAN_TRUE_D = 30;
/** The fastest dir changes there, for each degree walked: 360° round a circle of 2π × 30°. */
const FAN_RATE = 180 / Math.PI / FAN_TRUE_D;

const scaleWalk = (w: { u: number; v: number }, k: number) => ({ u: w.u * k, v: w.v * k });

/** On the sphere a and b draw it flat round the dot, stretched across by d ÷ sin d. The fastest g
 *  changes for each degree walked, at d from FAN_TRUE_D (Fan, Swirl) or 0 (Diamonds) to
 *  SPHERE_TRUE_D: outward ∂g/∂d, across ∂g/∂dir × π/(180 × sin d) with dir in radians. */
function sphereRate(spread: 'diamonds' | 'fan' | 'swirl'): number {
  let most = 0;
  for (let d = spread === 'diamonds' ? 1 : FAN_TRUE_D; d <= SPHERE_TRUE_D; d += 1) {
    const across = Math.PI / (180 * Math.sin(d * D));
    const r = spread === 'diamonds' ? Math.hypot(Math.SQRT2, Math.SQRT2 * d * across)
      : spread === 'fan' ? (180 / Math.PI) * across
        : Math.hypot(1, (180 / Math.PI) * across);
    if (r > most) most = r;
  }
  return most;
}

/** g at the place (u, v) for a spread, from the centre c, in degrees. Rings is ringDistance itself. */
export function spreadAngle(spread: DotSpread, shape: ShapeLike, u: number, v: number, c: UV): number {
  if (spread === 'rings') return ringDistance(shape, u, v, c);
  const o = spreadOffsets(shape, u, v, c), j = joinedOffsets(shape, o);
  return RULES[spread].g(o.a, o.b, j.a, j.b);
}

/** The least and most g can be on the shape, from any white dot. */
export const spreadRange = (spread: DotSpread, shape: ShapeLike): { lo: number; hi: number } => RULES[spread].range(shape);

/** The most g changes over the whole of each coordinate, in degrees, at its fastest (SPEC 60.6): a
 *  number n goes round about n × this ÷ 360° times along it. */
export const spreadWalk = (spread: DotSpread, shape: ShapeLike): { u: number; v: number } => RULES[spread].walk(shape);

/** g at every corner of a (us.length) × (vs.length) grid, u fastest, into out; returns the least and
 *  most g written. Rings is ringField itself (least 0). Each family works its pieces out once along
 *  each coordinate. */
export function spreadField(spread: DotSpread, shape: ShapeLike, us: ArrayLike<number>, vs: ArrayLike<number>, c: UV, out: Float32Array | Float64Array): { lo: number; hi: number } {
  if (spread === 'rings') return { lo: 0, hi: ringField(shape, us, vs, c, out) };
  const g = RULES[spread].g;
  const W = us.length, H = vs.length;
  let lo = Infinity, hi = -Infinity;
  const put = (k: number, x: number) => { out[k] = x; if (x < lo) lo = x; if (x > hi) hi = x; };
  switch (shape.family) {
    case 'donut': case 'tube': case 'sheet': {
      const a = new Float64Array(W), b = new Float64Array(H), ja = new Float64Array(W), jb = new Float64Array(H);
      for (let i = 0; i < W; i++) { a[i] = spreadOffsets(shape, us[i]!, c.v, c).a; ja[i] = joinedOffsets(shape, { a: a[i]!, b: 0 }).a; }
      for (let j = 0; j < H; j++) { b[j] = spreadOffsets(shape, c.u, vs[j]!, c).b; jb[j] = joinedOffsets(shape, { a: 0, b: b[j]! }).b; }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) put(j * W + i, g(a[i]!, b[j]!, ja[i]!, jb[j]!));
      break;
    }
    case 'disc': {
      const x0 = c.v * Math.cos(c.u * D), y0 = c.v * Math.sin(c.u * D);
      const cs = new Float64Array(W), sn = new Float64Array(W);
      for (let i = 0; i < W; i++) { cs[i] = Math.cos(us[i]! * D); sn[i] = Math.sin(us[i]! * D); }
      for (let j = 0; j < H; j++) {
        const r = vs[j]!;
        for (let i = 0; i < W; i++) { const a = 360 * (r * cs[i]! - x0), b = 360 * (r * sn[i]! - y0); put(j * W + i, g(a, b, a, b)); }
      }
      break;
    }
    case 'sphere': {
      // d as ringField works it out, and the direction's two sides from sums of products
      const s0 = sinPole(c.v), c0 = Math.cos(c.v * D);
      const hA = new Float64Array(W), sA = new Float64Array(W), cA = new Float64Array(W);
      for (let i = 0; i < W; i++) {
        const h = Math.sin(((us[i]! - c.u) * D) / 2); hA[i] = h * h;
        sA[i] = Math.sin((us[i]! - c.u) * D); cA[i] = Math.cos((us[i]! - c.u) * D);
      }
      for (let j = 0; j < H; j++) {
        const T = vs[j]!, sT = sinPole(T), cT = Math.cos(T * D);
        const hT = Math.sin(((T - c.v) * D) / 2), hT2 = hT * hT, w = Math.max(0, sT * s0);
        for (let i = 0; i < W; i++) {
          const d = (2 * Math.asin(Math.min(1, Math.sqrt(hT2 + w * hA[i]!)))) / D;
          const e = sA[i]! * sT, n = s0 * cT - c0 * sT * cA[i]!;
          const h = Math.hypot(e, n);
          const by = h > 0 && !sphereOpposite(d, h);
          const a = by ? (d * e) / h : 0, b = by ? (d * n) / h : d;
          put(j * W + i, g(a, b, a, b));
        }
      }
      break;
    }
    case 'strip': {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = spreadOffsets(shape, us[i]!, vs[j]!, c); put(j * W + i, g(o.a, o.b, o.a, o.b)); }
      break;
    }
  }
  return W * H ? { lo, hi } : { lo: 0, hi: 0 };
}

/* ---------------- the switch ---------------- */

const now = { spread: 'stripes' as Spread, centre: { u: 0, v: 0 } as UV };

/** Set the spread in use and its centre (the pin, store.ts). Called by the store on every change. */
export function setSpreadNow(spread: Spread, centre: UV): void {
  now.spread = spread;
  now.centre = centre;
  SPREAD.angle = spread === 'stripes' ? null : (s, u, v) => spreadAngle(spread, s, u, v, now.centre);
}

/** The spread in use. */
export const spreadNow = (): Spread => now.spread;
/** A spread round the pin is in use (any but Stripes). */
export const spreadOn = (): boolean => now.spread !== 'stripes';
export const ringCentre = (): UV => now.centre;

/** Work f out with the spread centred on c instead of the pin. On Stripes it simply runs f. */
export function atCentre<T>(c: UV, f: () => T): T {
  if (now.spread === 'stripes') return f();
  const was = now.centre;
  now.centre = c;
  try { return f(); } finally { now.centre = was; }
}

/** g at a place, for the spread in use, from the pin (0 on Stripes). */
export const spreadGNow = (shape: ShapeLike, u: number, v: number): number =>
  now.spread === 'stripes' ? 0 : spreadAngle(now.spread, shape, u, v, now.centre);

/* ---------------- d written out (SPEC 58.2, 58.4) ---------------- */

/** d written with the pin's numbers in: "d = √(ΔA² + (0.42·ΔB)²), ΔA = A − 64°, ΔB = B − 108°,
 *  the short way". */
export function ringDText(shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>, c: UV): string {
  const k = fmtNum(ringK(shape), 2);
  const cu = fmtCoord(c.u, shape.u.unit), cv = fmtCoord(c.v, shape.v.unit);
  const U = shape.u.short, V = shape.v.short;
  switch (shape.family) {
    case 'donut': return `d = √(Δ${U}² + (${k}·Δ${V})²), Δ${U} = ${U} − ${cu}, Δ${V} = ${V} − ${cv}, the short way`;
    case 'tube': return `d = √(Δ${U}² + (${fmtNum(ringK(shape), 0)}°·Δ${V})²), Δ${U} = ${U} − ${cu} the short way, Δ${V} = ${V} − ${cv}`;
    case 'sheet': return `d = 360°·√(Δ${U}² + Δ${V}²), Δ${U} = ${U} − ${cu}, Δ${V} = ${V} − ${cv}`;
    case 'disc': return `d = 360°·√(${V}² + ${cv}² − 2·${cv}·${V}·cos(${U} − ${cu}))`;
    case 'sphere': return `cos d = cos ${V}·cos ${cv} + sin ${V}·sin ${cv}·cos(${U} − ${cu})`;
    case 'strip': return `d = √(Δ${U}² + (${fmtNum(ringK(shape), 1)}°·Δ${V})²), Δ${U} = ${U} − ${cu}, Δ${V} = ${V} − ${cv}, or once round`;
  }
}

/* ---------------- the offsets and each spread's g written out (SPEC 60.2, 60.7) ---------------- */

/** "− 0.21" or "+ 0.44": a number taken off, written with its sign. */
const minus = (x: number): string => (x < 0 ? `+ ${fmtNum(-x)}` : `− ${fmtNum(x)}`);

/** a and b written with the pin's numbers in: "a = ΔA, b = 0.42·ΔB, ΔA = A − 64°, ΔB = B − 108°,
 *  the short way". */
export function offsetText(shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>, c: UV, joined = false): string {
  const cu = fmtCoord(c.u, shape.u.unit), cv = fmtCoord(c.v, shape.v.unit);
  const U = shape.u.short, V = shape.v.short;
  const deltas = `Δ${U} = ${U} − ${cu}, Δ${V} = ${V} − ${cv}`;
  // (the joined offsets, as Cross, Fan and Swirl read them: a sine needs no "the short way")
  if (joined && joinsFar(shape.family)) return `${joinedText(shape)}, ${deltas}`;
  switch (shape.family) {
    case 'donut': return `a = Δ${U}, b = ${fmtNum(ringK(shape), 2)}·Δ${V}, ${deltas}, the short way`;
    case 'tube': return `a = Δ${U} the short way, b = ${fmtNum(ringK(shape), 0)}°·Δ${V}, ${deltas}`;
    case 'sheet': return `a = 360°·Δ${U}, b = 360°·Δ${V}, ${deltas}`;
    case 'disc': {
      const x0 = c.v * Math.cos(c.u * D), y0 = c.v * Math.sin(c.u * D);
      return `a = 360°·(${V}·cos ${U} ${minus(x0)}), b = 360°·(${V}·sin ${U} ${minus(y0)})`;
    }
    case 'sphere': return `a = d·cos dir, b = d·sin dir, dir the direction from the pin (0° the way ${shape.u.short} grows, 90° to the north pole), ${ringDText(shape, c)}`;
    case 'strip': return `a = Δ${U}, b = ${fmtNum(ringK(shape), 1)}°·Δ${V}, ${deltas}, or once round`;
  }
}

/** The joined offsets written out: "a = 57.3°·sin ΔA, b = 24.1°·sin ΔB" (SPEC 60.8). */
function joinedText(shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>): string {
  const U = shape.u.short, V = shape.v.short, k = ringK(shape);
  const a = `a = ${fmtNum(JOIN_DEG, 1)}°·sin Δ${U}`;
  return shape.family === 'donut' ? `${a}, b = ${fmtNum(k * JOIN_DEG, 1)}°·sin Δ${V}` : `${a}, b = ${fmtNum(k, 0)}°·Δ${V}`;
}

/** The words of each spread round the pin, in one place (SPEC 60.7). The buttons' labels are
 *  in spreads.ts. */
export interface SpreadWords {
  /** g in a formula's letters, as the formula bar prints it ("d", "a·b/180°"). */
  g: string;
  /** g on its own, written with × and ÷ ("d", "a × b ÷ 180°", "d + dir"): after "x against " in the
   *  list's header, and in brackets where a sum follows "n × " in the slot. */
  gTimes: string;
  /** The letters g is written with, and what they are (the maths box's list of letters). */
  letters: string;
  lettersName: string;
  /** What shows on the shape: many, one. */
  marks: string;
  mark: string;
  /** The shape's line in the top bar. */
  say: string;
  /** Shift's button, in the room of "Shift 30°", and what it does to the picture. */
  shift: string;
  shiftDoes: (deg: string) => string;
  /** What the number n is, in the maths box's list of letters (where g jumps, it says so: SPEC 60.3). */
  nName: (family: ShapeFamily) => string;
}

/** Where an offset wraps, on the far side from the pin, a product of the offsets jumps (SPEC 60.3). */
const crossSeam = (family: ShapeFamily): string => {
  switch (family) {
    case 'sheet': case 'disc': return 'the number put in; nothing wraps here, so the bands have no seam';
    case 'sphere': return 'the number put in; the bands meet with a jump only at the place opposite the pin';
    case 'donut': return 'the number put in; a and b are 0 again on the far side from the pin, so the bands join up all the way round';
    case 'strip': return 'the number put in; on the far side from the pin a jumps from 180° to −180°, b changes sides, and the bands meet there with a jump';
    case 'tube': return 'the number put in; a is 0 again on the far side from the pin, so the bands join up all the way round';
  }
};

const CROSS = fmtNum(CROSS_DEG, 0);
export const SPREAD_WORDS: Record<DotSpread, SpreadWords> = {
  rings: {
    g: 'd', gTimes: 'd', letters: 'd', lettersName: 'the distance from the pin, in degrees',
    marks: 'rings', mark: 'ring',
    say: 'Rings round the pin: each number n goes round the colour wheel n times for every 360° of distance.',
    shift: 'Out 30°', shiftDoes: (deg) => `rings out by ${deg}`,
    nName: () => 'the number put in; every number joins up',
  },
  cross: {
    g: `a·b/${CROSS}°`, gTimes: `a × b ÷ ${CROSS}°`, letters: 'a, b',
    lettersName: 'how far the place is from the pin each way, in degrees',
    marks: 'bands', mark: 'band',
    say: `Cross at the pin: each number n goes round the colour wheel n times for every 360° of a × b ÷ ${CROSS}°.`,
    shift: 'Shift 30°', shiftDoes: (deg) => `bands out of two corners and into the other two by ${deg}`,
    nName: crossSeam,
  },
  diamonds: {
    g: '(|a| + |b|)', gTimes: '|a| + |b|', letters: 'a, b',
    lettersName: 'how far the place is from the pin each way, in degrees; |a| is a without its sign',
    marks: 'diamonds', mark: 'diamond',
    say: 'Diamonds round the pin: each number n goes round the colour wheel n times for every 360° of |a| + |b|.',
    shift: 'Out 30°', shiftDoes: (deg) => `diamonds out by ${deg}`,
    nName: () => 'the number put in; every number joins up',
  },
  fan: {
    g: 'dir', gTimes: 'dir', letters: 'dir',
    lettersName: 'the direction from the pin to the place: 0° along a, 90° along b, 0° to 360°',
    marks: 'wedges', mark: 'wedge',
    say: 'Fan at the pin: each number n goes round the colour wheel n times going once round the pin.',
    shift: 'Round 30°', shiftDoes: (deg) => `the wedges ${deg} round the pin, the way dir grows`,
    nName: (f) => fanSeam(f),
  },
  swirl: {
    g: '(d + dir)', gTimes: 'd + dir', letters: 'd, dir',
    lettersName: 'the distance from the pin, and the direction from it to the place (0° along a, 90° along b), in degrees',
    marks: 'arms', mark: 'arm',
    say: 'Swirl at the pin: each number n makes n arms winding out from the pin, the colour wheel once for every 360° of d + dir.',
    shift: 'Round 30°', shiftDoes: (deg) => `the arms ${deg} round the pin, the way dir grows, which is the same as out by ${deg}`,
    nName: (f) => fanSeam(f),
  },
};

/** Fan and Swirl (SPEC 60.3): every colour meets at the pin; a number that is not whole jumps where
 *  dir passes 0°; where an offset wraps, another jump on the far side. */
function fanSeam(family: ShapeFamily): string {
  const base = 'the number put in; all colours meet at the pin; a number not whole jumps where dir passes 0°';
  switch (family) {
    case 'sheet': case 'disc': return base;
    case 'sphere': return `${base}; another jump at the place opposite the pin`;
    case 'donut': return `${base}; and at three more places on the far side`;
    case 'tube': return `${base}; and at the place opposite the pin`;
    case 'strip': return `${base}; another jump on the far side from the pin`;
  }
}

/** What g is defined by, with the pin's numbers in: on Rings d itself (ringDText), on Cross a and b. */
export function spreadDefText(spread: DotSpread, shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>, c: UV): string {
  if (spread === 'rings') return ringDText(shape, c);
  // (on the sphere a and b are written with d and dir already)
  if (spread === 'fan' && shape.family !== 'sphere') return `${DIR_TEXT}; ${offsetText(shape, c, true)}`;
  if (spread === 'swirl' && shape.family !== 'sphere') return `d = √(a² + b²), ${DIR_TEXT}; ${offsetText(shape, c, true)}`;
  return offsetText(shape, c, spread === 'cross');
}

/** a and b in the fewest words, with the pin's numbers in, for the list's slot (a box of two lines;
 *  the maths box writes them out in full): "a = A − 64°, b = 0.42·(B − 108°)". */
export function offsetShort(shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>, c: UV, joined = false): string {
  const cu = fmtCoord(c.u, shape.u.unit), cv = fmtCoord(c.v, shape.v.unit);
  const U = shape.u.short, V = shape.v.short;
  if (joined && shape.family === 'donut') return `a, b = ${fmtNum(JOIN_DEG, 1)}°·sin(${U} − ${cu}), ${fmtNum(ringK(shape) * JOIN_DEG, 1)}°·sin(${V} − ${cv})`;
  if (joined && shape.family === 'tube') return `a, b = ${fmtNum(JOIN_DEG, 1)}°·sin(${U} − ${cu}), ${fmtNum(ringK(shape), 0)}°·(${V} − ${cv})`;
  switch (shape.family) {
    case 'donut': return `a, b = ${U} − ${cu}, ${fmtNum(ringK(shape), 2)}·(${V} − ${cv})`;
    case 'tube': return `a, b = ${U} − ${cu}, ${fmtNum(ringK(shape), 0)}°·(${V} − ${cv})`;
    case 'strip': return `a, b = ${U} − ${cu}, ${fmtNum(ringK(shape), 1)}°·(${V} − ${cv})`;
    case 'sheet': return `a, b = 360°·(${U} − ${cu}, ${V} − ${cv})`;
    case 'disc': {
      const x0 = c.v * Math.cos(c.u * D), y0 = c.v * Math.sin(c.u * D);
      return `a, b = 360°·(${V}·cos ${U} ${minus(x0)}, ${V}·sin ${U} ${minus(y0)})`;
    }
    case 'sphere': return `a, b = d·cos dir, d·sin dir; pin at ${U} = ${cu}, ${V} = ${cv}`;
  }
}

/** g's letters defined for the column's slot (two lines of about 300 px), in the fewest words
 *  (Rings: d written out as it always was). On the sphere a and b are written from d and dir. */
export function spreadSlotText(spread: DotSpread, shape: Pick<Shape, 'id' | 'family' | 'point' | 'u' | 'v'>, c: UV): string {
  if (spread === 'rings') return ringDText(shape, c);
  const ab = offsetShort(shape, c, spread !== 'diamonds');
  // (on the disc family the line has room for a and b only: dir is written out in the formula bar)
  // (nor where the offsets are joined: their sines take the room)
  if (shape.family !== 'sphere' && shape.family !== 'disc' && !joinsFar(shape.family) && (spread === 'fan' || spread === 'swirl')) return `dir = atan2(b, a); ${ab}`;
  return ab;
}

/** dir written out (the paint already writes a direction as atan2(y, x)). */
const DIR_TEXT = 'dir = atan2(b, a), 0° to 360°, 0° at the pin';
