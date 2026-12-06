/* Riemann's harmonics (the scenes 's-zeros' and 'r-zeros'): the rows' numbers are the heights of the
   first 29 zeros of the zeta function. Each row is one number smeared as a wave, every one starting
   at 180°. The test proves what the scenes' lines claim: added up, x rises to a ridge where
   e^(2π × across), or e^(2π × the distance from the white dot) in Rings, is a prime; lower ridges
   stand at the squares of primes, and nothing at the other whole numbers. */

import { describe, expect, it, afterEach } from 'vitest';
import { PRESETS, SHAPES, presetTerms, storedPair } from './index';
import { setSpreadNow } from './rings';
import { ZETA_ZEROS } from './zeros';

const scene = (id: string) => PRESETS.find((p) => p.id === id)!;
/** Where the ridge of the whole number q should be: e^(2π × place) = q. */
const placeOf = (q: number) => Math.log(q) / (2 * Math.PI);
/** The length of each row's amount: x is then counted in waves (29 at most). */
const AMOUNT = 0.05;

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

/** The local maxima of f over [a, b], highest first: [place, value]. */
function peaks(f: (t: number) => number, a: number, b: number, steps = 20000): [number, number][] {
  const out: [number, number][] = [];
  let p0 = f(a), p1 = f(a + (b - a) / steps);
  for (let i = 2; i <= steps; i++) {
    const t = a + ((b - a) * i) / steps, p2 = f(t);
    if (p1 > p0 && p1 > p2) out.push([t - (b - a) / steps, p1]);
    p0 = p1; p1 = p2;
  }
  return out.sort((x, y) => y[1] - x[1]);
}

describe('Riemann’s harmonics', () => {
  it('the rows are the 29 zeros under 99, to 2 decimals, each 0.05 starting at 180°', () => {
    expect(ZETA_ZEROS.length).toBe(29);
    expect(ZETA_ZEROS[0]).toBe(14.13);
    expect(ZETA_ZEROS[28]).toBe(98.83);
    for (const z of ZETA_ZEROS) expect(Math.abs(z * 100 - Math.round(z * 100))).toBeLessThan(1e-9);
    for (const id of ['s-zeros', 'r-zeros']) {
      const p = scene(id);
      expect(p.terms.map((t) => t.n)).toEqual([...ZETA_ZEROS]);
      for (const t of presetTerms(p)) {
        expect(t.amount.x).toBeCloseTo(-AMOUNT, 12);
        expect(t.amount.y).toBeCloseTo(0, 12);
      }
      expect(p.scene!.shape).toBe('sheet');
    }
  });

  it('on the sheet the six highest ridges of x, from across 0.05 to 0.42, are at the primes 2, 3, 5, 7, 11, 13', () => {
    const terms = presetTerms(scene('s-zeros'));
    const x = (across: number) => storedPair(SHAPES.sheet, terms, across, 0.5).x;
    const six = peaks(x, 0.05, 0.42).slice(0, 6).sort((a, b) => a[0] - b[0]);
    const primes = [2, 3, 5, 7, 11, 13];
    six.forEach(([at, high], i) => {
      expect(Math.abs(at - placeOf(primes[i]!)), `ridge ${i + 1} at across ${at.toFixed(4)}`).toBeLessThan(0.0015);
      // each is 7 to 11 waves high
      expect(high / AMOUNT, `height of the ridge at ${primes[i]}`).toBeGreaterThan(7);
    });
    // the squares of primes have a lower ridge (4 waves at 4, 4.5 at 9) …
    for (const q of [4, 9]) {
      expect(x(placeOf(q)) / AMOUNT, `at ${q}`).toBeGreaterThan(3.5);
      expect(x(placeOf(q)) / AMOUNT, `at ${q}`).toBeLessThan(5);
    }
    // … and the other whole numbers none
    for (const q of [6, 10, 12, 14, 15]) expect(x(placeOf(q)) / AMOUNT, `at ${q}`).toBeLessThan(1);
    // it does not depend on how far up the sheet the place is: every wave runs across
    expect(storedPair(SHAPES.sheet, terms, placeOf(5), 0.1).x).toBeCloseTo(x(placeOf(5)), 9);
    // the white dot sits on the first ridge (the prime 2)
    expect(Math.abs(scene('s-zeros').scene!.probe!.u - placeOf(2))).toBeLessThan(0.001);
    // at across 0 every wave starts together at its lowest: −29 × 0.05, inside the relief's ±1.5
    expect(x(0)).toBeCloseTo(-1.45, 9);
  });

  it('in Rings the same ridges are rings round the white dot: the distance has e^(2π × distance) a prime', () => {
    const p = scene('r-zeros');
    const terms = presetTerms(p);
    const dot = p.scene!.probe!;
    setSpreadNow('rings', dot);
    // walking out from the dot in two directions, the ridges come at the same distances
    for (const [du, dv] of [[1, 0], [0.6, 0.8]] as const) {
      const x = (r: number) => storedPair(SHAPES.sheet, terms, dot.u + du * r, dot.v + dv * r).x;
      const six = peaks(x, 0.05, 0.42).slice(0, 6).sort((a, b) => a[0] - b[0]);
      [2, 3, 5, 7, 11, 13].forEach((q, i) => {
        expect(Math.abs(six[i]![0] - placeOf(q)), `ring ${i + 1}, direction (${du}, ${dv})`).toBeLessThan(0.0015);
      });
    }
  });
});
