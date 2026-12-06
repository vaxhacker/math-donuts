import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHAPES, type Term } from '../core';
import { pullOnLine, termAverages, turnOf } from '../core/pull';
import { verdict, resultLine, resultText, aliasSum, blockWords, turnWords, directionWords, arcWords, goesRoundWords, whyTable } from './words';

describe('the words for the turn at your position (the steps table, row 2)', () => {
  it('192°', () => {
    const t = turnOf(3, 64);
    expect(turnWords(t)).toBe('3 × 64° = 192°');
    expect(directionWords({ x: -0.1, y: 1.43 }, t)).toBe('direction 94° − 192° = −98°');
    expect(arcWords(t)).toBe('back by 3 × 64° = 192°');
  });
  it('900° as 2 × 360° + 180°', () => {
    const t = turnOf(3, 300);
    expect(turnWords(t)).toBe('3 × 300° = 900° = 2 × 360° + 180°');
    expect(arcWords(t)).toBe('back by 3 × 300° = 900° (drawn as 180°)');
    expect(directionWords({ x: 1, y: 0 }, t)).toBe('direction 0° − 180° = −180°');
  });
  it('360° changes nothing', () => {
    const t = turnOf(3, 120);
    expect(turnWords(t)).toBe('3 × 120° = 360°: no change');
    expect(turnWords(turnOf(3, 240))).toBe('3 × 240° = 720° = 2 × 360°: no change');
    expect(directionWords({ x: 0, y: 2 }, t)).toBe('direction 90°, no change');
  });
  it('a negative k turns forward', () => {
    const t = turnOf(-3, 64);
    expect(turnWords(t)).toBe('−3 × 64° = −192°: forward by 192°');
    expect(turnWords(turnOf(-3, 300))).toBe('−3 × 300° = −900°: forward by 2 × 360° + 180°');
    expect(directionWords({ x: 0, y: 1 }, t)).toBe('direction 90° + 192° = 282°');
    expect(directionWords({ x: -1, y: 0 }, t)).toBe('direction 180° + 192° = 372°');
  });
  it('k = 0 or a position at 0° changes nothing', () => {
    expect(turnWords(turnOf(0, 64))).toBe('0 × 64° = 0°: no change');
  });
  it('never says "turns" as a unit', () => {
    for (const [k, a] of [[3, 64], [3, 300], [3, 120], [3, 240], [-3, 64], [-3, 300], [-99, 359.9], [0, 10]] as const) {
      expect(turnWords(turnOf(k, a))).not.toMatch(/\bturns?\b/);
    }
  });
});

describe('the result in one line (SPEC.md section 42)', () => {
  const line = (shapeId: keyof typeof SHAPES, terms: Term[], k: number, N: number | null, fixed = 108, axis: 'u' | 'v' = 'u') => {
    const shape = SHAPES[shapeId];
    const average = pullOnLine(shape, terms, axis, fixed, k, N ?? 360).average;
    return resultText(resultLine({ shape, terms, axis, fixed, k, everyPosition: N === null, N: N ?? 4, average }));
  };
  it('a number in the list, and one not in it', () => {
    expect(line('donut', twoOne, 3, null)).toBe('amount of pattern 3 = (1, 0): length 1 at 0°');
    expect(line('donut', twoOne, 2, null)).toBe('amount of pattern 2 = (0, 0): not in the donut');
    expect(line('donut', twoOne, 1, null)).toBe('amount of pattern 1 = (2, 0): length 2 at 0°');
  });
  it('the cases that are not clean', () => {
    expect(line('donut', twoOne, 2.5, null)).toMatch(/^average for 2\.5 = \(.*\): not an amount: the line does not join up$/);
    expect(line('donut', [term(1), term(3), term(5), term(7)], 3, 4)).toBe('average for pattern 3 = (2, 0): pattern 7 comes out too (7 = 3 + 4)');
    expect(line('disc', twoOne, 3, null, 0.7)).toMatch(/^amount of pattern 3 × 0\.\d+ = .*: it fades towards the centre$/);
    expect(line('disc', twoOne, 3, null, 64, 'v')).toMatch(/: not an amount: this line does not go round$/);
    expect(line('donut', [], 3, null)).toBe('amount of pattern 3 = (0, 0): nothing in the donut');
  });
});

describe('the table: what turning back does to each thing in the shape', () => {
  it('says how many times each goes round', () => {
    expect(goesRoundWords(1, 3, null)).toBe('1 − 3 = −2 times (twice, the other way)');
    expect(goesRoundWords(3, 3, null)).toBe('3 − 3 = 0 times: it stands still');
    expect(goesRoundWords(7, 3, 4)).toBe('7 − 3 = 4 times, but 4 positions catch it in the same place every time');
    expect(goesRoundWords(2.5, 3, null)).toBe('2.5 − 3 = −0.5 times: it does not come back to where it started');
    expect(goesRoundWords(1, -3, null)).toBe('1 − (−3) = 4 times');
    expect(goesRoundWords(2, 3, null)).toBe('2 − 3 = −1 time (once, the other way)');
  });
  it('puts the ones that survive first and adds up to the whole', () => {
    const shape = SHAPES.donut;
    const parts = termAverages(shape, twoOne, 'u', 108, 3, 360);
    const avg = pullOnLine(shape, twoOne, 'u', 108, 3, 360).average;
    const w = whyTable(shape, 'u', 3, null, parts, avg);
    expect(w.rows.map((r) => r.name)).toEqual(['1 × pattern 3', '2 × pattern 1']);
    expect(w.rows.map((r) => r.average)).toEqual(['(1, 0)', '(0, 0)']);
    expect(w.total).toBe('(1, 0)');
    expect(w.more).toBeNull();
  });
  it('the square wave with 4 positions says pattern 7 lands on 3', () => {
    const shape = SHAPES.donut;
    const square = [1, 3, 5, 7].map((n) => term(n, 1 / n));
    const parts = termAverages(shape, square, 'u', 0, 3, 4);
    const avg = pullOnLine(shape, square, 'u', 0, 3, 4).average;
    const w = whyTable(shape, 'u', 3, 4, parts, avg);
    expect(w.rows.find((r) => r.name.endsWith('pattern 7'))!.round).toContain('4 positions catch it');
    expect(w.rows.slice(0, 2).map((r) => r.name).sort()).toEqual(['0.14 × pattern 7', '0.33 × pattern 3']);
    expect(w.total).toBe('(0.48, 0)');
  });
  it('more than 8 terms: the rest in one line', () => {
    const shape = SHAPES.donut;
    const many = Array.from({ length: 25 }, (_, i) => term(i + 1));
    const parts = termAverages(shape, many, 'u', 0, 3, 360);
    const w = whyTable(shape, 'u', 3, null, parts, pullOnLine(shape, many, 'u', 0, 3, 360).average);
    expect(w.rows).toHaveLength(8);
    expect(w.rows[0]!.name).toBe('1 × pattern 3');
    expect(w.more).toBe('and 17 more, each averaging to (0, 0)');
  });
});

describe('no private words', () => {
  it('no reader-facing string in src/pull/ contains "trip"', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const f of readdirSync(here)) {
      if (f.endsWith('.test.ts')) continue;
      const src = readFileSync(join(here, f), 'utf8');
      // every quoted string, template and JSX text: none may say "trip"
      const strings = src.match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<>{}]*</g) ?? [];
      for (const s of strings) expect(s, `${f}: ${s}`).not.toMatch(/\btrips?\b/i);
    }
  });
});

const term = (n: number, amount = 1, m = 0): Term => ({ id: `k${n}_${m}`, n, m, amount: { x: amount, y: 0 } });
const twoOne = [term(1, 2), term(3, 1)];
const say = (shapeId: keyof typeof SHAPES, terms: Term[], k: number, N: number | null, fixed = 108, axis: 'u' | 'v' = 'u') => {
  const shape = SHAPES[shapeId];
  const average = pullOnLine(shape, terms, axis, fixed, k, N ?? 360).average;
  return verdict({ shape, terms, axis, fixed, k, everyPosition: N === null, N: N ?? 4, average });
};

describe('the sentences', () => {
  it('says the clean cases plainly', () => {
    expect(say('donut', twoOne, 3, null).lead).toBe('Pattern 3 is in the donut: the average is (1, 0), length 1 at 0°. That is its amount.');
    expect(say('donut', twoOne, 2, null).lead).toBe('Pattern 2 is not in the donut: the average is (0, 0).');
  });
  it('names every pattern that lands on k with too few positions', () => {
    const v = say('donut', [term(1), term(3), term(5), term(7)], 3, 4);
    expect(v.notes.join(' ')).toContain('With 4 positions, pattern 7 looks the same as pattern 3 (7 = 3 + 4), so its amount comes out too.');
    expect(aliasSum(-1, 3, 4)).toBe('−1 = 3 − 4');
    expect(aliasSum(11, 3, 4)).toBe('11 = 3 + 2 × 4');
  });
  it('is honest about a line that does not join up, the sheet, and fading', () => {
    expect(say('donut', [term(2.5)], 3, null).lead).toContain('This is not an amount: the line does not join up (at 360° the turned-back pair is not back where it started).');
    expect(say('donut', twoOne, 2.5, null).notAmount).toBe(true);
    expect(say('sheet', twoOne, 3, null, 0.6).notes.join(' ')).toContain('once counts as once round (360°)');
    expect(say('disc', twoOne, 3, null, 0.7).notes.join(' ')).toContain('patterns fade towards the centre');
    expect(say('sphere', twoOne, 1, null, 60).notes.join(' ')).toContain('patterns fade towards the poles');
    expect(say('disc', twoOne, 3, null, 64, 'v').notAmount).toBe(true);
  });
  it('gives the reason when taking out is not offered', () => {
    expect(blockWords('nothing', SHAPES.donut, 'u', 2)).toBe('Nothing to take out: pattern 2 is not in the donut.');
  });
});
