import { describe, expect, it } from 'vitest';
import { isPrime, primesUpTo, factorise, numberLine, chartTerms, setNumber, divisors } from './primes';
import type { Term } from './sum';

// (the tests of the chart's rules went with them, 2026-12-01: mothball/src/core/primes.test.ts)

const PRIMES_97 = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
let id = 0;
const T = (n: number, amount = 1, m = 0, y = 0): Term => ({ id: `x${++id}`, n, m, amount: { x: amount, y } });
const opening = () => [T(1, 2), T(3, 1)];
const nums = (terms: Term[]) => [...chartTerms(terms).keys()].sort((a, b) => a - b);

describe('primes', () => {
  it('isPrime: whole numbers above 1 that only 1 and themselves divide', () => {
    expect([0, 1, 2, 3, 4, 9, 91, 97].map(isPrime)).toEqual([false, false, true, true, false, false, false, true]);
    expect(isPrime(-7)).toBe(false);
    expect(isPrime(2.5)).toBe(false);
  });
  it('primesUpTo(97) is the 25 primes', () => {
    expect(primesUpTo(97)).toEqual(PRIMES_97);
    expect(primesUpTo(1)).toEqual([]);
  });
  it('factorise lists primes with repeats', () => {
    expect(factorise(91)).toEqual([7, 13]);
    expect(factorise(64)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(factorise(97)).toEqual([97]);
    expect(factorise(1)).toEqual([]);
    expect(factorise(0)).toEqual([]);
    for (let n = 2; n <= 99; n++) expect(factorise(n).reduce((a, b) => a * b, 1)).toBe(n);
  });
  it('the line under the chart', () => {
    expect(numberLine(12)).toBe('12 = 2 × 2 × 3. Divided by 1, 2, 3, 4, 6 and 12: six numbers.');
    expect(numberLine(97)).toBe('97 is prime. Divided by 1 and 97: two numbers.');
    expect(numberLine(91)).toBe('91 = 7 × 13. Divided by 1, 7, 13 and 91: four numbers.');
    expect(numberLine(1)).toBe('1 is divided by 1 only.');
    expect(numberLine(0)).toBe('0 is a multiple of every number');
  });
  it('divisors', () => {
    expect(divisors(12)).toEqual([1, 2, 3, 4, 6, 12]);
    expect(divisors(1)).toEqual([1]);
    expect(divisors(0)).toEqual([]);
  });
});

describe('the chart', () => {
  it('setNumber puts in at amount 1 or takes out; an amount 0 term counts as out', () => {
    const t = setNumber(opening(), 2, true);
    expect(t.map((x) => x.n)).toEqual([1, 2, 3]);
    expect(setNumber(t, 1, false).map((x) => x.n)).toEqual([2, 3]);
    const z = [T(5, 0)];
    expect(nums(z)).toEqual([]);
    expect(setNumber(z, 5, true)[0]!.amount.x).toBe(1);
    expect(setNumber(z, 5, true).length).toBe(1);
  });
});
