/* The maths of a part under the workbench (SPEC.md section 38). The maths box at the top of the page
   (section 33) is out of sight down here, so a part's maths opens in place, under the part, at the
   part's width. Shut until pressed; remembered per id in this browser.

     <MathsButton id="dash-corkscrew" />                    the button, where the part's title is
     <MathsBody id="dash-corkscrew">{() => <CorkMaths />}</MathsBody>    where it opens, last in the part
     <MathsFold id="poly">{() => …}</MathsFold>            both, stacked (a button row, then the maths)

   A part that uses a kernel says so on the button ("maths · kernel"), and the kernel is written out as
   the last line of the maths. The content is `Fx` blocks and at most one `MathsNotes` list
   (src/app/panelMaths.tsx): formula rows and short rows of facts, no paragraphs. It is built only
   while it is open. */

import type { ReactNode } from 'react';
import { create } from 'zustand';

const KEY = 'donut-sim.mathsfold.';

const readOpen = (id: string): boolean => { try { return localStorage.getItem(KEY + id) === '1'; } catch { return false; } };

interface FoldState { open: Record<string, boolean>; toggle(id: string): void }

const useFolds = create<FoldState>()((set, get) => ({
  open: {},
  toggle(id) {
    const v = !(get().open[id] ?? readOpen(id));
    try { localStorage.setItem(KEY + id, v ? '1' : '0'); } catch { /* conveniences only */ }
    set({ open: { ...get().open, [id]: v } });
  },
}));

/** Is this part's maths open? */
export function useMathsOpen(id: string): boolean {
  return useFolds((s) => s.open[id] ?? readOpen(id));
}

export function MathsButton({ id, kernel = false, name }: { id: string; kernel?: boolean; name?: string }): JSX.Element {
  const on = useMathsOpen(id);
  return (
    <button
      type="button" className={'tbtn mfold-btn' + (kernel ? ' has-kernel' : '')} aria-pressed={on} aria-controls={`mfold-${id}`} data-mfold={id}
      title={on ? 'Put the maths away' : `Show the maths used${name ? ` by “${name}”` : ''} here`}
      onClick={() => useFolds.getState().toggle(id)}
    >
      maths{kernel ? <span className="maths-btn-k"> · kernel</span> : null}
    </button>
  );
}

/** Where the maths opens: nothing at all while it is shut. `kernel` is the kernel written out; left
 *  out, the last line says that none is used. */
export function MathsBody({ id, kernel, children }: { id: string; kernel?: ReactNode; children: () => ReactNode }): JSX.Element | null {
  const on = useMathsOpen(id);
  if (!on) return null;
  return (
    <section className="mfold-body" id={`mfold-${id}`} aria-label="The maths used">
      <div className="mfold-cols">{children()}</div>
      <p className="mfold-kernel">{kernel ? <><b>kernel:</b> {kernel}</> : 'No kernel is used here.'}</p>
    </section>
  );
}

/** The button on a row of its own, and the maths under it. */
export function MathsFold({ id, kernel, name, children }: { id: string; kernel?: ReactNode; name?: string; children: () => ReactNode }): JSX.Element {
  return (
    <div className="mfold">
      <div className="mfold-bar"><MathsButton id={id} kernel={!!kernel} name={name} /></div>
      <MathsBody id={id} kernel={kernel}>{children}</MathsBody>
    </div>
  );
}
