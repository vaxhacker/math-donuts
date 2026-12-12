/* Reading a typed whole number (SPEC.md section 23.1 item 1), and a value typed into a row of the list
   (section 57.2), by the same rules. */

import { NUMBER_LIMIT, hundredth } from '../core/limits';
import { fmtNum } from '../core/format';

export type Typed = { ok: true; n: number } | { ok: false; why: string };

/** Either minus sign and spaces around are taken; a comma is not guessed at. */
const clean = (raw: string): string => raw.trim().replace(/^[−–]/, '-');
const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)$/;
function notNumber(raw: string): Typed {
  const t = raw.trim();
  const shown = t.length > 6 ? `${t.slice(0, 5)}…` : t;
  if (/^[-+−–]?\d*,\d+$/.test(t)) return { ok: false, why: `“${shown}”: use a point, not a comma.` };
  return { ok: false, why: `“${shown}” is not a number: use digits and a minus sign.` };
}
/** How many decimals a typed number has ("2.50" has 2). */
const decimalsOf = (s: string): number => (s.includes('.') ? s.split('.')[1]!.length : 0);

/** "97", "-7", "−7" (the real minus), "+5", with spaces around: a whole number from −99 to 99 (with
 *  `halves`, on the Möbius strip, a half number such as 2.5 too; with `any`, on the flat sheet, any
 *  number to 2 decimals). Anything else gives one line of why. */
export function parseWhole(raw: string, halves = false, any = false): Typed {
  const s = clean(raw);
  if (s === '') return { ok: false, why: any ? 'Type a number first.' : halves ? 'Type a whole or half number first.' : 'Type a whole number first.' };
  if (!NUMBER.test(s)) return notNumber(raw);
  const v = Number(s);
  // on the Möbius strip half numbers join up too (SPEC 26.3): 2.5, −0.5, 1.50
  // (decimals counted in the typed text, trailing zeros aside: "1.500" has 2, ".000000005" has 9)
  if (any && decimalsOf(s.replace(/(\.\d*?)0+$/, '$1')) > 2) return { ok: false, why: `${s.length > 9 ? `${s.slice(0, 8)}…` : s}: at most 2 decimals.` };
  if (!any && halves && !Number.isInteger(v) && !Number.isInteger(2 * v)) return { ok: false, why: `${fmtNum(v, 6)} is not a whole or half number: on this strip only those join up.` };
  if (!any && !halves && !Number.isInteger(v)) return { ok: false, why: `${fmtNum(v, 6)} is not a whole number: no decimal point.` };
  if (Math.abs(v) > NUMBER_LIMIT) return { ok: false, why: `${fmtNum(v)} is past ${v > 0 ? '' : '−'}${NUMBER_LIMIT}: the numbers go from −${NUMBER_LIMIT} to ${NUMBER_LIMIT}.` };
  return { ok: true, n: hundredth(v) };
}

/** A value typed into a row (SPEC 57.2): from `min` to `max`, with at most `decimals` decimals; with
 *  `deg`, a trailing ° is taken and 360 is 0. */
export function parseRowValue(raw: string, r: { min: number; max: number; decimals: number; deg?: boolean }): Typed {
  let s = clean(raw);
  if (r.deg) s = s.replace(/\s*°$/, '');
  if (s === '') return { ok: false, why: 'Type a number first.' };
  if (!NUMBER.test(s)) return notNumber(raw);
  const v = Number(s);
  const unit = r.deg ? '°' : '';
  const shown = `${fmtNum(v, 6)}${unit}`;
  if (decimalsOf(s) > r.decimals && Math.abs(v * 10 ** r.decimals - Math.round(v * 10 ** r.decimals)) > 1e-6) {
    return { ok: false, why: r.decimals === 0 ? `${shown} is not whole: whole numbers only here.` : `${shown}: at most ${r.decimals === 1 ? '1 decimal' : `${r.decimals} decimals`}.` };
  }
  if (v > r.max + 1e-9) return { ok: false, why: `${shown} is past ${fmtNum(r.max)}${unit}.` };
  if (v < r.min - 1e-9) return { ok: false, why: `${shown} is below ${fmtNum(r.min)}${unit}.` };
  const n = r.deg && v >= 360 ? v - 360 : v;
  return { ok: true, n: n === 0 ? 0 : n };
}
