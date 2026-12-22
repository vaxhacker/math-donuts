import { useDndContext, useDroppable } from '@dnd-kit/core';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  SHAPES, fades, storedPair, lengthOf, directionOf, fmtNum, amountName, isPlainAmount, fmtDeg, fmtCoord, fmtPair, patternName, joinFailures, joinKey,
  roundFlips, type Pair, type Term,
} from '../core';
import { contourQuantity } from '../core/analyse';
import { markKey, markSet, type MarkSet } from '../core/marks';
import { useStore, useSpreadKey, runFrame, runEnd, runSurfaceBeat } from '../store';
import { ShapeEngine, QUAD_PAINTS, type PaintRange, type TipRow3 } from './engine';
import { ColourBar, ReliefLegend, MarksBar, MarksLegend } from './Key';
import { lookupRows } from './lookup';
import { useMeasure } from './Measure';
import { useFigFacts } from '../app/figFacts';
import { PanelMaths } from '../app/panelMaths';
import { PictureMaths } from './PictureMaths';
import { DOT_NAME } from '../inspect/dots';

export const DROP_ID = 'shape';

interface Eased { term: Term; from: Pair; to: Pair; cur: Pair; t0: number; dur: number; gone: boolean }

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Figure 1: the shape as a mesh surface, in a docked panel with its tool row. */
export function ShapeView() {
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  const paint = useStore((s) => s.paint);
  const relief = useStore((s) => s.relief);
  const reliefSize = useStore((s) => s.reliefSize);
  const labels = useStore((s) => s.labels);
  const resetCount = useStore((s) => s.resetCount);
  const lastAdded = useStore((s) => s.lastAdded);
  const holdT = useStore((s) => (s.walking ? null : s.loopT));
  const paintAll = useStore((s) => s.paintAll);
  const contoursOn = useStore((s) => s.contours);
  const [contourStepNow, setContourStep] = useState<number | null>(null);
  /** One plain line when something in the shape cannot be drawn truthfully in this mode. */
  const [note, setNote] = useState<string | null>(null);
  const shape = SHAPES[shapeId];

  const hostRef = useRef<HTMLDivElement | null>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ShapeEngine | null>(null);
  const [noGL, setNoGL] = useState(false);
  const [range, setRange] = useState<PaintRange>({ maxAbsX: 1, maxAbsY: 1, maxLen: 1 });
  const [hover, setHover] = useState<{ u: number; v: number; x: number; y: number; w: number; h: number } | null>(null);
  const [flash, setFlash] = useState<{ seq: number; x: number; y: number; text: string } | null>(null);

  const { setNodeRef, isOver } = useDroppable({ id: DROP_ID });
  const { active } = useDndContext();
  const useDndActive = useRef(false);
  useDndActive.current = !!active;
  const dragN = active?.data.current?.n as number | undefined;

  // (during a run, once for its terms where every number joins up on its own: a run turns the amounts
  // and keeps which numbers are in, SPEC 54; else at every step, core/sum.ts joinKey)
  const running = useStore((s) => s.run !== null);
  const failKey = joinKey(shape, terms, running);
  // (on Rings every number joins up: d is one number at each place, SPEC 58.1; on Fan and Swirl the
  // seam depends on where the pin is, so the pin is among what the answer is kept by)
  const spread = useStore((s) => s.spread);
  const spreadKey = useSpreadKey();
  const fails = useMemo(() => joinFailures(shape, terms), [shape, failKey, spreadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Paint "multiplicity": the places where patterns store (1, 0), from the list as it is (not the eased
  // one), the same object while the set of patterns is the same (amounts do not move the lines).
  const multi = paint === 'multiplicity';
  const mkey = multi ? markKey(shape, terms) : '';
  const marks = useMemo<MarkSet | null>(() => (multi ? markSet(shape, terms) : null), [mkey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Engine life.
  useEffect(() => {
    const host = hostRef.current, layer = layerRef.current;
    if (!host || !layer) return;
    const e = new ShapeEngine(host, layer);
    if (!e.ok) { setNoGL(true); return; }
    e.onRange = (r) => {
      setRange((p) => {
        const q = { maxAbsX: +r.maxAbsX.toFixed(2), maxAbsY: +r.maxAbsY.toFixed(2), maxLen: +r.maxLen.toFixed(2) };
        return p.maxAbsX === q.maxAbsX && p.maxAbsY === q.maxAbsY && p.maxLen === q.maxLen ? p : q;
      });
      // for the maths box's rows (the x, y and Length paints divide by these), only when they change
      const f = useFigFacts.getState();
      if (f.maxAbsX !== r.maxAbsX || f.maxAbsY !== r.maxAbsY || f.maxLen !== r.maxLen) useFigFacts.setState({ maxAbsX: r.maxAbsX, maxAbsY: r.maxAbsY, maxLen: r.maxLen });
    };
    // the figure's width, for the box's PICTURE row (stripes finer than a pixel): on a resize only
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => { const w = Math.round(host.clientWidth / 50) * 50; if (useFigFacts.getState().width !== w) useFigFacts.setState({ width: w }); });
      ro.observe(host);
    }
    e.onDragDot = (which, at) => {
      const st = useStore.getState();
      if (which === 'probe') st.setProbe(at);
      else st.setProbe2(at);
    };
    // a double-click on the shape puts the pin (the centre of a spread) there
    e.onPin = (at) => useStore.getState().setPin(at);
    // The marker on the shape and every figure that follows "where you are now" move together, every
    // frame (a walking loop costs about 2.5 ms of main-thread work a frame; see scripts/perf.mjs).
    e.onWalk = (t) => useStore.getState().walkLoopT(t);
    e.onContours = (st) => { setContourStep(st); if (useFigFacts.getState().contourStep !== st) useFigFacts.setState({ contourStep: st }); };
    e.onNote = (text) => setNote(text);
    e.onHover = (at, x, y) => {
      if (!at || useDndActive.current) { setHover((h) => (h ? null : h)); return; }
      setHover({ ...at, x, y, w: e.width, h: e.height });
    };
    engineRef.current = e;
    return () => { ro?.disconnect(); e.dispose(); engineRef.current = null; };
  }, []);

  // The white dot with its data tip, and the protractor's path.
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const pin = useStore((s) => s.pin);
  const m = useMeasure();
  useEffect(() => {
    // the first two rows carry the colour of the dashed line they are read off along; the engine also
    // asks for them itself while the dot is dragged, so the tip is right in the frame that moved it
    const tipFor = (u: number, v: number, drawn: Term[] = terms): TipRow3[] => [
      [shape.u.plain, fmtCoord(u, shape.u.unit), 'a'],
      [shape.v.plain, fmtCoord(v, shape.v.unit), 'b'],
      ['pair', fmtPair(storedPair(shape, drawn, u, v))],
      ...(marks && !paintAll ? lookupRows(shape, marks, u, v) : []),
    ];
    engineRef.current?.setMarks({
      probe,
      tip: tipFor(probe.u, probe.v),
      tipFor,
      probe2: m.kind === 'between' ? probe2 : null,
      path: m.path,
      routeAt: m.route ? m.route.routeAt : null,
      walk: m.walk ? m.walk.cum : null,
      holdT,
      pingPong: m.kind === 'between',
      turnValid: !!m.walk && !m.walk.throughPit && !m.walk.noJoin,
      tipAt: (u, v, drawn) => {
        const sh = SHAPES[useStore.getState().shapeId];
        return [
          [sh.u.plain, fmtCoord(u, sh.u.unit)],
          [sh.v.plain, fmtCoord(v, sh.v.unit)],
          ['pair', fmtPair(storedPair(sh, drawn, u, v))],
        ];
      },
      labels,
    });
  }, [probe, probe2, m, labels, holdT, shape, terms, marks, paintAll, spread, pin]);

  // Arrow keys move the white dot (Shift + arrows move the hollow one): 5° or 0.05 a press.
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    const st = useStore.getState();
    const second = e.shiftKey && st.measure === 'between';
    const p = second ? st.probe2 : st.probe;
    const step = (c: typeof shape.u) => (c.unit === '°' ? 5 : 0.05);
    const move = (val: number, d: number, c: typeof shape.u) => {
      let w = Math.round((val + d * step(c)) * 1000) / 1000;
      // round the Möbius strip the store moves the position across the join itself (onto the other
      // side of the middle line), so the angle is handed over as it is
      if (c === shape.u && roundFlips(shape)) return w;
      if (c.wraps) w = ((w - c.min) % (c.max - c.min) + (c.max - c.min)) % (c.max - c.min) + c.min;
      return Math.max(c.min, Math.min(c.max, w));
    };
    const du = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0;
    const dv = k === 'ArrowUp' ? 1 : k === 'ArrowDown' ? -1 : 0;
    const next = { u: du ? move(p.u, du, shape.u) : p.u, v: dv ? move(p.v, dv, shape.v) : p.v };
    if (second) st.setProbe2(next); else st.setProbe(next);
  };

  // Eased amounts: a dropped pattern grows in from amount 0; changes glide; removed terms shrink away.
  const eased = useRef(new Map<string, Eased>());
  const easedShape = useRef(shapeId);
  const animRaf = useRef(0);
  // Which quantity the contours follow is decided in one place, shared with the unrolled-surface view.
  // (painted by direction they are lines of equal direction, SPEC 53; by multiplicity, of length)
  const contourQ = contoursOn ? contourQuantity(relief, paint) : null;
  // on a spread the pin is its centre (SPEC 58.6, 60.6); the white dot only reads it
  const centre = spread !== 'stripes' ? pin : null;
  const view = useRef({ paint, relief, reliefSize, labels, fails, shapeId, quad: paintAll, contours: contourQ, marks, centre, spread });
  view.current = { paint, relief, reliefSize, labels, fails, shapeId, quad: paintAll, contours: contourQ, marks, centre, spread };

  // The eased terms, rebuilt only when the easing moves (so a labels change does not redo the surface).
  const easedTerms = useRef<Term[]>([]);
  const push = (moved = false) => {
    const e = engineRef.current;
    if (!e) return;
    if (moved) {
      const ts: Term[] = [];
      for (const x of eased.current.values()) ts.push({ ...x.term, amount: x.cur });
      easedTerms.current = ts;
    }
    e.setState({ ...view.current, terms: easedTerms.current });
  };

  // A run (SPEC 54): the engine draws the list for every frame's time itself, and when it stops the
  // store's list is the last one drawn (so the change that comes with it is snapped to, not eased).
  const run = useStore((s) => s.run);
  useEffect(() => {
    engineRef.current?.setRunSource(run ? runFrame : null, run ? runSurfaceBeat : null);
    // the figures under the workbench take layers of their own while it runs (views.css, plane.css)
    document.documentElement.classList.toggle('running', !!run);
  }, [run]);

  useEffect(() => {
    const now = performance.now();
    const map = eased.current;
    // (a Run's steps, SPEC 41, are drawn as they come: a glide would lag behind and shorten the amounts)
    const snap = reduced() || easedShape.current !== shapeId || useStore.getState().run !== null || terms === runEnd.terms;
    easedShape.current = shapeId;
    const seen = new Set<string>();
    for (const t of terms) {
      seen.add(t.id);
      const ex = map.get(t.id);
      if (snap) { map.set(t.id, { term: t, from: t.amount, to: t.amount, cur: t.amount, t0: now, dur: 0, gone: false }); continue; }
      if (!ex) {
        map.set(t.id, { term: t, from: { x: 0, y: 0 }, to: t.amount, cur: { x: 0, y: 0 }, t0: now, dur: 650, gone: false });
      } else {
        ex.term = t;
        ex.gone = false;
        if (ex.to.x !== t.amount.x || ex.to.y !== t.amount.y) {
          ex.from = ex.cur; ex.to = t.amount; ex.t0 = now; ex.dur = 380;
        }
      }
    }
    for (const [id, ex] of map) {
      if (seen.has(id)) continue;
      if (snap) { map.delete(id); continue; }
      if (!ex.gone) { ex.gone = true; ex.from = ex.cur; ex.to = { x: 0, y: 0 }; ex.t0 = now; ex.dur = 320; }
    }
    const ordered = new Map<string, Eased>();
    for (const t of terms) ordered.set(t.id, map.get(t.id)!);
    for (const [id, ex] of map) if (!ordered.has(id)) ordered.set(id, ex);
    eased.current = ordered;

    cancelAnimationFrame(animRaf.current);
    const step = () => {
      const t = performance.now();
      let moving = false;
      for (const [id, ex] of eased.current) {
        const k = ex.dur > 0 ? Math.min(1, (t - ex.t0) / ex.dur) : 1;
        const e = easeOut(k);
        ex.cur = { x: ex.from.x + (ex.to.x - ex.from.x) * e, y: ex.from.y + (ex.to.y - ex.from.y) * e };
        if (k < 1) moving = true;
        else if (ex.gone) eased.current.delete(id);
      }
      push(true);
      if (moving) animRaf.current = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(animRaf.current);
  }, [terms, shapeId]);

  useEffect(() => { push(); }, [paint, relief, reliefSize, labels, fails, paintAll, contourQ, marks, centre, spread]);

  useEffect(() => { if (resetCount) engineRef.current?.resetCamera(true); }, [resetCount]);

  // The key printed over the figure (relief, contours): the white dot's tip keeps clear of it. Its box
  // is read when it is laid out (a watcher), never per frame.
  useEffect(() => {
    const e = engineRef.current;
    const el = hostRef.current?.querySelector<HTMLElement>('.relief-legend');
    if (!e) return;
    if (!el || typeof ResizeObserver === 'undefined') { e.setKeepClear(null); return; }
    const ro = new ResizeObserver(() => e.setKeepClear({ x0: el.offsetLeft - 4, y0: el.offsetTop - 4, x1: el.offsetLeft + el.offsetWidth + 4, y1: el.offsetTop + el.offsetHeight + 4 }));
    ro.observe(el);
    return () => { ro.disconnect(); e.setKeepClear(null); };
  }, [noGL, relief, contourQ, paintAll]);

  // Drop flash: "+ pattern 3" where it landed, with a ring.
  useEffect(() => {
    if (!lastAdded) return;
    const host = hostRef.current;
    if (!host) return;
    const r = host.getBoundingClientRect();
    let x = r.width / 2, y = r.height / 2;
    if (lastAdded.at && lastAdded.at.x >= r.left && lastAdded.at.x <= r.right && lastAdded.at.y >= r.top && lastAdded.at.y <= r.bottom) {
      x = lastAdded.at.x - r.left; y = lastAdded.at.y - r.top;
    }
    const term = useStore.getState().terms.find((t) => t.id === lastAdded.id);
    const name = patternName(shape, { n: lastAdded.n, m: term?.m ?? 0 });
    // (a plain amount grew by the pair (delta, 0); one with a phase grew in length along its phase,
    // so its new amount is said instead)
    const text = lastAdded.delta > 0
      ? (term && !isPlainAmount(term.amount) ? `${name}: ${amountName(term.amount)}` : `+${fmtNum(lastAdded.delta)} × ${name}`)
      : `${name} is already at ${term ? amountName(term.amount) : 'its largest'}`;
    setFlash({ seq: lastAdded.seq, x, y, text });
    const id = window.setTimeout(() => setFlash((f) => (f && f.seq === lastAdded.seq ? null : f)), 1400);
    return () => window.clearTimeout(id);
  }, [lastAdded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hover: the engine picks once a frame and says what is under the pointer; the data tip follows.
  const onLeave = () => setHover(null);

  const st = useStore.getState();
  return (
    <section className="panel fig-panel" aria-label={`The ${shape.noun}`}>
      <header className="panel-head">
        <h2 className="panel-title" data-fig="">the {shape.noun}</h2>
        <div className="panel-tools">
          {/* how the picture is made (it was the PICTURE row of the maths box, SPEC 63.2) */}
          <PanelMaths id="picture" name={`Figure 1: the ${shape.noun}`}>{() => <PictureMaths />}</PanelMaths>
          <button type="button" className="tbtn" onClick={() => engineRef.current?.resetCamera(true)}>Reset view</button>
          <button type="button" className="tbtn" aria-pressed={labels} onClick={() => st.setLabels(!labels)}>Labels</button>
        </div>
      </header>
      <div
        className="stagebox fig"
        ref={(el) => { hostRef.current = el; setNodeRef(el); }}
        data-over={isOver ? 'true' : 'false'}
        onPointerLeave={onLeave}
        onPointerDown={() => setHover(null)}
        onKeyDown={onKey}
        tabIndex={0}
        role="group"
        aria-label={`The ${shape.noun} as a mesh surface, painted by the stored pairs. Arrow keys move ${DOT_NAME.white}${m.kind === 'between' ? `, Shift and arrow keys move ${DOT_NAME.hollow}` : ''}. Drag to turn it, wheel to zoom, double-click the background to reset the view, double-click the shape to put the pin there.`}
      >
        <div className="labels" ref={layerRef} />
        {!paintAll && (
          <div className="fig-title fig-title--over">
            {paint === 'multiplicity'
              ? `The ${shape.noun}, painted by multiplicity: how many ${fades(shape) ? 'patterns’ pairs point along (1, 0)' : 'patterns store (1, 0)'} at each place`
              : `The ${shape.noun}, painted by ${paint === 'x' || paint === 'y' ? paint : `the ${paint}`} of the stored pair`}
            {/* what the contour lines join (SPEC 53.7) */}
            {contourQ && `; lines: same ${contourQ}`}
          </div>
        )}
        {!noGL && !paintAll && (paint === 'multiplicity' ? <MarksBar ms={marks} shape={shape} /> : <ColourBar paint={paint} range={range} />)}
        {!noGL && paintAll && QUAD_PAINTS.map((q, i) => (
          <div key={q} className={`quad-cell quad-${i}`}>
            <div className="fig-title fig-title--over">painted by {q === 'x' || q === 'y' ? q : q}</div>
            <ColourBar paint={q} range={range} />
          </div>
        ))}
        {!noGL && (relief !== 'none' || contourQ) && (
          <ReliefLegend relief={relief} contours={contourQ} step={contourStepNow} />
        )}
        {/* bottom left: the multiplicity key (clear of the data tip, which rides near the top), then
            the one plain line when something cannot be drawn truthfully */}
        {!noGL && ((marks && !paintAll) || note) && (
          <div className="fig-foot">
            {marks && !paintAll ? <MarksLegend ms={marks} shape={shape} /> : null}
            {note && <div className="fig-note" role="status">{note}</div>}
          </div>
        )}
        {active && dragN !== undefined && (
          <div className="dropmsg">
            {isOver ? `Let go to add ${patternName(shape, { n: dragN, m: 0 })} to the ${shape.noun}` : `Drop it on the ${shape.noun} to add ${patternName(shape, { n: dragN, m: 0 })}`}
          </div>
        )}
        {flash && (
          <>
            <div key={'r' + flash.seq} className="ripple" style={{ left: flash.x, top: flash.y }} />
            <div key={'f' + flash.seq} className="datatip flash" style={{ left: flash.x, top: flash.y }}>{flash.text}</div>
          </>
        )}
        {hover && !active && <HoverTip {...hover} engine={engineRef.current} marks={paintAll ? null : marks} />}
        {noGL && (
          <div className="nogl">
            This picture needs WebGL, and this browser has it turned off or does not have it.
            The tray and the readout still work.
          </div>
        )}
      </div>
    </section>
  );
}

/** The tip at the pointer, read from the list the surface is drawn with, in the frame that draws it. */
function HoverTip({ u, v, x, y, w, h, engine, marks }: { u: number; v: number; x: number; y: number; w: number; h: number; engine: ShapeEngine | null; marks: MarkSet | null }) {
  const [, again] = useReducer((k: number) => k + 1, 0);
  useEffect(() => {
    if (!engine) return;
    // (React would draw it a frame later by itself)
    const f = () => flushSync(again);
    engine.onTerms = f;
    return () => { if (engine.onTerms === f) engine.onTerms = null; };
  }, [engine]);
  const terms = engine?.drawnTerms ?? [];
  const shape = SHAPES[useStore.getState().shapeId];
  const p = storedPair(shape, terms, u, v);
  const d = directionOf(p);
  const look = lookupRows(shape, marks, u, v);
  const left = x > w - 300 ? x - (look.length ? 300 : 220) : x + 16;
  const tall = 120 + look.length * 16;
  const top = y > h - tall - 20 ? Math.max(4, y - tall) : y + 16;
  return (
    <div className="datatip" style={{ left, top }}>
      <dl>
        <dt>{shape.u.plain}</dt><dd>{fmtCoord(u, shape.u.unit)}</dd>
        <dt>{shape.v.plain}</dt><dd>{fmtCoord(v, shape.v.unit)}</dd>
        <dt>pair</dt><dd>{fmtPair(p)}</dd>
        <dt>length</dt><dd>{fmtNum(lengthOf(p))}</dd>
        <dt>direction</dt><dd>{d === null ? 'none: (0, 0)' : fmtDeg(d)}</dd>
        {look.map(([k, val], i) => <div key={i} style={{ display: 'contents' }}><dt>{k}</dt><dd>{val}</dd></div>)}
      </dl>
    </div>
  );
}
