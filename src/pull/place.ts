/* Placing names on the sheet of "Pull a number out" (SPEC.md section 21): every name sits on its
   mark or is tied to it by a thin leader; no name overlaps another name or covers the tip of a mark.

   Pure and cheap (a few thousand comparisons), so the names of the marks that follow your position
   can be placed again every frame. A name keeps the side it had while that side stays clear, so it
   does not jump about as its mark moves. */

export interface Box { x: number; y: number; w: number; h: number }

export interface Area {
  /** The square of the axes, in pixels: names stay inside it. */
  x0: number; y0: number; S: number;
}

export interface Obstacles {
  /** Names already placed: never overlapped. */
  boxes: Box[];
  /** Tips of marks (arrow tips, dots, (0, 0)): never covered. */
  tips: number[];
  /** Points along lines, flat x, y, x, y …: covered as little as possible. */
  soft: number[];
  /** Points never covered at all (along the arc, at arrowheads), flat x, y …. */
  never?: number[];
  /** Points along arrow shafts (about every 6 px): at most one of them may be covered. */
  shafts?: number[];
}

export interface Ask {
  w: number; h: number;
  /** The point of the mark the name belongs to. */
  ax: number; ay: number;
  /** The side it would rather sit on (a direction on screen, need not be of length 1). */
  prefer?: [number, number];
  /** The candidate it had last time (from `Placed.idx`), kept while it is clear. */
  keep?: number;
  /** Where its centre sat last time, relative to its mark: sides near that cost less (no jumps). */
  was?: [number, number];
  /** Keep out of this circle where it can (the area that moving arrows sweep). */
  avoid?: { cx: number; cy: number; r: number };
  /** How much each covered soft point costs (default 1). */
  softCost?: number;
  /** The nearest gap allowed (0: touching the mark; 1 and up: away from it, with a leader). */
  minRing?: number;
}

export interface Placed { box: Box; leader: boolean; idx: number; score: number }

const D = Math.SQRT1_2;
/** Sides, right first, then round; above and below also with the name running off to one side
 *  (a name is much wider than tall). `al`: 0 centred on the anchor, 1 starting at it, −1 ending at it. */
const DIRS: { d: [number, number]; al: number }[] = [
  { d: [1, 0], al: 0 }, { d: [D, -D], al: 0 }, { d: [0, -1], al: 0 }, { d: [-D, -D], al: 0 },
  { d: [-1, 0], al: 0 }, { d: [-D, D], al: 0 }, { d: [0, 1], al: 0 }, { d: [D, D], al: 0 },
  { d: [0, -1], al: 1 }, { d: [0, -1], al: -1 }, { d: [0, 1], al: 1 }, { d: [0, 1], al: -1 },
];
/** Gaps from the mark to the name: the first touches the mark, the others need a leader. */
const GAPS = [3, 16, 32, 52, 78];
export const CANDIDATES = DIRS.length * GAPS.length;

/** The box for candidate i round the anchor. */
export function candidate(a: Ask, i: number): Box {
  const { d: [dx, dy], al } = DIRS[i % DIRS.length]!;
  const g = GAPS[Math.floor(i / DIRS.length)]!;
  const cx = a.ax + dx * (g + a.w / 2) + al * (a.w / 2 - 6), cy = a.ay + dy * (g + a.h / 2);
  return { x: cx - a.w / 2, y: cy - a.h / 2, w: a.w, h: a.h };
}

export const overlaps = (a: Box, b: Box, pad = 2): boolean =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

const inside = (b: Box, x: number, y: number, pad: number) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad;

/** The point of a box nearest to (x, y): where a leader meets it. */
export function nearestOnBox(b: Box, x: number, y: number): [number, number] {
  return [Math.max(b.x, Math.min(b.x + b.w, x)), Math.max(b.y, Math.min(b.y + b.h, y))];
}

/** Distance from (x, y) to the nearest point of a box (0 inside). */
const boxDist = (b: Box, x: number, y: number) => {
  const [nx, ny] = nearestOnBox(b, x, y);
  return Math.hypot(nx - x, ny - y);
};

/** Place one name. Always returns a box inside the area; `score` is Infinity only when every side
 *  breaks a hard rule (then the least bad one is returned). */
export function place(a: Ask, area: Area, ob: Obstacles): Placed {
  const softCost = a.softCost ?? 1;
  let pl = 0, pm = 0;
  if (a.prefer) { const l = Math.hypot(a.prefer[0], a.prefer[1]); if (l > 1e-9) { pl = a.prefer[0] / l; pm = a.prefer[1] / l; } }
  let best: Placed | null = null;
  let fallback: Placed | null = null;
  for (let i = 0; i < CANDIDATES; i++) {
    const b = candidate(a, i);
    // a name above or below its mark may slide sideways to stay on the paper
    if (DIRS[i % DIRS.length]!.d[0] === 0) b.x = Math.max(area.x0 + 2, Math.min(area.x0 + area.S - 2 - b.w, b.x));
    if (b.x < area.x0 + 2 || b.y < area.y0 + 2 || b.x + b.w > area.x0 + area.S - 2 || b.y + b.h > area.y0 + area.S - 2) continue;
    const ring = Math.floor(i / DIRS.length);
    if (ring < (a.minRing ?? 0)) continue;
    const { d: [dx, dy] } = DIRS[i % DIRS.length]!;
    let soft = 0;
    for (let j = 0; j < ob.soft.length; j += 2) if (inside(b, ob.soft[j]!, ob.soft[j + 1]!, 1)) soft++;
    let score = soft * softCost + ring * 2.5 + (a.prefer ? (1 - (dx * pl + dy * pm)) * 1.5 : 0);
    if (a.avoid && boxDist(b, a.avoid.cx, a.avoid.cy) < a.avoid.r) score += 6;
    if (a.keep === i) score -= 10;
    if (a.was) score += Math.hypot(b.x + b.w / 2 - a.ax - a.was[0], b.y + b.h / 2 - a.ay - a.was[1]) / 12;
    // a leader that runs over shafts, the arc or tips is hard to follow
    if (ring > 0) {
      const [nx, ny] = nearestOnBox(b, a.ax, a.ay);
      const len = Math.hypot(nx - a.ax, ny - a.ay);
      if (len > 8) {
        const near = (pts: number[] | undefined) => {
          let n = 0;
          if (!pts) return 0;
          for (let j = 0; j < pts.length; j += 2) {
            const px = pts[j]!, py = pts[j + 1]!;
            // distance from the point to the leader, leaving out its first 6 px (where it meets its mark)
            const u = ((px - a.ax) * (nx - a.ax) + (py - a.ay) * (ny - a.ay)) / (len * len);
            if (u * len < 6 || u > 1) continue;
            if (Math.hypot(a.ax + u * (nx - a.ax) - px, a.ay + u * (ny - a.ay) - py) < 3) n++;
          }
          return n;
        };
        score += 2 * (near(ob.shafts) + near(ob.never)) + 4 * near(ob.tips);
      }
    }
    // how badly a hard rule is broken: covering another name or the arc is worst, then a tip, then
    // more than a few pixels of a shaft (used only when every side breaks one)
    let bad = 0;
    for (const o of ob.boxes) if (overlaps(b, o)) { bad += 1000; break; }
    const nv = ob.never;
    if (nv) for (let j = 0; j < nv.length; j += 2) if (inside(b, nv[j]!, nv[j + 1]!, 2)) { bad += 1000; break; }
    for (let j = 0; j < ob.tips.length; j += 2) if (inside(b, ob.tips[j]!, ob.tips[j + 1]!, 4)) { bad += 300; break; }
    const sh = ob.shafts;
    if (sh) {
      let n = 0;
      for (let j = 0; j < sh.length; j += 2) if (inside(b, sh[j]!, sh[j + 1]!, 1)) n++;
      if (n > 1) bad += 40 * (n - 1);
    }
    const p: Placed = { box: b, leader: ring > 0, idx: i, score };
    if (bad) { if (!fallback || score + bad < fallback.score) fallback = { ...p, score: score + bad }; continue; }
    if (!best || score < best.score) best = p;
  }
  if (best) return best;
  if (fallback) return { ...fallback, score: Infinity };
  // nothing fits inside the area at all: pin it inside the top left corner
  return { box: { x: area.x0 + 3, y: area.y0 + 3, w: a.w, h: a.h }, leader: true, idx: -1, score: Infinity };
}

/** Points every `step` pixels along a segment, pushed onto `out` (flat x, y). */
export function sampleSegment(out: number[], x1: number, y1: number, x2: number, y2: number, step = 6): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
  for (let i = 0; i <= n; i++) out.push(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
}
