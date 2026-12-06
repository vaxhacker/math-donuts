/* Direction colour wheel, ported from phaseRGB in ../donut-wave-lab/kit.js so that a direction has
   the same colour on both pages: OKLCH(L 0.76, C 0.12, hue 30° + direction), 720-step table. */

const PN = 720;
const LUT = new Uint8Array(PN * 3);

(function build() {
  const L = 0.76, Ch = 0.12;
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  const gam = (x: number) => {
    x = clamp01(x);
    return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };
  for (let k = 0; k < PN; k++) {
    const h = ((30 + (360 * k) / PN) * Math.PI) / 180;
    const a = Ch * Math.cos(h), b = Ch * Math.sin(h);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    LUT[k * 3] = Math.round(clamp01(gam(R)) * 255);
    LUT[k * 3 + 1] = Math.round(clamp01(gam(G)) * 255);
    LUT[k * 3 + 2] = Math.round(clamp01(gam(B)) * 255);
  }
})();

function index(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const t = deg / 360;
  const f = t - Math.floor(t);
  const i = Math.floor(f * PN);
  return i >= PN ? PN - 1 : i < 0 ? 0 : i;
}

/** [r, g, b] bytes 0–255 for a direction in degrees. Same colour for d and d + 360. */
export function directionRGB(deg: number): [number, number, number] {
  const i = index(deg) * 3;
  return [LUT[i]!, LUT[i + 1]!, LUT[i + 2]!];
}


/* ---------- colour maps for painting by a number (LOOK.md section 4) ---------- */

export type PaintKind = 'direction' | 'x' | 'y' | 'length';
type RGB3 = [number, number, number];

/** Diverging map for x and y: blue below 0, white at 0, red above (the page's x blue and error red). */
const DIV_NEG: RGB3 = [0x00, 0x72, 0xbd];
const DIV_POS: RGB3 = [0xa2, 0x14, 0x2f];
const WHITE: RGB3 = [255, 255, 255];

/** Sequential map for length: dark blue through green to yellow (stops of the usual technical map). */
const SEQ: RGB3[] = [
  [0x35, 0x2a, 0x87], [0x0f, 0x5c, 0xdd], [0x14, 0x81, 0xd6], [0x06, 0xa4, 0xca],
  [0x2e, 0xb7, 0xa4], [0x87, 0xbf, 0x77], [0xd1, 0xbb, 0x59], [0xfe, 0xc8, 0x32], [0xf9, 0xfb, 0x0e],
];

const lerp3 = (a: RGB3, b: RGB3, t: number): RGB3 => [
  Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t),
];

/** The diverging map at t in −1 … 1. */
export function divergingRGB(t: number): RGB3 {
  const c = Math.max(-1, Math.min(1, t));
  return c < 0 ? lerp3(WHITE, DIV_NEG, -c) : lerp3(WHITE, DIV_POS, c);
}

/** The sequential map at t in 0 … 1. */
export function sequentialRGB(t: number): RGB3 {
  const c = Math.max(0, Math.min(1, t)) * (SEQ.length - 1);
  const i = Math.min(SEQ.length - 2, Math.floor(c));
  return lerp3(SEQ[i]!, SEQ[i + 1]!, c - i);
}

/** The scale a paint uses: the largest value on the surface, at least 1. */
export interface PaintScale { sX: number; sY: number; sL: number }

/**
 * The colour (bytes) the 3D figure paints a position storing (x, y) with. Direction: the wheel,
 * fading to white as the length goes to 0. x, y: the diverging map, symmetric about 0 with the scale's
 * largest value at each end. Length: the sequential map from 0 to the largest length.
 */
export function paintRGB(paint: PaintKind, x: number, y: number, sc: PaintScale): RGB3 {
  switch (paint) {
    case 'direction': {
      const len = Math.hypot(x, y);
      if (len < 1e-9) return [255, 255, 255];
      const rgb = directionRGB((Math.atan2(y, x) * 180) / Math.PI);
      return lerp3(WHITE, rgb, Math.pow(Math.min(1, len), 0.5));
    }
    case 'x': return divergingRGB(x / sc.sX);
    case 'y': return divergingRGB(y / sc.sY);
    case 'length': return sequentialRGB(Math.hypot(x, y) / sc.sL);
  }
}
