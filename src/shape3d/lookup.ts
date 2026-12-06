/* The multiplicity lookup (SPEC 27.1, "the words that landed"): at a position, find the nearest line
   where patterns store (1, 0), within 1.5°, and list each pattern there with the pair it stores at
   that place, then how many. Shared by the white dot's data tip and the pointer's. */

import { fmtCoord, fmtNum, fmtPair, type ShapeInfo } from '../core';
import { nearestPlace, nearestDot, storesWords, fracWords, isStartEnd, type Frac, type MarkSet } from '../core/marks';
import { fades } from '../core/shapes';

export { storesWords, fracWords };

/* The start / end place (SPEC 27.1): at 0° every pattern stores (1, 0), since n × 0° = 0° for every n
   (and at the far end of a line with two ends, every whole number does). True of every list, so the
   figure draws it plain grey and names it; the tip still counts it. "start / end" are the owner's words. */

/** "start / end" on a line that closes (the start is the end); "start" or "end" on a line with two ends. */
function startEndName(f: Frac, wraps: boolean): string {
  return wraps ? 'start / end' : f.p === 0 ? 'start' : 'end';
}

/** " stores (1, 0)", or on the disc family and the sphere "’s pair points along (1, 0)". */
const oneStores = (shape: ShapeInfo) => (fades(shape) ? '’s pair points along (1, 0)' : ' stores (1, 0)');

/** The figure's label(s) for the start / end line: one where the line closes, one at each end of the
 *  sheet's line (the far end only when a whole number is there). */
export function startEndLabels(shape: ShapeInfo, ms: MarkSet): { end: boolean; text: string }[] {
  const v = oneStores(shape);
  const line = ms.places.some((p) => p.f.p === 0);
  const ring = ms.dots.some((d) => d.f.p === 0);
  if (shape.u.wraps) {
    if (line && ring) return [{ end: false, text: `start / end: every whole number${v} here; every half number at the ring` }];
    if (ring) return [{ end: false, text: `start / end: every half number${v} at this ring` }];
    return line ? [{ end: false, text: `start / end: every pattern${v} here` }] : [];
  }
  const out: { end: boolean; text: string }[] = [];
  if (line) out.push({ end: false, text: `start: every pattern${v} here` });
  if (ms.places.some((p) => p.f.p === p.f.q)) out.push({ end: true, text: `end: every whole number${v} here` });
  return out;
}

/** The tip's count at the start / end place: "start / end: all 6 patterns store (1, 0) here". */
function startEndCount(shape: ShapeInfo, f: Frac, count: number, who: 'pattern' | 'whole number'): string {
  const name = startEndName(f, shape.u.wraps);
  const all = count === 2 ? 'both' : `all ${count}`;
  if (fades(shape)) return count === 1 ? `${name}: the one ${who}’s pair points along (1, 0) here` : `${name}: ${all} ${who}s’ pairs point along (1, 0) here`;
  return count === 1 ? `${name}: the one ${who} stores (1, 0) here` : `${name}: ${all} ${who}s store (1, 0) here`;
}

/** Lines within this much of the position (1.5° of the way round; the same share of a distance). */
export const NEAR = 1.5 / 360;
/** At most this many patterns are listed in a data tip; the rest are counted. */
const MOST = 8;

/** The place's coordinate value: "180°", or "0.5" on a distance. */
export function placeValue(shape: ShapeInfo, t: number): number {
  return shape.u.min + t * (shape.u.max - shape.u.min);
}

/** The lookup's tip rows at (u, v); [] when nothing in the shape is counted. */
export function lookupRows(shape: ShapeInfo, ms: MarkSet | null, u: number, v: number): [string, string][] {
  if (!ms || (!ms.patterns.length && !ms.dots.length)) return [];
  const w = storesWords(shape);
  const t = (u - shape.u.min) / (shape.u.max - shape.u.min);
  // the Möbius strip's half numbers: a point on an edge (within 3° round and 0.06 across)
  const dot = ms.dots.length ? nearestDot(ms, t, v, 3 / 360) : null;
  if (dot) {
    const pu = placeValue(shape, dot.t);
    const rows: [string, string][] = [['point at', `${fmtCoord(pu, shape.u.unit)}, edge ${dot.edge} across`]];
    for (const n of [...dot.halves, ...dot.wholes].slice(0, MOST)) rows.push([`pattern ${fmtNum(n)} stores`, fmtPair(shape.pattern(n, 0, pu, dot.edge))]);
    rows.push(['multiplicity', isStartEnd(dot.f) ? startEndCount(shape, dot.f, dot.count, 'pattern') : w.count(dot.count)]);
    return rows;
  }
  const at = nearestPlace(ms, t, NEAR);
  if (!at) return [['multiplicity', w.none]];
  const pu = placeValue(shape, at.t);
  const se = isStartEnd(at.f);
  const rows: [string, string][] = [['line at', `${fmtCoord(pu, shape.u.unit)}, ${se ? startEndName(at.f, shape.u.wraps) : fracWords(at.f, shape.u.wraps)}`]];
  for (const n of at.ns.slice(0, MOST)) {
    // the lookup itself: the pair the pattern stores at that place, worked out (it is along (1, 0):
    // 1, or r^|n| on the disc family, (sin T)^|n| on the sphere, with y 0 to 2 decimals)
    rows.push([`pattern ${fmtNum(n)} stores`, fmtPair(shape.pattern(n, 0, pu, v))]);
  }
  if (at.ns.length > MOST) rows.push(['and', `${at.ns.length - MOST} more: all in the figure below`]);
  // at the start / end the count is named, not hidden: on the sheet's far end, and on the Möbius strip's
  // 0° line away from the half numbers' ring, only the whole numbers are there
  const who = at.f.p === at.f.q || ms.halves.length ? 'whole number' : 'pattern';
  rows.push(['multiplicity', se ? startEndCount(shape, at.f, at.ns.length, who) : w.count(at.ns.length)]);
  return rows;
}
