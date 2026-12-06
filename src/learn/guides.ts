/* The guides (SPEC.md sections 37 and 51): showing, not asking. A guide is a title and three to six
   steps. A step sets the simulator (shape, list, paint, relief, measure, the white dot, a figure
   brought into view), lights what it is about, and says in one sentence what is on the screen now.
   A step can be one he does himself: press a lit control, or bring the white dot to a ringed place;
   the next step then starts from what that gave (see `Step`).

   The sentence is a template: {name} is filled from `nums`, worked out from the stores AFTER the step
   has been set up (never typed in). A template holds no digits of its own except the two fixed pairs
   "(1, 0)" and "(0, 0)"; learn.test.ts checks that, the word count, and every step's numbers. */

import {
  SHAPES, amountName, countOf, directionOf, fmtDeg, fmtNum, fmtPair, lengthOf, loopRound, presetById,
  smallCircle, storedPair, termPair, walkTurn, writeSum, SHIFT_DEG, type OpId, type Pair, type ShapeInfo, type Term,
  presetTerms, runList, scramble, scrambleTurn, RUN_DEG_PER_S, START_STEP,
} from '../core';
import { pullOnLine, positionsFor } from '../core/pull';
import { markSet, nearestPlace } from '../core/marks';
import { directionValue } from '../shape3d/relief';
import type { State } from '../store';
import { target } from './targets';
import { useLfn } from '../lfn/state';

/** Exactly what the store's applyScene takes. */
export type Scene = Parameters<State['applyScene']>[0];
/** A figure a step brings into view: a dock panel, or one of the two figures under the workbench. */
export type Show = 'pull' | 'measure' | 'position' | 'dash-corkscrew' | 'dash-arrows';
/** The corkscrew's "look from" buttons. */
export type Look = 'corner' | 'front' | 'above' | 'end';

/** What the step reads its numbers from: the main store and the pull panel's number. */
export interface Ctx {
  s: Pick<State, 'shapeId' | 'terms' | 'probe' | 'loop' | 'loopSize' | 'measure' | 'relief' | 'reliefSize'>;
  pullK: number;
}

/** A place on the shape for the white dot, ringed and named (SPEC.md section 51.3). */
export interface Place {
  u: number;
  v: number;
  /** The words beside its ring. */
  name: string;
  /** The first coordinate does not matter here (a pole, the centre of the disc). */
  anyU?: boolean;
}

/**
 * A step (SPEC.md sections 37 and 51). Two kinds:
 * - with a `scene`: Next sets it from scratch (on BASE_SCENE, then `ops`, `pullK`, `walk`);
 * - without one: it starts from the step before as that step leaves it: after its `press`, or with
 *   the white dot at its `reach` place, or (with neither) just as it was. `guide()` links them.
 *
 * `light` names what the step is about (targets.ts ids, one to three), each lit while it shows. A
 * `press` step names one control: the bar shows "Press [name] or [Next]" beside the sentence, pressing
 * that control goes on, and Next presses it for him. A `reach` step names a place: bringing the white dot there goes on,
 * and Next puts it there.
 */
export interface Step {
  /** Set in one go (added to BASE_SCENE). Every scene gives the white dot's place (`probe`). */
  scene?: Scene & { probe: { u: number; v: number } };
  /** Lit while the step shows: one to three targets (targets.ts). */
  light: string[];
  /** One control he presses to go on (targets.ts); Next presses it for him. */
  press?: string;
  /** A place he brings the white dot to, to go on; Next puts it there. */
  reach?: Place;
  /** Other places on the shape ringed and named while the step shows. */
  marks?: Place[];
  /** Set by `guide()`: the step a step with no scene starts from. */
  prev?: Step;
  /** Operations from the list's row of buttons, pressed in this order after the scene. */
  ops?: OpId[];
  /** The number the "Pull a number out" panel pulls. */
  pullK?: number;
  /** The figure brought into view. */
  show?: Show;
  /** With show 'dash-corkscrew': the "look from" button pressed. */
  look?: Look;
  /** Set the loop's marker going round (with measure 'loop'). */
  walk?: boolean;
  /** One sentence, at most 22 words, {name} for each number: what is on the screen now. Nothing
   *  about the press (the bar says "Press [name] or [Next]" apart from it). */
  say: string;
  nums(c: Ctx): Record<string, string>;
}

export interface Guide {
  id: string;
  /** The heading it is listed under; absent: "How the pieces work". */
  group?: GuideGroup;
  title: string;
  steps: Step[];
}

/** Every step starts from this, so a loop or relief left on from before does not hide what it shows. */
export const BASE_SCENE: Scene = { measure: 'off', relief: 'none', reliefSize: 1, paint: 'direction', lineAxis: 'u', labels: true };

/* ---------------- helpers for the numbers ---------------- */

/* (single whole numbers only: no guide sets a second number; the guides that did went to
   mothball/src/learn/guides-second-number.ts on 2026-12-01) */
const p = (n: number, amount = 1): Term => ({ id: `guide-${n}-0`, n, m: 0, amount: { x: amount, y: 0 } });
const N = (v: number) => fmtNum(v);
const D = (v: number) => fmtDeg(v);
/** Degrees past 360 kept as they are ("900°", "1080°", "−1080°"). */
const DD = (v: number) => `${fmtNum(v, 1)}°`;
const P = (q: Pair) => fmtPair(q);
const shapeOf = (c: Ctx): ShapeInfo => SHAPES[c.s.shapeId];
const pairAt = (c: Ctx, u: number, v: number) => storedPair(shapeOf(c), c.s.terms, u, v);
const dot = (c: Ctx) => pairAt(c, c.s.probe.u, c.s.probe.v);
/** The i-th row of the list (the order the list shows). */
const row = (c: Ctx, i: number): Term => {
  const t = c.s.terms[i];
  if (!t) throw new Error(`no row ${i} in the list`);
  return t;
};
/** Its whole number, as written. */
const nOf = (c: Ctx, i: number) => N(row(c, i).n);
/** What the i-th row stores at the white dot (amount × pattern). */
const rowAtDot = (c: Ctx, i: number) => termPair(shapeOf(c), row(c, i), c.s.probe.u, c.s.probe.v);
/** Its amount, as the list writes it: "2", or "length 3 at 90°". */
const amt = (c: Ctx, i: number) => amountName(row(c, i).amount);
/** "1, 3, 5 and 7" */
export const andList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** The total turn once round the hole (the first coordinate) through the white dot. */
const turnRound = (c: Ctx) => walkTurn(shapeOf(c), c.s.terms, loopRound(shapeOf(c), c.s.probe, 'u')).total;
/** The total turn round the measure's small circle about the white dot. */
const turnCircle = (c: Ctx) => walkTurn(shapeOf(c), c.s.terms, smallCircle(shapeOf(c), c.s.probe, c.s.loopSize)).total;
/** The patterns storing (1, 0) at the white dot, by the same lookup as the Multiplicity paint. */
function storingHere(c: Ctx): number[] {
  const shape = shapeOf(c);
  const t = (c.s.probe.u - shape.u.min) / (shape.u.max - shape.u.min);
  return nearestPlace(markSet(shape, c.s.terms), t, 1.5 / 360)?.ns ?? [];
}
/** Pull a number out along the line through the white dot (the panel's "every position"). */
const pulled = (c: Ctx) => pullOnLine(shapeOf(c), c.s.terms, 'u', c.s.probe.v, c.pullK, positionsFor(c.s.terms, c.pullK, 'u')).average;
/** a ÷ b for pairs (what an amount was multiplied by). */
const div = (a: Pair, b: Pair): Pair => {
  const d = b.x * b.x + b.y * b.y;
  return { x: (a.x * b.x + a.y * b.y) / d, y: (a.y * b.x - a.x * b.y) / d };
};

/* ---------------- shared lists ---------------- */

const TWO_ONE = [p(1, 2), p(3, 1)];
const SQUARE = presetById('square')!;
/** A preset's amount as a plain number (the square wave's are; a scene's may be a pair, section 39). */
const plain = (a: number | { x: number; y: number }): number => (typeof a === 'number' ? a : a.x);
const squareTerms = (keep: number[]) => SQUARE.terms.filter((t) => keep.includes(t.n)).map((t) => p(t.n, plain(t.amount)));
const squareAmount = (n: number) => plain(SQUARE.terms.find((t) => t.n === n)!.amount);
/** What pattern n of the square wave preset adds to y at the white dot. */
const squareAdds = (c: Ctx, n: number) => termPair(shapeOf(c), p(n, squareAmount(n)), c.s.probe.u, c.s.probe.v).y;
/** The pattern taken out last: the smallest of the preset's patterns no longer in the list (they go
 *  out from the top, 7 first). */
const squareOut = (c: Ctx) => Math.min(...SQUARE.terms.map((t) => t.n).filter((n) => !c.s.terms.some((t) => t.n === n)));
/** The square wave's numbers for a step that has just taken one pattern out. */
const squareStep = (c: Ctx) => {
  const n = squareOut(c), y = dot(c).y, d = squareAdds(c, n);
  return { n: N(n), A: D(c.s.probe.u), y0: N(y + d), y: N(y), d: N(d), one: nOf(c, 0) };
};
const ONE_TO_SIX = [1, 2, 3, 4, 5, 6].map((n) => p(n));
const DONUT_B = 108;

/** The x of the pair at the white dot under a few angles round the edge of the disc. */
const edgeX = (c: Ctx, A: number) => pairAt(c, A, 1).x;
/** How many times x goes up and back down once round the disc's edge (its highs). */
function highsRound(c: Ctx): number {
  const K = 720;
  let highs = 0;
  for (let i = 0; i < K; i++) {
    const a = edgeX(c, ((i - 1) * 360) / K), b = edgeX(c, (i * 360) / K), d = edgeX(c, ((i + 1) * 360) / K);
    if (b > a && b >= d) highs += 1;
  }
  return highs;
}

/* ---------------- helpers for the famous things (SPEC.md section 47) ---------------- */

/** The places round the hole, on the white dot's line, where the length is a high taller than half
 *  the longest: the copies of a spike. Every 0.1°. */
function tallPlaces(c: Ctx): { A: number; L: number }[] {
  const L = (A: number) => lengthOf(pairAt(c, A, c.s.probe.v));
  const K = 3600;
  const ls = Array.from({ length: K }, (_, i) => L((i * 360) / K));
  const most = Math.max(...ls);
  const out: { A: number; L: number }[] = [];
  for (let i = 0; i < K; i++) {
    const a = ls[(i + K - 1) % K]!, b = ls[i]!, d = ls[(i + 1) % K]!;
    if (b > a && b >= d && b > most / 2) out.push({ A: (i * 360) / K, L: b });
  }
  return out;
}
/** The longest stored pair round the hole (the list's whole numbers only go round the hole here), every 0.1°. */
function longestRound(shape: ShapeInfo, terms: Term[], v: number): { A: number; L: number } {
  let best = { A: 0, L: -1 };
  for (let i = 0; i < 3600; i++) {
    const A = i / 10, L = lengthOf(storedPair(shape, terms, A, v));
    if (L > best.L + 1e-9) best = { A, L };
  }
  return best;
}
/** Of the places, the one nearest the front of the opening view (270° round the hole), for the white dot. */
const nearFront = (As: number[]): number => As.reduce((b, A) => (Math.abs(((A - 270 + 540) % 360) - 180) < Math.abs(((b - 270 + 540) % 360) - 180) ? A : b));

/** Run on Smear, stopped after `s` seconds: the list the run had reached then (SPEC 41). */
const SPIKE = presetTerms(presetById('d-spike')!);
const spikeAfter = (s: number): Term[] => runList(SPIKE, 'smear', s * RUN_DEG_PER_S.smear);
const spikeDot = (s: number) => {
  const sc = { shapeId: 'donut' as const, terms: spikeAfter(s), probe: { u: 0, v: DONUT_B } };
  const c: Ctx = { s: { ...sc, loop: 'u', loopSize: 0.3, measure: 'off', relief: 'length', reliefSize: 3 }, pullK: 0 };
  return { u: nearFront(tallPlaces(c).map((p) => p.A)), v: DONUT_B };
};
const spikeStep = (s: number, light: string[], say: string, nums: (c: Ctx, s: number) => Record<string, string>): Step => ({
  scene: { shapeId: 'donut', terms: spikeAfter(s), paint: 'length', relief: 'length', reliefSize: 3, probe: spikeDot(s) },
  light, say, nums: (c) => nums(c, s),
});
const placesOf = (c: Ctx) => andList(tallPlaces(c).map((p) => D(p.A)));

/** The 25 primes up to 97, as the preset has them. */
const PRIMES = presetTerms(presetById('primes97')!);
const longestAt = (ts: Term[]) => ({ u: longestRound(SHAPES.donut, ts, DONUT_B).A, v: DONUT_B });
const longestNow = (c: Ctx) => longestRound(shapeOf(c), c.s.terms, c.s.probe.v);
/** Smear's step is 15°; 360 ÷ 15 = 24 of them make a whole round. */
const ROUND_STEPS = 360 / START_STEP;

/** The white dot for the triangles: the angle whose pair is (3 ÷ 5, 4 ÷ 5). */
const TRIPLE = { a: 3, b: 4, c: 5 };
const TRI_A = (Math.atan2(TRIPLE.b, TRIPLE.a) * 180) / Math.PI;
/** (a + b·i)ⁿ in whole numbers, worked out exactly, and cⁿ under it. */
function tripleOf(n: number): { a: number; b: number; c: number } {
  let x = 1, y = 0;
  for (let i = 0; i < n; i++) [x, y] = [x * TRIPLE.a - y * TRIPLE.b, x * TRIPLE.b + y * TRIPLE.a];
  return { a: x, b: y, c: TRIPLE.c ** n };
}
/** The triangles' numbers for the step's pattern (the list's one row). */
const triNums = (c: Ctx): Record<string, string> => {
  const k = row(c, 0).n, w = tripleOf(k);
  return {
    n: N(k), A: D(c.s.probe.u), a: String(w.a).replace('-', '−'), b: String(w.b).replace('-', '−'), c: String(w.c),
    chk: `${Math.abs(w.a)}² + ${Math.abs(w.b)}² = ${w.c}²`,
  };
};
const triStep = (n: number, say: string, extra: (c: Ctx) => Record<string, string> = () => ({})): Step => ({
  scene: { shapeId: 'donut', terms: [p(n)], probe: { u: TRI_A, v: DONUT_B } }, show: 'position', say, light: ['read:pair', 'dot'],
  nums: (c) => {
    const k = row(c, 0).n, w = tripleOf(k), q = dot(c);
    return {
      n: N(k), A: D(c.s.probe.u), x: N(q.x), y: N(q.y), a: String(w.a).replace('-', '−'), b: String(w.b).replace('-', '−'), c: String(w.c),
      chk: `${Math.abs(w.a)}² + ${Math.abs(w.b)}² = ${w.c}²`, ...extra(c),
    };
  },
});

/* ---------------- the guides ---------------- */

/** The group a guide is listed under in the menu (SPEC.md section 47: "Famous things" first). */
export type GuideGroup = 'Make something' | 'Famous things' | 'How the pieces work';
export const GUIDE_GROUPS: GuideGroup[] = ['Make something', 'Famous things', 'How the pieces work'];
export const guideGroup = (g: Guide): GuideGroup => g.group ?? 'How the pieces work';

/** The words beside the ring of a place he brings the white dot to. */
const HERE = 'bring the white dot here';
const at = (u: number, v: number, anyU = false): Place => (anyU ? { u, v, name: HERE, anyU } : { u, v, name: HERE });

/** Link a guide's steps: a step with no scene starts from the one before. Its figure in view stays
 *  the one before's unless it names its own; a "look from" press gives its view. */
function guide(g: Guide): Guide {
  g.steps.forEach((s, i) => {
    if (s.scene) return;
    const prev = g.steps[i - 1];
    if (!prev) throw new Error(`${g.id}: the first step needs a scene`);
    s.prev = prev;
    s.show ??= prev.show;
    const pressLook = prev.press?.startsWith('look:') ? (prev.press.slice(5) as Look) : undefined;
    s.look ??= pressLook ?? prev.look;
  });
  return g;
}


/* ---------------- "Make something" (SPEC.md section 51.6): recipes he presses through ---------------- */

/** A plain page to start a recipe from: an empty list on the shape, the white dot at `probe`. */
const blank = (shapeId: Scene['shapeId'], probe: { u: number; v: number }, extra: Partial<Scene> = {}): Step['scene'] => ({ shapeId, terms: [], probe, ...extra });
/** The list's whole numbers, "4, 5 and 6". */
const nsOf = (c: Ctx) => andList(c.s.terms.map((t) => N(t.n)));
/** The amounts, "0.5, 1 and 0.5". */
const amtsOf = (c: Ctx) => andList(c.s.terms.map((t) => N(lengthOf(t.amount))));
/** The lowest and highest length on the white dot's line round the hole, every 0.5°. */
function lenRange(c: Ctx): { lo: number; hi: number } {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 720; i++) { const L = lengthOf(pairAt(c, i / 2, c.s.probe.v)); lo = Math.min(lo, L); hi = Math.max(hi, L); }
  return { lo, hi };
}
/** How many times the length rises and falls once round the hole on the white dot's line. */
const swells = (c: Ctx) => tallPlaces(c).length;
/** The pits of a disc list of two rows, pattern k and pattern 0: where a_k·z^k = −a_0. */
function pitsTwo(c: Ctx): { r: number; As: number[] } {
  const k = c.s.terms.find((t) => t.n !== 0)!, z = c.s.terms.find((t) => t.n === 0)!;
  const w = div({ x: -z.amount.x, y: -z.amount.y }, k.amount);
  const r = Math.pow(lengthOf(w), 1 / k.n), a0 = directionOf(w) ?? 0;
  return { r, As: Array.from({ length: k.n }, (_, j) => ((a0 + 360 * j) / k.n) % 360) };
}
/** The count round a small loop about a place: how many times the direction goes round. */
const countAt = (c: Ctx, p: { u: number; v: number }) => countOf(walkTurn(shapeOf(c), c.s.terms, smallCircle(shapeOf(c), p, 0.1)).total);
/** "once", "2 times" */
const times = (k: number) => (k === 1 ? 'once' : `${N(k)} times`);
const EMPTY = 'An empty {noun}: every position stores (0, 0).';
const nounOf = (c: Ctx) => ({ noun: shapeOf(c).noun });
/** Code ÷ q on the list: how many rows point each way after it. */
function codeSides(c: Ctx): { q: number; r1: number; r3: number; n1: number; n3: number; d1: string; d3: string } {
  const q = useLfn.getState().q;
  const at0 = c.s.terms.filter((t) => Math.abs((directionOf(t.amount) ?? 0) % 360) < 1e-6).length;
  const at180 = c.s.terms.filter((t) => Math.abs((directionOf(t.amount) ?? 0) - 180) < 1e-6).length;
  return { q, r1: 1, r3: q - 1, n1: at0, n3: at180, d1: D(0), d3: D(180) };
}

const MAKE: Guide[] = [
  guide({
    id: 'beats', group: 'Make something', title: 'Beats from two near numbers',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }, { paint: 'length' }), press: 'chip:5', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:6', light: ['list', 'read:length'], say: 'Pattern {a} alone: length {L} everywhere, one flat colour.', nums: (c) => ({ a: nOf(c, 0), L: N(lengthOf(dot(c))) }) },
      {
        press: 'remove:5', light: ['dot', 'read:length'],
        say: 'Patterns {a} and {b}: the length rises and falls between {lo} and {hi}, {k} round the hole.',
        nums: (c) => { const r = lenRange(c); return { a: nOf(c, 0), b: nOf(c, 1), lo: N(r.lo), hi: N(r.hi), k: times(swells(c)) }; },
      },
      { press: 'chip:4', light: ['list'], say: 'Pattern {a} alone again: flat, length {L}.', nums: (c) => ({ a: nOf(c, 0), L: N(lengthOf(dot(c))) }) },
      {
        light: ['dot', 'read:length'],
        say: 'Patterns {a} and {b}, {d} apart: the length rises and falls {k} round the hole. Usual name: beats.',
        nums: (c) => ({ a: nOf(c, 0), b: nOf(c, 1), d: N(Math.abs(row(c, 0).n - row(c, 1).n)), k: times(swells(c)) }),
      },
    ],
  }),
  guide({
    id: 'am', group: 'Make something', title: 'A carrier and two side bands',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }, { paint: 'length' }), press: 'chip:3', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:4', light: ['list'], say: 'Pattern {a}: length {L} everywhere.', nums: (c) => ({ a: nOf(c, 0), L: N(lengthOf(dot(c))) }) },
      { press: 'chip:5', light: ['list', 'read:length'], say: 'Patterns {ns}: the length rises and falls {k} round the hole.', nums: (c) => ({ ns: nsOf(c), k: times(swells(c)) }) },
      { press: 'amt-:3', light: ['list', 'read:length'], say: 'Patterns {ns}, amounts {as}: at {A} the length is {L}.', nums: (c) => ({ ns: nsOf(c), as: amtsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }) },
      { press: 'amt-:5', light: ['list', 'read:length'], say: 'Amounts {as}: at {A} the length is now {L}.', nums: (c) => ({ as: amtsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }) },
      {
        press: 'op:times1', light: ['dot', 'read:length'],
        say: 'Amounts {as}: length = {one} + cos A, {L0} at {A0} and {L1} at {A1}.',
        nums: (c) => ({ as: amtsOf(c), one: N(lengthOf(row(c, 1).amount)), L0: N(lengthOf(pairAt(c, 0, c.s.probe.v))), A0: D(0), L1: N(lengthOf(pairAt(c, 180, c.s.probe.v))), A1: D(180) }),
      },
      {
        light: ['list', 'read:length'],
        say: 'Every number up by one: carrier {n}, side bands {a} and {b}; the swell stays at {A}. Usual name: amplitude modulation.',
        nums: (c) => ({ n: nOf(c, 1), a: nOf(c, 0), b: nOf(c, 2), A: D(longestNow(c).A) }),
      },
    ],
  }),
  guide({
    id: 'chord', group: 'Make something', title: 'A major chord from three numbers',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }), press: 'chip:4', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:5', light: ['list'], say: 'Pattern {a}: the colours run {k} through the wheel once round the hole.', nums: (c) => ({ a: nOf(c, 0), k: times(row(c, 0).n) }) },
      { press: 'chip:6', light: ['list', 'read:length'], say: 'Patterns {ns}: at {A} both point the same way, length {L}.', nums: (c) => ({ ns: nsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }) },
      {
        show: 'dash-corkscrew', look: 'front', light: ['fig:corkscrew'],
        say: 'Patterns {ns}, y along the line: all three meet again at {A}, length {L}. Usual name: a major triad.',
        nums: (c) => ({ ns: nsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }),
      },
    ],
  }),
  guide({
    id: 'octave-fifth', group: 'Make something', title: 'An octave, then a fifth',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }, { paint: 'length' }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:2', light: ['list'], say: 'Pattern {a}: length {L} everywhere.', nums: (c) => ({ a: nOf(c, 0), L: N(lengthOf(dot(c))) }) },
      { press: 'remove:1', light: ['list', 'read:length'], say: 'Patterns {a} and {b}, {b} to {a}: the length rises and falls {k} round the hole.', nums: (c) => ({ a: nOf(c, 0), b: nOf(c, 1), k: times(swells(c)) }) },
      { press: 'chip:3', light: ['list'], say: 'Pattern {a} alone: flat again.', nums: (c) => ({ a: nOf(c, 0) }) },
      {
        light: ['list', 'read:length'],
        say: 'Patterns {a} and {b}, {b} to {a}: it rises and falls {k} round the hole. Usual names: octave, then fifth.',
        nums: (c) => ({ a: nOf(c, 0), b: nOf(c, 1), k: times(swells(c)) }),
      },
    ],
  }),
  guide({
    id: 'in-step', group: 'Make something', title: 'One spike from six in step',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }, { paint: 'length' }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:2', light: ['list'], say: 'Pattern {a}: length {L} everywhere.', nums: (c) => ({ a: nOf(c, 0), L: N(lengthOf(dot(c))) }) },
      ...[3, 4, 5, 6].map((n): Step => ({ press: `chip:${n}`, light: ['list', 'read:length'], say: 'Patterns {ns}: at {A} they add up to length {L}.', nums: (c) => ({ ns: nsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }) })),
      { press: 'op:scramble', light: ['list', 'read:length'], say: 'Patterns {ns}, all in step: at {A} length {L}, the longest.', nums: (c) => ({ ns: nsOf(c), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }) },
      { press: 'op:instep', light: ['list', 'read:length'], say: 'Scrambled: the same amounts, but the longest pair falls to {L}, at {A}.', nums: (c) => ({ L: N(longestNow(c).L), A: D(longestNow(c).A) }) },
      {
        light: ['dot', 'read:length'],
        say: 'In step again: at {A} the {k} patterns add up to length {L}. Usual name: constructive interference.',
        nums: (c) => ({ A: D(c.s.probe.u), k: N(c.s.terms.length), L: N(lengthOf(dot(c))) }),
      },
    ],
  }),
  guide({
    id: 'double-pit', group: 'Make something', title: 'Two pits slid into one',
    steps: [
      { scene: blank('disc', { u: 64, v: 0.7 }), press: 'chip:2', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:0', light: ['list'], say: 'Pattern {a} on the disc: one pit at the centre, count {w} round it.', nums: (c) => ({ a: nOf(c, 0), w: N(countAt(c, { u: 0, v: 0 })) }) },
      {
        press: 'amt-:0', light: ['list'],
        say: 'Patterns {a} and {b}: two pits, {r} out from the centre, at {A1} and {A2}.',
        nums: (c) => { const p = pitsTwo(c); return { a: nOf(c, 0), b: nOf(c, 1), r: N(p.r), A1: D(p.As[0]!), A2: D(p.As[1]!) }; },
      },
      {
        press: 'contours', light: ['list'],
        say: 'Amount {x}: the pits move in to {r}, at {A1} and {A2}.',
        nums: (c) => { const p = pitsTwo(c); return { x: N(lengthOf(row(c, 1).amount)), r: N(p.r), A1: D(p.As[0]!), A2: D(p.As[1]!) }; },
      },
      {
        press: 'amt-:0', light: ['list'],
        say: 'With Contours, every direction line runs into each pit once: count {w} round each.',
        nums: (c) => { const p = pitsTwo(c); return { w: N(countAt(c, { u: p.As[0]!, v: p.r })) }; },
      },
      {
        light: ['list'],
        say: 'Amount {x}: one pit at the centre, every direction line runs into it twice, count {w}. Usual name: a double root.',
        nums: (c) => ({ x: N(lengthOf(row(c, 1).amount)), w: N(countAt(c, { u: 0, v: 0 })) }),
      },
    ],
  }),
  guide({
    id: 'five-pits', group: 'Make something', title: 'Five pits in a ring',
    steps: [
      { scene: blank('disc', { u: 64, v: 0.7 }), press: 'chip:0', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:5', light: ['list'], say: 'Pattern {a} on the disc: it stores {q} everywhere.', nums: (c) => ({ a: nOf(c, 0), q: P(rowAtDot(c, 0)) }) },
      {
        press: 'paint:length', light: ['list'],
        say: 'Patterns {a} and {b}: {k} pits round the edge, at {As}.',
        nums: (c) => { const p = pitsTwo(c); return { a: nOf(c, 0), b: nOf(c, 1), k: N(p.As.length), As: andList(p.As.map(D)) }; },
      },
      { press: 'relief:length', light: ['list'], say: 'Painted by length: dark at the {k} pits, brightest between them.', nums: (c) => ({ k: N(pitsTwo(c).As.length) }) },
      { light: ['list'], say: 'Raised by length: {k} petals between the pits. Usual name: the fifth roots of {m1}.', nums: (c) => ({ k: N(pitsTwo(c).As.length), m1: N(-lengthOf(row(c, 0).amount)) }) },
    ],
  }),
  guide({
    id: 'primes-race', group: 'Make something', title: 'The prime number race',
    steps: [
      { scene: blank('donut', { u: 0, v: DONUT_B }), press: 'open:presets', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'preset:primes97', light: ['list'], say: 'The Presets menu: ready-made lists.', nums: () => ({}) },
      {
        press: 'code', light: ['list', 'read:pair'],
        say: 'The {k} primes up to {top}, all in step: at {A} the pair is {q}.',
        nums: (c) => ({ k: N(c.s.terms.length), top: nOf(c, c.s.terms.length - 1), A: D(c.s.probe.u), q: P(dot(c)) }),
      },
      {
        light: ['list', 'read:pair'],
        say: 'Code ÷ {q}: {n1} primes leave {r1} and point at {d1}; {n3} leave {r3} and point at {d3}.',
        nums: (c) => { const k = codeSides(c); return { q: N(k.q), n1: N(k.n1), r1: N(k.r1), d1: k.d1, n3: N(k.n3), r3: N(k.r3), d3: k.d3 }; },
      },
      {
        light: ['read:pair', 'dot'],
        say: 'At {A} the pair is {p}: the primes leaving {r3} lead, {n3} to {n1}. Usual name: Chebyshev’s bias.',
        nums: (c) => { const k = codeSides(c); return { A: D(c.s.probe.u), p: P(dot(c)), r3: N(k.r3), n3: N(k.n3), n1: N(k.n1) }; },
      },
    ],
  }),
  guide({
    id: 'four-paints', group: 'Make something', title: 'One list, four paints',
    steps: [
      { scene: blank('donut', { u: 64, v: DONUT_B }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'chip:3', light: ['list'], say: 'Pattern {a}: the colours run once through the wheel round the hole.', nums: (c) => ({ a: nOf(c, 0) }) },
      { press: 'four', light: ['list', 'read:pair'], say: '{list}: at {A} the pair is {q}.', nums: (c) => ({ list: writeSum(shapeOf(c), c.s.terms), A: D(c.s.probe.u), q: P(dot(c)) }) },
      { light: ['fig:shape'], say: 'Four at once: patterns {ns} painted by direction, x, y and length, side by side. Usual name: small multiples.', nums: (c) => ({ ns: nsOf(c) }) },
    ],
  }),
  guide({
    id: 'phase', group: 'Make something', title: 'Turning a pattern: a phase shift',
    steps: [
      { scene: blank('donut', { u: 40, v: DONUT_B }), press: 'chip:3', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'start+:3', light: ['list', 'read:direction'], say: 'Pattern {n}: at {A} the pair points at {d}.', nums: (c) => ({ n: nOf(c, 0), A: D(c.s.probe.u), d: D(directionOf(dot(c))!) }) },
      { press: 'start+:3', light: ['list', 'read:direction'], say: 'Phase {s}: every position turned by {s}, so at {A} it points at {d}.', nums: (c) => ({ s: D(directionOf(row(c, 0).amount)!), A: D(c.s.probe.u), d: D(directionOf(dot(c))!) }) },
      {
        light: ['list', 'read:direction'],
        say: 'Phase {s}: the whole picture has slid back {b} round the hole. Usual name: a phase shift.',
        nums: (c) => ({ s: D(directionOf(row(c, 0).amount)!), b: DD(directionOf(row(c, 0).amount)! / row(c, 0).n) }),
      },
    ],
  }),
  guide({
    id: 'spokes', group: 'Make something', title: 'Spokes into a pit',
    steps: [
      { scene: blank('disc', { u: 64, v: 0.7 }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'contours', light: ['list'], say: 'Pattern {n} on the disc: one pit at the centre, the colours run once round it.', nums: (c) => ({ n: nOf(c, 0) }) },
      { press: 'labels', light: ['fig:shape'], say: 'With Contours, the direction lines are spokes, every one running into the pit: count {w}.', nums: (c) => ({ w: N(countAt(c, { u: 0, v: 0 })) }) },
      { light: ['fig:shape'], say: 'Labels off: the spokes alone. Usual name: domain colouring, here of one root.', nums: () => ({}) },
    ],
  }),
  guide({
    id: 'hairy-ball', group: 'Make something', title: 'Lines from pole to pole',
    steps: [
      { scene: blank('sphere', { ...SHAPES.sphere.start }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'contours', light: ['list'], say: 'Pattern {n} on the sphere: the colours run once round the equator; both poles store {q}.', nums: (c) => ({ n: nOf(c, 0), q: P(pairAt(c, 0, 0)) }) },
      { press: 'labels', light: ['fig:shape'], say: 'With Contours, every direction line runs from one pole to the other.', nums: () => ({}) },
      { light: ['fig:shape'], say: 'Labels off: hair combed along these lines leaves a tuft at each pole. Usual name: the hairy ball theorem.', nums: () => ({}) },
    ],
  }),
  guide({
    id: 'more-shapes', group: 'Make something', title: 'One pattern on three more shapes',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(2)], probe: { u: 64, v: DONUT_B } }, press: 'open:more', light: ['list'],
        say: 'Pattern {n} on the donut: the colours run {n} times round the hole.', nums: (c) => ({ n: nOf(c, 0) }),
      },
      { press: 'more:conoid', light: ['list'], say: 'The More menu: three more shapes.', nums: () => ({}) },
      { press: 'open:more', light: ['list', 'dot'], say: 'Conoid: pattern {n} again, the same colours; here the surface is {h} high.', nums: (c) => ({ n: nOf(c, 0), h: N(shapeOf(c).point(c.s.probe.u, c.s.probe.v)[2]) }) },
      { press: 'more:conoid3', light: ['list'], say: 'The More menu again.', nums: () => ({}) },
      { press: 'open:more', light: ['list', 'dot'], say: 'Conoid, three folds: still pattern {n}; here the surface is {h} high.', nums: (c) => ({ n: nOf(c, 0), h: N(shapeOf(c).point(c.s.probe.u, c.s.probe.v)[2]) }) },
      { press: 'more:horn', light: ['list'], say: 'The More menu again.', nums: () => ({}) },
      { light: ['list', 'dot'], say: 'Horn torus: pattern {n} round the hole, the tube touching the centre. Usual names: Plücker’s conoid, horn torus.', nums: (c) => ({ n: nOf(c, 0) }) },
    ],
  }),
  // SPEC 55: relief by direction
  guide({
    id: 'spiral-ramp', group: 'Make something', title: 'A spiral ramp round a pit',
    steps: [
      { scene: blank('disc', { u: 64, v: 0.7 }), press: 'chip:1', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'relief:direction', light: ['list'], say: 'Pattern {n} on the disc: the direction goes once round the pit in the middle.', nums: (c) => ({ n: nOf(c, 0) }) },
      {
        press: 'size+', light: ['read:direction', 'dot'],
        say: 'Height is the direction ÷ {full}: the white dot has direction {d}, so it stands {v} of a storey up.',
        nums: (c) => { const q = dot(c); return { full: N(shapeOf(c).u.max), d: D(directionOf(q)!), v: N(directionValue(q.x, q.y)) }; },
      },
      { press: 'size+', light: ['fig:shape'], say: 'Relief size {s}: once round the pit the ramp climbs one whole storey.', nums: (c) => ({ s: N(c.s.reliefSize) }) },
      {
        press: 'contours', light: ['fig:shape'],
        say: 'Relief size {s}. The wall: there the direction passes {full} and starts again at {zero}, a whole storey down.',
        nums: (c) => ({ s: N(c.s.reliefSize), full: DD(shapeOf(c).u.max), zero: D(0) }),
      },
      { press: 'remove:1', light: ['fig:shape'], say: 'Contours: each line is one direction, so it is also one height on the ramp.', nums: () => ({}) },
      { press: 'chip:2', light: ['list'], say: EMPTY, nums: nounOf },
      { press: 'labels', light: ['fig:shape'], say: 'Pattern {n}: two ramps and two walls. The walls that leave a pit are its count, {w}.', nums: (c) => ({ n: nOf(c, 0), w: N(countAt(c, { u: 0, v: 0 })) }) },
      { light: ['fig:shape'], say: 'Labels off: the two ramps alone, each a spiral ramp. Usual name: a helicoid.', nums: () => ({}) },
    ],
  }),
];

export const GUIDES: Guide[] = [
  ...MAKE,
  guide({
    id: 'talbot',
    group: 'Famous things',
    title: 'A spike that breaks up and comes back',
    steps: [
      spikeStep(0, ['list', 'dot'], 'Spike: patterns {a} to {b}, amount {amt} each, all starting at {d0}. At {A} they add up to length {L}.',
        (c) => ({ a: nOf(c, 0), b: nOf(c, c.s.terms.length - 1), amt: N(lengthOf(row(c, 0).amount)), d0: D(directionOf(row(c, 0).amount)!), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) })),
      spikeStep(3, ['dot', 'read:length'], 'After {s} s of Run on Smear: {k} smaller copies, at {places}. At the white dot, length {L}.',
        (c, s) => ({ s: N(s), k: N(tallPlaces(c).length), places: placesOf(c), L: N(lengthOf(dot(c))) })),
      spikeStep(6, ['dot', 'read:length'], 'At {s} s: {k} copies, at {places}, each length {L}: the spike has split in two.',
        (c, s) => ({ s: N(s), k: N(tallPlaces(c).length), places: placesOf(c), L: N(lengthOf(dot(c))) })),
      spikeStep(12, ['dot', 'read:length'], 'At {s} s: one whole spike, half way round at {A}, length {L}. Every odd pattern points the other way.',
        (c, s) => ({ s: N(s), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) })),
      spikeStep(24, ['dot', 'read:length'], 'At {s} s pattern n has gone n × n times round: back at {A}, length {L}. Usual name: Talbot effect.',
        (c, s) => ({ s: N(s), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) })),
    ],
  }),
  guide({
    id: 'primes-smear',
    group: 'Famous things',
    title: 'Smear keeps the primes together',
    steps: [
      {
        scene: { shapeId: 'donut', terms: PRIMES, paint: 'length', probe: longestAt(PRIMES) }, press: 'op:smear', light: ['read:length', 'dot'],
        say: 'The {k} primes up to {top}, all in step: at {A} they add up to length {L}, the longest.',
        nums: (c) => ({ k: N(c.s.terms.length), top: nOf(c, c.s.terms.length - 1), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }),
      },
      {
        light: ['read:length', 'list'],
        say: 'Smeared: pattern n turned by n × n × {d}. The longest pair is still {L}, at {A}.',
        nums: (c) => ({ d: D(START_STEP), L: N(longestNow(c).L), A: D(longestNow(c).A) }),
      },
      {
        press: 'undo', light: ['list'],
        say: '{p} × {p} = {q} × {r} + {one}, as for every prime above {three}: Smear gives them all the same {d}.',
        nums: (c) => {
          const pr = row(c, c.s.terms.length - 1).n;
          return { p: N(pr), q: N(Math.floor((pr * pr) / ROUND_STEPS)), r: N(ROUND_STEPS), one: N((pr * pr) % ROUND_STEPS), three: nOf(c, 1), d: D(START_STEP * ((pr * pr) % ROUND_STEPS)) };
        },
      },
      {
        press: 'op:scramble', light: ['list'],
        say: 'Back in step, as before Smear: at {A} the primes add up to length {L}.',
        nums: (c) => ({ A: D(c.s.probe.u), L: N(lengthOf(dot(c))) }),
      },
      {
        reach: at(longestAt(scramble(PRIMES)).u, DONUT_B), light: ['read:length'],
        say: 'Scrambled: the longest pair falls to {L}, at {A}.',
        nums: (c) => ({ L: N(longestNow(c).L), A: D(longestNow(c).A) }),
      },
      {
        light: ['read:length', 'dot'],
        say: 'Pattern {p} was turned by {t}, not {d}: at {A} the pairs add up to only {L}.',
        nums: (c) => {
          const pr = row(c, c.s.terms.length - 1).n;
          return { p: N(pr), t: D(scrambleTurn(pr)), d: D((START_STEP * pr * pr) % 360), A: D(c.s.probe.u), L: N(lengthOf(dot(c))) };
        },
      },
    ],
  }),
  guide({
    id: 'triples',
    group: 'Famous things',
    title: 'Whole-number triangles',
    steps: [
      { ...triStep(1, 'White dot at {A}: pattern {n} stores ({a} ÷ {c}, {b} ÷ {c}), and {chk}.'), press: 'op:times1' },
      { press: 'op:times1', light: ['read:pair', 'dot'], say: 'Pattern {n} there stores ({a} ÷ {c}, {b} ÷ {c}), and {chk}.', nums: triNums },
      { press: 'op:times1', light: ['read:pair', 'dot'], say: 'Pattern {n} there stores ({a} ÷ {c}, {b} ÷ {c}), and {chk}.', nums: triNums },
      { light: ['read:pair', 'dot'], say: 'Pattern {n}: ({a} ÷ {c}, {b} ÷ {c}), and {chk}. Usual name: Pythagorean triples.', nums: triNums },
    ],
  }),
  guide({
    id: 'one-number',
    title: 'One whole number',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(3)], probe: { u: 40, v: DONUT_B }, loop: 'u' }, reach: at(120, DONUT_B), light: ['dot', 'read:direction'],
        say: 'Pattern {n} alone. At the white dot, {A} round the hole, the stored pair points at {d}: {n} × {A}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), A: D(c.s.probe.u), d: D(directionOf(dot(c))!) }),
      },
      {
        press: 'measure:loop', light: ['read:pair'],
        say: 'At {A} the pair is back at {q}: the colours have run once through the wheel, {n} × {A} = {t}.',
        nums: (c) => ({ A: D(c.s.probe.u), q: P(dot(c)), n: N(c.s.terms[0]!.n), t: DD(c.s.terms[0]!.n * c.s.probe.u) }),
      },
      {
        show: 'measure', press: 'op:mirror', light: ['panel:measure'],
        say: 'Round a loop, once round the hole: the direction turns {total} = {c} × {full}, so the count is {c}.',
        nums: (c) => ({ total: DD(turnRound(c)), c: N(countOf(turnRound(c))), full: DD(shapeOf(c).u.max) }),
      },
      {
        light: ['panel:measure', 'list'],
        say: 'Mirrored to {n}: the colours run the other way round; the loop turns {total}, count {c}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), total: DD(turnRound(c)), c: N(countOf(turnRound(c))) }),
      },
    ],
  }),
  guide({
    id: 'not-whole',
    title: 'A number that is not whole',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(2.5)], probe: { u: 0, v: DONUT_B } }, reach: at(350, DONUT_B), light: ['dot', 'read:pair'],
        say: 'At {A} pattern {n} stores {q0}. Once round, {n} × {full} = {tot} would need {q1} here: the red line.',
        nums: (c) => {
          const n = c.s.terms[0]!.n, sh = shapeOf(c);
          return {
            A: D(c.s.probe.u), n: N(n), q0: P(dot(c)), full: DD(sh.u.max), tot: DD(n * sh.u.max),
            q1: P(sh.pattern(n, 0, sh.u.max, c.s.probe.v)),
          };
        },
      },
      {
        press: 'shape:sheet', light: ['read:pair'],
        say: 'Just before the line, at {A}, the pair is {q}: near {q1}, far from the {q0} just past it.',
        nums: (c) => {
          const n = c.s.terms[0]!.n, sh = shapeOf(c);
          return { A: D(c.s.probe.u), q: P(dot(c)), q1: P(sh.pattern(n, 0, sh.u.max, c.s.probe.v)), q0: P(pairAt(c, sh.u.min, c.s.probe.v)) };
        },
      },
      {
        reach: at(1, 0.6), light: ['dot'],
        say: 'Flat sheet: nothing wraps, so there is no red line. Across {u} the pair is {q}.',
        nums: (c) => ({ u: N(c.s.probe.u), q: P(dot(c)) }),
      },
      {
        press: 'shape:mobius', light: ['read:pair'],
        say: 'At the far edge, across {u}, the pair is {q}, and nothing has to match it.',
        nums: (c) => ({ u: N(c.s.probe.u), q: P(dot(c)) }),
      },
      {
        reach: at(0, 0.7), light: ['dot'],
        say: 'Möbius strip: going once round from across {s} lands across {s1}, on the other side of the middle.',
        nums: (c) => ({ s: N(c.s.probe.v), s1: N(shapeOf(c).v.max - c.s.probe.v) }),
      },
      {
        light: ['read:pair', 'dot'],
        say: 'Once round from across {s0} lands here at {s1}. Needed {need}, stored {got}: it joins up.',
        nums: (c) => {
          const sh = shapeOf(c), n = c.s.terms[0]!.n, s1 = c.s.probe.v, s0 = sh.v.max - s1;
          return { s0: N(s0), s1: N(s1), need: P(sh.pattern(n, 0, sh.u.max, s0)), got: P(dot(c)) };
        },
      },
    ],
  }),
  guide({
    id: 'two-numbers',
    title: 'Two numbers',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(1), p(3)], probe: { u: 30, v: DONUT_B } }, light: ['read:pair', 'dot'],
        say: 'At {A}, pattern {a} stores {qa} and pattern {b} stores {qb}; the position stores their sum, {q}.',
        nums: (c) => ({ A: D(c.s.probe.u), a: nOf(c, 0), b: nOf(c, 1), qa: P(rowAtDot(c, 0)), qb: P(rowAtDot(c, 1)), q: P(dot(c)) }),
      },
      {
        show: 'dash-arrows', light: ['fig:arrows'],
        say: 'The arrows at the white dot: pattern {a}’s arrow, then pattern {b}’s from its tip, ending at {q}.',
        nums: (c) => ({ a: N(c.s.terms[0]!.n), b: N(c.s.terms[1]!.n), q: P(dot(c)) }),
      },
      {
        scene: { shapeId: 'donut', terms: [p(1), p(3)], probe: { u: 0, v: DONUT_B } }, reach: at(90, DONUT_B), light: ['read:pair', 'dot'],
        say: 'At {A} both store {qa}: the sum is {q}, length {L}.',
        nums: (c) => ({ A: D(c.s.probe.u), qa: P(rowAtDot(c, 0)), q: P(dot(c)), L: N(lengthOf(dot(c))) }),
      },
      {
        light: ['read:pair', 'dot'],
        say: 'At {A} they store {qa} and {qb}: the sum is {q}, a pit with no direction.',
        nums: (c) => ({ A: D(c.s.probe.u), qa: P(rowAtDot(c, 0)), qb: P(rowAtDot(c, 1)), q: P(dot(c)) }),
      },
    ],
  }),
  guide({
    id: 'add-cancel',
    title: 'Adding up and cancelling',
    steps: [
      {
        scene: { shapeId: 'donut', terms: TWO_ONE, paint: 'length', probe: { u: 0, v: DONUT_B } }, reach: at(90, DONUT_B), light: ['read:length', 'dot'],
        say: 'Painted by length. At {A} both patterns point the same way: {a} + {b} = {L}.',
        nums: (c) => ({ A: D(c.s.probe.u), a: amt(c, 0), b: amt(c, 1), L: N(lengthOf(dot(c))) }),
      },
      {
        reach: at(180, DONUT_B), light: ['read:length', 'dot'],
        say: 'At {A} they point opposite ways: {a} − {b} = {L}.',
        nums: (c) => ({ A: D(c.s.probe.u), a: amt(c, 0), b: amt(c, 1), L: N(lengthOf(dot(c))) }),
      },
      {
        light: ['read:length', 'dot'],
        say: 'At {A} they point the same way again, both at {d}: length {L}.',
        nums: (c) => ({ A: D(c.s.probe.u), d: D(directionOf(rowAtDot(c, 0))!), L: N(lengthOf(dot(c))) }),
      },
      {
        scene: { shapeId: 'donut', terms: [p(1), p(3)], paint: 'length', probe: { u: 90, v: DONUT_B } }, light: ['list', 'read:length'],
        say: 'Both amounts {a}: at {A} they cancel exactly, {a} − {b} = {L}. A pit: the pair is {q}.',
        nums: (c) => ({ a: amt(c, 0), b: amt(c, 1), A: D(c.s.probe.u), L: N(lengthOf(dot(c))), q: P(dot(c)) }),
      },
    ],
  }),
  guide({
    id: 'standing',
    title: 'A standing wave',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(3), p(-3)], probe: { u: 20, v: DONUT_B } }, press: 'paint:y', light: ['read:pair', 'dot'],
        say: 'Patterns {a} and {b}, equal amounts. At {A} they store {qa} and {qb}: the y parts cancel, sum {q}.',
        nums: (c) => ({ a: nOf(c, 0), b: nOf(c, 1), A: D(c.s.probe.u), qa: P(rowAtDot(c, 0)), qb: P(rowAtDot(c, 1)), q: P(dot(c)) }),
      },
      {
        press: 'paint:x', light: ['read:pair'],
        say: 'Painted by y: one colour all over, because y is {y} at every position, here at {A} too.',
        nums: (c) => {
          let most = 0;
          for (let i = 0; i < 360; i++) for (let j = 0; j < 36; j++) most = Math.max(most, Math.abs(pairAt(c, i, j * 10).y));
          return { y: N(most), A: D(c.s.probe.u) };
        },
      },
      {
        light: ['read:pair', 'dot'],
        say: 'Painted by x: x = {k}·cos({n}·A). At {A} that is {k}·cos({nA}) = {x}.',
        nums: (c) => {
          const k = c.s.terms.reduce((a, t) => a + t.amount.x, 0);
          const n = row(c, 0).n;
          return { k: N(k), n: N(n), A: D(c.s.probe.u), nA: DD(n * c.s.probe.u), x: N(dot(c).x) };
        },
      },
      {
        show: 'dash-corkscrew', look: 'corner', light: ['fig:corkscrew'],
        say: 'The corkscrew does not twist: the pair only swings along x, from {lo} to {hi}, and y stays {y}.',
        nums: (c) => {
          let lo = Infinity, hi = -Infinity, y = 0;
          for (let i = 0; i <= 720; i++) {
            const q = pairAt(c, i / 2, c.s.probe.v);
            lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); y = Math.max(y, Math.abs(q.y));
          }
          return { lo: N(lo), hi: N(hi), y: N(y) };
        },
      },
    ],
  }),
  guide({
    id: 'pull',
    title: 'Pulling a number out',
    steps: [
      {
        scene: { shapeId: 'donut', terms: TWO_ONE, probe: { u: 64, v: DONUT_B } }, pullK: 3, show: 'pull', press: 'pull:1', light: ['panel:pull'],
        say: 'Pull out {k}: every pair turned back by {k} × its angle, then averaged, gives {avg}: pattern {k}’s amount.',
        nums: (c) => ({ k: N(c.pullK), avg: P(pulled(c)) }),
      },
      {
        press: 'pull:2', light: ['panel:pull'],
        say: 'Pull out {k}: the average is {avg}, the amount of pattern {k}.',
        nums: (c) => ({ k: N(c.pullK), avg: P(pulled(c)) }),
      },
      {
        light: ['panel:pull'],
        say: 'Pulling {k}, which is not in the list: the average is {avg}.',
        nums: (c) => ({ k: N(c.pullK), avg: P(pulled(c)) }),
      },
    ],
  }),
  guide({
    id: 'square',
    title: 'Taking the square wave apart',
    steps: [
      {
        scene: { shapeId: 'donut', terms: squareTerms([1, 3, 5, 7]), paint: 'y', probe: { u: 90, v: DONUT_B } }, press: 'remove:7', light: ['list', 'dot'],
        say: '{name} preset: patterns {ns}. At {A}, y = {y}.',
        nums: (c) => ({ name: SQUARE.name, ns: c.s.terms.map((t) => N(t.n)).join(', '), A: D(c.s.probe.u), y: N(dot(c).y) }),
      },
      { press: 'remove:5', light: ['list', 'dot'], say: 'Pattern {n} taken out: y at {A} goes from {y0} to {y}. Pattern {n} was adding {d}.', nums: squareStep },
      { press: 'remove:3', light: ['list', 'dot'], say: 'Pattern {n} taken out: y at {A} goes from {y0} to {y}. Pattern {n} was adding {d}.', nums: squareStep },
      {
        show: 'dash-corkscrew', look: 'front', light: ['fig:corkscrew'],
        say: 'Only pattern {one} is left, a plain wave: y = {y} at {A}. Pattern {n} was adding {d}.',
        nums: squareStep,
      },
    ],
  }),
  guide({
    id: 'multiplicity',
    title: 'Multiplicity',
    steps: [
      {
        scene: { shapeId: 'donut', terms: ONE_TO_SIX, paint: 'multiplicity', probe: { u: 180, v: DONUT_B } }, reach: at(120, DONUT_B), light: ['dot', 'list'],
        say: 'Multiplicity counts the patterns that store exactly (1, 0) here. At {A}: patterns {ns}, so {c}.',
        nums: (c) => ({ A: D(c.s.probe.u), ns: andList(storingHere(c).map(N)), c: N(storingHere(c).length) }),
      },
      {
        reach: at(0, DONUT_B), light: ['dot'],
        say: 'At {A}: patterns {ns} store (1, 0), so the count is {c}.',
        nums: (c) => ({ A: D(c.s.probe.u), ns: andList(storingHere(c).map(N)), c: N(storingHere(c).length) }),
      },
      {
        reach: at(90, DONUT_B), light: ['dot'],
        say: 'At {A} every pattern in the list stores (1, 0): {ns}, count {c}.',
        nums: (c) => ({ A: D(c.s.probe.u), ns: andList(storingHere(c).map(N)), c: N(storingHere(c).length) }),
      },
      {
        light: ['dot'],
        say: 'At {A} only pattern {ns} stores (1, 0): count {c}.',
        nums: (c) => ({ A: D(c.s.probe.u), ns: andList(storingHere(c).map(N)), c: N(storingHere(c).length) }),
      },
    ],
  }),
  guide({
    id: 'shift',
    title: 'What a shift does',
    steps: [
      {
        scene: { shapeId: 'donut', terms: TWO_ONE, probe: { u: 30, v: DONUT_B } }, press: 'op:shift', light: ['read:pair', 'dot'],
        say: '{list}. At {A} the stored pair is {q}.',
        nums: (c) => ({ list: writeSum(shapeOf(c), c.s.terms), A: D(c.s.probe.u), q: P(dot(c)) }),
      },
      {
        reach: at(30 + SHIFT_DEG, DONUT_B), light: ['dot'],
        say: 'Shifted {d} round the hole: the whole picture has moved on by {d}.',
        nums: () => ({ d: D(SHIFT_DEG) }),
      },
      {
        light: ['read:pair', 'dot'],
        say: 'At {A} the pair is now {q}, what {A0} stored before the shift.',
        nums: (c) => ({ A: D(c.s.probe.u), q: P(dot(c)), A0: D(c.s.probe.u - SHIFT_DEG) }),
      },
      {
        light: ['list'],
        say: 'Pattern {a} is now {qa}, pattern {b} {qb}: each turned back by its number × {d}.',
        nums: (c) => ({ a: nOf(c, 0), qa: amt(c, 0), b: nOf(c, 1), qb: amt(c, 1), d: D(SHIFT_DEG) }),
      },
      {
        // as many shifts as make once round
        scene: { shapeId: 'donut', terms: TWO_ONE, probe: { u: 30, v: DONUT_B } }, ops: Array<OpId>(SHAPES.donut.u.max / SHIFT_DEG).fill('shift'), light: ['list'],
        say: 'After {k} shifts, {k} × {d} = {full}: the list is {list} again.',
        nums: (c) => {
          const full = shapeOf(c).u.max;
          return { k: N(full / SHIFT_DEG), d: D(SHIFT_DEG), full: DD(full), list: writeSum(shapeOf(c), c.s.terms) };
        },
      },
    ],
  }),
  guide({
    id: 'rate',
    title: 'Rate of change',
    steps: [
      {
        scene: { shapeId: 'donut', terms: TWO_ONE, probe: { u: 64, v: DONUT_B } }, press: 'op:rate', light: ['list'],
        say: '{list}. At the white dot the stored pair is {q}.',
        nums: (c) => ({ list: writeSum(shapeOf(c), c.s.terms), q: P(dot(c)) }),
      },
      {
        light: ['list'],
        say: 'Rate of change, once: pattern {b}’s amount {b0} became {b1}; pattern {a}’s {a0} became {a1}.',
        nums: (c) => ({ b: nOf(c, 1), b0: amountName(TWO_ONE[1]!.amount), b1: amt(c, 1), a: nOf(c, 0), a0: amountName(TWO_ONE[0]!.amount), a1: amt(c, 0) }),
      },
      {
        press: 'op:rate', light: ['list'],
        say: 'Pattern {b}’s amount was multiplied by the pair {m}: {k} times longer, turned {r}.',
        nums: (c) => {
          // what the press multiplied the amount by: the amount now ÷ the amount the guide started with
          const m = div(row(c, 1).amount, TWO_ONE[1]!.amount);
          return { b: nOf(c, 1), m: P(m), k: N(lengthOf(m)), r: D(directionOf(m)!) };
        },
      },
      {
        light: ['list'],
        say: 'Twice: pattern {b} is now {b2}, that is {real}; pattern {a} is {a2}.',
        nums: (c) => ({ b: nOf(c, 1), b2: amt(c, 1), real: N(row(c, 1).amount.x), a: nOf(c, 0), a2: amt(c, 0) }),
      },
    ],
  }),
  guide({
    id: 'loop-pit',
    title: 'A loop round a pit',
    steps: [
      {
        scene: { shapeId: 'disc', terms: [p(3)], probe: { u: 0, v: 0 }, measure: 'loop', loop: 'circle', loopSize: 0.3 },
        walk: true, show: 'measure', reach: at(0, 0.7), light: ['panel:measure', 'dot'],
        say: 'Disc, pattern {n}: a small loop round the centre, which stores {q}. The direction turns {total}, count {c}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), q: P(dot(c)), total: DD(turnCircle(c)), c: N(countOf(turnCircle(c))) }),
      },
      {
        light: ['panel:measure', 'dot'],
        say: 'The white dot moved out to r = {r}: the loop no longer goes round the centre, and the count is {c}.',
        nums: (c) => ({ r: N(c.s.probe.v), c: N(countOf(turnCircle(c))) }),
      },
      {
        scene: { shapeId: 'disc', terms: [p(1)], probe: { u: 0, v: 0 }, measure: 'loop', loop: 'circle', loopSize: 0.3 },
        walk: true, show: 'measure', light: ['panel:measure', 'dot'],
        say: 'Pattern {n} instead, round the centre again: the loop turns {total}, count {c}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), total: DD(turnCircle(c)), c: N(countOf(turnCircle(c))) }),
      },
    ],
  }),
  guide({
    id: 'sphere',
    title: 'Why a sphere needs pits',
    steps: [
      {
        scene: { shapeId: 'sphere', terms: [p(2)], relief: 'length', reliefSize: 2, probe: { u: 40, v: 90 } }, reach: at(40, 20), light: ['read:length', 'dot'],
        say: 'Pattern {n} on the sphere: at the equator, {T} down from the north pole, the pair has length {L}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), T: D(c.s.probe.v), L: N(lengthOf(dot(c))) }),
      },
      {
        reach: at(40, 0, true), light: ['read:length', 'dot'],
        say: 'Nearer the pole, {T} down from it, the length is only {L}.',
        nums: (c) => ({ T: D(c.s.probe.v), L: N(lengthOf(dot(c))) }),
      },
      {
        press: 'chip:0', light: ['read:pair', 'dot'],
        say: 'At the pole every angle round the equator meets, so the pair is {q}: the only pair with no direction.',
        nums: (c) => ({ q: P(dot(c)) }),
      },
      {
        light: ['read:pair', 'list'],
        say: 'With pattern {z} added the pole stores {q}: pattern {z} points the same way everywhere.',
        nums: (c) => ({ z: N(c.s.terms[1]!.n), q: P(dot(c)) }),
      },
    ],
  }),
  guide({
    id: 'saddle',
    title: 'A saddle out of the number 2',
    steps: [
      {
        scene: { shapeId: 'disc', terms: [p(2)], paint: 'x', relief: 'x', reliefSize: 3, probe: { u: 0, v: 1 } }, reach: at(90, 1), light: ['read:pair', 'dot'],
        say: 'Pattern {n} on a flat disc, raised by x. On the edge at {A}, x = {x}: up.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), A: D(c.s.probe.u), x: N(dot(c).x) }),
      },
      {
        reach: at(180, 1), light: ['read:pair', 'dot'],
        say: 'On the edge at {A}, x = {x}: down.',
        nums: (c) => ({ A: D(c.s.probe.u), x: N(dot(c).x) }),
      },
      {
        press: 'op:times1', light: ['read:pair', 'dot'],
        say: 'Once round the edge x goes {x0}, {x1}, {x2}, {x3}: {k} ups and {k} downs. That is a saddle.',
        nums: (c) => ({ x0: N(edgeX(c, 0)), x1: N(edgeX(c, 90)), x2: N(edgeX(c, 180)), x3: N(edgeX(c, 270)), k: N(highsRound(c)) }),
      },
      {
        light: ['list'],
        say: 'With {n} instead: {k} ups and {k} downs going once round the edge.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), k: N(highsRound(c)) }),
      },
    ],
  }),
  guide({
    id: 'disc-saddles',
    title: 'Disc, saddle and inverted saddle',
    steps: [
      {
        scene: { shapeId: 'disc', terms: [p(2)], paint: 'x', probe: { ...SHAPES.disc.start } }, press: 'shape:saddle', light: ['read:pair', 'dot'],
        say: 'Disc, pattern {n}: here the stored pair is {q}, and the surface is flat.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), q: P(dot(c)) }),
      },
      {
        press: 'shape:saddleinv', light: ['read:pair', 'dot'],
        say: 'Saddle: the same position stores the same pair, {q}. The surface there is {h} high.',
        nums: (c) => ({ q: P(dot(c)), h: N(SHAPES.saddle.point(c.s.probe.u, c.s.probe.v)[2]) }),
      },
      {
        light: ['read:pair', 'dot'],
        say: 'Inverted saddle: still {q}. The surface there is {h} high, the saddle’s {h0} turned over.',
        nums: (c) => ({ q: P(dot(c)), h: N(SHAPES.saddleinv.point(c.s.probe.u, c.s.probe.v)[2]), h0: N(SHAPES.saddle.point(c.s.probe.u, c.s.probe.v)[2]) }),
      },
    ],
  }),
  guide({
    id: 'corkscrew',
    title: 'The corkscrew’s three views',
    steps: [
      {
        scene: { shapeId: 'donut', terms: [p(3)], probe: { u: 40, v: DONUT_B } }, show: 'dash-corkscrew', look: 'above', press: 'look:front', light: ['fig:corkscrew'],
        say: 'From above, y is hidden: what is left is the x wave. At the white dot, {A}, x = {x}.',
        nums: (c) => ({ A: D(c.s.probe.u), x: N(dot(c).x) }),
      },
      {
        press: 'look:end', light: ['fig:corkscrew'],
        say: 'From the front, x is hidden: what is left is the y wave. At {A}, y = {y}.',
        nums: (c) => ({ A: D(c.s.probe.u), y: N(dot(c).y) }),
      },
      {
        light: ['fig:corkscrew'],
        say: 'From the end, the position along the line is hidden: a circle on graph paper, radius {L}.',
        nums: (c) => ({ L: N(lengthOf(dot(c))) }),
      },
      {
        scene: { shapeId: 'donut', terms: [p(-3)], probe: { u: 40, v: DONUT_B } }, show: 'dash-corkscrew', look: 'corner', light: ['fig:corkscrew'],
        say: 'With {n} it twists the other way: at {A}, y flips to {y} and x stays {x}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), A: D(c.s.probe.u), y: N(dot(c).y), x: N(dot(c).x) }),
      },
    ],
  }),
  guide({
    id: 'half-mobius',
    title: 'A half number on the Möbius strip',
    steps: [
      {
        scene: { shapeId: 'mobius', terms: [p(2.5)], probe: { u: 64, v: 0.5 } }, reach: at(64, 1), light: ['read:pair', 'dot'],
        say: 'Pattern {n} on the Möbius strip. On the middle line, across {s}, it stores {q}.',
        nums: (c) => ({ n: N(c.s.terms[0]!.n), s: N(c.s.probe.v), q: P(dot(c)) }),
      },
      {
        reach: at(64, 0), light: ['read:pair', 'dot'],
        say: 'At the edge, across {s}, the pair is {q}, length {L}.',
        nums: (c) => ({ s: N(c.s.probe.v), q: P(dot(c)), L: N(lengthOf(dot(c))) }),
      },
      {
        reach: at(0, 0.7), light: ['read:pair', 'dot'],
        say: 'At the other edge, across {s}, the pair is {q}: the opposite of {q1} at the first edge.',
        nums: (c) => ({ s: N(c.s.probe.v), q: P(dot(c)), q1: P(pairAt(c, c.s.probe.u, shapeOf(c).v.max)) }),
      },
      {
        light: ['read:pair', 'dot'],
        say: 'Once round from across {s0} lands here at {s1}. Needed {need}, stored {got}: it joins up.',
        nums: (c) => {
          const sh = shapeOf(c), n = c.s.terms[0]!.n, s1 = c.s.probe.v, s0 = sh.v.max - s1;
          return { s0: N(s0), s1: N(s1), need: P(sh.pattern(n, 0, sh.u.max, s0)), got: P(dot(c)) };
        },
      },
    ],
  }),
];

/** The sentence, with its numbers. A name with no number is left as "{name}" (the test catches it). */
export function fill(say: string, nums: Record<string, string>): string {
  const out = say.replace(/\{(\w+)\}/g, (m, k: string) => nums[k] ?? m);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** A step's line: the sentence about what is on the screen now, and, on a press step, the name of
 *  the control in its chip (null otherwise). The bar shows them apart: the sentence in the middle,
 *  "Press [name] or [Next]" at the right. */
export interface Line { chip: string | null; text: string }

export function lineOf(step: Step, c: Ctx): Line {
  const text = fill(step.say, step.nums(c));
  if (!step.press) return { chip: null, text };
  const t = target(step.press);
  return { chip: t ? t.name(c.s.shapeId) : `{${step.press}}`, text };
}

/** The sentence of a step, from the state the step left. */
export function sentence(step: Step, c: Ctx): string {
  return fill(step.say, step.nums(c));
}
