/* Scenes for the spreads of section 60 (SPEC.md section 61.1, second stage): Diamonds, Fan, Swirl and
   Cross, each centred on the pin like Rings (the pin goes where the scene's white dot is). Only the first number is used. Each is placed on
   the shapes it shows best on (64.3, 64.7) and kept within the opening mesh (presets.test.ts), which
   holds them to small numbers on the disc (Fan and Swirl 2, Diamonds 3, Cross 1) and on the sphere
   (Diamonds 3, Cross 6). Run on the Shift button: diamonds spread ("Out 30°"), the fan and the swirl
   spin ("Round 30°"), the cross flows ("Shift 30°"); a scene's line says so where that is its point. */

import type { Preset, PresetScene, PresetTerm } from './presets';
import type { Spread } from './rings';

const w = (n: number, amount = 1): PresetTerm => ({ n, m: 0, amount });
const s = (spread: Exclude<Spread, 'stripes'>) =>
  (id: string, name: string, says: string, terms: PresetTerm[], scene: Omit<PresetScene, 'spread'>): Preset =>
    ({ id, name, says, terms, scene: { ...scene, spread } });
const dia = s('diamonds'), fan = s('fan'), swirl = s('swirl'), cross = s('cross');

/** The middle of the flat sheet, and the centre of the disc: the white dot where the picture is whole. */
const MID = { u: 0.5, v: 0.5 };
const CENTRE = { u: 0, v: 0 };

export const SPREAD_SCENES: Preset[] = [
  // Diamonds: relief Direction climbs each diamond and drops at its wall, so the sheet steps up to the dot
  dia('w-pyramid', 'Step pyramid', '4 in Diamonds, relief direction, contours', [w(4)],
    { shape: 'sheet', relief: 'direction', reliefSize: 3, contours: true, probe: MID }),
  dia('w-diamonds', 'Spreading diamonds', '9 in Diamonds; Run on Out spreads them', [w(9)],
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: MID }),
  // on the donut b is at most 76° (k × 180°), so the diamonds are cut into chevrons
  dia('w-chevron', 'Chevron ring', '8 in Diamonds, paint x', [w(8)],
    { shape: 'donut', paint: 'x' }),
  // Fan
  fan('w-starfish', 'Starfish', '5 in Fan, relief x', [w(5)],
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: MID }),
  fan('w-pinwheel', 'Pinwheel', '6 in Fan; Run on Round spins it', [w(6)],
    { shape: 'sheet', probe: MID }),
  fan('w-starburst', 'Starburst', '12 in Fan, paint x', [w(12)],
    { shape: 'sphere', paint: 'x' }),
  // Swirl
  swirl('w-galaxy', 'Galaxy', '2 in Swirl; Run on Round spins it', [w(2)],
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: MID }),
  swirl('w-whirlpool', 'Whirlpool', '2 in Swirl, relief direction', [w(2)],
    { shape: 'disc', relief: 'direction', reliefSize: 3, probe: CENTRE }),
  swirl('w-mint', 'Peppermint', '4 in Swirl, paint x', [w(4)],
    { shape: 'sphere', paint: 'x' }),
  // Cross
  cross('w-corners', 'Four corners', '6 in Cross, paint x, contours', [w(6)],
    { shape: 'sheet', paint: 'x', contours: true, probe: MID }),
  cross('w-flow', 'Flowing cross', '7 in Cross; Run on Shift: it flows', [w(7)],
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: MID }),
];
