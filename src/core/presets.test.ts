/* Scenes (SPEC.md section 39): every scene is true on its shape, small enough to take apart, and named
   in plain words. */

import { describe, expect, it, beforeEach } from 'vitest';
import {
  PRESETS, SCENES, SCENE_GROUPS, sceneGroup, presetTerms, presetAvailable, SHAPES, SHAPE_IDS, numberJoins, storedPair,
  presetSays, runList, RUN_DEG_PER_S, scramble, lengthOf, type Term,
} from './index';
import { RING_SCENES } from './presets-rings';
import { SPREAD_SCENES } from './presets-spreads';
import { TEASERS } from './presets-teasers';
import { GUIDES } from '../learn/guides';
import { meshSize, GRID } from '../shape3d/grid';
import { setSpreadNow } from './rings';
import { reliefValue, reliefPush, RELIEF_LIMIT, RELIEF_HOLD } from '../shape3d/relief';
import { useStore, AMOUNT_MAX } from '../store';

/** Words in a menu line, a pair such as "(3, 2)" or "(3, ±2)" counting as one. */
const words = (s: string) => s.replace(/\([^)]*\)/g, 'P').split(/\s+/).filter(Boolean).length;
const BANNED = /\b(hit|hits|trip|trips|lap|laps|turns)\b/i;

describe('scenes', () => {
  it('ids are unique across every preset, and names too', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = PRESETS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('there are 24 to 122, in every group, with at most six terms (a few named ones have more)', () => {
    expect(SCENES.length).toBeGreaterThanOrEqual(24);
    // SPEC 61.3: the cap is what was kept (89, then 10 fun scenes and 10 brain teasers, then 11 scenes
    // in the spreads of section 60 and 2 teasers more)
    expect(SCENES.length).toBeLessThanOrEqual(122);
    for (const g of SCENE_GROUPS) expect(SCENES.some((p) => sceneGroup(p) === g), g).toBe(true);
    // the three spikes have twelve
    // (Riemann's harmonics and its Rings twin: the 29 zeros of zeta under 99, presets-zeros.test.ts)
    const MANY: Record<string, number> = { 'd-spike': 12, 'd-smeared': 12, 'd-copies': 12, 's-zeros': 29, 'r-zeros': 29 };
    for (const p of SCENES) {
      expect(p.terms.length, p.id).toBeGreaterThanOrEqual(1);
      expect(p.terms.length, p.id).toBeLessThanOrEqual(MANY[p.id] ?? 6);
    }
  });

  /* round 11 (SPEC section 56): wilder scenes */
  it('every amount and number is one the list’s rows can show (amount 0.01 to 3, numbers to 2 decimals)', () => {
    for (const p of PRESETS) for (const t of presetTerms(p)) {
      const len = Math.hypot(t.amount.x, t.amount.y);
      expect(len, `${p.id} (${t.n}, ${t.m})`).toBeLessThanOrEqual(AMOUNT_MAX + 1e-9);
      expect(len, `${p.id} (${t.n}, ${t.m})`).toBeGreaterThanOrEqual(0.01);
      for (const v of [t.n, t.m]) expect(Math.abs(v * 100 - Math.round(v * 100)), `${p.id}: ${v}`).toBeLessThan(1e-6);
    }
  });

  /* 2026-12-01: single whole numbers only. The presets that gave a row a second number went to
     mothball/src/core/presets-second-number.ts; this keeps them out of the menu and the guides. */
  it('no preset row has a second number other than 0, and no guide step sets one', () => {
    for (const p of [...PRESETS, ...RING_SCENES, ...SPREAD_SCENES, ...TEASERS]) {
      for (const t of p.terms) expect(t.m, `${p.id}: (${t.n}, ${t.m})`).toBe(0);
      for (const t of presetTerms(p)) expect(t.m, p.id).toBe(0);
    }
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        const at = `${g.id} step ${i + 1}`;
        for (const t of s.scene?.terms ?? []) expect(t.m, `${at}: (${t.n}, ${t.m})`).toBe(0);
        // no step presses or lights the second number's − and +, Tilt or Prism
        for (const id of [...s.light, s.press ?? '', ...(s.ops ?? []).map((o) => `op:${o}`)]) {
          expect(/^(m[+-]:|op:(tilt|prism))/.test(id), `${at}: ${id}`).toBe(false);
        }
      });
    }
  });

  /* round 7 (SPEC section 47): each new scene is what the list's own operations make */
  const amounts = (ts: Term[]) => ts.map((t) => [t.n, t.m, Math.round(t.amount.x * 1000) / 1000, Math.round(t.amount.y * 1000) / 1000]);
  const scene = (id: string) => presetTerms(SCENES.find((p) => p.id === id)!);
  const plainList = (xs: [number, number, number][]): Term[] => xs.map(([n, m, a], i) => ({ id: `x${i}`, n, m, amount: { x: a, y: 0 } }));

  it('Spike, four copies is the Spike after 3 s of Run on Smear; it shows four copies', () => {
    expect(amounts(scene('d-copies'))).toEqual(amounts(runList(scene('d-spike'), 'smear', 3 * RUN_DEG_PER_S.smear)));
    const ts = scene('d-copies');
    const L = (A: number) => lengthOf(storedPair(SHAPES.donut, ts, A, 0));
    let tall = 0;
    for (let i = 0; i < 3600; i++) { const A = i / 10; if (L(A) > 1 && L(A) > L(A - 0.1) && L(A) >= L(A + 0.1)) tall++; }
    expect(tall).toBe(4);
  });

  it('Six, scrambled is Scramble', () => {
    expect(amounts(scene('c-scrambled'))).toEqual(amounts(scramble(scene('c-instep'))));
    expect(amounts(scene('c-instep'))).toEqual(amounts(plainList([1, 2, 3, 4, 5, 6].map((n) => [n, 0, 0.5]))));
  });

  it('every list preset’s line is one line of at most eight words', () => {
    for (const p of PRESETS) {
      if (p.scene) continue;
      const line = presetSays(p, SHAPES.donut);
      if (!line) continue;
      expect(words(line), line).toBeLessThanOrEqual(8);
      expect(line.includes('.'), line).toBe(false);
    }
  });

  it('the smeared spike: the same twelve patterns and amount lengths as the spike, and no bulge', () => {
    const a = SCENES.find((p) => p.id === 'd-spike')!, b = SCENES.find((p) => p.id === 'd-smeared')!;
    expect(b.terms.map((t) => t.n)).toEqual(a.terms.map((t) => t.n));
    for (const t of presetTerms(b)) expect(Math.hypot(t.amount.x, t.amount.y)).toBeCloseTo(0.25, 2);
    const longest = (p: typeof a) => {
      const ts = presetTerms(p);
      let m = 0;
      for (let A = 0; A < 360; A += 0.5) { const q = storedPair(SHAPES.donut, ts, A, 0); m = Math.max(m, Math.hypot(q.x, q.y)); }
      return m;
    };
    // 12 and 4.8 at amount 1 each; a quarter of that here
    expect(longest(a)).toBeCloseTo(3, 3);
    expect(longest(b)).toBeGreaterThan(1.15);
    expect(longest(b)).toBeLessThan(1.25);
  });

  it('names are two or three plain words at most, menu lines at most eight, no private words', () => {
    for (const p of SCENES) {
      expect(p.name.split(/\s+/).length, p.name).toBeLessThanOrEqual(4);
      expect(p.says, p.id).toBeTruthy();
      expect(words(p.says!), p.says).toBeLessThanOrEqual(8);
    }
    for (const p of PRESETS) {
      expect(BANNED.test(p.name), p.name).toBe(false);
      expect(BANNED.test(p.says ?? ''), p.says).toBe(false);
    }
  });

  it('every number joins up on the scene’s shape', () => {
    for (const p of SCENES) {
      const sh = SHAPES[p.scene!.shape];
      for (const t of p.terms) expect(numberJoins(sh, t.n), `${p.id}: ${t.n}`).toBe(true);
    }
  });

  it('the mesh is fine enough for every scene (no "not to be trusted" line on the figure)', () => {
    for (const p of SCENES) {
      const sz = meshSize(p.scene!.shape, p.terms, p.scene!.spread ?? 'stripes');
      expect(sz.shortU || sz.shortV, p.id).toBe(false);
    }
  });

  it('no scene needs a mesh larger than the opening one (turning stays as smooth as at the start)', () => {
    // two scenes are let off, by name: Riemann's harmonics are numbers up to 98.83, which need the
    // finest mesh the sheet has (still fine enough: the test above)
    const FINER = new Set(['s-zeros', 'r-zeros']);
    for (const p of SCENES) {
      if (FINER.has(p.id)) continue;
      const sz = meshSize(p.scene!.shape, p.terms, p.scene!.spread ?? 'stripes');
      expect([sz.NU, sz.NV], p.id).toEqual(GRID[p.scene!.shape]);
    }
  });

  it('the relief does not sit against its limit over most of the surface', () => {
    for (const p of SCENES) {
      const sc = p.scene!;
      if (!sc.relief || sc.relief === 'none') continue;
      const sh = SHAPES[sc.shape];
      const terms = presetTerms(p);
      const N = 48;
      const pairs: { x: number; y: number }[] = [];
      // a ring scene's pairs are read with Rings on, round its white dot (SPEC 58)
      if (sc.spread) setSpreadNow(sc.spread, sc.probe ?? sh.start);
      for (let i = 0; i < N; i++) for (let j = 0; j <= N; j++) {
        const u = sh.u.min + ((sh.u.max - sh.u.min) * i) / N;
        const v = sh.v.min + ((sh.v.max - sh.v.min) * j) / N;
        pairs.push(storedPair(sh, terms, u, v));
      }
      setSpreadNow('stripes', sh.start);
      const maxLen = Math.max(1, ...pairs.map((q) => Math.hypot(q.x, q.y)));
      let held = 0, pinned = 0;
      for (const q of pairs) {
        const val = reliefValue(sc.shape, sc.relief, q.x, q.y, maxLen);
        if (Math.abs(val) >= RELIEF_HOLD - 1e-9) held++;
        if (Math.abs(reliefPush(sc.shape, sc.reliefSize ?? 1, val)) > 0.95 * RELIEF_LIMIT[sc.shape]) pinned++;
      }
      expect(held / pairs.length, `${p.id} held at ±1.5`).toBeLessThan(0.2);
      expect(pinned / pairs.length, `${p.id} against the limit`).toBeLessThan(0.2);
    }
  });

  it('is offered whatever shape is showing; the list presets still only where they fit', () => {
    for (const p of SCENES) for (const id of SHAPE_IDS) expect(presetAvailable(p, id)).toBe(true);
    expect(presetAvailable(PRESETS.find((q) => q.id === 'half')!, 'donut')).toBe(false);
  });

  it('a pair amount comes through as a pair', () => {
    const q = SCENES.find((p) => p.terms.some((t) => typeof t.amount !== 'number'))!;
    const t = presetTerms(q).find((x) => Math.abs(x.amount.y) > 1e-9);
    expect(t).toBeTruthy();
  });

});

describe('loadPreset with a scene', () => {
  const st = () => useStore.getState();
  beforeEach(() => st().startOver());

  it('sets the shape, the list and the picture in one update', () => {
    st().setContours(true);
    st().setPaintAll(true);
    let updates = 0;
    const off = useStore.subscribe(() => { updates++; });
    st().loadPreset('t-flutes');
    off();
    expect(updates).toBe(1);
    const s = st();
    expect(s.shapeId).toBe('tube');
    expect(s.terms.map((t) => [t.n, t.m])).toEqual([[12, 0]]);
    expect(s.paint).toBe('x');
    expect(s.relief).toBe('x');
    expect(s.reliefSize).toBe(2);
    expect(s.contours).toBe(false);
    expect(s.paintAll).toBe(false);
    expect(s.probe).toEqual(SHAPES.tube.start);
  });

  it('puts the white dot where the scene says', () => {
    st().loadPreset('s-roof');
    expect(st().probe).toEqual({ u: 0.08, v: 0.92 });
    expect(st().live).toEqual({ u: 0.08, v: 0.92 });
  });

  it('a list preset still keeps the shape', () => {
    st().setShape('sheet');
    st().loadPreset('saw');
    expect(st().shapeId).toBe('sheet');
  });
});
