/* View 5: the direction of the stored pair along the first coordinate, unwrapped so that it climbs
   instead of jumping back at 360°. The total change over the whole range is printed as a multiple
   of 360°: on a coordinate that wraps, that multiple is the count of times round. */

import { useMemo } from 'react';
import { directionOf, fmtDeg, fmtNum, isWhole, POSITIONS_PER_CYCLE } from '../core';
import { PairMaths } from './PairMaths';
import { directionAlong, pitsAlong, lineIsZero, positionsFor, cyclesAlong, lineAlong, type Sample, type Axis } from '../core/analyse';
import { Plot, Wave, bandOf, avoidPoints, PickMark, Dot, Label, INK } from './chart';
import { TOO_FINE } from './trace';
import { Card, useLine, pairRows, FIG_H } from './common';
import { EMPTY_LINE } from './ViewLength';
import { coordAxis, coordAt, coordGoing, coordPlain, coordRow, coordTicks, coordTick, stripFoot } from './words';

/** Degrees with a sign and no wrapping: "−720°", "1080°". */
export function fmtClimb(d: number): string {
  return `${fmtNum(Math.round(d * 10) / 10, 1)}°`;
}

export function timesRound(n: number): string {
  if (n === 0) return 'round 0 times (it comes back without going round)';
  const a = Math.abs(n);
  const word = a === 1 ? 'once round' : `${a} times round`;
  return n < 0 ? `${word} the other way (clockwise)` : word;
}

/** Axis range and ticks for an unwrapped direction: from 0 to 360° at least, round steps. */
export function climbAxis(values: (number | null)[]): { lo: number; hi: number; ticks: number[] } {
  // (only finite values count; the step grows until there are at most 6 of them, so the ticks are few)
  const known = values.filter((d): d is number => d !== null && Number.isFinite(d));
  let lo = Math.min(0, ...known), hi = Math.max(360, ...known);
  const span = hi - lo;
  let step = 90;
  while (span / step > 6) step *= 2;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let k = 0; k <= 8 && lo + k * step <= hi + 1e-9; k++) ticks.push(lo + k * step);
  return { lo, hi, ticks };
}

/** The plain direction 0°–360° as points, broken where it jumps back. */
export function rawPoints(ts: number[], raw: (number | null)[]): [number, number][] {
  const out: [number, number][] = [];
  ts.forEach((t, i) => {
    const d = raw[i], prev = i > 0 ? raw[i - 1] : null;
    if (d != null && prev != null && Math.abs(d - prev) > 180) out.push([t, NaN]);
    out.push([t, d ?? NaN]);
  });
  return out;
}

export function ViewDirection({ axis }: { axis: Axis }) {
  const L = useLine(axis);
  const { shape, terms, c, held, fixed, liveT, at } = L;
  // 12 positions for each time the fastest pattern goes round (at least 721): the unwrapping needs
  // them, or a fast pattern's turn is missed. Everything is keyed on the shared samples object, so
  // nothing is redone while the line holds the same pairs.
  const count = positionsFor(shape, terms, axis, 721);
  const cycles = cyclesAlong(shape, terms, axis);
  const line = lineAlong(shape, terms, axis, fixed, count);
  const dir = useMemo(() => directionAlong(shape, terms, fixed, count, axis), [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const pits = useMemo(() => pitsAlong(shape, terms, fixed, axis), [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = useMemo(() => lineIsZero(shape, terms, fixed, axis), [line]); // eslint-disable-line react-hooks/exhaustive-deps

  const up = dir.unwrapped;
  const { ts, upV, rawT, rawV, ax, avoid } = useMemo(() => {
    const t = dir.samples.map((s: Sample) => s.t);
    const u = dir.unwrapped.map((d) => d ?? NaN);
    const r = rawPoints(t, dir.raw);
    const rt = r.map((p) => p[0]), rv = r.map((p) => p[1]);
    return { ts: t, upV: u, rawT: rt, rawV: rv, ax: climbAxis(dir.unwrapped), avoid: [...avoidPoints(t, [u]), ...avoidPoints(rt, [rv])] };
  }, [dir]);

  const total = dir.total;
  const times = total / 360;
  const whole = isWhole(Math.round(times * 1000) / 1000);
  const timesText = fmtNum(times, 2);

  const pickedDir = directionOf(L.onLine ? at(liveT) : L.livePair);
  const upAt = (t: number) => up[Math.round(((t - c.min) / (c.max - c.min)) * (dir.samples.length - 1))] ?? null;
  // off the line (a measure marker elsewhere) the curve's value is not your pair: no dot on the curve
  const pickedUp = L.onLine ? upAt(liveT) : null;

  // once round the Möbius strip the line ends on the other side of the middle line (SPEC 26.3)
  const strip = stripFoot(shape, terms, axis, fixed);
  const notes: [string, string][] = [
    ['Unwrapped', 'it keeps climbing past 360° instead of jumping back to 0°.'],
    ['Positions', `${count} evenly spaced ${coordGoing(c)}, both ends included: ${POSITIONS_PER_CYCLE} for each time the fastest pattern goes round (${fmtNum(cycles)} here), never fewer than 721.`],
    ['Steps', 'a step from one position to the next of more than 45° is split in two (the pair worked out half-way) until every piece is 45° or less (at most 30 times), so a fast pattern’s turn is not taken the wrong way.'],
    ['Times round', 'read as a whole number when it rounds to one at 3 decimals (within 0.0005); shown to 2 decimals. Where the coordinate does not wrap it need not be whole.'],
    ['Pits', 'a pit (the pair (0, 0)) has no direction: the curve breaks there and the count is not clear.'],
    ['Band', 'the faint line, the direction 0° to 360°, is drawn as the band it fills where one wave would be narrower than 6 pixels.'],
    ['Rounding', '1 decimal of a degree.'],
    ...(strip ? [['Strip', strip] as [string, string]] : []),
  ];
  const oneLine = empty ? EMPTY_LINE
    : pits.length ? `Going once ${coordPlain(c)}: through a pit, no count.`
    : `Going once ${coordPlain(c)}: ${fmtClimb(total)} = ${timesText} × 360°${c.wraps && !strip ? (whole ? `, count ${fmtNum(Math.round(times))}` : ': does not join up') : ''}.`;

  return (
    <Card
      id="direction"
      title={`Direction of the stored pair ${coordGoing(c)}, at ${coordAt(held, fixed)}, unwrapped`}
      sub={oneLine}
      maths={{ id: 'dash-direction', render: () => <PairMaths what="direction" unwrap notes={notes} /> }}
    >
      <Plot
        height={FIG_H}
        xDomain={[c.min, c.max]}
        yDomain={[ax.lo, ax.hi]}
        xTicks={coordTicks(c)}
        yTicks={ax.ticks}
        xTick={(v) => coordTick(c, v)}
        yTick={fmtClimb}
        xName={coordAxis(c)}
        yName="direction, degrees"
        ariaLabel={`Line plot of the direction of the stored pair against ${c.name}, unwrapped`}
        legend={[
          { kind: 'line', ink: 'aqua', label: 'direction, unwrapped' },
          { kind: 'faint', ink: 'faint', label: 'direction 0° to 360°' },
          { kind: 'pick', ink: 'axis', label: 'your position' },
        ]}
        legendAvoid={avoid}
        onPick={(t) => L.pickTo(t)}
        onKeyDown={L.keys}
        tip={(t) => {
          const p = at(t);
          const u = upAt(t);
          return { at: u === null ? undefined : { x: t, y: u }, rows: [coordRow(c, t), ...pairRows(p), { name: 'unwrapped', value: u === null ? 'none' : fmtClimb(u), ink: 'aqua' }] };
        }}
        pickedTip={pickedUp === null ? null : { at: { x: liveT, y: pickedUp }, rows: [coordRow(c, liveT), { name: 'direction', value: pickedDir === null ? 'none' : fmtDeg(pickedDir), ink: 'aqua' }] }}
        dataKey={[ts, upV, rawV, pits, empty, cycles]}
        data={(s) => (
          <>
            <Wave s={s} t={rawT} v={rawV} ink="faint" width={1} cycles={cycles} opacity={bandOf(s, cycles) ? 0.35 : undefined} />
            <Wave s={s} t={ts} v={upV} ink="aqua" cycles={0} />
            {bandOf(s, cycles) ? <Label s={s} x={s.w - s.m.r - 8} y={s.h - s.m.b - 44} anchor="end">{`direction 0° to 360°: ${TOO_FINE}`}</Label> : null}
            {pits.map((t, i) => (
              <g key={t} pointerEvents="none">
                <circle cx={s.x(t)} cy={s.h - s.m.b - 10} r={4.5} fill="#fff" stroke={INK.bad} strokeWidth={1.5} />
                {i === 0 ? <Label s={s} x={s.x(t) + 9} y={s.h - s.m.b - 24}>{pits.length > 1 ? `${pits.length} pits: no direction` : 'pit: no direction'}</Label> : null}
              </g>
            ))}
            {empty ? <Label s={s} x={(s.m.l + s.w - s.m.r) / 2} y={(s.m.t + s.h - s.m.b) / 2} anchor="middle">no direction anywhere on this line: every pair is (0, 0)</Label> : null}
          </>
        )}
        marks={(s, hover) => (
          <>
            <PickMark s={s} x={liveT} y={pickedUp} />
            {hover && upAt(hover.x) !== null ? <Dot s={s} x={hover.x} y={upAt(hover.x)!} ink="aqua" r={3} /> : null}
          </>
        )}
      />
    </Card>
  );
}
