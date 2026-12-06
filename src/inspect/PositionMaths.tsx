/* The maths of the Position panel, for the box at the top (SPEC.md sections 31, 33.3 and 35): the
   stored pair added up from the terms, its length (Pythagoras) and its direction (atan2), with the
   numbers where you are now; between two positions, the angle between the two pairs. No kernel.

   Lives in the panel's title bar (PanelMaths), so it reads the stores itself. Follows your position
   through `useSlowLive()` (at most 20 times a second, exact when it stops: section 18). */

import { SHAPES, storedPair, lengthOf, directionOf, fmtNum, fmtDeg, fmtCoord, turnBetween } from '../core';
import { useStore, useSpreadKey } from '../store';
import { useSlowLive } from '../ui/SlowLive';
import { Fx } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { directionWorking, lengthWorking } from '../views/working';
import { DOT_NAME, readAt } from './dots';

const pairText = (p: { x: number; y: number }) => `(${fmtNum(p.x)}, ${fmtNum(p.y)})`;

export function PositionMaths(): JSX.Element {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  useSpreadKey();
  const measure = useStore((s) => s.measure);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const live = useSlowLive();
  const p = storedPair(shape, terms, live.u, live.v);
  const where = `${shape.u.short} = ${fmtCoord(live.u, shape.u.unit)}, ${shape.v.short} = ${fmtCoord(live.v, shape.v.unit)}`;
  // (the same name as the heading over the three readings in the panel)
  const at = `at ${DOT_NAME[readAt(measure, useStore((s) => s.loopT))]}`;
  const between = measure === 'between';
  let angle: JSX.Element | null = null;
  if (between) {
    const pa = storedPair(shape, terms, probe.u, probe.v), pb = storedPair(shape, terms, probe2.u, probe2.v);
    const da = directionOf(pa), db = directionOf(pb);
    angle = (
      <Fx title="Angle between the two pairs (on the graph paper)" nameWidth={7}
        lines={[
          { id: 'r', name: 'angle', formula: <>hollow dot’s direction − white dot’s, the short way (−180° to 180°)</> },
          {
            id: 'n', name: 'angle', ink: 'c',
            formula: da === null || db === null ? <>a pair is (0, 0): no direction</> : <>{fmtDeg(db)} − {fmtDeg(da)}</>,
            value: da === null || db === null ? 'none' : `${fmtNum(turnBetween(da, db), 1)}°`,
          },
        ]} />
    );
  }
  return (
    <>
      <Fx title={`Stored pair ${at} (a sum of terms)`} nameWidth={6}
        lines={[
          { id: 'r', name: '(x, y)', formula: <>term 1 + term 2 + … , each worked out at {where}</> },
          { id: 'n', name: '(x, y)', ink: 'c', formula: <>{terms.length ? `${terms.length} term${terms.length === 1 ? '' : 's'} added` : 'nothing in the list'}</>, value: pairText(p) },
        ]} />
      <Fx title="Length (Pythagoras)" nameWidth={6}
        lines={[
          { id: 'r', name: 'length', formula: <>√(x × x + y × y)</> },
          { id: 'n', name: 'length', ink: 'c', formula: <>{lengthWorking(p)}</>, value: fmtNum(lengthOf(p)) },
        ]} />
      <Fx title="Direction (atan2)" nameWidth={9}
        lines={[
          { id: 'r', name: 'direction', formula: <>angle from (1, 0) round to (x, y), anticlockwise, 0° to 360°; tan = y ÷ x, the signs of x and y give the quarter</> },
          { id: 'n', name: 'direction', ink: 'c', formula: <>{directionWorking(p)}</> },
        ]} />
      {angle}
      <MathsNotes items={[
        ['√', 'the number that, times itself, gives what is inside'],
        ['terms', 'each term is written out in the formula line at the top of the page'],
        ['rounding', 'pair and length to 2 decimals; direction to 1 decimal of a degree'],
        ['near 0', 'length under 0.005: the direction is marked “length near 0” (a tiny move changes it a lot)'],
        ['paper scale', 'one scale per list: every amount’s length added, × 1.2, then the next of 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20, 30'],
      ]} />
    </>
  );
}
