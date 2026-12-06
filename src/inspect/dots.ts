/* The names of the dots, one for each, used by the Position and Measure panels and their maths: the
   white dot (the reader's own), the hollow dot (the far end of "Between two positions") and the
   travelling dot (the one that runs along the measured path or round the loop). */

export type DotName = 'white' | 'hollow' | 'travelling';

export const DOT_NAME: Record<DotName, string> = { white: 'the white dot', hollow: 'the hollow dot', travelling: 'the travelling dot' };

/** Which dot the Position panel's three readings are read at. Measure off: the white dot. Between two
 *  positions: the hollow dot while the travelling dot rests on it (as it does until it is run), the
 *  white dot at the other end, the travelling dot on the way. Round a loop: the travelling dot. */
export function readAt(measure: 'off' | 'between' | 'loop', loopT: number): DotName {
  if (measure === 'off') return 'white';
  if (measure === 'between') return loopT >= 1 - 1e-9 ? 'hollow' : loopT <= 1e-9 ? 'white' : 'travelling';
  return 'travelling';
}
