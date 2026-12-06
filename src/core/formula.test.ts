import { describe, expect, it } from 'vitest';
import { SHAPES, SHAPE_IDS, storedPair, termPair, cis, scale, type Term } from './index';
import {
  FORMULAS, patternFromFormula, pointFromFormula, printPattern, printTerm, termAt, pointLines, plain,
  amountForm, fmtAngle, needsTurnsOff, lessTurns, printPatternAngle,
} from './formula';

const term = (n: number, amount: { x: number; y: number } = { x: 1, y: 0 }, m = 0): Term => ({ id: `t${n}_${m}`, n, m, amount });

/** Positions across each shape's coordinates, ends included. */
function positions(id: (typeof SHAPE_IDS)[number]): Array<[number, number]> {
  const s = SHAPES[id];
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 9; j++) {
      out.push([s.u.min + ((s.u.max - s.u.min) * i) / 12 + (i % 3) * 0.37, s.v.min + ((s.v.max - s.v.min) * j) / 9]);
    }
  }
  return out;
}
const NUMBERS = [0, 1, 2, 3, -1, -3, 2.5, 7, -12, 97];
const SECOND = [0, 1, -2, 0.5];

describe('the printed formulas are the functions the shapes use', () => {
  for (const id of SHAPE_IDS) {
    const s = SHAPES[id];
    it(`${id}: pattern worked out from the formula matches shape.pattern`, () => {
      for (const [u, v] of positions(id)) {
        for (const n of NUMBERS) {
          for (const m of s.m === 'unused' ? [0] : SECOND) {
            const want = s.pattern(n, m, u, v);
            const got = patternFromFormula(id, n, m, u, v);
            expect(got.x).toBeCloseTo(want.x, 9);
            expect(got.y).toBeCloseTo(want.y, 9);
          }
        }
      }
    });
    it(`${id}: point worked out from the formula matches shape.point`, () => {
      for (const [u, v] of positions(id)) {
        const want = s.point(u, v);
        const got = pointFromFormula(id, u, v);
        for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k]!, 9);
      }
    });
    it(`${id}: terms at a position add up to storedPair, every amount form`, () => {
      const terms: Term[] = [
        term(1, { x: 2, y: 0 }),
        term(3, { x: 1, y: 0 }, s.m === 'unused' ? 0 : 1),
        term(-2, { x: -1.5, y: 0 }),
        term(2.5, scale(cis(30), 2)),
        term(5, scale(cis(250), 0.7), s.m === 'unused' ? 0 : -2),
        term(4, { x: 0, y: 0 }),
      ];
      for (const [u, v] of positions(id)) {
        let x = 0, y = 0;
        for (const t of terms) {
          const at = termAt(s, t, u, v);
          const want = termPair(s, t, u, v);
          expect(at.pair.x).toBeCloseTo(want.x, 9);
          expect(at.pair.y).toBeCloseTo(want.y, 9);
          x += at.pair.x; y += at.pair.y;
        }
        const total = storedPair(s, terms, u, v);
        expect(x).toBeCloseTo(total.x, 9);
        expect(y).toBeCloseTo(total.y, 9);
      }
    });
    it(`${id}: the position's lines give shape.point`, () => {
      const [u, v] = [s.start.u, s.start.v];
      const lines = pointLines(s, u, v);
      const p = s.point(u, v);
      lines.forEach((l, k) => expect(l.value).toBeCloseTo(p[k]!, 9));
    });
  }
});

describe('printing one pattern, with the Position panel\'s letters', () => {
  const pat = (id: (typeof SHAPE_IDS)[number], w: 'cos' | 'sin' = 'cos') => plain(printPattern(SHAPES[id], w));
  it('prints what section 22 asks for', () => {
    expect(pat('donut')).toBe('cos(n·A)');
    expect(pat('donut', 'sin')).toBe('sin(n·A)');
    expect(pat('tube')).toBe('cos(n·A)');
    expect(pat('sheet')).toBe('cos(360°·n·across)');
    expect(pat('disc')).toBe('r^|n|·cos(n·A)');
    expect(pat('saddle')).toBe('r^|n|·cos(n·A)');
    expect(pat('sphere')).toBe('(sin T)^|n|·cos(n·A)');
    expect(plain(printPatternAngle(SHAPES.disc))).toBe('n·A');
  });
  it('the place formulas', () => {
    const names = (id: (typeof SHAPE_IDS)[number]) => pointLines(SHAPES[id], 0, 0).map((l) => `${l.name} = ${plain(l.formula)}`);
    expect(names('donut')).toEqual(['sideways = (1 + 0.42·cos B)·cos A', 'back = (1 + 0.42·cos B)·sin A', 'height = 0.42·sin B']);
    expect(names('tube')[2]).toBe('height = 2.4·(h − 0.5)');
    expect(names('saddle')[2]).toBe('height = 0.7·r^2·cos(2·A)');
    expect(names('sphere')).toEqual(['sideways = sin T·cos A', 'back = sin T·sin A', 'height = cos T']);
    expect(pointLines(SHAPES.sheet, 0.3, 0.6)[2]!.withValues).toBeNull();
    expect(plain(pointLines(SHAPES.donut, 64, 108)[0]!.withValues!)).toBe('(1 + 0.42·cos 108°)·cos 64°');
  });
});

describe('printing the terms', () => {
  const p = (id: (typeof SHAPE_IDS)[number], t: Term, w: 'cos' | 'sin' = 'cos') => {
    const r = printTerm(SHAPES[id], t, w);
    return (r.sign < 0 ? '−' : '') + plain(r.body);
  };
  it('keeps 1· explicit and leaves out a second number of 0', () => {
    expect(p('donut', term(1, { x: 2, y: 0 }))).toBe('2·cos(1·A)');
    expect(p('donut', term(3), 'sin')).toBe('1·sin(3·A)');
    // (no shape has a second number any more, SPEC 66: one left on a row is not written)
    expect(p('donut', term(3, { x: 1, y: 0 }, 1))).toBe('1·cos(3·A)');
    expect(p('tube', term(2, { x: 1, y: 0 }, 0.5))).toBe('1·cos(2·A)');
    expect(p('sheet', term(3))).toBe('1·cos(360°·3·across)');
    expect(p('sheet', term(3, { x: 1, y: 0 }, 1))).toBe('1·cos(360°·3·across)');
    expect(p('donut', term(0))).toBe('1·cos(0·A)');
  });
  it('amounts below zero as a minus; with a direction as length and the direction inside', () => {
    expect(p('donut', term(1, { x: -2, y: 0 }))).toBe('−2·cos(1·A)');
    expect(p('donut', term(1, scale(cis(30), 2)))).toBe('2·cos(1·A + 30°)');
    expect(amountForm({ x: 0, y: 3 })).toEqual({ sign: 1, size: 3, turn: 90 });
  });
  it('fading shapes print the length with the number as a power', () => {
    expect(p('disc', term(-3))).toBe('1·r^3·cos(−3·A)');
    expect(p('sphere', term(2, { x: 2, y: 0 }), 'sin')).toBe('2·(sin T)^2·sin(2·A)');
  });
  it('the disc ignores a second number', () => {
    expect(p('disc', term(2, { x: 1, y: 0 }, 1))).toBe('1·r^2·cos(2·A)');
  });
});

describe('a term at a position', () => {
  it('the opening state: section 22\'s own numbers', () => {
    const s = SHAPES.donut;
    const a = termAt(s, term(1, { x: 2, y: 0 }), 64, 108);
    expect(plain(a.angleText)).toBe('1 × 64°');
    expect(fmtAngle(a.angle)).toBe('64°');
    expect(plain(a.xText)).toBe('2·cos(64°)');
    const b = termAt(s, term(3), 64, 108);
    expect(plain(b.angleText)).toBe('3 × 64°');
    expect(fmtAngle(b.angle)).toBe('192°');
    expect(plain(b.yText)).toBe('1·sin(192°)');
    const total = storedPair(s, [term(1, { x: 2, y: 0 }), term(3)], 64, 108);
    expect(total.x).toBeCloseTo(a.pair.x + b.pair.x, 12);
  });
  it('a second number, the disc\'s length, and a negative amount', () => {
    expect(plain(termAt(SHAPES.donut, term(3, { x: 1, y: 0 }, 1), 64, 108).angleText)).toBe('3 × 64°');
    expect(plain(termAt(SHAPES.tube, term(3, { x: 1, y: 0 }, 0.5), 64, 0.6).angleText)).toBe('3 × 64°');
    const d = termAt(SHAPES.disc, term(3), 64, 0.7);
    expect(plain(d.lengthText!)).toBe('0.7^3');
    expect(d.length).toBeCloseTo(0.343, 9);
    expect(plain(d.xText)).toBe('1·0.7^3·cos(192°)');
    expect(plain(termAt(SHAPES.donut, term(1, { x: -2, y: 0 }), 64, 108).xText)).toBe('−2·cos(64°)');
    expect(plain(termAt(SHAPES.sphere, term(3), 64, 60).lengthText!)).toBe('(sin 60°)^3');
  });
  it('angles of 360° or more are also given less whole turns', () => {
    expect(needsTurnsOff(900)).toBe(true);
    expect(lessTurns(900)).toBe('180°');
    expect(needsTurnsOff(359.9)).toBe(false);
    expect(needsTurnsOff(-192)).toBe(true);
    expect(lessTurns(-192)).toBe('168°');
    expect(fmtAngle(-192)).toBe('−192°');
  });
});

describe('the formulas cover every shape', () => {
  it('one entry per shape', () => {
    expect(Object.keys(FORMULAS).sort()).toEqual([...SHAPE_IDS].sort());
  });
});
