import { describe, expect, it } from 'vitest';
import {
  SHAPES, walkTurn, loopRound, smallCircle, pathBetweenOn, shortMove, wrapCoord, measurePoint,
  presetById, presetTerms, type Term,
} from './index';

const term = (n: number, ax = 1, m = 0): Term => ({ id: `k${n}_${m}_${ax}`, n, m, amount: { x: ax, y: 0 } });

describe('loop counts that cannot be trusted are caught (review items 9 and 10)', () => {
  it('the spike preset has pits on the loop round the hole: no count', () => {
    const terms = presetTerms(presetById('spike')!);
    const w = walkTurn(SHAPES.donut, terms, loopRound(SHAPES.donut, { u: 0, v: 50 }, 'u'));
    expect(w.throughPit).toBe(true);
  });
  it('a pit between two samples is still found', () => {
    // pattern 0 + pattern 1 on the donut is (0, 0) at A = 180°; walk with samples that skip 180° exactly
    const path = [];
    for (let i = 0; i <= 100; i++) path.push({ u: 0.37 + i * 3.597, v: 10 });
    const w = walkTurn(SHAPES.donut, [term(0), term(1)], path);
    expect(w.throughPit).toBe(true);
  });
  it('2 × pattern 1 + 1 × pattern 2.5 does not join up round the hole', () => {
    const w = walkTurn(SHAPES.donut, [term(1, 2), term(2.5)], loopRound(SHAPES.donut, { u: 0, v: 0 }, 'u'));
    expect(w.noJoin).toBe(true);
  });
  it('whole numbers join up, so the count stands', () => {
    const w = walkTurn(SHAPES.donut, [term(1, 2), term(3)], loopRound(SHAPES.donut, { u: 0, v: 108 }, 'u'));
    expect(w.noJoin).toBe(false);
    expect(w.throughPit).toBe(false);
  });
  it('a small circle across the 0° line with 2.5 in the mix does not join up', () => {
    const w = walkTurn(SHAPES.donut, [term(2.5)], smallCircle(SHAPES.donut, { u: 0, v: 90 }, 0.3));
    expect(w.noJoin).toBe(true);
  });
});

describe('the path measured is the path drawn (review item 11)', () => {
  it('a small circle round A = 0° runs below 0°, continuously', () => {
    const c = smallCircle(SHAPES.donut, { u: 0, v: 90 }, 0.3);
    const lowest = Math.min(...c.map((p) => p.u));
    expect(lowest).toBeLessThan(-10);
    expect(wrapCoord(SHAPES.donut.u, lowest)).toBeGreaterThan(340);
  });
  it('between two positions takes the short way round: 350° to 10° is +20°', () => {
    expect(shortMove(SHAPES.donut.u, 350, 10)).toBe(20);
    expect(shortMove(SHAPES.donut.u, 10, 350)).toBe(-20);
    expect(shortMove(SHAPES.tube.v, 0.9, 0.1)).toBeCloseTo(-0.8);
    const p = pathBetweenOn(SHAPES.donut, { u: 350, v: 0 }, { u: 10, v: 0 }, 4);
    expect(p.map((q) => q.u)).toEqual([350, 355, 360, 365, 370]);
    const mid = measurePoint(SHAPES.donut, 'between', { u: 350, v: 0 }, { u: 10, v: 0 }, 'u', 0.3, 0.75);
    expect(mid.u).toBeCloseTo(5);
  });
});

import { readBetween } from './measure';

describe('between two positions reads like a protractor (SPEC 19)', () => {
  it('one pattern: a steady turn, and the rate is its whole number', () => {
    const t = [term(3)];
    const a = { u: 64, v: 108 }, b = { u: 94, v: 108 };
    const r = readBetween(SHAPES.donut, t, a, b, walkTurn(SHAPES.donut, t, pathBetweenOn(SHAPES.donut, a, b)));
    expect(r.du).toBe(30);
    expect(r.turned).toBeCloseTo(90, 6);
    expect(r.angle).toBeCloseTo(90, 6);
    expect(r.steady).toBe(true);
    expect(r.rate).toBeCloseTo(3, 6);
  });
  it('the opening mix: not steady, so no rate, with the furthest it went each way', () => {
    const t = [term(1, 2), term(3)];
    const a = { u: 0, v: 108 }, b = { u: 180, v: 108 };
    const r = readBetween(SHAPES.donut, t, a, b, walkTurn(SHAPES.donut, t, pathBetweenOn(SHAPES.donut, a, b)));
    expect(r.steady).toBe(false);
    expect(r.rate).toBeNull();
    expect(r.maxUp).toBeGreaterThanOrEqual(r.turned);
    expect(r.maxDown).toBeLessThanOrEqual(0);
  });
  it('the short way across 0° is said', () => {
    const t = [term(1)];
    const a = { u: 350, v: 0 }, b = { u: 10, v: 0 };
    const r = readBetween(SHAPES.donut, t, a, b, walkTurn(SHAPES.donut, t, pathBetweenOn(SHAPES.donut, a, b)));
    expect(r.du).toBe(20);
    expect(r.acrossU).toBe(true);
    expect(r.angle).toBeCloseTo(20, 6);
  });
});

import { measurePath, circlePoint } from './measure';

describe('one path for every part of the page (perf review item 3)', () => {
  it('between 350° and 10° goes the short way, and pointAt agrees with the points', () => {
    const p = measurePath(SHAPES.donut, 'between', { u: 350, v: 0 }, { u: 10, v: 0 }, 'u', 0.3);
    expect(p.closed).toBe(false);
    expect(p.points[p.points.length - 1]!.u).toBeCloseTo(370);
    expect(p.pointAt(0.5).u).toBeCloseTo(0);
    expect(p.pointAt(1).u).toBeCloseTo(10);
  });
  it('both donut coordinates at once, and the tube’s distance at a quarter, half and three quarters', () => {
    const p = measurePath(SHAPES.donut, 'between', { u: 350, v: 340 }, { u: 10, v: 20 }, 'u', 0.3);
    expect(p.pointAt(0.5)).toEqual({ u: 0, v: 0 });
    const t = measurePath(SHAPES.tube, 'between', { u: 0, v: 0.2 }, { u: 0, v: 0.6 }, 'u', 0.3);
    expect([0.25, 0.5, 0.75].map((f) => t.pointAt(f).v)).toEqual([0.3, 0.4, 0.5].map((x) => expect.closeTo(x, 9)));
  });
});

describe('walkTurn is cheap and does not find false pits (perf review item 7)', () => {
  it('a constant field is not searched', () => {
    let calls = 0;
    const shape = { ...SHAPES.donut, pattern: (n: number, m: number, u: number, v: number) => { calls++; return SHAPES.donut.pattern(n, m, u, v); } };
    walkTurn(shape, [term(0)], loopRound(shape, { u: 0, v: 40 }, 'u'));
    expect(calls).toBeLessThan(3000);
  });
  it('no false pit on a disc circle that crosses 0° (0.5 × pattern 0 + pattern 1, centre (0°, 0.75), size 0.3)', () => {
    const path = smallCircle(SHAPES.disc, { u: 0, v: 0.75 }, 0.3);
    const w = walkTurn(SHAPES.disc, [term(0, 0.5), term(1)], path);
    expect(w.throughPit).toBe(false);
    void circlePoint;
  });
  it('still finds a true zero between samples', () => {
    const path = [];
    for (let i = 0; i <= 100; i++) path.push({ u: 0.37 + i * 3.597, v: 10 });
    expect(walkTurn(SHAPES.donut, [term(0), term(1)], path).throughPit).toBe(true);
  });
});
