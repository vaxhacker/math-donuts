import { afterEach, describe, expect, it } from 'vitest';
import {
  SHAPES, SHAPE_IDS, storedPair, termPair, cis, mul, wrapPosition, joinFailures, SCENES,
  ringDistance, ringK, setSpreadNow, atCentre, spreadOffsets, spreadAngle, spreadField, spreadRange, spreadWalk,
  spreadDefText, offsetText, joinedOffsets, SPREAD_WORDS, CROSS_DEG, SPHERE_TRUE_D, FAN_TRUE_D, dirOf, type Pair, type Term, type DotSpread,
} from './index';
import { termAt, patternFromFormula, plain, printPattern } from './formula';
import { cyclesAlong } from './analyse';
import { lineValues, lineSamples } from './lines';
import { sumRings, makeRingScratch, meshSize } from '../shape3d/grid';
import { useStore } from '../store';
import { SPREADS, spreadLabel, spreadSay, stripesShiftName } from './spreads';

/* More spreads (SPEC.md section 60): one angle g per place, from the offsets a and b; Cross. */

afterEach(() => setSpreadNow('stripes', { u: 0, v: 0 }));

type Id = (typeof SHAPE_IDS)[number];
const near = (a: Pair, b: Pair, tol = 1e-9) => Math.hypot(a.x - b.x, a.y - b.y) < tol;
function places(id: Id, k = 7): { u: number; v: number }[] {
  const s = SHAPES[id], out: { u: number; v: number }[] = [];
  for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
    out.push({ u: s.u.min + ((s.u.max - s.u.min) * i) / k, v: s.v.min + ((s.v.max - s.v.min) * j) / k });
  }
  return out;
}
const DOTS = [{ f: 0.18, g: 0.3 }, { f: 0.7, g: 0.62 }, { f: 0.97, g: 0.05 }, { f: 0.5, g: 0.5 }];
const dotOn = (id: Id, d: { f: number; g: number }) => {
  const s = SHAPES[id];
  return { u: s.u.min + (s.u.max - s.u.min) * d.f, v: s.v.min + (s.v.max - s.v.min) * d.g };
};
const DOT_SPREADS: DotSpread[] = SPREADS.map((s) => s.id).filter((s): s is DotSpread => s !== 'stripes');

describe('the offsets a and b (60.2)', () => {
  for (const id of SHAPE_IDS) {
    const s = SHAPES[id];
    it(`${id}: Rings worked from the offsets is ringDistance, to 1e-9, all over the shape`, () => {
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id, 12)) {
          const o = spreadOffsets(s, p.u, p.v, c);
          expect(Math.abs(Math.hypot(o.a, o.b) - ringDistance(s, p.u, p.v, c))).toBeLessThan(1e-9);
        }
      }
    });
    it(`${id}: every g is 0 at the dot for Rings and Cross, and one g for a place named two ways`, () => {
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const sp of DOT_SPREADS) expect(spreadAngle(sp, s, c.u, c.v, c)).toBeCloseTo(0, 9);
        if (!s.u.wraps) continue;
        for (const p of places(id)) {
          const past = { u: p.u + 360, v: p.v };
          const back = wrapPosition(s, past);
          for (const sp of DOT_SPREADS) {
            const g = spreadAngle(sp, s, back.u, back.v, c);
            expect(spreadAngle(sp, s, past.u, past.v, c)).toBeCloseTo(g, 7);
            expect(spreadAngle(sp, s, p.u, s.family === 'strip' ? 1 - p.v : p.v, c)).toBeCloseTo(g, 7);
          }
        }
      }
    });
    it(`${id}: the mesh's g at every corner is the same number, and inside the spread's range`, () => {
      const us = Array.from({ length: 13 }, (_, i) => s.u.min + ((s.u.max - s.u.min) * i) / 12);
      const vs = Array.from({ length: 9 }, (_, j) => s.v.min + ((s.v.max - s.v.min) * j) / 8);
      const out = new Float64Array(us.length * vs.length);
      for (const sp of DOT_SPREADS) {
        const all = spreadRange(sp, s);
        for (const dd of DOTS) {
          const c = dotOn(id, dd);
          const got = spreadField(sp, s, us, vs, c, out);
          vs.forEach((v, j) => us.forEach((u, i) => {
            const g = spreadAngle(sp, s, u, v, c);
            expect(out[j * us.length + i]).toBeCloseTo(g, 7);
            expect(g).toBeGreaterThanOrEqual(all.lo - 1e-9);
            expect(g).toBeLessThanOrEqual(all.hi + 1e-9);
          }));
          expect(got.lo).toBeGreaterThanOrEqual(all.lo - 1e-9);
          expect(got.hi).toBeLessThanOrEqual(all.hi + 1e-9);
        }
      }
    });
  }
  it('the offsets point the right ways: the sheet, the disc, the donut, the sphere', () => {
    let o = spreadOffsets(SHAPES.sheet, 0.6, 0.45, { u: 0.5, v: 0.5 });
    expect(o.a).toBeCloseTo(36, 9); expect(o.b).toBeCloseTo(-18, 9);
    // the disc from its centre: a = 360°·r·cos A, b = 360°·r·sin A
    o = spreadOffsets(SHAPES.disc, 30, 0.5, { u: 0, v: 0 });
    expect(o.a).toBeCloseTo(180 * Math.cos(Math.PI / 6), 9); expect(o.b).toBeCloseTo(90, 9);
    // the donut the short way, b with k
    o = spreadOffsets(SHAPES.donut, 350, 100, { u: 10, v: 90 });
    expect(o.a).toBeCloseTo(-20, 9); expect(o.b).toBeCloseTo(10 * ringK(SHAPES.donut), 9);
    // the sphere: from a dot on the equator, north is +b and east (A growing) is +a
    o = spreadOffsets(SHAPES.sphere, 0, 60, { u: 0, v: 90 });
    expect(o.a).toBeCloseTo(0, 9); expect(o.b).toBeCloseTo(30, 9);
    o = spreadOffsets(SHAPES.sphere, 30, 90, { u: 0, v: 90 });
    expect(o.a).toBeCloseTo(30, 9); expect(o.b).toBeCloseTo(0, 9);
    // at the north pole every A is one place: one pair of offsets
    const p1 = spreadOffsets(SHAPES.sphere, 10, 0, { u: 200, v: 70 }), p2 = spreadOffsets(SHAPES.sphere, 250, 0, { u: 200, v: 70 });
    expect(p1.a).toBeCloseTo(p2.a, 9); expect(p1.b).toBeCloseTo(p2.b, 9);
  });
  it('Cross is a × b ÷ 180° (the constant chosen from the stills)', () => {
    expect(CROSS_DEG).toBe(180);
    const o = spreadOffsets(SHAPES.sheet, 0.8, 0.9, { u: 0.5, v: 0.5 });
    expect(spreadAngle('cross', SHAPES.sheet, 0.8, 0.9, { u: 0.5, v: 0.5 })).toBeCloseTo((o.a * o.b) / CROSS_DEG, 9);
    // the two lines through the dot are g = 0
    expect(spreadAngle('cross', SHAPES.sheet, 0.5, 0.9, { u: 0.5, v: 0.5 })).toBeCloseTo(0, 9);
    expect(spreadAngle('cross', SHAPES.sheet, 0.1, 0.5, { u: 0.5, v: 0.5 })).toBeCloseTo(0, 9);
  });
  for (const id of ['sheet', 'disc', 'saddle', 'saddleinv', 'conoid', 'conoid3'] as Id[]) {
    it(`${id}: nothing wraps, so close places have close g in every spread (Fan and Swirl: but across dir = 0°)`, () => {
      const s = SHAPES[id];
      const e = s.u.unit === '°' ? 0.01 : 0.00003, ev = 0.00003;
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id, 12)) {
          const q = wrapPosition(s, { u: p.u + e, v: Math.min(s.v.max, p.v + ev) });
          const near = ringDistance(s, p.u, p.v, c) < 5;
          for (const sp of DOT_SPREADS) {
            const turns = sp === 'fan' || sp === 'swirl';
            // (dir is not smooth at the dot itself: every colour meets there, SPEC 60.3)
            if (turns && near) continue;
            let dg = Math.abs(spreadAngle(sp, s, q.u, q.v, c) - spreadAngle(sp, s, p.u, p.v, c));
            // across dir = 0° g goes from 360° back to 0°, which whole numbers do not see
            if (turns) dg = Math.min(dg, Math.abs(dg - 360));
            // (round the disc's rim Cross moves fastest: up to about 50° of g for each degree of A)
            expect(dg).toBeLessThan(1);
          }
        }
      }
    });
  }
  it('on the donut Cross jumps only on the far side from the dot (a seam), never next to it', () => {
    const s = SHAPES.donut, c = { u: 100, v: 40 };
    const g = (u: number, v: number) => spreadAngle('cross', s, u, v, c);
    // crossing A = 100° + 180°: a goes from +180° to −180° and g changes sign
    expect(Math.sign(g(279.9, 60))).toBe(-Math.sign(g(280.1, 60)));
    // near the dot it is smooth
    expect(Math.abs(g(100.01, 60) - g(100, 60))).toBeLessThan(0.01);
  });
});

describe('Cross: one way in for every reader of the pattern (60.1, 58.3)', () => {
  const terms: Term[] = [
    { id: 'a', n: 1, m: 2, amount: { x: 2, y: 0 } },
    { id: 'b', n: 3, m: 0, amount: { x: 0.5, y: 1 } },
    { id: 'c', n: 2.5, m: 0, amount: { x: -1, y: 0 } },
  ];
  const cross = (id: Id, u: number, v: number, c: { u: number; v: number }) => {
    const g = spreadAngle('cross', SHAPES[id], u, v, c);
    return terms.reduce<Pair>((s, t) => { const p = mul(t.amount, cis(t.n * g)); return { x: s.x + p.x, y: s.y + p.y }; }, { x: 0, y: 0 });
  };
  for (const id of SHAPE_IDS) {
    it(`${id}: a place with angle g reads amount × cis(n × g) through every path`, () => {
      const s = SHAPES[id];
      const c = dotOn(id, DOTS[0]!);
      setSpreadNow('cross', c);
      for (const p of places(id, 5)) {
        const g = spreadAngle('cross', s, p.u, p.v, c);
        expect(near(storedPair(s, terms, p.u, p.v), cross(id, p.u, p.v, c))).toBe(true);
        for (const t of terms) {
          const one = termPair(s, t, p.u, p.v);
          expect(near(one, mul(t.amount, cis(t.n * g)))).toBe(true);
          expect(near(mul(t.amount, s.pattern(t.n, t.m, p.u, p.v)), one)).toBe(true);
          expect(near(termAt(s, t, p.u, p.v).pair, one)).toBe(true);
          expect(termAt(s, t, p.u, p.v).angle).toBeCloseTo(t.n * g, 9);
          expect(near(patternFromFormula(id, t.n, t.m, p.u, p.v), cis(t.n * g))).toBe(true);
        }
      }
      for (const axis of ['u', 'v'] as const) {
        const fixed = axis === 'u' ? c.v : c.u;
        const co = axis === 'u' ? s.u : s.v;
        const L = lineValues(s, terms, axis, fixed, co.min, (co.max - co.min) / 10, 11);
        for (let j = 0; j < 11; j++) {
          const u = axis === 'u' ? L.t[j]! : fixed, v = axis === 'u' ? fixed : L.t[j]!;
          expect(near({ x: L.x[j]!, y: L.y[j]! }, cross(id, u, v, c))).toBe(true);
        }
        const S = lineSamples(s, terms, axis, fixed, 11);
        expect(near({ x: S.x[5]!, y: S.y[5]! }, cross(id, axis === 'u' ? S.t[5]! : fixed, axis === 'u' ? fixed : S.t[5]!, c))).toBe(true);
      }
      // the formula is written with a and b
      expect(plain(printPattern(s, 'cos'))).toBe('cos(n·a·b/180°)');
      expect(joinFailures(s, terms)).toEqual({ u: false, v: false });
    });
  }
  it('a line read in Rings is not reused in Cross (the spread is part of the line)', () => {
    const s = SHAPES.donut, c = { u: 10, v: 20 };
    setSpreadNow('rings', c);
    const a = lineSamples(s, terms, 'u', 50, 9);
    setSpreadNow('cross', c);
    const b = lineSamples(s, terms, 'u', 50, 9);
    expect(b).not.toBe(a);
    expect(near({ x: b.x[3]!, y: b.y[3]! }, cross('donut', b.t[3]!, 50, c))).toBe(true);
  });
  it('atCentre works a pair out with Cross round another place; at the dot every row is its amount', () => {
    setSpreadNow('cross', { u: 10, v: 20 });
    const at = atCentre({ u: 100, v: 50 }, () => storedPair(SHAPES.donut, terms, 100, 50));
    expect(near(at, { x: 2 + 0.5 - 1, y: 1 })).toBe(true);
  });
  it('the line of how many times round uses Cross’s own walk', () => {
    setSpreadNow('cross', SHAPES.sheet.start);
    expect(cyclesAlong(SHAPES.sheet, terms, 'u')).toBeCloseTo((3 * spreadWalk('cross', SHAPES.sheet).u) / 360, 9);
    setSpreadNow('rings', SHAPES.sheet.start);
    expect(cyclesAlong(SHAPES.sheet, terms, 'u')).toBeCloseTo(3, 9);
  });
  it('Rings is as it was: the formula with d', () => {
    setSpreadNow('rings', { u: 10, v: 20 });
    expect(plain(printPattern(SHAPES.donut, 'cos'))).toBe('cos(n·d)');
  });
});

describe('Cross on the 3D mesh (60.6)', () => {
  const lists: Term[][] = [
    [{ id: 'a', n: 2, m: 0, amount: { x: 2, y: 0 } }, { id: 'b', n: 1, m: 0, amount: { x: 0, y: 1 } }],
    Array.from({ length: 12 }, (_, i) => ({ id: String(i), n: i + 1, m: 0, amount: { x: 1, y: 0 } })),
    [{ id: 'f', n: 37, m: 0, amount: { x: 1.5, y: -0.5 } }, { id: 'g', n: -5.5, m: 0, amount: { x: 1, y: 0 } }],
  ];
  for (const id of SHAPE_IDS) {
    it(`${id}: the table and the plain sum differ by less than 1e-4, the dot moving between`, () => {
      const s = SHAPES[id];
      const us = Array.from({ length: 25 }, (_, i) => s.u.min + ((s.u.max - s.u.min) * i) / 24);
      const vs = Array.from({ length: 13 }, (_, j) => s.v.min + ((s.v.max - s.v.min) * j) / 12);
      const sx = new Float32Array(us.length * vs.length), sy = new Float32Array(us.length * vs.length);
      const scratch = makeRingScratch();
      for (const terms of lists) for (const dd of DOTS) {
        const c = dotOn(id, dd);
        setSpreadNow('cross', c);
        sumRings(id, terms, us, vs, c, sx, sy, scratch, 'cross');
        let worst = 0;
        vs.forEach((v, j) => us.forEach((u, i) => {
          const p = storedPair(s, terms, u, v), k = j * us.length + i;
          worst = Math.max(worst, Math.hypot(sx[k]! - p.x, sy[k]! - p.y));
        }));
        expect(worst).toBeLessThan(1e-4);
      }
    });
  }
  it('Rings reads the same table after Cross has used the scratch', () => {
    const s = SHAPES.sheet, terms = lists[1]!;
    const us = [0, 0.3, 0.7, 1], vs = [0, 0.5, 1];
    const a = new Float32Array(12), b = new Float32Array(12), x = new Float32Array(12), y = new Float32Array(12);
    const fresh = makeRingScratch(), used = makeRingScratch();
    sumRings('sheet', terms, us, vs, s.start, a, b, fresh, 'rings');
    sumRings('sheet', terms, us, vs, s.start, x, y, used, 'cross');
    sumRings('sheet', terms, us, vs, s.start, x, y, used, 'rings');
    expect(Array.from(x)).toEqual(Array.from(a));
    expect(Array.from(y)).toEqual(Array.from(b));
  });
  for (const sp of ['cross', 'diamonds', 'fan', 'swirl'] as DotSpread[]) {
    it(`the mesh in ${sp} has steps for the fastest number both ways, and the walk is never short`, () => {
      const t = [{ n: 6, m: 0 }];
      const turns = sp === 'fan' || sp === 'swirl';
      for (const id of SHAPE_IDS) {
        const m = meshSize(id, t, sp);
        if (!m.shortU) expect(m.NU).toBeGreaterThanOrEqual(8 * m.cyclesU - 1e-9);
        if (!m.shortV) expect(m.NV).toBeGreaterThanOrEqual(8 * m.cyclesV - 1e-9);
        // the most g changes along each coordinate, measured by small steps from places all over
        // (steps across a seam left out), is within the walk the mesh is sized by
        const s = SHAPES[id], w = spreadWalk(sp, s);
        for (const dd of DOTS) {
          const c = dotOn(id, dd);
          for (const p of places(id, 10)) {
            const d = ringDistance(s, p.u, p.v, c);
            // on the sphere the mesh is sized for d up to 150° (opposite the dot the marks meet in a
            // point); Fan and Swirl from 30° of a and b away from the dot (every colour meets there)
            if (s.family === 'sphere' && d > SPHERE_TRUE_D) continue;
            if (turns && d < FAN_TRUE_D + 1) continue;
            // (where the offsets are joined, every colour meets wherever both joined offsets are 0)
            if (turns) { const o = joinedOffsets(s, spreadOffsets(s, p.u, p.v, c)); if (Math.hypot(o.a, o.b) < FAN_TRUE_D + 1) continue; }
            for (const axis of ['u', 'v'] as const) {
              const co = axis === 'u' ? s.u : s.v, span = co.max - co.min, h = span / 20000;
              const q = axis === 'u' ? { u: p.u + h, v: p.v } : { u: p.u, v: Math.min(co.max, p.v + h) };
              if (axis === 'v' && q.v === p.v) continue;
              let dg = Math.abs(spreadAngle(sp, s, q.u, q.v, c) - spreadAngle(sp, s, p.u, p.v, c));
              if (turns) dg = Math.min(dg, Math.abs(dg - 360));
              if (dg > 1) continue; // a seam
              expect((dg / Math.abs((axis === 'u' ? q.u - p.u : q.v - p.v))) * span).toBeLessThanOrEqual(w[axis] * 1.001 + 1e-6);
            }
          }
        }
      }
    });
  }
});

describe('offsets that join up on the far side (60.8)', () => {
  it('Cross, Fan and Swirl have no jump anywhere on the donut, the horn torus and the tube', () => {
    for (const id of ['donut', 'horn', 'tube'] as const) {
      const s = SHAPES[id];
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id, 14)) {
          const j = joinedOffsets(s, spreadOffsets(s, p.u, p.v, c));
          for (const axis of ['u', 'v'] as const) {
            const co = axis === 'u' ? s.u : s.v, h = (co.max - co.min) / 20000;
            if (axis === 'v' && !co.wraps && p.v + h > co.max) continue;
            const q = axis === 'u' ? { u: p.u + h, v: p.v } : { u: p.u, v: p.v + h };
            // a whole number of turns apart is the same place on the colour wheel for a whole number
            const near = (sp: DotSpread, turns: boolean) => {
              let dg = Math.abs(spreadAngle(sp, s, q.u, q.v, c) - spreadAngle(sp, s, p.u, p.v, c));
              if (turns) dg = Math.min(dg, Math.abs(dg - 360));
              return dg;
            };
            expect(near('cross', false), `${id} cross`).toBeLessThan(0.5);
            // (every colour meets where both joined offsets are 0: not there)
            if (Math.hypot(j.a, j.b) < 5) continue;
            expect(near('fan', true), `${id} fan`).toBeLessThan(0.5);
            expect(near('swirl', true), `${id} swirl`).toBeLessThan(0.5);
          }
        }
      }
    }
  });
  it('and no crease either: the slope of g does not change suddenly anywhere away from the meeting places', () => {
    for (const id of ['donut', 'horn', 'tube'] as const) {
      const s = SHAPES[id];
      for (const dd of DOTS) {
        const c = dotOn(id, dd);
        for (const p of places(id, 16)) {
          const j = joinedOffsets(s, spreadOffsets(s, p.u, p.v, c));
          if (Math.hypot(j.a, j.b) < 20) continue;
          for (const axis of ['u', 'v'] as const) {
            const co = axis === 'u' ? s.u : s.v, h = (co.max - co.min) / 2000;
            if (axis === 'v' && !co.wraps && (p.v + h > co.max || p.v - h < co.min)) continue;
            const at = (k: number) => (axis === 'u' ? { u: p.u + k * h, v: p.v } : { u: p.u, v: p.v + k * h });
            for (const sp of ['cross', 'fan', 'swirl'] as DotSpread[]) {
              const g = (k: number) => { const q = at(k); return spreadAngle(sp, s, q.u, q.v, c); };
              // (a whole turn apart is the same place on the colour wheel)
              let bend = Math.abs(g(1) - 2 * g(0) + g(-1)) % 360;
              bend = Math.min(bend, 360 - bend);
              expect(bend, `${id} ${sp} along ${axis} at ${p.u}, ${p.v}`).toBeLessThan(0.05);
            }
          }
        }
      }
    }
  });
  it('near the dot the joined offsets are the offsets, and elsewhere never larger', () => {
    const s = SHAPES.donut, c = { u: 64, v: 108 };
    const o = spreadOffsets(s, 66, 110, c), j = joinedOffsets(s, o);
    expect(j.a).toBeCloseTo(o.a, 2);
    expect(j.b).toBeCloseTo(o.b, 2);
    for (const p of places('donut', 12)) {
      const oo = spreadOffsets(s, p.u, p.v, c), jj = joinedOffsets(s, oo);
      expect(Math.abs(jj.a)).toBeLessThanOrEqual(Math.abs(oo.a) + 1e-9);
      expect(Math.abs(jj.b)).toBeLessThanOrEqual(Math.abs(oo.b) + 1e-9);
    }
    // nothing wraps on the sheet: the offsets as they are
    const os = spreadOffsets(SHAPES.sheet, 0.8, 0.9, { u: 0.5, v: 0.5 });
    expect(joinedOffsets(SHAPES.sheet, os)).toEqual(os);
  });
});

describe('Cross in the store and its words (60.1, 60.4, 60.7)', () => {
  const st = () => useStore.getState();
  afterEach(() => st().startOver());
  it('opens on Stripes; Cross is centred on the pin; Start over and a scene set Stripes', () => {
    st().startOver();
    st().setSpread('cross');
    expect(st().spread).toBe('cross');
    const p = st().pin, s = SHAPES[st().shapeId];
    const sum = st().terms.reduce<Pair>((a, t) => ({ x: a.x + t.amount.x, y: a.y + t.amount.y }), { x: 0, y: 0 });
    expect(near(storedPair(s, st().terms, p.u, p.v), sum)).toBe(true);
    st().setProbe({ u: 200, v: 30 });
    expect(near(storedPair(s, st().terms, p.u, p.v), sum)).toBe(true);
    st().setPin({ u: 200, v: 30 });
    expect(near(storedPair(s, st().terms, 200, 30), sum)).toBe(true);
    st().loadPreset(SCENES.find((q) => q.scene && !q.scene.spread)!.id);
    expect(st().spread).toBe('stripes');
    st().setSpread('cross');
    st().startOver();
    expect(st().spread).toBe('stripes');
  });
  it('Multiplicity is not offered in Cross: it becomes Direction', () => {
    st().startOver();
    st().setPaint('multiplicity');
    st().setSpread('cross');
    expect(st().paint).toBe('direction');
    st().setPaint('multiplicity');
    expect(st().paint).toBe('direction');
  });
  it('the Spread row lists the six spreads (src/core/spreads.ts), and says each one’s angle', () => {
    expect(SPREADS).toEqual([
      { id: 'stripes', label: 'Stripes' }, { id: 'rings', label: 'Rings' }, { id: 'diamonds', label: 'Diamonds' },
      { id: 'cross', label: 'Cross' }, { id: 'fan', label: 'Fan' }, { id: 'swirl', label: 'Swirl' },
    ]);
    expect(spreadLabel('cross')).toBe('Cross');
    const d = SHAPES.donut, c = { u: 64, v: 108 };
    expect(spreadSay('stripes', d, c)).toEqual({ name: 'Stripes:', formula: 'angle = n × 64°' });
    expect(spreadSay('rings', d, c).formula).toBe(`angle = n × d; ${spreadDefText('rings', d, c)}`);
    expect(spreadSay('cross', d, c)).toEqual({ name: 'Cross:', formula: 'angle = n × a × b ÷ 180°; a, b = 57.3°·sin(A − 64°), 24.1°·sin(B − 108°)' });
    expect(spreadSay('diamonds', d, c).formula).toBe('angle = n × (|a| + |b|); a, b = A − 64°, 0.42·(B − 108°)');
    expect(spreadSay('fan', d, c).formula).toBe('angle = n × dir; a, b = 57.3°·sin(A − 64°), 24.1°·sin(B − 108°)');
    expect(spreadSay('swirl', d, c).formula).toBe('angle = n × (d + dir); a, b = 57.3°·sin(A − 64°), 24.1°·sin(B − 108°)');
    // the column's slot is two lines of about 300 px: every new spread's line fits in 90 characters,
    // on every shape (Rings' own line is as it was)
    for (const id of SHAPE_IDS) for (const sp of ['diamonds', 'cross', 'fan', 'swirl'] as const) {
      const say = spreadSay(sp, SHAPES[id], SHAPES[id].start);
      expect(`${say.name} ${say.formula}`.length, `${sp} on the ${id}: ${say.formula}`).toBeLessThanOrEqual(90);
    }
    // the slot's words, counted as scripts/overlap.mjs counts them, with the list panel's 11 words of
    // headings, stay at or under 30 on every shape (SPEC 38)
    for (const id of SHAPE_IDS) for (const sp of SPREADS) {
      const say = spreadSay(sp.id, SHAPES[id], SHAPES[id].start);
      const words = `${say.name} ${say.formula}`.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
      expect(11 + words, `${sp.id} on the ${id}`).toBeLessThanOrEqual(30);
    }
    // Shift's name: the shape's own, the same on every spread
    expect(stripesShiftName(d)).toBe('Shift 30°');
    expect(stripesShiftName(SHAPES.sheet)).toBe('Shift 1/12');
  });
  it('a and b are written for every shape with the dot’s numbers; Rings still writes d', () => {
    for (const id of SHAPE_IDS) {
      const s = SHAPES[id], c = s.start;
      const t = offsetText(s, c);
      expect(t).toMatch(/^a = .*b = /);
      expect(spreadDefText('cross', s, c)).toBe(offsetText(s, c, true));
      expect(spreadDefText('rings', s, c)).toMatch(/^(d =|cos d =)/);
    }
    expect(offsetText(SHAPES.donut, { u: 64, v: 108 })).toBe('a = ΔA, b = 0.42·ΔB, ΔA = A − 64°, ΔB = B − 108°, the short way');
    // Cross, Fan and Swirl read the offsets that wrap through a sine (SPEC 60.8)
    expect(offsetText(SHAPES.donut, { u: 64, v: 108 }, true)).toBe('a = 57.3°·sin ΔA, b = 24.1°·sin ΔB, ΔA = A − 64°, ΔB = B − 108°');
    expect(offsetText(SHAPES.sheet, { u: 0.3, v: 0.6 })).toBe('a = 360°·Δacross, b = 360°·Δup, Δacross = across − 0.3, Δup = up − 0.6');
    expect(offsetText(SHAPES.disc, { u: 0, v: 0.5 })).toBe('a = 360°·(r·cos A − 0.5), b = 360°·(r·sin A − 0)');
  });
  it('no banned word in any spread’s words, and each part under 30 words', () => {
    const banned = /\b(hit|hits|trip|trips|lap|laps|turns|radians?|derivative|integral|gradient)\b/i;
    for (const sp of DOT_SPREADS) {
      const w = SPREAD_WORDS[sp];
      const all = [spreadLabel(sp), w.g, w.gTimes, w.letters, w.lettersName, w.marks, w.mark, w.say, w.shift, w.shiftDoes('30°'),
        ...(['donut', 'tube', 'sheet', 'disc', 'sphere', 'strip'] as const).map((f) => w.nName(f))];
      for (const t of all) {
        expect(t).not.toMatch(banned);
        expect(t).not.toMatch(/\?/);
        expect(t.split(/\s+/).length).toBeLessThanOrEqual(30);
      }
    }
  });
});

/* ---------------- stage 2: Diamonds, Fan, Swirl (60.1) ---------------- */

const NEW: DotSpread[] = ['diamonds', 'fan', 'swirl'];

describe('Diamonds, Fan, Swirl: the rules', () => {
  it('dir: 0° along +a, 90° along +b, 0° up to 360°, 0° at the dot', () => {
    expect(dirOf(1, 0)).toBe(0);
    expect(dirOf(0, 1)).toBeCloseTo(90, 9);
    expect(dirOf(-1, 0)).toBeCloseTo(180, 9);
    expect(dirOf(0, -1)).toBeCloseTo(270, 9);
    expect(dirOf(1, -1e-9)).toBeGreaterThan(359.99);
    expect(dirOf(0, 0)).toBe(0);
  });
  it('each g from the offsets, and 0 at the dot', () => {
    const s = SHAPES.sheet, c = { u: 0.5, v: 0.5 };
    for (const p of places('sheet')) {
      const o = spreadOffsets(s, p.u, p.v, c);
      expect(spreadAngle('diamonds', s, p.u, p.v, c)).toBeCloseTo(Math.abs(o.a) + Math.abs(o.b), 9);
      expect(spreadAngle('fan', s, p.u, p.v, c)).toBeCloseTo(dirOf(o.a, o.b), 9);
      expect(spreadAngle('swirl', s, p.u, p.v, c)).toBeCloseTo(Math.hypot(o.a, o.b) + dirOf(o.a, o.b), 9);
    }
    for (const id of SHAPE_IDS) for (const dd of DOTS) {
      const cc = dotOn(id, dd);
      for (const sp of NEW) expect(spreadAngle(sp, SHAPES[id], cc.u, cc.v, cc)).toBeCloseTo(0, 9);
    }
    // the sphere from a dot on the equator: north of it dir is 90°, the way A grows 0°
    expect(spreadAngle('fan', SHAPES.sphere, 0, 60, { u: 0, v: 90 })).toBeCloseTo(90, 7);
    expect(spreadAngle('fan', SHAPES.sphere, 30, 90, { u: 0, v: 90 })).toBeCloseTo(0, 7);
  });
  it('Fan is continuous for a whole number across dir = 0°, and jumps for a number that is not whole', () => {
    const s = SHAPES.sheet, c = { u: 0.5, v: 0.5 };
    // just above and just below the line b = 0, a > 0
    const up = spreadAngle('fan', s, 0.8, 0.5 + 1e-7, c), down = spreadAngle('fan', s, 0.8, 0.5 - 1e-7, c);
    expect(up).toBeLessThan(0.01); expect(down).toBeGreaterThan(359.99);
    const pair = (n: number, g: number) => cis(n * g);
    expect(Math.hypot(pair(3, up).x - pair(3, down).x, pair(3, up).y - pair(3, down).y)).toBeLessThan(1e-4);
    expect(Math.hypot(pair(2.5, up).x - pair(2.5, down).x, pair(2.5, up).y - pair(2.5, down).y)).toBeGreaterThan(1.9);
  });
  it('no Greek letter in any spread’s formula', () => {
    for (const id of SHAPE_IDS) for (const sp of DOT_SPREADS) {
      expect(spreadDefText(sp, SHAPES[id], SHAPES[id].start)).not.toMatch(/[α-ω]/);
    }
    expect(offsetText(SHAPES.sphere, { u: 232, v: 60 })).toMatch(/^a = d·cos dir, b = d·sin dir, dir the direction from the pin \(0° the way A grows, 90° to the north pole\)/);
  });
});

describe('Diamonds, Fan, Swirl: one way in for every reader of the pattern (58.3)', () => {
  const terms: Term[] = [
    { id: 'a', n: 1, m: 2, amount: { x: 2, y: 0 } },
    { id: 'b', n: 3, m: 0, amount: { x: 0.5, y: 1 } },
    { id: 'c', n: 2.5, m: 0, amount: { x: -1, y: 0 } },
  ];
  const want = (sp: DotSpread, id: Id, u: number, v: number, c: { u: number; v: number }) => {
    const g = spreadAngle(sp, SHAPES[id], u, v, c);
    return terms.reduce<Pair>((s, t) => { const p = mul(t.amount, cis(t.n * g)); return { x: s.x + p.x, y: s.y + p.y }; }, { x: 0, y: 0 });
  };
  const formula: Record<string, string> = { diamonds: 'cos(n·(|a| + |b|))', fan: 'cos(n·dir)', swirl: 'cos(n·(d + dir))' };
  for (const sp of NEW) for (const id of SHAPE_IDS) {
    it(`${sp} on the ${id}: a place with angle g reads amount × cis(n × g) through every path`, () => {
      const s = SHAPES[id];
      const c = dotOn(id, DOTS[0]!);
      setSpreadNow(sp, c);
      for (const p of places(id, 5)) {
        const g = spreadAngle(sp, s, p.u, p.v, c);
        expect(near(storedPair(s, terms, p.u, p.v), want(sp, id, p.u, p.v, c))).toBe(true);
        for (const t of terms) {
          const one = termPair(s, t, p.u, p.v);
          expect(near(one, mul(t.amount, cis(t.n * g)))).toBe(true);
          expect(near(mul(t.amount, s.pattern(t.n, t.m, p.u, p.v)), one)).toBe(true);
          expect(near(termAt(s, t, p.u, p.v).pair, one)).toBe(true);
          expect(near(patternFromFormula(id, t.n, t.m, p.u, p.v), cis(t.n * g))).toBe(true);
        }
      }
      for (const axis of ['u', 'v'] as const) {
        const fixed = axis === 'u' ? c.v : c.u;
        const co = axis === 'u' ? s.u : s.v;
        const L = lineValues(s, terms, axis, fixed, co.min, (co.max - co.min) / 10, 11);
        for (let j = 0; j < 11; j++) {
          const u = axis === 'u' ? L.t[j]! : fixed, v = axis === 'u' ? fixed : L.t[j]!;
          expect(near({ x: L.x[j]!, y: L.y[j]! }, want(sp, id, u, v, c))).toBe(true);
        }
        const S = lineSamples(s, terms, axis, fixed, 11);
        expect(near({ x: S.x[5]!, y: S.y[5]! }, want(sp, id, axis === 'u' ? S.t[5]! : fixed, axis === 'u' ? fixed : S.t[5]!, c))).toBe(true);
      }
      expect(plain(printPattern(s, 'cos'))).toBe(formula[sp]);
      expect(joinFailures(s, terms)).toEqual({ u: false, v: false });
      // at the dot every row is its own amount
      expect(near(storedPair(s, terms, c.u, c.v), { x: 1.5, y: 1 })).toBe(true);
    });
  }
  it('the line of how many times round uses each spread’s own walk', () => {
    for (const sp of NEW) {
      setSpreadNow(sp, SHAPES.sheet.start);
      expect(cyclesAlong(SHAPES.sheet, terms, 'u')).toBeCloseTo((3 * spreadWalk(sp, SHAPES.sheet).u) / 360, 9);
    }
  });
});

describe('Diamonds, Fan, Swirl on the 3D mesh (60.6)', () => {
  const lists: Term[][] = [
    [{ id: 'a', n: 2, m: 0, amount: { x: 2, y: 0 } }, { id: 'b', n: 1, m: 0, amount: { x: 0, y: 1 } }],
    Array.from({ length: 12 }, (_, i) => ({ id: String(i), n: i + 1, m: 0, amount: { x: 1, y: 0 } })),
    [{ id: 'f', n: 37, m: 0, amount: { x: 1.5, y: -0.5 } }, { id: 'g', n: -5.5, m: 0, amount: { x: 1, y: 0 } }],
  ];
  for (const sp of NEW) for (const id of SHAPE_IDS) {
    // (the table is read at each corner's own g, so a corner on either side of dir = 0° reads its own
    // pair: the jump of g is never read across; only the colour between two corners is blended)
    it(`${sp} on the ${id}: the table and the plain sum differ by less than 1e-4, the dot moving between`, () => {
      const s = SHAPES[id];
      const us = Array.from({ length: 25 }, (_, i) => s.u.min + ((s.u.max - s.u.min) * i) / 24);
      const vs = Array.from({ length: 13 }, (_, j) => s.v.min + ((s.v.max - s.v.min) * j) / 12);
      const sx = new Float32Array(us.length * vs.length), sy = new Float32Array(us.length * vs.length);
      const scratch = makeRingScratch();
      for (const terms of lists) for (const dd of DOTS) {
        const c = dotOn(id, dd);
        setSpreadNow(sp, c);
        sumRings(id, terms, us, vs, c, sx, sy, scratch, sp);
        let worst = 0;
        vs.forEach((v, j) => us.forEach((u, i) => {
          const p = storedPair(s, terms, u, v), k = j * us.length + i;
          worst = Math.max(worst, Math.hypot(sx[k]! - p.x, sy[k]! - p.y));
        }));
        expect(worst).toBeLessThan(1e-4);
      }
    });
  }
});

describe('Diamonds, Fan, Swirl in the store (60.1)', () => {
  const st = () => useStore.getState();
  afterEach(() => st().startOver());
  for (const sp of NEW) {
    it(`${sp}: centred on the pin; Multiplicity becomes Direction; Start over sets Stripes`, () => {
      st().startOver();
      st().setPaint('multiplicity');
      st().setSpread(sp);
      expect(st().spread).toBe(sp);
      expect(st().paint).toBe('direction');
      const s = SHAPES[st().shapeId];
      const sum = st().terms.reduce<Pair>((a, t) => ({ x: a.x + t.amount.x, y: a.y + t.amount.y }), { x: 0, y: 0 });
      st().setPin({ u: 200, v: 30 });
      expect(near(storedPair(s, st().terms, 200, 30), sum)).toBe(true);
      st().startOver();
      expect(st().spread).toBe('stripes');
    });
  }
});
