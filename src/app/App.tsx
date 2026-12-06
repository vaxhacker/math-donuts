import {
  DndContext, DragOverlay, PointerSensor, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent, type DragMoveEvent,
} from '@dnd-kit/core';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { fmtNum } from '../core';
import { useStore } from '../store';
import { TopBar, StatusBar } from './TopBar';
import { MeasurePanel } from '../shape3d/Measure';
import { Tray } from '../tray/Tray';
import { ShapeView, DROP_ID } from '../shape3d/ShapeView';
import { Readout } from '../inspect/Readout';
import { PlanePanel } from '../plane';
import { Views, DockPanels } from '../views';
import { GuideBar } from '../learn';

/* The first screen (SPEC.md section 17): the tool strip, the workbench (left
   dock, the 3D figure, a draggable divider, the right dock of property panels) and the status bar.
   The bar under the workbench drags up and down to set the workbench's height; while it is shorter
   than the window the whole first screen stays pinned at the top and the dashboard scrolls under it.
   Both drags write a CSS variable straight onto the element (no React render while dragging) and are
   remembered in this browser; a double-click puts each back. */

const DOCK_KEY = 'donut-sim.dock.w';
const BENCH_KEY = 'donut-sim.bench.h';
const DOCK_MIN = 300;
const BENCH_MIN = 360;

const load = (k: string): number | null => {
  try { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
};
const save = (k: string, v: number | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, String(Math.round(v))); } catch { /* conveniences only */ }
};

/** Room past the end of the page, only while it is needed (SPEC section 28). Folding a section, or
 *  shutting a maths, while the window is near the foot of the page makes the page shorter than the
 *  window's place on it; the browser would then pull everything down under the pointer. Here the
 *  page keeps exactly the room that holds the window where it was (set before the frame is painted,
 *  and the window put back), and the room goes again as the reader scrolls up. 0 px otherwise. */
function PageEnd() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let keep = window.scrollY;
    const fit = (holdWindow: boolean) => {
      const end = el.getBoundingClientRect().top + window.scrollY; // where the content ends
      const need = Math.max(0, Math.ceil(keep + window.innerHeight - end));
      if (el.style.height !== `${need}px`) el.style.height = `${need}px`;
      // only when the browser pulled the window up because the page got too short (never against the
      // browser's own scroll anchoring when something above grows)
      if (holdWindow && need > 0 && window.scrollY < keep - 0.5) window.scrollTo(0, keep);
    };
    // on a scroll the room may only shrink to what the new place needs
    let raf = 0;
    const onScroll = () => { keep = window.scrollY; if (!raf) raf = requestAnimationFrame(() => { raf = 0; fit(false); }); };
    // a part above changed size: hold the window where it was
    const ro = new ResizeObserver(() => fit(true));
    for (let x = el.previousElementSibling; x; x = x.previousElementSibling) ro.observe(x);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { ro.disconnect(); window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);
  return <div ref={ref} className="page-end" aria-hidden="true" style={{ height: 0 }} />;
}

/** The right dock, and under it one line that says when the dock holds more below the window: on a
 *  Mac no scrollbar is drawn until it is scrolled, and at 1512 × 982 the column is four windows tall.
 *  The line has its own room under the column (it covers nothing) and keeps it when it has nothing to
 *  say; its words are the maths box's ("more below: scroll"). */
function RightDock({ top, children }: { top: ReactNode; children: ReactNode }) {
  const col = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = col.current;
    if (!el) return;
    const read = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    read();
    el.addEventListener('scroll', read, { passive: true });
    // a panel folded, opened or built changes how much there is below
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    if (ro) { ro.observe(el); for (const c of el.children) ro.observe(c); }
    return () => { el.removeEventListener('scroll', read); ro?.disconnect(); };
  }, []);
  return (
    <div className="bench-rightwrap">
      {/* the complex plane: pinned, the panels under it scroll (UX.md section 3) */}
      <div className="bench-pinned">{top}</div>
      <div className="bench-col bench-right" ref={col}>{children}</div>
      <div className="bench-more" aria-hidden="true"><span style={more ? undefined : { visibility: 'hidden' }}>more below: scroll</span></div>
    </div>
  );
}

export function App() {
  // A small move starts a drag; a plain click (or Enter) on a chip adds it straight away.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [dragN, setDragN] = useState<number | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  const bench = useRef<HTMLElement>(null);

  const onStart = (e: DragStartEvent) => {
    setDragN((e.active.data.current?.n as number | undefined) ?? null);
    const ev = e.activatorEvent as PointerEvent | null;
    pointer.current = ev && 'clientX' in ev ? { x: ev.clientX, y: ev.clientY } : null;
  };
  const onMove = (e: DragMoveEvent) => {
    const ev = e.activatorEvent as PointerEvent | null;
    if (ev && 'clientX' in ev) pointer.current = { x: ev.clientX + e.delta.x, y: ev.clientY + e.delta.y };
  };
  const onEnd = (e: DragEndEvent) => {
    setDragN(null);
    const n = e.active.data.current?.n as number | undefined;
    if (e.over?.id === DROP_ID && n !== undefined) useStore.getState().addTerm(n, pointer.current);
  };

  /* ---- the dock's width ---- */
  const setDock = (px: number | null) => {
    const el = bench.current;
    if (!el) return;
    if (px === null) el.style.removeProperty('--dock-w');
    else el.style.setProperty('--dock-w', `${Math.round(Math.max(DOCK_MIN, Math.min(window.innerWidth * 0.5, px)))}px`);
  };
  const dockDrag = useRef<{ x: number; w: number } | null>(null);
  const dockDown = (e: RPointerEvent<HTMLDivElement>) => {
    const right = bench.current?.querySelector<HTMLElement>('.bench-right');
    if (!right) return;
    dockDrag.current = { x: e.clientX, w: right.getBoundingClientRect().width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const dockMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dockDrag.current;
    if (d) setDock(d.w - (e.clientX - d.x));
  };
  const dockUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dockDrag.current;
    dockDrag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (d) save(DOCK_KEY, parseFloat(bench.current?.style.getPropertyValue('--dock-w') || '') || null);
  };
  const dockKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowLeft' ? 16 : e.key === 'ArrowRight' ? -16 : 0;
    if (!step) return;
    e.preventDefault();
    const right = bench.current?.querySelector<HTMLElement>('.bench-right');
    if (!right) return;
    setDock(right.getBoundingClientRect().width + step);
    save(DOCK_KEY, parseFloat(bench.current?.style.getPropertyValue('--dock-w') || '') || null);
  };

  /* ---- the workbench's height ---- */
  const setBench = (px: number | null) => {
    const sc = screen.current;
    if (!sc) return;
    if (px === null) { sc.style.removeProperty('--bench-h'); sc.classList.remove('is-pinned'); return; }
    sc.style.setProperty('--bench-h', `${Math.round(Math.max(BENCH_MIN, px))}px`);
    sc.classList.add('is-pinned');
  };
  const benchDrag = useRef<{ y: number; h: number; full: number } | null>(null);
  const benchDown = (e: RPointerEvent<HTMLDivElement>) => {
    const b = bench.current, sc = screen.current;
    if (!b || !sc) return;
    if ((e.target as HTMLElement).closest('button, a, input')) return;
    const h = b.getBoundingClientRect().height;
    // the height the workbench has when it fills the window
    const full = sc.classList.contains('is-pinned') ? h + (window.innerHeight - sc.getBoundingClientRect().height) : h;
    benchDrag.current = { y: e.clientY, h, full };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const benchMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = benchDrag.current;
    if (!d) return;
    const h = d.h + (e.clientY - d.y);
    setBench(h >= d.full - 4 ? null : h);
  };
  const benchUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = benchDrag.current;
    benchDrag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (d) save(BENCH_KEY, screen.current?.classList.contains('is-pinned') ? parseFloat(screen.current.style.getPropertyValue('--bench-h')) : null);
  };

  // the remembered sizes, before the first paint
  useLayoutEffect(() => {
    const w = load(DOCK_KEY), h = load(BENCH_KEY);
    if (w !== null) setDock(w);
    if (h !== null) setBench(h);
  }, []);

  return (
    <div className="wrap">
      <DndContext sensors={sensors} onDragStart={onStart} onDragMove={onMove} onDragEnd={onEnd} onDragCancel={() => setDragN(null)}>
        {/* The first screen: the strip, formula bar and status bar take their own height, the
            workbench takes whatever is left of the window (or the height the reader dragged it to),
            less the guide bar's while a guide is open. */}
        <div className="screen" ref={screen}>
          <TopBar />
          <main className="bench" ref={bench}>
            <div className="bench-col bench-left"><Tray /></div>
            <ShapeView />
            <div
              className="bench-divider" role="separator" aria-orientation="vertical" tabIndex={0}
              aria-label="Width of the panels beside the shape: drag, or use the arrow keys; double-click to reset"
              title="Drag to change the width of the panels; double-click to put it back"
              onPointerDown={dockDown} onPointerMove={dockMove} onPointerUp={dockUp} onPointerCancel={dockUp}
              onDoubleClick={() => { setDock(null); save(DOCK_KEY, null); }} onKeyDown={dockKey}
            />
            <RightDock top={<PlanePanel />}>
              <Readout />
              <MeasurePanel />
              <DockPanels />
            </RightDock>
          </main>
          <div
            className="bench-sizer" role="separator" aria-orientation="horizontal"
            title="Drag up or down to set the height of the workbench; double-click to fill the window again"
            onPointerDown={benchDown} onPointerMove={benchMove} onPointerUp={benchUp} onPointerCancel={benchUp}
            onDoubleClick={() => { setBench(null); save(BENCH_KEY, null); }}
          >
            <StatusBar />
          </div>
        </div>
        {/* Under the workbench (UX.md section 3): the row of two figures that follow the white dot (the
            corkscrew and the arrows at the white dot), nothing else. A new picture with its own controls
            is not for this page (UX.md section 4). */}
        <Views />
        <PageEnd />
        {/* Guides (SPEC sections 37, 51): a wizard bar pinned to the top of the window while one is open. */}
        <GuideBar />
        <DragOverlay dropAnimation={null}>
          {dragN !== null ? <div className="chip-ghost">{fmtNum(dragN)}</div> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
