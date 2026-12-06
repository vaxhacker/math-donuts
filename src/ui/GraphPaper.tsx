/* Graph paper: the x/y sheet that pairs are plotted on. ONE shared component for the whole page
   (the Position panel's small sheet, the graph-paper figure, the polynomial roots, the views).

   The props below are the agreed contract and must not change without telling the main session.

   The look follows LOOK.md section 3 (a technical computing tool):
   - white square axes with a full box in --st-axis, ticks pointing in on all four sides, tick numbers
     outside (left and bottom, in mono), a solid light grid at the same step, thin grey lines through
     (0, 0), and the rulers named "x" (under the box) and "y" (left of it, upright) at the middle of
     their sides;
   - `title` bold and centred above the axes, `note` under it in grey (both wrap to the width);
   - `unitCircle`: a thin grey circle named "circle of radius 1";
   - `protractor`: a thin degree scale round (0, 0) drawn like a protractor: ticks every 10° (every
     30° on a small sheet), longer every 30°, numbers at 0°, 90°, 180°, 270°;
   - `triangle`: x side blue, y side orange, a square-corner mark, labelled "x = …" and "y = …";
   - for the Position panel's sheet (SPEC 67, the right column's bill): `dial` puts the degree scale
     on the frame itself (a tick where each 10° meets the frame, numbers at the four sides) in place
     of `protractor`'s ring, which read as a circle of some length on the paper; `drops` draws a
     dotted line from a pair down to the x ruler (blue) and across to the y ruler (orange), with a
     marker on each ruler, and names the rulers "x = …" and "y = …" in fixed places; `keyRow` is two
     lines under the title that name the marks with a sample of each (an arrow or point marked
     `keyed` is named there and not beside itself, so no name is placed over the drawing or jumps);
     `unitLabel` renames the circle of radius 1 ('' when the key names it); `tickChars` keeps the
     room for the ruler's numbers, so the frame does not shift with the extent;
   - arrows (1.5px unless `width`), arcs with a small head at `to`, paths (`faint` ones light), points:
     dot (colour, black edge; an 'ink' dot is white with a black edge), ring (white, colour edge),
     cross; `small` points are 2.5px dots that never push labels away; `faint` points are light;
   - labels sit in small white boxes with a thin border, placed clear of each other and of the marks
     (a thin leader line when one has to sit away from its mark). A label used by several marks, or
     one that cannot be placed clear, goes into a legend box inside the axes instead, with a sample;
   - hover: a white data tip (x, y, length, direction) with a small square on its datum; near a point
     or an arrow tip it reads that mark, titled by its label. The same tip follows a dragged point;
   - draggable points: drag with the pointer, or focus one (Tab) and nudge it with the arrow keys
     (Shift for bigger steps). Both report through `onDrag`; the caller moves the point.

   Speed (SPEC section 18). Nothing is worked out again unless it changed:
   - every mark (the triangle, each arrow, arc, path and point, by kind and id) has a signature of its
     contents; its projected geometry (pixel coordinates, SVG path strings, obstacles) is cached by
     that signature and the sheet's size and extent. A caller that passes a new array with the same
     contents every render still hits the cache: arrows, arcs and points are compared by their
     numbers, a path by identity, and when its identity changes, point by point against the last one;
   - a mark whose contents changed in the last 160 ms counts as moving: it is drawn and labelled on a
     light layer, its label keeping its previous side while it fits there (boxes are sized with every
     digit as 0, so a box does not change size as its numbers change). The placer for the other
     labels does not run again. 170 ms after the last change everything is placed together once;
   - the label placement of the marks that did not move is cached by their signatures, the size, the
     extent and the flags; the grid, ticks and frame are cached by the size and extent;
   - the text-width cache is bounded, and nothing reads layout during render (the width comes from a
     ResizeObserver).

   `className` goes on the outer box (a div), which takes the width it is given.
   Angles are in degrees, measured anticlockwise from "pointing right" (0°). */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { directionOf, fmtDeg, fmtNum, lengthOf, type Pair } from '../core';

export type GPColour = 'ink' | 'dim' | 'x' | 'y' | 'aqua' | 'good' | 'bad';

/** An arrow from `from` (default (0, 0)) to `to`. */
export interface GPArrow { id: string; from?: Pair; to: Pair; colour?: GPColour; label?: string; dashed?: boolean; width?: number; /** The label is for the data tip only: the mark is named in the key line (`keyRow`). */ keyed?: boolean }
/** A marked pair. Draggable ones report through onDrag. `faint`: drawn light. `small`: a 2.5px dot
    that does not push labels away (for clouds of many pairs). `keyed`: named in the key line, not beside it. */
export interface GPPoint { id: string; at: Pair; colour?: GPColour; label?: string; shape?: 'dot' | 'ring' | 'cross'; draggable?: boolean; faint?: boolean; small?: boolean; keyed?: boolean }
/** One entry of the key line under the title (`keyRow`): a small sample of the mark, then its name. */
export interface GPKey { sample: 'arrow' | 'dashed' | 'cross' | 'ring' | 'arc'; colour?: GPColour; text: string }
/** A line through many pairs, for example the path the stored pair traces going once round. */
export interface GPPath { id: string; points: Pair[]; colour?: GPColour; label?: string; closed?: boolean; width?: number; faint?: boolean }
/** An arc of a circle round `centre` (default (0, 0)), from one direction to another. `to` may pass 360. */
export interface GPArc { id: string; centre?: Pair; radius: number; from: number; to: number; colour?: GPColour; label?: string }

export interface GraphPaperProps {
  /** The sheet shows −extent … +extent on both rulers. */
  extent: number;
  /** Draw and name the circle of radius 1. */
  unitCircle?: boolean;
  /** Draw a degree ring round (0, 0), ticks every 30°, numbers at 0°, 90°, 180°, 270°. */
  protractor?: boolean;
  /** The name printed on the circle of radius 1 (default "circle of radius 1"). */
  unitLabel?: string;
  /** A dial for direction on the frame itself, in place of `protractor`'s ring: a tick where each
   *  10° meets the frame, numbers at 0°, 90°, 180°, 270°. Nothing is drawn as a circle on the paper,
   *  so it cannot be read as a length. The rulers' own ticks inside the frame are left out, and the
   *  sheet's small text is 11 px. */
  dial?: boolean;
  /** Dotted lines from this pair down to the x ruler (blue) and across to the y ruler (orange), a
   *  marker on each ruler, and the rulers named "x = …" and "y = …" in fixed places. */
  drops?: Pair | null;
  /** A line of samples and names under the title, in place of `note`: two lines' room whatever it holds. */
  keyRow?: GPKey[][];
  /** Room kept left of the axes for ruler numbers this many characters wide, so the frame keeps its
   *  place whatever the extent. */
  tickChars?: number;
  /** Draw this pair's triangle: the x side in blue, the y side in orange, the square corner. */
  triangle?: Pair | null;
  arrows?: GPArrow[];
  points?: GPPoint[];
  paths?: GPPath[];
  arcs?: GPArc[];
  /** The figure title, bold and centred above the axes. */
  title?: string;
  /** A second, smaller line under the title. */
  note?: string;
  onDrag?: (id: string, to: Pair) => void;
  /** The id of a draggable point that a press anywhere on the paper takes hold of: the press and the
   *  drag that follows report through onDrag as if the point itself had been grabbed. */
  grab?: string;
  onHover?: (at: Pair | null) => void;
  /** What the picture shows, for screen readers. */
  ariaLabel: string;
  className?: string;
  /** Keep the height the sheet has with the narrowest numbers its ruler can carry, whatever the
   *  numbers are. Wider numbers make the square smaller; with this the room under it stays, so that
   *  nothing below the sheet moves when the numbers change (SPEC.md section 28). */
  steadyHeight?: boolean;
  /** Set by the sheet to a function that moves marks already drawn without drawing the figure again
   *  (SPEC 54.1: a run's beat): arrows and paths by id get new places, points are shifted to theirs.
   *  The places stay until the function is called with null, which draws the marks afresh. */
  liveRef?: { current: ((f: GPLive | null | 'forget') => void) | null };
}

/** New places for marks already on the sheet (by id), for `liveRef`. */
export interface GPLive { arrows?: { id: string; from: Pair; to: Pair }[]; points?: { id: string; at: Pair }[]; paths?: { id: string; points: Pair[] }[] }

/** Mark colours (the line colours). */
const COLOUR: Record<GPColour, string> = {
  ink: 'var(--st-ink)', dim: 'var(--st-dim)', x: 'var(--st-a)', y: 'var(--st-b)',
  aqua: 'var(--st-c)', good: 'var(--st-good)', bad: 'var(--st-bad)',
};
/** Text colours on white: line colours only through the -ink tokens. */
const TEXT: Record<GPColour, string> = {
  ink: 'var(--st-ink)', dim: 'var(--st-dim)', x: 'var(--x-ink)', y: 'var(--y-ink)',
  aqua: 'var(--c-ink)', good: 'var(--good)', bad: 'var(--bad)',
};
const col = (c?: GPColour) => COLOUR[c ?? 'ink'];
const tcol = (c?: GPColour) => TEXT[c ?? 'ink'];
const RAD = Math.PI / 180;
const FONT = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
/** Shared empty lists, so a missing prop is the same value every render. */
const NO_ARROWS: GPArrow[] = [];
const NO_POINTS: GPPoint[] = [];
const NO_PATHS: GPPath[] = [];
const NO_ARCS: GPArc[] = [];
/** How long a mark counts as moving after its last change, and when everything is placed again. */
const MOVING_MS = 160;
const SETTLE_MS = 170;

/* ---------- text measuring (bounded cache) ---------- */

let measureCtx: CanvasRenderingContext2D | null | undefined;
const measureCache = new Map<string, number>();
const MEASURE_MAX = 800;
function textWidth(s: string, size: number, weight = 400, mono = false): number {
  const key = `${mono ? 'm' : 's'}|${weight}|${size}|${s}`;
  const hit = measureCache.get(key);
  if (hit !== undefined) return hit;
  if (measureCtx === undefined) {
    try { measureCtx = document.createElement('canvas').getContext('2d'); } catch { measureCtx = null; }
  }
  let w = s.length * size * (mono ? 0.6 : 0.55);
  if (measureCtx) {
    measureCtx.font = `${weight} ${size}px ${mono ? MONO : FONT}`;
    w = measureCtx.measureText(s).width;
  }
  if (measureCache.size >= MEASURE_MAX) {
    // Drop the oldest eighth (a Map keeps insertion order).
    let n = MEASURE_MAX >> 3;
    for (const k of measureCache.keys()) { measureCache.delete(k); if (--n <= 0) break; }
  }
  measureCache.set(key, w);
  return w;
}
/** Width of a label with every digit read as 0: Plex figures are all the same width, so a box sized
    this way does not change as its numbers change, and the cache holds few distinct strings. */
const digitsAs0 = (s: string) => s.replace(/[0-9]/g, '0');
const labelWidth = (s: string, size: number, weight: number) => textWidth(digitsAs0(s), size, weight);

/** Greedy word wrap to a pixel width (digits measured as 0, so moving numbers do not re-wrap). */
function wrapText(s: string, width: number, size: number, weight: number): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && labelWidth(next, size, weight) > width) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/* ---------- geometry helpers for keeping labels clear ---------- */

interface Box { x0: number; y0: number; x1: number; y1: number }
type Seg = [number, number, number, number];
interface Ring { cx: number; cy: number; r: number }

const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const grow = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
const inside = (b: Box, o: Box) => b.x0 >= o.x0 && b.y0 >= o.y0 && b.x1 <= o.x1 && b.y1 <= o.y1;

/** Does the segment cross the box? (Liang–Barsky clip.) */
function segHitsBox(s: Seg, b: Box): boolean {
  const [x0, y0, x1, y1] = s;
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, x0 - b.x0) && clip(dx, b.x1 - x0) && clip(-dy, y0 - b.y0) && clip(dy, b.y1 - y0) && t0 <= t1;
}

/** Does the circle's line pass through the box? */
function ringHitsBox(c: Ring, b: Box): boolean {
  const nx = Math.max(b.x0, Math.min(c.cx, b.x1)), ny = Math.max(b.y0, Math.min(c.cy, b.y1));
  const near = Math.hypot(nx - c.cx, ny - c.cy);
  const far = Math.max(
    Math.hypot(b.x0 - c.cx, b.y0 - c.cy), Math.hypot(b.x1 - c.cx, b.y0 - c.cy),
    Math.hypot(b.x0 - c.cx, b.y1 - c.cy), Math.hypot(b.x1 - c.cx, b.y1 - c.cy),
  );
  return near < c.r && far > c.r;
}

interface Placed { key: string; lines: string[]; x: number; y: number; colour: string; size: number; weight: number; box: Box; leader?: Seg; boxed: boolean; /** Not boxed, but the sheet's own colour behind it, so a line passing behind is hidden, not struck through the words. */ knock?: boolean }
/** Where a label sat relative to its mark: which anchor, which direction, how far. */
interface Side { ai: number; dir: number; d: number }

class Placer {
  boxes: { b: Box; w: number }[] = [];
  segs: { s: Seg; w: number }[] = [];
  rings: { c: Ring; w: number }[] = [];
  constructor(public bounds: Box) {}
  cost(b: Box): number {
    let c = 0;
    if (b.x0 < this.bounds.x0 || b.y0 < this.bounds.y0 || b.x1 > this.bounds.x1 || b.y1 > this.bounds.y1) c += 100;
    for (const o of this.boxes) if (overlap(b, o.b)) c += o.w;
    for (const o of this.segs) if (segHitsBox(o.s, b)) c += o.w;
    for (const o of this.rings) if (ringHitsBox(o.c, b)) c += o.w;
    return c;
  }
}

/** A label request: the text, where its mark is, and preferred spots (direction + distance). */
interface LabelReq {
  key: string; text: string; colour: string; size: number; weight?: number; boxed?: boolean;
  /** Anchor points on the mark; candidates are tried round each, best first. */
  anchors: { x: number; y: number; dirs: number[] }[];
}

function boxAt(px: number, py: number, dirDeg: number, d: number, w: number, h: number): Box {
  const ux = Math.cos(dirDeg * RAD), uy = -Math.sin(dirDeg * RAD);
  const ext = Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2;
  const cx = px + ux * (d + ext), cy = py + uy * (d + ext);
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
}

const DISTS = [4, 11, 22, 38, 60];
const ANY_DIRS = [45, 135, 315, 225, 90, 270, 0, 180];

function measureReq(r: LabelReq, fixedDigits = false) {
  const lines = r.text.split('\n');
  const weight = r.weight ?? 400;
  const boxed = r.boxed ?? true;
  const lh = r.size * 1.3;
  const padX = boxed ? 4 : 1, padY = boxed ? 2 : 0;
  // A moving label is sized with every digit as 0 (a box that does not change as its numbers do);
  // a label at rest is sized to its own text, exactly as before.
  const w = Math.max(...lines.map((l) => (fixedDigits ? labelWidth(l, r.size, weight) : textWidth(l, r.size, weight)))) + padX * 2;
  const h = lh * lines.length + padY * 2;
  return { lines, weight, boxed, padX, padY, w, h };
}

function finish(r: LabelReq, m: ReturnType<typeof measureReq>, b: Box, ax: number, ay: number, d: number): Placed {
  let leader: Seg | undefined;
  if (d > 14) {
    const nx = Math.max(b.x0, Math.min(ax, b.x1)), ny = Math.max(b.y0, Math.min(ay, b.y1));
    leader = [ax, ay, nx, ny];
  }
  return { key: r.key, lines: m.lines, x: b.x0 + m.padX, y: b.y0 + m.padY + r.size * 0.98, colour: r.colour, size: r.size, weight: m.weight, box: b, leader, boxed: m.boxed };
}

/** Place a label among all the obstacles (the full placer); a previous side is tried first. */
function place(pl: Placer, r: LabelReq, prefer?: Side): { q: Placed; cost: number; side: Side } | null {
  const m = measureReq(r);
  let best = null as { b: Box; score: number; cost: number; ax: number; ay: number; side: Side } | null;
  const consider = (ai: number, dir: number, d: number, bonus: number) => {
    const a = r.anchors[ai];
    if (!a) return;
    const b = boxAt(a.x, a.y, dir, d, m.w, m.h);
    const cost = pl.cost(grow(b, 1));
    let score = cost + d * 0.05 + bonus;
    if (d > 16) {
      // A leader line must not run through another label.
      const lx = Math.max(b.x0, Math.min(a.x, b.x1)), ly = Math.max(b.y0, Math.min(a.y, b.y1));
      for (const o of pl.boxes) if (o.w >= 30 && segHitsBox([a.x, a.y, lx, ly], o.b)) score += 12;
    }
    if (!best || score < best.score) best = { b, score, cost, ax: a.x, ay: a.y, side: { ai, dir, d } };
  };
  if (prefer) consider(prefer.ai, prefer.dir, prefer.d, -0.3);
  if (!(best && (best as { score: number }).score < 1)) {
    let order = 0;
    for (const d of DISTS) {
      for (let ai = 0; ai < r.anchors.length; ai++) {
        const a = r.anchors[ai]!;
        for (const dir of a.dirs.length ? a.dirs : ANY_DIRS) consider(ai, dir, d, (order++) * 0.0005);
      }
      if (best && (best as { score: number }).score < 1) break;
    }
  }
  if (!best) return null;
  const B = best as { b: Box; cost: number; ax: number; ay: number; side: Side };
  return { q: finish(r, m, B.b, B.ax, B.ay, B.side.d), cost: B.cost, side: B.side };
}

/** Place a moving label cheaply: keep its previous side while the box stays on the sheet and clear of
    the other labels and points; otherwise the first spot that is clear of them. */
function placeQuick(r: LabelReq, prev: Side | undefined, obstacles: Box[], bounds: Box): { q: Placed; side: Side } | null {
  if (!r.anchors.length) return null;
  const m = measureReq(r, true);
  const fits = (b: Box) => {
    if (!inside(b, bounds)) return false;
    for (const o of obstacles) if (overlap(b, o)) return false;
    return true;
  };
  const at = (s: Side) => {
    const a = r.anchors[Math.min(s.ai, r.anchors.length - 1)]!;
    return { a, b: boxAt(a.x, a.y, s.dir, s.d, m.w, m.h) };
  };
  if (prev) {
    const { a, b } = at(prev);
    if (fits(b)) return { q: finish(r, m, b, a.x, a.y, prev.d), side: prev };
  }
  for (const d of DISTS.slice(0, 4)) {
    for (let ai = 0; ai < r.anchors.length; ai++) {
      const a = r.anchors[ai]!;
      for (const dir of a.dirs.length ? a.dirs : ANY_DIRS) {
        const b = boxAt(a.x, a.y, dir, d, m.w, m.h);
        if (fits(b)) return { q: finish(r, m, b, a.x, a.y, d), side: { ai, dir, d } };
      }
    }
  }
  const s = prev ?? { ai: 0, dir: (r.anchors[0]!.dirs[0] ?? 45), d: 4 };
  const { a, b } = at(s);
  return { q: finish(r, m, b, a.x, a.y, s.d), side: s };
}

/* ---------- grid step ---------- */

/** The smallest step of 1, 2 or 5 × a power of ten that leaves at least minPx between ticks. */
function niceStep(k: number, minPx: number): number {
  if (!(k > 0) || !Number.isFinite(k)) return 1;
  const want = minPx / k;
  const p = Math.pow(10, Math.floor(Math.log10(want)));
  for (const m of [1, 2, 5, 10]) if (m * p >= want - 1e-12) return m * p;
  return 10 * p;
}

/* ---------- legend ---------- */

type Sample = { kind: 'line'; colour: string; dashed: boolean; faint: boolean } | { kind: 'point'; colour: string; shape: 'dot' | 'ring' | 'cross'; ink: boolean; faint: boolean };
interface LegendRow { text: string; sample: Sample }
const pointSample = (p: GPPoint): Sample => ({ kind: 'point', colour: col(p.colour), shape: p.shape ?? 'dot', ink: (p.colour ?? 'ink') === 'ink', faint: !!p.faint });
const lineSample = (c: GPColour | undefined, dashed = false, faint = false): Sample => ({ kind: 'line', colour: col(c), dashed, faint });

/* ---------- marks: signatures and cached geometry ---------- */

type Mark =
  | { key: string; kind: 'tri'; t: Pair }
  | { key: string; kind: 'arrow'; a: GPArrow }
  | { key: string; kind: 'arc'; a: GPArc }
  | { key: string; kind: 'path'; p: GPPath }
  | { key: string; kind: 'point'; p: GPPoint };

interface Geom {
  /** Things labels keep clear of. */
  segs: { s: Seg; w: number }[];
  boxes: { b: Box; w: number }[];
  /** Label requests for this mark, with the sample it would have in the legend. */
  labels: { req: LabelReq; sample: Sample | null; text?: string }[];
  /** What to draw. */
  draw: Drawn;
}
type Drawn =
  | { kind: 'tri'; O: [number, number]; X: [number, number]; T: [number, number]; corner: string | null }
  | { kind: 'arrow'; a: GPArrow; w: number; shaft: Seg | null; head: string | null }
  | { kind: 'arc'; a: GPArc; d: string; head: string | null }
  | { kind: 'path'; p: GPPath; d: string }
  | { kind: 'point'; p: GPPoint; P: [number, number] }
  | { kind: 'none' };

const n6 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0);
const pairSig = (p?: Pair) => (p ? `${n6(p.x)},${n6(p.y)}` : '');

/* ---------- the component ---------- */

export function GraphPaper(props: GraphPaperProps): JSX.Element {
  const { extent: rawExtent, unitCircle, protractor, triangle, title, note, onDrag, grab, onHover, ariaLabel, className } = props;
  const arrows = props.arrows ?? NO_ARROWS;
  const points = props.points ?? NO_POINTS;
  const paths = props.paths ?? NO_PATHS;
  const arcs = props.arcs ?? NO_ARCS;
  const extent = rawExtent > 0 && Number.isFinite(rawExtent) ? rawExtent : 1;

  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(400);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const read = () => { const w = Math.round(el.getBoundingClientRect().width); if (w > 40) setW(w); };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 40) setW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const small = W < 330;
  const { dial, drops, keyRow } = props;
  const hasDrops = !!drops;
  const fs = small && !dial ? 10.5 : 11;   // labels, legend
  const tfs = dial ? 11 : 10.5;            // tick numbers
  const titleLines = useMemo(() => (title ? wrapText(title, W - 12, 12, 700) : []), [title, W]);
  const noteLines = useMemo(() => (note && !keyRow ? wrapText(note, W - 12, 10.5, 400) : []), [note, keyRow, W]);
  const titleLH = 16, noteLH = 14, keyLH = 15;
  const keyH = keyRow ? 2 * keyLH + 2 : 0;
  const headH = 6 + titleLines.length * titleLH + noteLines.length * noteLH + keyH + (title || note || keyRow ? 4 : 0);

  // Margins round the square axes: tick numbers and the ruler names sit outside the box.
  // A first guess of the step (from a rough box size) decides the widest tick number.
  const minPx = small ? 30 : W < 480 ? 42 : 58;
  const tickW = useMemo(() => {
    const step0 = niceStep((W - 52) / 2 / extent, minPx);
    const nT0 = Math.floor(extent / step0 + 1e-9);
    let tw = 0;
    for (let i = -nT0; i <= nT0; i++) tw = Math.max(tw, textWidth(fmtNum(i * step0), tfs, 400, true));
    if (props.tickChars) tw = Math.max(tw, textWidth('0'.repeat(props.tickChars), tfs, 400, true));
    return tw;
  }, [W, extent, minPx, tfs, props.tickChars]);
  const left = 4 + 13 + 4 + tickW + 5;
  const right = small ? 8 : 12;
  const bottom = 5 + tfs + 4 + 14 + 4;
  const top = headH + 2;
  const S = Math.max(60, W - left - right);
  const H = top + S + bottom;
  // (the narrowest the widest ruler number can be is a minus sign and one figure: the ruler always
  // has a number each side of 0)
  // (a whole number of px, one over: the sheet's own height follows its width to a part of a px)
  const keptH = props.steadyHeight ? Math.ceil(top + Math.max(60, W - (4 + 13 + 4 + textWidth(fmtNum(-1), tfs, 400, true) + 5) - right) + bottom) + 1 : 0;
  const bx0 = left, by0 = top, bx1 = left + S, by1 = top + S;
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  const k = S / 2 / extent;
  const step = niceStep(k, minPx);
  const px = (p: Pair): [number, number] => [cx + p.x * k, cy - p.y * k];
  const toPair = (X: number, Y: number): Pair => ({ x: (X - cx) / k, y: (cy - Y) / k });
  const O: [number, number] = [cx, cy];
  const layoutKey = `${W}|${extent}|${by0}|${S}|${bx0}`;

  const [hover, setHover] = useState<{ X: number; Y: number; at: Pair; where: Pair; name: string | null; end?: Pair } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);

  /* ---------- the marks, their signatures, and which are moving ---------- */
  const pathIds = useRef(new Map<string, { arr: Pair[]; n: number }>());
  const pathSeq = useRef(0);
  const pathNum = (key: string, arr: Pair[]): number => {
    const old = pathIds.current.get(key);
    if (old && old.arr === arr) return old.n;
    if (old && old.arr.length === arr.length) {
      let same = true;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i]!, b = old.arr[i]!;
        if (a.x !== b.x || a.y !== b.y) { same = false; break; }
      }
      if (same) { old.arr = arr; return old.n; }
    }
    const n = ++pathSeq.current;
    pathIds.current.set(key, { arr, n });
    return n;
  };

  const marks: Mark[] = [];
  const sigs = new Map<string, string>();
  {
    const seen = new Set<string>();
    const keyOf = (kind: string, id: string) => {
      let key = `${kind}:${id}`, i = 1;
      while (seen.has(key)) key = `${kind}:${id}#${++i}`;
      seen.add(key);
      return key;
    };
    if (triangle && (Math.abs(triangle.x) > 1e-9 || Math.abs(triangle.y) > 1e-9)) {
      marks.push({ key: 'tri', kind: 'tri', t: triangle });
      sigs.set('tri', pairSig(triangle));
    }
    for (const p of paths) {
      const key = keyOf('path', p.id);
      marks.push({ key, kind: 'path', p });
      sigs.set(key, `${pathNum(key, p.points)}|${p.colour ?? ''}|${p.label ?? ''}|${p.closed ? 1 : 0}|${p.width ?? ''}|${p.faint ? 1 : 0}`);
    }
    for (const a of arcs) {
      const key = keyOf('arc', a.id);
      marks.push({ key, kind: 'arc', a });
      sigs.set(key, `${pairSig(a.centre)}|${n6(a.radius)}|${n6(a.from)}|${n6(a.to)}|${a.colour ?? ''}|${a.label ?? ''}`);
    }
    for (const a of arrows) {
      const key = keyOf('arrow', a.id);
      marks.push({ key, kind: 'arrow', a });
      sigs.set(key, `${pairSig(a.from)}|${pairSig(a.to)}|${a.colour ?? ''}|${a.label ?? ''}|${a.dashed ? 1 : 0}|${a.width ?? ''}|${a.keyed ? 1 : 0}`);
    }
    for (const p of points) {
      const key = keyOf('point', p.id);
      marks.push({ key, kind: 'point', p });
      sigs.set(key, `${pairSig(p.at)}|${p.colour ?? ''}|${p.label ?? ''}|${p.shape ?? ''}|${p.draggable ? 1 : 0}|${p.faint ? 1 : 0}|${p.small ? 1 : 0}|${p.keyed ? 1 : 0}`);
    }
  }
  // Pruned of paths that are gone.
  if (pathIds.current.size > marks.length + 8) for (const key of [...pathIds.current.keys()]) if (!sigs.has(key)) pathIds.current.delete(key);

  // What the last committed render showed, when each mark last changed, and a re-render after quiet.
  const committed = useRef<Map<string, string> | null>(null);
  const changedAt = useRef(new Map<string, number>());
  const [, setSettle] = useState(0);
  const settleTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const moving = new Set<string>();
  if (committed.current) {
    for (const [key, s] of sigs) {
      if (committed.current.get(key) !== s) moving.add(key);
      else if (now - (changedAt.current.get(key) ?? -1e9) < MOVING_MS) moving.add(key);
    }
  }
  useEffect(() => {
    const c = committed.current ?? new Map<string, string>();
    const first = committed.current === null;
    const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let changed = false;
    for (const [key, s] of sigs) {
      if (c.get(key) !== s) { c.set(key, s); if (!first) { changedAt.current.set(key, t); changed = true; } }
    }
    for (const key of [...c.keys()]) if (!sigs.has(key)) { c.delete(key); changedAt.current.delete(key); }
    committed.current = c;
    if (!changed) return;
    // Once nothing has changed for a moment, place everything together (one render).
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setSettle((n) => n + 1), SETTLE_MS);
  });

  /* ---------- cached geometry per mark ---------- */
  const geomCache = useRef(new Map<string, { sig: string; layout: string; g: Geom }>());
  const away = (x: number, y: number) => (Math.atan2(-(y - O[1]), x - O[0]) / RAD + 360) % 360;
  const around = (base: number) => [base, base + 30, base - 30, base + 60, base - 60, base + 90, base - 90, base + 135, base - 135, base + 180];
  const geomOf = (m: Mark): Geom => {
    const sig = sigs.get(m.key)!;
    const hit = geomCache.current.get(m.key);
    if (hit && hit.sig === sig && hit.layout === layoutKey) return hit.g;
    const g = buildGeom(m);
    geomCache.current.set(m.key, { sig, layout: layoutKey, g });
    return g;
  };
  const buildGeom = (m: Mark): Geom => {
    const segs: Geom['segs'] = [], boxes: Geom['boxes'] = [], labels: Geom['labels'] = [];
    if (m.kind === 'tri') {
      const t = m.t;
      const X = px({ x: t.x, y: 0 }), T = px(t);
      const dx = X[0] - O[0], dy = T[1] - X[1];
      let corner: string | null = null;
      const s = Math.min(7, Math.abs(dx) / 3, Math.abs(dy) / 3);
      if (s >= 3.5) {
        const sx = Math.sign(dx), sy = Math.sign(dy);
        corner = `M${X[0] - sx * s} ${X[1]} L${X[0] - sx * s} ${X[1] + sy * s} L${X[0]} ${X[1] + sy * s}`;
      }
      segs.push({ s: [O[0], O[1], X[0], X[1]], w: 8 }, { s: [X[0], X[1], T[0], T[1]], w: 8 });
      const midX: [number, number] = [(O[0] + X[0]) / 2, O[1]];
      const ySide = t.y >= 0 ? 270 : 90;
      labels.push({ req: { key: 'tri:x', text: `x = ${fmtNum(t.x)}`, colour: TEXT.x, size: fs, weight: 600, anchors: [{ x: midX[0], y: midX[1], dirs: [ySide, ySide + 25, ySide - 25, 360 - ySide] }] }, sample: null });
      const midY: [number, number] = [X[0], (X[1] + T[1]) / 2];
      const xSide = t.x >= 0 ? 0 : 180;
      labels.push({ req: { key: 'tri:y', text: `y = ${fmtNum(t.y)}`, colour: TEXT.y, size: fs, weight: 600, anchors: [{ x: midY[0], y: midY[1], dirs: [xSide, xSide + 30, xSide - 30, xSide + 180] }] }, sample: null });
      return { segs, boxes, labels, draw: { kind: 'tri', O, X, T, corner } };
    }
    if (m.kind === 'arrow') {
      const a = m.a;
      const A = px(a.from ?? { x: 0, y: 0 }), B = px(a.to);
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const w = a.width ?? 1.5;
      const sample = lineSample(a.colour, a.dashed);
      if (L < 1.5) {
        if (a.label && !a.keyed) labels.push({ req: { key: m.key, text: a.label, colour: tcol(a.colour), size: fs, anchors: [{ x: B[0], y: B[1], dirs: [] }] }, sample });
        return { segs, boxes, labels, draw: { kind: 'arrow', a, w, shaft: null, head: null } };
      }
      const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      const hl = Math.min(7 + w * 1.4, L * 0.5), hw = hl * 0.5;
      const bx = B[0] - ux * hl, by = B[1] - uy * hl;
      const head = `M${B[0]} ${B[1]} L${bx - uy * hw} ${by + ux * hw} L${bx + uy * hw} ${by - ux * hw} Z`;
      const shaft: Seg = [A[0], A[1], bx + ux * 1, by + uy * 1];
      segs.push({ s: [A[0], A[1], B[0], B[1]], w: 8 });
      boxes.push({ b: { x0: B[0] - 4, y0: B[1] - 4, x1: B[0] + 4, y1: B[1] + 4 }, w: 20 });
      if (a.label && !a.keyed) {
        const nd = (Math.atan2(-(B[1] - A[1]), B[0] - A[0]) / RAD + 360) % 360;
        const anchors = [0.5, 0.32, 0.68, 0.85].map((t) => ({ x: A[0] + (B[0] - A[0]) * t, y: A[1] + (B[1] - A[1]) * t, dirs: [nd + 90, nd - 90] }));
        anchors.push({ x: B[0], y: B[1], dirs: around(nd) });
        labels.push({ req: { key: m.key, text: a.label, colour: tcol(a.colour), size: fs, anchors }, sample });
      }
      return { segs, boxes, labels, draw: { kind: 'arrow', a, w, shaft, head } };
    }
    if (m.kind === 'arc') {
      const a = m.a;
      const C = px(a.centre ?? { x: 0, y: 0 });
      const r = Math.abs(a.radius) * k;
      const sweep = a.to - a.from;
      const n = Math.max(2, Math.ceil(Math.abs(sweep) / 4));
      const pts: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const d = (a.from + (sweep * i) / n) * RAD;
        pts.push([C[0] + r * Math.cos(d), C[1] - r * Math.sin(d)]);
      }
      for (let i = 0; i < pts.length - 1; i += 2) {
        const p = pts[i]!, q = pts[Math.min(i + 2, pts.length - 1)]!;
        segs.push({ s: [p[0], p[1], q[0], q[1]], w: 6 });
      }
      let head: string | null = null;
      if (Math.abs(sweep) * RAD * r > 16) {
        const e = a.to * RAD, sg = Math.sign(sweep);
        const E: [number, number] = [C[0] + r * Math.cos(e), C[1] - r * Math.sin(e)];
        const tx = -Math.sin(e) * sg, ty = -Math.cos(e) * sg;
        const hl = 6.5, hw = 3.2;
        const bx = E[0] - tx * hl, by = E[1] - ty * hl;
        head = `M${E[0]} ${E[1]} L${bx - ty * hw} ${by + tx * hw} L${bx + ty * hw} ${by - tx * hw} Z`;
      }
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      if (a.label) {
        const mids = [0.5, 0.3, 0.7].map((t) => a.from + (a.to - a.from) * t);
        const anchors = mids.map((mm) => ({ x: C[0] + r * Math.cos(mm * RAD), y: C[1] - r * Math.sin(mm * RAD), dirs: [mm, mm + 180] }));
        // (on a sheet with a dial: no box round the number, which read as a field to type in; the
        // sheet's own colour behind it instead)
        labels.push({ req: { key: m.key, text: a.label, colour: tcol(a.colour), size: fs, weight: 600, boxed: !dial, anchors }, sample: lineSample(a.colour) });
      }
      return { segs, boxes, labels, draw: { kind: 'arc', a, d, head } };
    }
    if (m.kind === 'path') {
      const p = m.p;
      const pts = p.points.map(px);
      const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ') + (p.closed ? ' Z' : '');
      const stride = Math.max(1, Math.floor(pts.length / 90));
      for (let i = 0; i + stride < pts.length; i += stride) {
        const a = pts[i]!, b = pts[i + stride]!;
        segs.push({ s: [a[0], a[1], b[0], b[1]], w: p.faint ? 1 : 5 });
      }
      if (p.label && pts.length >= 2) {
        const n = Math.min(16, pts.length);
        const anchors: { x: number; y: number; dirs: number[] }[] = [];
        for (let i = 0; i < n; i++) {
          const q = pts[Math.floor((i * (pts.length - 1)) / Math.max(1, n - 1))]!;
          const a = away(q[0], q[1]);
          anchors.push({ x: q[0], y: q[1], dirs: [a, a + 40, a - 40] });
        }
        labels.push({ req: { key: m.key, text: p.label, colour: p.faint ? 'var(--st-dim)' : tcol(p.colour), size: fs, anchors }, sample: lineSample(p.colour, false, !!p.faint) });
      }
      return { segs, boxes, labels, draw: { kind: 'path', p, d } };
    }
    // point
    const p = m.p;
    const P = px(p.at);
    if (!p.small) boxes.push({ b: { x0: P[0] - 7, y0: P[1] - 7, x1: P[0] + 7, y1: P[1] + 7 }, w: 40 });
    if (p.label && !p.keyed) {
      const base = away(P[0], P[1]);
      labels.push({ req: { key: m.key, text: p.label, colour: tcol(p.colour), size: fs, weight: 600, anchors: [{ x: P[0], y: P[1], dirs: around(base + 20) }] }, sample: pointSample(p) });
    }
    return { segs, boxes, labels, draw: { kind: 'point', p, P } };
  };
  for (const key of [...geomCache.current.keys()]) if (!sigs.has(key)) geomCache.current.delete(key);
  const geoms = new Map<string, Geom>();
  for (const m of marks) geoms.set(m.key, geomOf(m));

  /* ---------- the frame: grid, ticks, degree scale, unit circle (by size, extent and flags) ---------- */
  const frame = useMemo(() => {
    const nT = Math.floor(extent / step + 1e-9);
    const ticks: { v: number; X: number; Y: number; s: string }[] = [];
    for (let i = -nT; i <= nT; i++) {
      const v = i * step;
      ticks.push({ v, X: cx + v * k, Y: cy - v * k, s: fmtNum(v) });
    }
    const unitR = k;
    let ringR = 0;
    const ringTicks: { s: Seg; major: boolean }[] = [];
    const fixed: Placed[] = [];
    const fixedText = (s: string, x: number, y: number, anchor: 'start' | 'end', size: number) => {
      const w = textWidth(s, size, 400);
      const x0 = anchor === 'start' ? x : x - w;
      const box = { x0: x0 - 1, y0: y - size * 0.85, x1: x0 + w + 1, y1: y + size * 0.25 };
      fixed.push({ key: 'fx:' + s, lines: [s], x: x0, y, colour: 'var(--st-dim)', size, weight: 400, box, boxed: false, knock: !!dial });
    };
    if (dial) {
      // where each direction meets the frame: a short tick pointing back at (0, 0)
      const half = S / 2;
      for (let a = 0; a < 360; a += 10) {
        const major = a % 30 === 0;
        const len = a % 90 === 0 ? 10 : major ? 8 : 4;
        const c = Math.cos(a * RAD), s = -Math.sin(a * RAD);
        const t = half / Math.max(Math.abs(c), Math.abs(s));
        ringTicks.push({ s: [cx + c * t, cy + s * t, cx + c * (t - len), cy + s * (t - len)], major });
      }
      // (clear of the lowest and leftmost 8 px of the frame, where the markers of `drops` run)
      fixedText('0°', bx1 - 11, cy - 5, 'end', tfs);
      fixedText('90°', cx + 5, by0 + 11 + tfs * 0.8, 'start', tfs);
      fixedText('180°', bx0 + 11, cy - 5, 'start', tfs);
      fixedText('270°', cx + 5, by1 - 12, 'start', tfs);
    }
    if (protractor) {
      const maxR = S / 2 - 3;
      ringR = maxR * 0.88;
      if (unitCircle && Math.abs(ringR - unitR) < 14) ringR = unitR + 14 <= maxR ? unitR + 14 : unitR - 14;
      const every = small ? 30 : 10;
      for (let a = 0; a < 360; a += every) {
        const major = a % 30 === 0;
        const len = a % 90 === 0 ? 7 : major ? 5 : 2.5;
        const c = Math.cos(a * RAD), s = -Math.sin(a * RAD);
        ringTicks.push({ s: [cx + c * ringR, cy + s * ringR, cx + c * (ringR - len), cy + s * (ringR - len)], major });
      }
      const g = 9;
      fixedText('0°', cx + ringR - g, cy - 4, 'end', tfs);
      fixedText('90°', cx + 4, cy - ringR + g + tfs * 0.8, 'start', tfs);
      fixedText('180°', cx - ringR + g, cy - 4, 'start', tfs);
      fixedText('270°', cx + 4, cy + ringR - g, 'start', tfs);
    }
    const grid = (
      <>
        <g stroke="var(--st-grid)" strokeWidth={1} shapeRendering="crispEdges">
          {ticks.map((t) => (t.v === 0 ? null : (
            <g key={'g' + t.s}>
              <line x1={t.X} y1={by0} x2={t.X} y2={by1} />
              <line x1={bx0} y1={t.Y} x2={bx1} y2={t.Y} />
            </g>
          )))}
        </g>
        <g stroke="var(--st-faint)" strokeWidth={1} shapeRendering="crispEdges">
          <line x1={bx0} y1={cy} x2={bx1} y2={cy} />
          <line x1={cx} y1={by0} x2={cx} y2={by1} />
        </g>
      </>
    );
    const rings = (
      <>
        {unitCircle ? <circle cx={cx} cy={cy} r={unitR} fill="none" stroke="var(--st-faint)" strokeWidth={1} /> : null}
        {protractor ? (
          <g stroke="var(--st-faint)" strokeWidth={1}>
            <circle cx={cx} cy={cy} r={ringR} fill="none" />
            {ringTicks.map((t, i) => <line key={i} x1={t.s[0]} y1={t.s[1]} x2={t.s[2]} y2={t.s[3]} stroke={t.major ? 'var(--st-dim)' : 'var(--st-faint)'} />)}
          </g>
        ) : dial ? (
          <g stroke="var(--st-dim)">
            {ringTicks.map((t, i) => <line key={i} x1={t.s[0]} y1={t.s[1]} x2={t.s[2]} y2={t.s[3]} strokeWidth={t.major ? 1.5 : 1} />)}
          </g>
        ) : null}
      </>
    );
    const axes = (
      <>
        <g stroke="var(--st-axis)" strokeWidth={1} shapeRendering="crispEdges" fill="none">
          <rect x={bx0 + 0.5} y={by0 + 0.5} width={S - 1} height={S - 1} />
          {dial ? null : ticks.map((t) => (
            <g key={'t' + t.s}>
              <line x1={t.X} y1={by1} x2={t.X} y2={by1 - 4} />
              <line x1={t.X} y1={by0} x2={t.X} y2={by0 + 4} />
              <line x1={bx0} y1={t.Y} x2={bx0 + 4} y2={t.Y} />
              <line x1={bx1} y1={t.Y} x2={bx1 - 4} y2={t.Y} />
            </g>
          ))}
        </g>
        <g fill="var(--st-ink)" fontSize={tfs} fontFamily={MONO} pointerEvents="none">
          {ticks.map((t) => (
            <g key={'n' + t.s}>
              <text x={t.X} y={by1 + 5 + tfs * 0.85} textAnchor="middle">{t.s}</text>
              <text x={bx0 - 5} y={t.Y + tfs * 0.35} textAnchor="end">{t.s}</text>
            </g>
          ))}
        </g>
        {hasDrops ? null : (
          <>
            <text x={cx} y={by1 + 5 + tfs + 4 + 11} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--x-ink)">x</text>
            <text x={4 + 10} y={cy} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--y-ink)" transform={`rotate(-90 ${4 + 10} ${cy})`}>y</text>
          </>
        )}
      </>
    );
    return { unitR, ringR, fixed, grid, rings, axes };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, step, unitCircle, protractor, small, dial, hasDrops, tfs]);

  /* ---------- the labels of the marks that are not moving (the full placer, cached) ---------- */
  const sides = useRef(new Map<string, Side>());
  // Sides are kept only within one layout: a new size or extent places everything afresh.
  const sidesLayout = useRef(layoutKey);
  if (sidesLayout.current !== layoutKey) { sides.current.clear(); sidesLayout.current = layoutKey; }
  const labelCount = new Map<string, number>();
  for (const g of geoms.values()) for (const l of g.labels) if (l.sample) labelCount.set(l.req.text, (labelCount.get(l.req.text) ?? 0) + 1);
  const repeatedKey = [...labelCount].filter(([, n]) => n > 1).map(([t]) => t).join('\u0001');
  let staticKey = `${layoutKey}|${step}|${unitCircle ? 1 : 0}|${protractor ? 1 : 0}|${fs}|${repeatedKey}|${dial ? 1 : 0}|${props.unitLabel ?? ''}`;
  for (const m of marks) if (!moving.has(m.key)) staticKey += `\u0002${m.key}=${sigs.get(m.key)}`;

  const placed = useMemo(() => {
    const pl = new Placer({ x0: bx0 + 2, y0: by0 + 2, x1: bx1 - 2, y1: by1 - 2 });
    // Lines through (0, 0) are light obstacles; marks are heavier.
    pl.segs.push({ s: [bx0, cy, bx1, cy], w: 1 }, { s: [cx, by0, cx, by1], w: 1 });
    for (const f of frame.fixed) pl.boxes.push({ b: f.box, w: 30 });
    if (unitCircle) pl.rings.push({ c: { cx, cy, r: frame.unitR }, w: 3 });
    if (protractor) pl.rings.push({ c: { cx, cy, r: frame.ringR }, w: 3 });
    const still = marks.filter((m) => !moving.has(m.key));
    for (const m of still) { const g = geoms.get(m.key)!; pl.segs.push(...g.segs); }
    // Points first among the boxes (a label must never cover one), then arrow tips.
    for (const kind of ['point', 'arrow'] as const) for (const m of still) if (m.kind === kind) pl.boxes.push(...geoms.get(m.key)!.boxes);

    const legend: LegendRow[] = [];
    const inLegend = new Set<string>();
    const toLegend = (text: string, sample: Sample) => { if (!inLegend.has(text)) { inLegend.add(text); legend.push({ text, sample }); } };
    const labels: Placed[] = [];
    const placedSides = new Map<string, Side>();
    const maxRows = Math.max(2, Math.floor((S * 0.35) / (fs + 5)));
    // Labels, most important first: the triangle, points, arrows, arcs, paths.
    const order = ['tri', 'point', 'arrow', 'arc', 'path'] as const;
    for (const kind of order) for (const m of still) {
      if (m.kind !== kind) continue;
      for (const l of geoms.get(m.key)!.labels) {
        if (l.sample && (labelCount.get(l.req.text) ?? 0) > 1) { toLegend(l.req.text, l.sample); continue; }
        const res = place(pl, l.req, sides.current.get(l.req.key));
        if (!res) continue;
        if (l.sample && res.cost >= 30 && legend.length < maxRows) { toLegend(l.req.text, l.sample); continue; }
        if (dial && !res.q.boxed) res.q.knock = true;
        labels.push(res.q);
        placedSides.set(l.req.key, res.side);
        pl.boxes.push({ b: res.q.box, w: 30 });
      }
    }
    // Repeated labels of moving marks go to the legend too (a legend row has no position).
    for (const m of marks) if (moving.has(m.key)) for (const l of geoms.get(m.key)!.labels) {
      if (l.sample && (labelCount.get(l.req.text) ?? 0) > 1) toLegend(l.req.text, l.sample);
    }
    // (`unitLabel` empty: the circle is named in the key line instead)
    if (unitCircle && props.unitLabel !== '') {
      const anchors = [235, 305, 125, 55, 200, 340].map((a) => ({ x: cx + frame.unitR * Math.cos(a * RAD), y: cy - frame.unitR * Math.sin(a * RAD), dirs: [a, a + 180] }));
      const res = place(pl, { key: 'unit', text: props.unitLabel ?? 'circle of radius 1', colour: 'var(--st-dim)', size: tfs, boxed: false, anchors }, sides.current.get('unit'));
      if (res) { if (dial) res.q.knock = true; labels.push(res.q); placedSides.set('unit', res.side); pl.boxes.push({ b: res.q.box, w: 30 }); }
    }
    const triG = geoms.get('tri');
    if (triG && !moving.has('tri') && triG.draw.kind === 'tri' && triG.draw.corner && W >= 360) {
      const t = triG.draw;
      const sx = Math.sign(t.X[0] - t.O[0]), sy = Math.sign(t.T[1] - t.X[1]);
      const C: [number, number] = [t.X[0] - sx * 6, t.X[1] + sy * 6];
      const dir = (360 - ((Math.atan2(sy, -sx) / RAD + 360) % 360)) % 360;
      const res = place(pl, { key: 'corner', text: 'square corner', colour: 'var(--st-dim)', size: tfs, boxed: false, anchors: [{ x: C[0], y: C[1], dirs: [dir, dir + 30, dir - 30] }] });
      if (res && !res.q.leader && res.cost < 8) { labels.push(res.q); pl.boxes.push({ b: res.q.box, w: 30 }); }
    }

    let legendBox: null | { x: number; y: number; w: number; h: number; rows: LegendRow[] } = null;
    if (legend.length) {
      const rowH = fs + 5, sw = 18;
      const w = Math.min(S - 12, Math.max(...legend.map((r) => textWidth(r.text, fs, 400))) + sw + 16);
      const h = legend.length * rowH + 6;
      const mg = 6;
      const corners = [
        { x: bx1 - mg - w, y: by0 + mg }, { x: bx0 + mg, y: by0 + mg }, { x: bx1 - mg - w, y: by1 - mg - h }, { x: bx0 + mg, y: by1 - mg - h },
      ];
      let best = corners[0]!, bestCost = Infinity;
      corners.forEach((c, i) => {
        const cost = pl.cost({ x0: c.x, y0: c.y, x1: c.x + w, y1: c.y + h }) + i * 0.5;
        if (cost < bestCost) { bestCost = cost; best = c; }
      });
      legendBox = { x: best.x, y: best.y, w, h, rows: legend };
    }
    // What the moving labels must keep clear of: these labels, the legend and the points.
    const keepClear: Box[] = labels.map((l) => grow(l.box, 1));
    for (const f of frame.fixed) keepClear.push(f.box);
    if (legendBox) keepClear.push({ x0: legendBox.x, y0: legendBox.y, x1: legendBox.x + legendBox.w, y1: legendBox.y + legendBox.h });
    for (const m of still) if (m.kind === 'point') for (const b of geoms.get(m.key)!.boxes) keepClear.push(b.b);
    return { labels, legendBox, keepClear, placedSides };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staticKey, frame]);
  for (const [key, s] of placed.placedSides) sides.current.set(key, s);

  /* ---------- the moving marks' labels: keep their side while it fits ---------- */
  const bounds: Box = { x0: bx0 + 2, y0: by0 + 2, x1: bx1 - 2, y1: by1 - 2 };
  const movingLabels: Placed[] = [];
  if (moving.size) {
    const obstacles = placed.keepClear.slice();
    for (const m of marks) if (moving.has(m.key) && m.kind === 'point' && !m.p.small) for (const b of geoms.get(m.key)!.boxes) obstacles.push(b.b);
    for (const kind of ['tri', 'point', 'arrow', 'arc', 'path'] as const) for (const m of marks) {
      if (m.kind !== kind || !moving.has(m.key)) continue;
      for (const l of geoms.get(m.key)!.labels) {
        if (l.sample && (labelCount.get(l.req.text) ?? 0) > 1) continue; // in the legend
        const res = placeQuick(l.req, sides.current.get(l.req.key), obstacles, bounds);
        if (!res) continue;
        if (dial && !res.q.boxed) res.q.knock = true;
        movingLabels.push(res.q);
        sides.current.set(l.req.key, res.side);
        obstacles.push(grow(res.q.box, 1));
      }
    }
  }

  /* ---------- pointer: hover and drag ---------- */

  const svgPoint = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect(); // in an event handler, not in render
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const clampPair = (p: Pair): Pair => ({
    x: Math.max(-extent, Math.min(extent, p.x)),
    y: Math.max(-extent, Math.min(extent, p.y)),
  });
  const snap = (p: Pair): Pair => {
    // Snap to a round value when within 5 px of it, else keep 2 decimals.
    const g = step / 4;
    const f = (v: number) => {
      const r = Math.round(v / g) * g;
      return Math.abs(r - v) * k < 5 ? r : Math.round(v * 100) / 100;
    };
    return { x: f(p.x), y: f(p.y) };
  };
  const inBox = (X: number, Y: number) => X >= bx0 && X <= bx1 && Y >= by0 && Y <= by1;

  /* What the pointer is on. A point reads its pair. An arrow reads its own pair, to − from (an arrow
     is the same pair wherever it starts); when it does not start at (0, 0), its end point is given
     on its own row as "sum so far". Points win over arrow tips, tips over the rest of an arrow. */
  type Hit = { at: Pair; where: Pair; name: string | null; end?: Pair };
  const firstLine = (s?: string) => (s ? s.split('\n')[0]! : null);
  const arrowHit = (a: GPArrow): Hit => {
    const f = a.from ?? { x: 0, y: 0 };
    const moved = Math.abs(f.x) > 1e-12 || Math.abs(f.y) > 1e-12;
    return { at: { x: a.to.x - f.x, y: a.to.y - f.y }, where: a.to, name: firstLine(a.label), end: moved ? a.to : undefined };
  };
  const nearestMark = (X: number, Y: number): Hit | null => {
    let best: (Hit & { d: number }) | null = null;
    for (const p of points) {
      if (p.small && !p.label) continue; // a row of small dots (a dotted line, a cloud) is not a mark to read
      const [a, b] = px(p.at);
      const d = Math.hypot(a - X, b - Y);
      if (d < (p.small ? 6 : 10) && (!best || d < best.d)) best = { at: p.at, where: p.at, name: firstLine(p.label), d };
    }
    if (best) return best;
    for (const a of arrows) {
      const [u, v] = px(a.to);
      const d = Math.hypot(u - X, v - Y);
      if (d < 9 && (!best || d < best.d)) best = { ...arrowHit(a), d };
    }
    if (best) return best;
    for (const a of arrows) {
      const [x0, y0] = px(a.from ?? { x: 0, y: 0 }), [x1, y1] = px(a.to);
      const L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2;
      if (L2 < 4) continue;
      const t = Math.max(0, Math.min(1, ((X - x0) * (x1 - x0) + (Y - y0) * (y1 - y0)) / L2));
      const d = Math.hypot(x0 + t * (x1 - x0) - X, y0 + t * (y1 - y0) - Y);
      if (d < 5 && (!best || d < best.d)) best = { ...arrowHit(a), d };
    }
    return best;
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const q = svgPoint(e);
    if (!q) return;
    const [X, Y] = q;
    if (dragRef.current) {
      const p = snap(clampPair(toPair(X, Y)));
      const id = dragRef.current;
      // drawn before this frame is painted, not a frame later (SPEC 52.3: React would otherwise render
      // a pointer move's update in a task after the frame)
      flushSync(() => {
        onDrag?.(id, p);
        setHover({ X, Y, at: p, where: p, name: null });
        onHover?.(p);
      });
      return;
    }
    if (!inBox(X, Y)) { if (hover) { setHover(null); onHover?.(null); } return; }
    const m = nearestMark(X, Y);
    const at = m ? m.at : toPair(X, Y);
    const where = m ? m.where : at;
    setHover({ X, Y, at, where, name: m ? m.name : null, end: m?.end });
    // onHover reports the place on the sheet under the pointer (a mark's place when on one).
    onHover?.(where);
  };
  const onLeave = () => {
    if (dragRef.current) return;
    setHover(null);
    onHover?.(null);
  };
  const endDrag = (e: RPointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragId(null);
    try { svgRef.current?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  };
  /** A press on the paper itself (not on a handle, which stops the press reaching here). */
  const grabDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!grab || !onDrag || e.button !== 0) return;
    const q = svgPoint(e);
    if (!q || !inBox(q[0], q[1])) return;
    e.preventDefault();
    dragRef.current = grab;
    setDragId(grab);
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    onMove(e);
  };
  const startDrag = (id: string) => (e: RPointerEvent<SVGElement>) => {
    if (!onDrag) return;
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = id;
    setDragId(id);
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    (e.currentTarget as unknown as SVGElement).focus?.({ preventScroll: true } as FocusOptions);
  };
  const onKey = (p: GPPoint) => (e: KeyboardEvent<SVGElement>) => {
    const d = e.shiftKey ? step : Math.max(0.01, step / 10);
    let dx = 0, dy = 0;
    if (e.key === 'ArrowLeft') dx = -d;
    else if (e.key === 'ArrowRight') dx = d;
    else if (e.key === 'ArrowUp') dy = d;
    else if (e.key === 'ArrowDown') dy = -d;
    else return;
    e.preventDefault();
    const r = (v: number) => Math.round(v / d) * d;
    const to = clampPair({ x: dx ? r(p.at.x + dx) : p.at.x, y: dy ? r(p.at.y + dy) : p.at.y });
    onDrag?.(p.id, { x: Math.round(to.x * 1000) / 1000, y: Math.round(to.y * 1000) / 1000 });
  };
  useEffect(() => () => { dragRef.current = null; }, []);

  /* ---------- data tip: a fixed-width box that keeps its side while it fits ---------- */
  const tipSide = useRef<'ne' | 'nw' | 'se' | 'sw'>('ne');
  const dragged = dragId ? points.find((t) => t.id === dragId) : undefined;
  const shown = hover && dragged ? { ...hover, at: dragged.at, where: dragged.at, end: undefined, name: dragged.label ? dragged.label.split('\n')[0]! : null } : hover;
  let tip: JSX.Element | null = null;
  let tipDatum: [number, number] | null = null;
  let tipLead: Seg | null = null;
  if (shown) {
    const len = lengthOf(shown.at);
    const dir = directionOf(shown.at);
    const D = px(shown.where);
    tipDatum = D;
    const tw = shown.end ? TIP_W_END : TIP_W, th = shown.end ? 108 : 92;
    const spot = (s: 'ne' | 'nw' | 'se' | 'sw') => ({
      left: s === 'ne' || s === 'se' ? D[0] + 12 : D[0] - tw - 12,
      top: s === 'ne' || s === 'nw' ? D[1] - th - 10 : D[1] + 12,
    });
    const fitsTip = (o: { left: number; top: number }) => o.left >= 2 && o.left + tw <= W - 2 && o.top >= 2 && o.top + th <= H - 2;
    let side = tipSide.current;
    if (!fitsTip(spot(side))) side = (['ne', 'nw', 'se', 'sw'] as const).find((s) => fitsTip(spot(s))) ?? side;
    tipSide.current = side;
    const o = spot(side);
    const left0 = Math.max(2, Math.min(W - tw - 2, o.left)), top0 = Math.max(2, o.top);
    // A short pointer from the datum to the nearest corner of the tip.
    const cxs = [left0, left0 + tw], cys = [top0, top0 + th];
    let bestC: [number, number] = [left0, top0], bd = Infinity;
    for (const a of cxs) for (const b of cys) { const d = Math.hypot(a - D[0], b - D[1]); if (d < bd) { bd = d; bestC = [a, b]; } }
    tipLead = [D[0], D[1], bestC[0], bestC[1]];
    tip = (
      <div className="datatip gp-tip" style={{ left: 0, top: 0, transform: `translate(${left0}px, ${top0}px)`, width: tw }} aria-hidden="true">
        <div className="gp-tip-t">{shown.name ? shown.name : 'the pair under the pointer'}</div>
        <dl>
          <dt>x</dt><dd className="gp-tx">{fmtNum(shown.at.x)}</dd>
          <dt>y</dt><dd className="gp-ty">{fmtNum(shown.at.y)}</dd>
          <dt>length (from x, y)</dt><dd>{fmtNum(len)}</dd>
          <dt>direction (from x, y)</dt><dd>{dir === null ? 'none' : fmtDeg(dir)}</dd>
          {shown.end ? <><dt>sum so far (where it ends)</dt><dd>{`(${fmtNum(shown.end.x)}, ${fmtNum(shown.end.y)})`}</dd></> : null}
        </dl>
      </div>
    );
  }

  const halo = { paintOrder: 'stroke' as const, stroke: '#fff', strokeWidth: 3, strokeLinejoin: 'round' as const };
  const textEl = (t: Placed) => (
    <g key={t.key}>
      {t.leader ? (
        <g stroke="var(--st-dim)" fill="var(--st-dim)">
          <line x1={t.leader[0]} y1={t.leader[1]} x2={t.leader[2]} y2={t.leader[3]} strokeWidth={0.8} />
          <circle cx={t.leader[0]} cy={t.leader[1]} r={1.6} stroke="none" />
        </g>
      ) : null}
      {t.boxed ? <rect x={t.box.x0} y={t.box.y0} width={t.box.x1 - t.box.x0} height={t.box.y1 - t.box.y0} fill="#fff" stroke="var(--line)" strokeWidth={1} />
        : t.knock ? <rect x={t.box.x0 - 1} y={t.box.y0} width={t.box.x1 - t.box.x0 + 2} height={t.box.y1 - t.box.y0} fill="var(--st-bg)" /> : null}
      <text x={t.x} y={t.y} fill={t.colour} fontSize={t.size} fontWeight={t.weight} style={t.boxed || t.knock ? undefined : halo}>
        {t.lines.length === 1 ? t.lines[0] : t.lines.map((l, i) => (
          <tspan key={i} x={t.x} dy={i === 0 ? 0 : t.size * 1.3}>{l}</tspan>
        ))}
      </text>
    </g>
  );
  const hasHandles = points.some((p) => p.draggable) && !!onDrag;
  const clipId = useMemo(() => `gpclip${Math.random().toString(36).slice(2, 9)}`, []);
  const pointR = small ? 3.5 : 4;

  const sampleEl = (s: Sample, x: number, y: number) => {
    if (s.kind === 'line') {
      return <line x1={x} y1={y} x2={x + 18} y2={y} stroke={s.colour} strokeWidth={1.5} strokeDasharray={s.dashed ? '4 3' : undefined} strokeOpacity={s.faint ? 0.4 : 1} />;
    }
    const X = x + 9;
    if (s.shape === 'cross') return <path d={`M${X - 3.5} ${y - 3.5} L${X + 3.5} ${y + 3.5} M${X - 3.5} ${y + 3.5} L${X + 3.5} ${y - 3.5}`} stroke={s.colour} strokeWidth={1.5} opacity={s.faint ? 0.4 : 1} />;
    if (s.shape === 'ring') return <circle cx={X} cy={y} r={3.5} fill="#fff" stroke={s.colour} strokeWidth={1.5} opacity={s.faint ? 0.4 : 1} />;
    return <circle cx={X} cy={y} r={3.5} fill={s.ink ? '#fff' : s.colour} stroke="var(--st-axis)" strokeWidth={1} opacity={s.faint ? 0.4 : 1} />;
  };

  /* ---------- drawing the marks (static ones first, moving ones on top) ---------- */
  const drawMark = (m: Mark): JSX.Element | null => {
    const d = geoms.get(m.key)!.draw;
    switch (d.kind) {
      case 'path':
        return <path key={m.key} data-k={m.key} d={d.d} fill="none" stroke={col(d.p.colour)} strokeWidth={d.p.width ?? 1.5}
          strokeOpacity={d.p.faint ? 0.35 : 1} strokeLinejoin="round" strokeLinecap="round" />;
      case 'tri':
        return (
          <g key={m.key}>
            <path d={`M${d.O[0]} ${d.O[1]} L${d.X[0]} ${d.X[1]} L${d.T[0]} ${d.T[1]} Z`} fill="var(--st-ink)" fillOpacity={0.04} />
            <line x1={d.O[0]} y1={d.O[1]} x2={d.X[0]} y2={d.X[1]} stroke={COLOUR.x} strokeWidth={2.2} />
            <line x1={d.X[0]} y1={d.X[1]} x2={d.T[0]} y2={d.T[1]} stroke={COLOUR.y} strokeWidth={2.2} />
            {d.corner ? <path d={d.corner} fill="none" stroke="var(--st-dim)" strokeWidth={1} /> : null}
          </g>
        );
      case 'arc':
        return (
          <g key={m.key}>
            <path d={d.d} fill="none" stroke={col(d.a.colour)} strokeWidth={1.5} strokeLinecap="round" />
            {d.head ? <path d={d.head} fill={col(d.a.colour)} /> : null}
          </g>
        );
      case 'arrow':
        return d.shaft && d.head ? (
          <g key={m.key} data-k={m.key}>
            <line x1={d.shaft[0]} y1={d.shaft[1]} x2={d.shaft[2]} y2={d.shaft[3]} stroke={col(d.a.colour)} strokeWidth={d.w}
              strokeDasharray={d.a.dashed ? '5 3' : undefined} />
            <path d={d.head} fill={col(d.a.colour)} strokeLinejoin="round" />
          </g>
        ) : null;
      case 'point': {
        const p = d.p, P = d.P;
        const c = col(p.colour);
        const shape = p.shape ?? 'dot';
        const handle = !!p.draggable && !!onDrag;
        const op = p.faint ? 0.35 : 1;
        if (p.small) return <circle key={m.key} data-k={m.key} cx={P[0]} cy={P[1]} r={2.5} fill={c} opacity={op} />;
        const ink = (p.colour ?? 'ink') === 'ink';
        return (
          <g key={m.key} data-k={m.key} opacity={op}>
            {handle ? <circle cx={P[0]} cy={P[1]} r={pointR + 4.5} fill="none" stroke={c} strokeOpacity={0.45} strokeWidth={1} /> : null}
            {focusId === p.id ? <circle cx={P[0]} cy={P[1]} r={pointR + 8} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="3 2" /> : null}
            {shape === 'cross' ? (
              <path d={`M${P[0] - 4.5} ${P[1] - 4.5} L${P[0] + 4.5} ${P[1] + 4.5} M${P[0] - 4.5} ${P[1] + 4.5} L${P[0] + 4.5} ${P[1] - 4.5}`} stroke={c} strokeWidth={1.8} />
            ) : shape === 'ring' ? (
              <circle cx={P[0]} cy={P[1]} r={pointR + 0.5} fill="#fff" stroke={c} strokeWidth={1.5} />
            ) : (
              <circle cx={P[0]} cy={P[1]} r={pointR} fill={ink ? '#fff' : c} stroke="var(--st-axis)" strokeWidth={1} />
            )}
            {handle ? (
              <circle
                className="gp-handle"
                cx={P[0]} cy={P[1]} r={14} fill="transparent"
                tabIndex={0}
                role="button"
                aria-roledescription="draggable point"
                aria-label={`${p.label ?? 'point'} at (${fmtNum(p.at.x)}, ${fmtNum(p.at.y)}). Drag it, or use the arrow keys.`}
                style={{ cursor: dragId === p.id ? 'grabbing' : 'grab', outline: 'none' }}
                onPointerDown={startDrag(p.id)}
                onKeyDown={onKey(p)}
                onFocus={() => setFocusId(p.id)}
                onBlur={() => setFocusId((f) => (f === p.id ? null : f))}
              />
            ) : null}
          </g>
        );
      }
      default:
        return null;
    }
  };
  // Drawing order as before: paths, triangle, arcs, arrows, points.
  const DRAW_ORDER = ['path', 'tri', 'arc', 'arrow', 'point'] as const;
  const layer = (wantMoving: boolean) => DRAW_ORDER.flatMap((kind) => marks.filter((m) => m.kind === kind && moving.has(m.key) === wantMoving).map(drawMark));

  /* ---------- marks moved in place (liveRef, SPEC 54.1) ----------
     The same elements get their new places straight in their attributes, with the geometry the marks
     are drawn with above; whatever React draws next is moved again before it is painted. Called with
     null, the marks are drawn afresh (new elements), so nothing of a moved place stays. */
  const liveLast = useRef<GPLive | null>(null);
  const [liveEpoch, setLiveEpoch] = useState(0);
  const applyLive = (f: GPLive) => {
    const svg = svgRef.current;
    if (!svg) return;
    const els = new Map<string, Element>();
    svg.querySelectorAll('[data-k]').forEach((e) => els.set(e.getAttribute('data-k')!, e));
    for (const a of f.arrows ?? []) {
      const key = `arrow:${a.id}`, el = els.get(key), g = geoms.get(key);
      if (!el || !g || g.draw.kind !== 'arrow') continue;
      const A = px(a.from), B = px(a.to);
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1.5) { el.setAttribute('visibility', 'hidden'); continue; }
      el.removeAttribute('visibility');
      const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      const hl = Math.min(7 + g.draw.w * 1.4, L * 0.5), hw = hl * 0.5;
      const bx = B[0] - ux * hl, by = B[1] - uy * hl;
      const line = el.firstElementChild, head = el.lastElementChild;
      if (!line || !head) continue;
      line.setAttribute('x1', String(A[0])); line.setAttribute('y1', String(A[1]));
      line.setAttribute('x2', String(bx + ux * 1)); line.setAttribute('y2', String(by + uy * 1));
      head.setAttribute('d', `M${B[0]} ${B[1]} L${bx - uy * hw} ${by + ux * hw} L${bx + uy * hw} ${by - ux * hw} Z`);
    }
    for (const p of f.points ?? []) {
      const key = `point:${p.id}`, el = els.get(key), g = geoms.get(key);
      if (!el || !g || g.draw.kind !== 'point') continue;
      const Q = px(p.at);
      el.setAttribute('transform', `translate(${Q[0] - g.draw.P[0]} ${Q[1] - g.draw.P[1]})`);
    }
    for (const p of f.paths ?? []) {
      const key = `path:${p.id}`, el = els.get(key), g = geoms.get(key);
      if (!el || !g || g.draw.kind !== 'path') continue;
      let d = '';
      for (let i = 0; i < p.points.length; i++) {
        const q = p.points[i]!;
        // (to a tenth of a pixel, as drawn; rounded without toFixed, which costs more)
        d += (i ? ' L' : 'M') + Math.round((cx + q.x * k) * 10) / 10 + ' ' + Math.round((cy - q.y * k) * 10) / 10;
      }
      el.setAttribute('d', g.draw.p.closed ? d + ' Z' : d);
    }
  };
  useLayoutEffect(() => {
    if (liveLast.current) applyLive(liveLast.current);
    if (props.liveRef) {
      props.liveRef.current = (f) => {
        // 'forget': what the sheet is about to draw is newer than the last places (the white dot moved):
        // they are not put back, and the points' shifts go
        if (f === 'forget') {
          if (liveLast.current) svgRef.current?.querySelectorAll('[data-k][transform]').forEach((e) => e.removeAttribute('transform'));
          liveLast.current = null;
        } else if (f) { liveLast.current = f; applyLive(f); }
        else if (liveLast.current) { liveLast.current = null; setLiveEpoch((e) => e + 1); }
      };
    }
  });

  return (
    <div ref={boxRef} className={'gp' + (className ? ' ' + className : '')} style={keptH ? { minHeight: keptH } : undefined}>
      <svg
        ref={svgRef}
        className="gp-svg"
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role={hasHandles ? 'group' : 'img'}
        aria-label={ariaLabel}
        onPointerDown={grab ? grabDown : undefined}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{ fontFamily: FONT, cursor: dragId ? 'grabbing' : 'crosshair' }}
      >
        <defs>
          <clipPath id={clipId}><rect x={bx0} y={by0} width={S} height={S} /></clipPath>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="var(--st-bg)" />

        {/* title and note, centred above the axes */}
        {titleLines.map((l, i) => (
          <text key={'ti' + i} x={W / 2} y={6 + 12 + i * titleLH} textAnchor="middle" fill="var(--st-ink)" fontSize={12} fontWeight={700}>{l}</text>
        ))}
        {noteLines.map((l, i) => (
          <text key={'no' + i} x={W / 2} y={6 + titleLines.length * titleLH + 10.5 + i * noteLH} textAnchor="middle" fill="var(--st-dim)" fontSize={10.5}>{l}</text>
        ))}

        {/* the key line: a sample of each mark and its name, in fixed places (two lines' room) */}
        {keyRow ? keyRow.slice(0, 2).map((row, ri) => {
          const gap = 12, sw = 20;
          const widths = row.map((e) => sw + 4 + textWidth(e.text, 11, 400));
          const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, row.length - 1);
          const y = 6 + titleLines.length * titleLH + 11 + ri * keyLH;
          let x = Math.max(4, (W - total) / 2);
          return row.map((e, i) => {
            const x0 = x, ym = y - 3.5;
            x += widths[i]! + gap;
            const c = e.sample === 'ring' ? 'var(--st-faint)' : col(e.colour);
            return (
              <g key={`k${ri}-${i}`} data-key="">
                {e.sample === 'cross' ? <path d={`M${x0 + 6} ${ym - 4} L${x0 + 14} ${ym + 4} M${x0 + 6} ${ym + 4} L${x0 + 14} ${ym - 4}`} stroke={c} strokeWidth={1.8} />
                  : e.sample === 'ring' ? <circle cx={x0 + 10} cy={ym} r={5} fill="none" stroke={c} strokeWidth={1} />
                  : e.sample === 'arc' ? <><path d={`M${x0 + 3} ${ym + 4} A 9 9 0 0 1 ${x0 + 15} ${ym - 3}`} fill="none" stroke={c} strokeWidth={1.5} /><path d={`M${x0 + 18} ${ym - 5.5} L${x0 + 12} ${ym - 5} L${x0 + 15.5} ${ym + 0.5} Z`} fill={c} /></>
                  : <><line x1={x0} y1={ym} x2={x0 + 13} y2={ym} stroke={c} strokeWidth={1.5} strokeDasharray={e.sample === 'dashed' ? '4 2.5' : undefined} /><path d={`M${x0 + 19} ${ym} L${x0 + 12} ${ym - 3.5} L${x0 + 12} ${ym + 3.5} Z`} fill={c} /></>}
                <text x={x0 + sw + 4} y={y} fill="var(--st-ink)" fontSize={11}>{e.text}</text>
              </g>
            );
          });
        }) : null}

        {frame.grid}

        <g clipPath={`url(#${clipId})`}>
          {frame.rings}
          {/* `drops`: from the pair down to the x ruler and across to the y ruler */}
          {drops ? (() => {
            const T = px(drops);
            return (
              <g pointerEvents="none" fill="none" strokeWidth={1.3} strokeDasharray="1.5 3.5" strokeLinecap="round">
                <line x1={T[0]} y1={T[1]} x2={T[0]} y2={by1} stroke={COLOUR.x} />
                <line x1={T[0]} y1={T[1]} x2={bx0} y2={T[1]} stroke={COLOUR.y} />
              </g>
            );
          })() : null}
          <g key={'s' + liveEpoch} className="gp-still">{layer(false)}</g>
          <g key={'m' + liveEpoch} className="gp-moving">{layer(true)}</g>
        </g>

        {frame.axes}

        {/* `drops`: a marker on each ruler where its dotted line lands, and the rulers named with
            the values there (fixed places: the words start where they always start) */}
        {drops ? (() => {
          const T = px(drops);
          const X = Math.max(bx0 + 4, Math.min(bx1 - 4, T[0])), Y = Math.max(by0 + 4, Math.min(by1 - 4, T[1]));
          const yx = 4 + 10, yy = cy + 30;
          return (
            <g pointerEvents="none">
              <path d={`M${X} ${by1 - 1} L${X - 4} ${by1 - 8} L${X + 4} ${by1 - 8} Z`} fill={COLOUR.x} />
              <path d={`M${bx0 + 1} ${Y} L${bx0 + 8} ${Y - 4} L${bx0 + 8} ${Y + 4} Z`} fill={COLOUR.y} />
              <text x={cx - 30} y={by1 + 5 + tfs + 4 + 11} fontSize={12} fontWeight={600} fill="var(--x-ink)">x = <tspan fontFamily={MONO}>{fmtNum(drops.x)}</tspan></text>
              <text x={yx} y={yy} fontSize={12} fontWeight={600} fill="var(--y-ink)" transform={`rotate(-90 ${yx} ${yy})`}>y = <tspan fontFamily={MONO}>{fmtNum(drops.y)}</tspan></text>
            </g>
          );
        })() : null}

        {/* labels over the data */}
        <g pointerEvents="none">
          {frame.fixed.map(textEl)}
          {placed.labels.map(textEl)}
          {placed.legendBox ? (
            <g>
              <rect x={placed.legendBox.x + 0.5} y={placed.legendBox.y + 0.5} width={placed.legendBox.w} height={placed.legendBox.h} fill="#fff" stroke="var(--st-axis)" strokeWidth={1} />
              {placed.legendBox.rows.map((r, i) => {
                const lb = placed.legendBox!;
                const y = lb.y + 3 + (i + 0.5) * (fs + 5);
                return (
                  <g key={'lg' + i}>
                    {sampleEl(r.sample, lb.x + 6, y + 0.5)}
                    <text x={lb.x + 6 + 18 + 6} y={y + fs * 0.35} fontSize={fs} fill="var(--st-ink)">{r.text}</text>
                  </g>
                );
              })}
            </g>
          ) : null}
          <g className="gp-moving-labels">{movingLabels.map(textEl)}</g>
          {tipLead ? <line x1={tipLead[0]} y1={tipLead[1]} x2={tipLead[2]} y2={tipLead[3]} stroke="var(--st-axis)" strokeWidth={1} /> : null}
          {tipDatum ? <rect x={tipDatum[0] - 3} y={tipDatum[1] - 3} width={6} height={6} fill="var(--st-axis)" stroke="#fff" strokeWidth={1} /> : null}
        </g>
      </svg>
      {tip}
    </div>
  );
}

/** The data tip's fixed width (wider when it carries the "sum so far" row). */
const TIP_W = 178;
const TIP_W_END = 206;
