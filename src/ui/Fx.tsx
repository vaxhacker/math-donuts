/* A block of formula lines, in one look for the whole page (SPEC.md section 22): the function that is
   being used, written out, optionally with its value now.

     <Fx
       title="What is in the donut now"
       lines={[
         { name: 'x', ink: 'x', formula: <>2·cos(<FxN>1</FxN>·A) + 1·cos(<FxN>3</FxN>·A)</>, value: '−0.1' },
         { name: 'y', ink: 'y', formula: <>2·sin(<FxN>1</FxN>·A) + 1·sin(<FxN>3</FxN>·A)</>, value: '1.59' },
       ]}
       note="A is the angle round the hole."
     />

   Each line reads "name = formula", then "= value" at the right when a value is given. A line marked
   `more` continues the line above it (no name, no "="), for a formula too long for one line.

   Presentational only: it reads nothing from the store. A caller whose values follow your position
   keeps the lines that do not change in one component and the values in another, so a walking marker
   re-renders only small text (SPEC.md section 18).

   Colour: `ink` colours the name and the value: 'x' the x colour, 'y' the y colour, 'c' the
   worked-out colour. The formula itself stays dark; a whole number that the reader chose (a pattern's
   number, the number being pulled out) goes in <FxN> so it stands out. */

import type { ReactNode } from 'react';

export type FxInk = 'x' | 'y' | 'c' | 'ink';

export interface FxLine {
  /** Stable key; the position in the list is used when it is left out. */
  id?: string;
  /** Left of the first "=". Left out on a `more` line. */
  name?: ReactNode;
  /** The formula as written. */
  formula: ReactNode;
  /** The value now, shown after a second "=" at the right. */
  value?: ReactNode;
  ink?: FxInk;
  /** Continues the line above: no name and no "=". */
  more?: boolean;
}

export interface FxProps {
  /** A short heading in the page's text face, above the lines. */
  title?: ReactNode;
  lines: FxLine[];
  /** One small line under the block: what the letters stand for. */
  note?: ReactNode;
  /** The width kept for the names, in characters (so the "=" line up). Default 2. */
  nameWidth?: number;
  className?: string;
}

/** A whole number the reader chose, inside a formula. */
export function FxN({ children }: { children: ReactNode }): JSX.Element {
  return <b className="fx-n">{children}</b>;
}

export function Fx(props: FxProps): JSX.Element {
  const { lines, nameWidth = 2 } = props;
  return (
    <div className={'fx ' + (props.className ?? '')}>
      {props.title ? <div className="fx-title">{props.title}</div> : null}
      <div className="fx-lines" style={{ ['--fx-name' as string]: `${nameWidth}ch` }}>
        {lines.map((l, i) => (
          <div key={l.id ?? i} className={'fx-row' + (l.more ? ' is-more' : '')}>
            <span className={'fx-name' + (l.ink && l.ink !== 'ink' ? ` fx-${l.ink}` : '')}>{l.more ? '' : l.name}</span>
            <span className="fx-formula">{l.formula}</span>
            {l.value !== undefined ? <span className={'fx-value' + (l.ink && l.ink !== 'ink' ? ` fx-${l.ink}` : '')}>{l.value}</span> : null}
          </div>
        ))}
      </div>
      {props.note ? <div className="fx-note">{props.note}</div> : null}
    </div>
  );
}
