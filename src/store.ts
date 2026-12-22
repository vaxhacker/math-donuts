/* The one store. Every panel reads and writes only through it. */

import { create } from 'zustand';
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  SHAPES, presetById, presetTerms, newTermId, OPENING_PRESET, OPS, withNewIds, measurePoint, roundFlips, wrapPosition,
  runList, RUN_DEG_PER_S, type RunKind, setSpreadNow, fmtNum,
  type Pair, type ShapeId, type Term, type OpId, type Spread,
} from './core';
import { setNumber as setChartNumber } from './core/primes';
import { OP_WORDS } from './core/ops';
import { stripesShiftName } from './core/spreads';
import { amountPlusOne } from './core/row';
import { lengthOf } from './core/pair';
import { checkTerms, hundredth } from './core/limits';

/** How the 3D figure paints the shape: by the stored pair (four ways), or by multiplicity: how many
 *  patterns store (1, 0) at each place (SPEC section 27). */
export type Paint = 'direction' | 'x' | 'y' | 'length' | 'multiplicity';
export type Relief = 'none' | 'x' | 'y' | 'length' | 'direction';
export type ReliefSize = 0 | 1 | 2 | 3;

export interface State {
  shapeId: ShapeId;
  terms: Term[];
  paint: Paint;
  relief: Relief;
  reliefSize: ReliefSize;
  probe: { u: number; v: number };
  /** How each number is spread over the shape (SPEC 58, 60): stripes (the shape's own patterns), or
   *  one angle g at each place worked out from the pin (rings, cross). Opens on Stripes; not
   *  remembered between visits. */
  spread: Spread;
  /** The pin: the centre of every spread but Stripes. Starts at the shape's start place, as the white
   *  dot does; moved only by setPin (a double-click on the shape), a change of shape, a scene, a
   *  guide's step or Start over. The white dot only reads the pattern. Not remembered between visits. */
  pin: { u: number; v: number };
  labels: boolean;
  /** "Four at once": the figure shows the shape painted all four ways in a 2 × 2 grid. */
  paintAll: boolean;
  /** Level lines on the shape (SPEC section 9). */
  contours: boolean;
  /** Which coordinate "the line through your position" runs along: the views, the sound and the
   *  wiring section all follow this one line (SPEC sections 12 to 14). Remembered in this browser. */
  lineAxis: 'u' | 'v';
  /** Counts the reader's own picks (setProbe by the reader), so any animation can stop on one. */
  picks: number;
  /** The protractor beside the 3D view. */
  measure: Measure;
  /** The second, hollow position for "Between two positions". */
  probe2: { u: number; v: number };
  /** Which loop "Round a loop" walks: round the first coordinate, round the second, or a small circle. */
  loop: LoopKind;
  /** Radius of the small circle, as a distance on the surface (0.1 … 0.6). */
  loopSize: number;
  /** How far the walking marker is round the loop, or along the path between the two positions:
   *  0 … 1. 0 when Measure is off. The 3D view writes it every frame while the marker walks. */
  loopT: number;
  /** True while the marker moves by itself (round and round a loop, back and forth along a path).
   *  setLoopT from outside sets it false: the reader has taken hold of the marker. */
  walking: boolean;
  /** Where the reader is now: the white dot when Measure is off, else the marker at loopT. */
  live: { u: number; v: number };
  /** Bumped by Start over so views can reset their camera. Not shape data. */
  resetCount: number;
  /** The last term added by a drop or a chip press, for the drop flash. Not shape data. */
  lastAdded: { id: string; n: number; seq: number; at: { x: number; y: number } | null; delta: number } | null;

  addTerm(n: number, at?: { x: number; y: number } | null): void;
  setAmount(id: string, amount: Pair): void;
  /** Replace everything in the shape at once (used by operations on the whole shape). */
  setTerms(terms: Term[]): void;
  /** Apply one of the operations in core/ops.ts to everything in the shape. Returns why it was
   *  refused (an amount would pass AMOUNT_LIMIT; nothing changes then), else null. */
  applyOp(id: OpId): string | null;
  /** The list as it was before the last change to it that can be taken back, while nothing else has
   *  changed it since: an operation, All out, a Run, a number chart rule, or a change made by hand (a
   *  number added or taken out, a row's amount or start). `from` says which: the chart shows its own
   *  Undo only for its rules; a change by hand keeps the rows' ids when it is taken back. */
  undo: { label: string; terms: Term[]; from?: 'op' | 'chart' | 'hand' } | null;
  /** The number chart (SPEC 23.1): put whole number n in at amount 1 (on) or take it out (off). */
  setNumber(n: number, on: boolean): void;
  /** A number chart rule: replace the list with `terms`, undoable with this label. Does nothing
   *  when the list would not change. */
  applyRule(label: string, terms: Term[]): void;
  /** Put the list back as it was before the last operation. */
  undoOp(): void;
  /** Run (SPEC 41): Shift or Smear done steadily, the list stepped RUN_HZ times a second; null when
   *  nothing runs. Any other change to the list stops it, and so does hiding the page. */
  run: RunKind | null;
  /** Press Run beside Shift or Smear: starts that run, or stops it when it is the one running. */
  toggleRun(kind: RunKind): void;
  stopRun(): void;
  setM(id: string, m: number): void;
  removeTerm(id: string): void;
  clear(): void;
  loadPreset(id: string): void;
  setShape(id: ShapeId): void;
  setPaint(p: Paint): void;
  setRelief(r: Relief): void;
  setReliefSize(s: ReliefSize): void;
  /** Stripes or Rings (SPEC 58). Rings does not offer the Multiplicity paint: it becomes Direction. */
  setSpread(s: Spread): void;
  /** Pick a position. By the reader (the default) this stops any walk and counts in `picks`;
   *  an animation that moves the dot passes by = 'animation'. */
  setProbe(p: { u: number; v: number }, by?: 'reader' | 'animation'): void;
  /** Put the pin (the centre of a spread) at a place. */
  setPin(p: { u: number; v: number }): void;
  setLabels(on: boolean): void;
  setPaintAll(on: boolean): void;
  setContours(on: boolean): void;
  setLineAxis(a: 'u' | 'v'): void;
  setMeasure(m: Measure): void;
  setProbe2(p: { u: number; v: number }): void;
  setLoop(l: LoopKind): void;
  setLoopSize(s: number): void;
  /** Put the marker at t (0 … 1) and stop it there (walking becomes false). */
  setLoopT(t: number): void;
  /** Run (true) or stop (false) the marker. */
  setWalking(on: boolean): void;
  /** Set every field given in one update (others keep their value). A shapeId without a probe uses
   *  that shape's start position. Stops any walk. */
  applyScene(scene: Partial<Pick<State, 'shapeId' | 'terms' | 'paint' | 'relief' | 'reliefSize' | 'probe' | 'probe2' | 'measure' | 'loop' | 'loopSize' | 'labels' | 'lineAxis' | 'pin'>>): void;
  /** Used by the 3D view each frame while the marker walks (keeps walking on). */
  walkLoopT(t: number): void;
  startOver(): void;
}

export type Measure = 'off' | 'between' | 'loop';
export type LoopKind = 'u' | 'v' | 'circle';

/** The hollow dot starts a little way along the first coordinate from the picked position. */
export function secondStart(id: ShapeId, probe: { u: number; v: number }): { u: number; v: number } {
  const s = SHAPES[id];
  // 30° further along the first coordinate (a tenth of the way for a distance): a plain opening reading.
  const du = s.u.unit === '°' ? 30 : 0.1;
  let u = probe.u + du;
  if (u > s.u.max) u = probe.u - du;
  return { u, v: probe.v };
}

/** The loops a shape offers: round a coordinate only where it wraps; the small circle always. */
export function loopsFor(id: ShapeId): LoopKind[] {
  const s = SHAPES[id];
  const out: LoopKind[] = [];
  if (s.u.wraps) out.push('u');
  if (s.v.wraps) out.push('v');
  out.push('circle');
  return out;
}

export const AMOUNT_MAX = 3;

/** A position given to setProbe, as the store keeps it. On the Möbius strip a mover may hand over an
 *  angle past 360° or below 0° (a step, a typed value, an arrow key, a walk): it lands on the other
 *  side of the middle line, (A − 360°, 1 − across), through wrapPosition (SPEC 26.3). Every other shape
 *  is kept exactly as given (its movers wrap their own coordinate, as before). */
function intoRange(id: ShapeId, p: { u: number; v: number }): { u: number; v: number } {
  const s = SHAPES[id];
  if (!roundFlips(s)) return p;
  const w = wrapPosition(s, p);
  const v = Math.max(s.v.min, Math.min(s.v.max, w.v));
  // (a position already in range is kept as the same object, as on every other shape)
  return w.u === p.u && v === p.v ? p : { u: w.u, v };
}

const AXIS_KEY = 'donut-sim.views.axis';
function loadLineAxis(): 'u' | 'v' {
  try { return localStorage.getItem(AXIS_KEY) === 'v' ? 'v' : 'u'; } catch { return 'u'; }
}

/** The shape the page opens on and Start over goes back to (the owner, 2026-12-06: the horn torus). */
export const OPENING_SHAPE: ShapeId = 'horn';

function opening() {
  return {
    shapeId: OPENING_SHAPE,
    terms: presetTerms(presetById(OPENING_PRESET)!),
    paint: 'direction' as Paint,
    relief: 'none' as Relief,
    reliefSize: 1 as ReliefSize,
    probe: { ...SHAPES[OPENING_SHAPE].start },
    spread: 'stripes' as Spread,
    pin: { ...SHAPES[OPENING_SHAPE].start },
    labels: true,
    paintAll: false,
    contours: false,
    lineAxis: 'u' as 'u' | 'v',
    measure: 'off' as Measure,
    probe2: secondStart(OPENING_SHAPE, SHAPES[OPENING_SHAPE].start),
    loop: 'u' as LoopKind,
    loopSize: 0.3,
    loopT: 0,
    walking: false,
    undo: null,
    run: null,
    live: { ...SHAPES.donut.start },
  };
}

/* ---- Run (SPEC 41, 54) ----
   Every frame draws the list for that frame's time, worked out afresh from the list as it was when
   Run was pressed (runList, `runFrame`), so a late frame skips ahead rather than slowing the run, and
   nothing drifts. The 3D figure reads it every frame (engine.ts); the figures that follow the list
   read it on an even beat of frames (`useRunBeat`); the store's list, and every panel's text with it,
   follows RUN_TEXT_HZ times a second, at the angle of a step of this grid (on Shift 1.5°, on Smear
   0.75° × n², as the slot prints it). When the run stops the store gets the list of the last frame. */
export const RUN_HZ = 20;
const runner = { base: [] as Term[], t0: 0, k: 0, timer: 0, stepping: false, undo: null as State['undo'], frames: 0, movedAt: -1e9 };
const later = (f: (t: number) => void): number => (typeof requestAnimationFrame === 'function'
  ? requestAnimationFrame(f) : (setTimeout(() => f(performance.now()), 1000 / 60) as unknown as number));
const cancelLater = (h: number) => {
  if (!h) return;
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(h); else clearTimeout(h);
};
/** The angle `k` steps into a run (by default the step the run that is on, or ran last, has reached):
 *  Shift turns pattern n by −n × this, Smear by n² × this. */
export function runDeg(kind: RunKind, k = runner.k): number {
  return (k * RUN_DEG_PER_S[kind]) / RUN_HZ;
}

/** While a run is on, panels whose text follows the list read it from here, RUN_TEXT_HZ times a
 *  second, not on every step (SPEC 41, section 18); `k` is the step it shows. With no run on it is not
 *  used, and `useListTerms` is the store's list exactly. */
export const RUN_TEXT_HZ = 10;
export const useRunText = create<{ terms: Term[]; k: number }>()(() => ({ terms: [], k: 0 }));
let textAt = 0;

/** The list, for a panel's text: the store's list exactly, except while a run is on, when it follows
 *  RUN_TEXT_HZ times a second (and is exact again the moment the run stops). */
export function useListTerms(): Term[] {
  const live = useStore((s) => (s.run ? null : s.terms));
  const slow = useRunText((s) => s.terms);
  return live ?? slow;
}

/** The list for the frame drawn at `now` (a frame's requestAnimationFrame time) while a run is on,
 *  else null: one list per frame, shared by everything that draws in it (SPEC 54). */
let frameList: { now: number; terms: Term[] } | null = null;
export function runFrame(now: number): Term[] | null {
  const on = useStore.getState().run;
  if (!on) return null;
  if (!frameList || frameList.now !== now) {
    const deg = (Math.max(0, now - runner.t0) / 1000) * RUN_DEG_PER_S[on];
    frameList = { now, terms: runList(runner.base, on, deg) };
  }
  return frameList.terms;
}

/** The list as it is drawn now: the last frame's while a run is on (the store's own list is a text
 *  step, up to 1 / RUN_TEXT_HZ s behind the picture), else the store's. Every change to the list
 *  starts from this one, so a change made during a run does not turn the picture back. */
export const listNow = (): Term[] => (useStore.getState().run && frameList ? frameList.terms : useStore.getState().terms);

/** The list a run left when it was stopped (the last frame's): drawn as it is, not eased to. */
export const runEnd = { terms: null as Term[] | null };

/** While a run is on, each figure that follows the list (the corkscrew, the arrows, the loop's
 *  figures) reads it from here under its own name, on an even beat: every frame when it fits, else
 *  every second or every third frame, chosen from what the figures cost over the last second (SPEC 54).
 *  A figure out of sight is not mounted, so it is not here and costs nothing. */
export const useRunBeat = create<{ lists: Record<string, Term[]> }>()(() => ({ lists: {} }));
interface Beat { mounted: number; beat: number; phase: number; sum: number; n: number; cost: number }
const beats = new Map<string, Beat>();
/** A figure's list on its beat while a run is on (null before its first beat, and for id ''). */
export function useBeatList(id: string): Term[] | null {
  useEffect(() => {
    if (!id) return;
    const b = beats.get(id) ?? { mounted: 0, beat: 1, phase: 0, sum: 0, n: 0, cost: -1 };
    b.mounted += 1;
    beats.set(id, b);
    return () => { b.mounted -= 1; if (b.mounted <= 0) beats.delete(id); };
  }, [id]);
  return useRunBeat((s) => (id ? s.lists[id] ?? null : null));
}
/** While a run is on, the figures that are drawn 10 times a second (their readings and labels, SPEC
 *  54.1) get the text's list one frame each after the panels do, so no frame carries all of them. */
export const useRunFigText = create<{ lists: Record<string, Term[]> }>()(() => ({ lists: {} }));
const figText = new Map<string, number>();
let figQueue: { id: string; terms: Term[] }[] = [];
/** A figure's list for its readings while a run is on (null before the first, and for id ''). */
export function useFigText(id: string): Term[] | null {
  useEffect(() => {
    if (!id) return;
    figText.set(id, (figText.get(id) ?? 0) + 1);
    return () => { const n = (figText.get(id) ?? 1) - 1; if (n <= 0) figText.delete(id); else figText.set(id, n); };
  }, [id]);
  return useRunFigText((s) => (id ? s.lists[id] ?? null : null));
}
/** The list for a figure drawn 10 times a second while a run is on: the store's list exactly, else. */
export function useFigureText(id: string): Term[] {
  const still = useStore((s) => (s.run ? null : s.terms));
  const t = useFigText(id);
  return still ?? t ?? textTermsNow();
}
/** A figure that moves its own marks while a run is on (SPEC 54.1): `draw` is called with the list
 *  on the figure's beat, with no React render; the runner times it like any figure's beat. */
export function useBeatDraw(id: string, draw: (terms: Term[]) => void): void {
  const fn = useRef(draw);
  fn.current = draw;
  useEffect(() => {
    const b = beats.get(id) ?? { mounted: 0, beat: 1, phase: 0, sum: 0, n: 0, cost: -1 };
    b.mounted += 1;
    beats.set(id, b);
    const off = useRunBeat.subscribe((s, prev) => {
      const t = s.lists[id];
      if (t && t !== prev.lists[id]) fn.current(t);
    });
    return () => { off(); b.mounted -= 1; if (b.mounted <= 0) beats.delete(id); };
  }, [id]);
}
/** The list for a figure that follows it: the store's list exactly, except while a run is on. */
export function useFigureTerms(id: string): Term[] {
  const live = useStore((s) => (s.run ? null : s.terms));
  const beat = useBeatList(id);
  return live ?? beat ?? textTermsNow();
}
/** The list as the panels' text has it now, read without following it: a figure on the beat takes its
 *  readings from here, so they change at most RUN_TEXT_HZ times a second (on its next beat). */
export function textTermsNow(): Term[] {
  const s = useStore.getState();
  return s.run ? useRunText.getState().terms : s.terms;
}
/** The room for the figures in one frame (ms): the beats are chosen so that no frame carries more. */
export const FIGURES_MS = 8;
/** Beats for figures that cost `costs` ms each a beat (pure; tested). Each figure is drawn every
 *  frame, every second or every third frame, in a turn (`phase`) of its own. Chosen: the fastest beats
 *  whose heaviest frame fits in `room`; when none fits, the ones that go over it least, then that
 *  cost the least a frame on average. (Every way is tried: there are a handful of figures at most.) */
export function beatsFor(costs: number[], room = FIGURES_MS): { beat: number; phase: number }[] {
  const n = costs.length;
  const b = costs.map(() => 1), ph = costs.map(() => 0);
  let best: { key: number[]; b: number[]; ph: number[] } | null = null;
  const load = [0, 0, 0, 0, 0, 0]; // the six frames in which every beat comes round
  const less = (a: number[], c: number[]) => { for (let k = 0; k < a.length; k++) if (a[k] !== c[k]) return a[k]! < c[k]!; return false; };
  const walk = (i: number) => {
    if (i === n) {
      const peak = Math.max(...load), over = Math.max(0, peak - room);
      const avg = load.reduce((s, x) => s + x, 0) / 6, sum = b.reduce((s, x) => s + x, 0);
      const key = [over, over > 0 ? avg : sum, peak];
      if (!best || less(key, best.key)) best = { key, b: [...b], ph: [...ph] };
      return;
    }
    const c = Math.max(0, costs[i]!);
    // (a figure not measured yet, or more figures than are worth trying every way: every frame)
    const most = c > 0 && n <= 5 ? 3 : 1;
    for (let beat = 1; beat <= most; beat++) {
      for (let p = 0; p < beat; p++) {
        b[i] = beat; ph[i] = p;
        for (let f = p; f < 6; f += beat) load[f] = load[f]! + c;
        walk(i + 1);
        for (let f = p; f < 6; f += beat) load[f] = load[f]! - c;
      }
    }
  };
  walk(0);
  const r = best as { b: number[]; ph: number[] } | null;
  return costs.map((_, i) => ({ beat: r ? r.b[i]! : 1, phase: r ? r.ph[i]! : 0 }));
}
const beatClock = { since: -1 };

/* ---- Giving way when frames come late (SPEC 54.1, step 5) ----
   The beats above count only what the figures themselves cost; when the machine is busy the browser's
   own work is starved even so. The runner watches its frame gaps: a second with more than YIELD_LATE
   of its frames later than 20 ms makes everything one step slower; YIELD_CALM seconds in a row with
   at most YIELD_FINE late make it one step faster (the gap between the two levels keeps it from
   going back and forth). One change a second at most. The steps: the figures under the shape go to
   every second, then every third frame; then the 3D figure's step does; the pointer never waits. */
// (at 60 frames a second: two late frames in a second slow it; a second with none counts as calm)
export const YIELD_LATE = 0.03, YIELD_FINE = 0.005, YIELD_CALM = 3, YIELD_MOST = 4;
/** The next level of giving way, from this second's share of late frames (pure; tested). */
export function giveWay(level: number, calm: number, late: number): { level: number; calm: number } {
  if (late > YIELD_LATE) return { level: Math.min(YIELD_MOST, level + 1), calm: 0 };
  if (late > YIELD_FINE) return { level, calm: 0 };
  if (calm + 1 >= YIELD_CALM && level > 0) return { level: level - 1, calm: 0 };
  return { level, calm: level > 0 ? calm + 1 : 0 };
}
/** The display's own frame interval in ms, from the gaps between idle frames: a low tenth of them, as
 *  a busy moment only makes a gap longer. From 60 Hz (also the answer with too few gaps) down to 30. */
export function displayGapOf(gaps: number[]): number {
  if (gaps.length < 10) return 1000 / 60;
  const s = [...gaps].sort((a, b) => a - b);
  return Math.min(1000 / 30, Math.max(1000 / 60, s[Math.floor(s.length / 10)]!));
}
/** A frame this long after the last one (ms) is late: 20 at 60 Hz, a fifth over the interval on a slower display. */
export const lateAfter = (gap: number): number => Math.max(20, 1.2 * gap);
let displayGap = 1000 / 60;
let gapTimer = 0;
/** Measure the display's interval over 30 frames, a second from now, while no run is on. */
function measureDisplay(): void {
  if (typeof requestAnimationFrame !== 'function' || typeof window === 'undefined') return;
  window.clearTimeout(gapTimer);
  gapTimer = window.setTimeout(() => {
    const gaps: number[] = [];
    let last = 0;
    const f = (now: number) => {
      if (useStore.getState().run || document.hidden) return;
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < 30) requestAnimationFrame(f); else displayGap = displayGapOf(gaps);
    };
    requestAnimationFrame(f);
  }, 1000);
}
/** The slowest beat a level allows the figures (1 to 3) and the 3D figure's step (1 to 3). */
export function yieldBeats(level: number): { figures: number; surface: number } {
  return { figures: Math.min(3, 1 + level), surface: level <= 2 ? 1 : Math.min(3, level - 1) };
}
/** Read by the 3D figure every frame while a run is on (ShapeView hands it to the engine). */
export const runYield = { level: 0, calm: 0, figures: 1, surface: 1, surfaceMoving: 1, last: 0, frames: 0, late: 0, since: -1 };
/** The 3D figure's slowest step now (every n-th frame), for the engine while a run is on. */
export function runSurfaceBeat(): number {
  return performance.now() - runner.movedAt < 200 ? runYield.surfaceMoving : runYield.surface;
}

/** What every reader of the pattern depends on besides the shape and the list (SPEC 58): 's' on
 *  Stripes; on any other spread the pin too, its centre. A part that keeps pairs it worked out puts
 *  this among what it depends on, so it works them out again when the spread or the pin moves. */
export function useSpreadKey(): string {
  return useStore(spreadKeyOf);
}
/** useSpreadKey's value for a state. */
export const spreadKeyOf = (s: Pick<State, 'spread' | 'pin'>): string => (s.spread !== 'stripes' ? `${s.spread}:${s.pin.u},${s.pin.v}` : 's');

/** Where the travelling dot rests: at the hollow dot in Between two positions (the whole path's turn),
 *  else at the start of the loop. */
const restT = (m: State['measure']): number => (m === 'between' ? 1 : 0);

/** Where the reader is now, from the parts of the state it depends on. */
function liveOf(s: Pick<State, 'shapeId' | 'measure' | 'probe' | 'probe2' | 'loop' | 'loopSize' | 'loopT'>): { u: number; v: number } {
  if (s.measure === 'off') return { ...s.probe };
  return measurePoint(SHAPES[s.shapeId], s.measure, s.probe, s.probe2, s.loop, s.loopSize, s.loopT);
}

/** What loading preset `id` changes, given the state now (null for an unknown id). Pure: it reads
 *  `cur` and changes nothing. loadPreset sets exactly this; the Presets menu's preview draws
 *  `{ ...cur, ...patch }`. A list preset gives the list (and its relief if it has one) and keeps the
 *  rest; a scene also gives the shape and the whole picture (SPEC section 39). */
export function presetPatch(id: string, cur: Pick<State, 'shapeId' | 'picks' | 'loop' | 'probe' | 'measure'>): Partial<State> | null {
  const p = presetById(id);
  if (!p) return null;
  const terms = presetTerms(p);
  const sc = p.scene;
  if (!sc) return p.relief ? { terms, relief: p.relief.kind, reliefSize: p.relief.size } : { terms };
  const patch: Partial<State> = {
    terms,
    paint: sc.paint ?? 'direction',
    relief: sc.relief ?? 'none',
    contours: !!sc.contours,
    paintAll: !!sc.paintAll,
    spread: sc.spread ?? 'stripes',
    walking: false,
  };
  if (sc.reliefSize !== undefined) patch.reliefSize = sc.reliefSize;
  if (sc.shape !== cur.shapeId) {
    const probe = sc.probe ? { ...sc.probe } : { ...SHAPES[sc.shape].start };
    Object.assign(patch, {
      shapeId: sc.shape, probe, probe2: secondStart(sc.shape, probe), loopT: restT(cur.measure), picks: cur.picks + 1,
      loop: loopsFor(sc.shape).includes(cur.loop) ? cur.loop : loopsFor(sc.shape)[0]!,
    });
  } else if (sc.probe) patch.probe = { ...sc.probe };
  // the pin where the scene's white dot is (a scene with a spread is centred there); a scene on
  // Stripes on another shape puts it at that shape's start, as a change of shape does
  if (patch.spread !== 'stripes') patch.pin = { ...(patch.probe ?? cur.probe) };
  else if (patch.shapeId) patch.pin = { ...SHAPES[sc.shape].start };
  return patch;
}

let addSeq = 0;

export const useStore = create<State>()((rawSet, get) => {
  // Every change recomputes `live`, so it always follows probe, the marker, the loop and the shape.
  const set = (p: Partial<State>) => {
    // Any change to the list that does not say how it is undone ends the chance to undo (a preset
    // or a scene loaded, Start over, a guide's step).
    if (p.terms !== undefined && !('undo' in p)) p = { ...p, undo: null };
    // Any change to the list other than the run's own step stops the run (SPEC 41).
    if (p.terms !== undefined && !runner.stepping && get().run) { cancelLater(runner.timer); runner.timer = 0; p = { ...p, run: null }; }
    // the position moved during a run (SPEC 54: the figures' own beat waits meanwhile)
    if (('probe' in p || 'probe2' in p) && get().run) runner.movedAt = performance.now();
    // One coherent update: `live` is worked out from the new state and published with it, and the same
    // object is kept when the coordinates did not change (so nothing re-renders for nothing).
    const next = { ...get(), ...p };
    // the spread every reader of the pattern sees (core/rings.ts), set before anything hears of the change
    setSpreadNow(next.spread, next.pin);
    const lv = liveOf(next);
    const cur = get().live;
    rawSet(lv.u === cur.u && lv.v === cur.v ? p : { ...p, live: lv });
  };
  return {
  ...opening(),
  lineAxis: loadLineAxis(),
  resetCount: 0,
  picks: 0,
  lastAdded: null,

  addTerm(n0, at = null) {
    // A chip is always pattern (n, 0): match on both numbers. Adding never lowers an amount: its length
    // goes up by 1 to at most 3, its phase kept; one already at 3 or more (from an operation) stays as
    // it is (core/row.ts amountPlusOne, which the key's line reads too).
    const n = hundredth(n0);
    const terms = listNow();
    const found = terms.find((t) => t.n === n && t.m === 0);
    addSeq += 1;
    // (a change by hand: Undo takes it back)
    const undo: State['undo'] = { label: `adding number ${fmtNum(n)}`, terms, from: 'hand' };
    if (found) {
      const a = found.amount;
      const next = amountPlusOne(a);
      const delta = lengthOf(next) - lengthOf(a);
      // already at its largest: only the flash says so; the list and Undo stay as they are
      if (next === a) { set({ lastAdded: { id: found.id, n, seq: addSeq, at, delta: 0 } }); return; }
      set({
        terms: terms.map((t) => (t === found ? { ...t, amount: next } : t)),
        lastAdded: { id: found.id, n, seq: addSeq, at, delta },
        undo,
      });
    } else {
      const t: Term = { id: newTermId(), n, m: 0, amount: { x: 1, y: 0 } };
      set({ terms: [...terms, t], lastAdded: { id: t.id, n, seq: addSeq, at, delta: 1 }, undo });
    }
  },
  setAmount(id, amount) {
    // By hand a length goes from 0 up to 3, whatever the direction ("starts at", SPEC 40); one that an
    // operation made longer may only come down.
    const terms = listNow();
    const t0 = terms.find((t) => t.id === id);
    const cap = Math.max(AMOUNT_MAX, t0 ? Math.hypot(t0.amount.x, t0.amount.y) : 0);
    const len = Math.hypot(amount.x, amount.y);
    const a = len > cap ? { x: (amount.x * cap) / len, y: (amount.y * cap) / len } : amount;
    set({
      terms: terms.map((t) => (t.id === id ? { ...t, amount: a } : t)),
      // (a change by hand: Undo takes it back)
      undo: t0 ? { label: `changing number ${fmtNum(t0.n)}`, terms, from: 'hand' } : null,
    });
  },
  setTerms(terms) {
    set({ terms: terms.map((t) => ({ ...t })) });
  },
  applyOp(id) {
    const op = OPS.find((o) => o.id === id);
    if (!op) return null;
    // (a number past ±99, or an amount past AMOUNT_LIMIT, or one that is not a number at all, is
    // refused: nothing changes; core/limits.ts checkTerms, the shelf's check too)
    const checked = checkTerms(op.apply(listNow()));
    if (!checked.ok) return checked.why;
    const out = checked.terms, was = listNow();
    // Where the whole numbers change, the old patterns fade out and the new ones grow in (new ids);
    // where only the amounts change, the same terms glide to their new amounts.
    const movesN = id === 'times1' || id === 'divide1' || id === 'mirror';
    // (what Undo takes back is named as its button is, under the list: "all numbers + 1", "Shift 30°")
    // (Shift's button carries one name on every spread, the shape's own: "Shift 30°", "Shift 1/12")
    const label = id === 'shift' ? stripesShiftName(SHAPES[get().shapeId]) : OP_WORDS[id].full;
    set({ terms: movesN ? withNewIds(out) : out, undo: { label, terms: was, from: 'op' } });
    return null;
  },
  setNumber(n, on) {
    const terms = listNow();
    const next = setChartNumber(terms, n, on);
    if (next === terms) return;
    // (a change by hand: Undo takes it back)
    const undo: State['undo'] = { label: on ? `adding number ${fmtNum(n)}` : `taking number ${fmtNum(n)} out`, terms, from: 'hand' };
    if (on) {
      const t = next.find((x) => x.m === 0 && x.n === n)!;
      addSeq += 1;
      set({ terms: next, lastAdded: { id: t.id, n, seq: addSeq, at: null, delta: 1 }, undo });
    } else set({ terms: next, undo });
  },
  applyRule(label, terms) {
    const cur = listNow();
    if (terms === cur || (terms.length === cur.length && terms.every((t, i) => t === cur[i]))) return;
    set({ terms, undo: { label, terms: cur, from: 'chart' } });
  },
  undoOp() {
    const u = get().undo;
    // (after an operation the list comes back as new terms, eased in; a change by hand is put back
    // on the rows as they are)
    if (u) set({ terms: u.from === 'hand' ? u.terms : withNewIds(u.terms), undo: null });
  },
  toggleRun(kind) {
    const was = get().run;
    if (was) get().stopRun();
    if (was === kind || get().terms.length === 0) return;
    runner.base = get().terms;
    runner.undo = { label: 'Run', terms: runner.base, from: 'op' };
    runner.k = 0;
    runner.t0 = performance.now();
    runner.frames = 0;
    frameList = null;
    beatClock.since = -1;
    Object.assign(runYield, { level: 0, calm: 0, figures: 1, surface: 1, surfaceMoving: 1, last: 0, frames: 0, late: 0, since: -1 });
    for (const b of beats.values()) Object.assign(b, { beat: 1, phase: 0, sum: 0, n: 0, cost: -1 });
    const step = (now: number) => {
      runner.timer = 0;
      const on = get().run;
      if (!on) return;
      // this frame's list (also what the run leaves when it is stopped), then the figures that follow
      // the list, each on its beat; what each costs is timed (SPEC 54)
      runFrame(now);
      // one figure's readings a frame, after the panels' text step
      const q = figQueue.shift();
      // (drawn now, so its cost is not counted in a beat below)
      if (q) flushSync(() => useRunFigText.setState((s) => ({ lists: { ...s.lists, [q.id]: q.terms } })));
      const f = runner.frames++;
      let onBeat = false, everyFrame = false;
      // while the reader moves the position (a drag of the white dot) the figures redraw for it anyway:
      // their own beat then waits to every third frame, so the dot's frames stay light
      // late frames: counted over each second, and the level of giving way moved by them (step 5)
      const Y = runYield;
      // (the first second is not counted: the first frames of a run are slow once, whatever the load)
      if (Y.since < 0) Y.since = now + 1000;
      if (Y.last && now > Y.since) { Y.frames++; if (now - Y.last > lateAfter(displayGap)) Y.late++; }
      Y.last = now;
      if (now - Y.since >= 1000 && Y.frames) {
        const g = giveWay(Y.level, Y.calm, Y.late / Y.frames);
        Y.level = g.level; Y.calm = g.calm;
        const yb = yieldBeats(Y.level);
        Y.figures = yb.figures; Y.surface = yb.surface;
        // (while the reader drags, the figures already wait to every third frame: the 3D figure's
        // step is then the next to give way)
        Y.surfaceMoving = yieldBeats(Math.min(YIELD_MOST, Y.level + 2)).surface;
        // for scripts/perf.mjs only (a page opened with __dotMarks): the levels it went through
        if (typeof window !== 'undefined' && (window as { __dotMarks?: boolean }).__dotMarks) {
          const el = document.documentElement;
          el.dataset.yield = ((el.dataset.yield ?? '') + String(Y.level)).slice(-40);
        }
        Y.frames = 0; Y.late = 0; Y.since = now;
      }
      const moving = now - runner.movedAt < 200;
      let nth = 0;
      for (const [id, b] of beats) {
        const beat = moving ? 3 : Math.max(b.beat, Y.figures);
        // (made slower than its own beat: the figures take turns)
        const phase = beat > b.beat ? nth % beat : b.phase;
        nth++;
        if (beat === 1) everyFrame = true;
        if ((f - phase) % beat !== 0) continue;
        onBeat = true;
        const terms = runFrame(now)!;
        const t = performance.now();
        flushSync(() => useRunBeat.setState((s) => ({ lists: { ...s.lists, [id]: terms } })));
        b.sum += performance.now() - t; b.n += 1;
      }
      // the beats: chosen once every figure in sight has been drawn once, then at most once a second,
      // from that second's average cost of each
      const C = beatClock;
      if (beats.size && (C.since < 0 || now - C.since >= 1000)) {
        const list = [...beats.values()];
        for (const b of list) if (b.n) { b.cost = b.sum / b.n; b.sum = 0; b.n = 0; }
        if (list.every((b) => b.cost >= 0)) {
          const next = beatsFor(list.map((b) => b.cost));
          list.forEach((b, i) => { b.beat = next[i]!.beat; b.phase = next[i]!.phase; });
          // for scripts/perf.mjs only (a page opened with __dotMarks): each figure's cost and beat
          if (typeof window !== 'undefined' && (window as { __dotMarks?: boolean }).__dotMarks) {
            document.documentElement.dataset.beats = [...beats].map(([id, b]) => `${id} ${b.cost.toFixed(2)} ms / ${b.beat}`).join(', ');
          }
          runner.frames = 0;
          C.since = now;
        }
      }
      // the store's list and the panels' text, RUN_TEXT_HZ times a second, on a frame with no figure
      // where there is one (so the panels' work and the figures' do not land in the same frame)
      const k = Math.max(0, Math.floor(((now - runner.t0) * RUN_HZ) / 1000));
      const due = now - textAt >= 1000 / RUN_TEXT_HZ - 4;
      if (k !== runner.k && due && (!onBeat || everyFrame || now - textAt >= 2000 / RUN_TEXT_HZ)) {
        runner.k = k;
        textAt = now;
        runner.stepping = true;
        try { set({ terms: runList(runner.base, on, runDeg(on, k)), undo: runner.undo }); } finally { runner.stepping = false; }
        useRunText.setState({ terms: get().terms, k });
        figQueue = [...figText.keys()].map((id) => ({ id, terms: get().terms }));
      }
      runner.timer = later(step);
    };
    textAt = runner.t0;
    useRunText.setState({ terms: runner.base, k: 0 });
    useRunBeat.setState({ lists: {} });
    useRunFigText.setState({ lists: {} });
    figQueue = [];
    set({ run: kind, undo: runner.undo });
    runner.timer = later(step);
  },
  stopRun() {
    cancelLater(runner.timer);
    runner.timer = 0;
    if (!get().run) return;
    // the list of the last frame drawn, so nothing moves when it stops and every part shows it (SPEC 54)
    const last = frameList?.terms;
    frameList = null;
    runEnd.terms = last ?? null;
    runner.stepping = true;
    try { set(last ? { run: null, terms: last, undo: runner.undo } : { run: null }); } finally { runner.stepping = false; }
  },
  setM(id, m) {
    set({ terms: listNow().map((t) => (t.id === id ? { ...t, m } : t)) });
  },
  removeTerm(id) {
    const terms = listNow();
    const gone = terms.find((t) => t.id === id);
    if (!gone) return;
    // (a change by hand: Undo takes it back)
    set({ terms: terms.filter((t) => t.id !== id), undo: { label: `taking number ${fmtNum(gone.n)} out`, terms, from: 'hand' } });
  },
  clear() {
    // undoable, as an operation is (SPEC 62.2)
    const terms = listNow();
    if (!terms.length) return;
    // (named as its button is: "All out")
    set({ terms: [], undo: { label: 'All out', terms, from: 'op' } });
  },
  loadPreset(id) {
    // One update: the list, and for a scene the shape and the whole picture (SPEC section 39).
    const patch = presetPatch(id, get());
    if (patch) set(patch);
  },
  setShape(id) {
    if (id === get().shapeId) return;
    const loop = get().loop;
    set({
      shapeId: id,
      probe: { ...SHAPES[id].start },
      pin: { ...SHAPES[id].start },
      probe2: secondStart(id, SHAPES[id].start),
      loop: loopsFor(id).includes(loop) ? loop : loopsFor(id)[0]!,
      walking: false,
      loopT: restT(get().measure),
      picks: get().picks + 1,
    });
  },
  setPaint(paint) { if (!(paint === 'multiplicity' && get().spread !== 'stripes')) set({ paint }); },
  setRelief(relief) { set({ relief }); },
  setReliefSize(reliefSize) { set({ reliefSize }); },
  setSpread(spread) {
    if (spread === get().spread) return;
    set(spread !== 'stripes' && get().paint === 'multiplicity' ? { spread, paint: 'direction' } : { spread });
  },
  setProbe(p, by = 'reader') {
    // A reader's pick counts in `picks` (so another part's animation can stop). The loop's marker keeps
    // walking: moving the white dot moves the loop with it (SPEC section 19).
    const probe = intoRange(get().shapeId, p);
    if (by === 'animation') set({ probe });
    else if (get().measure === 'between') set({ probe, picks: get().picks + 1, walking: false, loopT: 1 });
    else set({ probe, picks: get().picks + 1 });
  },
  setPin(p) {
    const pin = intoRange(get().shapeId, p);
    const was = get().pin;
    if (pin.u !== was.u || pin.v !== was.v) set({ pin });
  },
  setContours(contours) { set({ contours }); },
  setLineAxis(lineAxis) {
    set({ lineAxis });
    try { localStorage.setItem(AXIS_KEY, lineAxis); } catch { /* conveniences only */ }
  },
  setLabels(labels) { set({ labels }); },
  setPaintAll(paintAll) { set({ paintAll }); },
  setMeasure(measure) {
    // A loop starts walking; between two positions the marker rests at the hollow dot (Run walks it).
    if (measure === 'between') set({ measure, loopT: 1, walking: false });
    else set({ measure, loopT: 0, walking: measure === 'loop' });
  },
  setProbe2(p) {
    const probe2 = intoRange(get().shapeId, p);
    // Moving an end of "Between two positions" stops the walk with the marker resting at the hollow dot.
    if (get().measure === 'between') set({ probe2, walking: false, loopT: 1 });
    else set({ probe2 });
  },
  setLoop(loop) { if (loopsFor(get().shapeId).includes(loop)) set({ loop }); },
  setLoopSize(s) { set({ loopSize: Math.round(Math.max(0.1, Math.min(0.6, s)) * 10) / 10 }); },
  setLoopT(t) {
    if (!(t >= 0)) return;
    set({ loopT: Math.min(1, t), walking: false });
  },
  setWalking(walking) { set({ walking }); },
  applyScene(scene) {
    // (a guide's step: guides are written for Stripes, SPEC 58.1)
    const p: Partial<State> = { ...scene, walking: false, spread: 'stripes' };
    if (scene.terms) p.terms = scene.terms.map((t) => ({ ...t }));
    if (scene.shapeId && scene.shapeId !== get().shapeId) {
      const id = scene.shapeId;
      if (!scene.probe) p.probe = { ...SHAPES[id].start };
      if (!scene.probe2) p.probe2 = secondStart(id, p.probe ?? SHAPES[id].start);
      const loop = scene.loop ?? get().loop;
      if (!loopsFor(id).includes(loop)) p.loop = loopsFor(id)[0]!;
    }
    if (scene.measure !== undefined && !('loopT' in p)) p.loopT = 0;
    // the pin goes where the step puts the white dot (or to a new shape's start)
    if (!scene.pin && p.probe) p.pin = { ...p.probe };
    set(p);
  },
  walkLoopT(t) { if (get().walking) set({ loopT: Math.max(0, Math.min(1, t)) }); },
  startOver() {
    // Everything stops: walks, and (through picks) any animation another part is running.
    set({ ...opening(), resetCount: get().resetCount + 1, lastAdded: null, picks: get().picks + 1 });
  },
  };
});

// A run stops by itself when the page is hidden (another tab, the window minimised), and never starts
// by itself (SPEC 41).
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) useStore.getState().stopRun(); else measureDisplay(); });
  measureDisplay();
}
