/* The digital protractors: walk a path of positions, add up how far the stored pair's direction turns.
   Positions are (u, v) in the shape's own coordinates. */

import { directionOf, lengthOf } from './pair';
import { pitsOf, roundFlips, wrapPosition, type ShapeInfo } from './shapes';
import { storedPair, type Term } from './sum';
import { turnAlong, cyclesAlong, POSITIONS_CEILING } from './analyse';
import { POSITIONS_PER_CYCLE } from './limits';
import { ringCentre, spreadNow, spreadGNow } from './rings';

export interface UV { u: number; v: number }

export interface Walk {
  /** Direction turned so far at each point of the path, in degrees (signed, anticlockwise +). */
  cum: number[];
  /** Total turn over the whole path. */
  total: number;
  /** The path passes through a position storing (0, 0): the turn is not defined there. */
  throughPit: boolean;
  /** The path crosses a seam where the stored pairs do not join up: the turn means nothing. */
  noJoin: boolean;
  /** Where the pits are, as fractions of the way along the path (0 … 1), by the one rule. */
  pits: number[];
  /** Fan and Swirl: the path goes round the pin (or another place where every direction meets).
   *  The pairs have no one value there, so a count round it says nothing about pits. */
  jumpInside: boolean;
}

/** THE pit rule, for the Measure panel, the loop dashboard and the shape alike: a position on the path
 *  is a pit when the length of its pair is below 0.00001 × the largest length on the path (and never
 *  above 0.000000001 for a path that stores nothing): every dip between two steps is narrowed down
 *  (a three-way search, 50 times) to its lowest point first. */
export const PIT_SHARE = 1e-5;
export const pitTolerance = (maxLen: number): number => Math.max(1e-9, maxLen * PIT_SHARE);

/** The pit rule in words, for every "The maths used" that reads a walk. */
export const PIT_RULE_WORDS = 'Pit check (one rule for the Measure panel, the shape and the loop figures): every dip in the length between two steps is narrowed down (a three-way search, 50 times); a length below 0.00001 × the largest length on the path counts as (0, 0). Then there is no direction there, and no turn or count.';
/** The steps rule in words, for the same blocks. */
export const STEPS_RULE_WORDS = 'Steps (one rule for the Measure panel, the shape and the loop figures, which walk the very same path): at least 720, and 36 for each time the fastest pattern goes round on the walk.';

const D = Math.PI / 180;

/** Signed difference b − a of two directions, in −180 … 180. */
export function turnBetween(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/**
 * Walk the stored pair along a path and add up its direction changes.
 *
 * Two things make the total meaningless, and both are checked properly:
 * - a pit on the path (a position storing (0, 0)): every dip in length between samples is refined to
 *   its lowest point, so a zero between two samples is not missed;
 * - a seam the pairs do not join across: wherever the path crosses the 0° / 360° line of a coordinate
 *   that wraps, the pairs either side of the line (both numbers) are compared.
 */
export function walkTurn(shape: ShapeInfo, terms: Term[], path: UV[]): Walk {
  const n = path.length;
  const cum: number[] = [];
  let total = 0;
  let prev: number | null = null;
  let maxLen = 0;
  const lens: number[] = [];
  const dirs: (number | null)[] = [];
  const pairs: { x: number; y: number }[] = [];
  for (const p of path) {
    const s = storedPair(shape, terms, p.u, p.v);
    pairs.push(s);
    const l = lengthOf(s);
    lens.push(l);
    if (l > maxLen) maxLen = l;
    dirs.push(directionOf(s));
  }
  const tiny = pitTolerance(maxLen);
  // Between two samples, step the short way round a coordinate that wraps: a disc circle's samples go
  // 359° then 1°, and the straight line between them would search the far side of the shape.
  const lenAt = (a: UV, b: UV, f: number) => lengthOf(storedPair(shape, terms,
    a.u + shortMove(shape.u, a.u, b.u) * f, a.v + shortMove(shape.v, a.v, b.v) * f));
  // How much the length can change between two samples (twice the largest change seen): a dip can only
  // reach 0 between samples if it is lower than that, so a constant field is never searched.
  let maxStep = 0;
  for (let i = 1; i < n; i++) maxStep = Math.max(maxStep, Math.abs(lens[i]! - lens[i - 1]!));

  // pits, by the one rule (pitTolerance): a sample below it, or a local dip whose lowest point, narrowed
  // down between its neighbours, is below it. Every pit is kept, as a fraction of the way along.
  const pits: number[] = [];
  const addPit = (t: number) => { if (!pits.some((q) => Math.abs(q - t) < 1e-4)) pits.push(t); };
  const last = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) if (lens[i]! < tiny) addPit(i / last);
  for (let i = 0; i < n; i++) {
    const l = lens[i]!;
    if (l < tiny) continue;
    const lp = i > 0 ? lens[i - 1]! : Infinity, ln = i < n - 1 ? lens[i + 1]! : Infinity;
    if (!(l <= lp && l <= ln) || l > 2 * maxStep + tiny) continue;
    for (const [a, b] of [[i - 1, i], [i, i + 1]] as const) {
      if (a < 0 || b >= n) continue;
      const A = path[a]!, B = path[b]!;
      let lo = 0, hi = 1;
      for (let k = 0; k < 50; k++) {
        const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
        if (lenAt(A, B, m1) < lenAt(A, B, m2)) hi = m2; else lo = m1;
      }
      const m = (lo + hi) / 2;
      if (lenAt(A, B, m) < tiny) { addPit((a + m) / last); break; }
    }
  }
  pits.sort((p, q) => p - q);
  const throughPit = pits.length > 0;

  // seams: compare the pairs either side of every wrapping line the path crosses
  let noJoin = false;
  const tol = 1e-6 * (maxLen + 1);
  const crosses = (c: typeof shape.u, wa: number, wb: number) => {
    const range = c.max - c.min;
    if (Math.abs(wb - wa) > range / 2) return true; // jumped back across the line (wrapped coordinates)
    return Math.floor((wa - c.min) / range + 1e-9) !== Math.floor((wb - c.min) / range + 1e-9);
  };
  for (let i = 1; i < n && !noJoin; i++) {
    const a = path[i - 1]!, b = path[i]!;
    for (const which of ['u', 'v'] as const) {
      const c = which === 'u' ? shape.u : shape.v;
      if (!c.wraps || !crosses(c, a[which], b[which])) continue;
      const other = which === 'u' ? (a.v + b.v) / 2 : (a.u + b.u) / 2;
      // the pair the rule gives at the end of the coordinate, against the pair stored at the position
      // that is (wrapPosition: the start again; on the Möbius strip the start on the other side of the
      // middle line)
      const end = which === 'u' ? { u: c.max, v: other } : { u: other, v: c.max };
      const back = wrapPosition(shape, end);
      const p0 = storedPair(shape, terms, back.u, back.v);
      const p1 = storedPair(shape, terms, end.u, end.v);
      if (Math.abs(p0.x - p1.x) > tol || Math.abs(p0.y - p1.y) > tol) { noJoin = true; break; }
    }
  }

  // jumps of the spread itself on the way (Fan and Swirl: where dir passes 0°, the pair of a number
  // that is not whole jumps; and wherever else a spread meets itself with a jump): every step over
  // which g changes by more than 90° is halved 40 times, keeping the half where g changes most, and
  // the pairs at the two ends of what is left are compared
  const spread = spreadNow();
  let jumpInside = false;
  if (spread !== 'stripes') {
    const gs = path.map((p) => spreadGNow(shape, p.u, p.v));
    const jtol = 1e-4 * (maxLen + 1);
    const at = (A: UV, B: UV, f: number): UV => ({ u: A.u + shortMove(shape.u, A.u, B.u) * f, v: A.v + shortMove(shape.v, A.v, B.v) * f });
    for (let i = 1; i < n && !noJoin; i++) {
      if (!(Math.abs(gs[i]! - gs[i - 1]!) > 90)) continue;
      const A = path[i - 1]!, B = path[i]!;
      let lo = 0, hi = 1, glo = gs[i - 1]!, ghi = gs[i]!;
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2, q = at(A, B, m), gm = spreadGNow(shape, q.u, q.v);
        if (Math.abs(gm - glo) >= Math.abs(ghi - gm)) { hi = m; ghi = gm; } else { lo = m; glo = gm; }
      }
      const qa = at(A, B, lo), qb = at(A, B, hi);
      const sa = storedPair(shape, terms, qa.u, qa.v), sb = storedPair(shape, terms, qb.u, qb.v);
      if (Math.abs(sa.x - sb.x) > jtol || Math.abs(sa.y - sb.y) > jtol) noJoin = true;
    }
    // Fan and Swirl: dir winds once round the pin (and round each place where the offsets meet at 0
    // again); a path round such a place goes round a place where every direction meets
    if (spread === 'fan' || spread === 'swirl') {
      let wind = 0;
      for (let i = 1; i < n; i++) wind += turnBetween(gs[i - 1]!, gs[i]!);
      jumpInside = Math.abs(wind) > 180;
    }
  }

  // The turn from one sample to the next follows the pair between them (turnAlong splits any step of
  // more than 45°): with a large whole number in the shape the direction can swing most of the way
  // round between two samples, and the short way round would then count the wrong number of turns.
  let prevI = -1;
  for (let i = 0; i < n; i++) {
    const d = dirs[i]!;
    if (d !== null && prev !== null) {
      const A = path[prevI]!, B = path[i]!;
      const du = shortMove(shape.u, A.u, B.u), dv = shortMove(shape.v, A.v, B.v);
      const between = (f: number) => storedPair(shape, terms, A.u + du * f, A.v + dv * f);
      total += turnAlong(between, 0, 1, pairs[prevI]!, pairs[i]!) ?? turnBetween(prev, d);
    }
    if (d !== null) { prev = d; prevI = i; }
    cum.push(total);
  }
  return { cum, total, throughPit, noJoin, pits, jumpInside };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Straight path in the coordinates from a to b (no wrapping). */
export function pathBetween(a: UV, b: UV, steps = 720): UV[] {
  const out: UV[] = [];
  for (let i = 0; i <= steps; i++) out.push({ u: lerp(a.u, b.u, i / steps), v: lerp(a.v, b.v, i / steps) });
  return out;
}

/** How far to move from a to b in a coordinate: the short way round where it wraps (350° to 10° is
 *  +20°), straight otherwise. */
export function shortMove(c: { min: number; max: number; wraps: boolean }, a: number, b: number): number {
  const d = b - a;
  if (!c.wraps) return d;
  const r = c.max - c.min;
  let m = ((d % r) + r) % r;
  if (m > r / 2) m -= r;
  return m;
}

/** How far to move from a to b in each coordinate: the short way round where a coordinate wraps. On
 *  the Möbius strip a short way that crosses the 0° line arrives on the other side of the middle line,
 *  so it aims for b's position as seen from there, (b.u ± 360°, 1 − b.v) (SPEC 26.3). */
export function betweenMove(shape: ShapeInfo, a: UV, b: UV): { du: number; dv: number } {
  const du = shortMove(shape.u, a.u, b.u);
  if (roundFlips(shape)) {
    const end = a.u + du;
    const crosses = end < shape.u.min || end >= shape.u.max;
    return { du, dv: (crosses ? shape.v.min + shape.v.max - b.v : b.v) - a.v };
  }
  return { du, dv: shortMove(shape.v, a.v, b.v) };
}

/** The path between two positions, taking the short way round any coordinate that wraps. The
 *  coordinates may run past 360° or below 0° (they are not wrapped back), so the path is continuous. */
export function pathBetweenOn(shape: ShapeInfo, a: UV, b: UV, steps = 720): UV[] {
  const { du, dv } = betweenMove(shape, a, b);
  const out: UV[] = [];
  for (let i = 0; i <= steps; i++) out.push({ u: a.u + (du * i) / steps, v: a.v + (dv * i) / steps });
  return out;
}


/** How many times round the coordinate the loop goes before it is back where it started: once on every
 *  shape, but twice round the Möbius strip (once round lands on the other side of the middle line). */
export function loopTurns(shape: ShapeInfo, which: 'u' | 'v' | 'circle'): 1 | 2 {
  return which === 'u' && roundFlips(shape) ? 2 : 1;
}

/** Round the first coordinate (which = 'u') or the second ('v') at this position, starting at 0, until
 *  it is back where it started: once round; twice round the Möbius strip (0° to 720°, its coordinates
 *  not wrapped back, so it is continuous: past 360° it is on the other side of the middle line). */
export function loopRound(shape: ShapeInfo, at: UV, which: 'u' | 'v', steps = 720): UV[] {
  const c = which === 'u' ? shape.u : shape.v;
  const end = c.min + (c.max - c.min) * loopTurns(shape, which);
  const out: UV[] = [];
  for (let i = 0; i <= steps; i++) {
    const w = lerp(c.min, end, i / steps);
    out.push(which === 'u' ? { u: w, v: at.v } : { u: at.u, v: w });
  }
  return out;
}

/** The fewest steps any walk takes. */
export const WALK_STEPS_MIN = 720;
/** Steps for each time the fastest pattern goes round along a walk (three times the drawing rule: the
 *  X-Y figure draws the walk on graph paper, where a fast loop would otherwise show its corners). */
export const WALK_STEPS_PER_CYCLE = 3 * POSITIONS_PER_CYCLE;

/** How many times the fastest pattern goes round along the walk: round the first coordinate (twice
 *  that round the Möbius strip, which the loop goes twice round), round the second, or for a small
 *  circle or a path between, at most the larger of the two. */
export function walkCycles(shape: ShapeInfo, terms: Term[], kind: 'between' | 'loop', loop: 'u' | 'v' | 'circle'): number {
  const cu = cyclesAlong(shape, terms, 'u'), cv = cyclesAlong(shape, terms, 'v');
  if (kind === 'loop' && loop === 'u') return cu * loopTurns(shape, 'u');
  if (kind === 'loop' && loop === 'v') return cv;
  return Math.max(cu, cv);
}

/** THE number of steps of a walk, for the Measure panel, the shape and the loop dashboard alike: at
 *  least 720, and 36 for each time the fastest pattern goes round on it, at most POSITIONS_CEILING − 1. */
export function walkSteps(shape: ShapeInfo, terms: Term[], kind: 'between' | 'loop', loop: 'u' | 'v' | 'circle'): number {
  return Math.min(POSITIONS_CEILING - 1, Math.max(WALK_STEPS_MIN, Math.ceil(WALK_STEPS_PER_CYCLE * walkCycles(shape, terms, kind, loop))));
}

const wrap360 = (a: number) => ((a % 360) + 360) % 360;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/**
 * A small circle on the surface round a position, of radius `size` (surface distance), anticlockwise
 * seen from outside (or from above for flat shapes). On the disc family (disc, saddle, inverted saddle,
 * the conoids, a circle on the floor under them)
 * it is a true circle in the plane, so it can go round the centre; on the sphere it is a true circle on
 * the ball, so it can go round a pole. Elsewhere it is a circle in the coordinates scaled to the surface.
 */
export function smallCircle(shape: ShapeInfo, at: UV, size: number, steps = 720): UV[] {
  const out: UV[] = [];
  for (let i = 0; i <= steps; i++) out.push(circlePoint(shape, at, size, i / steps));
  return out;
}

/** One point of the small circle, a fraction f (0 … 1) of the way round. */
export function circlePoint(shape: ShapeInfo, at: UV, size: number, f: number): UV {
  const t = 2 * Math.PI * f;
  const c = Math.cos(t), s = Math.sin(t);
  switch (shape.family) {
    case 'donut': {
      // this shape's own tube (the donut: radius 0.42, its middle 1 from the axis; the horn torus:
      // 0.71 and 0.71). Round the hole the radius is the distance from the axis here; at the horn
      // torus's point it is 0, so it is kept to at least a twentieth of the tube's.
      const tr = shape.point(0, 90)[2], mid = shape.point(0, 0)[0] - tr;
      const R = Math.max(0.05 * tr, mid + tr * Math.cos(at.v * D));
      return { u: at.u + (size * c) / R / D, v: at.v + (size * s) / tr / D };
    }
    case 'tube':
      return { u: at.u + (size * c) / 0.55 / D, v: clamp(at.v + (size * s) / 2.4, 0, 1) };
    case 'sheet':
      return { u: clamp(at.u + (size * c) / 2.2, 0, 1), v: clamp(at.v + (size * s) / 2.2, 0, 1) };
    case 'disc': {
      const X = 1.2 * at.v * Math.cos(at.u * D) + size * c;
      const Y = 1.2 * at.v * Math.sin(at.u * D) + size * s;
      const r = Math.min(1, Math.hypot(X, Y) / 1.2);
      return { u: wrap360(Math.atan2(Y, X) / D), v: r };
    }
    case 'sphere': {
      const A = at.u * D, T = at.v * D;
      const p = [Math.sin(T) * Math.cos(A), Math.sin(T) * Math.sin(A), Math.cos(T)];
      // East and north at the position (at a pole, any pair of directions at right angles).
      let e = [-Math.sin(A), Math.cos(A), 0];
      let n = [-Math.cos(T) * Math.cos(A), -Math.cos(T) * Math.sin(A), Math.sin(T)];
      if (Math.sin(T) < 1e-9) { e = [1, 0, 0]; n = [0, Math.cos(T) > 0 ? 1 : -1, 0]; }
      const q = [0, 1, 2].map((k) => Math.cos(size) * p[k]! + Math.sin(size) * (c * e[k]! + s * n[k]!));
      return { u: wrap360(Math.atan2(q[1]!, q[0]!) / D), v: Math.acos(clamp(q[2]!, -1, 1)) / D };
    }
    case 'strip': {
      // a circle in the coordinates scaled to the surface: round the strip the radius at this place
      // (1 + w·cos(A/2) with w = 0.45·(2s − 1)), across it 0.9 for the whole width. It may run past
      // 0° or 360°: the point is put into range (onto the other side of the middle line) by
      // wrapPosition where it is read.
      const w = 0.45 * (2 * at.v - 1);
      const R = 1 + w * Math.cos((at.u / 2) * D);
      return { u: at.u + (size * c) / R / D, v: clamp(at.v + (size * s) / 0.9, 0, 1) };
    }
  }
}

/** Where the protractor's marker is at t (0 … 1): along the path between the two positions, or
 *  round the chosen loop. The same points the paths above are made of. */
export function measurePoint(
  shape: ShapeInfo, kind: 'between' | 'loop', probe: UV, probe2: UV, loop: 'u' | 'v' | 'circle', size: number, t: number,
): UV {
  const f = Math.max(0, Math.min(1, t));
  const wrap = (p: UV): UV => wrapPosition(shape, p);
  if (kind === 'between') {
    const { du, dv } = betweenMove(shape, probe, probe2);
    return wrap({ u: probe.u + du * f, v: probe.v + dv * f });
  }
  if (loop === 'circle') return wrap(circlePoint(shape, probe, size, f));
  const c = loop === 'u' ? shape.u : shape.v;
  const turns = loopTurns(shape, loop);
  const w = lerp(c.min, c.min + (c.max - c.min) * turns, f);
  const at = loop === 'u' ? { u: w, v: probe.v } : { u: probe.u, v: w };
  // twice round the Möbius strip: the second round is on the other side of the middle line
  return turns === 2 ? wrap(at) : at;
}

/** Can this loop be shrunk to a single position while staying on the shape? */
export function loopCanShrink(shape: ShapeInfo, loop: 'u' | 'v' | 'circle'): boolean {
  if (loop === 'circle') return true;
  // Round the angle of the disc family or the sphere: every angle meets at the centre or a pole.
  if (loop === 'u') return pitsOf(shape).length > 0;
  return false;
}

/** The count: total turn in whole times round. */
export function countOf(total: number): number {
  return Math.round(total / 360) || 0; // never −0
}

/** What "Between two positions" reads (SPEC section 19), in the order the panel says it. */
export interface BetweenReading {
  /** How far apart in each coordinate, the short way where it wraps. */
  du: number;
  dv: number;
  /** The short way crossed the 0° line of that coordinate. */
  acrossU: boolean;
  acrossV: boolean;
  /** Direction of the stored pair at each dot (null where it is (0, 0)). */
  dirA: number | null;
  dirB: number | null;
  /** The angle between the two pairs, the short way, signed (the protractor reading). */
  angle: number | null;
  /** How far the direction turned on the way, signed. */
  turned: number;
  /** The turn was steady along the path (as good as a constant rate). */
  steady: boolean;
  /** Turn for every 1 moved in the first coordinate, when steady and there is a move. */
  rate: number | null;
  /** The furthest the direction went each way from where it started (for an unsteady turn). */
  maxUp: number;
  maxDown: number;
}

export function readBetween(shape: ShapeInfo, terms: Term[], a: UV, b: UV, walk: Walk): BetweenReading {
  const { du, dv } = betweenMove(shape, a, b);
  const out = (c: { min: number; max: number; wraps: boolean }, w: number, d: number) => c.wraps && (w + d < c.min || w + d > c.max);
  const dirA = directionOf(storedPair(shape, terms, a.u, a.v));
  const dirB = directionOf(storedPair(shape, terms, b.u, b.v));
  const angle = dirA === null || dirB === null ? null : turnBetween(dirA, dirB);
  const n = walk.cum.length;
  const turned = walk.total;
  let dev = 0, maxUp = 0, maxDown = 0;
  for (let i = 0; i < n; i++) {
    const c = walk.cum[i]!;
    const lin = n > 1 ? (turned * i) / (n - 1) : 0;
    dev = Math.max(dev, Math.abs(c - lin));
    maxUp = Math.max(maxUp, c);
    maxDown = Math.min(maxDown, c);
  }
  const steady = dev <= Math.max(1, 0.03 * Math.abs(turned));
  const rate = steady && Math.abs(du) > 1e-9 ? turned / du : null;
  return { du, dv, acrossU: out(shape.u, a.u, du), acrossV: out(shape.v, a.v, dv), dirA, dirB, angle, turned, steady, rate, maxUp, maxDown };
}

/** The one path "Between two positions" and "Round a loop" walk, for every part of the page: the 3D
 *  figure, the Measure panel, the loop dashboard, the graph paper section and the sound. */
export interface MeasurePath {
  kind: 'between' | 'loop';
  /** Points along it, t = i / (n − 1). Coordinates run on past 360° or below 0° (not wrapped back), so
   *  the path is continuous and crossings of the 0° line can be found. */
  points: UV[];
  /** A loop comes back to where it started; a path between two positions does not. */
  closed: boolean;
  /** The exact position at t (0 … 1), brought back into each coordinate's range (for readings). */
  pointAt(t: number): UV;
}

export function measurePath(
  shape: ShapeInfo, kind: 'between' | 'loop', probe: UV, probe2: UV, loop: 'u' | 'v' | 'circle', size: number, steps = WALK_STEPS_MIN,
): MeasurePath {
  const points = kind === 'between'
    ? pathBetweenOn(shape, probe, probe2, steps)
    : loop === 'circle' ? smallCircle(shape, probe, size, steps) : loopRound(shape, probe, loop, steps);
  return {
    kind, points, closed: kind === 'loop',
    pointAt: (t) => measurePoint(shape, kind, probe, probe2, loop, size, t),
  };
}

/** THE walk every part of the page reads (the Measure panel, the shape's path and marker, the loop
 *  dashboard): one path with walkSteps steps, and the turn along it with the one pit rule. The same
 *  inputs give the same object back, so no two parts can ever show different counts. */
export interface MeasureWalk { route: MeasurePath; walk: Walk; steps: number }
let lastWalk: { key: unknown[]; out: MeasureWalk } | null = null;
export function measureWalk(
  shape: ShapeInfo, terms: Term[], kind: 'between' | 'loop', probe: UV, probe2: UV, loop: 'u' | 'v' | 'circle', size: number,
): MeasureWalk {
  // (the pairs on the path depend on the spread in use and its pin as well: core/rings.ts)
  const c = ringCentre();
  const key = [shape, terms, kind, probe, probe2, loop, size, spreadNow(), c.u, c.v];
  if (lastWalk && lastWalk.key.every((k, i) => k === key[i])) return lastWalk.out;
  const steps = walkSteps(shape, terms, kind, loop);
  const route = measurePath(shape, kind, probe, probe2, loop, size, steps);
  const out = { route, walk: walkTurn(shape, terms, route.points), steps };
  lastWalk = { key, out };
  return out;
}
