import { describe, expect, it } from 'vitest';
import { controlOf, cut, kindOf, nameOf, panelOf, typedNumber, type El } from './name';
import { Batcher } from './batch';
import { diffRows, rowsOf } from './terms';
import { shouldRecord } from './index';

/** A small stand-in for a DOM element. */
function el(tag: string, o: { id?: string; text?: string; attrs?: Record<string, string>; cls?: string[]; parent?: El | null } = {}): El {
  return {
    tagName: tag.toUpperCase(),
    id: o.id ?? '',
    textContent: o.text ?? '',
    parentElement: o.parent ?? null,
    getAttribute: (n) => o.attrs?.[n] ?? null,
    classList: { contains: (c) => (o.cls ?? []).includes(c) },
  };
}

describe('cut', () => {
  it('makes one line and cuts to the limit in whole characters', () => {
    expect(cut('  a\n\tb  ')).toBe('a b');
    expect(cut('x'.repeat(100))).toHaveLength(80);
    expect(cut('😀'.repeat(5), 3)).toBe('😀😀😀');
    expect(cut(`a${String.fromCharCode(7)}b${String.fromCharCode(0x202e)}c`)).toBe('a b c');
    expect(cut(undefined)).toBe('');
    expect(cut(42)).toBe('');
  });
});

describe('naming a control', () => {
  it('prefers aria-label, then the visible text, then the title', () => {
    expect(nameOf(el('button', { attrs: { 'aria-label': 'Fold: Position' }, text: '▾' }))).toBe('Fold: Position');
    expect(nameOf(el('button', { text: '  Start over ' }))).toBe('Start over');
    expect(nameOf(el('button', { attrs: { title: 'Remove' } }))).toBe('Remove');
    expect(nameOf(el('button', { text: 'y'.repeat(200) }))).toHaveLength(80);
  });
  it('names chart cells and chips by their number, and options with their group', () => {
    expect(nameOf(el('button', { cls: ['nc'], attrs: { 'data-n': '7', 'aria-label': '7, prime, in the donut' } }))).toBe('cell 7');
    expect(nameOf(el('button', { cls: ['chip'], text: '3', attrs: { 'aria-label': 'Whole number 3. Drag onto the donut' } }))).toBe('chip 3');
    const group = el('div', { attrs: { role: 'radiogroup', 'aria-label': 'Paint by' } });
    expect(nameOf(el('button', { attrs: { role: 'radio' }, text: 'Length', parent: group }))).toBe('Paint by: Length');
  });
  it('never reads a text box value: it uses the label round it', () => {
    const label = el('label', { text: 'or type a whole number' });
    const box = el('input', { text: 'SECRET', parent: label, attrs: { placeholder: '−99 to 99' } });
    expect(nameOf(box)).toBe('or type a whole number');
    expect(nameOf(el('textarea', { text: 'typed words' }))).toBe('textarea');
  });
  it('finds the control above the pressed element, and its kind', () => {
    const btn = el('button', { text: 'x' });
    const span = el('span', { parent: btn });
    expect(controlOf(span)).toBe(btn);
    expect(controlOf(el('div', { parent: el('body') }))).toBeNull();
    expect(kindOf(el('button', { cls: ['nc'] }))).toBe('cell');
    expect(kindOf(el('button', { cls: ['chip'] }))).toBe('chip');
    expect(kindOf(el('button', { attrs: { role: 'radio' } }))).toBe('tab');
    expect(kindOf(el('button', { parent: el('span', { cls: ['stepper'] }) }))).toBe('stepper');
    expect(kindOf(el('input'))).toBe('box');
    expect(kindOf(el('button'))).toBe('button');
  });
});

describe('the panel a control is in', () => {
  it('fold panel id, strip group caption, figure, section name', () => {
    const fold = el('section', { id: 'fold-chart' });
    expect(panelOf(el('button', { parent: el('div', { parent: fold }) }))).toBe('chart');
    expect(panelOf(el('button', { parent: el('div', { cls: ['strip-group'], attrs: { 'aria-label': 'PAINT' } }) }))).toBe('PAINT');
    expect(panelOf(el('canvas', { parent: el('div', { cls: ['stagebox'] }) }))).toBe('figure');
    expect(panelOf(el('button', { parent: el('section', { attrs: { 'aria-label': 'In the saddle' } }) }))).toBe('In the shape');
    expect(panelOf(el('button', { parent: el('section', { attrs: { 'aria-labelledby': 'poly-title' } }) }), (id) => (id === 'poly-title' ? 'Polynomials and binomials' : null))).toBe('Polynomials and binomials');
    expect(panelOf(el('button', { parent: el('section', { attrs: { 'aria-labelledby': 'wire-t-disc' } }) }))).toBe('wire disc');
    expect(panelOf(el('button', { parent: el('div', { cls: ['bench-right'] }) }))).toBe('right dock');
    expect(panelOf(el('button'))).toBe('page');
  });
});

describe('typed numbers', () => {
  it('keeps a number, never other text', () => {
    expect(typedNumber('−12')).toBe(-12);
    expect(typedNumber(' 90° ')).toBe(90);
    expect(typedNumber('3.5')).toBe(3.5);
    expect(typedNumber('my name')).toBeNull();
    expect(typedNumber('1e9')).toBeNull();
  });
});

describe('when to record', () => {
  it('never from disk, never under do-not-track or GPC', () => {
    expect(shouldRecord({ protocol: 'https:', hasFetch: true })).toBe(true);
    expect(shouldRecord({ protocol: 'file:', hasFetch: true })).toBe(false);
    expect(shouldRecord({ protocol: 'https:', host: 'someone.github.io', hasFetch: true })).toBe(false);
    expect(shouldRecord({ protocol: 'https:', host: 'example.net', hasFetch: true })).toBe(true);
    expect(shouldRecord({ protocol: 'https:', dnt: '1', hasFetch: true })).toBe(false);
    expect(shouldRecord({ protocol: 'https:', gpc: true, hasFetch: true })).toBe(false);
    expect(shouldRecord({ protocol: 'http:', winDnt: '1', hasFetch: true })).toBe(false);
  });
});

/** A clock and timers under the test's control. */
function fakeTime() {
  let t = 0;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let next = 1;
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => { const id = next++; timers.push({ at: t + ms, fn, id }); return id; },
    clearTimer: (h: unknown) => { timers = timers.filter((x) => x.id !== h); },
    async advance(ms: number) {
      const end = t + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const due = timers[0];
        if (!due || due.at > end) break;
        timers.shift();
        t = due.at;
        due.fn();
        await Promise.resolve(); await Promise.resolve();
      }
      t = end;
    },
  };
}

describe('batching', () => {
  it('sends at 40 events, or 5 seconds after the first', async () => {
    const clock = fakeTime();
    const sent: number[] = [];
    const b = new Batcher({ ...clock, send: (body) => { sent.push(JSON.parse(body).length); return true; } });
    for (let i = 0; i < 40; i++) b.push({ i });
    await Promise.resolve();
    expect(sent).toEqual([40]);
    b.push({ i: 'a' });
    await clock.advance(4999);
    expect(sent).toEqual([40]);
    await clock.advance(1);
    expect(sent).toEqual([40, 1]);
  });
  it('after a failed post waits a minute, keeps the events, and gives up after three failures', async () => {
    const clock = fakeTime();
    const tries: number[] = [];
    const b = new Batcher({ ...clock, send: () => { tries.push(clock.now()); return false; } });
    b.push({ a: 1 });
    await clock.advance(5000);
    expect(tries).toEqual([5000]);
    b.push({ a: 2 });
    await clock.advance(30000);
    expect(tries).toHaveLength(1); // nothing within the minute
    expect(b.queue).toHaveLength(2);
    await clock.advance(30000);
    expect(tries).toEqual([5000, 65000]);
    await clock.advance(60000);
    expect(tries).toHaveLength(3);
    expect(b.dead).toBe(true);
    b.push({ a: 3 });
    expect(b.queue).toHaveLength(0);
  });
  it('on leaving sends everything at once as beacons, each under the size limit', () => {
    const clock = fakeTime();
    const bodies: string[] = [];
    const b = new Batcher({ ...clock, send: (body, beacon) => { expect(beacon).toBe(true); bodies.push(body); return true; } }, { bytes: 2000 });
    for (let i = 0; i < 30; i++) b.push({ i, pad: 'p'.repeat(100) });
    b.flush(true);
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.every((x) => x.length <= 2000)).toBe(true);
    expect(bodies.reduce((n, x) => n + JSON.parse(x).length, 0)).toBe(30);
  });
});

describe('the list of numbers', () => {
  it('says what was added, removed and changed', () => {
    const a = rowsOf([{ n: 1, m: 0, amount: { x: 1, y: 0 } }, { n: 3, m: 0, amount: { x: 1, y: 0 } }, { n: 2, m: 1, amount: { x: 1, y: 0 } }]);
    const b = rowsOf([{ n: 1, m: 0, amount: { x: 2, y: 0 } }, { n: 5, m: 0, amount: { x: 1, y: 0 } }, { n: 2, m: 1, amount: { x: 1, y: 0 } }]);
    expect(diffRows(a, b)).toEqual({ add: ['5'], rm: ['3'], amt: ['1'] });
    expect(rowsOf([{ n: 1, m: 0, amount: { x: 1 / 3, y: NaN } }])).toEqual([[1, 0, 0.333, 0]]);
  });
});

interface ReportModule {
  safe(v: unknown, max?: number): string;
  parseLines(text: string): Record<string, unknown>[];
  summarize(events: Record<string, unknown>[], o?: { who?: string | null }): {
    sessions: { id: string; presses: number; len: number; owner: boolean }[];
    controls: Map<string, { c: string; count: number; sessions: Set<string> }>;
    seen: Map<string, { ms: number; sessions: number }>;
    scroll: Map<string, number[]>;
    presets: Map<string, { loads: number; rm: number; add: number; amt: number; removed: Map<string, number> }>;
    gestures: Map<string, number[]>;
  };
  render(r: unknown): string;
}

describe('the report', async () => {
  const path = new URL('../../scripts/telemetry-report.mjs', import.meta.url).href;
  const R = (await import(/* @vite-ignore */ path)) as ReportModule;
  const line = (ev: object[]) => JSON.stringify({ at: '2026-11-27T10:00:00.000Z', ev });
  const text = [
    line([
      { e: 'start', t: 0, s: 'aaaa', w: 1440, h: 900, shape: 'donut' },
      { e: 'press', t: 100, s: 'aaaa', c: 'Start over', k: 'button', p: 'VIEW' },
      { e: 'press', t: 200, s: 'aaaa', c: 'Start over', k: 'button', p: 'VIEW' },
      { e: 'seen', t: 10000, s: 'aaaa', ms: { chart: 4000, figure: 9000 } },
      { e: 'scroll', t: 300, s: 'aaaa', w: 'page', y: 500, of: 1000 },
      { e: 'scroll', t: 400, s: 'aaaa', w: 'page', y: 250, of: 1000 },
    ]),
    'not json at all',
    line([
      { e: 'seen', t: 20000, s: 'aaaa', ms: { chart: 6000, figure: 19000 } },
      { e: 'preset', t: 1000, s: 'aaaa', v: 'Pulled apart' },
      { e: 'terms', t: 1600, s: 'aaaa', add: ['1', '2', '3'], rm: [], amt: [] },
      { e: 'terms', t: 5000, s: 'aaaa', add: [], rm: ['2'], amt: [] },
      { e: 'terms', t: 9000, s: 'aaaa', add: [], rm: ['3'], amt: ['1'] },
      { e: 'gesture', t: 9500, s: 'aaaa', k: 'dot', ms: 800 },
    ]),
    line([
      { e: 'start', t: 0, s: 'bbbb', who: 'owner' },
      { e: 'press', t: 50, s: 'bbbb', who: 'owner', c: 'Start over', k: 'button', p: 'VIEW' },
      { e: 'seen', t: 10000, s: 'bbbb', who: 'owner', ms: { chart: 1000 } },
      { e: 'press', t: 60, s: 'bbbb', who: 'owner', c: `evil${String.fromCharCode(27)}[2J${String.fromCharCode(0x202e)}`, k: 'button', p: 'x' },
    ]),
  ].join('\n');

  it('adds up presses, time on screen (the last total of each session), scrolling and presets', () => {
    const r = R.summarize(R.parseLines(text));
    expect(r.sessions.map((s) => s.id).sort()).toEqual(['aaaa', 'bbbb']);
    const so = [...r.controls.values()].find((c) => c.c === 'Start over')!;
    expect(so.count).toBe(3);
    expect(so.sessions.size).toBe(2);
    expect(r.seen.get('chart')).toEqual({ ms: 7000, sessions: 2 });
    expect(r.seen.get('figure')!.ms).toBe(19000);
    expect(r.scroll.get('page')).toEqual([0.5]);
    const p = r.presets.get('Pulled apart')!;
    expect(p.loads).toBe(1);
    expect(p.rm).toBe(2);
    expect(p.add).toBe(0); // the load itself is not an edit
    expect(p.amt).toBe(1);
    expect(r.gestures.get('dot')).toEqual([800]);
    expect(r.sessions.find((s) => s.id === 'aaaa')!.len).toBe(20000);
  });
  it('filters by who', () => {
    expect(R.summarize(R.parseLines(text), { who: 'owner' }).sessions.map((s) => s.id)).toEqual(['bbbb']);
    expect(R.summarize(R.parseLines(text), { who: 'visitor' }).sessions.map((s) => s.id)).toEqual(['aaaa']);
  });
  it('prints strings from the files as data only', () => {
    expect(R.safe(`a${String.fromCharCode(27)}[2J`)).toBe('a?[2J');
    expect(R.safe('z'.repeat(100), 10)).toHaveLength(10);
    const out = R.render(R.summarize(R.parseLines(text)));
    expect(/[\u0000-\u0008\u000b-\u001f\u007f]/.test(out)).toBe(false);
    expect(out.includes(String.fromCharCode(0x202e))).toBe(false);
    expect(out).toContain('Pulled apart');
  });
});
