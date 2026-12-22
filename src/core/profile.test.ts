import { describe, expect, it } from 'vitest';
import { SHAPES, presetById, presetTerms, spreadRange, type DotSpread, type ShapeId } from './index';
import { fillProfile, makeProfile, profileAt, lineForRun } from './profile';
import { lineAlong } from './analyse';
import { setSpreadNow } from './rings';
import { makeRingScratch, ringFieldFor, sumRings } from '../shape3d/grid';

const row = (n: number, x = 1, y = 0) => ({ n, amount: { x, y } });
const sum = (ts: { n: number; amount: { x: number; y: number } }[], g: number) => {
  let x = 0, y = 0;
  for (const t of ts) { const a = (t.n * g * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); x += t.amount.x * c - t.amount.y * s; y += t.amount.x * s + t.amount.y * c; }
  return [x, y] as const;
};
const LISTS = {
  zeros: presetTerms(presetById('r-zeros')!),
  all99: Array.from({ length: 99 }, (_, k) => row(k + 1)),
  turned: [row(97, 0.3, -2), row(-2.5, 1, 1), row(0, 0, 3)],
  none: [row(5, 0, 0)],
};

describe('the curve handed to the graphics card (SPEC 77)', () => {
  it('is within 0.0001 of the sum for each unit of amount, and its largest values are the sum’s', () => {
    for (const [name, ts] of Object.entries(LISTS)) {
      const all = ts.reduce((s, t) => s + Math.hypot(t.amount.x, t.amount.y), 0);
      const p = fillProfile(makeProfile(), ts, -37, 700), out = [0, 0];
      let mx = 0, my = 0, ml = 0;
      for (let k = 0; k <= 60000; k++) {
        const g = -37 + (737 * k) / 60000, [x, y] = sum(ts, g);
        profileAt(p, g, out);
        if (Math.hypot(out[0]! - x, out[1]! - y) > 1e-4 * all + 1e-6) throw new Error(`${name} at ${g}: ${out} for ${x}, ${y}`);
        mx = Math.max(mx, Math.abs(x)); my = Math.max(my, Math.abs(y)); ml = Math.max(ml, Math.hypot(x, y));
      }
      for (const [a, b] of [[p.maxAbsX, mx], [p.maxAbsY, my], [p.maxLen, ml]] as const) expect(Math.abs(a - b)).toBeLessThanOrEqual(0.004 * Math.max(1e-3, b));
    }
  });
  it('gives every corner of every spread the pair the page works out', () => {
    const us0 = Array.from({ length: 49 }, (_, i) => i / 48), out = [0, 0];
    for (const id of Object.keys(SHAPES) as ShapeId[]) for (const spread of ['rings', 'cross', 'diamonds', 'fan', 'swirl'] as DotSpread[]) {
      const sh = SHAPES[id];
      const us = us0.map((t) => sh.u.min + t * (sh.u.max - sh.u.min)), vs = us0.map((t) => sh.v.min + t * (sh.v.max - sh.v.min));
      const c = { u: us[13]!, v: vs[20]! }, sc = makeRingScratch();
      const sx = new Float32Array(49 * 49), sy = new Float32Array(49 * 49);
      sumRings(id, LISTS.zeros, us, vs, c, sx, sy, sc, spread);
      const f = ringFieldFor(id, us, vs, c, sc, spread);
      expect(ringFieldFor(id, us, vs, c, sc, spread)).toBe(f);
      expect(spreadRange(spread, sh).hi).toBeGreaterThanOrEqual(f.hi - 1e-6);
      const p = fillProfile(makeProfile(), LISTS.zeros, f.lo, f.hi);
      for (let k = 0; k < sx.length; k++) {
        profileAt(p, sc.d[k]!, out);
        if (Math.hypot(out[0]! - sx[k]!, out[1]! - sy[k]!) > 4e-4) throw new Error(`${id} ${spread} ${k}`);
      }
    }
  });
  it('draws a run’s line where the shared sums put it, on every shape and spread', () => {
    const ts = LISTS.zeros;
    try {
      for (const id of Object.keys(SHAPES) as ShapeId[]) for (const spread of ['stripes', 'rings', 'cross', 'diamonds', 'fan', 'swirl'] as const) for (const axis of ['u', 'v'] as const) {
        const sh = SHAPES[id], other = axis === 'u' ? sh.v : sh.u;
        setSpreadNow(spread, { u: sh.start.u, v: sh.start.v });
        const fixed = other.min + 0.3 * (other.max - other.min);
        const a = lineAlong(sh, ts, axis, fixed, 401), b = lineForRun(sh, ts, axis, fixed, 401);
        for (let k = 0; k < 401; k++) if (Math.hypot(a.x[k]! - b.x[k]!, a.y[k]! - b.y[k]!) > 2e-4) throw new Error(`${id} ${spread} ${axis} ${k}`);
      }
    } finally { setSpreadNow('stripes', { u: 0, v: 0 }); }
  });
});
