/* The L-function section's own small store (SPEC.md section 48.3): its position (p, t), the strip's
   paint, and the divisor of the list's Code control (48.1). Kept apart from the main store, so that
   dragging the section's dot never touches the shape or the panels that follow the white dot. */

import { create } from 'zustand';
import { CODE_DIVISORS } from '../core/codes';

export type StripPaint = 'direction' | 'length';
export const T_MAX = 50;

interface LfnState {
  p: number;
  t: number;
  paint: StripPaint;
  /** Code ÷ q in the list's "How they are written" row. */
  q: number;
  setPT(p: number, t: number): void;
  setPaint(v: StripPaint): void;
  stepQ(by: 1 | -1): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** p and t are kept to 0.01: steppers move them by 0.1 and 1, a drag to the nearest 0.01. */
const r2 = (v: number) => Math.round(v * 100) / 100;

export const useLfn = create<LfnState>()((set, get) => ({
  p: 0.5,
  t: 14.1,
  paint: 'direction',
  q: 4,
  setPT(p, t) {
    const np = r2(clamp(p, 0, 1)), nt = r2(clamp(t, 0, T_MAX));
    if (np !== get().p || nt !== get().t) set({ p: np, t: nt });
  },
  setPaint(paint) { set({ paint }); },
  stepQ(by) {
    const i = CODE_DIVISORS.indexOf(get().q as (typeof CODE_DIVISORS)[number]);
    const j = clamp(i + by, 0, CODE_DIVISORS.length - 1);
    set({ q: CODE_DIVISORS[j]! });
  },
}));

