/* "or type", a small box and Add (SPEC.md section 23.1 item 1): it does what clicking a chip does;
   anything else is refused, and why is said in the panel's slot (SPEC.md section 34), so a refusal
   moves nothing. On the Möbius strip it takes half numbers too (SPEC 26.3), which join up there. */

import { useRef, useState } from 'react';
import { create } from 'zustand';
import { SHAPES } from '../core';
import { useStore } from '../store';
import { useSlots } from '../app/pointSlot';
import { parseWhole, TYPED_MOST } from './parse';

/** Why the last typed number was refused, for the Numbers panel's slot. */
export const useTypeWhy = create<{ why: string | null }>()(() => ({ why: null }));

export function TypeNumber() {
  const [text, setText] = useState('');
  const why = useTypeWhy((s) => s.why);
  const halves = useStore((s) => SHAPES[s.shapeId].n === 'half');
  // on the flat sheet the first number can be any number, to 2 decimals (SPEC 57.2); and on a spread
  // round the white dot, where every number joins up (SPEC 58.1: the 2.5 key is live there)
  const any = useStore((s) => SHAPES[s.shapeId].n === 'any' || s.spread !== 'stripes');
  const box = useRef<HTMLInputElement>(null);
  const add = () => {
    const r = parseWhole(text, halves, any);
    if (!r.ok) {
      useTypeWhy.setState({ why: r.why });
      // (one slot serves the column: the list's, SPEC 62.2)
      useSlots.getState().point('list', 'nwhy');
      return;
    }
    useTypeWhy.setState({ why: null });
    useSlots.getState().point('list', 'type');
    useStore.getState().addTerm(r.n, null);
    // kept and selected: Enter again raises its amount, as a second chip press does; typing replaces it
    box.current?.select();
  };
  const label = any ? 'Any number from −99 to 99, to 2 decimals' : halves ? 'Whole or half number, −99 to 99' : 'Any whole number from −99 to 99';
  return (
    <form className="type-num" data-slot="type" onSubmit={(e) => { e.preventDefault(); add(); }}>
      {/* the chips under the title add a number at a press; this box is the other way in (so the
          chips are not read as a keypad for it) */}
      <label className="type-num-l" htmlFor="type-num-box">or type</label>
      <input
        id="type-num-box" ref={box} className="type-num-box num" inputMode={halves || any ? 'decimal' : 'numeric'} autoComplete="off" spellCheck={false}
        size={4} maxLength={TYPED_MOST} value={text} aria-invalid={why ? true : undefined} aria-label={label} placeholder={halves ? '±99, ½' : '−99…99'} title={label}
        onChange={(e) => { setText(e.target.value); if (useTypeWhy.getState().why) useTypeWhy.setState({ why: null }); }}
      />
      <button type="submit" className="tbtn">Add</button>
    </form>
  );
}
