import { describe, expect, it } from 'vitest';
import { contourSegments, contourLevels, directionSegments, directionStep, onOneLine } from './contour';
import { SHAPES } from './shapes';
import { storedPair } from './sum';
import type { Shape, Term } from './index';

const grid = (nu: number, nv: number, f: (i: number, j: number) => number) => {
  const a = new Float64Array((nu + 1) * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) a[j * (nu + 1) + i] = f(i, j);
  return a;
};

describe('contour segments', () => {
  it('a straight level line where the field equals the level', () => {
    // field = i on a 4 × 2 grid: the level 1.5 is the vertical line i = 1.5
    const s = contourSegments(grid(4, 2, (i) => i), 4, 2, 1.5);
    expect(s.length).toBe(2 * 4); // one segment per row of cells
    for (let k = 0; k < s.length; k += 2) expect(s[k]).toBeCloseTo(1.5);
  });
  it('no lines where the level is never reached', () => {
    expect(contourSegments(grid(3, 3, () => 1), 3, 3, 2).length).toBe(0);
  });
  it('a circle for the distance from the centre', () => {
    const n = 40;
    const s = contourSegments(grid(n, n, (i, j) => Math.hypot(i - n / 2, j - n / 2)), n, n, 10);
    expect(s.length).toBeGreaterThan(40);
    for (let k = 0; k < s.length; k += 2) expect(Math.hypot(s[k]! - n / 2, s[k + 1]! - n / 2)).toBeCloseTo(10, 0);
  });
  it('a saddle cell gives two separate segments', () => {
    // corners: a = 1, b = −1, c = 1, d = −1, centre 0 (counts as above, like a and c)
    const f = new Float64Array([1, -1, -1, 1]); // row 0: a b; row 1: d c
    const s = contourSegments(f, 1, 1, 0);
    expect(s.length).toBe(8);
  });
});

describe('contour levels', () => {
  it('every 0.25 between the lowest and highest value', () => {
    expect(contourLevels(-0.6, 0.6)).toEqual([-0.5, -0.25, 0, 0.25, 0.5]);
    expect(contourLevels(1, 1)).toEqual([]);
  });
});

import { isFlatField } from './contour';
describe('a flat field has no lines (perf review item 17)', () => {
  it('length 1 everywhere, up to rounding, gives no levels', () => {
    expect(isFlatField(0.9999999, 1.0000001)).toBe(true);
    expect(contourLevels(0.9999999, 1.0000001)).toEqual([]);
    expect(isFlatField(0.5, 1.5)).toBe(false);
  });
});

/* SPEC 53: lines of equal direction */
// x and y of the stored pair at every grid point of a shape, laid out as contourSegments expects
function pairsOn(shape: Shape, terms: Term[], nu: number, nv: number) {
  const W = nu + 1, sx = new Float64Array(W * (nv + 1)), sy = new Float64Array(W * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = storedPair(shape, terms, shape.u.min + ((shape.u.max - shape.u.min) * i) / nu, shape.v.min + ((shape.v.max - shape.v.min) * j) / nv);
    sx[j * W + i] = p.x; sy[j * W + i] = p.y;
  }
  return { sx, sy };
}
const tm = (n: number, x: number, y = 0): Term => ({ id: `t${n}`, n, m: 0, amount: { x, y } });

describe('lines of equal direction (SPEC 53)', () => {
  it('one pattern n on the donut: n lines of each direction, each straight round the tube, at A = (d + 360°·k) ÷ n', () => {
    const NU = 360, NV = 24;
    for (const n of [1, 3]) {
      const { sx, sy } = pairsOn(SHAPES.donut, [tm(n, 1)], NU, NV);
      for (const d of [0, 30, 150, 300]) {
        const seg = directionSegments(sx, sy, NU, NV, d);
        expect(seg.length).toBeGreaterThan(0);
        const at = new Set<number>();
        for (let k = 0; k < seg.length; k += 4) {
          expect(seg[k]).toBeCloseTo(seg[k + 2]!, 6); // straight round the tube: the same A at both ends
          // (grid column i is A = i°; a line on the 0° / 360° line may sit at either end of the grid)
          at.add((Math.round(seg[k]! * 1000) / 1000) % 360);
        }
        const want = new Set<number>();
        for (let k = 0; k < n; k++) want.add(Math.round((((d + 360 * k) / n) % 360) * 1000) / 1000);
        expect(at).toEqual(want);
      }
    }
  });
  it('on the disc with two pits, every direction’s lines end only at the pits (or at the rim, the centre, the 0° line)', () => {
    const NU = 180, NV = 60;
    // r²·(cos 2A, sin 2A) + (0, −0.25): (0, 0) where r = 0.5 and A = 45° or 225°
    const { sx, sy } = pairsOn(SHAPES.disc, [tm(2, 1), tm(0, 0, -0.25)], NU, NV);
    const pits = [[22.5, 30], [112.5, 30]];
    for (const d of [0, 60, 90, 210]) {
      const seg = directionSegments(sx, sy, NU, NV, d);
      const ends = new Map<string, { i: number; j: number; n: number }>();
      for (let k = 0; k < seg.length; k += 2) {
        const key = `${seg[k]!.toFixed(6)},${seg[k + 1]!.toFixed(6)}`;
        const e = ends.get(key) ?? { i: seg[k]!, j: seg[k + 1]!, n: 0 };
        e.n++;
        ends.set(key, e);
      }
      const loose = [...ends.values()].filter((e) => e.n === 1 && e.i > 0 && e.i < NU && e.j > 0 && e.j < NV);
      for (const e of loose) expect(pits.some(([pi, pj]) => Math.hypot(e.i - pi!, e.j - pj!) < 2)).toBe(true);
      // and each pit has a line of this direction arriving
      for (const [pi, pj] of pits) expect(loose.some((e) => Math.hypot(e.i - pi!, e.j - pj!) < 2)).toBe(true);
    }
  });
  it('a standing wave has only two directions: no lines', () => {
    // patterns 1 and −1 at the same amount: y is 0 everywhere
    const { sx, sy } = pairsOn(SHAPES.donut, [tm(1, 1), tm(-1, 1)], 72, 12);
    expect(onOneLine(sx, sy, sx.length)).toBe(true);
    const two = pairsOn(SHAPES.donut, [tm(1, 1), tm(2, 0.5)], 72, 12);
    expect(onOneLine(two.sx, two.sy, two.sx.length)).toBe(false);
  });
  it('spacing: 30°, wider only when the lines would crowd', () => {
    const one = pairsOn(SHAPES.donut, [tm(1, 1)], 360, 24);
    expect(directionStep(one.sx, one.sy, 360, 24, 96)).toBe(30);
    const fast = pairsOn(SHAPES.donut, [tm(20, 1)], 720, 24);
    expect(directionStep(fast.sx, fast.sy, 720, 24, 96)).toBe(90);
  });
});
