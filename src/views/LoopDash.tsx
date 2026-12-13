/* The loop dashboard: shown at the top of the dashboard while Measure is on. It follows the
   protractor's loop (Round a loop) or path (Between two positions) from src/core/measure.ts and plots
   what the stored pair does along it. A marker on every figure shows where the walking marker on the
   3D shape is (the store's loopT); pointing at any figure moves that marker.

   Speed (SPEC.md section 18): the walk (path, pairs, turn, pits) is worked out once per change of what
   it depends on and shared by every figure through a one-entry cache; each figure's paths are drawn
   once per walk; a moving marker changes only a clip rectangle, a line, a dot and a data tip. Every
   figure is the body of a FoldPanel, so a folded or out-of-sight figure runs nothing. */

import { memo, useCallback, useId, useMemo } from 'react';
import {
  SHAPES, storedPair, lengthOf, directionOf, fmtNum, fmtPair, fmtDeg, fmtCoord, type Pair, type ShapeInfo, type Term,
} from '../core';
import { measureWalk, walkCycles, loopTurns, countOf, loopCanShrink, PIT_RULE_WORDS, STEPS_RULE_WORDS, type UV } from '../core/measure';
import { wrapPosition } from '../core/shapes';
import { niceTop, POSITIONS_CEILING } from '../core/analyse';
import { useStore, useFigureTerms, useSpreadKey, type LoopKind, type Measure } from '../store';
import { DOT_NAME, DOT_WORD } from '../inspect/dots';
import { GraphPaper, type GPPoint } from '../ui/GraphPaper';
import { FoldPanel } from '../ui/FoldPanel';
import { Plot, Label, valueTicks, waveD, INK, type Scales } from './chart';
import { TOO_FINE, LENGTH_BAND_PX } from './trace';
import { Card, pairRows } from './common';
import { Fx } from '../ui/Fx';
import { fmtClimb, climbAxis, rawPoints } from './ViewDirection';
import { Scope, ScopeTools, useScopeState } from './Scope';
import { CorkBox, LookRadio, useLook, lookShort, corkTop, type Look } from './Corkscrew';
import { coordAt, coordPlain, fmtTick } from './words';
import { MathsNotes } from '../app/panelMaths';

/* The walk is core's measureWalk: the same path, the same steps and the same pit rule as the Measure
   panel and the shape (walkSteps: at least 720, and 36 for each time the fastest pattern goes round). */
/** The graph paper redrawn only when its own props change (it places its labels on every draw). */
const PaperMemo = memo(GraphPaper);
const H = 250;

interface Walked {
  shape: ShapeInfo;
  path: UV[];
  /** 0 … 1 for each point of the path. */
  f: number[];
  pairs: Pair[];
  lens: number[];
  unwrapped: (number | null)[];
  raw: (number | null)[];
  total: number;
  throughPit: boolean;
  /** The path crosses a seam the stored pairs do not join across (from walkTurn): no turn, no count. */
  noJoin: boolean;
  jumpInside: boolean;
  pinInside: boolean;
  pits: number[];
  isLoop: boolean;
  canShrink: boolean;
  what: string;
  /** How many times the fastest pattern goes round along the walk (for drawing it truthfully). */
  cycles: number;
  /** Times round the loop's coordinate before it is back where it started: 2 round the Möbius strip. */
  turns: 1 | 2;
  /** Round the Möbius strip: the fixed line that says the loop goes twice round, else null. */
  twice: string | null;
}

/* one walk shared by every figure: worked out again only when one of its inputs changes */
let cache: { key: unknown[]; W: Walked } | null = null;

function useWalk(): Walked {
  const shapeId = useStore((s) => s.shapeId);
  // (while a run is on, on the figures' beat: SPEC 54)
  const terms = useFigureTerms('loop');
  const measure = useStore((s) => s.measure);
  const loop = useStore((s) => s.loop);
  const loopSize = useStore((s) => s.loopSize);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  // (on a spread the pairs depend on it and on the pin too, SPEC 58)
  const spread = useSpreadKey();
  const key = [shapeId, terms, measure, loop, loopSize, probe, probe2, spread];
  if (!cache || cache.key.some((k, i) => k !== key[i])) cache = { key, W: walk(SHAPES[shapeId], terms, measure, loop, loopSize, probe, probe2) };
  return cache.W;
}

function walk(shape: ShapeInfo, terms: Term[], measure: Measure, loop: LoopKind, loopSize: number, probe: UV, probe2: UV): Walked {
  // the one walk (core measureWalk): the same path, steps, turn and pits as the Measure panel
  const kind = measure === 'between' ? 'between' : 'loop';
  const { route, walk: w } = measureWalk(shape, terms, kind, probe, probe2, loop, loopSize);
  const path = route.points;
  const n = path.length;
  const f = path.map((_, i) => i / (n - 1));
  // the pair stored at each position (read on the shape's own side of the 0° line: on the Möbius strip
  // the second round is the other side of the middle line)
  const pairs = path.map((p) => { const q = wrapPosition(shape, p); return storedPair(shape, terms, q.u, q.v); });
  const lens = pairs.map(lengthOf);
  const raw = pairs.map(directionOf);
  const d0 = raw.find((d) => d !== null) ?? 0;
  const unwrapped = w.cum.map((c, i) => (raw[i] === null ? null : d0 + c));
  // a pit at the very end of a loop is the one at its start
  const pits = w.pits.filter((t, _i, a) => !(kind === 'loop' && t > 1 - 1e-6 && a.some((q) => q < 1e-6)));
  const isLoop = kind === 'loop';
  const turns = isLoop ? loopTurns(shape, loop) : 1;
  const what = kind === 'between'
    ? 'from the white dot to the hollow one, in a straight line in the coordinates'
    : loop === 'circle'
      ? `a small circle of size ${fmtNum(loopSize)} round ${DOT_NAME.white}`
      : loop === 'u'
        ? `${turns === 2 ? 'twice' : 'once'} ${coordPlain(shape.u)}, at ${coordAt(shape.v, probe.v)}${turns === 2 ? `, then at ${fmtCoord(1 - probe.v, shape.v.unit)} on the second round` : ''}`
        : `once ${coordPlain(shape.v)}, at ${coordAt(shape.u, probe.u)}`;
  return {
    shape, path, f, pairs, lens, unwrapped, raw, total: w.total, throughPit: w.throughPit, noJoin: w.noJoin, jumpInside: w.jumpInside, pinInside: w.pinInside, pits,
    isLoop, canShrink: isLoop && loopCanShrink(shape, loop), what, cycles: walkCycles(shape, terms, kind, loop),
    turns,
    twice: turns === 2 ? `This loop goes twice round the strip: that is how far it is back to where you started.${Math.abs(probe.v - 0.5) < 1e-9 ? ' (On the middle line it meets itself after once round; it goes twice round here too, for one rule.)' : ''}` : null,
  };
}

/* everything the figures draw, once per walk */
interface Series {
  span: number;
  tAxis: { xDomain: [number, number]; xTicks: number[]; xTick(v: number): string; xName: string };
  ls: [number, number][]; ds: [number, number][]; rs: [number, number][];
  ltop: number; ax: { lo: number; hi: number; ticks: number[] };
  countLine: string; paperLine: string; allZero: boolean;
}
const seriesOf = (() => {
  let last: { W: Walked; S: Series } | null = null;
  return (W: Walked): Series => {
    if (last && last.W === W) return last.S;
    // round the loop in degrees (0° to 720° twice round the Möbius strip), along a path 0 to 1
    const span = W.isLoop ? 360 * W.turns : 1;
    const ls = W.lens.map((l, i) => [W.f[i]! * span, l] as [number, number]);
    const ds = W.unwrapped.map((d, i) => [W.f[i]! * span, d ?? NaN] as [number, number]);
    const rs = rawPoints(W.f.map((f) => f * span), W.raw);
    const count = countOf(W.total);
    const turned = `turned ${W.total >= 0 ? '+' : ''}${fmtClimb(W.total)} in all = ${fmtNum(W.total / 360, 2)} × 360°`;
    const allZero = W.lens.every((l) => l < 1e-9);
    // validity first (the same checks the Measure panel makes): nothing stored, a seam that does not
    // join up, a pit on the way; only then a total and a count
    const where = W.isLoop ? 'loop' : 'path';
    const countLine = allZero
      ? `Nothing is stored: every position on this ${where} holds (0, 0), so there is no direction to follow.`
      : W.noJoin
        ? `The stored pairs do not join up where this ${where} crosses the 0° line, so the turn means nothing here: no total and no count.`
        : W.throughPit
          ? `This ${where} passes through a pit, where the pair is (0, 0) and has no direction, so there is no total turn${W.isLoop ? ' and no count' : ''}.`
          : !W.isLoop
            ? `The direction turned ${W.total >= 0 ? '+' : ''}${fmtClimb(W.total)} from the white dot to the hollow one.`
            : `${turned}, so the count is ${fmtNum(count)}.${W.twice ? ` ${W.twice}` : ''}`;
    const paperLine = allZero
      ? 'Every stored pair here is (0, 0), so the whole path sits on (0, 0).'
      : W.noJoin
        ? 'The path does not close up: its two ends are different pairs at one position.'
        : !W.isLoop
        ? 'The path of the pair from one end to the other; (0, 0) is marked.'
        : W.throughPit
          ? 'The path passes through (0, 0): that is the pit on the loop.'
          : `The path goes ${count === 0 ? '0 times' : Math.abs(count) === 1 ? 'once' : `${Math.abs(count)} times`} round (0, 0)${count < 0 ? ', clockwise' : ''}: that is the count.${W.canShrink && count !== 0 ? (W.jumpInside ? ` ${W.pinInside ? 'The pin' : 'A place where every direction meets'} is inside the loop${W.pinInside ? ', where every direction meets' : ''}: no pit is needed.` : ' The loop can shrink to a point, and the pairs have one value everywhere inside, so a pit is inside the loop.') : ''}`;
    const S: Series = {
      span,
      tAxis: {
        xDomain: [0, span], xTicks: W.isLoop ? [0, 0.25, 0.5, 0.75, 1].map((q) => q * span) : [0, 0.25, 0.5, 0.75, 1],
        xTick: (v: number) => (W.isLoop ? `${fmtNum(v)}°` : fmtNum(v)),
        xName: W.isLoop ? (W.turns === 2 ? 'how far round the loop, degrees (twice round the strip)' : 'how far round the loop, degrees') : 'how far along the path, 0 to 1',
      },
      ls, ds, rs,
      ltop: niceTop(Math.max(0.01, ...W.lens) * 1.15),
      ax: climbAxis(W.unwrapped),
      countLine, paperLine, allZero,
    };
    last = { W, S };
    return S;
  };
})();

const iAt = (W: Walked, t: number) => Math.max(0, Math.min(W.path.length - 1, Math.round(t * (W.path.length - 1))));
function whereRows(W: Walked, i: number) {
  const p = wrapPosition(W.shape, W.path[i]!);
  return [
    { name: W.isLoop ? 'round the loop' : 'along the path', value: W.isLoop ? `${fmtNum(Math.round(W.f[i]! * 360 * W.turns * 10) / 10, 1)}°` : fmtNum(W.f[i]!) },
    { name: coordPlain(W.shape.u), value: fmtCoord(p.u, W.shape.u.unit) },
    { name: coordPlain(W.shape.v), value: fmtCoord(p.v, W.shape.v.unit) },
  ];
}
const toCome = { kind: 'faint' as const, ink: 'faint' as const, label: 'still to come' };

/* ---------- the dashboard ---------- */

/** The loop's figures in the dashboard, while a measure tool is on. */
export function LoopDash() {
  const measure = useStore((s) => s.measure);
  const look = useLook();
  const scope = useScopeState();
  if (measure === 'off') return null;
  const isLoop = measure === 'loop';
  return (
    <div className="views-dash" aria-label={isLoop ? 'Along your loop' : 'Between your two positions'}>
      <LoopBar />
      <div className="views-grid">
        <div className="views-cell" data-dash="loop-scope">
          <FoldPanel id="loop-scope" fig title="Scope" tools={<ScopeTools st={scope} />} nearMargin={0}>{() => <ScopeBody st={scope} />}</FoldPanel>
        </div>
        <div className="views-cell">
          <FoldPanel id="loop-paper" fig title="X-Y" nearMargin={0}>{() => <LoopPaper />}</FoldPanel>
        </div>
        <div className="views-cell" data-dash="loop-cork">
          <FoldPanel id="loop-cork" fig title="Corkscrew of the loop" tools={<LookRadio look={look} />} nearMargin={0}>{() => <LoopCork look={look} />}</FoldPanel>
        </div>
        <div className="views-cell">
          <FoldPanel id="loop-length" fig title="Length round the loop" nearMargin={0}>{() => <LoopLength />}</FoldPanel>
        </div>
        <div className="views-cell">
          <FoldPanel id="loop-direction" fig title="Direction and the count" nearMargin={0}>{() => <LoopDirection />}</FoldPanel>
        </div>
      </div>
    </div>
  );
}

/** The transport bar: what is measured, Run / Stop, Back to the start, hear x / y. */
function LoopBar() {
  const W = useWalk();
  const walking = useStore((s) => s.walking);
  const setWalking = useStore((s) => s.setWalking);
  const setLoopT = useStore((s) => s.setLoopT);
  // the loop's two traces for the sound: one trip, evenly spaced, the end not repeated; the same
  // array objects while the trace is unchanged
  return (
    <div className="views-dash-head">
      <h3>{W.isLoop ? 'Along your loop' : 'Between your two positions'}</h3>
      <span className="views-dash-what">{W.what}.{W.twice ? ` ${W.twice}` : ''}</span>
      <span className="views-dash-tools">
        <button type="button" className="tbtn" aria-pressed={walking} onClick={() => setWalking(!walking)}>{walking ? 'Stop' : 'Run'}</button>
        <button type="button" className="tbtn" onClick={() => { setWalking(false); setLoopT(0); }}>Back to the start</button>
      </span>
    </div>
  );
}

function ScopeBody({ st }: { st: ReturnType<typeof useScopeState> }) {
  const W = useWalk();
  return <Scope pairs={W.pairs} isLoop={W.isLoop} st={st} cycles={W.cycles} note={W.twice} span={360 * W.turns} />;
}

/** The solid "already covered" copy of a trace: drawn once, clipped to the part left of the marker. */
function useSweep() {
  const id = 'vsw' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return {
    clip: `url(#${id})`,
    rect: (s: Scales, x: number) => <defs><clipPath id={id}><rect x={0} y={0} width={Math.max(0, s.x(x))} height={s.h} /></clipPath></defs>,
  };
}

function LoopLength() {
  const W = useWalk();
  const S = seriesOf(W);
  const loopT = useStore((s) => s.loopT);
  const setLoopT = useStore((s) => s.setLoopT);
  const sweep = useSweep();
  const iNow = iAt(W, loopT), T = W.f[iNow]! * S.span;
  return (
    <Card id="loop-length" title={`Length of the stored pair ${W.isLoop ? 'round the loop' : 'along the path'}`}
      sub={S.allZero ? `Nothing is stored: every position on this ${W.isLoop ? 'loop' : 'path'} holds (0, 0).` : undefined}
      maths={{ id: 'loop-length', render: () => <LoopFacts which="length" n={W.path.length} isLoop={W.isLoop} /> }}>
      <Plot height={H} {...S.tAxis} yDomain={[0, S.ltop]} yTicks={valueTicks(0, S.ltop, 4)} yTick={fmtTick}
        yName="length of the pair" ariaLabel="Length of the stored pair along the loop"
        legend={[{ kind: 'line', ink: 'aqua', label: 'length' }, toCome, ...(W.pits.length ? [{ kind: 'marker' as const, ink: 'bad' as const, label: 'pit' }] : []), { kind: 'pick', ink: 'axis', label: `${DOT_WORD.travelling} on the shape` }]}
        legendUnder onHoverAt={(x) => { if (x !== null) setLoopT(x / S.span); }}
        tip={(x) => { const i = iAt(W, x / S.span); return { at: { x: W.f[i]! * S.span, y: W.lens[i]! }, rows: [...whereRows(W, i), { name: 'length', value: fmtNum(W.lens[i]!), ink: 'aqua' }] }; }}
        pickedTip={{ at: { x: T, y: W.lens[iNow]! }, rows: [whereRows(W, iNow)[0]!, { name: 'length', value: fmtNum(W.lens[iNow]!), ink: 'aqua' }] }}
        dataKey={[W]}
        data={(s) => {
          const { d, band } = waveD(s, S.ls, W.cycles, LENGTH_BAND_PX);
          const look = band ? { fill: INK.aqua, stroke: INK.aqua, strokeWidth: 0.6 } : { fill: 'none', stroke: INK.aqua, strokeWidth: 1.5 };
          return (
            <>
              <path d={d} {...look} opacity={0.25} />
              <path d={d} {...look} opacity={band ? 0.55 : 1} clipPath={sweep.clip} />
              {band ? <Label s={s} x={s.w - s.m.r - 8} y={s.m.t + 14} anchor="end">{TOO_FINE}</Label> : null}
              {W.pits.map((t, i) => (
                <g key={t} pointerEvents="none">
                  <circle cx={s.x(t * S.span)} cy={s.y(0)} r={4.5} fill="#fff" stroke={INK.bad} strokeWidth={1.5} />
                  {i === 0 ? <Label s={s} x={s.x(t * S.span)} y={s.y(0) - 16} anchor={W.pits.length > 1 ? 'start' : 'middle'}>{W.pits.length > 1 ? `${W.pits.length} pits: the pair is (0, 0)` : 'pit: the pair is (0, 0)'}</Label> : null}
                </g>
              ))}
            </>
          );
        }}
        marks={(s) => <>{sweep.rect(s, T)}{marker(s, T, W.lens[iNow]!)}</>}
      />
    </Card>
  );
}

function marker(s: Scales, T: number, y: number | null) {
  return (
    <g pointerEvents="none">
      <line x1={s.x(T)} x2={s.x(T)} y1={s.m.t} y2={s.h - s.m.b} stroke={INK.axis} strokeWidth={0.8} strokeDasharray="3 2" />
      {y !== null && Number.isFinite(y) ? <circle cx={s.x(T)} cy={s.y(y)} r={4} fill="#fff" stroke={INK.axis} strokeWidth={1.5} /> : null}
    </g>
  );
}

function LoopDirection() {
  const W = useWalk();
  const S = seriesOf(W);
  const loopT = useStore((s) => s.loopT);
  const setLoopT = useStore((s) => s.setLoopT);
  const sweep = useSweep();
  const iNow = iAt(W, loopT), T = W.f[iNow]! * S.span;
  const first = W.unwrapped.find((d) => d !== null) ?? 0;
  return (
    <Card id="loop-direction" title={`Direction of the stored pair ${W.isLoop ? 'round the loop' : 'along the path'}, unwrapped`}
      sub={S.countLine}
      maths={{ id: 'loop-direction', render: () => <LoopCountMaths W={W} /> }}>
      <Plot height={H} {...S.tAxis} margin={{ l: 56 }} yDomain={[S.ax.lo, S.ax.hi]} yTicks={S.ax.ticks} yTick={fmtClimb}
        yName="direction, degrees" ariaLabel="Direction of the stored pair along the loop, unwrapped"
        legend={[{ kind: 'line', ink: 'aqua', label: 'direction, unwrapped' }, { kind: 'dashed', ink: 'faint', label: 'direction 0° to 360°' }, toCome, { kind: 'pick', ink: 'axis', label: `${DOT_WORD.travelling} on the shape` }]}
        legendUnder onHoverAt={(x) => { if (x !== null) setLoopT(x / S.span); }}
        tip={(x) => {
          const i = iAt(W, x / S.span), u = W.unwrapped[i] ?? null;
          return { at: u === null ? undefined : { x: W.f[i]! * S.span, y: u }, rows: [...whereRows(W, i), { name: 'direction', value: W.raw[i] == null ? 'none' : fmtDeg(W.raw[i]!), ink: 'aqua' }, { name: 'turned so far', value: u === null || W.noJoin || W.throughPit ? 'none' : fmtClimb(u - first), ink: 'aqua' }] };
        }}
        pickedTip={W.unwrapped[iNow] == null ? null : { at: { x: T, y: W.unwrapped[iNow]! }, rows: [whereRows(W, iNow)[0]!, { name: 'direction', value: fmtDeg(W.raw[iNow]!), ink: 'aqua' }] }}
        dataKey={[W]}
        data={(s) => {
          // the unwrapped direction climbs (no band); the plain direction 0° to 360° is a fast sawtooth
          // for a fast pattern, drawn as the band it fills when too fine
          const { d } = waveD(s, S.ds, 0);
          const raw = waveD(s, S.rs, W.cycles);
          return (
            <>
              {raw.band
                ? <path d={raw.d} fill={INK.faint} stroke="none" opacity={0.35} pointerEvents="none" />
                : <path d={raw.d} fill="none" stroke={INK.faint} strokeWidth={1} strokeDasharray="3 3" pointerEvents="none" />}
              <path d={d} fill="none" stroke={INK.aqua} strokeWidth={1.5} opacity={0.25} />
              <path d={d} fill="none" stroke={INK.aqua} strokeWidth={1.5} clipPath={sweep.clip} />
              {raw.band ? <Label s={s} x={s.m.l + 8} y={s.h - s.m.b - 30}>{`direction 0° to 360°: ${TOO_FINE}`}</Label> : null}
            </>
          );
        }}
        marks={(s) => <>{sweep.rect(s, T)}{marker(s, T, W.unwrapped[iNow] ?? null)}</>}
      />
    </Card>
  );
}

/** The facts of a loop figure that only plots, for its maths opened in place (SPEC section 38). */
const LoopFacts = memo(function LoopFacts({ which, n, isLoop }: { which: 'length' | 'paper' | 'cork'; n: number; isLoop: boolean }) {
  const where = isLoop ? 'round the loop' : 'along the path';
  const items: [string, string][] = which === 'length'
    ? [
      ['Plotted', `the length of the stored pair, √(x × x + y × y) (Pythagoras), against how far ${where}, at the ${fmtNum(n)} points of the walk.`],
      ['Pits', `where the length touches 0 the pair is (0, 0) and its direction is lost. ${PIT_RULE_WORDS}`],
      ['Band', 'where one wave would be narrower than 3 pixels the band it fills is drawn.'],
    ]
    : which === 'paper'
      ? [
        ['Plotted', `y against x, the stored pair at each of the ${fmtNum(n)} points of the walk, joined in order: the scope’s two traces plotted against each other.`],
        ['Steps', `the part covered so far grows in steps of 1/90 ${where} and ${DOT_NAME.travelling} in steps of 1/180 (the graph paper redraws at most that often).`],
        ['Scale', 'fits the longest pair with 15% to spare.'],
      ]
      : [
        ['Plotted', `x and y of the stored pair, each on a sheet of graph paper standing at its place ${where}, at the ${fmtNum(n)} points of the walk, joined.`],
        ['Views', 'from the front and from above it is the scope’s two traces; from the end it is the X-Y figure.'],
        ['Drawing', 'a turned box seen straight on, no perspective (an orthographic projection).'],
      ];
  return <MathsNotes items={items} />;
});

/** "The maths used" for the count round the loop (or the turn along the path), once per walk. */
const LoopCountMaths = memo(function LoopCountMaths({ W }: { W: Walked }) {
  const steps = W.path.length - 1;
  const ok = !(W.throughPit || W.noJoin) && !W.lens.every((l) => l < 1e-9);
  const total = `${W.total >= 0 ? '+' : ''}${fmtClimb(W.total)}`;
  return (
    <>
      <Fx nameWidth={7}
        title={W.isLoop ? 'The count (the winding number): add up the changes of direction step by step round the loop, ÷ 360°' : 'The turn on the way: add up the changes of direction step by step'}
        lines={[
          { id: 'turn', name: 'turned', formula: <>(change from step 1 to 2) + (2 to 3) + … over {steps} steps{W.turns === 2 ? ' over the 720° (twice round)' : ''}, each taken the short way (−180° to 180°)</>, value: ok ? total : 'none', ink: 'c' },
          ...(W.isLoop ? [{ id: 'count', name: 'count', ink: 'c' as const, formula: ok ? <>turned ÷ 360° = {total} ÷ 360° = {fmtNum(W.total / 360, 3)}, to the nearest whole number</> : <>none: {W.noJoin ? 'the pairs do not join up' : 'there is no direction on the whole loop'}</>, value: ok ? fmtNum(countOf(W.total)) : 'none' }] : []),
        ]} />
      <MathsNotes items={[
        ['Climb', W.isLoop ? 'each climb of 360° is the pair going once round (0, 0).' : 'how far the pair turns between the two positions.'],
        ['Steps', `${STEPS_RULE_WORDS} Here ${steps} (${fmtNum(W.cycles)} times round for the fastest pattern), at most ${fmtNum(POSITIONS_CEILING - 1)}.`],
        ...(W.twice ? [['Strip', `${W.twice} The second round is on the other side of the middle line.`] as [string, string]] : []),
        ['Split', 'a step whose change of direction is more than 45° is split in two (the pair worked out half-way) until every piece is 45° or less (at most 30 times).'],
        ['Pits', `${PIT_RULE_WORDS} Each pit is marked on “Length round the loop”.`],
        ['Seam', `where the ${W.isLoop ? 'loop' : 'path'} crosses the 0° line of a coordinate that wraps, the pairs either side must agree (to within 0.000001).`],
        ['Curve', 'the direction unwrapped: the first direction plus the turn so far; 1 decimal of a degree.'],
      ]} />
    </>
  );
});

/** X-Y: the path of the stored pair on graph paper. The "covered so far" part moves on in steps of
 *  1/90 of the trip, so the graph paper is drawn at most about 15 times a second while the marker
 *  walks; the marker's own dot moves every frame. */
function LoopPaper() {
  const W = useWalk();
  const S = seriesOf(W);
  const loopT = useStore((s) => s.loopT);
  const setLoopT = useStore((s) => s.setLoopT);
  // GraphPaper places its labels again on every change of its points, so its marker moves in steps of
  // 1/180 of the trip (30 a second in a 6-second trip) rather than on every frame
  const fine = Math.max(1, Math.round((W.pairs.length - 1) / 180));
  const iNow = Math.round(iAt(W, loopT) / fine) * fine;
  const now = W.pairs[Math.min(W.pairs.length - 1, iNow)]!;
  const step = Math.max(1, Math.round((W.pairs.length - 1) / 90));
  const coveredTo = Math.floor(iNow / step) * step;
  const covered = useMemo(() => W.pairs.slice(0, coveredTo + 1), [W, coveredTo]);
  const ext = useMemo(() => niceTop(Math.max(0.01, ...W.lens) * 1.15), [W]);
  const paths = useMemo(() => [
    { id: 'path-all', points: W.pairs, colour: 'aqua' as const, width: 1.2, faint: true },
    ...(covered.length > 1 ? [{ id: 'path', points: covered, colour: 'aqua' as const, width: 1.5, label: W.isLoop ? 'the pair, round the loop so far' : 'the pair, along the path so far' }] : []),
  ], [W, covered]);
  const pts = useMemo(() => {
    const out: GPPoint[] = [
      { id: 'origin', at: { x: 0, y: 0 }, colour: 'bad', shape: 'cross', label: '(0, 0)' },
      { id: 'now', at: now, colour: 'ink', label: `stored pair at ${DOT_NAME.travelling} ${fmtPair(now)}` },
    ];
    if (!W.isLoop) out.push({ id: 'start', at: W.pairs[0]!, colour: 'dim', shape: 'ring', label: 'start' });
    return out;
  }, [W, now]);
  const onHover = useCallback((at: { x: number; y: number } | null) => {
    if (!at) return;
    let best = 0, bd = Infinity;
    W.pairs.forEach((p, i) => { const d = (p.x - at.x) ** 2 + (p.y - at.y) ** 2; if (d < bd) { bd = d; best = i; } });
    setLoopT(W.f[best]!);
  }, [W, setLoopT]);
  return (
    <Card id="loop-paper" title="X-Y: x across, y up, the same two traces plotted against each other" sub={S.paperLine}
      maths={{ id: 'loop-paper', render: () => <LoopFacts which="paper" n={W.path.length} isLoop={W.isLoop} /> }}>
      <div className="views-paper">
        <PaperMemo extent={ext} unitCircle points={pts} paths={paths} steadyHeight
          ariaLabel="Graph paper with the path the stored pair traces round the loop"
          onHover={onHover} />
      </div>
    </Card>
  );
}

/** The corkscrew fed with the loop's pairs: the position along the ruler is how far round the loop
 *  (or along the path) you are; the sheet rides with the walking marker; pointing moves the marker. */
function LoopCork({ look }: { look: Look }) {
  const W = useWalk();
  const S = seriesOf(W);
  const loopT = useStore((s) => s.loopT);
  const setLoopT = useStore((s) => s.setLoopT);
  const iNow = iAt(W, loopT);
  const ts = useMemo(() => W.f.map((f) => f * S.span), [W, S.span]);
  const terms = useFigureTerms('loop');
  const top = useMemo(() => corkTop([W.pairs], terms), [W, terms]);
  const axis = useMemo(() => ({ min: 0, max: S.span, ticks: S.tAxis.xTicks, tick: S.tAxis.xTick, name: S.tAxis.xName }), [S]);
  const first = W.pairs[0]!, last = W.pairs[W.pairs.length - 1]!;
  const fail = W.isLoop && Math.hypot(first.x - last.x, first.y - last.y) > 1e-6;
  const now = W.pairs[iNow]!;
  return (
    <Card id="loop-cork" title={`The stored pair ${W.isLoop ? 'round the loop' : 'along the path'}`}
      sub={lookShort(look.look)}
      maths={{ id: 'loop-cork', render: () => <LoopFacts which="cork" n={W.path.length} isLoop={W.isLoop} /> }}>
      <CorkBox
        ts={ts} pairs={W.pairs} axis={axis}
        liveT={W.f[iNow]! * S.span} livePair={now} look={look} height={300} top={top} fail={fail} cycles={W.cycles}
        ariaLabel="Corkscrew of the stored pair round the loop"
        onPick={(t) => setLoopT(t / S.span)} onHover={(t) => { if (t !== null) setLoopT(t / S.span); }}
        tipRows={(i) => [whereRows(W, i)[0]!, ...pairRows(W.pairs[i]!, true)]}
        liveRows={[whereRows(W, iNow)[0]!, ...pairRows(now, true)]}
      />
    </Card>
  );
}

/* (The table round the loop, in the side dock, went to mothball/src/views/LoopDash.tsx: SPEC 63.1.) */
