/* The maths of the number chart (SPEC.md sections 31, 33.3), drawn in the maths box: for the number
   last pointed at on the chart (12 before any), the working behind "prime", behind what divides it,
   and behind what it is made of, tried one by one exactly as src/core/primes.ts does it; then the
   shade its cell gets. Reads the stores itself (it lives in the panel's title bar). No kernel. */

import type { ReactNode } from 'react';
import { fmtNum, lengthOf, type Pair } from '../core';
import { divisors, factorise, isPrime } from '../core/primes';
import { useStore } from '../store';
import { Fx, type FxLine } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { usePointedCell } from './state';

/** "97 ÷ 2 = 48 r 1" */
const div = (n: number, d: number) => `${n} ÷ ${d} = ${Math.floor(n / d)} r ${n % d}`;
const say = (s: ReactNode) => <span className="mu-say">{s}</span>;

/** The prime test as isPrime runs it: 2, then 3, 5, 7, 9 … while d × d ≤ n. */
function primeLines(n: number): FxLine[] {
  const rule: FxLine = { id: 'r', name: 'rule', formula: <>n ÷ d, d = 2, 3, 5, 7, 9 … while d × d ≤ n; prime if no remainder is 0</> };
  if (n < 2) return [rule, { id: 'v', name: 'tries', formula: say('below 2: not prime (a prime is above 1)'), value: 'not prime', ink: 'c' }];
  if (n < 4) return [rule, { id: 'v', name: 'tries', formula: say(`nothing to try: 2 × 2 is more than ${n}`), value: 'prime', ink: 'c' }];
  const tries: string[] = [];
  let found: number | null = null;
  if (n % 2 === 0) { tries.push(div(n, 2)); found = 2; }
  else {
    tries.push(div(n, 2));
    for (let d = 3; d * d <= n; d += 2) { tries.push(div(n, d)); if (n % d === 0) { found = d; break; } }
  }
  const next = 3 + 2 * (tries.length - 1);
  const end = found !== null ? `${found} goes in with remainder 0` : `no remainder is 0; next d = ${next}, ${next} × ${next} = ${next * next} is more than ${n}`;
  return [
    rule,
    { id: 't', name: 'tries', formula: <>{tries.map((t, i) => <span key={i} className="fx-term">{i ? '; ' : ''}{t}</span>)}</> },
    { id: 'v', name: 'so', formula: say(end), value: isPrime(n) ? 'prime' : 'not prime', ink: 'c' },
  ];
}

function countLines(n: number): FxLine[] {
  if (n === 0) return [{ id: 'r', name: 'rule', formula: say('0 ÷ d leaves remainder 0 for every d: every number divides 0, so 0 is not counted') }];
  const ds = divisors(n);
  return [
    { id: 'r', name: 'rule', formula: <>n ÷ d for every d from 1 to n; count remainder 0</> },
    { id: 'v', name: 'found', formula: <>remainder 0 for d = {ds.join(', ')}{n - ds.length ? `; the other ${n - ds.length} leave a remainder` : ''}</>, value: `${ds.length}`, ink: 'c' },
  ];
}

function madeLines(n: number): FxLine[] {
  if (n < 2) return [{ id: 'r', name: 'rule', formula: say(`${n} has no prime factors`) }];
  const f = factorise(n);
  const steps: string[] = [];
  let r = n;
  for (const p of f) { if (r === p) break; steps.push(`${r} ÷ ${p} = ${r / p}`); r /= p; }
  return [
    { id: 'r', name: 'rule', formula: <>divide by the smallest d that goes in, again and again</> },
    { id: 'v', name: 'steps', formula: <>{steps.length ? `${steps.join('; ')}; ${r} is left` : `nothing goes in: ${n} is left`}</>, value: f.join(' × '), ink: 'c' },
  ];
}

/** The shade a cell gets (Chart.tsx shadeOf), with the numbers. */
function shadeWords(n: number, a: Pair | undefined): string {
  if (!a || lengthOf(a) < 1e-9) return `${n} is not in the shape now: no shade`;
  const len = lengthOf(a);
  const step = len <= 1 + 1e-9 ? '1' : len <= 2 + 1e-9 ? '2' : len <= 4 + 1e-9 ? '3–4' : len <= 7 + 1e-9 ? '5–7' : '8+';
  const plain = Math.abs(a.y) < 1e-12 && a.x > 0;
  return `${n}: amount length ${fmtNum(len)}, shade “${step}”${plain ? '' : '; below 0 or with a direction, so the cell shows “…”'}`;
}

export function ChartMaths(): JSX.Element {
  const pointed = usePointedCell((s) => s.n);
  const n = pointed ?? 12;
  const amount = useStore((s) => s.terms.find((t) => t.m === 0 && t.n === n)?.amount);
  return (
    <>
      <Fx nameWidth={5} title={`Is ${n} prime? Trial division (r: the remainder)${pointed === null ? ' (12 until a number is pointed at)' : ''}`} lines={primeLines(n)} />
      <Fx nameWidth={5} title={`How many numbers divide ${n} (the number of divisors)`} lines={countLines(n)} />
      <Fx nameWidth={5} title={`What ${n} is made of (prime factorisation)`} lines={madeLines(n)} />
      <MathsNotes items={[
        ['Shade', <>the amount’s length goes into one of five steps, 1, 2, 3–4, 5–7 and 8+, so many amounts share a shade. {shadeWords(n, amount)}</>],
        ['Cut short', 'only 0 to 99 are on the chart; the other numbers are in the list'],
      ]} />
    </>
  );
}
