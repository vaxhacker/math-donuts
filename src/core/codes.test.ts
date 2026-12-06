import { describe, expect, it } from 'vitest';
import { CODES, CODE_IDS, codeValue, codeTurn, codeByDivisor, type CodeId } from './codes';
import { code } from './ops';
import { mul } from './pair';
import { SHAPES, storedPair, presetById, presetTerms, lengthOf } from './index';

describe('codes (SPEC 48.1)', () => {
  it('each code ÷ 3 to 8 is a Dirichlet character: value of a product = product of the values, up to 60', () => {
    for (const id of ['mod3', 'mod4', 'mod5', 'mod7', 'mod8'] as CodeId[]) {
      const c = CODES[id];
      expect(c.character).toBe(true);
      for (let a = 1; a <= 60; a++) {
        for (let b = 1; b <= 60; b++) {
          const ab = codeValue(c, a * b), both = mul(codeValue(c, a), codeValue(c, b));
          expect(ab.x).toBeCloseTo(both.x, 12);
          expect(ab.y).toBeCloseTo(both.y, 12);
        }
      }
    }
  });
  it('every second flipped is not one: 2 × 2 = 4 is flipped, flipped twice is in step', () => {
    const c = CODES.flip2;
    expect(c.character).toBe(false);
    expect(codeTurn(c, 4)).toBe(180);
    expect(mul(codeValue(c, 2), codeValue(c, 2)).x).toBe(1);
  });
  it('the table of 48.1', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => codeTurn(CODES.mod7, n))).toEqual([0, 120, 60, 240, 300, 180, null]);
    expect([1, 2, 3, 4, 5].map((n) => codeTurn(CODES.mod5, n))).toEqual([0, 90, 270, 180, null]);
    expect([1, 3, 5, 7, 2].map((n) => codeTurn(CODES.mod8, n))).toEqual([0, 180, 180, 0, null]);
    expect(codeByDivisor(7).id).toBe('mod7');
    expect(CODE_IDS.map((id) => CODES[id].divisor)).toEqual([2, 3, 4, 5, 7, 8]);
  });
  it('Code ÷ 4 on "Primes up to 97": the spike at 0° nearly vanishes and stands at 90° and 270°', () => {
    const primes = presetTerms(presetById('primes97')!);
    const coded = code(primes, 'mod4');
    // 2 is out; 11 primes leave 1 (stay), 13 leave 3 (flipped)
    expect(coded.length).toBe(24);
    expect(coded.filter((t) => t.amount.x > 0).length).toBe(11);
    expect(coded.filter((t) => t.amount.x < 0).length).toBe(13);
    const s = SHAPES.donut, v = s.start.v;
    expect(lengthOf(storedPair(s, primes, 0, v))).toBeCloseTo(25, 9);
    expect(lengthOf(storedPair(s, coded, 0, v))).toBeCloseTo(2, 9);
    expect(lengthOf(storedPair(s, coded, 90, v))).toBeCloseTo(24, 9);
    expect(lengthOf(storedPair(s, coded, 270, v))).toBeCloseTo(24, 9);
  });
  it('a number that is not whole is left as it is', () => {
    const out = code([{ id: 'a', n: 2.5, m: 0, amount: { x: 1, y: 0 } }], 'mod3');
    expect(out[0]!.amount).toEqual({ x: 1, y: 0 });
  });
});
