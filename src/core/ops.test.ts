import { describe, expect, it } from 'vitest';
import {
  SHAPES, storedPair, shiftAlong, timesPattern1, dividePattern1, rateOfChange, mirror, combine, smear, inStep, scramble, scrambleTurn, OPS, OP_CHANGES, runList, RUN_DEG_PER_S,
  walkTurn, loopRound, smallCircle, pathBetween, countOf, loopCanShrink, turnBetween,
  type Term,
} from './index';

const term = (n: number, ax = 1, ay = 0, m = 0): Term => ({ id: `k${n}_${m}_${ax}`, n, m, amount: { x: ax, y: ay } });
const opening = () => [term(1, 2), term(3, 1)];

describe('operations', () => {
  it('shift along the first coordinate: new value at u is the old value at u − 30°', () => {
    const before = opening();
    const after = shiftAlong(before);
    for (const id of ['donut', 'disc', 'sphere'] as const) {
      const s = SHAPES[id];
      for (const u of [0, 47, 200]) {
        const a = storedPair(s, after, u, s.start.v);
        const b = storedPair(s, before, u - 30, s.start.v);
        expect(a.x).toBeCloseTo(b.x, 9);
        expect(a.y).toBeCloseTo(b.y, 9);
      }
    }
    // pattern 3's amount turns by −90°
    const t3 = after.find((t) => t.n === 3)!;
    expect(t3.amount.x).toBeCloseTo(0);
    expect(t3.amount.y).toBeCloseTo(-1);
  });
  it('shift on the sheet is one twelfth across', () => {
    const after = shiftAlong([term(2)]);
    const a = storedPair(SHAPES.sheet, after, 0.5, 0.3);
    const b = storedPair(SHAPES.sheet, [term(2)], 0.5 - 1 / 12, 0.3);
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.y).toBeCloseTo(b.y, 9);
  });
  it('multiply and divide by pattern 1 move every whole number by 1', () => {
    expect(timesPattern1(opening()).map((t) => t.n)).toEqual([2, 4]);
    expect(dividePattern1(opening()).map((t) => t.n)).toEqual([0, 2]);
    // on the donut, multiplying by pattern 1 is multiplying every stored pair by pattern 1's pair
    const s = SHAPES.donut;
    const a = storedPair(s, timesPattern1(opening()), 70, 10);
    const b = storedPair(s, opening(), 70, 10);
    const z = s.pattern(1, 0, 70, 10);
    expect(a.x).toBeCloseTo(b.x * z.x - b.y * z.y, 9);
    expect(a.y).toBeCloseTo(b.x * z.y + b.y * z.x, 9);
  });
  it('rate of change multiplies each amount by (0, n) and drops pattern 0', () => {
    const r = rateOfChange([term(0, 5), term(1, 2), term(3, 1)]);
    expect(r.map((t) => t.n)).toEqual([1, 3]);
    expect(r[0]!.amount).toEqual({ x: 0, y: 2 });
    expect(r[1]!.amount).toEqual({ x: 0, y: 3 });
    const neg = rateOfChange([term(-2, 1)]);
    expect(neg[0]!.amount).toEqual({ x: 0, y: -2 });
  });
  it('mirror changes the sign of every whole number and reflects the first coordinate', () => {
    const m = mirror(opening());
    expect(m.map((t) => t.n)).toEqual([-1, -3]);
    const s = SHAPES.donut;
    const a = storedPair(s, m, 40, 20);
    const b = storedPair(s, opening(), -40, 20);
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.y).toBeCloseTo(b.y, 9);
  });
  it('combine adds equal whole numbers and drops (0, 0) amounts', () => {
    const c = combine([term(1, 1), term(1, 2, 1), term(2, 0), term(1, 1, 0, 1)]);
    expect(c).toHaveLength(2);
    expect(c[0]!.amount).toEqual({ x: 3, y: 1 });
    expect(c[1]!.m).toBe(1);
    // pattern 1 then mirrored and multiplied back cancels with itself
    expect(combine([term(1, 1), term(1, -1)])).toEqual([]);
  });
  it('dividing then multiplying gives back what was there', () => {
    const back = timesPattern1(dividePattern1(opening()));
    expect(back.map((t) => [t.n, t.amount.x])).toEqual([[1, 2], [3, 1]]);
  });
  it('every operation is listed with a name for each shape', () => {
    expect(OPS.map((o) => o.id)).toEqual(['shift', 'times1', 'divide1', 'rate', 'mirror', 'instep', 'smear', 'scramble']);
    expect(OPS[0]!.name(SHAPES.donut)).toBe('Shift round the hole by 30°');
    expect(OPS[0]!.name(SHAPES.sheet)).toBe('Shift across by one twelfth');
  });
  it('each operation changes what the list files it under: the number, the amount or the start, and never a second number', () => {
    const list = [term(0, 1), term(1, 2), term(3, 1, 0), term(-2, 1.5)];
    const len = (t: Term) => Math.round(Math.hypot(t.amount.x, t.amount.y) * 1e9) / 1e9;
    const dir = (t: Term) => Math.round(((Math.atan2(t.amount.y, t.amount.x) * 180) / Math.PI + 360) % 360 * 1e6) / 1e6;
    for (const op of OPS) {
      const out = op.apply(list.map((t) => ({ ...t })));
      expect(out.every((t) => t.m === 0), op.id).toBe(true);
      const part = OP_CHANGES[op.id];
      if (part === 'number') {
        // the numbers move; every amount and start stays
        expect(out.map((t) => t.n), op.id).not.toEqual(list.map((t) => t.n));
        expect(out.map(len), op.id).toEqual(list.map(len));
        expect(out.map(dir), op.id).toEqual(list.map(dir));
      } else if (part === 'start') {
        // only the starts move
        expect(out.map((t) => t.n), op.id).toEqual(list.map((t) => t.n));
        expect(out.map(len), op.id).toEqual(list.map(len));
      } else {
        // Rate of change: amount × number (number 0 goes), and 90° on the start (270° for a number below 0)
        expect(out.map((t) => t.n), op.id).toEqual([1, 3, -2]);
        expect(out.map(len), op.id).toEqual([2, 3, 3]);
        expect(out.map(dir), op.id).toEqual([90, 90, 270]);
      }
    }
  });
});

describe('starts at: Smear and In step (SPEC 40)', () => {
  const s = SHAPES.donut;
  const buzz = () => Array.from({ length: 12 }, (_, i) => term(i + 1));
  /** The longest stored pair round the hole (every 0.1°), and where it is. */
  const longest = (terms: Term[]) => {
    let best = 0, at = 0;
    for (let k = 0; k < 3600; k++) {
      const u = k / 10;
      const p = storedPair(s, terms, u, s.start.v);
      const l = Math.hypot(p.x, p.y);
      if (l > best) { best = l; at = u; }
    }
    return { best, at };
  };
  it('a start of φ stores amount × (cos(n·A + φ), sin(n·A + φ))', () => {
    const t: Term = { id: 'a', n: 3, m: 0, amount: { x: 2 * Math.cos(Math.PI / 4), y: 2 * Math.sin(Math.PI / 4) } };
    for (const u of [0, 20, 133]) {
      const p = storedPair(s, [t], u, s.start.v);
      const r = s.pattern(3, 0, u, s.start.v);
      const ang = Math.atan2(r.y, r.x) + Math.PI / 4;
      const len = Math.hypot(r.x, r.y) * 2;
      expect(p.x).toBeCloseTo(len * Math.cos(ang), 9);
      expect(p.y).toBeCloseTo(len * Math.sin(ang), 9);
    }
  });
  it('1 to 12 in step stores a pair 12 long at 0°; smeared once its longest is 4.8; In step gives 12 back', () => {
    const before = longest(buzz());
    expect(before.best).toBeCloseTo(12, 9);
    expect(before.at).toBe(0);
    const smeared = smear(buzz());
    // pattern n turned by n × n × 15°: pattern 2 by 60°, pattern 3 by 135°, pattern 12 by 2160° (6 times round)
    expect(smeared[1]!.amount.x).toBeCloseTo(0.5, 12);
    expect(smeared[2]!.amount.y).toBeCloseTo(Math.SQRT1_2, 12);
    expect(smeared[11]!.amount).toEqual({ x: 1, y: 0 });
    expect(smeared.every((t) => Math.abs(Math.hypot(t.amount.x, t.amount.y) - 1) < 1e-12)).toBe(true);
    expect(Math.round(longest(smeared).best * 10) / 10).toBe(4.8);
    const back = inStep(smeared);
    expect(back.map((t) => t.amount)).toEqual(buzz().map(() => ({ x: 1, y: 0 })));
    const again = longest(back);
    expect(again.best).toBeCloseTo(12, 9);
    expect(again.at).toBe(0);
  });
  it('Smear can be pressed again: each press turns pattern n a further n × n × 15°', () => {
    const twice = smear(smear([term(2)]));
    expect(twice[0]!.amount.x).toBeCloseTo(Math.cos((120 * Math.PI) / 180), 12);
    expect(twice[0]!.amount.y).toBeCloseTo(Math.sin((120 * Math.PI) / 180), 12);
  });
  it('In step turns a plain amount below 0 to its length at 0°', () => {
    expect(inStep([term(2, -1.5)])[0]!.amount).toEqual({ x: 1.5, y: 0 });
  });
  it('Scramble: 15° × (n² mod 23); keeps every length; In step after it gives the list back', () => {
    expect([0, 1, 2, 3, -1, 12, 2.4, 2.6].map(scrambleTurn)).toEqual([0, 15, 60, 135, 15, 90, 60, 135]);
    const list = [...buzz(), term(0, 2), term(-5, 0.5), term(2.5, 1.5)];
    const sc = scramble(list);
    sc.forEach((t, i) => expect(Math.hypot(t.amount.x, t.amount.y)).toBeCloseTo(Math.hypot(list[i]!.amount.x, list[i]!.amount.y), 12));
    expect(inStep(sc)).toEqual(list);
  });
  it('Run (SPEC 41): on Shift, 30 steps of 1° are one Shift; on Smear, 24 seconds bring the spike back', () => {
    const list = [term(1, 2), term(3, 1), term(0, 1.5), term(5, 0)];
    const run30 = runList(list, 'shift', 30);
    const once = shiftAlong(list);
    // the same pairs as one press of Shift; ids kept, and the amount-0 row is still there (not merged away)
    expect(run30.map((t) => t.id)).toEqual(list.map((t) => t.id));
    for (const t of once) {
      const r = run30.find((x) => x.n === t.n)!;
      expect(r.amount.x).toBeCloseTo(t.amount.x, 12);
      expect(r.amount.y).toBeCloseTo(t.amount.y, 12);
    }
    expect(run30.find((t) => t.n === 5)!.amount).toEqual({ x: 0, y: 0 });
    // on Smear a run of deg is the same as Smear with that step
    const sm = runList(buzz(), 'smear', 15);
    smear(buzz()).forEach((t, i) => { expect(sm[i]!.amount.x).toBeCloseTo(t.amount.x, 12); expect(sm[i]!.amount.y).toBeCloseTo(t.amount.y, 12); });
    // the spike of 1 to 12: spread at 3 seconds (45°), at 12 seconds (180°) smaller copies, back at 24 (360°)
    const at = (sec: number) => longest(runList(buzz(), 'smear', RUN_DEG_PER_S.smear * sec)).best;
    expect(at(0)).toBeCloseTo(12, 9);
    console.log(`1 to 12 on Run Smear, longest stored pair: ${[0, 3, 6, 12, 24].map((s) => `${s} s ${at(s).toFixed(2)}`).join(', ')}`);
    // 3 s: n² × 45°, copies at four places; 6 s: n² × 90°, two copies 8.5 long, at 0° and 180°;
    // 12 s: n² × 180° flips every odd n, which is the whole spike moved half way round
    expect(at(3)).toBeLessThan(7);
    expect(Math.abs(at(6) - 6 * Math.SQRT2)).toBeLessThan(0.2);
    expect(longest(runList(buzz(), 'smear', RUN_DEG_PER_S.smear * 12)).at).toBe(180);
    expect(at(24)).toBeCloseTo(12, 6);
    expect(longest(runList(buzz(), 'smear', RUN_DEG_PER_S.smear * 24)).at).toBe(0);
    // twelve seconds on Shift is once round: the picture is where it started
    const round = runList(list, 'shift', RUN_DEG_PER_S.shift * 12);
    round.forEach((t, i) => { expect(t.amount.x).toBeCloseTo(list[i]!.amount.x, 12); expect(t.amount.y).toBeCloseTo(list[i]!.amount.y, 12); });
    // on the Möbius strip a half number comes back on the other side: amount × (−1)
    expect(runList([term(2.5)], 'shift', 360)[0]!.amount.x).toBeCloseTo(-1, 12);
    expect(runList([term(2.5)], 'shift', 720)[0]!.amount.x).toBeCloseTo(1, 12);
  });
  it('1 to 12 scrambled: no stored pair longer than 12, the longest well under it', () => {
    const l = longest(scramble(buzz())).best;
    console.log(`1 to 12 scrambled: longest stored pair round the hole ${l.toFixed(2)}`);
    expect(l).toBeLessThanOrEqual(12);
    expect(l).toBeLessThan(5);
  });
});

describe('amounts with a direction', () => {
  it('are written "length 2 at 90°"', async () => {
    const { amountName, writeSum } = await import('./index');
    expect(amountName({ x: 0, y: 2 })).toBe('length 2 at 90°');
    expect(amountName({ x: -1, y: 0 })).toBe('length 1 at 180°');
    expect(amountName({ x: 1.5, y: 0 })).toBe('1.5');
    expect(writeSum(SHAPES.donut, rateOfChange(opening()))).toBe('length 2 at 90° × pattern 1 + length 3 at 90° × pattern 3');
  });
});

describe('protractors', () => {
  it('turnBetween takes the short way', () => {
    expect(turnBetween(350, 10)).toBe(20);
    expect(turnBetween(10, 350)).toBe(-20);
  });
  it('once round the donut with pattern 3 turns 1080°: the count is 3', () => {
    const w = walkTurn(SHAPES.donut, [term(3)], loopRound(SHAPES.donut, { u: 0, v: 50 }, 'u'));
    expect(w.total).toBeCloseTo(1080, 6);
    expect(countOf(w.total)).toBe(3);
    expect(w.throughPit).toBe(false);
  });
  it('round the tube of the donut counts the second number', () => {
    const w = walkTurn(SHAPES.donut, [term(1, 1, 0, -2)], loopRound(SHAPES.donut, { u: 10, v: 0 }, 'v'));
    expect(countOf(w.total)).toBe(-2);
  });
  it('the opening mix counts 1 round the hole (pattern 1 has the bigger amount)', () => {
    const w = walkTurn(SHAPES.donut, opening(), loopRound(SHAPES.donut, { u: 0, v: 108 }, 'u'));
    expect(countOf(w.total)).toBe(1);
  });
  it('a small circle away from any pit counts 0', () => {
    for (const id of ['donut', 'tube', 'sheet', 'disc', 'saddle', 'sphere'] as const) {
      const s = SHAPES[id];
      const w = walkTurn(s, [term(3)], smallCircle(s, s.start, 0.15));
      expect(countOf(w.total)).toBe(0);
    }
  });
  it('a small circle round the disc centre counts the whole number: a pit is inside', () => {
    const s = SHAPES.disc;
    const w = walkTurn(s, [term(3)], smallCircle(s, { u: 64, v: 0.1 }, 0.3));
    expect(countOf(w.total)).toBe(3);
  });
  it('a small circle round the north pole of the sphere counts the whole number', () => {
    const s = SHAPES.sphere;
    const w = walkTurn(s, [term(2)], smallCircle(s, { u: 30, v: 5 }, 0.3));
    expect(countOf(w.total)).toBe(2);
    expect(countOf(walkTurn(s, [term(2)], loopRound(s, { u: 0, v: 60 }, 'u')).total)).toBe(2);
  });
  it('a path through the disc centre passes through a pit', () => {
    const s = SHAPES.disc;
    const w = walkTurn(s, [term(1)], pathBetween({ u: 0, v: 0.5 }, { u: 0, v: 0 }, 50));
    expect(w.throughPit).toBe(true);
  });
  it('between two positions on the donut, pattern 3 turns 3° per 1° moved', () => {
    const w = walkTurn(SHAPES.donut, [term(3)], pathBetween({ u: 20, v: 0 }, { u: 80, v: 0 }));
    expect(w.total / 60).toBeCloseTo(3, 6);
  });
  it('which loops can shrink to a position', () => {
    expect(loopCanShrink(SHAPES.donut, 'u')).toBe(false);
    expect(loopCanShrink(SHAPES.tube, 'u')).toBe(false);
    expect(loopCanShrink(SHAPES.sphere, 'u')).toBe(true);
    expect(loopCanShrink(SHAPES.disc, 'u')).toBe(true);
    expect(loopCanShrink(SHAPES.donut, 'circle')).toBe(true);
  });
});
