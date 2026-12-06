/* Named dots and lines laid on the 3D shape from outside the figure (SPEC.md section 45: the twelve
   notes on the donut). General: any part of the page can hand over dots and lines at given positions
   with `setOverlay`, and take them away with `setOverlay(null)`.

   - Dots are named circles in the figure's label layer, centred on the surface where it is drawn
     (relief included); one behind the surface is drawn faint. Two sizes: `big` and not.
   - Lines run on the surface (relief included), a little off it, hidden behind it by the depth
     buffer like the mesh, each in one of the given styles.
   - A key in the corner of the axes names every style and both dot sizes.
   - Rings (`setRings`, SPEC.md section 51.2): a guide's light on a place, on any shape, named beside
     it; first in the label layer, so the figure's own labels are drawn over them.

   Cost: with nothing given, `draw` returns at once and nothing is in the scene. With something given,
   the lines are rebuilt only when they, the shape or its surface change; the dots are placed again
   only when the figure places its own labels (the camera, the size, the surface moved). Nothing runs
   per frame while the figure is idle: the engine draws only when something changed (section 18). */

import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export interface OverlayDot { u: number; v: number; name: string; big: boolean }
export interface OverlayStyle {
  /** The key's words for this kind of line. */
  name: string;
  /** A CSS colour (a token's value). */
  colour: string;
  dashed?: boolean;
  /** Line width in px (2 by default). */
  width?: number;
}
export interface OverlayLine { style: number; path: { u: number; v: number }[] }
export interface OverlayData {
  /** Shown only while the shape drawn is of this family. */
  family: string;
  dots: OverlayDot[];
  /** Keep the same array while the lines do not change: a new one rebuilds them. */
  lines: OverlayLine[];
  styles: OverlayStyle[];
  /** The key's words for a big dot and a small one. */
  dotNames: [string, string];
}

/** A guide's light inside the figure (SPEC.md section 51.2): a ring on the surface, named beside it. */
export interface OverlayRing { u: number; v: number; name: string }

let current: OverlayData | null = null;
let rings: OverlayRing[] | null = null;
const listeners = new Set<() => void>();

/** Lay these on the shape, or (null) take everything away. */
export function setOverlay(d: OverlayData | null): void {
  if (d === current) return;
  current = d;
  for (const f of listeners) f();
}

/** Ring these places on the shape (any shape), or (null) take the rings away. Independent of
 *  `setOverlay`. A new array places them again; keep the same one while they do not change. */
export function setRings(r: OverlayRing[] | null): void {
  if (r === rings) return;
  rings = r;
  for (const f of listeners) f();
}

/** What the figure needs to give the overlay (closures over its own private parts). */
export interface OverlayHost {
  scene: THREE.Scene;
  camera: THREE.Camera;
  layer: HTMLElement;
  /** The drawn surface at (u, v), lifted along its normal. */
  at(u: number, v: number, lift: number, out: THREE.Vector3): THREE.Vector3;
  /** Is the surface between the eye and this point? */
  hidden(p: THREE.Vector3): boolean;
  /** Something changed: draw again (and place the labels again). */
  wake(): void;
}

const LIFT = 0.014;
const css = (el: HTMLElement, s: string) => { el.style.cssText = s; };

export class Overlay {
  private host: OverlayHost;
  private group = new THREE.Group();
  private mats: LineMaterial[] = [];
  private builtLines: OverlayLine[] | null = null;
  private builtStyles: OverlayStyle[] | null = null;
  private builtFor: unknown = null;
  private builtVersion = -1;
  private dotEls: HTMLDivElement[] = [];
  private dotPos: THREE.Vector3[] = [];
  private dotSizes: number[] = [];
  private key: HTMLDivElement | null = null;
  private keyFor: OverlayData | null = null;
  private shownData: OverlayData | null = null;
  private tmp = new THREE.Vector3();
  private onChange = () => this.host.wake();

  constructor(host: OverlayHost) {
    this.host = host;
    listeners.add(this.onChange);
  }

  /**
   * Called by the figure on each frame it draws, before drawing. `sm` is the shape mesh (its identity
   * says the shape or its grid changed), `version` counts moves of the drawn surface, `w` × `h` is
   * the axes in px, `relabel` says the figure is placing its labels on this frame.
   */
  draw(sm: { shape: { family: string } } | null, version: number, w: number, h: number, relabel: boolean, quad: boolean): void {
    this.drawRings(sm, version, w, h, relabel, quad);
    const d = current && sm && !quad && sm.shape.family === current.family ? current : null;
    if (!d) {
      if (this.shownData) this.clear();
      return;
    }
    const linesStale = d.lines !== this.builtLines || d.styles !== this.builtStyles || sm !== this.builtFor || version !== this.builtVersion;
    if (linesStale) this.buildLines(d, sm, version);
    for (const m of this.mats) if (m.resolution.x !== w || m.resolution.y !== h) m.resolution.set(w, h);
    const newDots = d !== this.shownData;
    if (newDots) this.buildDots(d);
    if (!this.keyFor || d.styles !== this.keyFor.styles || d.dotNames !== this.keyFor.dotNames) this.buildKey(d);
    this.shownData = d;
    if (relabel || newDots || linesStale) this.placeDots(d, w, h);
  }

  dispose(): void {
    listeners.delete(this.onChange);
    this.clear();
    this.clearRings();
  }

  /* ---- the guides' rings: a circle in the light's colour round the place, its name beside it ---- */
  private ringEls: HTMLDivElement[] = [];
  private ringPos: THREE.Vector3[] = [];
  private ringsShown: OverlayRing[] | null = null;
  private ringVersion = -1;

  private drawRings(sm: unknown, version: number, w: number, h: number, relabel: boolean, quad: boolean): void {
    const r = rings && sm && !quad ? rings : null;
    const fresh = r !== this.ringsShown;
    if (fresh) {
      this.clearRings();
      if (r) this.buildRings(r);
      this.ringsShown = r;
    }
    if (!r) return;
    if (fresh || relabel || version !== this.ringVersion) this.placeRings(r, w, h);
    // the names' sides are chosen after the figure has placed its own labels in this frame
    if ((fresh || relabel) && !this.sidePending) {
      this.sidePending = requestAnimationFrame(() => { this.sidePending = 0; this.sideRings(); });
    }
    this.ringVersion = version;
  }
  private sidePending = 0;

  /** When the rings are given and whenever the figure places its labels again: each name goes on the
   *  side of its ring where it covers none of the figure's labels, no other ring and no other ring's
   *  name, and stays inside the axes; with no such side, the one that covers least. (The rings are
   *  under the labels, so a label is never hidden by a ring.) */
  private sideRings(): void {
    if (!this.ringEls.length) return;
    const lit = (b: DOMRect) => b.width > 0;
    const others = [...this.host.layer.children].filter((e) => !e.classList.contains('ovl-ring') && (e as HTMLElement).style.visibility !== 'hidden')
      .map((e) => e.getBoundingClientRect()).filter(lit);
    // every ring's circle, and each name once its side is chosen
    for (const el of this.ringEls) if (el.style.visibility !== 'hidden') others.push((el.firstElementChild as HTMLElement).getBoundingClientRect());
    const box = this.host.layer.getBoundingClientRect();
    const cover = (a: DOMRect) => {
      let k = a.left < box.left + 2 || a.right > box.right - 2 || a.top < box.top + 2 || a.bottom > box.bottom - 2 ? 1e6 : 0;
      for (const b of others) k += Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return k;
    };
    for (const el of this.ringEls) {
      if (el.style.visibility === 'hidden') continue;
      const t = el.lastElementChild as HTMLElement;
      const c = el.firstElementChild as HTMLElement;
      const w = t.offsetWidth, h = t.offsetHeight, r = c.offsetWidth / 2 + 6;
      // beside, then at the corners, then a little farther out (top-left corner of the name, from the
      // place's own point)
      const spots: [number, number][] = [
        [r, -h / 2], [-r - w, -h / 2], [-w / 2, r], [-w / 2, -r - h],
        [r - 4, -r - h + 4], [r - 4, r - 4], [-r - w + 4, r - 4], [-r - w + 4, -r - h + 4],
        [r + 28, -h / 2], [-r - w - 28, -h / 2], [-w / 2, r + 22], [-w / 2, -r - h - 22],
      ];
      let best = spots[0]!, least = Infinity;
      for (const sp of spots) {
        t.style.transform = `translate(${sp[0]}px, ${sp[1]}px)`;
        const k = cover(t.getBoundingClientRect());
        if (k < least) { least = k; best = sp; }
        if (k === 0) break;
      }
      t.style.transform = `translate(${best[0]}px, ${best[1]}px)`;
      others.push(t.getBoundingClientRect());
    }
  }

  private clearRings(): void {
    if (this.sidePending) { cancelAnimationFrame(this.sidePending); this.sidePending = 0; }
    for (const el of this.ringEls) el.remove();
    this.ringEls = [];
    this.ringPos = [];
    this.ringsShown = null;
  }

  private buildRings(r: OverlayRing[]): void {
    r.forEach((p, i) => {
      const el = document.createElement('div');
      el.className = 'ovl-ring';
      el.dataset.ring = String(i);
      el.setAttribute('aria-hidden', 'true');
      const c = document.createElement('span');
      c.className = 'ovl-ring-c';
      const t = document.createElement('span');
      t.className = 'ovl-ring-t';
      t.textContent = p.name;
      t.style.transform = 'translate(22px, -11px)'; // beside it, until its side is chosen (sideRings)
      el.append(c, t);
      el.style.visibility = 'hidden';
      // first in the layer, so the figure's own labels are drawn over a ring, never under it
      this.host.layer.prepend(el);
      this.ringEls.push(el);
      this.ringPos.push(new THREE.Vector3());
    });
  }

  private placeRings(r: OverlayRing[], w: number, h: number): void {
    const cam = this.host.camera;
    r.forEach((p, i) => {
      const el = this.ringEls[i]!, at = this.ringPos[i]!;
      this.host.at(p.u, p.v, LIFT, at);
      const q = this.tmp.copy(at).project(cam);
      const x = ((q.x + 1) / 2) * w, y = ((1 - q.y) / 2) * h;
      const inside = x > 0 && x < w && y > 0 && y < h;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.visibility = inside ? 'visible' : 'hidden';
      el.style.opacity = this.host.hidden(at) ? '0.45' : '1';
    });
  }

  private clear(): void {
    this.clearLines();
    for (const el of this.dotEls) el.remove();
    this.dotEls = [];
    this.dotPos = [];
    this.key?.remove();
    this.key = null;
    this.keyFor = null;
    this.shownData = null;
  }

  private clearLines(): void {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      (c as LineSegments2).geometry.dispose();
    }
    for (const m of this.mats) m.dispose();
    this.mats = [];
    this.group.removeFromParent();
    this.builtLines = null;
    this.builtStyles = null;
    this.builtFor = null;
    this.builtVersion = -1;
  }

  private buildLines(d: OverlayData, sm: unknown, version: number): void {
    this.clearLines();
    const byStyle: number[][] = d.styles.map(() => []);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const l of d.lines) {
      const out = byStyle[l.style];
      if (!out || l.path.length < 2) continue;
      this.host.at(l.path[0]!.u, l.path[0]!.v, LIFT, a);
      for (let i = 1; i < l.path.length; i++) {
        this.host.at(l.path[i]!.u, l.path[i]!.v, LIFT, b);
        out.push(a.x, a.y, a.z, b.x, b.y, b.z);
        a.copy(b);
      }
    }
    d.styles.forEach((s, q) => {
      const segs = byStyle[q]!;
      if (!segs.length) return;
      const g = new LineSegmentsGeometry();
      g.setPositions(segs);
      const mat = new LineMaterial({ color: new THREE.Color(s.colour), linewidth: s.width ?? 2, dashed: !!s.dashed, dashSize: 0.05, gapSize: 0.035 });
      const line = new LineSegments2(g, mat);
      if (s.dashed) line.computeLineDistances();
      line.renderOrder = 2;
      this.mats.push(mat);
      this.group.add(line);
    });
    this.host.scene.add(this.group);
    this.builtLines = d.lines;
    this.builtStyles = d.styles;
    this.builtFor = sm;
    this.builtVersion = version;
  }

  private buildDots(d: OverlayData): void {
    while (this.dotEls.length > d.dots.length) this.dotEls.pop()!.remove();
    while (this.dotEls.length < d.dots.length) {
      const el = document.createElement('div');
      el.className = 'lbl ovl-dot';
      el.setAttribute('aria-hidden', 'true');
      this.host.layer.appendChild(el);
      this.dotEls.push(el);
      this.dotPos.push(new THREE.Vector3());
    }
    this.dotSizes = d.dots.map((p) => (p.big ? 24 : 18));
    d.dots.forEach((p, i) => {
      const el = this.dotEls[i]!;
      const s = this.dotSizes[i]!;
      el.textContent = p.name;
      css(el, `position:absolute;left:0;top:0;width:${s}px;height:${s}px;border-radius:50%;display:grid;place-items:center;`
        + `font:${p.big ? 700 : 500} ${p.big ? 11.5 : 10.5}px/1 var(--font-ui);letter-spacing:-.02em;pointer-events:none;`
        + (p.big ? 'background:var(--st-ink);color:#fff;border:1.5px solid #fff;' : 'background:#fff;color:var(--st-ink);border:1px solid var(--st-dim);')
        + 'visibility:hidden;will-change:transform;');
    });
  }

  private placeDots(d: OverlayData, w: number, h: number): void {
    const cam = this.host.camera;
    // the key sits in the bottom left corner, above the figure's own key there when it has one
    const foot = this.host.layer.parentElement?.querySelector<HTMLElement>('.fig-foot');
    if (this.key) this.key.style.bottom = `${foot ? foot.offsetHeight + 16 : 8}px`;
    d.dots.forEach((p, i) => {
      const el = this.dotEls[i]!, at = this.dotPos[i]!, s = this.dotSizes[i]!;
      this.host.at(p.u, p.v, LIFT, at);
      const q = this.tmp.copy(at).project(cam);
      const x = ((q.x + 1) / 2) * w, y = ((1 - q.y) / 2) * h;
      const inside = x > s / 2 && x < w - s / 2 && y > s / 2 && y < h - s / 2;
      el.style.transform = `translate(${(x - s / 2).toFixed(1)}px, ${(y - s / 2).toFixed(1)}px)`;
      el.style.visibility = inside ? 'visible' : 'hidden';
      el.style.opacity = this.host.hidden(at) ? '0.35' : '1';
    });
  }

  private buildKey(d: OverlayData): void {
    this.key?.remove();
    const k = document.createElement('div');
    k.className = 'ovl-key';
    k.setAttribute('aria-label', 'Key to the named dots and lines');
    css(k, 'position:absolute;left:8px;bottom:8px;display:grid;grid-template-columns:auto auto;gap:2px 6px;align-items:center;'
      + 'padding:4px 7px;background:#fff;border:1px solid var(--st-axis);border-radius:var(--radius);'
      + 'font:400 11px/1.25 var(--font-ui);color:var(--st-ink);pointer-events:none;white-space:nowrap');
    const row = (sample: string, name: string) => {
      const s = document.createElement('span');
      s.innerHTML = sample;
      s.style.cssText = 'display:inline-grid;place-items:center;width:30px;height:14px';
      const t = document.createElement('span');
      t.textContent = name;
      k.append(s, t);
    };
    for (const st of d.styles) {
      row(`<svg width="30" height="8" viewBox="0 0 30 8"><line x1="1" y1="4" x2="29" y2="4" stroke="${st.colour}" stroke-width="${st.width ?? 2}"${st.dashed ? ' stroke-dasharray="5 3"' : ''}/></svg>`, st.name);
    }
    row('<span style="width:12px;height:12px;border-radius:50%;background:var(--st-ink);border:1px solid var(--st-ink)"></span>', d.dotNames[0]);
    row('<span style="width:9px;height:9px;border-radius:50%;background:#fff;border:1px solid var(--st-dim)"></span>', d.dotNames[1]);
    this.host.layer.appendChild(k);
    this.key = k;
    this.keyFor = d;
  }
}
