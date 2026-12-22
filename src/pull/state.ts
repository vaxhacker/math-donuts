/* The "Pull a number out" panel's own small store: the number to pull out, what is averaged, the
   shelf of what has been taken out, and "Go once round". Kept outside the panel's body, so it
   survives the body being folded or scrolled out of sight. */

import { create } from 'zustand';
import { useEffect, useState } from 'react';
import { SHAPES, newTermId, checkTerms, type Pair, type ShapeInfo, type Term } from '../core';
import type { Axis } from '../core/analyse';
import { lineRows, positionsFor, putBack, takeOut, type LineRows, type Pulled } from '../core/pull';
import { listNow, useStore } from '../store';

export interface ShelfItem { n: number; m: number; amount: Pair }

/** Which figure the panel shows under the three numbered lines: the sheet of graph paper, or the three
 *  steps as plots along the whole line. One slot, one height (SPEC.md section 35). */
export type PullFigure = 'sheet' | 'steps';
const FIGURE_KEY = 'donut-sim.pull.figure';
function loadFigure(): PullFigure {
  try { return localStorage.getItem(FIGURE_KEY) === 'steps' ? 'steps' : 'sheet'; } catch { return 'sheet'; }
}

export interface PullState {
  /** The number to pull out. */
  k: number;
  /** Average over every position on the line, or N evenly spaced positions. */
  mode: 'every' | 'n';
  N: number;
  /** What has been taken out so far, in the order it was taken. */
  shelf: ShelfItem[];
  /** Where "Go once round" has got to (a coordinate value), or null when it is not walking. */
  walkT: number | null;
  /** Where the pointer is over the three plots (a coordinate value), or null. */
  hoverT: number | null;
  /** The figure under the three numbered lines (remembered in this browser). */
  figure: PullFigure;
  setK(k: number): void;
  setMode(m: 'every' | 'n'): void;
  setN(n: number): void;
  setHoverT(t: number | null): void;
  setFigure(f: PullFigure): void;
}

export const usePull = create<PullState>()((set) => ({
  k: 3,
  mode: 'every',
  N: 4,
  shelf: [],
  walkT: null,
  hoverT: null,
  figure: loadFigure(),
  setK: (k) => set({ k }),
  setMode: (mode) => set({ mode }),
  setN: (N) => set({ N: Math.max(1, Math.min(16, Math.round(N))) }),
  setHoverT: (hoverT) => set({ hoverT }),
  setFigure: (figure) => { try { localStorage.setItem(FIGURE_KEY, figure); } catch { /* conveniences only */ } set({ figure }); },
}));

/** Each term's pairs along the line for "every position" (core lineRows), worked out once per change
 *  of the shape, the list, the line or k, and shared by the panel's body and its maths in the box. */
let rowsCache: { key: unknown[]; rows: LineRows } | null = null;
export function everyRows(shape: ShapeInfo, terms: Term[], axis: Axis, k: number): LineRows {
  const key = [shape, terms, axis, k];
  if (!rowsCache || rowsCache.key.some((v, i) => v !== key[i])) rowsCache = { key, rows: lineRows(shape, terms, axis, k, positionsFor(terms, k, axis)) };
  return rowsCache.rows;
}

/** Take pattern k out of the shape: the terms whose number on this line is k leave the workbench's
 *  list and go on the shelf. */
export function takeOutNow(k: number): void {
  const st = useStore.getState();
  const axis = st.lineAxis;
  const { left, taken } = takeOut(listNow(), k, axis);
  if (!taken.length) return;
  usePull.setState((p) => ({ shelf: [...p.shelf, ...taken.map((t) => ({ n: t.n, m: t.m, amount: { ...t.amount } }))] }));
  st.setTerms(left);
}

/** What putting the shelf back would give, checked as an operation is (core/limits.ts checkTerms). */
export function shelfBack(): { ok: true; terms: Term[] } | { ok: false; why: string } | null {
  const shelf = usePull.getState().shelf;
  if (!shelf.length) return null;
  return checkTerms(putBack(listNow(), shelf, newTermId));
}

/** Put everything on the shelf back into the shape; refused (the shelf kept as it is) where an amount
 *  would pass the limit. Returns why it was refused, else null. */
export function putAllBack(): string | null {
  const back = shelfBack();
  if (!back) return null;
  if (!back.ok) return back.why;
  useStore.getState().setTerms(back.terms);
  usePull.setState({ shelf: [] });
  return null;
}

// Start over empties the shelf too (it puts the opening mix back).
useStore.subscribe((s, prev) => {
  if (s.resetCount !== prev.resetCount) usePull.setState({ shelf: [] });
});

/* ---------- Go once round ---------- */

const WALK_MS = 5000;
const STEPS_REDUCED = 12;
let walker: { raf: number; iv: number; picks: number; reset: number; shapeId: string; axis: 'u' | 'v'; own: boolean } | null = null;


export function stopWalk(): void {
  if (!walker) return;
  cancelAnimationFrame(walker.raf);
  clearInterval(walker.iv);
  walker = null;
  usePull.setState({ walkT: null });
}

// The reader taking over (a pick anywhere), Start over, a change of shape or line, or anything else that
// moves the white dot (a scene, a guide's step) ends the walk.
useStore.subscribe((s, prev) => {
  const w = walker;
  if (w && (s.picks !== w.picks || s.resetCount !== w.reset || s.shapeId !== w.shapeId || s.lineAxis !== w.axis || (!w.own && s.probe !== prev.probe))) stopWalk();
});

/** Walk your position once along the line, from its start to its end, so the average so far is seen
 *  settling. Pressed again while walking, it stops. */
export function goOnceRound(): void {
  if (walker) { stopWalk(); return; }
  const st = useStore.getState();
  const shape = SHAPES[st.shapeId];
  const axis = st.lineAxis;
  const c = axis === 'u' ? shape.u : shape.v;
  const at = (f: number) => {
    if (!walker) return;
    const t = c.min + (c.max - c.min) * Math.min(1, f);
    const s = useStore.getState();
    walker.own = true;
    s.setProbe(axis === 'u' ? { u: t, v: s.probe.v } : { u: s.probe.u, v: t }, 'animation');
    if (walker) walker.own = false;
    usePull.setState({ walkT: t });
    if (f >= 1) stopWalk();
  };
  walker = { raf: 0, iv: 0, picks: st.picks, reset: st.resetCount, shapeId: st.shapeId, axis, own: false };
  const calm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm) {
    let i = 0;
    at(0);
    walker.iv = window.setInterval(() => { i += 1; at(i / STEPS_REDUCED); }, 650);
  } else {
    const t0 = performance.now();
    const frame = (now: number) => {
      if (!walker) return;
      at((now - t0) / WALK_MS);
      if (walker) walker.raf = requestAnimationFrame(frame);
    };
    at(0);
    walker.raf = requestAnimationFrame(frame);
  }
}

/** Your position along the line (or where "Go once round" has got to): for the parts that follow it. */
export function usePosition(axis: 'u' | 'v'): number {
  const liveT = useStore((s) => (axis === 'u' ? s.live.u : s.live.v));
  const walkT = usePull((s) => s.walkT);
  return walkT ?? liveT;
}

/** Text changes at most this often while your position moves (the marks on the sheet and the plots
 *  follow every frame). */
export const TEXT_MS = 50;

/**
 * Your position, for the lines of text that follow it (the three numbered lines, the sheet's title,
 * the function's values): updated at most 20 times a second while it moves, and exactly once more
 * when it stops, so the last numbers shown are always those of where it stopped. Laying out changed
 * text is most of what a moving position costs this panel (SPEC.md section 18).
 */
export function useCalmPosition(axis: 'u' | 'v'): number {
  const get = () => {
    const w = usePull.getState().walkT;
    if (w !== null) return w;
    const l = useStore.getState().live;
    return axis === 'u' ? l.u : l.v;
  };
  const [t, setT] = useState(get);
  useEffect(() => {
    let cur = get(), last = performance.now(), timer = 0;
    setT(cur);
    const commit = () => { timer = 0; last = performance.now(); setT(cur); };
    const on = () => {
      const v = get();
      if (v === cur) return;
      cur = v;
      if (timer) return;
      const wait = last + TEXT_MS - performance.now();
      if (wait <= 0) commit(); else timer = window.setTimeout(commit, wait);
    };
    const off1 = useStore.subscribe(on), off2 = usePull.subscribe(on);
    return () => { off1(); off2(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axis]);
  return t;
}

/** The average so far at position t of the line, from a pull over evenly spaced positions: the
 *  average of the turned-back pairs from the start up to t (a step from one position to the next). */
export function soFarAt(p: Pulled, t: number, min: number, max: number): Pair {
  const n = p.ts.length;
  if (!n) return { x: 0, y: 0 };
  if (t >= max - 1e-9) return p.average;
  const i = Math.max(0, Math.min(n - 1, Math.floor(((t - min) / (max - min)) * n + 1e-9)));
  return p.soFar[i]!;
}
