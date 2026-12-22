/* Figure 1: the 3D shape, drawn the way a technical tool draws a mesh surface (LOOK.md section 4).
   Orthographic camera, white axes with a faint three-sided box behind the shape, coloured faces with
   thin dark lines along the two coordinates, slight shading. Written straight against three.js.

   Positions, normals and colours are rebuilt when the state changes (and on each frame of an ease-in),
   never just because the camera moved. Labels are HTML elements placed over the canvas by projecting
   their 3D anchors each rendered frame, so they stay sharp. */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { SHAPES, fmtCoord, wrapPosition, pitsOf, overFloor, roundFlips, contourSegments, contourLevels, contourStep, isFlatField, directionSegments, directionStep, directionKind, divergingRGB, sequentialRGB, SPREAD_WORDS, type ShapeId, type ShapeInfo, type Term, type Spread, type DotSpread } from '../core';
import { marksRGB, countPos, isStartEnd, type MarkSet } from '../core/marks';
import { DOT_WORD } from '../inspect/dots';
import { startEndLabels } from './lookup';
import type { Paint, Relief, ReliefSize } from '../store';
import { makeDepthPicture, rasterise, isHidden, gridAt, rayTriangle, type DepthPicture } from './depthgrid';
import { GRID, meshSize, lighterMesh, sumPatterns, makeScratch, contourCrossings, bandNormals, sumRings, ringFieldFor, makeRingScratch, type SumScratch, type RingScratch, type RingField } from './grid';
import { makeProfile, fillProfile, profileAt, type Profile } from '../core/profile';
import { numbersTexture, pairTarget, PairPass, PUSH_GLSL } from './card';
import { paintInto, wheelBytes, WHEEL_STEPS, PAIR_PAINT_GLSL } from './paint';
import { lastOnWay } from './edge';
import { Overlay } from './overlay';

export interface EngineState {
  shapeId: ShapeId;
  terms: Term[];
  paint: Paint;
  relief: Relief;
  reliefSize: ReliefSize;
  labels: boolean;
  /** Which wrapping coordinates fail to join up (from the store's terms, not the eased ones). */
  fails: { u: boolean; v: boolean };
  /** "Four at once": a 2 × 2 grid of the shape painted by direction, x, y and length. */
  quad: boolean;
  /** Level lines of this quantity on the shape (and on the floor for the flat shapes), or null;
   *  'direction': lines of equal direction (SPEC 53). */
  contours: 'x' | 'y' | 'length' | 'direction' | null;
  /** With paint "multiplicity": the places where patterns store (1, 0), from the store's list (not
   *  the eased one), the same object while the set of patterns is the same. Null otherwise. */
  marks: MarkSet | null;
  /** On a spread round the pin (SPEC 58, 60): the pin, the spread's centre, drawn as a ringed cross;
   *  null on Stripes. The white dot only reads the pattern. */
  centre: UVPos | null;
  /** The spread in use (SPEC 58, 60); its centre is `centre`. */
  spread: Spread;
}

const spreadOf = (s: Pick<EngineState, 'centre' | 'spread'>): Spread => (s.centre ? s.spread : 'stripes');
const sameCentre = (a: UVPos | null, b: UVPos | null) => a === b || (!!a && !!b && a.u === b.u && a.v === b.v);

/** The paints worked out from the stored pair (each a picture on the surface). */
export type PairPaint = Exclude<Paint, 'multiplicity'>;
/** The order of the four small axes in "Four at once" ("Four at once" keeps these four paints). */
export const QUAD_PAINTS: PairPaint[] = ['direction', 'x', 'y', 'length'];
/** Index of the plain pale surface the multiplicity lines are laid on (after the four paints). */
const PALE = 4;
/** Very many lines (more than the mesh has columns round the donut): lines run together on screen. */
export const MANY_LINES = 240;
/** Pieces of the small ring drawn round each half-number point on the Möbius strip's edges. */
const RING_SEGS = 16;
/** The start / end line (and ring) of the multiplicity paint: plain grey, not the count's colour
 *  (every pattern stores (1, 0) there, whatever the list; SPEC 27.1). */
export const START_END_CSS = '#8f8f8f';
/** Where along the start / end line its label may sit, as fractions across, tried in turn. */
const START_END_AT = [0.5, 0.3, 0.7, 0.15, 0.85];

export interface UVPos { u: number; v: number }
export type TipRow3 = [string, string] | [string, string, 'a' | 'b'];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const same2 = (a: UVPos, b: UVPos) => a.u === b.u && a.v === b.v;
/** The data tip's rows as HTML: a row read off a scale starts with a short dash in its line's colour. */
function tipHTML(rows: TipRow3[]): string {
  return `<dl>${rows.map((r) => `<dt>${r[2] ? `<i class="tip-sw tip-sw-${r[2]}" aria-hidden="true"></i>` : ''}${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>`;
}

/** What is drawn on the surface for the picked position and the protractors. */
export interface Marks {
  probe: UVPos;
  /** Rows of the picked position's data tip: [name, value], or [name, value, 'a' | 'b'] for a row read
   *  off a scale along a dashed line (it carries that line's colour mark: 'a' blue, 'b' orange). */
  tip: TipRow3[];
  /** The same rows for any position: the engine fills the tip itself while the white dot is dragged, so
   *  the tip is right in the frame that moved the dot (SPEC 52). */
  tipFor?: (u: number, v: number, terms: Term[]) => TipRow3[];
  /** The hollow second dot ("Between two positions"), or null. */
  probe2: UVPos | null;
  /** The path walked by the protractor, or null. */
  path: UVPos[] | null;
  /** The exact place on that path at t (0 … 1), not brought back into range (core MeasurePath.routeAt). */
  routeAt?: ((t: number) => UVPos) | null;
  /** Direction turned so far at each point of `path`; a marker walks along it. */
  walk: number[] | null;
  /** Where the marker is held (0 … 1), or null to let it walk by itself. */
  holdT: number | null;
  /** False when the path goes through a pit or across a seam that does not join: no turn is shown. */
  turnValid: boolean;
  /** Walk back and forth (a path between two positions) instead of round and round (a loop). */
  pingPong: boolean;
  /** Rows of the data tip for any position, used for the moving marker. */
  tipAt: ((u: number, v: number, drawn: Term[]) => [string, string][]) | null;
  /** Show the scales, the two read-off lines and the data tip. */
  labels: boolean;
}

/** Largest values on the surface, for the colour bar. */
export interface PaintRange { maxAbsX: number; maxAbsY: number; maxLen: number }

/** The opening view for every shape: 37.5° round to the left of straight on, 30° up. */
/** A press on the background this near a dot (px) takes the dot (SPEC 54.1 b). */
const NEAR_DOT = 28;
const VIEW_AZ = -37.5;
const VIEW_EL = 30;
/** Where the second scale is laid on the shape (an angle round the axis that faces the opening view). */
const SIDE = 322;

const D2R = Math.PI / 180;
// the relief rule (the limit, the step, the value and the push) is in relief.ts: one place for the
// engine and for the maths box that writes it out (SPEC.md sections 32 and 33.2)
import { RELIEF_LIMIT, RELIEF_STEP, RELIEF_HOLD, TANH_TABLE, TANH_TOP, TANH_STEPS, reliefValue, reliefPush, reliefPushFast, reliefHeld, RELIEF_AXIS_HOLD } from './relief';
import { standWall, wallMeshSegs, wallValues } from './wall';
/** SPEC 55.1: relief Direction's wall stood upright on the 0° line (false: the first cut's steep cells). */
const WALL_UPRIGHT = true;
export { RELIEF_LIMIT };
/** One walk round a loop takes this long. */
const WALK_MS = 6000;
/** With reduced motion asked for, the walk jumps a twelfth of a trip this often (ms). */
const WALK_STEP_MS = 650;
/** Size of the depth picture (cells across and down one set of axes). */
const PIC_W = 240, PIC_H = 160;
/** The depth picture uses every PIC_STEP-th line of today's grid (GRID); on a denser mesh the step
 *  grows with it, so the depth picture keeps its spacing on the shape. */
const PIC_STEP = 3;
/** Most contour lines allowed across one row or column of the surface; past it the spacing doubles
 *  (direction: 30° → 90° → 180°). 40, not the 96 of the 1 px lines: a fat line with its casing is about
 *  5 px wide, and neighbours must keep a gap (SPEC 53). A rule on the field, so turning never rebuilds. */
export const CONTOUR_LINES = 40;
/** The contour lines' look (SPEC 53.6): a dark line on a pale casing, in px, so they read on every
 *  paint and are plainly not the thin grey mesh lines. */
const CONTOUR_W = { thin: 2, heavy: 3.5, casing: 1.5 };
/** Relief Direction (SPEC 55): the 0° line is where the surface drops a storey, inside one row of
 *  mesh cells (the wall); drawn there its points would lie anywhere between the wall's foot and top.
 *  'a': not drawn on the surface (the wall is the line), its name at the top of the wall;
 *  'b': drawn along the top of the wall (each point at the push of value 1). */
const ZERO_ON_WALL: 'a' | 'b' = 'b';
const CONTOUR_INK = '#1a1a1a';
const CONTOUR_CASING = '#ffffff';
/** Width kept free at the right of the axes for the colour bar (px). */
export const COLOURBAR_W = 92;


function fmtTurn(d: number): string {
  const r = Math.round(d);
  return (r < 0 ? '−' : '') + Math.abs(r) + '°';
}

/* ---------- colours ---------- */

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) LIN[i] = srgbToLinear(i / 255);

function token(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** A round sprite texture: filled or hollow, with a black edge. */
function dotTexture(fill: string | null, edge: string): THREE.CanvasTexture {
  const S = 96;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 8, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  g.lineWidth = fill ? 9 : 12;
  g.strokeStyle = edge;
  g.stroke();
  if (!fill) {
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 18, 0, Math.PI * 2);
    g.lineWidth = 8;
    g.strokeStyle = '#ffffff';
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The pin's sprite texture: a ring with a cross in it (⊕), drawn in `ink` with an `edge` on both sides
 *  of every stroke. Its ring is wider than the white dot, so it shows round the dot when they meet. */
function pinTexture(ink: string, edge: string): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const R = S / 2 - 15, arm = R;
  const strokes = () => {
    g.beginPath();
    g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
    g.moveTo(S / 2 - arm, S / 2); g.lineTo(S / 2 + arm, S / 2);
    g.moveTo(S / 2, S / 2 - arm); g.lineTo(S / 2, S / 2 + arm);
  };
  g.lineCap = 'round';
  strokes(); g.lineWidth = 28; g.strokeStyle = edge; g.stroke();
  strokes(); g.lineWidth = 15; g.strokeStyle = ink; g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- the scales laid on each shape ---------- */

type V3 = [number, number, number];
interface Scale {
  coord: 'u' | 'v';
  /** Point on the scale for a coordinate value. */
  at(w: number): V3;
  /** Unit direction its ticks and numbers stand off in. */
  out(w: number): V3;
  ticks: number[];
  numbers: number[];
  name: string;
  nameAt: number;
  /** The other coordinate's value where the scale lies along the surface (the donut's ring round the
   *  hole lies by the outer edge, round the tube 0°): the read-off line runs on the surface to there.
   *  A function of the value read where that place changes along the scale (the Möbius strip's outer
   *  edge is across 1 for the first half of the way round, across 0 for the second). */
  meet: number | ((w: number) => number);
}

const range = (a: number, b: number, step: number) => {
  const out: number[] = [];
  // (nothing for ends or a step that are not finite; never more than 100 values)
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(step > 0)) return out;
  for (let k = 0; k <= 100 && a + k * step <= b + 1e-9; k++) out.push(Math.round((a + k * step) * 1000) / 1000);
  return out;
};

function scalesFor(shape: ShapeInfo, o: number): Scale[] {
  const c = (d: number) => Math.cos(d * D2R), s = (d: number) => Math.sin(d * D2R);
  const rad = (a: number): V3 => [c(a), s(a), 0];
  const angles = range(0, 330, 30), quarter = [0, 90, 180, 270];
  switch (shape.family) {
    case 'donut': {
      // this shape's own tube: its radius (the height at B = 90°) and how far its middle is from the
      // axis (0.42 and 1 on the donut; 0.71 and 0.71 on the horn torus)
      const tr = shape.point(0, 90)[2], mid = shape.point(0, 0)[0] - tr;
      return [
        { coord: 'u', at: (a) => [(mid + tr + o) * c(a), (mid + tr + o) * s(a), 0], out: rad, ticks: angles, numbers: quarter, name: shape.u.plain, nameAt: 238, meet: 0 },
        {
          coord: 'v',
          at: (b) => { const r = tr + o; return [c(SIDE) * (mid + r * c(b)), s(SIDE) * (mid + r * c(b)), r * s(b)]; },
          out: (b) => [c(SIDE) * c(b), s(SIDE) * c(b), s(b)],
          ticks: angles, numbers: quarter, name: shape.v.plain, nameAt: 45, meet: SIDE,
        },
      ];
    }
    case 'tube':
      return [
        { coord: 'u', at: (a) => [(0.55 + o) * c(a), (0.55 + o) * s(a), 1.2], out: rad, ticks: angles, numbers: quarter, name: shape.u.plain, nameAt: 238, meet: 1 },
        {
          coord: 'v', at: (h) => [(0.55 + o) * c(SIDE), (0.55 + o) * s(SIDE), 2.4 * (h - 0.5)], out: () => rad(SIDE),
          ticks: range(0, 1, 1 / 12), numbers: [0, 0.5, 1], name: shape.v.plain, nameAt: 0.62, meet: SIDE,
        },
      ];
    case 'sheet':
      return [
        { coord: 'u', at: (x) => [2.2 * (x - 0.5), -1.1 - o, 0], out: () => [0, -1, 0], ticks: range(0, 1, 1 / 12), numbers: [0, 0.5, 1], name: shape.u.plain, nameAt: 0.75, meet: 0 },
        { coord: 'v', at: (y) => [-1.1 - o, 2.2 * (y - 0.5), 0], out: () => [-1, 0, 0], ticks: range(0, 1, 1 / 12), numbers: [0, 0.5, 1], name: shape.v.plain, nameAt: 0.75, meet: 0 },
      ];
    case 'disc': {
      // the scales follow this shape's own bend: its height at (a, r)
      const zr = (a: number, r: number) => shape.point(a, r)[2];
      return [
        { coord: 'u', at: (a) => [(1.2 + o) * c(a), (1.2 + o) * s(a), zr(a, 1)], out: rad, ticks: angles, numbers: quarter, name: shape.u.plain, nameAt: 238, meet: 1 },
        {
          coord: 'v', at: (r) => [1.2 * r * c(SIDE), 1.2 * r * s(SIDE), zr(SIDE, r) + 0.04 + o * 0.6], out: () => [0, 0, 1],
          ticks: range(0, 1, 1 / 12), numbers: [0, 0.5, 1], name: shape.v.plain, nameAt: 0.7, meet: SIDE,
        },
      ];
    }
    case 'sphere':
      return [
        { coord: 'u', at: (a) => [(1 + o) * c(a), (1 + o) * s(a), 0], out: rad, ticks: angles, numbers: quarter, name: shape.u.plain, nameAt: 238, meet: 90 },
        {
          coord: 'v', at: (t) => [(1 + o) * s(t) * c(SIDE), (1 + o) * s(t) * s(SIDE), (1 + o) * c(t)],
          out: (t) => [s(t) * c(SIDE), s(t) * s(SIDE), c(t)],
          ticks: range(0, 180, 15), numbers: [0, 90, 180], name: shape.v.plain, nameAt: 128, meet: SIDE,
        },
      ];
    case 'strip': {
      // round the strip: a flat ring just outside its widest place (1.45 from the centre); the
      // read-off line runs on the surface to the outer edge, which is across 1 for the first half of
      // the way round and across 0 for the second (the half twist swaps them at 180°)
      // across it: laid along the line across the strip at SIDE, standing off along the strip's
      // normal there (on the middle line the normal is (cos A·sin(A/2), sin A·sin(A/2), −cos(A/2)))
      const h = SIDE / 2;
      const n: V3 = [c(SIDE) * s(h), s(SIDE) * s(h), -c(h)];
      const up: V3 = n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
      const lift = 0.04 + o * 0.6;
      return [
        { coord: 'u', at: (a) => [(1.5 + o) * c(a), (1.5 + o) * s(a), 0], out: rad, ticks: angles, numbers: quarter, name: shape.u.plain, nameAt: 238, meet: (a) => (a < 180 ? 1 : 0) },
        {
          coord: 'v', at: (w) => { const p = shape.point(SIDE, w); return [p[0] + up[0] * lift, p[1] + up[1] * lift, p[2] + up[2] * lift]; }, out: () => up,
          ticks: range(0, 1, 1 / 12), numbers: [0, 0.5, 1], name: shape.v.plain, nameAt: 0.7, meet: SIDE,
        },
      ];
    }
  }
}

/** Text of a scale number: "90°", or "0.5" for a distance. */
const scaleText = (w: number, unit: '°' | '') => (unit === '°' ? `${Math.round(w)}°` : String(Math.round(w * 100) / 100));

/* ---------- labels ---------- */

type Align = 'center' | 'left' | 'right' | 'above' | 'below' | 'tip';
interface Label {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  align: Align;
  shown: boolean;
  /** Tested against the surface (hidden behind it). */
  test: boolean;
  /** Gives way when it would sit on a label placed before it. */
  yields: boolean;
  /** Hidden with Labels off. */
  optional: boolean;
  /** Behind the surface it is shown faint instead of hidden (like the white dot itself). */
  fade?: boolean;
  /** On the Möbius strip drawn as a band (SPEC 32): the same place on the second face, and the first
   *  face's outward normal there. The label sits on whichever face is turned toward the viewer. */
  alt?: THREE.Vector3;
  nrm?: THREE.Vector3;
}

/* ---------- the engine ---------- */

interface ShapeMesh {
  id: ShapeId;
  shape: ShapeInfo;
  NU: number; NV: number;
  count: number;
  us: Float64Array; vs: Float64Array;
  base: Float32Array;
  baseN: Float32Array;
  geom: THREE.BufferGeometry;
  pos: Float32Array; nrm: Float32Array;
  /** The finest meshes are lit from the surface as drawn (flat shading: each little face's own slope,
   *  worked out on the graphics card), so with relief on the normals are not worked out and sent again
   *  for every corner on every step, only along the mesh lines, which sit just off the surface. */
  flat: boolean;
  /** The paint is a picture with one texel per grid corner, one per paint (QUAD_PAINTS order), each
   *  on its own mesh sharing the one geometry. Drawn with mipmaps and anisotropic filtering, so where
   *  stripes are finer than the screen (the far edge seen side-on, a small window) the graphics card
   *  averages them toward their mean colour instead of sparkling or showing a slower, false pattern. */
  texData: Uint8Array[]; texs: THREE.DataTexture[]; mats: THREE.MeshLambertMaterial[]; meshes: THREE.Mesh[];
  /** The paint worked out on the card (paint.ts PAIR_PAINT_GLSL): the pair's two pictures of numbers
   *  (they read sx and sy themselves) and each paint's scale; null where the card cannot (then the
   *  paint pictures above are filled with colours here, as before). */
  pair: {
    x: THREE.DataTexture; y: THREE.DataTexture; to: THREE.WebGLRenderTarget; scale: THREE.Vector3;
    /** What the shaders push the corners by (card.ts PUSH_GLSL): 0 while the page places them itself. */
    push: THREE.Vector3; near: THREE.Vector2;
  } | null;
  /** The surface worked out on the card (SPEC 77): `pos` holds the true shape, the card pushes it, and
   *  the few corners the page needs are worked out one by one into `at` (engine `corner`). */
  card: CardMesh | null;
  sx: Float32Array; sy: Float32Array;
  scratch: SumScratch;
  /** The same on Rings (grid.ts sumRings): d at each corner and the profile's table. */
  ring: RingScratch;
  /** Every how many grid lines the depth picture takes (PIC_STEP on today's grid). */
  picU: number; picV: number;
  /** Grid columns and rows that carry a mesh line. */
  lineCols: number[]; lineRows: number[];
  /** Half sizes of the box behind the shape. */
  box: V3;
  /** The Möbius strip with relief (SPEC 32): drawn as a band, the true strip pushed out both ways.
   *  `pos` and `nrm` then hold the first face (count corners: base + normal × push), the second face
   *  (count corners: base − normal × push) and the rim along the edges (four corners per column:
   *  first face and second face at row 0, then at row NV). Both faces use the same picture: a corner
   *  of either face is the same position, so it has the same value and the same texel. */
  band: boolean;
  /** The second face's corners and outward normals (views into pos and nrm), and −baseN: the true
   *  shape's normal turned to the second face. Empty when not a band. */
  posB: Float32Array; nrmB: Float32Array; negN: Float32Array;
  /** The push at each corner (≥ 0) when a band. */
  push: Float32Array;
}

interface CardMesh {
  /** The card is doing it now (else `pos` is the surface, as everywhere). */
  on: boolean;
  g: THREE.DataTexture; gFor: RingField | null;
  curve: Profile;
  at: Float32Array; stamp: Uint32Array; now: number;
  /** The mesh lines, pushed by the same shader. */
  lines: THREE.LineSegments;
}

/** Is the Möbius strip drawn as a band (SPEC 32)? With relief on and a size above 0. */
const isBand = (s: Pick<EngineState, 'shapeId' | 'relief' | 'reliefSize'>) => roundFlips(SHAPES[s.shapeId]) && s.relief !== 'none' && s.reliefSize > 0;

export class ShapeEngine {
  readonly ok: boolean;
  onRange: ((r: PaintRange) => void) | null = null;
  /** Called while a dot is dragged over the surface. */
  onDragDot: ((which: 'probe' | 'probe2', at: { u: number; v: number }) => void) | null = null;
  /** Called every frame while the marker walks, with how far along it is (0 … 1). */
  onWalk: ((t: number) => void) | null = null;
  /** Called with the place under a double-click on the surface: the pin goes there. */
  onPin: ((at: { u: number; v: number }) => void) | null = null;

  private host: HTMLElement;
  private layer: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
  private controls!: OrbitControls;
  private sm: ShapeMesh | null = null;
  /** Called with one plain line when some number cannot be drawn truthfully in this mode, else null. */
  onNote: ((text: string | null) => void) | null = null;
  private note: string | null = null;
  /** The contour spacing was widened from `base` to `step` so the lines do not crowd, or null. */
  private contourWide: { step: number; base: number } | null = null;  private maxAniso = 1;
  private state: EngineState | null = null;
  private markState: Marks | null = null;
  private dirty = true;
  private raf = 0;
  private ro: ResizeObserver | null = null;
  private w = 1; private h = 1; private halfH = 1.5;
  /** Which paint's mesh the single figure shows (index in QUAD_PAINTS). */
  private single = 0;
  private lastAmt = 0;
  private clearColour = new THREE.Color('#ffffff');
  /** Size of one set of axes: the whole canvas, or a quarter in "Four at once". */
  private get vw(): number { return this.state?.quad ? Math.floor(this.w / 2) : this.w; }
  private get vh(): number { return this.state?.quad ? Math.floor(this.h / 2) : this.h; }
  /** The axes' rectangles in canvas px (top-left origin). */
  private rects(): { x: number; y: number }[] {
    if (!this.state?.quad) return [{ x: 0, y: 0 }];
    const w = this.vw, h = this.vh;
    return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: h }, { x: w, y: h }];
  }
  private reduced: boolean;
  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; z0: number; t0: number } | null = null;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private tmp3 = new THREE.Vector3();
  private tmpN = new THREE.Vector3();
  private sizes = new WeakMap<HTMLElement, { t: string; w: number; h: number }>();
  /** A box the white dot's tip keeps clear of (the key printed over the figure), canvas px, or null. */
  private keepClear: { x0: number; y0: number; x1: number; y1: number } | null = null;
  setKeepClear(r: { x0: number; y0: number; x1: number; y1: number } | null) {
    const k = this.keepClear;
    if (k === r || (k && r && k.x0 === r.x0 && k.y0 === r.y0 && k.x1 === r.x1 && k.y1 === r.y1)) return;
    this.keepClear = r;
    this.labelsDirty = true;
    this.invalidate();
  }
  /** Each label's size from its last layout (labelSize). */
  private laidOut = new WeakMap<HTMLElement, { w: number; h: number }>();
  private sizeWatch: ResizeObserver | null = null;
  /** The white dot's two pictures (light page, dark page) and the watch on the page's theme. */
  private dotMaps: { light: THREE.Texture; dark: THREE.Texture } | null = null;
  /** The pin's two pictures, as the white dot's. */
  private pinMaps: { light: THREE.Texture; dark: THREE.Texture } | null = null;
  private themeWatch: MutationObserver | null = null;
  private labelSize(el: HTMLElement): { w: number; h: number } {
    let sz = this.laidOut.get(el);
    if (sz && sz.w > 0) return sz;
    // not laid out yet, or hidden until now: read it this once
    sz = { w: el.offsetWidth, h: el.offsetHeight };
    this.laidOut.set(el, sz);
    if (!this.sizeWatch && typeof ResizeObserver !== 'undefined') {
      this.sizeWatch = new ResizeObserver((es) => {
        let moved = false;
        for (const e of es) {
          const t = e.target as HTMLElement, b = e.borderBoxSize?.[0];
          const next = b ? { w: Math.round(b.inlineSize), h: Math.round(b.blockSize) } : { w: t.offsetWidth, h: t.offsetHeight };
          const was = this.laidOut.get(t);
          if (was && was.w === next.w && was.h === next.h) continue;
          this.laidOut.set(t, next);
          moved = true;
        }
        // a label that changed size is placed again now, before this frame is painted: only the labels
        // (no new picture of the shape; that was one extra drawn frame per change of a tip's width)
        if (moved) {
          if (this.sm && this.state && this.onScreen) this.projectLabels();
          else { this.labelsDirty = true; this.invalidate(); }
        }
      });
    }
    this.sizeWatch?.observe(el);
    return sz;
  }

  // The depth picture (depthgrid.ts): one coarse projection of the surface per camera or surface change,
  // answering every "is it hidden?" and "what is under the pointer?" of that frame.
  private pic: DepthPicture = makeDepthPicture(PIC_W, PIC_H);
  private picMat = new Float64Array(33);
  private picStale = true;
  private geomVersion = 0;
  private coarse: { k: Uint32Array; tris: Uint32Array; sx: Float32Array; sy: Float32Array; sz: Float32Array; vi: Float32Array; vj: Float32Array } | null = null;
  private hitOut = { t: 0, u: 0, v: 0 };
  private rayO = new THREE.Vector3();
  private rayD = new THREE.Vector3();
  // pointer work is done once a frame, however many events arrive
  private hoverAt: { x: number; y: number } | null = null;
  private hoverPending = false;
  /** When the hover pick last ran (frame time). */
  private hoverPickAt = 0;
  private dragAt: { x: number; y: number } | null = null;
  /** Where the pointer last was during a drag, and the surface (geomVersion) the dot was last picked
   *  on: a surface that moved under a still pointer (relief during a run) is picked again (SPEC 54). */
  private dragLast: { x: number; y: number } | null = null;
  private dragGeom = -1;
  private toldAt = 0;
  /** While a run is on: the list for a frame's time (store.ts runFrame), drawn every frame (SPEC 54). */
  private runTerms: ((now: number) => Term[] | null) | null = null;
  private runBeat = { beat: 1, f: 0, sum: 0, n: 0, since: 0, cost: Infinity };
  /* Half detail while the surface keeps changing (a run, a list gliding to a preset): a change to the finest meshes costs more than a frame, so while
     changes keep coming the mesh is drawn with at most LIGHT_CORNERS corners, and at full detail
     again LIGHT_REST ms after the last change. Never a band (the Möbius strip with relief). */
  private light = false;
  private resizeNow = false;
  /** The last change to the surface: when, what it cost, and how many came one after another. */
  private changedAt = -1e9;
  private changeCost = 0;
  private changeRun = 0;
  /** The slowest the step may be told to go (late frames, store.ts giveWay): every n-th frame. */
  private runFloor: (() => number) | null = null;
  private shiftDown = false;
  /** Labels are placed again only when the camera, the size, the shape or the label set changed. */
  private labelsDirty = true;
  /** The canvas is on screen (it does not draw while out of sight). */
  private onScreen = true;
  private io: IntersectionObserver | null = null;
  private fitE = { x: 1, y: 1 };
  private tipCells: HTMLElement[] = [];
  private tipKeys = '';
  /** Called once a frame with what is under the pointer (null over the background or when it left). */
  onHover: ((at: { u: number; v: number } | null, x: number, y: number) => void) | null = null;

  // figure furniture
  private boxGroup = new THREE.Group();
  private boxKey = '';
  private meshLines: THREE.LineSegments | null = null;
  private wire: THREE.LineSegments | null = null;
  private seams = new THREE.Group();
  private scaleGroup = new THREE.Group();
  private marks = new THREE.Group();
  private readLines = new THREE.Group();
  private pathLine: THREE.Line | null = null;
  private dot!: THREE.Sprite;
  private dot2!: THREE.Sprite;
  /** The pin (the centre of a spread), shown only on a spread. */
  private pin!: THREE.Sprite;
  private pinAt = [new THREE.Vector3(), new THREE.Vector3()];
  private facePin = -1;
  private walker!: THREE.Sprite;
  private walkPts: { p: THREE.Vector3; cum: number; u: number; v: number }[] = [];
  /** The measured path at full resolution and the turn at each of its points: the marker is placed
   *  from these (walkPts, a thinned copy, draws the line); and the face its copy starts on. */
  private walkPath: UVPos[] = [];
  private walkCum: number[] | null = null;
  private walkFace = 0;
  // On a band (SPEC 32) the marks are built on both faces and the one turned toward the viewer is shown:
  // the dots' places on each face, the read-off lines and the path starting on each face, and which
  // face is shown now (−1: not picked yet).
  private dotAt = [new THREE.Vector3(), new THREE.Vector3()];
  private dot2At = [new THREE.Vector3(), new THREE.Vector3()];
  private readSets: THREE.Group[] = [];
  private pathLines: THREE.Line[] = [];
  private walkSets: ShapeEngine['walkPts'][] = [];
  private faceDot = -1;
  private faceDot2 = -1;
  private walkT = 0;
  /** When the walk last jumped (reduced motion only). */
  private walkStepAt = 0;
  /** Phase of the walk, 0 … 1 per round trip (for back and forth: there and back). */
  private walkPhase = 0;
  private wasHeld = true;
  /** On the return leg of a back-and-forth walk. */
  private walkBack = false;
  private walkLast = 0;
  private scales: Scale[] = [];
  private drag: { which: 'probe' | 'probe2'; id: number } | null = null;

  // labels
  private shapeLabels: Label[] = [];
  private seamLabels: Label[] = [];
  private pitLabels: { l: Label; u: number; v: number }[] = [];
  private markLabels!: { tip: Label; dot2: Label; walker: Label; pin: Label };

  // materials
  private matAxis!: THREE.LineBasicMaterial;
  private matGrid!: THREE.LineBasicMaterial;
  private matBoxEdge!: THREE.LineBasicMaterial;
  private matMeshLine!: THREE.LineBasicMaterial;
  private matWire!: THREE.LineBasicMaterial;
  private matSeam!: THREE.MeshBasicMaterial;
  private matPath!: THREE.LineBasicMaterial;
  private matReadU!: THREE.LineDashedMaterial;
  private matReadV!: THREE.LineDashedMaterial;
  private matReadUBack!: THREE.LineDashedMaterial;
  private matReadVBack!: THREE.LineDashedMaterial;
  private matFloor!: THREE.LineBasicMaterial;
  /** The contour lines (fat lines; buildContours). */
  private contourGroup = new THREE.Group();
  /** Direction lines asked for, but every pair lies on one line: none drawn (the note says so). */
  private dirOneLine = false;
  private floorLines: THREE.LineSegments | null = null;
  private contourLabels: Label[] = [];
  /** The multiplicity lines: one LineSegments2 per count (larger counts drawn later, heavier). */
  private markGroup = new THREE.Group();
  /** What the lines were last built from: rebuilt when the set or the mesh changes, laid on the
   *  surface again (same buffers) when the surface moved. */
  private markBuilt: {
    set: MarkSet; sm: ShapeMesh; pos: Float32Array[]; places: number[][]; rows: number[]; lifts: number[];
    /** The Möbius strip's half-number points: rings on the edges, one group per count. */
    dots: { at: { t: number; edge: 0 | 1 }[]; pos: Float32Array; lift: number }[];
  } | null = null;
  /** The two read-off labels where the dashed lines meet their scales (SPEC 27.4). */
  private readLabels: Label[] = [];
  /** The start / end line's name (SPEC 27.1): one label, or two on the sheet (start, far end). Each has
   *  a few places along its line to sit (START_END_AT); the first in sight and clear of the labels
   *  placed before it is used. */
  private startLabs: { l: Label; end: boolean; cands: { pos: THREE.Vector3; alt?: THREE.Vector3; nrm?: THREE.Vector3 }[] }[] = [];
  /** Called with the contour spacing in use (null when contours are off). */
  onContours: ((step: number | null) => void) | null = null;

  constructor(host: HTMLElement, layer: HTMLElement) {
    this.host = host;
    this.layer = layer;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let ok = true;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      ok = false;
    }
    this.ok = ok;
    if (!ok) return;

    const r = this.renderer;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.clearColour.set(token('--st-bg', '#ffffff'));
    r.setClearColor(this.clearColour, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    try { this.pairPaint = r.capabilities.isWebGL2 !== false && r.extensions.has('OES_texture_float_linear') && r.extensions.has('EXT_color_buffer_float') && !NO_PAIR_PAINT(); } catch { this.pairPaint = false; }
    r.domElement.dataset.paint = this.pairPaint ? 'card' : 'bytes';
    this.cardField = this.pairPaint && !NO_CARD_FIELD(r);
    host.prepend(r.domElement);
    r.domElement.setAttribute('aria-hidden', 'true');

    const col = (n: string, f: string) => new THREE.Color(token(n, f));
    this.matAxis = new THREE.LineBasicMaterial({ color: col('--st-dim', '#4d4d4d') });
    this.matGrid = new THREE.LineBasicMaterial({ color: col('--st-grid', '#e2e2e2') });
    this.matBoxEdge = new THREE.LineBasicMaterial({ color: new THREE.Color('#b4b4b4') });
    this.matMeshLine = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 });
    this.matWire = new THREE.LineBasicMaterial({ color: col('--st-faint', '#8c8c8c'), transparent: true, opacity: 0.45, depthTest: false });
    this.matSeam = new THREE.MeshBasicMaterial({ color: col('--st-bad', '#a2142f') });
    this.matPath = new THREE.LineBasicMaterial({ color: col('--st-c', '#00897b') });
    this.matReadU = new THREE.LineDashedMaterial({ color: col('--st-a', '#0072bd'), dashSize: 0.035, gapSize: 0.025 });
    // Level lines in the fourth line colour, so they never look like the grey mesh lines.
    this.matFloor = new THREE.LineBasicMaterial({ vertexColors: true });
    this.matReadV = new THREE.LineDashedMaterial({ color: col('--st-b', '#d95319'), dashSize: 0.035, gapSize: 0.025 });
    // the parts of the read-off lines behind the surface: drawn faint, as the white dot is when hidden
    // (the dot can be on the far side in the opening view: on the sphere it is)
    const behind = (m: THREE.LineDashedMaterial) => {
      const b = m.clone();
      b.depthFunc = THREE.GreaterDepth; b.depthWrite = false; b.transparent = true; b.opacity = 0.3;
      return b;
    };
    this.matReadUBack = behind(this.matReadU);
    this.matReadVBack = behind(this.matReadV);

    this.camera.up.set(0, 0, 1);
    // Slight shading only: faces stay within about 15% of their colour-bar colour.
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.86 * Math.PI));
    const key = new THREE.DirectionalLight(0xffffff, 0.22 * Math.PI);
    key.position.set(-1, 1.5, 2);
    key.target.position.set(0, 0, -4);
    this.camera.add(key);
    this.camera.add(key.target);
    this.scene.add(this.camera);
    this.scene.add(this.boxGroup, this.seams, this.scaleGroup, this.marks, this.readLines, this.markGroup, this.contourGroup);

    this.maxAniso = Math.max(1, r.capabilities.getMaxAnisotropy());

    const sprite = (tex: THREE.Texture, size: number) => {
      const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false });
      const s = new THREE.Sprite(m);
      s.scale.set(size, size, 1);
      s.renderOrder = 10;
      s.visible = false;
      this.marks.add(s);
      return s;
    };
    // sizeAttenuation off: the size is a fraction of the view height, so dots stay the same on screen.
    this.dot = sprite(dotTexture('#ffffff', '#1a1a1a'), 0.034);
    // The dark page is the light page inverted (dark.css), which turned the white dot black: black on
    // black wherever nothing is painted (the owner, 2026-12-01: "i cant find the whiute dot anymore?").
    // On the dark page the dot is drawn in the inverse, so it shows white with a dark rim in both.
    this.dotMaps = { light: (this.dot.material as THREE.SpriteMaterial).map!, dark: dotTexture('#000000', '#e5e5e5') };
    // the pin: wider than the white dot and drawn under it, so its ring shows round the dot on it
    this.pin = sprite(pinTexture('#ffffff', '#1a1a1a'), 0.08);
    this.pin.renderOrder = 9;
    this.pinMaps = { light: (this.pin.material as THREE.SpriteMaterial).map!, dark: pinTexture('#000000', '#e5e5e5') };
    const themeDot = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      const m = this.dot.material as THREE.SpriteMaterial;
      m.map = dark ? this.dotMaps!.dark : this.dotMaps!.light;
      m.needsUpdate = true;
      const pm = this.pin.material as THREE.SpriteMaterial;
      pm.map = dark ? this.pinMaps!.dark : this.pinMaps!.light;
      pm.needsUpdate = true;
      if (this.state) this.invalidate();
    };
    themeDot();
    this.themeWatch = new MutationObserver(themeDot);
    this.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.dot2 = sprite(dotTexture(null, '#1a1a1a'), 0.036);
    this.walker = sprite(dotTexture(token('--st-c', '#00897b'), '#1a1a1a'), 0.026);

    const lab = (cls: string, align: Align, test: boolean, yields: boolean, optional: boolean): Label => {
      const el = document.createElement('div');
      el.className = cls;
      el.hidden = true;
      layer.appendChild(el);
      return { el, pos: new THREE.Vector3(), align, shown: false, test, yields, optional };
    };
    this.markLabels = {
      tip: lab('datatip lbl-tip', 'tip', false, false, true),
      dot2: lab('lbl lbl-name', 'above', true, false, false),
      walker: lab('datatip lbl-walk lbl-tip-walk', 'tip', false, false, false),
      pin: lab('lbl lbl-name lbl-pin', 'above', true, false, true),
    };
    this.markLabels.pin.el.textContent = 'pin: the pattern’s centre (double-click moves it)';
    // where each dashed line from the white dot meets its scale: the value it reads, in its colour
    this.readLabels = [lab('lbl lbl-read lbl-read-a', 'center', true, false, true), lab('lbl lbl-read lbl-read-b', 'center', true, false, true)];
    for (const l of this.readLabels) l.fade = true;
    // the start / end line's name; behind the surface it shows faint, so the line is always named
    this.startLabs = [false, true].map((end) => {
      const l = lab('lbl lbl-pit lbl-startend', end ? 'right' : 'left', true, false, true);
      l.fade = true;
      return { l, end, cands: [] };
    });

    const c = new OrbitControls(this.camera, r.domElement);
    c.enableDamping = !this.reduced;
    c.dampingFactor = 0.1;
    c.rotateSpeed = 0.85;
    c.zoomSpeed = 0.8;
    c.enablePan = false;
    // Right button turns as well (Shift + left is handed over in onDown).
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    c.minZoom = 0.4;
    c.maxZoom = 6;
    c.addEventListener('change', this.onControlsChange);
    c.addEventListener('start', this.onControlsStart);

    // Dragging a dot: this listener is added before the orbit control's, so it can claim the press.
    r.domElement.addEventListener('pointerdown', this.onDown, { capture: true });
    r.domElement.addEventListener('pointermove', this.onMoveCursor);
    r.domElement.addEventListener('pointerleave', this.onLeave);
    r.domElement.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKeyShift);
    window.addEventListener('keyup', this.onKeyShift);
    this.controls = c;    // Out of sight, the canvas does not draw.
    if (typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver((es) => {
        for (const e of es) {
          this.onScreen = e.isIntersecting;
          // Coming back into sight, draw on two frames: the first can be dropped by the browser while
          // the canvas is still counted as out of sight (seen as a stale picture until the next change).
          if (this.onScreen) { this.redraws = 2; this.invalidate(); }
        }
      });
      this.io.observe(host);
    }

    r.domElement.addEventListener('dblclick', this.onDbl);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.wake();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = -1; // never wake again
    window.clearTimeout(this.restTimer);
    this.ro?.disconnect();
    this.sizeWatch?.disconnect();
    if (!this.ok) return;
    const el = this.renderer.domElement;
    el.removeEventListener('dblclick', this.onDbl);
    el.removeEventListener('pointerdown', this.onDown, { capture: true });
    el.removeEventListener('pointermove', this.onMoveCursor);
    el.removeEventListener('pointerleave', this.onLeave);
    el.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKeyShift);
    window.removeEventListener('keyup', this.onKeyShift);
    this.io?.disconnect();
    this.endDrag();
    this.controls.removeEventListener('change', this.onControlsChange);
    this.controls.removeEventListener('start', this.onControlsStart);
    this.controls.dispose();
    this.clearShape();
    for (const l of Object.values(this.markLabels)) l.el.remove();
    for (const l of this.readLabels) l.el.remove();
    for (const s of this.startLabs) s.l.el.remove();
    this.clearMarkLines();
    this.overlay?.dispose();
    this.themeWatch?.disconnect();
    for (const sp of [this.dot, this.dot2, this.walker, this.pin]) {
      const mat = sp.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.dotMaps?.light.dispose();
    this.dotMaps?.dark.dispose();
    this.pinMaps?.light.dispose();
    this.pinMaps?.dark.dispose();
    for (const mat of [this.matFloor, this.matAxis, this.matGrid, this.matBoxEdge, this.matMeshLine, this.matWire, this.matSeam, this.matPath, this.matReadU, this.matReadV, this.matReadUBack, this.matReadVBack]) mat.dispose();
    for (const pl of [this.pathLine, ...this.pathLines]) pl?.geometry.dispose();
    clearGroup(this.readLines);
    this.pass?.dispose();
    this.renderer.dispose();
    el.remove();
  }

  /* ---- state ---- */

  /** SPEC 54: while a run is on the list comes from `f` for every frame; the list handed in through
   *  setState is not used until it stops (null). */
  setRunSource(f: ((now: number) => Term[] | null) | null, floor: (() => number) | null = null) {
    this.runTerms = f;
    this.runFloor = floor;
    this.runBeat = { beat: 1, f: 0, sum: 0, n: 0, since: performance.now(), cost: Infinity };
    if (f) this.wake();
  }

  setState(s: EngineState) {
    if (!this.ok) return;
    const prev = this.state;
    if (this.runTerms && prev) s = { ...s, terms: prev.terms };
    this.state = s;
    const newShape = !this.sm || this.sm.id !== s.shapeId;
    // The Möbius strip with relief is drawn as a band (SPEC 32): another mesh, built like a new size.
    const band = isBand(s);
    const rebanded = !newShape && this.sm!.band !== band;
    const respread = !!prev && spreadOf(prev) !== spreadOf(s);
    // The mesh takes its steps from what is in the shape (grid.ts); a new size keeps the camera.
    const size = !prev || prev.terms !== s.terms || newShape || rebanded || respread || this.resizeNow ? this.sizeFor(s, band) : null;
    this.resizeNow = false;
    const resized = !newShape && !!size && (size.NU !== this.sm!.NU || size.NV !== this.sm!.NV || rebanded);
    if (newShape || resized) this.buildShape(s.shapeId, size!.NU, size!.NV, band);
    // Labels alone do not touch the surface. On a spread the pin is its centre (SPEC 58.6).
    const surface = newShape || resized || !prev || prev.terms !== s.terms || prev.paint !== s.paint || prev.relief !== s.relief
      || prev.reliefSize !== s.reliefSize || prev.fails !== s.fails || prev.quad !== s.quad || prev.contours !== s.contours
      || !sameCentre(prev.centre, s.centre) || respread;
    if (surface) this.update();
    else if (prev.marks !== s.marks) { this.buildMarkLines(false); this.invalidate(); }
    if (newShape || resized || !prev || prev.relief !== s.relief || prev.reliefSize !== s.reliefSize) {
      this.buildScales();
      this.boxKey = '';
    }
    if (newShape || !prev) this.resetCamera(false);
    else if (prev.quad !== s.quad || resized) { this.refit(); this.picStale = true; } // keep the reader's view
    // (the marks ride on the surface: laid again only when its places moved, not for a new paint)
    const marksMove = newShape || resized || !prev || prev.labels !== s.labels || (surface && this.placesMoved);
    if (!prev || prev.labels !== s.labels) {
      this.layer.classList.toggle('labels-off', !s.labels);
      this.scaleGroup.visible = s.labels;
      this.labelsDirty = true;
      this.readLines.visible = s.labels;
    }
    if (marksMove) this.buildMarks();
    else {
      if (surface) this.placeShapeLabels();
      if (!prev || !sameCentre(prev.centre, s.centre)) this.placePin();
    }
    if (!prev || prev.terms !== s.terms) this.readTips();
    this.invalidate();
  }

  /** The mesh for a state: meshSize (grid.ts); while the surface keeps changing (`light`), its longer
   *  side is halved, or brought down to the least size the fastest pattern allows, again and again
   *  until it has at most LIGHT_CORNERS corners or neither side can come down. */
  private sizeFor(s: EngineState, band: boolean) {
    const z = meshSize(s.shapeId, s.terms, spreadOf(s));
    if (!this.light || band) return z;
    return lighterMesh(s.shapeId, z, LIGHT_CORNERS);
  }

  /** The mesh that could not be made lighter (no reduced detail is tried again on it). */
  private noLighter: object | null = null;
  private setLight(on: boolean) {
    if (this.light === on || !this.state) return;
    if (on && this.sm && this.noLighter === this.sm) return;
    this.light = on;
    // (a mesh that cannot be lighter, every side already at the steps it needs: nothing is rebuilt,
    // and reduced detail is not entered at all, so there is nothing to come back from)
    const z = this.sizeFor(this.state, false);
    if (this.sm && z.NU === this.sm.NU && z.NV === this.sm.NV) {
      if (on) { this.light = false; this.noLighter = this.sm; }
      return;
    }
    this.resizeNow = true;
    const t0 = performance.now();
    this.setState({ ...this.state });
    // for the speed scripts: each switch and what it cost
    const el = this.renderer.domElement;
    el.dataset.light = `${el.dataset.light ?? ''} ${on ? 'half' : 'full'}:${Math.round(performance.now() - t0)}/${Math.round(this.builtMs)}`.slice(-80);
  }

  setMarks(m: Marks) {
    if (!this.ok) return;
    const p = this.markState;
    m = { ...m, tip: this.tipOf(m, m.probe) };
    // while a drag is on the engine owns the dragged dot: nothing that comes back from the store moves
    // it (SPEC 54); its tip is read at the engine's place
    if (p && this.drag) {
      if (this.drag.which === 'probe') m = { ...m, probe: p.probe, tip: this.tipOf(m, p.probe) };
      else if (p.probe2 && m.probe2) m = { ...m, probe2: p.probe2 };
    }
    this.markState = m;
    if (!p || p.labels !== m.labels || !p.probe2 !== !m.probe2 || !this.sm) { this.buildMarks(); return; }
    // Only what changed is redone. A dot the engine already drew at this place while it was dragged
    // (moveDot) is left as it is: the store hands the same place back a moment later (SPEC 52).
    let changed = false;
    if (!same2(p.probe, m.probe)) { this.placeProbe(m); changed = true; }
    else if (this.setTip(m.tip)) changed = true;
    if (m.probe2 && !same2(p.probe2!, m.probe2)) { this.placeProbe2(m); changed = true; }
    if (p.path !== m.path || p.walk !== m.walk || p.pingPong !== m.pingPong || p.turnValid !== m.turnValid) {
      if (p.pingPong !== m.pingPong || p.path !== m.path) this.wasHeld = true; // a new path or mode: start the walk again from where the marker is
      this.buildPath(m);
      changed = true;
    } else if (m.holdT !== null && this.walker.visible && this.walkT !== m.holdT) {
      // a scrub (only where the marker is held)
      this.walkT = m.holdT; this.placeWalker(m.holdT); changed = true;
    } else if ((p.holdT === null) !== (m.holdT === null)) {
      // held to running or back: the frame loop, which may be asleep, is woken to walk it
      changed = true;
    }
    // (nothing changed: nothing is drawn again)
    if (changed) { this.labelsDirty = true; this.invalidate(); }
  }

  /** The list on the surface as drawn now: a glide's or a run's own, not the store's. */
  get drawnTerms(): Term[] { return this.state?.terms ?? []; }
  private tipOf(m: Marks, at: UVPos): TipRow3[] { return m.tipFor && this.state ? m.tipFor(at.u, at.v, this.drawnTerms) : m.tip; }
  /** The readings on the figure, from the list the surface was just drawn with (so in a run or a glide
   *  they are never behind the picture). */
  private readTips() {
    const m = this.markState;
    if (!m || !this.sm) return;
    m.tip = this.tipOf(m, m.probe);
    this.setTip(m.tip);
    if (this.walker.visible) this.placeWalker(this.walkT);
    this.onTerms?.(this.drawnTerms);
  }
  /** Told of each list drawn (the pointer's own tip reads it). */
  onTerms: ((terms: Term[]) => void) | null = null;

  /** The data tip's rows, written only when they read differently. True when written. */
  private tipNow = '';
  private setTip(rows: TipRow3[]): boolean {
    const h = tipHTML(rows);
    if (h === this.tipNow) return false;
    this.tipNow = h;
    this.markLabels.tip.el.innerHTML = h;
    this.labelsDirty = true;
    return true;
  }

  /** SPEC 52: the dragged dot, its dashed lines, their labels and its tip at the picked place in the
   *  frame that picked it. The store is told as well; when the same place comes back nothing is redone. */
  private moveDot(which: 'probe' | 'probe2', at: UVPos) {
    const m = this.markState;
    if (!m || !this.sm) return;
    if (which === 'probe') {
      if (same2(m.probe, at)) return;
      const next = { ...m, probe: at, tip: this.tipOf(m, at) };
      this.markState = next;
      // (on a spread the pattern stays round the pin: the dot only reads it)
      this.placeProbe(next);
    } else {
      if (!m.probe2 || same2(m.probe2, at)) return;
      const next = { ...m, probe2: at };
      this.markState = next;
      this.placeProbe2(next);
    }
    this.labelsDirty = true;
    this.dirty = true;
  }

  /** Camera direction for an azimuth (measured from straight on, the −y side) and an elevation. */
  private viewDir(az: number, el: number): THREE.Vector3 {
    return new THREE.Vector3(
      Math.sin(az * D2R) * Math.cos(el * D2R),
      -Math.cos(az * D2R) * Math.cos(el * D2R),
      Math.sin(el * D2R),
    );
  }

  resetCamera(animate = true) {
    if (!this.ok || !this.sm) return;
    const to = this.viewDir(VIEW_AZ, VIEW_EL).multiplyScalar(20);
    this.controls.target.set(0, 0, 0);
    // Fit: the shape (with room for relief) fills about 70% of the axes' height, and fits the width
    // left of the colour bar.
    const look = new THREE.Matrix4().lookAt(to, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    const inv = look.clone().invert();
    const base = this.sm.base;
    const pad = this.state && this.state.relief !== 'none' ? RELIEF_LIMIT[this.sm.id] * 0.7 : 0;
    let ex = 0, ey = 0;
    const v = new THREE.Vector3();
    for (let k = 0; k < base.length; k += 3 * 7) {
      v.set(base[k]!, base[k + 1]!, base[k + 2]!).applyMatrix4(inv);
      ex = Math.max(ex, Math.abs(v.x)); ey = Math.max(ey, Math.abs(v.y));
    }
    ex += pad + 0.18; ey += pad + 0.12; // the scales stand a little off the surface
    this.fitE.x = ex; this.fitE.y = ey;
    this.refit();
    if (animate && !this.reduced) {
      this.camAnim = { from: this.camera.position.clone(), to, z0: this.camera.zoom, t0: performance.now() };
    } else {
      this.camAnim = null;
      this.camera.position.copy(to);
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    }
    this.picStale = true;
    this.labelsDirty = true;
    this.invalidate();
  }

  /** The frustum for the stored fit and the current size (a resize keeps the reader's view). */
  private refit() {
    const aspect = this.vw / this.vh;
    const usable = Math.max(0.3, (this.vw - COLOURBAR_W) / this.vw);
    this.halfH = Math.max(this.fitE.y / 0.7, this.fitE.x / (0.92 * aspect * usable));
    this.updateFrustum();
  }

  private updateFrustum() {
    this.picStale = true;
    this.labelsDirty = true;
    const a = this.vw / this.vh;
    const cam = this.camera;
    cam.left = -this.halfH * a; cam.right = this.halfH * a;
    cam.top = this.halfH; cam.bottom = -this.halfH;
    // Draw the shape centred in the part of the axes left of the colour bar.
    const shift = Math.round(COLOURBAR_W / 2);
    if (this.vw > COLOURBAR_W * 2) cam.setViewOffset(this.vw, this.vh, shift, 0, this.vw, this.vh);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }

  /** (u, v) of the surface under a point given in px from the canvas's top left, or null over the
   *  background. A lookup in the depth picture, then an exact ray test against the few triangles
   *  round that place on the full grid. */
  pickLocal(lx: number, ly: number): { u: number; v: number } | null {
    const sm = this.sm;
    if (!this.ok || !sm) return null;
    const quad = !!this.state?.quad;
    const ax = quad && lx >= this.vw ? this.vw : 0, ay = quad && ly >= this.vh ? this.vh : 0;
    const nx = ((lx - ax) / this.vw) * 2 - 1, ny = -((ly - ay) / this.vh) * 2 + 1;
    this.ensurePic();
    const g = gridAt(this.pic, ((nx + 1) / 2) * PIC_W, ((1 - ny) / 2) * PIC_H);
    if (!g) return null;
    // exact: a ray through the point against the cells round the estimate
    this.rayO.set(nx, ny, -1).unproject(this.camera);
    this.camera.getWorldDirection(this.rayD);
    const { NU, NV, shape } = sm, pos = sm.card?.on ? sm.card.at : sm.pos;
    const W = NU + 1;
    let best = Infinity, bi = g.fi, bj = g.fj;
    const o = this.rayO, d = this.rayD, h = this.hitOut;
    // a band (SPEC 32) has two faces on the same grid: a corner of either is the same position
    const faces = sm.band ? 2 : 1;
    // the cells round the estimate; where the ray meets none of them, three times as far round once
    // more; where it meets none of those either, the point is off the surface (null)
    for (const reach of [1, 3]) {
      if (best < Infinity) break;
      const RU = reach * (sm.picU + 1), RV = reach * (sm.picV + 1);
      const i0 = Math.max(0, Math.floor(g.fi) - RU), i1 = Math.min(NU - 1, Math.floor(g.fi) + RU);
      const j0 = Math.max(0, Math.floor(g.fj) - RV), j1 = Math.min(NV - 1, Math.floor(g.fj) + RV);
      for (let f = 0; f < faces; f++) {
        const off = f * sm.count;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const A = off + j * W + i, B = A + 1, C = A + W, Dk = C + 1;
            if (sm.card?.on) { this.corner(A); this.corner(B); this.corner(C); this.corner(Dk); }
            if (rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, pos, A, B, Dk, h) && h.t < best) {
              best = h.t; bi = i + h.u + h.v; bj = j + h.v;
            }
            if (rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, pos, A, Dk, C, h) && h.t < best) {
              best = h.t; bi = i + h.u; bj = j + h.u + h.v;
            }
          }
        }
      }
      // a band's rim along an edge the window reaches: a point on it is the edge position there
      if (sm.band) {
        for (let e = 0; e < 2; e++) {
          if (e === 0 ? j0 !== 0 : j1 !== NV - 1) continue;
          for (let i = i0; i <= i1; i++) {
            const a = 2 * sm.count + (e * W + i) * 2, b = a + 2, c = a + 1, dd = a + 3; // this column's corners (first face, second), then the next column's
            // the two triangles the rim is drawn with (buildShape: a b c and b d c, split along b–c):
            // a relief rim is not flat, so another split would pick another place
            if (rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, pos, a, b, c, h) && h.t < best) { best = h.t; bi = i + h.u; bj = e ? NV : 0; }
            if (rayTriangle(o.x, o.y, o.z, d.x, d.y, d.z, pos, b, dd, c, h) && h.t < best) { best = h.t; bi = i + 1 - h.v; bj = e ? NV : 0; }
          }
        }
      }
    }
    if (best === Infinity) return null;
    return {
      u: shape.u.min + (Math.max(0, Math.min(NU, bi)) / NU) * (shape.u.max - shape.u.min),
      v: shape.v.min + (Math.max(0, Math.min(NV, bj)) / NV) * (shape.v.max - shape.v.min),
    };
  }

  /** (u, v) under a point on the page (client px), or null. Reads the canvas's place once. */
  pick(clientX: number, clientY: number): { u: number; v: number } | null {
    if (!this.ok) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    return this.pickLocal(clientX - r.left, clientY - r.top);
  }

  /** Project the coarse surface into the depth picture, if the camera, the size or the surface changed. */
  private ensurePic() {
    const sm = this.sm, cg = this.coarse;
    if (!sm || !cg) return;
    // Rebuilt only when told the camera, the size or the surface changed (picStale), never because of
    // float noise in recomputed matrices.
    if (!this.picStale && this.picMat[32] === this.geomVersion) return;
    this.picStale = false;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements, M = this.picMat;
    for (let q = 0; q < 16; q++) { M[q] = V[q]!; M[16 + q] = P[q]!; }
    M[32] = this.geomVersion;
    const { k, sx, sy, sz } = cg;
    let pos = sm.pos;
    if (sm.card?.on) { for (let n = 0; n < k.length; n++) this.corner(k[n]!); pos = sm.card.at; }
    for (let n = 0; n < k.length; n++) {
      const b = k[n]! * 3;
      const x = pos[b]!, y = pos[b + 1]!, z = pos[b + 2]!;
      // view space, then the orthographic projection (w = 1)
      const vx = V[0]! * x + V[4]! * y + V[8]! * z + V[12]!;
      const vy = V[1]! * x + V[5]! * y + V[9]! * z + V[13]!;
      const vz = V[2]! * x + V[6]! * y + V[10]! * z + V[14]!;
      const cx = P[0]! * vx + P[4]! * vy + P[8]! * vz + P[12]!;
      const cy = P[1]! * vx + P[5]! * vy + P[9]! * vz + P[13]!;
      sx[n] = ((cx + 1) / 2) * PIC_W;
      sy[n] = ((1 - cy) / 2) * PIC_H;
      sz[n] = -vz;
    }
    rasterise(this.pic, sx, sy, sz, cg.vi, cg.vj, cg.tris, !!this.sm?.band);
  }

  /* ---- building the shape ---- */

  private clearShape() {
    for (const mm of this.sm?.meshes ?? []) this.scene.remove(mm);
    this.sm?.geom.dispose();
    for (const t of this.sm?.texs ?? []) t.dispose();
    this.sm?.pair?.x.dispose(); this.sm?.pair?.y.dispose(); this.sm?.pair?.to.dispose();
    this.dropCard();
    for (const m of this.sm?.mats ?? []) m.dispose();
    this.sm = null;
    this.clearMarkLines();
    for (const g of [this.meshLines, this.wire]) if (g) { this.scene.remove(g); g.geometry.dispose(); }
    this.meshLines = null; this.wire = null;
    this.clearContourLines();
    for (const l of this.contourLabels) l.el.remove();
    this.contourLabels = [];
    for (const l of [...this.shapeLabels, ...this.seamLabels, ...this.pitLabels.map((p) => p.l)]) l.el.remove();
    this.shapeLabels = []; this.seamLabels = []; this.pitLabels = [];
    clearGroup(this.scaleGroup);
    clearGroup(this.seams);
    clearGroup(this.boxGroup);
    this.boxKey = '';
  }

  private builtMs = 0;
  /** Whether this card can work the paint out itself (ShapeMesh.pair): pictures of real numbers that
   *  it can blend and make smaller copies of. Set once the renderer is made. */
  private pairPaint = false;
  private wheel: THREE.DataTexture | null = null;
  /** The direction wheel as a picture one row high, for the card's paint. */
  private wheelTex(): THREE.DataTexture {
    if (this.wheel) return this.wheel;
    const t = new THREE.DataTexture(wheelBytes(), WHEEL_STEPS, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return (this.wheel = t);
  }
  /** How many rows of sx and sy the last update filled (1 when every row is the same). */
  private fieldRows = 0;
  private buildShape(id: ShapeId, NU: number, NV: number, band = false) {
    const tBuild = performance.now();
    this.clearShape();
    this.lastAmt = 0;
    const shape = SHAPES[id];
    const count = (NU + 1) * (NV + 1);
    const W1 = NU + 1;
    /** Corners drawn: the grid, or for a band both faces and the rim (four per column). */
    const drawn = band ? 2 * count + 4 * W1 : count;
    // (the finest meshes: flat shading, see ShapeMesh.flat; a band has two faces with normals of their own)
    const flat = !band && count >= FLAT_FROM;
    const us = new Float64Array(NU + 1), vs = new Float64Array(NV + 1);
    for (let i = 0; i <= NU; i++) us[i] = shape.u.min + ((shape.u.max - shape.u.min) * i) / NU;
    for (let j = 0; j <= NV; j++) vs[j] = shape.v.min + ((shape.v.max - shape.v.min) * j) / NV;

    const base = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    for (let j = 0; j <= NV; j++) {
      for (let i = 0; i <= NU; i++) {
        const k = j * (NU + 1) + i;
        const p = shape.point(us[i]!, vs[j]!);
        base[k * 3] = p[0]; base[k * 3 + 1] = p[1]; base[k * 3 + 2] = p[2];
        // the centre of this corner's texel in the paint picture
        uv[k * 2] = (i + 0.5) / (NU + 1); uv[k * 2 + 1] = (j + 0.5) / (NV + 1);
      }
    }
    const baseN = new Float32Array(count * 3);
    gridNormals(base, baseN, NU, NV, shape);
    if (band) {
      // The last column is the first column's positions, mirrored across ((360°, s) is (0°, 1 − s)),
      // with the normal turned over (the strip has one side). Copied, not worked out again, so the two
      // faces meet exactly at the 0° line, not just to within rounding.
      for (let j = 0; j <= NV; j++) {
        const e = (j * W1 + NU) * 3, b = ((NV - j) * W1) * 3;
        for (let c = 0; c < 3; c++) { base[e + c] = base[b + c]!; baseN[e + c] = -baseN[b + c]!; }
      }
    }

    const geom = new THREE.BufferGeometry();
    let pos: Float32Array, nrm: Float32Array, uvs = uv, index = gridIndex(NU, NV, 1, shape.outward);
    if (!band) {
      pos = new Float32Array(base);
      nrm = new Float32Array(baseN);
    } else {
      // A band (SPEC 32): the first face, the second face, then the rim. The second face is drawn
      // turned the other way (its front faces away from the first); the rim joins the two along the
      // strip's edge, with its own corners: they carry the rim's own normal (straight out of the
      // edge), and the texel of the corner they stand on.
      pos = new Float32Array(drawn * 3);
      nrm = new Float32Array(drawn * 3);
      pos.set(base, 0); pos.set(base, count * 3);
      nrm.set(baseN, 0);
      for (let k = 0; k < count * 3; k++) nrm[count * 3 + k] = -baseN[k]!;
      uvs = new Float32Array(drawn * 2);
      uvs.set(uv, 0); uvs.set(uv, count * 2);
      const R = 2 * count;
      for (let e = 0; e < 2; e++) {
        const j = e ? NV : 0, jIn = e ? NV - 1 : 1;
        for (let i = 0; i <= NU; i++) {
          const k = j * W1 + i, kIn = jIn * W1 + i;
          let ox = base[k * 3]! - base[kIn * 3]!, oy = base[k * 3 + 1]! - base[kIn * 3 + 1]!, oz = base[k * 3 + 2]! - base[kIn * 3 + 2]!;
          const ol = Math.hypot(ox, oy, oz) || 1;
          ox /= ol; oy /= ol; oz /= ol;
          for (let f = 0; f < 2; f++) {
            const r = R + (e * W1 + i) * 2 + f;
            for (let c = 0; c < 3; c++) pos[r * 3 + c] = base[k * 3 + c]!;
            nrm[r * 3] = ox; nrm[r * 3 + 1] = oy; nrm[r * 3 + 2] = oz;
            uvs[r * 2] = uv[k * 2]!; uvs[r * 2 + 1] = uv[k * 2 + 1]!;
          }
        }
      }
      const faceA = index, faceB = gridIndex(NU, NV, 1, -shape.outward as 1 | -1);
      const rim = new Uint32Array(2 * NU * 6);
      let p = 0;
      for (let e = 0; e < 2; e++) {
        // the rim's front faces out of the edge: which way round that is depends on the edge and on
        // which way the grid's normal points (worked out from the grid's two directions)
        const out = (e === 1) === (shape.outward === 1);
        for (let i = 0; i < NU; i++) {
          const a = R + (e * W1 + i) * 2, b = a + 2, c = a + 1, d = a + 3;
          if (out) { rim[p++] = a; rim[p++] = b; rim[p++] = c; rim[p++] = b; rim[p++] = d; rim[p++] = c; }
          else { rim[p++] = a; rim[p++] = c; rim[p++] = b; rim[p++] = b; rim[p++] = c; rim[p++] = d; }
        }
      }
      index = new Uint32Array(faceA.length * 2 + rim.length);
      index.set(faceA, 0);
      for (let q = 0; q < faceB.length; q++) index[faceA.length + q] = faceB[q]! + count;
      index.set(rim, faceA.length * 2);
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    // Front faces outward (three flips the normal on back faces).
    geom.setIndex(new THREE.BufferAttribute(index, 1));

    // Mesh lines every 15° on an angle, every 1/12 on a distance.
    const every = (c: typeof shape.u, N: number) => {
      const step = c.unit === '°' ? 15 : 1 / 12;
      const n = Math.round((c.max - c.min) / step);
      const k = N / n;
      const out: number[] = [];
      for (let q = 0; q <= n; q++) out.push(Math.round(q * k));
      return out;
    };

    // The box behind the shape: the shape's extent plus room for relief and the scales.
    let bx = 0, by = 0, bz = 0;
    for (let k = 0; k < base.length; k += 3) {
      bx = Math.max(bx, Math.abs(base[k]!)); by = Math.max(by, Math.abs(base[k + 1]!)); bz = Math.max(bz, Math.abs(base[k + 2]!));
    }
    const m = 0.3;
    const box: V3 = [bx + m, by + m, Math.max(0.75, bz + m)];

    // One paint picture, material and mesh per paint for "Four at once": the same geometry, its own
    // colours. sRGB bytes, so the card decodes and averages them in linear light, exactly as the
    // corner colours were blended before.
    const texData: Uint8Array[] = [], texs: THREE.DataTexture[] = [], mats: THREE.MeshLambertMaterial[] = [];
    const sx = new Float32Array(count), sy = new Float32Array(count);
    // The paint on the card where it can (see ShapeMesh.pair): the pair as two pictures of numbers.
    let pair: ShapeMesh['pair'] = null;
    if (this.pairPaint) {
      pair = {
        x: numbersTexture(sx, NU + 1, NV + 1, THREE.RedFormat), y: numbersTexture(sy, NU + 1, NV + 1, THREE.RedFormat),
        to: pairTarget(NU + 1, NV + 1, this.maxAniso), scale: new THREE.Vector3(1, 1, 1),
        push: new THREE.Vector3(0, 0, 1), near: new THREE.Vector2(0, 1),
      };
      for (let q = 0; q < 4; q++) {
        const mt = new THREE.MeshLambertMaterial({
          side: THREE.DoubleSide, flatShading: flat,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        });
        const u = { tPair: { value: pair.to.texture }, uPush: { value: pair.push }, uNear: { value: pair.near }, tWheel: { value: this.wheelTex() }, uKind: { value: q }, uScale: { value: pair.scale } };
        mt.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, u);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vPairUv;\n${PUSH_GLSL(RELIEF_HOLD)}`)
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPairUv = uv;\ntransformed += normal * reliefPush(uv, position);');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PAIR_PAINT_GLSL}`)
            .replace('#include <map_fragment>', 'diffuseColor.rgb *= pairPaint(vPairUv);');
        };
        mt.customProgramCacheKey = () => 'pair-paint';
        mats.push(mt);
      }
    }
    for (let q = 0; q < 4 && !pair; q++) {
      const data = new Uint8Array(count * 4).fill(255);
      const t = new THREE.DataTexture(data, NU + 1, NV + 1, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = this.maxAniso;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      texData.push(data); texs.push(t);
      mats.push(new THREE.MeshLambertMaterial({
        map: t, side: THREE.DoubleSide, flatShading: flat,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      }));
    }
    // the fifth: a plain pale surface, for the multiplicity lines to be laid on (SPEC 27.1)
    mats.push(new THREE.MeshLambertMaterial({
      color: new THREE.Color('#e4e4e0'), side: THREE.DoubleSide, flatShading: flat,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    const meshes = mats.map((mt) => new THREE.Mesh(geom, mt));
    // the coarse grid the depth picture is made from (every picU-th / picV-th line, and the last): the
    // same spacing on the shape whatever the mesh size
    const picU = Math.max(1, Math.round((PIC_STEP * NU) / GRID[id][0]));
    const picV = Math.max(1, Math.round((PIC_STEP * NV) / GRID[id][1]));
    {
      const cols: number[] = [], rows: number[] = [];
      for (let i = 0; i < NU; i += picU) cols.push(i);
      cols.push(NU);
      for (let j = 0; j < NV; j += picV) rows.push(j);
      rows.push(NV);
      // a band: both faces, on the same grid positions (what is under the pointer is the same position
      // whichever face it is on)
      const faces = band ? 2 : 1;
      const n1 = cols.length * rows.length, n = n1 * faces;
      const k = new Uint32Array(n), vi = new Float32Array(n), vj = new Float32Array(n);
      for (let f = 0; f < faces; f++) {
        rows.forEach((j, r) => cols.forEach((i, c) => { const q = f * n1 + r * cols.length + c; k[q] = f * count + j * (NU + 1) + i; vi[q] = i; vj[q] = j; }));
      }
      const tris: number[] = [];
      for (let f = 0; f < faces; f++) {
        // a band is a closed surface: its triangles are wound to face out (as drawn), so the depth
        // picture can skip those facing away; elsewhere the order is as it always was
        const flip = band && (f === 0) !== (shape.outward === 1);
        for (let r = 0; r < rows.length - 1; r++) {
          for (let c = 0; c < cols.length - 1; c++) {
            const a = f * n1 + r * cols.length + c, b = a + 1, cc = a + cols.length, d = cc + 1;
            if (flip) tris.push(a, d, b, a, cc, d); else tris.push(a, b, d, a, d, cc);
          }
        }
      }
      // a band's rim too: it hides what is behind it, and a point on it is the edge position there
      let K = k, VI = vi, VJ = vj, nAll = n;
      if (band) {
        const nr = 2 * 2 * cols.length;
        nAll = n + nr;
        K = new Uint32Array(nAll); VI = new Float32Array(nAll); VJ = new Float32Array(nAll);
        K.set(k); VI.set(vi); VJ.set(vj);
        for (let e = 0; e < 2; e++) {
          cols.forEach((i, c) => {
            for (let f = 0; f < 2; f++) {
              const q = n + (e * cols.length + c) * 2 + f;
              K[q] = 2 * count + (e * W1 + i) * 2 + f; VI[q] = i; VJ[q] = e ? NV : 0;
            }
            if (c > 0) {
              // this column's corners: first face a, second a + 1; the next column's: a + 2, a + 3 (wound
              // to face out of the edge, as the rim is drawn)
              const a = n + (e * cols.length + c - 1) * 2;
              if ((e === 1) === (shape.outward === 1)) tris.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
              else tris.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
            }
          });
        }
      }
      this.coarse = { k: K, tris: new Uint32Array(tris), vi: VI, vj: VJ, sx: new Float32Array(nAll), sy: new Float32Array(nAll), sz: new Float32Array(nAll) };
    }
    const none = new Float32Array(0);
    const negN = band ? new Float32Array(count * 3) : none;
    for (let q = 0; q < negN.length; q++) negN[q] = -baseN[q]!;
    this.sm = {
      id, shape, NU, NV, count, us, vs, base, baseN, geom, pos, nrm, flat, texData, texs, mats, meshes,
      sx, sy, pair, card: null, scratch: makeScratch(), ring: makeRingScratch(), picU, picV,
      lineCols: every(shape.u, NU), lineRows: every(shape.v, NV), box,
      band, negN, push: band ? new Float32Array(count) : none,
      posB: band ? pos.subarray(count * 3, 2 * count * 3) : none,
      nrmB: band ? nrm.subarray(count * 3, 2 * count * 3) : none,
    };
    for (const mm of meshes) this.scene.add(mm);
    // Make every surface's shader now, the hidden ones too (the pale surface of the Multiplicity paint
    // is first drawn only when that paint is chosen; made then, the browser sometimes left the surface
    // out of that frame, and with reduced motion no later frame drew it).
    try { this.renderer.compile(this.scene, this.camera); } catch { /* drawn and made on first use instead */ }
    // the mesh size in use, for the speed and screenshot scripts' checks
    this.renderer.domElement.dataset.mesh = `${NU}x${NV}${band ? ' band' : ''}`;
    // the mesh as built, read by scripts/band-check.mjs (SPEC 32: no gap anywhere); never written to
    Object.defineProperty(this.renderer.domElement, 'meshForChecks', {
      configurable: true,
      value: () => {
        const sm = this.sm;
        if (sm?.card?.on) for (let k = 0; k < sm.count; k++) this.corner(k);
        return sm && { NU: sm.NU, NV: sm.NV, count: sm.count, band: sm.band, pos: Array.from(sm.card?.on ? sm.card.at : sm.pos), nrm: Array.from(sm.nrm), base: Array.from(sm.base) };
      },
    });

    // the stored pair at every corner as last worked out, read by scripts/graphics.mjs; never written to
    Object.defineProperty(this.renderer.domElement, 'fieldForChecks', {
      configurable: true,
      value: () => {
        const sm = this.sm;
        // (worked out on the card: the card's own numbers, read back)
        if (sm?.card?.on && sm.pair) {
          this.fillPair();
          const out = new Float32Array(sm.count * 4);
          this.renderer.readRenderTargetPixels(sm.pair.to, 0, 0, sm.NU + 1, sm.NV + 1, out);
          for (let k = 0; k < sm.count; k++) { sm.sx[k] = out[k * 4]!; sm.sy[k] = out[k * 4 + 1]!; }
        }
        return sm && { NU: sm.NU, NV: sm.NV, rows: this.fieldRows, sx: sm.sx, sy: sm.sy, wrapsU: sm.shape.u.wraps, wrapsV: sm.shape.v.wraps };
      },
    });
    this.builtMs = performance.now() - tBuild;

    // Seam labels and pit labels.
    const warn = '<b>does not join up</b> along the red seam: each position on it would need two different pairs';
    const mk = (cls: string, html: string, align: Align, optional: boolean): Label => {
      const el = document.createElement('div');
      el.className = cls;
      el.innerHTML = html;
      el.hidden = true;
      this.layer.appendChild(el);
      return { el, pos: new THREE.Vector3(), align, shown: false, test: false, yields: false, optional };
    };
    if (shape.u.wraps) this.seamLabels.push(mk('lbl lbl-warn', warn, 'left', false));
    if (shape.v.wraps) this.seamLabels.push(mk('lbl lbl-warn', warn, 'left', false));
    const pits: UVPos[] = pitsOf(shape);
    for (const p of pits) {
      const l = mk('lbl lbl-pit', 'pit: the pair here is (0, 0)', 'right', true);
      l.test = true; l.yields = true;
      this.pitLabels.push({ l, u: p.u, v: p.v });
    }
  }

  /** The picture drawn once more after the surface has come to rest: the frame that first draws newly
   *  made lines was sometimes shown without some of them, and a still picture stayed so (SPEC 77). */
  private restTimer = 0;
  private drawAtRest() {
    window.clearTimeout(this.restTimer);
    this.restTimer = window.setTimeout(() => { if (this.raf !== -1) this.invalidate(); }, 200);
  }
  private update() {
    const t0 = performance.now();
    this.updateNow();
    this.drawAtRest();
    this.changeRun = t0 - this.changedAt < LIGHT_GAP ? this.changeRun + 1 : 0;
    this.changedAt = t0;
    this.changeCost = performance.now() - t0;
  }

  /** What the stored pairs in the mesh (sx, sy) were last worked out for, and their largest values. */
  private pairsFor: { sm: object; terms: readonly Term[]; spread: Spread; cu: number; cv: number; rowsSame: boolean; range: PaintRange | null; card: boolean } | null = null;
  /** The pairs (a pairsFor object) and the relief the surface's places were last worked out from. */
  private geomFor: { pairs: object; relief: string; size: number; fu: boolean; fv: boolean } | null = null;
  /** The last update moved the surface's places (relief worked out again, or taken off). */
  private placesMoved = false;
  /** The pairs last sent to the graphics card (sm.pair). */
  private pairSent: object | null = null;
  private pass: PairPass | null = null;
  /** The pair picture is to be filled again before the next draw: by which pass. */
  private pairDue: 'pack' | 'profile' | null = null;
  private fillPair() {
    const sm = this.sm, due = this.pairDue;
    if (!due || !sm?.pair) return;
    this.pairDue = null;
    this.pass ??= new PairPass();
    if (due === 'profile' && sm.card) this.pass.fromProfile(this.renderer, sm.card.g, sm.card.curve, sm.pair.to);
    else this.pass.fromPairs(this.renderer, sm.pair.x, sm.pair.y, sm.pair.to);
  }

  /** Can the card work out this surface by itself (SPEC 77)? On the finest meshes, on a spread, with
   *  nothing on it that is built from every corner here (contour lines, the multiplicity lines, the
   *  upright wall of relief Direction). */
  private cardCan(s: EngineState, sm: ShapeMesh): boolean {
    return !!sm.pair && sm.flat && !sm.band && !!s.centre && s.spread !== 'stripes' && s.relief !== 'direction'
      && !s.contours && (s.quad || s.paint !== 'multiplicity') && this.cardField;
  }
  private cardField = false;
  private rangeCurve = makeProfile();

  private dropCard() {
    const c = this.sm?.card;
    if (!c) return;
    c.g.dispose();
    this.scene.remove(c.lines);
    c.lines.geometry.dispose();
    (c.lines.material as THREE.Material).dispose();
    this.sm!.card = null;
  }

  /** The mesh lines of a surface the card pushes: the true shape's, with each point's place in the pair
   *  picture, moved by the surface's own rule and drawn a hair nearer the eye. */
  private cardLines(sm: ShapeMesh): THREE.LineSegments {
    const { NU, NV, base, baseN, shape } = sm, W = NU + 1;
    const uv = sm.geom.getAttribute('uv').array;
    const pits = pitsOf(shape).map((p) => p.v);
    const ks: number[] = [];
    for (const i of sm.lineCols) if (!(shape.u.wraps && i === NU)) for (let j = 0; j < NV; j++) ks.push(j * W + i, (j + 1) * W + i);
    for (const j of sm.lineRows) {
      if ((shape.v.wraps && j === NV) || (j === 0 && pits.includes(shape.v.min)) || (j === NV && pits.includes(shape.v.max))) continue;
      for (let i = 0; i < NU; i++) ks.push(j * W + i, j * W + i + 1);
    }
    const P = new Float32Array(ks.length * 3), N = new Float32Array(ks.length * 3), T = new Float32Array(ks.length * 2);
    ks.forEach((k, q) => {
      for (let c = 0; c < 3; c++) { P[q * 3 + c] = base[k * 3 + c]!; N[q * 3 + c] = baseN[k * 3 + c]!; }
      T[q * 2] = uv[k * 2]!; T[q * 2 + 1] = uv[k * 2 + 1]!;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(T, 2));
    const mt = this.matMeshLine.clone(), pair = sm.pair!;
    mt.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { tPair: { value: pair.to.texture }, uPush: { value: pair.push }, uNear: { value: pair.near } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PUSH_GLSL(RELIEF_HOLD)}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * (reliefPush(uv, position) + 0.002);')
        .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z += projectionMatrix[2][2] * 0.002;');
    };
    mt.customProgramCacheKey = () => 'pair-lines';
    const l = new THREE.LineSegments(g, mt);
    l.frustumCulled = false;
    this.scene.add(l);
    return l;
  }

  /** The surface on the card: the curve for the list, what to push by, and nothing for each corner.
   *  Returns whether the places moved. */
  private cardUpdate(s: EngineState, sm: ShapeMesh): boolean {
    const spread = s.spread as DotSpread, c = s.centre!, pair = sm.pair!;
    if (!sm.card) {
      sm.card = {
        on: false, g: numbersTexture(new Float32Array(sm.count), sm.NU + 1, sm.NV + 1, THREE.RedFormat), gFor: null, curve: makeProfile(),
        at: new Float32Array(sm.count * 3), stamp: new Uint32Array(sm.count), now: 0, lines: this.cardLines(sm),
      };
    }
    const C = sm.card, entering = !C.on;
    if (entering) {
      // the true shape and its normals in the mesh itself: the card pushes from there
      C.on = true;
      sm.pos.set(sm.base); sm.nrm.set(sm.baseN);
      sm.geom.getAttribute('position').needsUpdate = true;
      sm.geom.getAttribute('normal').needsUpdate = true;
      C.lines.visible = true;
      if (this.meshLines) { this.scene.remove(this.meshLines); this.meshLines.geometry.dispose(); this.meshLines = null; }
    }
    const F = ringFieldFor(sm.id, sm.us, sm.vs, c, sm.ring, spread);
    if (C.gFor !== F) { C.gFor = F; (C.g.image.data as unknown as Float32Array).set(sm.ring.d); C.g.needsUpdate = true; }
    const P = this.pairsFor;
    if (!(P && P.card && P.sm === sm && P.terms === s.terms && P.spread === spread && P.cu === c.u && P.cv === c.v)) {
      fillProfile(C.curve, s.terms, F.lo, F.hi);
      const { maxAbsX, maxAbsY, maxLen } = C.curve;
      this.pairsFor = { sm, terms: s.terms, spread, cu: c.u, cv: c.v, rowsSame: false, range: { maxAbsX, maxAbsY, maxLen }, card: true };
      this.pairDue = 'profile';
      this.pairSent = this.pairsFor;
    }
    const pf = this.pairsFor!, G = this.geomFor;
    const same = !entering && !!G && G.pairs === pf && G.relief === s.relief && G.size === s.reliefSize;
    this.geomFor = { pairs: pf, relief: s.relief, size: s.reliefSize, fu: s.fails.u, fv: s.fails.v };
    const amt = s.relief === 'none' ? 0 : s.reliefSize * RELIEF_STEP, lim = RELIEF_LIMIT[s.shapeId], held = RELIEF_AXIS_HOLD[s.shapeId];
    pair.push.set(amt === 0 ? 0 : s.relief === 'x' ? 1 : s.relief === 'y' ? 2 : 3, amt / lim, lim);
    pair.near.set(held?.[0] ?? 0, held?.[1] ?? 1);
    const moved = !same && (entering || amt !== 0 || this.lastAmt !== 0);
    this.lastAmt = amt;
    if (moved) {
      C.now++;
      const b = this.baseSphereOf(sm);
      sm.geom.boundingSphere = (sm.geom.boundingSphere ?? new THREE.Sphere()).set(b.center, b.radius + (amt === 0 ? 0 : lim * Math.tanh((amt * RELIEF_HOLD) / lim)));
      this.geomVersion++;
    }
    return moved;
  }

  /** The surface's corner k: the places it is in, worked out now if the card holds the surface. */
  private pairTmp = new Float64Array(2);
  private corner(k: number): Float32Array {
    const sm = this.sm!, C = sm.card;
    if (!C?.on) return sm.pos;
    if (C.stamp[k] !== C.now) {
      C.stamp[k] = C.now;
      const { base, baseN } = sm, q = k * 3, s = this.state!;
      let d = 0;
      if (s.relief !== 'none' && s.reliefSize !== 0) {
        profileAt(C.curve, sm.ring.d[k]!, this.pairTmp);
        d = reliefPushFast(RELIEF_LIMIT[sm.id], s.reliefSize, reliefValue(sm.id, s.relief, this.pairTmp[0]!, this.pairTmp[1]!, 1));
        if (RELIEF_AXIS_HOLD[sm.id]) d = reliefHeld(sm.id, d, Math.hypot(base[q]!, base[q + 1]!));
      }
      for (let c = 0; c < 3; c++) C.at[q + c] = base[q + c]! + baseN[q + c]! * d;
    }
    return C.at;
  }
  /** The pair stored at corner k, as drawn. */
  private pairAtCorner(k: number): { x: number; y: number } {
    const sm = this.sm!;
    if (!sm.card?.on) return { x: sm.sx[k]!, y: sm.sy[k]! };
    profileAt(sm.card.curve, sm.ring.d[k]!, this.pairTmp);
    return { x: this.pairTmp[0]!, y: this.pairTmp[1]! };
  }

  /** What the contour lines were last built from. */
  private contourFor: { pairs: object; q: string | null | undefined; gv: number } | null = null;

  private updateNow() {
    const sm = this.sm, s = this.state;
    if (!sm || !s) return;
    const { count, sx, sy, pos, nrm, texData, base, baseN, NU, NV } = sm;

    // 1. the stored pair at every vertex: one factor along each coordinate per term (grid.ts)
    // (when every row is the same, the range and the paint are worked out on the first row only)
    // (on Rings: d at each corner, then the profile F(d); SPEC 58.3)
    // (worked out again only when what they depend on changed: the mesh, the list, the spread or the
    // pin; a change of paint, of the four at once or of the lines alone keeps the pairs as they are)
    const spread = spreadOf(s);
    const onCard = this.cardCan(s, sm);
    this.renderer.domElement.dataset.surface = onCard ? 'card' : 'page';
    if (!onCard && sm.card?.on) {
      // back to the page: the pairs and the places are worked out here again
      sm.card.on = false; sm.card.lines.visible = false;
      sm.pair!.push.x = 0;
      this.pairsFor = null; this.geomFor = null;
    }
    const cardMoved = onCard && this.cardUpdate(s, sm);
    const cu = s.centre?.u ?? NaN, cv = s.centre?.v ?? NaN;
    const P = this.pairsFor;
    let rowsSame: boolean;
    if (P && P.sm === sm && P.terms === s.terms && P.spread === spread && Object.is(P.cu, cu) && Object.is(P.cv, cv)) rowsSame = P.rowsSame;
    else {
      rowsSame = s.centre && spread !== 'stripes' ? (sumRings(sm.id, s.terms, sm.us, sm.vs, s.centre, sx, sy, sm.ring, spread), false)
        : sumPatterns(sm.id, s.terms, sm.us, sm.vs, sx, sy, sm.scratch);
      this.pairsFor = { sm, terms: s.terms, spread, cu, cv, rowsSame, range: null, card: false };
    }
    const pf = this.pairsFor!;
    const W1 = NU + 1;
    this.fieldRows = rowsSame ? 1 : NV + 1;
    // where the shape joins up and the pairs join up across it too (s.fails: they do not)
    const joinU = sm.shape.u.wraps && !s.fails.u, joinV = sm.shape.v.wraps && !s.fails.v;

    // 2. relief: move along the true shape's normal by size × 0.11 × value, softly limited (the rule
    // is relief.ts's, the same functions the maths box writes out)
    const amt = s.relief === 'none' ? 0 : s.reliefSize * 0.11;
    const rel = s.relief === 'none' ? null : s.relief;
    let maxD = 0; // the most any point is pushed (for the bounding sphere below)
    // (the largest values: worked out once for the pairs, kept with them)
    if (!pf.range) {
      let maxAbsX = 0, maxAbsY = 0, maxLen2 = 0;
      const nRange = rowsSame ? W1 : count;
      // (on a mesh the card could hold: read off the same curve as there, so putting the contour lines
      // on or off does not change the scale by a hair)
      const f = sm.flat && this.cardField && spread !== 'stripes' ? sm.ring.field : null;
      // (the largest length from the largest length squared: one square root, not one a corner)
      for (let k = 0; !f && k < nRange; k++) {
        const x = sx[k]!, y = sy[k]!;
        const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, l2 = x * x + y * y;
        if (ax > maxAbsX) maxAbsX = ax;
        if (ay > maxAbsY) maxAbsY = ay;
        if (l2 > maxLen2) maxLen2 = l2;
      }
      if (f) { const { maxAbsX: x, maxAbsY: y, maxLen: l } = fillProfile(this.rangeCurve, s.terms, f.lo, f.hi); pf.range = { maxAbsX: x, maxAbsY: y, maxLen: l }; }
      else pf.range = { maxAbsX, maxAbsY, maxLen: Math.sqrt(maxLen2) };
    }
    const { maxAbsX, maxAbsY, maxLen } = pf.range;
    // the places are worked out again only when the pairs or the relief changed: a change of paint, of
    // the lines or of the four at once moves nothing
    const G = this.geomFor;
    const placesSame = onCard || !!G && G.pairs === pf && G.relief === s.relief && G.size === s.reliefSize && G.fu === s.fails.u && G.fv === s.fails.v;
    this.geomFor = { pairs: pf, relief: s.relief, size: s.reliefSize, fu: s.fails.u, fv: s.fails.v };
    if (placesSame) { /* the surface stays where it is */ } else if (sm.band && rel) {
      // The Möbius strip (SPEC 32): it has no up, so the surface is pushed out both ways by the same
      // amount, a band 2 × push thick. One push per position, used by both faces.
      const push = sm.push;
      const limB = RELIEF_LIMIT[s.shapeId];
      for (let k = 0; k < count; k++) push[k] = Math.abs(reliefPushFast(limB, s.reliefSize, reliefValue(s.shapeId, rel, sx[k]!, sy[k]!, maxLen)));
      // The last column and the first column, mirrored, are the same positions. Where they hold the
      // same value (everything that joins up) the two pushes are made equal to the last bit, so the
      // faces meet exactly; where they do not (2.3), the step is kept: that seam is true.
      for (let j = 0; j <= NV; j++) {
        const e = j * W1 + NU, b = (NV - j) * W1;
        if (Math.abs(push[e]! - push[b]!) < 1e-6) push[e] = push[b]!;
      }
      const off = count * 3;
      for (let k = 0; k < count; k++) {
        const d = push[k]!, q = k * 3;
        if (d > maxD) maxD = d;
        for (let c = 0; c < 3; c++) {
          pos[q + c] = base[q + c]! + baseN[q + c]! * d;
          pos[off + q + c] = base[q + c]! - baseN[q + c]! * d;
        }
      }
      // the rim's corners: each face's corner along the two edges
      const R = 2 * count;
      for (let e = 0; e < 2; e++) {
        const j = e ? NV : 0;
        for (let i = 0; i <= NU; i++) {
          const q = (j * W1 + i) * 3, r = (R + (e * W1 + i) * 2) * 3;
          for (let c = 0; c < 3; c++) { pos[r + c] = pos[q + c]!; pos[r + 3 + c] = pos[off + q + c]!; }
        }
      }
      bandNormals(pos, nrm, NU, NV, sm.shape.outward, joinU);
    } else {
      const held = RELIEF_AXIS_HOLD[s.shapeId];
      const lim = RELIEF_LIMIT[s.shapeId];
      // (relief Direction: each point's value kept for the upright wall, SPEC 55.1)
      const wv = rel === 'direction' && WALL_UPRIGHT ? wallValues(count) : null;
      // The usual case (relief x, y or length on a shape with no hold near an axis), written out in
      // one loop with no calls: the same rule as reliefValue and reliefPush (relief.ts), tanh from its
      // table. A run with relief on the finest mesh does this for 900,000 corners on every step.
      const plain = !!rel && amt !== 0 && rel !== 'direction' && !held;
      if (plain) {
        const K = (s.reliefSize * RELIEF_STEP) / lim, F = TANH_STEPS / TANH_TOP, T = TANH_TABLE;
        const mode = rel === 'x' ? 0 : rel === 'y' ? 1 : 2;
        for (let k = 0, q = 0; k < count; k++, q += 3) {
          const x = sx[k]!, y = sy[k]!;
          let val = mode === 0 ? x : mode === 1 ? y : Math.sqrt(x * x + y * y) - 1;
          if (val > RELIEF_HOLD) val = RELIEF_HOLD; else if (val < -RELIEF_HOLD) val = -RELIEF_HOLD;
          const a0 = K * val, a = a0 < 0 ? -a0 : a0;
          let t = 1;
          if (a < TANH_TOP) { const f = a * F, i = f | 0; t = T[i]! + (T[i + 1]! - T[i]!) * (f - i); }
          const m = lim * t, d = a0 < 0 ? -m : m;
          if (m > maxD) maxD = m;
          pos[q] = base[q]! + baseN[q]! * d;
          pos[q + 1] = base[q + 1]! + baseN[q + 1]! * d;
          pos[q + 2] = base[q + 2]! + baseN[q + 2]! * d;
        }
      }
      for (let k = 0; !plain && rel && amt !== 0 && k < count; k++) {
        const val = reliefValue(s.shapeId, rel, sx[k]!, sy[k]!, maxLen);
        if (wv) wv[k] = val;
        let d = reliefPushFast(lim, s.reliefSize, val);
        // held near the conoids' pole and the horn torus's point (relief.ts, SPEC 44.2)
        if (held) d = reliefHeld(s.shapeId, d, Math.hypot(base[k * 3]!, base[k * 3 + 1]!));
        if (d > maxD) maxD = d; else if (-d > maxD) maxD = -d;
        pos[k * 3] = base[k * 3]! + baseN[k * 3]! * d;
        pos[k * 3 + 1] = base[k * 3 + 1]! + baseN[k * 3 + 1]! * d;
        pos[k * 3 + 2] = base[k * 3 + 2]! + baseN[k * 3 + 2]! * d;
      }
      // relief Direction (SPEC 55): where the shape joins up and the pairs join up too, the first and
      // the last column (row) are the same positions, so they take the same height: no tear (rounding
      // could put one at 0° and the other just under 360°). Where the pairs do not join up (a number
      // that is not whole) the two sides keep their own heights: that seam is true.
      if (rel === 'direction' && amt !== 0) {
        const cp = (a: number, b: number) => { pos[b * 3] = pos[a * 3]!; pos[b * 3 + 1] = pos[a * 3 + 1]!; pos[b * 3 + 2] = pos[a * 3 + 2]!; };
        if (joinU) for (let j = 0; j <= NV; j++) cp(j * W1, j * W1 + NU);
        if (joinV) for (let i = 0; i <= NU; i++) cp(i, NV * W1 + i);
        // SPEC 55.1: the wall upright, its top and foot on the 0° line (wall.ts)
        if (WALL_UPRIGHT) standWall(s.shapeId, s.reliefSize, joinU, joinV, sx, sy, base, baseN, pos, NU, NV);
      }
    }
    // With relief off the surface is the true shape: positions and normals are left alone (and not sent
    // to the graphics card again) unless relief was on before.
    const moved = !placesSame && (amt !== 0 || this.lastAmt !== 0);
    if (placesSame) { /* nothing moved */ } else if (amt === 0 && this.lastAmt !== 0) { pos.set(base); nrm.set(baseN); }
    else if (amt !== 0 && !sm.band) {
      // (across a seam the pairs do not join, the normals are one-sided: the two sides are apart)
      const join = { u: joinU, v: joinV };
      if (sm.flat) lineNormals(pos, nrm, NU, NV, sm.shape, sm.lineCols, sm.lineRows, join);
      else gridNormals(pos, nrm, NU, NV, sm.shape, true, join);
    }
    this.lastAmt = amt;
    this.placesMoved = moved || cardMoved;

    // 3. paint, from the colour maps the colour bar shows
    const sc = { sX: Math.max(1, maxAbsX), sY: Math.max(1, maxAbsY), sL: Math.max(1, maxLen) };
    // multiplicity paints no picture: a plain pale surface, with the lines laid on it (buildMarkLines)
    const multi = s.paint === 'multiplicity' && !s.quad;
    const which = s.quad ? [0, 1, 2, 3] : multi ? [] : [Math.max(0, QUAD_PAINTS.indexOf(s.paint as PairPaint))];
    if (sm.pair) {
      // on the card: it is sent the pair itself (every row, so the card's smaller copies of the
      // picture average true numbers) and the scales
      // (every row is in sx and sy already: sumPatterns copies a row that every row shares itself)
      // (sent again only when the pairs are new: a change of paint changes only what the card does
      // with them; pairs worked out while Multiplicity showed no picture are sent on the way back)
      if (which.length) {
        sm.pair.scale.set(sc.sX, sc.sY, sc.sL);
        if (this.pairSent !== pf) { sm.pair.x.needsUpdate = true; sm.pair.y.needsUpdate = true; this.pairDue = 'pack'; this.pairSent = pf; }
      }
    } else for (const q of which) {
      const data = texData[q]!;
      paintInto(QUAD_PAINTS[q]!, sx, sy, rowsSame ? W1 : count, sc, data);
      if (rowsSame) for (let j = 1; j <= NV; j++) data.copyWithin(j * W1 * 4, 0, W1 * 4);
      sm.texs[q]!.needsUpdate = true;
    }
    this.single = multi ? PALE : which[0]!;
    // the grey mesh lines step back under the coloured lines (they still carry the form)
    // and further while Contours is on, so the contour lines are plainly not mesh lines (SPEC 53.6)
    this.matMeshLine.opacity = s.contours ? 0.12 : multi ? 0.16 : 0.3;
    if (sm.card) (sm.card.lines.material as THREE.LineBasicMaterial).opacity = this.matMeshLine.opacity;

    const g = sm.geom;
    if (!onCard && (moved || !g.boundingSphere)) {
      (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      if (!sm.flat) (g.getAttribute('normal') as THREE.BufferAttribute).needsUpdate = true;
      // with relief, a sphere round the true shape grown by the most any point moved holds the whole
      // surface (no pass over every point, which a run with relief would make every step); the
      // upright wall (relief Direction) can stand further out, so it is measured
      if (amt !== 0 && !(rel === 'direction' && WALL_UPRIGHT)) {
        const b = this.baseSphereOf(sm);
        g.boundingSphere = (g.boundingSphere ?? new THREE.Sphere()).set(b.center, b.radius + maxD);
      } else g.computeBoundingSphere();
      this.geomVersion++;
    }
    this.labelsDirty = true;

    this.buildLines(amt !== 0, moved);
    this.buildMarkLines(moved || cardMoved);
    // (the contour lines lie on the surface and read the pairs: built again only when either changed,
    // or the lines asked for)
    const C = this.contourFor;
    if (!C || C.pairs !== pf || C.q !== s.contours || C.gv !== this.geomVersion) {
      this.contourFor = { pairs: pf, q: s.contours, gv: this.geomVersion };
      this.buildContours(sc);
    }
    this.setNote(this.noteFor(s));
    this.placeShapeLabels();
    this.onRange?.({ maxAbsX, maxAbsY, maxLen });
    this.invalidate();
  }

  /** The bounding sphere of the true shape (no relief), once for each shape as it is built. */
  private baseSpheres = new WeakMap<object, THREE.Sphere>();
  private baseSphereOf(sm: NonNullable<ShapeEngine['sm']>): THREE.Sphere {
    let s = this.baseSpheres.get(sm);
    if (!s) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(sm.base, 3));
      g.computeBoundingSphere();
      s = g.boundingSphere!.clone();
      g.dispose();
      this.baseSpheres.set(sm, s);
    }
    return s;
  }

  /** The one plain line shown on the figure when something in the shape cannot be drawn truthfully. */
  private noteFor(s: EngineState): string | null {
    const out: string[] = [];
    const spread = spreadOf(s);
    const sz = meshSize(s.shapeId, s.terms, spread);
    if (sz.shortU || sz.shortV) {
      const n = sz.shortU ? sz.cyclesU : sz.cyclesV;
      out.push(spread !== 'stripes'
        ? `A number here makes about ${Math.round(n)} ${SPREAD_WORDS[spread].marks} across this ${SHAPES[s.shapeId].noun}, more than this picture has steps for: the surface would show fewer, so it is not to be trusted.`
        : `A pattern here goes round ${n} times, more than this picture has steps for: the surface would show a slower pattern, so it is not to be trusted.`);
    }
    // (lines spaced wider than usual: the key says the spacing in use, once. The sentence that used to
    // say it again here showed on the opening list once the lines were fat; SPEC 38: no small print)
    // (a standing wave under direction lines: the key says it, once; SPEC 53)
    // relief has no "up" to push along on a one-sided surface: the strip is drawn as a band (SPEC 32)
    if (isBand(s)) out.push('This strip has one side, so it has no up or down: relief makes it thick instead, the same on both faces.');
    return out.length ? out.join(' ') : null;
  }

  private setNote(text: string | null) {
    if (text === this.note) return;
    this.note = text;
    this.onNote?.(text);
  }

  /** The thin coordinate lines on the surface, the grey wire mesh of the true shape when relief is on,
   *  and the red seam where the pairs do not join up. */
  private buildLines(reliefOn: boolean, moved = true) {
    const sm = this.sm!, s = this.state!;
    const { NU, NV, pos, nrm, base, baseN, lineCols, lineRows, shape } = sm;
    const W = NU + 1;
    // a row that is a single point (a pole, the centre) is not a line
    const pitVs = pitsOf(shape).map((p) => p.v);
    const pointRow0 = pitVs.includes(shape.v.min), pointRowN = pitVs.includes(shape.v.max);
    // (written straight into one array of the size needed: a run with relief makes these every step)
    const cols = lineCols.filter((i) => !(shape.u.wraps && i === NU)); // i = NU: the same line as i = 0
    const rows = lineRows.filter((j) => !(shape.v.wraps && j === NV) && !((pointRow0 && j === 0) || (pointRowN && j === NV)));
    const segs = (P: Float32Array, N: Float32Array, lift: number, P2?: Float32Array, N2?: Float32Array): Float32Array => {
      const one = (cols.length * NV + rows.length * NU) * 6;
      const out = new Float32Array(P2 && N2 ? 2 * one : one);
      let o = 0;
      const face = (Q: Float32Array, M: Float32Array) => {
        const put = (k: number) => { const q = k * 3; out[o++] = Q[q]! + M[q]! * lift; out[o++] = Q[q + 1]! + M[q + 1]! * lift; out[o++] = Q[q + 2]! + M[q + 2]! * lift; };
        for (const i of cols) for (let j = 0; j < NV; j++) { put(j * W + i); put((j + 1) * W + i); }
        for (const j of rows) for (let i = 0; i < NU; i++) { put(j * W + i); put(j * W + i + 1); }
      };
      // a band (SPEC 32): the same lines on its second face too
      if (P2 && N2) face(P2, N2);
      face(P, N);
      return out;
    };
    const set = (cur: THREE.LineSegments | null, data: Float32Array, mat: THREE.Material) => {
      // the same number of lines: the same geometry, its places written again (a run's step)
      const a = cur?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (cur && a && a.array.length === data.length && cur.material === mat) {
        (a.array as Float32Array).set(data);
        a.needsUpdate = true;
        cur.geometry.boundingSphere = null;
        return cur;
      }
      if (cur) { cur.geometry.dispose(); this.scene.remove(cur); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data, 3));
      const l = new THREE.LineSegments(g, mat);
      this.scene.add(l);
      return l;
    };
    // the mesh lines follow the surface: rebuilt only when it moved
    const band = sm.band;
    /** A band's mesh lines: both faces, and each angle's line carried on across the rim. */
    const bandSegs = (): Float32Array => {
      const faces = segs(pos, nrm, 0.002, sm.posB, sm.nrmB);
      const cols = lineCols.filter((i) => i !== NU); // the rim at 360° is the rim at 0° on the other edge
      const out = new Float32Array(faces.length + cols.length * 2 * 6);
      out.set(faces);
      let o = faces.length;
      for (const i of cols) {
        for (let e = 0; e < 2; e++) {
          const r = (2 * sm.count + (e * W + i) * 2) * 3;
          for (let c = 0; c < 6; c++) out[o++] = pos[r + c]! + nrm[r + c]! * 0.002;
        }
      }
      return out;
    };
    // relief Direction with the wall stood up (SPEC 55.1): the lines through the places before the move,
    // each climbing the wall on the 0° line (wall.ts)
    const wallEdges = () => {
      const e: number[] = [];
      for (const i of lineCols) if (!(shape.u.wraps && i === NU)) for (let j = 0; j < NV; j++) e.push(j * W + i, (j + 1) * W + i);
      for (const j of lineRows) if (!(shape.v.wraps && j === NV) && !((pointRow0 && j === 0) || (pointRowN && j === NV))) for (let i = 0; i < NU; i++) e.push(j * W + i, j * W + i + 1);
      return e;
    };
    const wallLines = !band && reliefOn && WALL_UPRIGHT && s.relief === 'direction' ? wallMeshSegs(wallEdges(), NU, NV, nrm, 0.002, base, baseN, s.shapeId, s.reliefSize) : null;
    if (!sm.card?.on && (moved || !this.meshLines)) this.meshLines = set(this.meshLines, band ? bandSegs() : wallLines ?? segs(pos, nrm, 0.002), this.matMeshLine);
    // the grey mesh of the true shape: on a band it is inside, so it is not drawn (SPEC 32)
    // (the true shape does not move: made once for the shape as it is built)
    if (reliefOn && !band && !this.wire) this.wire = set(this.wire, segs(base, baseN, 0.001), this.matWire);
    else if (this.wire && (!reliefOn || band)) { this.scene.remove(this.wire); this.wire.geometry.dispose(); this.wire = null; }

    clearGroup(this.seams);
    const tube = (ks: number[], closed: boolean, P = pos, N = nrm) => {
      if (P === pos && sm.card?.on) { for (const k of ks) this.corner(k); P = sm.card.at; }
      const pts = ks.map((k) => new THREE.Vector3(
        P[k * 3]! + N[k * 3]! * 0.012, P[k * 3 + 1]! + N[k * 3 + 1]! * 0.012, P[k * 3 + 2]! + N[k * 3 + 2]! * 0.012,
      ));
      const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
      this.seams.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(400, pts.length * 2), 0.014, 8, closed), this.matSeam));
    };
    if (shape.u.wraps && s.fails.u) {
      const ks: number[] = [];
      for (let j = 0; j <= NV; j++) ks.push(j * W);
      if (shape.v.wraps) ks.pop();
      tube(ks, shape.v.wraps);
      // a band: the 0° line on the second face as well (the first face's 360° side meets it there)
      if (band) tube(ks, false, sm.posB, sm.nrmB);
    }
    if (shape.v.wraps && s.fails.v) {
      const ks: number[] = [];
      for (let i = 0; i < NU; i++) ks.push(i);
      tube(ks, true);
    }
  }

  private clearMarkLines() {
    for (const c of [...this.markGroup.children]) {
      this.markGroup.remove(c);
      const l = c as LineSegments2;
      l.geometry.dispose();
      (l.material as LineMaterial).dispose();
    }
    this.markBuilt = null;
  }

  /**
   * Paint "multiplicity" (SPEC 27.1): one line on the surface for each place where a pattern stores
   * (1, 0), exactly where it is (a place at 360°/7 is not rounded to the mesh: each point of the line
   * is blended between the two mesh columns either side). One set of lines per count, coloured by the
   * count, larger counts drawn later, a little heavier and a hair further off the surface, so where
   * lines run together the larger counts are on top. Built only when the set of patterns or the mesh
   * changes; when the surface moves (relief, an ease) the same lines are laid on it again in place.
   */
  private buildMarkLines(moved: boolean) {
    const sm = this.sm, s = this.state;
    const set = s && s.paint === 'multiplicity' && !s.quad ? s.marks : null;
    if (!sm || !set || (!set.places.length && !set.dots.length)) {
      if (this.markBuilt || this.markGroup.children.length) this.clearMarkLines();
      this.placeStartLabels(null);
      return;
    }
    const b = this.markBuilt;
    if (b && b.set === set && b.sm === sm) {
      if (!moved) return;
      this.layMarks(b);
      for (const c of this.markGroup.children) {
        const at = (c as LineSegments2).geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
        at.data.needsUpdate = true;
      }
      this.placeStartLabels(set);
      return;
    }
    this.clearMarkLines();
    // one group per count; the start / end place (every pattern is there, whatever the list) is its own
    // group, key 0, drawn first, plain grey and no heavier than a count-1 line, off the colour scale
    const byCount = new Map<number, number[]>();
    for (const p of set.places) {
      const c = isStartEnd(p.f) ? 0 : p.ns.length;
      let a = byCount.get(c);
      if (!a) byCount.set(c, (a = []));
      a.push(p.t);
    }
    const counts = [...byCount.keys()].sort((x, y) => x - y);
    const max = set.lineMax;
    const many = set.places.length > MANY_LINES;
    // the rows each line passes through: every mesh row, or every second one with very many lines
    // (the chord is still well inside the lines' lift off the surface)
    const NV = sm.NV;
    const step = set.places.length * NV > 60000 ? 2 : 1;
    const rows: number[] = [];
    for (let j = 0; j < NV; j += step) rows.push(j);
    rows.push(NV);
    // the half numbers' points (the Möbius strip): one ring of RING_SEGS pieces each, by count
    const dotBy = new Map<number, { t: number; edge: 0 | 1 }[]>();
    for (const d of set.dots) {
      const c = isStartEnd(d.f) ? 0 : d.count; // the half numbers' ring at 0°: the start / end too
      let a = dotBy.get(c);
      if (!a) dotBy.set(c, (a = []));
      a.push({ t: d.t, edge: d.edge });
    }
    const dotCounts = [...dotBy.keys()].sort((x, y) => x - y);
    // a band (SPEC 32): every line and ring on both faces
    const faces = sm.band ? 2 : 1;
    const grey = new THREE.Color(START_END_CSS);
    const colourOf = (c: number) => {
      if (c === 0) return grey;
      const rgb = marksRGB(c, max);
      return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
    };
    const built = {
      set, sm, rows,
      places: counts.map((c) => byCount.get(c)!),
      // (and on a band, each line carried on across the rim at both edges)
      pos: counts.map((c) => new Float32Array(byCount.get(c)!.length * ((rows.length - 1) * 6 * faces + (sm.band ? 12 : 0)))),
      lifts: counts.map((c) => 0.003 + (c ? 0.003 * countPos(c, max) : 0)),
      dots: dotCounts.map((c) => ({ at: dotBy.get(c)!, pos: new Float32Array(dotBy.get(c)!.length * RING_SEGS * 6 * faces), lift: 0.008 + (c ? 0.003 * countPos(c, max) : 0) })),
    };
    this.layMarks(built);
    dotCounts.forEach((c, k) => {
      const g = new LineSegmentsGeometry();
      g.setPositions(built.dots[k]!.pos);
      const mat = new LineMaterial({ color: colourOf(c), linewidth: 3 });
      mat.resolution.set(this.w, this.h);
      const l = new LineSegments2(g, mat);
      l.frustumCulled = false;
      l.renderOrder = 1 + counts.length + k;
      this.markGroup.add(l);
    });
    counts.forEach((c, k) => {
      const g = new LineSegmentsGeometry();
      g.setPositions(built.pos[k]!);
      const faint = many && c === 1;
      const mat = new LineMaterial({
        color: colourOf(c),
        // the start / end line: the thinnest count-1 width (1 when the count-1 lines are faint)
        linewidth: c === 0 ? (many ? 1 : 1.4) : faint ? 1 : 1.4 + 1.4 * countPos(c, max),
        transparent: faint, opacity: faint ? 0.45 : 1,
      });
      mat.resolution.set(this.w, this.h);
      const l = new LineSegments2(g, mat);
      l.frustumCulled = false;
      l.renderOrder = 1 + k;
      this.markGroup.add(l);
    });
    this.markBuilt = built;
    this.placeStartLabels(set);
  }

  /** The start / end line's name: its words for this shape and list, and the places along the line where
   *  it may sit (on a band, on both faces). Null hides it. */
  private placeStartLabels(set: MarkSet | null) {
    const sm = this.sm;
    const texts = sm && set ? startEndLabels(sm.shape, set) : [];
    this.labelsDirty = true;
    for (const s of this.startLabs) {
      const w = texts.find((x) => x.end === s.end);
      s.l.shown = !!w;
      s.l.el.hidden = !w;
      if (!w || !sm || !set) { s.cands = []; continue; }
      // a name in two parts (the Möbius strip's, with half numbers) on two lines, so it fits beside its line
      const text = w.text.replace('; ', ';\n');
      if (s.l.el.textContent !== text) {
        s.l.el.textContent = text;
        s.l.el.style.whiteSpace = text.includes('\n') ? 'pre-line' : '';
      }
      const { u, v } = sm.shape;
      const at = s.end ? u.max : u.min;
      // with no line at all (only the half numbers' ring on the Möbius strip), by the ring on the edge s = 1
      const line = set.places.some((p) => isStartEnd(p.f));
      const fs = line ? START_END_AT : [1];
      s.cands = fs.map((f) => {
        const vv = v.min + (v.max - v.min) * f;
        const pos = this.surfaceAt(at, vv, 0.03);
        const nrm = this.normalAt(at, vv, new THREE.Vector3());
        // on a band, the same place on its second face; else the same place lifted off the other side,
        // so the name is in sight whichever side of the surface is turned toward the viewer (the
        // Möbius strip with relief None shows both, being one-sided)
        return { pos, nrm, alt: sm.band ? this.surfaceAt(at, vv, 0.03, undefined, 1) : this.surfaceAt(at, vv, -0.03) };
      });
    }
  }

  /** Lay the multiplicity lines on the surface as it is now (into their own buffers). */
  private layMarks(b: NonNullable<ShapeEngine['markBuilt']>) {
    // a band (SPEC 32): the first face, then the second (its corners, its outward normal), into the
    // second half of each buffer
    this.layMarksOn(b, b.sm.pos, b.sm.baseN, 0);
    if (!b.sm.band) return;
    this.layMarksOn(b, b.sm.posB, b.sm.negN, 1);
    // then across the rim, so each line goes all the way round the band's edge
    for (let g = 0; g < b.places.length; g++) {
      const ts = b.places[g]!;
      let o = 2 * ts.length * (b.rows.length - 1) * 6;
      for (const t of ts) for (let e = 0; e < 2; e++) o = this.rimAcross(t * b.sm.NU, e, b.lifts[g]!, b.pos[g]!, o);
    }
  }

  private layMarksOn(b: NonNullable<ShapeEngine['markBuilt']>, P: Float32Array, N: Float32Array, face: number) {
    const { NU } = b.sm;
    const W = NU + 1, rows = b.rows;
    for (let g = 0; g < b.places.length; g++) {
      const ts = b.places[g]!, out = b.pos[g]!, lift = b.lifts[g]!;
      let o = face * ts.length * (rows.length - 1) * 6;
      for (const t of ts) {
        const fi = t * NU;
        const i0 = Math.min(NU - 1, Math.floor(fi)), a = fi - i0, a1 = 1 - a;
        let px = 0, py = 0, pz = 0;
        for (let r = 0; r < rows.length; r++) {
          const k0 = (rows[r]! * W + i0) * 3, k1 = k0 + 3;
          const nx = N[k0]! * a1 + N[k1]! * a, ny = N[k0 + 1]! * a1 + N[k1 + 1]! * a, nz = N[k0 + 2]! * a1 + N[k1 + 2]! * a;
          const nl = lift / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          const x = P[k0]! * a1 + P[k1]! * a + nx * nl, y = P[k0 + 1]! * a1 + P[k1 + 1]! * a + ny * nl, z = P[k0 + 2]! * a1 + P[k1 + 2]! * a + nz * nl;
          if (r > 0) { out[o++] = px; out[o++] = py; out[o++] = pz; out[o++] = x; out[o++] = y; out[o++] = z; }
          px = x; py = y; pz = z;
        }
      }
    }
    // the half numbers' points: a small ring round each, in the surface's own plane there
    const NV = b.sm.NV;
    for (const g of b.dots) {
      let o = face * g.at.length * RING_SEGS * 6;
      const out = g.pos;
      for (const d of g.at) {
        const fi = d.t * NU;
        const i0 = Math.min(NU - 1, Math.floor(fi)), a = fi - i0, a1 = 1 - a;
        const j = d.edge === 1 ? NV : 0, jIn = d.edge === 1 ? NV - 1 : 1;
        const k0 = (j * W + i0) * 3, k1 = k0 + 3, kIn = (jIn * W + i0) * 3;
        const cx = P[k0]! * a1 + P[k1]! * a, cy = P[k0 + 1]! * a1 + P[k1 + 1]! * a, cz = P[k0 + 2]! * a1 + P[k1 + 2]! * a;
        let ux = P[k1]! - P[k0]!, uy = P[k1 + 1]! - P[k0 + 1]!, uz = P[k1 + 2]! - P[k0 + 2]!;
        let ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        let wx = P[kIn]! - P[k0]!, wy = P[kIn + 1]! - P[k0 + 1]!, wz = P[kIn + 2]! - P[k0 + 2]!;
        const dot = wx * ux + wy * uy + wz * uz;
        wx -= dot * ux; wy -= dot * uy; wz -= dot * uz;
        ul = Math.hypot(wx, wy, wz) || 1; wx /= ul; wy /= ul; wz /= ul;
        const nx = N[k0]! * a1 + N[k1]! * a, ny = N[k0 + 1]! * a1 + N[k1 + 1]! * a, nz = N[k0 + 2]! * a1 + N[k1 + 2]! * a;
        const nl = g.lift / (Math.hypot(nx, ny, nz) || 1);
        const R = 0.05;
        let qx = 0, qy = 0, qz = 0;
        for (let q = 0; q <= RING_SEGS; q++) {
          const th = (2 * Math.PI * q) / RING_SEGS, c = Math.cos(th) * R, s = Math.sin(th) * R;
          const x = cx + nx * nl + c * ux + s * wx, y = cy + ny * nl + c * uy + s * wy, z = cz + nz * nl + c * uz + s * wz;
          if (q > 0) { out[o++] = qx; out[o++] = qy; out[o++] = qz; out[o++] = x; out[o++] = y; out[o++] = z; }
          qx = x; qy = y; qz = z;
        }
      }
    }
  }

  /** The degree scales (rings) and distance rulers laid on the shape, with their numbers and names. */
  private buildScales() {
    this.labelsDirty = true;
    const sm = this.sm, s = this.state;
    if (!sm || !s) return;
    clearGroup(this.scaleGroup);
    for (const l of this.shapeLabels) l.el.remove();
    this.shapeLabels = [];
    const o = 0.1 + (s.relief !== 'none' ? RELIEF_LIMIT[s.shapeId] * 0.8 : 0);
    this.scales = scalesFor(sm.shape, o);
    for (const sc of this.scales) {
      const c = sc.coord === 'u' ? sm.shape.u : sm.shape.v;
      const pts: THREE.Vector3[] = [];
      const n = 180;
      for (let q = 0; q <= n; q++) pts.push(new THREE.Vector3(...sc.at(c.min + ((c.max - c.min) * q) / n)));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      this.scaleGroup.add(new THREE.Line(g, this.matAxis));
      const tk: number[] = [];
      for (const w of sc.ticks) {
        const a = sc.at(w), d = sc.out(w);
        const big = sc.numbers.some((x) => Math.abs(x - w) < 1e-6);
        const L = big ? 0.06 : 0.035;
        tk.push(a[0], a[1], a[2], a[0] + d[0] * L, a[1] + d[1] * L, a[2] + d[2] * L);
      }
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tk), 3));
      this.scaleGroup.add(new THREE.LineSegments(tg, this.matAxis));
      const mk = (text: string, cls: string, at: V3, align: Align, yields: boolean) => {
        const el = document.createElement('div');
        el.className = cls;
        el.textContent = text;
        this.layer.appendChild(el);
        const l: Label = { el, pos: new THREE.Vector3(...at), align, shown: true, test: true, yields, optional: true };
        this.shapeLabels.push(l);
      };
      for (const w of sc.numbers) {
        const a = sc.at(w), d = sc.out(w);
        mk(scaleText(w, c.unit), 'lbl lbl-tick', [a[0] + d[0] * 0.13, a[1] + d[1] * 0.13, a[2] + d[2] * 0.13], 'center', true);
      }
      const a = sc.at(sc.nameAt), d = sc.out(sc.nameAt);
      mk(sc.name, 'lbl lbl-scale', [a[0] + d[0] * 0.15, a[1] + d[1] * 0.15, a[2] + d[2] * 0.15], 'center', true);
    }
    this.invalidate();
  }

  /** The contour lines' fat-line pieces (SPEC 53.6), removed and freed. */
  private clearContourLines() {
    for (const c of [...this.contourGroup.children]) {
      this.contourGroup.remove(c);
      const l = c as LineSegments2;
      l.geometry.dispose();
      (l.material as LineMaterial).dispose();
    }
    if (this.floorLines) { this.scene.remove(this.floorLines); this.floorLines.geometry.dispose(); }
    this.floorLines = null;
  }

  /** Lines of the chosen quantity on the surface, a few labelled, and for the flat shapes the same map
   *  on the floor under the surface. Level lines of x, y or length every 0.25 (the 0 line or the length
   *  1 line heavier); lines of equal direction every 30° (the 0° line heavier; SPEC 53). Drawn as fat
   *  lines, a dark line on a pale casing, so they are plainly not mesh lines on any paint. Rebuilt only
   *  when the surface or the quantity changes (update), never per frame. */
  private buildContours(sc: { sX: number; sY: number; sL: number }) {
    const sm = this.sm!, s = this.state!;
    this.clearContourLines();
    for (const l of this.contourLabels) { l.shown = false; l.el.hidden = true; }
    this.contourWide = null;
    this.dirOneLine = false;
    const q = s.contours;
    this.onContours?.(null);
    if (!q) return;
    const { count, sx, sy, NU, NV, pos, baseN, base } = sm;
    // each line to draw: its segments on the grid, its name, heavier or not, its colour on the floor
    const sets: { seg: Float64Array; name: string; heavy: boolean; rgb: readonly number[] }[] = [];
    if (q === 'direction') {
      // a standing wave (every pair on one line through (0, 0)) has only two directions: no lines
      // (and one direction, or none at all, has none either: each is said apart, core/contour.ts)
      const kind = directionKind(sx, sy, count);
      if (kind !== null) { this.dirOneLine = true; this.onContours?.(kind); return; }
      const step = directionStep(sx, sy, NU, NV, CONTOUR_LINES);
      this.contourWide = step !== 30 ? { step, base: 30 } : null;
      this.onContours?.(step);
      const one = new Uint8Array(4);
      for (let d = 0; d < 360; d += step) {
        const seg = directionSegments(sx, sy, NU, NV, d);
        if (!seg.length) continue;
        // on the floor, in the colour the paint gives that direction
        paintInto('direction', new Float32Array([Math.cos(d * D2R)]), new Float32Array([Math.sin(d * D2R)]), 1, sc, one);
        sets.push({ seg, name: `${d}°`, heavy: d === 0, rgb: [one[0]!, one[1]!, one[2]!] });
      }
    } else {
      const field = new Float64Array(count);
      let min = Infinity, max = -Infinity;
      for (let k = 0; k < count; k++) {
        const v = q === 'x' ? sx[k]! : q === 'y' ? sy[k]! : Math.hypot(sx[k]!, sy[k]!);
        field[k] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      // the same everywhere: no lines (on a spread round the pin the pairs are read from a table, each
      // off by up to its err, so a length the same everywhere comes out a hair uneven)
      const slack = spreadOf(s) !== 'stripes' && s.centre ? sm.ring.table.err : 0;
      if (isFlatField(min, max, slack)) { this.onContours?.(0); return; }
      // With fast patterns the lines crowd: past CONTOUR_LINES lines across the busiest row or column the
      // spacing doubles (as contourStep does for a wide range), so no line is finer than the screen shows.
      let step = contourStep(min, max);
      const step0 = step;
      while (contourCrossings(field, NU, NV, step) > CONTOUR_LINES && step < (max - min)) step *= 2;
      this.contourWide = step !== step0 ? { step, base: step0 } : null;
      this.onContours?.(step);
      const heavyAt = q === 'length' ? 1 : 0;
      for (const lv of contourLevels(min, max, step)) {
        const seg = contourSegments(field, NU, NV, lv);
        if (!seg.length) continue;
        const rgb = q === 'length' ? sequentialRGB(lv / sc.sL) : divergingRGB(lv / (q === 'x' ? sc.sX : sc.sY));
        sets.push({ seg, name: String(lv).replace('-', '−'), heavy: Math.abs(lv - heavyAt) < 1e-9, rgb });
      }
    }
    const W = NU + 1;
    // a point on the grid at fractional (fi, fj): blend the four grid points round it
    const at = (P: Float32Array, N: Float32Array, fi: number, fj: number, lift: number, out: number[]) => {
      const i0 = Math.min(NU - 1, Math.floor(fi)), j0 = Math.min(NV - 1, Math.floor(fj));
      const a = fi - i0, b = fj - j0;
      const ks = [j0 * W + i0, j0 * W + i0 + 1, (j0 + 1) * W + i0, (j0 + 1) * W + i0 + 1];
      const ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
      let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
      for (let t = 0; t < 4; t++) {
        const k = ks[t]! * 3, w = ws[t]!;
        x += P[k]! * w; y += P[k + 1]! * w; z += P[k + 2]! * w;
        nx += N[k]! * w; ny += N[k + 1]! * w; nz += N[k + 2]! * w;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      out.push(x + (nx / nl) * lift, y + (ny / nl) * lift, z + (nz / nl) * lift);
    };
    const flat = overFloor(sm.shape);
    const floorZ = -sm.box[2];
    const thin: number[] = [], heavy: number[] = [], floor: number[] = [], floorCol: number[] = [];
    const labelAt: { name: string; heavy: boolean; p: number[] }[] = [];
    // relief Direction (SPEC 55): the 0° line lies in the wall; see ZERO_ON_WALL
    // (on the Möbius strip the wall is a step in the band's thickness: the 0° line is not drawn on it)
    const wall = q === 'direction' && s.relief === 'direction' && s.reliefSize > 0;
    const top = wall ? reliefPush(s.shapeId, s.reliefSize, 1) : 0;
    const held = RELIEF_AXIS_HOLD[s.shapeId];
    // a point on the grid at the top of the wall: on the true shape, pushed by the push of value 1
    const atTop = (fi: number, fj: number, lift: number, out: number[]) => {
      const p0: number[] = [];
      at(base, baseN, fi, fj, 0, p0);
      const nn: number[] = [];
      at(baseN, baseN, fi, fj, 0, nn);
      const l = Math.hypot(nn[0]!, nn[1]!, nn[2]!) || 1;
      const d = (held ? reliefHeld(s.shapeId, top, Math.hypot(p0[0]!, p0[1]!)) : top) + lift;
      out.push(p0[0]! + (nn[0]! / l) * d, p0[1]! + (nn[1]! / l) * d, p0[2]! + (nn[2]! / l) * d);
    };
    for (const { seg, name, heavy: isHeavy, rgb } of sets) {
      const dst = isHeavy ? heavy : thin;
      const onWall = wall && isHeavy;
      for (let k = 0; k < seg.length; k += 4) {
        if (onWall) {
          if (ZERO_ON_WALL === 'b' && !sm.band) { atTop(seg[k]!, seg[k + 1]!, 0.004, dst); atTop(seg[k + 2]!, seg[k + 3]!, 0.004, dst); }
          continue;
        }
        at(pos, baseN, seg[k]!, seg[k + 1]!, 0.004, dst);
        at(pos, baseN, seg[k + 2]!, seg[k + 3]!, 0.004, dst);
        // a band (SPEC 32): the same line on the second face
        if (sm.band) {
          at(sm.posB, sm.negN, seg[k]!, seg[k + 1]!, 0.004, dst);
          at(sm.posB, sm.negN, seg[k + 2]!, seg[k + 3]!, 0.004, dst);
          // where the line meets an edge it carries on straight across the rim (the value is the same
          // all across the rim: it is the edge's own value)
          for (const q of [k, k + 2]) {
            const fj = seg[q + 1]!;
            if (fj === 0 || fj === NV) this.rimAcross(seg[q]!, fj === 0 ? 0 : 1, 0.004, dst, dst.length);
          }
        }
      }
      if (flat) {
        const c = [LIN[rgb[0]!]!, LIN[rgb[1]!]!, LIN[rgb[2]!]!];
        for (let k = 0; k < seg.length; k += 4) {
          const p0: number[] = [], p1: number[] = [];
          at(base, baseN, seg[k]!, seg[k + 1]!, 0, p0);
          at(base, baseN, seg[k + 2]!, seg[k + 3]!, 0, p1);
          floor.push(p0[0]!, p0[1]!, floorZ, p1[0]!, p1[1]!, floorZ);
          floorCol.push(...c, ...c);
        }
      }
      const mid = Math.floor(seg.length / 8) * 4;
      const lp: number[] = [];
      const mi = (seg[mid]! + seg[mid + 2]!) / 2, mj = (seg[mid + 1]! + seg[mid + 3]!) / 2;
      if (onWall && !sm.band) atTop(mi, mj, 0.03, lp); else at(pos, baseN, mi, mj, 0.03, lp);
      // on a band the label also has its place on the second face, and the first face's normal there
      if (sm.band) { at(sm.posB, sm.negN, mi, mj, 0.03, lp); at(baseN, baseN, mi, mj, 0, lp); }
      labelAt.push({ name, heavy: isHeavy, p: lp });
    }
    // fat lines (the classes overlay.ts uses): every casing first, then every dark line on top
    const fat = (data: number[], width: number, colour: string, order: number) => {
      const g = new LineSegmentsGeometry();
      g.setPositions(new Float32Array(data));
      const mat = new LineMaterial({ color: new THREE.Color(colour), linewidth: width });
      // the casing leaves the depth as it was, so the dark line drawn after it at the same depth is
      // never hidden by it (it would show as a dashed line); both are hidden behind the surface
      if (order === 2) mat.depthWrite = false;
      mat.resolution.set(this.w, this.h);
      const l = new LineSegments2(g, mat);
      l.frustumCulled = false;
      l.renderOrder = order;
      this.contourGroup.add(l);
    };
    if (thin.length) { fat(thin, CONTOUR_W.thin + 2 * CONTOUR_W.casing, CONTOUR_CASING, 2); fat(thin, CONTOUR_W.thin, CONTOUR_INK, 3); }
    if (heavy.length) { fat(heavy, CONTOUR_W.heavy + 2 * CONTOUR_W.casing, CONTOUR_CASING, 2); fat(heavy, CONTOUR_W.heavy, CONTOUR_INK, 3); }
    if (floor.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(floor), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(floorCol), 3));
      this.floorLines = new THREE.LineSegments(g, this.matFloor);
      this.scene.add(this.floorLines);
    }
    // Labels: at most about 14, spread over the lines (the heavier line always named).
    const every = Math.max(1, Math.ceil(labelAt.length / 14));
    let used = 0;
    labelAt.forEach((la, idx) => {
      if (idx % every !== 0 && !la.heavy) return;
      let l = this.contourLabels[used];
      if (!l) {
        const el = document.createElement('div');
        el.className = 'lbl lbl-contour';
        this.layer.appendChild(el);
        l = { el, pos: new THREE.Vector3(), align: 'center', shown: false, test: true, yields: true, optional: true };
        this.contourLabels.push(l);
      }
      if (l.el.textContent !== la.name) l.el.textContent = la.name;
      l.pos.set(la.p[0]!, la.p[1]!, la.p[2]!);
      if (la.p.length === 9) {
        (l.alt ??= new THREE.Vector3()).set(la.p[3]!, la.p[4]!, la.p[5]!);
        (l.nrm ??= new THREE.Vector3()).set(la.p[6]!, la.p[7]!, la.p[8]!);
      } else { l.alt = undefined; l.nrm = undefined; }
      l.shown = true;
      l.el.hidden = false;
      used++;
    });
  }

  private gridK(u: number, v: number): number {
    const { shape, NU, NV } = this.sm!;
    const i = Math.round(((u - shape.u.min) / (shape.u.max - shape.u.min)) * NU);
    const j = Math.round(((v - shape.v.min) / (shape.v.max - shape.v.min)) * NV);
    return Math.max(0, Math.min(NV, j)) * (NU + 1) + Math.max(0, Math.min(NU, i));
  }

  private placeShapeLabels() {
    const sm = this.sm!, s = this.state!;
    const { shape } = sm;
    const wraps = [shape.u.wraps, shape.v.wraps];
    let q = 0;
    for (let c = 0; c < 2; c++) {
      if (!wraps[c]) continue;
      const l = this.seamLabels[q++];
      if (!l) continue;
      const fail = c === 0 ? s.fails.u : s.fails.v;
      l.shown = fail;
      l.el.hidden = !fail;
      if (fail) {
        const at = c === 0 ? { u: 0, v: shape.v.min + (shape.v.max - shape.v.min) * 0.8 } : { u: 225, v: 0 };
        this.anchor(l, at.u, at.v, 0.03);
      }
    }
    for (const p of this.pitLabels) {
      const k = this.gridK(p.u, p.v);
      const pit = Math.hypot(this.pairAtCorner(k).x, this.pairAtCorner(k).y) < 1e-9;
      p.l.shown = pit;
      p.l.el.hidden = !pit;
      if (pit) this.anchor(p.l, p.u, p.v, 0.04);
    }
  }

  /** On a band (SPEC 32): a short line straight across the rim at fractional column `fi` of edge `e`
   *  (0: row 0, 1: row NV), from the first face's corner to the second's, lifted off the rim. Writes six
   *  numbers into `out` at `o`; returns the next place. */
  private rimAcross(fi: number, e: number, lift: number, out: Float32Array | number[], o: number): number {
    const sm = this.sm!, { NU, pos, nrm } = sm, W = NU + 1;
    const i0 = Math.min(NU - 1, Math.max(0, Math.floor(fi))), a = fi - i0, a1 = 1 - a;
    const r0 = (2 * sm.count + (e * W + i0) * 2) * 3, r1 = r0 + 6; // this column's two rim corners, then the next column's
    for (let f = 0; f < 2; f++) {
      const p = r0 + f * 3, q = r1 + f * 3;
      for (let c = 0; c < 3; c++) out[o++] = pos[p + c]! * a1 + pos[q + c]! * a + (nrm[p + c]! * a1 + nrm[q + c]! * a) * lift;
    }
    return o;
  }

  /** Put a label at a position on the surface; on a band (SPEC 32) also on the second face, so it can
   *  sit on whichever face is turned toward the viewer. */
  private anchor(l: Label, u: number, v: number, lift: number) {
    this.surfaceAt(u, v, lift, l.pos);
    if (this.sm?.band) {
      this.surfaceAt(u, v, lift, (l.alt ??= new THREE.Vector3()), 1);
      this.normalAt(u, v, (l.nrm ??= new THREE.Vector3()));
    } else { l.alt = undefined; l.nrm = undefined; }
  }

  /** The first face's outward normal at any (u, v) (the true shape's normal; past the 0° line on the
   *  Möbius strip it is the other face's, so turned over). */
  private normalAt(u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
    const { shape, NU, NV, baseN } = this.sm!;
    const flip = shape.family === 'strip' && Math.floor((u - shape.u.min) / (shape.u.max - shape.u.min)) % 2 !== 0;
    ({ u, v } = wrapPosition(shape, { u, v }));
    const fu = Math.max(0, Math.min(NU, ((u - shape.u.min) / (shape.u.max - shape.u.min)) * NU));
    const fv = Math.max(0, Math.min(NV, ((v - shape.v.min) / (shape.v.max - shape.v.min)) * NV));
    const i0 = Math.min(NU - 1, Math.floor(fu)), j0 = Math.min(NV - 1, Math.floor(fv));
    const a = fu - i0, b = fv - j0, W = NU + 1;
    const k00 = (j0 * W + i0) * 3, k10 = k00 + 3, k01 = k00 + W * 3, k11 = k01 + 3;
    const w00 = (1 - a) * (1 - b), w10 = a * (1 - b), w01 = (1 - a) * b, w11 = a * b;
    const sg = flip ? -1 : 1;
    return out.set(
      sg * (baseN[k00]! * w00 + baseN[k10]! * w10 + baseN[k01]! * w01 + baseN[k11]! * w11),
      sg * (baseN[k00 + 1]! * w00 + baseN[k10 + 1]! * w10 + baseN[k01 + 1]! * w01 + baseN[k11 + 1]! * w11),
      sg * (baseN[k00 + 2]! * w00 + baseN[k10 + 2]! * w10 + baseN[k01 + 2]! * w01 + baseN[k11 + 2]! * w11),
    );
  }

  /** Which face of a band is turned toward the viewer at (u, v): 0 the first, 1 the second. */
  private facing(u: number, v: number): 0 | 1 {
    const n = this.normalAt(u, v, this.tmpN);
    const c = this.camera.position, t = this.controls.target;
    return n.x * (c.x - t.x) + n.y * (c.y - t.y) + n.z * (c.z - t.z) >= 0 ? 0 : 1;
  }

  /* ---- the picked position and the protractor marks ---- */

  /** The (relief) surface point at any (u, v), lifted along the true shape's normal. On a band (SPEC
   *  32) `face` says which face (0 the first, 1 the second); going once past the 0° line carries one
   *  face onto the other, so a line that runs on across it stays on the surface of the band. */
  private surfaceAt(u: number, v: number, lift: number, out = new THREE.Vector3(), face = 0): THREE.Vector3 {
    const sm = this.sm!;
    const { shape, NU, NV } = sm;
    let f = face;
    if (sm.band && Math.floor((u - shape.u.min) / (shape.u.max - shape.u.min)) % 2 !== 0) f = 1 - f;
    const pos = sm.band && f ? sm.posB : sm.card?.on ? sm.card.at : sm.pos, baseN = sm.band && f ? sm.negN : sm.baseN;
    // A path may run past 360° or below 0° (a small circle across the 0° line): wrap it back.
    ({ u, v } = wrapPosition(shape, { u, v }));
    const fu = Math.max(0, Math.min(NU, ((u - shape.u.min) / (shape.u.max - shape.u.min)) * NU));
    const fv = Math.max(0, Math.min(NV, ((v - shape.v.min) / (shape.v.max - shape.v.min)) * NV));
    const i0 = Math.min(NU - 1, Math.floor(fu)), j0 = Math.min(NV - 1, Math.floor(fv));
    const a = fu - i0, b = fv - j0;
    const W = NU + 1;
    const ks = [j0 * W + i0, j0 * W + i0 + 1, (j0 + 1) * W + i0, (j0 + 1) * W + i0 + 1];
    const ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
    for (let q = 0; q < 4; q++) {
      if (sm.card?.on) this.corner(ks[q]!);
      const k = ks[q]! * 3, w = ws[q]!;
      x += pos[k]! * w; y += pos[k + 1]! * w; z += pos[k + 2]! * w;
      nx += baseN[k]! * w; ny += baseN[k + 1]! * w; nz += baseN[k + 2]! * w;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    return out.set(x + (nx / nl) * lift, y + (ny / nl) * lift, z + (nz / nl) * lift);
  }

  private buildMarks() {
    this.labelsDirty = true;
    const m = this.markState, sm = this.sm, L = this.markLabels;
    if (!m || !sm || !L) return;
    this.placeProbe(m);
    this.placeProbe2(m);
    this.placePin();
    this.buildPath(m);
  }

  /** The pin (the centre of a spread) and its name, on a spread only; drawn as the dots are, on the
   *  (relief) surface, on a band on the face turned toward the viewer. */
  private placePin() {
    const sm = this.sm, L = this.markLabels, c = this.state?.centre ?? null;
    if (!sm || !L) return;
    if (c) {
      const faces = sm.band ? 2 : 1;
      for (let f = 0; f < faces; f++) this.surfaceAt(c.u, c.v, 0.01, this.pinAt[f], f);
      const at = this.pinAt[0]!;
      this.pin.position.copy(at);
      this.pin.visible = true;
      L.pin.pos.copy(at);
      L.pin.shown = true;
      L.pin.el.hidden = false;
      if (sm.band) { this.facePin = -1; this.applyFacing(); }
    } else {
      this.pin.visible = false;
      L.pin.shown = false;
      L.pin.el.hidden = true;
    }
    this.labelsDirty = true;
    this.invalidate();
  }

  /** The white dot, its data tip, and its two dashed read-off lines with their labels. A band (SPEC 32):
   *  built on each face, and drawn on the one turned toward the viewer at the white dot (applyFacing, as
   *  the view turns). Elsewhere, once. */
  private placeProbe(m: Marks) {
    const sm = this.sm, L = this.markLabels;
    if (!sm || !L) return;
    const faces = sm.band ? 2 : 1;
    const p = m.probe;
    for (let f = 0; f < faces; f++) this.surfaceAt(p.u, p.v, 0.01, this.dotAt[f], f);
    const dotAt = this.dotAt[0]!;
    this.dot.position.copy(dotAt);
    this.dot.visible = true;

    // The data tip at the dot, and two thin lines from it to where its numbers are read off the scales.
    this.setTip(m.tip);
    L.tip.pos.copy(dotAt);
    // While measuring, the data tip rides on the moving marker instead (placeWalker).
    const tipOnDot = m.labels && !(m.path && m.walk);
    L.tip.shown = tipOnDot;
    L.tip.el.hidden = !tipOnDot;
    // Each line runs ON the surface from the dot along the other coordinate to where its scale lies
    // (so on the sphere they follow a meridian and a parallel and meet at a true right angle), then
    // the short way off the surface to the scale, where a label names the value it reads (SPEC 27.4).
    clearGroup(this.readLines);
    this.readSets = [];
    for (let f = 0; f < faces; f++) {
      let into = this.readLines;
      if (sm.band) { into = new THREE.Group(); this.readLines.add(into); this.readSets.push(into); }
      this.readLinesOn(m, f, into);
    }
    if (sm.band) { this.faceDot = -1; this.applyFacing(); }
    this.labelsDirty = true;
    this.invalidate();
  }

  /** The hollow second dot and its name ("Between two positions"), or none. */
  private placeProbe2(m: Marks) {
    const sm = this.sm, L = this.markLabels;
    if (!sm || !L) return;
    if (m.probe2) {
      const faces = sm.band ? 2 : 1;
      for (let f = 0; f < faces; f++) this.surfaceAt(m.probe2.u, m.probe2.v, 0.01, this.dot2At[f], f);
      const at = this.dot2At[0]!;
      this.dot2.position.copy(at);
      this.dot2.visible = true;
      L.dot2.el.textContent = DOT_WORD.hollow;
      L.dot2.pos.copy(at);
      L.dot2.shown = true;
      L.dot2.el.hidden = false;
      if (sm.band) { this.faceDot2 = -1; this.applyFacing(); }
    } else {
      this.dot2.visible = false;
      L.dot2.shown = false;
      L.dot2.el.hidden = true;
    }
    this.labelsDirty = true;
    this.invalidate();
  }

  /** The protractor's path and its walking marker. */
  private buildPath(m: Marks) {
    const sm = this.sm, L = this.markLabels;
    if (!sm || !L) return;
    const faces = sm.band ? 2 : 1;
    for (const pl of [this.pathLine, ...this.pathLines]) if (pl) { this.marks.remove(pl); pl.geometry.dispose(); }
    this.pathLine = null;
    this.pathLines = [];
    // the data tip rides on the moving marker while measuring (placeWalker), else on the dot
    const tipOnDot = m.labels && !(m.path && m.walk);
    L.tip.shown = tipOnDot;
    L.tip.el.hidden = !tipOnDot;

    // The path: on a band, one copy starting on each face (a loop twice round the strip then runs once
    // round on each face: going past the 0° line carries it onto the other face).
    this.walkSets = [];
    this.walkPath = m.path ?? [];
    this.walkCum = m.walk;
    this.walkFace = 0;
    if (m.path && m.path.length > 1) {
      // (thinned to about 360 points for the line only; the last point once)
      const step = Math.max(1, Math.floor(m.path.length / 360));
      const N = m.path.length;
      for (let f = 0; f < faces; f++) {
        const pts: THREE.Vector3[] = [], walk: ShapeEngine['walkPts'] = [];
        for (let i = 0; i < N; i = i === N - 1 ? N : Math.min(N - 1, i + step)) {
          const q = this.surfaceAt(m.path[i]!.u, m.path[i]!.v, 0.012, new THREE.Vector3(), f);
          pts.push(q);
          walk.push({ p: q, cum: m.walk?.[i] ?? 0, u: m.path[i]!.u, v: m.path[i]!.v });
        }
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.matPath);
        this.marks.add(line);
        if (sm.band) this.pathLines.push(line); else this.pathLine = line;
        this.walkSets.push(walk);
      }
    }
    this.walkPts = this.walkSets[0] ?? [];
    this.walker.visible = this.walkPts.length > 1 && !!m.walk;
    if (!this.walker.visible) { L.walker.shown = false; L.walker.el.hidden = true; }
    // on a band, pick the faces now (this places the walker); elsewhere place it
    this.faceDot = -1; this.faceDot2 = -1;
    if (sm.band) this.applyFacing();
    else if (this.walker.visible) this.placeWalker(m.holdT ?? this.walkT);
    this.invalidate();
  }

  /** On a band (SPEC 32): put the dots, the data tip, the read-off lines and the path on the face turned
   *  toward the viewer (the white dot's face for everything that starts there). Cheap: one normal per
   *  dot each drawn frame; the change itself only when a face changes. */
  private applyFacing() {
    const sm = this.sm, m = this.markState, L = this.markLabels;
    if (!sm || !sm.band || !m || !L) return;
    const f = this.facing(m.probe.u, m.probe.v);
    if (f !== this.faceDot) {
      this.faceDot = f;
      this.dot.position.copy(this.dotAt[f]!);
      L.tip.pos.copy(this.dotAt[f]!);
      this.readSets.forEach((g, q) => { g.visible = q === f; });
      this.pathLines.forEach((l, q) => { l.visible = q === f; });
      this.walkPts = this.walkSets[f] ?? [];
      this.walkFace = f;
      if (this.walker.visible) this.placeWalker(m.holdT ?? this.walkT);
      this.labelsDirty = true;
      this.dirty = true;
    }
    if (m.probe2) {
      const f2 = this.facing(m.probe2.u, m.probe2.v);
      if (f2 !== this.faceDot2) {
        this.faceDot2 = f2;
        this.dot2.position.copy(this.dot2At[f2]!);
        L.dot2.pos.copy(this.dot2At[f2]!);
        this.labelsDirty = true;
        this.dirty = true;
      }
    }
    const c = this.state?.centre;
    if (c && this.pin.visible) {
      const fp = this.facing(c.u, c.v);
      if (fp !== this.facePin) {
        this.facePin = fp;
        this.pin.position.copy(this.pinAt[fp]!);
        L.pin.pos.copy(this.pinAt[fp]!);
        this.labelsDirty = true;
        this.dirty = true;
      }
    }
  }

  /** The two read-off lines from the white dot to the scales, starting on face `f` of a band (0
   *  elsewhere), into a group. */
  private readLinesOn(m: Marks, f: number, into: THREE.Group) {
    const sm = this.sm!, { shape } = sm, p = m.probe;
    const dotAt = this.dotAt[f]!;
    this.scales.forEach((sc, q) => {
      const isU = sc.coord === 'u';
      const w = isU ? p.u : p.v;
      const other = isU ? shape.v : shape.u;
      const from = isU ? p.v : p.u;
      let d = (typeof sc.meet === 'function' ? sc.meet(w) : sc.meet) - from;
      // (round the Möbius strip the line keeps to its side of the 0° line: across it the position is
      // on the other side of the middle line, and the line would reach the scale at 1 − across)
      if (other.wraps && !roundFlips(shape)) {
        const r = other.max - other.min;
        d = ((((d % r) + r * 1.5) % r) - r / 2); // the shorter way round
      }
      const n = Math.max(1, Math.ceil((Math.abs(d) / (other.max - other.min)) * 160));
      const pts: THREE.Vector3[] = [dotAt.clone()];
      for (let k = 1; k <= n; k++) {
        const o = from + (d * k) / n;
        pts.push(isU ? this.surfaceAt(p.u, o, 0.01, new THREE.Vector3(), f) : this.surfaceAt(o, p.v, 0.01, new THREE.Vector3(), f));
      }
      const end = new THREE.Vector3(...sc.at(w));
      pts.push(end);
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(g, isU ? this.matReadU : this.matReadV);
      line.computeLineDistances();
      into.add(line);
      const back = new THREE.Line(g, isU ? this.matReadUBack : this.matReadVBack);
      back.renderOrder = -0.5;
      into.add(back);
      const lab = this.readLabels[q];
      if (lab) {
        const out = sc.out(w);
        lab.pos.set(end.x + out[0] * 0.24, end.y + out[1] * 0.24, end.z + out[2] * 0.24);
        const c = isU ? shape.u : shape.v;
        lab.el.textContent = fmtCoord(w, c.unit);
        lab.shown = m.labels;
        lab.el.hidden = !m.labels;
      }
    });
  }

  private placeWalker(t: number) {
    const L = this.markLabels;
    const P = this.walkPath, n = P.length;
    if (n < 2 || this.walkPts.length < 2) return;
    // the exact place at t, from the path's own rule (core measureRoutePoint: continuous, so past 360°
    // on the Möbius strip it is on the other face), as the store's own position for t is; only the turn
    // so far is taken between the two samples either side (its points are at t = i ÷ (n − 1))
    const x = Math.max(0, Math.min(1, t)) * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i;
    const A = P[i]!, B = P[i + 1]!, C = this.walkCum;
    const exact = this.markState?.routeAt?.(Math.max(0, Math.min(1, t)));
    const w = {
      u: exact ? exact.u : A.u + (B.u - A.u) * f, v: exact ? exact.v : A.v + (B.v - A.v) * f,
      cum: C ? (C[i] ?? 0) + ((C[i + 1] ?? 0) - (C[i] ?? 0)) * f : 0,
    };
    const p = this.surfaceAt(w.u, w.v, 0.012, this.tmp3, this.walkFace);
    this.walker.position.copy(p);
    L.walker.pos.copy(p);
    L.walker.shown = true;
    L.walker.el.hidden = false;
    // The tip's rows: built once, then only the numbers change (fixed-width cells, so it never jitters).
    // the tip reads the position on its canonical side of the 0° line (the path itself may run past 360°)
    const sm = this.sm;
    const back = sm ? wrapPosition(sm.shape, w) : w;
    const tu = back.u, tv = back.v;
    const rows = this.markState?.tipAt?.(tu, tv, this.drawnTerms) ?? [];
    const valid = this.markState?.turnValid !== false;
    // (the turn row's name differs between a path and a loop: it is part of the key)
    const keys = rows.map((r) => r[0]).join('|') + (valid ? (this.markState?.pingPong ? '|turn-from' : '|turned') : '');
    if (keys !== this.tipKeys) {
      this.tipKeys = keys;
      const dl = document.createElement('dl');
      this.tipCells = [];
      const add = (k: string) => {
        const dt = document.createElement('dt'); dt.textContent = k;
        const dd = document.createElement('dd');
        dl.append(dt, dd);
        this.tipCells.push(dd);
      };
      for (const r of rows) add(r[0]);
      if (valid) add(this.markState?.pingPong ? `turned from ${DOT_WORD.white}` : 'turned so far');
      L.walker.el.replaceChildren(dl);
    }
    const vals = rows.map((r) => r[1]);
    if (valid) vals.push(fmtTurn(w.cum));
    vals.forEach((v, q) => { const c = this.tipCells[q]; if (c && c.textContent !== v) c.textContent = v; });
  }

  /** Put the walker's tip beside it, on the side where it covers neither dot nor the path. Cheap: a few
   *  projections, no layout reads (the tip's size is measured once per set of rows). */
  private placeWalkerTip() {
    const L = this.markLabels.walker;
    if (!this.walker.visible || !L.shown || L.el.hidden) return;
    const el = L.el;
    let sz = this.sizes.get(el);
    if (!sz || sz.t !== this.tipKeys || sz.w === 0) {
      sz = { t: this.tipKeys, w: el.offsetWidth, h: el.offsetHeight };
      this.sizes.set(el, sz);
    }
    const p = this.tmp.copy(L.pos).project(this.camera);
    const x = ((p.x + 1) / 2) * this.vw, y = ((1 - p.y) / 2) * this.vh;
    // what the tip must not cover: the two dots, the pin and its name, and the path, in screen px
    const avoid: number[] = [];
    for (const d of [this.dot, this.dot2, this.pin]) {
      if (!d.visible) continue;
      const q = this.tmp2.copy(d.position).project(this.camera);
      avoid.push(((q.x + 1) / 2) * this.vw, ((1 - q.y) / 2) * this.vh);
    }
    const dots = avoid.length / 2;
    const n = this.walkPts.length, step = Math.max(1, Math.floor(n / 40));
    for (let i = 0; i < n; i += step) {
      const q = this.tmp2.copy(this.walkPts[i]!.p).project(this.camera);
      avoid.push(((q.x + 1) / 2) * this.vw, ((1 - q.y) / 2) * this.vh);
    }
    const { w, h } = sz;
    const cands: [number, number][] = [[x + 14, y - h - 14], [x - w - 14, y - h - 14], [x + 14, y + 14], [x - w - 14, y + 14]];
    let best = cands[0]!, bestHits = Infinity;
    for (const c of cands) {
      const x0 = Math.max(4, Math.min(this.vw - COLOURBAR_W - w, c[0])), y0 = Math.max(4, Math.min(this.vh - h - 4, c[1]));
      // never over the key printed on the figure
      const k = this.keepClear;
      let hits = k && x0 < k.x1 && x0 + w > k.x0 && y0 < k.y1 && y0 + h > k.y0 ? 1000 : 0;
      const pb = this.pinBox;
      if (pb && x0 < pb.x1 && x0 + w > pb.x0 && y0 < pb.y1 && y0 + h > pb.y0) hits += 50;
      for (let q = 0; q < avoid.length; q += 2) {
        const ax = avoid[q]!, ay = avoid[q + 1]!;
        if (ax > x0 - 8 && ax < x0 + w + 8 && ay > y0 - 8 && ay < y0 + h + 8) hits += q < 2 * dots ? 50 : 1;
      }
      if (hits < bestHits) { bestHits = hits; best = [x0, y0]; if (hits === 0) break; }
    }
    el.style.transform = `translate(${best[0].toFixed(1)}px, ${best[1].toFixed(1)}px)`;
    el.style.visibility = 'visible';
  }

  /** Screen distance (canvas px) from a point to a dot, the nearest of its copies in Four at once. */
  /** The dot's place on screen nearest (lx, ly) (in Four at once it is drawn in each set of axes). */
  private dotScreen(s: THREE.Sprite, lx: number, ly: number): { x: number; y: number } | null {
    if (!s.visible) return null;
    const p = this.tmp.copy(s.position).project(this.camera);
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (const r of this.rects()) {
      const x = r.x + ((p.x + 1) / 2) * this.vw, y = r.y + ((1 - p.y) / 2) * this.vh, d = Math.hypot(x - lx, y - ly);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  private dragOff = false;

  private screenDist(s: THREE.Sprite, lx: number, ly: number): number {
    if (!s.visible) return Infinity;
    const p = this.tmp.copy(s.position).project(this.camera);
    let best = Infinity;
    for (const r of this.rects()) {
      const x = r.x + ((p.x + 1) / 2) * this.vw, y = r.y + ((1 - p.y) / 2) * this.vh;
      best = Math.min(best, Math.hypot(x - lx, y - ly));
    }
    return best;
  }

  /**
   * A press on the SURFACE takes the white dot there (in Between two positions, whichever dot is nearer
   * on screen) and it follows the pointer. A press on the BACKGROUND turns the shape. Shift + drag, or
   * the right button, turns from anywhere. (This listener runs before the orbit control's.)
   */
  private onDown = (e: PointerEvent) => {
    if (!e.isTrusted) return; // the hand-over below
    if (e.button === 2) return; // right button: the orbit control turns
    if (e.button !== 0) return;
    const el = this.renderer.domElement;
    if (e.shiftKey) {
      // The orbit control ignores Shift + left (it would pan); hand it the same press without Shift.
      e.stopImmediatePropagation();
      el.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: 0, buttons: e.buttons,
        pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, bubbles: true, cancelable: true,
      }));
      return;
    }
    let at = this.pickLocal(e.offsetX, e.offsetY);
    let near: 'probe' | 'probe2' | null = null;
    let anchor = { x: e.offsetX, y: e.offsetY };
    if (!at) {
      // SPEC 54.1 (b): a press on the background within NEAR_DOT px of a dot takes that dot, which goes
      // where a drag off the shape would put it (the last place on the way from the dot to the press)
      const d1 = this.screenDist(this.dot, e.offsetX, e.offsetY);
      const d2 = this.dot2.visible ? this.screenDist(this.dot2, e.offsetX, e.offsetY) : Infinity;
      const w: 'probe' | 'probe2' = d2 < d1 ? 'probe2' : 'probe';
      const P = Math.min(d1, d2) <= NEAR_DOT ? this.dotScreen(w === 'probe' ? this.dot : this.dot2, e.offsetX, e.offsetY) : null;
      if (P) {
        // (a dot right on the outline may not pick at its own pixel: it then stays where it is)
        const m = this.markState;
        at = lastOnWay(P.x, P.y, e.offsetX, e.offsetY, (px, py) => this.pickLocal(px, py)) ?? (m ? (w === 'probe' ? m.probe : m.probe2) : null);
        if (at) { near = w; anchor = P; }
      }
      if (!at) return; // background: the orbit control turns
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    const which: 'probe' | 'probe2' = near ?? (this.dot2.visible
      && this.screenDist(this.dot2, e.offsetX, e.offsetY) < this.screenDist(this.dot, e.offsetX, e.offsetY) ? 'probe2' : 'probe');
    // (a double-click pins the place this press took, exactly: onDbl)
    this.lastPress = { at, x: e.offsetX, y: e.offsetY, t: performance.now() };
    this.endDrag();
    try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    this.drag = { which, id: e.pointerId };
    // the pointer is hidden while it is over the shape (the dot is the pointer) and shown, a crosshair,
    // while it is off it and the dot slides along the outline (SPEC 54.1 a)
    this.dragOff = !!near;
    el.style.cursor = near ? 'crosshair' : 'none';
    this.controls.enableDamping = false; // no turn left over from before may drift on while the dot moves
    this.dragAnchor = anchor;
    this.dragLast = { x: e.offsetX, y: e.offsetY };
    this.dragGeom = this.geomVersion;
    // the hover tip goes (it would stay where the press was for the whole drag: this press never reaches
    // the figure's own pointer-down, which cleared it before)
    this.hoverAt = null;
    this.onHover?.(null, 0, 0);
    this.moveDot(which, at);
    this.invalidate();
    this.onDragDot?.(which, at);
    const move = (ev: PointerEvent) => {
      if (!this.drag || ev.pointerId !== this.drag.id) return;
      // once a frame, however many moves arrive: the latest place is the one used
      this.dragAt = { x: ev.offsetX, y: ev.offsetY };
      this.wake();
    };
    const end = (ev: PointerEvent) => {
      if (!this.drag || ev.pointerId !== this.drag.id) return;
      // the last move is not lost on release
      if (this.dragAt && ev.type === 'pointerup') {
        const at = this.dragPick(this.dragAt.x, this.dragAt.y);
        if (at) { this.moveDot(this.drag.which, at); this.invalidate(); this.onDragDot?.(this.drag.which, at); }
      } else if (this.markState) {
        // (a pick on a surface that moved under the still pointer may not have been told yet)
        const m = this.markState, at = this.drag.which === 'probe' ? m.probe : m.probe2;
        if (at) this.onDragDot?.(this.drag.which, at);
      }
      this.endDrag();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // One clean-up for every way a drag can end: let go, cancelled, capture lost, or the view torn down.
    this.dragCleanup = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('lostpointercapture', end);
      el.style.cursor = '';
      this.controls.enableDamping = !this.reduced;
      this.drag = null;
      this.dragAt = null;
      this.dragAnchor = null;
      this.dragLast = null;
      this.dragOff = false;
      this.dragCleanup = null;
      this.hoverPending = true;
    };
  };

  /** Where the pointer last was on the shape during this drag (canvas px). */
  private dragAnchor: { x: number; y: number } | null = null;

  /** The place for the dragged dot under (x, y). Over the shape, the place there. Off it (SPEC 52.4),
   *  the last place on the shape on the way from where the pointer last was on it to the pointer, so the
   *  dot slides along the outline instead of freezing while the hidden pointer travels on. */
  private dragPick(x: number, y: number): UVPos | null {
    const at = this.pickLocal(x, y);
    if (!at !== this.dragOff && this.drag) {
      this.dragOff = !at;
      this.renderer.domElement.style.cursor = at ? 'none' : 'crosshair';
    }
    if (at) { this.dragAnchor = { x, y }; return at; }
    const a = this.dragAnchor;
    return a ? lastOnWay(a.x, a.y, x, y, (px, py) => this.pickLocal(px, py)) : null;
  }

  private dragCleanup: (() => void) | null = null;
  private endDrag() { this.dragCleanup?.(); }

  private onControlsChange = () => {
    this.labelsDirty = true; this.picStale = true; this.viewNoted = false; this.invalidate();
  };
  private viewNoted = false;
  private onControlsStart = () => { this.camAnim = null; this.wake(); };

  /** Pointer moves only note where the pointer is; the pick for the cursor and the hover tip runs once
   *  a frame. */
  private onMoveCursor = (e: PointerEvent) => {
    this.shiftDown = e.shiftKey;
    if (this.drag) return;
    this.hoverAt = e.buttons ? null : { x: e.offsetX, y: e.offsetY };
    this.hoverPending = true;
    this.wake();
  };

  get dragging(): boolean { return this.drag !== null; }
  /** Size of the canvas in px (measured on resize). */
  get width(): number { return this.w; }
  get height(): number { return this.h; }

  /* ---- the box behind the shape ---- */

  /** A thin three-sided box behind the shape (the two back walls and the floor or ceiling away from the
   *  eye), with grid lines on its planes, for depth. No numbers or letters. */
  private buildBox() {
    const sm = this.sm;
    if (!sm) return;
    const c = this.camera.position;
    const sx = c.x >= 0 ? -1 : 1, sy = c.y >= 0 ? -1 : 1, sz = c.z >= 0 ? -1 : 1;
    const key = `${sm.id}|${sx}${sy}${sz}`;
    if (key === this.boxKey) return;
    this.boxKey = key;
    clearGroup(this.boxGroup);
    const [X, Y, Z] = sm.box;
    const grid: number[] = [], edge: number[] = [];
    const n = 6;
    const seg = (arr: number[], a: V3, b: V3) => arr.push(...a, ...b);
    // wall at x = sx·X (spans y, z)
    const x0 = sx * X, y0 = sy * Y, z0 = sz * Z;
    for (let q = 1; q < n; q++) {
      const y = -Y + (2 * Y * q) / n, z = -Z + (2 * Z * q) / n, x = -X + (2 * X * q) / n;
      seg(grid, [x0, y, -Z], [x0, y, Z]); seg(grid, [x0, -Y, z], [x0, Y, z]);
      seg(grid, [x, y0, -Z], [x, y0, Z]); seg(grid, [-X, y0, z], [X, y0, z]);
      seg(grid, [x, -Y, z0], [x, Y, z0]); seg(grid, [-X, y, z0], [X, y, z0]);
    }
    // edges of the three planes
    const rect = (pts: V3[]) => { for (let q = 0; q < 4; q++) seg(edge, pts[q]!, pts[(q + 1) % 4]!); };
    rect([[x0, -Y, -Z], [x0, Y, -Z], [x0, Y, Z], [x0, -Y, Z]]);
    rect([[-X, y0, -Z], [X, y0, -Z], [X, y0, Z], [-X, y0, Z]]);
    rect([[-X, -Y, z0], [X, -Y, z0], [X, Y, z0], [-X, Y, z0]]);
    const add = (data: number[], mat: THREE.Material) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data), 3));
      const l = new THREE.LineSegments(g, mat);
      l.renderOrder = -1;
      this.boxGroup.add(l);
    };
    add(grid, this.matGrid);
    add(edge, this.matBoxEdge);
  }

  /* ---- frame loop ---- */

  /** Something on screen changed: draw it on the next frame (and wake the loop if it was asleep). */
  private invalidate() {
    this.dirty = true;
    this.wake();
  }

  /** The one place a frame is asked for: at most one pending request; asking during a frame is
   *  answered by the request at its end (and does not reset the walk's clock). */
  private wake() {
    if (this.raf || !this.ok || this.inFrame) return;
    this.walkLast = 0; // waking from sleep: the walk must not jump by the time asleep
    this.raf = requestAnimationFrame(this.frame);
  }
  private inFrame = false;
  private overlay: Overlay | null = null;
  /** Frames still to draw whether or not anything changed (after coming back into sight). */
  private redraws = 0;

  /** The frame loop runs only while something moves (the camera, a walk, an ease) and sleeps when
   *  nothing on screen changes. */
  private frame = (now: number) => {
    this.raf = 0;
    this.inFrame = true;
    this.frameNow = now;
    let busy = false;
    if (this.camAnim) {
      const t = Math.min(1, (performance.now() - this.camAnim.t0) / 500);
      const e = 1 - Math.pow(1 - t, 3);
      // swing round the target at a fixed distance
      this.tmp.copy(this.camAnim.from).lerp(this.camAnim.to, e).setLength(20);
      this.camera.position.copy(this.tmp);
      this.camera.zoom = this.camAnim.z0 + (1 - this.camAnim.z0) * e;
      this.camera.updateProjectionMatrix();
      if (t >= 1) this.camAnim = null;
      this.dirty = true;
      this.labelsDirty = true;
      this.picStale = true;
      busy = true;
    }
    if (this.controls.update()) { this.dirty = true; this.labelsDirty = true; this.picStale = true; busy = true; }
    // half detail while the surface keeps changing, full detail once it rests (see `light`)
    // (a band is never drawn at half detail: one made while it was on simply ends it, with nothing to
    // rebuild, so it does not keep the loop awake)
    if (this.state && this.sm && this.sm.band) this.light = false;
    else if (this.state && this.sm) {
      if (!this.light && this.changeRun >= 2 && this.changeCost > LIGHT_COST && this.sm.NU * this.sm.NV > LIGHT_CORNERS) this.setLight(true);
      else if (this.light && performance.now() - this.changedAt > LIGHT_REST) this.setLight(false);
    }
    if (this.light) busy = true;
    // a run: the list for this frame's time, before anything is picked on the surface (SPEC 54)
    // (out of sight it costs nothing: coming back into sight wakes the loop)
    // Every frame when a step fits in it; a step that costs more (relief with many numbers: the surface,
    // its normals, the mesh lines and the depth picture are all made again) every second or third
    // frame, an even beat chosen from the last second's cost (as the figures under it, store.ts).
    if (this.runTerms && this.state && this.onScreen) {
      const R = this.runBeat;
      // (and no faster than the page allows when its frames come late: store.ts giveWay, SPEC 54.1)
      // (a step that costs next to nothing here, the card holding the surface, has nothing to give)
      const floor = R.cost <= RUN_LIGHT_STEP ? 1 : this.runFloor?.() ?? 1;
      const ts = R.f++ % Math.max(R.beat, floor) === 0 ? this.runTerms(now) : null;
      if (ts && ts !== this.state.terms) {
        this.runSteps++;
        const f = this.runTerms;
        const t0 = performance.now();
        this.runTerms = null; // (setState keeps the list it has while a run is on)
        this.setState({ ...this.state, terms: ts });
        this.runTerms = f;
        R.sum += performance.now() - t0; R.n++;
        if (now - R.since >= 1000) {
          const c = (R.cost = R.sum / R.n), beat = c <= 9 ? 1 : c <= 14 ? 2 : 3;
          if (beat !== R.beat) { R.beat = beat; R.f = 1; }
          R.sum = 0; R.n = 0; R.since = now;
        }
      }
      busy = true;
    }
    // the pointer: one pick a frame for a drag, one for the cursor and the hover tip
    // (the dot is put at the picked place now, drawn below in this frame; the store follows)
    // A surface that moved under a still pointer is picked again there, so the dot stays under it.
    // (the store is told of such a pick at most 10 times a second, like text; of a move at once)
    if (this.drag && (this.dragAt || (this.dragLast && this.dragGeom !== this.geomVersion))) {
      const moved = !!this.dragAt;
      const p = (this.dragAt ?? this.dragLast)!;
      this.dragAt = null;
      this.dragLast = p;
      this.dragGeom = this.geomVersion;
      const at = this.dragPick(p.x, p.y);
      if (at) {
        this.moveDot(this.drag.which, at);
        if (moved || now - this.toldAt >= 100) { this.toldAt = now; this.onDragDot?.(this.drag.which, at); }
      }
    }
    // the view, the size or the surface moved under a pointer that stayed where it was: the cursor and
    // the hover tip are picked again there (at most every 100 ms while it keeps moving, and once it rests)
    // (the hover keeps its own record of the view and the surface it last read: the depth picture may be
    // made again for the dots in between, which must not count as the hover having read it; while a
    // pick waits on the 100 ms the loop stays awake, so the last one is never lost)
    if (this.hoverAt && !this.drag && this.hoverViewChanged()) {
      if (!busy || now - this.hoverPickAt >= 100) this.hoverPending = true;
      else busy = true;
    }
    if (this.hoverPending && !this.drag) {
      this.hoverPending = false;
      this.hoverPickAt = now;
      const h = this.hoverAt;
      const at = h ? this.pickLocal(h.x, h.y) : null;
      this.noteHoverView();
      // (near a dot a press takes it, as on the shape: the same crosshair)
      const nearDot = !at && !!h && Math.min(this.screenDist(this.dot, h.x, h.y), this.dot2.visible ? this.screenDist(this.dot2, h.x, h.y) : Infinity) <= NEAR_DOT;
      this.renderer.domElement.style.cursor = !h ? '' : (at || nearDot) && !this.shiftDown ? 'crosshair' : 'grab';
      this.onHover?.(at, h?.x ?? 0, h?.y ?? 0);
    }
    const m = this.markState;
    const dt = this.walkLast ? Math.min(100, now - this.walkLast) : 0;
    this.walkLast = now;
    let walkerMoved = false;
    if (this.walker.visible && m) {
      if (m.holdT !== null) {
        if (this.walkT !== m.holdT) { this.walkT = m.holdT; walkerMoved = true; }
        this.wasHeld = true;
      } else {
        // Run: round and round a loop, back and forth along a path; one trip in WALK_MS.
        // resuming keeps the direction it was going (out, or back on the return leg)
        if (this.wasHeld) {
          this.walkPhase = m.pingPong ? (this.walkBack ? 1 - this.walkT / 2 : this.walkT / 2) : this.walkT;
          this.wasHeld = false;
          this.walkStepAt = now;
        }
        // with reduced motion asked for: no smooth motion, a jump of a twelfth of a trip every
        // WALK_STEP_MS (the Position panel's Go once round steps the same way)
        const steps = m.pingPong ? 24 : 12;
        const stepNow = this.reduced && now - this.walkStepAt >= WALK_STEP_MS;
        if (!this.reduced) this.walkPhase = (this.walkPhase + dt / (m.pingPong ? 2 * WALK_MS : WALK_MS)) % 1;
        else if (stepNow) { this.walkStepAt = now; this.walkPhase = ((Math.round(this.walkPhase * steps) + 1) % steps) / steps; }
        if (!this.reduced || stepNow) {
          this.walkT = m.pingPong ? 1 - Math.abs(1 - 2 * this.walkPhase) : this.walkPhase;
          this.walkBack = m.pingPong && this.walkPhase > 0.5;
          this.onWalk?.(this.walkT);
          walkerMoved = true;
        }
        busy = true;
      }
      if (walkerMoved) { this.placeWalker(this.walkT); this.dirty = true; }
    }
    if (this.redraws > 0 && this.onScreen) { this.redraws--; this.dirty = true; busy = busy || this.redraws > 0; }
    if (this.dirty && this.onScreen) {
      this.drawNow();
    }
    // One frame request at a time (anything above may already have asked through wake()).
    this.inFrame = false;
    if (!this.raf && (busy || (this.dirty && this.onScreen) || this.dragAt)) this.raf = requestAnimationFrame(this.frame);
  };

  /** Draw one frame now: the box, the dots, the picture, then the labels (placed again only when the
   *  camera, the size, the shape or the label set changed; the walker's tip on its own, cheaply). */
  private drawNow() {
    this.dirty = false;
    if (!this.viewNoted) {
      // where the camera is, for the speed script's checks (one attribute write per camera change)
      this.viewNoted = true;
      const c = this.camera.position;
      this.renderer.domElement.dataset.view = `${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)},${this.camera.zoom.toFixed(3)}`;
    }
    this.buildBox();
    this.applyFacing();
    this.fadeHidden(this.dot);
    this.fadeHidden(this.dot2);
    this.fadeHidden(this.pin);
    this.fadeHidden(this.walker);
    // named dots and lines handed over from outside (overlay.ts); nothing at all while none are given
    (this.overlay ??= new Overlay({
      scene: this.scene, camera: this.camera, layer: this.layer, at: (u, v, l, o) => this.surfaceAt(u, v, l, o),
      hidden: (p) => this.hidden(p, 0.06), wake: () => { this.labelsDirty = true; this.invalidate(); },
    })).draw(this.sm, this.geomVersion, this.vw, this.vh, this.labelsDirty, !!this.state?.quad);
    this.render();
    if (this.labelsDirty) {
      this.labelsDirty = false;
      this.projectLabels();
    }
    this.placeWalkerTip();
    if (this.dotMarks) this.noteDots();
    // A frame that drew with a shader made for it (the Multiplicity paint's pale surface and lines, the
    // first time) was sometimes shown without those parts, and with nothing else moving (reduced
    // motion) it stayed so until the next change. Such a frame is drawn again a little later, twice.
    const progs = this.renderer.info.programs?.length ?? 0;
    if (progs !== this.progCount) {
      this.progCount = progs;
      for (const ms of [150, 500]) window.setTimeout(() => { if (this.raf !== -1) this.invalidate(); }, ms);
    }
  }
  private progCount = 0;

  /** For scripts/perf.mjs `dot-lag` only (off unless the page was opened with `window.__dotMarks`):
   *  where the two dots were drawn this frame, canvas px, and the frame's time. One attribute write per
   *  drawn frame. */
  private dotMarks = typeof window !== 'undefined' && (window as { __dotMarks?: boolean }).__dotMarks === true;
  private frameNow = 0;
  private noteDots() {
    const at = (s: THREE.Sprite) => {
      if (!s.visible) return '-';
      const p = this.tmp.copy(s.position).project(this.camera);
      return `${(((p.x + 1) / 2) * this.vw).toFixed(1)} ${(((1 - p.y) / 2) * this.vh).toFixed(1)}`;
    };
    this.renderer.domElement.dataset.dots = `${this.frameNow}|${at(this.dot)}|${at(this.dot2)}|${this.runSteps}`;
  }
  /** Lists of a run drawn so far (for scripts/perf.mjs: the steps a second the 3D figure got). */
  private runSteps = 0;

  /** One set of axes, or four: the same scene from the same camera, each with its own paint.
   *  Scales, the read-off lines and labels go on the first only; the protractor marks on all. */
  private render() {
    const sm = this.sm, r = this.renderer;
    const labels = this.state?.labels ?? true;
    this.fillPair();
    if (!sm) { r.render(this.scene, this.camera); return; }
    if (!this.state?.quad) {
      r.setScissorTest(false);
      r.setViewport(0, 0, this.w, this.h);
      sm.meshes.forEach((m, q) => { m.visible = q === this.single; });
      this.scaleGroup.visible = labels;
      this.readLines.visible = labels;
      r.render(this.scene, this.camera);
      return;
    }
    r.setScissorTest(true);
    const rects = this.rects();
    r.setClearColor(this.clearColour, 1);
    for (let q = 0; q < 4; q++) {
      const rc = rects[q]!;
      const y = this.h - rc.y - this.vh; // WebGL counts from the bottom
      r.setViewport(rc.x, y, this.vw, this.vh);
      r.setScissor(rc.x, y, this.vw, this.vh);
      sm.meshes.forEach((m, k) => { m.visible = k === q; });
      this.scaleGroup.visible = labels && q === 0;
      this.readLines.visible = labels && q === 0;
      r.render(this.scene, this.camera);
    }
    r.setScissorTest(false);
  }

  /** Is the surface between the eye and this point? A lookup in the depth picture. */
  private hidden(at: THREE.Vector3, margin = 0.05): boolean {
    if (!this.coarse) return false;
    this.ensurePic();
    const V = this.picMat, P = this.picMat;
    const x = at.x, y = at.y, z = at.z;
    const vx = V[0]! * x + V[4]! * y + V[8]! * z + V[12]!;
    const vy = V[1]! * x + V[5]! * y + V[9]! * z + V[13]!;
    const vz = V[2]! * x + V[6]! * y + V[10]! * z + V[14]!;
    const cx = P[16]! * vx + P[20]! * vy + P[24]! * vz + P[28]!;
    const cy = P[17]! * vx + P[21]! * vy + P[25]! * vz + P[29]!;
    return isHidden(this.pic, ((cx + 1) / 2) * PIC_W, ((1 - cy) / 2) * PIC_H, -vz, margin);
  }

  private fadeHidden(s: THREE.Sprite) {
    if (!s.visible) return;
    (s.material as THREE.SpriteMaterial).opacity = this.hidden(s.position, 0.04) ? 0.3 : 1;
  }

  private projectLabels() {
    type Box = { x0: number; y0: number; x1: number; y1: number };
    const taken: Box[] = [];
    const overlaps = (b: Box) => taken.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0);
    const labelsOn = this.state?.labels ?? true;
    // on a band (SPEC 32) a label on the surface sits on the face turned toward the viewer
    const cp = this.camera.position, ct = this.controls.target;
    const cx = cp.x - ct.x, cy = cp.y - ct.y, cz = cp.z - ct.z;
    // the start / end line's name, placed last: the first of its places that is in sight and clear of
    // every label placed before it (the white dot's tip too); else the first in sight; else (all behind
    // the surface) the first, faint
    const placeStart = (s: ShapeEngine['startLabs'][number]) => {
      const l = s.l;
      if (!l.shown || l.el.hidden || (l.optional && !labelsOn) || !s.cands.length) { l.el.style.visibility = 'hidden'; return; }
      // beside its line, on its usual side (the sheet's far end: to the left), else on the other; a side
      // where the edge of the axes would push it back over the line does not count
      const first: Align = s.end ? 'right' : 'left', other: Align = s.end ? 'left' : 'right';
      const ats = s.cands.map((c) => (c.alt && c.nrm && c.nrm.x * cx + c.nrm.y * cy + c.nrm.z * cz < 0 ? c.alt : c.pos));
      const inSight = ats.map((at) => !this.hidden(at, 0.06));
      // nor on the two dots themselves
      const dots: Box[] = [];
      for (const d of [this.dot, this.dot2, this.pin]) {
        if (!d.visible) continue;
        const p = this.tmp.copy(d.position).project(this.camera);
        const x = ((p.x + 1) / 2) * this.vw, y = ((1 - p.y) / 2) * this.vh;
        dots.push({ x0: x - 10, y0: y - 10, x1: x + 10, y1: y + 10 });
      }
      const onDot = (b: Box) => dots.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0);
      let pick = -1, align = first;
      // (then, if no place is clear that way, pushed back by the edge after all)
      for (const [a, strict] of [[first, true], [other, true], [first, false], [other, false]] as const) {
        l.align = a;
        for (let k = 0; k < ats.length && pick < 0; k++) {
          if (!inSight[k]) continue;
          const m = measure(l, ats[k]!), b = m.box;
          if (strict && Math.abs(m.x0 - (a === 'left' ? m.x + 12 : m.x - m.w - 12)) > 1) continue;
          if (!overlaps(b) && !onDot(b)) { pick = k; align = a; }
        }
        if (pick >= 0) break;
      }
      if (pick < 0) { pick = Math.max(0, inSight.indexOf(true)); align = first; }
      const c = s.cands[pick]!;
      l.pos = c.pos; l.alt = c.alt; l.nrm = c.nrm; l.align = align;
      place(l);
    };
    const measure = (l: Label, at: THREE.Vector3) => {
      const el = l.el;
      const p = this.tmp.copy(at).project(this.camera);
      const x = ((p.x + 1) / 2) * this.vw, y = ((1 - p.y) / 2) * this.vh;
      // The size as the browser last laid it out, told by a watcher (labelSize): no layout read here,
      // where the page has just been changed and a read would lay out all of it again (SPEC 18.3, 52.5).
      // Read once for a label not yet laid out.
      const { w, h } = this.labelSize(el);
      let x0 = x - w / 2, y0 = y - h / 2;
      if (l.align === 'left') x0 = x + 12;
      else if (l.align === 'right') x0 = x - w - 12;
      else if (l.align === 'above') y0 = y - h - 10;
      else if (l.align === 'below') y0 = y + 10;
      else if (l.align === 'tip') { x0 = x + 12; y0 = y - h - 12; }
      // keep inside the axes (left of the colour bar)
      x0 = Math.max(4, Math.min(this.vw - COLOURBAR_W - w, x0));
      y0 = Math.max(4, Math.min(this.vh - h - 4, y0));
      return { x, w, x0, y0, box: { x0: x0 - 2, y0: y0 - 1, x1: x0 + w + 2, y1: y0 + h + 1 } };
    };
    const place = (l: Label) => {
      const el = l.el;
      if (!l.shown || el.hidden || (l.optional && !labelsOn)) { el.style.visibility = 'hidden'; return; }
      const at = l.alt && l.nrm && l.nrm.x * cx + l.nrm.y * cy + l.nrm.z * cz < 0 ? l.alt : l.pos;
      let { x0, y0, box } = measure(l, at);
      // the white dot's tip keeps clear of the key printed over the figure (SPEC 53; nothing is printed
      // over anything): below the dot instead of above it, else under the key, its pointer turned up
      if (l === this.markLabels.tip) {
        const k = this.keepClear;
        const hit = (b: typeof box) => !!k && b.x0 < k.x1 && b.x1 > k.x0 && b.y0 < k.y1 && b.y1 > k.y0;
        let below = false;
        if (hit(box)) {
          const h = box.y1 - box.y0 - 2, p = this.tmp.copy(at).project(this.camera);
          const y = ((1 - p.y) / 2) * this.vh;
          let ny = Math.min(this.vh - h - 4, y + 12);
          if (hit({ ...box, y0: ny - 1, y1: ny + h + 1 })) ny = Math.min(this.vh - h - 4, k!.y1 + 4);
          y0 = ny; box = { ...box, y0: ny - 1, y1: ny + h + 1 };
          below = true;
        }
        el.classList.toggle('tip-below', below);
      }
      const behind = l.test && this.hidden(at, 0.06);
      const show = !(behind && !l.fade) && !(l.yields && overlaps(box));
      el.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
      el.style.visibility = show ? 'visible' : 'hidden';
      if (l.fade) el.style.opacity = behind ? '0.45' : '';
      if (show) taken.push(box);
    };
    const L = this.markLabels;
    // The pin's name: above the pin, else below, left or right of it, the first of those clear of every
    // label placed before it (the white dot's data tip starts where the pin is) and of the key; where
    // none is clear it is not shown, rather than printed over another label.
    const placePin = (l: Label) => {
      l.align = 'above';
      if (!l.shown || l.el.hidden || (l.optional && !labelsOn)) { place(l); this.pinBox = null; return; }
      const k = this.keepClear;
      const onKey = (b: Box) => !!k && b.x0 < k.x1 && b.x1 > k.x0 && b.y0 < k.y1 && b.y1 > k.y0;
      const at = l.alt && l.nrm && l.nrm.x * cx + l.nrm.y * cy + l.nrm.z * cz < 0 ? l.alt : l.pos;
      const clear = (['above', 'below', 'left', 'right'] as const).find((a) => { l.align = a; const b = measure(l, at).box; return !overlaps(b) && !onKey(b); });
      l.align = clear ?? 'above';
      const was = l.yields;
      l.yields = clear === undefined;
      place(l);
      l.yields = was;
      this.pinBox = l.el.style.visibility === 'visible' ? measure(l, at).box : null;
    };
    for (const l of [...this.seamLabels, L.tip, L.dot2]) place(l);
    placePin(L.pin);
    for (const l of [...this.readLabels, ...this.pitLabels.map((p) => p.l), ...this.shapeLabels, ...this.contourLabels]) place(l);
    for (const s of this.startLabs) placeStart(s);
  }
  /** Where the pin's name was last put on screen (null when it is not shown): the walker's tip keeps
   *  clear of it. */
  private pinBox: { x0: number; y0: number; x1: number; y1: number } | null = null;

  private resize() {
    const r = this.host.getBoundingClientRect(); // on resize only
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    // A budget of drawing-buffer pixels (about 4 million), so a large screen at 2× does not quadruple
    // the work.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / Math.max(1, this.w * this.h)));
    if (Math.abs(this.renderer.getPixelRatio() - dpr) > 0.01) this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    for (const c of [...this.markGroup.children, ...this.contourGroup.children]) ((c as LineSegments2).material as LineMaterial).resolution.set(this.w, this.h);
    // Keep the reader's view; fit the same picture to the new size. Draw at once, so resizing (the
    // divider being dragged) never shows an empty canvas.
    this.refit();
    this.labelsDirty = true;
    this.dirty = true;
    if (this.sm && this.state && this.onScreen) this.drawNow();
    this.wake();
  }

  /** Double-click on the background resets the view; on the surface it puts the pin there (its first
   *  press has already taken the white dot there). */
  private onDbl = (e: MouseEvent) => {
    const at = this.pickLocal(e.offsetX, e.offsetY);
    if (!at) { this.resetCamera(true); return; }
    if (e.shiftKey) return;
    // the second press took a place (picked at the pointer's exact place, and the dot it chose put
    // there; this event's place may be rounded to a whole pixel): the pin goes to that very place, so
    // it and the dot coincide. With no such press just before, the place under the pointer.
    const P = this.lastPress, x = e.offsetX, y = e.offsetY;
    const fresh = !!P && performance.now() - P.t < 1000 && Math.abs(P.x - x) <= 4 && Math.abs(P.y - y) <= 4;
    this.onPin?.(fresh ? P!.at : at);
  };
  /** The camera (its two matrices), the surface (geomVersion) and the size the hover last read. */
  private hoverView = new Float64Array(35).fill(NaN);
  private hoverViewNow(out: Float64Array) {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const V = cam.matrixWorld.elements, P = cam.projectionMatrix.elements;
    for (let q = 0; q < 16; q++) { out[q] = V[q]!; out[16 + q] = P[q]!; }
    out[32] = this.geomVersion; out[33] = this.vw; out[34] = this.vh;
  }
  private hoverScratch = new Float64Array(35);
  private hoverViewChanged(): boolean {
    this.hoverViewNow(this.hoverScratch);
    for (let q = 0; q < 35; q++) if (this.hoverScratch[q] !== this.hoverView[q]) return true;
    return false;
  }
  private noteHoverView() { this.hoverViewNow(this.hoverView); }
  /** The place the last press on the shape took, where and when (for the double-click). */
  private lastPress: { at: UVPos; x: number; y: number; t: number } | null = null;
  private onContext = (e: Event) => { e.preventDefault(); };
  private onKeyShift = (e: KeyboardEvent) => {
    if (e.key !== 'Shift') return;
    this.shiftDown = e.type === 'keydown';
    if (this.hoverAt) { this.hoverPending = true; this.wake(); }
  };
  private onLeave = () => {
    this.hoverAt = null;
    this.hoverPending = true;
    this.wake();
  };
}

function clearGroup(g: THREE.Group) {
  for (const c of [...g.children]) {
    g.remove(c);
    if (c instanceof THREE.Group) { clearGroup(c); continue; } // a band's read-off lines, one group per face
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
  }
}

/** Triangle indices for a (NU + 1) × (NV + 1) grid, every `step`th vertex, front face outward. */
function gridIndex(NU: number, NV: number, step: number, outward: 1 | -1): Uint32Array {
  const W = NU + 1;
  const col: number[] = [], row: number[] = [];
  for (let i = 0; i < NU; i += step) col.push(i);
  col.push(NU);
  for (let j = 0; j < NV; j += step) row.push(j);
  row.push(NV);
  const idx = new Uint32Array((row.length - 1) * (col.length - 1) * 6);
  let p = 0;
  for (let jj = 0; jj < row.length - 1; jj++) {
    for (let ii = 0; ii < col.length - 1; ii++) {
      const a = row[jj]! * W + col[ii]!, b = row[jj]! * W + col[ii + 1]!;
      const c = row[jj + 1]! * W + col[ii]!, d = row[jj + 1]! * W + col[ii + 1]!;
      if (outward === 1) { idx[p++] = a; idx[p++] = b; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = c; }
      else { idx[p++] = a; idx[p++] = d; idx[p++] = b; idx[p++] = a; idx[p++] = c; idx[p++] = d; }
    }
  }
  return idx;
}

/** Normals of a u × v grid of points: cross of the two grid directions, wrapping where the shape wraps.
 *  Where every angle meets at one point (poles, the centre) use the next ring's average. Where that
 *  average comes to almost nothing, the up there depends on the angle: the horn torus's point (up is
 *  straight toward the axis, from every side), or the few places on a conoid's pole where the line
 *  turns round. Each such corner then takes the normal of its neighbours along the other coordinate
 *  (the same angle, one step either side), which is the up the surface has as it comes in. */
/** Half detail while moving (ShapeEngine.light): the most corners then; a change must cost more than
 *  LIGHT_COST ms, with changes no more than LIGHT_GAP ms apart, to bring it on; LIGHT_REST ms without
 *  a change brings full detail back. */
const LIGHT_CORNERS = 480 * 480, LIGHT_COST = 9, LIGHT_GAP = 80, LIGHT_REST = 400;

/** For the check scripts: a page opened with "#bytepaint" in its address paints the old way. */
const NO_PAIR_PAINT = (): boolean => { try { return /bytepaint/.test(location.hash); } catch { return false; } };

/** Where the surface stays on the page (SPEC 77): a page opened with "#pagefield", for the check
 *  scripts, and a browser that draws in software, where the card's work would land on the processor. */
const NO_CARD_FIELD = (r: THREE.WebGLRenderer): boolean => {
  try {
    if (/pagefield/.test(location.hash)) return true;
    const gl = r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
    return !/cardfield/.test(location.hash) && /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
  } catch { return true; }
};

/** A run's step at or under this (ms) is drawn on every frame, however late other work makes them. */
const RUN_LIGHT_STEP = 3;

/** From this many corners a mesh is flat-shaded (ShapeMesh.flat): 480 × 480 and finer. */
const FLAT_FROM = 230_000;

/** gridNormals for the corners on the mesh lines only (every corner of the given columns and rows):
 *  all a flat-shaded mesh needs, since only its lines use the normals (to sit just off the surface).
 *  One-sided at an edge that does not wrap; a corner with no slope keeps the normal it had. */
function lineNormals(P: Float32Array, N: Float32Array, NU: number, NV: number, shape: ShapeInfo, cols: readonly number[], rows: readonly number[], join = { u: true, v: true }) {
  const W = NU + 1;
  const wu = shape.u.wraps && shape.family !== 'strip' && join.u, wv = shape.v.wraps && join.v;
  const sign = shape.outward;
  const one = (i: number, j: number) => {
    let jp = j + 1, jm = j - 1;
    if (wv) { if (j === 0) jm = NV - 1; if (j === NV) jp = 1; } else { if (j === 0) jm = 0; if (j === NV) jp = NV; }
    let ip = j * W + i + 1, im = j * W + i - 1;
    if (wu) { if (i === 0) im = j * W + NU - 1; if (i === NU) ip = j * W + 1; }
    else { if (i === 0) im = j * W; if (i === NU) ip = j * W + NU; }
    const a = ip * 3, b = im * 3, c = (jp * W + i) * 3, d = (jm * W + i) * 3;
    const ux = P[a]! - P[b]!, uy = P[a + 1]! - P[b + 1]!, uz = P[a + 2]! - P[b + 2]!;
    const vx = P[c]! - P[d]!, vy = P[c + 1]! - P[d + 1]!, vz = P[c + 2]! - P[d + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-12) return;
    const k = (j * W + i) * 3, f = sign / len;
    N[k] = nx * f; N[k + 1] = ny * f; N[k + 2] = nz * f;
  };
  for (const i of cols) for (let j = 0; j <= NV; j++) one(i, j);
  for (const j of rows) for (let i = 0; i <= NU; i++) one(i, j);
}

function gridNormals(P: Float32Array, N: Float32Array, NU: number, NV: number, shape: ShapeInfo, relief = false, join = { u: true, v: true }) {
  const W = NU + 1;
  const strip = shape.family === 'strip';
  // The Möbius strip is never averaged across its join: each end column takes its neighbour across the
  // join on the mirrored row ((A + 360°, s) is (A, 1 − s)), which is the same surface continued, so
  // each end gets its own true normal (the two ends' normals are opposite, as the strip has one side,
  // and each face is lit from the side the camera sees). With relief on the surface jumps there, so
  // the ends take one-sided differences instead.
  // (`join`: false where relief is on and the pairs do not join across that seam: one-sided there)
  const wu = shape.u.wraps && !strip && join.u, wv = shape.v.wraps && join.v;
  const sign = shape.outward;
  const degenerate: number[] = [];
  for (let j = 0; j <= NV; j++) {
    let jp = j + 1, jm = j - 1;
    if (wv) { if (j === 0) jm = NV - 1; if (j === NV) jp = 1; } else { if (j === 0) jm = 0; if (j === NV) jp = NV; }
    for (let i = 0; i <= NU; i++) {
      let ip = j * W + i + 1, im = j * W + i - 1;
      if (wu) { if (i === 0) im = j * W + NU - 1; if (i === NU) ip = j * W + 1; }
      else if (strip && !relief) { if (i === 0) im = (NV - j) * W + NU - 1; if (i === NU) ip = (NV - j) * W + 1; }
      else { if (i === 0) im = j * W; if (i === NU) ip = j * W + NU; }
      const a = ip * 3, b = im * 3, c = (jp * W + i) * 3, d = (jm * W + i) * 3;
      const ux = P[a]! - P[b]!, uy = P[a + 1]! - P[b + 1]!, uz = P[a + 2]! - P[b + 2]!;
      const vx = P[c]! - P[d]!, vy = P[c + 1]! - P[d + 1]!, vz = P[c + 2]! - P[d + 2]!;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      // (the square root of the sum, not Math.hypot, which costs several times more: a run with relief
      // works these out for every point on every step)
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const k = (j * W + i) * 3;
      if (len < 1e-12) { degenerate.push(j); N[k] = 0; N[k + 1] = 0; N[k + 2] = 0; continue; }
      nx *= sign / len; ny *= sign / len; nz *= sign / len;
      N[k] = nx; N[k + 1] = ny; N[k + 2] = nz;
    }
  }
  for (const j of [...new Set(degenerate)]) {
    const jn = j === 0 ? 1 : j === NV ? NV - 1 : j + 1;
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < NU; i++) {
      const k = (jn * W + i) * 3;
      sx += N[k]!; sy += N[k + 1]!; sz += N[k + 2]!;
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    if (l >= 0.5 * NU) {
      for (let i = 0; i <= NU; i++) {
        const k = (j * W + i) * 3;
        if (N[k] === 0 && N[k + 1] === 0 && N[k + 2] === 0) { N[k] = sx / l; N[k + 1] = sy / l; N[k + 2] = sz / l; }
      }
      continue;
    }
    const ja = j > 0 ? j - 1 : -1, jb = j < NV ? j + 1 : -1;
    for (let i = 0; i <= NU; i++) {
      const k = (j * W + i) * 3;
      if (N[k] !== 0 || N[k + 1] !== 0 || N[k + 2] !== 0) continue;
      let ax = 0, ay = 0, az = 0;
      for (const jn of [ja, jb]) {
        if (jn < 0) continue;
        const q = (jn * W + i) * 3;
        ax += N[q]!; ay += N[q + 1]!; az += N[q + 2]!;
      }
      const al = Math.hypot(ax, ay, az) || 1;
      N[k] = ax / al; N[k + 1] = ay / al; N[k + 2] = az / al;
    }
  }
}
