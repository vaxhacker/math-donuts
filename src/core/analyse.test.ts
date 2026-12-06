import { describe, expect, it } from 'vitest';
import { SHAPES, type Term } from './index';
import {
  readBack, putIn, notWhole, unwrap, totalChange, directionAlong, findZeros, pitsAlong, histogram,
  surfaceSamples, lengthSpread, directionSpread, positionsAlong, fitCoord, niceTop, sampleAlong,
  readBackReasons, lineIsZero, largestLength, contourQuantity, contourField,
  readBackPlain, readBackCount, cyclesAlong, positionsFor, surfaceCounts, lineHoldsAll, lineAlong, POSITIONS_CEILING,
} from './analyse';

const term = (n: number, amount = 1, m = 0): Term => ({ id: `k${n}_${m}`, n, m, amount: { x: amount, y: 0 } });
const twoOne = [term(1, 2), term(3, 1)];

describe('amounts read back', () => {
  it('2 × pattern 1 + 1 × pattern 3 on the donut reads back 2 and 1, and 0 for every other k', () => {
    const rb = readBack(SHAPES.donut, twoOne, 108);
    expect(rb.map((r) => r.k)).toEqual(Array.from({ length: 17 }, (_, i) => i - 8));
    for (const r of rb) {
      const want = r.k === 1 ? 2 : r.k === 3 ? 1 : 0;
      expect(r.length).toBeCloseTo(want, 9);
    }
    // the pairs themselves point along x: nothing was turned
    expect(rb.find((r) => r.k === 1)!.pair.x).toBeCloseTo(2, 9);
    expect(rb.find((r) => r.k === 1)!.pair.y).toBeCloseTo(0, 9);
  });
  it('the count shown in "The maths used" is a power of two, at least 720 and 4 × the widest + 4', () => {
    expect(readBackCount(SHAPES.donut, twoOne, -8, 8, 720)).toBe(1024);
    expect(readBackCount(SHAPES.donut, [term(97)], -97, 97, 720)).toBe(1024);
    expect(readBackCount(SHAPES.donut, [term(99)], -99, 99, 720)).toBe(1024);
    expect(readBackCount(SHAPES.donut, [term(300)], -99, 99, 720)).toBe(2048);
    // the bars are the plain average of (pair × kernel) over that many midpoint positions
    const rb = readBack(SHAPES.donut, twoOne, 108);
    const plain = readBackPlain(SHAPES.donut, twoOne, 108, -8, 8, readBackCount(SHAPES.donut, twoOne));
    rb.forEach((r, i) => { expect(r.pair.x).toBeCloseTo(plain[i]!.pair.x, 9); expect(r.pair.y).toBeCloseTo(plain[i]!.pair.y, 9); });
  });
  it('the second number shows as a turn of the read-back pair, not a change of length', () => {
    const rb = readBack(SHAPES.donut, [term(2, 1, 1)], 90);
    const r = rb.find((q) => q.k === 2)!;
    expect(r.length).toBeCloseTo(1, 9);
    expect(r.pair.y).toBeCloseTo(1, 9); // cis(1 × 90°)
  });
  it('on the flat sheet one trip across is the loop', () => {
    const rb = readBack(SHAPES.sheet, [term(2, 1.5)], 0.4);
    expect(rb.find((q) => q.k === 2)!.length).toBeCloseTo(1.5, 9);
    expect(rb.find((q) => q.k === 1)!.length).toBeCloseTo(0, 9);
  });
  it('on the disc a pattern reads back smaller nearer the centre: amount × r^|n|', () => {
    const rb = readBack(SHAPES.disc, twoOne, 0.5);
    expect(rb.find((q) => q.k === 1)!.length).toBeCloseTo(1, 9);
    expect(rb.find((q) => q.k === 3)!.length).toBeCloseTo(0.125, 9);
  });
  it('what was put in, and numbers that are not whole', () => {
    expect(putIn(twoOne, 1)).toEqual({ x: 2, y: 0 });
    expect(putIn(twoOne, 2)).toEqual({ x: 0, y: 0 });
    expect(notWhole([term(2.5), term(3), term(1.5, 0)]).map((t) => t.n)).toEqual([2.5]);
  });
});

describe('unwrapping a direction', () => {
  it('climbs instead of jumping back at 360°', () => {
    expect(unwrap([350, 10, 30])).toEqual([350, 370, 390]);
    expect(unwrap([10, 350, 330])).toEqual([10, -10, -30]);
  });
  it('carries on over positions with no direction', () => {
    expect(unwrap([340, null, 20])).toEqual([340, null, 380]);
    expect(totalChange([null, 5, null, 725, null])).toBe(720);
    expect(totalChange([null, null])).toBe(0);
  });
  it('pattern 3 on the donut turns 1080° = 3 × 360° going once round', () => {
    expect(directionAlong(SHAPES.donut, [term(3)], 0).total).toBeCloseTo(1080, 6);
    expect(directionAlong(SHAPES.donut, [term(-2)], 0).total).toBeCloseTo(-720, 6);
    expect(directionAlong(SHAPES.donut, twoOne, 108).total).toBeCloseTo(360, 6);
  });
  it('2.5 turns 900°, which is not a whole number of times round', () => {
    expect(directionAlong(SHAPES.donut, [term(2.5)], 0).total).toBeCloseTo(900, 6);
  });
});

describe('pits', () => {
  it('finds a zero of a function', () => {
    const zs = findZeros((t) => Math.abs(t - 0.3), 0, 1, 50);
    expect(zs.length).toBe(1);
    expect(zs[0]).toBeCloseTo(0.3, 6);
  });
  it('(1 + z)² on the disc at r = 1 has one pit, at A = 180°', () => {
    const terms = [term(0, 1), term(1, 2), term(2, 1)];
    const pits = pitsAlong(SHAPES.disc, terms, 1);
    expect(pits.length).toBe(1);
    expect(pits[0]).toBeCloseTo(180, 3);
    expect(pitsAlong(SHAPES.disc, terms, 0.6)).toEqual([]);
  });
});

describe('histograms', () => {
  it('shares add up to 1 and the top value goes in the last bin', () => {
    const h = histogram([0, 0.5, 1, 1, 2], 4, 0, 2);
    expect(h.share).toEqual([0.2, 0.2, 0.4, 0.2]);
    expect(h.edges).toEqual([0, 0.5, 1, 1.5, 2]);
  });
  it('weights count', () => {
    const h = histogram([0.1, 0.9], 2, 0, 1, [3, 1]);
    expect(h.share).toEqual([0.75, 0.25]);
  });
  it('one pattern stores length 1 everywhere on the donut', () => {
    const { hist } = lengthSpread(surfaceSamples(SHAPES.donut, [term(3)], 60, 30), 10);
    expect(hist.share[9]).toBeCloseTo(1, 9);
  });
  it('one pattern spreads its directions evenly round the circle', () => {
    const rose = directionSpread(surfaceSamples(SHAPES.donut, [term(1)], 240, 8), 24);
    for (const s of rose.share) expect(s).toBeCloseTo(1 / 24, 3);
    expect(rose.zeroShare).toBe(0);
  });
  it('area weights: the sphere is 4π, the donut 4π² × 0.42', () => {
    expect(surfaceSamples(SHAPES.sphere, [], 120, 60).total).toBeCloseTo(4 * Math.PI, 1);
    expect(surfaceSamples(SHAPES.donut, [], 120, 60).total).toBeCloseTo(4 * Math.PI * Math.PI * 0.42, 1);
  });
  it('nothing stored: every position stores (0, 0) and has no direction', () => {
    expect(directionSpread(surfaceSamples(SHAPES.disc, [], 20, 10)).zeroShare).toBe(1);
  });
});

describe('review fixes', () => {
  it('the read-back measures one line: disc pattern 2 at half-way out reads back 0.25, because it fades', () => {
    const rb = readBack(SHAPES.disc, [term(2)], 0.5);
    expect(rb.find((r) => r.k === 2)!.length).toBeCloseTo(0.25, 9);
    expect(readBackReasons(SHAPES.disc, [term(2)], 2, 'u')).toEqual(['fade']);
  });
  it('donut patterns (1, 0) and (1, 1) cancel at 180° round the tube, and the reason says why', () => {
    const terms = [term(1, 1, 0), term(1, 1, 1)];
    expect(readBack(SHAPES.donut, terms, 180).find((r) => r.k === 1)!.length).toBeCloseTo(0, 9);
    expect(readBack(SHAPES.donut, terms, 0).find((r) => r.k === 1)!.length).toBeCloseTo(2, 9);
    // (the page no longer gives a row a second number, SPEC 66, so it gives no reason for one)
    expect(readBackReasons(SHAPES.donut, [term(1)], 1, 'u')).toEqual([]);
  });
  it('a line round the tube reads back the second number', () => {
    const rb = readBack(SHAPES.donut, [term(3, 1.5, 2)], 40, -8, 8, 720, 'v');
    expect(rb.find((r) => r.k === 2)!.length).toBeCloseTo(1.5, 9);
    expect(putIn([term(3, 1.5, 2)], 2, 'm')).toEqual({ x: 1.5, y: 0 });
  });
  it('an empty line has no separate pits: every position on it holds (0, 0)', () => {
    expect(lineIsZero(SHAPES.donut, [], 108)).toBe(true);
    expect(pitsAlong(SHAPES.donut, [], 108)).toEqual([]);
    expect(findZeros(() => 0, 0, 1, 100)).toEqual([]);
    expect(lineIsZero(SHAPES.donut, twoOne, 108)).toBe(false);
  });
  it('the largest length looks at the edges: disc pattern 6 reaches 1 at the rim', () => {
    const s = surfaceSamples(SHAPES.disc, [term(6)], 160, 80);
    expect(lengthSpread(s).max).toBeLessThan(1);
    expect(largestLength(SHAPES.disc, [term(6)], s)).toBeCloseTo(1, 9);
  });
  it('pits along the second coordinate', () => {
    expect(pitsAlong(SHAPES.disc, [term(1)], 90, 'v')).toEqual([0]);
  });
});

describe('level lines', () => {
  it('follow Relief, else the paint (direction too, SPEC 53), and length under Multiplicity', () => {
    expect(contourQuantity('x', 'direction')).toBe('x');
    expect(contourQuantity('none', 'y')).toBe('y');
    expect(contourQuantity('none', 'direction')).toBe('direction');
    expect(contourQuantity('none', 'multiplicity')).toBe('length');
    expect(contourQuantity('length', 'x')).toBe('length');
  });
  it('the field is laid out row by row over an (nu + 1) × (nv + 1) grid', () => {
    const { field, min, max } = contourField(SHAPES.donut, [term(1)], 'x', 4, 2);
    expect(field.length).toBe(15);
    expect(field[0]).toBeCloseTo(1); // A = 0
    expect(field[2]).toBeCloseTo(-1); // A = 180°
    expect(min).toBeCloseTo(-1);
    expect(max).toBeCloseTo(1);
  });
});

describe('sampling', () => {
  it('positions along a coordinate', () => {
    expect(positionsAlong(SHAPES.donut.u, 4, false)).toEqual([0, 90, 180, 270]);
    expect(positionsAlong(SHAPES.sheet.u, 3, true)).toEqual([0, 0.5, 1]);
    expect(sampleAlong(SHAPES.donut, [term(1)], 'v', 90, 3, true)[0]!.pair.y).toBeCloseTo(1);
  });
  it('fits a coordinate into its range', () => {
    expect(fitCoord(SHAPES.donut.u, 370)).toBe(10);
    expect(fitCoord(SHAPES.donut.u, -10)).toBe(350);
    expect(fitCoord(SHAPES.sphere.v, 200)).toBe(180);
    expect(fitCoord(SHAPES.sheet.u, -1)).toBe(0);
  });
  it('round tops', () => {
    expect(niceTop(1)).toBe(1);
    expect(niceTop(2.9)).toBe(3);
    expect(niceTop(3.2)).toBe(4);
    expect(niceTop(13)).toBe(15);
  });
});

describe('larger numbers (SPEC section 23.2)', () => {
  const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  const primes = PRIMES.map((n) => term(n));
  it('positions a line needs: 12 for each time the fastest pattern goes round, never fewer than before', () => {
    expect(cyclesAlong(SHAPES.donut, primes, 'u')).toBe(97);
    expect(cyclesAlong(SHAPES.donut, primes, 'v')).toBe(0);
    expect(positionsFor(SHAPES.donut, primes, 'u', 361)).toBe(12 * 97 + 1);
    expect(positionsFor(SHAPES.donut, twoOne, 'u', 361)).toBe(361);
    expect(positionsFor(SHAPES.donut, primes, 'v', 361)).toBe(361);
    expect(positionsFor(SHAPES.sheet, [term(40.5)], 'u', 201)).toBe(487);
    expect(positionsFor(SHAPES.tube, [term(1, 1, 3)], 'v', 201)).toBe(201);
    expect(positionsFor(SHAPES.tube, [term(1, 1, 30)], 'v', 201)).toBe(361);
    // a sane ceiling
    expect(positionsFor(SHAPES.donut, [term(1000)], 'u', 361)).toBe(POSITIONS_CEILING);
    expect(lineHoldsAll(SHAPES.donut, [term(1000)], 'u')).toBe(false);
    expect(lineHoldsAll(SHAPES.donut, [term(99)], 'u')).toBe(true);
  });
  it('cells for the whole surface, by the same rule', () => {
    expect(surfaceCounts(SHAPES.donut, primes, { nu: 160, nv: 80 })).toEqual({ nu: 1171, nv: 80 });
    expect(surfaceCounts(SHAPES.donut, [term(1, 1, 20)], { nu: 160, nv: 80 })).toEqual({ nu: 160, nv: 241 });
    expect(surfaceCounts(SHAPES.donut, twoOne, { nu: 240, nv: 96 })).toEqual({ nu: 240, nv: 96 });
  });
  it('read back from one pass equals the old bar-by-bar result on the old range', () => {
    const lists = [twoOne, [term(3, 1.5, 2)], [term(1, 1, 0), term(1, 1, 1)], [term(-4, 0.5), term(6, 2, 1)]];
    for (const terms of lists) {
      for (const [shape, fixed, axis] of [[SHAPES.donut, 108, 'u'], [SHAPES.donut, 40, 'v'], [SHAPES.disc, 0.5, 'u'], [SHAPES.sphere, 70, 'u'], [SHAPES.sphere, 30, 'v'], [SHAPES.tube, 0.3, 'u']] as const) {
        const a = readBack(shape, terms, fixed, -8, 8, 720, axis);
        const b = readBackPlain(shape, terms, fixed, -8, 8, 720, axis);
        a.forEach((r, i) => { expect(r.pair.x).toBeCloseTo(b[i]!.pair.x, 6); expect(r.pair.y).toBeCloseTo(b[i]!.pair.y, 6); });
      }
    }
    // a number that is not whole spreads over the bars nearby: the same spread, to a small rounding
    const odd = readBack(SHAPES.sheet, [term(2.5)], 0.4), oddPlain = readBackPlain(SHAPES.sheet, [term(2.5)], 0.4);
    odd.forEach((r, i) => expect(r.length).toBeCloseTo(oddPlain[i]!.length, 4));
  });
  it('the primes up to 97 read back 1 at every prime and 0 elsewhere, from −99 to 99', () => {
    const rb = readBack(SHAPES.donut, primes, 108, -99, 99);
    for (const r of rb) expect(r.length).toBeCloseTo(PRIMES.includes(r.k) ? 1 : 0, 9);
  });
  it('the length round the hole for the primes up to 97: 25 at 0°, 23 at 180°', () => {
    const L = lineAlong(SHAPES.donut, primes, 'u', 108, positionsFor(SHAPES.donut, primes, 'u', 361));
    const at = (deg: number) => { const i = Math.round((deg / 360) * (L.count - 1)); return Math.hypot(L.x[i]!, L.y[i]!); };
    expect(at(0)).toBeCloseTo(25, 9);
    expect(at(180)).toBeCloseTo(23, 9);
  });
  it('pits of a fast pattern are still found: 1 + pattern 97 has 97 of them', () => {
    const pits = pitsAlong(SHAPES.donut, [term(0), term(97)], 0);
    expect(pits.length).toBe(97);
    expect(pits[0]).toBeCloseTo(180 / 97, 4);
    expect(directionAlong(SHAPES.donut, [term(97)], 0).total).toBeCloseTo(97 * 360, 4);
  });
  it('the surface with a fast pattern: every direction equally often', () => {
    const { nu, nv } = surfaceCounts(SHAPES.donut, [term(97)], { nu: 160, nv: 80 });
    const rose = directionSpread(surfaceSamples(SHAPES.donut, [term(97)], nu, nv), 24);
    for (const s of rose.share) expect(s).toBeCloseTo(1 / 24, 2);
  });
});

describe('turns are never missed near (0, 0)', () => {
  it('the primes up to 97: the unwrapped turn equals a count made with 200,000 positions', () => {
    const PR = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97].map((n) => term(n));
    for (const fixed of [0, 108]) {
      const N = 200000;
      const L = lineAlong(SHAPES.donut, PR, 'u', fixed, N + 1);
      let tot = 0;
      for (let i = 1; i <= N; i++) {
        const a = Math.atan2(L.y[i - 1]!, L.x[i - 1]!), b = Math.atan2(L.y[i]!, L.x[i]!);
        let d = b - a;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        tot += d;
      }
      expect(directionAlong(SHAPES.donut, PR, fixed).total / 360).toBeCloseTo((tot / (2 * Math.PI)), 6);
    }
  });
});
