/* The corkscrew (SPEC sections 12 and 36): the stored pair along the line through the white dot, laid
   out straight with an upright sheet of graph paper at every position. The left figure of the row of
   two under the workbench; the arrows at the white dot (src/plane/) are the right one, and the end
   view of this box is the path their tip traces. One box of one height whatever is in the list
   (section 28), turned by the "look from" radio or by dragging. */

import { lineForRun } from '../core/profile';
import { useEffect, useMemo, useRef } from 'react';
import { joinFailures, joinKey, fmtNum, fmtPair, storedPair, POSITIONS_PER_CYCLE } from '../core';
import { useStore, useSpreadKey, useBeatDraw } from '../store';
import { positionsFor, cyclesAlong, lineAlong, type Axis } from '../core/analyse';
import type { Pair } from '../core';
import { Fx } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { useSlowLive } from '../ui/SlowLive';
import { Card, useLine, pairRows } from './common';
import { CorkBox, LookRadio, useLook, lookShort, corkTop } from './Corkscrew';
import { coordAxis, coordAt, coordGoing, coordRow, coordTicks, coordTick, stripFoot } from './words';

const toPairs = (x: ArrayLike<number>, y: ArrayLike<number>): Pair[] => Array.from(x, (v, i) => ({ x: v, y: y[i]! }));

/** The box's one height in the row (the arrows' sheet is sized to match, in views.css). */
export const CORK_ROW_H = 430;

/** The corkscrew's view angle: kept outside the figure's body, so it survives the body being folded
 *  away or scrolled out of sight. */
export function useCorkState() {
  const look = useLook();
  return { look };
}
export type CorkState = ReturnType<typeof useCorkState>;

/** The corkscrew's tools, for its panel's title bar. */
export function CorkTools({ st }: { st: CorkState }) {
  return <LookRadio look={st.look} />;
}

export function ViewCorkscrew({ axis, st }: { axis: Axis; st: CorkState }) {
  // (while a run is on, the figure is drawn 10 times a second with the text's list, and between those
  // the trace and your position's marks are moved in place on the figures' beat: SPEC 54.1)
  const L = useLine(axis, true, 'corkscrew');
  const { shape, terms, c, held, fixed, liveT } = L;
  const { look } = st;

  // 12 positions for each time the fastest pattern goes round (at least 361), shared with the other
  // figures along this line: the same object, and so no new projection, while the line is unchanged
  const count = positionsFor(shape, terms, axis, c.unit === '°' ? 361 : 201);
  const line = lineAlong(shape, terms, axis, fixed, count);
  const liveDraw = useRef<((pairs: Pair[] | null | 'forget', livePair?: Pair) => void) | null>(null);
  const now = useRef({ shape, axis, fixed, count, live: L.live });
  now.current = { shape, axis, fixed, count, live: L.live };
  useBeatDraw('corkscrew', (list) => {
    const a = now.current;
    const ln = lineForRun(a.shape, list, a.axis, a.fixed, a.count);
    liveDraw.current?.(toPairs(ln.x, ln.y), storedPair(a.shape, list, a.live.u, a.live.v));
  });
  // your position moved: this render draws it, newer than the last beat's places (SPEC 54.1)
  const drawnAt = useRef(L.live);
  if (drawnAt.current !== L.live) { drawnAt.current = L.live; liveDraw.current?.('forget'); }
  const runOn = useStore((s) => s.run !== null);
  useEffect(() => { if (!runOn) liveDraw.current?.(null); }, [runOn]);
  const cycles = cyclesAlong(shape, terms, axis);
  const ts = useMemo(() => Array.from(line.t), [line]);
  const sum = useMemo(() => toPairs(line.x, line.y), [line]);
  // (the scale is the list's, so it does not jump as the white dot moves; while a run is on the terms
  // are the same amounts turned, so it holds there too)
  const top = useMemo(() => corkTop([sum], terms), [sum, terms]);
  // (during a run, once for its terms where every number joins up on its own: a run turns the amounts
  // and keeps which numbers are in, SPEC 54; else at every step, core/sum.ts joinKey)
  const running = useStore((s) => s.run !== null);
  const failKey = joinKey(shape, terms, running);
  // (the spread and its pin: on Fan and Swirl the seam depends on where the pin is)
  const spreadKey = useSpreadKey();
  const fails = useMemo(() => joinFailures(shape, terms), [shape, failKey, spreadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const fail = axis === 'u' ? fails.u : fails.v;

  const axisInfo = { min: c.min, max: c.max, ticks: coordTicks(c), tick: (v: number) => coordTick(c, v), name: coordAxis(c) };
  // your pair is taken from both of your coordinates (a measure marker can walk off this line)
  const livePair = L.livePair;

  return (
    <Card
      id="corkscrew"
      title={`The stored pair ${coordGoing(c)}, at ${coordAt(held, fixed)}`}
      sub={lookShort(look.look)}
      maths={{ id: 'dash-corkscrew', render: () => <CorkMaths axis={axis} count={line.count} fail={fail} /> }}
    >
      <CorkBox
        ts={ts} axis={axisInfo} liveT={liveT} livePair={livePair}
        pairs={sum} look={look} height={CORK_ROW_H} exact top={top} fail={fail} cycles={cycles}
        ariaLabel={`Corkscrew of the stored pair along ${c.name}`}
        onPick={(t) => L.pickTo(t)} onKeyDown={L.keys}
        tipRows={(i) => [coordRow(c, ts[i]!), { name: 'stored pair', value: `(${fmtNum(sum[i]!.x)}, ${fmtNum(sum[i]!.y)})` }]}
        liveRows={[coordRow(c, liveT), ...pairRows(L.livePairText, true)]}
        liveRef={liveDraw}
      />
    </Card>
  );
}

/** The corkscrew's maths: what is plotted, how many positions, how the box is drawn. */
function CorkMaths({ axis, count, fail }: { axis: Axis; count: number; fail: boolean }) {
  const L = useLine(axis, false);
  const { shape, terms, c, held, fixed } = L;
  const at = useSlowLive();
  const here = (axis === 'u' ? at.u : at.v);
  const note = stripFoot(shape, terms, axis, fixed);
  const least = c.unit === '°' ? 361 : 201;
  return (
    <>
      <Fx
        title="What is plotted"
        nameWidth={9}
        lines={[
          { id: 'p', name: 'mark', formula: <>the stored pair at each position {coordGoing(c)}, {coordAt(held, fixed)} held</>, },
          { id: 'h', name: 'here', formula: <>the stored pair at {coordAt(c, here)}</>, value: fmtPair(L.at(here)), ink: 'c' },
          { id: 'n', name: 'positions', formula: <>{POSITIONS_PER_CYCLE} for each time the fastest pattern goes round, at least {least}</>, value: String(count) },
        ]}
      />
      <Fx
        title="The box and its three walls"
        nameWidth={9}
        lines={[
          { id: 'a', name: 'along', formula: <>the position {coordGoing(c)}</> },
          { id: 'y', name: 'up', formula: <>y of the stored pair</>, ink: 'y' },
          { id: 'x', name: 'away', formula: <>x of the stored pair (one scale for x and y)</>, ink: 'x' },
          { id: 'f', name: 'floor', formula: <>(position, x): the x wave</>, ink: 'x' },
          { id: 'w', name: 'back wall', formula: <>(position, y): the y wave</>, ink: 'y' },
          { id: 'e', name: 'end wall', formula: <>(x, y): the path on graph paper</> },
        ]}
      />
      <MathsNotes items={[
        ['Drawing', 'the box is turned and seen straight on, no perspective (an orthographic projection); the marks are joined by straight lines.'],
        ...(fail ? [['Ends', 'the two ends of the line store different pairs: a number in the list does not join up here.'] as [string, string]] : []),
        ...(note ? [['Strip', note] as [string, string]] : []),
      ]} />
    </>
  );
}
