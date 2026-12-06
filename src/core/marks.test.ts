import { describe, expect, it } from 'vitest';
import {
  placesOf, distinctPlaces, ownPlaces, allOwn, everySmallerIn, areThePrimes, countedPatterns, markSet, nearestPlace,
  frac, fracValue, rational, isPlaceOf, marksRGB, countTicks, isStartEnd,
} from './marks';
import { SHAPES } from './shapes';
import { primesUpTo } from './primes';

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const deg = (f: { p: number; q: number }) => (360 * f.p) / f.q;

describe('places of one pattern, as exact fractions (SPEC 27.3)', () => {
  it('pattern n going round: n evenly spaced places', () => {
    expect(placesOf(3)).toEqual([frac(0, 1), frac(1, 3), frac(2, 3)]);
    expect(placesOf(-3)).toEqual(placesOf(3));
    expect(placesOf(1)).toEqual([frac(0, 1)]);
    expect(placesOf(0)).toEqual([]);
  });
  it('a line with two ends (the sheet) also has the far end', () => {
    expect(placesOf(2, true).map(fracValue)).toEqual([0, 0.5, 1]);
  });
  it('a number that is not whole: 2.5 is back at its start at 0°, 144°, 288°', () => {
    expect(placesOf(2.5).map(deg)).toEqual([0, 144, 288]);
    expect(rational(2.5)).toEqual({ p: 5, q: 2 });
  });
  it('places compare as fractions: 1/3 and 2/6 are one place, 360°/7 is nobody else\'s', () => {
    expect(isPlaceOf(frac(2, 6), 3)).toBe(true);
    expect(isPlaceOf(frac(1, 7), 6)).toBe(false);
    expect(isPlaceOf(frac(2, 5), 2.5)).toBe(true);
  });
});

describe('distinct places of a list (SPEC 27.3 table)', () => {
  const at = distinctPlaces(range(1, 6));
  const count = (d: number) => at.find((p) => Math.abs(deg(p.f) - d) < 1e-9)?.ns ?? [];
  it('patterns 1 to 6 on the donut', () => {
    expect(count(0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(count(180)).toEqual([2, 4, 6]);
    expect(count(120)).toEqual([3, 6]);
    expect(count(240)).toEqual([3, 6]);
    for (const d of [90, 270]) expect(count(d)).toEqual([4]);
    for (const d of [72, 144, 216, 288]) expect(count(d)).toEqual([5]);
    for (const d of [60, 300]) expect(count(d)).toEqual([6]);
    expect(count(45)).toEqual([]);
    // nothing elsewhere: 1 + 1 + 2 + 2 + 4 + 2 places
    expect(at.length).toBe(12);
    expect(at.map((p) => p.t)).toEqual([...at.map((p) => p.t)].sort((a, b) => a - b));
  });
});

describe('own places (SPEC 27.3)', () => {
  it('pattern 7 with 1 to 6 in: six places after 0°, all its own', () => {
    const o = ownPlaces(7, range(1, 7));
    expect(o.after.length).toBe(6);
    expect(o.own.length).toBe(6);
  });
  it('pattern 6 with 1 to 5 in: two of its five places after 0° are its own, 60° and 300°', () => {
    const o = ownPlaces(6, range(1, 6));
    expect(o.after.length).toBe(5);
    expect(o.own.map(deg)).toEqual([60, 300]);
  });
  it('with 1 to 30 in, the patterns with every place after 0° their own are the primes', () => {
    const ns = range(1, 30);
    expect(allOwn(ns)).toEqual(primesUpTo(30));
    expect(everySmallerIn(ns)).toBe(true);
    expect(areThePrimes(allOwn(ns), ns)).toBe(true);
  });
  it('with only 6 and 7 in, both have every place their own (measured against the shape now)', () => {
    expect(allOwn([6, 7])).toEqual([6, 7]);
    expect(everySmallerIn([6, 7])).toBe(false);
    expect(areThePrimes([6, 7], [6, 7])).toBe(false);
  });
  it('−3 and 3 are the same size: neither takes the other\'s places', () => {
    expect(ownPlaces(-3, [-3, 3]).shared).toEqual([]);
  });
});

describe('what the shape holds', () => {
  const t = (n: number, m = 0, x = 1) => ({ n, m, amount: { x, y: 0 } });
  it('leaves out amount 0 and pattern 0; no shape has a second number (SPEC 66)', () => {
    const c = countedPatterns(SHAPES.donut, [t(3), t(0), t(2, 1), t(5, 0, 0), t(1)]);
    expect(c).toEqual({ ns: [1, 2, 3], second: false, zero: true });
    expect(countedPatterns(SHAPES.disc, [t(2, 1)]).ns).toEqual([2]);
  });
  it('the sheet\'s line has two ends; the donut\'s closes', () => {
    expect(markSet(SHAPES.sheet, [t(2)]).places.map((p) => p.t)).toEqual([0, 0.5, 1]);
    const d = markSet(SHAPES.donut, [t(1), t(3)]);
    expect(d.places.map((p) => p.ns.length)).toEqual([2, 1, 1]);
    expect(d.maxCount).toBe(2);
  });
  it('the start / end place is left off the colour scale (lineMax)', () => {
    expect(isStartEnd({ p: 0, q: 1 })).toBe(true);
    expect(isStartEnd({ p: 1, q: 1 })).toBe(true);
    expect(isStartEnd({ p: 1, q: 2 })).toBe(false);
    // 1 to 6 on the donut: all 6 at 0°, the most elsewhere is 3 (2, 4, 6 at 180°)
    const d = markSet(SHAPES.donut, range(1, 6).map((n) => t(n)));
    expect([d.maxCount, d.lineMax]).toEqual([6, 3]);
    // the sheet: both ends hold every whole number; 1/2 holds 2 and 4
    const s = markSet(SHAPES.sheet, range(1, 4).map((n) => t(n)));
    expect([s.maxCount, s.lineMax]).toEqual([4, 2]);
    // only the start: nothing elsewhere, the scale is 1
    expect(markSet(SHAPES.donut, [t(1)]).lineMax).toBe(1);
  });
  it('nearest place within a tolerance, across the 0° line on a closed line', () => {
    const d = markSet(SHAPES.donut, range(1, 6).map((n) => t(n)));
    expect(nearestPlace(d, 0.5 + 1 / 720, 1.5 / 360)!.ns).toEqual([2, 4, 6]);
    expect(nearestPlace(d, 359.5 / 360, 1.5 / 360)!.t).toBe(0);
    expect(nearestPlace(d, 45 / 360, 1.5 / 360)).toBeNull();
  });
  it('the colour scale runs light to dark, and the bar names whole numbers', () => {
    const lum = (c: number[]) => c[0]! + c[1]! + c[2]!;
    expect(lum(marksRGB(1, 6))).toBeGreaterThan(lum(marksRGB(3, 6)));
    expect(lum(marksRGB(3, 6))).toBeGreaterThan(lum(marksRGB(6, 6)));
    expect(countTicks(6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(countTicks(99)).toEqual([1, 2, 3, 5, 10, 20, 50, 99]);
  });
});
