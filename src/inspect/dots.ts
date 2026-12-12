/* The names of the dots, one for each, used by the Position and Measure panels and their maths: the
   white dot (the reader's own), the hollow dot (the far end of "Between two positions") and the
   travelling dot (the one that runs along the measured path or round the loop). */

export type DotName = 'white' | 'hollow' | 'travelling';

/** Each dot's name on its own ("hollow dot": a label, a legend), and with "the" before it. */
export const DOT_WORD: Record<DotName, string> = { white: 'white dot', hollow: 'hollow dot', travelling: 'travelling dot' };
export const DOT_NAME: Record<DotName, string> = { white: `the ${DOT_WORD.white}`, hollow: `the ${DOT_WORD.hollow}`, travelling: `the ${DOT_WORD.travelling}` };

/** Which dot the Position panel's three readings are read at. Measure off: the white dot. Between two
 *  positions: the hollow dot while the travelling dot rests on it (as it does until it is run), the
 *  white dot at the other end, the travelling dot on the way. Round a loop: the travelling dot. */
export function readAt(measure: 'off' | 'between' | 'loop', loopT: number): DotName {
  if (measure === 'off') return 'white';
  if (measure === 'between') return loopT >= 1 - 1e-9 ? 'hollow' : loopT <= 1e-9 ? 'white' : 'travelling';
  return 'travelling';
}
