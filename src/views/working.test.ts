import { describe, expect, it } from 'vitest';
import { directionWorking, lengthWorking, quarterWords } from './working';

describe('the right-triangle working in "The maths used"', () => {
  it('writes the length as a check: 3 × 3 + 4 × 4 = 25, and 5 × 5 = 25', () => {
    expect(lengthWorking({ x: 3, y: 4 })).toBe('3 × 3 + 4 × 4 = 25, and 5 × 5 = 25');
    expect(lengthWorking({ x: -0.6, y: 0.8 })).toBe('(−0.6) × (−0.6) + 0.8 × 0.8 = 1, and 1 × 1 = 1');
  });
  it('names the quarter the pair is in', () => {
    expect(quarterWords({ x: 1, y: 1 })).toMatch(/0° and 90°/);
    expect(quarterWords({ x: -1, y: 1 })).toMatch(/90° and 180°/);
    expect(quarterWords({ x: -1, y: -1 })).toMatch(/180° and 270°/);
    expect(quarterWords({ x: 1, y: -1 })).toMatch(/270° and 360°/);
  });
  it('reads the direction from tan and the quarter, with no calculus words', () => {
    const w = directionWorking({ x: -0.1, y: 1.59 });
    expect(w).toBe('tan = y ÷ x = 1.59 ÷ (−0.1) = −15.9; left of and above (0, 0): between 90° and 180°, so 93.6°');
    expect(directionWorking({ x: 0, y: 2 })).toMatch(/straight up, 90°/);
    expect(directionWorking({ x: -2, y: 0 })).toMatch(/straight left, 180°/);
    expect(directionWorking({ x: 0, y: 0 })).toMatch(/no direction/);
    for (const s of [w, lengthWorking({ x: 1, y: 2 })]) expect(s).not.toMatch(/integral|derivative|limit|turns\b/i);
  });
});
