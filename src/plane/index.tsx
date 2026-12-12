/* The complex plane (SPEC.md section 36; UX.md section 3): the page's one sheet of graph paper for
   the stored pair, pinned at the top of the right column. Its own picture is each term's arrow at
   the white dot, laid tip to tail, with the tip's path; the stored pair can be dragged along that
   path, which moves the white dot on the shape. A panel under it that needs a sheet ("Pull a number
   out") draws into this one while it is open and in view (./master.ts). State that only this figure
   needs lives in ./state.ts; the white dot and the list come from the shared store. */

import { useStore } from '../store';
import { DOT_NAME } from '../inspect/dots';
import { FoldPanel } from '../ui/FoldPanel';
import { PanelMaths } from '../app/panelMaths';
import { PositionMode } from './PositionMode';
import { PlaneMaths } from './PlaneMaths';
import { usePlaneMaster } from './master';

/** The fold panel's title. */
export const PLANE_TITLE = 'The complex plane';

/** The panel: the first of the right column, outside the part that scrolls. */
export function PlanePanel(): JSX.Element {
  return (
    <FoldPanel id="dash-arrows" fig title={PLANE_TITLE} defaultOpen className="plane-panel" nearMargin={0}
      tools={<PanelMaths id="arrows" name={PLANE_TITLE}>{() => <PlaneMaths />}</PanelMaths>}>
      {() => <PlaneFigure />}
    </FoldPanel>
  );
}

/** The body: one line that says what is drawn, then the sheet. One height whoever draws in it. */
function PlaneFigure(): JSX.Element {
  const on = useStore((s) => s.measure !== 'off');
  const guest = usePlaneMaster((s) => s.guest);
  const setSlot = usePlaneMaster((s) => s.setSlot);
  const title = `Arrows tip to tail: the stored pair at ${on ? DOT_NAME.travelling : DOT_NAME.white}`;
  return (
    <div className="plane plane-master" data-figure="arrows" data-guest={guest ?? undefined}>
      <div className="plane-guest" ref={setSlot} hidden={!guest} />
      {guest ? null : (
        <>
          <p className="views-figtitle plane-master-t" title={title}>{title}</p>
          <PositionMode table={false} />
        </>
      )}
    </div>
  );
}
