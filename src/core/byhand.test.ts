/* SPEC.md section 57: a preset has no powers of its own. Every preset is rebuilt here from an empty
   list using only what the hand controls do: a chip or the type box (read by `parseWhole`), then the
   row's two fields (its amount and "starts at"), each fed the text its row shows for the preset's
   value and read back by the same parsing as typing, then the scene's shape, spread, paint, relief,
   size, toggles and white dot. The result is loadPreset's own list and picture.

   A row is one number (2026-12-01: the second number left the page). No control sets a second
   number, so a preset that holds one cannot be rebuilt, and fails here by name. */

import { describe, expect, it, beforeEach } from 'vitest';
import { PRESETS, presetTerms, SHAPES, fmtNum, lengthOf, directionOf, type ShapeId, type Preset } from './index';
import { amountText, startText, rowAmount, amountUp, amountDown, startStep } from './row';
import { parseWhole, parseRowValue } from '../numbers/parse';
import { setCoord } from '../inspect/CoordRow';
import { useStore, AMOUNT_MAX } from '../store';

const st = () => useStore.getState();

/** The shape a preset is rebuilt on: a scene's own; a list preset's first shape it is offered on. */
function shapeOf(p: Preset): ShapeId {
  if (p.scene) return p.scene.shape;
  const fam = p.only?.[0];
  return fam ? (Object.values(SHAPES).find((s) => s.family === fam)!.id as ShapeId) : 'donut';
}

/** Type `text` into a field of a row; it must be taken. */
function take(text: string, r: Parameters<typeof parseRowValue>[1], what: string): number {
  const v = parseRowValue(text, r);
  if (!v.ok) throw new Error(`${what}: “${text}” refused: ${v.why}`);
  return v.n;
}

function byHand(p: Preset): void {
  const shape = SHAPES[shapeOf(p)];
  st().setShape(shape.id);
  st().clear();
  const want = presetTerms(p);
  // each row: add its number (a number is in a list once, so adding always makes a new row), then
  // give that row its amount and its start
  for (const w of want) {
    expect(w.m, `${p.id}: number ${fmtNum(w.n)} holds a second number, and no control sets one`).toBe(0);
    const typedN = parseWhole(fmtNum(w.n), shape.n === 'half', shape.n === 'any');
    if (!typedN.ok) throw new Error(`${p.id}: number ${fmtNum(w.n)} refused: ${typedN.why}`);
    const before = st().terms.length;
    st().addTerm(typedN.n, null);
    expect(st().terms.length, `${p.id}: a new row for ${w.n}`).toBe(before + 1);
    const id = st().terms[before]!.id;
    const row = () => st().terms.find((t) => t.id === id)!;
    // the amount field keeps the row's direction; "starts at" keeps its length (as Tray.tsx does)
    const len = take(amountText(w.amount), { min: 0, max: Math.max(AMOUNT_MAX, lengthOf(row().amount)), decimals: 2 }, `${p.id} amount`);
    st().setAmount(id, rowAmount(len, directionOf(row().amount) ?? 0));
    if (len > 0) {
      const deg = take(startText(w.amount), { min: 0, max: 360, decimals: 1, deg: true }, `${p.id} starts at`);
      st().setAmount(id, rowAmount(lengthOf(row().amount), deg));
    }
  }
  const sc = p.scene;
  if (sc) {
    // Spread: Stripes or Rings (SPEC 58), a control like the rest
    st().setSpread(sc.spread ?? 'stripes');
    st().setPaint(sc.paint ?? 'direction');
    st().setRelief(sc.relief ?? 'none');
    if (sc.reliefSize !== undefined) {
      // the size stepper: 0 … 3 by 1
      while (st().reliefSize < sc.reliefSize) st().setReliefSize((st().reliefSize + 1) as 0 | 1 | 2 | 3);
      while (st().reliefSize > sc.reliefSize) st().setReliefSize((st().reliefSize - 1) as 0 | 1 | 2 | 3);
    }
    st().setContours(!!sc.contours);
    st().setPaintAll(!!sc.paintAll);
    if (sc.probe) {
      // the Position panel's two fields, typed
      const u = setCoord(shape.u, Number(fmtNum(sc.probe.u, 3)));
      const v = setCoord(shape.v, Number(fmtNum(sc.probe.v, 3)));
      st().setProbe({ u, v });
    }
  }
}

describe('every preset can be rebuilt by hand (SPEC 57)', () => {
  beforeEach(() => st().startOver());

  for (const p of PRESETS) {
    it(`${p.id}: ${p.name}`, () => {
      byHand(p);
      const hand = st();
      const handList = hand.terms.map((t) => ({ n: t.n, m: t.m, a: t.amount }));
      const picture = { spread: hand.spread, paint: hand.paint, relief: hand.relief, size: hand.reliefSize, contours: hand.contours, all: hand.paintAll, probe: { ...hand.probe } };
      st().startOver();
      st().setShape(shapeOf(p));
      st().loadPreset(p.id);
      const load = st();
      expect(load.shapeId).toBe(shapeOf(p));
      expect(handList.map((t) => [t.n, t.m])).toEqual(load.terms.map((t) => [t.n, t.m]));
      load.terms.forEach((t, i) => {
        expect(Math.abs(handList[i]!.a.x - t.amount.x), `${p.id} row ${i}`).toBeLessThan(1e-9);
        expect(Math.abs(handList[i]!.a.y - t.amount.y), `${p.id} row ${i}`).toBeLessThan(1e-9);
      });
      if (p.scene) {
        expect(picture).toEqual({ spread: load.spread, paint: load.paint, relief: load.relief, size: load.reliefSize, contours: load.contours, all: load.paintAll, probe: { ...load.probe } });
      }
    });
  }

  it('a preset holds only what a row shows: one number, its length to 2 decimals and its start to 0.1°', () => {
    for (const p of PRESETS) for (const t of p.terms) {
      const a = typeof t.amount === 'number' ? { x: t.amount, y: 0 } : t.amount;
      const len = lengthOf(a), dir = directionOf(a) ?? 0;
      expect(Math.abs(len * 100 - Math.round(len * 100)), `${p.id} number ${t.n} length ${len}`).toBeLessThan(1e-6);
      expect(Math.abs(dir * 10 - Math.round(dir * 10)), `${p.id} number ${t.n} starts at ${dir}`).toBeLessThan(1e-6);
    }
  });

  it('no preset holds a second number: a row is one number', () => {
    const held = PRESETS.filter((p) => p.terms.some((t) => t.m !== 0)).map((p) => p.id);
    expect(held).toEqual([]);
  });
});

describe('typing into a row (SPEC 57.2)', () => {
  it('reads what the type box reads, and refuses with a reason', () => {
    const amt = { min: 0, max: 3, decimals: 2 };
    expect(parseRowValue(' 0.25 ', amt)).toEqual({ ok: true, n: 0.25 });
    expect(parseRowValue('3.5', amt)).toEqual({ ok: false, why: '3.5 is past 3.' });
    expect(parseRowValue('0.255', amt).ok).toBe(false);
    expect(parseRowValue('0,25', amt)).toEqual({ ok: false, why: '“0,25”: use a point, not a comma.' });
    expect(parseRowValue('abc', amt).ok).toBe(false);
    expect(parseRowValue('', amt).ok).toBe(false);
    expect(parseRowValue('−1', amt)).toEqual({ ok: false, why: '−1 is below 0.' });
    const deg = { min: 0, max: 360, decimals: 1, deg: true };
    expect(parseRowValue('22.5°', deg)).toEqual({ ok: true, n: 22.5 });
    expect(parseRowValue('360', deg)).toEqual({ ok: true, n: 0 });
    expect(parseRowValue('19.63', deg).ok).toBe(false);
    expect(parseWhole('4.85', false, true)).toEqual({ ok: true, n: 4.85 });
    expect(parseWhole('4.855', false, true).ok).toBe(false);
    expect(parseWhole('4.85').ok).toBe(false);
  });

  it('− and + from a value between steps go to the next step that way', () => {
    expect(amountUp(0.33)).toBe(0.5);
    expect(amountDown(0.33)).toBe(0);
    expect(amountUp(3)).toBe(3);
    expect(startStep(19.6, 1)).toBe(30);
    expect(startStep(19.6, -1)).toBe(15);
    expect(startStep(0, -1)).toBe(345);
    expect(startStep(345, 1)).toBe(0);
  });
});
