import { describe, expect, it } from 'vitest';
import {
  SHAPES, SHAPE_IDS, SHAPE_ROW, SHAPE_MORE, fades, pitsOf, wrapPosition, joinFailures, presetAvailable, PRESETS, type ShapeFamily, type ShapeId,
} from './index';
import { FORMULAS, pointFromFormula, pointLines, plain, printPattern } from './formula';

const FAMILIES: ShapeFamily[] = ['donut', 'tube', 'sheet', 'disc', 'sphere', 'strip'];
/** One shape of each family to compare the others with (the family's name is that shape's id, except
 *  the strip family, whose only shape is the Möbius strip). */
const FIRST: Record<ShapeFamily, ShapeId> = { donut: 'donut', tube: 'tube', sheet: 'sheet', disc: 'disc', sphere: 'sphere', strip: 'mobius' };

describe('shape families (SPEC section 26.1)', () => {
  it('every shape has a family', () => {
    for (const id of SHAPE_IDS) expect(FAMILIES).toContain(SHAPES[id].family);
  });
  it('disc, saddle and inverted saddle are the disc family; the others are their own', () => {
    expect(SHAPE_IDS.filter((id) => SHAPES[id].family === 'disc')).toEqual(['disc', 'saddle', 'saddleinv', 'conoid', 'conoid3']);
    for (const id of ['donut', 'tube', 'sheet', 'sphere'] as const) expect(SHAPES[id].family).toBe(id);
  });
  it('the shapes of one family have the same coordinates and patterns', () => {
    for (const id of SHAPE_IDS) {
      const s = SHAPES[id], d = SHAPES[FIRST[s.family]];
      expect([s.u, s.v, s.n, s.m]).toEqual([d.u, d.v, d.n, d.m]);
      expect(s.pattern).toBe(d.pattern);
      expect(FORMULAS[id].pattern).toBe(FORMULAS[FIRST[s.family]].pattern);
    }
  });
  it('the named facts', () => {
    expect(SHAPE_IDS.filter((id) => fades(SHAPES[id]))).toEqual(['disc', 'saddle', 'saddleinv', 'sphere', 'conoid', 'conoid3']);
    expect(pitsOf(SHAPES.saddleinv)).toEqual([{ u: 0, v: 0 }]);
    expect(pitsOf(SHAPES.sphere)).toEqual([{ u: 0, v: 0 }, { u: 0, v: 180 }]);
    expect(pitsOf(SHAPES.tube)).toEqual([]);
  });
  it('putting a position into range is the plain wrap on every shape today', () => {
    expect(wrapPosition(SHAPES.donut, { u: 370, v: -20 })).toEqual({ u: 10, v: 340 });
    expect(wrapPosition(SHAPES.saddleinv, { u: -30, v: 0.4 })).toEqual({ u: 330, v: 0.4 });
    expect(wrapPosition(SHAPES.sheet, { u: 0.3, v: 0.6 })).toEqual({ u: 0.3, v: 0.6 });
  });
});

describe('the inverted saddle (SPEC section 26.2)', () => {
  const inv = SHAPES.saddleinv, sad = SHAPES.saddle, disc = SHAPES.disc;
  it('sits straight after the saddle in the SHAPE strip', () => {
    expect(SHAPE_IDS.indexOf('saddleinv')).toBe(SHAPE_IDS.indexOf('saddle') + 1);
    expect(inv.name).toBe('Inverted saddle');
    expect(inv.noun).toBe('inverted saddle');
    expect(inv.start).toEqual(sad.start);
  });
  it('its point is the saddle\'s with the height negated', () => {
    for (let A = 0; A <= 360; A += 7.5) {
      for (let r = 0; r <= 1; r += 0.125) {
        const a = inv.point(A, r), b = sad.point(A, r);
        expect(a[0]).toBe(b[0]);
        expect(a[1]).toBe(b[1]);
        expect(a[2]).toBe(-b[2]);
      }
    }
  });
  it('its pattern is the disc\'s', () => {
    for (const n of [0, 1, 2, 3, -1, -4, 2.5, 99]) {
      for (let A = 0; A <= 360; A += 15) {
        for (const r of [0, 0.3, 0.7, 1]) expect(inv.pattern(n, 0, A, r)).toEqual(disc.pattern(n, 0, A, r));
      }
    }
  });
  it('its printed formula has the minus and works out to shape.point', () => {
    const lines = pointLines(inv, 0, 0).map((l) => `${l.name} = ${plain(l.formula)}`);
    expect(lines).toEqual(['sideways = 1.2·r·cos A', 'back = 1.2·r·sin A', 'height = −0.7·r^2·cos(2·A)']);
    expect(plain(printPattern(inv, 'cos'))).toBe('r^|n|·cos(n·A)');
    for (let A = 0; A <= 360; A += 10) {
      for (const r of [0, 0.25, 0.7, 1]) {
        const want = inv.point(A, r), got = pointFromFormula('saddleinv', A, r);
        for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k]!, 12);
      }
    }
    const at = pointLines(inv, 64, 0.7);
    expect(plain(at[2]!.withValues!)).toBe('−0.7·0.7^2·cos(2·64°)');
    expect(at[2]!.value).toBeCloseTo(inv.point(64, 0.7)[2], 12);
  });
  it('joins up exactly where the saddle does, and is offered the saddle\'s presets', () => {
    const terms = [2.5, 3].map((n) => ({ id: `t${n}`, n, m: 0, amount: { x: 1, y: 0 } }));
    expect(joinFailures(inv, terms)).toEqual(joinFailures(sad, terms));
    for (const p of PRESETS) expect(presetAvailable(p, 'saddleinv')).toBe(presetAvailable(p, 'saddle'));
  });
});

describe('more shapes, stage 1 (SPEC section 44.1 and 44.2)', () => {
  it('the eight stay in the row; the further shapes are under More; every shape is in one of them', () => {
    expect(SHAPE_ROW).toEqual(['horn', 'donut', 'tube', 'sheet', 'disc', 'saddle', 'saddleinv', 'sphere']);
    expect(SHAPE_MORE).toEqual(['conoid', 'conoid3', 'mobius']);
    expect(SHAPE_IDS).toEqual([...SHAPE_ROW, ...SHAPE_MORE]);
    expect([...SHAPE_IDS].sort()).toEqual(Object.keys(SHAPES).sort());
  });
  it('the conoids are the disc family, the horn torus the donut family', () => {
    expect([SHAPES.conoid.family, SHAPES.conoid3.family, SHAPES.horn.family]).toEqual(['disc', 'disc', 'donut']);
    expect([SHAPES.conoid.noun, SHAPES.horn.noun]).toEqual(['conoid', 'horn torus']);
    expect(SHAPES.conoid.start).toEqual(SHAPES.disc.start);
    expect(SHAPES.horn.start).toEqual(SHAPES.donut.start);
    expect(pitsOf(SHAPES.conoid3)).toEqual([{ u: 0, v: 0 }]);
  });
  it('blurbs are one line of at most 14 words', () => {
    for (const id of SHAPE_MORE) expect(SHAPES[id].blurb.split(/\s+/).length).toBeLessThanOrEqual(14);
  });
  it('the conoid\'s pole is a straight piece of line from −0.5 to 0.5; its lines are level', () => {
    const c = SHAPES.conoid;
    for (let A = 0; A < 360; A += 7.5) {
      const p = c.point(A, 0);
      expect(Math.hypot(p[0], p[1])).toBe(0);
      expect(Math.abs(p[2])).toBeLessThanOrEqual(0.5);
      for (const r of [0.25, 0.5, 1]) expect(c.point(A, r)[2]).toBe(p[2]);
    }
    expect(c.point(45, 0)[2]).toBeCloseTo(0.5, 12);
    expect(c.point(135, 0)[2]).toBeCloseTo(-0.5, 12);
  });
  it('on the 3-fold conoid opposite lines have opposite heights', () => {
    for (let A = 0; A < 180; A += 7.5) expect(SHAPES.conoid3.point(A + 180, 0.5)[2]).toBeCloseTo(-SHAPES.conoid3.point(A, 0.5)[2], 12);
  });
  it('every A of the horn torus meets at B = 180°, at the centre', () => {
    for (let A = 0; A < 360; A += 7.5) {
      const p = SHAPES.horn.point(A, 180);
      expect(Math.hypot(p[0], p[1], p[2])).toBeLessThan(1e-12);
    }
    expect(SHAPES.horn.point(0, 0)[0]).toBeCloseTo(1.42, 12);
  });
  it('their printed formulas work out to shape.point', () => {
    expect(pointLines(SHAPES.conoid, 0, 0).map((l) => plain(l.formula))).toEqual(['1.2·r·cos A', '1.2·r·sin A', '0.5·sin(2·A)']);
    expect(plain(pointLines(SHAPES.conoid3, 0, 0)[2]!.formula)).toBe('0.5·sin(3·A)');
    expect(plain(pointLines(SHAPES.horn, 0, 0)[0]!.formula)).toBe('(0.71 + 0.71·cos B)·cos A');
    for (const id of SHAPE_MORE) {
      const s = SHAPES[id];
      for (let a = 0; a <= 360; a += 15) {
        for (const w of s.v.unit === '°' ? [0, 90, 180, 270] : [0, 0.3, 1]) {
          const want = s.point(a, w), got = pointFromFormula(id, a, w);
          for (let k = 0; k < 3; k++) expect(got[k]).toBeCloseTo(want[k]!, 12);
        }
      }
    }
  });
});
