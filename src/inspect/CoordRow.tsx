/* One coordinate of a dot, as a picker row: its name in the shape's own words, − / + (hold to repeat;
   5° a press, 1° with Shift; 0.05 and 0.01 for a distance) and the value itself as a field: click it,
   type a number, Enter. Angles wrap where the coordinate wraps; distances stop at their ends. */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { fmtCoord, wrapCoord, type Coord } from '../core';

/** The value one step on: wrapped where the coordinate wraps, stopped at its ends otherwise. With
 *  `flips` (the angle round the Möbius strip) it is left past 360° or below 0°: the store then puts the
 *  position on the other side of the middle line, which moves the other coordinate too. */
export function stepCoord(c: Coord, value: number, dir: 1 | -1, fine: boolean, flips = false): number {
  const step = c.unit === '°' ? (fine ? 1 : 5) : fine ? 0.01 : 0.05;
  return setCoord(c, Math.round((value + dir * step) * 1000) / 1000, flips);
}

/** A typed or stepped value made valid for the coordinate. */
export function setCoord(c: Coord, value: number, flips = false): number {
  if (!Number.isFinite(value)) return c.min;
  if (c.wraps && flips) return value;
  if (c.wraps) {
    const w = wrapCoord(c, value);
    return Math.abs(w - c.max) < 1e-9 ? c.min : w;
  }
  return Math.max(c.min, Math.min(c.max, value));
}

/** Read what was typed: "64", "64°", " 0.3 ", "−12" (the real minus sign too). */
export function parseCoord(text: string): number {
  const s = text.replace(/[°\s]/g, '').replace('−', '-');
  // (an empty box is no number: Number('') would be 0)
  return s === '' ? NaN : Number(s);
}

export function CoordRow(props: {
  coord: Coord;
  value: number;
  /** Name shown before the coordinate's own words, e.g. "A". In the plain text colour: blue and
   *  orange are x and y on this page, nothing else. */
  short: string;
  onChange(v: number): void;
  /** A reading that belongs to this coordinate, in a slot of one width after the − field + (how far
   *  the hollow dot is from the white dot, this way). */
  after?: ReactNode;
  /** For screen readers: which dot. */
  dot: string;
  /** The angle round the Möbius strip: a value past 360° or below 0° is handed on as it is, and the
   *  store puts the position on the other side of the middle line. */
  flips?: boolean;
  /** Kept in its place, dimmed and not pressable (the hollow dot while it is not on the shape). */
  disabled?: boolean;
}) {
  const { coord: c, value, onChange } = props;
  const flips = !!props.flips;
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef(value);
  latest.current = value;

  const stop = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => stop, []);

  // hold to repeat: one step at once, then after a pause a step every 70 ms until let go
  const press = (dir: 1 | -1) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // a draft typed in the field and not yet applied is dropped first: the step is what counts, and
    // leaving the field afterwards puts nothing back
    edited.current = false;
    setText(null);
    const fine = e.shiftKey;
    // (with flips the store's own value comes back on the next render: the position may have changed
    // sides, so a value past 360° is not kept here)
    const once = () => { const v = stepCoord(c, latest.current, dir, fine, flips); if (!flips) latest.current = v; onChange(v); };
    once();
    stop();
    const again = () => { once(); timer.current = window.setTimeout(again, 70); };
    timer.current = window.setTimeout(again, 400);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  // the keyboard (Enter, Space) clicks without a pointer
  const key = (dir: 1 | -1) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) onChange(stepCoord(c, value, dir, e.shiftKey, flips));
  };

  // Only text the reader typed is committed (once, on Enter or on leaving the field): a field that was
  // only focused, or stepped with the arrow keys, or left with Escape, puts nothing back.
  const edited = useRef(false);
  const commit = () => {
    const was = edited.current;
    edited.current = false;
    if (text === null) return;
    setText(null);
    if (!was) return;
    const v = parseCoord(text);
    if (Number.isFinite(v)) onChange(setCoord(c, v, flips));
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); (e.target as HTMLInputElement).blur(); }
    else if (e.key === 'Escape') { edited.current = false; setText(null); (e.target as HTMLInputElement).blur(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      edited.current = false;
      setText(null);
      onChange(stepCoord(c, value, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey, flips));
    }
  };
  const shown = fmtCoord(value, c.unit);
  const name = `${props.dot}: ${c.plain}`;
  const off = !!props.disabled;
  return (
    <div className={'coord-row' + (off ? ' is-off' : '')}>
      {/* (the flat sheet's coordinates are their own short names: "across", not "across (across)") */}
      <span className="coord-name">{props.short === c.plain ? c.plain : `${props.short} (${c.plain})`}</span>
      <span className="coord-ctl">
        <button type="button" className="coord-step" aria-label={`${name}, less`} disabled={off} onPointerDown={press(-1)}
          onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onClick={key(-1)}>{'−'}</button>
        <input
          className="coord-field num"
          disabled={off}
          aria-label={name}
          inputMode="decimal"
          value={text ?? shown}
          onFocus={(e) => { edited.current = false; setText(null); const el = e.target; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); }}
          onChange={(e) => { edited.current = true; setText(e.target.value); }}
          onBlur={commit}
          onKeyDown={onKey}
        />
        <button type="button" className="coord-step" aria-label={`${name}, more`} disabled={off} onPointerDown={press(1)}
          onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onClick={key(1)}>+</button>
      </span>
      {props.after !== undefined ? <span className="coord-after num">{props.after}</span> : null}
    </div>
  );
}
