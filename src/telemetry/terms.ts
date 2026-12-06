/* Telemetry (SPEC.md section 29): the list of whole numbers in the shape, as numbers and amounts only,
   and what changed since the last time it was sent. Pure. */

/** One entry of the list: [n, m, amount x, amount y]. */
export type Row = [number, number, number, number];

const r3 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

export function rowsOf(terms: readonly { n: number; m: number; amount: { x: number; y: number } }[], max = 120): Row[] {
  return terms.slice(0, max).map((t) => [r3(t.n), r3(t.m), r3(t.amount.x), r3(t.amount.y)]);
}

/** "3" for pattern 3, "3,1" for pattern (3, 1). */
export const keyOf = (r: Row): string => (r[1] === 0 ? String(r[0]) : `${r[0]},${r[1]}`);

/** What was added, removed and changed in amount from `a` to `b`. */
export function diffRows(a: Row[], b: Row[]): { add: string[]; rm: string[]; amt: string[] } {
  const before = new Map(a.map((r) => [keyOf(r), r] as const));
  const after = new Map(b.map((r) => [keyOf(r), r] as const));
  const add: string[] = [], rm: string[] = [], amt: string[] = [];
  for (const [k, r] of after) {
    const o = before.get(k);
    if (!o) add.push(k);
    else if (o[2] !== r[2] || o[3] !== r[3]) amt.push(k);
  }
  for (const k of before.keys()) if (!after.has(k)) rm.push(k);
  return { add: add.slice(0, 60), rm: rm.slice(0, 60), amt: amt.slice(0, 60) };
}
