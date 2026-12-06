/* State that only the Graph paper section needs, kept outside its components so that the section can
   be unmounted while it is far out of sight (useInView) and come back as it was: the mode, the two
   pairs of "Two pairs" and their operation, the protractor choices, and whether each input is drawn
   from (0, 0). Not shared with other parts of the page. */

import { create } from 'zustand';
import { cis, scale, type Pair } from '../core';

export type PlaneMode = 'position' | 'two';
export type Op = 'add' | 'multiply' | 'divide';

interface Prot { on: boolean; from: string; to: string }

interface PlaneState {
  mode: PlaneMode;
  z: Pair;
  w: Pair;
  op: Op;
  /** The protractor of each mode. */
  protPosition: Prot;
  protTwo: Prot;
  /** "Show each input from (0, 0)": null means the default (on while there are four terms or fewer). */
  inputs: boolean | null;
  setMode(m: PlaneMode): void;
  setZ(p: Pair): void;
  setW(p: Pair): void;
  setOp(o: Op): void;
  setProt(which: 'position' | 'two', p: Partial<Prot>): void;
  setInputs(on: boolean | null): void;
}

export const usePlane = create<PlaneState>()((set, get) => ({
  mode: 'position',
  z: scale(cis(30), 2),
  w: scale(cis(60), 1.5),
  op: 'multiply',
  protPosition: { on: false, from: 'term0', to: 'stored' },
  protTwo: { on: false, from: 'z', to: 'w' },
  inputs: null,
  setMode(mode) { set({ mode }); },
  setZ(z) { set({ z }); },
  setW(w) { set({ w }); },
  setOp(op) { set({ op }); },
  setProt(which, p) {
    if (which === 'position') set({ protPosition: { ...get().protPosition, ...p } });
    else set({ protTwo: { ...get().protTwo, ...p } });
  },
  setInputs(inputs) { set({ inputs }); },
}));
