import { describe, expect, it } from 'vitest';
import { paintRGB, type PaintKind } from '../core';
import { paintInto } from './paint';

describe('the 3D paint written into bytes', () => {
  it('gives the colour bar\'s colours (paintRGB) for every paint', () => {
    const N = 4000;
    const sx = new Float32Array(N), sy = new Float32Array(N);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < N; k++) { const r = k < 50 ? k / 40 : rnd() * 4; const a = rnd() * 7; sx[k] = r * Math.cos(a); sy[k] = r * Math.sin(a); }
    sx[0] = 0; sy[0] = 0;
    const sc = { sX: 3.2, sY: 2.5, sL: 4 };
    const out = new Uint8Array(N * 4);
    let worst = 0;
    for (const p of ['direction', 'x', 'y', 'length'] as PaintKind[]) {
      paintInto(p, sx, sy, N, sc, out);
      for (let k = 0; k < N; k++) {
        const c = paintRGB(p, sx[k]!, sy[k]!, sc);
        for (let q = 0; q < 3; q++) worst = Math.max(worst, Math.abs(out[k * 4 + q]! - c[q]!));
      }
    }
    // the same bytes, give or take one step where a length rounds the other way
    expect(worst).toBeLessThanOrEqual(1);
  });
});
