import { describe, expect, it } from 'vitest';
import { scaleFor, WIDEST, NARROWEST } from './scale';

describe('the page fits itself to the window (UX.md section 5)', () => {
  it('is not zoomed in a window the layout is drawn for', () => {
    for (const w of [NARROWEST, 1920, 2000, WIDEST]) expect(scaleFor(w)).toBe(1);
  });
  it('is zoomed up in a wider window so the layout is 2200 px wide there', () => {
    expect(scaleFor(3840)).toBeCloseTo(3840 / 2200, 6);
    expect(scaleFor(2560)).toBeCloseTo(2560 / 2200, 6);
    for (const w of [2201, 2560, 3840, 5120]) expect(w / scaleFor(w)).toBeCloseTo(WIDEST, 6);
  });
  it('is zoomed down in a narrower window so the layout is 1512 px wide there, never under half size', () => {
    expect(1280 / scaleFor(1280)).toBeCloseTo(NARROWEST, 6);
    expect(scaleFor(400)).toBe(0.5);
  });
});
