/* The few words the L-function section prints (SPEC.md 48): the key of the ticks, and the names of
   the codes. */

import { CODES, codeTurn, type CodeId } from '../core/codes';

/** "1 → 0°, 3 → 180°, 0 and 2 → out" for a code: what n leaves on division, and the turn. */
export function codeTable(id: CodeId): string {
  const c = CODES[id];
  const by = new Map<string, number[]>();
  for (let r = 1; r <= c.divisor; r++) {
    const d = codeTurn(c, r % c.divisor);
    const k = d === null ? 'out' : `${d}°`;
    by.set(k, [...(by.get(k) ?? []), r % c.divisor]);
  }
  const keys = [...by.keys()].sort((a, b) => (a === 'out' ? 1 : b === 'out' ? -1 : parseFloat(a) - parseFloat(b)));
  const and = (a: number[]) => { const s = [...a].sort((x, y) => x - y).map(String); return s.length < 2 ? s.join('') : `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`; };
  return keys.map((k) => `${and(by.get(k)!)} → ${k}`).join(', ');
}

