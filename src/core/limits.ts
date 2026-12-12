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

/** Positions a drawn line needs for each time its fastest pattern goes round, so the line looks like
 *  the wave it is and not like a slower one. */
export const POSITIONS_PER_CYCLE = 12;

/** Mesh steps the 3D picture needs for each time its fastest pattern goes round. */
export const MESH_STEPS_PER_CYCLE = 8;
