import { describe, expect, it } from 'vitest';
import { RELIEF_LIMIT, reliefPush, reliefValue, reliefHeld, axisDistance, reliefCap, RELIEF_AXIS_HOLD } from './relief';

describe('the relief rule (SPEC sections 6 and 32)', () => {
  it('x and y are that part of the pair, held within ±1.5', () => {
    expect(reliefValue('donut', 'x', 0.4, -0.2, 3)).toBe(0.4);
    expect(reliefValue('donut', 'y', 0.4, -0.2, 3)).toBe(-0.2);
    expect(reliefValue('donut', 'x', 2.6, 0, 3)).toBe(1.5);
    expect(reliefValue('mobius', 'y', 0, -2.6, 3)).toBe(-1.5);
  });
  it('Length is (length − 1) on every shape but the strip: a single pattern leaves the shape alone', () => {
    expect(reliefValue('donut', 'length', 1, 0, 1)).toBe(0);
    expect(reliefValue('sphere', 'length', 0, 0, 1)).toBe(-1);
    expect(reliefValue('disc', 'length', 3, 4, 5)).toBe(1.5);
  });
  it('Length on the strip is length ÷ the largest length: a pit is 0, the largest is 1', () => {
    expect(reliefValue('mobius', 'length', 0, 0, 3)).toBe(0);
    expect(reliefValue('mobius', 'length', 3, 0, 3)).toBe(1);
    expect(reliefValue('mobius', 'length', 0.6, 0.8, 0.5)).toBe(1); // the divisor is at least 1
  });
  it('the push is size × 0.11 × value for a small value, and never passes the limit', () => {
    expect(reliefPush('donut', 1, 0.1)).toBeCloseTo(0.011, 4);
    expect(reliefPush('donut', 1, -0.1)).toBeCloseTo(-0.011, 4);
    for (const size of [1, 2, 3]) expect(Math.abs(reliefPush('mobius', size, 1.5))).toBeLessThan(RELIEF_LIMIT.mobius);
    expect(reliefPush('tube', 0, 1)).toBe(0);
  });
  it('near the conoids\' pole and the horn torus\'s point the push is held (SPEC 44.2); elsewhere untouched', () => {
    for (const id of ['donut', 'disc', 'saddle', 'mobius'] as const) expect(reliefHeld(id, 0.3, 0)).toBe(0.3);
    for (const id of ['conoid', 'conoid3', 'horn'] as const) {
      expect(reliefHeld(id, 0.3, 0)).toBe(0);
      expect(reliefHeld(id, -0.3, 0)).toBe(0);
      for (const dist of [0.01, 0.05, 0.2]) expect(Math.abs(reliefHeld(id, -0.3, dist))).toBeLessThanOrEqual(reliefCap(id, dist) + 1e-12);
      // where the cap is four times the push: within a quarter of a percent
      const [k, p] = RELIEF_AXIS_HOLD[id]!;
      expect(reliefCap(id, Math.pow(1.2 / k, 1 / p))).toBeCloseTo(1.2, 12);
      expect(Math.abs(reliefHeld(id, 0.3, Math.pow(1.2 / k, 1 / p)) - 0.3)).toBeLessThan(0.0025 * 0.3);
    }
    expect(axisDistance('horn', 30, 180)).toBeLessThan(1e-12);
    expect(axisDistance('conoid', 30, 0)).toBe(0);
    expect(axisDistance('conoid', 30, 0.5)).toBeCloseTo(0.6, 12);
  });
});

/* SPEC 55: relief by direction */
import { directionValue, DIRECTION_SEAM } from './relief';
import { contourQuantity } from '../core/analyse';
import { SHAPES, storedPair, cis } from '../core';

describe('relief Direction (SPEC 55)', () => {
  const at = (deg: number) => { const p = cis(deg); return reliefValue('donut', 'direction', p.x, p.y, 1); };
  it('value = direction ÷ 360: 0° on the mesh, 90° a quarter, 180° half, just under 360° just under one storey', () => {
    expect(at(0)).toBe(0);
    expect(at(90)).toBeCloseTo(0.25, 12);
    expect(at(180)).toBeCloseTo(0.5, 12);
    expect(at(359.9)).toBeCloseTo(359.9 / 360, 9);
    expect(at(359.9)).toBeLessThan(1);
  });
  it('the pair (0, 0) has no direction: value 0; within 0.001° of 360° counts as 0°', () => {
    expect(directionValue(0, 0)).toBe(0);
    expect(at(360 - DIRECTION_SEAM / 2)).toBe(0);
    expect(at(-1e-7)).toBe(0);
    expect(DIRECTION_SEAM).toBe(0.001);
  });
  it('the seam: where the donut joins up, the first and the last column store the same and get the same value', () => {
    const ts = [{ id: 'a', n: 3, m: 0, amount: { x: 1, y: 0 } }];
    for (const B of [0, 50, 108, 300]) {
      const p0 = storedPair(SHAPES.donut, ts, 0, B), p1 = storedPair(SHAPES.donut, ts, 360, B);
      expect(directionValue(p1.x, p1.y)).toBe(directionValue(p0.x, p0.y));
    }
  });
  it('on the Möbius strip it is a thickness, the same push both ways: never negative', () => {
    for (const d of [0, 45, 200, 359]) { const p = cis(d); const v = reliefValue('mobius', 'direction', p.x, p.y, 1); expect(v).toBeGreaterThanOrEqual(0); expect(Math.abs(reliefPush('mobius', 3, v))).toBeLessThanOrEqual(RELIEF_LIMIT.mobius); }
  });
  it('the push is the same rule as the others, and never past the limit', () => {
    expect(reliefPush('disc', 3, at(270))).toBeCloseTo(RELIEF_LIMIT.disc * Math.tanh((3 * 0.11 * 0.75) / RELIEF_LIMIT.disc), 12);
  });
  it('contours follow the relief: with relief Direction, lines of equal direction, whatever the paint', () => {
    expect(contourQuantity('direction', 'x')).toBe('direction');
    expect(contourQuantity('direction', 'multiplicity')).toBe('direction');
  });
});
