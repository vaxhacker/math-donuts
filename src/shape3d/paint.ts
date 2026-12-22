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

/* ---------------- the same paint worked out on the graphics card (SPEC 74.2) ----------------
   The stored pair is on the card as a picture of numbers (x, y and the length, one texel per mesh
   corner; card.ts); the card blends the PAIR between corners and over what one screen pixel covers, and only then
   turns it into a colour, for every pixel. A thin dark line between two corners is then a line, not
   a row of dots, and where the pattern is finer than the screen the pair averages towards (0, 0)
   and fades instead of flickering (paint Length shows the average length there). The colours are the same rule as paintInto above. */

/** The direction wheel as a row of bytes (RGBA), for the card. */
export function wheelBytes(): Uint8Array {
  const out = new Uint8Array(PN * 4);
  for (let k = 0; k < PN; k++) { out[k * 4] = WHEEL[k * 3]!; out[k * 4 + 1] = WHEEL[k * 3 + 1]!; out[k * 4 + 2] = WHEEL[k * 3 + 2]!; out[k * 4 + 3] = 255; }
  return out;
}
export const WHEEL_STEPS = PN;

const v3 = (c: readonly [number, number, number] | readonly number[]) => `vec3(${(c[0]! / 255).toFixed(5)}, ${(c[1]! / 255).toFixed(5)}, ${(c[2]! / 255).toFixed(5)})`;

/** GLSL: `vec3 pairPaint(vec2 uv)`, the paint's colour in linear light at a place of the paint
 *  picture. uKind: 0 direction, 1 x, 2 y, 3 length (QUAD_PAINTS order). uScale: sX, sY, sL. */
export const PAIR_PAINT_GLSL = `
uniform highp sampler2D tPair;
uniform sampler2D tWheel;
uniform int uKind;
uniform vec3 uScale;
varying vec2 vPairUv;
const vec3 PP_SEQ[${SEQ.length}] = vec3[${SEQ.length}](${SEQ.map(v3).join(', ')});
vec3 ppLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 pairPaint(vec2 uv) {
  vec4 at = texture2D(tPair, uv);
  vec2 p = at.xy;
  float len = length(p);
  vec3 c;
  if (uKind == 0) {
    if (len < 1e-9) return vec3(1.0);
    float t = fract(atan(p.y, p.x) / 6.283185307179586);
    vec3 wheel = texture2D(tWheel, vec2(t, 0.5)).rgb;
    float w = len < 1.0 ? sqrt(len) : 1.0;
    c = 1.0 + (wheel - 1.0) * w;
  } else if (uKind == 3) {
    // where one pixel covers many corners: the average of their lengths (at.z), not the length of
    // their average pair, which goes to 0 on a fine pattern and faded the paint
    vec2 size = vec2(textureSize(tPair, 0)), dx = dFdx(uv) * size, dy = dFdy(uv) * size;
    len = mix(len, at.z, clamp(0.5 * log2(max(1e-12, max(dot(dx, dx), dot(dy, dy)))), 0.0, 1.0));
    float q = clamp(len / uScale.z, 0.0, 1.0) * ${(SEQ.length - 1).toFixed(1)};
    int i = int(min(${(SEQ.length - 2).toFixed(1)}, floor(q)));
    c = mix(PP_SEQ[i], PP_SEQ[i + 1], q - float(i));
  } else {
    float q = clamp((uKind == 1 ? p.x / uScale.x : p.y / uScale.y), -1.0, 1.0);
    vec3 e = q < 0.0 ? ${v3(DIV_NEG)} : ${v3(DIV_POS)};
    c = 1.0 + (e - 1.0) * abs(q);
  }
  return ppLinear(c);
}
`;
