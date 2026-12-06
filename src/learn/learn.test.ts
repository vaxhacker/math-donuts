/* The guides (SPEC.md section 37). Every step of every guide is set up through the real stores, as
   the bar does it; its sentence is then worked out from what the stores hold. Checked here:
   - the shape of each guide (three to six steps; the basics first, in order);
   - the words: one sentence of at most 22 words, no question, no private words, and no number typed
     into a template (every number comes from the stores);
   - every step's sentence as it reads (the words the owner sees), and, separately, the maths the
     sentences rest on, worked out here by hand from the brief's facts. */

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { SHAPES, cis, lengthOf, storedPair, joinFailures, runList, smear, scramble, type Term } from '../core';
import { useStore } from '../store';
import { usePull } from '../pull/state';
import { GUIDES, GUIDE_GROUPS, BASE_SCENE, guideGroup, sentence, andList, lineOf } from './guides';
import { ctxNow, doPress, dotIsAt, inRange, putDot, setUpStep } from './apply';
import { target } from './targets';

const FIXED = ['(1, 0)', '(0, 0)'];
const BANNED = /\b(hit|hits|trip|trips|lap|laps)\b|\d\s*turns?\b/i;
const words = (s: string) => s.trim().split(/\s+/).length;

beforeEach(() => { useStore.getState().startOver(); });

describe('the guides: their shape and their words', () => {
  it('each guide has a title and three to six steps (a recipe four to nine); the ids are distinct', () => {
    expect(new Set(GUIDES.map((g) => g.id)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      const make = guideGroup(g) === 'Make something';
      expect(g.title.length, g.id).toBeGreaterThan(0);
      expect(g.steps.length, g.id).toBeGreaterThanOrEqual(make ? 4 : 3);
      expect(g.steps.length, g.id).toBeLessThanOrEqual(make ? 9 : 6);
    }
  });

  it('the nothing-moves check (scripts/stable.mjs) walks every step of every guide', () => {
    const script = readFileSync(new URL('../../scripts/stable.mjs', import.meta.url), 'utf8');
    const counted = /^const GUIDE_STEPS = (\d+);$/m.exec(script)?.[1];
    expect(Number(counted)).toBe(GUIDES.reduce((sum, g) => sum + g.steps.length, 0));
  });

  it('"Make something" first (SPEC 51.6), then "Famous things" (SPEC 47), then the basics in the order a newcomer needs them', () => {
    expect(GUIDE_GROUPS).toEqual(['Make something', 'Famous things', 'How the pieces work']);
    const make = GUIDES.filter((g) => guideGroup(g) === 'Make something');
    const famous = GUIDES.filter((g) => guideGroup(g) === 'Famous things');
    expect(GUIDES.slice(0, make.length)).toEqual(make);
    expect(famous.map((g) => g.id)).toEqual(['talbot', 'primes-smear', 'triples']);
    expect(GUIDES.slice(make.length, make.length + famous.length)).toEqual(famous);
    const rest = GUIDES.filter((g) => guideGroup(g) === 'How the pieces work');
    expect(rest.length).toBe(16);
    expect(rest.slice(0, 6).map((g) => g.id)).toEqual(['one-number', 'not-whole', 'two-numbers', 'add-cancel', 'standing', 'pull']);
  });

  it('a recipe starts from a scene of its own, is nearly all presses, and its last sentence gives the usual name', () => {
    for (const g of GUIDES.filter((x) => guideGroup(x) === 'Make something')) {
      expect(g.steps[0]!.scene, g.id).toBeTruthy();
      const doing = g.steps.slice(0, -1).filter((s) => s.press || s.reach).length;
      expect(doing, g.id).toBeGreaterThanOrEqual(g.steps.length - 2);
      expect(/Usual names?:/.test(g.steps[g.steps.length - 1]!.say), g.id).toBe(true);
    }
  });

  it('no template types a number in (only the fixed pairs (1, 0) and (0, 0)); no question', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        let t = s.say.replace(/\{\w+\}/g, '');
        for (const f of FIXED) t = t.split(f).join('');
        expect(/\d/.test(t), `${g.id} step ${i + 1}: "${s.say}"`).toBe(false);
        expect(s.say.includes('?'), `${g.id} step ${i + 1}`).toBe(false);
        expect(g.title.includes('?')).toBe(false);
      });
    }
  });

  it('every step places the white dot inside its shape, and only shows figures the guides may use', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        if (s.scene) expect(SHAPES[s.scene.shapeId ?? 'donut'], `${g.id} ${i + 1}`).toBeTruthy();
        setUpStep(s);
        expect(inRange(), `${g.id} ${i + 1}`).toBe(true);
        if (s.show?.startsWith('dash-')) expect(['dash-corkscrew', 'dash-arrows']).toContain(s.show);
        if (s.look) expect(s.show).toBe('dash-corkscrew');
      });
    }
  });
});

/* SPEC 51: the walkthrough. Every step lights what it is about; a press step names a control the
   registry knows and can press; what the press does, applied to the step, is exactly the next step. */
/** The state a step leaves, in the terms the owner can see: shape, list (numbers, amounts and
 *  "starts at"), paint, relief and its size, contours, measure and loop, the white dot, the pulled number. */
function seen(): unknown {
  const s = useStore.getState();
  const r = (x: number) => Math.round(x * 1e9) / 1e9;
  return {
    shape: s.shapeId, terms: s.terms.map((t) => [t.n, t.m, r(t.amount.x), r(t.amount.y)]), paint: s.paint, relief: s.relief,
    size: s.reliefSize, contours: s.contours, four: s.paintAll, measure: s.measure, loop: s.loop, loopSize: s.loopSize,
    walking: s.walking, probe: [r(s.probe.u), r(s.probe.v)], pullK: usePull.getState().k, labels: s.labels,
  };
}

describe('the walkthrough (SPEC 51): lights, press and reach', () => {
  it('every step lights one to three targets, each one the registry knows; a press names a control it can press', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        const at = `${g.id} step ${i + 1}`;
        expect(s.light.length, at).toBeGreaterThanOrEqual(1);
        expect(s.light.length, at).toBeLessThanOrEqual(3);
        for (const id of s.light) expect(target(id), `${at}: "${id}"`).toBeTruthy();
        expect(new Set(s.light).size, at).toBe(s.light.length);
        if (s.press) {
          const t = target(s.press);
          expect(t, `${at}: "${s.press}"`).toBeTruthy();
          expect(!!(t!.act || t!.look || t!.opens), `${at}: "${s.press}" is not a control`).toBe(true);
          expect(s.light.includes(s.press), at).toBe(false);
          expect(s.reach, `${at}: a step is a press or a reach, not both`).toBeUndefined();
          // a menu is two steps: open it, then press a row of it
          if (t!.opens) expect(target(g.steps[i + 1]?.press ?? '')?.menu, `${at}: the step after opening a menu presses a row of it`).toBe(s.press);
          if (t!.menu) expect(g.steps[i - 1]?.press, `${at}: a menu row is pressed after its menu is opened`).toBe(t!.menu);
        }
        if (s.press || s.reach) expect(i, `${at}: the last step has nothing after it`).toBeLessThan(g.steps.length - 1);
        if (!s.scene) expect(s.prev, at).toBe(g.steps[i - 1]);
      });
    }
  });

  it('a sentence says what is on the screen: it starts with a capital and says nothing of the press', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        const at = `${g.id} step ${i + 1}`;
        const say = setUpStep(s);
        expect(/^[A-Z0-9−(]/.test(say), `${at}: ${say}`).toBe(true);
        expect(/\bpress\b/i.test(say), `${at}: ${say}`).toBe(false);
        if (s.press) {
          const l = lineOf(s, ctxNow());
          expect(l.text, at).toBe(say);
          expect(l.chip, at).toBe(target(s.press)!.name(useStore.getState().shapeId));
        }
      });
    }
  });

  it('for every press and reach step, what it does applied to that step is exactly the next step', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        if (!s.press && !s.reach) return;
        const at = `${g.id} step ${i + 1}`;
        setUpStep(s);
        const before = seen();
        if (s.press) doPress(s.press);
        else putDot(s.reach!);
        const pressed = seen();
        // the press does something (a "look from" press changes the view, not the stores)
        const ui = target(s.press ?? '');
        if (!ui?.look && !ui?.opens) expect(pressed, `${at}: the press changed nothing`).not.toEqual(before);
        setUpStep(g.steps[i + 1]!);
        expect(seen(), at).toEqual(pressed);
        if (s.reach) expect(dotIsAt(s.reach, useStore.getState().probe), at).toBe(true);
        const look = target(s.press ?? '')?.look;
        if (look) expect(g.steps[i + 1]!.look, at).toBe(look);
      });
    }
  });

  it('a step he walks on from by hand starts from where he left it: the dot near its place is enough', () => {
    const g = GUIDES.find((x) => x.id === 'multiplicity')!;
    const r = g.steps[0]!.reach!;
    expect(dotIsAt(r, { u: r.u + 3, v: r.v })).toBe(true);
    expect(dotIsAt(r, { u: r.u + 6, v: r.v })).toBe(false);
    const pole = GUIDES.find((x) => x.id === 'sphere')!.steps[1]!.reach!;
    expect(dotIsAt(pole, { u: 200, v: 2 }, 'sphere')).toBe(true);
  });
});

/** Set the step up through the stores (as the bar does) and return its sentence. */
function run(gid: string, i: number): string {
  const g = GUIDES.find((x) => x.id === gid)!;
  return setUpStep(g.steps[i]!);
}

describe('every step, set up through the stores', () => {
  it('the scene applies: shape, paint, relief, measure, the white dot and the list are what the step set', () => {
    for (const g of GUIDES) {
      g.steps.forEach((s, i) => {
        const say = setUpStep(s);
        const st = useStore.getState();
        const at = `${g.id} step ${i + 1}`;
        if (s.scene) {
          const sc = { ...BASE_SCENE, ...s.scene };
          expect(st.shapeId, at).toBe(sc.shapeId);
          expect(st.paint, at).toBe(sc.paint);
          expect(st.relief, at).toBe(sc.relief);
          expect(st.measure, at).toBe(sc.measure);
          expect(st.probe, at).toEqual(sc.probe);
          expect(st.live, at).toEqual(st.measure === 'off' ? sc.probe : st.live);
          if (!s.ops) expect(st.terms.map((t) => [t.n, t.m, t.amount.x]), at).toEqual(sc.terms!.map((t) => [t.n, t.m, t.amount.x]));
          if (s.pullK !== undefined) expect(usePull.getState().k, at).toBe(s.pullK);
          if (s.walk) expect(st.walking, at).toBe(true);
        }
        // the sentence is a function of the stores: worked out again, it is the same
        expect(sentence(s, ctxNow()), at).toBe(say);
        expect(say.includes('{'), `${at}: a name with no number: ${say}`).toBe(false);
        expect(words(say), `${at}: ${say}`).toBeLessThanOrEqual(22);
        expect(BANNED.test(say), `${at}: ${say}`).toBe(false);
        expect(say.includes('?'), `${at}: ${say}`).toBe(false);
      });
    }
  });

  it('every sentence, as it reads', () => {
    const got: Record<string, string[]> = {};
    for (const g of GUIDES) got[g.id] = g.steps.map((_, i) => run(g.id, i));
    expect(got).toEqual(SENTENCES);
  });
});

/* The words the owner sees, exactly. The numbers in them come from the stores (the test above); the
   maths under them is checked by hand in the next block. */
const SENTENCES: Record<string, string[]> = {
  'beats': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 5 alone: length 1 everywhere, one flat colour.',
    'Patterns 5 and 6: the length rises and falls between 0 and 2, once round the hole.',
    'Pattern 6 alone again: flat, length 1.',
    'Patterns 6 and 4, 2 apart: the length rises and falls 2 times round the hole. Usual name: beats.',
  ],
  'am': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 3: length 1 everywhere.',
    'Patterns 3 and 4: the length rises and falls once round the hole.',
    'Patterns 3, 4 and 5, amounts 1, 1 and 1: at 0° the length is 3.',
    'Amounts 0.5, 1 and 1: at 0° the length is now 2.5.',
    'Amounts 0.5, 1 and 0.5: length = 1 + cos A, 2 at 0° and 0 at 180°.',
    'Every number up by one: carrier 5, side bands 4 and 6; the swell stays at 0°. Usual name: amplitude modulation.',
  ],
  'chord': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 4: the colours run 4 times through the wheel once round the hole.',
    'Patterns 4 and 5: at 0° both point the same way, length 2.',
    'Patterns 4, 5 and 6, y along the line: all three meet again at 0°, length 3. Usual name: a major triad.',
  ],
  'octave-fifth': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 1: length 1 everywhere.',
    'Patterns 1 and 2, 2 to 1: the length rises and falls once round the hole.',
    'Pattern 2 alone: flat again.',
    'Patterns 2 and 3, 3 to 2: it rises and falls once round the hole. Usual names: octave, then fifth.',
  ],
  'in-step': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 1: length 1 everywhere.',
    'Patterns 1 and 2: at 0° they add up to length 2.',
    'Patterns 1, 2 and 3: at 0° they add up to length 3.',
    'Patterns 1, 2, 3 and 4: at 0° they add up to length 4.',
    'Patterns 1, 2, 3, 4 and 5: at 0° they add up to length 5.',
    'Patterns 1, 2, 3, 4, 5 and 6, all in step: at 0° length 6, the longest.',
    'Scrambled: the same amounts, but the longest pair falls to 4.61, at 251.4°.',
    'In step again: at 0° the 6 patterns add up to length 6. Usual name: constructive interference.',
  ],
  'double-pit': [
    'An empty disc: every position stores (0, 0).',
    'Pattern 2 on the disc: one pit at the centre, count 2 round it.',
    'Patterns 2 and 0: two pits, 1 out from the centre, at 90° and 270°.',
    'Amount 0.5: the pits move in to 0.71, at 90° and 270°.',
    'With Contours, every direction line runs into each pit once: count 1 round each.',
    'Amount 0: one pit at the centre, every direction line runs into it twice, count 2. Usual name: a double root.',
  ],
  'five-pits': [
    'An empty disc: every position stores (0, 0).',
    'Pattern 0 on the disc: it stores (1, 0) everywhere.',
    'Patterns 0 and 5: 5 pits round the edge, at 36°, 108°, 180°, 252° and 324°.',
    'Painted by length: dark at the 5 pits, brightest between them.',
    'Raised by length: 5 petals between the pits. Usual name: the fifth roots of −1.',
  ],
  'primes-race': [
    'An empty donut: every position stores (0, 0).',
    'The Presets menu: ready-made lists.',
    'The 25 primes up to 97, all in step: at 0° the pair is (25, 0).',
    'Code ÷ 4: 11 primes leave 1 and point at 0°; 13 leave 3 and point at 180°.',
    'At 0° the pair is (−2, 0): the primes leaving 3 lead, 13 to 11. Usual name: Chebyshev’s bias.',
  ],
  'four-paints': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 1: the colours run once through the wheel round the hole.',
    '1 × pattern 1 + 1 × pattern 3: at 64° the pair is (−0.54, 0.69).',
    'Four at once: patterns 1 and 3 painted by direction, x, y and length, side by side. Usual name: small multiples.',
  ],
  'phase': [
    'An empty donut: every position stores (0, 0).',
    'Pattern 3: at 40° the pair points at 120°.',
    'Phase 15°: every position turned by 15°, so at 40° it points at 135°.',
    'Phase 30°: the whole picture has slid back 10° round the hole. Usual name: a phase shift.',
  ],
  'spokes': [
    'An empty disc: every position stores (0, 0).',
    'Pattern 1 on the disc: one pit at the centre, the colours run once round it.',
    'With Contours, the direction lines are spokes, every one running into the pit: count 1.',
    'Labels off: the spokes alone. Usual name: domain colouring, here of one root.',
  ],
  'hairy-ball': [
    'An empty sphere: every position stores (0, 0).',
    'Pattern 1 on the sphere: the colours run once round the equator; both poles store (0, 0).',
    'With Contours, every direction line runs from one pole to the other.',
    'Labels off: hair combed along these lines leaves a tuft at each pole. Usual name: the hairy ball theorem.',
  ],
  'more-shapes': [
    'Pattern 2 on the donut: the colours run 2 times round the hole.',
    'The More menu: three more shapes.',
    'Conoid: pattern 2 again, the same colours; here the surface is 0.39 high.',
    'The More menu again.',
    'Conoid, three folds: still pattern 2; here the surface is −0.1 high.',
    'The More menu again.',
    'Horn torus: pattern 2 round the hole, the tube touching the centre. Usual names: Plücker’s conoid, horn torus.',
  ],
  'spiral-ramp': [
    'An empty disc: every position stores (0, 0).',
    'Pattern 1 on the disc: the direction goes once round the pit in the middle.',
    'Height is the direction ÷ 360: the white dot has direction 64°, so it stands 0.18 of a storey up.',
    'Relief size 2: once round the pit the ramp climbs one whole storey.',
    'Relief size 3. The wall: there the direction passes 360° and starts again at 0°, a whole storey down.',
    'Contours: each line is one direction, so it is also one height on the ramp.',
    'An empty disc: every position stores (0, 0).',
    'Pattern 2: two ramps and two walls. The walls that leave a pit are its count, 2.',
    'Labels off: the two ramps alone, each a spiral ramp. Usual name: a helicoid.',
  ],
  'talbot': [
    'Spike: patterns 1 to 12, amount 0.25 each, all starting at 0°. At 0° they add up to length 3.',
    'After 3 s of Run on Smear: 4 smaller copies, at 3.1°, 93.8°, 176.2° and 266.9°. At the white dot, length 1.53.',
    'At 6 s: 2 copies, at 2.3° and 177.7°, each length 2.14: the spike has split in two.',
    'At 12 s: one whole spike, half way round at 180°, length 3. Every odd pattern points the other way.',
    'At 24 s pattern n has gone n × n times round: back at 0°, length 3. Usual name: Talbot effect.',
  ],
  'primes-smear': [
    'The 25 primes up to 97, all in step: at 0° they add up to length 25, the longest.',
    'Smeared: pattern n turned by n × n × 15°. The longest pair is still 23.39, at 0.2°.',
    '97 × 97 = 392 × 24 + 1, as for every prime above 3: Smear gives them all the same 15°.',
    'Back in step, as before Smear: at 0° the primes add up to length 25.',
    'Scrambled: the longest pair falls to 10.72, at 276.3°.',
    'Pattern 97 was turned by 30°, not 15°: at 276.3° the pairs add up to only 10.72.',
  ],
  'triples': [
    'White dot at 53.1°: pattern 1 stores (3 ÷ 5, 4 ÷ 5), and 3² + 4² = 5².',
    'Pattern 2 there stores (−7 ÷ 25, 24 ÷ 25), and 7² + 24² = 25².',
    'Pattern 3 there stores (−117 ÷ 125, 44 ÷ 125), and 117² + 44² = 125².',
    'Pattern 4: (−527 ÷ 625, −336 ÷ 625), and 527² + 336² = 625². Usual name: Pythagorean triples.',
  ],
  'one-number': [
    'Pattern 3 alone. At the white dot, 40° round the hole, the stored pair points at 120°: 3 × 40°.',
    'At 120° the pair is back at (1, 0): the colours have run once through the wheel, 3 × 120° = 360°.',
    'Round a loop, once round the hole: the direction turns 1080° = 3 × 360°, so the count is 3.',
    'Mirrored to −3: the colours run the other way round; the loop turns −1080°, count −3.',
  ],
  'not-whole': [
    'At 0° pattern 2.5 stores (1, 0). Once round, 2.5 × 360° = 900° would need (−1, 0) here: the red line.',
    'Just before the line, at 350°, the pair is (−0.91, 0.42): near (−1, 0), far from the (1, 0) just past it.',
    'Flat sheet: nothing wraps, so there is no red line. Across 0.3 the pair is (0, −1).',
    'At the far edge, across 1, the pair is (−1, 0), and nothing has to match it.',
    'Möbius strip: going once round from across 0.3 lands across 0.7, on the other side of the middle.',
    'Once round from across 0.3 lands here at 0.7. Needed (0.4, 0), stored (0.4, 0): it joins up.',
  ],
  'two-numbers': [
    'At 30°, pattern 1 stores (0.87, 0.5) and pattern 3 stores (0, 1); the position stores their sum, (0.87, 1.5).',
    'The arrows at the white dot: pattern 1’s arrow, then pattern 3’s from its tip, ending at (0.87, 1.5).',
    'At 0° both store (1, 0): the sum is (2, 0), length 2.',
    'At 90° they store (0, 1) and (0, −1): the sum is (0, 0), a pit with no direction.',
  ],
  'add-cancel': [
    'Painted by length. At 0° both patterns point the same way: 2 + 1 = 3.',
    'At 90° they point opposite ways: 2 − 1 = 1.',
    'At 180° they point the same way again, both at 180°: length 3.',
    'Both amounts 1: at 90° they cancel exactly, 1 − 1 = 0. A pit: the pair is (0, 0).',
  ],
  'standing': [
    'Patterns 3 and −3, equal amounts. At 20° they store (0.5, 0.87) and (0.5, −0.87): the y parts cancel, sum (1, 0).',
    'Painted by y: one colour all over, because y is 0 at every position, here at 20° too.',
    'Painted by x: x = 2·cos(3·A). At 20° that is 2·cos(60°) = 1.',
    'The corkscrew does not twist: the pair only swings along x, from −2 to 2, and y stays 0.',
  ],
  'pull': [
    'Pull out 3: every pair turned back by 3 × its angle, then averaged, gives (1, 0): pattern 3’s amount.',
    'Pull out 1: the average is (2, 0), the amount of pattern 1.',
    'Pulling 2, which is not in the list: the average is (0, 0).',
  ],
  'square': [
    'Square wave preset: patterns 1, 3, 5, 7. At 90°, y = 0.73.',
    'Pattern 7 taken out: y at 90° goes from 0.73 to 0.87. Pattern 7 was adding −0.14.',
    'Pattern 5 taken out: y at 90° goes from 0.87 to 0.67. Pattern 5 was adding 0.2.',
    'Only pattern 1 is left, a plain wave: y = 1 at 90°. Pattern 3 was adding −0.33.',
  ],
  'multiplicity': [
    'Multiplicity counts the patterns that store exactly (1, 0) here. At 180°: patterns 2, 4 and 6, so 3.',
    'At 120°: patterns 3 and 6 store (1, 0), so the count is 2.',
    'At 0° every pattern in the list stores (1, 0): 1, 2, 3, 4, 5 and 6, count 6.',
    'At 90° only pattern 4 stores (1, 0): count 1.',
  ],
  'shift': [
    '2 × pattern 1 + 1 × pattern 3. At 30° the stored pair is (1.73, 2).',
    'Shifted 30° round the hole: the whole picture has moved on by 30°.',
    'At 60° the pair is now (1.73, 2), what 30° stored before the shift.',
    'Pattern 1 is now length 2 at 330°, pattern 3 length 1 at 270°: each turned back by its number × 30°.',
    'After 12 shifts, 12 × 30° = 360°: the list is 2 × pattern 1 + 1 × pattern 3 again.',
  ],
  'rate': [
    '2 × pattern 1 + 1 × pattern 3. At the white dot the stored pair is (−0.1, 1.59).',
    'Rate of change, once: pattern 3’s amount 1 became length 3 at 90°; pattern 1’s 2 became length 2 at 90°.',
    'Pattern 3’s amount was multiplied by the pair (0, 3): 3 times longer, turned 90°.',
    'Twice: pattern 3 is now length 9 at 180°, that is −9; pattern 1 is length 2 at 180°.',
  ],
  'loop-pit': [
    'Disc, pattern 3: a small loop round the centre, which stores (0, 0). The direction turns 1080°, count 3.',
    'The white dot moved out to r = 0.7: the loop no longer goes round the centre, and the count is 0.',
    'Pattern 1 instead, round the centre again: the loop turns 360°, count 1.',
  ],
  'sphere': [
    'Pattern 2 on the sphere: at the equator, 90° down from the north pole, the pair has length 1.',
    'Nearer the pole, 20° down from it, the length is only 0.12.',
    'At the pole every angle round the equator meets, so the pair is (0, 0): the only pair with no direction.',
    'With pattern 0 added the pole stores (1, 0): pattern 0 points the same way everywhere.',
  ],
  'saddle': [
    'Pattern 2 on a flat disc, raised by x. On the edge at 0°, x = 1: up.',
    'On the edge at 90°, x = −1: down.',
    'Once round the edge x goes 1, −1, 1, −1: 2 ups and 2 downs. That is a saddle.',
    'With 3 instead: 3 ups and 3 downs going once round the edge.',
  ],
  'disc-saddles': [
    'Disc, pattern 2: here the stored pair is (−0.3, 0.39), and the surface is flat.',
    'Saddle: the same position stores the same pair, (−0.3, 0.39). The surface there is −0.21 high.',
    'Inverted saddle: still (−0.3, 0.39). The surface there is 0.21 high, the saddle’s −0.21 turned over.',
  ],
  'corkscrew': [
    'From above, y is hidden: what is left is the x wave. At the white dot, 40°, x = −0.5.',
    'From the front, x is hidden: what is left is the y wave. At 40°, y = 0.87.',
    'From the end, the position along the line is hidden: a circle on graph paper, radius 1.',
    'With −3 it twists the other way: at 40°, y flips to −0.87 and x stays −0.5.',
  ],
  'half-mobius': [
    'Pattern 2.5 on the Möbius strip. On the middle line, across 0.5, it stores (0, 0).',
    'At the edge, across 1, the pair is (−0.94, 0.34), length 1.',
    'At the other edge, across 0, the pair is (0.94, −0.34): the opposite of (−0.94, 0.34) at the first edge.',
    'Once round from across 0.3 lands here at 0.7. Needed (0.4, 0), stored (0.4, 0): it joins up.',
  ],
};

/* The maths the sentences rest on, from the brief's facts, worked out here without the guides' code. */
const t = (n: number, a = 1): Term => ({ id: `t${n}`, n, m: 0, amount: { x: a, y: 0 } });
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

describe('the facts under the sentences', () => {
  it('a standing wave: 3 and −3 with equal amounts store y = 0 everywhere and x = 2·cos(3·A)', () => {
    for (let A = 0; A < 360; A += 7) {
      const q = storedPair(SHAPES.donut, [t(3), t(-3)], A, 108);
      near(q.y, 0);
      near(q.x, 2 * Math.cos((3 * A * Math.PI) / 180));
    }
  });

  it('adding up and cancelling: 2 × pattern 1 + 1 × pattern 3 has length 3 at 0°, 1 at 90°; both 1 cancel at 90°', () => {
    near(lengthOf(storedPair(SHAPES.donut, [t(1, 2), t(3)], 0, 108)), 3);
    near(lengthOf(storedPair(SHAPES.donut, [t(1, 2), t(3)], 90, 108)), 1);
    near(lengthOf(storedPair(SHAPES.donut, [t(1, 2), t(3)], 180, 108)), 3);
    near(lengthOf(storedPair(SHAPES.donut, [t(1), t(3)], 90, 108)), 0);
  });

  it('multiplicity with 1 to 6: the patterns storing (1, 0) at 180°, 120°, 0° and 90°', () => {
    const at = (A: number) => [1, 2, 3, 4, 5, 6].filter((n) => { const q = cis(n * A); return Math.abs(q.x - 1) < 1e-9 && Math.abs(q.y) < 1e-9; });
    expect(at(180)).toEqual([2, 4, 6]);
    expect(at(120)).toEqual([3, 6]);
    expect(at(0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(at(90)).toEqual([4]);
    expect(andList(['2', '4', '6'])).toBe('2, 4 and 6');
  });

  it('a half number: 2.5 on the donut needs (−1, 0) once round; nothing wraps on the sheet; the strip joins', () => {
    const q = SHAPES.donut.pattern(2.5, 0, 360, 108);
    near(q.x, -1); near(q.y, 0);
    expect(joinFailures(SHAPES.donut, [t(2.5)]).u).toBe(true);
    expect(SHAPES.sheet.u.wraps).toBe(false);
    expect(joinFailures(SHAPES.mobius, [t(2.5)]).u).toBe(false);
  });

  it('disc, saddle and inverted saddle: the same positions store the same pairs', () => {
    for (const [A, r] of [[64, 0.7], [10, 0.2], [300, 1]] as const) {
      const d = storedPair(SHAPES.disc, [t(2)], A, r);
      expect(storedPair(SHAPES.saddle, [t(2)], A, r)).toEqual(d);
      expect(storedPair(SHAPES.saddleinv, [t(2)], A, r)).toEqual(d);
      near(SHAPES.saddle.point(A, r)[2], -SHAPES.saddleinv.point(A, r)[2]);
    }
  });

  it('a shift: what the shifted list stores at 60° is what the list stored at 30°', () => {
    setUpStep(GUIDES.find((g) => g.id === 'shift')!.steps[1]!);
    const now = storedPair(SHAPES.donut, useStore.getState().terms, 60, 108);
    const before = storedPair(SHAPES.donut, [t(1, 2), t(3)], 30, 108);
    near(now.x, before.x); near(now.y, before.y);
  });

  it('the square wave preset taken apart: each step’s y at 90° is the sum of what is left', () => {
    const y = (ns: number[]) => ns.reduce((s, n) => s + Math.sin((n * 90 * Math.PI) / 180) / n, 0);
    near(y([1, 3, 5, 7]) - y([1, 3, 5]), -1 / 7);
    near(y([1, 3, 5]) - y([1, 3]), 1 / 5);
    near(y([1]), 1);
  });

  /* the famous things (SPEC 47), from the brief's facts */
  const spike = Array.from({ length: 12 }, (_, i) => t(i + 1, 0.25));
  const tall = (ts: Term[]) => {
    const L = (A: number) => lengthOf(storedPair(SHAPES.donut, ts, A, 0));
    const out: number[] = [];
    for (let i = 0; i < 3600; i++) { const A = i / 10; if (L(A) > 1 && L(A) > L(A - 0.1) && L(A) >= L(A + 0.1)) out.push(A); }
    return out;
  };

  it('the spike on Run on Smear: four copies at 3 s, two at 6 s (0° and 180°), one half way round at 12 s, back at 24 s', () => {
    expect(tall(runList(spike, 'smear', 0))).toEqual([0]);
    expect(tall(runList(spike, 'smear', 3 * 15)).length).toBe(4);
    const two = tall(runList(spike, 'smear', 6 * 15));
    expect(two.length).toBe(2);
    expect(Math.abs(two[0]! - 0)).toBeLessThan(5); expect(Math.abs(two[1]! - 180)).toBeLessThan(5);
    expect(tall(runList(spike, 'smear', 12 * 15))).toEqual([180]);
    // at 12 s every odd pattern is reversed and every even one is as it started
    for (const r of runList(spike, 'smear', 12 * 15)) { near(r.amount.x, r.n % 2 ? -0.25 : 0.25); near(r.amount.y, 0); }
    for (const r of runList(spike, 'smear', 24 * 15)) { near(r.amount.x, 0.25); near(r.amount.y, 0); }
  });

  it('every prime above 3, squared, leaves 1 on division by 24; the three longest pairs: 25, 23.4, 10.7', () => {
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
    for (const q of primes.filter((x) => x > 3)) expect((q * q) % 24).toBe(1);
    const longest = (ts: Term[]) => { let m = 0; for (let i = 0; i < 3600; i++) m = Math.max(m, lengthOf(storedPair(SHAPES.donut, ts, i / 10, 0))); return m; };
    const list = primes.map((q) => t(q));
    expect(longest(list)).toBeCloseTo(25, 6);
    expect(longest(smear(list))).toBeCloseTo(23.4, 1);
    expect(longest(scramble(list))).toBeCloseTo(10.7, 1);
  });

  it('the triangles: pattern n at the angle of (3 ÷ 5, 4 ÷ 5) stores (3 + 4i)ⁿ ÷ 5ⁿ, in whole numbers', () => {
    const A = (Math.atan2(4, 3) * 180) / Math.PI;
    near(A, 53.13010235415598);
    const whole: [number, number, number][] = [[3, 4, 5], [-7, 24, 25], [-117, 44, 125], [-527, -336, 625]];
    whole.forEach(([a, b, c], i) => {
      const q = storedPair(SHAPES.donut, [t(i + 1)], A, 108);
      expect(Math.abs(q.x * c - a)).toBeLessThan(1e-9);
      expect(Math.abs(q.y * c - b)).toBeLessThan(1e-9);
      expect(a * a + b * b).toBe(c * c);
    });
  });

  it('setting a step is all a press does: setting the same step twice leaves the same state', () => {
    for (const g of GUIDES) {
      const s = g.steps[g.steps.length - 1]!;
      setUpStep(s);
      const a = useStore.getState();
      const keep = [a.shapeId, a.paint, a.relief, a.measure, a.probe, a.terms.map((x) => [x.n, x.m, x.amount.x, x.amount.y])];
      setUpStep(s);
      const b = useStore.getState();
      expect([b.shapeId, b.paint, b.relief, b.measure, b.probe, b.terms.map((x) => [x.n, x.m, x.amount.x, x.amount.y])]).toEqual(keep);
    }
  });
});
