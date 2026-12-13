/* The second review's findings (2026-12-12, second round), one test each: what was wrong stays fixed. */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { useStore } from './store';
import {
  SHAPES, measureWalk, setSpreadNow, countOf, cis, scale, storedPair, directionOf, wrapPosition, type Term,
} from './core';
import { turnBetween } from './core/measure';
import { isFlatField, onOneLine, oneLineStep, directionKind } from './core/contour';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReliefLegend } from './shape3d/Key';
import { GUIDES } from './learn/guides';
import { parseWhole, parseRowValue, decimalsOf } from './numbers/parse';
import { spreadKeyOf } from './store';
import { usePull, putAllBack } from './pull/state';
import { joinFailures, lengthOf, checkTerms } from './core';
import { setUpStep, stepKey, putDot } from './learn/apply';
import { sumRings, sumPatterns, makeRingScratch, makeScratch, bandNormals, meshSize, lighterMesh } from './shape3d/grid';
import { presetById, presetTerms } from './core';

const st = () => useStore.getState();
const term = (n: number, amount = { x: 1, y: 0 }, id = `t${n}`): Term => ({ id, n, m: 0, amount });

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

describe('finding 1: no whole turn is lost near the pin', () => {
  const sheet = SHAPES.sheet, pin = { u: 0.3, v: 0.6 }, dot = { u: 0.436, v: 0.6 };
  for (const spread of ['fan', 'swirl'] as const) {
    it(`${spread}, 10 alone, a small circle just round the pin: the count is 10 (or none, never another)`, () => {
      setSpreadNow(spread, pin);
      const w = measureWalk(sheet, [term(10)], 'loop', dot, dot, 'circle', 0.3).walk;
      expect(w.throughPit).toBe(false);
      if (!w.noJoin) expect(countOf(w.total)).toBe(10);
      expect(w.noJoin).toBe(false);
    });
  }
});

describe('finding 2: past the 0° line the walk reads the pairs stored there', () => {
  it('2 × pattern 0 + 0.5 + 1.5 at 180°, on the donut from 330° to 30°: the turn is the wrapped one', () => {
    setSpreadNow('stripes', { u: 0, v: 0 });
    const donut = SHAPES.donut;
    const terms = [term(0, { x: 2, y: 0 }, 'a'), term(0.5, { x: 1, y: 0 }, 'b'), term(1.5, cis(180), 'c')];
    const a = { u: 330, v: 108 }, b = { u: 30, v: 108 };
    const m = measureWalk(donut, terms, 'between', a, b, 'u', 0.3);
    expect(m.walk.noJoin).toBe(false);
    const dA = directionOf(storedPair(donut, terms, a.u, a.v))!, dB = directionOf(storedPair(donut, terms, b.u, b.v))!;
    expect(m.walk.total).toBeCloseTo(turnBetween(dA, dB), 3);
    expect(m.walk.total).toBeCloseTo(3.213, 2);
  });
});

describe('finding 4: every jump of the pairs is found', () => {
  it('from the pin itself on Fan and Swirl: the pairs jump at the start', () => {
    const sheet = SHAPES.sheet, pin = { u: 0.3, v: 0.6 };
    for (const spread of ['fan', 'swirl'] as const) {
      setSpreadNow(spread, pin);
      expect(measureWalk(sheet, [term(1)], 'between', pin, { u: 0.4, v: 0.7 }, 'u', 0.3).walk.noJoin).toBe(true);
    }
  });
  it('twice round the Möbius strip, where the nearer naming changes: Diamonds and Cross', () => {
    const M = SHAPES.mobius, pin = { u: 64, v: 0.3 }, dot = { u: 64, v: 0.1 };
    for (const spread of ['diamonds', 'cross'] as const) {
      setSpreadNow(spread, pin);
      expect(measureWalk(M, [term(1)], 'loop', dot, dot, 'u', 0.3).walk.noJoin).toBe(true);
    }
  });
  it('a tiny amount: 0.5 alone after Rate of change 15 times, round the pin', () => {
    const sheet = SHAPES.sheet, pin = { u: 0.3, v: 0.6 };
    const tiny = [term(0.5, scale(cis(0), 0.5 ** 15))];
    for (const spread of ['fan', 'swirl'] as const) {
      setSpreadNow(spread, pin);
      expect(measureWalk(sheet, tiny, 'loop', pin, pin, 'circle', 0.3).walk.noJoin).toBe(true);
    }
  });
  it('whole numbers across dir = 0° away from the pin still count', () => {
    const sheet = SHAPES.sheet, pin = { u: 0.3, v: 0.6 };
    setSpreadNow('fan', pin);
    const w = measureWalk(sheet, [term(3)], 'loop', pin, pin, 'circle', 0.3).walk;
    expect(w.noJoin).toBe(false);
    expect(countOf(w.total)).toBe(3);
  });
});

describe('finding 5: the marker is drawn at the exact place on the path', () => {
  it('disc circle round the centre, t = 719.5 ÷ 720: the route point is next to 0°, not across the disc', () => {
    setSpreadNow('stripes', { u: 0, v: 0 });
    const disc = SHAPES.disc, c = { u: 0, v: 0 };
    const m = measureWalk(disc, [term(1)], 'loop', c, c, 'circle', 0.3);
    const p = m.route.routeAt(719.5 / 720), q = m.route.pointAt(719.5 / 720);
    const sp = storedPair(disc, [term(1)], wrapPosition(disc, p).u, wrapPosition(disc, p).v);
    expect(sp.x).toBeGreaterThan(0);
    expect(wrapPosition(disc, p).u).toBeCloseTo(q.u, 9);
  });
  it('a loop round the donut reads its end as stored: t = 1 is the start', () => {
    const donut = SHAPES.donut, p = { u: 64, v: 108 };
    const m = measureWalk(donut, [term(2.5)], 'loop', p, p, 'u', 0.3);
    expect(m.route.pointAt(1).u).toBe(0);
    expect(m.route.routeAt(1).u).toBe(360);
  });
});

describe('finding 9: a new list keeps the path the marker walks', () => {
  it('Shift running: the same path object, a new walk', () => {
    const donut = SHAPES.donut, p = { u: 64, v: 108 }, q = { u: 120, v: 108 };
    const a = measureWalk(donut, [term(1)], 'between', p, q, 'u', 0.3);
    const b = measureWalk(donut, [term(1, cis(30))], 'between', p, q, 'u', 0.3);
    expect(b).not.toBe(a);
    expect(b.route).toBe(a.route);
    expect(b.route.points).toBe(a.route.points);
  });
});

describe('finding 10: a loop round another place where the offsets meet does not name the pin', () => {
  it('Donut, Fan, 1 alone, a small circle round the far side (244°, 108°)', () => {
    const donut = SHAPES.donut, pin = { u: 64, v: 108 }, dot = { u: 244, v: 108 };
    setSpreadNow('fan', pin);
    const w = measureWalk(donut, [term(1)], 'loop', dot, dot, 'circle', 0.3).walk;
    expect(w.jumpInside).toBe(true);
    expect(w.pinInside).toBe(false);
    const near = measureWalk(donut, [term(1)], 'loop', pin, pin, 'circle', 0.3).walk;
    expect(near.jumpInside).toBe(true);
  });
  it('a small circle round the pin on the sheet names it', () => {
    const sheet = SHAPES.sheet, pin = { u: 0.3, v: 0.6 }, dot = { u: 0.35, v: 0.6 };
    setSpreadNow('fan', pin);
    const w = measureWalk(sheet, [term(1)], 'loop', dot, dot, 'circle', 0.3).walk;
    expect(w.jumpInside).toBe(true);
    expect(w.pinInside).toBe(true);
  });
});

describe('findings 7 and 18: numbers are read in one pass, and a row keeps what it shows', () => {
  it('60 000 zeros after the point, then 1: refused at once', () => {
    const t0 = performance.now();
    expect(parseWhole(`.${'0'.repeat(60000)}1`, false, true).ok).toBe(false);
    expect(parseWhole(`${'1'.repeat(30000)}x`, false, true).ok).toBe(false);
    expect(parseRowValue(`${'1'.repeat(30000)}x`, { min: 0, max: 3, decimals: 2 }).ok).toBe(false);
    expect(performance.now() - t0).toBeLessThan(50);
  });
  it('the grammar still takes every way of writing a number, and refuses the rest', () => {
    for (const s of ['97', '-7', '+5', '2.', '.5', '2.50', '0']) expect(parseWhole(s, false, true).ok, s).toBe(true);
    for (const s of ['.', '-', '1.2.3', '1e3', '']) expect(parseWhole(s, false, true).ok, s).toBe(false);
    expect(decimalsOf('1.500')).toBe(1);
    expect(decimalsOf('.000000005')).toBe(9);
    expect(decimalsOf('12')).toBe(0);
  });
  it('a row\'s amount of .000000005 is refused; 1.50 and 2.0 are kept to the hundredth', () => {
    expect(parseRowValue('.000000005', { min: 0, max: 3, decimals: 2 }).ok).toBe(false);
    expect(parseRowValue('1.50', { min: 0, max: 3, decimals: 2 })).toEqual({ ok: true, n: 1.5 });
    expect(parseRowValue('0.1', { min: 0, max: 3, decimals: 2 })).toEqual({ ok: true, n: 0.1 });
    expect(parseRowValue('360', { min: 0, max: 360, decimals: 1, deg: true })).toEqual({ ok: true, n: 0 });
    expect(parseRowValue('12.34', { min: 0, max: 360, decimals: 1, deg: true }).ok).toBe(false);
  });
});

describe('finding 8: the seam check depends on the pin on Fan, so the pin is in the key the figures keep it by', () => {
  it('2.5 alone on the disc, Swirl: the answer changes with the pin, and so does the spread key', () => {
    const disc = SHAPES.disc, terms = [term(2.5)];
    setSpreadNow('swirl', { u: 0, v: 0 });
    const a = joinFailures(disc, terms).u;
    setSpreadNow('swirl', { u: 64, v: 0.7 });
    const b = joinFailures(disc, terms).u;
    expect(a).not.toBe(b);
    expect(spreadKeyOf({ spread: 'swirl', pin: { u: 0, v: 0 } })).not.toBe(spreadKeyOf({ spread: 'swirl', pin: { u: 64, v: 0.7 } }));
  });
});

describe('findings 11 and 26: one check for operations and the shelf', () => {
  beforeEach(() => st().startOver());
  it('10 alone, Rate six times, Shift 30°: amount exactly 1 000 000, the shift is taken', () => {
    st().setShape('donut');
    st().setTerms([term(10)]);
    for (let k = 0; k < 6; k++) expect(st().applyOp('rate')).toBeNull();
    expect(lengthOf(st().terms[0]!.amount)).toBeCloseTo(1e6, 3);
    expect(st().applyOp('shift')).toBeNull();
    expect(lengthOf(st().terms[0]!.amount)).toBeLessThanOrEqual(1e6);
  });
  it('the shelf put back past the limit is refused and kept', () => {
    st().setShape('donut');
    usePull.setState({ shelf: [{ n: 99, m: 0, amount: { x: 99 ** 3, y: 0 } }] });
    st().setTerms([term(99, { x: 99 ** 3, y: 0 })]);
    expect(putAllBack()).toMatch(/too large/);
    expect(usePull.getState().shelf.length).toBe(1);
    expect(lengthOf(st().terms[0]!.amount)).toBeCloseTo(99 ** 3, 6);
    usePull.setState({ shelf: [] });
  });
  it('99 alone, all numbers + 1: refused, so every number in the shape is one the Pull panel can pick', () => {
    st().setShape('donut');
    st().setTerms([term(99)]);
    expect(st().applyOp('times1')).toMatch(/99/);
    expect(st().terms[0]!.n).toBe(99);
    expect(checkTerms([term(100)]).ok).toBe(false);
  });
});

describe('finding 25: a press on a number already at its largest changes nothing, Undo included', () => {
  beforeEach(() => st().startOver());
  it('1 at amount 2, press 1 (3), press 1 again, Undo: back to 2', () => {
    st().setTerms([term(1, { x: 2, y: 0 }, 'a')]);
    st().addTerm(1);
    expect(lengthOf(st().terms[0]!.amount)).toBeCloseTo(3, 12);
    const terms = st().terms;
    st().addTerm(1);
    expect(st().terms).toBe(terms);
    expect(st().lastAdded!.delta).toBe(0);
    st().undoOp();
    expect(lengthOf(st().terms[0]!.amount)).toBeCloseTo(2, 12);
  });
});

describe('finding 21: one scan says how many ways the pairs point', () => {
  it('agrees with the two checks it replaces', () => {
    const cases: [number[], number[]][] = [
      [[0, 0, 0], [0, 0, 0]], [[1, 2, 0], [0, 0, 0]], [[1, -2, 0], [0, 0, 0]], [[1, 0, -1], [0, 1, 0]],
      [[1, 2, 3], [1, 2, 3]], [[1, -2, 3], [1, -2, 3]], [[1e-12, 0], [0, 1e-12]],
    ];
    for (const [x, y] of cases) {
      const want = onOneLine(x, y, x.length) ? oneLineStep(x, y, x.length) : null;
      expect(directionKind(x, y, x.length)).toBe(want);
    }
  });
});

describe('finding 28: no heavier line is promised where there are no level lines', () => {
  it('Length contours on a flat field: one line, and no "heavier line"', () => {
    const html = renderToStaticMarkup(createElement(ReliefLegend, { relief: 'none', contours: 'length', step: 0 }));
    expect(html).toMatch(/the same at every position/);
    expect(html).not.toMatch(/heavier line/);
    expect(renderToStaticMarkup(createElement(ReliefLegend, { relief: 'none', contours: 'length', step: 0.25 }))).toMatch(/heavier line/);
  });
});

describe('finding 22: reduced detail reduces where the rule leaves room', () => {
  const LIGHT = 480 * 480;
  it('Sheet, Rings, 61: 960 × 960 comes down to about 500 × 500, never below 8 steps a wave', () => {
    const z = meshSize('sheet', [term(61)], 'rings');
    expect([z.NU, z.NV]).toEqual([960, 960]);
    const l = lighterMesh('sheet', z, LIGHT);
    expect(l.NU).toBeLessThan(960);
    expect(l.NU).toBeGreaterThanOrEqual(8 * z.cyclesU);
    expect(l.NV).toBeGreaterThanOrEqual(8 * z.cyclesV);
    expect(l.NU % 12).toBe(0);
  });
  it('Prime rings: 960 × 960 comes down to the least size the rule allows', () => {
    const p = presetById('r-zeros')!, terms = presetTerms(p);
    const z = meshSize('sheet', terms, 'rings');
    const l = lighterMesh('sheet', z, LIGHT);
    expect(l.NU * l.NV).toBeLessThan(z.NU * z.NV);
    expect(l.NU).toBeGreaterThanOrEqual(8 * z.cyclesU);
    expect(l.NV).toBeGreaterThanOrEqual(8 * z.cyclesV);
  });
  it('a mesh already at its least size stays as it is', () => {
    const z = { NU: 240, NV: 96, cyclesU: 30, cyclesV: 12, shortU: false, shortV: false };
    expect(lighterMesh('donut', z, 100)).toEqual(z);
  });
});

describe('finding 6: a guide never moves the pin with the white dot', () => {
  beforeEach(() => st().startOver());
  it('One whole number, switched to Rings: the dot reaches the target, the pin stays; the switch is a change by hand', () => {
    const g = GUIDES.find((x) => x.id === 'one-number')!;
    setUpStep(g.steps[0]!);
    const before = stepKey(g.steps[0]!);
    st().setSpread('rings');
    const pin = st().pin;
    expect(stepKey(g.steps[0]!).some((v, i) => v !== before[i])).toBe(true);
    putDot(g.steps[0]!.reach!);
    expect(st().pin).toEqual(pin);
    expect(st().probe.u).toBeCloseTo(120, 9);
  });
});

describe('findings 3 and 13: the spread table samples a fixed lattice, and says how far off it can be', () => {
  const us = Float64Array.from({ length: 41 }, (_, i) => i / 40), vs = Float64Array.from({ length: 31 }, (_, j) => j / 30);
  const n = us.length * vs.length;
  const cross = [term(3, { x: 1, y: 0 }, 'a'), term(0, cis(180), 'b')];
  it('Cross, 3 at 0° and 0 at 180°: (0, 0) exactly on both lines through the pin, whatever came before', () => {
    const sx = new Float32Array(n), sy = new Float32Array(n), scratch = makeRingScratch();
    const A = { u: 0.3, v: 0.6 }, B = { u: 0.5, v: 0.5 };
    sumRings('sheet', cross, us, vs, A, sx, sy, scratch, 'cross');
    const zeroOnAxes = (pin: { u: number; v: number }) => {
      const I = Math.round(pin.u * 40), J = Math.round(pin.v * 30);
      for (let i = 0; i < us.length; i++) expect(Math.hypot(sx[J * 41 + i]!, sy[J * 41 + i]!)).toBeLessThan(1e-9);
      for (let j = 0; j < vs.length; j++) expect(Math.hypot(sx[j * 41 + I]!, sy[j * 41 + I]!)).toBeLessThan(1e-9);
    };
    zeroOnAxes(A);
    // the pin moves; the table is kept: the same numbers as a table made afresh
    sumRings('sheet', cross, us, vs, B, sx, sy, scratch, 'cross');
    const fx = new Float32Array(n), fy = new Float32Array(n);
    sumRings('sheet', cross, us, vs, B, fx, fy, makeRingScratch(), 'cross');
    expect(Array.from(sx)).toEqual(Array.from(fx));
    expect(Array.from(sy)).toEqual(Array.from(fy));
    zeroOnAxes(B);
  });
  it('Rings, 3 alone: the length, 1 everywhere, is flat within the table\'s err', () => {
    const big = Float64Array.from({ length: 241 }, (_, i) => i / 240);
    const N = big.length * big.length, sx = new Float32Array(N), sy = new Float32Array(N), scratch = makeRingScratch();
    sumRings('sheet', [term(3)], big, big, { u: 0.3, v: 0.6 }, sx, sy, scratch, 'rings');
    let min = Infinity, max = -Infinity;
    for (let k = 0; k < N; k++) { const l = Math.hypot(sx[k]!, sy[k]!); min = Math.min(min, l); max = Math.max(max, l); }
    expect(isFlatField(min, max)).toBe(false);
    expect(isFlatField(min, max, scratch.table.err)).toBe(true);
    expect(scratch.table.err).toBeLessThan(1e-4);
  });
});

describe('finding 14: across a band seam that does not join, the normals are one-sided', () => {
  it('moving the other face beyond the open seam leaves the end column\'s normal alone', () => {
    const NU = 24, NV = 6, W = NU + 1, count = W * (NV + 1), shape = SHAPES.mobius;
    const P = new Float32Array(count * 6);
    for (let f = 0; f < 2; f++) for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const p = shape.point((360 * i) / NU, j / NV);
      P.set([p[0], p[1], p[2] + (f ? -0.05 : 0.05) * (i / NU)], (f * count + j * W + i) * 3);
    }
    const A = new Float32Array(count * 6), B = new Float32Array(count * 6);
    bandNormals(P, A, NU, NV, shape.outward, false);
    const Q = P.slice();
    // the other face's second column and its last but one, which a joined seam reads across the line
    for (let j = 0; j <= NV; j++) for (const i of [1, NU - 1]) { const q = (count + j * W + i) * 3 + 2; Q[q] = Q[q]! + 0.3; }
    bandNormals(Q, B, NU, NV, shape.outward, false);
    for (let j = 0; j <= NV; j++) for (const i of [0, NU]) {
      const k = (j * W + i) * 3;
      expect([A[k], A[k + 1], A[k + 2]]).toEqual([B[k], B[k + 1], B[k + 2]]);
    }
  });
});

describe('finding 12: a large amount times a small factor near the disc centre is kept', () => {
  it('Disc, 10 alone at amount −1 000 000, radius 11/72: x ≈ −0.0069, not 0', () => {
    const us = Float64Array.from({ length: 73 }, (_, i) => i * 5), vs = Float64Array.from({ length: 73 }, (_, j) => j / 72);
    const N = us.length * vs.length, sx = new Float32Array(N), sy = new Float32Array(N);
    sumPatterns('disc', [term(10, { x: -1e6, y: 0 })], us, vs, sx, sy, makeScratch());
    const k = 11 * 73;
    expect(sx[k]).toBeCloseTo(-1e6 * (11 / 72) ** 10, 6);
    expect(directionOf({ x: sx[k]!, y: sy[k]! })).toBeCloseTo(180, 6);
  });
});
