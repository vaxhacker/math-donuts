/* The maths box (SPEC.md section 33): the one place on the first screen where maths is written out.
   It sits under the formula bar, as wide as the window, and it can be hidden.

   Its left part gives the formula for each setting chosen in the tool strip (built in MathsBox.tsx, section 33.2).
   Its right part shows the maths of ONE panel: the panel whose "maths" button was pressed last. So a
   panel in a narrow dock never has to fit a formula into 300 px, and no panel carries a block of
   small print.

   A panel offers its maths like this, in its title bar (FoldPanel's `tools`, or a plain panel's
   `.panel-tools`):

     <PanelMaths id="chart" name="Number chart">{() => <ChartMaths />}</PanelMaths>
     <PanelMaths id="pull" name="Pull a number out" kernel={<>pattern −k: the pair (cos k·A, −sin k·A)</>}>
       {() => <PullMaths />}
     </PanelMaths>

   That draws the button, and, while this panel is the one chosen, draws the maths INTO THE BOX (a
   portal). The function is called only while the panel is the one chosen, so maths nobody is looking
   at costs nothing. The maths component must read what it needs from the stores itself: it lives in
   the title bar, so it stays alive when the panel's body is out of sight and has been taken down
   (FoldPanel), and it must not depend on state held inside the body.

   What the function returns is laid out by the box, at the box's width: give it <Fx> blocks (a title
   that is the step's usual name, then formula lines with his numbers), and at most one <MathsNotes>
   list. No heights, no scroll boxes of its own, no paragraphs. */

import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { useStore } from '../store';

const OPEN_KEY = 'donut-sim.mathsbox.open';
const SOURCE_KEY = 'donut-sim.mathsbox.source';
/** The panel whose maths is in the box on a first visit: none, until a "maths" button is pressed
 *  (the list's was shown at first, and read as a wall of text). */
export const FIRST_SOURCE = '';

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* conveniences only */ } };

interface MathsBoxState {
  /** The box is shown (remembered in this browser). */
  open: boolean;
  /** The id of the panel whose maths is in the box's right part, or '' for none. */
  source: string;
  /** Where a panel's maths is drawn: the box's right part, set by the box itself. */
  target: HTMLElement | null;
  setOpen(v: boolean): void;
  /** A panel's button: show its maths (opening the box if it is hidden), or put it away again. */
  toggle(id: string): void;
  setTarget(el: HTMLElement | null): void;
}

/** Maths that is no longer on the page (SPEC 63.1, 63.2): remembered from an earlier visit, it is
 *  forgotten, so the box's right part is not left waiting for it. */
const GONE = new Set(['set:picture', 'set:kernel', 'samples', 'loop-table', 'fn-here']);
const firstSource = (): string => { const s = read(SOURCE_KEY); return s === null || GONE.has(s) ? FIRST_SOURCE : s; };

export const useMathsBox = create<MathsBoxState>()((set, get) => ({
  open: read(OPEN_KEY) !== '0',
  source: firstSource(),
  target: null,
  setOpen(v) { write(OPEN_KEY, v ? '1' : '0'); set({ open: v }); },
  toggle(id) {
    const s = get();
    if (s.source === id && s.open) { write(SOURCE_KEY, ''); set({ source: '' }); return; }
    write(SOURCE_KEY, id); write(OPEN_KEY, '1');
    set({ source: id, open: true });
  },
  setTarget(el) { if (get().target !== el) set({ target: el }); },
}));

export interface PanelMathsProps {
  /** Page-unique and stable: "list", "chart", "rules", "position", "pull" … */
  id: string;
  /** The panel's name as its title bar gives it: the heading in the box. */
  name: string;
  /** The kernel written out, where this panel uses one. Left out where it uses none. */
  kernel?: ReactNode;
  /** Builds the maths. Called only while this panel's maths is the one in the box. */
  children: () => ReactNode;
  /** Its panel is stripes only (SPEC 58.7): on Rings the box says so instead of the maths. */
  stripesOnly?: boolean;
  /** The button says where its maths goes: the box at the top of the page, by the name printed on
   *  it ("The maths used"). */
  where?: boolean;
}

/** The "maths" button of a panel, and (while it is the one chosen) its maths, drawn into the box. A
 *  panel that uses a kernel says so on the button itself, so it shows without pressing anything. */
export function PanelMaths(p: PanelMathsProps): JSX.Element {
  const on = useMathsBox((s) => s.open && s.source === p.id);
  const target = useMathsBox((s) => s.target);
  const off = useStore((s) => !!p.stripesOnly && s.spread !== 'stripes');
  return (
    <>
      <button
        type="button" className={'tbtn maths-btn' + (p.kernel ? ' has-kernel' : '')} aria-pressed={on} data-maths-for={p.id}
        title={on ? `Put the maths of “${p.name}” away` : `Show the maths of “${p.name}” in the box at the top`}
        onClick={() => useMathsBox.getState().toggle(p.id)}
      >
        maths{p.where ? ', in “The maths used”' : null}{p.kernel ? <span className="maths-btn-k"> · kernel</span> : null}
      </button>
      {on && target ? createPortal(
        <section className="mbox-panel" aria-label={`The maths used: ${p.name}`} data-maths={p.id}>
          <h3 className="mbox-h">{p.name}<span className="mbox-h-sub">: the maths used</span></h3>
          <div className="mbox-body">{off ? <p className="mbox-line">Stripes only</p> : p.children()}</div>
          <p className={'mbox-kernel' + (p.kernel ? '' : ' is-none')}>
            {p.kernel ? <><b>kernel:</b> {p.kernel}</> : 'No kernel is used here.'}
          </p>
        </section>,
        target,
      ) : null}
    </>
  );
}

/** The adjustments a panel makes on the way, each named, as short rows: [name, what is done]. */
export function MathsNotes({ title = 'Adjustments', items }: { title?: ReactNode; items: [ReactNode, ReactNode][] }): JSX.Element {
  return (
    // shut until pressed: the owner does not read lists of sentences ("WALL OF TEXT", SPEC 38)
    <details className="mbox-notes">
      <summary>{title} ({items.length})</summary>
      <dl>
        {items.map(([name, what], i) => <div key={i}><dt>{name}</dt><dd>{what}</dd></div>)}
      </dl>
    </details>
  );
}

/** The box's right part: where the chosen panel's maths is drawn. The box (MathsBox.tsx) mounts one. */
export function MathsTarget({ className }: { className?: string }): JSX.Element {
  const setTarget = useMathsBox((s) => s.setTarget);
  return <div className={'mbox-target ' + (className ?? '')} ref={setTarget} />;
}
