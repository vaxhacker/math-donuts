/* Chart building blocks for the Views section, in the look of a technical computing tool (LOOK.md
   section 3): white axes with a full box, inward ticks, a solid grid, centred axis labels with units,
   a legend in a small bordered box inside the axes (or, where it would hide data, one row under
   them), white data tips with a pointer to their datum, and a colour bar wherever colour stands for
   a number. SVG drawn at the real pixel size of its box.

   Speed (SPEC.md section 18): a plot is two layers. The STATIC layer (grid, axes, ticks, legend and
   the figure's own data marks) is built once per change of size, scales or `dataKey`; the MARKS
   layer (your position, hover dots) is cheap and redrawn on every render. No layout is read while
   rendering: sizes come from ResizeObserver, the pointer's box is read once when the pointer arrives.
   Line colours: x --st-a, y --st-b, worked out --st-c, put in / comparison --st-d. */

import { scaleLinear, type ScaleLinear } from 'd3-scale';
import {
  memo, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react';
import { bandPath, tooFine, wavePath } from './trace';

export type Ink = 'x' | 'y' | 'aqua' | 'put' | 'ink' | 'dim' | 'faint' | 'grid' | 'axis' | 'bad';
export const INK: Record<Ink, string> = {
  x: 'var(--st-a)', y: 'var(--st-b)', aqua: 'var(--st-c)', put: 'var(--st-d)', ink: 'var(--st-ink)',
  dim: 'var(--st-dim)', faint: 'var(--st-faint)', grid: 'var(--st-grid)', axis: 'var(--st-axis)', bad: 'var(--st-bad)',
};

/** Rough width of a line of Plex Sans, for placing boxes (no measuring: rule 3). The default is the
 *  plots' text, var(--fs-1) of src/app/tokens.css (11px). */
export const textW = (s: string, px = 11) => s.length * px * 0.53;

/* ---------- measuring ---------- */

/** Width of an element, from a ResizeObserver (read once when the element arrives, then only on
 *  resize). A callback ref, so an element that appears later (after an empty state) is measured too. */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    setW(Math.floor(el.clientWidth));
    const ro = new ResizeObserver((es) => {
      const cw = Math.floor(es[0]?.contentRect.width ?? el.clientWidth);
      setW((old) => (old === cw ? old : cw));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/** The box of an element, read when the pointer arrives or presses (not on every move). */
export function usePointerBox() {
  const box = useRef<DOMRect | null>(null);
  const read = (el: Element) => { box.current = el.getBoundingClientRect(); };
  const local = (e: RPointerEvent<Element>): [number, number] => {
    if (!box.current) read(e.currentTarget);
    const r = box.current!;
    return [e.clientX - r.left, e.clientY - r.top];
  };
  return { read, local, forget: () => { box.current = null; } };
}

/* ---------- types ---------- */

export interface Margin { l: number; r: number; t: number; b: number }
export interface Scales { x: ScaleLinear<number, number>; y: ScaleLinear<number, number>; w: number; h: number; m: Margin }
export interface Hover { x: number; y: number; px: number; py: number }

export interface TipRow { name: string; value: string; ink?: 'x' | 'y' | 'aqua' }
/** A data tip: rows of name / value, pointing at a datum (data values), or at the pointer. */
export interface DataTip { rows: TipRow[]; at?: { x: number; y: number } }

export type LegendKind = 'line' | 'dashed' | 'marker' | 'bar' | 'outline' | 'pick' | 'faint' | 'tick';
export interface LegendEntry { kind: LegendKind; ink: Ink; label: string }

export interface ColorBar {
  /** Gradient stops from the bottom (0) to the top (1). */
  stops: { o: number; c: string }[];
  ticks: { at: number; label: string }[];
  /** The value at the bottom and the top. */
  lo: number;
  hi: number;
  title: string;
}

export interface PlotProps {
  height: number;
  margin?: Partial<Margin>;
  xDomain: [number, number];
  yDomain: [number, number];
  xTicks: number[];
  yTicks: number[];
  xTick(v: number): string;
  yTick(v: number): string;
  /** Axis labels, with units. */
  xName: string;
  yName: string;
  ariaLabel: string;
  /** The figure's data marks (curves, bars, images): drawn again only when `dataKey`, the size or
   *  the scales change. */
  data?(s: Scales): ReactNode;
  dataKey?: readonly unknown[];
  /** Marks that move (your position, hover dots): cheap, drawn on every render. */
  marks?(s: Scales, hover: Hover | null): ReactNode;
  legend?: LegendEntry[];
  legendAt?: 'ne' | 'nw' | 'se' | 'sw';
  /** Data points the legend should keep clear of: it goes to the corner covering fewest of them,
   *  or under the axes as one row when every corner would hide data. Part of the data (`dataKey`). */
  legendAvoid?: [number, number][];
  /** The legend always as one row under the axes, never inside them: for a figure whose data changes
   *  at a press and whose height must not (SPEC.md section 28). */
  legendUnder?: boolean;
  colorBar?: ColorBar;
  /** Static marks outside the axes box (not clipped), for example a row of marks under the axis
   *  numbers. Part of the data (`dataKey`). */
  outside?(s: Scales): ReactNode;
  /** No grid (for an image filling the axes). */
  noGrid?: boolean;
  /** Pointer down or drag inside the axes, in data values. */
  onPick?(x: number, y: number): void;
  /** The pointer moved over the axes (null when it left). */
  onHoverAt?(x: number | null, y: number | null): void;
  /** Hover data tip for a data position. */
  tip?(x: number, y: number): DataTip | null;
  /** Your position's fixed data tip, shown when not hovering. */
  pickedTip?: DataTip | null;
  onKeyDown?(e: KeyboardEvent<SVGSVGElement>): void;
}

const DEFAULT_M: Margin = { l: 50, r: 16, t: 8, b: 36 };
const CB_W = 62;

/** Which tick labels to print so that they do not collide: every one, or every second, third … */
export function thinTicks(px: number[], labels: string[], gap = 6): boolean[] {
  const widest = Math.max(0, ...labels.map((l) => textW(l)));
  let space = Infinity;
  for (let i = 1; i < px.length; i++) space = Math.min(space, Math.abs(px[i]! - px[i - 1]!));
  const every = space >= widest + gap ? 1 : Math.ceil((widest + gap) / Math.max(1, space));
  return px.map((_, i) => i % every === 0 || (i === px.length - 1 && (px.length - 1) % every === 0));
}

export function Plot(props: PlotProps): JSX.Element {
  const {
    height, xDomain, yDomain, xTicks, yTicks, xTick, yTick, xName, yName, ariaLabel,
    onPick, onHoverAt, tip, pickedTip, onKeyDown, legend, legendAt = 'ne', colorBar, noGrid,
  } = props;
  const mm = { ...DEFAULT_M, ...props.margin };
  if (colorBar) mm.r += CB_W;
  const [box, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Hover | null>(null);
  const dragging = useRef(false);
  const pbox = usePointerBox();
  const gid = 'vcb' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const s: Scales = useMemo(() => {
    const m = mm;
    const R = Math.max(m.l + 10, w - m.r), B = height - m.b;
    return {
      x: scaleLinear().domain(xDomain).range([m.l, R]),
      y: scaleLinear().domain(yDomain).range([B, m.t]),
      w, h: height, m,
    };
  }, [w, height, xDomain[0], xDomain[1], yDomain[0], yDomain[1], mm.l, mm.r, mm.t, mm.b]); // eslint-disable-line
  const L = s.m.l, T = s.m.t, R = s.x.range()[1]!, B = height - s.m.b;

  const legendKey = legend ? legend.map((e) => e.kind + e.ink + e.label).join('|') : '';
  // The static layer: grid, axes, ticks, legend and the data marks.
  const fixed = useMemo(() => {
    if (w <= 0) return { svg: null as ReactNode, where: legendAt, out: false };
    let where = legendAt, out = !!props.legendUnder;
    if (!out && legend && legend.length && props.legendAvoid) {
      const r0 = legendRect(legend, 'ne', L, R, T, B);
      let best = Infinity;
      for (const c of ['ne', 'nw', 'se', 'sw'] as const) {
        const x0 = c.endsWith('e') ? R - r0.w - 6 : L + 6, y0 = c.startsWith('n') ? T + 6 : B - r0.h - 6;
        let n = 0;
        for (const [a, b] of props.legendAvoid) {
          const px = s.x(a), py = s.y(b);
          if (px >= x0 && px <= x0 + r0.w && py >= y0 && py <= y0 + r0.h) n++;
        }
        if (n < best) { best = n; where = c; }
      }
      // every corner would hide data, or the box would fill too much of a narrow plot: under the axes
      out = best > 0 || r0.w > (R - L) * 0.6;
    }
    const xpx = xTicks.map((t) => s.x(t)), ypx = yTicks.map((t) => s.y(t));
    const xl = xTicks.map(xTick), yl = yTicks.map(yTick);
    const xShow = thinTicks(xpx, xl), yShow = ypx.map((_, i) => yTicks.length <= Math.max(2, Math.floor((B - T) / 16)) || i % 2 === 0);
    const tickIn = 4;
    const svg = (
      <>
        {!noGrid && ypx.map((p, i) => <line key={'gy' + i} x1={L} x2={R} y1={p} y2={p} stroke={INK.grid} />)}
        {!noGrid && xpx.map((p, i) => <line key={'gx' + i} x1={p} x2={p} y1={T} y2={B} stroke={INK.grid} />)}
        <g clipPath={`url(#${gid}c)`}>{props.data ? props.data(s) : null}</g>
        <defs><clipPath id={`${gid}c`}><rect x={L - 6} y={T - 6} width={R - L + 12} height={B - T + 12} /></clipPath></defs>
        <rect x={L + 0.5} y={T + 0.5} width={R - L - 1} height={B - T - 1} fill="none" stroke={INK.axis} />
        {xpx.map((p, i) => (
          <g key={'tx' + i}>
            <line x1={p} x2={p} y1={B} y2={B - tickIn} stroke={INK.axis} />
            <line x1={p} x2={p} y1={T} y2={T + tickIn} stroke={INK.axis} />
            {xShow[i] ? <text x={p} y={B + 12} className="views-tick" textAnchor="middle">{xl[i]}</text> : null}
          </g>
        ))}
        {ypx.map((p, i) => (
          <g key={'ty' + i}>
            <line x1={L} x2={L + tickIn} y1={p} y2={p} stroke={INK.axis} />
            <line x1={R} x2={R - tickIn} y1={p} y2={p} stroke={INK.axis} />
            {yShow[i] ? <text x={L - 4} y={p} className="views-tick" textAnchor="end" dominantBaseline="middle">{yl[i]}</text> : null}
          </g>
        ))}
        <text x={(L + R) / 2} y={height - 6} className="views-axisname" textAnchor="middle">{xName}</text>
        <text transform={`translate(11 ${(T + B) / 2}) rotate(-90)`} className="views-axisname" textAnchor="middle">{yName}</text>
        {legend && legend.length && !out ? <Legend entries={legend} where={where} L={L} R={R} T={T} B={B} /> : null}
        {colorBar ? <ColorBarSvg cb={colorBar} x0={R + 10} T={T} B={B} gid={gid} /> : null}
        {props.outside ? props.outside(s) : null}
      </>
    );
    return { svg, where, out };
  }, [s, noGrid, xTicks.join(), yTicks.join(), xName, yName, legendKey, !!props.legendUnder, colorBar, gid, ...(props.dataKey ?? [])]); // eslint-disable-line

  const at = (e: RPointerEvent<SVGSVGElement>) => {
    const [px, py] = pbox.local(e);
    const inside = px >= L - 4 && px <= R + 4 && py >= T - 4 && py <= B + 4;
    const cx = Math.min(Math.max(px, L), R), cy = Math.min(Math.max(py, T), B);
    return { inside, px: cx, py: cy, x: s.x.invert(cx), y: s.y.invert(cy) };
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    pbox.read(e.currentTarget);
    const p = at(e);
    if (!p.inside || !onPick) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onPick(p.x, p.y);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const p = at(e);
    if (dragging.current && onPick) onPick(p.x, p.y);
    const on = p.inside || dragging.current;
    setHover(on ? { x: p.x, y: p.y, px: p.px, py: p.py } : null);
    onHoverAt?.(on ? p.x : null, on ? p.y : null);
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const leave = () => { pbox.forget(); if (!dragging.current) { setHover(null); onHoverAt?.(null, null); } };

  const hoverTip = hover && tip ? tip(hover.x, hover.y) : null;
  const shownTip = hoverTip ?? (hover ? null : pickedTip ?? null);
  const tipPx = shownTip ? (shownTip.at ? s.x(shownTip.at.x) : hover?.px ?? 0) : 0;
  const tipPy = shownTip ? (shownTip.at ? s.y(shownTip.at.y) : hover?.py ?? 0) : 0;
  const avoid = legend && legend.length && w > 0 && !fixed.out ? legendRect(legend, fixed.where, L, R, T, B) : undefined;

  return (
    <div className="views-plotwrap">
      <div className="views-plot fig" ref={box} style={{ height }}>
        {w > 0 && (
          <svg
            width={w} height={height} role="img" aria-label={ariaLabel}
            tabIndex={onKeyDown ? 0 : undefined} onKeyDown={onKeyDown}
            onPointerEnter={(e) => pbox.read(e.currentTarget)}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave}
            className={onPick ? 'views-pickable' : undefined}
          >
            {fixed.svg}
            <g clipPath={`url(#${gid}c)`}>{props.marks ? props.marks(s, hover) : null}</g>
          </svg>
        )}
        {shownTip ? <Tip px={tipPx} py={tipPy} w={w} h={B} minTop={T} rows={shownTip.rows} avoid={avoid} /> : null}
      </div>
      {legend && legend.length && fixed.out ? <KeyRow entries={legend} /> : null}
    </div>
  );
}

/* ---------- legend ---------- */

export interface Rect { x: number; y: number; w: number; h: number }

/** Where a legend box sits inside the axes. */
export function legendRect(entries: LegendEntry[], where: 'ne' | 'nw' | 'se' | 'sw', L: number, R: number, T: number, B: number): Rect {
  const wBox = Math.ceil(Math.max(...entries.map((e) => textW(e.label))) + 22 + 16);
  const hBox = entries.length * 15 + 6;
  return { x: where.endsWith('e') ? R - wBox - 6 : L + 6, y: where.startsWith('n') ? T + 6 : B - hBox - 6, w: wBox, h: hBox };
}

export function Legend(props: { entries: LegendEntry[]; where: 'ne' | 'nw' | 'se' | 'sw'; L: number; R: number; T: number; B: number }) {
  const { entries, where, L, R, T, B } = props;
  const rowH = 15, sw = 22;
  const { x: x0, y: y0, w: wBox, h: hBox } = legendRect(entries, where, L, R, T, B);
  return (
    <g pointerEvents="none" className="views-legend">
      <rect x={x0 + 0.5} y={y0 + 0.5} width={wBox} height={hBox} fill="#fff" stroke={INK.axis} />
      {entries.map((e, i) => {
        const cy = y0 + 3 + rowH * i + rowH / 2 + 0.5;
        const sx = x0 + 6;
        return (
          <g key={e.label}>
            {legendSample(e, sx, cy, sw)}
            <text x={sx + sw + 5} y={cy} dominantBaseline="middle" className="views-legend-t">{e.label}</text>
          </g>
        );
      })}
    </g>
  );
}

/** The legend as one row under the axes, for a plot too narrow to hold it without hiding data. */
export const KeyRow = memo(function KeyRow({ entries }: { entries: LegendEntry[] }) {
  return (
    <ul className="views-keyrow" aria-label="Key">
      {entries.map((e) => (
        <li key={e.label}>
          <svg width={22} height={12} aria-hidden="true">{legendSample(e, 0, 6, 22)}</svg>
          <span>{e.label}</span>
        </li>
      ))}
    </ul>
  );
});

function legendSample(e: LegendEntry, x: number, cy: number, sw: number): ReactNode {
  const c = INK[e.ink];
  switch (e.kind) {
    case 'line': return <line x1={x} x2={x + sw} y1={cy} y2={cy} stroke={c} strokeWidth={1.5} />;
    case 'faint': return <line x1={x} x2={x + sw} y1={cy} y2={cy} stroke={c} strokeWidth={1} opacity={0.6} />;
    case 'dashed': return <line x1={x} x2={x + sw} y1={cy} y2={cy} stroke={c} strokeWidth={1} strokeDasharray="4 3" />;
    case 'marker': return <circle cx={x + sw / 2} cy={cy} r={3.5} fill="#fff" stroke={c} strokeWidth={1.5} />;
    case 'bar': return <rect x={x + 5} y={cy - 5} width={sw - 10} height={10} fill={c} />;
    case 'outline': return <rect x={x + 5} y={cy - 5} width={sw - 10} height={10} fill="none" stroke={c} strokeWidth={1.5} />;
    case 'tick': return <line x1={x + sw / 2} x2={x + sw / 2} y1={cy - 2} y2={cy + 2} stroke={c} strokeWidth={1} />;
    case 'pick': return (
      <g>
        <line x1={x} x2={x + sw} y1={cy} y2={cy} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
        <circle cx={x + sw / 2} cy={cy} r={3.5} fill="#fff" stroke={INK.axis} strokeWidth={1.5} />
      </g>
    );
  }
}

/* ---------- colour bar ---------- */

function ColorBarSvg({ cb, x0, T, B, gid }: { cb: ColorBar; x0: number; T: number; B: number; gid: string }) {
  const wBar = 12;
  const yOf = (v: number) => B - ((v - cb.lo) / (cb.hi - cb.lo || 1)) * (B - T);
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id={`${gid}g`} x1="0" y1="1" x2="0" y2="0">
          {cb.stops.map((s, i) => <stop key={i} offset={s.o} stopColor={s.c} />)}
        </linearGradient>
      </defs>
      <rect x={x0} y={T} width={wBar} height={B - T} fill={`url(#${gid}g)`} />
      <rect x={x0 + 0.5} y={T + 0.5} width={wBar - 1} height={B - T - 1} fill="none" stroke={INK.axis} />
      {cb.ticks.map((t, i) => (
        <g key={t.label + t.at}>
          <line x1={x0} x2={x0 + 3} y1={yOf(t.at)} y2={yOf(t.at)} stroke={INK.axis} />
          <line x1={x0 + wBar} x2={x0 + wBar - 3} y1={yOf(t.at)} y2={yOf(t.at)} stroke={INK.axis} />
          {B - T > 120 || i % 2 === 0 ? <text x={x0 + wBar + 4} y={yOf(t.at)} dominantBaseline="middle" className="views-tick">{t.label}</text> : null}
        </g>
      ))}
      <text transform={`translate(${x0 + wBar + 44} ${(T + B) / 2}) rotate(-90)`} textAnchor="middle" className="views-axisname">{cb.title}</text>
    </g>
  );
}

/* ---------- marks ---------- */


/**
 * A wave through values v[i] at positions t[i] (data values), drawn truthfully however fast it is:
 * the line, at most four points a pixel column; or, where the fastest pattern on it goes round more
 * often than once every 3 pixels (`cycles` times across the plot), the band it fills. Use it inside a
 * plot's `data` layer; `bandOf` tells the figure whether to print TOO_FINE.
 */
export function Wave(props: { s: Scales; t: ArrayLike<number>; v: ArrayLike<number>; ink: Ink; cycles: number; width?: number; opacity?: number; clipPath?: string; dash?: string; outline?: boolean; bandPx?: number }) {
  const { s, t, v, ink, cycles, width = 1.5, opacity, clipPath, dash, outline, bandPx } = props;
  const n = t.length;
  const px = new Float64Array(n), py = new Float64Array(n);
  for (let i = 0; i < n; i++) { px[i] = s.x(t[i]!); py[i] = Number.isFinite(v[i]!) ? s.y(v[i]!) : NaN; }
  const plotW = s.x.range()[1]! - s.x.range()[0]!;
  if (tooFine(plotW, cycles, bandPx)) {
    // `outline`: a second band over a first (y over x) is drawn as its edge only, so both colours show
    return outline
      ? <path d={bandPath(px, py, Math.ceil(plotW / cycles))} fill="none" stroke={INK[ink]} strokeWidth={1.5} opacity={opacity} clipPath={clipPath} pointerEvents="none" />
      : <path d={bandPath(px, py, Math.ceil(plotW / cycles))} fill={INK[ink]} stroke={INK[ink]} strokeWidth={0.6} opacity={opacity ?? 0.45} clipPath={clipPath} pointerEvents="none" />;
  }
  return <path d={wavePath(px, py)} fill="none" stroke={INK[ink]} strokeWidth={width} strokeDasharray={dash} strokeLinejoin="round" opacity={opacity} clipPath={clipPath} pointerEvents="none" />;
}

/** Points for `legendAvoid` from long series: in each of `buckets` stretches along t, each series'
 *  lowest and highest value (so the legend still keeps clear of every part of a fast wave). */
export function avoidPoints(t: ArrayLike<number>, series: ArrayLike<number>[], buckets = 120): [number, number][] {
  const n = t.length, out: [number, number][] = [];
  if (!n) return out;
  const per = Math.max(1, Math.ceil(n / buckets));
  for (const v of series) {
    for (let a = 0; a < n; a += per) {
      let lo = Infinity, hi = -Infinity, tl = t[a]!, th = t[a]!;
      for (let i = a; i < Math.min(n, a + per); i++) {
        const y = v[i]!;
        if (!Number.isFinite(y)) continue;
        if (y < lo) { lo = y; tl = t[i]!; }
        if (y > hi) { hi = y; th = t[i]!; }
      }
      if (lo <= hi) { out.push([tl, lo]); if (hi !== lo) out.push([th, hi]); }
    }
  }
  return out;
}

/** The path data of a Wave, for a figure that draws the same path twice (a faint copy and a swept
 *  one): `band` true means it is a band to fill, not a line to stroke. */
export function waveD(s: Scales, pts: [number, number][], cycles: number, bandPx?: number): { d: string; band: boolean } {
  const n = pts.length;
  const px = new Float64Array(n), py = new Float64Array(n);
  for (let i = 0; i < n; i++) { px[i] = s.x(pts[i]![0]); py[i] = Number.isFinite(pts[i]![1]) ? s.y(pts[i]![1]) : NaN; }
  const band = bandOf(s, cycles, bandPx);
  return { d: band ? bandPath(px, py, Math.ceil((s.x.range()[1]! - s.x.range()[0]!) / Math.max(1e-9, cycles))) : wavePath(px, py), band };
}

/** Does a plot of these scales draw a wave going round `cycles` times as a band? */
export function bandOf(s: Scales, cycles: number, bandPx?: number): boolean {
  return tooFine(s.x.range()[1]! - s.x.range()[0]!, cycles, bandPx);
}

/** A text box laid over data: white with a 1px border, dark text. */
export function Label(props: { x: number; y: number; anchor?: 'start' | 'middle' | 'end'; children: string; s?: Scales; bad?: boolean }) {
  const { anchor = 'start', children, bad } = props;
  let { x } = props;
  const w = textW(children) + 10;
  if (props.s) {
    const lo0 = anchor === 'start' ? x - 5 : anchor === 'end' ? x - w + 5 : x - w / 2;
    const L = props.s.m.l + 2, R = props.s.w - props.s.m.r - 2;
    if (lo0 + w > R) x -= lo0 + w - R;
    if (lo0 < L) x += L - lo0;
  }
  const bx = anchor === 'start' ? x - 5 : anchor === 'end' ? x - w + 5 : x - w / 2;
  return (
    <g pointerEvents="none">
      <rect x={bx + 0.5} y={props.y - 8.5} width={w} height={16} fill="#fff" stroke={bad ? INK.bad : INK.axis} />
      <text x={x} y={props.y} dominantBaseline="middle" textAnchor={anchor} className="views-label" fill={bad ? INK.bad : INK.ink}>{children}</text>
    </g>
  );
}

/** Your position: a black-edged white dot with thin dashed lines to the two rulers. */
export function PickMark(props: { s: Scales; x: number; y?: number | null }) {
  const { s } = props;
  const X = s.x(props.x);
  const has = props.y !== undefined && props.y !== null && Number.isFinite(props.y);
  const Y = has ? s.y(props.y as number) : null;
  return (
    <g pointerEvents="none">
      <line x1={X} x2={X} y1={Y ?? s.m.t} y2={s.h - s.m.b} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
      {Y !== null ? <line x1={s.m.l} x2={X} y1={Y} y2={Y} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" /> : null}
      {Y !== null ? <circle cx={X} cy={Y} r={4} fill="#fff" stroke={INK.axis} strokeWidth={1.5} /> : null}
    </g>
  );
}

/** Another marked value on a curve (no dashed lines). */
export function Dot(props: { s: Scales; x: number; y: number; ink?: Ink; r?: number }) {
  const { s, ink = 'axis', r = 3.5 } = props;
  if (!Number.isFinite(props.y)) return null;
  return <circle cx={s.x(props.x)} cy={s.y(props.y)} r={r} fill="#fff" stroke={INK[ink]} strokeWidth={1.5} pointerEvents="none" />;
}

/* ---------- data tip ---------- */

/** A white data tip with a pointer to its datum at (px, py). Its own size comes from a
 *  ResizeObserver (never read during render), so a moving tip costs no layout. */
export function Tip(props: { px: number; py: number; w: number; h?: number; minTop?: number; rows: TipRow[]; avoid?: Rect }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 150, h: 60 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((es) => {
      const b = es[0]?.borderBoxSize?.[0];
      const nw = Math.round(b ? b.inlineSize : el.offsetWidth), nh = Math.round(b ? b.blockSize : el.offsetHeight);
      setSize((o) => (o.w === nw && o.h === nh ? o : { w: nw, h: nh }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = props.h ?? 10000;
  // try: right of the datum, left of it, then moved up or down so the box clears the legend
  const tops = [props.py - 11, props.py - size.h + 11, props.py - size.h - 30, props.py + 30];
  const hits = (x: number, y: number) => {
    const a = props.avoid;
    if (!a) return false;
    return x < a.x + a.w && x + size.w > a.x && y < a.y + a.h && y + size.h > a.y;
  };
  type Cand = { right: boolean; left: number; top: number };
  let pick: Cand | null = null;
  let first: Cand | null = null;
  for (const t0 of tops) {
    const top = Math.max(props.minTop ?? 2, Math.min(H - size.h - 2, t0));
    for (const right of [true, false]) {
      const left = right ? props.px + 12 : props.px - 12 - size.w;
      if (left < 2 || left + size.w > props.w - 2) continue;
      const c = { right, left, top };
      if (!first) first = c;
      if (!hits(left, top)) { pick = c; break; }
    }
    if (pick) break;
  }
  const { right, left, top } = pick ?? first ?? { right: true, left: Math.max(2, Math.min(props.w - size.w - 2, props.px + 12)), top: Math.max(2, tops[0]!) };
  const arrowTop = Math.max(2, Math.min(size.h - 14, props.py - top - 5));
  return (
    <div ref={ref} className={'datatip views-dt ' + (right ? 'views-dt-l' : 'views-dt-r')}
      style={{ transform: `translate(${Math.round(left)}px, ${Math.round(top)}px)`, ['--views-dt-y' as string]: `${arrowTop}px` }}>
      <dl>
        {props.rows.map((r) => (
          <div key={r.name} style={{ display: 'contents' }}>
            <dt>{r.name}</dt>
            <dd className={r.ink === 'x' ? 'c-x' : r.ink === 'y' ? 'c-y' : r.ink === 'aqua' ? 'c-c' : undefined}>{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ---------- helpers ---------- */

export function valueTicks(lo: number, hi: number, count = 5): number[] {
  return scaleLinear().domain([lo, hi]).ticks(count);
}
