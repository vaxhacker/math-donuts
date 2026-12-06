/* The lights of a guide's step (SPEC.md section 51.2): each target the step names is lit with a ring
   and a soft glow (an attribute that learn.css styles with outline and box-shadow: it takes no room and
   moves nothing); a mark inside the 3D figure is a ring on the surface with its name (overlay.ts); and
   one short arrow, in a fixed layer that takes no pointer events, ends at the edge of the first target
   on a side where it covers no text.

   Cost: everything here runs when a step is shown, and the arrow is placed again only once a scroll
   has stopped (it is hidden while the page or a box scrolls). Nothing runs per frame. */

import { setRings, type OverlayRing } from '../shape3d/overlay';
import { useStore } from '../store';
import type { Step } from './guides';
import { target } from './targets';
import { showPanel } from '../ui/FoldPanel';

let lit: HTMLElement[] = [];
let rings: OverlayRing[] | null = null;
/** Where the white dot was when its ring was put on it (the ring goes when the dot moves). */
let dotRing: { at: { u: number; v: number }; i: number } | null = null;
let arrowTo: (() => HTMLElement | null) | null = null;
let arrowAtDot = false;
let arrowEl: HTMLDivElement | null = null;
let placeTimer = 0;
let listening = false;

const ringEl = (i: number) => () => document.querySelector<HTMLElement>(`.ovl-ring[data-ring="${i}"] .ovl-ring-c`);
const litEl = (id: string) => () => document.querySelector<HTMLElement>(`[data-lit-id="${CSS.escape(id)}"]`);
let retry = 0;

/** Light the step's targets (after the step has been set and drawn). */
export function showLights(step: Step): void {
  clearLights();
  const s = useStore.getState();
  const rs: OverlayRing[] = [];
  const ids = step.press ? [step.press, ...step.light] : step.light;
  if (step.reach) rs.push({ u: step.reach.u, v: step.reach.v, name: step.reach.name });
  for (const m of step.marks ?? []) rs.push({ u: m.u, v: m.v, name: m.name });
  const onPage: string[] = [];
  for (const id of ids) {
    const t = target(id);
    if (!t) continue;
    if (t.mark === 'dot') {
      dotRing = { at: s.probe, i: rs.length };
      rs.push({ u: s.probe.u, v: s.probe.v, name: t.name(s.shapeId) });
    } else onPage.push(id);
  }
  // the arrow: to the control he is to press, else the place for the dot, else the first light
  // (the dot's ring is the last of the rings, so taking it away leaves the others' numbers)
  const first = onPage[0];
  if (step.press && first) arrowTo = litEl(first);
  else if (step.reach) arrowTo = ringEl(0);
  else arrowTo = first ? litEl(first) : dotRing ? ringEl(dotRing.i) : null;
  arrowAtDot = !first && !step.reach && !!dotRing;
  rings = rs.length ? rs : null;
  setRings(rings);
  listen(true);
  lightOnPage(onPage, 0);
}

/** Light what is on the page; what is not there yet (a panel's body is built once it comes into
 *  view) is looked for again a few times. The arrow is placed once they are lit and drawn. */
function lightOnPage(ids: string[], tries: number): void {
  const missing: string[] = [];
  for (const id of ids) {
    const t = target(id)!;
    const el = t.find?.();
    if (!el) {
      missing.push(id);
      // its panel in the dock, opened and brought into sight there (its body is built once near)
      if (tries === 0 && t.panel) showPanel(t.panel);
      // a row of a menu that is shut (the step was set again): the menu opened
      if (tries === 0 && t.menu) target(t.menu)?.find?.()?.click();
      continue;
    }
    el.setAttribute('data-lit', t.block ? 'block' : flush(el) ? 'out' : 'on');
    el.setAttribute('data-lit-id', id);
    lit.push(el);
    revealInBox(el);
  }
  window.clearTimeout(retry);
  if (missing.length && tries < 6) retry = window.setTimeout(() => lightOnPage(missing, tries + 1), 250);
  // after the figure has placed its rings and any panel has finished opening
  window.clearTimeout(placeTimer);
  placeTimer = window.setTimeout(() => { placeArrow(); placeTimer = window.setTimeout(placeArrow, 400); }, 180);
}

/** Do the element's own words reach its left or right edge (a reading's number ends at the edge of
 *  its cell)? A ring just inside the edge would be drawn over them, so that one's ring goes just
 *  outside instead (learn.css `[data-lit="out"]`). */
function flush(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect(), range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || n.parentElement?.closest('.sr')) continue;
    range.selectNodeContents(n);
    for (const t of range.getClientRects()) if (t.width >= 1 && (t.left < r.left + 3 || t.right > r.right - 3)) return true;
  }
  return false;
}

/** All lights out. */
export function clearLights(): void {
  for (const el of lit) { el.removeAttribute('data-lit'); el.removeAttribute('data-lit-id'); }
  lit = [];
  if (rings) setRings(null);
  rings = null;
  dotRing = null;
  arrowTo = null;
  window.clearTimeout(placeTimer);
  window.clearTimeout(retry);
  if (arrowEl) arrowEl.style.visibility = 'hidden';
  listen(false);
}

/** The white dot moved: its ring would trail it, so it goes (the place rings stay). */
export function dotMoved(p: { u: number; v: number }): void {
  if (!dotRing || !rings || (p.u === dotRing.at.u && p.v === dotRing.at.v)) return;
  const i = dotRing.i;
  dotRing = null;
  rings = rings.filter((_, j) => j !== i);
  setRings(rings.length ? rings : null);
  if (!rings.length) rings = null;
  // an arrow to that ring goes with it
  if (arrowAtDot) {
    arrowTo = null;
    arrowAtDot = false;
    if (arrowEl) arrowEl.style.visibility = 'hidden';
  }
}

/* ---------------- a lit control out of sight inside a box that scrolls ---------------- */

function revealInBox(el: HTMLElement): void {
  for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (!/(auto|scroll)/.test(cs.overflowY) || a.scrollHeight <= a.clientHeight + 1) continue;
    const ar = a.getBoundingClientRect(), er = el.getBoundingClientRect();
    // (a box with a header that stays while it scrolls says how tall it is: scroll-padding-top)
    const head = parseFloat(cs.scrollPaddingTop) || 0;
    if (er.top < ar.top + head + 6 || er.height > ar.height - head - 12) a.scrollTop -= ar.top + head + 8 - er.top;
    else if (er.bottom > ar.bottom - 6) a.scrollTop += er.bottom - ar.bottom + 10;
  }
}

/* ---------------- the arrow ---------------- */

function listen(on: boolean): void {
  if (on === listening) return;
  listening = on;
  const f = on ? document.addEventListener.bind(document) : document.removeEventListener.bind(document);
  f('scroll', onScroll, { capture: true, passive: true } as AddEventListenerOptions);
  (on ? window.addEventListener : window.removeEventListener)('resize', onScroll);
}

/** While anything scrolls the arrow is hidden; it is placed again once the scrolling has stopped. */
function onScroll(): void {
  if (!arrowTo) return;
  if (arrowEl) arrowEl.style.visibility = 'hidden';
  window.clearTimeout(placeTimer);
  placeTimer = window.setTimeout(placeArrow, 160);
}


/** Does the arrow from (tx, ty) to (px, py), `half` wide each side, cover any text (or a field, or the
 *  bar)? Sampled at points along it and across it. */
function coversText(tx: number, ty: number, px: number, py: number, half: number, marks: DOMRect[]): boolean {
  const range = document.createRange();
  const len = Math.hypot(px - tx, py - ty), ux = (px - tx) / len, uy = (py - ty) / len;
  const n = Math.max(6, Math.ceil(len / 5));
  // (from `half` behind the tail, where its round end and the box round it reach, to the tip)
  const back = Math.ceil((half / len) * n);
  for (let i = -back; i <= n; i++) {
    for (const o of [-half, 0, half]) {
      const cx = tx + (px - tx) * (i / n), cy = ty + (py - ty) * (i / n);
      const x = cx - uy * o, y = cy + ux * o;
      // the 3D figure's labels and the rings' names take no pointer events: looked at by their boxes
      if (marks.some((r) => cx > r.left - half - 1 && cx < r.right + half + 1 && cy > r.top - half - 1 && cy < r.bottom + half + 1)) return true;
      const el = document.elementFromPoint(x, y);
      if (!el) continue;
      if (el.closest('.guide-bar')) return true;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
      for (const c of el.childNodes) {
        if (c.nodeType !== Node.TEXT_NODE || !c.textContent?.trim()) continue;
        range.selectNodeContents(c);
        // against the square `half` round the point on the line, as the arrow is drawn
        for (const r of range.getClientRects()) if (cx > r.left - half - 1 && cx < r.right + half + 1 && cy > r.top - half - 1 && cy < r.bottom + half + 1) return true;
      }
    }
  }
  return false;
}

/** Text that takes no pointer events is not found by pointing at it (the numbers and labels drawn in a
 *  figure's own picture): the boxes of every such piece of text in the window below the bar. */
function unpointedText(top: number): DOMRect[] {
  const out: DOMRect[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    const e = n.parentElement;
    if (!e || e.closest('.guide-arrow, .sr')) continue;
    const cs = getComputedStyle(e);
    if (cs.pointerEvents !== 'none' || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width >= 1 && r.bottom >= top && r.top <= innerHeight && r.right >= 0 && r.left <= innerWidth) out.push(r);
  }
  return out;
}

/** The arrow: straight at the middle of a side, or slanting in at a corner; long, then shorter. */
function placeArrow(): void {
  const hide = () => { if (arrowEl) arrowEl.style.visibility = 'hidden'; };
  const to = arrowTo?.();
  if (!to) { hide(); return; }
  const r = to.getBoundingClientRect();
  const top = document.querySelector<HTMLElement>('.guide-bar')?.getBoundingClientRect().bottom ?? 0;
  if (r.width === 0 || r.bottom < top || r.top > innerHeight) { hide(); return; }
  const big = innerWidth >= 2560;
  // clear of the light's own ring (outline 1 + 2 px, glow 4 px; a ring outside its control reaches 3 px more)
  const kind = to.getAttribute('data-lit');
  const gap = kind === 'out' ? 10 : kind === 'on' ? 7 : 4;
  const half = big ? 9 : 7; // half the arrow's width across
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, d = Math.SQRT1_2;
  const marks = [...document.querySelectorAll<HTMLElement>(".stagebox *")].filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && !!c.textContent?.trim()) && e.offsetParent !== null && getComputedStyle(e).visibility !== "hidden" && e.textContent?.trim()).map((e) => e.getBoundingClientRect());
  marks.push(...unpointedText(top));
  // tip, and the way the arrow comes in from (unit vector from the tip towards the tail)
  const tips: [number, number, number, number][] = [
    [r.left - gap, cy, -1, 0], [r.right + gap, cy, 1, 0], [cx, r.top - gap, 0, -1], [cx, r.bottom + gap, 0, 1],
    [r.right + gap * d, r.top - gap * d, d, -d], [r.left - gap * d, r.top - gap * d, -d, -d],
    [r.right + gap * d, r.bottom + gap * d, d, d], [r.left - gap * d, r.bottom + gap * d, -d, d],
  ];
  for (const L of big ? [60, 42, 30, 24, 18] : [44, 32, 24, 18]) {
    for (const [px, py, vx, vy] of tips) {
      const tx = px + vx * L, ty = py + vy * L;
      const box = { left: Math.min(tx, px) - half, right: Math.max(tx, px) + half, top: Math.min(ty, py) - half, bottom: Math.max(ty, py) + half };
      if (box.left < 2 || box.right > innerWidth - 2 || box.top < top + 2 || box.bottom > innerHeight - 2) continue;
      if (coversText(tx, ty, px, py, half, marks)) continue;
      drawArrow(tx, ty, px, py, half, box);
      return;
    }
  }
  hide();
}

function drawArrow(tx: number, ty: number, px: number, py: number, half: number, box: { left: number; top: number; right: number; bottom: number }): void {
  if (!arrowEl) {
    arrowEl = document.createElement('div');
    arrowEl.className = 'guide-arrow';
    arrowEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(arrowEl);
  }
  const w = box.right - box.left, h = box.bottom - box.top;
  const x0 = tx - box.left, y0 = ty - box.top, x1 = px - box.left, y1 = py - box.top;
  const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  const head = half * 1.6;
  const bx = x1 - ux * head, by = y1 - uy * head;
  const pts = `${x1},${y1} ${bx - uy * half},${by + ux * half} ${bx + uy * half},${by - ux * half}`;
  arrowEl.style.cssText = `left:${box.left}px;top:${box.top}px;width:${w}px;height:${h}px;visibility:visible`;
  // where it is, for scripts/guides.mjs: tail, tip, half its width
  arrowEl.dataset.seg = [tx, ty, px, py, half].map((v) => v.toFixed(1)).join(' ');
  arrowEl.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><line x1="${x0}" y1="${y0}" x2="${bx}" y2="${by}"/><polygon points="${pts}"/></svg>`;
}
