/* The left part of the maths box (SPEC.md sections 33.2, 67): one row for each setting chosen in the
   tool strip, in the strip's order, each labelled by the setting whose maths it shows: SHAPE (what a
   place is, and what the shape itself does to a wave), SPREAD (the angle a number gets at a place),
   PAINT, RELIEF, MEASURE.

   A row is one line: the setting's name, the option chosen, then what it does in plain words (a
   formula after the words only where it is one a reader without trigonometry can follow), then the
   word "maths", which shows that the row can be pressed: pressing it puts that setting's maths in
   full in the box's right part (in the form of a panel's maths: the formula, the numbers, then the
   adjustments as short rows). Beside each row, under the heading "At the white dot", the same thing
   worked with the white dot's numbers, and for the first number of the list where it is worked for
   one number; these cells stand in the box's right part while nothing else is shown there, so no half
   of the box is empty. The words are written to fit their line (a line is never left to end in "…"
   at 1512 px or wider).

   Every formula here is read from the code that draws the picture: a number's pair from
   src/core/formula.ts (held to src/core/shapes.ts by its tests), the paints from src/shape3d/paint.ts
   and the engine's scales (useFigFacts), relief from src/shape3d/relief.ts (section 32 on the
   strip), multiplicity from src/core/marks.ts and src/shape3d/lookup.ts (the same lookup the data
   tip uses), the measures from src/core/measure.ts through useMeasure().

   The numbers are the white dot's, whatever is being measured ("At the white dot" means that and
   nothing else). Speed (section 18): they are read through useSlowDot (at most 20 times a second
   while the dot is dragged); each row is its own component. */

import { useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  SHAPES, storedPair, cis, fmtNum, fmtPair, fmtDeg, fmtCoord, lengthOf, directionOf, roundFlips, fades, fadesTowards, isHalf, countOf, readBetween,
  loopTurns, STEPS_RULE_WORDS, PIT_RULE_WORDS, type Coord, type ShapeInfo, type Term,
} from '../core';
import { patternFormulaOf, printPattern, printExpr, plain, isZeroTerm, patternFactor, termAt, fmtAngle, needsTurnsOff, lessTurns, evaluate, type Tok } from '../core/formula';
import { spreadDefText, spreadGNow, CROSS_DEG, SPREAD_WORDS, type DotSpread, type Spread } from '../core/rings';
import { spreadLabel } from '../core/spreads';
import { contourQuantity } from '../core/analyse';
import { DIR_NO_WAY, DIR_ONE_WAY } from '../core/contour';
import { markKey, markSet, nearestPlace, nearestDot, storesWords, fracWords, HALF_DOTS_WORDS, type MarkSet } from '../core/marks';
import { useStore, useSpreadKey, type Paint, type Relief } from '../store';
import { useSlowDot } from '../ui/SlowLive';
import { useMeasure } from '../shape3d/Measure';
import { reliefValue, reliefPush, RELIEF_LIMIT, RELIEF_STEP, RELIEF_HOLD, RELIEF_AXIS_HOLD, reliefHeld, reliefCapText, axisDistance } from '../shape3d/relief';
import { CONTOUR_LINES, MANY_LINES, QUAD_PAINTS } from '../shape3d/engine';
import { NEAR, placeValue } from '../shape3d/lookup';
import { Fx, type FxLine } from '../ui/Fx';
import { useFigFacts } from './figFacts';
import { useMathsBox, MathsNotes } from './panelMaths';
import { useTheme } from './Theme';

const MINUS = '−';
const signedDeg = (v: number) => {
  const s = fmtNum(Math.abs(v), 1) + '°';
  return s === '0°' ? s : (v < 0 ? MINUS : '+') + s;
};
/** "(−0.1)" in a product, "0.59" alone. */
const par = (v: number, d = 2) => (v < 0 ? `(${fmtNum(v, d)})` : fmtNum(v, d));

/** Printed pieces as React: the reader's numbers bold, powers raised. */
export function Toks({ toks }: { toks: Tok[] }): JSX.Element {
  return <>{toks.map((k, i) => (k.t === 'txt' ? k.s : k.t === 'n' ? <b key={i} className="fx-n">{k.s}</b> : <sup key={i} className="fn-sup"><Toks toks={k.toks} /></sup>))}</>;
}

/** The first row of the list with an amount: the number a row's example is worked for. None while
 *  the list is empty (then no example is shown for a number). */
const firstRow = (terms: Term[]): Term | null => terms.find((t) => !isZeroTerm(t)) ?? null;

/** The place every row's numbers are for. */
const WHO = 'white dot';

/** A worked example is one line (about 600 px at 1512 px, 6 px a character): longer than this many
 *  characters, its shorter form is written. */
const WORKED_CHARS = 96;

/** The colours the page shows, by theme: the dark page is the light one inverted (dark.css), so what
 *  is white there is black here, and the length scale runs the other way. */
const COLOURS = {
  light: { zero: 'white', above: 'red', lengthLow: 'dark blue', lengthHigh: 'yellow' },
  dark: { zero: 'black', above: 'pink', lengthLow: 'pale', lengthHigh: 'dark' },
} as const;
type Colours = (typeof COLOURS)[keyof typeof COLOURS];

/* ---------------- one number, with the white dot's numbers ---------------- */

/** "number 1 stores (cos(1·64°), sin(1·64°)) = (0.44, 0.9)", with the length factor where the shape
 *  has one (the row's maths in full: one number alone, before its amount). */
function numberAt(shape: ShapeInfo, t: Pick<Term, 'n' | 'm'>, u: number, v: number): { toks: Tok[]; text: string } {
  const f = patternFormulaOf(shape);
  const m = shape.m === 'unused' ? 0 : t.m;
  const env = { shape, u, v, n: t.n, m };
  const ang = printExpr(f.angle, env);
  const factor = patternFactor(f, t.n);
  const fac: Tok[] = factor ? [...(factor.k === 'add' || factor.k === 'sub' ? [{ t: 'txt' as const, s: '(' }, ...printExpr(factor, env), { t: 'txt' as const, s: ')' }] : printExpr(factor, env)), { t: 'txt', s: '·' }] : [];
  const p = shape.pattern(t.n, m, u, v);
  const name = m !== 0 ? `number (${fmtNum(t.n)}, ${fmtNum(m)})` : `number ${fmtNum(t.n)}`;
  const toks: Tok[] = [{ t: 'txt', s: `${name} alone stores ` }, ...fac, { t: 'txt', s: '(cos(' }, ...ang, { t: 'txt', s: '), sin(' }, ...ang, { t: 'txt', s: `)) = ${fmtPair(p)}` }];
  return { toks, text: plain(toks) };
}

/** The coordinates of a position: "A = 64°, B = 108°". */
const where = (shape: ShapeInfo, u: number, v: number) => `${shape.u.short} = ${fmtCoord(u, shape.u.unit)}, ${shape.v.short} = ${fmtCoord(v, shape.v.unit)}`;

/** A coordinate's letter with its plain words: "A round the hole"; the flat sheet's are words already. */
const coordWords = (c: Coord): string => (c.short === c.plain ? c.plain : `${c.short} ${c.plain}`);

/* ---------------- multiplicity at a position (the lookup) ---------------- */

export interface MultAt {
  /** How many counted numbers store (1, 0) there. */
  count: number;
  /** How many numbers are counted (amount not 0, second number 0, not the number 0). */
  total: number;
  /** The line or edge point the position is on (within 1.5° round, as the data tip), or null. */
  on: string | null;
  onLong: string | null;
  /** Each counted number with the pair it stores there, those that store (1, 0) first. */
  rows: { n: number; pair: { x: number; y: number }; yes: boolean }[];
}

/** The same lookup as the data tip (src/shape3d/lookup.ts): the nearest line within 1.5°, or the
 *  nearest edge point of a half number on the strip; every counted number looked up there. */
export function multAt(shape: ShapeInfo, ms: MarkSet, u: number, v: number): MultAt {
  const t = (u - shape.u.min) / (shape.u.max - shape.u.min);
  const all = [...ms.halves, ...ms.patterns];
  const rows = (pu: number, pv: number, yes: (n: number) => boolean) => {
    const out = all.map((n) => ({ n, pair: shape.pattern(n, 0, pu, pv), yes: yes(n) }));
    return [...out.filter((r) => r.yes), ...out.filter((r) => !r.yes)];
  };
  const dot = ms.dots.length ? nearestDot(ms, t, v, 3 / 360) : null;
  if (dot) {
    const pu = placeValue(shape, dot.t);
    const on = new Set([...dot.halves, ...dot.wholes]);
    const s = `the edge point at ${fmtCoord(pu, shape.u.unit)}`;
    return { count: dot.count, total: all.length, on: s, onLong: `${s}, ${shape.v.short} = ${dot.edge}`, rows: rows(pu, dot.edge, (n) => on.has(n)) };
  }
  const at = nearestPlace(ms, t, NEAR);
  if (at) {
    const pu = placeValue(shape, at.t);
    const s = `the line at ${fmtCoord(pu, shape.u.unit)}`;
    return { count: at.ns.length, total: all.length, on: s, onLong: `${s} (${fracWords(at.f, shape.u.wraps)})`, rows: rows(pu, v, (n) => at.ns.includes(n)) };
  }
  return { count: 0, total: all.length, on: null, onLong: null, rows: rows(u, v, () => false) };
}

/** The mark set the Multiplicity paint uses, worked out again only when the counted numbers change. */
function useMarks(shape: ShapeInfo, terms: Term[], on: boolean): MarkSet | null {
  const key = on ? markKey(shape, terms) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (on ? markSet(shape, terms) : null), [key, shape]);
}

const MOST = 6;

/** "0 of 2 store (1, 0) here: number 1 has (0.44, 0.9), number 3 has (−0.98, −0.21)", as many of
 *  them as the line holds (`verb`: what is counted, "store (1, 0)" or "point along (1, 0)"). */
function multNumbers(m: MultAt, verb: string): string {
  if (!m.total) return 'no number is counted (the number 0 is left out)';
  let out = `${m.count} of ${m.total} ${verb} ${m.on ? `on ${m.on}` : 'here'}: `;
  let shown = 0;
  for (const r of m.rows) {
    const next = `${shown ? ', ' : ''}number ${fmtNum(r.n)} has ${fmtPair(r.pair)}`;
    if (shown && out.length + next.length > WORKED_CHARS - 10) break;
    out += next;
    shown += 1;
  }
  return shown < m.rows.length ? `${out}, + ${m.rows.length - shown} more` : out;
}

/* ---------------- the rows ---------------- */

interface RowProps {
  id: string;
  group: string;
  chosen: string;
  /** What the setting does, in plain words (one line). */
  words: string;
  /** The same with the white dot's numbers, or '' where there is nothing to work. */
  worked: string;
}

function Row(p: RowProps): JSX.Element {
  const on = useMathsBox((s) => s.open && s.source === 'set:' + p.id);
  // (the worked numbers stand in the box's right part while nothing else is shown there)
  const solo = useMathsBox((s) => s.source === '');
  return (
    <>
      <button
        type="button" className="mrow" data-row={p.id} aria-pressed={on}
        title={`${p.group} ${p.chosen}: ${p.words}.${p.worked ? ` At the ${WHO}: ${p.worked}` : ''}`}
        // named by the setting (telemetry reads the name; the words are the description)
        aria-label={`${p.group}: ${p.chosen}`} aria-describedby={`mrow-t-${p.id}`}
        onClick={() => useMathsBox.getState().toggle('set:' + p.id)}
      >
        <span className="mrow-g">{p.group}</span>
        <span className="mrow-c">{p.chosen}</span>
        <span className="mrow-f" id={`mrow-t-${p.id}`}>{p.words}</span>
        {/* the same word as every panel's button: the whole row is the button */}
        <span className="mrow-m" aria-hidden="true">maths</span>
      </button>
      {solo ? <span className="mrow-v" data-worked={p.id} title={p.worked || undefined}>{p.worked}</span> : null}
    </>
  );
}

/** What the shape does to a number's wave where its waves fade (the disc family: × r for each 1 of
 *  the number; the sphere: × sin T), with the white dot's numbers: "number 3 is also × r × r × r =
 *  0.7 × 0.7 × 0.7 = 0.343". */
function fadeWorked(shape: ShapeInfo, t: Term, at: { u: number; v: number }): string {
  const k = Math.abs(t.n);
  const letter = shape.family === 'sphere' ? `sin ${shape.v.short}` : shape.v.short;
  const base = shape.family === 'sphere' ? cis(at.v).y : at.v;
  const f = patternFactor(patternFormulaOf(shape), t.n);
  const value = fmtNum(f ? evaluate(f, { u: at.u, v: at.v, n: t.n, m: 0 }) : 1, 3);
  const name = `number ${fmtNum(t.n)}`;
  if (k === 0) return `${name} does not fade`;
  if (k === 1) return `${name} is also × ${letter} = ${fmtNum(base)}`;
  if (k > 3 || k !== Math.round(k)) return `${name} is also × ${letter}, ${fmtNum(k)} times over = ${value}`;
  return `${name} is also × ${Array(k).fill(letter).join(' × ')} = ${Array(k).fill(fmtNum(base)).join(' × ')} = ${value}`;
}

/** SHAPE: what a place is on this shape (its two coordinates, by their letters), and what the shape
 *  itself does to a wave: nothing on the donut, the tube and the sheet; a fade towards the centre or
 *  the poles; the half numbers' change of sign across the strip. (The angle a number gets is the
 *  SPREAD's row.) Round the pin every shape stores the spread's pair alone. */
function ShapeRow() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const stripes = useStore((s) => s.spread === 'stripes');
  const dot = useSlowDot();
  useSpreadKey();
  let words = shape.family === 'sheet'
    ? `a place = ${shape.u.plain}, ${shape.v.plain} (each 0 to 1)${stripes ? `; right ${shape.u.plain} counts as 360°` : ''}`
    : `a place = ${coordWords(shape.u)}, ${coordWords(shape.v)}`;
  let worked = where(shape, dot.u, dot.v);
  if (stripes && fades(shape)) {
    words += `; waves fade to 0 at ${fadesTowards(shape)}`;
    const t = firstRow(terms);
    if (t) worked += `; ${fadeWorked(shape, t, dot)}`;
  }
  if (stripes && roundFlips(shape)) {
    words += '; a half number changes sign across the strip';
    const t = terms.find((x) => !isZeroTerm(x) && isHalf(x.n));
    if (t) worked += `; number ${fmtNum(t.n)} is also × (2 × ${fmtNum(dot.v)} − 1) = ${fmtNum(2 * dot.v - 1)}`;
  }
  return <Row id="shape" group="SHAPE" chosen={shape.name} words={words} worked={worked} />;
}

/** What each spread round the pin makes, and the direction it gives a number's pair, in the
 *  page's words (a pair has a length and a direction; a row has a number, an amount and a phase).
 *  "dir", a way on the shape, is said beside the pair's direction, so the two are not taken for one. */
const SPREAD_SAY: Record<DotSpread, string> = {
  rings: 'rings round the pin: its pair’s direction = number × d + phase (d = distance from the pin)',
  diamonds: 'diamonds round the pin: its pair’s direction = number × (|a| + |b|) + phase',
  cross: `bands crossing at the pin: its pair’s direction = number × a × b ÷ ${fmtNum(CROSS_DEG, 0)}° + phase`,
  fan: 'wedges round the pin: pair’s direction = number × dir + phase (dir = which way from the pin)',
  swirl: 'arms from the pin: pair’s direction = number × (d + dir) + phase (dir = which way from the pin)',
};

/** The angle a number gets on Stripes, in words: "number × A", "360° × number × across". */
function stripesAngle(shape: ShapeInfo): string {
  const toks = printExpr(patternFormulaOf(shape).angle, { shape, times: ' × ', ...(shape.m === 'unused' ? { m: 0 } : {}) });
  return plain(toks).replace(/\bn\b/, 'number').replace(/\bm\b/, 'second number');
}

/** The first number of the list at the white dot, in the page's words for a pair, its direction and
 *  its length: "number 1: direction = 1 × 64° = 64°, length = amount 2; its pair = (0.88, 1.8)".
 *  (The same with cos and sin is the row's maths in full.) */
function spreadWorked(shape: ShapeInfo, spread: Spread, t: Term, at: { u: number; v: number }): string {
  const a = termAt(shape, t, at.u, at.v);
  const amount = lengthOf(t.amount), phase = fmtDeg(directionOf(t.amount) ?? 0);
  const total = a.angle + (directionOf(t.amount) ?? 0);
  // (a spread is centred on the pin: its own letters at the white dot, measured from the pin)
  const here = spread === 'stripes' ? '' : `${SPREAD_WORDS[spread].gTimes} = ${fmtAngle(spreadGNow(shape, at.u, at.v))} here; `;
  // (a direction past 360° is also given as the direction it is)
  const same = needsTurnsOff(total) ? `, the same as ${lessTurns(total)}` : '';
  const direction = `direction = ${plain(a.angleText)}${phase === '0°' ? '' : ` + ${phase}`} = ${fmtAngle(total)}${same}`;
  // (where the shape fades a wave, the pair is shorter than its amount: the SHAPE row's number)
  const length = a.lengthText ? `length = ${fmtNum(amount)} × ${fmtNum(a.length, 3)} = ${fmtNum(amount * Math.abs(a.length), 3)}` : `length = amount ${fmtNum(amount)}`;
  // (a half number on the wrong side of the strip's middle line is times a number below 0, which
  // turns its pair round: said as it is)
  if (a.lengthText && a.length < 0) return `${here}number ${fmtNum(t.n)}: ${direction}, then × ${fmtNum(amount)} × (${fmtNum(a.length, 3)}); its pair = ${fmtPair(a.pair)}`;
  const long = `${here}number ${fmtNum(t.n)}: ${direction}, ${length}; its pair = ${fmtPair(a.pair)}`;
  return long.length <= WORKED_CHARS ? long : `${here}number ${fmtNum(t.n)}: ${direction}; its pair = ${fmtPair(a.pair)}`;
}

/** SPREAD: the angle a number gets at a place, and the pair it stores from it. */
function SpreadRow() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const spread = useStore((s) => s.spread);
  const dot = useSlowDot();
  useSpreadKey();
  const words = spread === 'stripes' ? `each number makes that many waves ${shape.u.plain}: its pair’s direction = ${stripesAngle(shape)} + phase` : SPREAD_SAY[spread];
  const t = firstRow(terms);
  return <Row id="spread" group="SPREAD" chosen={spreadLabel(spread)} words={words} worked={t ? spreadWorked(shape, spread, t, dot) : 'no numbers in the list'} />;
}

/** The divisor of a paint's scale, said beside its number. */
const largestSay = (what: string, most: number): string => (most >= 1 ? `the largest ${what} on the shape` : `1: no ${what} on the shape is over 1`);

/** A paint in plain words (the row), written out with its usual names (the row's maths in full), and
 *  worked with a pair's numbers. */
function paintRow(paint: Paint, p: { x: number; y: number }, f: { maxAbsX: number; maxAbsY: number; maxLen: number }, c: Colours): { words: string; long: string; numbers: string } {
  const len = lengthOf(p);
  const sX = Math.max(1, f.maxAbsX), sY = Math.max(1, f.maxAbsY), sL = Math.max(1, f.maxLen);
  switch (paint) {
    case 'direction': {
      const d = directionOf(p);
      const pale = len >= 1 ? `length ${fmtNum(len)}` : `length ${fmtNum(len)}, so ${fmtNum(Math.sqrt(len) * 100, 0)}% of full colour`;
      return {
        words: `colour = the stored pair’s direction (which way it points); fades to ${c.zero} below length 1`,
        long: `colour = the direction of (x, y), which way it points from (0, 0), on the colour wheel; below length 1 it is mixed with ${c.zero}: √length of full colour. Usual name of the direction: atan2(y, x)`,
        numbers: d === null ? `stored pair (0, 0) points nowhere: painted ${c.zero}` : `stored pair ${fmtPair(p)} points to ${fmtDeg(d)}; ${pale}`,
      };
    }
    case 'x': case 'y': {
      const v = paint === 'x' ? p.x : p.y, s = paint === 'x' ? sX : sY, most = paint === 'x' ? f.maxAbsX : f.maxAbsY;
      return {
        words: `colour = the stored pair’s ${paint} ÷ the largest ${paint} on the shape: blue below 0, ${c.zero} at 0, ${c.above} above`,
        long: `colour = ${paint} ÷ s, s = the largest size of ${paint} on the shape (or 1 if that is smaller): blue below 0, ${c.zero} at 0, ${c.above} above`,
        numbers: `${paint} = ${fmtNum(v)}; ${par(v)} ÷ ${fmtNum(s)} = ${fmtNum(Math.max(-1, Math.min(1, v / s)))} (${fmtNum(s)} = ${largestSay(paint, most)})`,
      };
    }
    case 'length':
      return {
        words: `colour = the stored pair’s length ÷ the largest on the shape: ${c.lengthLow} at 0, ${c.lengthHigh} at the largest`,
        long: `colour = length ÷ s on a scale of 9 colours, ${c.lengthLow} at 0 and ${c.lengthHigh} at the largest; length = √(x·x + y·y), s = the largest length on the shape (or 1 if that is smaller)`,
        numbers: `length of ${fmtPair(p)} = ${fmtNum(len)}; ${fmtNum(len)} ÷ ${fmtNum(sL)} = ${fmtNum(Math.min(1, len / sL))} (${fmtNum(sL)} = ${largestSay('length', f.maxLen)})`,
      };
    default:
      return { words: '', long: '', numbers: '' };
  }
}

const PAINT_NAME: Record<Paint, string> = { direction: 'Direction', x: 'x', y: 'y', length: 'Length', multiplicity: 'Multiplicity' };

/** What the Multiplicity paint counts, in the list's words. */
const multWords = (shape: ShapeInfo): string => `colour = how many of the list’s numbers ${storesWords(shape).verb} at that place`;

function PaintRow() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const paint = useStore((s) => s.paint);
  const quad = useStore((s) => s.paintAll);
  const facts = useFigFacts();
  const dot = useSlowDot();
  const colours = COLOURS[useTheme()];
  const multi = paint === 'multiplicity' && !quad;
  const ms = useMarks(shape, terms, multi);
  useSpreadKey();
  const p = storedPair(shape, terms, dot.u, dot.v);
  let words: string, worked: string;
  if (quad) {
    words = `the same stored pairs painted ${QUAD_PAINTS.length} ways, a small figure each: ${QUAD_PAINTS.join(', ')}`;
    const d = directionOf(p), len = lengthOf(p);
    const sx = Math.max(1, facts.maxAbsX), sy = Math.max(1, facts.maxAbsY), sl = Math.max(1, facts.maxLen);
    worked = `direction ${d === null ? 'none' : fmtDeg(d)}; x ÷ largest = ${fmtNum(p.x / sx)}; y ÷ largest = ${fmtNum(p.y / sy)}; length ÷ largest = ${fmtNum(len / sl)}`;
  } else if (multi && ms) {
    words = multWords(shape);
    worked = multNumbers(multAt(shape, ms, dot.u, dot.v), storesWords(shape).verb);
  } else {
    const r = paintRow(paint, p, facts, colours);
    words = r.words;
    worked = r.numbers;
  }
  return <Row id="paint" group="PAINT" chosen={quad ? 'Four at once' : PAINT_NAME[paint]} words={words} worked={worked} />;
}

/** The relief written out for the row's maths in full: the formula with its usual names, and the
 *  white dot's numbers put through it (section 32 on the strip, a raise elsewhere). */
function reliefParts(shape: ShapeInfo, relief: Relief, size: number, p: { x: number; y: number }, maxLen: number, at?: { u: number; v: number }): { formula: string; numbers: string } {
  if (relief === 'none') return { formula: 'raise = 0: the shape as it is', numbers: 'raised by 0' };
  const lim = fmtNum(RELIEF_LIMIT[shape.id]);
  const strip = roundFlips(shape);
  const len = lengthOf(p);
  const dir = directionOf(p);
  const raw = relief === 'x' ? p.x : relief === 'y' ? p.y : relief === 'direction' ? (dir ?? 0) / 360 : strip ? len : len - 1;
  const v = reliefValue(shape.id, relief, p.x, p.y, maxLen);
  const d = reliefPush(shape.id, size, v);
  const vWhat = relief === 'direction' ? 'direction ÷ 360, 0 for (0, 0)'
    : relief === 'length' ? (strip ? 'length ÷ L, L = largest length (or 1)' : `length − 1 within ±${RELIEF_HOLD}`) : `${relief} within ±${RELIEF_HOLD}`;
  const push = `${lim} × tanh(size × ${RELIEF_STEP} × v ÷ ${lim})`;
  const formula = strip ? `faces at ±d, d = ${push}, v = ${vWhat}` : `raise = ${push}, v = ${vWhat}`;
  const held = relief !== 'direction' && Math.abs(raw) > RELIEF_HOLD ? `, held to ${fmtNum(v)}` : '';
  const vText = relief === 'direction'
    ? (dir === null ? 'v = 0: the pair (0, 0) has no direction' : `v = ${fmtDeg(dir)} ÷ 360 = ${fmtNum(v, 3)}`)
    : relief === 'length'
    ? (strip ? `v = ${fmtNum(len)} ÷ ${fmtNum(Math.max(1, maxLen))} = ${fmtNum(v)}` : `v = ${fmtNum(len)} − 1 = ${fmtNum(raw)}${held}`)
    : `v = ${fmtNum(raw)}${held}`;
  const dText = `${lim} × tanh(${size} × ${RELIEF_STEP} × ${par(v)} ÷ ${lim}) = ${fmtNum(d, 3)}`;
  let numbers = strip ? `${vText}; d = ${dText}, thickness ${fmtNum(2 * Math.abs(d), 3)}` : `${vText}; ${dText}`;
  // the conoids' pole, the horn torus's point (SPEC 44.2): the raise is held near the axis
  if (at && RELIEF_AXIS_HOLD[shape.id]) {
    const dist = axisDistance(shape.id, at.u, at.v), dh = reliefHeld(shape.id, d, dist);
    if (fmtNum(dh, 3) !== fmtNum(d, 3)) numbers += `; ${fmtNum(dist, 3)} from the axis: held to ${fmtNum(dh, 3)}`;
  }
  return { formula, numbers };
}

/** A relief in plain words, and worked with a pair's numbers (the row). */
function reliefRow(shape: ShapeInfo, relief: Relief, size: number, p: { x: number; y: number }, maxLen: number, at: { u: number; v: number }, short: boolean): { words: string; limit: string; worked: string } {
  if (relief === 'none') return { words: 'nothing is raised', limit: '', worked: '' };
  const lim = fmtNum(RELIEF_LIMIT[shape.id]);
  const strip = roundFlips(shape);
  const len = lengthOf(p), dir = directionOf(p);
  const raw = relief === 'x' ? p.x : relief === 'y' ? p.y : relief === 'direction' ? (dir ?? 0) / 360 : strip ? len : len - 1;
  const v = reliefValue(shape.id, relief, p.x, p.y, maxLen);
  let d = reliefPush(shape.id, size, v);
  const words = strip ? `one side only, so it is thickened: by the stored pair’s ${relief}`
    : relief === 'x' || relief === 'y' ? `raised by the stored pair’s ${relief} (sunk where ${relief} is below 0)`
    : relief === 'length' ? 'raised where the stored pair is longer than 1, sunk where shorter'
    : 'raised by the stored pair’s direction: 0 at 0°, the most just under 360°';
  const limit = strip ? `, never past ${lim} each way` : `, never past ${lim}`;
  const held = relief !== 'direction' && Math.abs(raw) > RELIEF_HOLD ? `, held to ${fmtNum(v)}` : '';
  const value = relief === 'x' || relief === 'y' ? `${relief} = ${fmtNum(raw)}${held}`
    : relief === 'length' ? (strip ? `length ${fmtNum(len)} ÷ ${fmtNum(Math.max(1, maxLen))} = ${fmtNum(v)}` : `length ${fmtNum(len)} − 1 = ${fmtNum(raw)}${held}`)
    : dir === null ? '(0, 0) has no direction' : `direction ${fmtDeg(dir)} ÷ 360° = ${fmtNum(v, 3)}`;
  const formula = ` = ${lim} × tanh(${size} × ${RELIEF_STEP} × ${par(v)} ÷ ${lim})`;
  let tail = '';
  // the conoids' pole, the horn torus's point (SPEC 44.2): the raise is held near the axis
  if (RELIEF_AXIS_HOLD[shape.id]) {
    const dh = reliefHeld(shape.id, d, axisDistance(shape.id, at.u, at.v));
    if (fmtNum(dh, 3) !== fmtNum(d, 3)) { tail = ` (near the axis: held from ${fmtNum(d, 3)})`; d = dh; }
  }
  const out = strip ? `faces ${fmtNum(Math.abs(d), 3)} either side, ${fmtNum(2 * Math.abs(d), 3)} thick` : `raised ${fmtNum(d, 3)}`;
  const base = `${value}, size ${size}: ${out}`;
  const long = `${base}${tail ? tail : formula}`;
  return { words, limit, worked: short || long.length > WORKED_CHARS ? base + tail : long };
}

/** A row's words are one line: about this many characters fit it at 1512 px. */
const WORDS_CHARS = 90;

const RELIEF_NAME: Record<Relief, string> = { none: 'None', x: 'x', y: 'y', length: 'Length', direction: 'Direction' };

function ReliefRow() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const relief = useStore((s) => s.relief);
  const size = useStore((s) => s.reliefSize);
  const paint = useStore((s) => s.paint);
  const contours = useStore((s) => s.contours);
  const maxLen = useFigFacts((s) => s.maxLen);
  const step = useFigFacts((s) => s.contourStep);
  const dot = useSlowDot();
  useSpreadKey();
  const p = storedPair(shape, terms, dot.u, dot.v);
  const row = reliefRow(shape, relief, size, p, maxLen, dot, contours);
  let worked = row.worked, lines = '';
  if (contours) {
    const q = contourQuantity(relief, paint);
    const val = q === 'x' ? p.x : q === 'y' ? p.y : lengthOf(p);
    const sep = worked ? '; ' : '';
    // (the lines are of what is raised; with nothing raised, of what is painted: then it is named)
    const of = relief === 'none' ? ` of the stored pair’s ${q}` : '';
    if (q === 'direction') {
      // lines of equal direction (SPEC 53)
      const d = directionOf(p);
      if (step !== null && step <= 0) lines = step === DIR_NO_WAY ? '; no lines: no pair has a direction' : step === DIR_ONE_WAY ? '; no lines: the pairs point only one way' : '; no lines: the pairs point only two ways';
      else {
        const st = step ?? 30;
        lines = `; lines every ${st}°${of}`;
        worked += d !== null ? `${sep}${relief === 'none' ? `direction ${fmtDeg(d)}: ` : ''}between the lines at ${Math.floor(d / st + 1e-9) * st}° and ${Math.floor(d / st + 1e-9) * st + st}°` : `${sep}(0, 0) has no direction: every line meets here`;
      }
    } else if (step === 0) {
      lines = `; no lines: ${q} is the same everywhere`;
    } else {
      const st = step ?? 0.25;
      lines = `; lines every ${fmtNum(st, 3)}${of}`;
      const lo = Math.floor(val / st + 1e-9) * st;
      // (with a relief on, its own number is already there)
      worked += `${sep}${relief === 'none' ? `${q} ${fmtNum(val)}: ` : ''}between the lines at ${fmtNum(lo, 3)} and ${fmtNum(lo + st, 3)}`;
    }
  }
  // (one line: where the lines' words leave no room for it, the limit is left to the row's maths)
  const full = row.words + row.limit + lines;
  const words = full.length <= WORDS_CHARS ? full : row.words + lines;
  return <Row id="relief" group="RELIEF" chosen={`${RELIEF_NAME[relief]}${contours ? ' + Contours' : ''}`} words={words} worked={worked} />;
}

/** MEASURE: what is measured and what it comes to, in one line (its numbers are the whole way's, not
 *  the white dot's: nothing stands beside it). */
function MeasureRow() {
  const m = useMeasure();
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const loop = useStore((s) => s.loop);
  let chosen = 'Off', words = 'nothing is measured';
  if (m.kind === 'between' && m.walk) {
    chosen = 'Between two positions';
    const r = readBetween(shape, terms, probe, probe2, m.walk);
    const deg = (d: number | null) => (d === null ? 'no direction' : fmtDeg(d));
    words = m.walk.throughPit ? 'no answer: the way between the two dots passes a place that stores (0, 0)'
      : m.walk.noJoin ? 'no answer: the pairs do not join up on the way between the two dots'
      : `the stored pair’s direction turns ${signedDeg(r.turned)} from the white dot (${deg(r.dirA)}) to the hollow dot (${deg(r.dirB)})`;
  } else if (m.kind === 'loop' && m.walk) {
    chosen = 'Round a loop';
    const round = loopTurns(shape, loop) === 2 ? 'twice round the strip' : 'once round the loop';
    const w = m.walk;
    const part = fmtNum(w.total / 360, 3), count = fmtNum(countOf(w.total));
    words = w.throughPit ? 'no answer: the loop passes a place that stores (0, 0)' : w.noJoin ? 'no answer: the pairs do not join up round the loop'
      : `${round} the stored pair’s direction turns ${signedDeg(w.total)}; ÷ 360° = ${part === count ? '' : `${part}, `}count ${count}`;
  }
  return <Row id="measure" group="MEASURE" chosen={chosen} words={words} worked="" />;
}

/* (The PICTURE row is Figure 1's maths now, src/shape3d/PictureMaths.tsx; the KERNEL row went, as it
   read "None" in every state: SPEC 63.1, 63.2. Both are in mothball/src/app/settingsMaths.tsx.) */

/** The box's rows: five of one line fill its 132 px. Each is two cells of one grid, the row and
 *  (while the right part shows nothing else) its worked numbers. */
export function SettingsRows(): JSX.Element {
  return (
    <div className="mrows" role="group" aria-label="The settings chosen above, in words and with the white dot’s numbers">
      <ShapeRow />
      <SpreadRow />
      <PaintRow />
      <ReliefRow />
      <MeasureRow />
    </div>
  );
}

/* ---------------- a setting's maths in full, in the box's right part ---------------- */

const ROW_NAMES: Record<string, string> = { shape: 'SHAPE', spread: 'SPREAD', paint: 'PAINT', relief: 'RELIEF', measure: 'MEASURE' };
/** The rows there are (a row id remembered from an earlier visit may name one that went). */
export const isSettingRow = (id: string): boolean => id in ROW_NAMES;

/** Drawn by MathsBox into the right part while a row is the one chosen. */
export function SettingDetail({ id, target }: { id: string; target: HTMLElement }): JSX.Element | null {
  if (!isSettingRow(id)) return null;
  const body = id === 'shape' ? <ShapeDetail /> : id === 'spread' ? <SpreadDetail /> : id === 'paint' ? <PaintDetail /> : id === 'relief' ? <ReliefDetail /> : <MeasureDetail />;
  return createPortal(
    <section className="mbox-panel" aria-label={`The maths used: ${ROW_NAMES[id]}`} data-maths={'set:' + id}>
      <h3 className="mbox-h">{ROW_NAMES[id]}<span className="mbox-h-sub">: the maths used, in full</span></h3>
      <div className="mbox-body">{body}</div>
      <p className="mbox-kernel is-none">No kernel is used here.</p>
    </section>,
    target,
  );
}

/** What stands in front of cos( in a number's pair ("r^|n|" on the disc), or nothing. */
function factorToks(shape: ShapeInfo): Tok[] {
  const x = printPattern(shape, 'cos');
  const i = x.findIndex((k) => k.t === 'txt' && k.s === 'cos(');
  return i > 0 ? x.slice(0, i - 1) : [];
}

/** A coordinate as a line: what it is, and how far it runs. */
const coordLine = (c: Coord): string => `${c.name}, ${runs(c)}${c.wraps ? ', then round again' : ''}`;
/** How far a coordinate runs: "0° to 360°" (written out: 360° as a direction would print as 0°), "0 to 1". */
const runs = (c: Coord): string => `${fmtNum(c.min)}${c.unit} to ${fmtNum(c.max)}${c.unit}`;

/** The letters of each shape, as short rows. */
function letters(shape: ShapeInfo): [ReactNode, ReactNode][] {
  const u = shape.u, v = shape.v;
  const rows: [ReactNode, ReactNode][] = [
    [u.short, `${u.name}, ${runs(u)}${u.wraps ? ', wraps' : ''}`],
    [v.short, `${v.name}, ${runs(v)}${v.wraps ? ', wraps' : ''}`],
    ['n', `the number put in${shape.n === 'whole' ? ' (whole, to join up)' : shape.n === 'half' ? ' (whole or half, to join up)' : ''}`],
  ];
  if (shape.m !== 'unused') rows.push(['m', `its second number, ${shape.mName}${shape.m === 'any' ? ' (any number)' : ' (whole)'}`]);
  if (fades(shape)) rows.push(['|n|', `n without its minus sign; the raised |n| multiplies the length by itself |n| times, so every number but 0 fades to (0, 0) at ${shape.family === 'sphere' ? 'both poles' : 'the centre'}`]);
  rows.push(['·', 'times']);
  rows.push(['cos, sin', 'the x and y you land on after going that angle round the circle of radius 1 from (1, 0)']);
  if (shape.family === 'strip') rows.push(['2·s − 1', 'how far from the middle line: −1 at one edge, 0 on the middle line, +1 at the other; times a number below 0 turns the pair round']);
  return rows;
}

/** SHAPE in full: the two coordinates of a place, where the white dot is, and what the shape itself
 *  does to a wave (the fade, the strip's change of sign and its join). */
function ShapeDetail() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const stripes = useStore((s) => s.spread === 'stripes');
  const dot = useSlowDot();
  useSpreadKey();
  const lines: FxLine[] = [
    { id: 'u', name: shape.u.short, formula: coordLine(shape.u), value: fmtCoord(dot.u, shape.u.unit), ink: 'c' },
    { id: 'v', name: shape.v.short, formula: coordLine(shape.v), value: fmtCoord(dot.v, shape.v.unit), ink: 'c' },
  ];
  const does: FxLine[] = [];
  if (stripes && fades(shape)) {
    const t = firstRow(terms);
    does.push({ id: 'f', formula: <>every number’s pair is also × <Toks toks={factorToks(shape)} />: 1 at {shape.family === 'sphere' ? 'the equator' : 'the rim'}, 0 at {fadesTowards(shape)}</> });
    if (t) does.push({ id: 'n', formula: fadeWorked(shape, t, dot) });
  }
  if (stripes && roundFlips(shape)) {
    does.push({ id: 'h', formula: 'a half number’s pair is also × (2·s − 1): −1 at one edge, 0 on the middle line, +1 at the other' });
    does.push({ id: 'j', formula: '(A + 360°, s) is the place (A, 1 − s): once round lands on the other side of the middle line' });
  }
  if (!does.length) does.push({ id: 'o', formula: stripes ? 'nothing: a number’s pair is the SPREAD’s alone' : 'nothing: round the pin every shape stores the SPREAD’s pair alone' });
  return (
    <>
      <Fx title={`A place on the ${shape.noun}, and where the ${WHO} is`} nameWidth={shape.u.short.length > 2 ? 7 : 2} lines={lines} />
      <Fx title={`What the ${shape.noun} itself does to a wave`} nameWidth={0} lines={does} />
    </>
  );
}

/** SPREAD in full: one number's pair as a formula, the list's first numbers put through it at the
 *  white dot, and the letters. */
function SpreadDetail() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const dot = useSlowDot();
  const shown = terms.filter((t) => !isZeroTerm(t));
  const list = shown.slice(0, MOST);
  useSpreadKey();
  const spread = useStore((s) => s.spread);
  const pin = useStore((s) => s.pin);
  const worked: FxLine[] = list.length ? list.map((t, i) => ({ id: String(i), formula: <Toks toks={numberAt(shape, t, dot.u, dot.v).toks} /> })) : [{ id: 'none', formula: 'no numbers in the list' }];
  if (spread !== 'stripes') {
    // round the pin (SPEC 58, 60): one formula for every shape, g from the pin
    const w = SPREAD_WORDS[spread];
    const u = shape.u, v = shape.v;
    const notes: [ReactNode, ReactNode][] = [
      [u.short, `${u.name}, ${runs(u)}${u.wraps ? ', wraps' : ''}`],
      [v.short, `${v.name}, ${runs(v)}${v.wraps ? ', wraps' : ''}`],
      ['n', w.nName(shape.family)],
      [w.letters, `${w.lettersName}: ${spreadDefText(spread, shape, pin)}`],
      ['·', 'times'],
      ...(w.g.includes('/') ? [['/', 'divided by'] as [string, string]] : []),
      ['cos, sin', 'the x and y you land on after going that angle round the circle of radius 1 from (1, 0)'],
    ];
    if (shown.length > MOST) notes.push(['Cut short', `the first ${MOST} of ${shown.length} numbers are put through; all are in the list’s maths`]);
    return (
      <>
        <Fx title={`One number on the ${shape.noun}, as ${w.marks}`} lines={[
          { id: 'x', name: 'x', ink: 'x', formula: <Toks toks={printPattern(shape, 'cos')} /> },
          { id: 'y', name: 'y', ink: 'y', formula: <Toks toks={printPattern(shape, 'sin')} /> },
        ]} />
        <Fx title={`At the ${WHO}: ${where(shape, dot.u, dot.v)}`} nameWidth={0} lines={worked} />
        <MathsNotes title="The letters" items={notes} />
      </>
    );
  }
  const lines: FxLine[] = roundFlips(shape) ? [
    { id: 'x', name: 'x', ink: 'x', formula: <><Toks toks={printPattern(shape, 'cos')} /> (whole n); <Toks toks={printPattern(shape, 'cos', true)} /> (half n)</> },
    { id: 'y', name: 'y', ink: 'y', formula: <><Toks toks={printPattern(shape, 'sin')} /> (whole n); <Toks toks={printPattern(shape, 'sin', true)} /> (half n)</> },
  ] : [
    { id: 'x', name: 'x', ink: 'x', formula: <Toks toks={printPattern(shape, 'cos')} /> },
    { id: 'y', name: 'y', ink: 'y', formula: <Toks toks={printPattern(shape, 'sin')} /> },
  ];
  const notes: [ReactNode, ReactNode][] = letters(shape);
  if (roundFlips(shape)) notes.push(['The join', '(A + 360°, s) is the position (A, 1 − s): once round lands on the other side of the middle line. A number that is neither whole nor half does not join up.']);
  if (shown.length > MOST) notes.push(['Cut short', `the first ${MOST} of ${shown.length} numbers are put through; all are in the list’s maths`]);
  return (
    <>
      <Fx title={`One number on the ${shape.noun}, alone (before its amount and phase)`} lines={lines} />
      <Fx title={`At the ${WHO}: ${where(shape, dot.u, dot.v)}`} nameWidth={0} lines={worked} />
      <MathsNotes title="The letters" items={notes} />
    </>
  );
}

function PaintDetail() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const paint = useStore((s) => s.paint);
  const quad = useStore((s) => s.paintAll);
  const facts = useFigFacts();
  const dot = useSlowDot();
  const colours = COLOURS[useTheme()];
  const multi = paint === 'multiplicity' && !quad;
  const ms = useMarks(shape, terms, multi);
  useSpreadKey();
  const p = storedPair(shape, terms, dot.u, dot.v);
  if (multi && ms) {
    const w = storesWords(shape);
    const m = multAt(shape, ms, dot.u, dot.v);
    const notes: [ReactNode, ReactNode][] = [
      ['Exact', 'places are exact fractions of the way round, never rounded degrees: 1/3 and 2/6 are one place'],
      ['Near', `a position within ${fmtNum(NEAR * 360, 1)}° of a line is read as on it (the data tip does the same)`],
      ['Colour', `by the count, placed by its logarithm against the largest count away from the start / end line, so 1, 2 and 3 stay apart (at the start all the numbers ${w.verb}, whatever the list: that line is plain grey and left off the scale)`],
      ['Left out', 'the number 0 (it stores (1, 0) everywhere)'],
    ];
    if (ms.places.length > MANY_LINES) notes.push(['Many lines', `past ${MANY_LINES} lines the larger counts are drawn on top and lines of 1 faint`]);
    if (ms.halves.length) notes.push(['Half numbers', HALF_DOTS_WORDS]);
    return (
      <>
        <div className="fx">
          <div className="fx-title">Multiplicity at the {WHO} ({where(shape, dot.u, dot.v)}): a lookup</div>
          <table className="mbox-table">
            <thead><tr><th>number</th><th>stores here</th><th>{fades(shape) ? 'along (1, 0)?' : 'exactly (1, 0)?'}</th></tr></thead>
            <tbody>
              {m.rows.slice(0, MOST).map((r) => <tr key={r.n}><td className="num">{fmtNum(r.n)}</td><td className="num">{fmtPair(r.pair)}</td><td>{r.yes ? 'yes' : 'no'}</td></tr>)}
            </tbody>
          </table>
          <p className="mbox-line">{m.rows.length > MOST ? `+ ${m.rows.length - MOST} more numbers; ` : ''}count = {m.count} of {m.total}{m.onLong ? `, on ${m.onLong}` : ''}</p>
        </div>
        <MathsNotes items={[['Multiplicity', `at a position, how many numbers in the list ${w.verb} there (each number alone, before its amount): here ${m.count}`], ...notes]} />
      </>
    );
  }
  const paints = quad ? QUAD_PAINTS : [paint];
  const notes: [ReactNode, ReactNode][] = [];
  if (paints.includes('direction')) notes.push(['Wheel', `the colour wheel of the colour bar, read every half degree; toward length 0 the colour is mixed with ${colours.zero}: √length of full colour under length 1, ${colours.zero} at (0, 0)`]);
  if (paints.includes('x') || paints.includes('y')) notes.push(['Scale', `divided by the largest size on the shape, or by 1 if that is smaller; held within −1 … 1; blue −1, ${colours.zero} 0, ${colours.above} +1`]);
  if (paints.includes('length')) notes.push(['Scale', `9 colours from ${colours.lengthLow} (0) to ${colours.lengthHigh} (the largest), blended between; divided by the largest length on the shape, or by 1 if that is smaller`]);
  notes.push(['Usual name', 'atan2(y, x): the angle of the point (x, y) from (1, 0), anticlockwise, in degrees']);
  return (
    <>
      {paints.map((q) => {
        const r = paintRow(q, p, facts, colours);
        return <Fx key={q} title={`Painted by ${q === 'direction' || q === 'length' ? 'the ' + q : q}`} nameWidth={0}
          lines={[{ id: 'f', formula: r.long }, { id: 'n', formula: q === 'direction' ? <>at the {WHO}: {r.numbers}</> : <>at the {WHO}, the stored pair {fmtPair(p)}: {r.numbers}</> }]} />;
      })}
      <MathsNotes items={notes} />
    </>
  );
}

function ReliefDetail() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const relief = useStore((s) => s.relief);
  const size = useStore((s) => s.reliefSize);
  const contours = useStore((s) => s.contours);
  const paint = useStore((s) => s.paint);
  const maxLen = useFigFacts((s) => s.maxLen);
  const step = useFigFacts((s) => s.contourStep);
  const dot = useSlowDot();
  const p = storedPair(shape, terms, dot.u, dot.v);
  const r = reliefParts(shape, relief, size, p, maxLen, dot);
  const lim = fmtNum(RELIEF_LIMIT[shape.id]);
  const notes: [ReactNode, ReactNode][] = [
    ['Limit', `${lim} on the ${shape.noun}, below its thickness, so the surface never folds through itself; tanh eases the raise off toward it`],
    ['Held', relief === 'direction' ? 'direction ÷ 360 runs from 0 to under 1, so nothing needs holding; where it passes 360° and starts again at 0° the surface drops a whole storey: the wall'
      : roundFlips(shape) && relief === 'length' ? 'length ÷ L runs from 0 to 1, so nothing needs holding' : `the value is held within ±${RELIEF_HOLD} before the raise is worked out`],
    ['Size', 'set by − / + from 0 to 3; size 0 raises nothing'],
  ];
  if (roundFlips(shape)) notes.push(['The strip', 'one side, so no up or down: the surface is drawn at +d and at −d, a band 2 × |d| thick, closed up where the value is 0, joined along the edge by a rim']);
  const cap = reliefCapText(shape.id);
  if (cap) notes.push(['Near the axis', `the ${shape.family === 'donut' ? 'point where every A meets' : 'pole'} has no one up, so the raise is held to at most cap = ${cap} (distance from the upright axis): d ÷ (1 + (d ÷ cap)⁴)^¼; 0 there, about d where the cap is far above it`]);
  if (contours) {
    const q = contourQuantity(relief, paint);
    if (q === 'direction') notes.push(['Contours', step !== null && step <= 0 ? (step === DIR_NO_WAY ? 'every pair is (0, 0): no direction at all, so no lines' : step === DIR_ONE_WAY ? 'every pair points the same way: one direction, so no lines' : 'the pairs all lie on one line through (0, 0): only two directions, so no lines') : `lines of equal direction every ${step ?? 30}°, the 0° line heavier: 30°, then 90°, then 180° while a row or column of the mesh would be crossed more than ${CONTOUR_LINES} times; every line runs into every pit`]);
    else notes.push(['Contours', step === 0 ? `${q} is the same at every position: no lines` : `level lines of ${q} every ${fmtNum(step ?? 0.25, 3)}: 0.25, doubled while the range would need more than 48 lines, and again while a row or column of the mesh would be crossed more than ${CONTOUR_LINES} times`]);
  }
  notes.push(['Usual name', 'tanh, the hyperbolic tangent: close to its input for small values, never past 1 or −1']);
  return (
    <>
      <Fx title={`Relief ${RELIEF_NAME[relief]}`} nameWidth={0}
        lines={[{ id: 'f', formula: r.formula }, ...(r.numbers ? [{ id: 'n', formula: <>at the {WHO}, the stored pair {fmtPair(p)}: {r.numbers}</> }] : [])]} />
      <MathsNotes items={notes} />
    </>
  );
}

function MeasureDetail() {
  const m = useMeasure();
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const steps = m.path ? m.path.length - 1 : 0;
  const lines: FxLine[] = [];
  if (m.kind === 'between' && m.walk) {
    const r = readBetween(shape, terms, probe, probe2, m.walk);
    const ok = !(m.walk.throughPit || m.walk.noJoin);
    lines.push({ id: 'a', name: 'angle between', formula: <>hollow dot’s direction − white dot’s, the short way: {r.dirB === null ? 'none' : fmtDeg(r.dirB)} − {r.dirA === null ? 'none' : fmtDeg(r.dirA)}</>, value: r.angle === null ? 'none' : signedDeg(r.angle), ink: 'c' });
    lines.push({ id: 't', name: 'turned', formula: <>the changes of direction from each step to the next, added, over {steps} steps</>, value: ok ? signedDeg(r.turned) : 'none', ink: 'c' });
  } else if (m.kind === 'loop' && m.walk) {
    const ok = !(m.walk.throughPit || m.walk.noJoin);
    lines.push({ id: 't', name: 'turned', formula: <>(change from step 1 to 2) + (2 to 3) + … over {steps} steps, each within ±180°</>, value: ok ? signedDeg(m.walk.total) : 'none', ink: 'c' });
    lines.push({ id: 'c', name: 'count', formula: ok ? <>turned ÷ 360° = {signedDeg(m.walk.total)} ÷ 360° = {fmtNum(m.walk.total / 360, 3)}, the nearest whole number</> : <>none</>, value: ok ? fmtNum(countOf(m.walk.total)) : 'none', ink: 'c' });
  } else {
    lines.push({ id: 'o', formula: 'nothing is measured' });
  }
  return (
    <>
      <Fx title="Adding up the changes of direction step by step (round a loop: the winding number)" nameWidth={m.kind === 'between' ? 13 : 7} lines={lines} />
      <MathsNotes items={[
        ['Steps', STEPS_RULE_WORDS],
        ['Split', 'a step that turns more than 45° is split in two, again and again (at most 30 times), so a fast wave is not followed the wrong way round'],
        ['Pits', PIT_RULE_WORDS],
        ['Rounding', 'shown to 1 decimal of a degree'],
      ]} />
    </>
  );
}
