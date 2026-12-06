/* Ring scenes (SPEC.md sections 57.5 and 58.8): scenes with Spread on Rings, each number spread as
   rings round the pin (put where the scene's white dot is). Rings show from about 6 up; relief Direction with contours makes
   terraces, relief x ripples, two near numbers with relief Length rings of pits. On the disc family
   Rings draw true only up to 19. Run on the Shift button ("Out 30°" in Rings) spreads them outward. */

import type { Preset, PresetScene, PresetTerm } from './presets';
import { ZETA_ZEROS } from './zeros';

const w = (n: number, amount = 1): PresetTerm => ({ n, m: 0, amount });
const s = (id: string, name: string, says: string, terms: PresetTerm[], scene: Omit<PresetScene, 'spread'>): Preset =>
  ({ id, name, says, terms, scene: { ...scene, spread: 'rings' } });

export const RING_SCENES: Preset[] = [
  s('r-water', 'Rings on water', '12 in Rings, relief x', [w(12)],
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0.5, v: 0.5 } }),
  // on the disc 4 is the most that keeps the opening mesh (a ring every quarter of the radius)
  s('r-cone', 'Stepped cone', '4 in Rings, relief direction, contours', [w(4)],
    { shape: 'disc', relief: 'direction', reliefSize: 3, contours: true, probe: { u: 0, v: 0 } }),
  // 10 and 12 cancel where 2 × the distance is 180°: a ring dug a quarter out from the dot, round a
  // mound (the next, three quarters out, falls past the sheet's corners)
  s('r-pits', 'Castle moat', '10 and 12 in Rings, relief length', [w(10), w(12)],
    { shape: 'sheet', paint: 'length', relief: 'length', reliefSize: 3, probe: { u: 0.5, v: 0.5 } }),
  s('r-offcentre', 'Off-centre ripples', '4 in Rings, the pin off centre', [w(4)],
    { shape: 'disc', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 30, v: 0.45 } }),
  s('r-ball', 'Ripples on a ball', '10 in Rings, relief x', [w(10)],
    { shape: 'sphere', paint: 'x', relief: 'x', reliefSize: 3 }),
  s('r-bullseye', 'Bullseye', '8 in Rings, paint x, contours', [w(8)],
    { shape: 'donut', paint: 'x', contours: true }),
  // (a line that says what happens, not what to press: SPEC section 38)
  s('r-spread', 'Spreading rings', '9 in Rings; Run on Out spreads them', [w(9)],
    { shape: 'sheet', paint: 'x', probe: { u: 0.5, v: 0.5 } }),
  // round 13 (SPEC 61.1)
  // the dot on the north pole: the distance is the angle down from it, so the rings lie level
  s('r-hive', 'Beehive', '8 in Rings round the pole, relief x', [w(8)],
    { shape: 'sphere', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0, v: 0 } }),
  s('r-mobius', 'Möbius ripples', '8 in Rings on the strip', [w(8)],
    { shape: 'mobius', paint: 'x' }),
  // the dot on the centre: x is cos(360° × r), up in the middle, down half way out, up at the rim
  s('r-sombrero', 'Sombrero', '1 in Rings round the centre, relief x', [w(1)],
    { shape: 'disc', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0, v: 0 } }),
  s('r-target', 'Archery target', '4 in Rings, relief direction, contours', [w(4)],
    { shape: 'sphere', relief: 'direction', reliefSize: 3, contours: true }),
  // Riemann's harmonics in Rings (see 's-zeros' in presets.ts): the same 29 numbers, each spread as
  // rings round the white dot in the middle of the sheet. Added up, x rises on rings whose radius r has
  // e^(2π × r) a prime: r = 0.110 (2), 0.175 (3), 0.256 (5), 0.309 (7), 0.382 (11), 0.408 (13) …
  // (The mesh is 960 × 960: turning holds 60 frames a second, dragging the dot about 36; perf.mjs
  // 'turn-zeros-rings' and 'dot-zeros-rings'.)
  s('r-zeros', 'Prime rings', 'Zeta’s 29 zeros in Rings; rings at primes', ZETA_ZEROS.map((z) => w(z, -0.05)),
    { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0.5, v: 0.5 } }),
];
