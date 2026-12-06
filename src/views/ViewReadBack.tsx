/* Amounts read back along the line through your position (along either coordinate). For each whole
   number k from −8 to 8, every stored pair on the line is turned back by k × (its angle) and the
   pairs are averaged. Bars: the pair averaged along this line (its length). Outlines: what was put in.
   The two agree only where nothing else changes the pattern along the line; the figure says when
   and why they differ, and the written result keeps the direction of each average. */

import { memo, useMemo } from 'react';
import { create } from 'zustand';
import { fmtNum, fmtPair, fmtDeg, lengthOf, directionOf, patternName, fadesTowards, isHalf, stripLineNote, NUMBER_LIMIT, type Pair } from '../core';
import { readBack, readBackCount, putIn, notWhole, niceTop, readBackReasons, type Axis, type ReadBack } from '../core/analyse';
import { lineKey } from '../core/lines';
import { Fx, FxN } from '../ui/Fx';
import { MathsNotes } from '../app/panelMaths';
import { useStore } from '../store';
import { Plot, valueTicks, INK } from './chart';
import { Card, useLine, FIG_H } from './common';
import { lengthWorking } from './working';
import { coordAt, coordPlain, fmtTick, isPrimeNum, wholeWords } from './words';

/** The bar under the pointer, for "The maths used" (only that block re-renders as it changes). */
const useReadK = create<{ k: number | null }>(() => ({ k: null }));
const setReadK = (k: number | null) => { if (useReadK.getState().k !== k) useReadK.setState({ k }); };

/** At least −8 to 8; wider to take in every whole number in the shape, up to ±99 (NUMBER_LIMIT). */
const K_LO = 8, K_HI = NUMBER_LIMIT;
/** Past ±12 the bars are thin: the primes are marked under the axis and the ticks go in tens. */
const PRIME_MARKS_FROM = 12;
/** The written result names at most this many averages, then "+ n more". */
const READOUT_MOST = 12;

/** "2 × pattern 1", or, when the average points another way than (1, 0), "pattern 1 with amount length 1 at 90°". */
export function writeAverage(name: string, p: Pair): string {
  const len = lengthOf(p), d = directionOf(p);
  if (d === null) return `0 × ${name}`;
  if (Math.abs(p.y) < 0.005 * Math.max(1, len) && p.x > 0) return `${fmtNum(len)} × ${name}`;
  return `${name} with amount length ${fmtNum(len)} at ${fmtDeg(d)}`;
}

/** The bars and what they say, for the figure and for its maths in the box (each worked out once per
 *  change of what the line holds). */
function useReadBack(axis: Axis) {
  // this figure has no position marker, so it does not follow `live` (rule 1: nothing redrawn for it)
  const { shape, terms, c, held, fixed } = useLine(axis, false);
  const by: 'n' | 'm' = axis === 'u' ? 'n' : 'm';
  const second = axis === 'v' && shape.m !== 'unused';
  // the range of k: at least −8 to 8, widened to take in every whole number in the shape, up to ±24
  const wanted = Math.max(0, ...terms.filter((t) => lengthOf(t.amount) > 1e-12).map((t) => Math.round(Math.abs(by === 'n' ? t.n : t.m))));
  const KMAX = Math.min(K_HI, Math.max(K_LO, wanted)), KMIN = -KMAX;
  const outside = terms.filter((t) => lengthOf(t.amount) > 1e-12 && Math.abs(by === 'n' ? t.n : t.m) > K_HI);
  // every bar from one pass over the positions (one fast transform), and only when what the line holds
  // changes: the key is the line's own pairs, so moving round a tube that nothing depends on is free
  const key = lineKey(shape, terms, axis, fixed);
  const rb = useMemo(() => readBack(shape, terms, fixed, KMIN, KMAX, 720, axis), [key, KMAX]); // eslint-disable-line
  const P = readBackCount(shape, terms, KMIN, KMAX, 720, axis);
  const wide = KMAX > PRIME_MARKS_FROM;
  const primes = useMemo(() => (wide ? rb.map((r) => r.k).filter((k) => isPrimeNum(k)) : []), [rb, wide]);
  const tickStep = KMAX <= PRIME_MARKS_FROM ? 1 : KMAX <= 30 ? 5 : KMAX <= 60 ? 10 : 20;
  const ins = useMemo(() => (axis === 'v' && shape.m === 'unused' ? rb.map(() => 0) : rb.map((r) => lengthOf(putIn(terms, r.k, by)))), [rb, terms, by, axis, shape.m]);
  const odd = axis === 'u' ? notWhole(terms) : [];
  const top = niceTop(Math.max(1, ...rb.map((r) => r.length), ...ins) * 1.25);
  const ks = rb.map((r) => r.k).filter((k) => k % tickStep === 0);
  const avoid = useMemo(() => rb.flatMap((r, i) => {
    const h = Math.max(r.length, ins[i]!);
    return [[r.k, h], [r.k, h / 2], [r.k, 0]] as [number, number][];
  }), [rb, ins]);
  const nameOf = (k: number) => (second ? `second number ${fmtNum(k)}` : `pattern ${fmtNum(k)}`);

  // when and why the averages differ from what was put in
  const differs = rb.filter((r, i) => Math.abs(r.length - ins[i]!) > 0.005 * Math.max(1, ins[i]!));
  const reasons = new Set(differs.flatMap((r) => readBackReasons(shape, terms, r.k, axis)));
  const why: string[] = [];
  if (reasons.has('fade')) why.push(`On the ${shape.noun} a pattern fades towards ${fadesTowards(shape)}: at ${coordAt(held, fixed)} pattern n reads back as its amount × ${shape.family === 'sphere' ? '(sin T)' : 'r'} to the power |n|.`);
  if (reasons.has('cancel')) why.push(`Terms with the same ${axis === 'u' ? 'whole number but a different second number' : 'second number but a different whole number'} turn by different amounts along this line, so at ${coordAt(held, fixed)} they can cancel or add.`);
  if (reasons.has('other')) why.push(`Going ${coordPlain(c)} the patterns are not waves round a circle, so these averages are not amounts.`);
  // once round the Möbius strip (off its middle line) the line does not close (SPEC 26.3): a half number
  // joins up there only across the middle line, so along this line it is not an amount either
  const flips = stripLineNote(shape, axis, fixed);
  const oddHalf = flips ? odd.filter((t) => isHalf(t.n)) : [];
  const oddRest = odd.filter((t) => !oddHalf.includes(t));
  if (flips) why.push(flips);
  if (oddHalf.length) why.push(`${oddHalf.map((t) => patternName(shape, t)).join(', ')}: a half number, which joins up only across the middle line, so on this line it has no bar of its own, spreads over the bars nearby, and no average here is its amount.`);
  if (oddRest.length) why.push(`${oddRest.map((t) => patternName(shape, t)).join(', ')}: not whole, so it has no bar of its own and spreads over the bars nearby.`);
  // (short enough for the second of the foot's two lines at the dock's width: it was cut mid-sentence)
  if (!c.wraps) why.push(`Once ${coordPlain(c)} counts as once round (360°).`);
  if (outside.length) why.push(`${outside.map((t) => patternName(shape, t)).join(', ')}: beyond ±${K_HI}, so outside these bars.`);
  const there = rb.filter((r) => r.length > 0.005);
  const readout = there.slice(0, READOUT_MOST).map((r) => writeAverage(nameOf(r.k), r.pair)).join(' + ') + (there.length > READOUT_MOST ? ` + ${there.length - READOUT_MOST} more (each is a bar)` : '');
  return { shape, terms, c, held, fixed, by, second, KMIN, KMAX, rb, P, primes, tickStep, ins, top, ks, avoid, differs, why, readout };
}

/** `compact`: the side dock's form, 300 to 500 px wide (shorter plot, shorter words). */
export function ViewReadBack({ axis, compact = false }: { axis: Axis; compact?: boolean }) {
  const { terms, c, held, fixed, by, second, KMIN, KMAX, rb, primes, ins, top, ks, avoid, differs, why, readout } = useReadBack(axis);
  // the written result: two lines' room (section 28); the whole of it is in the tip and in the box
  const whole = `Averaged along this line: ${readout || 'nothing'}.${why.length ? ` ${differs.length ? 'Differs from what was put in: ' : ''}${why.join(' ')}` : ''}`;
  return (
    <Card
      id="readback"
      // two fixed lines, "going …" and "at …": as one sentence it took two lines on the sphere ("… at
      // 60° down from the north pole") and one elsewhere, so the panel grew 16 px there (SPEC 28)
      title={`The line: going ${coordPlain(c)}`}
      sub={`at ${coordAt(held, fixed)}`}
      foot={<p className="rb-said" title={whole}>Averaged along this line: <span className="num">{readout || 'nothing'}</span>.{why.length ? <> {differs.length ? <b>Differs from what was put in:</b> : null} {why.join(' ')}</> : null}</p>}
    >
      <Plot
        // one height whatever is in the shape (SPEC.md section 28): the room for the row of prime
        // marks under the axis is kept when there is none
        height={(compact ? 145 : FIG_H) + 10}
        margin={{ l: 48, b: 46 }}
        onHoverAt={(xv) => setReadK(xv === null ? null : Math.max(KMIN, Math.min(KMAX, Math.round(xv))))}
        outside={(s) => (primes.length ? (
          // the primes: a row of small marks under the axis numbers
          <path d={primes.map((k) => `M${s.x(k).toFixed(1)} ${s.h - s.m.b + 17}V${s.h - s.m.b + 23}`).join('')} stroke={INK.ink} strokeWidth={1} pointerEvents="none" />
        ) : null)}
        xDomain={[KMIN - 0.7, KMAX + 0.7]}
        yDomain={[0, top]}
        xTicks={ks}
        yTicks={valueTicks(0, top, 4)}
        xTick={(k) => fmtNum(k)}
        yTick={fmtTick}
        xName={compact ? (second ? 'second number k' : 'whole number k') : second ? 'second number k (the pattern looked for)' : 'whole number k (the pattern looked for)'}
        yName={compact ? 'length of average' : 'length of the averaged pair'}
        ariaLabel={`Bars of the pair averaged along this line for each whole number from ${fmtNum(KMIN)} to ${fmtNum(KMAX)}`}
        legend={[
          { kind: 'bar', ink: 'aqua', label: 'the pair averaged along this line' },
          ...(ins.some((v) => v > 0) ? [{ kind: KMAX > 30 ? 'line' as const : 'outline' as const, ink: 'put' as const, label: 'amount put in' }] : []),
          ...(primes.length ? [{ kind: 'tick' as const, ink: 'ink' as const, label: 'small marks under the axis: primes' }] : []),
        ]}
        legendAt="nw"
        tip={(xv) => {
          const k = Math.max(KMIN, Math.min(KMAX, Math.round(xv)));
          const r = rb[k - KMIN]!;
          const pin = putIn(terms, k, by);
          return {
            at: { x: k, y: Math.max(r.length, ins[k - KMIN]!) },
            rows: [
              { name: second ? 'second number k' : 'whole number k', value: wholeWords(k) },
              { name: 'averaged pair', value: fmtPair(r.pair) },
              { name: 'its length', value: fmtNum(r.length), ink: 'aqua' },
              { name: 'its direction', value: directionOf(r.pair) === null ? 'none' : fmtDeg(directionOf(r.pair)!), ink: 'aqua' },
              { name: 'put in', value: ins[k - KMIN]! > 0 ? (Math.abs(pin.y) < 1e-12 ? fmtNum(pin.x) : fmtPair(pin)) : 'none' },
            ],
          };
        }}
        legendAvoid={avoid}
        dataKey={[rb, ins]}
        data={(s) => {
          const pitch = s.x(1) - s.x(0);
          const bw = Math.max(1, Math.min(18, pitch * 0.6));
          // thin bars (a wide range): the amount put in is a short line across its bar's slot
          const thin = pitch < 7;
          return (
            <>
              {rb.map((r, i) => {
                const X = s.x(r.k) - bw / 2;
                const hIn = ins[i]!;
                return (
                  <g key={r.k} pointerEvents="none">
                    {r.length > 1e-6 ? <rect x={X} y={s.y(r.length)} width={bw} height={Math.max(0, s.y(0) - s.y(r.length))} fill={INK.aqua} /> : null}
                    {hIn > 0 && !thin ? <rect x={X - 2.5} y={s.y(hIn)} width={bw + 5} height={Math.max(0, s.y(0) - s.y(hIn))} fill="none" stroke={INK.put} strokeWidth={1.5} /> : null}
                    {hIn > 0 && thin ? <line x1={s.x(r.k) - Math.max(1.5, pitch / 2)} x2={s.x(r.k) + Math.max(1.5, pitch / 2)} y1={s.y(hIn)} y2={s.y(hIn)} stroke={INK.put} strokeWidth={1.5} /> : null}
                  </g>
                );
              })}
            </>
          );
        }}
        marks={(s, hover) => {
          if (!hover) return null;
          const k = Math.round(hover.x);
          if (k < KMIN || k > KMAX) return null;
          const bw = Math.max(1, Math.min(18, (s.x(1) - s.x(0)) * 0.6));
          return <rect x={s.x(k) - bw / 2 - 4} y={s.m.t} width={bw + 8} height={s.h - s.m.t - s.m.b} fill={INK.ink} opacity={0.07} pointerEvents="none" />;
        }}
      />
    </Card>
  );
}

const pairText = (p: Pair) => `(${fmtNum(p.x)}, ${fmtNum(p.y)})`;

/** The kernel, written out, for the panel's "maths" button. */
export const READBACK_KERNEL = <>pattern −k, the pair (cos k·A, −sin k·A) at each position; every stored pair is multiplied by it ((a, b) × (c, d) = (a·c − b·d, a·d + b·c)), then they are added up and ÷ P</>;

/** The maths of "Amounts read back", for the box at the top: the average for the bar under the pointer
 *  (or the tallest bar), its length, and every adjustment. Reads the stores itself (it lives in the
 *  panel's title bar): the line from the store, the bar under the pointer from `useReadK`. */
export function ReadBackMaths(): JSX.Element {
  const axis = useStore((s) => s.lineAxis);
  const d = useReadBack(axis);
  return <ReadBackWorking rb={d.rb} P={d.P} kMin={d.KMIN} kMax={d.KMAX} second={d.second} unit={d.c.unit} readout={d.readout} why={d.why} differs={d.differs.length > 0} />;
}

/** Re-renders only when the bar under the pointer changes or the bars do. */
const ReadBackWorking = memo(function ReadBackWorking({ rb, P, kMin, kMax, second, unit, readout, why, differs }: {
  rb: ReadBack[]; P: number; kMin: number; kMax: number; second: boolean; unit: string; readout: string; why: string[]; differs: boolean;
}) {
  const hovered = useReadK((s) => s.k);
  // nothing pointed at: the tallest bar (the one nearest 0 of equal ones)
  let tallest = rb[0]!;
  for (const r of rb) if (r.length > tallest.length + 1e-9 || (Math.abs(r.length - tallest.length) <= 1e-9 && Math.abs(r.k) < Math.abs(tallest.k))) tallest = r;
  const r = hovered === null ? tallest : rb[hovered - kMin] ?? tallest;
  const k = r.k;
  const K = <FxN>{fmtNum(k)}</FxN>;
  const sum = { x: r.pair.x * P, y: r.pair.y * P };
  const step = 360 / P;
  return (
    <>
      <Fx nameWidth={6}
        title={<>Bar k = {fmtNum(k)}{hovered === null ? ', the tallest' : ', under the pointer'} (a Fourier coefficient)</>}
        lines={[
          { id: 'rule', name: <>bar k</>, formula: <>(stored pair × (cos k·A, −sin k·A), added over the P positions) ÷ P</> },
          { id: 'num', name: <>bar {K}</>, ink: 'c', formula: <>{pairText(sum)} ÷ {fmtNum(P)}</>, value: pairText(r.pair) },
        ]} />
      <Fx nameWidth={6} title="Bar height (Pythagoras)"
        lines={[
          { id: 'r', name: 'height', formula: <>length of the averaged pair = √(x × x + y × y)</> },
          { id: 'n', name: 'height', ink: 'c', formula: <>{lengthWorking(r.pair)}</>, value: fmtNum(r.length) },
        ]} />
      <MathsNotes items={[
        ['A', `the angle of each position on this line${unit === '°' ? '' : ' (the distance along it counted as 0° to 360°)'}`],
        ['P', `${fmtNum(P)} positions: a power of two, at least 720, and at least 4 × the widest bar or pattern on the line + 4; in the middle of each step, A = ${fmtNum(step / 2, 3)}°, ${fmtNum(step * 1.5, 3)}°, … (${fmtNum(step, 3)}° apart)`],
        ['fast method', 'all the bars come from one pass, the fast Fourier transform (FFT, a discrete Fourier transform): the same answers as pulling each k out on its own (the tests check it to 9 decimals)'],
        ['exact', 'what goes round a whole number of times, fewer than P, adds up to exactly (0, 0); a number that is not whole has no bar of its own and spreads over the bars nearby'],
        ['range of k', `${fmtNum(kMin)} to ${fmtNum(kMax)}: −8 to 8, widened to the largest whole number ${second ? 'second number ' : ''}on the line, up to ±${NUMBER_LIMIT}`],
        ['outlines', 'amount put in: the amounts of the terms whose number is k, added; nothing averaged'],
        ['direction', 'of each averaged pair: in the bar’s tip and in the written result'],
        ['written result', `at most ${READOUT_MOST} averages named, then “+ n more”`],
        ['rounding', '2 decimals'],
        ['in full', `Averaged along this line: ${readout || 'nothing'}.`],
        ...why.map((w, i): [string, string] => [i === 0 ? (differs ? 'differs, because' : 'note') : '', w]),
      ]} />
    </>
  );
});
