/* The third review's findings (2026-12-22), one test each: what was wrong stays fixed. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { displayGapOf, lateAfter, listNow, runFrame, useStore } from './store';
import { SHAPES, countOf, directionOf, measureWalk, setSpreadNow, type Term } from './core';
import { parseCoord } from './inspect/CoordRow';
import { goOnceRound, stopWalk, usePull } from './pull/state';
import { Segmented } from './ui/Segmented';

const st = () => useStore.getState();
const term = (n: number, x = 1): Term => ({ id: `t${n}`, n, m: 0, amount: { x, y: 0 } });

beforeEach(() => st().startOver());
afterEach(() => { stopWalk(); st().stopRun(); st().startOver(); });

describe('a walk through a high-order pit does not hang', () => {
  it('Rings, 0 to 4 at ½, 2, 3, 2, ½: through a pit, in under half a second', () => {
    setSpreadNow('rings', { u: 0, v: 0 });
    const t0 = performance.now();
    const w = measureWalk(SHAPES.donut, [0.5, 2, 3, 2, 0.5].map((x, n) => term(n, x)), 'between', { u: 100, v: 0 }, { u: 251, v: 0 }, 'u', 0.3).walk;
    expect(performance.now() - t0).toBeLessThan(500);
    expect(w.throughPit).toBe(true);
  });
  it('close by the pit, where no pit is found, it ends too', () => {
    setSpreadNow('rings', { u: 0, v: 0 });
    for (const last of [0.4999, 0.499999, 0.49999999]) {
      const t0 = performance.now();
      measureWalk(SHAPES.donut, [0.5, 2, 3, 2, last].map((x, n) => term(n, x)), 'between', { u: 100, v: 0 }, { u: 251, v: 0 }, 'u', 0.3);
      expect(performance.now() - t0).toBeLessThan(500);
    }
  });
  it('an ordinary loop is still counted', () => {
    setSpreadNow('swirl', { u: 0.3, v: 0.6 });
    const dot = { u: 0.436, v: 0.6 };
    expect(countOf(measureWalk(SHAPES.sheet, [term(99)], 'loop', dot, dot, 'circle', 0.3).walk.total)).toBe(99);
  });
});

describe('a change to the list during a run starts from the list drawn', () => {
  const dirOf99 = (l: Term[]) => directionOf(l.find((t) => t.n === 99)!.amount)!;
  const startRun = () => {
    st().setTerms([term(99)]);
    st().toggleRun('shift');
    const drawn = runFrame(performance.now() + 70)!;
    expect(dirOf99(drawn)).not.toBeCloseTo(dirOf99(st().terms), 0);
    expect(listNow()).toBe(drawn);
    return dirOf99(drawn);
  };
  it('adding a number', () => { const d = startRun(); st().addTerm(5); expect(st().run).toBeNull(); expect(dirOf99(st().terms)).toBeCloseTo(d, 9); });
  it('the chart', () => { const d = startRun(); st().setNumber(5, true); expect(dirOf99(st().terms)).toBeCloseTo(d, 9); });
  it('an operation, and its Undo', () => {
    const d = startRun();
    expect(st().applyOp('mirror')).toBeNull();
    st().undoOp();
    expect(dirOf99(st().terms)).toBeCloseTo(d, 9);
  });
  it('taking every number out, then Undo', () => { const d = startRun(); st().clear(); st().undoOp(); expect(dirOf99(st().terms)).toBeCloseTo(d, 9); });
});

describe('an empty coordinate box is no number', () => {
  it('nothing, spaces or a lone °', () => { for (const s of ['', '  ', '°', ' ° ']) expect(parseCoord(s)).toBeNaN(); });
  it('numbers as before', () => { expect(parseCoord('−30°')).toBe(-30); expect(parseCoord('0')).toBe(0); });
});

describe('Between two positions: the travelling dot rests at the hollow dot', () => {
  it('after a change of shape', () => {
    st().setMeasure('between');
    st().setShape('sphere');
    expect(st().loopT).toBe(1);
    expect(st().live.u).toBeCloseTo(st().probe2.u, 9);
  });
  it('after a scene on another shape', () => {
    st().setShape('sphere');
    st().setMeasure('between');
    st().loadPreset('r-zeros');
    expect(st().shapeId).not.toBe('sphere');
    expect(st().loopT).toBe(1);
  });
  it('Round a loop still starts at 0', () => { st().setMeasure('loop'); st().setShape('sphere'); expect(st().loopT).toBe(0); });
});

describe('late frames are counted against the display', () => {
  const run = (gap: number) => Array.from({ length: 30 }, (_, i) => gap + (i % 5 === 0 ? 1 : 0));
  it('60 Hz and faster: 20 ms, as before', () => { for (const g of [1000 / 144, 1000 / 60]) expect(lateAfter(displayGapOf(run(g)))).toBeCloseTo(20, 6); });
  it('50 and 30 Hz: an even frame is not late, a missed one is', () => {
    for (const g of [20, 1000 / 30]) { const l = lateAfter(displayGapOf(run(g))); expect(g * 1.1).toBeLessThan(l); expect(g * 2).toBeGreaterThan(l); }
  });
  it('too few gaps: 60 Hz', () => expect(displayGapOf([50, 50])).toBeCloseTo(1000 / 60, 6));
});

describe('Pull’s Go once round gives way to whatever else moves the white dot', () => {
  let frame: ((t: number) => void) | null = null;
  beforeEach(() => { vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { frame = f; return 1; }); vi.stubGlobal('cancelAnimationFrame', () => { frame = null; }); });
  afterEach(() => vi.unstubAllGlobals());
  it('walks on by itself, and stops where a scene puts the dot', () => {
    st().loadPreset('r-zeros');
    goOnceRound();
    frame!(performance.now() + 500); frame!(performance.now() + 1000);
    expect(usePull.getState().walkT).not.toBeNull();
    st().loadPreset('r-zeros');
    const at = st().probe;
    expect(usePull.getState().walkT).toBeNull();
    expect(frame).toBeNull();
    expect(st().probe).toBe(at);
  });
});

describe('a row of choices can always be reached with Tab', () => {
  const tabs = (value: string) => [...renderToStaticMarkup(createElement(Segmented, {
    label: 'x', value, onChange() {}, options: [{ value: 'a', label: 'A', disabled: true }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }],
  })).matchAll(/tabindex="(-?\d)"/gi)].map((m) => Number(m[1]));
  it('at the one picked', () => expect(tabs('c')).toEqual([-1, -1, 0]));
  it('at the first that can be pressed when none is', () => expect(tabs('elsewhere')).toEqual([-1, 0, -1]));
});
