/* The function each shape uses, written ONCE as data that can both be printed and be worked out
   (SPEC.md section 22). The panel "The function" prints these; the tests work them out at many
   positions and numbers and compare with shape.pattern, shape.point and storedPair, so the printed
   text cannot drift from src/core/shapes.ts.

   A pattern is always "a length times cos / sin of an angle": x = length·cos(angle),
   y = length·sin(angle). On the donut, tube and sheet the length is 1 and left out.
   Angles are in degrees. Pure: no DOM, no store. */

import { cis, lengthOf, directionOf, type Pair } from './pair';
import { SHAPES, isHalf, type Shape, type ShapeId } from './shapes';
import { spreadOn, spreadNow, spreadGNow, SPREAD_WORDS } from './rings';

/** g in letters for the spread in use ("d" on Rings). */
const spreadLetters = (): string => { const s = spreadNow(); return s === 'stripes' ? 'd' : SPREAD_WORDS[s].g; };
import type { Term } from './sum';
import { fmtNum, fmtDeg, fmtCoord } from './format';

/* ---------------- the expressions ---------------- */

export type Expr =
  /** A fixed number; `deg` prints it with "°". */
  | { k: 'num'; v: number; deg?: boolean }
  /** The shape's first (u) or second (v) coordinate: printed with the Position panel's letter. */
  | { k: 'coord'; c: 'u' | 'v' }
  /** The whole number dropped in, and its second number. */
  | { k: 'n' }
  | { k: 'm' }
  /** n without its minus sign. */
  | { k: 'abs'; e: Expr }
  | { k: 'add'; a: Expr; b: Expr }
  | { k: 'sub'; a: Expr; b: Expr }
  | { k: 'mul'; a: Expr; b: Expr }
  | { k: 'div'; a: Expr; b: Expr }
  | { k: 'cos'; e: Expr }
  | { k: 'sin'; e: Expr }
  | { k: 'pow'; base: Expr; exp: Expr }
  /** On a spread round the white dot (SPEC 58, 60): its angle g in degrees (Rings: d, the distance from
   *  the white dot; Cross: a·b/180°). */
  | { k: 'dist' };

const num = (v: number): Expr => ({ k: 'num', v });
const deg = (v: number): Expr => ({ k: 'num', v, deg: true });
const U: Expr = { k: 'coord', c: 'u' };
const V: Expr = { k: 'coord', c: 'v' };
const N: Expr = { k: 'n' };
const M: Expr = { k: 'm' };
const add = (a: Expr, b: Expr): Expr => ({ k: 'add', a, b });
const sub = (a: Expr, b: Expr): Expr => ({ k: 'sub', a, b });
const mul = (a: Expr, b: Expr): Expr => ({ k: 'mul', a, b });
const div = (a: Expr, b: Expr): Expr => ({ k: 'div', a, b });
const cos = (e: Expr): Expr => ({ k: 'cos', e });
const sin = (e: Expr): Expr => ({ k: 'sin', e });
const pow = (base: Expr, exp: Expr): Expr => ({ k: 'pow', base, exp });
const absN: Expr = { k: 'abs', e: N };

export interface PatternFormula {
  /** The pattern's length, or null where it is always 1. */
  length: Expr | null;
  /** Where the pattern's pair points, in degrees. */
  angle: Expr;
  /** For a half number only (the Möbius strip): the pattern is also times this, (2·s − 1). */
  half?: Expr;
}

/** The factor in front of the cos and sin for pattern n: the length, or on the Möbius strip the
 *  across factor (2·s − 1) for a half number; null where there is none (it is 1). */
export function patternFactor(f: PatternFormula, n: number): Expr | null {
  if (f.half && isHalf(n)) return f.length ? mul(f.length, f.half) : f.half;
  return f.length;
}

/** Where a position sits in space. Never called x and y: x and y are the stored pair. */
export interface PointFormula {
  sideways: Expr;
  back: Expr;
  height: Expr;
}

export interface ShapeFormula {
  pattern: PatternFormula;
  point: PointFormula;
}

const discPattern: PatternFormula = { length: pow(V, absN), angle: mul(N, U) };
const donutPattern: PatternFormula = { length: null, angle: add(mul(N, U), mul(M, V)) };

/** Every shape's functions, matching src/core/shapes.ts (the tests hold them to it). */
export const FORMULAS: Record<ShapeId, ShapeFormula> = {
  donut: {
    pattern: donutPattern,
    point: {
      sideways: mul(add(num(1), mul(num(0.42), cos(V))), cos(U)),
      back: mul(add(num(1), mul(num(0.42), cos(V))), sin(U)),
      height: mul(num(0.42), sin(V)),
    },
  },
  tube: {
    pattern: { length: null, angle: add(mul(N, U), mul(mul(M, deg(360)), V)) },
    point: {
      sideways: mul(num(0.55), cos(U)),
      back: mul(num(0.55), sin(U)),
      height: mul(num(2.4), sub(V, num(0.5))),
    },
  },
  sheet: {
    pattern: { length: null, angle: mul(deg(360), add(mul(N, U), mul(M, V))) },
    point: {
      sideways: mul(num(2.2), sub(U, num(0.5))),
      back: mul(num(2.2), sub(V, num(0.5))),
      height: num(0),
    },
  },
  disc: {
    pattern: discPattern,
    point: {
      sideways: mul(mul(num(1.2), V), cos(U)),
      back: mul(mul(num(1.2), V), sin(U)),
      height: num(0),
    },
  },
  saddle: {
    pattern: discPattern,
    point: {
      sideways: mul(mul(num(1.2), V), cos(U)),
      back: mul(mul(num(1.2), V), sin(U)),
      height: mul(mul(num(0.7), pow(V, num(2))), cos(mul(num(2), U))),
    },
  },
  saddleinv: {
    pattern: discPattern,
    point: {
      sideways: mul(mul(num(1.2), V), cos(U)),
      back: mul(mul(num(1.2), V), sin(U)),
      // the saddle's height with a minus
      height: mul(mul(num(-0.7), pow(V, num(2))), cos(mul(num(2), U))),
    },
  },
  sphere: {
    pattern: { length: pow(sin(V), absN), angle: mul(N, U) },
    point: {
      sideways: mul(sin(V), cos(U)),
      back: mul(sin(V), sin(U)),
      height: cos(V),
    },
  },
  mobius: (() => {
    // how far out from the middle line, in space: 0.45·(2·s − 1)
    const w = mul(num(0.45), sub(mul(num(2), V), num(1)));
    const half = div(U, num(2));
    return {
      pattern: { length: null, angle: mul(N, U), half: sub(mul(num(2), V), num(1)) },
      point: {
        sideways: mul(add(num(1), mul(w, cos(half))), cos(U)),
        back: mul(add(num(1), mul(w, cos(half))), sin(U)),
        height: mul(w, sin(half)),
      },
    };
  })(),
  conoid: {
    pattern: discPattern,
    point: {
      sideways: mul(mul(num(1.2), V), cos(U)),
      back: mul(mul(num(1.2), V), sin(U)),
      height: mul(num(0.5), sin(mul(num(2), U))),
    },
  },
  conoid3: {
    pattern: discPattern,
    point: {
      sideways: mul(mul(num(1.2), V), cos(U)),
      back: mul(mul(num(1.2), V), sin(U)),
      height: mul(num(0.5), sin(mul(num(3), U))),
    },
  },
  horn: {
    pattern: donutPattern,
    point: {
      sideways: mul(add(num(0.71), mul(num(0.71), cos(V))), cos(U)),
      back: mul(add(num(0.71), mul(num(0.71), cos(V))), sin(U)),
      height: mul(num(0.71), sin(V)),
    },
  },
};

/** On a spread round the white dot (SPEC 58, 60) every shape's pattern is cis(n·g): length 1, angle
 *  n·g (on Rings n·d). */
const RING_PATTERN: PatternFormula = { length: null, angle: mul(N, { k: 'dist' }) };

/** The pattern's formula as the list is spread now: the shape's own, or n·g. */
export function patternFormulaOf(shape: Pick<Shape, 'id'>): PatternFormula {
  return spreadOn() ? RING_PATTERN : FORMULAS[shape.id].pattern;
}

/* ---------------- working them out ---------------- */

/** `d`: on a spread round the white dot, its angle g at (u, v) (on Rings the distance). */
export interface Env { u: number; v: number; n: number; m: number; d?: number }

/** Work an expression out. cos and sin take degrees (exact at multiples of 90°, as cis is). */
export function evaluate(e: Expr, env: Env): number {
  switch (e.k) {
    case 'num': return e.v;
    case 'coord': return e.c === 'u' ? env.u : env.v;
    case 'n': return env.n;
    case 'm': return env.m;
    case 'abs': return Math.abs(evaluate(e.e, env));
    case 'add': return evaluate(e.a, env) + evaluate(e.b, env);
    case 'sub': return evaluate(e.a, env) - evaluate(e.b, env);
    case 'mul': return evaluate(e.a, env) * evaluate(e.b, env);
    case 'div': return evaluate(e.a, env) / evaluate(e.b, env);
    case 'cos': return cis(evaluate(e.e, env)).x;
    case 'sin': return cis(evaluate(e.e, env)).y;
    case 'pow': return Math.pow(evaluate(e.base, env), evaluate(e.exp, env));
    case 'dist': return env.d ?? 0;
  }
}

/** One pattern's pair, worked out from the formula: length·(cos angle, sin angle). */
export function patternFromFormula(id: ShapeId, n: number, m: number, u: number, v: number): Pair {
  const f = patternFormulaOf({ id });
  const env = { u, v, n, m, d: spreadGNow(SHAPES[id], u, v) };
  const factor = patternFactor(f, n);
  const len = factor ? evaluate(factor, env) : 1;
  const p = cis(evaluate(f.angle, env));
  return { x: len * p.x, y: len * p.y };
}

export function pointFromFormula(id: ShapeId, u: number, v: number): [number, number, number] {
  const f = FORMULAS[id].point;
  const env = { u, v, n: 0, m: 0 };
  return [evaluate(f.sideways, env), evaluate(f.back, env), evaluate(f.height, env)];
}

/* ---------------- printing them ---------------- */

/** A printed piece: plain text, a whole number the reader chose (shown bold), or a superscript. */
export type Tok = { t: 'txt'; s: string } | { t: 'n'; s: string } | { t: 'sup'; toks: Tok[] };

const MINUS = '−';
const txt = (s: string): Tok => ({ t: 'txt', s });

/** What to print for the letters. A value given is printed in place of its letter. */
export interface PrintEnv {
  shape: Shape;
  u?: number;
  v?: number;
  n?: number;
  m?: number;
  /** The multiplication sign: '·' in a formula, ' × ' in a sentence. */
  times?: string;
}

/** Plain text of printed pieces (superscripts as ^…), for tests and labels. */
export function plain(toks: Tok[]): string {
  return toks.map((k) => (k.t === 'sup' ? `^${plain(k.toks)}` : k.s)).join('');
}

/** An angle in degrees without folding it into 0° … 360°: "900°", "−192°". */
export function fmtAngle(d: number): string {
  return fmtNum(Math.round(d * 10) / 10, 1) + '°';
}

/** Is the angle (as printed) outside 0° … 360°? Then it is also given less whole turns. */
export function needsTurnsOff(d: number): boolean {
  const r = Math.round(d * 10) / 10;
  return r >= 360 || r < 0;
}

/** The same angle less whole turns: 900° → "180°", −192° → "168°". */
export function lessTurns(d: number): string {
  return fmtDeg((((Math.round(d * 10) / 10) % 360) + 360) % 360);
}

/** Leave out the parts multiplied by a second number of 0 ("a second number of 0 is left out"). */
function prune(e: Expr, env: PrintEnv): Expr | null {
  if (env.m === 0 && mFactor(e)) return null;
  if (e.k === 'add' || e.k === 'sub') {
    const a = prune(e.a, env), b = prune(e.b, env);
    if (!a) return b && e.k === 'add' ? b : b ? { k: 'mul', a: num(-1), b } : null;
    if (!b) return a;
    return { ...e, a, b };
  }
  if (e.k === 'mul') {
    const a = prune(e.a, env), b = prune(e.b, env);
    if (!a || !b) return null;
    return { k: 'mul', a, b };
  }
  return e;
}
/** Is m one of the factors of this product (not inside a sum within it)? */
function mFactor(e: Expr): boolean {
  return e.k === 'm' || (e.k === 'mul' && (mFactor(e.a) || mFactor(e.b)));
}

/** A single letter or number: printed "cos B", not "cos(B)". */
const isAtom = (e: Expr): boolean => e.k === 'num' || e.k === 'coord' || e.k === 'n' || e.k === 'm' || e.k === 'dist';

function fmtConst(e: Extract<Expr, { k: 'num' }>): string {
  return e.deg ? fmtAngle(e.v) : fmtNum(e.v, 4);
}

function printE(e: Expr, env: PrintEnv): Tok[] {
  const times = env.times ?? '·';
  switch (e.k) {
    case 'num': return [txt(fmtConst(e))];
    case 'coord': {
      const c = e.c === 'u' ? env.shape.u : env.shape.v;
      const val = e.c === 'u' ? env.u : env.v;
      return [txt(val === undefined ? c.short : fmtCoord(val, c.unit))];
    }
    case 'n': return env.n === undefined ? [txt('n')] : [{ t: 'n', s: fmtNum(env.n) }];
    case 'm': return env.m === undefined ? [txt('m')] : [{ t: 'n', s: fmtNum(env.m) }];
    case 'abs':
      if (e.e.k === 'n' && env.n !== undefined) return [{ t: 'n', s: fmtNum(Math.abs(env.n)) }];
      return [txt('|'), ...printE(e.e, env), txt('|')];
    case 'add': case 'sub': {
      const left = printE(e.a, env);
      let right = printE(e.b, env);
      let op = e.k === 'add' ? ' + ' : ` ${MINUS} `;
      // "3·A + −1·B" is written "3·A − 1·B"
      const first = right[0];
      if (first && first.t !== 'sup' && first.s.startsWith(MINUS)) {
        right = [{ ...first, s: first.s.slice(1) }, ...right.slice(1)];
        op = e.k === 'add' ? ` ${MINUS} ` : ' + ';
      }
      return [...left, txt(op), ...right];
    }
    case 'mul': {
      // −1·x (left by pruning) prints as −x
      if (e.a.k === 'num' && e.a.v === -1) return [txt(MINUS), ...wrap(e.b, env, 2)];
      return [...wrap(e.a, env, 2), txt(times), ...wrap(e.b, env, 2)];
    }
    case 'div':
      return [...wrap(e.a, env, 2), txt('/'), ...wrap(e.b, env, 2)];
    case 'cos': case 'sin':
      return isAtom(e.e) ? [txt(`${e.k} `), ...printE(e.e, env)] : [txt(`${e.k}(`), ...printE(e.e, env), txt(')')];
    case 'pow': {
      const base = isAtom(e.base) ? printE(e.base, env) : [txt('('), ...printE(e.base, env), txt(')')];
      return [...base, { t: 'sup', toks: printE(e.exp, env) }];
    }
    case 'dist':
      return [txt(env.u === undefined || env.v === undefined ? spreadLetters() : fmtAngle(spreadGNow(env.shape, env.u, env.v)))];
  }
}

/** Print a part of a product, in brackets where a sum would otherwise run into it. */
function wrap(e: Expr, env: PrintEnv, level: number): Tok[] {
  const inner = printE(e, env);
  return (e.k === 'add' || e.k === 'sub') && level >= 2 ? [txt('('), ...inner, txt(')')] : inner;
}

/** Print an expression with the letters the Position panel uses, or with the values given. */
export function printExpr(e: Expr, env: PrintEnv): Tok[] {
  const p = prune(e, env);
  return p ? printE(p, env) : [txt('0')];
}

/* ---------------- one term, printed and worked out ---------------- */

/** How a term's amount is written in front of (and inside) the cos and sin. */
export interface AmountForm {
  /** −1 for a plain amount below zero, else 1. */
  sign: 1 | -1;
  /** The number written in front: the amount, or its length when it has a direction. */
  size: number;
  /** The direction added inside the cos and sin, in degrees, or null for a plain amount. */
  turn: number | null;
}

/** Amount forms (SPEC section 22, block 2): a plain amount in front; one below zero as a minus; one
 *  with a direction as its length in front and its direction added inside, which is exact because
 *  length·(cos d, sin d) times (cos a, sin a) is length·(cos(a + d), sin(a + d)). */
export function amountForm(a: Pair): AmountForm {
  if (Math.abs(a.y) < 1e-12) return { sign: a.x < 0 ? -1 : 1, size: Math.abs(a.x), turn: null };
  return { sign: 1, size: lengthOf(a), turn: directionOf(a) ?? 0 };
}

/** Is the term left out of the printed function? (an amount of 0) */
export const isZeroTerm = (t: Term): boolean => lengthOf(t.amount) < 1e-12;

/** The direction added inside: "+ 30°" as written (the same degrees the list "In the …" shows). */
const turnText = (d: number): string => ` + ${fmtDeg(d)}`;

/** One term of the whole function, printed for the x line ('cos') or the y line ('sin'), with its
 *  sign kept apart so the caller can join terms with " + " / " − ". "2·cos(1·A + 30°)". */
export interface PrintedTerm {
  sign: 1 | -1;
  body: Tok[];
}

export function printTerm(shape: Shape, t: Term, which: 'cos' | 'sin'): PrintedTerm {
  const f = patternFormulaOf(shape);
  const env: PrintEnv = { shape, n: t.n, m: shape.m === 'unused' ? 0 : t.m };
  const a = amountForm(t.amount);
  const body: Tok[] = [txt(fmtNum(a.size) + '·')];
  const factor = patternFactor(f, t.n);
  if (factor) body.push(...printFactor(factor, env), txt('·'));
  body.push(txt(`${which}(`), ...printExpr(f.angle, env));
  if (a.turn !== null) body.push(txt(turnText(a.turn)));
  body.push(txt(')'));
  return { sign: a.sign, body };
}

/** A factor in front of the cos or sin: a sum is put in brackets, "(2·s − 1)". */
function printFactor(e: Expr, env: PrintEnv): Tok[] {
  const toks = printExpr(e, env);
  return e.k === 'add' || e.k === 'sub' ? [txt('('), ...toks, txt(')')] : toks;
}

/** One pattern on this shape, with letters: "cos(n·A + m·B)", "r^|n|·cos(n·A)". With `half`, the
 *  form a half number takes on the Möbius strip: "(2·s − 1)·cos(n·A)". */
export function printPattern(shape: Shape, which: 'cos' | 'sin', half = false): Tok[] {
  const f = patternFormulaOf(shape);
  const env: PrintEnv = { shape, ...(shape.m === 'unused' ? { m: 0 } : {}) };
  const out: Tok[] = [];
  const factor = patternFactor(f, half ? 0.5 : 0);
  if (factor) out.push(...printFactor(factor, env), txt('·'));
  out.push(txt(`${which}(`), ...printExpr(f.angle, env), txt(')'));
  return out;
}

/** The pattern's angle written out (letters), for the note: "n·A + m·B". */
export function printPatternAngle(shape: Shape): Tok[] {
  const env: PrintEnv = { shape, ...(shape.m === 'unused' ? { m: 0 } : {}) };
  return printExpr(patternFormulaOf(shape).angle, env);
}

/** One term at a position: every number that goes through the function, and what comes out. */
export interface TermAt {
  /** "1 × 64°" or "3 × 64° + 1 × 108°": the angle with the numbers in. */
  angleText: Tok[];
  /** The angle it comes to, in degrees (not folded into 0° … 360°). */
  angle: number;
  /** The pattern's length with the numbers in ("0.7³"), and its value; null where it is always 1. */
  lengthText: Tok[] | null;
  length: number;
  amount: AmountForm;
  /** The x and y lines with the numbers in: "2·cos(64°)", "1·0.7³·sin(192°)". */
  xText: Tok[];
  yText: Tok[];
  /** The term's pair here, worked out from the formula. */
  pair: Pair;
}

export function termAt(shape: Shape, t: Term, u: number, v: number): TermAt {
  const f = patternFormulaOf(shape);
  const m = shape.m === 'unused' ? 0 : t.m;
  const env: Env = { u, v, n: t.n, m, d: spreadGNow(shape, u, v) };
  const penv: PrintEnv = { shape, u, v, n: t.n, m, times: ' × ' };
  const angle = evaluate(f.angle, env);
  const factor = patternFactor(f, t.n);
  const length = factor ? evaluate(factor, env) : 1;
  const lengthText = factor ? printFactor(factor, { ...penv, times: '·' }) : null;
  const a = amountForm(t.amount);
  const signed = a.sign * a.size;
  const line = (which: 'cos' | 'sin'): Tok[] => {
    const out: Tok[] = [txt(fmtNum(signed) + '·')];
    if (lengthText) out.push(...lengthText, txt('·'));
    out.push(txt(`${which}(${fmtAngle(angle)}`));
    if (a.turn !== null) out.push(txt(turnText(a.turn)));
    out.push(txt(')'));
    return out;
  };
  const p = cis(angle + (a.turn ?? 0));
  const k = signed * length;
  return {
    angleText: printExpr(f.angle, penv),
    angle,
    lengthText,
    length,
    amount: a,
    xText: line('cos'),
    yText: line('sin'),
    pair: { x: k * p.x, y: k * p.y },
  };
}

/* ---------------- where a position sits ---------------- */

export interface PointLine {
  name: 'sideways' | 'back' | 'height';
  /** With letters. */
  formula: Tok[];
  /** With the numbers in, or null where the formula has no letters. */
  withValues: Tok[] | null;
  value: number;
}

export function pointLines(shape: Shape, u: number, v: number): PointLine[] {
  const f = FORMULAS[shape.id].point;
  const env: Env = { u, v, n: 0, m: 0 };
  return (['sideways', 'back', 'height'] as const).map((name) => {
    const e = f[name];
    const formula = printExpr(e, { shape });
    const withValues = printExpr(e, { shape, u, v });
    const same = plain(formula) === plain(withValues);
    return { name, formula, withValues: same ? null : withValues, value: evaluate(e, env) };
  });
}

/* ---------------- sizes kept for numbers that change ---------------- */



