/* Pairs: the only thing a position stores. Plain numbers (x, y). Angles are in degrees. */

export type Pair = { x: number; y: number };

const RAD = Math.PI / 180;

/** The pair you land on after going d degrees round the circle of radius 1 from (1, 0). */
export function cis(d: number): Pair {
  // Exact values at multiples of 90° keep tests and readouts free of 6e-17 noise.
  const r = ((d % 360) + 360) % 360;
  if (r === 0) return { x: 1, y: 0 };
  if (r === 90) return { x: 0, y: 1 };
  if (r === 180) return { x: -1, y: 0 };
  if (r === 270) return { x: 0, y: -1 };
  return { x: Math.cos(d * RAD), y: Math.sin(d * RAD) };
}

export function add(a: Pair, b: Pair): Pair {
  return { x: a.x + b.x, y: a.y + b.y };
}

/** Multiply two pairs (lengths multiply, directions add). */
export function mul(a: Pair, b: Pair): Pair {
  return { x: a.x * b.x - a.y * b.y, y: a.x * b.y + a.y * b.x };
}

export function scale(a: Pair, k: number): Pair {
  return { x: a.x * k, y: a.y * k };
}

export const ZERO: Pair = Object.freeze({ x: 0, y: 0 }) as Pair;

/** Length of the pair, worked out from x and y with a triangle. */
export function lengthOf(p: Pair): number {
  return Math.hypot(p.x, p.y);
}

/** Direction of the pair in degrees, 0 to 360 (360 itself is reported as 0). null for (0, 0). */
export function directionOf(p: Pair): number | null {
  if (lengthOf(p) < 1e-9) return null;
  let d = Math.atan2(p.y, p.x) / RAD;
  if (d < 0) d += 360;
  if (d >= 360) d -= 360;
  return d;
}
