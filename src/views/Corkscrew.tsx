/* The corkscrew figure (SPEC section 12): the line through your position laid out straight, an
   upright sheet of graph paper at every position on it, the stored pair marked on each sheet, the
   marks joined. Drawn as SVG with the small orthographic projection in corkscrewProjection.ts.
   Seen from the front it is the y wave, from above the x wave, from the end the path on graph paper.

   <CorkBox> draws one box from a trace (positions and their pairs) and a camera; <useLook> holds the
   camera shared by every box of one figure, the "look from" radio, the turn between views, free
   turning by drag and the double-click back to the corner. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { type Pair } from '../core';
import { INK, Legend, KeyRow, Tip, useWidth, usePointerBox, textW, type LegendEntry, type TipRow } from './chart';
import { LOOKS, HALF, LENGTH, project, cameraAxes, blendCamera, lookOf, type Camera, type LookName, type Vec3 } from './corkscrewProjection';
import { BAND_PX } from './trace';
import { fmtTick } from './words';

/* ---------- the camera shared by the boxes of one figure ---------- */

const reduced = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

export function useLook() {
  const [cam, setCam] = useState<Camera>(LOOKS.corner);
  const camRef = useRef(cam);
  camRef.current = cam;
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const turnTo = (name: LookName) => {
    cancelAnimationFrame(raf.current);
    const from = camRef.current, to = LOOKS[name];
    if (reduced()) { setCam(to); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const s = Math.min(1, (now - t0) / 600);
      setCam(blendCamera(from, to, s));
      if (s < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const dragBy = (dTurn: number, dTilt: number) => {
    cancelAnimationFrame(raf.current);
    setCam((c) => ({ turn: Math.max(-90, Math.min(180, c.turn + dTurn)), tilt: Math.max(-89, Math.min(90, c.tilt + dTilt)) }));
  };
  return { cam, look: lookOf(cam), turnTo, dragBy, reset: () => turnTo('corner') };
}
export type Look = ReturnType<typeof useLook>;

const LOOK_WORDS: { name: LookName; label: string }[] = [
  { name: 'corner', label: 'a corner' },
  { name: 'front', label: 'the front' },
  { name: 'above', label: 'above' },
  { name: 'end', label: 'the end' },
];

/** The "look from" radio. */
export function LookRadio({ look }: { look: Look }) {
  return (
    <span className="views-ctl" role="radiogroup" aria-label="Look from">
      <span className="views-ctl-l">look from</span>
      {LOOK_WORDS.map((l) => (
        <button key={l.name} type="button" role="radio" className="tbtn" aria-checked={look.look === l.name} onClick={() => look.turnTo(l.name)}>
          {l.label}
        </button>
      ))}
    </span>
  );
}


/** The one line under the corkscrew in the row (SPEC section 38): what the view shows. */
export function lookShort(look: LookName | null): string {
  switch (look) {
    case 'front': return 'From the front: the y wave.';
    case 'above': return 'From above: the x wave.';
    case 'end': return 'From the end: the path on graph paper, the faint path of the arrows’ tip.';
    case 'corner': return 'Floor: the x wave. Back wall: the y wave. End wall: the path on graph paper.';
    default: return 'Turned by hand: double-click for the corner.';
  }
}

/* ---------- one box ---------- */

export interface CorkTrace {
  /** Positions along the line (the coordinate's own values), ascending, and the pair at each. */
  ts: number[];
  pairs: Pair[];
  axis: { min: number; max: number; ticks: number[]; tick(v: number): string; name: string };
  /** Where you are now on the line, and the pair there. */
  liveT: number;
  livePair: Pair;
  /** The two ends do not meet on a line that wraps (a number that is not whole). */
  fail?: boolean;
  /** How many times the fastest pattern on the trace goes round along the ruler (for drawing it truthfully). */
  cycles?: number;
}

export interface CorkBoxProps extends CorkTrace {
  look: Look;
  height: number;
  /** Keep exactly `height` (the row of two figures, SPEC section 36), not taller in a wide window. */
  exact?: boolean;
  /** pairs are drawn with this many world units per unit of x or y (shared by every box) */
  top: number;
  small?: boolean;
  ariaLabel: string;
  onPick?(t: number): void;
  onHover?(t: number | null): void;
  tipRows(i: number): TipRow[];
  liveRows: TipRow[];
  onKeyDown?(e: KeyboardEvent<SVGSVGElement>): void;
  children?: ReactNode;
  /** Set by the box to a function that moves the trace and your position's marks already drawn
   *  (SPEC 54.1: a run's beat) to these pairs, with no render; null draws them afresh. */
  liveRef?: { current: ((pairs: Pair[] | null | 'forget', livePair?: Pair) => void) | null };
}

type P2 = [number, number];

/** A shadow too fine to draw each twist: the band it fills on the floor or the back wall (its lowest
 *  and highest value over one twist round each pixel of ruler), as a closed path. */
function bandPath(pairs: Pair[], ts: number[], B: { k: number; fOf: (t: number) => number; S: (p: Vec3) => P2; rulerPx: number }, cycles: number, which: 'floor' | 'wall', d: (pts: P2[]) => string): string {
  const { k, fOf, S, rulerPx } = B;
  const H = HALF;
  const cols = Math.max(2, Math.round(rulerPx));
  const lo = new Float64Array(cols).fill(Infinity), hi = new Float64Array(cols).fill(-Infinity), at = new Float64Array(cols);
  pairs.forEach((p, i) => {
    const f = fOf(ts[i]!), b = Math.min(cols - 1, Math.max(0, Math.floor(f * cols)));
    const v = which === 'floor' ? p.x : p.y;
    if (v < lo[b]!) lo[b] = v;
    if (v > hi[b]!) hi[b] = v;
    at[b] = f;
  });
  const pt = (f: number, v: number): Vec3 => (which === 'floor' ? [f * LENGTH, -H, v * k] : [f * LENGTH, v * k, H]);
  // over one whole twist round each column: the range the wave covers there
  const half = Math.ceil(rulerPx / Math.max(1e-9, cycles) / 2);
  const fwd: P2[] = [], back: P2[] = [];
  for (let b = 0; b < cols; b++) {
    if (!(lo[b]! <= hi[b]!)) continue;
    let l = Infinity, h = -Infinity;
    for (let j = Math.max(0, b - half); j <= Math.min(cols - 1, b + half); j++) { if (lo[j]! < l) l = lo[j]!; if (hi[j]! > h) h = hi[j]!; }
    fwd.push(S(pt(at[b]!, l)));
    back.push(S(pt(at[b]!, h)));
  }
  return fwd.length ? d([...fwd, ...back.reverse()]) + 'Z' : '';
}
/** The legend sits inside the box from this width; narrower, it is a key row under the box. */
const LEGEND_IN_W = 820;
/** The room a key row under the box takes (two lines of the key) in a box of exact height. */
const KEY_UNDER_H = 44;

export function CorkBox(props: CorkBoxProps) {
  const { ts, pairs, axis, liveT, livePair, look, top, small, fail } = props;
  const cam = look.cam;
  const [box, w] = useWidth<HTMLDivElement>();
  // a wide window gets a taller main box, so the box is not held small by the height
  // exact: the box keeps `height` in all, the key under it included when it does not fit beside it
  const keyUnder = !small && w < LEGEND_IN_W;
  const height = small ? props.height : props.exact ? props.height - (keyUnder ? KEY_UNDER_H : 0) : Math.round(Math.max(props.height, Math.min(500, w * 0.26)));
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; mode: 'turn' | 'sheet'; moved: boolean } | null>(null);

  // Everything that does not move with your position is projected and drawn once per change of the
  // camera, the size or the trace (SPEC section 18, rule 1); your position is a small layer on top.
  const axisKey = `${axis.ticks.join()}|${axis.name}|${axis.min}|${axis.max}`;
  const H = HALF;
  // (in two parts: the box, its grids and rulers once per camera and size; the trace on top of it once
  // per trace, which during a run is every beat, SPEC 54)
  const B = useMemo(() => {
  const k = (HALF * 0.9) / top;
  const fOf = (t: number) => (t - axis.min) / (axis.max - axis.min || 1);

  // fit the box's eight corners to the space, with room for the rulers' numbers and names
  const corners: Vec3[] = [];
  for (const X of [0, LENGTH]) for (const Y of [-H, H]) for (const Z of [-H, H]) corners.push([X, Y, Z]);
  const pc = corners.map((c) => project(cam, c));
  const minX = Math.min(...pc.map((p) => p.x)), maxX = Math.max(...pc.map((p) => p.x));
  const minY = Math.min(...pc.map((p) => p.y)), maxY = Math.max(...pc.map((p) => p.y));
  // the legend sits top left: keep the box clear of it when there is room beside it
  const m = small ? { l: 30, r: 10, t: 8, b: 22 } : { l: w >= 820 ? 260 : 64, r: 30, t: 14, b: 50 };
  const sc = Math.max(1, Math.min((w - m.l - m.r) / Math.max(1e-6, maxX - minX), (height - m.t - m.b) / Math.max(1e-6, maxY - minY)));
  const ox = m.l + ((w - m.l - m.r) - (maxX - minX) * sc) / 2;
  const oy = m.t + ((height - m.t - m.b) - (maxY - minY) * sc) / 2;
  // the camera's axes once, not once a point (a trace has up to 12 points for each twist)
  const ax3 = cameraAxes(cam);
  const S = (p: Vec3): P2 => {
    const qx = ax3.right[0] * p[0] + ax3.right[1] * p[1] + ax3.right[2] * p[2];
    const qy = ax3.up[0] * p[0] + ax3.up[1] * p[1] + ax3.up[2] * p[2];
    return [ox + (qx - minX) * sc, oy + (maxY - qy) * sc];
  };
  const centre = S([LENGTH / 2, 0, 0]);

  const d = (pts: P2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const rA = S([0, -H, -H]), rB = S([LENGTH, -H, -H]);
  const rulerPx = Math.hypot(rB[0] - rA[0], rB[1] - rA[1]);

  // grids on the three walls you look into: floor (y lowest), back wall (x far side), end wall at the start
  const vt = [-top, -top / 2, 0, top / 2, top];
  const grid: JSX.Element[] = [];
  const gl = (a: Vec3, b: Vec3, key: string, strong = false) => {
    const [x1, y1] = S(a), [x2, y2] = S(b);
    grid.push(<line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke={strong ? INK.faint : INK.grid} strokeWidth={1} />);
  };
  for (const t of axis.ticks) {
    const X = fOf(t) * LENGTH;
    gl([X, -H, -H], [X, -H, H], 'fx' + t);
    gl([X, -H, H], [X, H, H], 'wx' + t);
  }
  for (const v of vt) {
    gl([0, -H, v * k], [LENGTH, -H, v * k], 'fz' + v);
    gl([0, v * k, H], [LENGTH, v * k, H], 'wy' + v);
    gl([0, v * k, -H], [0, v * k, H], 'ey' + v, v === 0);
    gl([0, -H, v * k], [0, H, v * k], 'ez' + v, v === 0);
  }
  // the box's twelve edges
  const edges: [Vec3, Vec3][] = [];
  for (const Y of [-H, H]) for (const Z of [-H, H]) edges.push([[0, Y, Z], [LENGTH, Y, Z]]);
  for (const X of [0, LENGTH]) for (const Z of [-H, H]) edges.push([[X, -H, Z], [X, H, Z]]);
  for (const X of [0, LENGTH]) for (const Y of [-H, H]) edges.push([[X, Y, -H], [X, Y, H]]);

  // the circle of radius 1 on the end wall, where it fits
  const unit = 1 * k <= H + 1e-9 ? Array.from({ length: 73 }, (_, i) => S([0, Math.sin((i * 5 * Math.PI) / 180) * k, Math.cos((i * 5 * Math.PI) / 180) * k])) : null;

  // rulers: position along the front floor edge, y up the front edge at the start, x along the floor edge at the start
  const rulers: JSX.Element[] = [];
  const ruler = (key: string, a: Vec3, b: Vec3, ticks: { at: number; label: string }[], name: string, along: (s: number) => Vec3) => {
    const A = S(a), B = S(b);
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 30) return; // seen end-on: this ruler is hidden
    const mid = S(along(0.5));
    let nx = mid[0] - centre[0], ny = mid[1] - centre[1];
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl; ny /= nl;
    ticks.forEach((t, i) => {
      const p = S(along(t.at));
      rulers.push(<line key={key + 't' + i} x1={p[0]} y1={p[1]} x2={p[0] + nx * 4} y2={p[1] + ny * 4} stroke={INK.axis} />);
      // the x and y rulers start at the same corner as the position ruler: leave that corner's number to it
      const shared = key !== 'pos' && i === 0;
      const show = small ? key === 'pos' && (i === 0 || i === ticks.length - 1) : !shared;
      if (show) {
        const lw = textW(t.label);
        rulers.push(<text key={key + 'l' + i} x={p[0] + nx * (10 + (lw / 2) * Math.abs(nx))} y={p[1] + ny * 12} className="views-tick" textAnchor="middle" dominantBaseline="middle">{t.label}</text>);
      }
    });
    if (!small) {
      const off = 34 + (textW(name) / 2) * Math.abs(nx);
      rulers.push(<text key={key + 'n'} x={mid[0] + nx * off} y={mid[1] + ny * (key === 'pos' ? 34 : 30)} className="views-axisname" textAnchor="middle" dominantBaseline="middle">{name}</text>);
    }
  };
  ruler('pos', [0, -H, -H], [LENGTH, -H, -H], axis.ticks.map((t) => ({ at: fOf(t), label: axis.tick(t) })), axis.name, (s) => [s * LENGTH, -H, -H]);
  ruler('y', [0, -H, -H], [0, H, -H], vt.filter((_, i) => i % 2 === 0).map((v) => ({ at: (v * k + H) / (2 * H), label: fmtTick(v) })), 'y', (s) => [0, -H + s * 2 * H, -H]);
  ruler('x', [0, -H, -H], [0, -H, H], vt.filter((_, i) => i % 2 === 0).map((v) => ({ at: (v * k + H) / (2 * H), label: fmtTick(v) })), 'x (away from you)', (s) => [0, -H, -H + s * 2 * H]);
  const back = w <= 0 ? null : (
    <>
      {grid}
      {unit ? <path d={d(unit)} fill="none" stroke={INK.faint} strokeWidth={0.8} strokeDasharray="2 2" /> : null}
      {edges.map(([a, b], i) => { const A = S(a), B = S(b); return <line key={'e' + i} x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={INK.axis} strokeWidth={0.8} />; })}
      {rulers}
    </>
  );
  // the centre line's points, for sliding the sheet along the ruler
  const ruler200 = Array.from({ length: 201 }, (_, i) => S([(i / 200) * LENGTH, 0, 0]));
  return { k, fOf, S, rulerPx, back, ruler200 };
  }, [cam.turn, cam.tilt, w, height, top, axisKey, small]); // eslint-disable-line

  const G = useMemo(() => {
  const { k, fOf, S, rulerPx } = B;
  const d = (pts: P2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const coil = pairs.map((p, i) => S([fOf(ts[i]!) * LENGTH, p.y * k, p.x * k]));
  const floor = pairs.map((p, i) => S([fOf(ts[i]!) * LENGTH, -H, p.x * k]));
  const wall = pairs.map((p, i) => S([fOf(ts[i]!) * LENGTH, p.y * k, H]));
  const endw = pairs.map((p) => S([0, p.y * k, p.x * k]));
  // too fine to draw each twist: fewer than 3 pixels of ruler for each one. The two shadows are then
  // drawn as the bands they fill on the floor and the back wall (their lowest and highest value for
  // each pixel of ruler), and the coil, which fills a tube, thinly.
  // (seen from the end the ruler is a point: the coil is then the path on graph paper, never too fine)
  const fine = (props.cycles ?? 0) > 0 && rulerPx >= 40 && rulerPx / (props.cycles ?? 1) < BAND_PX;
  const shadowBand = (which: 'floor' | 'wall'): string => bandPath(pairs, ts, B, props.cycles ?? 1, which, d);

  // names on the picture, each beside its own mark, dropped where it would sit on another
  const names: JSX.Element[] = [];
  if (!small && w > 0) {
    const placed: { x: number; y: number; w: number }[] = [];
    const name = (key: string, p: P2, text: string, ink: string, prefer: 'start' | 'end' = 'start') => {
      const tw = textW(text) + 10;
      const fits = (x: number) => x >= 2 && x + tw <= w - 2 && p[1] >= 8 && p[1] <= height - 8
        && !placed.some((q) => x < q.x + q.w && x + tw > q.x && Math.abs(q.y - p[1]) < 15);
      const right = p[0] + 6, left = p[0] - 6 - tw;
      const x0 = prefer === 'start' ? (fits(right) ? right : fits(left) ? left : null) : (fits(left) ? left : fits(right) ? right : null);
      if (x0 === null) return;
      placed.push({ x: x0, y: p[1], w: tw });
      names.push(
        <g key={key} pointerEvents="none">
          <rect x={x0 + 0.5} y={p[1] - 8.5} width={tw} height={16} fill="#fff" stroke={ink} />
          <text x={x0 + 5} y={p[1]} dominantBaseline="middle" className="views-label" fill={INK.ink}>{text}</text>
        </g>,
      );
    };
    const last = pairs.length - 1;
    name('n-floor', floor[last]!, 'x: the shadow on the floor', INK.x, 'end');
    name('n-wall', wall[Math.round(last * 0.8)]!, 'y: the shadow on the back wall', INK.y, 'end');
    name('n-coil', coil[Math.round(last * 0.55)]!, 'the stored pair along the line', INK.ink);
    name('n-end', S([0, -H * 0.95, -H]), 'the path on graph paper: the shadow on the end wall', INK.axis, 'end');
    name('n-centre', S([LENGTH, 0, 0]), 'centre line: the pair (0, 0)', INK.dim);
  }

  const stat = w <= 0 ? null : (
    <>
      {B.back}
      {/* the three shadows, then the centre line, then the corkscrew itself */}
      <path data-k="endw" d={d(endw)} fill="none" stroke={INK.dim} strokeWidth={1.2} opacity={0.75} />
      {fine
        ? <><path data-k="floor" d={shadowBand('floor')} fill={INK.x} stroke={INK.x} strokeWidth={0.6} opacity={0.55} /><path data-k="wall" d={shadowBand('wall')} fill={INK.y} stroke={INK.y} strokeWidth={0.6} opacity={0.55} /></>
        : <><path data-k="floor" d={d(floor)} fill="none" stroke={INK.x} strokeWidth={1.5} /><path data-k="wall" d={d(wall)} fill="none" stroke={INK.y} strokeWidth={1.5} /></>}
      {(() => { const A = S([0, 0, 0]), B = S([LENGTH, 0, 0]); return <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={INK.dim} strokeWidth={0.8} strokeDasharray="4 3" />; })()}
      <path data-k="coil" d={d(coil)} fill="none" stroke={INK.ink} strokeWidth={fine ? 0.6 : 1.75} strokeLinejoin="round" opacity={fine ? 0.8 : 1} />
      {fine && !small ? (() => {
        const text = 'too fine to draw each twist: the coil fills a tube, its shadows the bands they cover', tw = textW(text) + 10;
        const x0 = Math.max(2, w - tw - 4);
        return <g pointerEvents="none"><rect x={x0 + 0.5} y={4.5} width={tw} height={16} fill="#fff" stroke={INK.axis} /><text x={x0 + 5} y={12.5} dominantBaseline="middle" className="views-label" fill={INK.ink}>{text}</text></g>;
      })() : null}
      {fail ? (
        <g pointerEvents="none">
          <circle cx={coil[0]![0]} cy={coil[0]![1]} r={5} fill="none" stroke={INK.bad} strokeWidth={1.5} />
          <circle cx={coil[coil.length - 1]![0]} cy={coil[coil.length - 1]![1]} r={5} fill="none" stroke={INK.bad} strokeWidth={1.5} />
        </g>
      ) : null}
      {names}
    </>
  );
  return { k, fOf, S, coil, floor, wall, endw, stat, ruler200: B.ruler200, placedNames: names.length };
  }, [B, w, height, pairs, ts, small, fail, props.cycles]); // eslint-disable-line
  const { k, fOf, S, coil, floor, wall, endw, ruler200 } = G;
  const d = (pts: P2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');

  // your position: the sheet, the arrow, the dot, the dashed lines to the two shadows
  const fx = fOf(liveT) * LENGTH;
  const sheet = [S([fx, -H, -H]), S([fx, -H, H]), S([fx, H, H]), S([fx, H, -H])];
  const c0 = S([fx, 0, 0]);
  const tip = S([fx, livePair.y * k, livePair.x * k]);
  const onFloor = S([fx, -H, livePair.x * k]);
  const onWall = S([fx, livePair.y * k, H]);
  const arrowHead = (() => {
    const dx = tip[0] - c0[0], dy = tip[1] - c0[1], L = Math.hypot(dx, dy);
    if (L < 6) return null;
    const ux = dx / L, uy = dy / L, s = 7;
    return `M${tip[0]} ${tip[1]}L${tip[0] - ux * s - uy * s * 0.45} ${tip[1] - uy * s + ux * s * 0.45}L${tip[0] - ux * s + uy * s * 0.45} ${tip[1] - uy * s - ux * s * 0.45}Z`;
  })();

  /* A run's beat (SPEC 54.1): the trace and your position's marks moved in place, with the same
     projection; whatever React draws next (10 times a second) is moved again before it is painted.
     Null draws them afresh (new elements), so nothing of a moved place stays. */
  const svgRef = useRef<SVGSVGElement>(null);
  const liveLast = useRef<{ pairs: Pair[]; lp: Pair } | null>(null);
  const [liveEpoch, setLiveEpoch] = useState(0);
  const applyLive = (pairs: Pair[], lp: Pair) => {
    const svg = svgRef.current;
    if (!svg || pairs.length !== ts.length) return;
    const els = new Map<string, Element>();
    svg.querySelectorAll('[data-k]').forEach((e) => els.set(e.getAttribute('data-k')!, e));
    // (to a tenth of a pixel, as drawn; rounded without toFixed, which costs more)
    const r = (v: number) => Math.round(v * 10) / 10;
    const line = (f: (i: number) => Vec3): string => {
      let s = '';
      for (let i = 0; i < pairs.length; i++) { const q = S(f(i)); s += (i ? 'L' : 'M') + r(q[0]) + ' ' + r(q[1]); }
      return s;
    };
    const fine = (props.cycles ?? 0) > 0 && B.rulerPx >= 40 && B.rulerPx / (props.cycles ?? 1) < BAND_PX;
    const set = (key: string, attr: string, v: string) => els.get(key)?.setAttribute(attr, v);
    set('coil', 'd', line((i) => [fOf(ts[i]!) * LENGTH, pairs[i]!.y * k, pairs[i]!.x * k]));
    set('endw', 'd', line((i) => [0, pairs[i]!.y * k, pairs[i]!.x * k]));
    if (fine) {
      const fd = (pts: P2[]) => { let s = ''; for (let i = 0; i < pts.length; i++) s += (i ? 'L' : 'M') + r(pts[i]![0]) + ' ' + r(pts[i]![1]); return s; };
      set('floor', 'd', bandPath(pairs, ts, B, props.cycles ?? 1, 'floor', fd));
      set('wall', 'd', bandPath(pairs, ts, B, props.cycles ?? 1, 'wall', fd));
    } else {
      set('floor', 'd', line((i) => [fOf(ts[i]!) * LENGTH, -H, pairs[i]!.x * k]));
      set('wall', 'd', line((i) => [fOf(ts[i]!) * LENGTH, pairs[i]!.y * k, H]));
    }
    const T = S([fx, lp.y * k, lp.x * k]), F = S([fx, -H, lp.x * k]), Wl = S([fx, lp.y * k, H]);
    const pt = (key: string, a: P2, b: P2) => { const e = els.get(key); if (!e) return; e.setAttribute('x1', String(a[0])); e.setAttribute('y1', String(a[1])); e.setAttribute('x2', String(b[0])); e.setAttribute('y2', String(b[1])); };
    pt('p-lfloor', T, F); pt('p-lwall', T, Wl); pt('p-arrow', c0, T);
    set('p-cfloor', 'cx', String(F[0])); set('p-cfloor', 'cy', String(F[1]));
    set('p-cwall', 'cx', String(Wl[0])); set('p-cwall', 'cy', String(Wl[1]));
    set('p-tip', 'cx', String(T[0])); set('p-tip', 'cy', String(T[1]));
    const head = els.get('p-head');
    if (head) {
      const dx = T[0] - c0[0], dy = T[1] - c0[1], L = Math.hypot(dx, dy);
      if (L < 6) head.setAttribute('visibility', 'hidden');
      else {
        const ux = dx / L, uy = dy / L, s = 7;
        head.removeAttribute('visibility');
        head.setAttribute('d', `M${T[0]} ${T[1]}L${T[0] - ux * s - uy * s * 0.45} ${T[1] - uy * s + ux * s * 0.45}L${T[0] - ux * s + uy * s * 0.45} ${T[1] - uy * s - ux * s * 0.45}Z`);
      }
    }
  };
  useLayoutEffect(() => {
    if (liveLast.current) applyLive(liveLast.current.pairs, liveLast.current.lp);
    if (props.liveRef) {
      props.liveRef.current = (pairs, lp) => {
        // 'forget': what the box is about to draw is newer than the last places (your position moved)
        if (pairs === 'forget') liveLast.current = null;
        else if (pairs && lp) { liveLast.current = { pairs, lp }; applyLive(pairs, lp); }
        else if (liveLast.current) { liveLast.current = null; setLiveEpoch((e) => e + 1); }
      };
    }
  });

  // pointer: hover reads the nearest point; a click moves your position there; a drag, from anywhere,
  // slides your position (the sheet) along the ruler; a drag with Shift held, or with the right or the
  // middle button, turns the box (the owner, 2026-12-06: a plain drag turned everything, and the white
  // dot could only be moved by catching the sheet's edge)
  const nearest = (px: number, py: number): number | null => {
    let best = -1, bd = 14 * 14;
    for (const set of [coil, floor, wall, endw]) {
      for (let i = 0; i < set.length; i += 2) {
        const dd = (set[i]![0] - px) ** 2 + (set[i]![1] - py) ** 2;
        if (dd < bd) { bd = dd; best = i; }
      }
    }
    return best < 0 ? null : best;
  };
  const alongRuler = (px: number, py: number): number => {
    // the position whose point on the centre line is nearest the pointer
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 200; i++) {
      const p = ruler200[i]!;
      const dd = (p[0] - px) ** 2 + (p[1] - py) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    return axis.min + ((axis.max - axis.min) * best) / 200;
  };
  const pbox = usePointerBox();
  const local = (e: RPointerEvent<SVGSVGElement>) => pbox.local(e) as P2;
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    pbox.read(e.currentTarget);
    const p = local(e);
    const turn = !props.onPick || e.shiftKey || e.button !== 0;
    drag.current = { x: p[0], y: p[1], mode: turn ? 'turn' : 'sheet', moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const p = local(e);
    const dr = drag.current;
    if (dr) {
      const dx = p[0] - dr.x, dy = p[1] - dr.y;
      if (!dr.moved && Math.hypot(dx, dy) > 3) dr.moved = true;
      // drawn before this frame is painted, not a frame later (SPEC 52.3: React would otherwise render
      // a pointer move's update in a task after the frame)
      if (dr.moved) {
        flushSync(() => {
          if (dr.mode === 'sheet') props.onPick?.(alongRuler(p[0], p[1]));
          else { look.dragBy(-dx * 0.4, dy * 0.4); dr.x = p[0]; dr.y = p[1]; }
        });
      }
      return;
    }
    const i = nearest(p[0], p[1]);
    setHover(i);
    props.onHover?.(i === null ? null : ts[i]!);
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const dr = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (dr && !dr.moved && dr.mode === 'sheet' && props.onPick) {
      // a press without a drag: to the point of a curve under the pointer, or else to the place along
      // the ruler nearest the pointer
      const p = local(e);
      const i = nearest(p[0], p[1]);
      props.onPick(i !== null ? ts[i]! : alongRuler(p[0], p[1]));
    }
  };

  const legend: LegendEntry[] = [
    { kind: 'line', ink: 'ink', label: 'the stored pair along the line' },
    { kind: 'line', ink: 'x', label: 'x: the shadow on the floor' },
    { kind: 'line', ink: 'y', label: 'y: the shadow on the back wall' },
    { kind: 'faint', ink: 'dim', label: 'the path on graph paper (end wall)' },
    { kind: 'dashed', ink: 'dim', label: 'centre line: the pair (0, 0)' },
    { kind: 'pick', ink: 'axis', label: 'your position and its stored pair' },
  ];

  // the legend sits top left beside the box where there is room for it; otherwise one row under it
  const legendIn = w >= LEGEND_IN_W;
  const hi = hover;
  const hoverPt = hi === null ? null : coil[hi]!;
  return (
    <div className="views-plot fig views-cork" ref={box} style={{ height: props.exact ? props.height : height }}>
      {w > 0 && (
        <svg ref={svgRef} width={w} height={height} role="img" aria-label={props.ariaLabel} tabIndex={props.onKeyDown ? 0 : undefined}
          onKeyDown={props.onKeyDown} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onPointerEnter={(e) => pbox.read(e.currentTarget)}
          onPointerLeave={() => { pbox.forget(); if (!drag.current) { setHover(null); props.onHover?.(null); } }}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={() => look.reset()} className="views-cork-svg">
          <g key={'live' + liveEpoch}>
          {G.stat}
          {/* your position */}
          <g pointerEvents="none">
            <path d={d([...sheet, sheet[0]!])} fill="none" stroke={INK.axis} strokeWidth={0.9} />
            <line data-k="p-lfloor" x1={tip[0]} y1={tip[1]} x2={onFloor[0]} y2={onFloor[1]} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
            <line data-k="p-lwall" x1={tip[0]} y1={tip[1]} x2={onWall[0]} y2={onWall[1]} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
            <circle data-k="p-cfloor" cx={onFloor[0]} cy={onFloor[1]} r={2.5} fill={INK.x} />
            <circle data-k="p-cwall" cx={onWall[0]} cy={onWall[1]} r={2.5} fill={INK.y} />
            <line data-k="p-arrow" x1={c0[0]} y1={c0[1]} x2={tip[0]} y2={tip[1]} stroke={INK.ink} strokeWidth={1.75} />
            {arrowHead ? <path data-k="p-head" d={arrowHead} fill={INK.ink} /> : null}
            <circle data-k="p-tip" cx={tip[0]} cy={tip[1]} r={4} fill="#fff" stroke={INK.axis} strokeWidth={1.5} />
          </g>
          </g>
          {hoverPt ? <circle cx={hoverPt[0]} cy={hoverPt[1]} r={3.5} fill="#fff" stroke={INK.ink} strokeWidth={1.5} pointerEvents="none" /> : null}
          {!small ? (() => {
            const text = 'graph paper at your position', tw = textW(text) + 10;
            const p = sheet[2]!, x0 = p[0] + 6 + tw <= w - 2 ? p[0] + 6 : p[0] - 6 - tw;
            return <g pointerEvents="none"><rect x={x0 + 0.5} y={p[1] - 8.5} width={tw} height={16} fill="#fff" stroke={INK.axis} /><text x={x0 + 5} y={p[1]} dominantBaseline="middle" className="views-label" fill={INK.ink}>{text}</text></g>;
          })() : null}
          {!small && legendIn ? <Legend entries={legend} where="nw" L={2} R={w - 2} T={2} B={height - 2} /> : null}
          {fail && !small ? <g pointerEvents="none"><rect x={w - 236} y={height - 22} width={232} height={16} fill="#fff" stroke={INK.bad} /><text x={w - 231} y={height - 14} dominantBaseline="middle" className="views-label" fill={INK.bad}>ends do not match: does not join up</text></g> : null}
          {props.children}
        </svg>
      )}
      {w > 0 && !small ? (
        hi !== null
          ? <Tip px={coil[hi]![0]} py={coil[hi]![1]} w={w} h={height} rows={props.tipRows(hi)} />
          : <Tip px={tip[0]} py={tip[1]} w={w} h={height} rows={props.liveRows} />
      ) : null}
      {!small && !legendIn && w > 0 ? (props.exact ? <div style={{ height: KEY_UNDER_H, overflow: 'hidden' }}><KeyRow entries={legend} /></div> : <KeyRow entries={legend} />) : null}
    </div>
  );
}

/** The corkscrew's value scale. Set by the list, not by the trace: the amounts' lengths added up are
 *  the most a pair can be where every number is in step, so the scale stays the same while the white
 *  dot moves, the loop changes or a run turns the phases, and changes only when an amount or a number
 *  does. (On a shape where a wave grows past its amount the trace can be larger: then it is fitted.) */
export function corkTop(traces: Pair[][], terms: readonly { amount: Pair }[] = []): number {
  let m = 0;
  for (const t of terms) m += Math.hypot(t.amount.x, t.amount.y);
  for (const tr of traces) for (const p of tr) m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
  const v = Math.max(m, 1e-6) * 1.05;
  const p10 = Math.pow(10, Math.floor(Math.log10(v)));
  for (const s of [1, 1.2, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10]) if (s * p10 >= v - 1e-12) return s * p10;
  return 10 * p10;
}
