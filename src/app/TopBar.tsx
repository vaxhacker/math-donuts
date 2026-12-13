import * as Popover from '@radix-ui/react-popover';
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { SPREADS } from '../core/spreads';
import { useSlots } from './pointSlot';
import { builtAt } from './scale';
import { useStore, type Paint, type Relief, type ReliefSize } from '../store';
import { SHAPES, SHAPE_ROW, SHAPE_MORE, PRESETS, PRESET_GROUPS, SCENES, SCENE_GROUPS, sceneGroup, presetAvailable, presetSays, SPREAD_WORDS, type ShapeId } from '../core';
import { Segmented } from '../ui/Segmented';
import { Stepper } from '../ui/Stepper';
import { FnBar, barCut, barLetters, moreWords, rowWords } from '../fn/FnPanel';
import { ThemeToggle } from './Theme';
import { MathsBox } from './MathsBox';
import { GuidesButton } from '../learn';
import { PresetPreview } from './PresetPreview';

const SHAPE_OPTS = SHAPE_ROW.map((id) => ({ value: id, label: SHAPES[id].name }));
const BUILT = builtAt();
const MORE_LABEL = 'More';

/** "More ▾" after the eight shape buttons (SPEC.md section 44.1): a menu of the further shapes, each
 *  with its blurb. While one of them is the shape, the button reads its name and shows pressed. It has
 *  one width in every state, the longest of its labels (all are laid in one cell, the others hidden),
 *  so the strip never changes width or wraps differently (section 28). */
function MoreShapes({ shapeId, onPick }: { shapeId: ShapeId; onPick(id: ShapeId): void }) {
  const [open, setOpen] = useState(false);
  const chosen = SHAPE_MORE.includes(shapeId);
  const label = chosen ? SHAPES[shapeId].name : MORE_LABEL;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="tbtn shape-more" aria-pressed={chosen} aria-label={chosen ? `Shape: ${label}; more shapes` : 'More shapes'}>
        <span className="shape-more-cell">
          {[MORE_LABEL, ...SHAPE_MORE.map((id) => SHAPES[id].name)].map((l) => (
            <span key={l} className={l === label ? undefined : 'is-ghost'} aria-hidden="true">{l} {'▾'}</span>
          ))}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="menu menu-shapes" align="start" sideOffset={4} collisionPadding={8} aria-label="More shapes">
          {SHAPE_MORE.map((id) => (
            <button key={id} type="button" data-shape={id} aria-pressed={id === shapeId} onClick={() => { onPick(id); setOpen(false); }}>
              <span className="menu-name">{SHAPES[id].name}</span>
              <span className="menu-says">{SHAPES[id].blurb}</span>
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
const PAINT_OPTS: { value: Paint; label: string }[] = [
  { value: 'direction', label: 'Direction' },
  { value: 'x', label: 'x' },
  { value: 'y', label: 'y' },
  { value: 'length', label: 'Length' },
  { value: 'multiplicity', label: 'Multiplicity' },
];
const RELIEF_OPTS: { value: Relief; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'x', label: 'x' },
  { value: 'y', label: 'y' },
  { value: 'length', label: 'Length' },
  { value: 'direction', label: 'Direction' },
];

/** One group of the tool strip (UX.md section 3). The four that make the picture carry their caption
 *  and a place in the strip's grid (`area`); the ones at the right end (`plain`) are named by their
 *  own buttons and carry none. */
function Group({ caption, area, plain, children }: { caption: string; area?: string; plain?: boolean; children: ReactNode }) {
  return (
    <div className={'strip-group' + (area ? ` strip-${area}` : '') + (plain ? ' strip-plain' : '')} role="group" aria-label={caption}>
      <div className="strip-controls">{children}</div>
      {plain ? null : <div className="strip-caption" aria-hidden="true">{caption}</div>}
    </div>
  );
}

/** SPREAD (SPEC 62.4): one button for every spread in core/spreads.ts, one of them on. Pointing at one
 *  shows its formula with the white dot's numbers in the left column's slot. */
function SpreadChoice() {
  const spread = useStore((s) => s.spread);
  const ref = useRef<HTMLDivElement>(null);
  const point = (id: string) => useSlots.getState().point('list', `spread:${id}`);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + SPREADS.length) % SPREADS.length;
    useStore.getState().setSpread(SPREADS[j]!.id);
    ref.current?.querySelectorAll('button')[j]?.focus();
  };
  return (
    <div className="seg seg-spread" role="radiogroup" aria-label="Spread" ref={ref}>
      {SPREADS.map((s, i) => (
        <button
          key={s.id} type="button" role="radio" aria-checked={spread === s.id} tabIndex={spread === s.id ? 0 : -1}
          data-slot={`spread:${s.id}`} onClick={() => useStore.getState().setSpread(s.id)} onKeyDown={(e) => onKey(e, i)}
          onPointerEnter={() => point(s.id)} onFocus={() => point(s.id)}
        >{s.label}</button>
      ))}
    </div>
  );
}

/** Presets with numbers past what the 3D picture and the figures can draw truthfully today (SPEC.md
 *  sections 23.2 and 24). Not offered until those parts are merged; then this set is emptied. */
const HELD_BACK = new Set<string>([]);

/** The tool strip across the top, and the formula bar under it. */
export function TopBar() {
  const shapeId = useStore((s) => s.shapeId);
  const paint = useStore((s) => s.paint);
  const rings = useStore((s) => s.spread !== 'stripes');
  const relief = useStore((s) => s.relief);
  const size = useStore((s) => s.reliefSize);
  const paintAll = useStore((s) => s.paintAll);
  const contours = useStore((s) => s.contours);
  const terms = useStore((s) => s.terms);
  const a = useStore.getState();
  const [open, setOpen] = useState(false);
  // the scene last chosen from the menu, so "Random scene" picks another
  const [lastScene, setLastScene] = useState<string | null>(null);
  const shape = SHAPES[shapeId];
  // The bar keeps its two lines however much is in the shape (a list of 99 used to wrap to 8 lines
  // and push the whole workbench down): the first few rows, then how many more ("+ 27 more", where
  // the line stops). Both lines write the same rows (SPEC 63.2).
  const spread = useStore((s) => s.spread);
  const cut = useMemo(() => barCut(shape, terms), [shape, terms, spread]); // eslint-disable-line react-hooks/exhaustive-deps
  const written = cut.shown.slice(0, cut.n);
  const left = cut.shown.length - cut.n;
  const rows = written.map((t) => rowWords(shape, t));
  const rowsText = rows.map((w) => `number ${w.n}${w.rest}`).join(' + ') + (left ? moreWords(left) : '');
  // the letters the sums are written with, in two places kept for them: one line stands in the lower
  // (none while the list is empty: the sums are then "x = 0" and "y = 0", with no letter in them)
  const letters = written.length ? barLetters(shape, spread, written) : [];
  const keyRows: ([string, string] | null)[] = letters.length > 1 ? [letters[0]!, letters[1]!] : [null, letters[0] ?? null];

  return (
    <header className="top">
      <div className="strip">
        <div className="strip-name">Donut Simulator</div>
        <Group caption="SHAPE" area="shape">
          <Segmented<ShapeId> label="Shape" value={shapeId} options={SHAPE_OPTS} onChange={a.setShape} />
          <MoreShapes shapeId={shapeId} onPick={a.setShape} />
        </Group>
        <Group caption="SPREAD" area="spread">
          <SpreadChoice />
        </Group>
        <Group caption="PAINT" area="paint">
          {/* (Multiplicity is worked out for stripes: dimmed on Rings, SPEC 58.6) */}
          <Segmented<Paint> label="Paint by" value={paint} options={rings ? PAINT_OPTS.map((o) => (o.value === 'multiplicity' ? { ...o, disabled: true } : o)) : PAINT_OPTS} onChange={a.setPaint} />
          <button type="button" className="tbtn" aria-pressed={paintAll} onClick={() => a.setPaintAll(!paintAll)}>Four at once</button>
        </Group>
        <Group caption="RELIEF" area="relief">
          <Segmented<Relief> label="Relief" value={relief} options={RELIEF_OPTS} onChange={a.setRelief} />
          <button type="button" className="tbtn" aria-pressed={contours} onClick={() => a.setContours(!contours)}>Contours</button>
          {/* always there (greyed while the relief is None), so the strip never changes width or wraps
              differently when a relief is picked (SPEC.md section 28, rule 3) */}
          <span className={'ctl' + (relief === 'none' ? ' is-idle' : '')} title={relief === 'none' ? 'Pick x, y, Length or Direction to raise the surface; then its size can be set' : undefined}>
            <Stepper
              label="Relief size"
              value={`size ${size}`}
              canMinus={relief !== 'none' && size > 0}
              canPlus={relief !== 'none' && size < 3}
              onMinus={() => a.setReliefSize((size - 1) as ReliefSize)}
              onPlus={() => a.setReliefSize((size + 1) as ReliefSize)}
            />
          </span>
        </Group>
        {/* (Measure's switch is in its own panel on the right: it reads the picture, UX.md section 3) */}
        {/* the right end of the first row, in both of the strip's layouts: what replaces everything
            (Presets, Start over), the lessons, and the page's own look */}
        <div className="strip-app">
        <Group caption="PRESETS" plain>
          <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger className="tbtn" aria-label="Presets: fill the shape with a ready-made list">
              Presets {'▾'}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content className="menu menu-presets" align="start" sideOffset={4} collisionPadding={8} aria-label="Presets">
                {/* resting on a preset shows the shape it would give, beside it (PresetPreview.tsx) */}
                <PresetPreview>
                {/* SPEC section 39: scenes by the shape they set, side by side; the lists below them */}
                <div className="pm-top">
                  <p className="menu-h pm-h">Scenes set the shape, the paint and the relief too</p>
                  <button type="button" className="pm-random" onClick={() => {
                    const pick = SCENES.filter((p) => p.id !== lastScene);
                    const p = pick[Math.floor(Math.random() * pick.length)]!;
                    setLastScene(p.id); a.loadPreset(p.id); setOpen(false);
                  }}>Random scene</button>
                </div>
                <div className="pm-cols pm-scenes">
                  {SCENE_GROUPS.map((g) => (
                    <div key={g} className="pm-col" role="group" aria-label={g}>
                      <p className="menu-group">{g}</p>
                      {SCENES.filter((p) => sceneGroup(p) === g).map((p) => (
                        <button key={p.id} type="button" data-preset={p.id} onClick={() => { setLastScene(p.id); a.loadPreset(p.id); setOpen(false); }}>
                          <span className="menu-name">{p.name}</span>
                          <span className="menu-says">{p.says}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
                <p className="menu-h pm-h pm-lists-h">Lists: replace everything in the {shape.noun}, keep the shape</p>
                <div className="pm-cols pm-lists">
                  {PRESET_GROUPS.map((g) => {
                    const list = PRESETS.filter((p) => !p.scene && p.group === g && presetAvailable(p, shapeId) && !HELD_BACK.has(p.id));
                    if (!list.length) return null;
                    return (
                      <div key={g} className="pm-col" role="group" aria-label={g}>
                        <p className="menu-group">{g}</p>
                        {list.map((p) => {
                          const says = presetSays(p, shape);
                          return (
                            <button key={p.id} type="button" data-preset={p.id} onClick={() => { setLastScene(null); a.loadPreset(p.id); setOpen(false); }}>
                              <span className="menu-name">{p.name}</span>
                              {says && <span className="menu-says">{says}</span>}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
                </PresetPreview>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </Group>
        <Group caption="PAGE" plain>
          <GuidesButton />
          <button type="button" className="tbtn" onClick={() => a.startOver()}>Start over</button>
        </Group>
        {/* set apart by a line: the three before it change the picture, this one only the page's look */}
        <Group caption="LOOK" area="look" plain>
          <ThemeToggle />
        </Group>
        </div>
      </div>
      <div className="formula" aria-label="What is in the shape">
        {/* Line 1, in the list's own words: what a place stores, and the rows it is added up from
            (each as the list names its three things; never as a product, the sums are the line below) */}
        <div className="formula-1">
          {rows.length ? (
            <>
              <span className="formula-k">Each place on the {shape.noun} stores a pair (<span className="c-x">x</span>, <span className="c-y">y</span>) = every number’s wave there, added up (a Fourier series):</span>
              <span className="formula-v fnbar-part" title={rowsText}>
                {rows.map((w, i) => <span key={i}>{i ? ' + ' : ''}number <b className="fx-n">{w.n}</b>{w.rest}</span>)}
                {left ? <span className="fnbar-more">{moreWords(left)}</span> : null}
              </span>
            </>
          ) : (
            <span className="formula-k">Each place on the {shape.noun} stores a pair (<span className="c-x">x</span>, <span className="c-y">y</span>): no numbers in the list, so every place stores (0, 0)</span>
          )}
        </div>
        {/* Line 2, the exact sums (SPEC section 22), each after the button that plays it (SPEC section
            13: the trace along the line through the white dot). The buttons keep their places. */}
        <div className="formula-2">
          <FnBar />
        </div>
        {/* the letters those sums use, named beside them */}
        <dl className="formula-key" aria-label="The letters in the sums">
          {keyRows.map((r, i) => (
            <div key={i} className="formula-key-row">{r ? <><dt>{r[0]}</dt><dd>= {r[1]}</dd></> : null}</div>
          ))}
        </dl>
      </div>
      {/* The maths box (SPEC section 33): a formula for each setting chosen above, and one panel's maths. */}
      <MathsBox />
    </header>
  );
}

/** The mouse's controls: a tip on the status bar's "mouse" label, never a sentence in sight. */
const HINT = [
  'Press on the shape: move the white dot (between two positions, the nearer dot)',
  'Double-click the shape: the pin (the pattern’s centre) goes there',
  'Drag the background, Shift + drag or right-drag: turn',
  'Wheel: zoom',
  'Double-click the background: reset the view',
].join('\n');
/** A fact about the measure that is on, in the shape line's tip. */
const MEASURE_TIP = {
  off: '',
  loop: 'Round a loop: a count other than 0 needs a loop that cannot shrink to a position, a pit inside the loop, or a place inside where the pairs have no one value (the pin of Fan or Swirl).',
  between: 'Between two positions: for one pattern alone, moving only along the first coordinate, the rate is its whole number.',
} as const;


/** The status bar under the workbench (SPEC.md section 38): one short line for the shape, and the
 *  mouse's controls as a tip. One line, one height in every state (section 28). */
export function StatusBar() {
  const shape = SHAPES[useStore((s) => s.shapeId)];
  const measure = useStore((s) => s.measure);
  // (round the white dot the shape's own line speaks of stripes: the spread's line instead, SPEC 58.7, 60.7)
  const spread = useStore((s) => s.spread);
  const rings = spread !== 'stripes';
  const say = spread !== 'stripes' ? SPREAD_WORDS[spread].say : shape.blurb;
  const tip = [say, rings && measure === 'between' ? '' : MEASURE_TIP[measure]].filter(Boolean).join('\n');
  return (
    <footer className="status">
      <span className="status-say" title={tip}><b className="status-shape">{shape.name}</b> {say}</span>
      {/* which copy of the page this is: to tell at a glance whether a release has arrived */}
      <span className="status-built num" title="When this copy of the page was built">{BUILT ? `built ${BUILT}` : ''}</span>
      <span className="status-hint" title={HINT} aria-label={`Mouse: ${HINT.replace(/\n/g, '; ')}`}>mouse</span>
    </footer>
  );
}
