import { describe, expect, it } from 'vitest';
import { parseWhole } from './parse';

describe('typing a whole number', () => {
  it('takes whole numbers from −99 to 99, with either minus sign', () => {
    expect(parseWhole('97')).toEqual({ ok: true, n: 97 });
    expect(parseWhole(' -7 ')).toEqual({ ok: true, n: -7 });
    expect(parseWhole('−99')).toEqual({ ok: true, n: -99 });
    expect(parseWhole('+5')).toEqual({ ok: true, n: 5 });
    expect(parseWhole('-0')).toEqual({ ok: true, n: 0 });
    expect(parseWhole('4.0')).toEqual({ ok: true, n: 4 });
  });
  it('refuses anything else with one line of why', () => {
    expect(parseWhole('120')).toEqual({ ok: false, why: '120 is past 99: the numbers go from −99 to 99.' });
    expect(parseWhole('-100')).toEqual({ ok: false, why: '−100 is past −99: the numbers go from −99 to 99.' });
    expect(parseWhole('2.5')).toEqual({ ok: false, why: '2.5 is not a whole number: no decimal point.' });
    expect(parseWhole('abc').ok).toBe(false);
    expect(parseWhole('1e3').ok).toBe(false);
    expect(parseWhole('').ok).toBe(false);
  });
});
