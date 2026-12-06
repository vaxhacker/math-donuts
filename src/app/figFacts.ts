/* What the 3D figure worked out last, for the maths box's rows (SPEC.md section 33.2): the largest x,
   y and length on the shape (what the x, y and Length paints divide by), the contour spacing in use,
   and the figure's width (stripes finer than a pixel). ShapeView writes them when they change, never
   per frame. */

import { create } from 'zustand';

export interface FigFacts {
  /** Largest |x|, |y| and length over the mesh, as the engine last found them. */
  maxAbsX: number;
  maxAbsY: number;
  maxLen: number;
  /** Contour spacing now: null with contours off, 0 when the value is the same everywhere. */
  contourStep: number | null;
  /** The figure's width in px, rounded to 50. */
  width: number;
}

export const useFigFacts = create<FigFacts>()(() => ({ maxAbsX: 1, maxAbsY: 1, maxLen: 1, contourStep: null, width: 800 }));
