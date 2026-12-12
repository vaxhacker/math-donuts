/* The scope figure of the loop dashboard: x and y of the stored pair as the marker goes round the
   loop, laid out the way an oscilloscope screen is (10 by 8 divisions, channel 1 = x in blue,
   channel 2 = y in orange, the scale written per division under the screen), in the page's white
   figure look. The trace is drawn as the marker sweeps left to right and starts again each trip;
   "Trips across" puts 1, 2 or 4 trips side by side. Pointing at the screen moves the marker.

   Speed: the screen and every trace are drawn once per change of the loop, the channels, the trips or
   the size. The sweep is a clip rectangle that grows with the marker: the traces left of it are drawn
   solid over the faint ones, so a moving marker changes only a rectangle, a line and two dots.
   The channels and the trips live outside the body (useScopeState), so they survive a fold. */

import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { MathsNotes } from '../app/panelMaths';
import { bandPath, tooFine, wavePath, TOO_FINE } from './trace';
import { fmtNum, type Pair } from '../core';
import { useStore } from '../store';
import { DOT_NAME, DOT_WORD } from '../inspect/dots';
import { Stepper } from '../ui/Stepper';
import { INK, KeyRow, Tip, useWidth, usePointerBox } from './chart';
import { Card, pairRows } from './common';

const DIV_X = 10, DIV_Y = 8;
const VSTEPS = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10];
const TRIPS = [1, 2, 4];

export interface ScopeState { ch: { x: boolean; y: boolean }; setCh(c: { x: boolean; y: boolean }): void; trips: number; setTrips(n: number): void }

export function useScopeState(): ScopeState {
  const [ch, setCh] = useState({ x: true, y: true });
  const [trips, setTrips] = useState(1);
  return { ch, setCh, trips, setTrips };
}

/** The scope's tools, for the panel's title bar. */
export function ScopeTools({ st }: { st: ScopeState }) {
  const { ch, setCh, trips, setTrips } = st;
  return (
    <>
      <button type="button" className="tbtn" aria-pressed={ch.x} onClick={() => setCh({ ...ch, x: !ch.x })}>channel 1: x</button>
      <button type="button" className="tbtn" aria-pressed={ch.y} onClick={() => setCh({ ...ch, y: !ch.y })}>channel 2: y</button>
      <span className="views-ctl"><span className="views-ctl-l">times across</span>
        <Stepper label="Times across the screen" value={trips}
          onMinus={() => setTrips(TRIPS[Math.max(0, TRIPS.indexOf(trips) - 1)]!)} onPlus={() => setTrips(TRIPS[Math.min(2, TRIPS.indexOf(trips) + 1)]!)}
          canMinus={trips > 1} canPlus={trips < 4} />
      </span>
    </>
  );
}

export function Scope(props: { pairs: Pair[]; isLoop: boolean; st: ScopeState; cycles?: number; note?: string | null; span?: number }) {
  const { pairs, isLoop } = props;
  // degrees once round the loop: 720° twice round the Möbius strip
  const loopDeg = props.span ?? 360;
  const { ch, trips } = props.st;
  const loopT = useStore((s) => s.loopT);
  const walking = useStore((s) => s.walking);
  const setLoopT = useStore((s) => s.setLoopT);
  const [box, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ px: number; py: number; f: number } | null>(null);
  const pbox = usePointerBox();
  const cid = 'vsc' + useId().replace(/[^a-zA-Z0-9]/g, '');

  // count the trips (the transport's legs): a trip ends when the marker wraps from the end back to the
  // start (round a loop), or turns round at either end (the back-and-forth walk between two positions)
  const trip = useRef(0);
  const lastT = useRef(loopT);
  const dir = useRef(0);
  useEffect(() => {
    const d = loopT - lastT.current;
    if (d < -0.5) trip.current += 1; // wrapped
    else if (Math.abs(d) > 1e-6) {
      const s = Math.sign(d);
      if (dir.current !== 0 && s !== dir.current && (lastT.current > 0.97 || lastT.current < 0.03)) trip.current += 1; // turned round at an end
      dir.current = s;
    }
    if (!walking && loopT === 0) { trip.current = 0; dir.current = 0; }
    lastT.current = loopT;
  }, [loopT, walking]);
  const slot = trip.current % trips;

  const big = useMemo(() => Math.max(1e-9, ...pairs.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))), [pairs]);
  const vdiv = VSTEPS.find((s) => s * (DIV_Y / 2) >= big * 1.05) ?? 20;
  const hdiv = (isLoop ? loopDeg : 1) * trips / DIV_X;

  const H = 300;
  const L = 34, R = Math.max(L + 40, w - 12), T = 8, B = H - 26;
  const sx = (trip_: number, f: number) => L + ((trip_ + f) / trips) * (R - L);
  const sy = (v: number) => (T + B) / 2 - (v / vdiv) * ((B - T) / DIV_Y);
  const n = pairs.length;

  // the screen and the traces (faint, and a solid copy clipped to the part already swept)
  const screen = useMemo(() => {
    if (w <= 0) return null;
    // each trip's trace: the line (at most four points a pixel column), or, where the fastest pattern
    // goes round more often than once every 3 pixels, the band it fills
    const band = tooFine((R - L) / trips, props.cycles ?? 0);
    const paths = (['x', 'y'] as const).filter((k) => ch[k]).map((k) => {
      let d = '';
      for (let s = 0; s < trips; s++) {
        const px = new Float64Array(n), py = new Float64Array(n);
        for (let i = 0; i < n; i++) { px[i] = sx(s, i / (n - 1)); py[i] = sy(pairs[i]![k]); }
        d += band ? bandPath(px, py, Math.ceil((R - L) / trips / Math.max(1e-9, props.cycles ?? 1))) : wavePath(px, py);
      }
      return { k, d };
    });
    const look = (k: 'x' | 'y', solid: boolean) => (band
      ? (k === 'x' ? { fill: INK[k], stroke: 'none', opacity: solid ? 0.45 : 0.18 } : { fill: 'none', stroke: INK[k], strokeWidth: 1.5, opacity: solid ? 1 : 0.3 })
      : { fill: 'none', stroke: INK[k], strokeWidth: solid ? 1.5 : 1.2, opacity: solid ? 1 : 0.25 });
    return (
      <>
        {Array.from({ length: DIV_X + 1 }, (_, i) => <line key={'vx' + i} x1={L + (i * (R - L)) / DIV_X} x2={L + (i * (R - L)) / DIV_X} y1={T} y2={B} stroke={INK.grid} />)}
        {Array.from({ length: DIV_Y + 1 }, (_, i) => <line key={'hy' + i} x1={L} x2={R} y1={T + (i * (B - T)) / DIV_Y} y2={T + (i * (B - T)) / DIV_Y} stroke={INK.grid} />)}
        {Array.from({ length: DIV_X * 5 + 1 }, (_, i) => { const X = L + (i * (R - L)) / (DIV_X * 5); return <line key={'fx' + i} x1={X} x2={X} y1={(T + B) / 2 - 3} y2={(T + B) / 2 + 3} stroke={INK.faint} />; })}
        {Array.from({ length: DIV_Y * 5 + 1 }, (_, i) => { const Y = T + (i * (B - T)) / (DIV_Y * 5); return <line key={'fy' + i} x1={(L + R) / 2 - 3} x2={(L + R) / 2 + 3} y1={Y} y2={Y} stroke={INK.faint} />; })}
        {Array.from({ length: trips - 1 }, (_, s) => <line key={'tb' + s} x1={sx(s + 1, 0)} x2={sx(s + 1, 0)} y1={T} y2={B} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="2 3" />)}
        {paths.map(({ k, d }) => <path key={'f' + k} d={d} {...look(k, false)} pointerEvents="none" />)}
        {paths.map(({ k, d }) => <path key={'s' + k} d={d} {...look(k, true)} clipPath={`url(#${cid})`} pointerEvents="none" />)}
        {band ? <text x={R - 4} y={T + 12} className="views-tick" textAnchor="end">{TOO_FINE}</text> : null}
        <rect x={L + 0.5} y={T + 0.5} width={R - L - 1} height={B - T - 1} fill="none" stroke={INK.axis} />
        {(['x', 'y'] as const).filter((k) => ch[k]).map((k) => (
          <path key={'st' + k} d={`M${L - 9} ${sy(pairs[0]![k]) - 5} L${L - 1} ${sy(pairs[0]![k])} L${L - 9} ${sy(pairs[0]![k]) + 5} Z`} fill={INK[k]} pointerEvents="none" />
        ))}
        <text x={L} y={B + 13} className="views-tick">{isLoop ? 'start of the loop' : 'start of the path'}</text>
        <text x={R} y={B + 13} className="views-tick" textAnchor="end">{trips > 1 ? `${trips} times ${isLoop ? 'round' : 'along'}` : isLoop ? 'back at the start' : 'end of the path'}</text>
        <text x={4} y={(T + B) / 2} dominantBaseline="middle" className="views-tick">0</text>
      </>
    );
  }, [w, pairs, ch.x, ch.y, trips, vdiv, cid, props.cycles, isLoop]); // eslint-disable-line

  const at = (e: RPointerEvent<SVGSVGElement>) => {
    const [x0, py] = pbox.local(e);
    const px = Math.min(Math.max(x0, L), R);
    const g = ((px - L) / (R - L)) * trips;
    const f = Math.min(1, g - Math.floor(Math.min(trips - 1e-9, g)));
    return { px, py, f };
  };
  const shownF = hover ? hover.f : loopT;
  const idx = Math.max(0, Math.min(n - 1, Math.round(shownF * (n - 1))));
  const pNow = pairs[idx]!;
  const sweepX = sx(slot, loopT);
  const markX = hover ? hover.px : sweepX;

  return (
    <Card id="loop-scope" title={`Scope: x and y of the stored pair as ${DOT_NAME.travelling} goes ${isLoop ? 'round the loop' : 'along the path'}`}
      sub={`across: ${isLoop ? `${fmtNum(hdiv, 1)}° of the loop` : `${fmtNum(hdiv, 2)} of the path`} per division · up: ${fmtNum(vdiv)} per division`}
      maths={{ id: 'loop-scope', render: () => <ScopeMaths vdiv={vdiv} n={pairs.length} isLoop={isLoop} note={props.note ?? null} /> }}
    >
      <div className="views-plot fig" ref={box} style={{ height: H }}>
        {w > 0 && (
          <svg width={w} height={H} role="img" className="views-pickable"
            aria-label="Scope screen: x and y of the stored pair against how far round the loop"
            onPointerEnter={(e) => pbox.read(e.currentTarget)}
            onPointerMove={(e) => { const p = at(e); setHover(p); setLoopT(p.f); }}
            onPointerDown={(e) => { pbox.read(e.currentTarget); const p = at(e); setLoopT(p.f); }}
            onPointerLeave={() => { pbox.forget(); setHover(null); }}>
            <defs><clipPath id={cid}><rect x={L} y={0} width={Math.max(0, sweepX - L)} height={H} /></clipPath></defs>
            {screen}
            <line x1={markX} x2={markX} y1={T} y2={B} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" pointerEvents="none" />
            {ch.x ? <circle cx={markX} cy={sy(pNow.x)} r={3.5} fill="#fff" stroke={INK.axis} strokeWidth={1.5} pointerEvents="none" /> : null}
            {ch.y ? <circle cx={markX} cy={sy(pNow.y)} r={3.5} fill="#fff" stroke={INK.axis} strokeWidth={1.5} pointerEvents="none" /> : null}
          </svg>
        )}
        {w > 0 && (ch.x || ch.y) ? (
          <Tip px={markX} py={sy(ch.x ? pNow.x : pNow.y)} w={w} h={B} minTop={T}
            rows={[{ name: isLoop ? 'round the loop' : 'along the path', value: isLoop ? `${fmtNum(shownF * loopDeg, 1)}°` : fmtNum(shownF) }, ...pairRows(pNow, true)]} />
        ) : null}
      </div>
      <KeyRow entries={[
        ...(ch.x ? [{ kind: 'line' as const, ink: 'x' as const, label: 'channel 1: x' }] : []),
        ...(ch.y ? [{ kind: 'line' as const, ink: 'y' as const, label: 'channel 2: y' }] : []),
        { kind: 'faint', ink: 'faint', label: isLoop ? 'still to come (the last time round)' : 'still to come (the last time along)' },
        { kind: 'pick', ink: 'axis', label: `${DOT_WORD.travelling} on the shape` },
      ]} />
    </Card>
  );
}

/** "The maths used": nothing is worked out but the scale. */
const ScopeMaths = memo(function ScopeMaths({ vdiv, n, isLoop, note }: { vdiv: number; n: number; isLoop: boolean; note: string | null }) {
  return (
    <MathsNotes items={[
      ['Plotted', `x (blue) and y (orange) of the stored pair against how far ${isLoop ? 'round the loop' : 'along the path'}, at the ${fmtNum(n)} points of the walk, joined; plotted one against the other they are the path in X-Y.`],
      ['Scale', `up is the first of ${VSTEPS.join(', ')} per division whose 4 divisions hold the largest x or y with 5% to spare (${fmtNum(vdiv)} here).`],
      ['Band', 'where one wave would be narrower than the screen can draw, the band it fills is drawn instead.'],
      ...(note ? [['Strip', note] as [string, string]] : []),
    ]} />
  );
});
