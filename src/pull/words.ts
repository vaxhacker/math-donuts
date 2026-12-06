/* The plain sentences of "Pull a number out" (SPEC.md sections 20 and 21). Every case that is not
   clean is said honestly, with its reason. Words the reader sees: positions, pairs, degrees, "once
   round". No private words. */

import {
  fmtNum, fmtPair, fmtDeg, fmtCoord, lengthOf, directionOf, isWhole, patternName, amountName, fades, fadesTowards,
  add, ZERO, isHalf, numberJoins, notJoiningWords, stripLineNote, type Pair, type ShapeInfo, type Term,
} from '../core';
import { putIn, type Axis } from '../core/analyse';
import { landsOn, lineJoins, lineNumber, otherNumber, openForHalves, type TakeOutBlock, type TermAverage, type Turn } from '../core/pull';
import { coordAt, coordPlain, coordTick } from '../views/words';

const tiny = (p: Pair) => lengthOf(p) < 0.005;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Degrees as written in a sum: "64°", "−192°", "900°" (no wrapping at 360). */
export function deg(v: number): string {
  return `${fmtNum(v, 1)}°`;
}

/** A number inside a difference: negative ones in brackets, "1 − (−3)". */
const inSum = (v: number) => (v < 0 ? `(${fmtNum(v)})` : fmtNum(v));

/** "(1, 0), length 1 at 0°", or "(0, 0)". */
export function pairWords(p: Pair): string {
  const d = directionOf(p);
  if (tiny(p) || d === null) return '(0, 0)';
  return `${fmtPair(p)}, length ${fmtNum(lengthOf(p))} at ${fmtDeg(d)}`;
}

/** A pair, with (0, 0) for one too small to show. */
export const pairOrZero = (p: Pair): string => (tiny(p) ? '(0, 0)' : fmtPair(p));

/** What is pulled out, by name: "pattern 3"; going along the second coordinate of a shape that uses
 *  a second number, "second number 3". */
export function pulledName(shape: ShapeInfo, axis: Axis, k: number): string {
  return axis === 'v' && shape.m !== 'unused' ? `second number ${fmtNum(k)}` : `pattern ${fmtNum(k)}`;
}

/** "7 = 3 + 4", "−1 = 3 − 4", "11 = 3 + 2 × 4". */
export function aliasSum(n: number, k: number, N: number): string {
  const j = Math.round((n - k) / N);
  const sign = j < 0 ? '−' : '+';
  const times = Math.abs(j) === 1 ? `${N}` : `${Math.abs(j)} × ${N}`;
  return `${fmtNum(n)} = ${fmtNum(k)} ${sign} ${times}`;
}

/** "pattern 7", "pattern 7 and pattern 11", "pattern 5, pattern 7 and pattern 11". */
function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Where the line ends, in its own words: "at 360°" or "at the end". */
const atEnd = (shape: ShapeInfo, axis: Axis) => {
  const c = axis === 'u' ? shape.u : shape.v;
  return c.unit === '°' ? `at ${coordTick(c, c.max)}` : 'at the end';
};

/* ---------- the result ---------- */

export interface Verdict {
  /** The one plain sentence. */
  lead: string;
  /** The reasons, when the case is not clean. */
  notes: string[];
  /** True when the average is not an amount at all (the line does not join up, or does not go round). */
  notAmount: boolean;
}

export interface VerdictIn {
  shape: ShapeInfo;
  terms: Term[];
  axis: Axis;
  fixed: number;
  k: number;
  /** Every position on the line is averaged (otherwise N evenly spaced ones). */
  everyPosition: boolean;
  N: number;
  average: Pair;
}

/** Does the line go round a circle at all? (Out from the centre of a disc it does not.) */
export const lineGoesRound = (shape: ShapeInfo, axis: Axis): boolean => axis === 'u' || shape.m !== 'unused';

export function verdict(v: VerdictIn): Verdict {
  const { shape, terms, axis, fixed, k, everyPosition, N, average } = v;
  const c = axis === 'u' ? shape.u : shape.v;
  const held = axis === 'u' ? shape.v : shape.u;
  const noun = shape.noun;
  const name = pulledName(shape, axis, k);
  const Name = cap(name);
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const notes: string[] = [];
  const at = coordAt(held, fixed);

  if (!live.length) {
    return { lead: `Nothing is in the ${noun}: every position stores (0, 0), so the average is (0, 0).`, notes, notAmount: false };
  }

  // the line does not go round: no amounts along it at all
  if (!lineGoesRound(shape, axis)) {
    return {
      lead: `The average is ${pairWords(average)}. This is not an amount: going ${coordPlain(c)} the patterns do not go round a circle, they only grow or fade.`,
      notes: [`Pull a number out along a line ${coordPlain(held)} instead (the line through your position is chosen with "the line runs").`],
      notAmount: true,
    };
  }

  // once round the Möbius strip, away from its middle line, the line arrives on the other side: a half
  // number joins up there only across the middle line, so along this line its average is no amount
  if (openForHalves(shape, terms, axis, fixed, k)) {
    const halves = live.filter((t) => isHalf(lineNumber(t, axis)));
    const what = [...(isHalf(k) ? [`${fmtNum(k)}`] : []), ...halves.map((t) => patternName(shape, t))];
    return {
      lead: `Pulled for ${fmtNum(k)}: the average is ${pairWords(average)}. This is not an amount: the line does not close.`,
      notes: [
        stripLineNote(shape, axis, fixed) ?? '',
        `${cap(list(what))} ${what.length === 1 ? 'is a half number' : 'are half numbers'}: on this strip a half number joins up only across the middle line, coming back turned 180° on the other side, and this line never gets there. On the middle line itself (across 0.5) every half number stores (0, 0).`,
      ].filter(Boolean),
      notAmount: true,
    };
  }

  const kWhole = isWhole(k);
  const joins = lineJoins(shape, terms, axis, fixed, k);
  if (!joins || (c.wraps && !kWhole)) {
    const why: string[] = [];
    if (c.wraps && !kWhole) why.push(`${fmtNum(k)} is not whole, so turning back by ${fmtNum(k)} × the angle does not come back to where it started after once round`);
    // (on the Möbius strip's middle line a half number in the shape stores (0, 0): it joins up)
    const odd = live.filter((t) => (c.wraps && axis === 'u' ? !numberJoins(shape, lineNumber(t, axis)) : !isWhole(lineNumber(t, axis))));
    if (odd.length && c.wraps) why.push(`${list(odd.map((t) => patternName(shape, t)))} in the ${noun} is ${notJoiningWords(shape)}, so it does not join up at ${fmtCoord(c.min, c.unit)}`);
    if (odd.length && !c.wraps) why.push(`${list(odd.map((t) => patternName(shape, t)))} does not come back to where it started at the end of the line`);
    return {
      lead: `Pulled for ${fmtNum(k)}: the average is ${pairWords(average)}. This is not an amount: the line does not join up (${atEnd(shape, axis)} the turned-back pair is not back where it started).`,
      notes: why.length ? [why.map(cap).join('. ') + '.'] : [],
      notAmount: true,
    };
  }

  if (!c.wraps) notes.push(`Going ${coordPlain(c)} once counts as once round (360°).`);

  const own = live.filter((t) => lineNumber(t, axis) === k);
  const put = putIn(own, k, axis === 'u' ? 'n' : 'm');
  const aliases = everyPosition ? [] : landsOn(live, k, N, axis);
  const zero = tiny(average);

  let lead: string;
  if (own.length && lengthOf(put) > 1e-12) {
    if (zero) lead = `${Name} is in the ${noun}, but here the average is (0, 0).`;
    else lead = `${Name} is in the ${noun}: the average is ${pairWords(average)}.${aliases.length || fadesHere(shape, axis, k) || turnedOwn(own, axis).length ? '' : ' That is its amount.'}`;
  } else if (aliases.length) {
    lead = `${Name} is not in the ${noun}, but the average is ${pairWords(average)}.`;
  } else if (zero) {
    lead = `${Name} is not in the ${noun}: the average is (0, 0).`;
  } else {
    lead = `The average is ${pairWords(average)}.`;
  }

  if (aliases.length) {
    const names = aliases.map((t) => pulledName(shape, axis, lineNumber(t, axis)));
    const sums = aliases.map((t) => aliasSum(lineNumber(t, axis), k, N));
    notes.push(`With ${N} position${N === 1 ? '' : 's'}, ${list(names)} ${aliases.length === 1 ? 'looks' : 'look'} the same as ${name} (${sums.join(', ')}), so ${aliases.length === 1 ? 'its amount comes' : 'their amounts come'} out too.`);
  }
  if (own.length && fadesHere(shape, axis, k)) {
    const f = lengthOf(shape.pattern(k, 0, 0, fixed));
    const where = fadesTowards(shape);
    const full = shape.family === 'sphere' ? 'at the equator' : 'at the rim';
    notes.push(`On the ${noun} patterns fade towards ${where}, so this is its amount as it is at ${at} (amount × ${fmtNum(f)}); ${full} it would be the whole amount.`);
  }
  const turned = turnedOwn(own, axis);
  if (turned.length) {
    const t = turned[0]!;
    const factor = axis === 'u' ? shape.pattern(0, t.m, 0, fixed) : shape.pattern(t.n, 0, fixed, 0);
    const d = directionOf(factor);
    notes.push(`${cap(list(turned.map((q) => patternName(shape, q))))} also ${turned.length === 1 ? 'has' : 'have'} a ${axis === 'u' ? 'second' : 'first'} number, so at ${at} ${turned.length === 1 ? 'its share comes' : 'their shares come'} out turned${turned.length === 1 && d !== null ? ` by ${fmtDeg(d)}` : ''}: the average is the amount as it is on this line.`);
  }
  return { lead, notes, notAmount: false };
}

/* ---------- the result, as one line of formula (SPEC.md section 42) ---------- */

export interface ResultLine {
  /** Left of "=": "amount of pattern 3", "average for 2.5", "amount of pattern 3 × 0.7". */
  head: string;
  /** Right of "=": the pair ((0, 0) when too small to show). */
  pair: Pair;
  /** After the pair, behind ": ", or "": "length 1 at 0°", "not in the donut". */
  tail: string;
  notAmount: boolean;
}

/** The whole line as text: "amount of pattern 3 = (1, 0): length 1 at 0°". */
export const resultText = (r: ResultLine): string => `${r.head} = ${pairOrZero(r.pair)}${r.tail ? `: ${r.tail}` : ''}`;

/** The result in one line: what came out, as "name = pair", then the one thing to know about it. The
 *  reasons in full are `verdict` (the panel's maths). */
export function resultLine(v: VerdictIn): ResultLine {
  const { shape, terms, axis, fixed, k, everyPosition, N, average } = v;
  const c = axis === 'u' ? shape.u : shape.v;
  const noun = shape.noun;
  const name = pulledName(shape, axis, k);
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const pair = tiny(average) ? ZERO : average;
  const lenDir = (p: Pair) => {
    const d = directionOf(p);
    return tiny(p) || d === null ? '' : `length ${fmtNum(lengthOf(p))} at ${fmtDeg(d)}`;
  };
  const avgFor = `average for ${fmtNum(k)}`;
  if (!live.length) return { head: `amount of ${name}`, pair, tail: `nothing in the ${noun}`, notAmount: false };
  if (!lineGoesRound(shape, axis)) return { head: avgFor, pair, tail: 'not an amount: this line does not go round', notAmount: true };
  if (openForHalves(shape, terms, axis, fixed, k)) return { head: avgFor, pair, tail: 'not an amount: the line does not close', notAmount: true };
  if (!lineJoins(shape, terms, axis, fixed, k) || (c.wraps && !isWhole(k))) {
    return { head: avgFor, pair, tail: 'not an amount: the line does not join up', notAmount: true };
  }
  const own = live.filter((t) => lineNumber(t, axis) === k);
  const put = putIn(own, k, axis === 'u' ? 'n' : 'm');
  const aliases = everyPosition ? [] : landsOn(live, k, N, axis);
  const alsoOut = () => {
    const names = aliases.map((t) => pulledName(shape, axis, lineNumber(t, axis)));
    const sums = aliases.map((t) => aliasSum(lineNumber(t, axis), k, N));
    return `${list(names)} ${aliases.length === 1 ? 'comes' : 'come'} out too (${sums.join(', ')})`;
  };
  if (own.length && lengthOf(put) > 1e-12) {
    if (aliases.length) return { head: `average for ${name}`, pair, tail: alsoOut(), notAmount: false };
    if (tiny(average)) return { head: `amount of ${name}`, pair, tail: `it fades to (0, 0) at ${coordAt(axis === 'u' ? shape.v : shape.u, fixed)}`, notAmount: false };
    if (fadesHere(shape, axis, k)) {
      const f = lengthOf(shape.pattern(k, 0, 0, fixed));
      return { head: `amount of ${name} × ${fmtNum(f)}`, pair, tail: `it fades towards ${fadesTowards(shape)}`, notAmount: false };
    }
    const turned = turnedOwn(own, axis);
    if (turned.length === 1) {
      const t = turned[0]!;
      const d = directionOf(axis === 'u' ? shape.pattern(0, t.m, 0, fixed) : shape.pattern(t.n, 0, fixed, 0));
      if (d !== null) return { head: `amount of ${name}, turned by ${fmtDeg(d)}`, pair, tail: lenDir(average), notAmount: false };
    }
    if (turned.length) return { head: `amount of ${name}, turned`, pair, tail: lenDir(average), notAmount: false };
    return { head: `amount of ${name}`, pair, tail: lenDir(average), notAmount: false };
  }
  if (aliases.length) return { head: `average for ${name}`, pair, tail: `not in the ${noun}; ${alsoOut()}`, notAmount: false };
  if (tiny(average)) return { head: `amount of ${name}`, pair, tail: `not in the ${noun}`, notAmount: false };
  return { head: `average for ${name}`, pair, tail: lenDir(average), notAmount: false };
}

const fadesHere = (shape: ShapeInfo, axis: Axis, k: number) => fades(shape) && axis === 'u' && k !== 0;
const turnedOwn = (own: Term[], axis: Axis) => own.filter((t) => otherNumber(t, axis) !== 0);

/** One line saying why "Take pattern k out" is not offered. */
export function blockWords(b: TakeOutBlock, shape: ShapeInfo, axis: Axis, k: number): string {
  const c = axis === 'u' ? shape.u : shape.v;
  const name = pulledName(shape, axis, k);
  switch (b) {
    case 'no-close': return 'Not exact: once round this strip the line arrives on the other side of the middle line, so it does not close.';
    case 'not-whole': return `Only a whole number can be taken out exactly: ${fmtNum(k)} is not whole.`;
    case 'positions': return 'Taken out only when every position is averaged: with N positions other patterns can come out too.';
    case 'no-wrap': return `Taken out only along a line that wraps: going ${coordPlain(c)} nothing joins up by itself.`;
    case 'fades': return `Not exact on the ${shape.noun}: patterns fade towards ${fadesTowards(shape)}, so the average is not the whole amount.`;
    case 'other-number': return `Not exact here: something in the ${shape.noun} also has a ${axis === 'u' ? 'second' : 'first'} number, so this line sees it turned.`;
    case 'no-join': return 'Not exact: the line does not join up.';
    case 'nothing': return `Nothing to take out: ${name} is not in the ${shape.noun}.`;
  }
}

/** "1 × pattern 3, 2 × pattern 1". */
export function shelfWords(shape: ShapeInfo, items: { n: number; m: number; amount: Pair }[]): string {
  return items.map((t) => `${amountName(t.amount)} × ${patternName(shape, t)}`).join(', ');
}

/* ---------- the turn at your position ---------- */

/** "3 × 64° = 192°", "−3 × 64° = −192°". */
export const turnSum = (t: Turn): string => `${fmtNum(t.k)} × ${deg(t.A)} = ${deg(t.total)}`;

/** "2 × 360°", "360°". */
const circles = (n: number) => (n === 1 ? '360°' : `${n} × 360°`);

/**
 * The turn of step 2 at your position, as a sum (the steps table's numbers, row 2):
 * "3 × 64° = 192°";
 * "3 × 300° = 900° = 2 × 360° + 180°" (whole circles change nothing: the arc draws the 180°);
 * "3 × 120° = 360°: no change";
 * "−3 × 64° = −192°: forward by 192°".
 */
export function turnWords(t: Turn): string {
  const s = turnSum(t);
  if (t.total === 0) return `${s}: no change`;
  if (t.rest === 0) return `${s}${t.turns > 1 ? ` = ${circles(t.turns)}` : ''}: no change`;
  const whole = t.turns > 0 ? `${circles(t.turns)} + ${deg(t.rest)}` : '';
  if (!t.back) return `${s}: forward by ${whole || deg(t.rest)}`;
  return whole ? `${s} = ${whole}` : s;
}

/** The direction after the turn, worked out: "direction 94° − 192° = −98°";
 *  "direction 94°, no change"; "no direction: (0, 0) stays (0, 0)". */
export function directionWords(stored: Pair, t: Turn): string {
  const d0 = directionOf(stored);
  if (d0 === null || tiny(stored)) return 'no direction: (0, 0) stays (0, 0)';
  const d1 = Math.round(d0 * 10) / 10 % 360;
  if (t.rest === 0) return `direction ${deg(d1)}, no change`;
  const raw = Math.round((t.back ? d1 - t.rest : d1 + t.rest) * 10) / 10;
  return `direction ${deg(d1)} ${t.back ? '−' : '+'} ${deg(t.rest)} = ${deg(raw)}`;
}

/** The arc's name on the sheet: "back by 3 × 64° = 192°", with "(drawn as 180°)" when whole turns
 *  were left out of the drawing. */
export function arcWords(t: Turn): string {
  return `back by ${turnSum(t)}${t.turns > 0 ? ` (drawn as ${deg(t.rest)})` : ''}`;
}

/** The sheet's title, one line (its numbers are on the arc and in the steps table). */
export const SHEET_TITLE = 'Graph paper: one stored pair, turned back';

/* ---------- why it works: the table ---------- */

/** How many times something goes round as you go once round: "−2 times (twice, the other way)". */
function times(d: number): string {
  const a = Math.abs(d);
  const base = `${fmtNum(d)} ${a === 1 ? 'time' : 'times'}`;
  if (d >= 0) return base;
  return `${base} (${a === 1 ? 'once' : a === 2 ? 'twice' : `${fmtNum(a)} times`}, the other way)`;
}

/**
 * The middle column: what a term does after turning back by k × the angle.
 * "1 − 3 = −2 times (twice, the other way)"; "3 − 3 = 0 times: it stands still";
 * "7 − 3 = 4 times, but 4 positions catch it in the same place every time";
 * "2.5 − 3 = −0.5 times: it does not come back to where it started".
 */
export function goesRoundWords(n: number, k: number, N: number | null): string {
  const d = Math.round((n - k) * 1e6) / 1e6;
  const head = `${fmtNum(n)} − ${inSum(k)} =`;
  if (d === 0) return `${head} 0 times: it stands still`;
  if (!isWhole(d)) return `${head} ${fmtNum(d)} times: it does not come back to where it started`;
  if (N !== null && Math.round(d) % N === 0) return `${head} ${fmtNum(d)} times, but ${N} position${N === 1 ? '' : 's'} catch it in the same place every time`;
  return `${head} ${times(d)}`;
}

export interface WhyRow { id: string; name: string; round: string; average: string; survives: boolean }
export interface WhyTable { rows: WhyRow[]; more: string | null; total: string }

/** At most this many rows, then one line for the rest. */
export const WHY_ROWS = 8;

/** The table: one row per term, the ones that survive first, then by amount. */
export function whyTable(shape: ShapeInfo, axis: Axis, k: number, N: number | null, parts: TermAverage[], average: Pair): WhyTable {
  const all = parts.map((p) => ({
    p, survives: !tiny(p.average), size: lengthOf(p.term.amount),
  }));
  all.sort((a, b) => (a.survives === b.survives ? b.size - a.size : a.survives ? -1 : 1));
  const shown = all.slice(0, WHY_ROWS);
  const rest = all.slice(WHY_ROWS);
  const rows = shown.map(({ p, survives }) => ({
    id: p.term.id,
    name: `${amountName(p.term.amount)} × ${patternName(shape, p.term)}`,
    round: goesRoundWords(lineNumber(p.term, axis), k, N),
    average: pairOrZero(p.average),
    survives,
  }));
  let more: string | null = null;
  if (rest.length) {
    const sum = rest.reduce((s, r) => add(s, r.p.average), ZERO);
    more = rest.every((r) => !r.survives)
      ? `and ${rest.length} more, each averaging to (0, 0)`
      : `and ${rest.length} more, adding up to ${pairOrZero(sum)}`;
  }
  return { rows, more, total: pairOrZero(average) };
}
