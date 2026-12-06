/* The figures that read like properties, for the side dock beside the shape (SPEC.md section 17, as
   revised): "Amounts read back" (open, compact) and the slot for "Pull a number out". App.tsx places
   these after the Position and Measure panels, so they are the last panels of the dock. Each is a
   FoldPanel whose body is built only while it is open and in view. Each offers its maths through a
   "maths" button in its title bar, shown in the box at the top (section 33.3).

   Samples and the loop's table went (SPEC 63.1, rows 2 and 3): mothball/src/views/. */

import type { Axis } from '../core/analyse';
import { useStore } from '../store';
import { FoldPanel } from '../ui/FoldPanel';
import { PanelMaths } from '../app/panelMaths';
import { ViewReadBack, ReadBackMaths, READBACK_KERNEL } from './ViewReadBack';
import { PullPanel } from '../pull';

export function DockPanels(): JSX.Element {
  const axis: Axis = useStore((s) => s.lineAxis);
  return (
    <>
      {/* these two read amounts back by number along the line: stripes only (SPEC 58.7) */}
      <FoldPanel id="dock-readback" fig title="Amounts read back" defaultOpen={false} stripesOnly
        tools={<PanelMaths id="readback" name="Amounts read back" kernel={READBACK_KERNEL} stripesOnly>{() => <ReadBackMaths />}</PanelMaths>}>
        {() => <ViewReadBack axis={axis} compact />}
      </FoldPanel>
      <PullPanel />
    </>
  );
}
