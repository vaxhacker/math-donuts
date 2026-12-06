/* What every figure panel shares: reading the store, moving the picked position, the panel frame
   ("Figure n: …" title bar, then the axes), and the data tip rows for one stored pair. */

import type { KeyboardEvent, ReactNode } from 'react';
import { SHAPES, storedPair, fmtDeg, fmtNum, lengthOf, directionOf, roundFlips, type Pair, type ShapeInfo } from '../core';
import { fitCoord, pairOnLine, type Axis } from '../core/analyse';
import { useStore, useFigText, useRunText, textTermsNow, useSpreadKey } from '../store';
import type { TipRow } from './chart';
import { coordStep } from './words';
import { MathsBody, MathsButton } from '../ui/MathsFold';
const NO_LIVE = Object.freeze({ u: 0, v: 0 });

/** Everything a figure along a line needs: the line runs along `axis` through the picked position,
    the other coordinate held at the picked value; `liveT` is where you are now on that line. */
export function useLine(axis: Axis, withLive = true, figId = '') {
  // narrow subscriptions: the held coordinate only (dragging along the line changes nothing here but
  // the marker), and `live` only for figures that draw a marker
  const shape = SHAPES[useStore((s) => s.shapeId)];
  // (while a run is on, the text's list 10 times a second; a figure named by `figId` gets it a frame
  // after the panels, on a frame of its own: SPEC 54.1)
  const still = useStore((s) => (s.run ? null : s.terms));
  const slow = useRunText((s) => (figId ? null : s.terms));
  const fig = useFigText(figId);
  const terms = still ?? (figId ? fig ?? textTermsNow() : slow!);
  const textTerms = terms;
  const fixed = useStore((s) => (axis === 'u' ? s.probe.v : s.probe.u));
  const live = useStore((s) => (withLive ? s.live : NO_LIVE));
  // (on Rings the whole line changes when the rings' centre moves along it, SPEC 58)
  useSpreadKey();
  const c = axis === 'u' ? shape.u : shape.v;
  const held = axis === 'u' ? shape.v : shape.u;
  const liveT = axis === 'u' ? live.u : live.v;
  // a measure marker can walk off this line (a small circle, or round the other coordinate): then
  // "your pair" is the pair at both of its coordinates, not the line's pair at the same place
  const onLine = !withLive || Math.abs((axis === 'u' ? live.v : live.u) - fixed) < 1e-9;
  const livePair = storedPair(shape, terms, live.u, live.v);
  // the same, for text (a reading follows a run 10 times a second)
  const livePairText = terms === textTerms ? livePair : storedPair(shape, textTerms, live.u, live.v);
  return {
    shape, terms, live, axis, c, held, fixed, liveT, onLine, livePair, livePairText,
    at: (t: number) => pairOnLine(shape, terms, axis, t, fixed),
    pickTo: (t: number) => pick(shape, axis === 'u' ? { u: t } : { v: t }),
    keys: arrowKeys(shape, axis),
  };
}

/** Height of a plot in the dashboard (unchanged from before the dock). */
export const FIG_H = 270;


/** Move the picked position: either coordinate, or both. Values are kept in range. */
export function pick(shape: ShapeInfo, to: { u?: number; v?: number }): void {
  const st = useStore.getState();
  st.setProbe({
    // round the Möbius strip the store itself carries a position past 360° onto the other side of the
    // middle line, so the angle is handed over as it is
    u: to.u === undefined ? st.probe.u : roundFlips(shape) ? to.u : fitCoord(shape.u, to.u),
    v: to.v === undefined ? st.probe.v : fitCoord(shape.v, to.v),
  });
}

/** Arrow keys move the picked position: left / right along the first coordinate (or `axis`), up / down along the second. */
export function arrowKeys(shape: ShapeInfo, axis: 'u' | 'v' | 'both') {
  return (e: KeyboardEvent<Element>) => {
    const p = useStore.getState().probe;
    const k = e.key;
    const h = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0;
    const vv = k === 'ArrowUp' ? 1 : k === 'ArrowDown' ? -1 : 0;
    if (axis === 'u' && h) pick(shape, { u: p.u + h * coordStep(shape.u) });
    else if (axis === 'v' && h) pick(shape, { v: p.v + h * coordStep(shape.v) });
    else if (axis === 'both' && (h || vv)) pick(shape, { u: p.u + h * coordStep(shape.u), v: p.v + vv * coordStep(shape.v) });
    else return;
    e.preventDefault();
  };
}

/** Tip rows for one stored pair: x and y first, then length and direction, worked out from them. */
export function pairRows(p: Pair, short = false): TipRow[] {
  const d = directionOf(p);
  const rows: TipRow[] = [
    { name: 'x', value: fmtNum(p.x), ink: 'x' },
    { name: 'y', value: fmtNum(p.y), ink: 'y' },
  ];
  if (short) return rows;
  return [
    ...rows,
    { name: 'length', value: fmtNum(lengthOf(p)), ink: 'aqua' },
    { name: 'direction', value: d === null ? 'none: (0, 0)' : fmtDeg(d), ink: 'aqua' },
  ];
}

/** A figure panel: title bar "Figure n: …", an optional one-line note, the figure, an optional result line. */
/** A figure's body inside its fold panel (the panel's title bar carries the short name and the tools):
 *  the exact title with the coordinate values, the one small line of what to notice, the figure, a
 *  result line, and the hint where the figure takes a click or drag. */
/** Under the workbench (SPEC.md section 38) a figure passes `maths` instead of `after`: a "maths"
 *  button at the right of its title line, and the maths opened in place under the figure. */
export interface CardMaths { id: string; kernel?: ReactNode; render: () => ReactNode }

export function Card(props: { id: string; title: string; sub?: ReactNode; foot?: ReactNode; note?: ReactNode; hint?: string; children: ReactNode; after?: ReactNode; maths?: CardMaths }) {
  const m = props.maths;
  return (
    <div className="views-body" data-figure={props.id}>
      {m ? (
        <div className="views-titlerow">
          <p className="views-figtitle" title={props.title}>{props.title}</p>
          <MathsButton id={m.id} kernel={!!m.kernel} />
        </div>
      ) : <p className="views-figtitle" title={props.title}>{props.title}</p>}
      {props.sub ? <p className="views-sub" title={typeof props.sub === 'string' ? props.sub : undefined}>{props.sub}</p> : null}
      {props.children}
      {props.foot ? <div className="views-foot">{props.foot}</div> : null}
      {/* the line's own note where it does not close (once round the Möbius strip, SPEC 26.3) */}
      {props.note ? <div className="views-foot views-note">{props.note}</div> : null}
      {props.hint ? <div className="views-hint">{props.hint}</div> : null}
      {/* "The maths used" (SPEC.md section 31), last */}
      {props.after}
      {m ? <MathsBody id={m.id} kernel={m.kernel}>{m.render}</MathsBody> : null}
    </div>
  );
}
