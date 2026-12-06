/* "The maths used" (SPEC.md section 31), in one form for every panel of the left dock, the top of the
   page and the sections below the dashboard. The prime detector's block (src/detect/Maths.tsx) is the
   model: a heading, then each step with its usual name (as Fx blocks, passed as children), then the
   adjustments the tool makes on the way, then the kernel line, which is always there.

   One height (section 28): each caller gives the block a class that sets its height in its own CSS;
   the block scrolls inside should a line ever need more room, and says so in its heading. */

import type { ReactNode } from 'react';

export interface MathsUsedProps {
  /** After the heading: ", with the numbers of …". */
  sub?: ReactNode;
  /** The steps: Fx blocks, one per step, each titled with the step's usual name. */
  children: ReactNode;
  /** Every adjustment the tool makes on the way, one plain line each: [name, what is done]. */
  adjust?: [ReactNode, ReactNode][];
  /** The kernel line: "kernel: …" written out, or "No kernel is used here …". Always shown. */
  kernel: ReactNode;
  className?: string;
  /** For aria-labelledby: a page-unique id. */
  id: string;
}

export function MathsUsed(p: MathsUsedProps): JSX.Element {
  return (
    <section className={'mu ' + (p.className ?? '')} aria-labelledby={p.id}>
      <h4 className="mu-h" id={p.id}>
        The maths used{p.sub ? <span className="mu-sub">{p.sub}</span> : null}
      </h4>
      {p.children}
      {p.adjust && p.adjust.length ? (
        <div className="mu-adj">
          <div className="fx-title">Adjustments made on the way</div>
          <ul>
            {p.adjust.map(([name, what], i) => <li key={i}><b>{name}:</b> {what}</li>)}
          </ul>
        </div>
      ) : null}
      <p className="mu-kernel">{p.kernel}</p>
    </section>
  );
}

/** Plain words inside a formula line, in the text face. */
export function Say({ children }: { children: ReactNode }): JSX.Element {
  return <span className="mu-say">{children}</span>;
}
