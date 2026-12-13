/* "Pull a number out" (SPEC.md section 21, the second cut of section 20): a panel to experiment with
   getting a number out of the shape. The shape stores only the added-up pair at each position; a
   number k comes out by testing for it: 1 pick k; 2 along the line through your position, turn every
   stored pair back by k × its angle; 3 average the turned-back pairs.

   Top to bottom (sections 35 and 42): what he sets; the result as one line of formula (with "take it
   out" and the shelf); how, at your position (the three steps as a table of three rows, then one
   figure: the sheet showing the turn itself, or the three steps as stacked plots along the whole
   line); why it works (a table of what is in the shape, each term's own average worked out). No
   sentences in the body (section 38): how to use a control is its tip; the reasons for the result,
   the line, why "take it out" is off, and the working written out (the kernel, the multiplying, the
   average, why only k is left, every adjustment) are the panel's maths, in the box at the top.

   The panel is a FoldPanel: its body is built only while it is open and in view, and all the store
   reading and maths happen inside the body. The body does not read `live` (your position): only the
   small parts that follow it do (<HereLines>, the sheet's moving marks, the plots' markers), so
   moving your position re-renders those and nothing else. */

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SHAPES, fmtNum, isWhole, lengthOf, directionOf, stripLineNote, NUMBER_LIMIT, type Coord, type Pair, type ShapeInfo, type Term } from '../core';
import { pairOnLine, loopAngle, type Axis } from '../core/analyse';
import { lineCloses, lineJoins, lineNumber, lineRows, pullFromRows, sheetPositions, pullOnLine, takeOutBlock, termAverages, turnBack, turnOf, turnedAt } from '../core/pull';
import { FoldPanel } from '../ui/FoldPanel';
import { PanelMaths } from '../app/panelMaths';
import { PullMathsNow, PullKernel } from './Maths';
import { useOverflows } from '../views/MathsUsed';
import { Stepper } from '../ui/Stepper';
import { useStore } from '../store';
import { DOT_NAME } from '../inspect/dots';
import { arrowKeys, pick } from '../views/common';
import { coordAt, coordGoing, coordPlain, coordTick } from '../views/words';
import { Steps, type StepsData } from './Steps';
import { Paper, type PaperData } from './Paper';
import { usePlaneMaster } from '../plane/master';
import { usePull, useCalmPosition, goOnceRound, takeOutNow, putAllBack, shelfBack, everyRows } from './state';
import {
  resultLine, resultText, blockWords, shelfWords, pulledName, whyTable, turnWords, directionWords, lineGoesRound, pairOrZero, deg,
  type WhyTable,
} from './words';

/** At most this many chips (the 2.5 chip included). */
const CHIPS_MAX = 40;
const NOT_WHOLE = 2.5;

export function PullPanel() {
  return (
    // (it pulls stripes: switched off in place on Rings, SPEC 58.7)
    <FoldPanel id="pull" title="Pull a number out" fig defaultOpen={false} bodyClass="pull-body" stripesOnly
      tools={<PanelMaths id="pull" name="Pull a number out" kernel={<PullKernel />} stripesOnly>{() => <PullMathsNow />}</PanelMaths>}>
      {() => <PullBody />}
    </FoldPanel>
  );
}

/** The first round number at or above v: 1, 1.2, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8 times a power of ten. */
function niceCeil(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10]) if (m * p >= v - 1e-9) return m * p;
  return 10 * p;
}
const niceExtent = (v: number) => Math.max(1, niceCeil(v * 1.12));

/** The chips: −8 to 8, every whole number in the shape outside that, and k itself, in number order,
 *  at most CHIPS_MAX with the 2.5 chip (the ones nearest 0 kept). */
function chipNumbers(present: Set<number>, k: number): number[] {
  const base = Array.from({ length: 17 }, (_, i) => i - 8);
  const extra = [...present].filter((n) => isWhole(n) && Math.abs(n) > 8 && Math.abs(n) <= NUMBER_LIMIT);
  if (isWhole(k) && Math.abs(k) > 8 && !extra.includes(k)) extra.push(k);
  extra.sort((a, b) => (a === k ? -1 : b === k ? 1 : Math.abs(a) - Math.abs(b) || a - b));
  const kept = extra.slice(0, CHIPS_MAX - 1 - base.length);
  return [...base, ...kept].sort((a, b) => a - b);
}

/** The typed number: a whole number from −99 to 99, or the reason it is refused. */
function readTyped(s: string): number | string {
  const t = s.trim().replace('−', '-');
  if (!t) return 'type a whole number';
  if (!/^[-+]?\d+$/.test(t)) return 'not a whole number';
  const v = Number(t);
  if (Math.abs(v) > NUMBER_LIMIT) return `only −${NUMBER_LIMIT} to ${NUMBER_LIMIT}`;
  return v === 0 ? 0 : v;
}

function PullBody() {
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  const axis = useStore((s) => s.lineAxis);
  // the line is held at the picked position's other coordinate: only that number is read here
  const fixed = useStore((s) => (s.lineAxis === 'u' ? s.probe.v : s.probe.u));
  const k = usePull((s) => s.k);
  const mode = usePull((s) => s.mode);
  const N = usePull((s) => s.N);
  const shelf = usePull((s) => s.shelf);
  const walking = usePull((s) => s.walkT !== null);
  // while this body is built (the panel open and in view) it is the complex plane's guest
  const slot = usePlaneMaster((s) => s.slot);
  useEffect(() => {
    usePlaneMaster.getState().setGuest('pull');
    return () => usePlaneMaster.getState().setGuest(null);
  }, []);
  const [typed, setTyped] = useState('');
  const [typedWhy, setTypedWhy] = useState<string | null>(null);
  const chipBox = useRef<HTMLDivElement>(null);
  // the chip box is two rows that scroll inside: keep the chosen chip in view there (only the box
  // scrolls, never the dock or the page)
  useEffect(() => {
    const box = chipBox.current;
    const on = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!box || !on) return;
    const top = on.offsetTop, bottom = top + on.offsetHeight; // the box is the chips' offset parent
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [k, terms]);
  const shape = SHAPES[shapeId];
  const c = axis === 'u' ? shape.u : shape.v;
  const held = axis === 'u' ? shape.v : shape.u;
  const every = mode === 'every';

  // each term's pairs along the line, worked out once per change of the list, the line or k: dragging
  // the white dot (which moves the line's other coordinate) then costs one multiplication per pair
  const rows = useMemo(() => everyRows(shape, terms, axis, k), [shape, terms, axis, k]);
  // the line of turned-back pairs on the sheet: 48 positions a round, so a line that goes round many
  // times stays a thin line (each round lies on the last to within half a pixel)
  const sheetRows = useMemo(() => {
    const n = sheetPositions(terms, k, axis);
    return n === rows.ts.length ? null : lineRows(shape, terms, axis, k, n);
  }, [shape, terms, axis, k, rows]);
  const work = useMemo(() => {
    // every position: enough positions for the fastest thing drawn (positionsFor), and exact for the average
    const { pulled: all, parts } = pullFromRows(shape, rows, fixed);
    const used = every ? all : pullOnLine(shape, terms, axis, fixed, k, N);
    const endStored = pairOnLine(shape, terms, axis, c.max, fixed);
    const endTurned = turnedAt(shape, terms, axis, fixed, k, c.max);
    let big = 0, reach = 0;
    for (const p of all.stored) { big = Math.max(big, Math.abs(p.x), Math.abs(p.y)); reach = Math.max(reach, lengthOf(p)); }
    // drawn closed only where the line itself comes back (not once round the Möbius strip)
    const joins = lineJoins(shape, terms, axis, fixed, k) && lineCloses(shape, axis, fixed);
    const steps: StepsData = {
      ts: [...all.ts, c.max], stored: [...all.stored, endStored], turned: [...all.turned, endTurned],
      used, N: every ? null : N, top: Math.max(1, niceCeil(big * 1.08)),
    };
    const paper: PaperData = {
      turned: sheetRows ? pullFromRows(shape, sheetRows, fixed).pulled.turned : all.turned, dots: every ? null : used.turned, used, joins,
      extent: niceExtent(Math.max(reach, lengthOf(used.average))), reach,
    };
    const says = resultLine({ shape, terms, axis, fixed, k, everyPosition: every, N, average: used.average });
    const block = takeOutBlock(shape, terms, axis, fixed, k, every, used.average);
    const why = lineGoesRound(shape, axis)
      ? whyTable(shape, axis, k, every ? null : N, every ? parts : termAverages(shape, terms, axis, fixed, k, N), used.average)
      : null;
    return { steps, paper, says, block, why, average: used.average };
  }, [shape, terms, axis, fixed, k, every, N, c, rows, sheetRows]);

  const live = terms.filter((t) => lengthOf(t.amount) > 1e-12);
  const lineNote = stripLineNote(shape, axis, fixed);
  const halves = shape.n === 'half';
  // the line, for the tip of "Go once round" (and a row of the panel's maths)
  const lineText = `The line: ${coordGoing(c)} from ${coordTick(c, c.min)} to ${coordTick(c, c.max)}, at ${coordAt(held, fixed)}.${lineNote ? ` ${lineNote}` : ''}`;
  // the numbers this line reads that are in the shape now: a dot under their chips
  const present = new Set(live.map((t) => lineNumber(t, axis)));
  const chips = chipNumbers(present, k);
  const keys = arrowKeys(shape, axis) as (e: KeyboardEvent<SVGSVGElement>) => void;
  const pickTo = (t: number) => pick(shape, axis === 'u' ? { u: t } : { v: t });
  const name = pulledName(shape, axis, k);
  const avg: Pair = work.average;
  const kText = fmtNum(k);
  const third = `the average over ${every ? 'every position' : `the ${N} position${N === 1 ? '' : 's'}`}`;
  const said = resultText(work.says);
  const blocked = work.block !== null ? blockWords(work.block, shape, axis, k) : null;
  // (what putting the shelf back would give: refused, the shelf kept, where an amount would be too large)
  const back = shelf.length ? shelfBack() : null;
  const submit = () => {
    const v = readTyped(typed);
    if (typeof v === 'string') { setTypedWhy(v); return; }
    setTypedWhy(null);
    usePull.getState().setK(v);
  };

  return (
    <div className="pull">
      <div className="pull-ctl">
        <div className="pull-ctl-row">
          {/* a control's own label (views-ctl-l: counted with its control, SPEC.md section 38.1) */}
          <span className="pull-ctl-l views-ctl-l" id="pull-k-l">Number to pull out, k</span>
          <span className="pull-note pull-key" title={`A dot under a number: it is in the ${shape.noun} now. A dashed edge: ${halves ? 'a half number' : 'not whole'}.`}><span className="pull-key-dot" aria-hidden="true" /> in the {shape.noun}</span>
          <div className="pull-chips" role="radiogroup" aria-labelledby="pull-k-l" ref={chipBox}>
            {[...chips, NOT_WHOLE].map((n) => {
              const inside = present.has(n);
              const odd = isWhole(n) ? '' : halves ? 'a half number' : 'not whole';
              return (
                <button
                  key={n} type="button" role="radio" aria-checked={k === n}
                  className={'pull-chip' + (odd ? ' pull-chip-odd' : '') + (inside ? ' pull-chip-in' : '')}
                  aria-label={`Pull out ${fmtNum(n)}${odd ? ` (${odd})` : ''}${inside ? `, which is in the ${shape.noun}` : ''}`}
                  title={`${fmtNum(n)}${inside ? `: in the ${shape.noun} now (the dot)` : ''}${odd ? `: ${odd} (the dashed edge)` : ''}`}
                  onClick={() => { setTypedWhy(null); usePull.getState().setK(n); }}
                >{fmtNum(n)}</button>
              );
            })}
          </div>
        </div>
        <div className="pull-ctl-row pull-type-row">
          <label className="pull-type">
            <span className="pull-ctl-l">or type</span>
            <input
              type="text" inputMode="numeric" className="pull-type-in num" value={typed} placeholder={`−${NUMBER_LIMIT} to ${NUMBER_LIMIT}`}
              title={`A whole number from −${NUMBER_LIMIT} to ${NUMBER_LIMIT}; Enter sets k`}
              aria-describedby={typedWhy ? 'pull-type-why' : undefined}
              onChange={(e) => { setTyped(e.target.value); setTypedWhy(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
            />
          </label>
          {/* always there (one line, cut with an ellipsis, whole in its tip), so a refusal moves nothing */}
          <span id="pull-type-why" className="pull-type-why" role="status" title={typedWhy ?? undefined}>{typedWhy ?? ''}</span>
        </div>
        <div className="pull-ctl-row pull-ctl-line">
          <span className="pull-ctl-l views-ctl-l" id="pull-mode-l">Average over</span>
          <span className="seg" role="radiogroup" aria-labelledby="pull-mode-l">
            <button type="button" role="radio" aria-checked={mode === 'every'} onClick={() => usePull.getState().setMode('every')}>every position</button>
            <button type="button" role="radio" aria-checked={mode === 'n'} onClick={() => usePull.getState().setMode('n')}>N positions</button>
          </span>
          {/* kept in its place (unseen) while every position is averaged, so the row never re-wraps */}
          <span className="pull-n" style={mode === 'n' ? undefined : { visibility: 'hidden' }} aria-hidden={mode === 'n' ? undefined : true}>
            <span className="pull-ctl-l views-ctl-l">N</span>
            <Stepper label="N, how many positions" value={N} canMinus={mode === 'n' && N > 1} canPlus={mode === 'n' && N < 16}
              onMinus={() => usePull.getState().setN(N - 1)} onPlus={() => usePull.getState().setN(N + 1)} />
          </span>
        </div>
      </div>

      <div className={'pull-result' + (work.says.notAmount ? ' is-bad' : '')} aria-live="polite">
        {/* what came out, one line of formula in two lines' room (a longer one ends in "…", whole in its
            tip; the reasons in full are the first row of the panel's maths), so "Take … out" and
            everything under it keep their places whatever k and the list are (SPEC.md sections 28, 42) */}
        <p className="pull-said num" title={said}>
          {work.says.head} = <PairText p={work.says.pair} />{work.says.tail ? `: ${work.says.tail}` : ''}
        </p>
        {/* the reason it is off is the button's tip (a disabled button shows no tip of its own) */}
        <span className="pull-take-tip" title={blocked ?? `Take ${name} out of the ${shape.noun} and put it on the shelf`}>
          <button type="button" className="tbtn" disabled={blocked !== null} onClick={() => takeOutNow(k)}>
            Take {name} out of the {shape.noun}
          </button>
        </span>
        {/* kept in its place (unseen) until something is taken out */}
        <div className="pull-take-row pull-shelf-row" style={shelf.length ? undefined : { visibility: 'hidden' }} aria-hidden={shelf.length ? undefined : true}>
          <span className="pull-shelf" title={shelf.length ? `${shelfWords(shape, shelf)}${back && !back.ok ? `. They cannot go back: ${back.why}` : ''}` : undefined}>taken out: <span className="num">{shelf.length ? shelfWords(shape, shelf) : 'nothing'}</span></span>
          <button type="button" className="tbtn" disabled={!back || !back.ok} onClick={() => { putAllBack(); }}>Put them all back</button>
        </div>
      </div>

      <section className="pull-sec" aria-label="How, at your position">
        <StepsTable shape={shape} terms={terms} axis={axis} fixed={fixed} c={c} k={k} third={third} average={avg} />
        <div className="pull-figrow">
          <button type="button" className="tbtn pull-go" aria-pressed={walking} onClick={goOnceRound}
            title={`${c.wraps ? 'Go once round' : 'Go once across'}: the white dot moves along the line. ${lineText}`}>
            {walking ? 'Stop' : c.wraps ? 'Go once round' : 'Go once across'}
          </button>
        </div>
        {/* the three steps as plots along the whole line, here; one stored pair and its turn on graph
            paper is drawn in the complex plane at the top of the column, as its guest (UX.md section 3:
            one sheet of graph paper on this side, and this panel has none of its own) */}
        <div className="pull-fig">
          <Steps shape={shape} terms={terms} axis={axis} fixed={fixed} c={c} k={k} data={work.steps} onPick={pickTo} onKey={keys} />
        </div>
        {slot ? createPortal(<Paper shape={shape} terms={terms} axis={axis} fixed={fixed} c={c} k={k} data={work.paper} />, slot) : null}
      </section>

      <section className="pull-sec" aria-label="Why it works">
        {work.why
          ? <WhyTableView why={work.why} k={kText} noun={shape.noun} />
          : (
            // the same room as the table, so changing the line or the shape moves nothing under it
            <>
              <div className="pull-table-box"><p className="pull-none" title={`Going ${coordPlain(c)} nothing goes round, so there is nothing to tabulate: the result says why.`}>no table</p></div>
              <p className="views-boxsays" />
            </>
          )}
      </section>
    </div>
  );
}

interface LiveIn { shape: ShapeInfo; terms: Term[]; axis: Axis; fixed: number; c: Coord; k: number }

/** A pair with x in the x colour and y in the y colour. */
function PairText({ p }: { p: Pair }) {
  return <span className="num">(<span className="c-x">{fmtNum(p.x)}</span>, <span className="c-y">{fmtNum(p.y)}</span>)</span>;
}


/** One line of numbers in a cell of the steps table (a long sum wraps into the room its row keeps). */
function Ln({ children }: { children: ReactNode }) {
  return <div className="pull-ln">{children}</div>;
}

/** The three steps at your position as a table of three rows (step, what, the numbers): fixed
 *  places, only the numbers change (SPEC.md section 42). Follows `live`. */
const StepsTable = memo(function StepsTable(p: LiveIn & { third: string; average: Pair }) {
  const { shape, terms, axis, fixed, c, k } = p;
  const t = useCalmPosition(axis);
  const measuring = useStore((s) => s.measure !== 'off');
  const A = loopAngle(c, t);
  const stored = pairOnLine(shape, terms, axis, t, fixed);
  const turned = turnBack(stored, k, A);
  const turn = turnOf(k, A);
  const d0 = directionOf(stored);
  const sum = turnWords(turn);
  const dir = directionWords(stored, turn);
  const dir1 = d0 !== null && lengthOf(stored) >= 0.005 ? `direction ${deg(Math.round(d0 * 10) / 10 % 360)}` : 'no direction';
  const zero = pairOrZero(p.average) === '(0, 0)';
  return (
    <table className="pull-steps">
      <thead>
        <tr className="pull-r0">
          <th scope="col">step</th>
          <th scope="col">what</th>
          <th scope="col"><div className="pull-cell">
            <Ln>{measuring ? `at ${DOT_NAME.travelling},` : 'at your position,'}</Ln>
            {/* on a line whose coordinate is not an angle, the angle it counts as is in row 2's sum
                and in the panel's maths ("A on this line") */}
            <Ln><span className="pull-tab">{coordAt(c, t)}</span></Ln>
          </div></th>
        </tr>
      </thead>
      <tbody>
        <tr className="pull-r1">
          <td><b className="pull-step">1</b></td>
          <td><div className="pull-cell">stored here</div></td>
          <td><div className="pull-cell">
            <Ln><PairText p={stored} /></Ln>
            <Ln><span className="pull-tab">{dir1}</span></Ln>
          </div></td>
        </tr>
        <tr className="pull-r2">
          <td><b className="pull-step">2</b></td>
          <td><div className="pull-cell">turned back by {fmtNum(k)} × the angle</div></td>
          <td><div className="pull-cell">
            <Ln><span className="pull-tab">{sum}</span></Ln>
            <Ln><PairText p={turned} /></Ln>
            <Ln><span className="pull-tab">{dir}</span></Ln>
          </div></td>
        </tr>
        <tr className="pull-r3">
          <td><b className="pull-step">3</b></td>
          <td><div className="pull-cell">{p.third}</div></td>
          <td><div className="pull-cell">
            <Ln>{zero ? <span className="num">(0, 0)</span> : <PairText p={p.average} />}</Ln>
          </div></td>
        </tr>
      </tbody>
    </table>
  );
});

/** What turning back does to each thing in the shape, each one's own average worked out (section 21). */
const WhyTableView = memo(function WhyTableView({ why, k, noun }: { why: WhyTable; k: string; noun: string }) {
  // a box of one height that scrolls inside: one row per thing in the shape (SPEC.md section 28),
  // with one line under it saying what it holds (section 31)
  const box = useRef<HTMLDivElement>(null);
  const more = useOverflows(box);
  const n = why.rows.length + (why.more ? 1 : 0);
  return (
    <>
    <div className="pull-table-box" ref={box}>
    <table className="pull-table" aria-label={`What turning back by ${k} × the angle does to each thing in the ${noun}`}>
      <thead>
        <tr><th scope="col">in the {noun}</th><th scope="col">after turning back it goes round</th><th scope="col">its own average</th></tr>
      </thead>
      <tbody>
        {why.rows.map((r) => (
          <tr key={r.id} className={r.survives ? 'is-kept' : ''}>
            <td>{r.name}</td><td>{r.round}</td><td className="num">{r.average}</td>
          </tr>
        ))}
        {why.more ? <tr className="pull-table-more"><td colSpan={3}>{why.more}</td></tr> : null}
      </tbody>
      <tfoot>
        <tr><th scope="row">all of it</th><td /><td className="num">{why.total}</td></tr>
      </tfoot>
    </table>
    </div>
    {/* how much the table holds, only when it holds more than it shows; the line keeps its place */}
    <p className="views-boxsays" title={more ? `${n} row${n === 1 ? '' : 's'} and the total` : undefined}>{more ? 'more below: scroll' : ''}</p>
    </>
  );
});
