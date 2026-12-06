/* The maths of the arrows figure (SPEC.md sections 36 and 38), opened in place under it: adding the
   terms' pairs tip to tail, and how far each arrow turns going once round; or, on the "Two pairs"
   tab, adding, multiplying or dividing two pairs. Fx blocks and one list of facts. No kernel. */

import { SHAPES, add, fmtNum, fmtPair, lengthOf, mul, termPair, amountName, patternName, numberJoins, roundFlips, stripLineNote, fades, SPREAD_WORDS, type Pair } from '../core';
import { POSITIONS_PER_CYCLE } from '../core/limits';
import { useStore, useSpreadKey } from '../store';
import { useSlowLive } from '../ui/SlowLive';
import { Fx, type FxLine } from '../ui/Fx';
import { Say } from '../app/MathsUsed';
import { MathsNotes } from '../app/panelMaths';
import { div, timesRound, isWhole } from './maths';
import { usePlane } from './state';
import { TABLE_ROWS } from './PositionMode';

/** How many terms are written out before "+ n more". */
const FIRST = 3;

export function PlaneMaths() {
  const mode = usePlane((s) => s.mode);
  return mode === 'position' ? <PositionMaths /> : <TwoMaths />;
}

const SHEET: [string, string] = ['Sheet size', 'the sheet shows −e to e, with e the smallest of 1.25, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10 … that holds the longest chain of arrows anywhere on the trip, with 12% room.'];
const ROUNDING: [string, string] = ['Rounding', 'the table shows 2 decimals, directions to 0.1°.'];

function PositionMaths() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const measure = useStore((s) => s.measure);
  const probeV = useStore((s) => s.probe.v);
  const at = useSlowLive();
  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const pairs = live.map((t) => termPair(shape, t, at.u, at.v));
  let sum: Pair = { x: 0, y: 0 };
  for (const p of pairs) sum = add(sum, p);
  const shown = live.slice(0, FIRST);
  const U = shape.u;
  // (round the white dot, SPEC 58, 60: an arrow points at n × g, g worked out from the white dot (on
  // Rings d, the distance); nothing fades)
  useSpreadKey();
  const spread = useStore((s) => s.spread);
  const rings = spread !== 'stripes';
  const w = SPREAD_WORDS[spread === 'stripes' ? 'rings' : spread];
  const flips = roundFlips(shape) && measure === 'off';
  const strip = flips ? stripLineNote(shape, 'u', probeV) : null;
  const lines: FxLine[] = [
    { id: 'r', name: 'arrow', formula: rings ? <>amount × pattern n’s pair: length = the amount, pointing at n × {w.g}</>
      : <>amount × pattern n’s pair: length = the amount, pointing at n × {U.short} <Say>(on shapes where a pattern fades, its length is the amount × that factor)</Say></> },
    ...shown.map((t, i) => ({ id: t.id, name: `${i + 1}`, formula: <>{amountName(t.amount)} × {patternName(shape, t)}</>, value: fmtPair(pairs[i]!) })),
    ...(live.length > FIRST ? [{ id: 'more', name: '', formula: <Say>+ {live.length - FIRST} more arrows, all added in</Say> }] : []),
    { id: 's', name: 'stored', formula: live.length ? <>x: {pairs.slice(0, FIRST).map((p) => fmtNum(p.x)).join(' + ')}{live.length > FIRST ? ' + …' : ''}; y: {pairs.slice(0, FIRST).map((p) => fmtNum(p.y)).join(' + ')}{live.length > FIRST ? ' + …' : ''}</> : <Say>nothing in the {shape.noun}: (0, 0)</Say>, value: fmtPair(sum), ink: 'c' },
  ];
  const rounds: FxLine[] = measure !== 'off' ? [
    { id: 'm', name: 'trip', formula: <Say>Measure is on: Go once round walks the marker along the Measure {measure === 'between' ? 'path' : 'loop'}</Say> },
  ] : rings ? [
    { id: 'r', name: w.marks, formula: <Say>the {w.marks} go with the white dot: there {w.g} = 0, so each arrow stays at its amount</Say> },
  ] : shown.map((t) => ({
    id: t.id, name: patternName(shape, t).replace('pattern ', 'pattern '),
    formula: <>{fmtNum(t.n)} × 360° = {fmtNum(t.n * 360)}°: {timesRound(t.n)}{!U.wraps ? '' : !numberJoins(shape, t.n) ? ', does not join up' : flips && !isWhole(t.n) ? ', turned 180°: that fits across the middle line' : ''}</>,
  }));
  return (
    <>
      <Fx nameWidth={7} title="Adding pairs, arrows laid tip to tail (vector addition)" lines={lines} />
      <Fx nameWidth={9} title={rings && measure === 'off' ? `Going once ${U.wraps ? 'round' : 'along'} ${U.plain}` : `Going once ${U.wraps ? 'round' : 'along'} ${U.plain}: each arrow turns at its own rate`} lines={rounds.length ? rounds : [{ id: 'e', name: '', formula: <Say>nothing in the {shape.noun}</Say> }]} />
      <MathsNotes items={[
        ['Tip to tail', 'each arrow starts where the one before it ends; an arrow is the same pair wherever it is drawn.'],
        ['Table', `the ${TABLE_ROWS} largest amounts get a row, in the list’s order; the rest are added in and counted.`],
        ['Dragging', 'the stored pair can be dragged along the faint path: that moves the white dot. A position gives a pair, not the other way round, so the dot stays on the path.'],
        ...(fades(shape) && !rings ? [['Lengths', `on the ${shape.noun} an arrow’s length depends on ${shape.v.plain} only, so going once round they stay the same.`] as [string, string]] : []),
        ['Path', `the tip’s path is drawn through at least 360 positions (${3 * POSITIONS_PER_CYCLE} for each time the fastest pattern goes round), joined by straight lines.`],
        ['Go once round', 'takes 7 seconds; with reduced motion, 12 steps 0.65 seconds apart. Any other move of the position stops it.'],
        ['Angles', 'the table writes n × the angle as it comes; past 360° (or below 0°) it points the same way as that angle less (or plus) whole times 360°: 448° is 88°.'],
        SHEET, ROUNDING,
        ...(strip ? [['Strip', strip] as [string, string]] : []),
      ]} />
    </>
  );
}

function TwoMaths() {
  const z = usePlane((s) => s.z), w = usePlane((s) => s.w), op = usePlane((s) => s.op);
  const q = w.x * w.x + w.y * w.y;
  const d = div(z, w);
  const lines: FxLine[] = op === 'add' ? [
    { id: 'r', name: 'sum', formula: <>(a, b) + (c, d) = (a + c, b + d) <Say>x’s added, y’s added; on the sheet the second arrow starts at the tip of the first</Say></> },
    { id: 'n', name: 'here', formula: <>({fmtNum(z.x)} + {fmtNum(w.x)}, {fmtNum(z.y)} + {fmtNum(w.y)})</>, value: fmtPair(add(z, w)), ink: 'c' },
  ] : op === 'multiply' ? [
    { id: 'r', name: 'product', formula: <>(a, b) × (c, d) = (a·c − b·d, a·d + b·c) <Say>the lengths multiply and the directions add</Say></> },
    { id: 'n', name: 'here', formula: <>({fmtNum(z.x)}·{fmtNum(w.x)} − {fmtNum(z.y)}·{fmtNum(w.y)}, {fmtNum(z.x)}·{fmtNum(w.y)} + {fmtNum(z.y)}·{fmtNum(w.x)})</>, value: fmtPair(mul(z, w)), ink: 'c' },
  ] : [
    { id: 'r', name: 'quotient', formula: <>(a, b) ÷ (c, d) = ((a·c + b·d) ÷ q, (b·c − a·d) ÷ q), q = c·c + d·d <Say>the lengths divide and the directions subtract; the result × the second pair gives the first back</Say></> },
    { id: 'q', name: 'q', formula: <>{fmtNum(w.x)}·{fmtNum(w.x)} + {fmtNum(w.y)}·{fmtNum(w.y)}</>, value: fmtNum(q) },
    { id: 'n', name: 'here', formula: d ? <>(({fmtNum(z.x)}·{fmtNum(w.x)} + {fmtNum(z.y)}·{fmtNum(w.y)}) ÷ {fmtNum(q)}, ({fmtNum(z.y)}·{fmtNum(w.x)} − {fmtNum(z.x)}·{fmtNum(w.y)}) ÷ {fmtNum(q)})</> : <Say>the second pair is (0, 0): nothing to divide by, so no result is drawn</Say>, value: d ? fmtPair(d) : 'none', ink: 'c' },
  ];
  const name = op === 'add' ? 'Adding two pairs (vector addition)' : op === 'multiply' ? 'Multiplying two pairs (complex multiplication)' : 'Dividing two pairs (complex division)';
  return (
    <>
      <Fx nameWidth={8} title={name} lines={lines} />
      <MathsNotes items={[
        ['Sheet size', 'the sheet shows −e to e (e as for the arrows, at least 3), and holds still while a pair is dragged.'],
        ['Limit', 'a second pair shorter than 0.000001 counts as (0, 0) when dividing.'],
        ['Off the sheet', 'a result past the edge is drawn as a dashed arrow to the edge, with a cross.'],
        ['Rounding', 'numbers to 2 decimals, directions to 0.1°; the buttons set pairs to 3 decimals.'],
      ]} />
    </>
  );
}
