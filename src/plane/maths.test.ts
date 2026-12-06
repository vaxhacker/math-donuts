import { describe, expect, it } from 'vitest';
import { SHAPES, mul, type Term } from '../core';
import { arrowRow, decimalsFor, div, fitExtent, fix2, fixFor, niceExtent, pathAlong, reachAlong, timesRound, tipToTail, turnBetween } from './maths';

const t = (n: number, a: number): Term => ({ id: `k${n}`, n, m: 0, amount: { x: a, y: 0 } });

describe('graph-paper helpers', () => {
  it('picks a sheet with room round the longest pair', () => {
    expect(niceExtent(1)).toBe(1.25);
    expect(niceExtent(3)).toBe(3.5);
    expect(niceExtent(13)).toBe(15);
  });
  it('has no upper cap: (1 + z)⁸ at 0° stores (256, 0)', () => {
    expect(niceExtent(256)).toBe(300);
    expect(niceExtent(256)).toBeGreaterThan(256);
    expect(niceExtent(1e6)).toBeGreaterThan(1e6);
    expect(niceExtent(0)).toBe(1.25);
  });
  it('lays pairs tip to tail', () => {
    expect(tipToTail([{ x: 1, y: 0 }, { x: 0, y: 2 }])).toEqual([{ x: 1, y: 0 }, { x: 1, y: 2 }]);
  });
  it('the path closes on a wrapping coordinate', () => {
    const p = pathAlong(SHAPES.donut, [t(1, 2), t(3, 1)], 0, 36);
    expect(p[0]!.x).toBeCloseTo(p[36]!.x);
    expect(p[0]!.y).toBeCloseTo(p[36]!.y);
    expect(reachAlong(SHAPES.donut, [t(1, 2), t(3, 1)], 0)).toBeCloseTo(3);
  });
  it('measures the turn from one direction to another anticlockwise', () => {
    expect(turnBetween(30, 90)).toBe(60);
    expect(turnBetween(300, 30)).toBe(90);
    expect(turnBetween(90, 30)).toBe(300);
  });
  it('divides as the reverse of multiplying', () => {
    const z = { x: 1.2, y: -0.4 }, w = { x: 0.3, y: 2 };
    const q = div(mul(z, w), w)!;
    expect(q.x).toBeCloseTo(z.x);
    expect(q.y).toBeCloseTo(z.y);
    expect(div(z, { x: 0, y: 0 })).toBeNull();
  });
  it('says how many times round', () => {
    expect(timesRound(1)).toBe('1 time round');
    expect(timesRound(3)).toBe('3 times round');
    expect(timesRound(-2)).toBe('2 times round, clockwise');
  });
});

describe('the arrows at the white dot (SPEC section 36)', () => {
  it('2 × pattern 1 + 1 × pattern 3 at 64°: the two arrows and the stored pair', () => {
    const d = SHAPES.donut;
    const a = arrowRow(d, t(1, 2), 64, 108), b = arrowRow(d, t(3, 1), 64, 108);
    expect(a.term).toBe('2 × pattern 1');
    expect(a.pointsAt).toBe('1 × 64° = 64°');
    expect(fix2(a.length)).toBe('2.00');
    expect([fix2(a.pair.x), fix2(a.pair.y)]).toEqual(['0.88', '1.80']);
    expect(b.pointsAt).toBe('3 × 64° = 192°');
    expect([fix2(b.pair.x), fix2(b.pair.y)]).toEqual(['−0.98', '−0.21']);
    const s = tipToTail([a.pair, b.pair])[1]!;
    expect([fix2(s.x), fix2(s.y)]).toEqual(['−0.10', '1.59']);
  });
  it('writes a minus as 180° more, and keeps an angle past 360° as it comes', () => {
    const d = SHAPES.donut;
    expect(arrowRow(d, t(3, -1), 64, 108).pointsAt).toBe('3 × 64° + 180° = 372°');
    expect(arrowRow(d, t(6, 1), 64, 108).pointsAt).toBe('6 × 64° = 384°');
    expect(arrowRow(d, t(-1, 1), 64, 108).pointsAt).toBe('−1 × 64° = −64°');
    // the arrow's own direction is the same angle less whole turns
    expect(arrowRow(d, t(6, 1), 64, 108).dir).toBeCloseTo(24, 6);
  });
});

describe('a sheet that shrinks to fit short arrows (the disc away from its rim)', () => {
  it('is the ordinary sheet for anything of length 1 or more, and for nothing at all', () => {
    expect(fitExtent(1)).toBe(niceExtent(1));
    expect(fitExtent(3)).toBe(niceExtent(3));
    expect(fitExtent(0)).toBe(1.25);
    expect(fitExtent(Number.NaN)).toBe(1.25);
  });
  it('goes down the same ladder of sizes for shorter arrows, always with room round them', () => {
    expect(fitExtent(0.2)).toBeCloseTo(0.25, 12);
    expect(fitExtent(0.7)).toBeCloseTo(0.8, 12);
    expect(fitExtent(0.001)).toBeCloseTo(0.00125, 12);
    for (const len of [0.9, 0.5, 0.33, 0.07, 0.012, 0.0004]) {
      const e = fitExtent(len);
      expect(e).toBeGreaterThanOrEqual(len * 1.12 - 1e-12);
      expect(e).toBeLessThanOrEqual(len * 1.12 * 1.34);
    }
  });
  it('writes numbers with the decimals the sheet needs', () => {
    expect(decimalsFor(1.25)).toBe(2);
    expect(decimalsFor(0.5)).toBe(2);
    expect(decimalsFor(0.25)).toBe(3);
    expect(decimalsFor(0.0125)).toBe(4);
    expect(fixFor(0.2, 1.25)).toBe('0.20');
    expect(fixFor(0.001, 0.25)).toBe('0.001');
    expect(fixFor(-0.0004, 0.25)).toBe('0.000');
    expect(fixFor(-0.0123, 0.0125)).toBe('−0.0123');
  });
  it('on the disc at 0.1 from the centre the two opening arrows are 0.2 and 0.001 long', () => {
    const d = SHAPES.disc;
    const a = arrowRow(d, t(1, 2), 64, 0.1), b = arrowRow(d, t(3, 1), 64, 0.1);
    expect(a.length).toBeCloseTo(0.2, 12);
    expect(b.length).toBeCloseTo(0.001, 12);
    expect(fixFor(b.length, fitExtent(0.201))).toBe('0.001');
  });
});

describe('the sheet size from a table of patterns (SPEC 52.5)', () => {
  it('reaches exactly as far as tipToTail of termPair over the same places, before and after the amounts turn', async () => {
    const { termPair, lengthOf } = await import('../core');
    const { patternTable, chainReach } = await import('./maths');
    for (const id of ['donut', 'disc', 'sphere'] as const) {
      const shape = SHAPES[id];
      const terms: Term[] = [1, 2, 3, 5, 7, 11].map((n, i) => ({ id: `k${n}`, n, m: i % 2, amount: { x: 0.4 + 0.1 * i, y: 0.3 - 0.1 * i } }));
      const places = Array.from({ length: 50 }, (_, i) => ({ u: shape.u.min + ((shape.u.max - shape.u.min) * i) / 49, v: shape.v.min + (shape.v.max - shape.v.min) * 0.37 }));
      const tab = patternTable(shape, places, terms, 4);
      const old = (ts: Term[]) => {
        let m = 0;
        for (let i = 0; i < places.length; i += 4) for (const e of tipToTail(ts.map((x) => termPair(shape, x, places[i]!.u, places[i]!.v)))) m = Math.max(m, lengthOf(e));
        return m;
      };
      expect(chainReach(tab, terms)).toBe(old(terms));
      // a Run step turns the amounts only: the same table still answers exactly
      const turned = terms.map((x) => ({ ...x, amount: mul(x.amount, { x: Math.cos(0.3 * x.n), y: Math.sin(0.3 * x.n) }) }));
      expect(chainReach(tab, turned)).toBe(old(turned));
    }
  });
});
