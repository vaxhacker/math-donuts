/* Drawing a fast wave truthfully, and cheaply (SPEC.md section 23.2). Pure, no DOM.

   The positions along a line are many (12 for each time the fastest pattern goes round: 1,165 for
   pattern 97), more than the pixels across a plot. Two ways to draw them:
   - the line: within each pixel column only the first, lowest, highest and last point matter to the
     eye, so a path never has more than four points a column, whatever the count;
   - the band: where a wave goes round more often than once every 3 pixels its single waves cannot be
     told apart, so the figure fills the band it covers (its highest and lowest value in each pixel
     column) and says so in one line. */

/** Below this many pixels for each time the fastest pattern goes round, draw the band. (At 3 to 5 a
 *  line 1.5 px wide already beats against the pixels and shows a slow pattern that is not there.) */
export const BAND_PX = 6;

/** For a length (no steady wave under it to beat against the pixels) the line holds down to 3 px. */
export const LENGTH_BAND_PX = 3;

/** The one line a figure prints when it draws the band. */
export const TOO_FINE = 'too fine to draw each wave: the band it fills';

/** Is a wave going round `cycles` times across `widthPx` pixels too fine to draw each wave? */
export function tooFine(widthPx: number, cycles: number, bandPx = BAND_PX): boolean {
  return cycles > 0 && widthPx > 0 && widthPx / cycles < bandPx;
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * The SVG path through the points (px[i], py[i]), in pixels, px rising. NaN in py breaks the line.
 * Where more than two points share a pixel column, only that column's first, lowest, highest and last
 * point are kept: the drawn line is the same, and the path stays small.
 */
export function wavePath(px: ArrayLike<number>, py: ArrayLike<number>): string {
  const n = px.length;
  const out: string[] = [];
  let pen = false;
  let col = NaN, lo = 0, hi = 0, lastY = 0, loX = 0, hiX = 0, lastX = 0, colN = 0;
  const flush = () => {
    if (!colN) return;
    if (colN === 1) { out.push(`L${f1(lastX)} ${f1(lastY)}`); return; }
    // the first point is already drawn; the low and high in the order they came, then the last
    if (loX <= hiX) { out.push(`L${f1(loX)} ${f1(lo)}L${f1(hiX)} ${f1(hi)}`); } else { out.push(`L${f1(hiX)} ${f1(hi)}L${f1(loX)} ${f1(lo)}`); }
    out.push(`L${f1(lastX)} ${f1(lastY)}`);
  };
  for (let i = 0; i < n; i++) {
    const x = px[i]!, y = py[i]!;
    if (!Number.isFinite(y)) { flush(); colN = 0; col = NaN; pen = false; continue; }
    const c = Math.floor(x);
    if (!pen) {
      out.push(`M${f1(x)} ${f1(y)}`);
      pen = true; col = c; colN = 0; lo = hi = y; loX = hiX = x;
      continue;
    }
    if (c !== col) {
      flush();
      col = c; colN = 0; lo = hi = y; loX = hiX = x;
    }
    colN++;
    if (y < lo) { lo = y; loX = x; }
    if (y > hi) { hi = y; hiX = x; }
    lastX = x; lastY = y;
  }
  flush();
  return out.join('');
}

/**
 * The band the points fill: in each pixel column (px rising) the highest and lowest py, joined into
 * one closed shape (one shape per run of finite values). Neighbouring columns overlap by their
 * shared edge so the band has no gaps. `win` (pixels): each column takes the highest and lowest over
 * that many columns round it, one whole wave of the fastest pattern, so the band is the range the
 * wave covers there and does not itself beat against the pixels.
 */
export function bandPath(px: ArrayLike<number>, py: ArrayLike<number>, win = 1): string {
  const n = px.length;
  const parts: string[] = [];
  let cols: { x: number; lo: number; hi: number }[] = [];
  const close = () => {
    if (cols.length) {
      const h = Math.max(0, Math.ceil((win - 1) / 2));
      const lo = cols.map((_, i) => { let m = Infinity; for (let j = Math.max(0, i - h); j <= Math.min(cols.length - 1, i + h); j++) m = Math.min(m, cols[j]!.lo); return m; });
      const hi = cols.map((_, i) => { let m = -Infinity; for (let j = Math.max(0, i - h); j <= Math.min(cols.length - 1, i + h); j++) m = Math.max(m, cols[j]!.hi); return m; });
      let d = `M${f1(cols[0]!.x)} ${f1(lo[0]!)}`;
      for (let i = 0; i < cols.length; i++) d += `L${f1(cols[i]!.x)} ${f1(lo[i]!)}`;
      for (let i = cols.length - 1; i >= 0; i--) d += `L${f1(cols[i]!.x)} ${f1(hi[i]!)}`;
      parts.push(d + 'Z');
    }
    cols = [];
  };
  let col = NaN;
  let prevLo = NaN, prevHi = NaN;
  for (let i = 0; i < n; i++) {
    const x = px[i]!, y = py[i]!;
    if (!Number.isFinite(y)) { close(); col = NaN; prevLo = prevHi = NaN; continue; }
    const c = Math.floor(x);
    if (c !== col || !cols.length) {
      // a new column starts where the last one ended, so the band is joined up
      const lo0 = Number.isFinite(prevLo) ? Math.min(y, prevLo) : y, hi0 = Number.isFinite(prevHi) ? Math.max(y, prevHi) : y;
      cols.push({ x, lo: lo0, hi: hi0 });
      col = c;
    } else {
      const k = cols[cols.length - 1]!;
      if (y < k.lo) k.lo = y;
      if (y > k.hi) k.hi = y;
      k.x = x;
    }
    prevLo = prevHi = y;
  }
  close();
  return parts.join('');
}
