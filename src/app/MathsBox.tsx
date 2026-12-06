/* The maths box under the formula bar (SPEC.md sections 33, 67).

   Left: a row for each setting chosen in the tool strip (settingsMaths.tsx, section 33.2). Right: the
   maths of the panel whose "maths" button was pressed last (panelMaths.tsx), or of the settings row
   pressed last; while neither is chosen, each row's own numbers at the white dot stand there, under
   the heading "At the white dot" (so neither half of the box is ever empty). One height in every
   state (the height depends only on the window), so showing a panel's maths never moves the
   workbench; each part scrolls inside, and says so in the bar above it (a place kept for the words,
   so nothing is printed over the maths); Hide gives the box's room to the workbench (remembered in
   this browser). */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMathsBox, MathsTarget } from './panelMaths';
import { SettingsRows, SettingDetail, isSettingRow } from './settingsMaths';

/** A part of the box that scrolls inside; tells the bar whether there is more below. */
function ScrollPart({ className, children, label, onMore }: { className: string; children: ReactNode; label: string; onMore(v: boolean): void }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => onMore(el.scrollHeight - el.clientHeight - el.scrollTop > 2);
    check();
    el.addEventListener('scroll', check, { passive: true });
    let ro: ResizeObserver | null = null;
    const watch = () => { if (ro) for (const c of el.querySelectorAll(':scope > *, :scope > * > *')) ro.observe(c); };
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(check); ro.observe(el); watch(); }
    // a panel's maths is drawn in (a portal) after the box is built: watch for it
    // (new parts are watched, and the watcher answers for each when it is laid out: no layout read here,
    // where numbers following the dragged dot change every frame; SPEC 52.5)
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => { if (ro) watch(); else check(); }) : null;
    mo?.observe(el, { childList: true, subtree: true });
    return () => { el.removeEventListener('scroll', check); ro?.disconnect(); mo?.disconnect(); };
  }, [onMore]);
  return (
    <div className={'mbox-part ' + className}>
      <div className="mbox-scroll" ref={box} aria-label={label} role="region">{children}</div>
    </div>
  );
}

/** While a settings row is the one chosen, its maths in full, drawn into the right part. */
function RowDetail(): JSX.Element | null {
  const source = useMathsBox((s) => s.source);
  const target = useMathsBox((s) => s.target);
  // (a row remembered from an earlier visit may be one that went, PICTURE or KERNEL: then nothing)
  if (!target || !source.startsWith('set:') || !isSettingRow(source.slice(4))) return null;
  return <SettingDetail id={source.slice(4)} target={target} />;
}

/** "more below: scroll", in the bar over its part: always in its place, seen only when it is true. */
function More({ on }: { on: boolean }) {
  return <span className="mbox-more" aria-hidden={!on} style={on ? undefined : { visibility: 'hidden' }}>more below: scroll</span>;
}

export function MathsBox(): JSX.Element {
  const open = useMathsBox((s) => s.open);
  const setOpen = useMathsBox((s) => s.setOpen);
  const [moreL, setMoreL] = useState(false);
  const [moreR, setMoreR] = useState(false);
  // nothing chosen for the right part: each row's numbers at the white dot stand there
  const solo = useMathsBox((s) => s.source === '');
  return (
    <section className={'mbox' + (open ? '' : ' is-hidden') + (solo ? ' is-solo' : '')} aria-label="The maths used">
      <header className="mbox-bar">
        <div className="mbox-bar-l">
          <h2 className="mbox-title">The maths used</h2>
          <More on={open && moreL} />
        </div>
        <div className="mbox-bar-r">
          {/* the heading of the rows' numbers, in the Position panel's own words; it gives way to a
              panel's maths, which carries its own heading */}
          {open && solo ? <h3 className="mbox-title">At the white dot</h3> : null}
          <More on={open && moreR} />
          <button type="button" className="tbtn mbox-hide" aria-expanded={open} aria-controls="mbox-in" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'}
          </button>
        </div>
      </header>
      {open ? (
        <div className="mbox-in" id="mbox-in">
          {/* (the rows' part spans the whole box: a row's numbers are its second cell, in the right
              part's place; the right part lies over that place and holds a panel's maths) */}
          <ScrollPart className="mbox-settings" label="The settings chosen above, in words and with the white dot’s numbers" onMore={setMoreL}><SettingsRows /></ScrollPart>
          <ScrollPart className="mbox-right" label="A panel’s maths" onMore={setMoreR}><MathsTarget /></ScrollPart>
          <RowDetail />
        </div>
      ) : null}
    </section>
  );
}
