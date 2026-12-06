import { describe, expect, it } from 'vitest';
import { SHAPES, SHAPE_IDS, type ShapeId } from '../core';
import { MESH_STEPS_PER_CYCLE, NUMBER_LIMIT } from '../core/limits';
import { GRID, SIZES, meshSize, sumPatterns, makeScratch, contourCrossings, bandNormals } from './grid';

const t = (n: number, m = 0, ax = 1, ay = 0) => ({ n, m, amount: { x: ax, y: ay } });

describe('counting contour lines across the surface', () => {
  it('counts the level lines a row crosses', () => {
    // x of pattern 10 round 360 steps: from -1 to 1 and back ten times; levels 0.5 apart cross at
    // -0.5, 0, 0.5 (and 1, -1 at the tips, touched once a cycle) each way
    const nu = 360, nv = 2;
    const field = new Float64Array((nu + 1) * (nv + 1));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) field[j * (nu + 1) + i] = Math.cos((10 * i * Math.PI) / 180);
    const c = contourCrossings(field, nu, nv, 0.5);
    expect(c).toBeGreaterThanOrEqual(60);
    expect(c).toBeLessThanOrEqual(80);
    expect(contourCrossings(field, nu, nv, 4)).toBeLessThanOrEqual(20);
  });
});

describe('the mesh size rule', () => {
  it('uses exactly today\'s mesh for the opening list and small numbers', () => {
    for (const id of SHAPE_IDS) {
      const s = meshSize(id, [t(1, 0, 2), t(3)]);
      expect([s.NU, s.NV]).toEqual(GRID[id]);
      const six = meshSize(id, [t(-6, 6), t(6, -6)]);
      expect([six.NU, six.NV]).toEqual(GRID[id]);
    }
  });

  it('gives at least MESH_STEPS_PER_CYCLE steps a cycle of the fastest pattern, up to 99', () => {
    for (const id of SHAPE_IDS) {
      for (let n = 0; n <= NUMBER_LIMIT; n++) {
        const s = meshSize(id, [t(1), t(n), t(-n)]);
        expect(s.NU).toBeGreaterThanOrEqual(MESH_STEPS_PER_CYCLE * n);
        expect(s.shortU).toBe(false);
        expect(SIZES[id][0]).toContain(s.NU);
        expect(SIZES[id][1]).toContain(s.NV);
      }
    }
  });

  it('takes the smallest size that is enough', () => {
    expect(meshSize('donut', [t(30)]).NU).toBe(240);
    expect(meshSize('donut', [t(31)]).NU).toBe(480);
    expect(meshSize('donut', [t(60)]).NU).toBe(480);
    expect(meshSize('donut', [t(61)]).NU).toBe(960);
    expect(meshSize('donut', [t(97)]).NV).toBe(96); // second number 0: nothing goes round the tube
    expect(meshSize('tube', [t(21)]).NU).toBe(168);
    expect(meshSize('tube', [t(22)]).NU).toBe(240);
    expect(meshSize('disc', [t(97)]).NV).toBe(144);
    expect(meshSize('sphere', [t(97)]).NV).toBe(120);
  });

  it('counts a term at amount 0 (one easing in or out)', () => {
    expect(meshSize('donut', [t(1), t(97, 0, 0)]).NU).toBe(960);
  });

  it('keeps the mesh lines on grid lines: every 15° on an angle, every 1/12 on a distance', () => {
    for (const id of SHAPE_IDS) {
      const sh = SHAPES[id];
      ([sh.u, sh.v] as const).forEach((c, q) => {
        const lines = c.unit === '°' ? Math.round((c.max - c.min) / 15) : 12;
        for (const N of SIZES[id][q]!) expect(N % lines).toBe(0);
      });
    }
  });

  it('says when even the largest size is too few (beyond the range the page allows)', () => {
    expect(meshSize('donut', [t(200)]).shortU).toBe(true);
    expect(meshSize('donut', [t(99)]).shortU).toBe(false);
  });
});

describe('the patterns as a factor along each coordinate', () => {
  const cases: { n: number; m: number; ax: number; ay: number }[] = [
    { n: 3, m: 0, ax: 1, ay: 0 }, { n: -5, m: 0, ax: 2, ay: 0 }, { n: 97, m: 0, ax: 1, ay: 0 },
    { n: -99, m: 0, ax: 0.5, ay: -1 }, { n: 0, m: 0, ax: 1, ay: 0 }, { n: 4, m: 2, ax: 1, ay: 0.3 },
    { n: 7, m: -3, ax: -1, ay: 0 }, { n: 2.5, m: 1.5, ax: 1, ay: 0 },
  ];
  for (const id of SHAPE_IDS) {
    it(`equals the shape's own pattern on the ${id}, one term at a time and summed`, () => {
      const sh = SHAPES[id];
      const usesM = sh.m !== 'unused';
      const NU = 37, NV = 23;
      const us = Float64Array.from({ length: NU + 1 }, (_, i) => sh.u.min + ((sh.u.max - sh.u.min) * i) / NU);
      const vs = Float64Array.from({ length: NV + 1 }, (_, j) => sh.v.min + ((sh.v.max - sh.v.min) * j) / NV);
      const sx = new Float32Array(us.length * vs.length), sy = new Float32Array(us.length * vs.length);
      const scratch = makeScratch();
      const ok = cases.filter((c) => (sh.n === 'any' || Number.isInteger(c.n)) && (usesM ? sh.m === 'any' || Number.isInteger(c.m) : true));
      const check = (list: typeof ok) => {
        const terms = list.map((c) => t(c.n, usesM ? c.m : 0, c.ax, c.ay));
        sumPatterns(id as ShapeId, terms, us, vs, sx, sy, scratch);
        for (let j = 0; j < vs.length; j++) {
          for (let i = 0; i < us.length; i++) {
            let x = 0, y = 0;
            for (const c of terms) {
              const p = sh.pattern(c.n, c.m, us[i]!, vs[j]!);
              x += c.amount.x * p.x - c.amount.y * p.y;
              y += c.amount.x * p.y + c.amount.y * p.x;
            }
            const k = j * us.length + i;
            expect(Math.abs(sx[k]! - x)).toBeLessThan(1e-5 * Math.max(1, Math.abs(x)));
            expect(Math.abs(sy[k]! - y)).toBeLessThan(1e-5 * Math.max(1, Math.abs(y)));
          }
        }
      };
      for (const c of ok) check([c]);
      check(ok);
    });
  }

  it('stores exactly (0, 0) at the disc centre and the sphere poles for n ≠ 0', () => {
    const scratch = makeScratch();
    const us = Float64Array.from([0, 90, 180]);
    const sx = new Float32Array(9), sy = new Float32Array(9);
    sumPatterns('disc', [t(97), t(-3)], us, Float64Array.from([0, 0.5, 1]), sx, sy, scratch);
    for (const k of [0, 1, 2]) expect(Math.hypot(sx[k]!, sy[k]!)).toBe(0);
    sumPatterns('sphere', [t(97), t(2)], us, Float64Array.from([0, 90, 180]), sx, sy, scratch);
    for (const k of [0, 1, 2, 6, 7, 8]) expect(Math.hypot(sx[k]!, sy[k]!)).toBe(0);
  });
});

describe('the Möbius strip drawn as a band (SPEC section 32)', () => {
  // the strip's grid, built as the engine builds it: the last column is the first, mirrored across
  const NU = 240, NV = 24, W = NU + 1, count = W * (NV + 1);
  const shape = SHAPES.mobius;
  const base = new Float32Array(count * 3);
  for (let j = 0; j <= NV; j++) for (let i = 0; i < NU; i++) base.set(shape.point((360 * i) / NU, j / NV), (j * W + i) * 3);
  for (let j = 0; j <= NV; j++) base.copyWithin((j * W + NU) * 3, ((NV - j) * W) * 3, ((NV - j) * W) * 3 + 3);
  // the true shape's normal: both faces at the same place give the first face's normal
  const flat = new Float32Array(count * 6);
  flat.set(base, 0); flat.set(base, count * 3);
  const n0 = new Float32Array(count * 6);
  bandNormals(flat, n0, NU, NV, shape.outward);
  // a push that is the same at the two ends of the join (as every list that joins up gives)
  const push = (i: number, j: number) => 0.1 + 0.05 * (2 * j / NV - 1) ** 2 * Math.cos((4 * Math.PI * i) / NU);
  const P = new Float32Array(count * 6), N = new Float32Array(count * 6);
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const k = j * W + i, d = i === NU ? push(0, NV - j) : push(i, j);
      for (let c = 0; c < 3; c++) {
        P[k * 3 + c] = base[k * 3 + c]! + n0[k * 3 + c]! * d;
        P[(count + k) * 3 + c] = base[k * 3 + c]! - n0[k * 3 + c]! * d;
      }
    }
  }
  bandNormals(P, N, NU, NV, shape.outward);
  const at = (A: Float32Array, k: number) => [A[k * 3]!, A[k * 3 + 1]!, A[k * 3 + 2]!];

  it('the true strip\'s normal turns over at the join (it has one side)', () => {
    // (+ 0 so that −0 and 0 count as the same)
    for (let j = 0; j <= NV; j++) expect(at(n0, j * W + NU).map((x) => x + 0)).toEqual(at(n0, (NV - j) * W).map((x) => -x + 0));
  });
  it('the two faces meet at the 0° line with no gap and the same normal', () => {
    for (let j = 0; j <= NV; j++) {
      // first face at 360° is the second face at 0° on the mirrored row, and the other way round
      expect(at(P, j * W + NU)).toEqual(at(P, count + (NV - j) * W));
      expect(at(P, count + j * W + NU)).toEqual(at(P, (NV - j) * W));
      expect(at(N, j * W + NU)).toEqual(at(N, count + (NV - j) * W));
      expect(at(N, count + j * W + NU)).toEqual(at(N, (NV - j) * W));
    }
  });
  it('each face\'s normal points out of the band', () => {
    for (let k = 0; k < count; k++) {
      for (const f of [0, 1]) {
        const q = f * count + k;
        const out = [0, 1, 2].map((c) => P[q * 3 + c]! - base[k * 3 + c]!);
        const dot = out[0]! * N[q * 3]! + out[1]! * N[q * 3 + 1]! + out[2]! * N[q * 3 + 2]!;
        expect(dot / Math.hypot(...out)).toBeGreaterThan(0.9);
      }
    }
  });
});
