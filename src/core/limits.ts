/* Limits every part agrees on (SPEC.md section 23). */

/** Whole numbers the reader can put in a shape, or pull out of it, run from −NUMBER_LIMIT to
 *  NUMBER_LIMIT. Every picture, figure and sound must stay true for the whole range: a part that
 *  cannot draw a number truthfully says so in one line on the figure; it never draws a wrong picture. */
export const NUMBER_LIMIT = 99;

/** A number as the list keeps it: to the nearest hundredth, never −0. Every number typed, and every
 *  number an operation makes, is kept this way, so two equal numbers are one row. */
export const hundredth = (v: number): number => Math.round(v * 100) / 100 || 0;

/** The largest length an amount may have. An operation that would make one longer (Rate of change,
 *  pressed again and again) is refused: past it the picture's numbers lose their precision. */
export const AMOUNT_LIMIT = 1e6;
/** A length this far past AMOUNT_LIMIT (one part in a billion) is rounding, not growth: turning an
 *  amount of exactly 1 000 000 gives 1 000 000.0000000001. */
const AMOUNT_HAIR = 1e-9;

/** THE check every change of the list that the reader did not type makes (an operation, the shelf put
 *  back): every number within ±NUMBER_LIMIT, every amount at most AMOUNT_LIMIT (one a hair past it is
 *  brought back to it exactly). Gives the list to keep, or why it is refused (then nothing changes). */
export function checkTerms<T extends { n: number; amount: { x: number; y: number } }>(terms: T[]): { ok: true; terms: T[] } | { ok: false; why: string } {
  if (terms.some((t) => !(Math.abs(t.n) <= NUMBER_LIMIT))) return { ok: false, why: `a number would pass ${NUMBER_LIMIT}: the numbers go from −${NUMBER_LIMIT} to ${NUMBER_LIMIT}.` };
  let out = terms;
  for (let i = 0; i < terms.length; i++) {
    const t = terms[i]!, len = Math.hypot(t.amount.x, t.amount.y);
    if (len <= AMOUNT_LIMIT) continue;
    if (!(len <= AMOUNT_LIMIT * (1 + AMOUNT_HAIR))) return { ok: false, why: `an amount would pass ${AMOUNT_LIMIT}: too large to draw.` };
    if (out === terms) out = terms.slice();
    const k = AMOUNT_LIMIT / len;
    out[i] = { ...t, amount: { x: t.amount.x * k, y: t.amount.y * k } };
  }
  return { ok: true, terms: out };
}

/** Positions a drawn line needs for each time its fastest pattern goes round, so the line looks like
 *  the wave it is and not like a slower one. */
export const POSITIONS_PER_CYCLE = 12;

/** Mesh steps the 3D picture needs for each time its fastest pattern goes round. */
export const MESH_STEPS_PER_CYCLE = 8;
