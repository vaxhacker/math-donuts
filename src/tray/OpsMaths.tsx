/* The maths of the list "In the {noun}" (SPEC.md sections 33.3, 34), drawn in the maths box: the whole
   function written out in full (every term), the same with the numbers of the white dot put through
   it, what each operation under the list does to a term (with the first term's numbers), and every
   adjustment on the way. Reads the stores itself (it lives in the panel's title bar). No kernel. */

import { memo, useMemo, type ReactNode } from 'react';
import { SHAPES, cis, mul, fades, fmtNum, fmtDeg, fmtPair, fmtCoord, storedPair, lengthOf, directionOf, type ShapeInfo, type Term } from '../core';
import { SHIFT_DEG, START_STEP, RUN_DEG_PER_S, OP_WORDS, scrambleTurn } from '../core/ops';
import { printTerm, termAt, isZeroTerm, type Tok } from '../core/formula';
import { SPREAD_WORDS } from '../core/rings';
import { useStore, useListTerms, useSpreadKey, AMOUNT_MAX } from '../store';
import { DOT_WORD } from '../inspect/dots';
import { useSlowLive } from '../ui/SlowLive';
import { Fx, FxN, type FxLine } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { Toks } from '../app/settingsMaths';

const EXAMPLE: Term = { id: 'example', n: 3, m: 0, amount: { x: 1, y: 0 } };
/** Terms put through with the white dot's numbers (the total counts all of them). */
const AT_MOST = 8;

/** One term inside a sum: " + 2·cos(1·A)" / " − 2·cos(1·A)" / the first one with its own minus. */
function joined(parts: { sign: 1 | -1; body: Tok[] }[]): ReactNode {
  return parts.map((p, i) => (
    <span key={i} className="fx-term">{i === 0 ? (p.sign < 0 ? '−' : '') : (p.sign < 0 ? ' − ' : ' + ')}<Toks toks={p.body} /></span>
  ));
}

/** The whole function, every term: depends only on the shape and the list. */
const WholeFunction = memo(function WholeFunction({ shape, terms, rings }: { shape: ShapeInfo; terms: Term[]; rings: boolean }) {
  const lines = useMemo<FxLine[]>(() => {
    if (!terms.length) return [{ id: 'x', name: 'x', ink: 'x', formula: '0' }, { id: 'y', name: 'y', ink: 'y', formula: '0' }];
    return (['cos', 'sin'] as const).map((w) => ({
      id: w, name: w === 'cos' ? 'x' : 'y', ink: w === 'cos' ? 'x' : 'y',
      formula: joined(terms.map((t) => printTerm(shape, t, w))),
    }));
  }, [shape, terms, rings]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Fx className="mbox-wide" title={`The whole function, all ${terms.length} term${terms.length === 1 ? '' : 's'} (a Fourier series)`} lines={lines} />;
});

/** The same with the white dot's numbers: follows the dot at most 20 times a second. */
function AtTheDot({ shape, terms }: { shape: ShapeInfo; terms: Term[] }) {
  const live = useSlowLive();
  const who = useStore((s) => (s.measure === 'off' ? DOT_WORD.white : DOT_WORD.travelling));
  const total = storedPair(shape, terms, live.u, live.v);
  const list = terms.slice(0, AT_MOST);
  const line = (w: 'cos' | 'sin'): ReactNode => {
    if (!list.length) return '0';
    const parts = list.map((t) => {
      const at = termAt(shape, t, live.u, live.v);
      const toks = w === 'cos' ? at.xText : at.yText;
      // termAt writes the amount with its sign in front ("−2·cos(…)"): take the sign out for joining
      const first = toks[0];
      const neg = first?.t === 'txt' && first.s.startsWith('−');
      const body: Tok[] = neg && first?.t === 'txt' ? [{ t: 'txt', s: first.s.slice(1) }, ...toks.slice(1)] : toks;
      return { sign: (neg ? -1 : 1) as 1 | -1, body };
    });
    return <>{joined(parts)}{terms.length > AT_MOST ? <span className="fx-term"> + {terms.length - AT_MOST} more terms</span> : null}</>;
  };
  return (
    <Fx title={`At the ${who}: ${shape.u.short} = ${fmtCoord(live.u, shape.u.unit)}, ${shape.v.short} = ${fmtCoord(live.v, shape.v.unit)}`}
      lines={[
        { id: 'x', name: 'x', ink: 'x', formula: line('cos'), value: fmtNum(total.x) },
        { id: 'y', name: 'y', ink: 'y', formula: line('sin'), value: fmtNum(total.y) },
      ]} />
  );
}

export function ListMaths(): JSX.Element {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  // (while a Run is on, the box follows the list 10 times a second: SPEC 41)
  const all = useListTerms();
  const terms = useMemo(() => all.filter((t) => !isZeroTerm(t)), [all]);
  const t = terms[0] ?? EXAMPLE;
  const n = t.n, a = t.amount;
  const nn = <FxN>{fmtNum(n)}</FxN>;
  const deg = shape.u.unit === '°';
  const turn = cis(-n * SHIFT_DEG);
  const at = directionOf(a) ?? 0;
  // (round the white dot, SPEC 58.5, 60.5: Shift moves the picture as the spread says; nothing fades)
  useSpreadKey();
  const spread = useStore((s) => s.spread);
  const rings = spread !== 'stripes';
  const w = spread !== 'stripes' ? SPREAD_WORDS[spread] : null;
  // (Cross writes its offsets a and b: the pairs' product is written with other letters there)
  const abTaken = rings && spread !== 'rings';
  const fade = fades(shape) && !rings;
  const ops: FxLine[] = [
    { id: 's', name: w ? w.shift : deg ? 'Shift 30°' : 'Shift 1/12', formula: <>{w ? `${w.shiftDoes(`${SHIFT_DEG}°`)}: ` : ''}amount × (cos(−{nn}·{SHIFT_DEG}°), sin(−{nn}·{SHIFT_DEG}°)), n stays: {fmtPair(a)} × {fmtPair(turn)}</>, value: fmtPair(mul(a, turn)), ink: 'c' },
    // (named as their buttons are, under the list)
    { id: 't', name: OP_WORDS.times1.full, formula: <>n + 1, amount stays{fade || rings ? '' : ' (every stored pair × pattern 1)'}: {fmtNum(n)} + 1</>, value: fmtNum(n + 1), ink: 'c' },
    { id: 'd', name: OP_WORDS.divide1.full, formula: <>n − 1, amount stays{fade || rings ? '' : ' (every stored pair ÷ pattern 1)'}: {fmtNum(n)} − 1</>, value: fmtNum(n - 1), ink: 'c' },
    { id: 'r', name: 'Rate of change', formula: <>amount × (0, {nn}), n stays: {fmtPair(a)} × (0, {fmtNum(n)})</>, value: fmtPair(mul(a, { x: 0, y: n })), ink: 'c' },
    { id: 'm', name: 'Mirror', formula: <>−n, amount stays: −({fmtNum(n)})</>, value: fmtNum(n === 0 ? 0 : -n), ink: 'c' },
    { id: 'sm', name: 'Smear', formula: <>phase + {nn}² × {START_STEP}°, amount stays: {fmtDeg(at)} + {fmtNum(n)}² × {START_STEP}°</>, value: fmtDeg(directionOf(mul(a, cis(n * n * START_STEP))) ?? 0), ink: 'c' },
    // Run (SPEC 41): t is the seconds since Run was pressed
    { id: 'rs', name: 'Run on Shift', formula: <>amount × (cos(−{nn}·{RUN_DEG_PER_S.shift}°·t), sin(−{nn}·{RUN_DEG_PER_S.shift}°·t)), t in seconds; at t = 12: {fmtPair(a)} × (cos(−{fmtNum(n)}·360°), sin(−{fmtNum(n)}·360°))</>, value: fmtPair(mul(a, cis(-n * 360))), ink: 'c' },
    { id: 'rm', name: 'Run on Smear', formula: <>phase + {nn}² × {RUN_DEG_PER_S.smear}° × t, t in seconds; at t = 24: {fmtDeg(at)} + {fmtNum(n)}² × 360°</>, value: fmtDeg(directionOf(mul(a, cis(n * n * 360))) ?? 0), ink: 'c' },
    { id: 'st', name: 'In step', formula: <>phase 0°, amount stays: {fmtDeg(at)} → 0°</>, value: fmtPair({ x: lengthOf(a), y: 0 }), ink: 'c' },
    { id: 'sc', name: 'Scramble', formula: <>phase + {START_STEP}° × ({nn}² mod 23), amount stays: {fmtDeg(at)} + {fmtNum(scrambleTurn(n))}°</>, value: fmtDeg(directionOf(mul(a, cis(scrambleTurn(n)))) ?? 0), ink: 'c' },
    useCodeLine(t),
  ];
  return (
    <>
      <WholeFunction shape={shape} terms={terms} rings={rings} />
      <AtTheDot shape={shape} terms={terms} />
      <Fx className="mbox-wide" nameWidth={16} title={`All rows at once: what each button does to a row, here ${terms.length ? 'the first' : 'an example'}: amount ${fmtPair(a)}, n = ${fmtNum(n)}`} lines={ops} />
      <MathsNotes items={[
        ['Each term', <>amount·cos(…) for x and amount·sin(…) for y: the amount in front, the number in bold inside; an amount below 0 with a minus; a pattern with a phase φ (by hand in the list, or after an operation) as its length in front and φ added inside, amount·cos(n·{w ? w.g : 'A'} + φ), which is the same pair exactly</>],
        ['Pairs multiply', abTaken ? '(p, q) × (e, f) = (p·e − q·f, p·f + q·e)' : '(a, b) × (c, d) = (a·c − b·d, a·d + b·c)'],
        ['Like terms', 'after an operation, terms on the same numbers are added into one; a term whose amount comes out (0, 0) is removed (pattern 0 under Rate of change)'],
        ['Rounding', 'a part smaller than 0.000000000001 is set to 0; numbers are shown to 2 decimals'],
        ['Rate scale', <>counted per distance round a circle of radius 1 (once round = 6.28), not per degree: that makes the factor exactly n{shape.u.wraps ? '' : `; going ${shape.u.plain} nothing wraps, so once across counts as once round`}</>],
        ...(fade ? [['± 1', 'on this shape adding 1 to every n is multiplying by pattern 1’s pair only while no n is below 0'] as [ReactNode, ReactNode]] : []),
        ['By hand', `an amount from 0 to ${AMOUNT_MAX} in steps of 0.5 (a number already in goes up by 1, to at most ${AMOUNT_MAX}); phase from 0° to 345° in steps of ${START_STEP}°, going round; a number from −99 to 99`],
        ['The wave', `a row’s wave is its x once round, amount × cos(n × angle + phase); full height is amount ${AMOUNT_MAX}, or the largest amount in the list when that is more; where every amount is under 0.5, six times the largest; a wave under 1 px high at that scale says so in its row, with the full height; one narrower than 4 px is drawn as the band it fills, and says so; a number below 0 has a dashed line (its x wave is its positive twin’s; its y is upside down); the dot at a wave’s start is at amount × cos(phase)`],
        ['Run', `Shift or Smear done steadily: the list is worked out again for every frame drawn from the list as it was when Run was pressed, turned by the angle reached so far, so nothing builds up; the panels’ text follows 10 times a second while it runs and is exact when it stops; one Undo puts back the list from before Run. On Shift every pattern moves at the same speed, so the picture keeps its form; on Smear pattern n turns n² times as fast, so it spreads out, and after 24 s every whole n has gone round a whole number of times (n² × 360°) and the picture is back. Halfway, at 12 s, an odd n has been turned by n² × 180° with n² odd, so its pair points the other way, and an even n is back: ${abTaken ? 'the same picture shifted by 180°' : 'the same picture moved half way round'}`],
        ['Usual names', 'the whole function: a Fourier series; a row’s number: its frequency; its amount: the amplitude; Shift: a translation; all numbers + 1 and − 1: multiplying and dividing by pattern 1’s pair; Mirror: a reflection; Smear: a quadratic phase (as in a chirp); Run on Shift: a travelling wave; Run on Smear: dispersion, and the picture coming back whole: a quantum revival (in light, the Talbot effect)'],
        codeNote(),
      ]} />
    </>
  );
}

/* ---------- SPEC 48.1: the Code control's line and its note ---------- */
// (imported here, at the end, so this round's three-way merge stays one block)
// eslint-disable-next-line import/first
import { CODES, codeByDivisor, codeValue } from '../core/codes';
// eslint-disable-next-line import/first
import { useLfn } from '../lfn/state';
// eslint-disable-next-line import/first
import { codeTable } from '../lfn/words';

/** "Code ÷ 4": the table for the chosen divisor, and what it does to the first term. A hook: it
 *  follows the divisor chosen in the list's row. */
function useCodeLine(t: Term): FxLine {
  const c = codeByDivisor(useLfn((s) => s.q));
  const v = codeValue(c, t.n);
  const out = v.x === 0 && v.y === 0;
  return {
    id: 'cd', name: `Code ÷ ${c.divisor}`, ink: 'c',
    formula: <>amount × the code’s value for n, by what n leaves ÷ {c.divisor}: {codeTable(c.id)}; {fmtNum(t.n)} leaves {((Math.round(t.n) % c.divisor) + c.divisor) % c.divisor}</>,
    value: out ? 'out' : fmtPair(mul(t.amount, v)),
  };
}

function codeNote(): [ReactNode, ReactNode] {
  const chars = Object.values(CODES).filter((c) => c.character).map((c) => c.divisor).join(', ');
  return ['Code', `÷ ${chars}: Dirichlet characters, the value of a product is the product of the values (tested for every pair up to 60); ÷ 2 (every second flipped) is not one: 2 × 2 = 4 is flipped, flipped twice would be in step; a number that is not whole is left as it is`];
}
