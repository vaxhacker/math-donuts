import { describe, expect, it } from 'vitest';
import { SHAPES, SHAPE_IDS, storedPair, type Term } from './index';
import { lineValues, lineSamples, lineKey } from './lines';
import { amountsFromSamples, fft, nextPow2 } from './fft';

const term = (n: number, amount = 1, m = 0, ay = 0): Term => ({ id: `t${n}_${m}_${amount}`, n, m, amount: { x: amount, y: ay } });

describe('the stored pairs along a line, worked out fast', () => {
  it('equal storedPair on every shape, along both coordinates', () => {
    const mixed = [term(3, 1.5, 2), term(-7, 0.5, -1, 0.25), term(97, 1), term(0, 0.3, 1), term(2.5, 0.7, 0.5)];
    for (const id of SHAPE_IDS) {
      const shape = SHAPES[id];
      // whole numbers only where the shape wants them
      const terms = mixed.filter((t) => (shape.n === 'whole' ? Number.isInteger(t.n) : true) && (shape.m === 'whole' ? Number.isInteger(t.m) : true));
      for (const axis of ['u', 'v'] as const) {
        const c = axis === 'u' ? shape.u : shape.v;
        const held = axis === 'u' ? shape.v : shape.u;
        for (const fixed of [held.min, (held.min + held.max) * 0.37, held.max]) {
          const count = 1201, step = (c.max - c.min) / (count - 1);
          const L = lineValues(shape, terms, axis, fixed, c.min, step, count);
          for (let j = 0; j < count; j += 37) {
            const t = c.min + step * j;
            const p = axis === 'u' ? storedPair(shape, terms, t, fixed) : storedPair(shape, terms, fixed, t);
            expect(L.x[j]).toBeCloseTo(p.x, 9);
            expect(L.y[j]).toBeCloseTo(p.y, 9);
          }
        }
      }
    }
  });
  it('the same object comes back while the line holds the same pairs', () => {
    const primes = [2, 3, 5, 7, 97].map((n) => term(n));
    const a = lineSamples(SHAPES.donut, primes, 'u', 10, 1165);
    // round the tube: every second number is 0, so the line round the hole does not change
    const b = lineSamples(SHAPES.donut, primes, 'u', 200, 1165);
    expect(b).toBe(a);
    expect(lineKey(SHAPES.donut, [term(1, 1, 1)], 'u', 10)).not.toBe(lineKey(SHAPES.donut, [term(1, 1, 1)], 'u', 20));
    // one term's own pairs, at the same positions
    const one = a.term(primes[4]!);
    expect(one.x[1]).toBeCloseTo(Math.cos((97 * 360 * Math.PI) / 180 / 1164), 9);
  });
});

describe('the fast transform', () => {
  it('reads every amount back from one pass', () => {
    const N = 256;
    const x = new Float64Array(N), y = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = (360 * (i + 0.5)) / N;
      for (const [k, amt] of [[97, 1], [-5, 2], [0, 0.5]] as const) {
        x[i] = x[i]! + amt * Math.cos((k * a * Math.PI) / 180);
        y[i] = y[i]! + amt * Math.sin((k * a * Math.PI) / 180);
      }
    }
    const b = amountsFromSamples(x, y, 180 / N, 360 / N, -99, 99);
    for (let k = -99; k <= 99; k++) {
      const want = k === 97 ? 1 : k === -5 ? 2 : k === 0 ? 0.5 : 0;
      expect(b.x[k + 99]).toBeCloseTo(want, 9);
      expect(b.y[k + 99]).toBeCloseTo(0, 9);
    }
    // half a trip, and a length that is not a power of two, give the plain sums
    const p = amountsFromSamples(x.subarray(0, 100), y.subarray(0, 100), 0, 1.3, -3, 3);
    expect(p.x.length).toBe(7);
  });
  it('fft and its inverse', () => {
    const re = Float64Array.from([1, 2, 3, 4]), im = new Float64Array(4);
    fft(re, im, -1); fft(re, im, 1);
    expect(Array.from(re).map((v) => v / 4)).toEqual([1, 2, 3, 4]);
    expect(nextPow2(721)).toBe(1024);
  });
});
