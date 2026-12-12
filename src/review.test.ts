/* The second review's findings (2026-12-12), one test each: what was wrong stays fixed. */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { useStore } from './store';
import {
  SHAPES, measureWalk, setSpreadNow, spreadOffsets, fmtNum, contourLevels, contourStep, lengthOf, directionOf,
  cis, scale, combine, dividePattern1, runList, joinFailures, type Term,
} from './core';
import { niceTop } from './core/analyse';
import { parseWhole } from './numbers/parse';
import { waveForm, WAVE_POINTS_PER_PX } from './core/wave';
import { amountPlusOne } from './core/row';
import { sumRings, makeRingScratch } from './shape3d/grid';
import { oneLineStep, DIR_NO_WAY, DIR_ONE_WAY } from './core/contour';
import { joinKey } from './core/sum';

const st = () => useStore.getState();
const term = (n: number, amount = { x: 1, y: 0 }, id = `t${n}`): Term => ({ id, n, m: 0, amount });

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

describe('finding 1: a tiny decimal is refused, and a lane never draws more than its width allows', () => {
  it('more than 2 decimals is refused on the sheet; trailing zeros do not count', () => {
    expect(parseWhole('.000000005', false, true).ok).toBe(false);
    expect(parseWhole('0.105', false, true).ok).toBe(false);
    expect(parseWhole('1.500', false, true)).toEqual({ ok: true, n: 1.5 });
    expect(parseWhole('-0.07', false, true)).toEqual({ ok: true, n: -0.07 });
  });
  it('a very slow wave has a bounded number of points', () => {
    const W = 200;
    for (const n of [0.01, 0.001, 1e-6]) {
      const f = waveForm(n, W);
      const points = (f.d.match(/[ML]/g) ?? []).length;
      expect(points).toBeLessThanOrEqual(WAVE_POINTS_PER_PX * W + 66);
    }
  });
});

describe('finding 2: an operation that would make an amount too large is refused', () => {
  beforeEach(() => st().startOver());
  it('Rate of change on 99 alone stops below 1 000 000, and says why', () => {
    st().setTerms([term(99)]);
    const why: (string | null)[] = [];
    for (let k = 0; k < 20; k++) why.push(st().applyOp('rate'));
    const len = lengthOf(st().terms[0]!.amount);
    expect(Number.isFinite(len)).toBe(true);
    expect(len).toBeLessThanOrEqual(1e6);
    expect(len).toBeCloseTo(99 ** 3, 3);
    expect(why.slice(0, 2)).toEqual([null, null]);
    expect(why[3]).toMatch(/too large/);
  });
  it('the level and tick makers stay finite and few', () => {
    expect(contourLevels(0, Infinity)).toEqual([]);
    expect(contourLevels(0, 1e300, 1).length).toBeLessThanOrEqual(200);
    expect(Number.isFinite(contourStep(0, Infinity))).toBe(true);
    expect(niceTop(Infinity)).toBe(1);
  });
});

describe('finding 3: Go once round on the Möbius strip', () => {
  beforeEach(() => st().startOver());
  it('a position already in range is kept as the very object given', () => {
    st().setShape('mobius');
    const p = { u: 100, v: 0.3 };
    st().setProbe(p, 'animation');
    expect(st().probe).toBe(p);
    // (past 360° it is still wrapped to the other side of the middle line)
    st().setProbe({ u: 370, v: 0.3 }, 'animation');
    expect(st().probe.u).toBeCloseTo(10, 9);
    expect(st().probe.v).toBeCloseTo(0.7, 9);
  });
});

describe('finding 4: the walk is worked out again when the spread or the pin changes', () => {
  it('Stripes then Rings on the donut, round the hole', () => {
    const shape = SHAPES.donut, terms = [term(1)], probe = { ...shape.start }, probe2 = { u: 94, v: 108 };
    setSpreadNow('stripes', probe);
    const a = measureWalk(shape, terms, 'loop', probe, probe2, 'u', 0.3);
    expect(Math.round(a.walk.total)).toBe(360);
    setSpreadNow('rings', probe);
    const b = measureWalk(shape, terms, 'loop', probe, probe2, 'u', 0.3);
    expect(b).not.toBe(a);
    expect(Math.round(b.walk.total)).toBe(0);
    setSpreadNow('rings', { u: 10, v: 108 });
    expect(measureWalk(shape, terms, 'loop', probe, probe2, 'u', 0.3)).not.toBe(b);
  });
});

describe('findings 5 and 6: Fan round the pin, and across its jump', () => {
  const sheet = SHAPES.sheet, pin = { ...SHAPES.sheet.start };
  it('1 alone, a small circle round the pin: the turn is counted, but the pin is inside (no pit claimed)', () => {
    setSpreadNow('fan', pin);
    const m = measureWalk(sheet, [term(1)], 'loop', pin, pin, 'circle', 0.3);
    expect(m.walk.noJoin).toBe(false);
    expect(m.walk.throughPit).toBe(false);
    expect(Math.round(m.walk.total / 360)).toBe(1);
    expect(m.walk.jumpInside).toBe(true);
  });
  it('2.5 alone round the pin: the pairs jump where dir passes 0°, so no count', () => {
    setSpreadNow('fan', pin);
    const m = measureWalk(sheet, [term(2.5)], 'loop', pin, pin, 'circle', 0.3);
    expect(m.walk.noJoin).toBe(true);
  });
  it('a circle away from the pin goes round nothing: no jump inside', () => {
    setSpreadNow('fan', pin);
    const away = { u: 0.8, v: 0.6 };
    const m = measureWalk(sheet, [term(2)], 'loop', away, away, 'circle', 0.2);
    expect(m.walk.jumpInside).toBe(false);
    expect(m.walk.noJoin).toBe(false);
  });
  it('Swirl with 2.5 across the jump: no count either', () => {
    setSpreadNow('swirl', pin);
    const m = measureWalk(sheet, [term(2.5)], 'loop', pin, pin, 'circle', 0.3);
    expect(m.walk.noJoin).toBe(true);
  });
});

describe('finding 11: a press on a number that is in adds 1 to its length and keeps its phase', () => {
  beforeEach(() => st().startOver());
  it('amount 1 at 180° becomes amount 2 at 180°; 3 at 90° stays', () => {
    st().setTerms([term(1, cis(180), 'a'), term(2, scale(cis(90), 3), 'b')]);
    st().addTerm(1);
    const a = st().terms.find((t) => t.id === 'a')!.amount;
    expect(lengthOf(a)).toBeCloseTo(2, 12);
    expect(directionOf(a)).toBeCloseTo(180, 9);
    st().addTerm(2);
    const b = st().terms.find((t) => t.id === 'b')!.amount;
    expect(lengthOf(b)).toBeCloseTo(3, 12);
    expect(directionOf(b)).toBeCloseTo(90, 9);
    expect(lengthOf(amountPlusOne(scale(cis(45), 2.5)))).toBeCloseTo(3, 12);
  });
});

describe('finding 15: numbers are kept to the hundredth, so equal numbers are one row', () => {
  beforeEach(() => st().startOver());
  it('1.1, all numbers − 1, then add 0.1: one row at amount 2', () => {
    st().setShape('sheet');
    st().setTerms([term(1.1)]);
    st().applyOp('divide1');
    expect(st().terms[0]!.n).toBe(0.1);
    st().addTerm(0.1);
    expect(st().terms.length).toBe(1);
    expect(lengthOf(st().terms[0]!.amount)).toBeCloseTo(2, 12);
  });
  it('combine merges numbers equal to the hundredth', () => {
    expect(combine([term(0.1), { ...term(1.1 - 1), id: 'x' }]).length).toBe(1);
    expect(dividePattern1([term(1.1)])[0]!.n).toBe(0.1);
  });
});

describe('finding 16: the place opposite the pin on the sphere has the one direction by rule', () => {
  it('pin (232°, 60°), place (52°, 120°): offsets (0, 180)', () => {
    const o = spreadOffsets(SHAPES.sphere, 52, 120, { u: 232, v: 60 });
    expect(o.a).toBeCloseTo(0, 9);
    expect(o.b).toBeCloseTo(180, 9);
  });
});

describe('finding 23: the spread is worked out once for a shape, grid, spread and pin', () => {
  it('a change of the list alone keeps it; the result is the same as worked out afresh; a moved pin makes it again', () => {
    const us = Float64Array.from({ length: 41 }, (_, i) => i / 40), vs = Float64Array.from({ length: 31 }, (_, j) => j / 30);
    const n = us.length * vs.length, pin = { u: 0.3, v: 0.6 };
    const sx = new Float32Array(n), sy = new Float32Array(n), fx = new Float32Array(n), fy = new Float32Array(n);
    const scratch = makeRingScratch();
    sumRings('sheet', [term(3)], us, vs, pin, sx, sy, scratch, 'swirl');
    const first = scratch.field;
    expect(first).not.toBeNull();
    const terms = [term(2, cis(40)), term(5)];
    sumRings('sheet', terms, us, vs, pin, sx, sy, scratch, 'swirl');
    expect(scratch.field).toBe(first);
    sumRings('sheet', terms, us, vs, pin, fx, fy, makeRingScratch(), 'swirl');
    expect(Array.from(sx)).toEqual(Array.from(fx));
    expect(Array.from(sy)).toEqual(Array.from(fy));
    sumRings('sheet', terms, us, vs, { u: 0.5, v: 0.6 }, sx, sy, scratch, 'swirl');
    expect(scratch.field).not.toBe(first);
    sumRings('sheet', terms, us, vs, { u: 0.5, v: 0.6 }, sx, sy, scratch, 'fan');
    expect(scratch.field!.spread).toBe('fan');
  });
});

describe('finding 13: the seam check follows the phases of numbers that do not join up', () => {
  it('0.5 at 0° and 1.5 at 180° join round the donut until a run turns them apart', () => {
    const donut = SHAPES.donut;
    const a = [term(0.5, { x: 1, y: 0 }, 'a'), term(1.5, cis(180), 'b')];
    const b = runList(a, 'shift', 30);
    expect(joinFailures(donut, a).u).toBe(false);
    expect(joinFailures(donut, b).u).toBe(true);
    // (the key the figures keep their answer by differs, so the answer is worked out again)
    expect(joinKey(donut, a, true)).not.toEqual(joinKey(donut, b, true));
    // whole numbers only: one key for the whole run
    const w = [term(1), term(3)];
    expect(joinKey(donut, w, true)).toEqual(joinKey(donut, runList(w, 'shift', 30), true));
  });
});

describe('finding 30: no direction lines, said three ways', () => {
  it('all (0, 0); one direction; two opposite directions', () => {
    expect(oneLineStep([0, 0, 0], [0, 0, 0], 3)).toBe(DIR_NO_WAY);
    expect(oneLineStep([1, 2, 0], [0, 0, 0], 3)).toBe(DIR_ONE_WAY);
    expect(oneLineStep([1, -2, 0], [0, 0, 0], 3)).toBe(0);
  });
});

describe('finding 21: a large number keeps its exponent', () => {
  it('2.81474976710656e+30', () => {
    expect(fmtNum(2.81474976710656e30)).toBe('2.81e+30');
    expect(fmtNum(-1.5e22)).toBe('−1.5e+22');
    expect(fmtNum(123.456)).toBe('123.46');
  });
});
