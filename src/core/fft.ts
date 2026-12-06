/* The fast transform, shared: the sound uses it to find a trace's harmonics, the figures use it to
   read every amount back from one pass over the positions. Pure, no DOM.

   A trip of N evenly spaced pairs holds whole numbers k: amount k is the average of the pairs, each
   turned back by k × (how far round, as an angle). Worked out for every k at once. */

export const isPow2 = (n: number): boolean => n >= 2 && (n & (n - 1)) === 0;

/** The smallest power of two at or above n (at least 2). */
export function nextPow2(n: number): number {
  let p = 2;
  while (p < n) p <<= 1;
  return p;
}

/**
 * In place, n a power of two: re/im become sum over j of (re[j] + i im[j]) × cis(sign × 360° × k j / n).
 * sign −1 finds harmonics; sign +1 builds a wave back from them. No 1/n either way.
 */
export function fft(re: Float64Array, im: Float64Array, sign: 1 | -1): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]!; re[i] = re[j]!; re[j] = t;
      t = im[i]!; im[i] = im[j]!; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi;
        re[a] = re[a]! + xr; im[a] = im[a]! + xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

export interface Bins { k0: number; x: Float64Array; y: Float64Array }

/**
 * Amounts for every whole number k from kMin to kMax, from ONE pass over N pairs (x[i], y[i]) taken
 * at angles a0 + i × step (degrees): amount k = (1/N) Σ pair_i × cis(−k × angle_i).
 * When N × step is a whole trip (360°) or half of one, and N is a power of two, this is a fast
 * transform; otherwise a plain sum whose turns come from a table (no cos or sin per term).
 */
export function amountsFromSamples(x: ArrayLike<number>, y: ArrayLike<number>, a0: number, step: number, kMin: number, kMax: number): Bins {
  const N = x.length;
  const K = kMax - kMin + 1;
  const ox = new Float64Array(Math.max(0, K)), oy = new Float64Array(Math.max(0, K));
  if (N === 0 || K <= 0) return { k0: kMin, x: ox, y: oy };
  const D = Math.PI / 180;
  const trip = N * step;
  // the size of the transform: N for a whole trip, 2N (the second half empty) for half a trip
  const M = Math.abs(trip - 360) < 1e-9 ? N : Math.abs(trip - 180) < 1e-9 ? 2 * N : 0;
  if (M && isPow2(M) && 2 * Math.max(Math.abs(kMin), Math.abs(kMax)) < M) {
    const re = new Float64Array(M), im = new Float64Array(M);
    for (let i = 0; i < N; i++) { re[i] = x[i]!; im[i] = y[i]!; }
    fft(re, im, -1);
    for (let j = 0; j < K; j++) {
      const k = kMin + j;
      const b = ((k % M) + M) % M;
      // the first sample sits at angle a0, not 0: turn back by k × a0 as well
      const c = Math.cos(-k * a0 * D), s = Math.sin(-k * a0 * D);
      const r = re[b]!, q = im[b]!;
      ox[j] = clean((r * c - q * s) / N);
      oy[j] = clean((r * s + q * c) / N);
    }
    return { k0: kMin, x: ox, y: oy };
  }
  // plain: per k, the turn from one sample to the next is cis(−k × step), applied by multiplying
  for (let j = 0; j < K; j++) {
    const k = kMin + j;
    const wr = Math.cos(-k * step * D), wi = Math.sin(-k * step * D);
    let cr = Math.cos(-k * a0 * D), ci = Math.sin(-k * a0 * D);
    let sx = 0, sy = 0;
    for (let i = 0; i < N; i++) {
      if ((i & 127) === 0 && i) { cr = Math.cos(-k * (a0 + i * step) * D); ci = Math.sin(-k * (a0 + i * step) * D); }
      const px = x[i]!, py = y[i]!;
      sx += px * cr - py * ci;
      sy += px * ci + py * cr;
      const nr = cr * wr - ci * wi;
      ci = cr * wi + ci * wr;
      cr = nr;
    }
    ox[j] = clean(sx / N);
    oy[j] = clean(sy / N);
  }
  return { k0: kMin, x: ox, y: oy };
}

const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
