import { afterEach, describe, expect, it } from 'vitest';
import {
  SHAPES, SHAPE_IDS, storedPair, termPair, cis, mul, wrapPosition, joinFailures, ringScale,
  ringDistance, ringField, ringK, ringTop, setSpreadNow, atCentre, SCENES, type Pair, type Term,
} from './index';
import { termAt, patternFromFormula, plain, printPattern } from './formula';
import { lineValues, lineSamples } from './lines';
import { sumRings, makeRingScratch, meshSize } from '../shape3d/grid';
import { useStore } from '../store';

/* Rings (SPEC.md section 58). */

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

const near = (a: Pair, b: Pair, tol = 1e-9) => Math.hypot(a.x - b.x, a.y - b.y) < tol;
/** Places spread over a shape (both coordinates inside their range, ends included). */
function places(id: (typeof SHAPE_IDS)[number], k = 7): { u: number; v: number }[] {
  const s = SHAPES[id], out: { u: number; v: number }[] = [];
  for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
    out.push({ u: s.u.min + ((s.u.max - s.u.min) * i) / k, v: s.v.min + ((s.v.max - s.v.min) * j) / k });
  }
  return out;
}
const DOTS = [{ f: 0.18, g: 0.3 }, { f: 0.7, g: 0.62 }, { f: 0.97, g: 0.05 }];
const dotOn = (id: (typeof SHAPE_IDS)[number], d: { f: number; g: number }) => {
  const s = SHAPES[id];
  return { u: s.u.min + (s.u.max - s.u.min) * d.f, v: s.v.min + (s.v.max - s.v.min) * d.g };
};

describe('the shapes’ own facts for the distance (58.2)', () => {
  it('are worked out from point()', () => {
    expect(ringScale(SHAPES.donut)).toBeCloseTo(0.42, 9);
    expect(ringScale(SHAPES.horn)).toBeCloseTo(1, 9);
    expect(ringScale(SHAPES.tube)).toBeCloseTo(2.4 / ((0.55 * Math.PI) / 180), 6);
    expect(ringScale(SHAPES.tube)).toBeCloseTo(250, 0);
    expect(ringScale(SHAPES.mobius)).toBeCloseTo(51.57, 1);
  });
});

describe('the distance d (58.2)', () => {
  for (const id of SHAPE_IDS) {
    const s = SHAPES[id];
    it(`${id}: 0 at the dot, the same both ways, never past the top`, () => {
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        expect(ringDistance(s, c.u, c.v, c)).toBeCloseTo(0, 9);
        for (const p of places(id)) {
          const d = ringDistance(s, p.u, p.v, c);
          expect(d).toBeGreaterThanOrEqual(0);
          expect(d).toBeLessThanOrEqual(ringTop(s) + 1e-9);
          expect(ringDistance(s, c.u, c.v, p)).toBeCloseTo(d, 7);
        }
      }
    });
    it(`${id}: a place named two ways has one d`, () => {
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id)) {
          if (!s.u.wraps) continue;
          // once round the first coordinate: (A + 360°, …) is the place wrapPosition names
          const past = { u: p.u + 360, v: p.v };
          const back = wrapPosition(s, past);
          const d1 = ringDistance(s, back.u, back.v, c);
          expect(ringDistance(s, past.u, past.v, c)).toBeCloseTo(d1, 7);
          // on the strip (A + 360°, s) is the place (A, 1 − s); elsewhere (A + 360°, …) is (A, …)
          expect(ringDistance(s, p.u, s.family === 'strip' ? 1 - p.v : p.v, c)).toBeCloseTo(d1, 7);
        }
      }
    });
    it(`${id}: close places have close d everywhere, across every join`, () => {
      const e = s.u.unit === '°' ? 0.01 : 0.00003;
      const ev = s.v.unit === '°' ? 0.01 : 0.00003;
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id, 12)) {
          const q = wrapPosition(s, { u: p.u + e, v: Math.min(s.v.max, p.v + ev) });
          // a step that small moves d by at most a little (360° × a step of 0.00003 on the sheet ≈ 0.01°;
          // the tube's 250° × 0.00003; the disc round its rim 2π × 0.01°)
          expect(Math.abs(ringDistance(s, q.u, q.v, c) - ringDistance(s, p.u, p.v, c))).toBeLessThan(0.1);
        }
      }
    });
  }
  it('the mesh’s d at every corner is the same number', () => {
    for (const id of SHAPE_IDS) {
      const s = SHAPES[id];
      const us = [0, 0.25, 0.5, 0.75, 1].map((f) => s.u.min + f * (s.u.max - s.u.min));
      const vs = [0, 0.4, 1].map((f) => s.v.min + f * (s.v.max - s.v.min));
      const out = new Float64Array(us.length * vs.length);
      const c = dotOn(id, DOTS[1]!);
      ringField(s, us, vs, c, out);
      vs.forEach((v, j) => us.forEach((u, i) => expect(out[j * us.length + i]).toBeCloseTo(ringDistance(s, u, v, c), 7)));
    }
  });
});

describe('one way in for every reader of the pattern (58.3)', () => {
  const terms: Term[] = [
    { id: 'a', n: 1, m: 2, amount: { x: 2, y: 0 } },
    { id: 'b', n: 3, m: 0, amount: { x: 0.5, y: 1 } },
    { id: 'c', n: 2.5, m: 0, amount: { x: -1, y: 0 } },
  ];
  const ring = (id: (typeof SHAPE_IDS)[number], u: number, v: number, c: { u: number; v: number }) => {
    const d = ringDistance(SHAPES[id], u, v, c);
    return terms.reduce<Pair>((s, t) => { const p = mul(t.amount, cis(t.n * d)); return { x: s.x + p.x, y: s.y + p.y }; }, { x: 0, y: 0 });
  };
  for (const id of SHAPE_IDS) {
    it(`${id}: a place at distance d reads amount × cis(n × d) through every path`, () => {
      const s = SHAPES[id];
      const c = dotOn(id, DOTS[0]!);
      setSpreadNow('rings', c);
      for (const p of places(id, 5)) {
        const want = ring(id, p.u, p.v, c);
        expect(near(storedPair(s, terms, p.u, p.v), want)).toBe(true);
        let sum: Pair = { x: 0, y: 0 };
        for (const t of terms) {
          const d = ringDistance(s, p.u, p.v, c);
          const one = termPair(s, t, p.u, p.v);
          expect(near(one, mul(t.amount, cis(t.n * d)))).toBe(true);
          expect(near(mul(t.amount, s.pattern(t.n, t.m, p.u, p.v)), one)).toBe(true);
          expect(near(termAt(s, t, p.u, p.v).pair, one, 1e-9)).toBe(true);
          expect(near(patternFromFormula(id, t.n, t.m, p.u, p.v), cis(t.n * d))).toBe(true);
          sum = { x: sum.x + one.x, y: sum.y + one.y };
        }
        expect(near(sum, want)).toBe(true);
      }
      // along a line through the dot, both ways: the line's fast sums and its shared samples
      for (const axis of ['u', 'v'] as const) {
        const fixed = axis === 'u' ? c.v : c.u;
        const co = axis === 'u' ? s.u : s.v;
        const L = lineValues(s, terms, axis, fixed, co.min, (co.max - co.min) / 10, 11);
        for (let j = 0; j < 11; j++) {
          const u = axis === 'u' ? L.t[j]! : fixed, v = axis === 'u' ? fixed : L.t[j]!;
          expect(near({ x: L.x[j]!, y: L.y[j]! }, ring(id, u, v, c), 1e-9)).toBe(true);
        }
        const S = lineSamples(s, terms, axis, fixed, 11);
        expect(near({ x: S.x[5]!, y: S.y[5]! }, ring(id, axis === 'u' ? S.t[5]! : fixed, axis === 'u' ? fixed : S.t[5]!, c), 1e-9)).toBe(true);
      }
      // the formula is written with d
      expect(plain(printPattern(s, 'cos'))).toBe('cos(n·d)');
      // every number joins up
      expect(joinFailures(s, terms)).toEqual({ u: false, v: false });
    });
  }
  it('the samples of a line follow the dot (a new centre is a new line)', () => {
    const s = SHAPES.donut;
    setSpreadNow('rings', { u: 10, v: 20 });
    const a = lineSamples(s, terms, 'u', 20, 9);
    setSpreadNow('rings', { u: 40, v: 20 });
    const b = lineSamples(s, terms, 'u', 20, 9);
    expect(b).not.toBe(a);
    expect(b.x[0]).not.toBeCloseTo(a.x[0]!, 6);
  });
  it('atCentre works a pair out with the rings round another place', () => {
    setSpreadNow('rings', { u: 10, v: 20 });
    const at = atCentre({ u: 100, v: 50 }, () => storedPair(SHAPES.donut, terms, 100, 50));
    expect(near(at, { x: 2 + 0.5 - 1, y: 1 })).toBe(true);
    expect(near(storedPair(SHAPES.donut, terms, 100, 50), ring('donut', 100, 50, { u: 10, v: 20 }))).toBe(true);
  });
  it('on Stripes nothing changed', () => {
    setSpreadNow('stripes', { u: 0, v: 0 });
    expect(near(SHAPES.donut.pattern(3, 1, 64, 108), cis(3 * 64 + 108))).toBe(true);
    expect(plain(printPattern(SHAPES.donut, 'cos'))).toBe('cos(n·A)');
  });
});

describe('the profile table of the 3D mesh (58.3)', () => {
  const lists: Term[][] = [
    [{ id: 'a', n: 2, m: 0, amount: { x: 2, y: 0 } }, { id: 'b', n: 1, m: 0, amount: { x: 0, y: 1 } }],
    Array.from({ length: 12 }, (_, i) => ({ id: String(i), n: i + 1, m: 0, amount: { x: 1, y: 0 } })),
    [{ id: 'f', n: 37, m: 0, amount: { x: 1.5, y: -0.5 } }, { id: 'g', n: -5.5, m: 0, amount: { x: 1, y: 0 } }],
  ];
  for (const id of SHAPE_IDS) {
    it(`${id}: the table and the plain sum differ by less than 1e-4`, () => {
      const s = SHAPES[id];
      const c = dotOn(id, DOTS[2]!);
      setSpreadNow('rings', c);
      const us = Array.from({ length: 25 }, (_, i) => s.u.min + ((s.u.max - s.u.min) * i) / 24);
      const vs = Array.from({ length: 13 }, (_, j) => s.v.min + ((s.v.max - s.v.min) * j) / 12);
      const sx = new Float32Array(us.length * vs.length), sy = new Float32Array(us.length * vs.length);
      const scratch = makeRingScratch();
      for (const terms of lists) {
        sumRings(id, terms, us, vs, c, sx, sy, scratch);
        let worst = 0;
        vs.forEach((v, j) => us.forEach((u, i) => {
          const p = storedPair(s, terms, u, v), k = j * us.length + i;
          worst = Math.max(worst, Math.hypot(sx[k]! - p.x, sy[k]! - p.y));
        }));
        expect(worst).toBeLessThan(1e-4);
      }
    });
  }
  it('the mesh on Rings has steps for the fastest number both ways', () => {
    const t = [{ n: 12, m: 0 }];
    for (const id of SHAPE_IDS) {
      const m = meshSize(id, t, 'rings');
      if (!m.shortU) expect(m.NU).toBeGreaterThanOrEqual(8 * m.cyclesU - 1e-9);
      if (!m.shortV) expect(m.NV).toBeGreaterThanOrEqual(8 * m.cyclesV - 1e-9);
    }
    // the donut's second coordinate: k × 360° of d, so 0.42 × 12 rings round the tube
    expect(meshSize('donut', t, 'rings').cyclesV).toBeCloseTo(ringK(SHAPES.donut) * 12, 9);
    // Stripes is as it was
    expect(meshSize('donut', t)).toEqual(meshSize('donut', t, 'stripes'));
  });
});

describe('the switch in the store (58.1, 58.6)', () => {
  const st = () => useStore.getState();
  afterEach(() => st().startOver());
  it('opens on Stripes; Start over and a scene set Stripes', () => {
    st().startOver();
    expect(st().spread).toBe('stripes');
    st().setSpread('rings');
    expect(st().spread).toBe('rings');
    st().startOver();
    expect(st().spread).toBe('stripes');
    st().setSpread('rings');
    const scene = SCENES.find((p) => p.scene && !p.scene.spread)!;
    st().loadPreset(scene.id);
    expect(st().spread).toBe('stripes');
  });
  it('Rings is centred on the pin, which the white dot does not move; setPin moves the rings', () => {
    st().startOver();
    st().setSpread('rings');
    const p = st().pin;
    const s = SHAPES[st().shapeId];
    // at the pin every row is its own amount
    const sum = st().terms.reduce<Pair>((a, t) => ({ x: a.x + t.amount.x, y: a.y + t.amount.y }), { x: 0, y: 0 });
    expect(near(storedPair(s, st().terms, p.u, p.v), sum)).toBe(true);
    st().setProbe({ u: 200, v: 30 });
    expect(near(storedPair(s, st().terms, p.u, p.v), sum)).toBe(true);
    expect(near(storedPair(s, st().terms, 200, 30), sum)).toBe(false);
    st().setPin({ u: 200, v: 30 });
    expect(near(storedPair(s, st().terms, 200, 30), sum)).toBe(true);
  });
  it('Multiplicity is not offered on Rings: it becomes Direction', () => {
    st().startOver();
    st().setPaint('multiplicity');
    st().setSpread('rings');
    expect(st().paint).toBe('direction');
    st().setPaint('multiplicity');
    expect(st().paint).toBe('direction');
  });
});
