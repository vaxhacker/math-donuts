/* The 3D figure's paint, written straight into the paint picture's bytes: the same colours as
   paintRGB in src/core/colour.ts (the colour bar's maps), worked out without making an array per
   corner, so a repaint of a 960-step mesh stays well inside a frame. */

import { directionRGB, type PaintKind, type PaintScale } from '../core';

/** The direction wheel, one entry per half degree, read back from the shared wheel (same table). */
const PN = 720;
const WHEEL = new Uint8Array(PN * 3);
for (let k = 0; k < PN; k++) {
  const c = directionRGB((k + 0.5) / 2);
  WHEEL[k * 3] = c[0]; WHEEL[k * 3 + 1] = c[1]; WHEEL[k * 3 + 2] = c[2];
}
const DIV_NEG = [0x00, 0x72, 0xbd] as const;
const DIV_POS = [0xa2, 0x14, 0x2f] as const;
const SEQ: readonly (readonly [number, number, number])[] = [
  [0x35, 0x2a, 0x87], [0x0f, 0x5c, 0xdd], [0x14, 0x81, 0xd6], [0x06, 0xa4, 0xca],
  [0x2e, 0xb7, 0xa4], [0x87, 0xbf, 0x77], [0xd1, 0xbb, 0x59], [0xfe, 0xc8, 0x32], [0xf9, 0xfb, 0x0e],
];
const R2D = 180 / Math.PI;

/** Paint `count` corners holding (sx[k], sy[k]) into RGBA bytes (alpha left as it is). */
export function paintInto(paint: PaintKind, sx: Float32Array, sy: Float32Array, count: number, sc: PaintScale, out: Uint8Array): void {
  switch (paint) {
    case 'direction':
      for (let k = 0; k < count; k++) {
        const x = sx[k]!, y = sy[k]!, o = k * 4;
        const len = Math.sqrt(x * x + y * y);
        if (len < 1e-9) { out[o] = 255; out[o + 1] = 255; out[o + 2] = 255; continue; }
        const t = (Math.atan2(y, x) * R2D) / 360;
        let i = Math.floor((t - Math.floor(t)) * PN);
        i = i >= PN ? PN - 1 : i < 0 ? 0 : i;
        // (v + 0.5) | 0 is Math.round for the values here, which are never below 0
        const w = len < 1 ? Math.sqrt(len) : 1, q = i * 3;
        out[o] = (255.5 + (WHEEL[q]! - 255) * w) | 0;
        out[o + 1] = (255.5 + (WHEEL[q + 1]! - 255) * w) | 0;
        out[o + 2] = (255.5 + (WHEEL[q + 2]! - 255) * w) | 0;
      }
      return;
    case 'x':
    case 'y': {
      const src = paint === 'x' ? sx : sy, s = paint === 'x' ? sc.sX : sc.sY;
      for (let k = 0; k < count; k++) {
        const c = Math.max(-1, Math.min(1, src[k]! / s)), o = k * 4;
        const e = c < 0 ? DIV_NEG : DIV_POS, w = c < 0 ? -c : c;
        out[o] = (255.5 + (e[0] - 255) * w) | 0;
        out[o + 1] = (255.5 + (e[1] - 255) * w) | 0;
        out[o + 2] = (255.5 + (e[2] - 255) * w) | 0;
      }
      return;
    }
    case 'length':
      for (let k = 0; k < count; k++) {
        const x = sx[k]!, y = sy[k]!, o = k * 4;
        const c = Math.max(0, Math.min(1, Math.sqrt(x * x + y * y) / sc.sL)) * (SEQ.length - 1);
        const i = Math.min(SEQ.length - 2, Math.floor(c)), f = c - i;
        const a = SEQ[i]!, b = SEQ[i + 1]!;
        out[o] = (a[0] + 0.5 + (b[0] - a[0]) * f) | 0;
        out[o + 1] = (a[1] + 0.5 + (b[1] - a[1]) * f) | 0;
        out[o + 2] = (a[2] + 0.5 + (b[2] - a[2]) * f) | 0;
      }
  }
}
