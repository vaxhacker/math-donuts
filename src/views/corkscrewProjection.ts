/* The corkscrew's own small orthographic projection (SPEC section 12). Pure, no DOM.

   World axes of the box:
     X: along the box, left to right: the position along the line (0 … LENGTH);
     Y: up: y of the stored pair;
     Z: away from you: x of the stored pair.
   The camera is given by two angles in degrees: `turn` (round the upright axis; positive looks from
   the right, towards the start of the line) and `tilt` (positive looks down from above).

     the front  turn 0,  tilt 0:   screen (right, up) = (X, Y)  → (position, y)
     above      turn 0,  tilt 90:  screen (right, up) = (X, Z)  → (position, x)
     the end    turn 90, tilt 0:   screen (right, up) = (Z, Y)  → (x, y)
   With this handedness the three flat views come out the usual way round. */

export const LENGTH = 3;
/** Half the side of the square cross-section. */
export const HALF = 0.5;

export type Vec3 = [number, number, number];
export interface Camera { turn: number; tilt: number }

export type LookName = 'corner' | 'front' | 'above' | 'end';
export const LOOKS: Record<LookName, Camera> = {
  corner: { turn: 38, tilt: 20 },
  front: { turn: 0, tilt: 0 },
  above: { turn: 0, tilt: 90 },
  end: { turn: 90, tilt: 0 },
};

const D = Math.PI / 180;

/** The camera's right, up and forward (into the screen) directions in world axes. */
export function cameraAxes(cam: Camera): { right: Vec3; up: Vec3; forward: Vec3 } {
  const t = cam.turn * D, p = cam.tilt * D;
  const forward: Vec3 = [-Math.sin(t) * Math.cos(p), -Math.sin(p), Math.cos(t) * Math.cos(p)];
  const right: Vec3 = [Math.cos(t), 0, Math.sin(t)];
  // up = forward × right
  const up: Vec3 = [
    forward[1] * right[2] - forward[2] * right[1],
    forward[2] * right[0] - forward[0] * right[2],
    forward[0] * right[1] - forward[1] * right[0],
  ];
  return { right, up, forward };
}

/** Screen coordinates (right, up) and depth (into the screen) of a world point. */
export function project(cam: Camera, p: Vec3): { x: number; y: number; depth: number } {
  const { right, up, forward } = cameraAxes(cam);
  const dot = (a: Vec3) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
  return { x: clean(dot(right)), y: clean(dot(up)), depth: clean(dot(forward)) };
}

/** Exact zeros instead of 6e-17 noise, so the flat views are exactly flat. */
function clean(v: number): number {
  return Math.abs(v) < 1e-12 ? 0 : v;
}

/** The world point of a stored pair (x, y) at a fraction f (0 … 1) of the way along the line,
 *  with pair values scaled by k (world units per unit of x or y). */
export function pairPoint(f: number, x: number, y: number, k: number): Vec3 {
  return [f * LENGTH, y * k, x * k];
}

/** Ease between two cameras, s from 0 to 1 (smooth start and stop). */
export function blendCamera(a: Camera, b: Camera, s: number): Camera {
  const e = s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2;
  return { turn: a.turn + (b.turn - a.turn) * e, tilt: a.tilt + (b.tilt - a.tilt) * e };
}

/** Which named view a camera is (within half a degree), or null when turned by hand. */
export function lookOf(cam: Camera): LookName | null {
  for (const k of Object.keys(LOOKS) as LookName[]) {
    const l = LOOKS[k];
    if (Math.abs(l.turn - cam.turn) < 0.5 && Math.abs(l.tilt - cam.tilt) < 0.5) return k;
  }
  return null;
}
