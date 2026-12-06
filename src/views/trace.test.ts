import { describe, expect, it } from 'vitest';
import { bandPath, tooFine, wavePath } from './trace';

const pts = (d: string) => (d.match(/[ML]/g) ?? []).length;

describe('drawing a fast wave', () => {
  it('a line keeps at most four points a pixel column, and its highest and lowest', () => {
    const n = 1165, px = new Float64Array(n), py = new Float64Array(n);
    for (let i = 0; i < n; i++) { px[i] = (i / (n - 1)) * 100; py[i] = 50 + 40 * Math.sin((2 * Math.PI * 97 * i) / (n - 1)); }
    const d = wavePath(px, py);
    expect(pts(d)).toBeLessThanOrEqual(4 * 101 + 1);
    const ys = [...d.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeCloseTo(10, 0);
    expect(Math.max(...ys)).toBeCloseTo(90, 0);
    // a slow wave keeps every point
    expect(pts(wavePath([0, 3, 6, 9], [1, 2, 3, 4]))).toBe(4);
    // NaN breaks the line
    expect((wavePath([0, 3, 6, 9], [1, NaN, 3, 4]).match(/M/g) ?? []).length).toBe(2);
  });
  it('the band covers the whole range a wave fills, over one wave round each column', () => {
    const n = 1165, px = new Float64Array(n), py = new Float64Array(n);
    for (let i = 0; i < n; i++) { px[i] = (i / (n - 1)) * 300; py[i] = 50 + 40 * Math.sin((2 * Math.PI * 97 * i) / (n - 1)); }
    const d = bandPath(px, py, Math.ceil(300 / 97));
    const ys = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].filter((m) => Number(m[1]) > 10 && Number(m[1]) < 290).map((m) => Number(m[2]));
    // every column reaches (nearly) the top and the bottom: no slow pattern in the band itself
    expect(Math.max(...ys.slice(0, ys.length / 2))).toBeLessThan(12);
    expect(Math.min(...ys.slice(ys.length / 2))).toBeGreaterThan(88);
    expect(tooFine(300, 97)).toBe(true);
    expect(tooFine(1300, 97)).toBe(false);
  });
});
