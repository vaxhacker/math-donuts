/* The wave on a row of the list (SPEC 62.5): the row's x once round, in one lane 24 px high, so
   number n shows n waves; a dot at the lane's left end marks where the wave starts.

   The path is built once for the row's number and the lane's width (core/wave.ts). How tall it is
   (the amount) and how far it is slid (starts at) are one transform on the lane's moving part,
   `move`, and the start dot's height, `start`: written by React when the list changes and, during a
   Run, by the list's beat with no React render (the row hands the same values down while a run is
   on, so React leaves the attributes alone). */

import { memo, useMemo } from 'react';
import { WAVE_DOT_R, WAVE_DOT_X, WAVE_H, WAVE_MID, waveForm } from '../core/wave';

/** The lane all the rows share: its width (px), the largest amount in the list, and the pixels
 *  below which a wave is drawn as a band. */
export interface Lane { w: number; most: number; bandPx: number }

export const RowWave = memo(function RowWave({ n, width, bandPx, move, start }: { n: number; width: number; bandPx: number; move: string; start: number | null }) {
  const f = useMemo(() => waveForm(n, width, bandPx), [n, width, bandPx]);
  if (width <= 0) return null;
  return (
    <svg className="wave" width={width} height={WAVE_H} viewBox={`0 0 ${width} ${WAVE_H}`} aria-hidden="true" data-form={f.kind} data-back={n < 0 ? 'true' : 'false'}>
      <line className="w-mid" x1={0} x2={width} y1={WAVE_MID} y2={WAVE_MID} />
      <g className="w-move" transform={move}>
        {f.kind === 'band' ? <><path className="w-band" d={f.d} /><path className="w-edge" d={f.edge} /></> : <path className="w-line" d={f.d} />}
      </g>
      {/* the phase dot, on a band too (there it reads the phase with no single wave to sit on) */}
      {start !== null ? <circle className="w-start" cx={WAVE_DOT_X} cy={start} r={WAVE_DOT_R} /> : null}
    </svg>
  );
});
