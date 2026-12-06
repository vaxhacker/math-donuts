/* The three steps as three small plots stacked on one position axis (the line's own coordinate):
   1 what is stored, 2 turned back by k × the angle (with two level lines at the average's x and y:
   the waves sit round them, which is what step 3 measures), 3 the average so far, ending at the
   average of every position. Every plot is a control: click or drag moves your position, arrow keys
   too. Every curve has at least POSITIONS_PER_CYCLE positions for each time it goes round (the
   caller samples the line by `positionsFor`), so none is jagged or false.

   Speed (SPEC.md section 18): the curves, ticks and labels are built once per change of what they
   depend on (the shape, what is in it, the line, k, N) and kept as one memoised element; a change of
   your position (`live`), of the pointer or of "Go once round" re-renders only <Markers>, which draws
   the dashed position line, its dots and fixed-size data tips. No layout reads during render. */

import { memo, useMemo, useRef, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { scaleLinear } from 'd3-scale';
import { fmtNum, fmtPair, type Coord, type Pair, type ShapeInfo, type Term } from '../core';
import type { Axis } from '../core/analyse';
import { turnedAt, type Pulled } from '../core/pull';
import { pairOnLine } from '../core/analyse';
import { useStore } from '../store';
import { INK, textW, useWidth } from '../views/chart';
import { coordAxis, coordTick, coordTicks, fmtTick } from '../views/words';
import { soFarAt, usePull } from './state';

const M = { l: 46, r: 10, t: 2 };
const ROW_H = 74, GAP = 5;
const TICKS_H = 16, NAME_H = 16, LEGEND_ROW = 16;
/** The widest read-out a title band must hold: "your position at 360°: (−0.00, −0.00)". */
const READ_W = 220;

export interface StepsData {
  /** Positions from the start to the end of the line, both ends included (for drawing). */
  ts: number[];
  stored: Pair[];
  turned: Pair[];
  /** The pull whose average is shown: every position, or the N positions. */
  used: Pulled;
  /** N, when N positions are used (their open circles are drawn), else null. */
  N: number | null;
  /** Same upright scale in all three plots: −top … top. */
  top: number;
}

interface Props {
  shape: ShapeInfo;
  terms: Term[];
  axis: Axis;
  fixed: number;
  c: Coord;
  k: number;
  data: StepsData;
  onPick(t: number): void;
  onKey(e: KeyboardEvent<SVGSVGElement>): void;
}

/** Each plot's title band holds its title on the left and the read-out at your position on the
 *  right; where both do not fit on one line the read-out goes on a second line under the title. */
const titleBand = (twoLines: boolean) => (twoLines ? 31 : 17);
const rowTopOf = (titleH: number) => (i: number) => M.t + i * (titleH + ROW_H + GAP) + titleH;

function pathOf(ts: number[], vals: number[], X: (t: number) => number, Y: (v: number) => number): string {
  let d = '';
  for (let i = 0; i < ts.length; i++) d += `${i ? 'L' : 'M'}${X(ts[i]!).toFixed(1)} ${Y(vals[i]!).toFixed(1)}`;
  return d;
}

/** A label in a small white box with a 1px border, dark text. */
function BoxLabel({ x, y, text, anchor = 'start' }: { x: number; y: number; text: string; anchor?: 'start' | 'end' }) {
  const w = textW(text) + 10;
  const bx = anchor === 'start' ? x - 5 : x - w + 5;
  return (
    <g pointerEvents="none">
      <rect x={bx + 0.5} y={y - 8.5} width={w} height={16} fill="#fff" stroke={INK.axis} />
      <text x={x} y={y} dominantBaseline="middle" textAnchor={anchor} className="pull-label">{text}</text>
    </g>
  );
}

/** Plot 2's two level lines at the average's x and y, in the worked-out colour, named once at the
 *  right edge (joined to both by a short bracket when they lie apart). */
function LevelLines({ L, R, T, B, yx, yy, end }: { L: number; R: number; T: number; B: number; yx: number; yy: number; end: Pair }) {
  const text = `the average: x = ${fmtNum(end.x)}, y = ${fmtNum(end.y)}`;
  const top = Math.min(yx, yy), bot = Math.max(yx, yy);
  // above the upper line, or under the lower one when there is no room above; the box (16 px tall,
  // centred on ly) stays inside the plot
  const above = top - 18 >= T + 1;
  const ly = above ? top - 10 : Math.max(T + 9, Math.min(B - 9, bot + 10));
  return (
    <g pointerEvents="none">
      <line x1={L} x2={R} y1={yx} y2={yx} stroke={INK.aqua} strokeWidth={1} />
      <line x1={L} x2={R} y1={yy} y2={yy} stroke={INK.aqua} strokeWidth={1} />
      {bot - top > 3 ? <line x1={R - 4} x2={R - 4} y1={top} y2={bot} stroke={INK.aqua} strokeWidth={1} /> : null}
      <BoxLabel x={R - 8} y={ly} text={text} anchor="end" />
    </g>
  );
}

export function Steps(props: Props) {
  const { shape, terms, axis, fixed, c, k, data, onPick, onKey } = props;
  const [box, w] = useWidth<HTMLDivElement>();
  const dragging = useRef(false);
  const rect = useRef<{ left: number } | null>(null);
  const L = M.l, R = Math.max(L + 40, w - M.r);

  // the legend under the axes, in as many rows as it needs
  const legend = useMemo(() => {
    const items: { kind: 'x' | 'y' | 'pick' | 'pos' | 'avg'; label: string }[] = [
      { kind: 'x', label: 'x' }, { kind: 'y', label: 'y' }, { kind: 'pick', label: 'your position' },
      ...(data.N !== null ? [{ kind: 'pos' as const, label: `the ${data.N} position${data.N === 1 ? '' : 's'} used` }] : []),
    ];
    const rows: { kind: typeof items[number]['kind']; label: string; x: number }[][] = [[]];
    let x = L;
    for (const it of items) {
      const iw = 22 + 5 + textW(it.label) + 14;
      if (x + iw > R && rows[rows.length - 1]!.length) { rows.push([]); x = L; }
      rows[rows.length - 1]!.push({ ...it, x });
      x += iw;
    }
    return rows;
  }, [data.N, L, R]);
  // the height keeps the legend's room for its longest form (with "the 16 positions used"), so the
  // plot has one height in both modes (SPEC.md section 28)
  const legendRows = useMemo(() => {
    let rows = 1, x = L;
    for (const label of ['x', 'y', 'your position', 'the 16 positions used']) {
      const iw = 22 + 5 + textW(label) + 14;
      if (x + iw > R && x > L) { rows++; x = L; }
      x += iw;
    }
    return Math.max(rows, legend.length);
  }, [L, R, legend.length]);

  const titles = useMemo(() => [
    '1 what is stored: x and y',
    `2 turned back by ${fmtNum(k)} × the angle: x and y`,
    '3 the average so far: x and y',
  ], [k]);
  // bold 11px text runs a little wider than textW's estimate for plain text
  // two lines' room when the longest title (k = −99) would need it, whatever k is now
  const twoLines = Math.max(...[...titles, '2 turned back by −99 × the angle: x and y'].map((s) => textW(s, 11) * 1.08)) + 12 + READ_W > R - L;
  const titleH = titleBand(twoLines);
  const rowTop = useMemo(() => rowTopOf(titleH), [titleH]);
  const axesB = rowTop(2) + ROW_H;
  const H = axesB + TICKS_H + NAME_H + legendRows * LEGEND_ROW + 4;
  const X = useMemo(() => scaleLinear().domain([c.min, c.max]).range([L, R]), [c, L, R]);
  const Ys = useMemo(() => [0, 1, 2].map((i) => scaleLinear().domain([-data.top, data.top]).range([rowTop(i) + ROW_H, rowTop(i)])), [data.top, rowTop]);

  const picture = useMemo(() => {
    if (w <= 0) return null;
    const { ts, stored, turned, used, N, top } = data;
    const ticks = coordTicks(c);
    const yTicks = [-top, 0, top];
    const end = used.average;
    // step 3: the average so far. Every position: one value per position, ending at the average.
    // N positions: a step from one position to the next.
    const sts: number[] = [], sx: number[] = [], sy: number[] = [];
    if (N === null) {
      used.ts.forEach((t, i) => { sts.push(t); sx.push(used.soFar[i]!.x); sy.push(used.soFar[i]!.y); });
    } else {
      used.ts.forEach((t, i) => {
        const next = i + 1 < used.ts.length ? used.ts[i + 1]! : c.max;
        sts.push(t, next); sx.push(used.soFar[i]!.x, used.soFar[i]!.x); sy.push(used.soFar[i]!.y, used.soFar[i]!.y);
      });
    }
    sts.push(c.max); sx.push(end.x); sy.push(end.y);
    const curves: [number[], number[], number[]][] = [
      [ts, stored.map((p) => p.x), stored.map((p) => p.y)],
      [ts, turned.map((p) => p.x), turned.map((p) => p.y)],
      [sts, sx, sy],
    ];
    const rows: ReactNode[] = curves.map(([tt, xs, ys], i) => {
      const Y = Ys[i]!, T = rowTop(i), B = T + ROW_H;
      return (
        <g key={i}>
          <text x={L} y={T - titleH + 12} className="pull-row-t">{titles[i]}</text>
          {yTicks.map((v) => <line key={'g' + v} x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke={INK.grid} />)}
          {ticks.map((v) => <line key={'gx' + v} x1={X(v)} x2={X(v)} y1={T} y2={B} stroke={INK.grid} />)}
          <path d={pathOf(tt, xs, X, Y)} fill="none" stroke={INK.x} strokeWidth={1.5} strokeLinejoin="round" />
          <path d={pathOf(tt, ys, X, Y)} fill="none" stroke={INK.y} strokeWidth={1.5} strokeLinejoin="round" />
          {i === 1 ? <LevelLines L={L} R={R} T={T} B={B} yx={Y(end.x)} yy={Y(end.y)} end={end} /> : null}
          {N !== null ? used.ts.map((t, j) => {
            const p = i === 0 ? used.stored[j]! : i === 1 ? used.turned[j]! : used.soFar[j]!;
            return (
              <g key={'n' + j}>
                <circle cx={X(t)} cy={Y(p.x)} r={3.5} fill="#fff" stroke={INK.dim} strokeWidth={1.3} />
                <circle cx={X(t)} cy={Y(p.y)} r={3.5} fill="#fff" stroke={INK.dim} strokeWidth={1.3} />
              </g>
            );
          }) : null}
          <rect x={L + 0.5} y={T + 0.5} width={R - L - 1} height={ROW_H - 1} fill="none" stroke={INK.axis} />
          {ticks.map((v) => (
            <g key={'t' + v}>
              <line x1={X(v)} x2={X(v)} y1={B} y2={B - 4} stroke={INK.axis} />
              <line x1={X(v)} x2={X(v)} y1={T} y2={T + 4} stroke={INK.axis} />
            </g>
          ))}
          {yTicks.map((v) => (
            <g key={'yt' + v}>
              <line x1={L} x2={L + 4} y1={Y(v)} y2={Y(v)} stroke={INK.axis} />
              <line x1={R} x2={R - 4} y1={Y(v)} y2={Y(v)} stroke={INK.axis} />
              <text x={L - 5} y={Y(v)} className="pull-tick" textAnchor="end" dominantBaseline="middle">{fmtTick(v)}</text>
            </g>
          ))}
        </g>
      );
    });
    // the end of step 3: the average, marked and named
    const Y3 = Ys[2]!;
    const hiV = Math.max(end.x, end.y), loV = Math.min(end.x, end.y);
    const endText = `${N === null ? 'the average of every position' : `the average of the ${N} position${N === 1 ? '' : 's'}`}: ${fmtPair(end)}`;
    const T3 = rowTop(2);
    let ly = Y3(hiV) - 13;
    if (ly < T3 + 10) ly = Y3(loV) + 13;
    ly = Math.max(T3 + 10, Math.min(T3 + ROW_H - 10, ly));
    // tick labels along the bottom: thinned out when they would collide
    const tickLabels = ticks.filter((_, i) => (R - L) / Math.max(1, ticks.length - 1) >= 34 || i % 2 === 0);
    return (
      <g>
        {rows}
        <circle cx={X(c.max)} cy={Y3(end.x)} r={4} fill="#fff" stroke={INK.aqua} strokeWidth={2} />
        <circle cx={X(c.max)} cy={Y3(end.y)} r={4} fill="#fff" stroke={INK.aqua} strokeWidth={2} />
        <BoxLabel x={R - 12} y={ly} text={endText} anchor="end" />
        {tickLabels.map((v) => <text key={'xl' + v} x={v === c.max ? X(v) + 6 : X(v)} y={axesB + 13} className="pull-tick" textAnchor={v === c.max ? 'end' : 'middle'}>{coordTick(c, v)}</text>)}
        <text x={(L + R) / 2} y={axesB + TICKS_H + 12} className="pull-axisname" textAnchor="middle">{coordAxis(c)}</text>
        <text transform={`translate(11 ${(M.t + axesB) / 2}) rotate(-90)`} className="pull-axisname" textAnchor="middle">x and y (same scale in all three)</text>
        {legend.map((row, ri) => row.map((it) => {
          const cy = axesB + TICKS_H + NAME_H + ri * LEGEND_ROW + 9;
          const x0 = it.x;
          return (
            <g key={it.label}>
              {it.kind === 'x' || it.kind === 'y' ? <line x1={x0} x2={x0 + 22} y1={cy} y2={cy} stroke={INK[it.kind]} strokeWidth={1.5} /> : null}
              {it.kind === 'pick' ? (
                <g>
                  <line x1={x0 + 11} x2={x0 + 11} y1={cy - 6} y2={cy + 6} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
                  <circle cx={x0 + 11} cy={cy} r={3.5} fill="#fff" stroke={INK.axis} strokeWidth={1.5} />
                </g>
              ) : null}
              {it.kind === 'pos' ? <circle cx={x0 + 11} cy={cy} r={3.5} fill="#fff" stroke={INK.dim} strokeWidth={1.3} /> : null}
              <text x={x0 + 27} y={cy} dominantBaseline="middle" className="pull-legend-t">{it.label}</text>
            </g>
          );
        }))}
      </g>
    );
  }, [w, data, c, X, Ys, L, R, axesB, legend, titles, titleH, rowTop]);

  const tAt = (e: RPointerEvent<SVGSVGElement>, fresh: boolean) => {
    if (fresh || !rect.current) rect.current = { left: e.currentTarget.getBoundingClientRect().left };
    const px = e.clientX - rect.current.left;
    return { t: X.invert(Math.min(Math.max(px, L), R)), inside: px >= L - 4 && px <= R + 4 };
  };
  const setHover = usePull.getState().setHoverT;

  return (
    <div className="pull-plot fig" ref={box} style={{ height: H }}>
      {w > 0 && (
        <svg
          width={w} height={H} role="img" tabIndex={0} className="pull-pickable"
          aria-label={`Three plots against ${c.name}: what is stored, turned back by ${fmtNum(k)} × the angle, and the average so far. Click, drag or use the arrow keys to move your position.`}
          onKeyDown={onKey}
          onPointerEnter={(e) => { rect.current = { left: e.currentTarget.getBoundingClientRect().left }; }}
          onPointerDown={(e) => {
            const p = tAt(e, true);
            if (!p.inside) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            onPick(p.t);
          }}
          onPointerMove={(e) => {
            const p = tAt(e, false);
            if (dragging.current) onPick(p.t);
            setHover(p.inside || dragging.current ? p.t : null);
          }}
          onPointerUp={(e) => { dragging.current = false; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
          onPointerLeave={() => { if (!dragging.current) setHover(null); }}
        >
          {picture}
          <Markers shape={shape} terms={terms} axis={axis} fixed={fixed} c={c} k={k} used={data.used} X={X} Ys={Ys} R={R} rowTop={rowTop} />
        </svg>
      )}
    </div>
  );
}

interface MarkerProps {
  shape: ShapeInfo; terms: Term[]; axis: Axis; fixed: number; c: Coord; k: number; used: Pulled;
  X: (t: number) => number; Ys: ((v: number) => number)[]; R: number;
  rowTop(i: number): number;
}

/** A pair written with x in the x colour and y in the y colour, as SVG text pieces. */
function PairSpans({ p }: { p: Pair }) {
  return (
    <>
      <tspan>(</tspan><tspan className="pull-tx">{fmtNum(p.x)}</tspan><tspan>, </tspan><tspan className="pull-ty">{fmtNum(p.y)}</tspan><tspan>)</tspan>
    </>
  );
}

/** Your position (or the pointer) through all three plots: the only part that follows `live`. */
const Markers = memo(function Markers(p: MarkerProps) {
  const { shape, terms, axis, fixed, c, k, used, X, Ys, R, rowTop } = p;
  const liveT = useStore((s) => (axis === 'u' ? s.live.u : s.live.v));
  const walkT = usePull((s) => s.walkT);
  const hoverT = usePull((s) => s.hoverT);
  const posT = walkT ?? liveT;
  const at = (t: number): [Pair, Pair, Pair] => [
    pairOnLine(shape, terms, axis, t, fixed),
    turnedAt(shape, terms, axis, fixed, k, t),
    soFarAt(used, t, c.min, c.max),
  ];

  const show = (t: number, kind: 'pos' | 'hover') => {
      const vals = at(t);
      const x = X(t);
      return (
        <g key={kind} pointerEvents="none">
          {[0, 1, 2].map((i) => {
            const Y = Ys[i]!, T = rowTop(i);
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={T} y2={T + ROW_H} stroke={kind === 'pos' ? INK.axis : INK.faint} strokeWidth={kind === 'pos' ? 0.8 : 1} strokeDasharray={kind === 'pos' ? '3 2' : undefined} />
                <circle cx={x} cy={Y(vals[i]!.x)} r={kind === 'pos' ? 4 : 3} fill="#fff" stroke={INK.axis} strokeWidth={1.5} />
                <circle cx={x} cy={Y(vals[i]!.y)} r={kind === 'pos' ? 4 : 3} fill="#fff" stroke={INK.axis} strokeWidth={1.5} />
              </g>
            );
          })}
        </g>
      );
    };
  // the read-out in each title band: at the pointer while hovering, otherwise at your position
  const t = hoverT ?? posT;
  const vals = at(t);
  const where = `${hoverT !== null ? 'pointer' : 'your position'} at ${coordTick(c, t)}: `;
  return (
    <g>
      {show(posT, 'pos')}
      {hoverT !== null ? show(hoverT, 'hover') : null}
      {[0, 1, 2].map((i) => (
        <text key={'r' + i} x={R} y={rowTop(i) - 5} textAnchor="end" className="pull-read">
          {i === 0 ? <tspan className="pull-read-l">{where}</tspan> : null}
          <PairSpans p={vals[i]!} />
        </text>
      ))}
    </g>
  );
});
