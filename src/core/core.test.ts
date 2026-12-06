import { describe, expect, it } from 'vitest';
import {
  SHAPES, SHAPE_IDS, storedPair, lengthOf, directionOf, cis, joinFailures, writeSum,
  PRESETS, presetById, presetTerms, fmtNum, fmtDeg, fmtPair, directionRGB,
  type Pair, type Term,
} from './index';

const close = (p: Pair, x: number, y: number, digits = 6) => {
  expect(p.x).toBeCloseTo(x, digits);
  expect(p.y).toBeCloseTo(y, digits);
};
const term = (n: number, amount = 1, m = 0, ay = 0): Term => ({ id: `k${n}_${m}`, n, m, amount: { x: amount, y: ay } });

describe('pairs', () => {
  it('cis goes round the circle of radius 1 from (1, 0)', () => {
    close(cis(0), 1, 0);
    close(cis(90), 0, 1);
    close(cis(60), 0.5, Math.sqrt(3) / 2);
    expect(cis(270)).toEqual({ x: 0, y: -1 });
  });
  it('length and direction are worked out from x and y', () => {
    expect(lengthOf({ x: 3, y: 4 })).toBe(5);
    expect(directionOf({ x: 0, y: 1 })).toBeCloseTo(90);
    expect(directionOf({ x: 0, y: -2 })).toBeCloseTo(270);
    expect(directionOf({ x: -1, y: 0 })).toBeCloseTo(180);
    expect(directionOf({ x: 0, y: 0 })).toBeNull();
  });
});

describe('patterns at known points', () => {
  it('donut: pattern 3 at A = 20°, B = 0 is (0.5, 0.866)', () => {
    close(SHAPES.donut.pattern(3, 0, 20, 0), 0.5, 0.866, 3);
  });
  it('donut: second number goes round the tube', () => {
    close(SHAPES.donut.pattern(0, 1, 0, 90), 0, 1);
    close(SHAPES.donut.pattern(3, 1, 20, 30), 0, 1); // 60 + 30 = 90°
  });
  it('tube: any number along the tube', () => {
    close(SHAPES.tube.pattern(2, 0, 45, 0.3), 0, 1);
    close(SHAPES.tube.pattern(0, 0.5, 0, 0.5), Math.cos(Math.PI / 2), 1); // 0.5 × 360 × 0.5 = 90°
  });
  it('sheet: cis(360 (n x + m y))', () => {
    close(SHAPES.sheet.pattern(1, 0, 0.25, 0.9), 0, 1);
    close(SHAPES.sheet.pattern(2.5, 1, 0.2, 0.5), 1, 0); // 360 × (0.5 + 0.5) = 360°
  });
  it('disc: r^|n| × cis(n A)', () => {
    close(SHAPES.disc.pattern(2, 0, 45, 0.5), 0, 0.25);
    close(SHAPES.disc.pattern(-1, 0, 90, 1), 0, -1);
    close(SHAPES.disc.pattern(0, 0, 123, 0), 1, 0); // pattern 0 is (1, 0) everywhere, even the centre
  });
  it('saddle: same patterns as the disc, bent surface', () => {
    close(SHAPES.saddle.pattern(3, 0, 30, 0.8), 0, 0.512);
    const [, , z] = SHAPES.saddle.point(0, 1);
    expect(z).toBeCloseTo(0.7);
    expect(SHAPES.saddle.point(90, 1)[2]).toBeCloseTo(-0.7);
  });
  it('sphere: (sin T)^|n| × cis(n A)', () => {
    close(SHAPES.sphere.pattern(1, 0, 90, 90), 0, 1);
    close(SHAPES.sphere.pattern(2, 0, 0, 30), 0.25, 0);
  });
  it('donut surface point', () => {
    const p = SHAPES.donut.point(0, 0);
    expect(p[0]).toBeCloseTo(1.42);
    expect(SHAPES.donut.point(90, 90)[2]).toBeCloseTo(0.42);
  });
});

describe('pits: (0, 0) where every angle meets', () => {
  for (const n of [1, 2, 3, -1, -4]) {
    it(`pattern ${n} is (0, 0) at the disc and saddle centre and both sphere poles`, () => {
      for (const A of [0, 37, 200]) {
        expect(lengthOf(SHAPES.disc.pattern(n, 0, A, 0))).toBe(0);
        expect(lengthOf(SHAPES.saddle.pattern(n, 0, A, 0))).toBe(0);
        expect(lengthOf(SHAPES.sphere.pattern(n, 0, A, 0))).toBe(0);
        expect(lengthOf(SHAPES.sphere.pattern(n, 0, A, 180))).toBe(0);
      }
    });
  }
});

describe('the sum', () => {
  it('adds amount × pattern over the terms', () => {
    const terms = [term(1, 2), term(3, 1)];
    // At A = 0 every pattern on the donut is (1, 0).
    close(storedPair(SHAPES.donut, terms, 0, 0), 3, 0);
    // At A = 90°: 2 × (0, 1) + 1 × (0, −1) = (0, 1).
    close(storedPair(SHAPES.donut, terms, 90, 40), 0, 1);
  });
  it('an amount that is a pair turns the pattern', () => {
    close(storedPair(SHAPES.donut, [term(0, 0, 0, 1)], 10, 10), 0, 1);
  });
  it('no terms stores (0, 0)', () => {
    close(storedPair(SHAPES.sphere, [], 10, 10), 0, 0);
  });
  it('is written out', () => {
    expect(writeSum(SHAPES.donut, [term(1, 2), term(3, 1)])).toBe('2 × pattern 1 + 1 × pattern 3');
    // (no shape has a second number any more, SPEC 66)
    expect(writeSum(SHAPES.donut, [term(3, 1, 1)])).toBe('1 × pattern 3');
    expect(writeSum(SHAPES.disc, [term(3, 0.5, 1)])).toBe('0.5 × pattern 3');
    expect(writeSum(SHAPES.donut, [term(-2, 1)])).toBe('1 × pattern −2');
  });
});

describe('joining up', () => {
  it('whole numbers join up on every shape', () => {
    for (const id of SHAPE_IDS) expect(joinFailures(SHAPES[id], [term(3), term(-2)])).toEqual({ u: false, v: false });
  });
  it('2.5 does not join up where a coordinate wraps', () => {
    expect(joinFailures(SHAPES.donut, [term(2.5)])).toEqual({ u: true, v: false });
    expect(joinFailures(SHAPES.tube, [term(2.5)]).u).toBe(true);
    expect(joinFailures(SHAPES.disc, [term(2.5)]).u).toBe(true);
    expect(joinFailures(SHAPES.sphere, [term(2.5)]).u).toBe(true);
    expect(joinFailures(SHAPES.donut, [term(1, 1, 2.5)])).toEqual({ u: false, v: true });
  });
  it('2.5 on the sheet simply works, and an amount of 0 joins up', () => {
    expect(joinFailures(SHAPES.sheet, [term(2.5)])).toEqual({ u: false, v: false });
    expect(joinFailures(SHAPES.donut, [term(2.5, 0)])).toEqual({ u: false, v: false });
  });
});

describe('presets', () => {
  it('has every preset the spec lists (the old eight at least), with unique ids', () => {
    const ids = PRESETS.map((p) => p.id);
    for (const id of ['one', 'two-one', 'saw', 'square', 'binomial', 'spike']) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('saw: 1, 1/2 … 1/8 on patterns 1 … 8', () => {
    const p = presetById('saw')!;
    expect(p.terms.map((t) => t.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(p.terms[3]!.amount).toBeCloseTo(0.25);
  });
  it('square: 1, 1/3, 1/5, 1/7 on patterns 1, 3, 5, 7 (to 2 decimals, as a row shows them: SPEC 57.3)', () => {
    const p = presetById('square')!;
    expect(p.terms.map((t) => [t.n, t.amount])).toEqual([[1, 1], [3, 0.33], [5, 0.2], [7, 0.14]]);
  });
  it('(1 + z)²: 1, 2, 1 on patterns 0, 1, 2, with a pit where z = (−1, 0)', () => {
    const terms = presetTerms(presetById('binomial')!);
    expect(terms.map((t) => [t.n, t.amount.x])).toEqual([[0, 1], [1, 2], [2, 1]]);
    expect(lengthOf(storedPair(SHAPES.disc, terms, 180, 1))).toBeCloseTo(0);
  });
  it('spike: every whole number from −6 to 6, amount 1', () => {
    const p = presetById('spike')!;
    expect(p.terms.length).toBe(13);
    // All 13 add up at A = 0 on the donut.
    expect(storedPair(SHAPES.donut, presetTerms(p), 0, 50).x).toBeCloseTo(13);
  });
  it('preset terms get distinct ids', () => {
    const ids = presetTerms(presetById('saw')!).map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('formats', () => {
  it('numbers: 2 decimals, real minus, no −0', () => {
    expect(fmtNum(0.7071)).toBe('0.71');
    expect(fmtNum(1.5)).toBe('1.5');
    expect(fmtNum(2)).toBe('2');
    expect(fmtNum(-0.001)).toBe('0');
    expect(fmtNum(-0.5)).toBe('−0.5');
    expect(fmtDeg(22.54)).toBe('22.5°');
    expect(fmtDeg(359.99)).toBe('0°');
    expect(fmtPair({ x: -0.7071, y: 0.7071 })).toBe('(−0.71, 0.71)');
  });
});

describe('direction colours match the companion page', () => {
  it('is cyclic and gives bytes', () => {
    expect(directionRGB(0)).toEqual(directionRGB(360));
    for (const c of directionRGB(123)) expect(c).toBeGreaterThanOrEqual(0);
    expect(directionRGB(0)).not.toEqual(directionRGB(180));
  });
});
