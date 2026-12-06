import {
  SHAPES, storedPair, lengthOf, directionOf, fmtNum, fmtDeg, roundFlips,
} from '../core';
import { paintRGB } from '../core/colour';
import { useStore, useSpreadKey } from '../store';
import { FoldPanel } from '../ui/FoldPanel';
import { CoordRow } from './CoordRow';
import { PanelMaths } from '../app/panelMaths';
import { PositionMaths } from './PositionMaths';
import { DOT_NAME, readAt } from './dots';

/** A space as wide as a figure (U+2007): pads a number to its slot. */
const FIG_SPACE = String.fromCharCode(0x2007);

/** The Position panel: a picker for the white dot, and the pair stored at the dot that is being read
 *  (the white dot; while measuring, the hollow dot or the travelling dot), with its graph paper. The
 *  hollow dot's own picker is in the Measure panel, where it works. */
export function Readout() {
  return (
    <FoldPanel id="position" title="Position" defaultOpen className="pos-panel" bodyClass="pos-body"
      tools={<PanelMaths id="position" name="Position" where>{() => <PositionMaths />}</PanelMaths>}>
      {() => <PositionBody />}
    </FoldPanel>
  );
}

function PositionBody() {
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  useSpreadKey();
  const live = useStore((s) => s.live);
  const probe = useStore((s) => s.probe);
  const measure = useStore((s) => s.measure);
  const loopT = useStore((s) => s.loopT);
  // the colour dot before the direction is the paint's colour there: shown only while the shape in
  // view is painted by direction (alone, or as one of "Four at once")
  const paintedByDirection = useStore((s) => s.paint === 'direction' || s.paintAll);
  const shape = SHAPES[shapeId];
  const a = useStore.getState();
  // the pair stored at the dot being read. (How the terms add up to it, with the cos and sin of each, is
  // in the maths box: SPEC.md section 22.)
  const p = storedPair(shape, terms, live.u, live.v);
  const len = lengthOf(p);
  const dir = directionOf(p);
  const at = readAt(measure, loopT);
  // the travelling dot's place, in a slot of one width (whole degrees; a distance to 2 decimals): the
  // words after it do not shift as it travels
  const place = (v: number, unit: '°' | '') => (unit === '°' ? `${Math.round(v)}°`.padStart(4, FIG_SPACE) : v.toFixed(2));
  return (
    <div className="pos-wrap">
      <div className="pos-grid">
        <div className="pos-left">
          <div className="pos-h">White dot</div>
          <CoordRow dot="White dot" coord={shape.u} short={shape.u.short} value={probe.u} flips={roundFlips(shape)} onChange={(u) => a.setProbe({ u, v: useStore.getState().probe.v })} />
          <CoordRow dot="White dot" coord={shape.v} short={shape.v.short} value={probe.v} onChange={(v) => a.setProbe({ u: useStore.getState().probe.u, v })} />
          {/* always a dot the reader knows; the travelling dot with its place, which is nowhere else
              in the column (one line's room in every state) */}
          <div className="pos-h pos-at">
            At {DOT_NAME[at]}
            {at === 'travelling' ? <span className="num pos-at-where">: {shape.u.short} {place(live.u, shape.u.unit)}, {shape.v.short} {place(live.v, shape.v.unit)}</span> : null}
          </div>
          <dl className="props">
            <dt>stored pair (<span className="c-x">x</span>, <span className="c-y">y</span>)</dt>
            <dd className="num pos-fixed">({<span className="c-x">{fmtNum(p.x)}</span>}, {<span className="c-y">{fmtNum(p.y)}</span>})</dd>
            <dt>length (from x, y)</dt><dd className="c-c num pos-fixed">{fmtNum(len)}</dd>
            <dt>direction (from x, y)</dt>
            <dd className="c-c num pos-fixed">
              {/* (left of a number set flush right: the number does not shift when it comes or goes) */}
              {dir !== null && paintedByDirection && len >= 0.005 ? (
                <span className="pos-paint">
                  painted <span className="dirdot" style={{ background: `rgb(${paintRGB('direction', p.x, p.y, { sX: 1, sY: 1, sL: 1 }).join(',')})` }} aria-hidden="true" />
                </span>
              ) : null}
              {dir === null ? 'none: (0, 0)' : len < 0.005 ? `${fmtDeg(dir)} (length near 0)` : fmtDeg(dir)}
            </dd>
          </dl>
        </div>
      </div>
    </div>
  );
}
