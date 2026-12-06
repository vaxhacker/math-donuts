/* The Möbius strip (SPEC.md section 26.3), stage A: the join, the rule, "does it join up?", the moves
   across the join, the parts that read along the line. (The closed loop twice round, and its count, are
   stage B.) */

import { describe, expect, it, beforeEach } from 'vitest';
import {
  SHAPES, SHAPE_IDS, SHAPE_MORE, wrapPosition, joinFailures, storedPair, isHalf, numberJoins, walkTurn, presetAvailable, PRESETS,
  stripLineNote, roundFlips, betweenMove, measurePoint, type Term,
} from './index';
import { countedPatterns, markSet, halfDots } from './marks';
import { zerosOnSamples } from './analyse';
import { loopRound, measureWalk, walkSteps, countOf, measurePoint as pointOnWalk } from './measure';
import { lineCloses, openForHalves, takeOutBlock } from './pull';
import { patternFromFormula, pointLines, plain, printPattern, printTerm, termAt } from './formula';
import { parseWhole } from '../numbers/parse';
import { sumPatterns, makeScratch, meshSize, GRID } from '../shape3d/grid';
import { useStore } from '../store';

const M = SHAPES.mobius;
const term = (n: number, x = 1, y = 0): Term => ({ id: `t${n}`, n, m: 0, amount: { x, y } });
const close = (a: { x: number; y: number }, b: { x: number; y: number }, d = 9) => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
};

describe('the Möbius strip is a shape of its own family', () => {
  it('is last in the SHAPE strip, family strip, noun "strip", half numbers join up', () => {
    expect(SHAPE_MORE[SHAPE_MORE.length - 1]).toBe('mobius');
    expect(M.family).toBe('strip');
    expect(M.name).toBe('Möbius strip');
    expect(M.noun).toBe('strip');
    expect(M.n).toBe('half');
    expect(M.u.wraps).toBe(true);
    expect(M.v.wraps).toBe(false);
    expect([M.v.min, M.v.max]).toEqual([0, 1]);
    expect(roundFlips(M)).toBe(true);
    for (const id of SHAPE_IDS) if (id !== 'mobius') expect(roundFlips(SHAPES[id])).toBe(false);
  });
});

describe('the join: (A + 360°, s) is (A, 1 − s)', () => {
  it('puts any position into range, changing sides each time round', () => {
    const w = (u: number, v: number) => wrapPosition(M, { u, v });
    expect(w(64, 0.3)).toEqual({ u: 64, v: 0.3 });
    const a = w(370, 0.3); expect(a.u).toBeCloseTo(10, 9); expect(a.v).toBeCloseTo(0.7, 12);
    const b = w(-10, 0.3); expect(b.u).toBeCloseTo(350, 9); expect(b.v).toBeCloseTo(0.7, 12);
    const c = w(730, 0.3); expect(c.u).toBeCloseTo(10, 9); expect(c.v).toBeCloseTo(0.3, 12);
    const d = w(360, 0.2); expect(d.u).toBe(0); expect(d.v).toBeCloseTo(0.8, 12);
    expect(w(0, 0.5)).toEqual({ u: 0, v: 0.5 });
  });
  it('is the plain wrap on every other shape', () => {
    expect(wrapPosition(SHAPES.tube, { u: 370, v: 0.3 })).toEqual({ u: 10, v: 0.3 });
    expect(wrapPosition(SHAPES.donut, { u: -10, v: 400 })).toEqual({ u: 350, v: 40 });
  });
  it('point(360°, s) is point(0°, 1 − s): the surface is one piece', () => {
    for (let s = 0; s <= 1 + 1e-9; s += 0.125) {
      const a = M.point(360, s), b = M.point(0, 1 - s);
      for (let k = 0; k < 3; k++) expect(a[k]).toBeCloseTo(b[k]!, 12);
      const c = M.point(400, s), e = M.point(40, 1 - s);
      for (let k = 0; k < 3; k++) expect(c[k]).toBeCloseTo(e[k]!, 12);
    }
  });
});

describe('the rule', () => {
  it('a whole number is the same all the way across; a half number is times (2·s − 1)', () => {
    for (const A of [0, 64, 200]) {
      close(M.pattern(3, 0, A, 0.1), M.pattern(3, 0, A, 0.9));
      close(M.pattern(2.5, 0, A, 0.5), { x: 0, y: 0 });
      const p = M.pattern(2.5, 0, A, 1), q = M.pattern(2.5, 0, A, 0);
      close(p, { x: -q.x, y: -q.y });
      close(M.pattern(2.3, 0, A, 0.2), M.pattern(2.3, 0, A, 0.8));
    }
    expect(isHalf(2.5)).toBe(true);
    expect(isHalf(-0.5)).toBe(true);
    expect(isHalf(3)).toBe(false);
    expect(isHalf(2.3)).toBe(false);
  });
  it('the pattern at (360°, s) is the pattern at (0°, 1 − s) for whole and half numbers, not for 2.3', () => {
    for (const s of [0, 0.2, 0.3, 0.5, 0.85, 1]) {
      for (const n of [0, 1, 3, -4, 0.5, 1.5, 2.5, -2.5, 97.5]) close(M.pattern(n, 0, 360, s), M.pattern(n, 0, 0, 1 - s));
      const a = M.pattern(2.3, 0, 360, s), b = M.pattern(2.3, 0, 0, 1 - s);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.1);
    }
  });
  it('joinFailures: a half number joins up on the strip and not on the donut; 2.3 on neither', () => {
    expect(joinFailures(M, [term(2.5)])).toEqual({ u: false, v: false });
    expect(joinFailures(SHAPES.donut, [term(2.5)]).u).toBe(true);
    expect(joinFailures(M, [term(2.3)]).u).toBe(true);
    expect(joinFailures(M, [term(3), term(1.5, 2)])).toEqual({ u: false, v: false });
    expect(numberJoins(M, 2.5)).toBe(true);
    expect(numberJoins(M, 2.3)).toBe(false);
    expect(numberJoins(SHAPES.tube, 2.5)).toBe(false);
    expect(numberJoins(SHAPES.sheet, 2.3)).toBe(true);
  });
  it('the printed rule works out to shape.pattern, both cases written out', () => {
    expect(plain(printPattern(M, 'cos'))).toBe('cos(n·A)');
    expect(plain(printPattern(M, 'cos', true))).toBe('(2·s − 1)·cos(n·A)');
    expect(plain(printTerm(M, term(2.5), 'sin').body)).toBe('1·(2·s − 1)·sin(2.5·A)');
    expect(plain(printTerm(M, term(3), 'cos').body)).toBe('1·cos(3·A)');
    for (const [u, v] of [[64, 0.3], [359, 0.9], [180, 0.5]] as const) {
      for (const n of [3, 2.5, -1.5, 2.3]) close(patternFromFormula('mobius', n, 0, u, v), M.pattern(n, 0, u, v));
    }
    const at = termAt(M, term(2.5), 64, 0.3);
    expect(plain(at.lengthText!)).toBe('(2·0.3 − 1)');
    expect(at.length).toBeCloseTo(-0.4, 12);
    const lines = pointLines(M, 0, 0).map((l) => `${l.name} = ${plain(l.formula)}`);
    expect(lines).toEqual([
      'sideways = (1 + 0.45·(2·s − 1)·cos(A/2))·cos A',
      'back = (1 + 0.45·(2·s − 1)·cos(A/2))·sin A',
      'height = 0.45·(2·s − 1)·sin(A/2)',
    ]);
  });
});

describe('walking across the join', () => {
  it('the seam check compares across the middle line: a half number joins, 2.3 does not', () => {
    const path = Array.from({ length: 41 }, (_, i) => ({ u: 340 + i, v: 0.3 }));
    expect(walkTurn(M, [term(2.5)], path).noJoin).toBe(false);
    expect(walkTurn(M, [term(2.3)], path).noJoin).toBe(true);
    expect(walkTurn(SHAPES.donut, [term(2.5)], path.map((p) => ({ u: p.u, v: 108 }))).noJoin).toBe(true);
  });
  it('"between two positions" takes the short way across the join onto the other side', () => {
    const a = { u: 350, v: 0.3 }, b = { u: 10, v: 0.3 };
    expect(betweenMove(M, a, b)).toEqual({ du: 20, dv: expect.closeTo(0.4, 12) });
    const end = measurePoint(M, 'between', a, b, 'u', 0.3, 1);
    expect(end.u).toBeCloseTo(10, 9);
    expect(end.v).toBeCloseTo(0.3, 12);
    expect(betweenMove(M, { u: 30, v: 0.3 }, { u: 60, v: 0.8 })).toEqual({ du: 30, dv: expect.closeTo(0.5, 12) });
    expect(betweenMove(SHAPES.tube, a, b)).toEqual({ du: 20, dv: 0 });
  });
  it('the line once round does not close, except on the middle line', () => {
    expect(stripLineNote(M, 'u', 0.3)).toContain('across 0.3 becomes 0.7');
    expect(stripLineNote(M, 'u', 0.5)).toBeNull();
    expect(stripLineNote(M, 'v', 64)).toBeNull();
    expect(stripLineNote(SHAPES.tube, 'u', 0.3)).toBeNull();
    expect(lineCloses(M, 'u', 0.3)).toBe(false);
    expect(lineCloses(M, 'u', 0.5)).toBe(true);
  });
});

describe('the store moves a position across the join onto the other side', () => {
  const st = () => useStore.getState();
  beforeEach(() => { st().startOver(); st().setShape('mobius'); });
  it('opens at 64°, 0.3 across', () => {
    expect(st().probe).toEqual({ u: 64, v: 0.3 });
  });
  it('past 360° lands on (A − 360°, 1 − s), below 0° the same the other way', () => {
    st().setProbe({ u: 363, v: 0.3 });
    expect(st().probe.u).toBeCloseTo(3, 9);
    expect(st().probe.v).toBeCloseTo(0.7, 12);
    st().setProbe({ u: -5, v: 0.7 });
    expect(st().probe.u).toBeCloseTo(355, 9);
    expect(st().probe.v).toBeCloseTo(0.3, 12);
    st().setProbe2({ u: 365, v: 0.1 });
    expect(st().probe2.v).toBeCloseTo(0.9, 12);
  });
  it('on every other shape the position is kept as given', () => {
    st().setShape('tube');
    const p = { u: 64, v: 0.25 };
    st().setProbe(p);
    expect(st().probe).toBe(p);
  });
});

describe('the parts that read the strip', () => {
  it('the 3D mesh works out the same pairs as the rule, half numbers included', () => {
    const NU = 36, NV = 12;
    const us = Float64Array.from({ length: NU + 1 }, (_, i) => (360 * i) / NU);
    const vs = Float64Array.from({ length: NV + 1 }, (_, j) => j / NV);
    const sx = new Float32Array(us.length * vs.length), sy = new Float32Array(us.length * vs.length);
    const terms = [term(1, 2), term(2.5), term(-1.5, 0.5, 1), term(3)];
    sumPatterns('mobius', terms, us, vs, sx, sy, makeScratch());
    for (let j = 0; j < vs.length; j++) {
      for (let i = 0; i < us.length; i++) {
        const p = storedPair(M, terms, us[i]!, vs[j]!);
        const k = j * us.length + i;
        expect(sx[k]!).toBeCloseTo(p.x, 5);
        expect(sy[k]!).toBeCloseTo(p.y, 5);
      }
    }
    expect([meshSize('mobius', terms).NU, meshSize('mobius', terms).NV]).toEqual(GRID.mobius);
  });
  it('multiplicity counts half numbers on the strip as points on the edges, not lines', () => {
    const terms = [term(2), term(2.5), term(3)];
    expect(countedPatterns(M, terms)).toEqual({ ns: [2, 3], second: false, zero: false, halves: [2.5] });
    expect(countedPatterns(SHAPES.donut, terms).ns).toEqual([2, 2.5, 3]);
    const ms = markSet(M, terms);
    expect(ms.halves).toEqual([2.5]);
    // 2 × 2.5 = 5 points, evenly spaced along the one edge: s = 1 at 0°, 144°, 288°; s = 0 at 72°, 216°
    expect(ms.dots.map((d) => [Math.round(d.t * 360), d.edge])).toEqual([[0, 1], [72, 0], [144, 1], [216, 0], [288, 1]]);
    // at 0° the lines of 2 and 3 cross the point too: three patterns store (1, 0) there
    expect(ms.dots[0]!.count).toBe(3);
    for (const d of ms.dots) {
      const p = M.pattern(2.5, 0, d.t * 360, d.edge);
      expect(p.x).toBeCloseTo(1, 12); expect(p.y).toBeCloseTo(0, 12);
    }
    expect(halfDots(0.5)).toEqual([{ f: { p: 0, q: 1 }, edge: 1 }]);
    expect(halfDots(-1.5).length).toBe(3);
    // nowhere inside the strip is a half number's pair exactly (1, 0)
    for (const s of [0.05, 0.5, 0.95]) for (let A = 0; A < 360; A += 0.5) expect(Math.hypot(M.pattern(2.5, 0, A, s).x - 1, M.pattern(2.5, 0, A, s).y)).toBeGreaterThan(0.04);
  });
  it('pull: on a line that does not close a half number gives no amount; whole numbers do', () => {
    expect(openForHalves(M, [term(2.5)], 'u', 0.3, 3)).toBe(true);
    expect(openForHalves(M, [term(3)], 'u', 0.3, 2.5)).toBe(true);
    expect(openForHalves(M, [term(3)], 'u', 0.3, 3)).toBe(false);
    expect(openForHalves(M, [term(2.5)], 'u', 0.5, 3)).toBe(false);
    expect(takeOutBlock(M, [term(2.5)], 'u', 0.3, 2.5, true, { x: 1, y: 0 })).toBe('no-close');
    expect(takeOutBlock(M, [term(3)], 'u', 0.3, 3, true, { x: 1, y: 0 })).toBeNull();
  });
  it('the typed box takes half numbers on the strip only', () => {
    expect(parseWhole('2.5', true)).toEqual({ ok: true, n: 2.5 });
    expect(parseWhole('−1.5', true)).toEqual({ ok: true, n: -1.5 });
    expect(parseWhole('2.3', true).ok).toBe(false);
    expect(parseWhole('99.5', true).ok).toBe(false);
    expect(parseWhole('2.5').ok).toBe(false);
  });
  it('the preset "A half number: 2.5" is offered on the strip only', () => {
    const p = PRESETS.find((q) => q.id === 'half')!;
    expect(p.group).toBe('Start here');
    expect(p.terms).toEqual([{ n: 2.5, m: 0, amount: 1 }]);
    for (const id of SHAPE_IDS) expect(presetAvailable(p, id)).toBe(id === 'mobius');
  });
});

describe('"Round a loop" round the strip goes twice round: the closed loop (stage B)', () => {
  const at = (s: number) => ({ u: 64, v: s });
  const count = (terms: Term[], s: number) => {
    const { walk } = measureWalk(M, terms, 'loop', at(s), at(s), 'u', 0.3);
    expect(walk.noJoin).toBe(false);
    expect(walk.throughPit).toBe(false);
    return countOf(walk.total);
  };
  it('counts twice the number: 2.5 gives 5, 3 gives 6, 0.5 gives 1', () => {
    for (const s of [0.3, 0.1, 0.8]) {
      expect(count([term(2.5)], s)).toBe(5);
      expect(count([term(3)], s)).toBe(6);
      expect(count([term(0.5)], s)).toBe(1);
      expect(count([term(-1.5)], s)).toBe(-3);
    }
  });
  it('closes: the first and last pair are equal for every whole and half number, at several values of across', () => {
    for (const s of [0, 0.2, 0.3, 0.5, 0.77, 1]) {
      const path = loopRound(M, at(s), 'u', 720);
      expect(path[0]!.u).toBe(0);
      expect(path[path.length - 1]!.u).toBe(720);
      const first = wrapPosition(M, path[0]!), last = wrapPosition(M, path[path.length - 1]!);
      expect(last.u).toBeCloseTo(first.u, 9); expect(last.v).toBeCloseTo(first.v, 12);
      const mid = wrapPosition(M, path[360]!);
      expect(mid.v).toBeCloseTo(1 - s, 12); // the second round is on the other side
      for (const n of [1, 3, -2, 0.5, 2.5, -3.5, 97.5]) {
        const a = storedPair(M, [term(n)], first.u, first.v), b = storedPair(M, [term(n)], last.u, last.v);
        close(a, b);
        // the marker at t = 1 is back at the start
        const end = pointOnWalk(M, 'loop', at(s), at(s), 'u', 0.3, 1);
        expect(end.u).toBeCloseTo(0, 9); expect(end.v).toBeCloseTo(s, 12);
      }
    }
  });
  it('2.3 does not close: the seam check says the pairs do not join up', () => {
    const { walk } = measureWalk(M, [term(2.3)], 'loop', at(0.3), at(0.3), 'u', 0.3);
    expect(walk.noJoin).toBe(true);
  });
  it('the Measure panel and the loop dashboard walk one path with one number of steps', () => {
    const terms = [term(2.5), term(40)];
    const p = at(0.3);
    const a = measureWalk(M, terms, 'loop', p, p, 'u', 0.3);
    const b = measureWalk(M, terms, 'loop', p, p, 'u', 0.3);
    expect(b).toBe(a);
    // 40 goes round 80 times on the closed loop: 36 steps each
    expect(a.steps).toBe(walkSteps(M, terms, 'loop', 'u'));
    expect(a.steps).toBe(2880);
    expect(a.route.points.length).toBe(2881);
    expect(walkSteps(SHAPES.donut, [term(3)], 'loop', 'u')).toBe(720);
  });
});

describe('one pit rule for the Measure panel and the loop dashboard', () => {
  it('a dip of 0.0005 round a loop is not a pit (the dashboard\'s old rule, below 0.001, said it was)', () => {
    // 1 × pattern 0 + 0.9995 × pattern 1: the length dips to 0.0005 at 180°, never to 0
    const terms = [term(0, 1), term(1, 0.9995)];
    const probe = { u: 0, v: 108 };
    const { walk, route } = measureWalk(SHAPES.donut, terms, 'loop', probe, probe, 'u', 0.3);
    expect(walk.throughPit).toBe(false);
    expect(walk.pits).toEqual([]);
    expect(countOf(walk.total)).toBe(0);
    // the two old rules disagreed here: the dashboard's "any dip below 0.001" found a pit
    const pts = route.points;
    const lens = pts.map((p) => Math.hypot(storedPair(SHAPES.donut, terms, p.u, p.v).x, storedPair(SHAPES.donut, terms, p.u, p.v).y));
    const old = zerosOnSamples(pts.map((_, i) => i / (pts.length - 1)), (i) => lens[i]!, (t) => {
      const u = 360 * t; const q = storedPair(SHAPES.donut, terms, u, 108); return Math.hypot(q.x, q.y);
    }, 1e-3);
    expect(old.length).toBeGreaterThan(0);
  });
  it('a true pit is found once, where it is', () => {
    const terms = [term(0, 1), term(1, 1)]; // 1 + cis A is (0, 0) at 180°
    const probe = { u: 0, v: 108 };
    const { walk } = measureWalk(SHAPES.donut, terms, 'loop', probe, probe, 'u', 0.3);
    expect(walk.throughPit).toBe(true);
    expect(walk.pits.length).toBe(1);
    expect(walk.pits[0]!).toBeCloseTo(0.5, 6);
  });
});
