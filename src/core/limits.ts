/* Limits every part agrees on (SPEC.md section 23). */

/** Whole numbers the reader can put in a shape, or pull out of it, run from −NUMBER_LIMIT to
 *  NUMBER_LIMIT. Every picture, figure and sound must stay true for the whole range: a part that
 *  cannot draw a number truthfully says so in one line on the figure; it never draws a wrong picture. */
export const NUMBER_LIMIT = 99;

/** Positions a drawn line needs for each time its fastest pattern goes round, so the line looks like
 *  the wave it is and not like a slower one. */
export const POSITIONS_PER_CYCLE = 12;

/** Mesh steps the 3D picture needs for each time its fastest pattern goes round. */
export const MESH_STEPS_PER_CYCLE = 8;
