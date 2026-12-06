/* The spreads, as the Spread control lists them (SPEC 58.4, 60.4), and what each says when pointed at.
   Every place that shows the control renders it from SPREADS (each button keeps
   data-slot="spread:<id>"); the words come from here and from rings.ts, never from the control. */

import type { Shape } from './shapes';
import { SPREAD_WORDS, spreadSlotText, type Spread } from './rings';
import { FORMULAS, plain, printExpr } from './formula';

/** The Spread control's buttons, in the order they show. */
export const SPREADS: readonly { id: Spread; label: string }[] = [
  { id: 'stripes', label: 'Stripes' },
  { id: 'rings', label: 'Rings' },
  { id: 'diamonds', label: 'Diamonds' },
  { id: 'cross', label: 'Cross' },
  { id: 'fan', label: 'Fan' },
  { id: 'swirl', label: 'Swirl' },
];

/** A spread's button label. */
export const spreadLabel = (id: Spread): string => SPREADS.find((s) => s.id === id)?.label ?? id;

/** A spread's button pointed at (SPEC 58.4, 60.4): its name and its angle, with the pin's numbers
 *  ("Cross:", "angle = n × a × b ÷ 180°; a = ΔA, …"); on Stripes with the white dot's. */
export function spreadSay(spread: Spread, shape: Shape, probe: { u: number; v: number }, pin: { u: number; v: number } = probe): { name: string; formula: string } {
  const name = `${spreadLabel(spread)}:`;
  if (spread !== 'stripes') {
    const g = SPREAD_WORDS[spread].gTimes;
    return { name, formula: `angle = n × ${g.includes(' + ') ? `(${g})` : g}; ${spreadSlotText(spread, shape, pin)}` };
  }
  const env = { shape, u: probe.u, v: probe.v, times: ' × ', ...(shape.m === 'unused' ? { m: 0 } : {}) };
  return { name, formula: `angle = ${plain(printExpr(FORMULAS[shape.id].pattern.angle, env))}` };
}

/** Shift's button, on every spread: by degrees where the first coordinate is an angle, else by 1/12
 *  (one name wherever the button stands: "Out 30°" on Rings read as "take out"). */
export const stripesShiftName = (shape: Pick<Shape, 'u'>): string => (shape.u.unit !== '°' ? 'Shift 1/12' : 'Shift 30°');
