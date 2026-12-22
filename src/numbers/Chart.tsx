/* The number chart: 0 to 99, with the primes marked and each number's amount shown as a shade
   (SPEC.md section 23.1 item 2). One bar in the left column, shut on a first visit (SPEC 62.2).

   Nothing in this panel changes height when something is pressed or pointed at: the key is one line,
   and the slot under the grid (SPEC.md section 34) is a box of two lines.

   Speed (section 18): the cells are memoised buttons whose props are plain values, so a click
   redraws the one cell that changed; every pointer and key handler sits once on the grid. Pointing at
   cells changes one string in the slot store, so only the slot redraws. */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { SHAPES, fmtNum, lengthOf, isPlainAmount, type Term } from '../core';
import { CHART_MAX, isPrime, chartTerms, factorise, divisors } from '../core/primes';
import { useStore } from '../store';
import { FoldPanel } from '../ui/FoldPanel';
import { Stepper } from '../ui/Stepper';
import { PanelMaths } from '../app/panelMaths';
import { PointSlot, useSlotKey, useSlots, type SlotText } from '../app/pointSlot';
import { useChart, pointCell, WIDE_MIN, WIDE_MAX } from './state';
import { ChartMaths } from './ChartMaths';


const NUMS = Array.from({ length: CHART_MAX + 1 }, (_, i) => i);
const PRIME = NUMS.map(isPrime);

/** The shade steps: a larger amount, a darker cell. 0 is out. */
const SHADES = [
  { lv: 1, label: '1' }, { lv: 2, label: '2' }, { lv: 3, label: '3–4' }, { lv: 4, label: '5–7' }, { lv: 5, label: '8+' },
];
export function shadeOf(t: Term): number {
  const a = lengthOf(t.amount);
  if (a <= 1 + 1e-9) return 1;
  if (a <= 2 + 1e-9) return 2;
  if (a <= 4 + 1e-9) return 3;
  if (a <= 7 + 1e-9) return 4;
  return 5;
}

/** The amount written small in a cell: none for 1, else the count ("2", "12", "0.5"). An amount
 *  below 0 or with a direction (after an operation) does not fit in a cell: it shows "…". */
function amountMark(t: Term): string | null {
  const a = t.amount;
  if (Math.abs(a.y) < 1e-12 && a.x > 0) return Math.abs(a.x - 1) < 1e-9 ? null : fmtNum(a.x);
  return '…';
}

const Cell = memo(function Cell(p: { n: number; lv: number; amt: string | null; tab: boolean; noun: string }) {
  const prime = PRIME[p.n]!;
  const fill = p.lv > 0;
  return (
    <button
      type="button" className="nc" data-n={p.n} data-prime={prime ? 'true' : undefined} data-amt={p.amt ? 'true' : undefined}
      data-lv={fill ? p.lv : undefined} aria-pressed={fill} tabIndex={p.tab ? 0 : -1}
      aria-label={`${p.n}${prime ? ', prime' : ''}${fill ? `, in the ${p.noun}${p.amt ? `, amount ${p.amt}` : ''}` : ''}`}
    >
      <span className="nc-n">{p.n}</span>
      {p.amt && <span className="nc-a">{p.amt}</span>}
    </button>
  );
});

/** What a number is, for the slot: made of, prime or not; what divides it; in the shape or not. */
function cellSay(n: number, t: Term | undefined, noun: string): SlotText {
  const d = divisors(n);
  const made = n === 0 ? '0: every number divides 0' : n === 1 ? '1: not prime (a prime is above 1)'
    : isPrime(n) ? `${n}: prime` : `${n} = ${factorise(n).join(' × ')}: not prime`;
  const div = n === 0 ? '' : `divided by ${d.join(', ')}: ${d.length} number${d.length === 1 ? '' : 's'}`;
  const a = t ? t.amount : null;
  const inNow = a ? `in the ${noun}, amount ${isPlainAmount(a) ? fmtNum(a.x) : `length ${fmtNum(lengthOf(a))}`}; press: out` : 'press: in at amount 1';
  const text = `${made}. ${div ? div + '. ' : ''}${inNow}`;
  return { formula: <>{made}<br />{div ? <>{div}; </> : null}<span className="pslot-dim">{inNow}</span></>, text };
}

function ChartSlot() {
  const key = useSlotKey('chart');
  const terms = useStore((s) => s.terms);
  const noun = useStore((s) => SHAPES[s.shapeId].noun);
  const wide = useChart((s) => s.wide);
  const inMap = useMemo(() => chartTerms(terms), [terms]);
  let say: SlotText;
  if (key.startsWith('cell:')) {
    const n = Number(key.slice(5));
    say = cellSay(n, inMap.get(n), noun);
  } else if (key.startsWith('wide')) {
    const f = `${wide} to a row: row r holds ${wide}·r to ${wide}·r + ${wide - 1}; the multiples of ${wide} line up in the first column`;
    say = { name: 'wide:', formula: <>{f}</>, text: `wide: ${f}` };
  } else {
    say = { name: 'prime:', formula: <>above 1, and divided only by 1 and itself</>, text: 'prime: above 1, and divided only by 1 and itself' };
  }
  return <PointSlot say={say} />;
}

function ChartBody() {
  const terms = useStore((s) => s.terms);
  const noun = useStore((s) => SHAPES[s.shapeId].noun);
  const wide = useChart((s) => s.wide);
  const rowsMost = useChart((s) => s.rowsMost);
  const inMap = useMemo(() => chartTerms(terms), [terms]);
  const [focusN, setFocusN] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<boolean | null>(null);
  // Should anything above the chart ever grow as numbers go in, a change made from the chart keeps
  // the grid where it was on screen (so a drag across never slides onto the wrong cells): its top is
  // noted before the change and the dock (or the page) is scrolled by however far it moved.
  const anchor = useRef<number | null>(null);
  const hold = () => { if (grid.current) anchor.current = grid.current.getBoundingClientRect().top; };
  useLayoutEffect(() => {
    const before = anchor.current;
    anchor.current = null;
    if (before === null || !grid.current) return;
    const delta = grid.current.getBoundingClientRect().top - before;
    if (Math.abs(delta) < 0.5) return;
    let el: HTMLElement | null = grid.current.parentElement;
    while (el && !(el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    if (el) el.scrollTop += delta;
    else window.scrollBy(0, delta);
  }, [terms]);

  useEffect(() => {
    const up = () => { drag.current = null; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);

  const cellOf = (el: EventTarget | null): number | null => {
    const c = (el as HTMLElement | null)?.closest?.('[data-n]') as HTMLElement | null;
    return c ? Number(c.dataset.n) : null;
  };
  const toggle = (n: number) => { hold(); useStore.getState().setNumber(n, !chartTerms(useStore.getState().terms).has(n)); };
  const focusCell = (n: number) => {
    setFocusN(n);
    (grid.current?.querySelector(`[data-n="${n}"]`) as HTMLElement | null)?.focus({ preventScroll: false });
  };

  const onDown = (e: PointerEvent) => {
    const n = cellOf(e.target);
    if (n === null || e.button !== 0) return;
    e.preventDefault(); // no text selection while dragging across
    const on = !chartTerms(useStore.getState().terms).has(n);
    drag.current = on;
    hold();
    useStore.getState().setNumber(n, on);
    setFocusN(n);
    (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.focus({ preventScroll: true });
  };
  const onOver = (e: PointerEvent) => {
    const n = cellOf(e.target);
    if (n === null) return;
    pointCell(n);
    if (drag.current !== null && (e.buttons & 1)) { hold(); useStore.getState().setNumber(n, drag.current); }
  };
  const onKey = (e: KeyboardEvent) => {
    const n = cellOf(e.target);
    if (n === null) return;
    const move: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide };
    if (e.key in move) {
      e.preventDefault();
      focusCell(Math.max(0, Math.min(CHART_MAX, n + move[e.key]!)));
    } else if (e.key === 'Home') { e.preventDefault(); focusCell(n - (n % wide)); }
    else if (e.key === 'End') { e.preventDefault(); focusCell(Math.min(CHART_MAX, n - (n % wide) + wide - 1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(n); }
  };

  return (
    <div className="nchart">
      {/* the marks, named in one line (SPEC.md section 34) */}
      <div className="nc-key" aria-hidden="true" title={`The corner mark: prime. A filled cell: in the ${noun}, darker for a larger amount; a small number in a cell is the amount, when it is not 1.`}>
        <span><i className="nc-sw nc-sw-prime" />prime</span>
        <span className="nc-key-in">in the {noun}, amount:</span>
        <span className="nc-key-shades">{SHADES.map((s) => <i key={s.lv} className="nc-sw nc-sw-step num" data-lv={s.lv}>{s.label}</i>)}</span>
      </div>
      <div
        ref={grid} className="nc-grid" role="group" style={{ gridTemplateColumns: `repeat(${wide},minmax(0,1fr))`, minHeight: rowsMost * 28 - 2 }}
        aria-label={`Number chart, 0 to 99, ${wide} to a row: press a number to put it in the ${noun} or take it out; arrow keys move`}
        onPointerDown={onDown} onPointerOver={onOver}
        onKeyDown={onKey}
        onFocus={(e) => { const n = cellOf(e.target); if (n !== null) { setFocusN(n); pointCell(n); } }}
        onClick={(e) => { const n = cellOf(e.target); if (n !== null && e.detail === 0) toggle(n); }}
      >
        {NUMS.map((n) => {
          const t = inMap.get(n);
          return <Cell key={n} n={n} lv={t ? shadeOf(t) : 0} amt={t ? amountMark(t) : null} tab={n === focusN} noun={noun} />;
        })}
      </div>
      <ChartSlot />
    </div>
  );
}

function WideTool() {
  const wide = useChart((s) => s.wide);
  const setWide = useChart((s) => s.setWide);
  const point = () => useSlots.getState().point('chart', 'wide');
  return (
    <span className="nc-wide" onPointerOver={point} onFocus={point}>
      <span className="stepper-l">wide:</span>
      <Stepper
        label="Cells to a row" value={wide} canMinus={wide > WIDE_MIN} canPlus={wide < WIDE_MAX}
        onMinus={() => setWide(wide - 1)} onPlus={() => setWide(wide + 1)}
      />
    </span>
  );
}

/** The chart panel, in the left dock under "In the {noun}": one bar, shut on a first visit (SPEC 62.2;
 *  its rules were cut, 2026-12-01: mothball/src/numbers/Rules.tsx). */
export function ChartPanel() {
  return (
    <FoldPanel id="chart" title="Number chart" level={2} defaultOpen={false} revealOnOpen
      tools={<><PanelMaths id="chart" name="Number chart">{() => <ChartMaths />}</PanelMaths><WideTool /></>}>
      {() => <ChartBody />}
    </FoldPanel>
  );
}
