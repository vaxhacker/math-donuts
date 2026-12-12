/* The wave on each row of the list (SPEC 62.5). Pure, no DOM.

   A row's lane shows its x once round: amount × cos(n × angle + starts at), angle 0° to 360° left to
   right, so number n shows n waves. The path is built once for a number and a width, at full height
   and one wave too long; the amount is then a vertical scale and "starts at" a slide to the left of
   less than one wave, given to the page as one transform, so a Run moves the lanes without building a
   path again.

   Full height is a fixed amount (the most an amount is by hand), not the largest amount in the list:
   − and + on a row's amount make that row's own wave shorter or taller and leave every other wave as
   it is. Only an amount past it (after an operation) takes its place; and a list of small amounts
   only (every one under the least step by hand, 0.5: typed, or a scene's 0.05) is drawn six times
   its largest amount high, so its waves are not flat lines.

   Where one wave would be narrower than `bandPx` screen pixels the single waves cannot be told apart:
   the lane draws the band they fill instead (the rule of views/trace.ts), which does not slide. */

/** The lane's height (px) and the half-height of a wave at full height. */
export const WAVE_H = 24;
export const WAVE_MID = WAVE_H / 2;
// (3 px of headroom: a wave of full height stands clear of the rule over its row)
export const WAVE_AMP = WAVE_H / 2 - 3;

/** The amount a wave of full height stands for: the most an amount is by hand (core/row.ts). */
export const WAVE_FULL = 3;
/** The least share of full height the list's tallest wave is drawn at: a sixth, which is what the
 *  least amount by hand (0.5) has of 3. */
export const WAVE_LEAST = 1 / 6;
/** The same for a list whose largest amount is `most`: 3 whatever the list; that amount itself once
 *  it is past 3; and where it is under 0.5, six times it (so the tallest wave never stands lower
 *  than a sixth of the lane: 0.05 is drawn as 0.5 would be). The three meet where they change. */
export function waveFull(most: number): number {
  if (most > WAVE_FULL) return most;
  if (most > 1e-9 && most < WAVE_FULL * WAVE_LEAST) return most / WAVE_LEAST;
  return WAVE_FULL;
}

/** Below this many pixels a wave the lane draws the band (3 on a screen of twice the pixels). */
export const waveBandPx = (dpr: number): number => (dpr >= 2 ? 3 : 4);

export interface WaveForm {
  /** 'wave' slides with "starts at"; 'flat' (number 0) is a level line, its height amount × cos(start);
   *  'band' is the band too fine a wave fills. */
  kind: 'wave' | 'flat' | 'band';
  /** The path, in the lane's pixels (0 … width across, 0 … WAVE_H down), at full height. */
  d: string;
  /** The band's two edges (kind 'band' only). */
  edge: string;
  /** Pixels for one wave (0 for 'flat'). */
  period: number;
}

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

/** The most points a lane's path has for each px of its width (plus 64). */
export const WAVE_POINTS_PER_PX = 4;

/** The lane's path for number `n` across `width` px. */
export function waveForm(n: number, width: number, bandPx = 4): WaveForm {
  const W = Math.max(1, width);
  const top = WAVE_MID - WAVE_AMP, bottom = WAVE_MID + WAVE_AMP;
  const k = Math.abs(n);
  if (k < 1e-9) return { kind: 'flat', d: `M0 ${f2(top)}H${f2(W)}`, edge: '', period: 0 };
  const P = W / k;
  if (P < bandPx) {
    return { kind: 'band', d: `M0 ${f2(top)}H${f2(W)}V${f2(bottom)}H0Z`, edge: `M0 ${f2(top)}H${f2(W)}M0 ${f2(bottom)}H${f2(W)}`, period: P };
  }
  // 12 points a wave at least, and no more than 2 px apart (a slow wave stays round); and never more
  // points than WAVE_POINTS_PER_PX for each px of the lane, however slow the wave (one wave of a
  // slow one is many lanes long: its points are then further apart, where it is all but straight)
  const end = W + P;
  const step = Math.max(Math.min(P / 12, 2), end / (WAVE_POINTS_PER_PX * W + 64));
  const count = Math.ceil(end / step);
  let d = '';
  for (let i = 0; i <= count; i++) {
    const x = Math.min(end, i * step);
    const y = WAVE_MID - WAVE_AMP * Math.cos((2 * Math.PI * x) / P);
    d += (i ? 'L' : 'M') + f2(x) + ' ' + f2(y);
  }
  return { kind: 'wave', d, edge: '', period: P };
}

/** How far (px) the path is slid to the left so that it shows cos(n × angle + start): 0 … one wave. */
export function waveShift(n: number, startDeg: number, width: number): number {
  const k = Math.abs(n);
  if (k < 1e-9 || width <= 0) return 0;
  const P = width / k;
  const f = ((startDeg / 360) * Math.sign(n)) % 1;
  return (f < 0 ? f + 1 : f) * P;
}

/** The vertical scale of the path: the amount as a share of full height; for number 0 the level
 *  line's height, amount × cos(start) (below the middle when that is below 0). */
export function waveScale(n: number, share: number, startDeg: number): number {
  if (Math.abs(n) < 1e-9) return share * Math.cos((startDeg * Math.PI) / 180);
  return share;
}

/** The lane's moving part as one SVG transform: slid `shift` px to the left, and `scale` of full
 *  height about the middle line. */
export function waveTransform(shift: number, scale: number): string {
  return `matrix(1 0 0 ${f2(scale)} ${f2(-shift)} ${f2(WAVE_MID * (1 - scale))})`;
}

/** Is a wave of number `n` too fine for a lane `width` px wide (it is drawn as a band)? */
const tooFine = (n: number, width: number, bandPx: number): boolean => width > 0 && Math.abs(n) > 1e-9 && width / Math.abs(n) < bandPx;

/** A row's transform: number `n`, an amount of length `len` that starts at `startDeg`, in a lane
 *  `width` px wide, in a list whose largest amount is `most`. A band does not slide. */
export function waveMove(n: number, len: number, startDeg: number, width: number, most: number, bandPx = 4): string {
  const share = len / waveFull(most);
  return waveTransform(tooFine(n, width, bandPx) ? 0 : waveShift(n, startDeg, width), waveScale(n, share, startDeg));
}

/** The dot that marks where a row's wave starts, at the lane's left end: its radius, and how far in
 *  from the end its middle stands (so that the lane's edge does not cut it). */
export const WAVE_DOT_R = 2.5;
export const WAVE_DOT_X = 3;

/** The phase dot's height in the lane (px): the wave's own value there, amount × cos(n × angle +
 *  phase) at `WAVE_DOT_X` px in. It rides the wave as the phase changes: at the top at 0°, on the
 *  middle line at 90°, at the bottom at 180°. On a band (waves too fine to draw one by one) it is
 *  amount × cos(phase): the same reading of the phase, with no single wave to sit on. */
export function waveStartY(n: number, len: number, startDeg: number, width: number, most: number, bandPx = 4): number | null {
  if (width <= 0) return null;
  const share = len / waveFull(most);
  const deg = (tooFine(n, width, bandPx) ? 0 : n * (WAVE_DOT_X / width) * 360) + startDeg;
  return Math.round((WAVE_MID - WAVE_AMP * share * Math.cos((deg * Math.PI) / 180)) * 100) / 100;
}

/** What a lane can show of a row: 'wave'; 'fine' where its waves are too fine to draw one by one
 *  (the band they fill is drawn); 'low' where it is under 1 px high at the list's scale (a level
 *  line is all that shows). The lane says so in words for the last two. */
export function waveShows(n: number, len: number, width: number, most: number, bandPx = 4): 'wave' | 'fine' | 'low' {
  if (len > 1e-9 && WAVE_AMP * (len / waveFull(most)) < 1) return 'low';
  return tooFine(n, width, bandPx) ? 'fine' : 'wave';
}
