/* Number formats used on screen: at most 2 decimals, trailing zeros stripped, the real minus sign
   (U+2212), never "−0". Angles: degrees with "°", at most 1 decimal. */

const MINUS = '−';

function strip(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

function signed(s: string): string {
  if (/^-0(\.0*)?$/.test(s)) return '0';
  return s.startsWith('-') ? MINUS + s.slice(1) : s;
}

export function fmtNum(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return '–';
  // (toFixed writes 1e21 and more with an exponent: the zeros are stripped from the part before it,
  // never from the exponent, "2.81e+30")
  if (Math.abs(v) >= 1e21) {
    const [m, e] = v.toExponential(decimals).split('e');
    return `${signed(strip(m!))}e${e}`;
  }
  return signed(strip(v.toFixed(decimals)));
}

/** Degrees, at most one decimal: "22.5°". 359.97 rounds to "0°". */
export function fmtDeg(d: number): string {
  let r = Math.round(d * 10) / 10;
  if (r >= 360) r -= 360;
  return fmtNum(r, 1) + '°';
}

export function fmtPair(p: { x: number; y: number }): string {
  return `(${fmtNum(p.x)}, ${fmtNum(p.y)})`;
}

/** A coordinate value with its unit: "64°" or "0.6". */
export function fmtCoord(v: number, unit: '°' | ''): string {
  return unit === '°' ? fmtDeg(v) : fmtNum(v);
}
