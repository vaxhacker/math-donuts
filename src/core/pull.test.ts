import { describe, expect, it } from 'vitest';
import { SHAPES, cis, lengthOf, directionOf, type Term } from './index';
import { turnBack, pullAlong, pullOnLine, landsOn, sameWithN, lineJoins, takeOutBlock, takeOut, putBack, termAverages, positionsFor, turnOf, pullWithParts, lineRows, pullFromRows, sheetPositions } from './pull';

const term = (n: number, amount = 1, m = 0): Term => ({ id: `k${n}_${m}`, n, m, amount: { x: amount, y: 0 } });
const twoOne = [term(1, 2), term(3, 1)];
const donut = SHAPES.donut;

describe('turning a pair back', () => {
  it('turns by −k × the angle', () => {
    const p = turnBack({ x: 0, y: 1 }, 3, 30); // (0, 1) turned back by 90°
    expect(p.x).toBeCloseTo(1, 12);
    expect(p.y).toBeCloseTo(0, 12);
  });
  it('pattern k turned back by k × its angle is its amount at every position', () => {
    for (const A of [0, 20, 64, 200, 359]) {
      const q = turnBack(cis(3 * A), 3, A);
      expect(q.x).toBeCloseTo(1, 12);
      expect(q.y).toBeCloseTo(0, 12);
    }
  });
});

describe('pulling a number out of the opening mix (2 × pattern 1 + 1 × pattern 3)', () => {
  const pull = (k: number, N = 360) => pullOnLine(donut, twoOne, 'u', 108, k, N);
  it('gives (1, 0) for 3, (2, 0) for 1 and (0, 0) for 2', () => {
    const want: [number, number, number][] = [[3, 1, 0], [1, 2, 0], [2, 0, 0], [0, 0, 0], [-1, 0, 0]];
    for (const [k, x, y] of want) {
      const a = pull(k).average;
      expect(a.x).toBeCloseTo(x, 9);
      expect(a.y).toBeCloseTo(y, 9);
    }
  });
  it('the turned-back path for 3 is a circle of radius 2 centred on (1, 0)', () => {
    const p = pull(3);
    for (const q of p.turned) expect(Math.hypot(q.x - 1, q.y)).toBeCloseTo(2, 9);
    // and it really goes round: the directions seen from the centre cover the circle
    const dirs = new Set(p.turned.map((q) => Math.round((directionOf({ x: q.x - 1, y: q.y }) ?? 0) / 90) % 4));
    expect(dirs.size).toBe(4);
  });
  it('the average so far ends at the average, and starts at the first turned-back pair', () => {
    const p = pull(3, 12);
    expect(p.ts).toHaveLength(12);
    expect(p.ts[0]).toBe(0);
    expect(p.ts[11]).toBeCloseTo(330, 9); // the end (360°) is not repeated
    expect(p.soFar[0]!.x).toBeCloseTo(p.turned[0]!.x, 12);
    expect(p.soFar[11]!.x).toBeCloseTo(p.average.x, 12);
    expect(p.soFar[11]!.y).toBeCloseTo(p.average.y, 12);
  });
  it('a few positions are enough while N is bigger than the gaps between the whole numbers', () => {
    const a = pull(3, 4).average;
    expect(a.x).toBeCloseTo(1, 9);
    expect(a.y).toBeCloseTo(0, 9);
  });
});

describe('too few positions', () => {
  it('with 4 positions pattern 7 lands on 3 and pattern 5 on 1', () => {
    const terms = [term(1), term(3), term(5), term(7)];
    expect(landsOn(terms, 3, 4).map((t) => t.n)).toEqual([7]);
    expect(landsOn(terms, 1, 4).map((t) => t.n)).toEqual([5]);
    expect(sameWithN(-1, 3, 4)).toBe(true);
    expect(sameWithN(2, 3, 4)).toBe(false);
    // and the average really carries both amounts
    const a = pullOnLine(donut, [term(3, 1), term(7, 0.5)], 'u', 0, 3, 4).average;
    expect(a.x).toBeCloseTo(1.5, 9);
    // with every position only pattern 3 comes out
    expect(pullOnLine(donut, [term(3, 1), term(7, 0.5)], 'u', 0, 3, 360).average.x).toBeCloseTo(1, 9);
  });
});

describe('amounts with a direction, and numbers that are not whole', () => {
  it('an amount with a direction comes out with that direction', () => {
    const t: Term = { id: 'a', n: 3, m: 0, amount: cis(60) };
    const a = pullOnLine(donut, [t, term(1, 2)], 'u', 108, 3, 360).average;
    expect(lengthOf(a)).toBeCloseTo(1, 9);
    expect(directionOf(a)!).toBeCloseTo(60, 6);
  });
  it('2.5 on a wrapping line gives a non-zero average for whole k, and the line does not join up', () => {
    const terms = [term(2.5)];
    for (const k of [2, 3]) expect(lengthOf(pullOnLine(donut, terms, 'u', 108, k, 360).average)).toBeGreaterThan(0.05);
    expect(lineJoins(donut, terms, 'u', 108, 3)).toBe(false);
    expect(lineJoins(donut, twoOne, 'u', 108, 3)).toBe(true);
    // k itself not whole: the line does not join up either
    expect(lineJoins(donut, twoOne, 'u', 108, 2.5)).toBe(false);
  });
  it('on the flat sheet going across once counts as once round, and 2.5 simply works', () => {
    const a = pullOnLine(SHAPES.sheet, [term(2.5, 1.5), term(1)], 'u', 0.4, 2.5, 360).average;
    expect(a.x).toBeCloseTo(1.5, 2);
    expect(pullOnLine(SHAPES.sheet, twoOne, 'u', 0.4, 3, 360).average.x).toBeCloseTo(1, 9);
  });
  it('on the disc the average is the amount as it is at that distance: amount × r^|n|', () => {
    const a = pullOnLine(SHAPES.disc, twoOne, 'u', 0.5, 3, 360).average;
    expect(a.x).toBeCloseTo(0.125, 9);
  });
  it('a stored pair works along a plain line too', () => {
    const p = pullAlong(() => ({ x: 1, y: 0 }), donut.u, 0, 8);
    expect(p.average.x).toBeCloseTo(1, 12);
  });
});

describe('taking a number out', () => {
  it('is offered only when exact, and says why not otherwise', () => {
    const avg = (k: number, terms = twoOne) => pullOnLine(donut, terms, 'u', 108, k, 360).average;
    expect(takeOutBlock(donut, twoOne, 'u', 108, 3, true, avg(3))).toBeNull();
    expect(takeOutBlock(donut, twoOne, 'u', 108, 2.5, true, avg(3))).toBe('not-whole');
    expect(takeOutBlock(donut, twoOne, 'u', 108, 3, false, avg(3))).toBe('positions');
    expect(takeOutBlock(SHAPES.sheet, twoOne, 'u', 0.4, 3, true, avg(3))).toBe('no-wrap');
    expect(takeOutBlock(SHAPES.disc, twoOne, 'u', 0.7, 3, true, avg(3))).toBe('fades');
    expect(takeOutBlock(donut, [term(3, 1, 1)], 'u', 108, 3, true, avg(3))).toBe('other-number');
    expect(takeOutBlock(donut, [...twoOne, term(2.5)], 'u', 108, 3, true, avg(3))).toBe('no-join');
    expect(takeOutBlock(donut, twoOne, 'u', 108, 2, true, avg(2))).toBe('nothing');
  });
  it('takes the terms out and puts them back', () => {
    const { left, taken } = takeOut(twoOne, 3);
    expect(left.map((t) => t.n)).toEqual([1]);
    expect(taken.map((t) => t.n)).toEqual([3]);
    let i = 0;
    const back = putBack(left, taken, () => `new${++i}`);
    expect(back.map((t) => t.n).sort()).toEqual([1, 3]);
    // added onto a term that is there again
    const twice = putBack(twoOne, [{ n: 1, m: 0, amount: { x: 1, y: 0 } }], () => 'x');
    expect(twice.find((t) => t.n === 1)!.amount.x).toBe(3);
  });
});

describe('each term pulled out alone (the table of section 21)', () => {
  const sum = (ps: { average: { x: number; y: number } }[]) => ps.reduce((s, p) => ({ x: s.x + p.average.x, y: s.y + p.average.y }), { x: 0, y: 0 });
  const check = (shape: typeof donut, terms: Term[], fixed: number, k: number, count: number) => {
    const parts = termAverages(shape, terms, 'u', fixed, k, count);
    const whole = pullOnLine(shape, terms, 'u', fixed, k, count).average;
    const s = sum(parts);
    expect(s.x).toBeCloseTo(whole.x, 10);
    expect(s.y).toBeCloseTo(whole.y, 10);
    return parts;
  };
  it('the opening mix: pattern 1 averages to (0, 0), pattern 3 to (1, 0), and they add up', () => {
    const parts = check(donut, twoOne, 108, 3, positionsFor(twoOne, 3, 'u'));
    expect(parts[0]!.average.x).toBeCloseTo(0, 10);
    expect(parts[1]!.average.x).toBeCloseTo(1, 10);
  });
  it('the square wave with 4 positions: pattern 7 lands on 3 and keeps its amount', () => {
    const square = [1, 3, 5, 7].map((n) => term(n, 1 / n));
    const parts = check(donut, square, 0, 3, 4);
    expect(parts.find((p) => p.term.n === 7)!.average.x).toBeCloseTo(1 / 7, 10);
    expect(parts.find((p) => p.term.n === 5)!.average.x).toBeCloseTo(0, 10);
    expect(parts.find((p) => p.term.n === 1)!.average.x).toBeCloseTo(0, 10);
  });
  it('a disc and 2.5 in the donut add up too', () => {
    check(SHAPES.disc, twoOne, 0.7, 3, 360);
    check(donut, [...twoOne, term(2.5)], 108, 3, 360);
  });
});

describe('positions for every position and for drawing', () => {
  it('never fewer than 360, and 12 for each time the fastest thing goes round', () => {
    expect(positionsFor(twoOne, 3, 'u')).toBe(360);
    expect(positionsFor([term(97)], 96, 'u')).toBe(97 * 12);
    expect(positionsFor([term(99)], -99, 'u')).toBe(198 * 12);
  });
  it('the average stays exact over the whole range', () => {
    const terms = [term(99), term(-99, 0.5), term(2, 0.25)];
    const count = positionsFor(terms, -99, 'u');
    const a = pullOnLine(donut, terms, 'u', 0, -99, count).average;
    expect(a.x).toBeCloseTo(0.5, 9);
    expect(a.y).toBeCloseTo(0, 9);
  });
});

describe('the turn at one position', () => {
  it('gives the turn, the whole turns in it and what is left', () => {
    expect(turnOf(3, 64)).toMatchObject({ total: 192, turns: 0, rest: 192, back: true });
    expect(turnOf(3, 300)).toMatchObject({ total: 900, turns: 2, rest: 180, back: true });
    expect(turnOf(3, 120)).toMatchObject({ total: 360, turns: 1, rest: 0 });
    expect(turnOf(-3, 64)).toMatchObject({ total: -192, turns: 0, rest: 192, back: false });
  });
});

describe('one pass for the panel', () => {
  it('gives the same as pullOnLine and termAverages', () => {
    const terms = [term(1, 2), term(3, 1), term(2.5, 0.5), { id: 'd', n: 4, m: 1, amount: cis(30) }];
    for (const k of [3, -2, 2.5]) {
      const { pulled, parts } = pullWithParts(donut, terms, 'u', 108, k, 360);
      const a = pullOnLine(donut, terms, 'u', 108, k, 360);
      const b = termAverages(donut, terms, 'u', 108, k, 360);
      expect(pulled.average.x).toBeCloseTo(a.average.x, 12);
      expect(pulled.average.y).toBeCloseTo(a.average.y, 12);
      expect(pulled.soFar[100]!.x).toBeCloseTo(a.soFar[100]!.x, 12);
      expect(pulled.turned[77]!.y).toBeCloseTo(a.turned[77]!.y, 12);
      parts.forEach((p, i) => { expect(p.average.x).toBeCloseTo(b[i]!.average.x, 12); expect(p.average.y).toBeCloseTo(b[i]!.average.y, 12); });
    }
  });
});

describe('redoing the pull cheaply when only the other coordinate changes', () => {
  it('gives the same as the direct sum on every shape, both lines, at the centre and the poles too', () => {
    const terms = [term(1, 2), term(3, 1), term(2.5, 0.5), { id: 'd', n: 4, m: 1, amount: cis(30) }, term(-2, 0.7, 2)];
    for (const shape of Object.values(SHAPES)) {
      for (const axis of ['u', 'v'] as const) {
        const held = axis === 'u' ? shape.v : shape.u;
        for (const k of [3, -2, 2.5]) {
          const R = lineRows(shape, terms, axis, k, 360);
          for (const fixed of [held.min, held.max, (held.min + held.max) / 2, held.min + (held.max - held.min) * 0.13]) {
            const a = pullFromRows(shape, R, fixed);
            const b = pullWithParts(shape, terms, axis, fixed, k, 360);
            expect(a.pulled.average.x).toBeCloseTo(b.pulled.average.x, 9);
            expect(a.pulled.average.y).toBeCloseTo(b.pulled.average.y, 9);
            for (const i of [0, 45, 200, 359]) {
              expect(a.pulled.stored[i]!.x).toBeCloseTo(b.pulled.stored[i]!.x, 9);
              expect(a.pulled.turned[i]!.y).toBeCloseTo(b.pulled.turned[i]!.y, 9);
            }
            a.parts.forEach((p, j) => { expect(p.average.x).toBeCloseTo(b.parts[j]!.average.x, 9); expect(p.average.y).toBeCloseTo(b.parts[j]!.average.y, 9); });
          }
        }
      }
    }
  });
});

describe('positions for the line on graph paper', () => {
  it('48 a round of the fastest thing after turning back, at least 360, at most 9600', () => {
    expect(sheetPositions(twoOne, 3, 'u')).toBe(360);
    expect(sheetPositions([term(97)], 3, 'u')).toBe(94 * 48);
    expect(sheetPositions([term(99)], -99, 'u')).toBe(9504);
  });
});
