import { describe, expect, it } from 'vitest';
import { makeDepthPicture, rasterise, isHidden, gridAt, rayTriangle } from './depthgrid';

/** Two triangles making a square from (2, 2) to (8, 8) cells, at depth 5, grid position = cell / 2. */
function square() {
  const pic = makeDepthPicture(10, 10);
  const sx = new Float32Array([2, 8, 2, 8]), sy = new Float32Array([2, 2, 8, 8]);
  const sz = new Float32Array([5, 5, 5, 5]);
  const vi = new Float32Array([1, 4, 1, 4]), vj = new Float32Array([1, 1, 4, 4]);
  rasterise(pic, sx, sy, sz, vi, vj, new Uint32Array([0, 1, 3, 0, 3, 2]));
  return pic;
}

describe('the depth picture', () => {
  it('fills the cells a triangle covers with its depth and grid position', () => {
    const pic = square();
    expect(pic.depth[5 * 10 + 5]).toBeCloseTo(5);
    expect(pic.depth[0]).toBe(Infinity);
    const g = gridAt(pic, 5.5, 5.5)!;
    expect(g.fi).toBeCloseTo(2.75);
    expect(g.fj).toBeCloseTo(2.75);
    expect(gridAt(pic, 0.5, 0.5)).toBeNull();
  });
  it('keeps the nearest of two overlapping triangles', () => {
    const pic = makeDepthPicture(10, 10);
    const sx = new Float32Array([0, 10, 0, 0, 10, 0]), sy = new Float32Array([0, 0, 10, 0, 0, 10]);
    const sz = new Float32Array([9, 9, 9, 2, 2, 2]);
    const v = new Float32Array([0, 0, 0, 1, 1, 1]);
    rasterise(pic, sx, sy, sz, v, v, new Uint32Array([0, 1, 2, 3, 4, 5]));
    expect(pic.depth[1 * 10 + 1]).toBeCloseTo(2);
    expect(pic.fi[1 * 10 + 1]).toBeCloseTo(1);
  });
  it('a point behind the surface is hidden, one in front or beside it is not', () => {
    const pic = square();
    expect(isHidden(pic, 5, 5, 7, 0.05)).toBe(true);
    expect(isHidden(pic, 5, 5, 4, 0.05)).toBe(false);
    expect(isHidden(pic, 5, 5, 5.02, 0.05)).toBe(false); // on the surface (within the margin)
    // on the rim: some of the cells round it are empty, so it is not called hidden (no flicker)
    expect(isHidden(pic, 2.2, 5, 7, 0.05)).toBe(false);
    expect(isHidden(pic, 0.5, 0.5, 7, 0.05)).toBe(false);
  });
  it('for a closed surface, skips the triangles that face away (clockwise on the screen, y down)', () => {
    // the same triangle twice: wound counter-clockwise seen with y up (facing the eye) at depth 6, and
    // the other way round at depth 2 (a back face: nearer, but skipped when the surface is closed)
    const sx = new Float32Array([0, 10, 0]), sy = new Float32Array([10, 10, 0]);
    const v = new Float32Array([0, 0, 0]);
    const front = new Uint32Array([0, 1, 2]), back = new Uint32Array([0, 2, 1]);
    const tris = new Uint32Array([...front, ...back.map((k) => k + 3)]);
    const two = (a: Float32Array) => new Float32Array([...a, ...a]);
    const sz = new Float32Array([6, 6, 6, 2, 2, 2]);
    const open = makeDepthPicture(10, 10), closed = makeDepthPicture(10, 10);
    rasterise(open, two(sx), two(sy), sz, two(v), two(v), tris);
    rasterise(closed, two(sx), two(sy), sz, two(v), two(v), tris, true);
    expect(open.depth[8 * 10 + 1]).toBeCloseTo(2);
    expect(closed.depth[8 * 10 + 1]).toBeCloseTo(6);
  });
});

describe('a ray against a triangle', () => {
  const P = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const out = { t: 0, u: 0, v: 0 };
  it('hits inside, with the distance and the corner weights', () => {
    expect(rayTriangle(0.25, 0.25, 5, 0, 0, -1, P, 0, 1, 2, out)).toBe(true);
    expect(out.t).toBeCloseTo(5);
    expect(out.u).toBeCloseTo(0.25);
    expect(out.v).toBeCloseTo(0.25);
  });
  it('misses outside and behind', () => {
    expect(rayTriangle(0.8, 0.8, 5, 0, 0, -1, P, 0, 1, 2, out)).toBe(false);
    expect(rayTriangle(0.25, 0.25, 5, 0, 0, 1, P, 0, 1, 2, out)).toBe(false);
  });
});
