/* The digital protractors beside the 3D view: Off / Between two positions / Round a loop.
   The maths is in core/measure.ts; this file picks the path, and writes the result in plain words. */

import { useMemo } from 'react';
import {
  SHAPES, loopCanShrink, countOf, fmtNum, readBetween, fmtCoord, measureWalk, loopTurns, roundFlips,
  type MeasurePath, type ShapeInfo, type UV, type Walk, type Term,
} from '../core';
import { FoldPanel } from '../ui/FoldPanel';
import { useStore, useSpreadKey, loopsFor, type LoopKind, type Measure as MeasureKind } from '../store';
import { Segmented } from '../ui/Segmented';
import { Stepper } from '../ui/Stepper';
import { Fx } from '../ui/Fx';
import { PanelMaths, MathsNotes } from '../app/panelMaths';
import { CoordRow } from '../inspect/CoordRow';

export interface MeasureResult {
  kind: MeasureKind;
  path: UV[] | null;
  walk: Walk | null;
  /** The shared path (core measurePath), with pointAt(t). */
  route: MeasurePath | null;
}

const MINUS = '−';
const signed = (v: number, unit: '°' | '', decimals = 1) => {
  const s = unit === '°' ? fmtNum(Math.abs(v), decimals) + '°' : fmtNum(Math.abs(v));
  if (s === '0' || s === '0°') return s;
  return (v < 0 ? MINUS : '+') + s;
};

let shared: { key: unknown[]; result: MeasureResult } | null = null;

/** The path the protractor walks, and the turn along it. Shared by the 3D marks and the panel. */
export function useMeasure(): MeasureResult {
  const measure = useStore((s) => s.measure);
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const loop = useStore((s) => s.loop);
  const loopSize = useStore((s) => s.loopSize);
  // (on a spread the pairs along the path depend on it and on the pin too, SPEC 58)
  const spread = useSpreadKey();
  return useMemo(() => {
    const shape = SHAPES[shapeId];
    if (measure === 'off') return { kind: measure, path: null, walk: null, route: null };
    // One result shared by every caller (the 3D figure and the panel): worked out once per change.
    const key = [measure, shapeId, terms, probe, probe2, loop, loopSize, spread];
    if (shared && shared.key.every((k, i) => k === key[i])) return shared.result;
    // the one walk (core measureWalk): the same path, steps and pit rule as the loop dashboard
    const { route, walk } = measureWalk(shape, terms, measure, probe, probe2, loop, loopSize);
    const result: MeasureResult = { kind: measure, path: route.points, walk, route };
    shared = { key, result };
    return result;
  }, [measure, shapeId, terms, probe, probe2, loop, loopSize, spread]);
}

/* The two tools' definitions are the tips of their buttons (they were sentences in the Measure panel
   while it was off: SPEC 63.3). */
const MEASURE_OPTS: { value: MeasureKind; label: string; title?: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'between', label: 'Between two positions', title: 'The angle between the pairs at two dots, and how far the direction turns on the way' },
  { value: 'loop', label: 'Round a loop', title: 'How many times the stored pair goes round (0, 0) on a loop' },
];

function loopName(shape: ShapeInfo, l: LoopKind): string {
  // round the Möbius strip the loop that closes goes twice round (SPEC.md section 26.3)
  if (l === 'u') return `${shape.family === 'strip' ? 'Twice' : 'Once'} ${shape.u.plain}`;
  if (l === 'v') return `Once ${shape.v.plain}`;
  return 'Small circle';
}

/** The Measure panel (docked under Position): what the protractor read, never over the shape.
 *  Its title bar has two lines: the title and the maths button, as on every panel; then the panel's
 *  own switch, Off / Between two positions / Round a loop. */
export function MeasurePanel() {
  const measure = useStore((s) => s.measure);
  return (
    <FoldPanel
      id="measure" title="Measure" defaultOpen className="measure-panel" bodyClass="measure-body"
      tools={(
        <>
          <PanelMaths id="measure" name="Measure" where>{() => <MeasureMathsNow />}</PanelMaths>
          <div className="measure-switch">
            {/* the one Measure switch on the page (UX.md section 3): the scripts and the guides find it by "Measure" */}
            <Segmented<MeasureKind> label="Measure" value={measure} options={MEASURE_OPTS} onChange={useStore.getState().setMeasure} />
          </div>
        </>
      )}
    >
      {() => <MeasureBody />}
    </FoldPanel>
  );
}

/** Run or stop the travelling dot: the teal dot that goes along the measured path on the shape; the
 *  Position panel reads the pair where it is ("At the travelling dot"). One width for both words. */
function RunDot() {
  const walking = useStore((s) => s.walking);
  return (
    <button type="button" className="tbtn measure-run" aria-pressed={walking} onClick={() => useStore.getState().setWalking(!walking)}>
      {walking ? 'Stop the travelling dot' : 'Run the travelling dot'}
    </button>
  );
}

/* One body height in every state of the switch (SPEC.md section 28; src/inspect/inspect.css sets it):
   the tallest is "Between two positions". The working is in the maths box at the top (section 33.3). */
function MeasureBody() {
  const m = useMeasure();
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  const probe = useStore((s) => s.probe);
  const probe2 = useStore((s) => s.probe2);
  const loop = useStore((s) => s.loop);
  const loopSize = useStore((s) => s.loopSize);
  const shape = SHAPES[shapeId];
  const between = m.kind === 'between' && !!m.walk, isLoop = m.kind === 'loop' && !!m.walk;
  // one box for each state of the switch, the two that are not chosen empty and not shown: a line of
  // one state is never taken for a line of another that has "moved" (scripts/stable.mjs knows a line
  // by its place in the tree)
  return (
    <div aria-live="polite" className="measure-inner">
      <div hidden={between || isLoop}>{between || isLoop ? null : <Off />}</div>
      <div hidden={!between}>{between ? <Between shape={shape} terms={terms} from={probe} to={probe2} walk={m.walk!} /> : null}</div>
      <div hidden={!isLoop}>{isLoop ? <Loop shape={shape} loop={loop} loopSize={loopSize} walk={m.walk!} probe={probe} steps={m.path ? m.path.length - 1 : 0} /> : null}</div>
    </div>
  );
}

/** A short arrow in a picture: from (x, y), pointing `deg` (anticlockwise from "right"). */
function PicArrow({ x, y, deg, len = 16 }: { x: number; y: number; deg: number; len?: number }) {
  const r = (deg * Math.PI) / 180, ux = Math.cos(r), uy = -Math.sin(r);
  const X = x + ux * len, Y = y + uy * len, bx = X - ux * 6, by = Y - uy * 6;
  return (
    <g>
      <line x1={x} y1={y} x2={bx} y2={by} />
      <path d={`M${X} ${Y} L${bx - uy * 3} ${by + ux * 3} L${bx + uy * 3} ${by - ux * 3} Z`} stroke="none" />
    </g>
  );
}

/** Off: what each tool reads, as two small pictures with their marks named. (The box was stripes
 *  and the one word "Off", SPEC 63.3: a third of a window that said nothing.) */
function Off() {
  // round a loop: the stored pair's arrow at six places, turned 60° more at each, so once round
  const places = [30, 90, 150, 270, 330];
  const on = (a: number): [number, number] => [85 + 56 * Math.cos((a * Math.PI) / 180), 44 - 25 * Math.sin((a * Math.PI) / 180)];
  const dot = on(210);
  return (
    <div className="mz-off">
      <figure className="mz-card">
        <svg width={170} height={113} viewBox="0 -7 170 113" role="img" aria-label="A path on the shape from the white dot to the hollow dot, with the stored pair drawn as an arrow at each.">
          <path className="mz-pathline" d="M32 66 C 62 22, 104 20, 138 44" />
          <g className="mz-arrow"><PicArrow x={32} y={66} deg={110} len={27} /><PicArrow x={138} y={44} deg={60} len={27} /></g>
          <circle className="mz-wdot" cx={32} cy={66} r={4.5} />
          <circle className="mz-hdot" cx={138} cy={44} r={4.5} />
          <text x={32} y={88} textAnchor="middle">white dot</text>
          <text x={138} y={66} textAnchor="middle">hollow dot</text>
        </svg>
        <figcaption><b>Between two positions</b><span>the angle between the stored pairs at the two dots</span></figcaption>
      </figure>
      <figure className="mz-card">
        <svg width={170} height={113} viewBox="0 -7 170 113" role="img" aria-label="A loop on the shape with a dot travelling round it; the stored pair, drawn as an arrow at six places, points a different way at each.">
          <ellipse className="mz-pathline" cx={85} cy={44} rx={56} ry={25} />
          <g className="mz-arrow">
            {places.map((a) => { const [x, y] = on(a); return <PicArrow key={a} x={x} y={y} deg={a + 60} />; })}
            <PicArrow x={dot[0]} y={dot[1]} deg={270} />
          </g>
          <circle className="mz-tdot" cx={dot[0]} cy={dot[1]} r={4.5} />
          <text x={48} y={94} textAnchor="middle">travelling dot</text>
        </svg>
        <figcaption><b>Round a loop</b><span>how many times the direction goes round on the loop</span></figcaption>
      </figure>
    </div>
  );
}

/* The adjustments both tools make, as short rows for the maths box. */
const SPLIT: [string, string] = ['big steps', 'on Stripes a step whose change of direction is over 45° is split in two (the pair worked out half-way), again (at most 30 times) until every piece is 45° or less; on any other spread a step is split (at most 50 times) until the pair cannot reach (0, 0) on it: Σ |amount| × |n| × the change of g in radians stays under the shorter length at its ends; else no turn'];
const SEAM: [string, string] = ['seam check', 'where the path crosses the 0° line of a coordinate that wraps, the pairs either side must agree to within 0.000001, else the turn means nothing; past the line every pair is read where it is stored, back in range; on any other spread than Stripes, wherever g jumps (a step halved up to 52 times where g changes most) the pairs either side must agree to within 0.000001 × the largest length'];
const PIT: [string, string] = ['pit check', 'every dip in the length between two steps is narrowed down (a three-way search, 50 times); a length under 0.00001 × the largest on the path counts as (0, 0): no direction there, so no turn or count'];
const ONE_WALK: [string, string] = ['one walk', 'the Measure panel, the shape and the loop figures walk the very same path, steps and pit rule'];
const ROUND: [string, string] = ['rounding', '1 decimal of a degree'];
const SHORT: [string, string] = ['short way', 'each change of direction from one step to the next is taken between −180° and 180°'];
const stepsRow = (steps: number | null): [string, string] => ['steps', `at least 720, and 36 for each time the fastest pattern goes round on the walk${steps === null ? '' : `: here ${steps}`}`];

/** The maths of the Measure panel, for the box at the top: the angle between two pairs and the turn
 *  on the way, or the count round a loop (the winding number), with every adjustment. Reads the stores
 *  itself (it lives in the title bar); worked out once per change, shared with the 3D marks
 *  (`useMeasure`). Not a kernel: nothing is averaged. */
function MeasureMathsNow() {
  const m = useMeasure();
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const terms = useStore((s) => s.terms);
  const from = useStore((s) => s.probe);
  const to = useStore((s) => s.probe2);
  const loop = useStore((s) => s.loop);
  const walk = m.walk;
  const steps = m.path ? m.path.length - 1 : 0;
  if (m.kind === 'between' && walk) {
    const r = readBetween(shape, terms, from, to, walk);
    const deg = (d: number | null) => (d === null ? 'none' : `${fmtNum(d, 1)}°`);
    const ok = !(walk.throughPit || walk.noJoin);
    return (
      <>
        <Fx title="Angle between two pairs" nameWidth={5}
          lines={[
            { id: 'r', name: 'angle', formula: <>hollow dot’s direction − white dot’s, the short way (−180° to 180°)</> },
            { id: 'n', name: 'angle', ink: 'c', formula: <>{deg(r.dirB)} − {deg(r.dirA)}</>, value: r.angle === null ? 'none' : signed(r.angle, '°') },
          ]} />
        <Fx title="Turn on the way (adding up the changes of direction)" nameWidth={6}
          lines={[
            { id: 'r', name: 'turned', formula: <>(change from step 1 to 2) + (2 to 3) + … over {steps} steps</>, value: ok ? signed(r.turned, '°') : 'none', ink: 'c' },
            { id: 'q', name: 'rate', formula: <>turned ÷ how far moved {shape.u.plain}</> },
            { id: 'n', name: 'rate', ink: 'c', formula: r.rate !== null ? <>{signed(r.turned, '°')} ÷ {signed(r.du, shape.u.unit)}</> : <>none: {!ok ? 'no turn' : !r.steady ? 'the turn is not steady' : `no move ${shape.u.plain}`}</>, value: r.rate === null ? 'none' : signed(r.rate, '°', 2) },
          ]} />
        <MathsNotes items={[
          ['path', `${steps} equal steps in a straight line in the coordinates, the short way round where a coordinate wraps${roundFlips(shape) ? ' (on this strip a short way across the 0° line arrives on the other side of the middle line)' : ''}`],
          stepsRow(steps), SHORT, SPLIT,
          ['steady', 'the turn so far never strays from an even share of the whole turn by more than 1° or 3% of it, whichever is more; only then is a rate given'],
          PIT, SEAM, ONE_WALK, ROUND,
        ]} />
      </>
    );
  }
  if (m.kind === 'loop' && walk) {
    const ok = !(walk.throughPit || walk.noJoin);
    const twice = loopTurns(shape, loop) === 2;
    return (
      <>
        <Fx title="Count round the loop (the winding number)" nameWidth={6}
          lines={[
            { id: 't', name: 'turned', formula: <>(change from step 1 to 2) + (2 to 3) + … over {steps} steps{twice ? ', twice round (720°)' : ''}</>, value: ok ? signed(walk.total, '°') : 'none', ink: 'c' },
            { id: 'r', name: 'count', formula: <>turned ÷ 360°, to the nearest whole number</> },
            { id: 'n', name: 'count', ink: 'c', formula: ok ? <>{signed(walk.total, '°')} ÷ 360° = {fmtNum(walk.total / 360, 3)}</> : <>none: {walk.throughPit ? 'the loop goes through a pit' : 'the pairs do not join up'}</>, value: ok ? fmtNum(countOf(walk.total)) : 'none' },
          ]} />
        <MathsNotes items={[
          ['loop', twice
            ? `${steps} equal steps twice ${shape.u.plain}, 0° to 720°, at ${fmtCoord(from.v, shape.v.unit)} ${shape.v.plain} for the first round and ${fmtCoord(1 - from.v, shape.v.unit)} for the second (once round lands on the other side of the middle line)`
            : `${steps} equal steps, ${loop === 'circle' ? 'a small circle round the white dot' : `once ${loop === 'u' ? shape.u.plain : shape.v.plain}`}`],
          ...(twice && Math.abs(from.v - 0.5) < 1e-9 ? [['middle line', 'on the middle line the loop meets itself after once round; it goes twice round here too, for one rule'] as [string, string]] : []),
          stepsRow(steps), SHORT, SPLIT, PIT, SEAM,
          ['pit inside', 'a loop that can shrink to a position, with pairs that have one value everywhere inside it: a count other than 0 means a pit is inside it (pits inside can cancel); round the pin of Fan or Swirl, where every direction meets, no pit is needed'],
          ...(loop === 'circle' ? [['circle size', '0.1 to 0.6 in steps of 0.1'] as [string, string]] : []),
          ONE_WALK, ROUND,
        ]} />
      </>
    );
  }
  return (
    <>
      <Fx title="Both tools: add up the changes of direction along a path" nameWidth={6}
        lines={[
          { id: 't', name: 'turned', formula: <>(change from step 1 to 2) + (2 to 3) + …</> },
          { id: 'c', name: 'count', formula: <>turned ÷ 360°, to the nearest whole number (round a loop: the winding number)</> },
          { id: 'a', name: 'angle', formula: <>hollow dot’s direction − white dot’s, the short way (between two positions)</> },
        ]} />
      <MathsNotes items={[stepsRow(null), SHORT, SPLIT, PIT, SEAM, ONE_WALK, ROUND]} />
    </>
  );
}

/** Between two positions, read like a protractor: where each dot is; how far apart they are in each
 *  coordinate; the direction at each dot; the angle between the two pairs; how far the direction
 *  turned on the way; and a rate only when the turn is steady. */
function Between({ shape, terms, from, to, walk }: { shape: ShapeInfo; terms: Term[]; from: UV; to: UV; walk: Walk }) {
  const r = readBetween(shape, terms, from, to, walk);
  const a = useStore.getState();
  const deg = (d: number | null) => (d === null ? 'none: (0, 0)' : `${fmtNum(d, 1)}°`);
  const per = shape.u.unit === '°' ? '1°' : '1';
  const bad = walk.throughPit || walk.noJoin;
  const stripes = useStore((s) => s.spread === 'stripes');
  return (
    <>
      {/* the hollow dot's picker lives here, where it works (it was two dead rows in the Position
          panel); after each coordinate, how far the hollow dot is from the white dot that way */}
      <div className="mz-top">
        <div className="pos-h mz-split"><span>Hollow dot</span><span>from the white dot, the short way</span></div>
        <CoordRow dot="Hollow dot" coord={shape.u} short={shape.u.short} value={to.u} flips={roundFlips(shape)} after={signed(r.du, shape.u.unit)}
          onChange={(u) => a.setProbe2({ u, v: useStore.getState().probe2.v })} />
        <CoordRow dot="Hollow dot" coord={shape.v} short={shape.v.short} value={to.v} after={signed(r.dv, shape.v.unit)}
          onChange={(v) => a.setProbe2({ u: useStore.getState().probe2.u, v })} />
      </div>
      <div className="mz-path"><span className="pos-h">White dot to hollow dot</span><RunDot /></div>
      {/* two readings of one change of direction: the two ends compared, and every step on the way
          added up (they differ when the direction goes more than half-way round on the way) */}
      <dl className="props mz-props">
        <dt>direction at the white dot</dt><dd className="c-c">{deg(r.dirA)}</dd>
        <dt>direction at the hollow dot</dt><dd className="c-c">{deg(r.dirB)}</dd>
        <dt>difference, end to end</dt><dd className="c-c">{r.angle === null ? 'none' : signed(r.angle, '°')}</dd>
        <dt>turned, added up along the path</dt><dd className="c-c">{bad ? 'none' : signed(r.turned, '°')}</dd>
        {walk.throughPit ? (
          <><dt className="measure-warn">through a pit, a position storing (0, 0)</dt><dd className="measure-warn">no turn</dd></>
        ) : walk.noJoin ? (
          <><dt className="measure-warn">{stripes ? 'pairs do not join up along the red seam' : 'the pairs jump on the way'}</dt><dd className="measure-warn">no turn</dd></>
        ) : r.steady ? (
          <><dt>turned for every {per} moved {shape.u.plain}</dt>{r.rate === null ? <dd>none: no move</dd> : <dd className="c-c">{signed(r.rate, '°', 2)}</dd>}</>
        ) : (
          <><dt>on the way it went as far as</dt><dd className="c-c">{signed(r.maxUp, '°')} and {signed(r.maxDown, '°')}</dd></>
        )}
      </dl>
    </>
  );
}

/** Round a loop: which loop, the turn in all, the count, and what the count says about pits. */
function Loop({ shape, loop, loopSize, walk, probe, steps }: { shape: ShapeInfo; loop: LoopKind; loopSize: number; walk: Walk; probe: UV; steps: number }) {
  // round the Möbius strip the loop goes twice round (SPEC 26.3): one fixed line says why, whatever
  // the reading under it
  const twice = loopTurns(shape, loop) === 2;
  const bad = walk.throughPit || walk.noJoin;
  const count = countOf(walk.total);
  const stripes = useStore((s) => s.spread === 'stripes');
  const shrink = loopCanShrink(shape, loop);
  let verdict: string;
  if (walk.throughPit) verdict = 'the loop goes through a pit: no count';
  // (round the pin the pairs may jump where no red seam is drawn: where dir passes 0°)
  else if (walk.noJoin) verdict = stripes ? 'the pairs do not join up along the red seam: no count' : 'the pairs jump on the way round: no count';
  // (Fan and Swirl: round the pin the pairs have no one value, so a count says nothing of pits)
  else if (shrink && walk.jumpInside) verdict = walk.pinInside ? 'the pin is inside, where every direction meets: no pit is needed' : 'a place where every direction meets is inside: no pit is needed';
  else if (shrink && count !== 0) verdict = 'a pit is inside this loop';
  else if (shrink) verdict = 'no pit inside this loop (or the pits inside cancel)';
  else verdict = count !== 0 ? 'this loop cannot shrink to a position' : 'this loop cannot shrink, but here the turning cancels out';
  // where the chosen loop is (its name is on the button above): two lines' room
  const where = loop === 'circle'
    ? 'round the white dot, size'
    : loop === 'u'
      ? `through the white dot, at ${fmtCoord(probe.v, shape.v.unit)} ${shape.v.plain}${twice ? '; once round lands on the other side of the middle line' : ''}`
      : `through the white dot, at ${fmtCoord(probe.u, shape.u.unit)} ${shape.u.plain}`;
  const a = useStore.getState();
  return (
    <>
      {/* (the same height as the hollow dot's rows in "Between two positions": the button under it
          keeps its place when the tool is changed) */}
      <div className="mz-top">
        <div className="mz-loops">
          <Segmented<LoopKind>
            label="Which loop"
            value={loop}
            options={loopsFor(shape.id).map((l) => ({ value: l, label: loopName(shape, l) }))}
            onChange={a.setLoop}
          />
        </div>
        <div className="mz-where">
          <span>{where}</span>
          {loop === 'circle' ? (
            <Stepper
              label="Size of the small circle"
              value={fmtNum(loopSize)}
              canMinus={loopSize > 0.1 + 1e-9}
              canPlus={loopSize < 0.6 - 1e-9}
              onMinus={() => a.setLoopSize(loopSize - 0.1)}
              onPlus={() => a.setLoopSize(loopSize + 0.1)}
            />
          ) : null}
        </div>
      </div>
      <div className="mz-path"><span className="pos-h">Round the loop</span><RunDot /></div>
      <dl className="props mz-props">
        <dt>steps</dt><dd className="c-c">{fmtNum(steps)}</dd>
        <dt>turned in all</dt><dd className="c-c">{bad ? 'none' : signed(walk.total, '°')}</dd>
        <dt>count (turned ÷ 360°)</dt><dd className="c-c"><b>{bad ? 'none' : fmtNum(count)}</b></dd>
        <dt className="mz-so-name">so</dt><dd className={'mz-so' + (bad ? ' measure-warn' : '')}>{verdict}</dd>
      </dl>
    </>
  );
}
