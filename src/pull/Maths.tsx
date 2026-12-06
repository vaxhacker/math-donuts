/* The maths of "Pull a number out" (SPEC.md sections 21, 31, 33.3 and 35), for the box at the top:
   step 2, the stored pair × the kernel at your position, with the rule for multiplying two pairs;
   step 3, "add them all, ÷ how many positions", with the numbers; why only the number pulled out is
   left; then every adjustment as a short row (how many positions "every position" really is and why
   that is exact; the fast method for moving the white dot; the limit on k; rounding).

   It lives in the panel's title bar (PanelMaths), so it reads the stores itself and is built only while
   it is the maths shown. Follows your position through `useCalmPosition` (at most 20 times a second,
   exact when it stops); the average is worked out once per change of the list, the line, k or N, from
   the rows the panel's body uses too (`everyRows`, section 18). */

import { memo, useMemo } from 'react';
import {
  SHAPES, cis, fmtNum, isWhole, isHalf, lengthOf, stripLineNote, NUMBER_LIMIT, POSITIONS_PER_CYCLE,
  type Coord, type Pair, type ShapeInfo, type Term,
} from '../core';
import { loopAngle, pairOnLine, type Axis } from '../core/analyse';
import { EVERY_MIN, SHEET_PER_CYCLE, lineCloses, lineNumber, openForHalves, pullFromRows, pullOnLine, takeOutBlock, turnBack } from '../core/pull';
import { Fx, FxN, type FxLine } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { useStore } from '../store';
import { coordAt, coordGoing, coordTick } from '../views/words';
import { everyRows, useCalmPosition, usePull } from './state';
import { blockWords, deg, verdict } from './words';

/** A number inside a product: negative numbers in brackets, "(−0.98)". */
const pn = (v: number) => (fmtNum(v).startsWith('−') ? `(${fmtNum(v)})` : fmtNum(v));
const pairText = (p: Pair) => `(${fmtNum(p.x)}, ${fmtNum(p.y)})`;
const angleText = (a: number) => deg(Math.round(a * 10) / 10);

/** The kernel written out with the k chosen, for the box's last line. */
export function PullKernel(): JSX.Element {
  const k = usePull((s) => s.k);
  const kIn = k < 0 ? `(${fmtNum(k)})` : fmtNum(k);
  return <>pattern {fmtNum(-k)} (that is −k), the pair (cos {kIn}·A, −sin {kIn}·A) at each position; every stored pair is multiplied by it, then the average is taken: add them all, ÷ P</>;
}

/** Reads the stores, works out what does not follow your position, and hands it to the working. */
export function PullMathsNow(): JSX.Element {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const axis = useStore((s) => s.lineAxis);
  const fixed = useStore((s) => (s.lineAxis === 'u' ? s.probe.v : s.probe.u));
  const k = usePull((s) => s.k);
  const mode = usePull((s) => s.mode);
  const N0 = usePull((s) => s.N);
  const N = mode === 'every' ? null : N0;
  const c = axis === 'u' ? shape.u : shape.v;
  const work = useMemo(() => {
    const rows = everyRows(shape, terms, axis, k);
    const P = N === null ? rows.ts.length : N;
    const average = N === null ? pullFromRows(shape, rows, fixed).pulled.average : pullOnLine(shape, terms, axis, fixed, k, N).average;
    let fastest = 0, notWhole = !isWhole(k) && c.wraps;
    for (const t of terms) {
      if (lengthOf(t.amount) <= 1e-12) continue;
      const n = lineNumber(t, axis);
      fastest = Math.max(fastest, Math.abs(n - k));
      if (!isWhole(n) && c.wraps) notWhole = true;
    }
    const says = verdict({ shape, terms, axis, fixed, k, everyPosition: N === null, N: N0, average });
    const block = takeOutBlock(shape, terms, axis, fixed, k, N === null, average);
    const held = axis === 'u' ? shape.v : shape.u;
    return {
      P, average, fastest, notWhole, open: openForHalves(shape, terms, axis, fixed, k), result: [says.lead, ...says.notes].join(' '),
      line: `${coordGoing(c)} from ${coordTick(c, c.min)} to ${coordTick(c, c.max)}, at ${coordAt(held, fixed)}`,
      blocked: block === null ? null : blockWords(block, shape, axis, k),
    };
  }, [shape, terms, axis, fixed, k, N, N0, c]);
  return <PullWorking shape={shape} terms={terms} axis={axis} fixed={fixed} c={c} k={k} N={N} {...work} />;
}

interface WorkingProps {
  shape: ShapeInfo; terms: Term[]; axis: Axis; fixed: number; c: Coord; k: number;
  /** null: every position. */
  N: number | null;
  /** How many positions the average used. */
  P: number;
  average: Pair;
  /** The fastest thing on the line after turning back: the largest |n − k|. */
  fastest: number;
  /** Something on the line is not a whole number of times round (then nothing is exact). */
  notWhole: boolean;
  /** Once round the Möbius strip with a half number on the line: the line does not close. */
  open: boolean;
  /** The panel's result, in full, with its reasons (the panel shows it as one line of formula). */
  result: string;
  /** The line the average is taken along, in words. */
  line: string;
  /** Why "Take … out" is off, or null when it is offered. */
  blocked: string | null;
}

const PullWorking = memo(function PullWorking(p: WorkingProps) {
  const { shape, terms, axis, fixed, c, k, N, P, average } = p;
  const t = useCalmPosition(axis);
  const A = loopAngle(c, t);
  const stored = pairOnLine(shape, terms, axis, t, fixed);
  const ker = cis(-k * A);
  const turned = turnBack(stored, k, A);
  const K = <FxN>{fmtNum(k)}</FxN>;
  const kIn = k < 0 ? `(${fmtNum(k)})` : fmtNum(k);
  const kA = angleText(k * A);
  const sum = { x: average.x * P, y: average.y * P };
  const every = N === null;
  const second = axis === 'v' && shape.m !== 'unused';
  const pat = second ? 'second number' : 'pattern';
  const where = c.unit === '°' ? `${angleText(A)} ${c.plain}` : `${coordTick(c, t)} ${c.plain} (counted as ${angleText(A)})`;
  const spacing = 360 / P;

  const step2: FxLine[] = [
    { id: 'at', name: 'A', formula: <>{where}</>, value: angleText(A) },
    { id: 'st', name: '(x, y)', formula: <>stored there</>, value: pairText(stored) },
    { id: 'ker', name: 'kernel', formula: <>(cos({K}·A), −sin({K}·A))</> },
    { id: 'kern', more: true, formula: <>= (cos {kA}, −sin {kA})</>, value: pairText(ker), ink: 'c' },
    { id: 'rule', name: '× kernel', formula: <>(x, y) × (c, d) = (x·c − y·d, x·d + y·c)</> },
    { id: 'x', name: 'turned x', ink: 'x', formula: <>{pn(stored.x)} × {pn(ker.x)} − {pn(stored.y)} × {pn(ker.y)}</>, value: fmtNum(turned.x) },
    { id: 'y', name: 'turned y', ink: 'y', formula: <>{pn(stored.x)} × {pn(ker.y)} + {pn(stored.y)} × {pn(ker.x)}</>, value: fmtNum(turned.y) },
  ];
  const step3: FxLine[] = [
    { id: 'rule', name: 'average', formula: <>(turned pair at position 1 + … + at position P) ÷ P</> },
    { id: 'num', name: 'average', ink: 'c', formula: <>{pairText(sum)} ÷ {fmtNum(P)}</>, value: pairText(average) },
  ];
  // why only k is left: each pattern's angle after turning back
  const why: FxLine[] = [
    { id: 'k', name: `${pat} ${fmtNum(k)}`, formula: <>{K}·A − {K}·A = 0·A, stands still</>, value: 'its amount' },
    { id: 'n', name: `${pat} n`, formula: <>n·A − {K}·A = (n − {kIn})·A</> },
    { id: 'n2', more: true, formula: <>goes round n − {kIn} times</>, value: '(0, 0)' },
    ...(every ? [] : [{ id: 'N', more: true, formula: <>unless n − {kIn} is a multiple of {N}: then the {N} position{N === 1 ? '' : 's'} catch it in the same place every time</>, value: 'its amount' }]),
  ];

  const closes = lineCloses(shape, axis, fixed);
  const notes: [string, string][] = [
    ['the result', p.result],
    ['the line', p.line],
    ...(p.blocked ? [['take out', p.blocked] as [string, string]] : []),
    every
      ? ['every position', `${fmtNum(P)} evenly spaced positions, ${fmtNum(spacing, 3)}° apart, from 0°; 360° not counted again (it is 0°). P = ${EVERY_MIN}, or ${POSITIONS_PER_CYCLE} for each time the fastest thing on the line goes round when that is more`]
      : ['positions', `the ${N} at ${Array.from({ length: N }, (_, i) => angleText((360 * i) / N)).join(', ')}: P = ${N}`],
    p.open
      ? ['not exact here', 'the line does not close (once round this strip it arrives on the other side of the middle line) and a half number is on it, so nothing is sure to average to (0, 0)']
      : p.notWhole
        ? ['not exact here', 'something on the line goes round a number of times that is not whole, so it does not add up to (0, 0)']
        : every
          ? ['exact', `anything going round a whole number of times m, from 1 to P − 1 either way, adds up to exactly (0, 0) over P evenly spaced positions; here the fastest goes round ${fmtNum(p.fastest)} times, less than P = ${fmtNum(P)}`]
          : ['with N', `anything going round a multiple of ${N} times lands in the same place at every one of the ${N} positions, so it stays in the average`],
    ...(every ? [['fast method', 'the same answer, less work: each term’s pairs along the line are worked out once; moving the white dot along the other coordinate multiplies each term’s row by one fixed pair (every pattern is a part along one coordinate times a part along the other); each term is checked against the direct sum at two positions, and one that does not agree is worked out directly'] as [string, string]] : []),
    ...(c.unit === '°' ? [] : [['A on this line', `${fmtNum(c.min)} to ${fmtNum(c.max)} ${c.plain} is counted as 0° to 360°`] as [string, string]]),
    ...(closes ? [] : [['this line', `${stripLineNote(shape, axis, fixed) ?? ''} Along it an average is an amount only for whole numbers: a half number joins up only across the middle line.`] as [string, string]]),
    ['k', `a whole number from −${NUMBER_LIMIT} to ${NUMBER_LIMIT}; ${isWhole(k)
      ? (shape.n === 'half' ? '2.5 is offered to show what a half number does' : '2.5 is offered to show what a number that is not whole does')
      : shape.n === 'half' && isHalf(k)
        ? (closes
          ? `${fmtNum(k)} is a half number: on the middle line turning back by ${fmtNum(k)} × A does not come back to where it started after once round, so the result is not an amount`
          : `${fmtNum(k)} is a half number and this line does not close, so the result is not an amount`)
        : `${fmtNum(k)} is not whole, so the line does not join up and the result is not an amount`}`],
    ['rounding', '2 decimals; worked with about 16 figures'],
    ['the sheet', `drawing only: its line takes ${SHEET_PER_CYCLE} positions each time round, so a line going round many times stays thin; the average uses the P above`],
    ['the same method', 'a tuner or a spectrum analyser: mix with a test tone, then average'],
  ];

  return (
    <>
      <Fx title="Step 2: multiply by the kernel: turn back (clockwise) by k × A (complex multiplication)" nameWidth={8} lines={step2} />
      <Fx title="Step 3: add them all, ÷ P (an inner product with a test pattern: a Fourier coefficient)" nameWidth={8} lines={step3} />
      <Fx title={`Why only ${pat} ${fmtNum(k)} is left (the patterns are orthogonal)`} nameWidth={second ? 17 : 10} lines={why} />
      <MathsNotes items={notes} />
    </>
  );
});
