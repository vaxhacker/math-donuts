/* Setting the simulator to a guide's step, and bringing the place the step is about into view.
   Only ever run from the reader's own press (Start, Next, Back, Set again, or the step's own control
   pressed by him): nothing here runs by itself. */

import { SHAPES, newTermId } from '../core';
import { useStore } from '../store';
import { usePull } from '../pull/state';
import { useLfn } from '../lfn/state';
import { showPanel } from '../ui/FoldPanel';
import { BASE_SCENE, sentence, type Ctx, type Look, type Place, type Step } from './guides';
import { target } from './targets';

/** What a step reads its numbers from, as the stores hold it now. */
export function ctxNow(): Ctx {
  const s = useStore.getState();
  return { s, pullK: usePull.getState().k };
}

/** Set the stores to the step; returns its sentence, worked out from what the stores then hold. */
export function setUpStep(step: Step): string {
  setStores(step);
  return sentence(step, ctxNow());
}

/** A step with a scene is set from scratch; one without starts from the step before as it leaves it. */
function setStores(step: Step): void {
  if (!step.scene) {
    const prev = step.prev;
    if (!prev) throw new Error('a step with no scene and no step before it');
    setStores(prev);
    if (prev.press) doPress(prev.press);
    else if (prev.reach) putDot(prev.reach);
    return;
  }
  const st = useStore.getState();
  const scene = { ...BASE_SCENE, ...step.scene };
  if (scene.terms) scene.terms = scene.terms.map((t) => ({ ...t, id: newTermId() }));
  // "Four at once" would hide the paint the step chose
  if (st.paintAll) st.setPaintAll(false);
  // every step starts with Contours off (a recipe turns it on with its own press)
  if (st.contours) st.setContours(false);
  st.applyScene(scene);
  for (const op of step.ops ?? []) useStore.getState().applyOp(op);
  if (step.pullK !== undefined) {
    usePull.getState().setMode('every');
    usePull.getState().setK(step.pullK);
  }
  if (step.walk) useStore.getState().setWalking(true);
  // "Code ÷" back at its first divisor, so a guide's Code press always gives the same list
  if (useLfn.getState().q !== CODE_Q) useLfn.setState({ q: CODE_Q });
}
const CODE_Q = 4;

/** What pressing the step's control does to the stores (a "look from" button, or one that opens a
 *  menu, changes none). */
export function doPress(id: string): void {
  target(id)?.act?.();
}

/** Next pressing the step's control for him, on the page where that is how it works: a "look from"
 *  button, a button that opens a menu, a row of a menu that is open. Otherwise what it does. */
export function pressFor(id: string): void {
  const t = target(id);
  if (!t) return;
  if (t.look) { pressLook(t.look); return; }
  const el = typeof document !== 'undefined' && (t.opens || t.menu) ? t.find?.() : null;
  if (el) { el.click(); return; }
  t.act?.();
}

/** The white dot put at a place, as his own drag would put it. */
export function putDot(p: Place): void {
  const st = useStore.getState();
  st.setProbe({ u: p.u, v: p.v });
  // (on a spread the step's picture is centred where it puts the dot)
  if (st.spread !== 'stripes') st.setPin({ u: p.u, v: p.v });
}

/** How close the white dot must come to a place: a few degrees, or the same share of a distance. */
const NEAR_SHARE = 4 / 360;
export function dotIsAt(p: Place, dot: { u: number; v: number }, shapeId = useStore.getState().shapeId): boolean {
  const sh = SHAPES[shapeId];
  const off = (c: typeof sh.u, a: number, b: number) => {
    const span = c.max - c.min;
    let d = Math.abs(a - b);
    if (c.wraps) d = Math.min(d, span - d);
    return d / span;
  };
  return off(sh.v, p.v, dot.v) <= NEAR_SHARE && (p.anyU || off(sh.u, p.u, dot.u) <= NEAR_SHARE);
}

/** The fields a step sets: if any of them changes afterwards, the reader has changed it by hand. On a
 *  step whose white dot he is to bring somewhere, moving the dot is not a change by hand. */
export function stepKey(step?: Step): unknown[] {
  const s = useStore.getState();
  return [s.shapeId, s.terms, s.paint, s.relief, s.reliefSize, step?.reach ? 0 : s.probe, s.measure, s.loop, s.loopSize, s.paintAll, s.contours, s.labels, usePull.getState().k];
}

/* ---------------- bringing it into view (in the page only) ---------------- */

const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let pending = 0;
/** The bar's height at the top of the window (0 when no guide is open). */
const barH = () => document.querySelector<HTMLElement>('.guide-bar')?.offsetHeight ?? 0;

/** The figure the step is about, under the workbench, in view just under the bar; otherwise the
 *  first screen back in view (when the page was scrolled down by an earlier step) and, for a dock
 *  panel, that panel opened and shown in its dock. A figure that is not on the page is left alone. */
export function bringIntoView(step: Step): void {
  if (typeof document === 'undefined') return;
  window.clearTimeout(pending);
  stopSettling();
  const pinned = document.querySelector<HTMLElement>('.screen.is-pinned');
  const show = step.show;
  const el = show?.startsWith('dash-') ? document.getElementById(`fold-${show}`) : null;
  if (el && show) {
    showPanel(show);
    // the reader scrolling or pressing anything takes over from the settling at once
    for (const ev of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
      window.removeEventListener(ev, stopSettling);
      window.addEventListener(ev, stopSettling, { once: true, passive: true });
    }
    // after the panel has opened (showPanel scrolls it to the nearest edge): put it under the bar and
    // the pinned first screen
    const offTop = () => barH() + (pinned ? pinned.offsetHeight : 0) + 8;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // never past the end the page has now: the room at its foot (PageEnd) grows with the window, and
      // chasing a figure that cannot reach the bar would make the page longer and longer
      const maxY = endY();
      window.scrollTo({ top: Math.min(maxY, Math.max(0, el.getBoundingClientRect().top + window.scrollY - offTop())), behavior: calm() ? 'auto' : 'smooth' });
      if (step.look) pressLook(step.look);
      settle(el, offTop, 4);
    }));
    return;
  }
  if (!pinned && window.scrollY > 0) window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  if (show && !show.startsWith('dash-')) showPanel(show);
}

/** Figures above the target build as the window passes them, so the target can move while the window
 *  travels: look again once the scroll has settled, and put it right. */
let settling = 0;
/** How far down the window may go: the page's end less the room at its foot that follows the window
 *  (PageEnd keeps a window's height below where the window is, and .wrap pads 32 px more). */
const endY = () => document.documentElement.scrollHeight - window.innerHeight - 40;
const stopSettling = () => window.clearTimeout(settling);
function settle(el: HTMLElement, offTop: () => number, tries: number): void {
  window.clearTimeout(settling);
  settling = window.setTimeout(() => {
    const miss = el.getBoundingClientRect().top - offTop();
    const to = Math.min(Math.max(endY(), window.scrollY), Math.max(0, window.scrollY + miss));
    if (Math.abs(to - window.scrollY) > 4) window.scrollTo({ top: to, behavior: 'auto' });
    if (tries > 1) settle(el, offTop, tries - 1);
  }, 450);
}

/** Press one of the corkscrew's "look from" buttons (in its title bar), unless it is the one on. */
export function pressLook(look: Look): void {
  const find = () => target(`look:${look}`)?.find?.() ?? null;
  const b = find();
  if (b) { if (b.getAttribute('aria-checked') !== 'true') b.click(); return; }
  // the title bar's tools come with the panel opening: look once more
  pending = window.setTimeout(() => {
    const again = find();
    if (again && again.getAttribute('aria-checked') !== 'true') again.click();
  }, 120);
}

/** For the test: the white dot's place, as the stores hold it after the step, is inside the shape. */
export function inRange(): boolean {
  const s = useStore.getState();
  const sh = SHAPES[s.shapeId];
  const { u, v } = s.probe;
  return u >= sh.u.min && u <= sh.u.max && v >= sh.v.min && v <= sh.v.max;
}
