/* The dragged dot off the edge of the shape (SPEC 52.4): the last place on the shape on the way from
   where the pointer last was on it (a) to where the pointer is now (b). Screen px; `hit` is the pick
   (null over the background). Steps out from a (at most 4 px a step, at most 48 steps) to the first
   miss, then halves the step between the last hit and that miss six times. */

export function lastOnWay<T>(ax: number, ay: number, bx: number, by: number, hit: (x: number, y: number) => T | null): T | null {
  const dx = bx - ax, dy = by - ay;
  const n = Math.min(48, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4)));
  let lo = 0, hi = 1, good: T | null = null;
  for (let k = 1; k <= n; k++) {
    const t = k / n, q = hit(ax + dx * t, ay + dy * t);
    if (!q) { hi = t; break; }
    lo = t; good = q;
  }
  for (let k = 0; k < 6; k++) {
    const t = (lo + hi) / 2, q = hit(ax + dx * t, ay + dy * t);
    if (q) { lo = t; good = q; } else hi = t;
  }
  return good ?? hit(ax, ay);
}
