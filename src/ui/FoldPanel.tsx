/* A docked panel that folds (SPEC.md sections 17 and 18): a title bar with a fold arrow, and a body
   that exists only while the panel is open AND near the part of the page (or of its scrolling dock)
   that is in view. Folded, or far out of sight, the body is not rendered at all, so a figure inside
   costs nothing.

   The body is given as a FUNCTION, so nothing heavy is even created while it is not shown. Put the
   figure's own component inside it, with all of its store reading and maths:

     <FoldPanel id="along" title="x and y along the line" fig>{() => <AlongBody axis={axis} />}</FoldPanel>

   A body that goes out of sight is unmounted and its height kept, so nothing jumps; state that must
   survive that (a camera angle, a chosen channel) belongs outside the body. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';

export interface FoldPanelProps {
  /** Stable id: names the fold state remembered in this browser, and the element ids. */
  id: string;
  title: ReactNode;
  /** Number the title "Figure n:" (the page counts them in order). */
  fig?: boolean;
  /** Small controls at the right of the title bar, shown while the panel is open. */
  tools?: ReactNode;
  /** Open the first time it is ever shown (after that the reader's own choice is remembered). */
  defaultOpen?: boolean;
  className?: string;
  bodyClass?: string;
  /** Heading level of the title. */
  level?: 2 | 3;
  /** How near the visible area (px) the body is built. 320 by default; 0 for a figure that sits just
   *  under the first screen and would otherwise follow the white dot while out of sight. */
  nearMargin?: number;
  /** Builds the body. Called only while the body is shown. */
  children: () => ReactNode;
  /** Opened by the reader, scroll its dock so the opened panel is in view (a panel at the foot of a
   *  column that has no room left for it: SPEC 62.2, the Number chart). */
  revealOnOpen?: boolean;
  /** The panel reads amounts back for stripes: on Rings (SPEC 58.7) it is switched off in place, the
   *  same size, dimmed, "Stripes only" where its result would be. */
  stripesOnly?: boolean;
}

const KEY = 'donut-sim.fold.';
const OPEN_EVENT = 'donut-sim:show-panel';

function loadOpen(id: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(KEY + id);
    return v === null ? fallback : v === '1';
  } catch { return fallback; }
}

// ("h2": the heights kept by releases before the maths box, section 33, were of much taller bodies)
const H_KEY = 'donut-sim.fold.h2.';
function loadHeight(id: string): number {
  try { const v = Number(localStorage.getItem(H_KEY + id)); return Number.isFinite(v) && v > 0 && v < 5000 ? v : 0; } catch { return 0; }
}
function saveHeight(id: string, h: number): void {
  try { localStorage.setItem(H_KEY + id, String(Math.round(h))); } catch { /* conveniences only */ }
}

/** Open the panel with this id (if it is folded) and bring it into view. Returns false if no such
 *  panel is on the page. */
export function showPanel(id: string): boolean {
  const el = document.getElementById(`fold-${id}`);
  if (!el) return false;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id }));
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // after the body has been put back
  requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }));
  return true;
}

export function FoldPanel(props: FoldPanelProps): JSX.Element {
  const { id, level = 3 } = props;
  const [open, setOpenState] = useState(() => loadOpen(id, props.defaultOpen ?? true));
  // Until the observer has spoken, a panel is taken to be out of sight (so a long dock does not build
  // every figure at once on load); where there is no observer, every open panel is shown.
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // The height the body had when it was last built. Remembered in this browser too, so a body that
  // has not been built yet on this visit (it is out of sight) still leaves the right space and the
  // page does not jump when it is built (SPEC.md section 28).
  const keptHeight = useRef(loadHeight(id));

  const setOpen = (v: boolean) => {
    setOpenState(v);
    try { localStorage.setItem(KEY + id, v ? '1' : '0'); } catch { /* conveniences only */ }
  };
  /** The reader's own press on the arrow or the title. */
  const toggle = () => {
    const v = !open;
    setOpen(v);
    // (two frames: the body is built, then the dock is scrolled to it)
    if (v && props.revealOnOpen) requestAnimationFrame(() => requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'nearest' })));
  };

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => { for (const e of entries) setNear(e.isIntersecting); },
      { rootMargin: `${props.nearMargin ?? 320}px 0px ${props.nearMargin ?? 320}px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [props.nearMargin]);

  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === id) setOpen(true); };
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // remember how tall the body was, for the space it leaves while it is out of sight
  const off = useStore((s) => !!props.stripesOnly && s.spread !== 'stripes');
  useEffect(() => {
    if (!(open && near && body.current) || off) return;
    const h = body.current.offsetHeight;
    if (h > 0 && h !== keptHeight.current) { keptHeight.current = h; saveHeight(id, h); }
  });

  const shown = open && near && !off;
  const H = level === 2 ? 'h2' : 'h3';
  const label = typeof props.title === 'string' ? props.title : id;
  return (
    <section
      ref={root} id={`fold-${id}`} aria-labelledby={`fold-t-${id}`}
      className={`panel fold ${open ? '' : 'is-folded'} ${props.className ?? ''}`}
    >
      <header className="panel-head fold-head">
        <button
          type="button" className="fold-btn" aria-expanded={open} aria-controls={`fold-b-${id}`}
          aria-label={`${open ? 'Fold' : 'Unfold'}: ${label}`} onClick={toggle}
        >
          <span aria-hidden="true" className="fold-arrow">{open ? '▾' : '▸'}</span>
        </button>
        <H className="panel-title fold-title" id={`fold-t-${id}`} {...(props.fig ? { 'data-fig': '' } : {})} onClick={toggle}>
          {props.title}
        </H>
        {open && props.tools ? <div className={'panel-tools' + (off ? ' is-off' : '')} aria-hidden={off || undefined}>{props.tools}</div> : null}
      </header>
      {open ? (
        <div
          ref={body} id={`fold-b-${id}`} className={`panel-body fold-body ${props.bodyClass ?? ''}`}
          style={shown ? undefined : off ? { height: keptHeight.current || 120 } : { minHeight: keptHeight.current || 120 }}
        >
          {shown ? props.children() : off ? <div className="stripes-only">Stripes only</div> : null}
        </div>
      ) : null}
    </section>
  );
}
