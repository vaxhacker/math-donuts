/* Operations on everything in the shape ("functions"). Each is a pure function from a list of terms
   to a new list, applied through the store's setTerms. Amounts may come out as pairs with a direction. */

import { cis, mul, lengthOf, type Pair } from './pair';
import { newTermId } from './presets';
import { fades, type Shape } from './shapes';
import type { Term } from './sum';
import { hundredth } from './limits';

export type OpId = 'shift' | 'times1' | 'divide1' | 'rate' | 'mirror' | 'instep' | 'smear' | 'scramble';

export interface Op {
  id: OpId;
  /** Menu text; may depend on the shape (its first coordinate's name and unit). */
  name(shape: Shape): string;
  /** One plain line saying what happens to the amounts and whole numbers. */
  says(shape: Shape): string;
  apply(terms: Term[]): Term[];
}

/** The shift is 30° of the pattern: on an angle that is 30°; on a distance 0 to 1 it is one twelfth. */
export const SHIFT_DEG = 30;

const clean = (p: Pair): Pair => ({
  x: Math.abs(p.x) < 1e-12 ? 0 : p.x,
  y: Math.abs(p.y) < 1e-12 ? 0 : p.y,
});

/** Add together terms with the same whole numbers, and drop terms whose amount is (0, 0). Every
 *  number is kept to its hundredth first (0.1 + 1 − 1 is 0.1 again, not 0.10000000000000009). */
export function combine(terms: Term[]): Term[] {
  const out: Term[] = [];
  for (const t0 of terms) {
    const t = { ...t0, n: hundredth(t0.n), m: hundredth(t0.m) };
    const same = out.find((o) => o.n === t.n && o.m === t.m);
    if (same) same.amount = clean({ x: same.amount.x + t.amount.x, y: same.amount.y + t.amount.y });
    else out.push({ ...t, amount: clean(t.amount) });
  }
  return out.filter((t) => lengthOf(t.amount) > 1e-9);
}

/** Shift the whole picture forward along the first coordinate: new value at u = old value at u − 30°.
 *  Each amount turns by −n × 30°. */
export function shiftAlong(terms: Term[], deg = SHIFT_DEG): Term[] {
  return combine(terms.map((t) => ({ ...t, amount: mul(t.amount, cis(-t.n * deg)) })));
}

/** Multiply by pattern 1: every whole number goes up by 1. */
export function timesPattern1(terms: Term[]): Term[] {
  return combine(terms.map((t) => ({ ...t, n: t.n + 1 })));
}

/** Divide by pattern 1: every whole number goes down by 1. */
export function dividePattern1(terms: Term[]): Term[] {
  return combine(terms.map((t) => ({ ...t, n: t.n - 1 })));
}

/** Rate of change along the first coordinate: each amount is multiplied by the pair (0, n).
 *  Pattern 0 does not change along the coordinate, so it drops out. */
export function rateOfChange(terms: Term[]): Term[] {
  return combine(terms.map((t) => ({ ...t, amount: mul(t.amount, { x: 0, y: t.n }) })));
}

/** Mirror the first coordinate: every whole number n changes sign. */
export function mirror(terms: Term[]): Term[] {
  return combine(terms.map((t) => ({ ...t, n: t.n === 0 ? 0 : -t.n })));
}

/** "Starts at" is stepped by hand in steps of 15° (SPEC 40); Smear turns pattern n by n × n of them. */
export const START_STEP = 15;

/** Smear (SPEC 40): pattern n's amount turns by a further n × n × 15°, so the patterns no longer all
 *  start at the same direction. The lengths stay. */
export function smear(terms: Term[], deg = START_STEP): Term[] {
  return combine(terms.map((t) => ({ ...t, amount: mul(t.amount, cis(t.n * t.n * deg)) })));
}

/** Run (SPEC 41): Shift or Smear done steadily. A run on Shift turns pattern n by −n × 30° a second
 *  (once round the hole in 12 seconds); a run on Smear turns it by n² × 15° a second (every whole
 *  pattern is back where it started after 24 seconds). */
export type RunKind = 'shift' | 'smear';
export const RUN_DEG_PER_S: Record<RunKind, number> = { shift: SHIFT_DEG, smear: START_STEP };

/** The list `deg` into a run: each term of `base` turned by −n × deg (Shift) or n² × deg (Smear).
 *  Worked out from the list as it was when Run was pressed, so no error builds up step after step.
 *  Ids, whole numbers and lengths stay, and nothing is merged or dropped. */
export function runList(base: Term[], kind: RunKind, deg: number): Term[] {
  return base.map((t) => {
    const turn = kind === 'shift' ? -t.n * deg : t.n * t.n * deg;
    return { ...t, amount: clean(mul(t.amount, cis(turn))) };
  });
}

/** In step (SPEC 40): every amount turned back to 0°; each keeps its length. */
export function inStep(terms: Term[]): Term[] {
  // rounded to 12 places, so a length that was 1 before a Smear is exactly 1 again
  return combine(terms.map((t) => ({ ...t, amount: { x: Math.round(lengthOf(t.amount) * 1e12) / 1e12, y: 0 } })));
}

/** Scramble's code (SPEC 40): pattern n is turned by 15° × (n² mod 23), with n rounded to a whole
 *  number: 0° to 330°. (A code that only looks at n mod 24, as the first one did, gives every prime
 *  above 3 the same turn, because such a prime squared always leaves 1 on division by 24; 23 does
 *  not divide 360 ÷ 15, so this one tells them apart.) */
export function scrambleTurn(n: number): number {
  const r = Math.round(n);
  return START_STEP * ((r * r) % 23);
}

/** Scramble (SPEC 40): every amount turned by the fixed code; the lengths stay. */
export function scramble(terms: Term[]): Term[] {
  return combine(terms.map((t) => ({ ...t, amount: mul(t.amount, cis(scrambleTurn(t.n))) })));
}

/** Fresh ids, so the 3D view eases the new list in as new terms. */
export function withNewIds(terms: Term[]): Term[] {
  return terms.map((t) => ({ ...t, id: newTermId() }));
}

export const OPS: Op[] = [
  {
    id: 'shift',
    name: (s) => `Shift ${s.u.plain} by ${s.u.unit === '°' ? '30°' : 'one twelfth'}`,
    says: () => 'Each amount turns by −30° for every 1 in its whole number. The picture slides along.',
    apply: (t) => shiftAlong(t),
  },
  {
    id: 'times1',
    name: (s) => (fades(s) ? 'Every whole number up by 1' : 'Multiply by pattern 1'),
    says: (s) => (fades(s)
      ? 'Every whole number goes up by 1, amounts stay. On this shape that is multiplying by pattern 1’s pair only while no whole number is below 0.'
      : 'Every whole number goes up by 1. The amounts stay. This is multiplying every stored pair by pattern 1’s pair.'),
    apply: timesPattern1,
  },
  {
    id: 'divide1',
    name: (s) => (fades(s) ? 'Every whole number down by 1' : 'Divide by pattern 1'),
    says: (s) => (fades(s)
      ? 'Every whole number goes down by 1, amounts stay. On this shape that is dividing by pattern 1’s pair only while every whole number is still 0 or more afterwards.'
      : 'Every whole number goes down by 1. The amounts stay. This is dividing every stored pair by pattern 1’s pair.'),
    apply: dividePattern1,
  },
  {
    id: 'rate',
    name: (s) => `Rate of change ${s.u.plain}`,
    says: (s) => 'Each amount is multiplied by its own whole number n and turned 90°: that is, multiplied by the pair (0, n). Pattern 0 gets × 0 and drops out.'
      + (s.u.wraps ? '' : ' Here going once across counts as going once round.'),
    apply: rateOfChange,
  },
  {
    id: 'mirror',
    name: (s) => `Mirror ${s.u.plain}`,
    says: () => 'Every whole number n changes sign. The amounts stay.',
    apply: mirror,
  },
  // SPEC 40: the same numbers, put in with different starts
  {
    id: 'instep',
    name: () => 'In step',
    says: () => 'Every pattern starts at 0° again. The lengths stay.',
    apply: inStep,
  },
  {
    id: 'smear',
    name: () => 'Smear',
    says: () => `Pattern n is turned by a further n × n × ${START_STEP}°. The lengths stay.`,
    apply: (t) => smear(t),
  },
  {
    id: 'scramble',
    name: () => 'Scramble',
    says: () => `Pattern n is turned by ${START_STEP}° × (n × n mod 23). The lengths stay.`,
    apply: scramble,
  },
];

/** What of a row an operation changes: the list's buttons are laid out by it, one line for each of
 *  the three things a row holds. (Rate of change multiplies the amount by the number and also adds
 *  90° to the phase; it is filed under the amount.) */
export type RowPart = 'number' | 'amount' | 'start';
export const OP_CHANGES: Record<OpId, RowPart> = {
  times1: 'number', divide1: 'number', mirror: 'number',
  rate: 'amount',
  shift: 'start', smear: 'start', instep: 'start', scramble: 'start',
};

/** The name in front of each line of buttons: which of the three things in a row they change. */
export const ROW_PART_WORDS: Record<RowPart, string> = { number: 'all numbers', amount: 'all amounts', start: 'all phases' };

/** The words on each operation's button (one place, so the list, its slot and the guides agree):
 *  `name`, then `does`: what it does to every row, in the row's own words, read after the line's
 *  name ("all phases": "Smear: + number² × 15°"). `full` is the button named where it stands alone
 *  (the slot's line, a guide's "Press …"). Shift's name is the shape's own, the same on every spread
 *  (core/spreads.ts `stripesShiftName`); the one here is the donut's. */
export const OP_WORDS: Record<OpId, { name: string; does: string; full: string }> = {
  times1: { name: '+ 1', does: '', full: 'all numbers + 1' },
  divide1: { name: '− 1', does: '', full: 'all numbers − 1' },
  mirror: { name: 'Mirror', does: '× −1', full: 'Mirror' },
  rate: { name: 'Rate of change', does: '× number, phase + 90°', full: 'Rate of change' },
  shift: { name: `Shift ${SHIFT_DEG}°`, does: `− number × ${SHIFT_DEG}°`, full: `Shift ${SHIFT_DEG}°` },
  // (what comes of it; its sum, "phase + number × number × 15°", has no room on the button: it is in
  // the line under the list)
  smear: { name: 'Smear', does: 'out of step', full: 'Smear' },
  // (said as what it does, "all to 0°", so that it reads as a button and not as a reading)
  instep: { name: 'In step', does: 'all to 0°', full: 'In step' },
  scramble: { name: 'Scramble', does: 'random', full: 'Scramble' },
};

/* ---------- SPEC 48: Code and Soften the end (applied through the store's applyRule, one Undo) ---------- */
// (imported here, at the end, so this round's three-way merge of ops.ts stays one block)
// eslint-disable-next-line import/first
import { CODES, codeValue, type CodeId } from './codes';

/** Code ÷ q (SPEC 48.1): each row's amount × the code's value for its whole number: turned by the
 *  code's direction, or out of the list (amount (0, 0), so the row goes). A number that is not whole
 *  is left as it is. */
export function code(terms: Term[], id: CodeId): Term[] {
  const c = CODES[id];
  return combine(terms.map((t) => ({ ...t, amount: mul(t.amount, codeValue(c, t.n)) })));
}

/** How many of the largest numbers "Soften the end" brings down (SPEC 48.2). */
export const SOFTEN_ROWS = 12;

/** Soften the end (SPEC 48.2): the amounts of the twelve largest whole numbers present fall in even
 *  steps, 12 ÷ 13 of the amount for the twelfth largest down to 1 ÷ 13 for the largest; the
 *  directions stay. */
export function softenEnd(terms: Term[]): Term[] {
  const ns = [...new Set(terms.filter((t) => lengthOf(t.amount) > 1e-12).map((t) => t.n))].sort((a, b) => b - a).slice(0, SOFTEN_ROWS);
  const k = ns.length;
  return combine(terms.map((t) => {
    const i = ns.indexOf(t.n);
    return i < 0 ? { ...t } : { ...t, amount: { x: (t.amount.x * (i + 1)) / (k + 1), y: (t.amount.y * (i + 1)) / (k + 1) } };
  }));
}
