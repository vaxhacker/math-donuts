/* The whole function in the top formula bar (SPEC.md section 22): the real cos / sin function the
   shape uses, one line for x and one for y. The text comes from src/core/formula.ts, which is held to
   src/core/shapes.ts by its tests.

   "The function" panel and "The function at your position" went: the first in section 34 (one
   pattern's formula is the SHAPE row of the maths box, every term written out is the list's maths),
   the second in section 63.1 (it repeated the arrows' table and Position's stored pair). Their code is
   in mothball/src/fn/. */

import { memo, useMemo } from 'react';
import { SHAPES, fades, fmtNum, isHalf, roundFlips, type ShapeInfo, type Term } from '../core';
import { printTerm, isZeroTerm, plain, type Tok } from '../core/formula';
import { amountText, startText } from '../core/row';
import type { Spread } from '../core/rings';
import { useStore } from '../store';
import { FxN } from '../ui/Fx';

/** Printed pieces as React: the reader's own numbers bold, powers raised. */
function T({ toks }: { toks: Tok[] }): JSX.Element {
  return (
    <>
      {toks.map((k, i) => (k.t === 'txt' ? k.s : k.t === 'n' ? <FxN key={i}>{k.s}</FxN> : <sup key={i} className="fn-sup"><T toks={k.toks} /></sup>))}
    </>
  );
}

/** At most this many terms in each part of the bar, then "+ 27 more". */
const BAR_TERMS = 6;
/** A part is kept to about this many characters (fewer terms if long ones need it), so x and y each
 *  fit whole in their half of the line, the count of the rest after them, from a 1440 px window up. */
const BAR_CHARS = 50;
/** The first line writes the same rows in the list's words; they are kept to about this many
 *  characters, so the line and the count after it fit whole beside its opening words. */
const ROW_CHARS = 66;

/** One row of the list in the list's own words and order, for the bar's first line: "number 1
 *  (amount 2)", and with a phase "number 3 (amount 2, phase 90°)". The number is given apart: it is
 *  bold there as it is on the line below. */
export function rowWords(shape: ShapeInfo, t: Term): { n: string; rest: string } {
  const n = shape.m !== 'unused' && t.m !== 0 ? `(${fmtNum(t.n)}, ${fmtNum(t.m)})` : fmtNum(t.n);
  const phase = startText(t.amount);
  return { n, rest: ` (amount ${amountText(t.amount)}${phase === '0°' ? '' : `, phase ${phase}`})` };
}

/** How the formula bar cuts the list: the terms written (those with an amount), how many of them
 *  each of its lines writes out (the same number on all, SPEC 63.2), and the x and y lines. */
export function barCut(shape: ShapeInfo, terms: Term[]): { shown: Term[]; n: number; x: { lead: string; body: Tok[] }[]; y: { lead: string; body: Tok[] }[] } {
  const shown = terms.filter((t) => !isZeroTerm(t));
  const build = (which: 'cos' | 'sin') => {
    const printed = shown.slice(0, BAR_TERMS).map((t) => printTerm(shape, t, which));
    const out: { lead: string; body: Tok[] }[] = [];
    let chars = 4;
    for (let i = 0; i < printed.length; i++) {
      const p = printed[i]!;
      const lead = i === 0 ? (p.sign < 0 ? '−' : '') : (p.sign < 0 ? ' − ' : ' + ');
      const len = lead.length + plain(p.body).length;
      if (i > 0 && chars + len > BAR_CHARS) break;
      chars += len;
      out.push({ lead, body: p.body });
    }
    return out;
  };
  const x = build('cos'), y = build('sin');
  // the rows in words (the first line): as many as it has room for
  let rows = 0, used = 0;
  for (const t of shown.slice(0, BAR_TERMS)) {
    const w = rowWords(shape, t);
    const len = (rows ? 3 : 0) + 7 + w.n.length + w.rest.length;
    if (rows > 0 && used + len > ROW_CHARS) break;
    used += len;
    rows += 1;
  }
  // every line shows the same terms: as many as all have room for
  const n = Math.min(x.length, y.length, rows);
  return { shown, n, x: x.slice(0, n), y: y.slice(0, n) };
}

/** What stands where a line stops short of the whole list: how many rows it does not write. */
export const moreWords = (left: number): string => ` + ${left} more`;

/** The whole function, a part for x and a part for y: "x = 2·cos(1·A) + 1·cos(3·A)",
 *  "y = 2·sin(1·A) + 1·sin(3·A)". Depends only on the shape and the list. The bar lays the two parts
 *  out, each after the button that plays it (src/app/TopBar.tsx). */
export const FnBar = memo(function FnBar(): JSX.Element {
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  // (on Rings the terms are written with d, SPEC 58.7)
  const spread = useStore((s) => s.spread);
  const shape = SHAPES[shapeId];
  const cut = useMemo(() => barCut(shape, terms), [shape, terms, spread]); // eslint-disable-line react-hooks/exhaustive-deps
  const { n } = cut;
  const total = cut.shown.length;
  const part = (name: 'x' | 'y', p: { lead: string; body: Tok[] }[]) => {
    const text = `${name} = ${n ? p.map((t) => t.lead + plain(t.body)).join('') : '0'}${total > n ? moreWords(total - n) : ''}`;
    return (
      <span className={`fnbar-part fnbar-${name}`} title={text}>
        {name} = {n ? p.map((t, i) => <span key={i}>{t.lead}<T toks={t.body} /></span>) : '0'}
        {total > n ? <span className="fnbar-more">{moreWords(total - n)}</span> : null}
      </span>
    );
  };
  return (
    <span className="fnbar" aria-label="The whole function: x and y">
      {part('x', cut.x)}
      {part('y', cut.y)}
    </span>
  );
});

/* ---------------- the letters of the two sums, named beside them ---------------- */

/** A coordinate's letter and what it is: ["A", "angle round the hole"]; a distance says its range
 *  ("r", "distance from the centre, 0 to 1"); the flat sheet's two are words already ("across"). */
function coordKey(shape: ShapeInfo, c: ShapeInfo['u']): [string, string] {
  if (c.unit === '°') return [c.short, c.name];
  if (c.short === c.plain) return [c.short, `how far ${c.plain} the ${shape.noun}, 0 to 1`];
  return [c.short, `${c.name}, 0 to 1`];
}

/** The letters the bar's sums are written with, each with what it is, at most two lines: on Stripes
 *  the shape's own (its second one only where the sums use it); round the white dot the spread's. */
export function barLetters(shape: ShapeInfo, spread: Spread, written: Term[]): [string, string][] {
  if (spread === 'stripes') {
    const second = fades(shape) || (shape.m !== 'unused' && written.some((t) => t.m !== 0)) || (roundFlips(shape) && written.some((t) => isHalf(t.n)));
    return second ? [coordKey(shape, shape.u), coordKey(shape, shape.v)] : [coordKey(shape, shape.u)];
  }
  const d: [string, string] = ['d', 'distance from the white dot, in degrees'];
  const dir: [string, string] = ['dir', 'which way from the white dot, 0° to 360°'];
  const ab: [string, string] = ['a, b', 'degrees from the white dot, each way'];
  switch (spread) {
    case 'rings': return [d];
    case 'cross': return [ab];
    case 'diamonds': return [ab, ['|a|', 'a without its minus sign']];
    case 'fan': return [dir];
    case 'swirl': return [d, dir];
  }
}
