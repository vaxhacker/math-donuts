/* A small depth picture of the surface, worked out on the CPU, so "is this dot behind the surface?"
   and "which position is under the pointer?" cost a lookup instead of a ray test against every
   triangle (SPEC.md section 18, rule 4).

   The engine projects a coarse copy of the (relief) surface into a GW × GH grid the shape of one set of
   axes: for every cell, the nearest depth and where on the u-v grid that point is. It is rebuilt only
   when the camera, the size or the surface changed, and then answers any number of questions.
   The maths here has no three.js in it, so it can be tested on its own. */

export interface DepthPicture {
  W: number;
  H: number;
  /** Nearest depth per cell (distance in front of the eye); Infinity where the surface is not. */
  depth: Float32Array;
  /** The u-v grid position (fractional column and row of the full grid) of that nearest point. */
  fi: Float32Array;
  fj: Float32Array;
}

export function makeDepthPicture(W: number, H: number): DepthPicture {
  return { W, H, depth: new Float32Array(W * H), fi: new Float32Array(W * H), fj: new Float32Array(W * H) };
}

/**
 * Draw triangles into the depth picture. For each vertex: its place in the picture (sx, sy, in cells,
 * x to the right and y down), its depth, and its u-v grid position. `tris` lists vertex indices, three
 * per triangle. The camera is orthographic, so depth and grid position vary linearly across a
 * triangle on the screen and the interpolation is exact.
 *
 * `closed`: the triangles make a closed surface, each wound so that it is counter-clockwise seen from
 * outside (y up). The nearest point of a closed surface is always on a triangle facing the eye, so
 * the ones facing away (clockwise on the screen) are skipped: about half the work.
 */
export function rasterise(
  pic: DepthPicture,
  sx: Float32Array, sy: Float32Array, sz: Float32Array, vi: Float32Array, vj: Float32Array,
  tris: Uint32Array, closed = false,
): void {
  const { W, H, depth, fi, fj } = pic;
  depth.fill(Infinity);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!, b = tris[t + 1]!, c = tris[t + 2]!;
    const ax = sx[a]!, ay = sy[a]!, bx = sx[b]!, by = sy[b]!, cx = sx[c]!, cy = sy[c]!;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    // y runs down here, so a triangle facing the eye has a negative area
    if (closed && area > 0) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) continue;
    const inv = 1 / area;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        // barycentric weights of the cell centre
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
        const wc = 1 - wa - wb;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const d = wa * sz[a]! + wb * sz[b]! + wc * sz[c]!;
        const k = y * W + x;
        if (d < depth[k]!) {
          depth[k] = d;
          fi[k] = wa * vi[a]! + wb * vi[b]! + wc * vi[c]!;
          fj[k] = wa * vj[a]! + wb * vj[b]! + wc * vj[c]!;
        }
      }
    }
  }
}

/** Is a point at (x, y) in cells, with depth d, behind the surface by more than `margin`? A point is
 *  called hidden only if the surface is in front of it in the cell and all eight round it, so a dot
 *  sitting on the rim of the shape does not flicker. */
export function isHidden(pic: DepthPicture, x: number, y: number, d: number, margin: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= pic.W || cy >= pic.H) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const X = cx + dx, Y = cy + dy;
      if (X < 0 || Y < 0 || X >= pic.W || Y >= pic.H) return false;
      if (!(pic.depth[Y * pic.W + X]! < d - margin)) return false;
    }
  }
  return true;
}

/** The u-v grid position under (x, y) in cells, or null over the background. */
export function gridAt(pic: DepthPicture, x: number, y: number): { fi: number; fj: number } | null {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= pic.W || cy >= pic.H) return null;
  const k = cy * pic.W + cx;
  if (!Number.isFinite(pic.depth[k]!)) return null;
  return { fi: pic.fi[k]!, fj: pic.fj[k]! };
}

/**
 * A ray against one triangle (Möller–Trumbore). Returns the distance along the ray and the weights of
 * the second and third corner, or null when it misses. Both faces count.
 */
export function rayTriangle(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  P: ArrayLike<number>, a: number, b: number, c: number,
  out: { t: number; u: number; v: number },
): boolean {
  const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!;
  const e1x = P[b * 3]! - ax, e1y = P[b * 3 + 1]! - ay, e1z = P[b * 3 + 2]! - az;
  const e2x = P[c * 3]! - ax, e2y = P[c * 3 + 1]! - ay, e2z = P[c * 3 + 2]! - az;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det;
  const tx = ox - ax, ty = oy - ay, tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return false;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  if (t < 0) return false;
  out.t = t; out.u = u; out.v = v;
  return true;
}
