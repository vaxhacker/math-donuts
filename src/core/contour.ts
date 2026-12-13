/* Level lines (contours) on the u-v grid: where a quantity (x, y or length of the stored pair) equals a
   given level. Marching squares; the 3D figure and the unrolled view both draw these segments. */

/**
 * The line segments where `field` equals `level`.
 *
 * `field` holds one value per grid point of an (nu + 1) × (nv + 1) grid, row by row:
 * the value at column i, row j is field[j * (nu + 1) + i].
 *
 * Returns a flat list [i0, j0, i1, j1, i0, j0, i1, j1, …] in grid units (fractions of a column or
 * row), one segment per four numbers. To get coordinates: u = u.min + (u.max − u.min) · i / nu, and
 * the same for v with j / nv.
 */
export function contourSegments(field: ArrayLike<number>, nu: number, nv: number, level: number): Float64Array {
  const W = nu + 1;
  const out: number[] = [];
  const f = (i: number, j: number) => field[j * W + i]! - level;
  // where along an edge from value p to value q the level is crossed (0 … 1)
  const cut = (p: number, q: number) => (p === q ? 0.5 : p / (p - q));
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = f(i, j), b = f(i + 1, j), c = f(i + 1, j + 1), d = f(i, j + 1);
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
      // a point on each edge the level crosses (a value exactly on the level counts as above)
      const pts: [number, number][] = [];
      const above = (x: number) => x >= 0;
      if (above(a) !== above(b)) pts.push([i + cut(a, b), j]);         // bottom: a → b
      if (above(b) !== above(c)) pts.push([i + 1, j + cut(b, c)]);     // right: b → c
      if (above(d) !== above(c)) pts.push([i + cut(d, c), j + 1]);     // top: d → c
      if (above(a) !== above(d)) pts.push([i, j + cut(a, d)]);         // left: a → d
      if (pts.length === 2) {
        out.push(pts[0]![0], pts[0]![1], pts[1]![0], pts[1]![1]);
      } else if (pts.length === 4) {
        // A saddle cell: join the edges so the lines go round the corners that share the centre's side.
        const centre = (a + b + c + d) / 4;
        const [bot, right, top, left] = pts as [[number, number], [number, number], [number, number], [number, number]];
        if (above(centre) === above(a)) {
          out.push(...bot, ...right, ...top, ...left);
        } else {
          out.push(...bot, ...left, ...top, ...right);
        }
      }
    }
  }
  return new Float64Array(out);
}

/* ---------- lines of equal direction (SPEC 53) ---------- */

const D2R = Math.PI / 180;

/**
 * The line of direction d (degrees): where the stored pair (x, y) points along d. That is where
 * y·cos d − x·sin d = 0 (the pair lies on the line through (0, 0) at angle d) on the side where
 * x·cos d + y·sin d > 0 (it points along d, not the opposite way). The first is contoured with
 * contourSegments and the pieces whose middle is on the second side are kept, so the jump from 360°
 * to 0° draws nothing false. Every direction's line runs into every pit (where the pair is (0, 0)).
 * `sx`, `sy`: x and y at each grid point, laid out as for contourSegments. Same output form.
 */
export function directionSegments(sx: ArrayLike<number>, sy: ArrayLike<number>, nu: number, nv: number, d: number): Float64Array {
  const c = Math.cos(d * D2R), s = Math.sin(d * D2R);
  const W = nu + 1, n = W * (nv + 1);
  const f = new Float64Array(n);
  for (let k = 0; k < n; k++) f[k] = sy[k]! * c - sx[k]! * s;
  const seg = contourSegments(f, nu, nv, 0);
  const along = (fi: number, fj: number) => {
    const i0 = Math.min(nu - 1, Math.floor(fi)), j0 = Math.min(nv - 1, Math.floor(fj));
    const a = fi - i0, b = fj - j0;
    const k00 = j0 * W + i0, k10 = k00 + 1, k01 = k00 + W, k11 = k01 + 1;
    const g = (k: number) => sx[k]! * c + sy[k]! * s;
    return g(k00) * (1 - a) * (1 - b) + g(k10) * a * (1 - b) + g(k01) * (1 - a) * b + g(k11) * a * b;
  };
  const out: number[] = [];
  for (let k = 0; k < seg.length; k += 4) {
    if (along((seg[k]! + seg[k + 2]!) / 2, (seg[k + 1]! + seg[k + 3]!) / 2) > 0) out.push(seg[k]!, seg[k + 1]!, seg[k + 2]!, seg[k + 3]!);
  }
  return new Float64Array(out);
}

/** Do all the pairs lie on one line through (0, 0)? (A standing wave: y is 0 everywhere, or any list
 *  whose pairs only ever point two opposite ways.) Then there are only two directions: no lines. */
export function onOneLine(sx: ArrayLike<number>, sy: ArrayLike<number>, n: number): boolean {
  let rx = 0, ry = 0, big = 0;
  for (let k = 0; k < n; k++) { const l = Math.hypot(sx[k]!, sy[k]!); if (l > big) { big = l; rx = sx[k]!; ry = sy[k]!; } }
  if (big < 1e-9) return true;
  for (let k = 0; k < n; k++) if (Math.abs(sx[k]! * ry - sy[k]! * rx) > 1e-6 * big * big) return false;
  return true;
}

/** The direction lines' "spacing" when the pairs all lie on one line through (0, 0) and there are no
 *  lines: 0 where they point two opposite ways (a standing wave), DIR_ONE_WAY where they all point
 *  one way, DIR_NO_WAY where every pair is (0, 0) and there is no direction at all. */
export const DIR_ONE_WAY = -1, DIR_NO_WAY = -2;
export function oneLineStep(sx: ArrayLike<number>, sy: ArrayLike<number>, n: number): number {
  let rx = 0, ry = 0, big = 0;
  for (let k = 0; k < n; k++) { const l = Math.hypot(sx[k]!, sy[k]!); if (l > big) { big = l; rx = sx[k]!; ry = sy[k]!; } }
  if (big < 1e-9) return DIR_NO_WAY;
  for (let k = 0; k < n; k++) if (sx[k]! * rx + sy[k]! * ry < -1e-6 * big * big) return 0;
  return DIR_ONE_WAY;
}
/** onOneLine and oneLineStep in one go: the longest pair found once (by its length squared), then one
 *  pass that checks every pair is on its line and which way each points. DIR_NO_WAY, DIR_ONE_WAY or 0
 *  (two opposite ways) when there are no direction lines; null when the pairs point more ways than
 *  that. The same tests, with the same tolerances, as the two apart. */
export function directionKind(sx: ArrayLike<number>, sy: ArrayLike<number>, n: number): number | null {
  let rx = 0, ry = 0, big2 = 0;
  for (let k = 0; k < n; k++) { const x = sx[k]!, y = sy[k]!, l2 = x * x + y * y; if (l2 > big2) { big2 = l2; rx = x; ry = y; } }
  if (big2 < 1e-18) return DIR_NO_WAY;
  const off = 1e-6 * big2;
  let opposite = false;
  for (let k = 0; k < n; k++) {
    const x = sx[k]!, y = sy[k]!;
    if (Math.abs(x * ry - y * rx) > off) return null;
    if (x * rx + y * ry < -off) opposite = true;
  }
  return opposite ? 0 : DIR_ONE_WAY;
}

/** Why there are no direction lines, for a "spacing" of 0 or below (oneLineStep). */
export function noDirectionWords(step: number): string {
  if (step === DIR_NO_WAY) return 'every pair is (0, 0): no direction anywhere, no lines';
  if (step === DIR_ONE_WAY) return 'every pair points the same way: one direction, no lines';
  return 'only two directions here (a standing wave): no lines';
}

/** The spacing of the direction lines: 30°, or 90°, then 180°, when 30° would put more than
 *  `maxLines` lines across the busiest row or column of the grid (the crowding rule of the level
 *  lines). Counted from how far round the direction turns along each row and column. */
export function directionStep(sx: ArrayLike<number>, sy: ArrayLike<number>, nu: number, nv: number, maxLines: number): number {
  const W = nu + 1;
  let most = 0;
  const run = (k0: number, stride: number, len: number) => {
    let turned = 0, prev = NaN;
    for (let t = 0; t < len; t++) {
      const k = k0 + t * stride, x = sx[k]!, y = sy[k]!;
      if (Math.hypot(x, y) < 1e-9) { prev = NaN; continue; }
      const a = Math.atan2(y, x) / D2R;
      if (!Number.isNaN(prev)) { let dd = a - prev; dd -= 360 * Math.round(dd / 360); turned += Math.abs(dd); }
      prev = a;
    }
    if (turned > most) most = turned;
  };
  for (let j = 0; j <= nv; j++) run(j * W, 1, W);
  for (let i = 0; i <= nu; i++) run(i, W, nv + 1);
  for (const step of [30, 90]) if (most / step <= maxLines) return step;
  return 180;
}

/** Is the field the same everywhere, up to rounding? (Pattern 3 alone on the donut has length 1 at
 *  every position; float rounding would otherwise scatter thousands of tiny bogus lines.) Shared with
 *  the unrolled view. `slack`: how far each value may be off as it was worked out (a spread's table,
 *  read between its samples: shape3d/grid.ts ringTable's err), allowed on top. */
export function isFlatField(min: number, max: number, slack = 0): boolean {
  return !(max - min > 1e-6 * Math.max(1, Math.abs(min), Math.abs(max)) + slack);
}

/** The levels every `step` from the lowest to the highest value in the field (none for a flat field). */
export function contourLevels(min: number, max: number, step = 0.25): number[] {
  const out: number[] = [];
  // (none for a field that is not finite numbers, and never more than CONTOUR_MOST levels)
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(step > 0) || isFlatField(min, max)) return out;
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + 1e-9 && out.length < CONTOUR_MOST; k++) out.push(Math.round(k * step * 1000) / 1000);
  return out;
}
/** The most levels contourLevels gives. */
export const CONTOUR_MOST = 200;

/** The spacing used: 0.25, or wider when the values span so much that lines would crowd (more
 *  than 48 levels): 0.5, 1, 2 … */
export function contourStep(min: number, max: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0.25;
  let step = 0.25;
  while ((max - min) / step > 48) step *= 2;
  return step;
}
