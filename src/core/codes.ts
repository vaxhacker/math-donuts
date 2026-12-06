/* Codes for the list (SPEC.md section 48.1): "scramble them with an encoding". A code looks at what a
   whole number leaves on division by its divisor and gives either a direction to turn that row by,
   or "out of the list". Five of them (÷ 3, 4, 5, 7, 8) are Dirichlet characters: the value of a
   product is the product of the values. "Every second number flipped" (÷ 2) is not one (2 × 2 = 4
   is flipped, but flipped twice would be in step), and its maths says so. */

import { cis, type Pair } from './pair';

export type CodeId = 'flip2' | 'mod3' | 'mod4' | 'mod5' | 'mod7' | 'mod8';

export interface Code {
  id: CodeId;
  divisor: number;
  /** For each remainder 0 … divisor − 1: the turn in degrees, or null for "out of the list". */
  turns: (number | null)[];
  /** Is it a Dirichlet character (value of a product = product of the values)? */
  character: boolean;
}

export const CODES: Record<CodeId, Code> = {
  flip2: { id: 'flip2', divisor: 2, turns: [180, 0], character: false },
  mod3: { id: 'mod3', divisor: 3, turns: [null, 0, 180], character: true },
  mod4: { id: 'mod4', divisor: 4, turns: [null, 0, null, 180], character: true },
  mod5: { id: 'mod5', divisor: 5, turns: [null, 0, 90, 270, 180], character: true },
  mod7: { id: 'mod7', divisor: 7, turns: [null, 0, 120, 60, 240, 300, 180], character: true },
  mod8: { id: 'mod8', divisor: 8, turns: [null, 0, null, 180, null, 180, null, 0], character: true },
};

/** The divisors the list's Code control steps through, in order. */
export const CODE_DIVISORS = [2, 3, 4, 5, 7, 8] as const;
export const CODE_IDS: CodeId[] = ['flip2', 'mod3', 'mod4', 'mod5', 'mod7', 'mod8'];

export function codeByDivisor(q: number): Code {
  return Object.values(CODES).find((c) => c.divisor === q) ?? CODES.mod4;
}

const isWholeN = (n: number): boolean => Math.abs(n - Math.round(n)) < 1e-9;

/** What n leaves on division by q, 0 … q − 1 (also for n below 0). */
export function remainder(n: number, q: number): number {
  const r = Math.round(n) % q;
  return r < 0 ? r + q : r;
}

/** The code's turn for whole number n in degrees, or null where it puts n out of the list.
 *  A number that is not whole is not coded: turn 0. */
export function codeTurn(code: Code, n: number): number | null {
  if (!isWholeN(n)) return 0;
  return code.turns[remainder(n, code.divisor)] ?? null;
}

/** The code's value for n as a pair: length 1 at its turn, or (0, 0) for "out". */
export function codeValue(code: Code, n: number): Pair {
  const d = codeTurn(code, n);
  return d === null ? { x: 0, y: 0 } : cis(d);
}
