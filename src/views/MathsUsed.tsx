/* "The maths used" (SPEC.md section 31), in one form for the right dock, the 3D figure and the
   dashboard (the form of the prime detector's block, src/detect/Maths.tsx):

     the heading "The maths used", with what the numbers are for ("at your position, 64° round the hole");
     each step as an <Fx> block: its usual name in the title, the formula, the same with his numbers;
     <MathsSteps>: every adjustment the tool makes on the way, named, one per line;
     the kernel line, always there at the bottom: "kernel: …" or "No kernel is used here."

   One fixed height per block (section 28: "when i click things … everything moves around"): the
   block is given its height by the caller, the steps scroll inside it when the dock is narrow, and
   then the heading says so ("scroll for the rest"), so nothing is cut silently. The kernel line sits
   outside the scrolling part, so it is always seen.

   Presentational only: the callers work the numbers out (text that follows your position uses
   `useSlowLive()` or the pull panel's calm position, section 18). */

import { memo, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

export const NO_KERNEL = 'No kernel is used here: nothing is multiplied by a test pattern before an average.';

/** Does the box hold more than it shows? Measured only when the box or its content changes size. */
export function useOverflows(box: RefObject<HTMLElement>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setMore(el.scrollHeight > el.clientHeight + 2);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const watch = () => { for (const c of Array.from(el.children)) ro.observe(c); };
    watch();
    // content that changes without changing the box's own size (new words): new children are watched,
    // and the watcher answers for each new one when it is next laid out; a change of words inside a child
    // that changes its size is answered by the watcher too. Never measured here: numbers that follow the
    // dragged dot change every frame, and a read of scrollHeight here forced a layout each time (SPEC 52.5).
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(watch);
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    check();
    return () => { ro.disconnect(); mo?.disconnect(); };
  }, [box]);
  return more;
}


export function MathsUsed(props: {
  /** What the numbers in the block are for: ", at your position, 64° round the hole". */
  sub?: ReactNode;
  /** The block's one height, in px; left out, the caller's class gives it (a grid row of fixed size). */
  height?: number;
  /** The kernel written out, or NO_KERNEL. */
  kernel: ReactNode;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  const id = 'mu' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const body = useRef<HTMLDivElement>(null);
  // measured only when the box or its content changes size (never inside render, section 18)
  const more = useOverflows(body);
  return (
    <section className={'mu ' + (props.className ?? '')} style={props.height === undefined ? undefined : { height: props.height }} aria-labelledby={id}>
      <h4 className="mu-h" id={id}>The maths used<span className="mu-sub">{props.sub}</span></h4>
      <div className="mu-mid">
        <div className="mu-body" ref={body} tabIndex={more ? 0 : -1}>{props.children}</div>
        <span className="mu-more" aria-hidden="true" style={more ? undefined : { visibility: 'hidden' }}>more below: scroll</span>
      </div>
      {/* the room of three lines for a kernel written out, two for "No kernel…", whatever the numbers */}
      <p className={'mu-kernel' + (props.kernel === NO_KERNEL ? ' is-none' : '')}>{props.kernel}</p>
    </section>
  );
}

/** The adjustments made on the way, each named, one per line. */
export function MathsSteps({ title = 'Adjustments made on the way', items }: { title?: ReactNode; items: ReactNode[] }): JSX.Element {
  return (
    <div className="mu-steps">
      <div className="mu-steps-t">{title}</div>
      <ul>{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
    </div>
  );
}

/** A figure that only plots: one or two plain sentences saying what is plotted against what and the
 *  sampling or binning used, then the kernel line. One fixed height. */
export function MathsLine({ children, height = 74, kernel = NO_KERNEL }: { children: ReactNode; height?: number; kernel?: ReactNode }): JSX.Element {
  return (
    <MathsUsed height={height} kernel={kernel} className="mu-line">
      <p className="mu-p">{children}</p>
    </MathsUsed>
  );
}

/** A MathsLine whose words are one string: re-renders only when the words change, so a figure that
 *  follows your position every frame can build it on each render for free (section 18). */
export const DashLine = memo(function DashLine({ text, height }: { text: string; height?: number }) {
  return <MathsLine height={height}>{text}</MathsLine>;
});

