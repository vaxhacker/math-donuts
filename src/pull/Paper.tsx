/* The sheet of "Pull a number out" (SPEC.md section 21): graph paper showing the turn itself, at your
   position. Its marks, each named on the sheet (on the mark, or tied to it by a thin leader):
   - the stored pair at your position: a dashed arrow from (0, 0), "1 stored here";
   - the turn: an arc round (0, 0) from the stored pair's direction to the turned-back pair's, with an
     arrowhead showing the way it turns, "back by 3 × 64° = 192°" (whole turns left out of the
     drawing; no arc when the turn is a whole number of turns);
   - the turned-back pair at your position: a solid arrow, "2 turned back";
   - where arrow 2's tip goes when the same is done at every position: a thin line, "2 at every
     position" (with N positions: the N dots, "2 at the 4 positions");
   - their average: a thicker arrow from (0, 0) in the worked-out colour, "3 the average: (1, 0)";
   - only while "Go once round" runs: a small open circle, "the average so far".
   The path of the stored pairs is not drawn. Nothing else is on the sheet.

   Speed (SPEC.md section 18): the shared GraphPaper draws only the axes, grid and rulers (no marks),
   so it never re-renders as your position moves. All the marks are drawn on one SVG laid exactly
   over its square: the fixed ones (line, dots, the average) and their names are built once per
   change of the data or the size; the ones that follow your position are a small component of their
   own, whose names are placed again each frame by a cheap placer (place.ts). Where the axes are is
   read from GraphPaper's SVG after it has rendered or been resized, never during render. */

import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { directionOf, fmtPair, lengthOf, type Coord, type Pair, type ShapeInfo, type Term } from '../core';
import { loopAngle, pairOnLine, type Axis } from '../core/analyse';
import { turnBack, turnOf, type Pulled } from '../core/pull';
import { GraphPaper } from '../ui/GraphPaper';
import { textW } from '../views/chart';
import { place, nearestOnBox, sampleSegment, type Area, type Box, type Obstacles } from './place';
import { soFarAt, usePosition, usePull } from './state';
import { arcWords, SHEET_TITLE } from './words';

export interface PaperData {
  /** The turned-back pairs at every position, once along the line (the end not repeated). */
  turned: Pair[];
  /** With N positions: the N turned-back pairs used. Otherwise null. */
  dots: Pair[] | null;
  /** The pull whose average is shown (for the average so far). */
  used: Pulled;
  /** Whether the line of turned-back pairs joins up (then it is drawn closed). */
  joins: boolean;
  /** The sheet shows −extent … extent: sized once per change of the list, k, N or the line. */
  extent: number;
  /** The largest stored pair's length on the line. */
  reach: number;
}

interface Frame { x0: number; y0: number; S: number; W: number; H: number }

const C = {
  ink: 'var(--st-ink)', dim: 'var(--st-dim)', aqua: 'var(--st-c)', aquaText: 'var(--c-ink)',
  bg: 'var(--st-bg)', edge: 'var(--line)',
};
const LABEL_H = 16;
const labelW = (s: string) => Math.ceil(textW(s, 11) * 1.08) + 10;

interface Props { shape: ShapeInfo; terms: Term[]; axis: Axis; fixed: number; c: Coord; k: number; data: PaperData }

export function Paper(props: Props) {
  const { data } = props;
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);

  // where the sheet's axes are: read from GraphPaper's SVG after it has rendered, and on resize
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => {
      const svg = el.querySelector('svg.gp-svg');
      const r = svg?.querySelector('clipPath rect');
      if (!svg || !r) return;
      const f: Frame = {
        x0: Number(r.getAttribute('x')), y0: Number(r.getAttribute('y')), S: Number(r.getAttribute('width')),
        W: Number(svg.getAttribute('width')), H: Number(svg.getAttribute('height')),
      };
      setFrame((o) => (o && o.x0 === f.x0 && o.y0 === f.y0 && o.S === f.S && o.W === f.W && o.H === f.H ? o : f));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    // GraphPaper re-renders on its own resize; read once it has
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(read); });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [data.extent]);

  const fixedMarks = useMemo(() => (frame ? buildFixed(data, frame) : null), [data, frame]);

  return (
    <div className="pull-sheet">
      <SheetTitle />
      <div className="pull-paper" ref={box}>
        <GraphPaper
          extent={data.extent}
          unitCircle={false}
          ariaLabel={`Graph paper: the stored pair at your position as a dashed arrow, the turn as an arc, the turned-back pair as a solid arrow, where it goes at ${data.dots ? `the ${data.dots.length} positions` : 'every position'}, and the average as a thick arrow`}
        />
        {frame && fixedMarks ? (
          <svg className="pull-paper-live" width={frame.W} height={frame.H} viewBox={`0 0 ${frame.W} ${frame.H}`} aria-hidden="true">
            {fixedMarks.under}
            <Live {...props} frame={frame} marks={fixedMarks} />
          </svg>
        ) : null}
      </div>
    </div>
  );
}

/** One line; the turn's numbers are on the arc's name and in the steps table (SPEC.md section 42). */
function SheetTitle() {
  return <div className="pull-sheet-t">{SHEET_TITLE}</div>;
}

/* ---------- drawing helpers ---------- */

function head(x1: number, y1: number, x2: number, y2: number, size: number): string {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
  const hl = Math.min(size, L * 0.6), hw = hl * 0.5;
  const bx = x2 - ux * hl, by = y2 - uy * hl;
  return `M${x2.toFixed(1)} ${y2.toFixed(1)}L${(bx - uy * hw).toFixed(1)} ${(by + ux * hw).toFixed(1)}L${(bx + uy * hw).toFixed(1)} ${(by - ux * hw).toFixed(1)}Z`;
}

function Arrow(p: { x1: number; y1: number; x2: number; y2: number; colour: string; width: number; dashed?: boolean; size?: number }) {
  const { x1, y1, x2, y2, colour, width } = p;
  const size = p.size ?? 8;
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 1.5) return null;
  const k = Math.max(0, (L - Math.min(size, L * 0.6) * 0.8) / L);
  return (
    <g>
      <line x1={x1} y1={y1} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} stroke={colour} strokeWidth={width} strokeDasharray={p.dashed ? '4 3' : undefined} />
      <path d={head(x1, y1, x2, y2, size)} fill={colour} />
    </g>
  );
}

/** A name in a small box; a leading step number is bold. Leader from the mark when it sits away. */
function Name(p: { box: Box; text: string; colour: string; ax: number; ay: number; leader: boolean; lead?: string; sample?: ReactNode }) {
  const { box, text, colour, ax, ay } = p;
  const [nx, ny] = nearestOnBox(box, ax, ay);
  const step = /^(\d) /.exec(text);
  return (
    <g>
      {p.leader ? <line x1={ax} y1={ay} x2={nx} y2={ny} stroke={p.lead ?? colour} strokeWidth={0.8} /> : null}
      <rect x={box.x + 0.5} y={box.y + 0.5} width={box.w - 1} height={box.h - 1} fill={C.bg} stroke={C.edge} />
      <text x={box.x + 5} y={box.y + 12} className="pull-gp-label" style={{ fill: colour }}>
        {step ? <><tspan className="pull-gp-step">{step[1]}</tspan>{text.slice(1)}</> : text}
      </text>
    </g>
  );
}

/* ---------- the fixed marks: the line (or dots) of step 2, and the average ---------- */

interface Fixed {
  /** Drawn under the moving marks: the line of step 2 (or its dots) and the average arrow. */
  under: ReactNode;
  area: Area;
  cx: number; cy: number; kk: number;
  /** The circle the moving arrows sweep (names of fixed marks keep out of it where they can). */
  reachPx: number;
  /** Points along the line of step 2 (about every 6 px), covered as little as possible. */
  soft: number[];
  /** Points along the average arrow's shaft. */
  avgShaft: number[];
  /** Fixed tips: (0, 0), the average's tip and its arrowhead, the dots. */
  tips: number[];
  avg: { x: number; y: number; tiny: boolean; text: string };
  /** Where the name of the line of step 2 may be tied, and its words; null when it has no name. */
  line: { anchors: [number, number][]; text: string } | null;
  /** One pattern pulled for its own number: arrow 2 lands on this one point at every position. */
  still: [number, number] | null;
}

function buildFixed(data: PaperData, f: Frame): Fixed {
  const { x0, y0, S } = f;
  const kk = S / 2 / data.extent, cx = x0 + S / 2, cy = y0 + S / 2;
  const X = (p: Pair) => cx + p.x * kk, Y = (p: Pair) => cy - p.y * kk;
  const avg = data.used.average;

  // the line of turned-back pairs: drawn through points at least 0.7 px apart
  let d = '';
  let lx = NaN, ly = NaN;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of data.turned) {
    const x = X(p), y = Y(p);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (Math.hypot(x - lx, y - ly) < 0.7) continue;
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    lx = x; ly = y;
  }
  if (data.joins && d) d += 'Z';
  // a line that does not move (one pattern alone, pulled for its own number) is a single point
  const stillPt: [number, number] | null = !data.dots && maxX - minX < 2 && maxY - minY < 2 && data.turned.length
    ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
  const soft: number[] = [];
  if (!data.dots && !stillPt) {
    let sx = NaN, sy = NaN;
    for (const p of data.turned) {
      const x = X(p), y = Y(p);
      if (Math.hypot(x - sx, y - sy) < 6) continue;
      soft.push(x, y); sx = x; sy = y;
    }
  }
  const ax = X(avg), ay = Y(avg);
  const avgTiny = lengthOf(avg) * kk < 3;
  const avgShaft: number[] = [];
  const tips = [cx, cy, ax, ay];
  if (!avgTiny) {
    sampleSegment(avgShaft, cx, cy, ax, ay);
    // the arrowhead, not only its point
    const L = Math.hypot(ax - cx, ay - cy);
    tips.push(ax - ((ax - cx) / L) * 7, ay - ((ay - cy) / L) * 7);
  }
  let line: Fixed['line'] = null;
  if (data.dots) {
    const anchors: [number, number][] = [];
    const seen = new Set<string>();
    for (const p of data.dots) {
      const at: [number, number] = [X(p), Y(p)];
      tips.push(at[0], at[1]);
      const key = `${Math.round(at[0])},${Math.round(at[1])}`;
      if (!seen.has(key)) { seen.add(key); anchors.push(at); }
    }
    const N = data.dots.length;
    const places = anchors.length;
    line = { anchors, text: `2 at the ${N} position${N === 1 ? '' : 's'}${places < N ? `: ${places} place${places === 1 ? '' : 's'}` : ''}` };
  } else if (stillPt) {
    line = { anchors: [stillPt], text: '2 at every position: the same pair' };
  } else {
    const anchors: [number, number][] = [];
    for (let i = 0; i < 16; i++) { const p = data.turned[Math.floor((i * data.turned.length) / 16)]!; anchors.push([X(p), Y(p)]); }
    line = { anchors, text: '2 at every position' };
  }

  const under = (
    <g>
      {!stillPt && !data.dots ? <path d={d} fill="none" stroke={C.dim} strokeWidth={1} strokeLinejoin="round" /> : null}
      {data.dots ? data.dots.map((p, i) => <circle key={i} cx={X(p)} cy={Y(p)} r={3.5} fill={C.dim} stroke={C.ink} strokeWidth={1} />) : null}
      {avgTiny
        ? <circle cx={cx} cy={cy} r={4.5} fill={C.bg} stroke={C.aqua} strokeWidth={2} />
        : <Arrow x1={cx} y1={cy} x2={ax} y2={ay} colour={C.aqua} width={3.2} size={11} />}
    </g>
  );
  return {
    under, area: { x0, y0, S }, cx, cy, kk, reachPx: data.reach * kk, soft, avgShaft, tips,
    avg: { x: ax, y: ay, tiny: avgTiny, text: `3 the average: ${fmtPair(avg)}` }, line, still: stillPt,
  };
}

/* ---------- the marks that follow your position, and every name ---------- */

const T_TURNED = '2 turned back';
const T_STORED = '1 stored here';
const T_SOFAR = 'the average so far';
const T_ZERO = '1 and 2: (0, 0) here';

/** How often each name changed side (for checking that names do not jump about; read by scripts). */
declare global { interface Window { __pullSides?: Record<string, number> } }

interface LiveProps extends Props { frame: Frame; marks: Fixed }

const Live = memo(function Live(p: LiveProps) {
  const { shape, terms, axis, fixed, c, k, data, marks, frame } = p;
  const t = usePosition(axis);
  const walking = usePull((s) => s.walkT !== null);
  const keep = useRef<Record<string, number>>({});
  const keepLine = useRef<{ a: number; i: number } | null>(null);
  const was = useRef<Record<string, [number, number]>>({});
  const { cx, cy, kk, area } = marks;
  const A = loopAngle(c, t);
  const stored = pairOnLine(shape, terms, axis, t, fixed);
  const turned = turnBack(stored, k, A);
  const turn = turnOf(k, A);
  const P1 = [cx + stored.x * kk, cy - stored.y * kk] as const;
  const P2 = [cx + turned.x * kk, cy - turned.y * kk] as const;
  const L = Math.hypot(P1[0] - cx, P1[1] - cy);
  const so = walking ? soFarAt(data.used, t, c.min, c.max) : null;
  const Q = so ? [cx + so.x * kk, cy - so.y * kk] as const : null;

  // the arc: from the stored pair's direction, back (clockwise) by the turn less whole turns; about
  // 40% of the pair's length, at least 26 px, and inside the sheet
  const d1 = directionOf(stored);
  const sweep = turn.back ? -turn.rest : turn.rest; // in degrees, anticlockwise positive
  let arc: { d: string; head: string; mx: number; my: number; pts: number[] } | null = null;
  if (d1 !== null && turn.rest !== 0 && L >= 2) {
    const r = Math.min(Math.max(26, L * 0.4), frame.S / 2 - 6);
    const at = (deg: number) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)] as const;
    const a0 = at(d1), a1 = at(d1 + sweep);
    const large = Math.abs(sweep) > 180 ? 1 : 0;
    // screen y points down: turning clockwise on the page is SVG's sweep flag 1
    const flag = sweep < 0 ? 1 : 0;
    // the arrowhead points along the arc at its end
    const back = at(d1 + sweep - Math.sign(sweep) * Math.min(Math.abs(sweep), (10 / r) * (180 / Math.PI)));
    const mid = at(d1 + sweep / 2);
    // points along the arc, about every 4 px: no name may cover any of them
    const pts: number[] = [];
    const n = Math.max(4, Math.ceil((Math.abs(sweep) * Math.PI / 180) * r / 4));
    for (let i = 0; i <= n; i++) { const q = at(d1 + (sweep * i) / n); pts.push(q[0], q[1]); }
    pts.push(back[0], back[1]);
    arc = {
      d: `M${a0[0].toFixed(1)} ${a0[1].toFixed(1)}A${r} ${r} 0 ${large} ${flag} ${a1[0].toFixed(1)} ${a1[1].toFixed(1)}`,
      head: head(back[0], back[1], a1[0], a1[1], 9),
      mx: mid[0], my: mid[1], pts,
    };
  }

  // what names must keep clear of
  const zero = L < 2;
  const tips = [...marks.tips];
  const shafts = [...marks.avgShaft];
  if (!zero) {
    for (const P of [P1, P2]) {
      tips.push(P[0], P[1], P[0] - ((P[0] - cx) / L) * 7, P[1] - ((P[1] - cy) / L) * 7);
      sampleSegment(shafts, cx, cy, P[0], P[1]);
    }
  }
  if (Q) tips.push(Q[0], Q[1]);
  if (marks.still) tips.push(marks.still[0], marks.still[1]);
  const boxes: Box[] = [];
  const ob: Obstacles = { boxes, tips, soft: marks.soft, never: arc ? arc.pts : [], shafts };
  const sides = (typeof window !== 'undefined' ? (window.__pullSides ??= {}) : {});
  const note = (id: string, idx: number) => {
    if (keep.current[id] !== undefined && keep.current[id] !== idx) sides[id] = (sides[id] ?? 0) + 1;
    keep.current[id] = idx;
  };
  const put = (id: string, text: string, ax: number, ay: number, prefer: [number, number], extra?: Partial<Parameters<typeof place>[0]>) => {
    const pl = place({ w: labelW(text), h: LABEL_H, ax, ay, prefer, keep: keep.current[id], was: was.current[id], softCost: 1.5, ...extra }, area, ob);
    const o: [number, number] = [pl.box.x + pl.box.w / 2 - ax, pl.box.y + pl.box.h / 2 - ay], w0 = was.current[id];
    if (w0 && Math.hypot(o[0] - w0[0], o[1] - w0[1]) > 30) sides[`${id} jumps`] = (sides[`${id} jumps`] ?? 0) + 1;
    was.current[id] = o;
    note(id, pl.idx);
    boxes.push(pl.box);
    return pl;
  };

  // 3 the average first (it is big and does not move), then the line of step 2, then the moving names
  const av = marks.avg;
  const nAvg = put('avg', av.text, av.x, av.y, av.tiny ? [1, -1] : [av.x - cx, av.y - cy], { softCost: 2 });
  let nLine: { pl: ReturnType<typeof place>; at: [number, number] } | null = null;
  const ln = marks.line;
  if (ln) {
    const ask = (at: [number, number], kept?: number) => ({
      w: labelW(ln.text), h: LABEL_H, ax: at[0], ay: at[1], prefer: [at[0] - cx, at[1] - cy] as [number, number],
      avoid: { cx, cy, r: marks.reachPx + 2 }, softCost: 6, keep: kept,
    });
    // keep the spot it had while it stays clear; look along the line again only when it does not
    const k0 = keepLine.current;
    if (k0 && ln.anchors[k0.a]) {
      const pl = place(ask(ln.anchors[k0.a]!, k0.i), area, ob);
      if (pl.score < Infinity && pl.score < 1000 && pl.idx === k0.i) nLine = { pl, at: ln.anchors[k0.a]! };
    }
    if (!nLine) {
      let bi = 0;
      ln.anchors.forEach((at, i) => {
        const pl = place(ask(at), area, ob);
        if (!nLine || pl.score < nLine.pl.score) { nLine = { pl, at }; bi = i; }
      });
      if (nLine) {
        if (k0) sides.line = (sides.line ?? 0) + 1;
        keepLine.current = { a: bi, i: (nLine as { pl: ReturnType<typeof place> }).pl.idx };
      }
    }
    if (nLine) boxes.push((nLine as { pl: ReturnType<typeof place> }).pl.box);
  }
  const n2 = zero ? null : put('2', T_TURNED, P2[0], P2[1], [P2[0] - cx, P2[1] - cy]);
  const n1 = zero ? null : put('1', T_STORED, P1[0], P1[1], [P1[0] - cx, P1[1] - cy]);
  const arcText = arcWords(turn);
  // the arc's name sits outside the arc, tied to its middle by a leader
  const na = arc ? put('arc', arcText, arc.mx, arc.my, [arc.mx - cx, arc.my - cy], { minRing: 1 }) : null;
  const n0 = zero ? put('0', T_ZERO, cx, cy, [1, 1]) : null;
  const ns = Q ? put('so', T_SOFAR, Q[0], Q[1], [Q[0] - cx, Q[1] - cy]) : null;
  const line = nLine as { pl: ReturnType<typeof place>; at: [number, number] } | null;

  return (
    <g>
      {!zero ? <Arrow x1={cx} y1={cy} x2={P1[0]} y2={P1[1]} colour={C.dim} width={1.4} dashed /> : null}
      {arc ? (
        <g>
          <path d={arc.d} fill="none" stroke={C.ink} strokeWidth={1.3} />
          <path d={arc.head} fill={C.ink} />
        </g>
      ) : null}
      {!zero ? <Arrow x1={cx} y1={cy} x2={P2[0]} y2={P2[1]} colour={C.ink} width={1.6} /> : null}
      {marks.still ? <circle cx={marks.still[0]} cy={marks.still[1]} r={6} fill="none" stroke={C.dim} strokeWidth={1.4} /> : null}
      {Q ? <circle cx={Q[0]} cy={Q[1]} r={4.5} fill={C.bg} stroke={C.aqua} strokeWidth={1.8} /> : null}
      <Name box={nAvg.box} text={av.text} colour={C.aquaText} lead={C.aqua} ax={av.x} ay={av.y} leader={nAvg.leader} />
      {line && ln ? <Name box={line.pl.box} text={ln.text} colour={C.dim} ax={line.at[0]} ay={line.at[1]} leader={line.pl.leader} /> : null}
      {n2 ? <Name box={n2.box} text={T_TURNED} colour={C.ink} ax={P2[0]} ay={P2[1]} leader={n2.leader} /> : null}
      {n1 ? <Name box={n1.box} text={T_STORED} colour={C.dim} ax={P1[0]} ay={P1[1]} leader={n1.leader} /> : null}
      {na && arc ? <Name box={na.box} text={arcText} colour={C.ink} ax={arc.mx} ay={arc.my} leader={na.leader} /> : null}
      {n0 ? <Name box={n0.box} text={T_ZERO} colour={C.ink} ax={cx} ay={cy} leader={n0.leader} /> : null}
      {ns && Q ? <Name box={ns.box} text={T_SOFAR} colour={C.aquaText} lead={C.aqua} ax={Q[0]} ay={Q[1]} leader={ns.leader} /> : null}
    </g>
  );
});
