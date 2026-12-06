/* The shapes. A shape is positions plus which of its two coordinates wrap round.
   point() gives the surface point before relief; pattern() gives the pair one term stores.

   Every shape belongs to a family (SPEC.md section 26.1): the family names the two coordinates and
   how they join, nothing about how the surface is bent in space. Disc, Saddle and Inverted saddle are
   all family 'disc' (and so are the two conoids; the horn torus is family 'donut'): the same positions
   and the same patterns, only point() differs. The rest of the
   page asks the family (or one of the named facts below), never a list of shape ids. */

import { cis, scale, type Pair } from './pair';

export type ShapeId =
  | 'donut' | 'tube' | 'sheet' | 'disc' | 'saddle' | 'saddleinv' | 'sphere' | 'mobius'
  // under "More" in the SHAPE strip (SPEC.md section 44)
  | 'conoid' | 'conoid3' | 'horn';

/** What kind of positions a shape has. The switches on the family have no default, so a new family
 *  makes the compiler list every one that needs a case. 'strip' is the Möbius strip (section 26.3):
 *  one angle that wraps with a flip (once round brings you back on the other side of the middle line)
 *  and one distance across that does not wrap. */
export type ShapeFamily = 'donut' | 'tube' | 'sheet' | 'disc' | 'sphere' | 'strip';

export interface Coord {
  name: string;
  short: string;
  unit: '°' | '';
  min: number;
  max: number;
  wraps: boolean;
  /** The plain name written on the shape's scale and in the Position panel: "round the hole". */
  plain: string;
}

export interface Shape {
  id: ShapeId;
  family: ShapeFamily;
  name: string;
  blurb: string;
  u: Coord;
  v: Coord;
  /** Which first numbers join up: whole numbers only, any number (nothing wraps), or whole and half
   *  numbers (the Möbius strip: 0.5, 1.5, 2.5 … join up too). */
  n: 'whole' | 'any' | 'half';
  m: 'whole' | 'any' | 'unused';
  point(u: number, v: number): [number, number, number];
  pattern(n: number, m: number, u: number, v: number): Pair;
}

/** Extra facts the page needs about each shape (not part of the shared contract). */
export interface ShapeInfo extends Shape {
  /** Lower-case name used inside sentences: "In the donut". */
  noun: string;
  /** The position picked when this shape is chosen. */
  start: { u: number; v: number };
  /** Name of the second number in the tray, where the shape uses one. */
  mName: string;
  /** +1 if (d point/du) × (d point/dv) points out of the shape (or up for a flat one), else -1. */
  outward: 1 | -1;
}

const D = Math.PI / 180;
const cos = (d: number) => Math.cos(d * D);
const sin = (d: number) => Math.sin(d * D);

const angle = (name: string, short: string, plain: string, max = 360, wraps = true): Coord => ({
  name, short, plain, unit: '°', min: 0, max, wraps,
});
const dist = (name: string, short: string, plain: string): Coord => ({
  name, short, plain, unit: '', min: 0, max: 1, wraps: false,
});

const donutPattern = (n: number, m: number, A: number, B: number): Pair => cis(n * A + m * B);

const discPattern = (n: number, _m: number, u: number, v: number): Pair =>
  scale(cis(n * u), Math.pow(v, Math.abs(n)));

const nearWhole = (k: number) => Math.abs(k - Math.round(k)) < 1e-9;
/** A half number: 0.5, 1.5, 2.5, −0.5 … (twice it is whole, it is not whole itself). */
export const isHalf = (n: number): boolean => nearWhole(2 * n) && !nearWhole(n);

/** The Möbius strip's factor across it for pattern n: 1 for any number that is not a half number;
 *  for a half number (2·s − 1), −1 at one edge, 0 on the middle line, +1 at the other edge. */
export const stripAcross = (n: number, s: number): number => (isHalf(n) ? 2 * s - 1 : 1);

export const SHAPES: Record<ShapeId, ShapeInfo> = {
  donut: {
    id: 'donut', family: 'donut', name: 'Donut', noun: 'donut',
    blurb: 'Two angles, both wrap. A whole number goes round the hole.',
    u: angle('angle round the hole', 'A', 'round the hole'),
    v: angle('angle round the tube', 'B', 'round the tube'),
    // (no second number: SPEC 66. A row is one whole number; the pattern's second argument stays 0)
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 108 }, outward: 1,
    point(A, B) {
      const R = 1 + 0.42 * cos(B);
      return [R * cos(A), R * sin(A), 0.42 * sin(B)];
    },
    pattern: donutPattern,
  },
  tube: {
    id: 'tube', family: 'tube', name: 'Tube', noun: 'tube',
    blurb: 'Round the tube wraps, so a whole number goes round it.',
    u: angle('angle round the tube', 'A', 'round the tube'),
    v: dist('distance along the tube', 'h', 'along the tube'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.6 }, outward: 1,
    point: (A, h) => [0.55 * cos(A), 0.55 * sin(A), 2.4 * (h - 0.5)],
    pattern: (n, m, A, h) => cis(n * A + m * 360 * h),
  },
  sheet: {
    id: 'sheet', family: 'sheet', name: 'Flat sheet', noun: 'sheet',
    blurb: 'Nothing wraps: any number works, whole or not.',
    u: dist('distance across', 'across', 'across'),
    v: dist('distance up', 'up', 'up'),
    n: 'any', m: 'unused', mName: '',
    start: { u: 0.3, v: 0.6 }, outward: 1,
    point: (x, y) => [2.2 * (x - 0.5), 2.2 * (y - 0.5), 0],
    pattern: (n, m, x, y) => cis(360 * (n * x + m * y)),
  },
  disc: {
    id: 'disc', family: 'disc', name: 'Disc', noun: 'disc',
    blurb: 'Round the centre wraps; all patterns but 0 store (0, 0) at the centre.',
    u: angle('angle round the centre', 'A', 'round the centre'),
    v: dist('distance from the centre', 'r', 'out from the centre'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.7 }, outward: -1,
    point: (A, r) => [1.2 * r * cos(A), 1.2 * r * sin(A), 0],
    pattern: discPattern,
  },
  saddle: {
    id: 'saddle', family: 'disc', name: 'Saddle', noun: 'saddle',
    blurb: 'A disc bent into a saddle: the same positions and pairs as the disc.',
    u: angle('angle round the centre', 'A', 'round the centre'),
    v: dist('distance from the centre', 'r', 'out from the centre'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.7 }, outward: -1,
    point: (A, r) => [1.2 * r * cos(A), 1.2 * r * sin(A), 0.7 * r * r * cos(2 * A)],
    pattern: discPattern,
  },
  saddleinv: {
    id: 'saddleinv', family: 'disc', name: 'Inverted saddle', noun: 'inverted saddle',
    blurb: 'The saddle upside down: the same positions and pairs, dipping where the saddle rises.',
    u: angle('angle round the centre', 'A', 'round the centre'),
    v: dist('distance from the centre', 'r', 'out from the centre'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.7 }, outward: -1,
    // the saddle's height with a minus
    point: (A, r) => [1.2 * r * cos(A), 1.2 * r * sin(A), -0.7 * r * r * cos(2 * A)],
    pattern: discPattern,
  },
  sphere: {
    id: 'sphere', family: 'sphere', name: 'Sphere', noun: 'sphere',
    blurb: 'Round the equator wraps; all patterns but 0 are (0, 0) at the poles.',
    u: angle('angle round the equator', 'A', 'round the equator'),
    v: angle('angle down from the north pole', 'T', 'down from the north pole', 180, false),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 232, v: 60 }, outward: -1,
    point: (A, T) => [sin(T) * cos(A), sin(T) * sin(A), cos(T)],
    // sin T is exactly 0 at the poles (floating point gives 1e-16 at 180°, so say it outright).
    pattern: (n, _m, A, T) =>
      scale(cis(n * A), Math.pow(T % 180 === 0 ? 0 : Math.max(0, sin(T)), Math.abs(n))),
  },
  mobius: {
    id: 'mobius', family: 'strip', name: 'Möbius strip', noun: 'strip',
    blurb: 'A strip with a half twist: whole and half numbers both join up.',
    u: angle('angle round the strip', 'A', 'round the strip'),
    v: dist('distance across the strip', 's', 'across the strip'),
    n: 'half', m: 'unused', mName: '',
    start: { u: 64, v: 0.3 }, outward: -1,
    point(A, s) {
      const w = 0.45 * (2 * s - 1);
      const R = 1 + w * cos(A / 2);
      return [R * cos(A), R * sin(A), w * sin(A / 2)];
    },
    // whole n: the same all the way across; half n: times (2·s − 1); any other n: as on the donut
    // (and it does not join up)
    pattern: (n, _m, A, s) => (isHalf(n) ? scale(cis(n * A), 2 * s - 1) : cis(n * A)),
  },
  // ---- under "More" (SPEC.md section 44) ----
  conoid: {
    id: 'conoid', family: 'disc', name: 'Conoid', noun: 'conoid',
    blurb: 'A fan of level lines from a pole; the same positions as the disc.',
    u: angle('angle round the centre', 'A', 'round the centre'),
    v: dist('distance from the centre', 'r', 'out from the centre'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.7 }, outward: -1,
    // Plücker's conoid: each level line out from the pole has a height set by its angle alone. At
    // r = 0 the surface is the pole itself, a straight piece of line from height −0.5 to 0.5.
    point: (A, r) => [1.2 * r * cos(A), 1.2 * r * sin(A), 0.5 * sin(2 * A)],
    pattern: discPattern,
  },
  conoid3: {
    id: 'conoid3', family: 'disc', name: 'Conoid, 3 folds', noun: 'conoid',
    blurb: 'A conoid with three folds: it passes through itself along the pole.',
    u: angle('angle round the centre', 'A', 'round the centre'),
    v: dist('distance from the centre', 'r', 'out from the centre'),
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 0.7 }, outward: -1,
    // opposite lines have opposite heights (sin 3(A + 180°) = −sin 3A), so the pole is crossed twice
    point: (A, r) => [1.2 * r * cos(A), 1.2 * r * sin(A), 0.5 * sin(3 * A)],
    pattern: discPattern,
  },
  horn: {
    id: 'horn', family: 'donut', name: 'Horn torus', noun: 'horn torus',
    blurb: 'The donut with its hole closed to one point; the same positions and patterns.',
    u: angle('angle round the hole', 'A', 'round the hole'),
    v: angle('angle round the tube', 'B', 'round the tube'),
    // (no second number: SPEC 66. A row is one whole number; the pattern's second argument stays 0)
    n: 'whole', m: 'unused', mName: '',
    start: { u: 64, v: 108 }, outward: 1,
    // the tube's radius equals the distance of its middle from the axis, so every A meets at B = 180°
    point(A, B) {
      const R = 0.71 + 0.71 * cos(B);
      return [R * cos(A), R * sin(A), 0.71 * sin(B)];
    },
    pattern: donutPattern,
  },
};

/* ---------------- Spreads (SPEC.md sections 58, 60) ----------------
   The list can be spread several ways. Stripes is every shape's own pattern above. Every other spread
   gives each place one angle g from the white dot (Rings: g = d, the distance in degrees; Cross:
   g = a × b ÷ 180°; src/core/rings.ts), and pattern n stores cis(n × g). The switch is here, behind
   every shape's pattern, so every reader of the pattern (shape.pattern, termPair, storedPair) gets
   the spread in use with no test of its own. `SPREAD.angle` is null on Stripes. */
export const SPREAD: { angle: ((shape: Shape, u: number, v: number) => number) | null } = { angle: null };

// (one switch for each shared pattern, so the shapes of a family still share one pattern: the shape it
// is asked of is `this`, as every reader calls it as shape.pattern(…))
const spreadable = new Map<Shape['pattern'], Shape['pattern']>();
for (const s of Object.values(SHAPES)) {
  const stripes = s.pattern;
  let p = spreadable.get(stripes);
  if (!p) {
    p = function (this: Shape | undefined, n: number, m: number, u: number, v: number): Pair {
      const angle = SPREAD.angle;
      return angle && this ? cis(n * angle(this, u, v)) : stripes(n, m, u, v);
    };
    spreadable.set(stripes, p);
  }
  s.pattern = p;
}

/** The shape's own fact for the distance on Rings (SPEC 58.2), worked out from its point(): on the
 *  donut family the tube's radius ÷ the radius of the tube's middle circle; on the tube its length ÷
 *  the walk of one degree round it; on the Möbius strip its width ÷ the walk of one degree round its
 *  middle line. 1 for the other families (they do not use it). */
export function ringScale(s: Pick<Shape, 'family' | 'point'>): number {
  const pt = (u: number, v: number) => s.point(u, v);
  const len = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const degWalk = (radius: number) => (radius * Math.PI) / 180;
  switch (s.family) {
    case 'donut': {
      const outer = pt(0, 0), inner = pt(0, 180);
      const tube = len(outer, inner) / 2;
      const middle = (Math.hypot(outer[0]!, outer[1]!) + Math.hypot(inner[0]!, inner[1]!)) / 2;
      return tube / middle;
    }
    case 'tube': {
      const a = pt(0, 0), b = pt(0, 1);
      return len(a, b) / degWalk(Math.hypot(a[0]!, a[1]!));
    }
    case 'strip': {
      const mid = pt(0, 0.5);
      return len(pt(0, 0), pt(0, 1)) / degWalk(Math.hypot(mid[0]!, mid[1]!));
    }
    case 'sheet': case 'disc': case 'sphere': return 1;
  }
}

/** The eight buttons of the SHAPE strip, in order. */
export const SHAPE_ROW: ShapeId[] = ['horn', 'donut', 'tube', 'sheet', 'disc', 'saddle', 'saddleinv', 'sphere'];
/** The further shapes, under the strip's "More ▾" menu (SPEC.md section 44.1), in order. */
export const SHAPE_MORE: ShapeId[] = ['conoid', 'conoid3', 'mobius'];
/** Every shape: the strip's row, then those under "More". */
export const SHAPE_IDS: ShapeId[] = [...SHAPE_ROW, ...SHAPE_MORE];

export function shapeOf(id: ShapeId): ShapeInfo {
  return SHAPES[id];
}

/** Does the shape use the second number m? */
export function usesM(shape: Shape): boolean {
  return shape.m !== 'unused';
}

/* ---------------- named facts, asked by family ---------------- */

/** On the disc family and the sphere a pattern fades with distance (r^|n|, (sin T)^|n|): every angle
 *  meets at the centre or a pole, so every pattern except pattern 0 is (0, 0) there. Elsewhere every
 *  pattern has length 1 everywhere. */
export const fades = (s: Pick<Shape, 'family'>): boolean => s.family === 'disc' || s.family === 'sphere';

/** The positions where every angle meets (the pits): the disc family's centre, the sphere's two poles. */
export function pitsOf(s: Pick<Shape, 'family'>): { u: number; v: number }[] {
  if (s.family === 'disc') return [{ u: 0, v: 0 }];
  if (s.family === 'sphere') return [{ u: 0, v: 0 }, { u: 0, v: 180 }];
  return [];
}

/** Where the patterns fade to, in words: "the poles" on the sphere, "the centre" on the disc family. */
export const fadesTowards = (s: Pick<Shape, 'family'>): string => (s.family === 'sphere' ? 'the poles' : 'the centre');

/** Seen from straight above, every position is a different spot on the floor (the sheet and the disc
 *  family), so a map of the surface can be laid on the floor under it. */
export const overFloor = (s: Pick<Shape, 'family'>): boolean => s.family === 'sheet' || s.family === 'disc';

/* ---------------- putting a position into range ---------------- */

/** Bring a coordinate back into its range where it wraps (−17° is 343°). */
export function wrapCoord(c: { min: number; max: number; wraps: boolean }, w: number): number {
  if (!c.wraps) return w;
  const r = c.max - c.min;
  return ((((w - c.min) % r) + r) % r) + c.min;
}

/** The same position, with both coordinates in range. Every shape but one simply wraps each coordinate
 *  that wraps. On the Möbius strip (SPEC.md section 26.3) the join also moves the other coordinate:
 *  (A + 360°, across) is the position (A, 1 − across), so each time the angle is brought back by 360°
 *  you land on the other side of the middle line. */
export function wrapPosition(shape: Pick<Shape, 'family' | 'u' | 'v'>, p: { u: number; v: number }): { u: number; v: number } {
  if (shape.family === 'strip') {
    const r = shape.u.max - shape.u.min;
    const k = Math.floor((p.u - shape.u.min) / r);
    let u = p.u - k * r;
    if (u >= shape.u.max) u = shape.u.min; // rounding at exactly 360°
    const flip = k % 2 !== 0;
    return { u, v: flip ? shape.v.min + shape.v.max - p.v : p.v };
  }
  return { u: wrapCoord(shape.u, p.u), v: wrapCoord(shape.v, p.v) };
}

/** Does pattern n join up going once round the first coordinate (where it wraps)? Whole numbers join
 *  on every shape; any number on a shape where nothing wraps; on the Möbius strip half numbers too. */
export function numberJoins(shape: Pick<Shape, 'n'>, n: number): boolean {
  if (shape.n === 'any') return true;
  if (nearWhole(n)) return true;
  return shape.n === 'half' && isHalf(n);
}

/** The words for a number that does not join up on this shape: "not whole", or on the Möbius strip
 *  "not whole or half". */
export const notJoiningWords = (shape: Pick<Shape, 'n'>): string => (shape.n === 'half' ? 'not whole or half' : 'not whole');

/** Going once round the first coordinate does not come back to the same position (the Möbius strip:
 *  you arrive on the other side of the middle line, except on the middle line itself). */
export const roundFlips = (s: Pick<Shape, 'family'>): boolean => s.family === 'strip';

/** The one small line every figure that draws the line through your position going round the strip
 *  carries (SPEC.md 26.3), or null where it does not apply (another shape, the line across, or the
 *  middle line itself, which does close). `across` is the position's distance across. */
export function stripLineNote(s: Pick<Shape, 'family'>, axis: 'u' | 'v', across: number): string | null {
  if (!roundFlips(s) || axis !== 'u' || Math.abs(across - 0.5) < 1e-9) return null;
  const f = (x: number) => String(Math.round(x * 100) / 100);
  return `Once round this strip you arrive on the other side of the middle line (across ${f(across)} becomes ${f(1 - across)}), so this line does not close; twice round does.`;
}
