/* What is under the workbench (SPEC.md section 36): the loop's figures while a measure tool is on;
   then the line through the white dot, with one row of two figures of one height side by side (the
   corkscrew, and the arrows at the white dot from src/plane/), both following the white dot and the
   list; then the line's other figures (x and y, Length, Direction), each behind its "show" button,
   off until pressed (remembered in this browser). Every figure is the body of a FoldPanel, so a
   figure that is folded or scrolled out of sight runs nothing. The figures that read like properties
   (Amounts read back) live in the side dock (./Dock.tsx); Samples and the loop's table went to
   mothball/ (SPEC 63.1).

   Off the page, kept in the code (section 36.2): ViewMarks, ViewWaves, ViewAlong ("x and y along
   the line", the owner: "drop fig 9"), ViewUnrolled, ViewSpread, ViewLand. */

import { useState, type ReactNode } from 'react';
import { SHAPES } from '../core';
import type { Axis } from '../core/analyse';
import { useStore } from '../store';
import { FoldPanel } from '../ui/FoldPanel';
import { PlaneFigure, PLANE_TITLE } from '../plane';
import { ViewLength } from './ViewLength';
import { ViewDirection } from './ViewDirection';
import { ViewCorkscrew, CorkTools, useCorkState } from './ViewCorkscrew';
import { LoopDash } from './LoopDash';
import { coordPlain } from './words';

export { DockPanels } from './Dock';

export type ViewId = 'length' | 'direction';

interface ViewDef { id: ViewId; button: string; title: string; render(axis: Axis): ReactNode }

/* The owner, 2026-11-29: "REMO FIGURE 8 AND 9" (these two, when their "show" buttons were pressed).
   Kept here, offered nowhere: with OPTIONAL empty the "show" label and buttons are not drawn. */
const MOTHBALLED: ViewDef[] = [
  { id: 'length', button: 'Length', title: 'Length along the line', render: (a) => <ViewLength axis={a} /> },
  { id: 'direction', button: 'Direction', title: 'Direction along the line', render: (a) => <ViewDirection axis={a} /> },
];
void MOTHBALLED;
const OPTIONAL: ViewDef[] = [];
const ALL_IDS: ViewId[] = ['length', 'direction'];

export const DEFAULT_ON: ViewId[] = [];
/** These figures sit straight under the first screen: built only once they are in view (SPEC 18,
 *  rule 2), not 320 px early, or they would follow the white dot while the workbench fills the window. */
export const NEAR = 0;
/* v5: Amounts read back and Samples moved to the side dock.
   v6: "Where each pattern stores (1, 0)" added.
   v7 (section 36): the corkscrew and the arrows are always there, side by side; the line's other
   figures start off. A choice kept under an older key is dropped once, so the new default shows. */
const KEY = 'donut-sim.views.on.v7';

function loadOn(): ViewId[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const ids = JSON.parse(raw) as unknown;
      if (Array.isArray(ids)) return ALL_IDS.filter((id) => ids.includes(id));
    }
  } catch { /* no storage, or a bad value: use the default */ }
  return DEFAULT_ON;
}

export function Views(): JSX.Element {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const [on, setOn] = useState<ViewId[]>(loadOn);
  // the line's coordinate lives in the store: the sound follows the same line
  const axis: Axis = useStore((s) => s.lineAxis);
  const setAxis = useStore((s) => s.setLineAxis);
  // state that must survive a figure's body being folded away or scrolled out of sight
  const cork = useCorkState();
  const toggle = (id: ViewId) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : ALL_IDS.filter((x) => x === id || on.includes(x));
    setOn(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* conveniences only */ }
  };
  const shown = OPTIONAL.filter((v) => on.includes(v.id));

  return (
    <section className="views" aria-label="Dashboard">
      <LoopDash />
      <div className="views-group" role="group" aria-labelledby="views-g-line">
        <div className="views-strip">
          <h2 id="views-g-line">Along a line through your position</h2>
          <span className="views-axis" role="radiogroup" aria-label="The line runs">
            <span className="views-ctl-l">the line runs</span>
            {(['u', 'v'] as const).map((a) => (
              <button key={a} type="button" role="radio" className="tbtn" aria-checked={axis === a} onClick={() => setAxis(a)}>
                {coordPlain(a === 'u' ? shape.u : shape.v)}
              </button>
            ))}
          </span>
          {OPTIONAL.length ? <span className="views-strip-rule" aria-hidden="true" /> : null}
          {OPTIONAL.length ? <span className="views-ctl-l">show</span> : null}
          {OPTIONAL.map((v) => (
            <button key={v.id} type="button" className="tbtn" aria-pressed={on.includes(v.id)} onClick={() => toggle(v.id)}>
              {v.button}
            </button>
          ))}
        </div>
        {/* the row of two: one height each, whatever is in the list (SPEC sections 28, 36) */}
        <div className="views-row">
          <div className="views-cell" data-view="corkscrew">
            <FoldPanel id="dash-corkscrew" fig title="Corkscrew" tools={<CorkTools st={cork} />} nearMargin={NEAR}>{() => <ViewCorkscrew axis={axis} st={cork} />}</FoldPanel>
          </div>
          <div className="views-cell" data-view="arrows">
            <FoldPanel id="dash-arrows" fig title={PLANE_TITLE} nearMargin={NEAR}>{() => <PlaneFigure />}</FoldPanel>
          </div>
        </div>
        {shown.length ? (
          <div className="views-grid">
            {shown.map((v) => (
              <div key={v.id} className="views-cell" data-view={v.id}>
                <FoldPanel id={`dash-${v.id}`} fig title={v.title} nearMargin={NEAR}>{() => v.render(axis)}</FoldPanel>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
