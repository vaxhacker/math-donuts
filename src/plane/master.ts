/* The complex plane is the page's one sheet of graph paper for the stored pair (UX.md section 3: one
   master display, pinned at the top of the right column). Another panel on that side that needs a
   sheet does not draw its own: while it is open and in view it draws into the master's slot, as its
   guest, and the master's own picture (the arrows) steps aside. */

import { create } from 'zustand';

interface PlaneMaster {
  /** The element a guest draws into (the master's body), or null while the master is shut. */
  slot: HTMLElement | null;
  /** Who is drawing in the master now; null: the master's own arrows. */
  guest: 'pull' | null;
  setSlot(el: HTMLElement | null): void;
  setGuest(g: 'pull' | null): void;
}

export const usePlaneMaster = create<PlaneMaster>()((set) => ({
  slot: null,
  guest: null,
  setSlot: (slot) => set({ slot }),
  setGuest: (guest) => set({ guest }),
}));
