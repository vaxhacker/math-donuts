/* What a guide's step can point at (SPEC.md section 51.2): one registry. A target is found on the
   page by what is already there (ids, roles, aria-labels, text), and carries its name as the page
   prints it. A control a `press` step may name also says what pressing it does to the stores (`act`),
   the same call its own handler makes; scripts/guides.mjs presses the real control and checks that
   the page lands where Next puts it.

   Ids: a fixed name ('list', 'dot', 'read:length', ...) or a kind and its value ('paint:y', 'op:smear',
   'chip:0', 'remove:7', 'pull:2', 'look:front'). `target(id)` is undefined for an id it does not know
   (learn.test.ts checks every id a guide names). */

import { SHAPES, START_STEP, cis, directionOf, fmtNum, lengthOf, presetById, scale, type OpId, type ShapeId, type Term } from '../core';
import { code as codeOp, OP_WORDS } from '../core/ops';
import { addTitle } from '../core/row';
import { stripesShiftName } from '../core/spreads';
import { codeByDivisor } from '../core/codes';
import { useLfn } from '../lfn/state';
import { AMOUNT_MAX, listNow, useStore, type Measure, type Paint, type Relief } from '../store';
import { usePull } from '../pull/state';
import type { Look } from './guides';

export interface Target {
  /** The words the page prints for it (on a press chip, beside a ring). */
  name(shapeId: ShapeId): string;
  /** The element on the page; absent for a mark inside the 3D figure. */
  find?(): HTMLElement | null;
  /** A box or a figure rather than a small control: lit from the inside, so nothing past it is covered. */
  block?: boolean;
  /** A control: what pressing it does to the stores (the call its own handler makes). */
  act?(): void;
  /** A corkscrew "look from" button: the view it gives (it changes no store). */
  look?: Look;
  /** A button that opens a menu (it changes no store): Next presses it on the page. */
  opens?: boolean;
  /** A row in a menu: the id of the button that opens that menu; Next presses the row on the page when
   *  the menu is open (and does what it does, `act`, when it is not). */
  menu?: string;
  /** The dock panel it is in (a FoldPanel id): opened and shown when the target is not on the page
   *  (a panel's body is built only while it is near sight). */
  panel?: string;
  /** A mark inside the 3D figure, drawn as a ring on the surface (overlay.ts). */
  mark?: 'dot';
}

const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T | null => root.querySelector<T>(sel);
const qa = (sel: string, root: ParentNode = document): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];
const byText = (els: HTMLElement[], text: string) => els.find((e) => e.textContent?.trim() === text) ?? null;
/** A choice in one of the tool strip's rows (a radio group named `group`). */
const radio = (group: string, text: string) => () => byText(qa(`[role="radiogroup"][aria-label="${group}"] [role="radio"]`), text);
/** A reading in the Position panel: the value after its name. */
const reading = (start: string) => () => {
  const dt = qa('#fold-position dt').find((d) => d.textContent?.trim().startsWith(start));
  return (dt?.nextElementSibling as HTMLElement | null) ?? null;
};
const fixed = (name: string) => () => name;

/* the values the strip's rows offer, with the words on their buttons */
const PAINTS: Record<Paint, string> = { direction: 'Direction', x: 'x', y: 'y', length: 'Length', multiplicity: 'Multiplicity' };
const RELIEFS: Record<Relief, string> = { none: 'None', x: 'x', y: 'y', length: 'Length', direction: 'Direction' };
const MEASURES: Record<Measure, string> = { off: 'Off', between: 'Between two positions', loop: 'Round a loop' };
const LOOKS: Record<Look, string> = { corner: 'a corner', front: 'the front', above: 'above', end: 'the end' };
/** The words of an operation's button under the list, as the page names it where it stands alone
 *  (src/core/ops.ts `OP_WORDS`: "Smear", "all numbers + 1"); Shift by the shape's own step. */
function opWords(op: OpId, id: ShapeId): string {
  return op === 'shift' ? stripesShiftName(SHAPES[id]) : OP_WORDS[op].full;
}

const FIXED: Record<string, Target> = {
  /* boxes and figures */
  list: { name: (s) => `In the ${SHAPES[s].noun}`, find: () => q('.tray-list .tray-scroll'), block: true },
  formula: { name: fixed('stored pair ='), find: () => q('.formula'), block: true },
  'panel:position': { name: fixed('Position'), find: () => q('#fold-b-position'), block: true, panel: 'position' },
  'panel:measure': { name: fixed('Measure'), find: () => q('#fold-b-measure'), block: true, panel: 'measure' },
  'panel:pull': { name: fixed('Pull a number out'), find: () => q('#fold-b-pull'), block: true, panel: 'pull' },
  'fig:shape': { name: (s) => `the ${SHAPES[s].noun}`, find: () => q('.stagebox'), block: true },
  'fig:corkscrew': { name: fixed('Corkscrew'), find: () => q('#fold-b-dash-corkscrew'), block: true },
  'fig:arrows': { name: fixed('The complex plane'), find: () => q('#fold-b-dash-arrows'), block: true },
  /* readings at the white dot (Position panel) */
  'read:pair': { name: fixed('stored pair'), find: reading('stored pair'), panel: 'position' },
  'read:length': { name: fixed('length'), find: reading('length'), panel: 'position' },
  'read:direction': { name: fixed('direction'), find: reading('direction'), panel: 'position' },
  'read:u': { name: (s) => SHAPES[s].u.plain, find: () => qa('#fold-position .coord-field')[0] ?? null, panel: 'position' },
  'read:v': { name: (s) => SHAPES[s].v.plain, find: () => qa('#fold-position .coord-field')[1] ?? null, panel: 'position' },
  /* the white dot inside the 3D figure */
  dot: { name: fixed('the white dot'), mark: 'dot' },
  /* the list's Undo */
  undo: { name: fixed('Undo'), find: () => q('.ops-undo'), act: () => useStore.getState().undoOp() },
  empty: { name: fixed('All out'), find: () => q('.tray-list .panel-tools .tray-allout'), act: () => useStore.getState().clear() },
  contours: { name: fixed('Contours'), find: () => byText(qa('.strip-group[aria-label="RELIEF"] button'), 'Contours'), act: () => { const s = useStore.getState(); s.setContours(!s.contours); } },
  four: { name: fixed('Four at once'), find: () => byText(qa('.strip-group[aria-label="PAINT"] button'), 'Four at once'), act: () => { const s = useStore.getState(); s.setPaintAll(!s.paintAll); } },
  'size+': { name: fixed('size +'), find: () => q('button[aria-label="Relief size: more"]'), act: () => { const s = useStore.getState(); if (s.reliefSize < 3) s.setReliefSize((s.reliefSize + 1) as 0 | 1 | 2 | 3); } },
  'size-': { name: fixed('size −'), find: () => q('button[aria-label="Relief size: less"]'), act: () => { const s = useStore.getState(); if (s.reliefSize > 0) s.setReliefSize((s.reliefSize - 1) as 0 | 1 | 2 | 3); } },
  labels: { name: fixed('Labels'), find: () => byText(qa('.fig-panel button'), 'Labels'), act: () => { const s = useStore.getState(); s.setLabels(!s.labels); } },
  code: {
    name: fixed('Code'), find: () => q('.ops-code button.op'),
    act: () => { const s = useStore.getState(), qd = useLfn.getState().q; s.applyRule(`Code ÷ ${qd}`, codeOp(listNow(), codeByDivisor(qd).id)); },
  },
  'open:presets': { name: fixed('Presets'), find: () => q('button[aria-label^="Presets:"]'), opens: true },
  'open:more': { name: fixed('More'), find: () => q('button.shape-more'), opens: true },
};

/* The list's steppers (src/tray/Tray.tsx TermRow): the amount is its length, 0 to 3 by 0.5; "starts
   at" its direction, by 15°. The same steps as the buttons take. */
const down = (x: number) => Math.max(0, Math.ceil(x / 0.5 - 1e-9) * 0.5 - 0.5);
const up = (x: number) => Math.min(AMOUNT_MAX, Math.floor(x / 0.5 + 1e-9) * 0.5 + 0.5);
function startStep(d: number, by: 1 | -1): number {
  const k = by > 0 ? Math.floor(d / START_STEP + 1e-6) + 1 : Math.ceil(d / START_STEP - 1e-6) - 1;
  const n = 360 / START_STEP;
  return (((k % n) + n) % n) * START_STEP;
}
function rowStep(n: number, which: 'amt' | 'start', more: boolean): void {
  const st = useStore.getState();
  const t: Term | undefined = listNow().find((x) => x.n === n);
  if (!t) return;
  const len = lengthOf(t.amount), dir = directionOf(t.amount) ?? 0;
  if (which === 'amt') {
    const l = more ? up(len) : down(len);
    st.setAmount(t.id, l <= 1e-9 ? { x: 0, y: 0 } : scale(cis(dir), l));
  } else if (len > 0) st.setAmount(t.id, scale(cis(startStep(dir, more ? 1 : -1)), len));
}

/** The target an id names, or undefined. */
export function target(id: string): Target | undefined {
  if (FIXED[id]) return FIXED[id];
  const i = id.indexOf(':');
  if (i < 0) return undefined;
  const kind = id.slice(0, i), v = id.slice(i + 1);
  switch (kind) {
    case 'shape': {
      if (!(v in SHAPES)) return undefined;
      const sid = v as ShapeId, name = SHAPES[sid].name;
      return { name: fixed(`SHAPE ${name}`), find: radio('Shape', name), act: () => useStore.getState().setShape(sid) };
    }
    case 'paint': {
      if (!(v in PAINTS)) return undefined;
      const p = v as Paint;
      return { name: fixed(`PAINT ${PAINTS[p]}`), find: radio('Paint by', PAINTS[p]), act: () => useStore.getState().setPaint(p) };
    }
    case 'relief': {
      if (!(v in RELIEFS)) return undefined;
      const r = v as Relief;
      return { name: fixed(`RELIEF ${RELIEFS[r]}`), find: radio('Relief', RELIEFS[r]), act: () => useStore.getState().setRelief(r) };
    }
    case 'measure': {
      if (!(v in MEASURES)) return undefined;
      const m = v as Measure;
      // (the switch is in the Measure panel's title bar, on the right)
      return { name: fixed(`Measure: ${MEASURES[m]}`), find: radio('Measure', MEASURES[m]), act: () => useStore.getState().setMeasure(m), panel: 'measure' };
    }
    case 'op': {
      if (!Object.prototype.hasOwnProperty.call(OP_WORDS, v)) return undefined;
      const op = v as OpId;
      return { name: (s) => opWords(op, s), find: () => q(`button[data-slot="op:${op}"]`), act: () => useStore.getState().applyOp(op) };
    }
    case 'chip': {
      const n = Number(v);
      if (!Number.isInteger(n) || n < -6 || n > 6) return undefined;
      return {
        // (the panel's title on that shape, then the chip's number: "Add a whole number 3")
        name: (s) => `${addTitle(SHAPES[s].n)} ${fmtNum(n)}`,
        find: () => qa('button.chip').find((b) => b.getAttribute('aria-label')?.startsWith(`Whole number ${fmtNum(n)}.`)) ?? null,
        act: () => useStore.getState().addTerm(n, null),
      };
    }
    case 'remove': {
      const n = Number(v);
      if (!Number.isFinite(n)) return undefined;
      return {
        // (the row's "out" button, named with its row)
        name: fixed(`number ${fmtNum(n)} out`),
        find: () => q(`button[aria-label="Remove pattern ${fmtNum(n)}"]`),
        act: () => { const st = useStore.getState(); const t = st.terms.find((x) => x.n === n && x.m === 0); if (t) st.removeTerm(t.id); },
      };
    }
    case 'pull': {
      const k = Number(v);
      if (!Number.isInteger(k)) return undefined;
      const label = `Pull out ${fmtNum(k)}`;
      return {
        name: fixed(label),
        find: () => qa('#fold-pull .pull-chips [role="radio"]').find((b) => { const a = b.getAttribute('aria-label') ?? ''; return a === label || a.startsWith(label + ' ') || a.startsWith(label + ','); }) ?? null,
        act: () => usePull.getState().setK(k),
      };
    }
    case 'look': {
      if (!(v in LOOKS)) return undefined;
      const look = v as Look;
      return { name: fixed(`look from ${LOOKS[look]}`), find: () => byText(qa('#fold-dash-corkscrew [role="radiogroup"][aria-label="Look from"] [role="radio"]'), LOOKS[look]), look };
    }
    case 'amt+': case 'amt-': case 'start+': case 'start-': {
      // a row of the list, by its whole number (the first row with it): its two steppers
      const n = Number(v);
      if (!Number.isFinite(n)) return undefined;
      const which = kind.slice(0, -1) as 'amt' | 'start', more = kind.endsWith('+');
      const N = fmtNum(n), side = more ? 'more' : 'less';
      const label = which === 'amt' ? 'Amount of' : 'Starts at,';
      // (the row's own word for it; the control's spoken name keeps "Starts at", which the scripts find it by)
      const words = which === 'amt' ? 'amount' : 'phase';
      return {
        name: fixed(`${words} of ${N} ${more ? '+' : '−'}`),
        find: () => qa(`button[aria-label$=": ${side}"]`).find((b) => {
          const a = b.getAttribute('aria-label') ?? '';
          return a.startsWith(`${label} pattern ${N}:`) || a.startsWith(`${label} pattern (${N},`);
        }) ?? null,
        act: () => rowStep(n, which, more),
      };
    }
    case 'preset': {
      if (!presetById(v)) return undefined;
      return { name: fixed(presetById(v)!.name), find: () => q(`.menu-presets button[data-preset="${v}"]`), act: () => useStore.getState().loadPreset(v), menu: 'open:presets' };
    }
    case 'more': {
      if (!(v in SHAPES)) return undefined;
      const sid = v as ShapeId;
      return { name: fixed(SHAPES[sid].name), find: () => q(`.menu-shapes button[data-shape="${v}"]`), act: () => useStore.getState().setShape(sid), menu: 'open:more' };
    }
    case 'mrow': {
      // a row of the maths box, by the setting it is for ("SHAPE", "PAINT", ...)
      if (!/^[A-Z]+$/.test(v)) return undefined;
      return { name: fixed(v), find: () => q(`button.mrow[aria-label^="${v}:"]`) };
    }
    default:
      return undefined;
  }
}
