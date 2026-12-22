import { useDraggable } from '@dnd-kit/core';
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  SHAPES, OPS, fmtNum, fmtDeg, fmtCoord, patternName, writeSum, isWhole, isHalf, isPlainAmount, lengthOf, directionOf, scale, cis, mul, fades,
  numberJoins, type Term, type OpId, type ShapeInfo,
} from '../core';
import { printPattern, plain, type Tok } from '../core/formula';
import { SPREAD_WORDS, type Spread } from '../core/rings';
import { SHIFT_DEG, START_STEP, RUN_DEG_PER_S, OP_CHANGES, OP_WORDS, ROW_PART_WORDS, scrambleTurn, type RunKind, type RowPart } from '../core/ops';
import { useStore, listNow, useListTerms, useRunText, useBeatDraw, runDeg, AMOUNT_MAX } from '../store';
import { Stepper } from '../ui/Stepper';
import { ChartPanel } from '../numbers/Chart';
import { TypeNumber, useTypeWhy } from '../numbers/TypeNumber';
import { PanelMaths } from '../app/panelMaths';
import { PointSlot, slotHandlers, useSlotKey, useSlots, type SlotText } from '../app/pointSlot';
import { RowWave, type Lane } from './RowWave';
import { waveBandPx, waveFull, waveMove, waveShows, waveStartY } from '../core/wave';
import { spreadSay as spreadWords, stripesShiftName } from '../core/spreads';
import { Toks } from '../app/settingsMaths';
import { ListMaths } from './OpsMaths';
import { create } from 'zustand';
import { amountDown, amountUp, amountPlusOne, startText, startStep, amountText, rowAmount, addTitle } from '../core/row';
import { parseRowValue } from '../numbers/parse';

export const CHIP_VALUES = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
export const NOT_WHOLE = 2.5;

export const chipText = (n: number) => fmtNum(n);

/** An amount in the two characters a lit key has room for: "2", "2½", "12"; "…" for any other (the
 *  line under the list says it in full). */
export function amountShort(a: number): string {
  const twice = Math.round(a * 2);
  if (Math.abs(a * 2 - twice) < 1e-6 && twice > 0 && twice < 20) return twice % 2 ? `${twice > 1 ? (twice - 1) / 2 : ''}½` : String(twice / 2);
  return Number.isInteger(a) && a >= 10 && a < 100 ? String(a) : '…';
}

/** The words on a wave too low to draw: why, with the amount that full height stands for (33
 *  characters is what the lane holds at its narrowest). */
export function lowNote(full: number): string {
  const s = `too low: full height = amount ${fmtNum(full)}`;
  return s.length <= 33 ? s : 'too low to draw';
}

/** A number to press (or drag onto the shape). A key whose number is in the shape is lit and prints
 *  its amount under the number ("× 2"): a press on it gives more of it, it is not a switch.
 *  The last one, 2.5, is there on every shape, a key like the others: where it does not join up it
 *  says so under its number ("not whole"); on the Möbius strip it is a half number that joins up
 *  (SPEC 26.3, 62.2: 0.5 and 1.5 are typed). */
const Chip = memo(function Chip({ n, odd }: { n: number; odd?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `chip:${n}`, data: { n } });
  const shape = SHAPES[useStore((s) => s.shapeId)];
  // (round the white dot every number joins up, SPEC 58.1, 60.1)
  const joins = useStore((s) => s.spread !== 'stripes') || numberJoins(shape, n);
  // (to 2 decimals, as the row shows it: during a Run the lengths do not change, so nor does this)
  const amount = useStore((s) => { const t = s.terms.find((x) => x.n === n && x.m === 0); return t ? Math.round(lengthOf(t.amount) * 100) / 100 : null; });
  const half = !isWhole(n) && shape.n === 'half';
  const what = isWhole(n) ? 'Whole number' : half ? 'The half number' : 'The number';
  const after = isWhole(n) ? '' : half ? ' (joins up on this strip)' : ' (not whole)';
  const inNow = amount !== null ? ` In the ${shape.noun}, amount ${fmtNum(amount)}.` : '';
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={'chip' + (odd ? ' chip-odd' : '')}
      title={odd ? `${fmtNum(n)}:${after.replace(/[()]/g, '')}` : undefined}
      data-joins={joins ? 'true' : 'false'}
      data-in={amount !== null ? 'true' : 'false'}
      data-dragging={isDragging ? 'true' : 'false'}
      data-slot={`chip:${n}`}
      aria-label={`${what} ${fmtNum(n)}${after}. Drag onto the ${shape.noun}, or press Enter to add ${patternName(shape, { n, m: 0 })}.${inNow}`}
      onClick={() => useStore.getState().addTerm(n, null)}
      {...listeners}
      {...attributes}
      // dnd-kit's attributes set role="button" and a describedby; keep our own label and the native button.
      role={undefined}
      aria-roledescription={undefined}
      aria-describedby={undefined}
    >
      {/* in the shape: its amount, printed after its number on the same line ("1×2": a press gives
          more of it). One line, in the key's middle: two lines would reach the key's edges, where a
          guide's arrow passes */}
      <span className="chip-n">{chipText(n)}</span>
      {/* (in the list: a dot under the number, the page's one mark for that, tray.css; and its
          amount as a count, small and raised, "×2", where the key has the room for it: four
          characters in all; marked when it is the most there is) */}
      {amount !== null && chipText(n).length + amountShort(amount).length <= 3 && amountShort(amount) !== '…'
        ? <span className="chip-a" data-full={amount >= AMOUNT_MAX - 1e-9 ? 'true' : 'false'}>×{amountShort(amount)}</span> : null}
    </button>
  );
});

// the amount by 0.5 and "starts at" (SPEC 40) by 15°, and their texts ("1.5", "22.5°"): core/row.ts
const down = amountDown;
const up = amountUp;

/** Why the last value typed into a row was refused, for the list panel's slot (SPEC 57.2). */
const useRowWhy = create<{ why: string | null }>()(() => ({ why: null }));
/** Apply a value typed into a row, or say in the list's slot why it was refused. */
function typed(raw: string, r: Parameters<typeof parseRowValue>[1], use: (v: number) => void): void {
  const p = parseRowValue(raw, r);
  if (!p.ok) return refuse(p.why);
  useRowWhy.setState({ why: null });
  use(p.n);
}
function refuse(why: string): void {
  useRowWhy.setState({ why });
  useSlots.getState().point('list', 'why');
}

/* ---------------- the line under the list: what is pointed at, in the row's own words ----------------
   One row is three things: its number, its amount and "starts at". Every line here is written with
   those three words, or with one row's own numbers in their places, and names the one letter it
   uses. A row's wave is its x, so the lines write x. */

/** "(−2)" inside a product, "3" alone. */
const par = (n: number): string => (n < 0 ? `(${fmtNum(n)})` : fmtNum(n));

/** A row's x: in the row's own three words, "amount·cos(number·A + starts at)" (on the disc
 *  "amount·r^|number|·cos(…)", round the white dot "…cos(number·d + starts at)"), or with a row's own
 *  values in their places, "2·cos(1·A + 0°)". Made from the shape's own printed pattern, so it cannot
 *  drift from it. */
export function rowToks(shape: ShapeInfo, v?: { n: number; len: number; start: number }): Tok[] {
  // (a shape whose patterns fade towards its centre or its poles: the wave a row draws is the one
  // at its rim or its equator, where nothing has faded, so the formula is written without the
  // fading factor, as the donut's is)
  const src = printPattern(fades(shape) ? SHAPES.donut : shape, 'cos', !!v && isHalf(v.n) && shape.n === 'half');
  const num = (abs: boolean): Tok => (v ? { t: 'n', s: fmtNum(abs ? Math.abs(v.n) : v.n) } : { t: 'txt', s: abs ? '|number|' : 'number' });
  const is = (k: Tok | undefined, s: string): boolean => !!k && k.t === 'txt' && k.s === s;
  const walk = (toks: Tok[]): Tok[] => {
    const out: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      const k = toks[i]!;
      if (k.t === 'sup') out.push({ t: 'sup', toks: walk(k.toks) });
      // "|n|", the number without its sign, and "n"
      else if (is(k, '|') && is(toks[i + 1], 'n') && is(toks[i + 2], '|')) { out.push(num(true)); i += 2; }
      else if (is(k, 'n')) out.push(num(false));
      else out.push(k);
    }
    return out;
  };
  const body = walk(src);
  const open = is(body[body.length - 1], ')') ? body.slice(0, -1) : body;
  return [{ t: 'txt', s: v ? `${fmtNum(v.len)}·` : 'amount·' }, ...open, { t: 'txt', s: ` + ${v ? fmtDeg(v.start) : 'phase'})` }];
}
/** Where the wave a row draws is taken on a shape whose patterns fade: "at the rim", "at the equator". */
const whereTall = (shape: ShapeInfo, spread: Spread): string => (spread !== 'stripes' || !fades(shape) ? '' : shape.family === 'sphere' ? ' at the equator' : ' at the rim');
/** "x = 2·cos(1·A + 0°)" as a slot formula, and its plain text. */
function xOf(toks: Tok[]): { node: JSX.Element; text: string } {
  return { node: <><span className="c-x">x</span> = <Toks toks={toks} /></>, text: `x = ${plain(toks)}` };
}
/** The one letter those formulas use, named: "A = angle round the hole" (on Stripes, where it is the
 *  place's own angle; round the white dot the spread's own line names its letters). */
const letterSay = (shape: ShapeInfo, spread: Spread): string => (spread === 'stripes' && shape.u.unit === '°' ? `${shape.u.short} = ${shape.u.name}` : '');

/** What a row's number is on its wave: "3 waves round the hole" (the count is the number without its
 *  sign). On Stripes and on Rings, where a lane is a length along the shape; '' on the other spreads. */
function wavesSay(n: number, shape: ShapeInfo, spread: Spread): string {
  if (spread !== 'stripes' && spread !== 'rings') return '';
  const k = fmtNum(Math.abs(n));
  return `${k} wave${k === '1' ? '' : 's'} ${laneWords(shape, spread)}`;
}

/** The slot holds two lines (tray.css: 292 px wide, the formula's letters 6.6 px each, 44 to a line).
 *  Would this text stay inside them, wrapped as the page wraps it, at its spaces? Counted at 43 to a
 *  line, and the name with the formula's wider letters: on the safe side. */
const SLOT_LINE = 43;
export function fitsSlot(text: string): boolean {
  let lines = 1, used = 0;
  for (const w of text.split(' ')) {
    if (!used) used = w.length;
    else if (used + 1 + w.length <= SLOT_LINE) used += 1 + w.length;
    else { lines += 1; used = w.length; }
  }
  return lines <= 2;
}
/** Where a wave's phase is read: its left end ("at A = 0°", "at d = 0°"). */
/** A line's second part (one row's own numbers after a rule) is added only where the two lines have
 *  the room: the rule alone otherwise. */
const withRow = (name: string, rule: string, row: string): string => (fitsSlot(`${name} ${rule}${row}`) ? rule + row : rule);
/** Words with a clause too many for the two lines are cut back at their commas until they fit. */
function cutToFit(name: string, words: string): string {
  let out = words;
  while (!fitsSlot(`${name} ${out}`) && out.includes(', ')) out = out.slice(0, out.lastIndexOf(', '));
  return out;
}

/** The line before anything has been pointed at: what a row is, as a plain sentence in the page's
 *  nouns (a formula is written only for a thing that is pointed at). */
export function rowSay(shape: ShapeInfo, spread: Spread, first?: Term): SlotText {
  // a worked line, with the first row's own numbers: what each of its three things is on its wave
  const where = spread === 'stripes' || spread === 'rings' ? laneWords(shape, spread) : 'along the ruler';
  if (!first) {
    const f = 'number = how many waves; amount = how tall; phase = how far in it starts';
    return { name: 'a row:', formula: <>{f}</>, text: `a row: ${f}` };
  }
  const k = fmtNum(Math.abs(first.n)), w = `${k} wave${k === '1' ? '' : 's'}`;
  const a = fmtNum(lengthOf(first.amount)), p = startText(first.amount);
  const name = `number ${fmtNum(first.n)}`;
  // (where the waves run is the head's caption over the lanes, not said again here: with it this line
  // took the panel past the 30 words a part may hold at rest, which are its title, its count, the
  // buttons' line labels and this line; it keeps to 15)
  // (a name and its value are kept on one line: "phase 0°" is not broken across the two)
  const tries = [
    `= ${w}; amount ${a} = how tall; phase ${p} = how far in it starts`,
    `= ${w}; amount = how tall; phase = how far in it starts`,
  ];
  const f = tries.find((s) => fitsSlot(`${name} ${s}`)) ?? tries[tries.length - 1]!;
  return { name, formula: <>{f}</>, text: `${name} = ${w} once ${where}; amount ${a} = how tall; phase ${p} = how far into its wave it starts` };
}

/** The slot's line for the chips and the type box of the panel a number is added from (one slot
 *  serves the column, SPEC 62.2), or null for a key that is not theirs. */
export function numbersSay(key: string, shape: ShapeInfo, terms: Term[], why: string | null, spread: Spread): SlotText | null {
  let say: SlotText;
  if (key === 'nwhy' && why) {
    say = { name: 'Refused:', formula: <span className="pslot-bad">{why}</span>, text: `Refused: ${why}` };
  } else if (key.startsWith('chip:')) {
    const n = Number(key.slice(5)), N = fmtNum(n);
    const t = terms.find((x) => x.n === n && x.m === 0);
    // ("the number 1", not "number 1": in a list of 1, 2, 3 … that would read as a row's place)
    const name = `the number ${N}:`;
    // (round the white dot every number joins up, SPEC 58.1)
    const joins = spread !== 'stripes' || numberJoins(shape, n);
    if (t) {
      // in the shape: how much of it (printed under its number), and what a press does now: more
      // (what a press gives is the store's own sum, amountPlusOne: the phase stays)
      const len = lengthOf(t.amount), next = lengthOf(amountPlusOne(t.amount));
      const is = `in the ${shape.noun} at amount ${fmtNum(len)}`;
      const press = next <= len + 1e-9 ? `; ${fmtNum(len)} is the most: a press gives no more` : `; a press gives more: amount ${fmtNum(next)}`;
      const full = `${is}${press}; “out” in its row takes it out`;
      const f = [full, is + press, `at amount ${fmtNum(len)}${press}`].find((s) => fitsSlot(`${name} ${s}`)) ?? is;
      say = { name, formula: <>{f}</>, text: `${name} ${full}` };
    } else if (!joins) {
      // the one number on the keys that does not join up: what a press does, and what he will see
      const full = `${wavesSay(n, shape, 'stripes')}: ends do not join up; press: in, at amount 1`;
      const f = fitsSlot(`${name} ${full}`) ? full : 'its ends do not join up; press: in, at amount 1';
      say = { name, formula: <>{f}</>, text: `${name} ${full}` };
    } else {
      // not in: what the number is on its wave (where the two lines have the room), the row it
      // would make, and what a press does
      // (in words: a formula's letter is named only in a row's own line, where it has the room)
      const press = `press ${N}: in, at amount 1`;
      const waves = wavesSay(n, shape, spread);
      const words = waves ? `${waves}; ${press}` : press;
      say = { name, formula: <>{words}</>, text: `${name} ${words}` };
    }
  } else if (key === 'type') {
    const kind = addKind(shape, spread);
    const lim = kind === 'half' ? 'a whole or half number, −99 to 99' : kind === 'any' ? 'any number to 2 decimals, −99 to 99' : 'a whole number, −99 to 99';
    say = { name: 'Add:', formula: <>{lim}; in, at amount 1</>, text: `Add: ${lim}; in, at amount 1` };
  } else if (key === 'numbers') {
    // what adding one does: a new row, or more of a number that is in
    const name = `${addTitle(addKind(shape, spread))}:`;
    const full = 'a new row: amount 1, phase 0°; already in: amount + 1';
    const f = fitsSlot(`${name} ${full}`) ? full : 'a new row at amount 1; already in: amount + 1';
    say = { name, formula: <>{f}</>, text: `${name} ${full}` };
  } else return null;
  return say;
}

/** Which numbers can be added: the shape's own kind on Stripes; any number on a spread round the
 *  white dot, where every number joins up (SPEC 58.1): the title and the type box follow it. */
export const addKind = (shape: ShapeInfo, spread: Spread): 'whole' | 'half' | 'any' => (spread !== 'stripes' ? 'any' : shape.n);

/** "Add a whole number" (SPEC 62.2): two rows of chips to press, with "or type", a box and Add in the
 *  title bar; 2.5 stands apart at the end. The title says which numbers join up on the shape
 *  (core/row.ts `addTitle`). What is pointed at is read in the list's slot. */
function NumbersPanel() {
  const kind = useStore((s) => addKind(SHAPES[s.shapeId], s.spread));
  return (
    <section className="panel tray-nums" aria-label="Numbers" {...slotHandlers('list')}>
      <header className="panel-head">
        <h2 className="panel-title" data-slot="numbers" title={addTitle(kind)}>{addTitle(kind)}</h2>
        <div className="panel-tools"><TypeNumber /></div>
      </header>
      <div className="panel-body tray-numbers">
        <div className="chips">
          {CHIP_VALUES.map((n) => <Chip key={n} n={n} />)}
          {/* 2.5: a key like the others, set off from the whole numbers; before it on its own line,
              in label ink, its label, there in every state: "not whole: [2.5]" */}
          <span className="chip-odd-l" aria-hidden="true">not whole:</span>
          <Chip n={NOT_WHOLE} odd />
        </div>
      </div>
    </section>
  );
}

/** One row of the list: one number in the shape. Line 1: the number, its wave, and "out" to take it
 *  out; line 2: its amount and "starts at", each named beside its box. Memoised: a change to one
 *  term redraws only its row (the store keeps the objects of the terms that did not change).
 *  What moves in the wave is worked out here while no run is on; during a run the list's beat writes
 *  it (RowWave.tsx) and this row hands React the same values, so React leaves the attributes alone. */
const TermRow = memo(function TermRow({ t, fresh, lane, running }: { t: Term; fresh: boolean; lane: Lane; running: boolean }) {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const a = useStore.getState();
  // The amount is its length, 0 … 3 by 0.5, and "starts at" is its direction (SPEC 40): each stepper
  // keeps the other.
  const len = lengthOf(t.amount);
  const dir = directionOf(t.amount) ?? 0;
  // (while a run is on the direction is the drawn list's: this row's text is a step behind it)
  const dirNow = () => directionOf(listNow().find((x) => x.id === t.id)?.amount ?? t.amount) ?? dir;
  const withLen = (l: number) => rowAmount(l, dirNow());
  const drawn = useRef<{ move: string; start: number | null } | null>(null);
  if (!running || drawn.current === null) {
    drawn.current = { move: waveMove(t.n, len, dir, lane.w, lane.most, lane.bandPx), start: waveStartY(t.n, len, dir, lane.w, lane.most, lane.bandPx) };
  }
  const N = fmtNum(t.n);
  const name = patternName(shape, t);
  // what the lane cannot draw is said in the lane: waves too fine to draw one by one (the band they
  // fill is drawn), or a wave under 1 px high at the list's scale (the header prints that scale)
  const shows = waveShows(t.n, len, lane.w, lane.most, lane.bandPx);
  return (
    <div className="term" data-fresh={fresh ? 'true' : 'false'} data-id={t.id} data-slot={`term:${t.id}`}>
      {/* (plain text, not a box: it is not pressed; it holds the longest number in full, "−98.83") */}
      <b className="term-n num">{N}</b>
      <span className="term-lane" data-slot={`term:${t.id}:wave${shows === 'wave' ? '' : `:${shows}`}`}>
        {/* (a number below 0: its wave's line is dashed; its x wave is its positive twin's, what
            differs is the way its pair turns, said in the line under the list) */}
        <RowWave n={t.n} width={lane.w} bandPx={lane.bandPx} move={drawn.current.move} start={drawn.current.start} />
        {/* (full height is an amount: said so, where the lane has the room for it) */}
        {shows !== 'wave' ? <span className="lane-note">{shows === 'fine' ? 'too fine to draw' : lowNote(waveFull(lane.most))}</span> : null}
      </span>
      <span className="term-rm" data-slot={`term:${t.id}:rm`}>
        <button type="button" className="tbtn term-out" onClick={() => a.removeTerm(t.id)} aria-label={`Remove ${name}`} title={`Take number ${N} out of the ${shape.noun}`}>out</button>
      </span>
      <div className="term-b">
        <span className="term-f" data-slot={`term:${t.id}:amt`}>
          <span className="term-l" aria-hidden="true">amount</span>
          <Stepper
            label={`Amount of ${name}`}
            value={amountText(t.amount)}
            canMinus={len > 0}
            canPlus={len < AMOUNT_MAX}
            onMinus={() => a.setAmount(t.id, withLen(down(len)))}
            onPlus={() => a.setAmount(t.id, withLen(up(len)))}
            field={{ text: amountText(t.amount), commit: (s) => typed(s, { min: 0, max: Math.max(AMOUNT_MAX, len), decimals: 2 }, (v) => a.setAmount(t.id, withLen(v))) }}
          />
        </span>
        <span className="term-f term-start" data-slot={`term:${t.id}:start`}>
          <span className="term-l" aria-hidden="true">phase</span>
          {/* (its spoken name keeps the words the check scripts find it by) */}
          <Stepper
            label={`Starts at, ${name}`}
            value={startText(t.amount)}
            canMinus={len > 0}
            canPlus={len > 0}
            onMinus={() => a.setAmount(t.id, scale(cis(startStep(dirNow(), -1)), len))}
            onPlus={() => a.setAmount(t.id, scale(cis(startStep(dirNow(), 1)), len))}
            field={{ text: startText(t.amount), commit: (s) => (len > 1e-9 ? typed(s, { min: 0, max: 360, decimals: 1, deg: true }, (v) => a.setAmount(t.id, rowAmount(len, v))) : refuse('amount 0: it has no phase.')) }}
          />
        </span>
      </div>
    </div>
  );
});

/** A button's name where it stands alone (the slot's line): Shift's is the shape's and the spread's
 *  own ("Shift 30°", "Shift 1/12", "Out 30°"). */
export function opFull(id: OpId, shape: ShapeInfo, spread: Spread = 'stripes'): string {
  // (Shift keeps one name on every spread: "Out 30°" read as "take out" in this panel; what the
  // picture does on a spread is in its line)
  void spread;
  return id === 'shift' ? stripesShiftName(shape) : OP_WORDS[id].full;
}

/** Would In step change nothing (every row already starts at 0°)? Its button is then off. */
const allInStep = (terms: Term[]): boolean => terms.every((t) => isPlainAmount(t.amount));

/** "1 → 2, 3 → 4" for the first few terms: three of them, or as many as the two lines hold after
 *  `lead` (the line's name and what stands before them). */
function nsMoved(terms: Term[], f: (n: number) => number, lead: string): string {
  for (let k = Math.min(3, terms.length); k > 1; k--) {
    const s = terms.slice(0, k).map((t) => `${fmtNum(t.n)} → ${fmtNum(f(t.n))}`).join(', ') + (terms.length > k ? ' …' : '');
    if (fitsSlot(`${lead}${s}`)) return s;
  }
  const t = terms[0]!;
  return `${fmtNum(t.n)} → ${fmtNum(f(t.n))}${terms.length > 1 ? ' …' : ''}`;
}

/** A button under the list, pointed at: what it does to every row, then one row's own numbers. */
export function opSay(id: OpId, shape: ShapeInfo, terms: Term[], spread: Spread = 'stripes'): SlotText {
  const op = OPS.find((o) => o.id === id)!;
  // (Mirror and Rate of change are named with what they go along: "Rate of change round the hole")
  let name = (id === 'mirror' || id === 'rate' ? op.name(shape) : opFull(id, shape, spread)) + ':';
  const t = terms[0];
  const row = (e: Term) => `number ${fmtNum(e.n)}: `;
  let f = '';
  switch (id) {
    case 'shift': {
      // what the picture does, then what that is for a row (the example is a row that it moves)
      // ("outward", not "out": "out" takes a number out in this panel; on a shape measured across,
      // a twelfth of the way is 30° of phase for number 1)
      const moves = spread !== 'stripes' ? cutToFit(name, SPREAD_WORDS[spread].shiftDoes(`${SHIFT_DEG}°`).replace(' out by ', ' outward by '))
        : shape.u.unit === '°' ? `every wave ${SHIFT_DEG}° further ${shape.u.plain}`
          : `every wave 1/12 of the way ${shape.u.plain}: phase − number × ${SHIFT_DEG}°`;
      // (the rule is on the button: "− number × 30°")
      const e = terms.find((x) => Math.abs(((x.n * SHIFT_DEG) % 360 + 360) % 360) > 1e-9) ?? t;
      f = withRow(name, moves, e ? `; ${row(e)}phase ${startText(e.amount)} − ${par(e.n)} × ${SHIFT_DEG}° = ${startText(mul(e.amount, cis(-e.n * SHIFT_DEG)))}` : '');
      break;
    }
    // (that these two are every stored pair × and ÷ the pair of number 1 is in the maths box)
    case 'times1': f = t ? nsMoved(terms, (n) => n + 1, `${name} `) : 'every number + 1'; break;
    case 'divide1': f = t ? nsMoved(terms, (n) => n - 1, `${name} `) : 'every number − 1'; break;
    case 'mirror': {
      // (what a number below 0 changes: the way its pair turns, which the mark beside each wave shows)
      const lead = 'every wave turns the other way: number × −1';
      f = withRow(name, lead, t ? `: ${nsMoved(terms.slice(0, 2), (n) => (n === 0 ? 0 : -n), `${name} ${lead}: `)}` : '');
      break;
    }
    case 'rate': {
      // amount × (0, number): the length × the number, and 90° on the start (a number below 0 is its
      // size and 180° more: 270°); number 0 comes out at amount 0 and its row goes
      // (the rule is on the button; here one row's own numbers, a row whose number shows the ×)
      const e = terms.find((x) => x.n > 1) ?? terms.find((x) => x.n > 0) ?? terms.find((x) => x.n !== 0) ?? t;
      if (!e) { f = `amount × number, phase + 90°`; break; }
      const len = lengthOf(e.amount), next = mul(e.amount, { x: 0, y: e.n });
      if (Math.abs(e.n) < 1e-9) { f = `${row(e)}amount ${fmtNum(len)} × 0 = 0: out`; break; }
      // (worked in full where the two lines have the room; from and to alone for long values, and
      // then under the button's short name)
      // what comes out, in plain words, before the sum: each wave becomes the wave of how fast it
      // was changing (under the button's short name, to leave the two lines for it)
      name = `${OP_WORDS.rate.full}:`;
      const what = 'each wave becomes how fast it was rising';
      const tries = [
        `${what}; ${row(e)}amount ${fmtNum(len)} × ${fmtNum(Math.abs(e.n))} = ${fmtNum(lengthOf(next))}, phase + ${e.n > 0 ? 90 : 270}°`,
        `${what}; ${row(e)}amount ${fmtNum(len)} → ${fmtNum(lengthOf(next))}, phase ${startText(e.amount)} → ${startText(next)}`,
        `${what}: amount × number, phase + 90°`,
      ];
      f = tries.find((s) => fitsSlot(`${name} ${s}`)) ?? tries[2]!;
      break;
    }
    case 'smear': {
      // what comes of it (the waves leave step), the sum with its square written out, and the first
      // row a smear moves (number 0 and 12 come round to where they were)
      const e = terms.find((x) => Math.abs(((x.n * x.n * START_STEP) % 360 + 360) % 360) > 1e-9) ?? t;
      f = withRow(name, `the waves fall out of step: phase + number × number × ${START_STEP}°`, e ? `; ${row(e)}${startText(e.amount)} + ${par(e.n)} × ${par(e.n)} × ${START_STEP}° = ${startText(mul(e.amount, cis(e.n * e.n * START_STEP)))}` : '');
      break;
    }
    case 'scramble': {
      // (what number × number leaves when divided by 23, in the words Code uses for the same thing)
      const e = terms.find((x) => scrambleTurn(x.n) !== 0) ?? t;
      const by = e ? scrambleTurn(e.n) : 0;
      f = withRow(name, `phases jumbled by a fixed rule: + ${START_STEP}° × what number × number ÷ 23 leaves`, e ? `; ${row(e)}+ ${fmtNum(by)}°` : '');
      break;
    }
    case 'instep': {
      const e = terms.find((x) => !isPlainAmount(x.amount));
      // (with every phase at 0° already the button is off: the line says why)
      f = e ? `every phase to 0°, amounts stay; ${row(e)}${startText(e.amount)} → 0°` : `every phase to 0°${t ? '; all of them are 0° now, so it is off' : ''}`;
      break;
    }
  }
  return { name, formula: <>{f}</>, text: `${name} ${f}` };
}

/** Run (SPEC 41): what each run does to a row, and the angle it has reached ("− number × 137°"). */
const runTurnText = (kind: RunKind, deg: string): string => (kind === 'shift' ? `every phase − number × ${deg}` : `every phase + number × number × ${deg}`);
export function runSay(kind: RunKind, running: boolean, k: number, shape: ShapeInfo, spread: Spread = 'stripes'): SlotText {
  // (round the white dot a Shift run moves the picture steadily: the rings out, SPEC 58.5, 60.5)
  const rings = spread !== 'stripes';
  if (running) {
    // its speed, said as a speed, then the total so far, said as a total; how it ends
    const deg = `${fmtNum(runDeg(kind, k))}°`;
    const full = `${RUN_DEG_PER_S[kind]}° a second; so far ${runTurnText(kind, deg)}; “stop” ends it`;
    const f = fitsSlot(`running: ${full}`) ? full : `so far ${runTurnText(kind, deg)}; “stop” ends it`;
    return { name: 'running:', formula: <>{f}</>, text: `running: ${full}` };
  }
  // what runs and how fast, how it ends, and when the list is back as it was (the rule itself is on
  // the button beside it)
  const what = kind === 'shift' ? opFull('shift', shape, spread) : 'one Smear';
  const back = kind === 'smear' ? 'whole numbers back after 24 s' : rings ? 'the same again in 12 s' : `once ${shape.u.plain} in 12 s`;
  // (named as its half of the box is: "keep on")
  const f = `${what} a second, until “stop”; ${back}`;
  return { name: 'keep on:', formula: <>{f}</>, text: `keep on: ${f}` };
}

/** A spread in the tool strip, pointed at (SPEC 58.4, 62.4): its angle with the pin's numbers. */
function spreadSay(spread: Spread, shape: ShapeInfo, probe: { u: number; v: number }, pin: { u: number; v: number }): SlotText {
  // In the column's own words: what a number makes on that spread, and what a row's wave runs
  // along (the spread's angle with the pin's numbers, in the top bar's letters, is the tip:
  // the words are kept with the spreads, in core, SPEC 60.7)
  const w = spreadWords(spread, shape, probe, pin);
  const makes: Record<Spread, string> = { stripes: 'stripes', rings: 'rings round the pin', diamonds: 'diamonds round the pin', cross: 'bands through the pin', fan: 'wedges round the pin', swirl: 'arms out of the pin' };
  const along = spread === 'stripes' ? `its wave runs ${shape.u.plain}` : spread === 'rings' ? 'its wave runs out from it, 0° to 360° away' : `its wave runs along ${SPREAD_WORDS[spread].gTimes}`;
  const base = `each number makes ${makes[spread]}`;
  const f = [`${base}; ${along}`, `${base}; its wave runs out from it`, base].find((s) => fitsSlot(`${w.name} ${s}`)) ?? base;
  return { name: w.name, formula: <>{f}</>, text: `${w.name} ${w.formula}` };
}

/** A row, or one thing in it, pointed at (`what`: '' the row, 'amt', 'start', 'wave', 'rm'; `dir`:
 *  '+' or '-' on a stepper's button): what it is on the row's wave, with the row's own numbers. */
export function termSay(t: Term, what: string, dir: string, shape: ShapeInfo, spread: Spread, terms: Term[]): SlotText {
  const len = lengthOf(t.amount), at = directionOf(t.amount) ?? 0;
  // ("the number 1", not "number 1": in a list of 1, 2, 3 … that would read as a row's place)
  const name = `the number ${fmtNum(t.n)}:`;
  const x = (v: { len: number; start: number }) => xOf(rowToks(shape, { n: t.n, ...v }));
  /** What a number below 0 changes (its wave's line is dashed): not its x wave, the way its pair turns. */
  const back = t.n < 0 ? `dashed: it turns the other way: x as number ${fmtNum(-t.n)}, y upside down` : '';
  if (what === 'amt' && (dir === '+' || dir === '-')) {
    const now = len;
    const next = dir === '+' ? up(now) : down(now);
    if (next === now) {
      const f = `amount ${fmtNum(now)}: ${dir === '+' ? `the most is ${AMOUNT_MAX}` : 'the least is 0'}`;
      return { name, formula: <>{f}</>, text: `${name} ${f}` };
    }
    // (the step, in words: what the amount is on the wave)
    const step = `amount ${fmtNum(now)} ${dir === '+' ? '+' : '−'} 0.5 = ${fmtNum(next)}: how tall its wave is`;
    return { name, formula: <>{step}</>, text: `${name} ${step}` };
  }
  if (what === 'amt') {
    // the amount itself (its name or its box): what it is on the wave, the amount that is full
    // height in this list (3, or the list's largest amount when that is more), and always its step
    const full = waveFull(terms.reduce((m, e) => Math.max(m, lengthOf(e.amount)), 0));
    const base = `amount ${fmtNum(len)}: how tall its wave is`, step = '; − + step 0.5';
    const is = [`${base}; full height is amount ${fmtNum(full)}${step}`, `${base}${step}`].find((s) => fitsSlot(`${name} ${s}`)) ?? `amount ${fmtNum(len)}${step}`;
    return { name, formula: <>{is}</>, text: `${name} ${is}` };
  }
  if (what === 'start' && len < 1e-9) {
    return { name, formula: <>amount 0: it has no phase</>, text: `${name} amount 0: it has no phase` };
  }
  if (what === 'start' && (dir === '+' || dir === '-')) {
    const next = startStep(at, dir === '+' ? 1 : -1);
    const step = `phase ${startText(t.amount)} ${dir === '+' ? '+' : '−'} ${START_STEP}° = ${next}°`;
    const is = [`${step}: how far into its wave it starts`, step].find((s) => fitsSlot(`${name} ${s}`)) ?? step;
    return { name, formula: <>{is}</>, text: `${name} ${is}` };
  }
  if (what === 'start') {
    // the phase itself: what it is on the wave and always its step; what shows it (the height of
    // the dot at the wave's start) where the two lines have the room for that too
    const p = `phase ${startText(t.amount)}`, step = `; − + step ${START_STEP}°`;
    const is = [`${p}: how far in it starts; the dot’s height shows it${step}`, `${p}: how far into its wave it starts${step}`, `${p}: how far in it starts${step}`].find((s) => fitsSlot(`${name} ${s}`)) ?? `${p}${step}`;
    return { name, formula: <>{is}</>, text: `${name} ${is}` };
  }
  if (what === 'rm') {
    const f = `number ${fmtNum(t.n)} out of the ${shape.noun}; Undo puts it back`;
    return { name: 'out:', formula: <>{f}</>, text: `out: ${f}` };
  }
  if (what === 'wave' && back && dir !== 'fine' && dir !== 'low') {
    // a number below 0, its wave pointed at: why its line is dashed
    return { name, formula: <>{back}</>, text: `${name} ${back}` };
  }
  if (what === 'wave') {
    // its wave: what is drawn, from where to where, and what the grey line is; or, where the lane
    // cannot draw it, why not
    const u = shape.u;
    // (the two ends as the ruler prints them: an angle's far end is 360°, not 0° again)
    const end = (v: number) => `${fmtNum(v)}${u.unit}`;
    // (no letter: the ruler over the lanes carries none)
    const along = spread !== 'stripes' ? 'from 0° to 360°' : `from ${end(u.min)} to ${end(u.max)}`;
    // a wave the row cannot draw (`dir`: 'fine' or 'low', from the row): why not, and what is drawn
    if (dir === 'fine') {
      const k = fmtNum(Math.abs(t.n));
      const full = `${k} waves, too fine to draw one by one: the band is as tall as its amount`;
      const fine = [full, 'too fine to draw one by one: the band is as tall as its amount', 'too fine to draw one by one'].find((s) => fitsSlot(`${name} ${s}`)) ?? 'too fine to draw';
      return { name, formula: <>{fine}</>, text: `${name} ${full}` };
    }
    if (dir === 'low') {
      const full = waveFull(terms.reduce((m, e) => Math.max(m, lengthOf(e.amount)), 0));
      const whole = `amount ${fmtNum(len)} is too low to draw where full height is amount ${fmtNum(full)}: a level line`;
      const low = [whole, `amount ${fmtNum(len)}: too low to draw; full height is amount ${fmtNum(full)}`, `too low to draw; full height is amount ${fmtNum(full)}`].find((s) => fitsSlot(`${name} ${s}`)) ?? 'too low to draw';
      return { name, formula: <>{low}</>, text: `${name} ${whole}` };
    }
    // what is drawn, with the row's own numbers: how many waves, how tall, and the grey line
    const kk = fmtNum(Math.abs(t.n)), ws = `${kk} wave${kk === '1' ? '' : 's'}`;
    const tries = [
      `${ws}, ${along}, amount ${fmtNum(len)} tall; the grey line is the middle, 0`,
      `${ws}, amount ${fmtNum(len)} tall; the grey line is the middle, 0`,
      `${ws}; the grey line is the middle, 0`,
    ];
    const text = tries.find((s) => fitsSlot(`${name} ${s}`)) ?? tries[2]!;
    return { name, formula: <>{text}</>, text: `${name} ${tries[0]}` };
  }
  // the row itself: what its number is on its wave, then its three values in their places (on a
  // shape whose patterns fade, the wave is the one at its rim or its equator)
  const f = x({ len, start: at });
  const tall = whereTall(shape, spread);
  const waves = wavesSay(t.n, shape, spread), letter = letterSay(shape, spread);
  // (a number below 0 says what its minus changes, in place of the formula, where that fits)
  if (back && waves && fitsSlot(`${name} ${waves}${tall}; ${back}`)) {
    const s = `${waves}${tall}; ${back}`;
    return { name, formula: <>{s}</>, text: `${name} ${s}` };
  }
  if (back && fitsSlot(`${name} ${back}`)) return { name, formula: <>{back}</>, text: `${name} ${back}` };
  // (round the white dot the formula's letters are the spread's own, named nowhere in the column:
  // the row is said in words there)
  if (spread !== 'stripes') {
    const s = `${waves ? `${waves}, ` : ''}amount ${fmtNum(len)} tall, phase ${startText(t.amount)}`;
    return { name, formula: <>{s}</>, text: `${name} ${s}` };
  }
  // (the formula's one letter is named in the same line, "A = angle round the hole": the ruler does
  // not carry it; where the two lines have no room for that, the row is said in words)
  if (letter && fitsSlot(`${name} ${f.text}; ${letter}`)) return { name, formula: <>{f.node}; {letter}</>, text: `${name} ${f.text}; ${letter}` };
  if (!letter) {
    const lead = waves && fitsSlot(`${name} ${waves}${tall}: ${f.text}`) ? `${waves}${tall}: ` : '';
    return { name, formula: <>{lead}{f.node}</>, text: `${name} ${lead}${f.text}` };
  }
  const s = `${waves}${tall}, amount ${fmtNum(len)} tall, phase ${startText(t.amount)}`;
  return { name, formula: <>{s}</>, text: `${name} ${s}` };
}

/** The list's header, pointed at: the dot each wave carries at its left end ('head:key'), or the
 *  ruler over the lanes with the white dot's mark ('head:ruler'). Null for any other key. */
export function headSay(key: string, shape: ShapeInfo, spread: Spread, probe: { u: number; v: number }): SlotText | null {
  if (key === 'head:key') {
    // the dot on each wave: where it is, and what its height shows
    const f = 'the start of each wave; its height shows the row’s phase: top at 0°';
    return { name: '● start:', formula: <>{f}</>, text: `● start: ${f}` };
  }
  if (key !== 'head:ruler') return null;
  // what runs along a wave, and the white dot's place on it
  const u = shape.u;
  if (spread !== 'stripes') {
    const f = `${SPREAD_WORDS[spread].gTimes}, ${spread === 'rings' ? 'out from the pin' : 'round the pin'}`;
    return { name: '0° to 360°:', formula: <>{f}</>, text: `0° to 360°: ${f}` };
  }
  const name = `${fmtNum(u.min)}${u.unit} to ${fmtNum(u.max)}${u.unit}:`;
  // (in words, with no letter: the ruler's two ends are bare numbers)
  const is = `once ${u.plain}; the line down the waves`, dot = ` is the picture’s white dot, at ${fmtCoord(probe.u, u.unit)}`;
  const full = `${is}${dot}`;
  const f = fitsSlot(`${name} ${full}`) ? full : `once ${u.plain}; the line${dot}`;
  return { name, formula: <>{f}</>, text: `${name} ${full}` };
}

function ListSlot() {
  const key = useSlotKey('list');
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useListTerms();
  const undo = useStore((s) => s.undo);
  const run = useStore((s) => s.run);
  const runK = useRunText((s) => (run ? s.k : 0));
  const spread = useStore((s) => s.spread);
  const probe = useStore((s) => s.probe);
  const pin = useStore((s) => s.pin);
  const rest = rowSay(shape, spread, terms[0]);
  let say = rest;
  const parts = key.split(':');
  const why = useRowWhy((s) => s.why);
  const typeWhy = useTypeWhy((s) => s.why);
  const fromNumbers = run ? null : numbersSay(key, shape, terms, typeWhy, spread);
  const fromHead = run ? null : headSay(key, shape, spread, probe);
  if (run) {
    // while a run is on the slot says what is running, wherever the pointer is
    say = runSay(run, true, runK, shape, spread);
  } else if (fromNumbers) {
    say = fromNumbers;
  } else if (fromHead) {
    say = fromHead;
  } else if (key === 'why' && why) {
    say = { name: 'Refused:', formula: <span className="pslot-bad">{why}</span>, text: `Refused: ${why}` };
  } else if (parts[0] === 'spread') {
    say = spreadSay((parts[1] ?? 'stripes') as Spread, shape, probe, pin);
  } else if (parts[0] === 'run') {
    say = runSay(parts[1] as RunKind, false, 0, shape, spread);
  } else if (parts[0] === 'term') {
    const t = terms.find((x) => x.id === parts[1]);
    if (t) say = termSay(t, parts[2] ?? '', parts[3] ?? '', shape, spread, terms);
  } else if (parts[0] === 'op') {
    say = opSay(parts[1] as OpId, shape, terms, spread);
  } else if (key === 'empty') {
    const f = `every number out of the ${shape.noun}; Undo puts them back`;
    say = { name: 'All out:', formula: <>{f}</>, text: `All out: ${f}` };
  } else if (key === 'undo') {
    say = undo ? { name: 'Undo:', formula: <>the list as it was before {undo.label}</>, text: `Undo: the list as it was before ${undo.label}` }
      : { name: 'Undo:', formula: <>nothing to take back yet; it takes back the last change to this list</>, text: 'Undo: nothing to take back yet; it takes back the last change to this list' };
  }
  const codeQ = useLfn((s) => s.q);
  // (its − and + say the table they step to, as the button does)
  if (!run && (key === 'code' || key.startsWith('code:'))) say = codeSay(terms, key === 'code:+' ? Math.min(8, codeQ + 1) : key === 'code:-' ? Math.max(2, codeQ - 1) : codeQ, key !== 'code');
  // What the line is speaking about is lit (a row's label, its wave, a key, a button), and a line
  // that answers the pointer opens with a mark; the resting line has neither.
  const told = say === rest || run ? '' : key.replace(/:[+-]$/, '');
  useEffect(() => {
    if (!told) return undefined;
    let el: Element | null = null;
    try { el = document.querySelector(`.bench-left [data-slot="${told.replace(/"/g, '')}"]`); } catch { el = null; }
    el?.setAttribute('data-told', 'true');
    return () => { el?.removeAttribute('data-told'); };
  }, [told]);
  // (no mark before the line: its bold name is enough, and "▸" is the fold bars' mark)
  return <PointSlot say={say} />;
}

/** The ruler's two labels: bare numbers where the ruler starts and ends ("0°" and "360°", "0" and
 *  "1": no letter, which read as a reading); on a spread round the pin, what the first end is
 *  ("0° at the pin") and, on Rings, what the far one is ("360° away"). */
function rulerStart(shape: ShapeInfo, spread: Spread): string {
  if (spread === 'stripes') return `${fmtNum(shape.u.min)}${shape.u.unit === '°' ? '°' : ''}`;
  return '0° at the pin';
}
function rulerEnd(shape: ShapeInfo, spread: Spread): string {
  if (spread === 'stripes') return shape.u.unit === '°' ? '360°' : '1';
  return spread === 'rings' ? '360° away' : '360°';
}

/** The header's words over the lanes, after "number": what the waves are drawn against. */
function laneWords(shape: ShapeInfo, spread: Spread): string {
  if (spread === 'stripes') return shape.u.plain;
  if (spread === 'rings') return 'out from the pin';
  return `against ${SPREAD_WORDS[spread].gTimes}`;
}

/** The white dot on the lanes. On Stripes a lane runs along the shape's first coordinate, and the
 *  white dot stands somewhere along it: how far (a share of the lane), and its coordinate as the
 *  Position panel prints it. Null on a spread round the white dot (there a lane is measured from it). */
function useDotOnLane(): { share: number; text: string } | null {
  const shapeId = useStore((s) => s.shapeId);
  const u = useStore((s) => s.probe.u);
  const stripes = useStore((s) => s.spread === 'stripes');
  if (!stripes) return null;
  const c = SHAPES[shapeId].u;
  return { share: Math.max(0, Math.min(1, (u - c.min) / (c.max - c.min))), text: fmtCoord(u, c.unit) };
}
/** Its mark on the header's ruler, with its name and its coordinate ("white dot 64°"); the words stand
 *  to the right of the mark, or to its left once it is past the middle. Only this redraws when the
 *  dot is dragged. */
const DotMark = memo(function DotMark({ laneW }: { laneW: number }) {
  const d = useDotOnLane();
  if (!d || laneW <= 0) return null;
  return (
    // (near the ruler's first end its words would run into the ruler's own first label: that label
    // gives way, tray.css)
    <span className={'terms-dot' + (d.share > 0.5 ? ' is-left' : '') + (d.share * laneW < 12 ? ' is-near' : '')} style={{ left: Math.round(d.share * laneW) }}>
      <i className="terms-dot-o" /><span className="terms-dot-t">white dot {d.text}</span>
    </span>
  );
});
/** Its line down the lanes: one element for the whole list, drawn only where a lane is (tray.css). */
const DotLine = memo(function DotLine({ laneW }: { laneW: number }) {
  const d = useDotOnLane();
  if (!d || laneW <= 0) return null;
  return <i className="terms-dotline" style={{ transform: `translateX(${Math.round(d.share * laneW)}px)` }} />;
});

/** The widths a row's first line takes beside the wave (tray.css): its padding (8 + 8), the number
 *  (50: six characters, "−98.83"), "out" (32), two gaps of 8, and the mark of which way its pair
 *  turns, at the wave's right end (16). */
const ROW_REST = 16 + 50 + 32 + 16;
/** The line at the list's foot that says what is out of sight (tray.css .terms-more-l), px. */
const MORE_H = 14;

function ListPanel() {
  const shapeId = useStore((s) => s.shapeId);
  // while a run is on, the rows follow the list 10 times a second, not on every step (SPEC 41)
  const terms = useListTerms();
  const lastAdded = useStore((s) => s.lastAdded);
  const undo = useStore((s) => s.undo);
  const run = useStore((s) => s.run);
  const shape = SHAPES[shapeId];
  const [fresh, setFresh] = useState<string | null>(null);
  // the list: its header, the box its rows scroll in, and the line under it that says what is out
  // of sight. Nothing here lies over anything else.
  const listEl = useRef<HTMLDivElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const moreEl = useRef<HTMLDivElement>(null);
  const aboveEl = useRef<HTMLSpanElement>(null);
  const belowEl = useRef<HTMLSpanElement>(null);
  const spread = useStore((s) => s.spread);
  const a = useStore.getState();

  // The rows as they stand in the box: each one's id and what moves in its wave, and how tall a row
  // is; what of the box is in sight. Read when the rows or the box change, never during a run.
  const rows = useRef<{ ids: string[]; moves: (SVGGElement | null)[]; starts: (SVGCircleElement | null)[]; pitch: number }>({ ids: [], moves: [], starts: [], pitch: 0 });
  const view = useRef({ top: 0, h: 0 });
  /** How many whole rows the box shows, and whether the list is longer than that. */
  const fit = useRef({ whole: 0, over: false });

  /** The rows' box is made as tall as the whole rows that fit, so no row is ever shown cut; the room
   *  left under it is the line that says what is out of sight ("↑ 2 more above", "↓ 3 more below"),
   *  there only while the list is longer than its box. Written straight to the page: no React render
   *  on a scroll. (The box's height follows the window and whether the list fits, nothing else.) */
  const sayMore = () => {
    const list = listEl.current, box = scroller.current, R = rows.current;
    if (!list || !box || !headEl.current || !moreEl.current || !aboveEl.current || !belowEl.current) return;
    const n = R.ids.length, pitch = R.pitch || 1;
    const room = list.clientHeight - headEl.current.offsetHeight;
    const over = n * pitch > room + 0.5;
    const whole = over ? Math.max(1, Math.floor((room - MORE_H) / pitch)) : n;
    fit.current = { whole, over };
    moreEl.current.hidden = !over;
    // (tray.css: over, the box keeps the height given here and the line under it takes the rest)
    if (list.dataset.over !== String(over)) list.dataset.over = String(over);
    const h = over ? `${whole * pitch}px` : '';
    if (box.style.height !== h) box.style.height = h;
    const above = over ? Math.max(0, Math.min(n - whole, Math.round(box.scrollTop / pitch))) : 0;
    const below = over ? Math.max(0, n - above - whole) : 0;
    // (both on the one line under the rows: above at its left, below at its right)
    aboveEl.current.textContent = above ? `↑ ${above} more above` : '';
    belowEl.current.textContent = below ? `↓ ${below} more below` : '';
    view.current = { top: box.scrollTop, h: over ? whole * pitch : room };
  };
  /** Bring row `i` into view inside the list only (never the dock or the page: the pointer may be on
   *  the chart below), resting on a whole row. */
  const reveal = (i: number) => {
    const box = scroller.current, R = rows.current;
    if (!box || i < 0 || !R.pitch || !fit.current.over) return;
    const first = Math.round(box.scrollTop / R.pitch);
    if (i < first) box.scrollTop = i * R.pitch;
    else if (i >= first + fit.current.whole) box.scrollTop = (i - fit.current.whole + 1) * R.pitch;
  };

  // The waves (SPEC 62.5): the lane's width from the box's width (the box keeps room for its
  // scrollbar, so the rows' width never changes with the list). The header stands over the rows'
  // columns: it is told how wide that scrollbar's room is.
  const [boxW, setBoxW] = useState(0);
  const [dpr, setDpr] = useState(() => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));
  useLayoutEffect(() => {
    const list = listEl.current, box = scroller.current;
    if (!list || !box) return;
    const read = () => {
      setBoxW(box.clientWidth);
      setDpr(window.devicePixelRatio || 1);
      list.style.setProperty('--bar-w', `${box.offsetWidth - box.clientWidth}px`);
      sayMore();
    };
    // The box rests on a whole row whatever moved it (the wheel, its scrollbar, a key): the page's
    // own snapping (tray.css) does this while the box moves; once it has stopped, this says the same
    // again, so the rest does not hang on the browser holding to it.
    let rest = 0;
    const settle = () => {
      const pitch = rows.current.pitch;
      if (!pitch || !fit.current.over) return;
      const to = Math.round(box.scrollTop / pitch) * pitch;
      if (Math.abs(box.scrollTop - to) > 0.5) box.scrollTop = to;
    };
    const scrolled = () => {
      sayMore();
      window.clearTimeout(rest);
      rest = window.setTimeout(settle, 160);
    };
    read();
    box.addEventListener('scroll', scrolled, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    ro?.observe(list);
    return () => { box.removeEventListener('scroll', scrolled); window.clearTimeout(rest); ro?.disconnect(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  let most = 0;
  for (const t of terms) most = Math.max(most, lengthOf(t.amount));
  const laneW = Math.max(0, boxW - ROW_REST);
  const laneRef = useRef<Lane | null>(null);
  const L = laneRef.current;
  const lane: Lane = L && L.w === laneW && L.most === most && L.bandPx === waveBandPx(dpr) ? L : { w: laneW, most, bandPx: waveBandPx(dpr) };
  laneRef.current = lane;
  const idsKey = terms.map((t) => t.id).join(' ');
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const els = [...box.querySelectorAll<HTMLElement>('.term[data-id]')];
    const ids = els.map((e) => e.dataset.id ?? '');
    const was = new Set(rows.current.ids);
    const back = was.size ? ids.findIndex((id) => !was.has(id)) : -1;
    const allNew = ids.length > 0 && was.size > 0 && !ids.some((id) => was.has(id));
    rows.current = {
      ids,
      moves: els.map((e) => e.querySelector<SVGGElement>('.w-move')), starts: els.map((e) => e.querySelector<SVGCircleElement>('.w-start')),
      pitch: els[0]?.offsetHeight ?? rows.current.pitch,
    };
    sayMore();
    // a list that is wholly new (a preset, a scene, an operation that renumbers every row) is shown
    // from its top; a row that has come (a number added, or put back by Undo) is brought into view
    if (allNew) box.scrollTop = 0;
    else if (back >= 0) reveal(back);
    sayMore();
  }, [idsKey, laneW, lane.bandPx]); // eslint-disable-line react-hooks/exhaustive-deps
  // A number added, or a chip pressed again for a number that is in: its row flashes and is in view.
  useEffect(() => {
    if (!lastAdded) return;
    setFresh(lastAdded.id);
    reveal(rows.current.ids.indexOf(lastAdded.id));
    const id = window.setTimeout(() => setFresh(null), 950);
    return () => window.clearTimeout(id);
  }, [lastAdded]); // eslint-disable-line react-hooks/exhaustive-deps
  // during a run the lanes are slid on the list's own beat, with no React render and no layout read
  // (cost: SPEC 62.5). Only the rows in sight (and one each side): the rest are put right by the row
  // itself when the run stops.
  useBeatDraw('rowwaves', (list) => {
    const lane = laneRef.current, R = rows.current, V = view.current;
    if (!lane || lane.w <= 0 || !R.pitch) return;
    const from = Math.max(0, Math.floor(V.top / R.pitch) - 1);
    const to = Math.min(R.moves.length, list.length, Math.ceil((V.top + V.h) / R.pitch) + 1);
    for (let i = from; i < to; i++) {
      const g = R.moves[i], t = list[i]!;
      if (!g || R.ids[i] !== t.id) continue;
      const len = lengthOf(t.amount), dir = directionOf(t.amount) ?? 0;
      g.setAttribute('transform', waveMove(t.n, len, dir, lane.w, lane.most, lane.bandPx));
      const y = R.starts[i] ? waveStartY(t.n, len, dir, lane.w, lane.most, lane.bandPx) : null;
      if (y !== null) R.starts[i]!.setAttribute('cy', String(y));
    }
  });

  const byId = (id: OpId) => OPS.find((o) => o.id === id)!;
  const none = terms.length === 0;
  /** A button: its name, then what it does to every row in the row's own words. */
  const opButton = (id: OpId) => {
    const op = byId(id), w = OP_WORDS[id];
    const full = opFull(id, shape, spread);
    return (
      <button
        key={id}
        type="button"
        className="tbtn op"
        // (In step is off while every row already starts at 0°: it would change nothing)
        disabled={none || (id === 'instep' && allInStep(terms))}
        // (its tip: the button in full; "+ 1" and "− 1" in the column's own words)
        title={id === 'times1' ? 'Every number up by 1' : id === 'divide1' ? 'Every number down by 1'
          : spread !== 'stripes' && id === 'shift' ? `${op.name(shape)}: ${SPREAD_WORDS[spread].shiftDoes(`${SHIFT_DEG}°`)}` : op.name(shape)}
        aria-label={`${full}${w.does ? `: ${ROW_PART_WORDS[OP_CHANGES[id]]} ${w.does}` : ''}`}
        data-slot={`op:${id}`}
        onClick={() => { const why = a.applyOp(id); if (why) refuse(why); }}
      >
        {/* (Shift is named by the shape alone, the same on every spread: "Shift 30°", "Shift 1/12";
            on a shape measured across, its words say a twelfth of what) */}
        <span className="op-name">{id === 'shift' ? full : w.name}{w.does ? ':' : ''}</span>
        {w.does ? <span className="op-does">{id === 'shift' && shape.u.unit !== '°' ? `of the way ${shape.u.plain}` : w.does}</span> : null}
      </button>
    );
  };
  // Run (SPEC 41): the right half of the box it shares with Shift and with Smear (the left half does
  // one step, this keeps doing it, in words: "keep on"; no play mark, which read as "hear it"); one
  // runs at a time. While it runs it reads "stop", in the same room (both stand in one place, the
  // one not in use unseen: section 28).
  const runButton = (kind: RunKind) => (
    <button
      type="button"
      className="tbtn tbtn-run"
      title={run === kind ? 'Stop' : `Keep ${kind === 'shift' ? 'shifting' : 'smearing'}, steadily, until stop`}
      aria-pressed={run === kind}
      aria-label={`Run ${kind === 'shift' ? 'Shift' : 'Smear'} steadily`}
      disabled={none || (run !== null && run !== kind)}
      data-slot={`run:${kind}`}
      onClick={() => a.toggleRun(kind)}
    ><span className="op-two op-two--mid"><span aria-hidden={run === kind}>keep on</span><span aria-hidden={run !== kind}>stop</span></span></button>
  );
  // (one box for the pair: its left half does one step, its right half keeps doing it, in words)
  const withRun = (id: 'shift' | 'smear') => <span className="op-pair">{opButton(id)}{runButton(id)}</span>;
  const line = (part: RowPart): ReactNode => <span className="ops-l">{ROW_PART_WORDS[part]}</span>;
  const countFull = `${terms.length} number${terms.length === 1 ? '' : 's'}`;
  // a long shape name ("horn torus", "inverted saddle") takes the title bar's room: the count is then
  // the figure alone, so the name is never cut
  const count = shape.noun.length <= 6 ? countFull : String(terms.length);
  const where = laneWords(shape, spread);

  return (
    <section className="panel tray-list" aria-label={`In the ${shape.noun}`} data-spread={spread}>
      <header className="panel-head">
        <h2 className="panel-title" title={`In the ${shape.noun}`}>In the {shape.noun}</h2>
        <span className="tray-count" title={countFull}>{count}</span>
        <div className="panel-tools">
          {/* Undo takes back the last change to the list, whatever it was (a number in or out, an
              amount, a start, a button under the list, All out). Always there; off while there is
              nothing to take back. What it would take back is in its tip and in the slot. */}
          <button
            type="button" className="tbtn ops-undo" disabled={!undo} data-slot="undo"
            title={undo ? `Undo: ${undo.label}` : 'Undo: nothing to take back yet'} onClick={() => a.undoOp()}
            onPointerEnter={() => useSlotsPoint('undo')} onFocus={() => useSlotsPoint('undo')}
          >Undo</button>
          <PanelMaths id="list" name={`In the ${shape.noun}`}>{() => <ListMaths />}</PanelMaths>
          {/* (its spoken name keeps the word older scripts look for) */}
          <button type="button" className="tbtn tray-allout" disabled={none} aria-label="All out: empty the list" title={`Take every number out of the ${shape.noun}`} onClick={() => a.clear()}
            onPointerEnter={() => useSlotsPoint('empty')} onFocus={() => useSlotsPoint('empty')}>All out</button>
        </div>
      </header>
      <div className="panel-body panel-body--flush tray-body" {...slotHandlers('list')}>
        {/* the list, three parts, none over another: its header; the box its rows scroll in, as tall
            as the whole rows that fit; the line that says what is out of sight */}
        {/* the list's head, one line over the rows' columns: "number", then what its wave is, with
            what rises and falls named in the sentence, in its blue (the paint "x" is the same blue).
            (A header row of the list's table, as it was inside the list: the line that speaks now
            stands between it and the ruler.) */}
        <div className="terms-caprow" role="row" aria-hidden="true">
          <span className="terms-n">number</span>
          <span className="terms-cap">its wave: <span className="c-x">x</span>, {spread === 'stripes' ? 'once ' : ''}{where}</span>
        </div>
        {/* the column's one slot: what the pointer is on, said directly under the head, over the
            rows it speaks of; at rest, what a row is */}
        <div className="tray-slot"><ListSlot /></div>
        <div className="terms" ref={listEl}>
          {/* the ruler of the lanes, on the rows' own top edge (once round: 0° to 360°): it carries
              the white dot's mark, and by its first end the name of the dot each wave starts with */}
          <div className="terms-head" ref={headEl} aria-hidden="true" data-slot="head">
            <span className="terms-key" data-slot="head:key"><i />start</span>
            <span className="terms-ticks" data-slot="head:ruler" style={{ width: laneW }}>
              <span className="tick-a">{rulerStart(shape, spread)}</span><span className="tick-b">{rulerEnd(shape, spread)}</span>
              <DotMark laneW={laneW} />
            </span>
          </div>
          <div className="tray-scroll" ref={scroller}>
            <div className="terms-rows">
              {terms.map((t) => <TermRow key={t.id} t={t} fresh={fresh === t.id} lane={lane} running={run !== null} />)}
              <DotLine laneW={laneW} />
            </div>
            {none && <p className="terms-empty">empty: every position stores (0, 0)</p>}
          </div>
          {/* what is out of sight, while the list is longer than its box (written by sayMore) */}
          <div className="terms-more" ref={moreEl} hidden aria-hidden="true">
            <div className="terms-more-l"><span ref={aboveEl} /><span className="terms-below" ref={belowEl} /></div>
          </div>
        </div>
        {/* What can be done to every row at once: one line for each of the three things a row holds,
            named as the row names them. A button says its name, then what it does in those words. */}
        <div className="ops" role="group" aria-label="All rows at once">
          {line('number')}
          <div className="ops-row">{opButton('times1')}{opButton('divide1')}{opButton('mirror')}</div>
          {/* (Rate of change changes every amount and every phase: its line is named for both) */}
          <span className="ops-l ops-l--two">amounts<br />and phases</span>
          <div className="ops-row">{opButton('rate')}</div>
          {line('start')}
          <div className="ops-row">{withRun('shift')}</div>
          <div className="ops-row ops-row--more">{withRun('smear')}</div>
          <div className="ops-row ops-row--more">{opButton('instep')}{opButton('scramble')}</div>
          {/* Code, on a line of its own named for what it goes by: what each number leaves when it
              is divided. It adds to a row's phase or takes the row out. */}
          <span className="ops-l">divide by</span>
          <div className="ops-row"><CodeControl disabled={none} /></div>
        </div>
        {terms.length > 0 && <p className="sr">{writeSum(shape, terms)}</p>}
      </div>
    </section>
  );
}

/** Undo and All out sit in the title bar, outside the body's handlers. */
const useSlotsPoint = (key: string): void => useSlots.getState().point('list', key);

/** The left dock (SPEC.md sections 34, 62): the panel a number is added from, "In the {noun}" (the
 *  list, and what can be done to every row), the number chart as one bar, shut on a first visit.
 *  Every panel keeps one height whatever is pressed or pointed at (section 28); the list's box is the
 *  one part that takes what the window leaves, and it scrolls inside, a whole row at a time. */
export function Tray() {
  return (
    <>
      <NumbersPanel />
      <ListPanel />
      <ChartPanel />
    </>
  );
}

/* ---------- SPEC 48.1: "Code: by number ÷ [−] 4 [+]", the last line of "all starts" ---------- */
// (imported here, at the end, so a three-way merge of the tray stays one block)
// eslint-disable-next-line import/first
import { code as codeOp } from '../core/ops';
// eslint-disable-next-line import/first
import { codeByDivisor, codeTurn } from '../core/codes';
// eslint-disable-next-line import/first
import { useLfn } from '../lfn/state';

/** Code, the line "remainder": "÷ [−] 4 [+]" picks what every number is divided by (nothing changes
 *  yet), then the button "Code: phase or out" does it: what each number leaves picks what is added
 *  to its row's phase, or takes the row out. The table for the divisor, said by what comes of it
 *  ("1: keep, 3: flip, 0 and 2: out"), is in the slot when either is pointed at. One Undo undoes it. */
function CodeControl({ disabled }: { disabled: boolean }) {
  const q = useLfn((s) => s.q);
  const lfn = useLfn.getState();
  return (
    <span className="ops-code" data-slot="code">
      <Stepper label="Code, the divisor" value={q} canMinus={q > 2} canPlus={q < 8} onMinus={() => lfn.stepQ(-1)} onPlus={() => lfn.stepQ(1)} />
      <button type="button" className="tbtn op" disabled={disabled} title={`Code ÷ ${q}: by what each number leaves when divided by ${q}, its row keeps its phase, has some added, or goes out`}
        aria-label={`Code ÷ ${q}`}
        onClick={() => { const s = useStore.getState(); s.applyRule(`Code ÷ ${q}`, codeOp(listNow(), codeByDivisor(q).id)); }}>
        <span className="op-name">Code:</span><span className="op-does">keep, flip, out</span>
      </button>
    </span>
  );
}

/** The slot's line for Code: for the divisor, what becomes of a row by what its number leaves, said
 *  by result (keep: phase as it is; flip: phase + 180°; "+ 90°"; out), and the first row it changes.
 *  `stepped`: the divisor's − or + is pointed at: the same for the divisor it would go to, and that
 *  nothing changes until Code is pressed. */
export function codeSay(terms: Term[], q: number, stepped = false): SlotText {
  const c = codeByDivisor(q);
  const by = new Map<string, number[]>(), at = new Map<string, number>();
  for (let r = 0; r < c.divisor; r++) {
    const t = codeTurn(c, r);
    const k = t === null ? 'out' : Math.abs(t) < 1e-9 ? 'keep' : Math.abs(t - 180) < 1e-9 ? 'flip' : `+ ${fmtNum(t)}°`;
    by.set(k, [...(by.get(k) ?? []), r]);
    at.set(k, t === null ? 1e9 : t);
  }
  const list = (rs: number[]) => (rs.length > 1 ? `${rs.slice(0, -1).join(', ')} and ${rs[rs.length - 1]}` : String(rs[0]));
  // (in the order of what is added: keep, + 60°, …, flip, …, and out last)
  const order = [...by.keys()].sort((p, q2) => at.get(p)! - at.get(q2)!);
  const table = (flip: string) => order.map((k) => `${list(by.get(k)!)}: ${k === 'flip' ? flip : k}`).join(', ');
  const e = terms.find((t) => codeTurn(c, t.n) !== 0);
  const turn = e ? codeTurn(c, e.n) : 0;
  const ex = !e ? '' : turn === null ? `; number ${fmtNum(e.n)}: out` : `; number ${fmtNum(e.n)}: phase ${startText(e.amount)} → ${startText(mul(e.amount, cis(turn)))}`;
  const long = stepped ? `÷ ${c.divisor}, once Code is pressed:` : `Code ÷ ${c.divisor}:`;
  const short = stepped ? `÷ ${c.divisor}:` : long;
  // the fullest wording the two lines hold
  const tries: [string, string][] = [
    [long, `number ÷ ${c.divisor} leaves ${table('flip (phase + 180°)')}${stepped ? '' : ex}`],
    [long, `number ÷ ${c.divisor} leaves ${table('flip (phase + 180°)')}`],
    [long, `number ÷ ${c.divisor} leaves ${table('flip')}`],
    [long, table('flip')],
    [short, table('flip')],
  ];
  const [name, f] = tries.find(([n, s]) => fitsSlot(`${n} ${s}`)) ?? tries[tries.length - 1]!;
  return { name, formula: <>{f}</>, text: `${long} ${tries[0]![1]}` };
}
