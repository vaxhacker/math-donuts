/* The maths of a length or a direction worked out from the stored pair where you are now (SPEC.md
   sections 31 and 38), for a figure's maths opened in place under it: the right-triangle working
   with the numbers ("3 × 3 + 4 × 4 = 25, and 5 × 5 = 25"), how the direction is read from x and y,
   then the facts of the figure as short rows. Used by "Length along the line" and "Direction along
   the line". No kernel.

   Follows your position through `useSlowLive()` (20 times a second, exact when it stops), and is
   built only while the maths is open (section 18). */

import { memo } from 'react';
import { SHAPES, storedPair, fmtNum, lengthOf } from '../core';
import { useStore, useSpreadKey } from '../store';
import { useSlowLive } from '../ui/SlowLive';
import { Fx, type FxLine } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { directionWorking, lengthWorking } from './working';

export const PairMaths = memo(function PairMaths({ what, notes, unwrap }: {
  what: 'length' | 'direction';
  /** The figure's facts: [name, what is done]. */
  notes: [string, string][];
  /** Direction along a line: the unwrapping lines too. */
  unwrap?: boolean;
}) {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  useSpreadKey();
  const live = useSlowLive();
  const p = storedPair(shape, terms, live.u, live.v);
  const len: FxLine[] = [
    { id: 'p', name: 'pair', formula: <>the stored pair at the white dot</>, value: `(${fmtNum(p.x)}, ${fmtNum(p.y)})` },
    { id: 'lr', name: 'length', formula: <>√(x × x + y × y) <span className="mu-say">(the number that, times itself, gives x × x + y × y)</span></> },
    { id: 'ln', name: 'length', ink: 'c', formula: <>{lengthWorking(p)}</>, value: fmtNum(lengthOf(p)) },
  ];
  const dir: FxLine[] = [
    { id: 'p', name: 'pair', formula: <>the stored pair at the white dot</>, value: `(${fmtNum(p.x)}, ${fmtNum(p.y)})` },
    { id: 'dr', name: 'direction', formula: <>the angle from (1, 0) round to the pair, anticlockwise, 0° to 360° <span className="mu-say">(its tan is y ÷ x; the signs of x and y say which quarter)</span></> },
    { id: 'dn', name: 'direction', ink: 'c', formula: <>{directionWorking(p)}</> },
    ...(unwrap ? [
      { id: 'ur', name: 'unwrapped', formula: <>add up the change from each position to the next, each taken the short way (−180° to 180°)</> },
      { id: 'tr', name: 'times round', formula: <>(last unwrapped − first) ÷ 360°</> },
    ] : []),
  ];
  return (
    <>
      {what === 'length'
        ? <Fx nameWidth={9} title="Length: the long side of a right-angled triangle with sides x and y (Pythagoras)" lines={len} />
        : <Fx nameWidth={11} title="Direction: the angle of the pair, read from x and y (atan2)" lines={dir} />}
      <MathsNotes items={notes} />
    </>
  );
});
