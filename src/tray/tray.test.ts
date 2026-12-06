/* The words of the left column that are made from the shape's own printed pattern: a row's x in the
   row's own three words, and with a row's own numbers in their places (the line under the list). */

import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, afterEach } from 'vitest';
import { SHAPES, SHAPE_IDS, cis, scale, setSpreadNow, storedPair, type Term } from '../core';
import { plain } from '../core/formula';
import { OP_WORDS, OP_CHANGES, ROW_PART_WORDS, OPS } from '../core/ops';
import { SPREADS } from '../core/spreads';
import { addTitle } from '../core/row';
import type { SlotText } from '../app/pointSlot';
import { rowToks, opFull, fitsSlot, rowSay, numbersSay, termSay, headSay, opSay, runSay, codeSay, addKind, amountShort, lowNote, CHIP_VALUES, NOT_WHOLE } from './Tray';

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

describe('a row, written out', () => {
  it('in the row\'s own words: amount, number, phase, and the place\'s own letter', () => {
    const words = (id: (typeof SHAPE_IDS)[number]) => plain(rowToks(SHAPES[id]));
    expect(words('donut')).toBe('amount·cos(number·A + phase)');
    expect(words('tube')).toBe('amount·cos(number·A + phase)');
    expect(words('sheet')).toBe('amount·cos(360°·number·across + phase)');
    // a shape whose patterns fade: the wave a row draws is the one at its rim or its equator, where
    // nothing has faded, so no fading factor (no power, no r) is written
    expect(words('disc')).toBe('amount·cos(number·A + phase)');
    expect(words('sphere')).toBe('amount·cos(number·A + phase)');
    expect(words('mobius')).toBe('amount·cos(number·A + phase)');
    // no letter stands for a number anywhere: the three words carry them
    for (const id of SHAPE_IDS) expect(words(id), id).not.toMatch(/\bn\b|\bm\b/);
  });
  it('with a row\'s own numbers in their places, it is what the shape stores for that row', () => {
    const say = (id: (typeof SHAPE_IDS)[number], n: number, len: number, start: number) => plain(rowToks(SHAPES[id], { n, len, start }));
    expect(say('donut', 1, 2, 0)).toBe('2·cos(1·A + 0°)');
    expect(say('donut', -3, 1.5, 135)).toBe('1.5·cos(−3·A + 135°)');
    expect(say('disc', -3, 1, 0)).toBe('1·cos(−3·A + 0°)');
    expect(say('mobius', 2.5, 1, 0)).toBe('1·(2·s − 1)·cos(2.5·A + 0°)');
    // at the disc's rim that is what it stores: r = 1
    expect(storedPair(SHAPES.disc, [{ id: 't', n: -3, m: 0, amount: { x: 1, y: 0 } }], 50, 1).x).toBeCloseTo(Math.cos((-150 * Math.PI) / 180), 9);
    // worked out: amount × cos(number × A + phase) is the x the donut stores for that one row
    const s = SHAPES.donut;
    for (const [n, len, start, A] of [[1, 2, 0, 64], [3, 1, 135, 200], [-2, 0.5, 300, 17]] as const) {
      const t: Term = { id: 't', n, m: 0, amount: scale(cis(start), len) };
      expect(storedPair(s, [t], A, 108).x).toBeCloseTo(len * Math.cos(((n * A + start) * Math.PI) / 180), 9);
    }
  });
  it('round the white dot the letter is the spread\'s own', () => {
    setSpreadNow('rings', { u: 64, v: 108 });
    expect(plain(rowToks(SHAPES.donut))).toBe('amount·cos(number·d + phase)');
    expect(plain(rowToks(SHAPES.disc, { n: 3, len: 1, start: 90 }))).toBe('1·cos(3·d + 90°)');
  });
});

describe('the line under the list', () => {
  /** The line as the page prints it: its name, then its formula's own text. */
  const shown = (say: SlotText): string => {
    const html = renderToStaticMarkup(createElement(Fragment, null, say.formula));
    const text = html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    return `${say.name ?? ''} ${text}`.trim();
  };
  const row = (id: string, n: number, len: number, start: number): Term => ({ id, n, m: 0, amount: scale(cis(start), len) });
  /** Lists that print short values and long ones. */
  const LISTS: Record<string, Term[]> = {
    opening: [row('a', 1, 2, 0), row('b', 3, 1, 0)],
    long: [row('a', -97, 2.5, 337.5)],
    mixed: [row('a', -6, 1.5, 135), row('b', 0, 3, 0), row('c', 2.5, 0.5, 22.5), row('d', 12, 1, 0), row('e', 99, 247.5, 7.5)],
    hundred: Array.from({ length: 99 }, (_, i) => row(`t${i}`, i + 1, 1, (i * 15) % 360)),
    // six characters to a number (the Flat sheet takes any number to 2 decimals), and small amounts
    six: [row('a', -98.83, 2.5, 337.5), row('b', 14.13, 0.05, 180), row('c', -21.02, 0.05, 172.5)],
    empty: [],
  };

  it('says what fits in its two lines: counted as the page wraps it', () => {
    expect(fitsSlot('each row: x = amount·cos(number·A + starts at); A = angle round the hole')).toBe(true);
    // a third line: 44 letters to a line, wrapped at the spaces
    expect(fitsSlot('Run: Smear again and again, until Stop: starts at + number² × 15° a second; every whole number back at its start after 24 s')).toBe(false);
    // one long word takes the room of the line it is pushed to
    expect(fitsSlot('number −6: 6 waves across: x = 1·cos(360°·−6·across + 0°); press −6: in, at amount 1')).toBe(false);
  });

  it('never prints more than its two lines hold, or more than 30 words, on any shape and spread', () => {
    const over: string[] = [];
    let lines = 0;
    const check = (where: string, say: SlotText | null) => {
      if (!say) return;
      const s = shown(say);
      lines += 1;
      if (!fitsSlot(s) || s.split(' ').length > 30) over.push(`${where}: ${s}`);
    };
    for (const id of SHAPE_IDS) {
      const shape = SHAPES[id];
      for (const { id: spread } of SPREADS) {
        const probe = { u: shape.u.min + (shape.u.max - shape.u.min) * 0.997, v: 108 };
        setSpreadNow(spread, probe);
        const at = `${id} ${spread}`;
        check(`${at} resting`, rowSay(shape, spread));
        check(`${at} ● start`, headSay('head:key', shape, spread, probe));
        check(`${at} ruler`, headSay('head:ruler', shape, spread, probe));
        for (const [name, terms] of Object.entries(LISTS)) {
          for (const key of [...CHIP_VALUES, NOT_WHOLE].map((n) => `chip:${n}`).concat('type', 'numbers')) check(`${at} ${name} ${key}`, numbersSay(key, shape, terms, null, spread));
          for (const t of terms.slice(0, 5)) {
            for (const [what, dir] of [['', ''], ['amt', ''], ['amt', '+'], ['amt', '-'], ['start', ''], ['start', '+'], ['start', '-'], ['wave', ''], ['wave', 'fine'], ['wave', 'low'], ['rm', '']] as const) {
              check(`${at} ${name} row ${t.n} ${what}${dir}`, termSay(t, what, dir, shape, spread, terms));
            }
          }
          for (const op of OPS) check(`${at} ${name} ${op.id}`, opSay(op.id, shape, terms, spread));
          for (let q = 2; q <= 8; q++) { check(`${at} ${name} code ÷ ${q}`, codeSay(terms, q)); check(`${at} ${name} code step ${q}`, codeSay(terms, q, true)); }
          check(`${at} ${name} resting`, rowSay(shape, spread, terms[0]));
        }
        for (const kind of ['shift', 'smear'] as const) {
          check(`${at} run ${kind}`, runSay(kind, false, 0, shape, spread));
          for (const k of [0, 37, 4321]) check(`${at} running ${kind} ${k}`, runSay(kind, true, k, shape, spread));
        }
      }
    }
    expect(lines).toBeGreaterThan(5000);
    expect(over).toEqual([]);
  });

  it('says what a number is on its wave, and names what the wave is drawn against', () => {
    const d = SHAPES.donut;
    const a = row('a', 3, 1, 0), list = [row('z', 1, 2, 0), a];
    // at rest: a worked line with the first row's own numbers, no formula, no "x", "pair" or "stores"
    // (a name and its value stay on one line: a no-break space between them)
    expect(shown(rowSay(d, 'stripes', list[0]))).toBe('number 1 = 1 wave; amount 2 = how tall; phase 0° = how far in it starts');
    expect(shown(rowSay(d, 'stripes'))).toBe('a row: number = how many waves; amount = how tall; phase = how far in it starts');
    // at rest the panel holds its title, its count, the buttons' line labels (9 words) and this line:
    // the line keeps to 15 words, so that the part stays within its 30 (SPEC 38, scripts/overlap.mjs)
    const words = (s: string): number => s.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
    for (const shape of Object.values(SHAPES)) {
      expect(words(shown(rowSay(shape, 'stripes', list[0])))).toBeLessThanOrEqual(15);
      expect(words(shown(rowSay(shape, 'rings', row('z', -98.83, 0.05, 337.5))))).toBeLessThanOrEqual(15);
      expect(words(shown(rowSay(shape, 'stripes')))).toBeLessThanOrEqual(15);
    }
    // a foot line opens "the number 3", which cannot be read as a row's place in the list
    // (a row's own line: its formula, and the formula's one letter named in the same line; the
    // ruler carries no letter)
    expect(shown(termSay(a, '', '', d, 'stripes', list))).toBe('the number 3: x = 1·cos(3·A + 0°); A = angle round the hole');
    expect(shown(termSay(a, 'wave', '', d, 'stripes', list))).toBe('the number 3: 3 waves, amount 1 tall; the grey line is the middle, 0');
    expect(shown(termSay(a, 'amt', '', d, 'stripes', list))).toBe('the number 3: amount 1: how tall its wave is; full height is amount 3; − + step 0.5');
    // the phase: not a place on the ruler: how far into its wave the row starts
    expect(shown(termSay(a, 'start', '', d, 'stripes', list))).toBe('the number 3: phase 0°: how far into its wave it starts; − + step 15°');
    expect(shown(termSay(a, 'start', '+', d, 'stripes', list))).toBe('the number 3: phase 0° + 15° = 15°: how far into its wave it starts');
    expect(shown(termSay(a, 'amt', '+', d, 'stripes', list))).toBe('the number 3: amount 1 + 0.5 = 1.5: how tall its wave is');
    // pointing at amount or at phase always ends with its step, whatever the row's numbers
    for (const shape of Object.values(SHAPES)) for (const spread of ['stripes', 'rings'] as const) for (const t of [a, row('z', -98.83, 0.05, 337.5), row('y', 2.5, 247.5, 22.5)]) {
      expect(shown(termSay(t, 'amt', '', shape, spread, [t, row('big', 99, 247.5, 0)]))).toMatch(/− \+ step 0\.5$/);
      expect(shown(termSay(t, 'start', '', shape, spread, [t]))).toMatch(/− \+ step 15°$/);
    }
    // no line but a row's own writes the letter A (and that one names it)
    expect(shown(numbersSay('chip:4', d, list, null, 'stripes')!)).toBe('the number 4: 4 waves round the hole; press 4: in, at amount 1');
    // full height is an amount, and follows the list's largest amount once that is past 3
    expect(shown(termSay(a, 'amt', '', d, 'stripes', [a, row('big', 5, 6, 0)]))).toContain('full height is amount 6');
    expect(lowNote(3)).toBe('too low: full height = amount 3');
    expect(lowNote(247.5)).toBe('too low to draw');
    // a number below 0 (its wave's line is dashed): what its minus changes, on the row and on its wave
    expect(shown(termSay(row('m', -2, 1, 0), '', '', d, 'stripes', list))).toBe('the number −2: dashed: it turns the other way: x as number 2, y upside down');
    expect(shown(termSay(row('m', -2, 1, 0), 'wave', '', d, 'stripes', list))).toBe('the number −2: dashed: it turns the other way: x as number 2, y upside down');
    expect(shown(numbersSay('chip:4', d, list, null, 'stripes')!)).toContain('the number 4: 4 waves round the hole');
    // a key whose number is in: a press gives more, it is not a switch; at 3 it gives no more
    expect(shown(numbersSay('chip:1', d, list, null, 'stripes')!)).toBe('the number 1: in the donut at amount 2; a press gives more: amount 3');
    expect(shown(numbersSay('chip:1', d, [row('z', 1, 3, 0)], null, 'stripes')!)).toBe('the number 1: in the donut at amount 3; 3 is the most: a press gives no more');
    expect(shown(numbersSay('chip:2.5', d, list, null, 'stripes')!)).toBe('the number 2.5: 2.5 waves round the hole: ends do not join up; press: in, at amount 1');
    expect(shown(headSay('head:ruler', d, 'stripes', { u: 64, v: 108 })!)).toBe('0° to 360°: once round the hole; the line is the picture’s white dot, at 64°');
    // the dot's legend says where the dot is, the start of the wave, and what its height shows
    expect(shown(headSay('head:key', d, 'stripes', { u: 64, v: 108 })!)).toBe('● start: the start of each wave; its height shows the row’s phase: top at 0°');
    // a band row on the flat sheet (the 29-row list): the line is not cut
    expect(fitsSlot(shown(termSay(row('z', 49.77, 0.05, 180), 'wave', 'fine', SHAPES.sheet, 'stripes', list)))).toBe(true);
    expect(shown(termSay(row('z', 49.77, 0.05, 180), 'wave', 'fine', SHAPES.sheet, 'stripes', list))).toContain('too fine to draw one by one');
    // a shape whose patterns fade: the row's wave is the one at its rim, written without the fading
    expect(shown(termSay(a, '', '', SHAPES.disc, 'stripes', list))).toContain('x = 1·cos(3·A + 0°)');
    // on a spread round the white dot every number joins up: the title and the type box say so
    expect(addTitle(addKind(d, 'rings'))).toBe('Add a number');
    expect(addTitle(addKind(d, 'stripes'))).toBe('Add a whole number');
  });

  it('says a button in the row\'s words, with one row\'s own numbers', () => {
    const d = SHAPES.donut;
    const list = [row('a', 1, 2, 0), row('b', 3, 1, 0)];
    expect(shown(opSay('times1', d, list))).toBe('all numbers + 1: 1 → 2, 3 → 4');
    expect(shown(opSay('shift', d, list))).toBe('Shift 30°: every wave 30° further round the hole; number 1: phase 0° − 1 × 30° = 330°');
    // what the picture does first, then the sum with its square written out
    expect(shown(opSay('smear', d, list))).toContain('Smear: the waves fall out of step: phase + number × number × 15°');
    // Rate of change: what comes out, in plain words, before the sum
    expect(shown(opSay('rate', d, list))).toContain('Rate of change: each wave becomes how fast it was rising');
    expect(shown(opSay('instep', d, list))).toBe('In step: every phase to 0°; all of them are 0° now, so it is off');
    expect(shown(opSay('mirror', d, list))).toContain('every wave turns the other way');
    // (named as the right half of the box is: "keep on"; it reads "stop" while it goes)
    expect(shown(runSay('shift', false, 0, d))).toBe('keep on: Shift 30° a second, until “stop”; once round the hole in 12 s');
    expect(shown(runSay('smear', false, 0, d))).toBe('keep on: one Smear a second, until “stop”; whole numbers back after 24 s');
    // while it runs: its speed said as a speed, the total so far as a total
    expect(shown(runSay('shift', true, 40, d))).toBe('running: 30° a second; so far every phase − number × 60°; “stop” ends it');
    // Code, by what comes of a row: keep, flip, out
    expect(shown(codeSay(list, 4))).toBe('Code ÷ 4: number ÷ 4 leaves 1: keep, 3: flip (phase + 180°), 0 and 2: out');
    expect(shown(codeSay(list, 7))).toBe('Code ÷ 7: 1: keep, 3: + 60°, 2: + 120°, 6: flip, 4: + 240°, 5: + 300°, 0: out');
    // its divisor's − and +: nothing changes until Code is pressed
    expect(shown(codeSay(list, 5, true))).toBe('÷ 5, once Code is pressed: 1: keep, 2: + 90°, 4: flip, 3: + 270°, 0: out');
    // no line names a second number, the buttons that are gone, or a row by a letter
    for (const op of OPS) expect(shown(opSay(op.id, d, list))).not.toMatch(/second|Tilt|Prism|pattern|\bn\b|\bm\b/);
  });
});

describe('the words on the buttons under the list', () => {
  it('every operation has its words, and stands on the line of what it changes', () => {
    for (const op of OPS) {
      expect(OP_WORDS[op.id].name, op.id).toBeTruthy();
      expect(ROW_PART_WORDS[OP_CHANGES[op.id]], op.id).toBeTruthy();
    }
    expect(Object.keys(OP_WORDS).sort()).toEqual(OPS.map((o) => o.id).sort());
    expect(ROW_PART_WORDS).toEqual({ number: 'all numbers', amount: 'all amounts', start: 'all phases' });
  });
  it('a button says what it does in the row\'s words, never with a letter', () => {
    for (const w of Object.values(OP_WORDS)) expect(w.does).not.toMatch(/\bn\b|pattern/);
    expect(OP_WORDS.shift.does).toBe('− number × 30°');
    expect(OP_WORDS.smear.does).toBe('out of step');
    expect(OP_WORDS.scramble.does).toBe('random');
    expect(OP_WORDS.rate.does).toBe('× number, phase + 90°');
    // no button's words say "start": the row's word is "phase"
    for (const w of Object.values(OP_WORDS)) expect(w.does).not.toMatch(/start/);
  });
  it('Shift is named by the shape\'s own step and by the spread', () => {
    expect(opFull('shift', SHAPES.donut)).toBe('Shift 30°');
    expect(opFull('shift', SHAPES.sheet)).toBe('Shift 1/12');
    // (one name on every spread: "Out 30°" read as "take out" in this panel)
    expect(opFull('shift', SHAPES.donut, 'rings')).toBe('Shift 30°');
    expect(opFull('times1', SHAPES.disc)).toBe('all numbers + 1');
  });
  it('a lit key prints its amount in the two characters it has room for', () => {
    expect(amountShort(2)).toBe('2');
    expect(amountShort(2.5)).toBe('2½');
    expect(amountShort(0.5)).toBe('½');
    expect(amountShort(3)).toBe('3');
    expect(amountShort(12)).toBe('12');
    // anything else: "…" (the line under the list says it in full)
    expect(amountShort(0.05)).toBe('…');
    expect(amountShort(242.5)).toBe('…');
  });
  it('the panel a number is added from says which numbers join up on the shape', () => {
    expect(addTitle(SHAPES.donut.n)).toBe('Add a whole number');
    expect(addTitle(SHAPES.mobius.n)).toBe('Add a whole or half number');
    expect(addTitle(SHAPES.sheet.n)).toBe('Add a number');
  });
});
