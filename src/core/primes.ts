/* Primes and the number chart (SPEC.md section 23.1). Pure: a change is a function from a list of
   terms to a new list. A term it does not touch keeps its object, so a list row or a chart cell that
   did not change does not draw again. (The chart's rules were cut with their panel, 2026-12-01: they
   are in mothball/src/core/primes.ts.)

   Words: a prime is a whole number above 1 that only 1 and itself divide (0, 1 and every number
   below 0 are not prime). The chart shows the whole numbers 0 to 99 with second number 0. */

import { lengthOf } from './pair';
import { newTermId } from './presets';
import { isWhole, type Term } from './sum';

/** The chart's numbers run from 0 to CHART_MAX. */
export const CHART_MAX = 99;
/** "Multiples of k": k is set from K_MIN to K_MAX (src/numbers/state.ts keeps it). */
export const K_MIN = 2;
export const K_MAX = 50;
/** The one − / + number of the cut rules ran from 1 to 99 (src/numbers/state.ts keeps it). */
export const LEVEL_MIN = 1;
export const LEVEL_MAX = 99;

export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n < 4) return true;
  if (n % 2 === 0) return false;
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return true;
}

/** Every prime from 2 up to n, in order. */
export function primesUpTo(n: number): number[] {
  const out: number[] = [];
  for (let k = 2; k <= n; k++) if (isPrime(k)) out.push(k);
  return out;
}

/** The primes that multiply to n, smallest first, with repeats: 64 → [2, 2, 2, 2, 2, 2].
 *  A prime gives itself; 0, 1, numbers below 0 and numbers that are not whole give []. */
export function factorise(n: number): number[] {
  if (!Number.isInteger(n) || n < 2) return [];
  const out: number[] = [];
  let r = n;
  for (let d = 2; d * d <= r; d++) while (r % d === 0) { out.push(d); r /= d; }
  if (r > 1) out.push(r);
  return out;
}

/** Every whole number from 1 to n that divides n, smallest first: 12 → [1, 2, 3, 4, 6, 12]. */
export function divisors(n: number): number[] {
  if (!Number.isInteger(n) || n < 1) return [];
  const out: number[] = [];
  for (let d = 1; d <= n; d++) if (n % d === 0) out.push(d);
  return out;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "six numbers"; past twelve, digits. */
const howMany = (c: number) => `${WORDS[c] ?? String(c)} number${c === 1 ? '' : 's'}`;
/** "1, 2 and 3" */
export function andList(ns: number[]): string {
  if (ns.length <= 1) return ns.join('');
  return `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`;
}

/** One line about a number on the chart: what it is made of, and what divides it.
 *  "12 = 2 × 2 × 3. Divided by 1, 2, 3, 4, 6 and 12: six numbers." */
export function numberLine(n: number): string {
  if (n === 0) return '0 is a multiple of every number';
  if (n === 1) return '1 is divided by 1 only.';
  const f = factorise(n);
  const d = divisors(n);
  const made = f.length === 1 ? `${n} is prime` : `${n} = ${f.join(' × ')}`;
  return `${made}. Divided by ${andList(d)}: ${howMany(d.length)}.`;
}

/** Can the chart show this term: a whole number 0 to 99 with second number 0. */
export const onChart = (t: Term): boolean => t.m === 0 && isWhole(t.n) && t.n >= 0 && t.n <= CHART_MAX;

/** Is this term in the shape as far as the chart is concerned (its amount is not 0)? */
const counts = (t: Term): boolean => lengthOf(t.amount) > 1e-9;

/** The numbers 0 to 99 that are in the shape now, each with its term. */
export function chartTerms(terms: Term[]): Map<number, Term> {
  const out = new Map<number, Term>();
  for (const t of terms) if (onChart(t) && counts(t) && !out.has(t.n)) out.set(t.n, t);
  return out;
}

const fresh = (n: number): Term => ({ id: newTermId(), n, m: 0, amount: { x: 1, y: 0 } });

/** Put n in at amount 1 (on = true) or take it out (on = false). Nothing else changes. */
export function setNumber(terms: Term[], n: number, on: boolean): Term[] {
  const has = terms.some((t) => t.m === 0 && t.n === n && counts(t));
  if (on === has) return terms;
  if (!on) return terms.filter((t) => !(t.m === 0 && t.n === n));
  // A term for n with amount 0 is put back to 1 where it stands; otherwise n goes in at its place in
  // number order among the chart's numbers.
  const zero = terms.findIndex((t) => t.m === 0 && t.n === n);
  if (zero >= 0) return terms.map((t, i) => (i === zero ? { ...t, amount: { x: 1, y: 0 } } : t));
  return insertInOrder(terms, [fresh(n)]);
}

/** Add new chart terms so the chart's numbers stay in number order: each goes in front of the first
 *  chart term with a larger number (terms the chart cannot show keep their places). */
function insertInOrder(terms: Term[], add: Term[]): Term[] {
  if (add.length === 0) return terms;
  const sorted = [...add].sort((a, b) => a.n - b.n);
  const out: Term[] = [];
  let j = 0;
  for (const t of terms) {
    if (onChart(t)) while (j < sorted.length && sorted[j]!.n < t.n) out.push(sorted[j++]!);
    out.push(t);
  }
  while (j < sorted.length) out.push(sorted[j++]!);
  return out;
}
