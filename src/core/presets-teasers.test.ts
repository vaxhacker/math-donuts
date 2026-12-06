/* Brain teasers (SPEC.md section 61.2): every teaser's line is a fact about its picture, and each fact
   is proved here with numbers. A wrong or half-true line is the worst outcome, so each test reads the
   scene exactly as the menu loads it (presetTerms). */

import { describe, expect, it, afterEach } from 'vitest';
import { PRESETS, SCENES, SHAPES, presetTerms, sceneGroup, storedPair, lengthOf, directionOf, smear, type Term } from './index';
import { setSpreadNow } from './rings';
import { smallCircle, walkTurn, countOf } from './measure';

const teaser = (id: string): Term[] => {
  const p = PRESETS.find((q) => q.id === id);
  if (!p || !p.teaser) throw new Error(`no teaser ${id}`);
  return presetTerms(p);
};
const line = (id: string): string => PRESETS.find((q) => q.id === id)!.says!;
const D = Math.PI / 180;
/** Every whole degree, 0 … 359. */
const DEG = Array.from({ length: 360 }, (_, i) => i);
/** Every 5°, 0 … 355. */
const DEG5 = Array.from({ length: 72 }, (_, i) => 5 * i);

describe('brain teasers: their place in the menu', () => {
  it('nine of them, all scenes, all in the group "Brain teasers", which comes last', () => {
    const qs = SCENES.filter((p) => p.teaser);
    expect(qs.length).toBe(9);
    for (const p of qs) expect(sceneGroup(p), p.id).toBe('Brain teasers');
    // no other scene is listed there
    for (const p of SCENES) if (!p.teaser) expect(sceneGroup(p), p.id).not.toBe('Brain teasers');
  });

  it('a line states a fact: no question, no "press", no answer words', () => {
    for (const p of SCENES.filter((q) => q.teaser)) {
      const s = p.says!;
      expect(s.includes('?'), s).toBe(false);
      expect(/\b(press|click|try|look|see|why|because)\b/i.test(s), s).toBe(false);
    }
  });
});

describe('brain teasers: each line is true', () => {
  afterEach(() => setSpreadNow('stripes', SHAPES.donut.start));

  it('Ghost donut, "Two numbers in; x is 0 everywhere": 3 and −3 at ½ starting at 90° store (0, cos 3A)', () => {
    expect(line('q-white')).toBe('Two numbers in; x is 0 everywhere');
    const ts = teaser('q-white');
    expect(ts.map((t) => t.n)).toEqual([3, -3]);
    for (const A of DEG) for (const B of DEG5) {
      const q = storedPair(SHAPES.donut, ts, A, B);
      expect(Math.abs(q.x), `A ${A}, B ${B}`).toBeLessThan(1e-12);
      expect(q.y).toBeCloseTo(Math.cos(3 * A * D), 12);
    }
  });

  it('The missing 1, "4, 5, 6: one swell round the hole": length ½ × |1 + 2 cos A|, above 1 only within 60° of 0°, and nothing shorter than 360° repeats it', () => {
    expect(line('q-456')).toBe('4, 5, 6: one swell round the hole');
    const ts = teaser('q-456');
    const L = (A: number, B = 0) => lengthOf(storedPair(SHAPES.donut, ts, A, B));
    for (const A of DEG) for (const B of DEG5) {
      expect(L(A, B)).toBeCloseTo(0.5 * Math.abs(1 + 2 * Math.cos(A * D)), 12);
      // relief Length raises a place above the true shape only where the length passes 1: one swell
      const inSwell = A < 60 || A > 300;
      expect(L(A, B) > 1 + 1e-12, `A ${A}`).toBe(inSwell);
    }
    // no shift short of 360° gives the same picture (the shortest pattern, 4, repeats every 90°)
    for (let p = 1; p < 360; p++) expect(DEG.some((A) => Math.abs(L(A + p) - L(A)) > 1e-6), `shift ${p}`).toBe(true);
    // without the 5 (4 and 6) it repeats every 180°: the gaps between the numbers set the swell
    const no5 = ts.filter((t) => t.n !== 5);
    for (const A of DEG) expect(lengthOf(storedPair(SHAPES.donut, no5, A + 180, 0))).toBeCloseTo(lengthOf(storedPair(SHAPES.donut, no5, A, 0)), 12);
  });

  it('Three make nothing, "Three rows of ½; two circles store (0, 0)": 0, 1 and 2 at ½ store (0, 0) on the circles A = 120° and 240°, and nowhere else', () => {
    expect(line('q-three')).toBe('Three rows of ½; two circles store (0, 0)');
    const ts = teaser('q-three');
    expect(ts.map((t) => [t.n, t.amount.x, t.amount.y])).toEqual([[0, 0.5, 0], [1, 0.5, 0], [2, 0.5, 0]]);
    for (const B of DEG) {
      expect(lengthOf(storedPair(SHAPES.donut, ts, 120, B))).toBeLessThan(1e-12);
      expect(lengthOf(storedPair(SHAPES.donut, ts, 240, B))).toBeLessThan(1e-12);
    }
    for (const A of DEG) {
      if (A === 120 || A === 240) continue;
      expect(lengthOf(storedPair(SHAPES.donut, ts, A, 0)), `A ${A}`).toBeGreaterThan(0.008);
    }
  });

  it('Smear-proof, "Primes 5 to 19: Smear leaves Length alone": each squared leaves 1 on division by 24, so Smear turns every row by 15°', () => {
    expect(line('q-primes')).toBe('Primes 5 to 19: Smear leaves Length alone');
    const ts = teaser('q-primes');
    expect(ts.map((t) => t.n)).toEqual([5, 7, 11, 13, 17, 19]);
    for (const t of ts) expect((t.n * t.n) % 24, `${t.n}`).toBe(1);
    const after = smear(ts);
    expect(after.length).toBe(ts.length);
    // every row now starts at 15° (n² × 15° = 15° + a whole number of 360°)
    for (const t of after) expect(directionOf(t.amount)!).toBeCloseTo(15, 9);
    for (const A of DEG) for (const B of DEG5) {
      expect(lengthOf(storedPair(SHAPES.donut, after, A, B))).toBeCloseTo(lengthOf(storedPair(SHAPES.donut, ts, A, B)), 12);
    }
    // (and it is not true of every list: 1 to 6 changes)
    const oneToSix: Term[] = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `s${n}`, n, m: 0, amount: { x: 0.25, y: 0 } }));
    expect(DEG.some((A) => Math.abs(lengthOf(storedPair(SHAPES.donut, smear(oneToSix), A, 0)) - lengthOf(storedPair(SHAPES.donut, oneToSix, A, 0))) > 0.01)).toBe(true);
  });

  it('Double pit, "One pit; the colours go round it twice": ¼ + z + z² = (½ + z)², one pit at (180°, 0.5), and round it the direction goes 720°', () => {
    expect(line('q-twice')).toBe('One pit; the colours go round it twice');
    const ts = teaser('q-twice');
    const disc = SHAPES.disc;
    expect(lengthOf(storedPair(disc, ts, 180, 0.5))).toBeLessThan(1e-12);
    // nowhere else: every other place of a fine grid keeps away from (0, 0)
    for (let i = 0; i < 360; i += 2) for (let j = 0; j <= 50; j++) {
      const r = j / 50;
      const dx = r * Math.cos(i * D) + 0.5, dy = r * Math.sin(i * D);
      if (Math.hypot(dx, dy) < 0.03) continue;
      expect(lengthOf(storedPair(disc, ts, i, r))).toBeGreaterThan(0.0008);
    }
    // a small circle round it: the direction goes round twice; Measure's count reads 2 for the loop
    // round the white dot at its opening size (0.3) as at a smaller one
    for (const size of [0.05, 0.3]) {
      const walk = walkTurn(disc, ts, smallCircle(disc, { u: 180, v: 0.5 }, size));
      expect(walk.throughPit).toBe(false);
      expect(Math.abs(walk.total), `size ${size}`).toBeCloseTo(720, 6);
      expect(Math.abs(countOf(walk.total))).toBe(2);
    }
  });

  it('Colour seam, "Two whole numbers; the colours jump at 180°": ½ + ½ × pattern 1 has direction A ÷ 2, from 89.5° at 179° to 270.5° at 181°; a step of 1° moves it 0.5° anywhere else', () => {
    expect(line('q-seam')).toBe('Two whole numbers; the colours jump at 180°');
    const ts = teaser('q-seam');
    const dir = (A: number) => directionOf(storedPair(SHAPES.donut, ts, A, 0))!;
    expect(dir(179)).toBeCloseTo(89.5, 9);
    expect(dir(181)).toBeCloseTo(270.5, 9);
    expect(lengthOf(storedPair(SHAPES.donut, ts, 180, 0))).toBeLessThan(1e-12);
    for (let A = 0; A < 360; A++) {
      if (A === 179 || A === 180) continue;
      let d = Math.abs(dir(A + 1) - dir(A));
      if (d > 180) d = 360 - d;
      expect(d, `A ${A}`).toBeCloseTo(0.5, 9);
    }
  });

  it('Two bullseyes, "One white dot; rings round two places": 8 in Rings on the sphere; the pair depends only on the angle from the place opposite the dot as well', () => {
    expect(line('q-centres')).toBe('One white dot; rings round two places');
    const p = PRESETS.find((q) => q.id === 'q-centres')!;
    const ts = presetTerms(p);
    const dot = p.scene!.probe!;
    expect(p.scene!.spread).toBe('rings');
    setSpreadNow('rings', dot);
    const sphere = SHAPES.sphere;
    const unit = (A: number, T: number) => [Math.sin(T * D) * Math.cos(A * D), Math.sin(T * D) * Math.sin(A * D), Math.cos(T * D)];
    const opp = unit(dot.u + 180, 180 - dot.v);
    // at the place opposite the dot the distance is 180°: 8 × 180° = 1440°, the pair (1, 0) as at the dot
    const atOpp = storedPair(sphere, ts, dot.u + 180, 180 - dot.v);
    expect(atOpp.x).toBeCloseTo(1, 9);
    expect(atOpp.y).toBeCloseTo(0, 9);
    // every place: the pair is cis(8 × (180° − its angle from the opposite place)), so the rings are
    // circles round that place too
    for (let A = 0; A < 360; A += 7) for (let T = 3; T < 180; T += 7) {
      const u = unit(A, T);
      const beta = Math.acos(Math.max(-1, Math.min(1, u[0]! * opp[0]! + u[1]! * opp[1]! + u[2]! * opp[2]!))) / D;
      const q = storedPair(sphere, ts, A, T);
      expect(q.x, `A ${A}, T ${T}`).toBeCloseTo(Math.cos(8 * (180 - beta) * D), 6);
      expect(q.y, `A ${A}, T ${T}`).toBeCloseTo(Math.sin(8 * (180 - beta) * D), 6);
    }
  });

  /* SPEC 61.1, second stage: teasers in the spreads of section 60. On the flat sheet the offsets from the
     dot are a = 360° × Δacross and b = 360° × Δup; worked out here by hand, not with the page's code. */
  const sheetAB = (u: number, v: number, dot: { u: number; v: number }) => ({ a: 360 * (u - dot.u), b: 360 * (v - dot.v) });

  it('One arm, "5 and 6 in Swirl; one arm": the length is |cos(g ÷ 2)|, g = d + dir, and it is (0, 0) only where g is 180° more a whole number of 360°: one curve, met once on each way out from the dot', () => {
    expect(line('q-arm')).toBe('5 and 6 in Swirl; one arm');
    const p = PRESETS.find((q) => q.id === 'q-arm')!;
    const ts = presetTerms(p);
    expect(p.scene!.spread).toBe('swirl');
    expect(ts.map((t) => [t.n, t.amount.x])).toEqual([[5, 0.5], [6, 0.5]]);
    const dot = p.scene!.probe!;
    setSpreadNow('swirl', dot);
    const sheet = SHAPES.sheet;
    for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) {
      const u = i / 60, v = j / 60;
      const { a, b } = sheetAB(u, v, dot);
      const d = Math.hypot(a, b);
      if (d < 1e-9) continue;
      const dir = ((Math.atan2(b, a) / D) + 360) % 360;
      expect(lengthOf(storedPair(sheet, ts, u, v)), `${u}, ${v}`).toBeCloseTo(Math.abs(Math.cos(((d + dir) / 2) * D)), 9);
    }
    // each way out from the dot (every 15°), walked on the page to the sheet's edge: the length reaches
    // (0, 0) at most once (at d = 180° − dir, or 540° − dir); for dir from 15° to 90° that place is on
    // the sheet, and it is met exactly once: one arm, where 5 alone in paint x would show ten lines
    const L = (dir: number, d: number) =>
      lengthOf(storedPair(sheet, ts, dot.u + (d * Math.cos(dir * D)) / 360, dot.v + (d * Math.sin(dir * D)) / 360));
    for (let k = 0; k < 24; k++) {
      const dir = 15 * k;
      const edge = 180 / Math.max(Math.abs(Math.cos(dir * D)), Math.abs(Math.sin(dir * D)));
      let zeros = 0;
      for (let d = 1; d < edge - 1; d += 0.5) if (L(dir, d) < L(dir, d - 0.5) && L(dir, d) <= L(dir, d + 0.5) && L(dir, d) < 0.01) zeros++;
      expect(zeros, `dir ${dir}`).toBeLessThanOrEqual(1);
      if (dir >= 15 && dir <= 90) expect(zeros, `dir ${dir}`).toBe(1);
    }
    // and the place under the dot stores the amounts added up
    const q = storedPair(sheet, ts, dot.u, dot.v);
    expect(q.x).toBeCloseTo(1, 12);
    expect(q.y).toBeCloseTo(0, 12);
  });

  it('Two still lines, "Three in Cross; two lines store (1.5, 0)": g = a × b ÷ 180° is 0 on the two lines through the dot, so every place on them stores ½ + ½ + ½; off them it does not', () => {
    expect(line('q-lines')).toBe('Three in Cross; two lines store (1.5, 0)');
    const p = PRESETS.find((q) => q.id === 'q-lines')!;
    const ts = presetTerms(p);
    expect(p.scene!.spread).toBe('cross');
    expect(ts.map((t) => [t.n, t.amount.x])).toEqual([[3, 0.5], [5, 0.5], [7, 0.5]]);
    const sheet = SHAPES.sheet;
    // with the scene's dot, and with the dot moved: the lines go with it
    for (const dot of [p.scene!.probe!, { u: 0.3, v: 0.7 }]) {
      setSpreadNow('cross', dot);
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        for (const [u, v] of [[dot.u, t], [t, dot.v]] as const) {
          const q = storedPair(sheet, ts, u, v);
          expect(q.x, `${u}, ${v}`).toBeCloseTo(1.5, 12);
          expect(q.y, `${u}, ${v}`).toBeCloseTo(0, 12);
        }
      }
      // off the lines (both offsets at least 0.05 of the sheet) no place stores (1.5, 0)
      for (let i = 0; i <= 50; i++) for (let j = 0; j <= 50; j++) {
        const u = i / 50, v = j / 50;
        if (Math.abs(u - dot.u) < 0.05 || Math.abs(v - dot.v) < 0.05) continue;
        const q = storedPair(sheet, ts, u, v);
        expect(Math.hypot(q.x - 1.5, q.y), `${u}, ${v}`).toBeGreaterThan(1e-3);
      }
    }
    // g by hand at one place: a = 360° × 0.25 = 90°, b = 360° × 0.25 = 90°, g = 90 × 90 ÷ 180 = 45°
    setSpreadNow('cross', p.scene!.probe!);
    const q = storedPair(sheet, ts, 0.75, 0.75);
    expect(q.x).toBeCloseTo(0.5 * (Math.cos(135 * D) + Math.cos(225 * D) + Math.cos(315 * D)), 12);
  });
});
