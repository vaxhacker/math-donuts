/* Presets ("functions"): ready-made lists of terms. A scene (SPEC.md section 39) is a preset that also
   sets the shape, the paint, the relief and the rest of the picture. */

import { SHAPES, type ShapeFamily, type ShapeId } from './shapes';
import { cis, scale, type Pair } from './pair';
import type { Term } from './sum';
import { toRow } from './row';
import { RING_SCENES } from './presets-rings';
import { TEASERS } from './presets-teasers';
import { SPREAD_SCENES } from './presets-spreads';
import type { Spread } from './rings';
import { ZETA_ZEROS } from './zeros';

/** One term: amount × pattern (n, m). The amount is a plain number or a pair (x, y). */
export interface PresetTerm { n: number; m: number; amount: number | Pair }

/** What a scene sets besides the list. Paint, relief, contours and "Four at once" are always set (a
 *  scene is one whole picture): absent means Direction, None, off, off. The relief size and the white
 *  dot keep their value when absent (the dot goes to the shape's start when the shape changes). */
export interface PresetScene {
  shape: ShapeId;
  paint?: 'direction' | 'x' | 'y' | 'length' | 'multiplicity';
  relief?: 'none' | 'x' | 'y' | 'length' | 'direction';
  reliefSize?: 0 | 1 | 2 | 3;
  contours?: boolean;
  paintAll?: boolean;
  probe?: { u: number; v: number };
  /** The spread, any but Stripes (SPEC 58, 60.8); absent: Stripes. */
  spread?: Exclude<Spread, 'stripes'>;
}

export interface Preset {
  id: string;
  name: string;
  terms: PresetTerm[];
  /** Shown only for shapes of these families (all shapes when absent). */
  only?: ShapeFamily[];
  /** A line saying what it shows. */
  says?: string;
  /** Settings the preset switches on as well (store: relief kind and size). */
  relief?: { kind: 'x' | 'y' | 'length' | 'direction'; size: 1 | 2 | 3 };
  /** The heading it is listed under in the menu. */
  group?: PresetGroup;
  /** A scene: the shape and the picture it sets. Offered whatever shape is showing. */
  scene?: PresetScene;
  /** A brain teaser (SPEC 61.2): a scene listed under "Brain teasers", whatever its shape. */
  teaser?: boolean;
}

export type PresetGroup = 'Start here' | 'Waves to look at' | 'Chords' | 'Which numbers' | 'Polynomials';
export const PRESET_GROUPS: PresetGroup[] = ['Start here', 'Waves to look at', 'Chords', 'Which numbers', 'Polynomials'];

/* Every row of every preset has second number 0 (presets.test.ts checks it): the presets that had
   another went to mothball/src/core/presets-second-number.ts on 2026-12-01. */
const t = (n: number, amount = 1): PresetTerm => ({ n, m: 0, amount });
const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** A number to 2 decimals, as a row shows it (SPEC 57.3). */
const r2 = (v: number): number => Math.round(v * 100) / 100 || 0;

export const PRESETS: Preset[] = [
  { id: 'one', group: 'Start here', name: 'One whole number (3)', terms: [t(3)] },
  { id: 'two-one', group: 'Start here', name: '2 × pattern 1 + 1 × pattern 3', terms: [t(1, 2), t(3, 1)] },
  {
    id: 'half', group: 'Start here', name: 'A half number: 2.5', terms: [t(2.5)], only: ['strip'],
    says: 'joins up here; the middle line stores (0, 0)',
  },

  {
    id: 'saw', group: 'Waves to look at', name: 'Saw wave', terms: range(1, 8).map((n) => t(n, r2(1 / n))),
    says: '1 to 8, each 1/n: y ramps, jumps',
  },
  {
    id: 'square', group: 'Waves to look at', name: 'Square wave', terms: [1, 3, 5, 7].map((n) => t(n, r2(1 / n))),
    says: 'odd only, each 1/n: high, then low',
  },
  {
    id: 'triangle', group: 'Waves to look at', name: 'Triangle wave',
    terms: [1, 3, 5, 7].map((n, i) => t(n, r2((i % 2 ? -1 : 1) / (n * n)))),
    says: 'odd 1 to 7, each ±1/n²: straight slopes',
  },
  {
    id: 'pulse', group: 'Waves to look at', name: 'A buzz: 1 to 12 equally', terms: range(1, 12).map((n) => t(n)),
    says: 'all in step at 0°: one sharp spike',
  },
  {
    id: 'beat', group: 'Waves to look at', name: 'Two neighbours: 5 and 6', terms: [t(5), t(6)],
    says: 'agree at 0°, cancel at 180°: one swell',
  },
  {
    id: 'standing', group: 'Waves to look at', name: 'Opposite twists: 3 and −3', terms: [t(3), t(-3)],
    says: 'y cancels; x swings from −2 to 2',
  },

  // SPEC section 56: whole-number frequency ratios, as a string or a synth's harmonics give them
  { id: 'chord-major', group: 'Chords', name: 'Major chord: 4, 5, 6', terms: [4, 5, 6].map((n) => t(n)), says: 'root, major third and fifth' },
  { id: 'chord-minor', group: 'Chords', name: 'Minor chord: 10, 12, 15', terms: [10, 12, 15].map((n) => t(n)), says: 'root, minor third and fifth' },
  { id: 'chord-seventh', group: 'Chords', name: 'Seventh chord: 4, 5, 6, 7', terms: [4, 5, 6, 7].map((n) => t(n)), says: 'the major chord and a flat seventh' },
  { id: 'chord-power', group: 'Chords', name: 'Power chord: 2, 3, 4', terms: [2, 3, 4].map((n) => t(n)), says: 'root, fifth and octave' },
  // round 12 (SPEC 57.5)
  { id: 'pentatonic', group: 'Chords', name: 'Pentatonic: 24, 27, 30, 36, 40', terms: [24, 27, 30, 36, 40].map((n) => t(n)), says: 'five notes, no half steps' },

  {
    id: 'primes', group: 'Which numbers', name: 'Primes only: 2, 3, 5, 7, 11, 13', terms: [2, 3, 5, 7, 11, 13].map((n) => t(n)),
    says: 'no number here divides another',
  },
  {
    id: 'threes', group: 'Which numbers', name: 'Multiples of 3: 3, 6, 9, 12', terms: [3, 6, 9, 12].map((n) => t(n)),
    says: 'all line up at 0°, 120° and 240°',
  },
  {
    id: 'octaves', group: 'Which numbers', name: 'Doublings: 1, 2, 4, 8', terms: [1, 2, 4, 8].map((n) => t(n)),
    says: 'each doubled: one note in four octaves',
  },
  { id: 'spike', group: 'Which numbers', name: 'Every whole number from −6 to 6 equally (a spike)', terms: range(-6, 6).map((n) => t(n)) },
  {
    id: 'primes97', group: 'Which numbers', name: 'Primes up to 97 (25 of them)',
    terms: [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97].map((n) => t(n)),
    says: 'length tall at 0°, 60°, 120°, 180°',
  },
  {
    id: 'squares', group: 'Which numbers', name: 'Squares: 1, 4, 9 … 81', terms: range(1, 9).map((n) => t(n * n)),
    says: 'the gaps between them: 3, 5, 7 …',
  },
  {
    id: 'powers2', group: 'Which numbers', name: 'Powers of 2: 1 to 64', terms: [1, 2, 4, 8, 16, 32, 64].map((n) => t(n)),
    says: 'each doubled: one note in seven octaves',
  },
  { id: 'all99', group: 'Which numbers', name: 'Every whole number from 1 to 99', terms: range(1, 99).map((n) => t(n)) },
  {
    id: 'fibonacci', group: 'Which numbers', name: 'Fibonacci: 1, 2, 3, 5 … 89', terms: [1, 2, 3, 5, 8, 13, 21, 34, 55, 89].map((n) => t(n)),
    says: 'each the sum of the two before',
  },
  {
    id: 'triangular', group: 'Which numbers', name: 'Triangle numbers: 1, 3, 6 … 91', terms: range(1, 13).map((n) => t((n * (n + 1)) / 2)),
    says: 'gaps grow by one: 2, 3, 4 …',
  },
  { id: 'cubes', group: 'Which numbers', name: 'Cubes: 1, 8, 27, 64', terms: [1, 8, 27, 64].map((n) => t(n)), says: 'the gaps: 7, 19, 37' },
  {
    id: 'twins', group: 'Which numbers', name: 'Twin primes up to 73', terms: [3, 5, 7, 11, 13, 17, 19, 29, 31, 41, 43, 59, 61, 71, 73].map((n) => t(n)),
    says: 'pairs of primes 2 apart',
  },
  { id: 'powers3', group: 'Which numbers', name: 'Powers of 3: 1 to 81', terms: [1, 3, 9, 27, 81].map((n) => t(n)), says: 'each tripled' },
  {
    id: 'sum-squares', group: 'Which numbers', name: 'Primes 5, 13, 17, 29 … 61', terms: [5, 13, 17, 29, 37, 41, 53, 61].map((n) => t(n)),
    says: 'each a sum of two squares',
  },
  { id: 'odd15', group: 'Which numbers', name: 'Odd numbers 1 to 15', terms: range(0, 7).map((k) => t(2 * k + 1)), says: 'spikes at 0° and 180°, opposite ways' },

  { id: 'binomial', group: 'Polynomials', name: '(1 + z)²', terms: [t(0, 1), t(1, 2), t(2, 1)] },
  {
    id: 'binomial3', group: 'Polynomials', name: '(1 + z)³', terms: [t(0, 1), t(1, 3), t(2, 3), t(3, 1)],
    says: 'amounts 1, 3, 3, 1: pit at 180°',
  },
  {
    id: 'binomial-minus', group: 'Polynomials', name: '(1 − z)²', terms: [t(0, 1), t(1, -2), t(2, 1)],
    says: 'amounts 1, −2, 1: pit at 0°',
  },
  { id: 'cyclo3', group: 'Polynomials', name: '1 + z + z²', terms: [t(0), t(1), t(2)], says: 'pits at 120° and 240°' },
  { id: 'roots3', group: 'Polynomials', name: 'z³ − 1', terms: [t(0, -1), t(3, 1)], says: 'pits at 0°, 120° and 240°' },

  ...scenes(),
  ...RING_SCENES,
  ...SPREAD_SCENES,
  ...TEASERS,
];

/* ---------------- scenes (SPEC.md section 39) ---------------- */

/** amount × pattern n. */
/* (function declarations: PRESETS above is built before the lines below run) */
function w(n: number, amount: number | Pair = 1): PresetTerm { return { n, m: 0, amount }; }

/** An amount of length `a` with direction `deg` (taken within 360°), exactly as a row shows it. */
function turned(deg: number, a = 1): Pair {
  return toRow(scale(cis(deg % 360), a));
}

function scenes(): Preset[] {
  const s = (id: string, name: string, says: string, terms: PresetTerm[], scene: PresetScene): Preset =>
    ({ id, name, says, terms, scene });
  return [
    // the donut
    // every pattern starting together at 0°, and the same twelve each turned first by n × n × 15°. At ¼
    // each (not 1): relief holds length − 1 within ±1.5, and at 1 each the smeared one is longer than
    // 2.5 over most of the donut, so its ripple would be cut flat; ¼ keeps both true and comparable
    s('d-spike', 'Spike', '1 to 12 at ¼, all in step', range(1, 12).map((n) => w(n, 0.25)),
      { shape: 'donut', paint: 'length', relief: 'length', reliefSize: 3 }),
    s('d-smeared', 'Spike, smeared', 'the same, each turned by n² × 15°', range(1, 12).map((n) => w(n, turned(n * n * 15, 0.25))),
      { shape: 'donut', paint: 'length', relief: 'length', reliefSize: 3 }),
    s('d-lobes', 'Three swellings', '3 round the hole, relief x', [w(3)], { shape: 'donut', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('d-beat', 'Swollen on one side', '10 and 11, relief length', [w(10), w(11)], { shape: 'donut', relief: 'length', reliefSize: 3 }),
    // the list Run on Smear leaves after 3 seconds (15° a second: pattern n turned by n² × 45°)
    s('d-copies', 'Spike, four copies', 'Spike after Run on Smear, 3 s', range(1, 12).map((n) => w(n, turned(n * n * 45, 0.25))),
      { shape: 'donut', paint: 'length', relief: 'length', reliefSize: 3 }),
    // round 11 (SPEC section 56): wilder scenes
    // a square wave of 4 round the hole: four pink bands and four blue
    s('d-life', 'Life ring', 'square wave of 4, paint x', [w(4, 1), w(12, 0.33), w(20, 0.2)],
      { shape: 'donut', paint: 'x' }),
    s('d-beads', 'String of beads', '12 round the hole, relief x', [w(12)], { shape: 'donut', paint: 'x', relief: 'x', reliefSize: 3 }),
    // relief by direction (SPEC section 55): height is the direction, so a pattern is a ramp that climbs
    // a storey and drops down a wall
    s('d-saw', 'Saw teeth', '8 round the hole, relief direction', [w(8)], { shape: 'donut', relief: 'direction', reliefSize: 3 }),

    // the tube
    s('t-flutes', 'Fluted column', '12 round the tube, relief x', [w(12)], { shape: 'tube', paint: 'x', relief: 'x', reliefSize: 2 }),
    s('t-ratchet', 'Ratchet', '6 round the tube, relief direction', [w(6)], { shape: 'tube', relief: 'direction', reliefSize: 3 }),

    // the disc and the saddles
    s('c-saddle', 'Saddle from 2', 'pattern 2 on the disc, relief x', [w(2)], { shape: 'disc', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('c-monkey', 'Three dips', 'pattern 3 on the disc, relief x', [w(3)], { shape: 'disc', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('c-crimp', 'Crimped rim', 'pattern 12 on the disc, relief x', [w(12)], { shape: 'disc', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('c-flower', 'Five petals', 'patterns 0 and 5, relief length', [w(0), w(5)], { shape: 'disc', relief: 'length', reliefSize: 3 }),
    s('c-instep', 'Six in step', '1 to 6 at ½, relief length', range(1, 6).map((n) => w(n, 0.5)),
      { shape: 'disc', paint: 'length', relief: 'length', reliefSize: 3 }),
    // Scramble's code (core/ops.ts scrambleTurn): pattern n turned by 15° × (n² mod 23)
    s('c-scrambled', 'Six, scrambled', '1 to 6 at ½, after Scramble', range(1, 6).map((n) => w(n, turned(15 * ((n * n) % 23), 0.5))),
      { shape: 'disc', paint: 'length', relief: 'length', reliefSize: 3 }),
    s('c-ramp', 'Spiral ramp', 'pattern 1, relief direction', [w(1)], { shape: 'disc', relief: 'direction', reliefSize: 3 }),
    s('c-ramp2', 'Double ramp', 'pattern 2, relief direction, contours', [w(2)], { shape: 'disc', relief: 'direction', reliefSize: 3, contours: true }),
    s('c-fan', 'Fan blades', 'pattern 6, relief direction', [w(6)], { shape: 'disc', relief: 'direction', reliefSize: 3 }),

    // the sphere
    s('p-slid', 'Slid sideways', 'pattern 1, relief x', [w(1)], { shape: 'sphere', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('p-three', 'Three-cornered ball', 'pattern 3, relief x', [w(3)], { shape: 'sphere', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('p-ribs', 'Ribbed ball', 'pattern 8, relief x', [w(8)], { shape: 'sphere', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('p-squash', 'Squashed ball', 'pattern 3, relief length', [w(3)], { shape: 'sphere', relief: 'length', reliefSize: 3 }),
    s('p-beach', 'Beach ball', 'pattern 3, paint x', [w(3)], { shape: 'sphere', paint: 'x' }),

    // the Möbius strip (relief makes it a band: SPEC section 32)
    s('m-links', 'Six links', 'pattern 3, relief x', [w(3)], { shape: 'mobius', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('m-wedge', 'Bow-tie band', 'the half number 2.5, relief length', [w(2.5)], { shape: 'mobius', relief: 'length', reliefSize: 3 }),
    s('m-halfwhole', 'Half and whole', '1 and 2.5, relief length', [w(1), w(2.5)], { shape: 'mobius', relief: 'length', reliefSize: 3 }),
    s('m-bows', 'Three bows', 'the half number 1.5, relief x', [w(1.5)], { shape: 'mobius', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('m-twice', 'Twice round', 'the half number 0.5', [w(0.5)], { shape: 'mobius' }),
    s('m-ruff', 'Frilly collar', 'the half number 7.5, relief x', [w(7.5)], { shape: 'mobius', paint: 'x', relief: 'x', reliefSize: 3 }),

    // round 12 (SPEC 57.5): wilder, every shape, the ones under "More" too
    s('d-pumpkin', 'Pumpkin', '0 and 8 round the hole, relief length', [w(8), w(0)], { shape: 'donut', paint: 'y', relief: 'length', reliefSize: 3 }),
    s('d-roll', 'Rolling wave', 'saw of three; Run on Shift rolls it', [w(1, 1), w(2, 0.5), w(3, 0.33)],
      { shape: 'donut', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('o-fan', 'Folded fan', 'pattern 6 on the conoid, relief x', [w(6)], { shape: 'conoid', paint: 'x', relief: 'x', reliefSize: 3 }),
    s('o-hood', 'Pleated hood', 'pattern 2 on the conoid, contours', [w(2)], { shape: 'conoid', paint: 'x', contours: true }),
    s('a-saddle4', 'Saddle, four ways', 'pattern 2 on the saddle, Four at once', [w(2)], { shape: 'saddle', paintAll: true }),
    s('p-tennis', 'Tennis ball', 'pattern 2, paint x, contours', [w(2)], { shape: 'sphere', paint: 'x', contours: true }),
    s('p-swirl', 'Swirled ball', 'pattern 4, relief direction, contours', [w(4)], { shape: 'sphere', relief: 'direction', reliefSize: 3, contours: true }),
    s('m-stairs', 'Möbius staircase', 'the half number 2.5, relief direction', [w(2.5)], { shape: 'mobius', relief: 'direction', reliefSize: 3, contours: true }),

    // round 13 (SPEC 61.1): fun ones, kept from a contact sheet of 27 (the ring scenes are in
    // presets-rings.ts, the brain teasers in presets-teasers.ts)
    s('s-roof', 'Sawtooth roof', '3 across, relief direction', [w(3)], { shape: 'sheet', relief: 'direction', reliefSize: 3, probe: { u: 0.08, v: 0.92 } }),
    // pattern 12 on the sphere fades as (sin T)^12: only a band round the equator keeps its length, so
    // relief Length pulls the rest in
    s('p-saucer', 'Flying saucer', 'pattern 12, relief length', [w(12)], { shape: 'sphere', paint: 'length', relief: 'length', reliefSize: 3 }),
    s('h-garlic', 'Garlic bulb', '8 round the hole, relief x', [w(8)], { shape: 'horn', paint: 'x', relief: 'x', reliefSize: 3 }),

    // Riemann's harmonics (the owner, 2026-12-01: "could we intergrate reinmen harmonics"): the rows'
    // numbers are the heights of the first 29 zeros of the zeta function, all there are under 99, to
    // the 2 decimals a row shows. Each is one number smeared as a wave across the sheet, starting at
    // 180° (written −0.05); added up, x rises to a ridge where e^(2π × across) is a prime: across 0.110
    // (2), 0.175 (3), 0.256 (5), 0.309 (7), 0.382 (11), 0.408 (13) …, with lower ridges at 4 and 9 and
    // none at 6, 10, 12 (presets-zeros.test.ts). Starting at 0° the same places are grooves, under the
    // grey mesh and hard to see. The white dot sits on the first ridge. Amount 0.05, so the sum stays
    // within the relief's ±1.5 (it is −1.45 at across 0, where every wave starts together).
    s('s-zeros', 'Riemann’s harmonics', 'Zeta’s 29 zeros; ridges at the primes', ZETA_ZEROS.map((z) => w(z, -0.05)),
      { shape: 'sheet', paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0.11, v: 0.5 } }),
  ];
}

/** The menu's groups of scenes, by the shape they set. */
export type SceneGroup = 'Donut' | 'Tube' | 'Flat sheet' | 'Disc and saddles' | 'Sphere' | 'Möbius strip' | 'Brain teasers';
export const SCENE_GROUPS: SceneGroup[] = ['Donut', 'Tube', 'Flat sheet', 'Disc and saddles', 'Sphere', 'Möbius strip', 'Brain teasers'];
export function sceneGroup(p: Preset): SceneGroup | null {
  if (!p.scene) return null;
  // (SPEC 61.2: the teasers have a group of their own at the end of the scenes, whatever the shape)
  if (p.teaser) return 'Brain teasers';
  const f = SHAPES[p.scene.shape].family;
  switch (f) {
    case 'donut': return 'Donut';
    case 'tube': return 'Tube';
    case 'sheet': return 'Flat sheet';
    case 'disc': return 'Disc and saddles';
    case 'sphere': return 'Sphere';
    case 'strip': return 'Möbius strip';
  }
}
export const SCENES: Preset[] = PRESETS.filter((p) => p.scene);

/** The preset's line in the shape's own words ("3 round the tube plus 2 along the tube …"). */
export function presetSays(p: Preset, _shape: { u: { plain: string }; v: { plain: string } }): string | undefined {
  return p.says;
}

export const OPENING_PRESET = 'two-one';

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export function presetAvailable(p: Preset, shape: ShapeId): boolean {
  if (p.scene) return true;
  return !p.only || p.only.includes(SHAPES[shape].family);
}

let seq = 0;
export function newTermId(): string {
  seq += 1;
  return `t${seq}`;
}

/** The list a preset loads: each amount made exactly as its row makes it from the length and the
 *  "starts at" it shows (SPEC 57.3; the values are already those, this only takes off float dust). */
export function presetTerms(p: Preset): Term[] {
  return p.terms.map((pt) => ({
    id: newTermId(), n: pt.n, m: pt.m,
    amount: toRow(typeof pt.amount === 'number' ? { x: pt.amount, y: 0 } : pt.amount),
  }));
}
