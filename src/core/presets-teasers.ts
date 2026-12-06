/* Brain teasers (SPEC.md section 61.2): scenes whose picture looks wrong, impossible or surprising,
   and whose reason can be found with the controls already on the page. Each line states the odd fact
   as a fact; it never asks, never says what to press, never gives the reason. Each fact is proved
   with numbers in presets-teasers.test.ts. They are listed under "Brain teasers", whatever shape. */

import type { Preset, PresetScene, PresetTerm } from './presets';
import { cis, scale, type Pair } from './pair';
import { toRow } from './row';

const w = (n: number, amount: number | Pair = 1): PresetTerm => ({ n, m: 0, amount });
/** An amount of length `a` starting at `deg`, exactly as a row shows it. */
const at = (deg: number, a: number): Pair => toRow(scale(cis(deg), a));
const s = (id: string, name: string, says: string, terms: PresetTerm[], scene: PresetScene): Preset =>
  ({ id, name, says, terms, scene, teaser: true });

export const TEASERS: Preset[] = [
  // 3 and −3, both starting at 90°: ½ × (0, 1) × (cis 3A + cis −3A) = (0, cos 3A). x is 0 everywhere.
  s('q-white', 'Ghost donut', 'Two numbers in; x is 0 everywhere', [w(3, at(90, 0.5)), w(-3, at(90, 0.5))],
    { shape: 'donut', paint: 'x', relief: 'y', reliefSize: 3 }),
  // 4, 5 and 6: the length is ½ × |1 + 2 cos A|, which repeats only once round the hole
  s('q-456', 'The missing 1', '4, 5, 6: one swell round the hole', [w(4, 0.5), w(5, 0.5), w(6, 0.5)],
    { shape: 'donut', paint: 'x', relief: 'length', reliefSize: 3 }),
  // ½ × (1 + z + z²) is (0, 0) at A = 120° and 240°: two whole circles round the tube
  s('q-three', 'Three make nothing', 'Three rows of ½; two circles store (0, 0)', [w(0, 0.5), w(1, 0.5), w(2, 0.5)],
    { shape: 'donut', paint: 'length', relief: 'length', reliefSize: 3 }),
  // every prime from 5 up, squared, leaves 1 on division by 24: Smear turns each row the same 15°
  s('q-primes', 'Smear-proof', 'Primes 5 to 19: Smear leaves Length alone', [5, 7, 11, 13, 17, 19].map((n) => w(n, 0.25)),
    { shape: 'donut', paint: 'length', relief: 'length', reliefSize: 3 }),
  // ¼ + z + z² = (½ + z)²: one pit, at 180°, half way out, and the colour wheel goes round it twice
  s('q-twice', 'Double pit', 'One pit; the colours go round it twice', [w(0, 0.25), w(1), w(2)],
    { shape: 'disc', contours: true }),
  // 1 + cis A = 2 cos(A ÷ 2) × cis(A ÷ 2): its direction is A ÷ 2, from 90° just before 180° to 270° just after
  s('q-seam', 'Colour seam', 'Two whole numbers; the colours jump at 180°', [w(0, 0.5), w(1, 0.5)],
    { shape: 'donut' }),
  // Rings of 8 on the sphere: every circle round the dot is also a circle round the place opposite
  s('q-centres', 'Two bullseyes', 'One white dot; rings round two places', [w(8)],
    { shape: 'sphere', paint: 'x', contours: true, probe: { u: 315, v: 90 }, spread: 'rings' }),
  // SPEC 61.1, second stage: teasers in the spreads of section 60
  // 5 and 6 in Swirl at ½: the length is |cos(g ÷ 2)|, g = d + dir, so (0, 0) wherever g is 180°
  // (and 540°, 900° …): one arm winding out from the dot, though 5 alone makes five arms
  s('q-arm', 'One arm', '5 and 6 in Swirl; one arm', [w(5, 0.5), w(6, 0.5)],
    { shape: 'sheet', paint: 'length', relief: 'length', reliefSize: 3, probe: { u: 0.5, v: 0.5 }, spread: 'swirl' }),
  // Cross: g = a × b ÷ 180° is 0 all along the two lines through the dot (a = 0 or b = 0), so there every
  // row stores its own amount: ½ + ½ + ½ = 1.5, whatever the numbers
  s('q-lines', 'Two still lines', 'Three in Cross; two lines store (1.5, 0)', [w(3, 0.5), w(5, 0.5), w(7, 0.5)],
    { shape: 'sheet', paint: 'length', probe: { u: 0.5, v: 0.5 }, spread: 'cross' }),
];
