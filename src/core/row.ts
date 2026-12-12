/* One row of the list as the reader sees it (SPEC.md section 57): one whole number, its amount (the
   amount's length, to 2 decimals) and "starts at" (its direction, to 0.1°). A preset's amounts are made
   with `rowAmount` too, so the list a preset loads is exactly the list its rows show. */

import { cis, scale, lengthOf, directionOf, type Pair } from './pair';
import { fmtNum, fmtDeg } from './format';
import { START_STEP } from './ops';

/** The most an amount is by hand. */
export const ROW_AMOUNT_MAX = 3;

/** The title of the panel a number is added from, which says what kind of number joins up on the
 *  shape: "Add a whole number"; on the Möbius strip half numbers join up too; on the flat sheet
 *  nothing wraps, so any number does. (One place: the panel and the guides' "Press …" both print it.) */
export const addTitle = (n: 'whole' | 'any' | 'half'): string =>
  (n === 'whole' ? 'Add a whole number' : n === 'half' ? 'Add a whole or half number' : 'Add a number');

export const round2 = (v: number): number => Math.round(v * 100) / 100 || 0;
export const round1 = (v: number): number => Math.round(v * 10) / 10 || 0;

/** The amount of length `len` that starts at `deg` degrees. */
export function rowAmount(len: number, deg: number): Pair {
  return len <= 1e-9 ? { x: 0, y: 0 } : scale(cis(deg), len);
}

/** An amount made into one a row shows: length to 2 decimals, direction to 0.1° (360° is 0°). */
export function toRow(a: Pair): Pair {
  const d = round1(directionOf(a) ?? 0);
  return rowAmount(round2(lengthOf(a)), d >= 360 ? d - 360 : d);
}

/** The texts the row shows. */
export const amountText = (a: Pair): string => fmtNum(lengthOf(a));
export const startText = (a: Pair): string => fmtDeg(directionOf(a) ?? 0);

/** A press on a number that is in already (a key, a drop, Add): its amount's length + 1, to at most
 *  3, its phase kept; an amount already at 3 or more (an operation can make one longer) stays as it
 *  is. The key's line says what a press gives from this same sum. */
export function amountPlusOne(a: Pair): Pair {
  const len = lengthOf(a);
  if (len >= ROW_AMOUNT_MAX - 1e-9) return a;
  const next = Math.min(ROW_AMOUNT_MAX, len + 1);
  if (len < 1e-12 || (Math.abs(a.y) < 1e-12 && a.x >= 0)) return { x: next, y: 0 };
  return { x: (a.x / len) * next, y: (a.y / len) * next };
}

/** − and + on the amount: 0 … 3 by 0.5; from between steps, to the next step that way. */
export const amountDown = (x: number): number => Math.max(0, Math.ceil(x / 0.5 - 1e-9) * 0.5 - 0.5);
export const amountUp = (x: number): number => Math.min(ROW_AMOUNT_MAX, Math.floor(x / 0.5 + 1e-9) * 0.5 + 0.5);

/** − and + on "starts at": 0° … 345° by 15°, wrapping; from between steps, to the next step that way. */
export function startStep(d: number, by: 1 | -1): number {
  const k = by > 0 ? Math.floor(d / START_STEP + 1e-6) + 1 : Math.ceil(d / START_STEP - 1e-6) - 1;
  const n = 360 / START_STEP;
  return (((k % n) + n) % n) * START_STEP;
}
