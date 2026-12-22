/* The number chart's own settings, shared by its two panels (the chart and its rules) and kept
   while either body is put away out of sight: the number set by − / + and the cells to a row. The
   number last pointed at on the chart is kept here too, for the chart's maths in the box (it lives
   in the title bar and must not depend on the body, which is taken down out of sight). */

import { create } from 'zustand';
import { K_MIN, LEVEL_MIN, LEVEL_MAX } from '../core/primes';
import { useSlots } from '../app/pointSlot';

const WIDE_KEY = 'donut-sim.chart.wide';
export const WIDE_MIN = 5;
export const WIDE_MAX = 12;

function loadWide(): number {
  try {
    const v = Number(localStorage.getItem(WIDE_KEY));
    return Number.isInteger(v) && v >= WIDE_MIN && v <= WIDE_MAX ? v : 10;
  } catch { return 10; }
}

/** Rows of the chart with `wide` cells to a row. */
export const chartRows = (wide: number): number => Math.ceil(100 / wide);

interface ChartState {
  k: number;
  wide: number;
  /** The most rows the chart has had on this visit: it keeps that height, so a wider chart (fewer
   *  rows) never shortens the column, which would move the list above it when the column is scrolled
   *  to its end. */
  rowsMost: number;
  setK(k: number): void;
  setWide(w: number): void;
}

export const useChart = create<ChartState>()((set) => ({
  k: K_MIN,
  wide: loadWide(),
  rowsMost: chartRows(loadWide()),
  setK: (k) => set({ k: Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Math.round(k))) }),
  setWide: (w) => {
    const wide = Math.max(WIDE_MIN, Math.min(WIDE_MAX, Math.round(w)));
    set((s) => ({ wide, rowsMost: Math.max(s.rowsMost, chartRows(wide)) }));
    try { localStorage.setItem(WIDE_KEY, String(wide)); } catch { /* conveniences only */ }
  },
}));

/** The number last pointed at or focused on the chart, or null before any (the chart's maths in the
 *  box is worked for it). */
export const usePointedCell = create<{ n: number | null }>()(() => ({ n: null }));

/** A cell pointed at or focused: the chart's slot shows it, and the chart's maths follows it. */
export function pointCell(n: number): void {
  useSlots.getState().point('chart', `cell:${n}`);
  if (usePointedCell.getState().n !== n) usePointedCell.setState({ n });
}
