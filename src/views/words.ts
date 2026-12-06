/* How the views name a shape's coordinates, in plain words (LOOK.md: never a bare letter). The letter
   stays in brackets after the words where it ties to the Position panel: "angle round the hole (A)". */

import { fmtCoord, fmtNum, isHalf, lengthOf, stripLineNote, spreadOn, type Coord, type Shape, type Term } from '../core';
import { factorise, isPrime } from '../core/primes';

/**
 * The small line a figure along the line through your position carries on the Möbius strip (SPEC
 * 26.3): once round you arrive on the other side of the middle line, so the line does not close; and,
 * when a half number is in the shape, where that shows. Null on every other line (another shape, the
 * line across the strip, the middle line itself).
 */
export function stripFoot(shape: Pick<Shape, 'family'>, terms: readonly Term[], axis: 'u' | 'v', fixed: number): string | null {
  const note = stripLineNote(shape, axis, fixed);
  if (!note) return null;
  // (round the white dot a half number is spread like any other, SPEC 58, 60)
  const half = !spreadOn() && terms.some((t) => isHalf(t.n) && lengthOf(t.amount) > 1e-12);
  return half ? `${note} Whole numbers end where they started anyway; a half number ends turned round (x and y the other way at 360°): that jump is the other side of the middle line.` : note;
}

const letter = (c: Coord) => c.short.length === 1;

/** Capital first letter, for a coordinate name that starts a sentence. */
export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The words without "angle" or "distance": "round the hole", "across", "out from the centre". */
export function coordPlain(c: Coord): string {
  let s = c.name.replace(/^(angle|distance) /, '');
  if (s.startsWith('from ')) s = 'out ' + s;
  return s;
}

/** "angle round the hole (A)" or "distance across". */
export function coordTitle(c: Coord): string {
  return letter(c) ? `${c.name} (${c.short})` : c.name;
}

/** Going along it: "going round the hole", "going across". */
export function coordGoing(c: Coord): string {
  return `going ${coordPlain(c)}`;
}

/** Axis label with its unit: "angle round the hole (A), degrees" or "distance across, 0 to 1". */
export function coordAxis(c: Coord): string {
  const unit = c.unit === '°' ? 'degrees' : `${c.min} to ${c.max}`;
  return `${coordTitle(c)}, ${unit}`;
}

/** A value with its words: "108° round the tube", "0.7 out from the centre". */
export function coordAt(c: Coord, v: number): string {
  return `${fmtCoord(v, c.unit)} ${coordPlain(c)}`;
}

/** Tip row name and value: ["round the hole", "64°"]. */
export function coordRow(c: Coord, v: number): { name: string; value: string } {
  return { name: coordPlain(c), value: fmtCoord(v, c.unit) };
}

/** Tick values for a coordinate axis. */
export function coordTicks(c: Coord): number[] {
  const span = c.max - c.min;
  const step = c.unit === '°' ? (span >= 360 ? 90 : 45) : 0.25;
  const out: number[] = [];
  for (let t = c.min; t <= c.max + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/** Tick text for a coordinate value (an axis end at 360 reads "360°", not "0°"). */
export function coordTick(c: Coord, v: number): string {
  return c.unit === '°' ? `${fmtNum(v, 1)}°` : fmtNum(v);
}

/** One press of an arrow key: 5° or 0.05. */
export function coordStep(c: Coord): number {
  return c.unit === '°' ? 5 : 0.05;
}

/** Plain tick text for a value axis: "0.5", "−2". */
export function fmtTick(v: number): string {
  const r = Math.round(v * 100) / 100;
  if (r === 0) return '0';
  return (r < 0 ? '−' : '') + String(Math.abs(r));
}

/** Several coordinate values in a sentence: "20°, 140°, 260°", or the first eight "and 89 more". */
export function coordList(c: Coord, ts: number[], most = 8): string {
  const shown = ts.slice(0, most).map((t) => coordTick(c, t)).join(', ');
  return ts.length > most ? `${shown} and ${ts.length - most} more` : shown;
}

/* ---------- whole numbers: primes and their factors (the shared ones in src/core/primes.ts) ---------- */

/** The primes making up n (n ≥ 2), smallest first, with repeats: 91 → [7, 13], 64 → [2, 2, 2, 2, 2, 2]. */
export const primeFactors = (n: number): number[] => factorise(Math.abs(Math.round(n)));

export const isPrimeNum = (n: number): boolean => isPrime(n);

/** A whole number in words for a data tip: "97, a prime", "91 = 7 × 13", "−91 = −(7 × 13)", "1", "0". */
export function wholeWords(k: number): string {
  const a = Math.abs(k), s = fmtNum(k);
  if (a < 2 || !Number.isInteger(a)) return s;
  const f = primeFactors(a);
  if (f.length === 1) return k > 0 ? `${s}, a prime` : `${s}, minus a prime`;
  const prod = f.map((p) => fmtNum(p)).join(' × ');
  return k > 0 ? `${s} = ${prod}` : `${s} = −(${prod})`;
}

