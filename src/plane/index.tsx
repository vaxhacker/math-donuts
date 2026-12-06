/* The arrows at the white dot (SPEC.md section 36): the right figure of the row of two under the
   workbench. The views section mounts it in a FoldPanel (id `dash-arrows`) with <PlaneFigure /> as
   the body. It is the page's one picture of the stored pair on graph paper (UX.md: one home per
   thing). State that only this figure needs lives in ./state.ts (it survives the body being
   unmounted out of sight); the white dot and the list come from the shared store. */

import { SHAPES, fmtCoord } from '../core';
import { useStore } from '../store';
import { MathsBody, MathsButton } from '../ui/MathsFold';
import { PositionMode } from './PositionMode';
import { PlaneMaths } from './PlaneMaths';

/** The fold panel's title. */
export const PLANE_TITLE = 'The arrows at the white dot';

/** The body: a title line with the maths button, the figure, the maths. */
export function PlaneFigure(): JSX.Element {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const on = useStore((s) => s.measure !== 'off');
  const probe = useStore((s) => s.probe);
  const title = on ? 'Each term’s arrow at the marker, laid tip to tail'
    : `Each term’s arrow at ${fmtCoord(probe.u, shape.u.unit)} ${shape.u.plain}, ${fmtCoord(probe.v, shape.v.unit)} ${shape.v.plain}, laid tip to tail`;
  return (
    <div className="views-body plane" data-figure="arrows">
      <div className="views-titlerow">
        <p className="views-figtitle" title={title}>{title}</p>
        <MathsButton id="dash-arrows" />
      </div>
      <PositionMode />
      <MathsBody id="dash-arrows">{() => <PlaneMaths />}</MathsBody>
    </div>
  );
}
