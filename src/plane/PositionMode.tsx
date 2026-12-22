/* The arrows at the white dot (SPEC.md section 36): the right figure of the row of two under the
   workbench. Each term of the list is one arrow (its length the term's amount there, pointing at
   n × the angle), laid tip to tail; where the last one ends is the stored pair. Beside the sheet, one
   table: each arrow's length, where it points (the multiplication written out), its x and y, and
   the row "added tip to tail", which is the stored pair. One control: "Go once round", which walks
   the white dot (or the Measure marker) once round, so the arrows turn at their own rates and the
   tip runs along the faint path. The stored pair can also be dragged along that path.

   On the sheet only: the arrows, each named; the stored pair, named with its numbers; the faint path
   of the tip, named (and what has been traced so far while it goes round). One height whatever is in
   the list (section 28): the table always has the room of eight arrows, a "more" row and the sum. */

import { lineForRun } from '../core/profile';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  SHAPES, storedPair, termPair, lengthOf, directionOf, fmtNum, fmtDeg, fmtCoord, fmtPair,
  pathBetweenOn, wrapPosition, loopRound, smallCircle, roundFlips, loopTurns, type Pair, type UV,
} from '../core';
import { useStore, useFigureText, useBeatDraw, useSpreadKey } from '../store';
import { DOT_NAME } from '../inspect/dots';
import { cyclesAlong, lineAlong, POSITIONS_CEILING } from '../core/analyse';
import { POSITIONS_PER_CYCLE } from '../core/limits';
import { GraphPaper, type GPArrow, type GPPath, type GPPoint, type GPLive } from '../ui/GraphPaper';
import { alongFirst, arrowRow, chainReach, fitExtent, fixFor, patternTable, tipToTail } from './maths';

const WALK_MS = 7000;
const STEPS_REDUCED = 12;
/** Rows of arrows the table has room for; past that, the largest eight and "+ n more". */
export const TABLE_ROWS = 8;

function reducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** The trip "Go once round" walks, and the path the stored pair traces on it. Shared with the maths. */
export function tripName(shape: (typeof SHAPES)[keyof typeof SHAPES], on: boolean, measureMode: string, loop: string): string {
  const U = shape.u, V = shape.v;
  // fmtDeg writes 360° as 0°; here the end of a range must read 360°.
  const rangeOf = (c: typeof U) => `${fmtNum(c.min)}${c.unit} to ${fmtNum(c.max)}${c.unit}`;
  return !on ? `${U.plain}, ${rangeOf(U)}`
    : measureMode === 'between' ? 'from the white dot to the hollow dot'
    : loop === 'circle' ? 'round the small circle'
    : loop === 'u' ? (loopTurns(shape, 'u') === 2 ? `${U.plain}, 0° to 720°` : `${U.plain}, ${rangeOf(U)}`) : `${V.plain}, ${rangeOf(V)}`;
}

/** `table`: the table of arrows beside the sheet (not in the right column: the maths box has it). */
export function PositionMode({ table = true }: { table?: boolean } = {}) {
  const shapeId = useStore((s) => s.shapeId);
  // (while a Run is on, the figure is drawn 10 times a second with the text's list, and between those
  // its arrows, the stored pair and the tip's path are moved in place on the figures' beat: SPEC 54.1)
  const terms = useFigureText('arrows');
  const textTerms = terms;
  const running = useStore((s) => s.run !== null);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const measureMode = useStore((s) => s.measure);
  const loop = useStore((s) => s.loop);
  const loopSize = useStore((s) => s.loopSize);
  const loopT = useStore((s) => s.loopT);
  const liveUV = useStore((s) => s.live);
  const storeWalking = useStore((s) => s.walking);
  const shape = SHAPES[shapeId];
  const U = shape.u;
  const on = measureMode !== 'off';
  const here: UV = on ? liveUV : probe;
  // (on a spread every pair on the trip depends on where the pin is, SPEC 58)
  const sk = useSpreadKey();
  /* Points on the trip's path (the path has N + 1 points, from fraction 0 to 1): at least 360, and 3 × 12
     for each time the fastest pattern goes round on the trip, so a fast pattern's path is its own. */
  const N = useMemo(() => {
    const cu = cyclesAlong(shape, terms, 'u'), cv = cyclesAlong(shape, terms, 'v');
    const cyc = !on ? cu : (measureMode === 'loop' && loop === 'u') ? cu * loopTurns(shape, 'u') : measureMode === 'loop' && loop === 'v' ? cv : Math.max(cu, cv);
    // three times the rule: on graph paper a long fast loop would otherwise show its corners
    return Math.min(POSITIONS_CEILING - 1, Math.max(360, Math.ceil(3 * POSITIONS_PER_CYCLE * cyc)));
  }, [shape, terms, on, measureMode, loop, sk]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- the trip: positions along it, and the pairs stored there ---------- */
  // (once along the first coordinate the trip depends only on the second: a drag that keeps it redoes
  // nothing below, SPEC 52.5)
  const tripKey = on ? `${probe.u},${probe.v},${sk}` : sk !== 's' ? `${sk}|${probe.v}` : probe.v;
  const uvPath = useMemo<UV[]>(() => {
    if (!on) return alongFirst(shape, N).map((u) => ({ u, v: probe.v }));
    // The same path the Measure panel walks: the short way round any coordinate that wraps.
    if (measureMode === 'between') return pathBetweenOn(shape, probe, probe2, N);
    if (loop === 'circle') return smallCircle(shape, probe, loopSize, N);
    return loopRound(shape, probe, loop, N);
  }, [on, shape, tripKey, probe2, measureMode, loop, loopSize, N]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once round the Möbius strip you arrive on the other side of the middle line, so the line at your
  // position once round does not close (SPEC 26.3). Measure's loop round the strip goes twice round
  // (loopRound), which does close.
  const flipsRound = roundFlips(shape) && !on;
  const closed = (on ? measureMode === 'loop' : U.wraps) && !flipsRound;
  // Pairs read on the shape's own side of a seam (a path between may run past 360°).
  const pairPath = useMemo(() => {
    // once along the first coordinate: the fast line sums, shared with the figures along that line
    if (!on) { const L = lineAlong(shape, terms, 'u', probe.v, N + 1); return Array.from(L.x, (x, i) => ({ x, y: L.y[i]! })); }
    return uvPath.map((q) => { const w = wrapPosition(shape, q); return storedPair(shape, terms, w.u, w.v); });
  }, [uvPath, shape, terms]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveTerms = useMemo(() => terms.filter((t) => lengthOf(t.amount) > 1e-12), [terms]);

  // The sheet holds the path and every end of the chain anywhere on the trip, so it never changes
  // size while the arrows turn.
  // On the disc every arrow is short away from the rim (pattern n has length rⁿ): the sheet then
  // shrinks to fit them (fitExtent), or the figure would show nothing (the owner, 2026-11-29).
  // Each pattern's pair at every fourth place on the trip, before its amount: kept while only amounts
  // change (every step of a Run), so the sheet's size below is multiplications, not cos and sin
  // (SPEC 52.5).
  const patKey = liveTerms.map((t) => `${t.n},${t.m}`).join(' ');
  const patterns = useMemo(() => patternTable(shape, uvPath, liveTerms, 4), [uvPath, shape, patKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const extent = useMemo(() => {
    let m = 0;
    for (const q of pairPath) m = Math.max(m, lengthOf(q));
    // every end of the tip-to-tail chain anywhere on the trip (every fourth place)
    return fitExtent(Math.max(m, chainReach(patterns, liveTerms)));
  }, [pairPath, patterns, liveTerms]);

  // Where we are along the trip, as an index into the path.
  const span = U.max - U.min;
  const curIdx = on ? Math.round(loopT * N) : Math.round(((probe.u - U.min) / span) * N);
  const idxRef = useRef(curIdx);
  idxRef.current = curIdx;

  const goTo = (i: number) => {
    const j = closed ? ((i % N) + N) % N : Math.max(0, Math.min(N, i));
    idxRef.current = j;
    stop(); // taking hold of the stored pair ends a walk
    const st = useStore.getState();
    if (on) st.setLoopT(j / N);
    else st.setProbe({ u: uvPath[j]!.u, v: st.probe.v });
  };

  /* ---------- go once round ---------- */
  const [walk, setWalk] = useState<{ startT: number; f: number } | null>(null);
  /* The walk remembers what it last wrote. Anything else that changes the position (a click or drag
     on the shape or in any figure, the arrow keys, dragging the stored pair here), Start over, or a
     change of shape or Measure ends the walk at once, and the walk never writes again after that. */
  // (`picks` is the store's count of the reader's own picks; `writing` is on while the walk itself
  // moves the white dot, whose stored position may be a new object, on the Möbius strip wrapped)
  const timer = useRef<{ raf: number; iv: number; measOn: boolean; probe: unknown; t: number; reset: number; picks: number; writing: boolean } | null>(null);
  const stop = () => {
    if (timer.current) {
      cancelAnimationFrame(timer.current.raf);
      clearInterval(timer.current.iv);
      timer.current = null;
      if (useStore.getState().walking) useStore.getState().setWalking(false);
    }
    setWalk(null);
  };
  useEffect(() => stop, []);
  useEffect(() => { stop(); }, [shapeId, measureMode]);
  useEffect(() => useStore.subscribe((s) => {
    const w = timer.current;
    if (!w) return;
    if (w.writing) return;
    if (s.resetCount !== w.reset || s.picks !== w.picks || (w.measOn ? s.loopT !== w.t : s.probe !== w.probe)) stop();
  }), []);

  const go = () => {
    if (timer.current) { stop(); return; }
    const st = useStore.getState();
    const sh = SHAPES[st.shapeId];
    const measOn = st.measure !== 'off';
    // round the Möbius strip once round is an open trip (from 0° to 360°, ending across the middle line);
    // Measure's loop there goes twice round and closes
    const loopy = (measOn ? st.measure === 'loop' : sh.u.wraps) && !(roundFlips(sh) && !measOn);
    const sp = sh.u.max - sh.u.min;
    const t0 = measOn ? st.loopT : (st.probe.u - sh.u.min) / sp;
    const startT = loopy ? t0 : 0;
    const tAt = (f: number) => (loopy ? (((startT + f) % 1) + 1) % 1 : f);
    const set = (t: number) => {
      const w = timer.current;
      if (!w) return;
      const s = useStore.getState();
      w.writing = true;
      try {
        if (measOn) {
          w.t = Math.max(0, Math.min(1, t)); // what setLoopT will store
          s.setLoopT(t);
        } else {
          s.setProbe({ u: sh.u.min + sp * t, v: s.probe.v }, 'animation');
          // (what the store kept: on the Möbius strip a position past 360° is wrapped)
          w.probe = useStore.getState().probe;
        }
      } finally { w.writing = false; }
    };
    const apply = (f: number) => {
      if (!timer.current) return; // ended by the reader: write nothing
      // A loop ends where it started; a trip along an open path ends at its far end.
      if (f >= 1) { set(loopy ? t0 : 1); stop(); return; }
      set(tAt(f));
      setWalk({ startT, f });
    };
    timer.current = { raf: 0, iv: 0, measOn, probe: st.probe, t: st.loopT, reset: st.resetCount, picks: st.picks, writing: false };
    if (measOn) st.setWalking(true);
    // (each step may end the walk at once, timer.current then null: nothing is scheduled after that)
    if (reducedMotion()) {
      // No smooth motion: jump in 12 even steps, a little over half a second apart.
      let k = 0;
      apply(0);
      if (timer.current) timer.current.iv = window.setInterval(() => { k += 1; apply(k / STEPS_REDUCED); }, 650);
    } else {
      const tStart = performance.now();
      const frame = (now: number) => {
        if (!timer.current) return;
        const f = Math.min(1, (now - tStart) / WALK_MS);
        apply(f);
        if (f < 1 && timer.current) timer.current.raf = requestAnimationFrame(frame);
      };
      apply(0);
      if (timer.current) timer.current.raf = requestAnimationFrame(frame);
    }
  };

  // What has been traced so far: this figure's own walk, or the marker walking from the Measure panel.
  // One cached path, laid out once from the walk's start (twice round for a loop, so any stretch
  // is one slice), revealed up to the marker: no pairs are worked out again on a tick.
  const run = useMemo(() => {
    const a = walk ? Math.round(walk.startT * N) : 0;
    if (!closed) return { a, list: pairPath };
    const list: Pair[] = new Array(2 * N + 1);
    for (let i = 0; i <= 2 * N; i++) list[i] = pairPath[(a + i) % N]!;
    return { a, list };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairPath, closed, walk ? walk.startT : -1]);
  const tracedN = walk ? Math.round(walk.f * N) : on && storeWalking ? Math.round(loopT * N) : -1;
  const traced = useMemo<Pair[] | null>(() => {
    if (tracedN < 1) return null;
    return closed ? run.list.slice(0, tracedN + 1) : run.list.slice(run.a, Math.min(N, run.a + tracedN) + 1);
  }, [run, tracedN, closed]);

  /* ---------- the arrows here ---------- */
  const p = storedPair(shape, terms, here.u, here.v);
  // the readings (the table, the arrows' names, the stored pair's numbers) come from the list as the
  // text has it: during a run they follow 10 times a second, the arrows on the beat (SPEC 54); a run
  // keeps the same terms in the same order
  const same = textTerms === terms;
  const tLive = useMemo(() => (same ? liveTerms : textTerms.filter((t) => lengthOf(t.amount) > 1e-12)), [same, liveTerms, textTerms]);
  const tRows = useMemo(() => tLive.map((t) => arrowRow(shape, t, here.u, here.v)), [tLive, shape, here.u, here.v, sk]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = same || tLive.length === liveTerms.length ? tRows : liveTerms.map((t) => arrowRow(shape, t, here.u, here.v));
  const ends = tipToTail(same ? tRows.map((r) => r.pair) : liveTerms.map((t) => termPair(shape, t, here.u, here.v)));
  const tp = same ? p : storedPair(shape, textTerms, here.u, here.v);
  const len = lengthOf(tp);
  let spread = 0;
  for (const q of pairPath) spread = Math.max(spread, Math.hypot(q.x - pairPath[0]!.x, q.y - pairPath[0]!.y));
  const constant = liveTerms.length === 0 || spread < 1e-6 * Math.max(1, lengthOf(p));

  /* ---------- a run's beat: the arrows, the stored pair and the tip's path moved in place ---------- */
  const liveDraw = useRef<((f: GPLive | null | 'forget') => void) | null>(null);
  const now = useRef({ shape, here, N, on, v: probe.v, uvPath, constant, closed });
  now.current = { shape, here, N, on, v: probe.v, uvPath, constant, closed };
  useBeatDraw('arrows', (list) => {
    const a = now.current, sh = a.shape;
    const lt = list.filter((t) => lengthOf(t.amount) > 1e-12);
    const ends = tipToTail(lt.map((t) => termPair(sh, t, a.here.u, a.here.v)));
    // On Shift a closed trip once round traces the same curve at every angle (every pattern n moved by
    // n × the same angle is the same line started further on): its drawing stays as it is.
    const same = !a.on && a.closed && useStore.getState().run === 'shift';
    const path = a.constant || same ? null : !a.on
      ? (() => { const L = lineForRun(sh, list, 'u', a.v, a.N + 1); return Array.from(L.x, (x, i) => ({ x, y: L.y[i]! })); })()
      : a.uvPath.map((q) => { const w = wrapPosition(sh, q); return storedPair(sh, list, w.u, w.v); });
    liveDraw.current?.({
      arrows: ends.map((e, i) => ({ id: 'term' + i, from: i === 0 ? { x: 0, y: 0 } : ends[i - 1]!, to: e })),
      points: [{ id: 'tip', at: storedPair(sh, list, a.here.u, a.here.v) }],
      paths: path ? [{ id: 'path', points: path }] : [],
    });
  });
  // the white dot moved: this render draws its arrows, newer than the last beat's places, which are
  // then not put back (SPEC 54.1)
  const drawnAt = useRef(here);
  if (drawnAt.current !== here) { drawnAt.current = here; liveDraw.current?.('forget'); }
  // when the run stops the figure is drawn afresh from the list as it is
  useEffect(() => { if (!running) liveDraw.current?.(null); }, [running]);
  // The table lists the eight largest amounts, in the list's order; the sheet draws every arrow and
  // names those eight (the rest share one name, which the sheet puts in its key).
  const named = useMemo(() => {
    if (liveTerms.length <= TABLE_ROWS) return new Set(liveTerms.map((t) => t.id));
    return new Set([...liveTerms].sort((a, b) => lengthOf(b.amount) - lengthOf(a.amount)).slice(0, TABLE_ROWS).map((t) => t.id));
  }, [liveTerms]);
  const more = liveTerms.length - named.size;

  /* ---------- dragging the stored pair, held to the path ---------- */
  const onDrag = (id: string, to: Pair) => {
    if (id !== 'tip' || constant) return;
    let best = Infinity;
    const d = pairPath.map((q) => Math.hypot(q.x - to.x, q.y - to.y));
    for (const v of d) if (v < best) best = v;
    // Of the places nearly as close as the closest, take the one nearest along the trip to where the
    // dot already is, so it does not jump where the path crosses itself.
    const slack = best + extent * 0.04;
    const cur = idxRef.current;
    let pick = cur, pickGap = Infinity;
    for (let i = 0; i < d.length; i++) {
      if (d[i]! > slack) continue;
      let gap = Math.abs(i - cur);
      if (closed) gap = Math.min(gap, N - gap);
      if (gap < pickGap || (gap === pickGap && d[i]! < d[pick]!)) { pickGap = gap; pick = i; }
    }
    if (pick !== cur) goTo(pick);
  };
  // The arrow keys step the focused dot along the path (they would move it across the sheet otherwise).
  const onKeyCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as Element;
    if (!t.classList?.contains('gp-handle')) return;
    const k = e.key;
    const dirn = k === 'ArrowRight' || k === 'ArrowUp' ? 1 : k === 'ArrowLeft' || k === 'ArrowDown' ? -1 : 0;
    if (!dirn) return;
    e.preventDefault();
    e.stopPropagation();
    // one press is about 1° of the trip (10° with Shift), however many points the path has
    goTo(idxRef.current + dirn * (e.shiftKey ? 10 : 1) * Math.max(1, Math.round(N / 360)));
  };

  /* ---------- marks ---------- */
  const arrows: GPArrow[] = rows.map((r, i) => ({
    id: 'term' + i, from: i === 0 ? { x: 0, y: 0 } : ends[i - 1]!, to: ends[i]!, colour: 'dim', width: 1.5,
    label: named.has(liveTerms[i]!.id) ? `${i + 1}: ${r.term}` : `${more} more arrows`,
  }));
  const trip = tripName(shape, on, measureMode, loop);
  const paths: GPPath[] = [];
  if (!constant) paths.push({ id: 'path', points: pairPath, colour: 'ink', faint: true, closed: false, label: `path of the tip, ${trip}` });
  if (traced) paths.push({ id: 'traced', points: traced, colour: 'ink', width: 1.5, label: 'traced so far' });
  // on a small sheet the pair is written with the sheet's decimals ("(0.009, 0.018)", not "(0.01, 0.02)")
  const pairText = extent >= 0.5 ? fmtPair(tp) : `(${fixFor(tp.x, extent)}, ${fixFor(tp.y, extent)})`;
  const points: GPPoint[] = [{ id: 'tip', at: p, colour: 'ink', shape: 'dot', draggable: !constant, label: `stored pair ${pairText}` }];

  const which = on ? DOT_NAME.travelling : DOT_NAME.white;
  const dir = directionOf(tp);
  const goWord = walk ? 'Stop' : closed || flipsRound ? 'Go once round' : 'Go once along';
  // the table: eight rows of room, a "more" row and the sum, filled or not
  const shown = tRows.map((r, i) => ({ r, i })).filter(({ i }) => named.has(liveTerms[i]!.id));

  return (
    <div className={'plane-fig' + (table ? '' : ' plane-fig-dock')}>
      <div className="plane-sheet" onKeyDownCapture={onKeyCapture}>
        <GraphPaper
          extent={extent}
          arrows={arrows}
          points={points}
          paths={paths}
          onDrag={onDrag}
          grab={constant ? undefined : 'tip'}
          liveRef={liveDraw}
          ariaLabel={`Graph paper: each term's arrow at ${which}, laid tip to tail, ending at the stored pair ${fmtPair(tp)}; the faint path is where the tip goes, ${trip}.`}
        />
      </div>
      <div className="plane-side">
        <div className="plane-go-row">
          <button type="button" className="tbtn plane-go" aria-pressed={!!walk} onClick={go} disabled={constant && !walk}>{goWord}</button>
          <span className="plane-status">{U.plain} {fmtCoord(here.u, U.unit)}</span>
        </div>
        {table ? (
        <table className="tbl plane-table" aria-label="Each arrow, and the arrows added tip to tail">
          <thead>
            <tr><th>arrow</th><th>length</th><th>points at</th><th className="c-x">x</th><th className="c-y">y</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: TABLE_ROWS }, (_, k) => {
              const s = shown[k];
              if (!s) return <tr key={'e' + k} aria-hidden="true"><td colSpan={5}>&nbsp;</td></tr>;
              const { r, i } = s;
              return (
                <tr key={liveTerms[i]!.id}>
                  <td className="plane-term" title={`${i + 1}: ${r.term}`}>{i + 1}: {r.term}</td>
                  <td className="num">{fixFor(r.length, extent)}</td>
                  <td className="num plane-at" title={r.pointsAt}>{r.pointsAt}</td>
                  <td className="num c-x">{fixFor(r.pair.x, extent)}</td>
                  <td className="num c-y">{fixFor(r.pair.y, extent)}</td>
                </tr>
              );
            })}
            <tr className="plane-more" aria-hidden={more ? undefined : true}>
              <td colSpan={5}>{more ? `+ ${more} more arrows, smaller, added in too` : ' '}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th>added tip to tail</th>
              <td className="num">{fixFor(len, extent)}</td>
              <td className="num">{dir === null ? 'none: (0, 0)' : fmtDeg(dir)}</td>
              <td className="num c-x">{fixFor(tp.x, extent)}</td>
              <td className="num c-y">{fixFor(tp.y, extent)}</td>
            </tr>
          </tfoot>
        </table>
        ) : null}
      </div>
    </div>
  );
}
