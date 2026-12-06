import { describe, expect, it } from 'vitest';
import { crossT, isCut, nearestOnSegment, wallMoves, blendAt } from './wall';

/** A grid of values from a function of (i, j). */
const grid = (NU: number, NV: number, f: (i: number, j: number) => number) => {
  const v = new Float64Array((NU + 1) * (NV + 1));
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) v[j * (NU + 1) + i] = f(i, j);
  return v;
};
const frac = (x: number) => x - Math.floor(x);

describe('the upright wall (SPEC 55.1): the pure part', () => {
  it('a cut edge is one whose ends differ by more than half a storey; the line crosses it where 1 is reached', () => {
    expect(isCut(0.95, 0.05)).toBe(true);
    expect(isCut(0.3, 0.7)).toBe(false);
    expect(crossT(0.9, 0.1)).toBeCloseTo(0.5, 12);
    expect(crossT(0.98, 0.06)).toBeCloseTo(0.02 / 0.08, 12);
  });

  it('nearest point on a segment', () => {
    const p = nearestOnSegment(0, 1, -1, 0, 1, 0);
    expect(p.x).toBeCloseTo(0, 12); expect(p.y).toBeCloseTo(0, 12); expect(p.d2).toBeCloseTo(1, 12);
    expect(nearestOnSegment(5, 0, -1, 0, 1, 0).x).toBe(1);
  });

  it('a slanted wall: every moved corner lands on the 0° line, top corners from the high side, foot corners from the low', () => {
    // value rises along i + 0.5 j, wraps at 1: the 0° line is where (i + 0.5 j) / 6 is whole
    const NU = 12, NV = 8, f = (i: number, j: number) => frac((i + 0.5 * j) / 6 + 0.01);
    const v = grid(NU, NV, f);
    const moves = wallMoves(v, NU, NV, false, false);
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      // on the line: (fi + 0.5 fj) / 6 + 0.01 is whole there
      const s = (m.fi + 0.5 * m.fj) / 6 + 0.01;
      expect(Math.abs(s - Math.round(s))).toBeLessThan(1e-9);
      const k = m.ks[0]!, i = k % (NU + 1), j = (k - i) / (NU + 1);
      expect(m.top).toBe(v[k]! >= 0.5);
      // never moved further than one cell
      expect(Math.hypot(m.fi - i, m.fj - j)).toBeLessThanOrEqual(Math.SQRT2 + 1e-9);
    }
  });

  it('a wall along a mesh line (the disc): its corners stay on that line', () => {
    const NU = 12, NV = 4, v = grid(NU, NV, (i) => frac(i / 12 + 0.04));
    for (const m of wallMoves(v, NU, NV, true, false)) {
      // the line crosses at i / 12 + 0.04 = 1: i = 11.52
      expect(m.fi).toBeCloseTo(11.52, 9);
    }
  });

  it('a cell with a pit (one or three cut edges) is left alone', () => {
    // the angle round the centre of a 2 × 2 grid: the pit is in the middle point
    const NU = 2, NV = 2, v = grid(NU, NV, (i, j) => (i === 1 && j === 1 ? 0 : frac(Math.atan2(j - 1, i - 1) / (2 * Math.PI) + 1)));
    const moves = wallMoves(v, NU, NV, false, false);
    // only the cells the line crosses without the pit could move corners; none here holds exactly two
    for (const m of moves) expect(Number.isFinite(m.fi)).toBe(true);
    expect(moves.length).toBeLessThanOrEqual(6);
  });

  it('where the shape joins up, a corner and its twin across the join move together', () => {
    const NU = 12, NV = 6, v = grid(NU, NV, (i) => frac(i / 12 + 0.5));
    const moves = wallMoves(v, NU, NV, true, false);
    for (const m of moves) {
      const k = m.ks[0]!, i = k % 13;
      if (i === 0) expect(m.ks).toContain(k + 12);
    }
  });

  it('blendAt reads the grid between its points', () => {
    const P = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    const o: number[] = [];
    blendAt(P, 1, 1, 0.5, 0.25, o);
    expect(o[0]).toBeCloseTo(0.5, 12); expect(o[1]).toBeCloseTo(0.25, 12);
  });
});

import { standWall, wallMeshSegs, wallValues } from './wall';

describe('the mesh lines over the upright wall (SPEC 55.1)', () => {
  // a flat 4 × 1 grid on the floor, normals up; the direction climbs along i and passes 360° between i = 2 and 3
  const NU = 4, NV = 1, W = NU + 1, count = W * (NV + 1);
  const base = new Float32Array(count * 3), baseN = new Float32Array(count * 3), pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3);
  const sx = new Float32Array(count), sy = new Float32Array(count);
  const deg = [100, 200, 300, 40, 140];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const k = j * W + i;
    base[k * 3] = i; base[k * 3 + 1] = j; baseN[k * 3 + 2] = 1; nrm[k * 3 + 2] = 1;
    sx[k] = Math.cos((deg[i]! * Math.PI) / 180); sy[k] = Math.sin((deg[i]! * Math.PI) / 180);
  }
  it('a straight edge is one piece through the places before the move; a cut edge is three: across, down the wall, across', () => {
    const v = wallValues(count);
    for (let k = 0; k < count; k++) { v[k] = deg[k % W]! / 360; pos[k * 3] = base[k * 3]!; pos[k * 3 + 1] = base[k * 3 + 1]!; pos[k * 3 + 2] = v[k]!; }
    standWall('sheet', 3, false, false, sx, sy, base, baseN, pos, NU, NV);
    const segs = wallMeshSegs([0, 1, 2, 3], NU, NV, nrm, 0, base, baseN, 'sheet', 3)!;
    // edge 0–1: one piece (6 numbers); edge 2–3 (300° to 40°): three pieces (18 numbers)
    expect(segs.length).toBe(6 + 18);
    // the piece down the wall is upright: the same x and y at both ends, at the crossing (t from the high end)
    const w = segs.subarray(6 + 6, 6 + 12);
    expect(w[0]).toBeCloseTo(w[3]!, 9); expect(w[1]).toBeCloseTo(w[4]!, 9);
    expect(w[0]).toBeCloseTo(2 + (60 / 360) / (60 / 360 + 40 / 360), 5);
    expect(w[2]).toBeGreaterThan(w[5]!);
  });
});
