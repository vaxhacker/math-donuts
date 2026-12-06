/* Guides (SPEC.md sections 37 and 51): a walkthrough, showing, not asking. Closed, the page has one
   "Guides" button in the tool strip's VIEW group, which opens the list. Open, one bar is pinned to the
   TOP of the window, a Next / Next wizard: the guide's name, one pip per step and "2 of 5", the
   step's line, "Set again", Back, Next (the one filled button, which keeps the keyboard focus) and a
   close button. The first screen gives up the bar's height at its top (html.guide-open), so the bar
   covers nothing; between steps nothing on the page changes place or size. A guide goes off three
   ways: the bar's close button, the lit Guides button pressed again, and Start over.

   Each step lights what it is about (lights.ts). A `press` step goes on when he presses its control
   (his own press, seen as a click on that control) and a `reach` step when he brings the white dot to
   its place; Next does the same for him. Nothing changes in the simulator until he presses Start,
   Next, Back, Set again or the step's own control. Changing anything else is always allowed: the line
   then greys and "Set again" appears in a place kept for it. Nothing is remembered between visits.

   Speed (SPEC section 18): the bar renders only when the step changes or on the first hand change
   after it. Watching for a hand change, for the dot reaching its place and for the dot leaving its
   ring compares a few references on each store update and renders nothing until one fires; it never
   reads `live`. Watching for the press is one click listener while a press step shows. */

import * as Popover from '@radix-ui/react-popover';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { SHAPES, type ShapeId } from '../core';
import { useStore } from '../store';
import { usePull } from '../pull/state';
import { GUIDES, GUIDE_GROUPS, guideGroup, lineOf, type Step } from './guides';
import { bringIntoView, ctxNow, dotIsAt, pressFor, putDot, setUpStep, stepKey } from './apply';
import { clearLights, dotMoved, showLights } from './lights';
import { target } from './targets';

interface GuideState {
  /** The open guide (an index into GUIDES), or null when the bar is closed. */
  at: number | null;
  step: number;
  /** The press chip's name on a press step, else null. */
  chip: string | null;
  /** The step's words, worked out when the step was set. */
  say: string;
  /** Something the step set has been changed by hand since. */
  moved: boolean;
  /** Counts every step shown, so the lights and the focus follow even "Set again". */
  shown: number;
}

export const useGuide = create<GuideState>(() => ({ at: null, step: 0, chip: null, say: '', moved: false, shown: 0 }));

let setKey: unknown[] = [];
const stepOf = (at: number, step: number): Step => GUIDES[at]!.steps[step]!;

/** Show a step whose scene the stores already hold (set by Next, or by his own press). */
function shown(at: number, step: number, scroll: boolean): void {
  const s = stepOf(at, step);
  const l = lineOf(s, ctxNow());
  setKey = stepKey(s);
  useGuide.setState((g) => ({ at, step, chip: l.chip, say: l.text, moved: false, shown: g.shown + 1 }));
  if (scroll) bringIntoView(s);
}

/** Set the step from scratch and show it. */
function go(at: number, step: number): void {
  quiet = true;
  try { setUpStep(stepOf(at, step)); } finally { quiet = false; }
  shown(at, step, true);
}

/** While the page itself sets a step, its changes are not his: no hand change, no dot reaching. */
let quiet = false;

export function startGuide(i: number): void { go(i, 0); }

/** The step after this one, as his press (or his dot) gives it: done in place when nothing was
 *  changed by hand, so the page does not set everything again. */
function onward(): void {
  const { at, step, moved } = useGuide.getState();
  if (at === null) return;
  const s = stepOf(at, step);
  if (step >= GUIDES[at]!.steps.length - 1) {
    if (at < GUIDES.length - 1) go(at + 1, 0);
    return;
  }
  const after = stepOf(at, step + 1);
  if (moved || after.scene) { go(at, step + 1); return; }
  quiet = true;
  try {
    if (s.press) {
      pressFor(s.press);
    } else if (s.reach) putDot(s.reach);
  } finally { quiet = false; }
  shown(at, step + 1, after.show !== s.show || after.look !== s.look);
}

function next(): void { onward(); }
function back(): void {
  const { at, step } = useGuide.getState();
  if (at !== null && step > 0) go(at, step - 1);
}
function again(): void {
  const { at, step } = useGuide.getState();
  if (at !== null) go(at, step);
}
function close(): void { useGuide.setState({ at: null, moved: false }); }

// Start over ends the guide as well (SPEC 51.1; the owner, 2026-11-30: "guide mode needs to turn off
// when unclick it or "Start over""). Only Start over bumps resetCount. Subscribed before any bar is
// shown, so it runs before the watcher below, which then finds no guide open.
useStore.subscribe((s, was) => { if (s.resetCount !== was.resetCount && useGuide.getState().at !== null) close(); });

/** Between his press of the step's control and its handler being done, his press is not a hand change. */
let pressing = false;

/** Watch, while a guide is open: a hand change (references only; no render until it flips), the
 *  white dot reaching the step's place, and the dot leaving its ring. */
function useWatch(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    let probe = useStore.getState().probe;
    let downAt = false;
    let reached: { at: number; step: number } | null = null;
    const reach = () => {
      const { at, step } = useGuide.getState();
      if (reached && at === reached.at && step === reached.step && stepOf(at, step).reach) onward();
    };
    const check = () => {
      const g = useGuide.getState();
      if (g.at === null) return;
      const st = useStore.getState();
      if (quiet) { probe = st.probe; return; }
      if (st.probe !== probe) {
        probe = st.probe;
        dotMoved(probe);
        const r = stepOf(g.at, g.step).reach;
        if (r && !g.moved && !reached && dotIsAt(r, probe, st.shapeId)) {
          reached = { at: g.at, step: g.step };
          // during a drag, wait for the pointer to come up, so the dot is not pulled from under it
          if (!downAt) queueMicrotask(reach);
        }
      }
      if (g.moved || pressing) return;
      const k = stepKey(stepOf(g.at, g.step));
      if (k.some((v, i) => v !== setKey[i])) useGuide.setState({ moved: true });
    };
    const unGuide = useGuide.subscribe((g, was) => { if (g.step !== was.step || g.at !== was.at || g.shown !== was.shown) reached = null; });
    const down = () => { downAt = true; };
    const up = () => { downAt = false; if (reached) reach(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    const a = useStore.subscribe(check), b = usePull.subscribe(check);
    return () => {
      a(); b(); unGuide();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [open]);
}

/** His own press of the step's control: seen on the way down (before the control's handler runs, so
 *  its change is not taken for a hand change) and acted on on the way back up (after it ran). */
function usePressWatch(press: string | undefined): void {
  useEffect(() => {
    if (!press) return;
    const on = (e: Event) => {
      if (quiet) return; // Next pressing a "look from" button for him
      const el = target(press)?.find?.();
      pressing = !!el && e.target instanceof Node && el.contains(e.target);
    };
    const after = () => {
      if (!pressing) return;
      pressing = false;
      const { at, step, moved } = useGuide.getState();
      if (at === null) return;
      if (moved || stepOf(at, step + 1)?.scene) { if (step < GUIDES[at]!.steps.length - 1) go(at, step + 1); return; }
      const s = stepOf(at, step), after = stepOf(at, step + 1);
      shown(at, step + 1, after.show !== s.show || after.look !== s.look);
    };
    document.addEventListener('click', on, true);
    document.addEventListener('click', after);
    return () => { pressing = false; document.removeEventListener('click', on, true); document.removeEventListener('click', after); };
  }, [press]);
}

const REACH_WORDS = 'Drag the white dot to the ring or';
/** Every way-on the guides can show, laid unseen in the same place so the group keeps one width. */
const WAY_SIZERS = (() => {
  const names = new Set<string>();
  for (const g of GUIDES) for (const s of g.steps) {
    if (!s.press) continue;
    const t = target(s.press);
    if (t) for (const id of Object.keys(SHAPES) as ShapeId[]) names.add(t.name(id));
  }
  return [REACH_WORDS, ...names].map((n) => (
    <span key={n} className="guide-way-t is-sizer" aria-hidden="true">{n === REACH_WORDS ? n : <>Press <span className="guide-chip">{n}</span> or</>}</span>
  ));
})();

/** The bar at the top of the window while a guide is open. */
export function GuideBar(): JSX.Element | null {
  const at = useGuide((s) => s.at);
  const step = useGuide((s) => s.step);
  const chip = useGuide((s) => s.chip);
  const say = useGuide((s) => s.say);
  const moved = useGuide((s) => s.moved);
  const count = useGuide((s) => s.shown);
  const open = at !== null;
  const nextRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cur = open ? stepOf(at, step) : null;
  useWatch(open);
  usePressWatch(cur?.press);
  // the first screen gives up the bar's height (before the paint, so nothing jumps twice)
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('guide-open', open);
    return () => document.documentElement.classList.remove('guide-open');
  }, [open]);
  // each step shown: its lights (once it has been drawn), and the keyboard focus on Next
  useEffect(() => {
    if (!cur) { clearLights(); return; }
    // (not while a menu is open for the step's press: the focus leaving it would shut it)
    if (!(cur.press && target(cur.press)?.menu)) (nextRef.current && !nextRef.current.disabled ? nextRef.current : closeRef.current)?.focus({ preventScroll: true });
    let f2 = 0;
    const f1 = requestAnimationFrame(() => { f2 = requestAnimationFrame(() => showLights(cur)); });
    return () => { cancelAnimationFrame(f1); cancelAnimationFrame(f2); };
  }, [count, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearLights(), []);
  if (!open || !cur) return null;
  const g = GUIDES[at]!;
  const total = g.steps.length;
  const last = step === total - 1;
  const nextGuide = last && at < GUIDES.length - 1;
  const full = say;
  const way = chip !== null ? <>Press <span className="guide-chip">{chip}</span> or</> : cur.reach ? REACH_WORDS : null;
  return (
    <div className="guide-bar" role="region" aria-label="Guide" data-guide={g.id} data-step={step + 1} data-of={total}
      data-light={cur.light.join(' ')} data-press={cur.press ?? undefined} data-reach={cur.reach ? `${cur.reach.u} ${cur.reach.v}` : undefined}>
      <div className="guide-in">
        <span className="guide-name" id="guide-title" title={g.title}>{g.title}</span>
        <span className="guide-where">
          <span className="guide-pips" aria-hidden="true">
            {g.steps.map((_, i) => <i key={i} className={i < step ? 'is-done' : i === step ? 'is-now' : undefined} />)}
          </span>
          <span className="guide-step num">{step + 1} of {total}</span>
        </span>
        <p className={'guide-say' + (moved ? ' is-moved' : '')} aria-live="polite"
          title={moved ? `${full} (changed by hand since: Back, Next or Set again sets a step again)` : full}>
          <span className="guide-say-t">{say}</span>
        </p>
        <div className="guide-tools">
          {/* kept in place when it is not needed, so nothing in the bar moves (SPEC.md section 28) */}
          <button type="button" className="tbtn guide-again" onClick={again}
            style={{ visibility: moved ? 'visible' : 'hidden' }} tabIndex={moved ? 0 : -1} aria-hidden={!moved}
            title="Set the simulator to this step again">Set again</button>
          <button type="button" className="tbtn guide-back" disabled={step === 0} onClick={back} aria-label="Back: the step before">Back</button>
          {/* the way on, beside Next: "Press [chip] or", "Drag the white dot to the ring or", or nothing;
              one width in every step (the widest of them all is laid in the same place, unseen) */}
          <span className="guide-way">
            <span className="guide-way-in">
              {WAY_SIZERS}
              <span className="guide-way-t" data-way={chip !== null ? 'press' : cur.reach ? 'reach' : 'next'}>{way}</span>
            </span>
            <button type="button" ref={nextRef} className="tbtn guide-next" disabled={last && !nextGuide} onClick={next}
              aria-label={nextGuide ? `Next guide: ${GUIDES[at + 1]!.title}` : 'Next: the step after'}>
              {nextGuide ? 'Next guide' : 'Next'}
            </button>
          </span>
          <button type="button" ref={closeRef} className="tbtn tbtn-x guide-close" onClick={close} aria-label="Close the guide" title="Close the guide">×</button>
        </div>
      </div>
    </div>
  );
}

/** "Guides" in the tool strip's VIEW group: the list of guides; pressing one starts it. */
export function GuidesButton(): JSX.Element {
  const [listOpen, setListOpen] = useState(false);
  const at = useGuide((s) => s.at);
  return (
    <Popover.Root open={listOpen} onOpenChange={(o) => {
      // pressed while a guide is open (the button is lit): the guide goes off; the list opens on the
      // next press (SPEC 51.1)
      if (o && useGuide.getState().at !== null) { close(); return; }
      setListOpen(o);
    }}>
      <Popover.Trigger className={'tbtn guides-btn' + (at !== null ? ' is-on' : '')} aria-label={at !== null ? 'Guides: close the guide' : 'Guides: the list'}>
        Guides {'▾'}
      </Popover.Trigger>
      <Popover.Portal>
        {/* the focus goes to the bar's Next when a guide starts, not back to this button */}
        <Popover.Content className="menu menu-guides" align="end" sideOffset={4} aria-label="Guides"
          onCloseAutoFocus={(e) => { if (useGuide.getState().at !== null) e.preventDefault(); }}>
          <p className="menu-h">Each one sets the simulator, step by step</p>
          {/* SPEC section 47: "Famous things" first, then the guides to the pieces */}
          {GUIDE_GROUPS.map((grp) => (
            <div key={grp} role="group" aria-label={grp}>
              <p className="menu-group">{grp}</p>
              {GUIDES.map((g, i) => (guideGroup(g) !== grp ? null : (
                <button key={g.id} type="button" className="guide-li" aria-current={i === at ? 'true' : undefined}
                  aria-label={`Start the guide: ${g.title}`}
                  onClick={() => { setListOpen(false); startGuide(i); }}>
                  <span className="guide-li-n num">{i + 1}</span>
                  <span className="menu-name">{g.title}</span>
                  <span className="guide-li-k num">{g.steps.length} steps</span>
                </button>
              )))}
            </div>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
