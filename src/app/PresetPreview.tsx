/* The Presets menu's preview: while the pointer rests on a preset (or a preset has the keyboard's
   focus), a small picture beside it of the shape that preset would give, drawn live by a second
   ShapeEngine. One engine for the whole menu, made the first time a picture is needed and disposed
   when the menu closes; it sleeps (no frame loop) while nothing is shown. It reads the store and
   never writes it.

   The picture is `{ ...the page's state, ...presetPatch(id) }`: the same function loadPreset sets,
   so a scene shows its own shape and picture, and a list shows the page's shape with that list. */

import { useEffect, useRef, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SHAPES, joinFailures, setSpreadNow, type Spread } from '../core';
import { contourQuantity } from '../core/analyse';
import { markSet } from '../core/marks';
import { useStore, presetPatch } from '../store';
import { ShapeEngine, COLOURBAR_W, type UVPos } from '../shape3d/engine';

/** The picture's size, px. The engine keeps COLOURBAR_W px on the right of its canvas for the colour
 *  bar and centres the shape in the rest; the preview has no bar, so the canvas is that much wider
 *  than the box and the box cuts the empty strip off. */
const W = 260, H = 200;
/** "Four at once": four sets of axes side by side cannot be cut, so the box is wide enough for each
 *  to keep its bar's room (and the shapes a readable size). */
const QW = 2 * (W / 2 + COLOURBAR_W), QH = 240;
/** How long the pointer rests on a preset before its picture is drawn (ms). */
const REST_MS = 150;
/** Room between the button and the picture, and kept free at the window's edges (px). */
const GAP = 8, EDGE = 8;

/** Work f out with the pattern spread as the preview's state has it, and put the page's spread back
 *  at once (every reader of the pattern reads one switch, core/rings.ts; joinFailures is one). */
function underSpread<T>(spread: Spread, centre: UVPos, f: () => T): T {
  const page = useStore.getState();
  if (spread === page.spread && (spread === 'stripes' || (centre.u === page.probe.u && centre.v === page.probe.v))) return f();
  setSpreadNow(spread, centre);
  try { return f(); } finally { setSpreadNow(page.spread, page.probe); }
}

/** Wraps the menu's content (a box with no layout of its own: `display: contents`), watches which
 *  preset the pointer or the keyboard is on, and draws the floating picture. Mounted with the menu,
 *  so the engine lives and dies with it. */
export function PresetPreview({ children }: { children: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const engine = useRef<ShapeEngine | null>(null);
  const timer = useRef(0);
  /** The button whose picture is shown or waited for. */
  const on = useRef<HTMLElement | null>(null);

  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    on.current = null;
    const box = boxRef.current;
    if (box) box.style.visibility = 'hidden';
  };

  const draw = (btn: HTMLElement) => {
    const box = boxRef.current, host = hostRef.current, layer = layerRef.current;
    const id = btn.dataset.preset;
    if (!box || !host || !layer || !id || !btn.isConnected) return;
    const cur = useStore.getState();
    const patch = presetPatch(id, cur);
    if (!patch) return;
    const s = { ...cur, ...patch };
    const shape = SHAPES[s.shapeId];
    const quad = s.paintAll;
    const bw = quad ? QW : W, bh = quad ? QH : H;
    box.style.width = `${bw}px`;
    box.style.height = `${bh}px`;
    host.style.width = `${quad ? QW : W + COLOURBAR_W}px`;
    host.style.height = `${bh}px`;
    if (!engine.current) {
      const e = new ShapeEngine(host, layer);
      if (!e.ok) { e.dispose(); return; }
      engine.current = e;
    }
    const e = engine.current;
    const t0 = performance.now();
    const centre = s.spread !== 'stripes' ? s.probe : null;
    underSpread(s.spread, s.probe, () => {
      e.setState({
        shapeId: s.shapeId,
        terms: s.terms,
        paint: s.paint,
        relief: s.relief,
        reliefSize: s.reliefSize,
        labels: false,
        fails: joinFailures(shape, s.terms),
        quad,
        contours: s.contours ? contourQuantity(s.relief, s.paint) : null,
        marks: s.paint === 'multiplicity' ? markSet(shape, s.terms) : null,
        centre,
        spread: s.spread,
      });
      e.resetCamera(false);
      e.setMarks({
        probe: s.probe, tip: [], probe2: null, path: null, walk: null, holdT: null,
        turnValid: false, pingPong: false, tipAt: null, labels: false,
      });
    });
    // (for the check scripts: how long the picture took to build, and whose it is)
    box.dataset.ms = (performance.now() - t0).toFixed(1);
    box.dataset.preset = id;
    // beside the button, on the side with room; inside the window
    const r = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    let left = r.right + GAP;
    if (left + bw > vw - EDGE) left = r.left - GAP - bw;
    left = Math.max(EDGE, Math.min(vw - EDGE - bw, left));
    const top = Math.max(EDGE, Math.min(vh - EDGE - bh, r.top));
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
    box.style.visibility = 'visible';
  };

  const show = (btn: HTMLElement) => {
    if (on.current === btn) return;
    hide();
    on.current = btn;
    // (only the last button rested on is drawn: leaving it clears the wait, so a pointer run down a
    // column queues nothing)
    timer.current = window.setTimeout(() => { timer.current = 0; if (on.current === btn) draw(btn); }, REST_MS);
  };

  const presetOf = (t: EventTarget | null): HTMLElement | null =>
    t instanceof Element ? t.closest<HTMLElement>('[data-preset]') : null;

  useEffect(() => {
    // the menu scrolled (a scroll does not bubble: caught on its way down), or the window changed
    const away = () => { if (on.current) hide(); };
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    return () => {
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
      // the menu closed: the engine goes with it
      window.clearTimeout(timer.current);
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  return (
    <div
      className="pm-scope"
      onPointerOver={(e: PointerEvent) => { const b = presetOf(e.target); if (b) show(b); else if (on.current) hide(); }}
      onPointerOut={(e: PointerEvent) => { if (on.current && presetOf(e.relatedTarget) !== on.current) hide(); }}
      onFocus={(e: FocusEvent) => { const b = presetOf(e.target); if (b && (e.target as Element).matches(':focus-visible')) show(b); }}
      onBlur={(e: FocusEvent) => { if (on.current && presetOf(e.target) === on.current) hide(); }}
      onWheel={() => { if (on.current) hide(); }}
      onClickCapture={hide}
    >
      {children}
      {createPortal(
        <div className="preset-preview" ref={boxRef} aria-hidden="true" style={{ visibility: 'hidden' }}>
          <div className="preset-preview-host" ref={hostRef}>
            <div className="preset-preview-labels" ref={layerRef} />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
