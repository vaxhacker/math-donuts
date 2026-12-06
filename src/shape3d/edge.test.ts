import { describe, expect, it } from 'vitest';
import { lastOnWay } from './edge';

// a disc of radius 100 round (0, 0) stands in for the shape; a hit returns where it was asked
const disc = (x: number, y: number) => (Math.hypot(x, y) <= 100 ? { x, y } : null);

describe('the dragged dot off the edge (SPEC 52.4)', () => {
  it('stops at the outline on the way out, within a px', () => {
    const at = lastOnWay(0, 0, 300, 0, disc)!;
    expect(at.x).toBeGreaterThan(99);
    expect(at.x).toBeLessThanOrEqual(100);
    expect(at.y).toBe(0);
  });
  it('slides along the outline as the pointer goes round outside', () => {
    const angles = [0, 30, 60, 90, 135];
    const pts = angles.map((d) => lastOnWay(0, 0, 400 * Math.cos((d * Math.PI) / 180), 400 * Math.sin((d * Math.PI) / 180), disc)!);
    pts.forEach((p, i) => {
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(98);
      expect(Math.atan2(p.y, p.x) * (180 / Math.PI)).toBeCloseTo(angles[i]!, 3);
    });
  });
  it('takes the first way out, not a far side of the shape across a gap', () => {
    // a ring: on between 50 and 100 from the centre; from (75, 0) toward (-300, 0) the way out is the
    // inner edge at 50, not the far side of the ring
    const ring = (x: number, y: number) => { const r = Math.hypot(x, y); return r >= 50 && r <= 100 ? { x, y } : null; };
    const at = lastOnWay(75, 0, -300, 0, ring)!;
    expect(at.x).toBeLessThanOrEqual(51);
    expect(at.x).toBeGreaterThanOrEqual(49);
  });
  it('a pointer back on the shape is its own place; with nothing on the way, null', () => {
    expect(lastOnWay(0, 0, 10, 10, disc)).toEqual({ x: 10, y: 10 });
    expect(lastOnWay(500, 500, 600, 600, disc)).toBeNull();
  });
});
