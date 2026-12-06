import { describe, expect, it } from 'vitest';
import { LOOKS, project, pairPoint, cameraAxes, blendCamera, lookOf, LENGTH } from './corkscrewProjection';

describe('the corkscrew projection', () => {
  const k = 0.4;
  const pts = [[0, 1, 0], [0.25, -0.5, 0.75], [0.6, 0.3, -1.2], [1, -1, -1]] as const;

  it('from the front shows exactly (position, y)', () => {
    for (const [f, x, y] of pts) {
      const s = project(LOOKS.front, pairPoint(f, x, y, k));
      expect(s.x).toBeCloseTo(f * LENGTH, 12);
      expect(s.y).toBeCloseTo(y * k, 12);
    }
  });
  it('from above shows exactly (position, x)', () => {
    for (const [f, x, y] of pts) {
      const s = project(LOOKS.above, pairPoint(f, x, y, k));
      expect(s.x).toBeCloseTo(f * LENGTH, 12);
      expect(s.y).toBeCloseTo(x * k, 12);
    }
  });
  it('from the end shows exactly (x, y): x to the right, y up', () => {
    for (const [f, x, y] of pts) {
      const s = project(LOOKS.end, pairPoint(f, x, y, k));
      expect(s.x).toBeCloseTo(x * k, 12);
      expect(s.y).toBeCloseTo(y * k, 12);
    }
  });
  it('the camera axes are at right angles and of length 1', () => {
    const { right, up, forward } = cameraAxes(LOOKS.corner);
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(dot(right, up)).toBeCloseTo(0, 12);
    expect(dot(right, forward)).toBeCloseTo(0, 12);
    expect(dot(up, forward)).toBeCloseTo(0, 12);
    for (const v of [right, up, forward]) expect(dot(v, v)).toBeCloseTo(1, 12);
  });
  it('from the corner the floor, the back wall and the end wall at the start all face you', () => {
    const { forward } = cameraAxes(LOOKS.corner);
    expect(forward[1]).toBeLessThan(0); // looking down: the floor shows from above
    expect(forward[2]).toBeGreaterThan(0); // looking away: the back wall shows from in front
    expect(forward[0]).toBeLessThan(0); // looking towards the start: its end wall shows from inside
  });
  it('a positive whole number goes anticlockwise on the end wall as the position grows', () => {
    // pattern 1: (cos A, sin A); from the end, a quarter of the way along it is at the top
    const a = project(LOOKS.end, pairPoint(0, 1, 0, k));
    const b = project(LOOKS.end, pairPoint(0.25, 0, 1, k));
    expect(a.x).toBeGreaterThan(0);
    expect(b.y).toBeGreaterThan(0);
    expect(a.x * b.y - a.y * b.x).toBeGreaterThan(0);
  });
  it('turns smoothly between views and knows them by name', () => {
    expect(blendCamera(LOOKS.front, LOOKS.end, 0)).toEqual(LOOKS.front);
    expect(blendCamera(LOOKS.front, LOOKS.end, 1)).toEqual(LOOKS.end);
    expect(blendCamera(LOOKS.front, LOOKS.end, 0.5).turn).toBeCloseTo(45);
    expect(lookOf(LOOKS.above)).toBe('above');
    expect(lookOf({ turn: 10, tilt: 3 })).toBeNull();
  });
});
