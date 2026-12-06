/* Point at a thing, read what it is (SPEC.md section 34): one box of two lines at the foot of each
   panel of the left column. It shows the formula for whatever the pointer or the keyboard focus is
   on, with real numbers, and keeps the last one when the pointer leaves.

   A panel marks what can be read with `data-slot="…"` (a short key: "term:<id>:amt", "op:mirror",
   "cell:12"); a press on a "more" / "less" button inside it adds ":+" / ":-" (read from the button's
   aria-label, so the shared Stepper needs no change). The panel's own slot component turns the key
   into a formula from the stores as they are now, so the slot is never stale after a press.

   Speed (section 18): pointing changes one string in a small store; only the slot redraws. */

import { create } from 'zustand';
import type { FocusEvent, PointerEvent, ReactNode } from 'react';

interface Slots {
  /** The last thing pointed at in each panel ("list", "numbers", "chart", "rules"), or none yet. */
  at: Record<string, string>;
  point(panel: string, key: string): void;
}

export const useSlots = create<Slots>()((set, get) => ({
  at: {},
  point(panel, key) {
    if (get().at[panel] === key) return;
    set({ at: { ...get().at, [panel]: key } });
  },
}));

/** The key last pointed at in this panel, or '' before anything has been. */
export const useSlotKey = (panel: string): string => useSlots((s) => s.at[panel] ?? '');

function keyOf(target: EventTarget | null, root: HTMLElement): string | null {
  const el = target as HTMLElement | null;
  if (!el?.closest) return null;
  const host = el.closest<HTMLElement>('[data-slot]');
  if (!host || !root.contains(host)) return null;
  const key = host.dataset.slot ?? '';
  if (!key) return null;
  const b = el.closest('button');
  const l = b && host.contains(b) ? b.getAttribute('aria-label') ?? '' : '';
  return l.endsWith(': more') ? key + ':+' : l.endsWith(': less') ? key + ':-' : key;
}

/** Handlers for a panel body: pointing at or focusing anything marked with data-slot. */
export function slotHandlers(panel: string): { onPointerOver(e: PointerEvent<HTMLElement>): void; onFocus(e: FocusEvent<HTMLElement>): void } {
  const on = (e: { target: EventTarget | null; currentTarget: HTMLElement }) => {
    const k = keyOf(e.target, e.currentTarget);
    if (k) useSlots.getState().point(panel, k);
  };
  return { onPointerOver: on, onFocus: on };
}

/** What a slot shows: a name in the page's text face, the formula, and an optional second part. */
export interface SlotText {
  name?: string;
  formula: ReactNode;
  /** Plain text of the whole, for the tip (the box shows two lines; the tip shows all). */
  text: string;
}

/** The box itself: two lines, one height whatever it holds. */
export function PointSlot({ say, id }: { say: SlotText; id?: string }): JSX.Element {
  return (
    <p className="pslot" id={id} title={say.text} aria-live="polite">
      {say.name ? <b className="pslot-n">{say.name}</b> : null}
      {say.name ? ' ' : null}
      <span className="pslot-f">{say.formula}</span>
    </p>
  );
}
