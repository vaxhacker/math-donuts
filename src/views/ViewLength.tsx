/* The length of the stored pair along the line through your position (along either coordinate,
   chosen at the head of the group). The line at length 1 and every pit (length 0, the pair (0, 0))
   are marked; a line that stores (0, 0) everywhere is said to, with no pits marked. */

import { useMemo } from 'react';
import { fmtNum, lengthOf, POSITIONS_PER_CYCLE } from '../core';
import { PairMaths } from './PairMaths';
import { niceTop, pitsAlong, positionsFor, cyclesAlong, lineAlong, type Axis } from '../core/analyse';
import { Plot, Wave, bandOf, avoidPoints, PickMark, Dot, Label, valueTicks, INK } from './chart';
import { TOO_FINE, LENGTH_BAND_PX } from './trace';
import { Card, useLine, pairRows, FIG_H } from './common';
import { coordAxis, coordAt, coordGoing, coordRow, coordTicks, coordTick, coordList, fmtTick, stripFoot } from './words';

export const EMPTY_LINE = 'Nothing is stored: every position on this line holds (0, 0).';

export function ViewLength({ axis }: { axis: Axis }) {
  const L = useLine(axis);
  const { shape, terms, c, held, fixed, liveT, at } = L;
  // 12 positions for each time the fastest pattern goes round, never fewer than 721; the same samples
  // object (and so no work at all) while the line holds the same pairs
  const line = lineAlong(shape, terms, axis, fixed, positionsFor(shape, terms, axis, c.unit === '°' ? 721 : 401));
  const cycles = cyclesAlong(shape, terms, axis);
  const { lens, top, empty, avoid } = useMemo(() => {
    const l = new Float64Array(line.count);
    let mx = 0;
    for (let i = 0; i < line.count; i++) { l[i] = Math.hypot(line.x[i]!, line.y[i]!); if (l[i]! > mx) mx = l[i]!; }
    return { lens: l, top: niceTop(Math.max(1.2, mx) * 1.12), empty: mx < 1e-9, avoid: avoidPoints(line.t, [l]) };
  }, [line]);
  const pits = useMemo(() => pitsAlong(shape, terms, fixed, axis), [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveLen = lengthOf(L.onLine ? at(liveT) : L.livePair);
  const strip = stripFoot(shape, terms, axis, fixed);
  const notes: [string, string][] = [
    ['Positions', `${line.count} evenly spaced ${coordGoing(c)}, both ends included: ${POSITIONS_PER_CYCLE} for each time the fastest pattern goes round (${fmtNum(cycles)} here), never fewer than ${c.unit === '°' ? 721 : 401}.`],
    ['Pits', 'every low dip between positions is narrowed down (golden-section search, 44 steps); a pit is where the length is below 0.0001: the pair (0, 0), no direction.'],
    ['Band', `where one wave would be narrower than ${LENGTH_BAND_PX} pixels the curve is drawn as the band it fills, and the figure says so.`],
    ['Rounding', '2 decimals.'],
    ...(strip ? [['Strip', strip] as [string, string]] : []),
  ];
  const offRows = L.onLine ? [] : [coordRow(held, axis === 'u' ? L.live.v : L.live.u)];

  return (
    <Card
      id="length"
      title={`Length of the stored pair ${coordGoing(c)}, at ${coordAt(held, fixed)}`}
      sub={empty ? EMPTY_LINE : pits.length
        ? `${pits.length === 1 ? 'One pit' : `${pits.length} pits`}, at ${coordList(c, pits)}.`
        : 'No pit along this line.'}
      maths={{ id: 'dash-length', render: () => <PairMaths what="length" notes={notes} /> }}
    >
      <Plot
        height={FIG_H}
        xDomain={[c.min, c.max]}
        yDomain={[0, top]}
        xTicks={coordTicks(c)}
        yTicks={valueTicks(0, top, 4)}
        xTick={(v) => coordTick(c, v)}
        yTick={fmtTick}
        xName={coordAxis(c)}
        yName="length of the stored pair"
        ariaLabel={`Line plot of the length of the stored pair against ${c.name}`}
        legend={[
          { kind: 'line', ink: 'aqua', label: 'length' },
          { kind: 'dashed', ink: 'axis', label: 'length 1' },
          ...(pits.length ? [{ kind: 'marker' as const, ink: 'bad' as const, label: 'pit: the stored pair is (0, 0)' }] : []),
          { kind: 'pick', ink: 'axis', label: 'your position' },
        ]}
        legendAvoid={avoid}
        onPick={(t) => L.pickTo(t)}
        onKeyDown={L.keys}
        tip={(t) => { const p = at(t); return { at: { x: t, y: lengthOf(p) }, rows: [coordRow(c, t), ...pairRows(p)] }; }}
        pickedTip={{ at: { x: liveT, y: L.onLine ? liveLen : top * 0.7 }, rows: [coordRow(c, liveT), ...offRows, { name: 'length', value: fmtTick(liveLen), ink: 'aqua' }] }}
        dataKey={[line, lens, empty, pits, cycles]}
        data={(s) => (
          <>
            <line x1={s.m.l} x2={s.w - s.m.r} y1={s.y(1)} y2={s.y(1)} stroke={INK.axis} strokeWidth={1} strokeDasharray="5 4" pointerEvents="none" />
            <Wave s={s} t={line.t} v={lens} ink="aqua" cycles={cycles} bandPx={LENGTH_BAND_PX} />
            {bandOf(s, cycles, LENGTH_BAND_PX) ? <Label s={s} x={s.w - s.m.r - 8} y={s.m.t + 14} anchor="end">{TOO_FINE}</Label> : null}
            {empty ? <Label s={s} x={(s.m.l + s.w - s.m.r) / 2} y={s.y(0) - 16} anchor="middle">every position on this line holds (0, 0)</Label> : null}
            {pits.map((t, i) => (
              <g key={t} pointerEvents="none">
                <circle cx={s.x(t)} cy={s.y(0)} r={4.5} fill="#fff" stroke={INK.bad} strokeWidth={1.5} />
                {i === 0 ? <Label s={s} x={s.x(t)} y={s.y(0) - 16} anchor={pits.length > 1 ? 'start' : 'middle'}>{pits.length > 1 ? `${pits.length} pits: (0, 0), the first at ${coordTick(c, t)}` : `pit: (0, 0) at ${coordTick(c, t)}`}</Label> : null}
              </g>
            ))}
          </>
        )}
        marks={(s, hover) => (
          <>
            <PickMark s={s} x={liveT} y={L.onLine ? liveLen : null} />
            {hover ? <Dot s={s} x={hover.x} y={lengthOf(at(hover.x))} ink="aqua" r={3} /> : null}
          </>
        )}
      />
    </Card>
  );
}
