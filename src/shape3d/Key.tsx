import { useEffect, useRef } from 'react';
import { directionRGB, divergingRGB, sequentialRGB, fmtNum, SHAPES, roundFlips, type ShapeInfo } from '../core';
import { marksRGB, marksCSS, countPos, countTicks, type MarkSet } from '../core/marks';
import { noDirectionWords } from '../core/contour';
import { useStore, type Relief } from '../store';
import { MANY_LINES, START_END_CSS, type PaintRange, type PairPaint } from './engine';
import { storesWords, startEndLabels } from './lookup';
import { useTheme } from '../app/Theme';

/** Nice tick values from 0 to max: 0, 0.5, 1 … or 0, 1, 2 … about four steps. */
export function niceTicks(max: number): number[] {
  // (a top that is not a finite number above 0 has the one tick 0; never more than 12 ticks)
  if (!(max > 0) || !Number.isFinite(max)) return [0];
  const raw = max / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let k = 0; k <= 12 && k * step <= max + 1e-9; k++) out.push(Math.round(k * step * 1000) / 1000);
  return out;
}

/** The colour bar at the right of the axes: a thin upright bar with ticks, numbers and a title. */
export function ColourBar({ paint, range }: { paint: PairPaint; range: PaintRange }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const s = paint === 'x' ? Math.max(1, range.maxAbsX) : paint === 'y' ? Math.max(1, range.maxAbsY) : Math.max(1, range.maxLen);
  const lo = paint === 'direction' || paint === 'length' ? 0 : -s;
  const hi = paint === 'direction' ? 360 : s;
  const ticks = paint === 'direction' ? [0, 90, 180, 270, 360]
    : paint === 'length' ? niceTicks(s)
    : [-s, -s / 2, 0, s / 2, s];
  const title = paint === 'direction' ? 'direction of the stored pair'
    : paint === 'length' ? 'length of the stored pair'
    : `${paint} of the stored pair`;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const H = 200;
    c.width = 1; c.height = H;
    const g = c.getContext('2d');
    if (!g) return;
    for (let y = 0; y < H; y++) {
      const t = 1 - (y + 0.5) / H; // bottom = lo, top = hi
      const rgb = paint === 'direction' ? directionRGB(t * 360)
        : paint === 'length' ? sequentialRGB(t)
        : divergingRGB(t * 2 - 1);
      g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      g.fillRect(0, y, 1, 1);
    }
  }, [paint]);

  const pct = (v: number) => (1 - (v - lo) / (hi - lo)) * 100;
  return (
    <div className="cbar" aria-label={`Colour bar: ${title}, from ${fmtNum(lo)} to ${fmtNum(hi)}`}>
      <div className="cbar-bar">
        <canvas ref={ref} aria-hidden="true" />
        {ticks.map((v) => (
          <span key={v} className="cbar-tick" style={{ top: `${pct(v)}%` }}>
            <i aria-hidden="true" />
            {paint === 'direction' ? `${v}°` : fmtNum(v)}
          </span>
        ))}
      </div>
      <div className="cbar-title">{title}</div>
      {/* (a length near 0 is painted white; the dark page inverts it to black, Theme.tsx) */}
      {paint === 'direction' && <div className="cbar-note">{theme === 'dark' ? 'darker' : 'paler'} = length nearer 0</div>}
    </div>
  );
}

/** Legend inside the axes when relief or contours are on: what the height and the lines mean. */
export function ReliefLegend({ relief, contours, step }: { relief: Relief; contours: 'x' | 'y' | 'length' | 'direction' | null; step: number | null }) {
  const what = relief === 'length' ? 'length − 1' : relief === 'direction' ? 'direction ÷ 360' : relief;
  // the Möbius strip with relief is drawn as a band (SPEC 32): no grey mesh (it is inside), no height
  const band = useStore((s) => roundFlips(SHAPES[s.shapeId]) && s.reliefSize > 0);
  return (
    <div className="legend relief-legend">
      {relief !== 'none' && band && (
        <>
          <div className="legend-row"><span className="legend-swatch legend-swatch--surf" aria-hidden="true" />{relief === 'length' ? 'thickness = length; closed up where it is 0' : relief === 'direction' ? 'thickness = direction ÷ 360' : `thickness = how far ${relief} is from 0`}</div>
          <div className="legend-row"><span className="legend-swatch" aria-hidden="true" style={{ visibility: 'hidden' }} />the true strip runs down the middle of the band</div>
        </>
      )}
      {relief !== 'none' && !band && (
        <>
          <div className="legend-row"><span className="legend-swatch legend-swatch--wire" aria-hidden="true" />grey mesh: the true shape</div>
          <div className="legend-row"><span className="legend-swatch legend-swatch--surf" aria-hidden="true" />height above the grey mesh = {what}</div>
          {relief === 'direction' && (
            // SPEC 55: one storey up from 0° to 359°, then down again
            <div className="legend-row"><span className="legend-swatch legend-swatch--wall" aria-hidden="true"><svg width="18" height="10" viewBox="0 0 18 10"><path d="M1 1.5H9V8.5H17" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></span>wall: direction passes 360°, starts again at 0°</div>
          )}
        </>
      )}
      {contours === 'direction' && (
        // lines of equal direction (SPEC 53)
        step !== null && step <= 0 ? (
          <div className="legend-row">{noDirectionWords(step)}</div>
        ) : (
          <>
            <div className="legend-row">
              <span className="legend-swatch legend-swatch--contour" aria-hidden="true" />
              lines join positions with the same direction, {step ?? 30}° apart
            </div>
            <div className="legend-row">
              <span className="legend-swatch legend-swatch--heavy" aria-hidden="true" />heavier line: direction 0°
            </div>
          </>
        )
      )}
      {contours && contours !== 'direction' && (
        <>
          {step === 0 ? (
            <div className="legend-row">{contours} is the same at every position: no level lines</div>
          ) : (
          <div className="legend-row">
            <span className="legend-swatch legend-swatch--contour" aria-hidden="true" />
            lines join positions with the same {contours}, {fmtNum(step ?? 0.25)} apart
          </div>
          )}
          {/* the length = 1 line is only drawn when 1 is one of the levels (spacing 1 or less); with no
              level lines at all (step 0) there is no heavier one either */}
          {step !== 0 && (contours !== 'length' || !step || Math.abs(1 / step - Math.round(1 / step)) < 1e-9) && (
            <div className="legend-row">
              <span className="legend-swatch legend-swatch--heavy" aria-hidden="true" />heavier line: {contours === 'length' ? 'length = 1' : `${contours} = 0`}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Where count c sits on the multiplicity bar, 0 (bottom) … 1 (top): equal steps up to 12, else by
 *  its logarithm (the same as the colours, so 1, 2, 3 stay apart beside 99). */
function barPos(c: number, max: number): number {
  return max <= 12 ? (c - 0.5) / max : countPos(c, max);
}

/** The colour bar for paint "multiplicity": whole-number steps, light (1) to dark (the largest count
 *  away from the start / end line, which is grey and not on the bar). */
export function MarksBar({ ms, shape }: { ms: MarkSet | null; shape: ShapeInfo }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const max = ms ? ms.lineMax : 1;
  const title = storesWords(shape).here;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const H = 200;
    c.width = 1; c.height = H;
    const g = c.getContext('2d');
    if (!g) return;
    for (let y = 0; y < H; y++) {
      const t = 1 - (y + 0.5) / H;
      const n = max <= 12 ? Math.min(max, Math.floor(t * max) + 1) : Math.max(1, Math.min(max, Math.round(Math.exp(t * Math.log(max)))));
      const rgb = marksRGB(n, max);
      g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      g.fillRect(0, y, 1, 1);
    }
  }, [max]);
  return (
    <div className="cbar" aria-label={`Colour bar: ${title}, from 1 to ${max}`}>
      <div className="cbar-bar">
        <canvas ref={ref} aria-hidden="true" />
        {countTicks(max).map((v) => (
          <span key={v} className="cbar-tick" style={{ top: `${(1 - barPos(v, max)) * 100}%` }}>
            <i aria-hidden="true" />
            {v}
          </span>
        ))}
      </div>
      <div className="cbar-title">{title}</div>
      <div className="cbar-note">pale surface: none</div>
    </div>
  );
}

/** The legend for paint "multiplicity": what a line is, and the one-line notes of what is left out. */
export function MarksLegend({ ms, shape }: { ms: MarkSet; shape: ShapeInfo }) {
  const w = storesWords(shape);
  const rows: { key: string; sw?: string; dot?: string; text: string }[] = [];
  const max = ms.lineMax;
  if (ms.patterns.length) {
    rows.push({ key: 'line', sw: marksCSS(Math.min(2, max), max), text: `a line: where patterns ${w.verb}; its colour says how many (the bar at the right)` });
  } else if (!ms.dots.length) {
    rows.push({ key: 'none', text: `no pattern in the ${shape.noun} to count${ms.second || ms.zero ? ' (see below)' : ''}` });
  }
  // the start / end line (and ring): grey, named, left off the bar (it holds every pattern, whatever the list)
  startEndLabels(shape, ms).forEach((l, k) => {
    const ringOnly = !ms.patterns.length;
    rows.push({ key: `se${k}`, sw: ringOnly ? undefined : START_END_CSS, dot: ringOnly ? START_END_CSS : undefined, text: `grey: ${l.text} (left off the bar)` });
  });
  if (ms.dots.length) {
    rows.push({ key: 'dot', dot: marksCSS(Math.min(2, max), max), text: 'a ring on an edge: a point where a half number stores (1, 0) (and any whole number whose line crosses it); its colour says how many' });
    rows.push({ key: 'why', text: 'half numbers get points, not lines: across the strip a half number is times (2·s − 1), which is 1 only at one edge and −1 only at the other' });
  }
  if (ms.places.length > MANY_LINES) rows.push({ key: 'many', text: 'lines closer than a pixel run together: larger counts are drawn on top, lines of 1 faint' });
  if (ms.second) rows.push({ key: 'second', text: 'patterns with a second number other than 0 are left out: their places are spirals' });
  if (ms.zero) rows.push({ key: 'zero', text: `pattern 0 stores (1, 0) at every position: left out of the count` });
  return (
    <div className="legend marks-legend">
      {rows.map((r) => (
        <div key={r.key} className="legend-row">
          {r.sw ? <span className="legend-swatch marks-swatch" style={{ borderTopColor: r.sw }} aria-hidden="true" /> : null}
          {r.dot ? <span className="marks-ring" style={{ borderColor: r.dot }} aria-hidden="true" /> : null}
          {r.text}
        </div>
      ))}
    </div>
  );
}
