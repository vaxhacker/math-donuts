import { describe, expect, it } from 'vitest';
import { WAVE_AMP, WAVE_DOT_X, WAVE_FULL, WAVE_MID, waveBandPx, waveForm, waveFull, waveMove, waveScale, waveShift, waveShows, waveStartY, waveTransform } from './wave';
// (the core's index first: row.ts, ops.ts and presets.ts import one another, and load in order from it)
import './index';
import { ROW_AMOUNT_MAX } from './row';

/** The path's y at x (it is drawn left to right with straight pieces). */
function yAt(d: string, x: number): number {
  const pts = d.slice(1).split('L').map((p) => p.trim().split(' ').map(Number) as [number, number]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!;
    if (x >= x0 && x <= x1) return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  throw new Error(`x ${x} is past the path`);
}

describe('the wave on a row (SPEC 62.5)', () => {
  it('slid by its start, the path shows amount × cos(n × angle + start), for n above and below 0', () => {
    const W = 150;
    for (const n of [1, 3, -2, 2.5, -0.5]) {
      for (const start of [0, 45, 90, 200, 345]) {
        const f = waveForm(n, W);
        expect(f.kind).toBe('wave');
        const s = waveShift(n, start, W);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThan(f.period + 1e-9);
        for (const x of [0, 17, 75, 149]) {
          const angle = (x / W) * 360;
          const want = WAVE_MID - WAVE_AMP * Math.cos(((n * angle + start) * Math.PI) / 180);
          expect(yAt(f.d, x + s)).toBeCloseTo(want, 0);
        }
      }
    }
  });
  it('is drawn one wave too long, 12 points a wave at least', () => {
    const f = waveForm(4, 160);
    expect(f.period).toBe(40);
    const pts = f.d.slice(1).split('L');
    expect(Number(pts[pts.length - 1]!.split(' ')[0])).toBeCloseTo(200, 5);
    expect(pts.length).toBeGreaterThanOrEqual(12 * 5);
  });
  it('a wave narrower than 4 px is drawn as the band it fills (3 px on a screen of twice the pixels)', () => {
    expect(waveBandPx(1)).toBe(4);
    expect(waveBandPx(2)).toBe(3);
    expect(waveForm(39, 158).kind).toBe('wave');
    expect(waveForm(40, 158).kind).toBe('band');
    expect(waveForm(99, 158).kind).toBe('band');
    expect(waveShift(99, 90, 158)).toBeGreaterThanOrEqual(0);
  });
  it('number 0 is a level line at amount × cos(start)', () => {
    expect(waveForm(0, 100).kind).toBe('flat');
    expect(waveShift(0, 90, 100)).toBe(0);
    expect(waveScale(0, 1, 0)).toBe(1);
    expect(waveScale(0, 0.5, 180)).toBeCloseTo(-0.5, 9);
    expect(waveScale(0, 1, 90)).toBeCloseTo(0, 9);
    expect(waveScale(3, 0.5, 90)).toBe(0.5);
  });
  it('full height is the most an amount is by hand, so a row\'s own − and + move only its own wave', () => {
    expect(WAVE_FULL).toBe(ROW_AMOUNT_MAX);
    expect(waveFull(1)).toBe(3);
    expect(waveFull(3)).toBe(3);
    // an amount an operation made longer takes its place
    expect(waveFull(12)).toBe(12);
    // amount 1 is a third of full height whatever else is in the list (up to 3)
    expect(waveMove(3, 1, 0, 200, 1)).toBe(waveMove(3, 1, 0, 200, 3));
    expect(waveMove(3, 1, 0, 200, 3)).not.toBe(waveMove(3, 2, 0, 200, 3));
  });
  it('a list of small amounts only is drawn six times its largest high: 0.05 as 0.5 would be', () => {
    // the least amount by hand, 0.5, is a sixth of 3: from there down the tallest wave keeps that sixth
    expect(waveFull(0.5)).toBe(3);
    expect(waveFull(0.49)).toBeCloseTo(2.94, 9);
    expect(waveFull(0.05)).toBeCloseTo(0.3, 9);
    expect(waveMove(14.13, 0.05, 180, 200, 0.05)).toBe(waveMove(14.13, 0.5, 180, 200, 0.5));
    // a row half as large beside it is half as high, as anywhere else
    expect(waveMove(3, 0.025, 0, 200, 0.05)).toBe(waveMove(3, 0.25, 0, 200, 0.5));
    // an empty list, or amounts all 0: full height is 3 (nothing is divided by 0)
    expect(waveFull(0)).toBe(3);
    expect(waveStartY(0, 0, 0, 200, 0)).toBe(WAVE_MID);
  });
  it('the transform slides the path left and scales it about the middle line', () => {
    // x′ = x − shift; y′ = scale × y + middle × (1 − scale): the middle line stays where it is
    expect(waveTransform(0, 1)).toBe('matrix(1 0 0 1 0 0)');
    expect(waveTransform(12.5, 0.5)).toBe(`matrix(1 0 0 0.5 -12.5 ${WAVE_MID / 2})`);
    // number 3 in 300 px: one wave is 100 px; starts at 90° slides it a quarter wave
    expect(waveMove(3, 3, 90, 300, 3)).toBe('matrix(1 0 0 1 -25 0)');
    // a band does not slide, and is as high as its amount
    expect(waveMove(99, 1.5, 90, 200, 3)).toBe(`matrix(1 0 0 0.5 0 ${WAVE_MID / 2})`);
    // number 0: a level line at amount × cos(start), below the middle at 180°
    expect(waveMove(0, 3, 180, 200, 3)).toBe(`matrix(1 0 0 -1 0 ${WAVE_MID * 2})`);
  });
  it('the start dot rides the wave: at its top at 0°, on the middle line at 90°, at the bottom at 180°', () => {
    // number 0 is the same height all along, so the dot is exactly at amount × cos(start)
    expect(waveStartY(0, 3, 0, 200, 3)).toBe(WAVE_MID - WAVE_AMP);
    expect(waveStartY(0, 3, 90, 200, 3)).toBeCloseTo(WAVE_MID, 9);
    expect(waveStartY(0, 3, 180, 200, 3)).toBe(WAVE_MID + WAVE_AMP);
    expect(waveStartY(0, 1.5, 0, 200, 3)).toBe(WAVE_MID - WAVE_AMP / 2);
    // a wave: the dot is on the path where it stands (the path slid by the row's own shift)
    for (const [n, start] of [[3, 0], [1, 45], [-2, 200], [5, 345]] as const) {
      const f = waveForm(n, 200);
      const y = waveStartY(n, 3, start, 200, 3)!;
      expect(y).toBeCloseTo(yAt(f.d, WAVE_DOT_X + waveShift(n, start, 200)), 0);
    }
    // a band keeps its dot: there it reads the phase alone, amount × cos(phase)
    expect(waveStartY(99, 3, 0, 200, 3)).toBe(WAVE_MID - WAVE_AMP);
    expect(waveStartY(99, 3, 180, 200, 3)).toBe(WAVE_MID + WAVE_AMP);
    expect(waveStartY(99, 1, 0, 200, 3)).toBeCloseTo(WAVE_MID - WAVE_AMP / 3, 2);
  });
  it('says what a lane cannot draw: waves too fine, or a wave too low at the list\'s scale', () => {
    expect(waveShows(3, 1, 200, 3)).toBe('wave');
    expect(waveShows(99, 1, 200, 3)).toBe('fine');
    // 0.05 beside 1: under 1 px at full height 3; alone it is drawn a sixth of the lane high
    expect(waveShows(14.13, 0.05, 200, 1)).toBe('low');
    expect(waveShows(14.13, 0.05, 200, 0.05)).toBe('wave');
    expect(waveShows(98.83, 0.05, 200, 0.05)).toBe('fine');
    // amount 0 has no wave to call low
    expect(waveShows(3, 0, 200, 3)).toBe('wave');
  });
});
