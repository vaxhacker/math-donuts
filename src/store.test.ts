import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { useStore, runFrame, beatsFor, giveWay, yieldBeats, presetPatch, spreadKeyOf } from './store';
import { runList, PRESETS, SHAPES, spreadGNow } from './core';

const st = () => useStore.getState();
const find = (n: number, m = 0) => st().terms.find((t) => t.n === n && t.m === m);

describe('dropping a number (review item 4)', () => {
  beforeEach(() => st().startOver());
  it('never lowers an amount: (1 + z)⁴’s 6 stays 6, and − takes it to 5.5', () => {
    st().loadPreset('binomial');
    st().applyOp('times1');
    // build (1 + z)^4 by hand
    st().setTerms([
      { id: 'a', n: 0, m: 0, amount: { x: 1, y: 0 } }, { id: 'b', n: 1, m: 0, amount: { x: 4, y: 0 } },
      { id: 'c', n: 2, m: 0, amount: { x: 6, y: 0 } }, { id: 'd', n: 3, m: 0, amount: { x: 4, y: 0 } },
      { id: 'e', n: 4, m: 0, amount: { x: 1, y: 0 } },
    ]);
    st().addTerm(2);
    expect(find(2)!.amount.x).toBe(6);
    expect(st().lastAdded!.delta).toBe(0);
    st().setAmount('c', { x: 5.5, y: 0 });
    expect(find(2)!.amount.x).toBe(5.5);
    st().setAmount('c', { x: 7, y: 0 }); // by hand an amount cannot go up past where it was
    expect(find(2)!.amount.x).toBe(5.5);
  });
  it('a hand-set amount goes up by 1 to at most 3', () => {
    st().addTerm(1); // opening has 2 × pattern 1
    expect(find(1)!.amount.x).toBe(3);
    st().addTerm(1);
    expect(find(1)!.amount.x).toBe(3);
  });
});

describe('undo for operations (review item 3)', () => {
  beforeEach(() => st().startOver());
  it('one step back, until something else changes the list', () => {
    const before = st().terms.map((t) => [t.n, t.amount.x]);
    st().applyOp('times1');
    expect(st().undo).not.toBeNull();
    st().undoOp();
    expect(st().terms.map((t) => [t.n, t.amount.x])).toEqual(before);
    // a change by hand after an operation: Undo is then for that change, one step, not for the operation
    st().applyOp('mirror');
    const mirrored = st().terms.map((t) => [t.n, t.amount.x]);
    st().addTerm(5);
    expect(st().undo).toMatchObject({ label: 'adding number 5', from: 'hand' });
    st().undoOp();
    expect(st().terms.map((t) => [t.n, t.amount.x])).toEqual(mirrored);
    expect(st().undo).toBeNull();
  });
  it('a change by hand can be undone, one step: a number added or taken out, an amount, a start', () => {
    const list = () => st().terms.map((t) => [t.id, t.n, t.amount.x, t.amount.y]);
    const opening = list();
    expect(st().undo).toBeNull();
    // a number added: taken back, the rows keep their ids
    st().addTerm(5);
    expect(st().undo).toMatchObject({ label: 'adding number 5', from: 'hand' });
    st().undoOp();
    expect(list()).toEqual(opening);
    // a chip pressed again raises the amount by 1: taken back
    st().addTerm(1);
    expect(find(1)!.amount.x).toBe(3);
    st().undoOp();
    expect(list()).toEqual(opening);
    // an amount and a start
    const id = find(3)!.id;
    st().setAmount(id, { x: 2.5, y: 0 });
    expect(st().undo).toMatchObject({ label: 'changing number 3', from: 'hand' });
    st().setAmount(id, { x: 0, y: 2.5 });
    st().undoOp(); // one step: the start goes back, the amount stays 2.5
    expect(find(3)!.amount).toEqual({ x: 2.5, y: 0 });
    expect(st().undo).toBeNull();
    // a number taken out
    st().removeTerm(id);
    expect(find(3)).toBeUndefined();
    expect(st().undo).toMatchObject({ label: 'taking number 3 out', from: 'hand' });
    st().undoOp();
    expect(find(3)!.id).toBe(id);
    // the number chart puts a number in and takes it out the same way
    st().setNumber(7, true);
    expect(st().undo).toMatchObject({ label: 'adding number 7', from: 'hand' });
    st().setNumber(7, false);
    expect(st().undo).toMatchObject({ label: 'taking number 7 out', from: 'hand' });
    st().undoOp();
    expect(find(7)!.amount.x).toBe(1);
    // a preset loaded, or Start over, cannot be taken back with Undo
    st().addTerm(4);
    st().loadPreset('all99');
    expect(st().undo).toBeNull();
    st().addTerm(-4);
    st().startOver();
    expect(st().undo).toBeNull();
  });
  it('All out can be undone (SPEC 62.2)', () => {
    const before = st().terms.map((t) => [t.n, t.m, t.amount.x, t.amount.y]);
    st().clear();
    expect(st().terms).toEqual([]);
    expect(st().undo).toMatchObject({ label: 'All out', from: 'op' });
    st().undoOp();
    expect(st().terms.map((t) => [t.n, t.m, t.amount.x, t.amount.y])).toEqual(before);
    st().clear();
    st().clear();
    expect(st().undo?.terms.length).toBe(before.length);
  });
  it('what Undo would take back is named as its button is under the list', () => {
    const label = (id: Parameters<ReturnType<typeof st>['applyOp']>[0]) => { st().startOver(); st().applyOp(id); return st().undo?.label; };
    expect(label('times1')).toBe('all numbers + 1');
    expect(label('divide1')).toBe('all numbers − 1');
    expect(label('mirror')).toBe('Mirror');
    expect(label('rate')).toBe('Rate of change');
    expect(label('shift')).toBe('Shift 30°');
    expect(label('smear')).toBe('Smear');
    expect(label('scramble')).toBe('Scramble');
    // Shift is named by the shape, as its button is on every spread: one twelfth on the flat sheet
    st().startOver(); st().setShape('sheet'); st().applyOp('shift');
    expect(st().undo?.label).toBe('Shift 1/12');
    // (on Rings, on the donut: the button's one name, not "Out 30°")
    st().startOver(); st().setSpread('rings'); st().applyOp('shift');
    expect(st().undo?.label).toBe('Shift 30°');
    st().setSpread('stripes');
  });
});

describe('between two positions (SPEC 19)', () => {
  beforeEach(() => st().startOver());
  it('does not start walking: the marker rests at the hollow dot, which opens 30° along', () => {
    st().setMeasure('between');
    expect(st().walking).toBe(false);
    expect(st().loopT).toBe(1);
    expect(st().probe2.u - st().probe.u).toBe(30);
    expect(st().live).toEqual(st().probe2);
  });
});

describe('a reader’s pick and the walk (review items 23 to 25)', () => {
  beforeEach(() => st().startOver());
  it('setProbe by the reader counts the pick; the loop keeps walking with the dot (SPEC 19)', () => {
    st().setMeasure('loop');
    expect(st().walking).toBe(true);
    const picks = st().picks;
    st().setProbe({ u: 10, v: 10 });
    expect(st().walking).toBe(true);
    expect(st().picks).toBe(picks + 1);
    st().setWalking(true);
    st().setProbe({ u: 20, v: 10 }, 'animation');
    expect(st().walking).toBe(true);
  });
  it('a change of shape and Start over stop it too', () => {
    st().setMeasure('loop');
    st().setShape('disc');
    expect(st().walking).toBe(false);
    st().setWalking(true);
    st().startOver();
    expect(st().walking).toBe(false);
  });
});

describe('one coherent update (perf review item 10)', () => {
  beforeEach(() => st().startOver());
  it('loopT and live arrive together, and live keeps its object when it did not move', () => {
    st().setMeasure('loop');
    const seen: [number, number][] = [];
    const off = useStore.subscribe((s) => seen.push([s.loopT, s.live.u]));
    st().setLoopT(0.5);
    off();
    expect(seen).toHaveLength(1);
    expect(seen[0]![1]).toBeCloseTo(180);
    const before = st().live;
    st().setPaint('x');
    expect(st().live).toBe(before);
  });
  it('moving either end of Between stops the walk at the hollow dot; Off stops it', () => {
    st().setMeasure('between');
    st().setWalking(true);
    st().setProbe2({ u: 120, v: 108 });
    expect(st().walking).toBe(false);
    expect(st().loopT).toBe(1);
    st().setWalking(true);
    st().setMeasure('off');
    expect(st().walking).toBe(false);
  });
});

describe('the number chart (SPEC 23.1)', () => {
  beforeEach(() => st().startOver());
  it('a click puts a number in at amount 1 or takes it out; it does not raise an amount', () => {
    st().setNumber(5, true);
    expect(find(5)!.amount.x).toBe(1);
    expect(st().lastAdded!.n).toBe(5);
    st().setNumber(5, true);
    expect(find(5)!.amount.x).toBe(1);
    st().setNumber(1, false);
    expect(find(1)).toBeUndefined();
  });
  // (the tests of the chart's rules went with them, 2026-12-01: mothball/src/store.test.ts)
});

describe('Run (SPEC 41)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); st().startOver(); });
  afterEach(() => { st().stopRun(); vi.useRealTimers(); });
  it('on Shift: one second turns pattern n by −n × 30°; one Undo entry puts the list back', () => {
    const before = st().terms;
    st().toggleRun('shift');
    expect(st().run).toBe('shift');
    expect(st().undo!.label).toBe('Run');
    vi.advanceTimersByTime(1010);
    // the opening list is 2 × pattern 1 + pattern 3. While it runs the store's list follows 10 times a
    // second, on steps of 1.5° (SPEC 54): after 1 s pattern 1 is at −30° or one step short of it
    const deg1 = (Math.atan2(find(1)!.amount.y, find(1)!.amount.x) * 180) / Math.PI;
    expect([-30, -28.5].some((d) => Math.abs(deg1 - d) < 1e-6)).toBe(true);
    expect(st().terms.map((t) => t.id)).toEqual(before.map((t) => t.id));
    expect(st().undo!.terms).toBe(before);
    st().toggleRun('shift'); // pressing it again stops it; the list is the last frame's
    expect(st().run).toBeNull();
    // the last frame came at most a frame before 1010 ms: pattern 1 at −30°, pattern 3 at −90°
    expect(find(1)!.amount.x).toBeCloseTo(2 * Math.cos(Math.PI / 6), 2);
    expect(find(3)!.amount.y).toBeCloseTo(-1, 2);
    expect(st().undo!.label).toBe('Run');
    const stopped = st().terms;
    vi.advanceTimersByTime(500);
    expect(st().terms).toBe(stopped);
    st().undoOp();
    expect(st().terms.map((t) => t.amount)).toEqual(before.map((t) => t.amount));
  });
  it('any other operation, or a change by hand, stops it', () => {
    st().toggleRun('smear');
    vi.advanceTimersByTime(300);
    st().applyOp('mirror');
    expect(st().run).toBeNull();
    expect(st().undo!.label).not.toBe('Run');
    const after = st().terms;
    vi.advanceTimersByTime(300);
    expect(st().terms).toBe(after);
    st().toggleRun('shift');
    vi.advanceTimersByTime(100);
    st().addTerm(5);
    expect(st().run).toBeNull();
  });
  it('every frame gets the list for its time, one list per frame, and the stop keeps the last (SPEC 54)', () => {
    expect(runFrame(5)).toBeNull();
    const base = st().terms;
    st().toggleRun('smear');
    const t = performance.now() + 500;
    const a = runFrame(t)!;
    expect(runFrame(t)).toBe(a);
    // pattern n turned by n² × 15° a second: half a second turns pattern 3 by 67.5°
    const want = runList(base, 'smear', 7.5);
    expect(a.map((x) => x.amount.y)).toEqual(want.map((x) => x.amount.y));
    st().stopRun();
    expect(st().terms).toBe(a);
    expect(runFrame(t)).toBeNull();
  });
  it('the figures’ beats: every frame, every second or every third, by what they cost', () => {
    const beats = (c: number[]) => beatsFor(c, 8).map((b) => b.beat);
    expect(beats([1, 2])).toEqual([1, 1]);
    expect(beats([5])).toEqual([1]);
    expect(beats([12])).toEqual([3]);
    // together they do not fit in a frame: each every second frame, taking turns
    expect(beats([3.5, 6.5])).toEqual([2, 2]);
    expect(beatsFor([3.5, 6.5], 8).map((b) => b.phase)).toEqual([0, 1]);
    // one never fits: never in the same frame as the other, and as few frames as can be
    expect(beats([1, 9])).toEqual([3, 3]);
    expect(beats([30, 30])).toEqual([3, 3]);
    // not measured yet: every frame
    expect(beats([-1, 2])).toEqual([1, 1]);
  });
  it('late frames: one step slower a second, one faster after three calm seconds, no back and forth (SPEC 54.1)', () => {
    // a busy second slows it, up to the most
    let g = { level: 0, calm: 0 };
    for (let i = 0; i < 6; i++) g = giveWay(g.level, g.calm, 0.2);
    expect(g.level).toBe(4);
    // between the two levels nothing changes and the calm count starts again
    expect(giveWay(2, 2, 0.03)).toEqual({ level: 2, calm: 0 });
    // three calm seconds in a row: one step faster
    g = { level: 2, calm: 0 };
    g = giveWay(g.level, g.calm, 0); expect(g.level).toBe(2);
    g = giveWay(g.level, g.calm, 0.004); expect(g.level).toBe(2);
    g = giveWay(g.level, g.calm, 0); expect(g).toEqual({ level: 1, calm: 0 });
    expect(giveWay(0, 0, 0)).toEqual({ level: 0, calm: 0 });
    // the figures give way first (every second, then third frame), then the 3D figure's step
    expect([0, 1, 2, 3, 4].map(yieldBeats)).toEqual([
      { figures: 1, surface: 1 }, { figures: 2, surface: 1 }, { figures: 3, surface: 1 }, { figures: 3, surface: 2 }, { figures: 3, surface: 3 },
    ]);
  });
  it('does not start on an empty list', () => {
    st().clear();
    st().toggleRun('shift');
    expect(st().run).toBeNull();
  });
});

describe('presetPatch: what a preset would give, without giving it', () => {
  beforeEach(() => st().startOver());
  // (each load makes new row ids: compare the rows by what they hold)
  const rows = (p: Record<string, unknown>) => ({ ...p, terms: (p.terms as { n: number; m: number; amount: unknown }[]).map((t) => [t.n, t.m, t.amount]) });

  it('is null for an unknown preset', () => {
    expect(presetPatch('no-such-preset', st())).toBeNull();
  });

  it('changes nothing in the store', () => {
    const before = st();
    presetPatch('r-zeros', st());
    presetPatch('saw', st());
    expect(st()).toBe(before);
  });

  it('a list preset gives the list and keeps the shape and the picture', () => {
    st().setShape('sheet');
    expect(Object.keys(presetPatch('saw', st())!)).toEqual(['terms']);
  });

  it('a scene on another shape gives the shape, the picture and the white dot', () => {
    expect(st().shapeId).not.toBe('sheet');
    const p = presetPatch('r-zeros', st())!;
    expect(p.shapeId).toBe('sheet');
    expect(p.paint).toBe('x');
    expect(p.relief).toBe('x');
    expect(p.reliefSize).toBe(3);
    expect(p.spread).toBe('rings');
    expect(p.probe).toEqual({ u: 0.5, v: 0.5 });
    expect(p.terms!.length).toBe(29);
  });

  it('is exactly what loadPreset sets, for every preset, from two shapes', () => {
    for (const shape of ['horn', 'sheet'] as const) {
      for (const pr of PRESETS) {
        st().startOver();
        st().setShape(shape);
        const p = presetPatch(pr.id, st())!;
        st().loadPreset(pr.id);
        const s = st() as unknown as Record<string, unknown>;
        const got = Object.fromEntries(Object.keys(p).map((k) => [k, s[k]]));
        expect(rows(got)).toEqual(rows(p as Record<string, unknown>));
      }
    }
  });
});

describe('the pin: the centre of a spread, apart from the white dot', () => {
  beforeEach(() => st().startOver());
  afterEach(() => st().startOver());
  const at = (u: number, v: number) => spreadGNow(SHAPES[st().shapeId], u, v);

  it('starts at the shape’s start place, as the white dot does', () => {
    expect(st().pin).toEqual(SHAPES[st().shapeId].start);
    expect(st().pin).toEqual(st().probe);
  });

  it('with a spread on, moving the white dot moves neither the pattern nor the spread key', () => {
    st().setSpread('swirl');
    const key = spreadKeyOf(st());
    const before = [at(10, 20), at(200, 300), at(95, 140)];
    st().setProbe({ u: 120, v: 40 });
    expect(st().probe).toEqual({ u: 120, v: 40 });
    expect(spreadKeyOf(st())).toBe(key);
    expect([at(10, 20), at(200, 300), at(95, 140)]).toEqual(before);
    // the white dot reads the pattern where it is: no longer 0 there
    expect(at(120, 40)).not.toBe(0);
  });

  it('choosing a spread does not move the pin', () => {
    st().setProbe({ u: 120, v: 40 });
    const pin = st().pin;
    st().setSpread('rings');
    expect(st().pin).toEqual(pin);
  });

  it('setPin moves the centre', () => {
    st().setSpread('rings');
    const key = spreadKeyOf(st());
    st().setPin({ u: 90, v: 30 });
    expect(st().pin).toEqual({ u: 90, v: 30 });
    expect(spreadKeyOf(st())).not.toBe(key);
    // Rings: g is the distance from the pin, 0 at the pin itself
    expect(at(90, 30)).toBeCloseTo(0, 9);
    expect(at(st().probe.u, st().probe.v)).toBeGreaterThan(1);
  });

  it('a scene with a spread sets the pin where it sets the white dot', () => {
    for (const pr of PRESETS) {
      if (!pr.scene?.spread) continue;
      st().startOver();
      st().setProbe({ u: 100, v: 100 });
      st().loadPreset(pr.id);
      expect(st().pin, pr.id).toEqual(st().probe);
    }
    st().loadPreset('r-zeros');
    expect(st().pin).toEqual({ u: 0.5, v: 0.5 });
  });

  it('a change of shape puts the pin at the new shape’s start', () => {
    st().setSpread('fan');
    st().setPin({ u: 90, v: 30 });
    st().setShape('sheet');
    expect(st().pin).toEqual(SHAPES.sheet.start);
    st().setPin({ u: 0.2, v: 0.7 });
    st().startOver();
    expect(st().pin).toEqual(SHAPES[st().shapeId].start);
  });
});
