/* Telemetry (SPEC.md section 29): naming what was pressed and which panel it is in. Pure: reads only
   attributes, class names and text, never layout, so it can be tested without a browser. */

/** The parts of a DOM element these functions read (a real Element fits). */
export interface El {
  tagName: string;
  id: string;
  textContent: string | null;
  parentElement: El | null;
  getAttribute(name: string): string | null;
  classList: { contains(c: string): boolean };
}

/** Looks up an element's text by id (for aria-labelledby). */
export type TextById = (id: string) => string | null;

/** One line of plain text: control characters and runs of white space become one space, then the
 *  text is cut to at most `max` characters (whole characters, never half of one). */
export function cut(s: unknown, max = 80): string {
  if (typeof s !== 'string') return '';
  const one = s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  const chars = Array.from(one);
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() : one;
}

const CONTROL_TAGS = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY']);
const CONTROL_ROLES = new Set(['button', 'radio', 'tab', 'checkbox', 'switch', 'menuitem', 'menuitemradio', 'option', 'separator', 'link']);

function isControl(el: El): boolean {
  if (CONTROL_TAGS.has(el.tagName)) return true;
  const role = el.getAttribute('role');
  return role !== null && CONTROL_ROLES.has(role);
}

/** The control a press landed in: the element itself or the nearest one above it; null when the
 *  press was not on a control. */
export function controlOf(target: El | null): El | null {
  for (let el = target, i = 0; el && i < 12; el = el.parentElement, i++) {
    if (el.tagName === 'BODY' || el.tagName === 'HTML') return null;
    if (isControl(el)) return el;
  }
  return null;
}

/** What kind of control: button, chip, cell, stepper, tab, box (a text box), menu, link, divider. */
export function kindOf(el: El): string {
  if (el.classList.contains('nc')) return 'cell';
  if (el.classList.contains('chip')) return 'chip';
  const role = el.getAttribute('role');
  if (role === 'radio' || role === 'tab') return 'tab';
  if (role === 'separator') return 'divider';
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return 'box';
  if (el.tagName === 'SELECT') return 'menu';
  if (el.tagName === 'A' || role === 'link') return 'link';
  if (el.classList.contains('coord-step') || el.parentElement?.classList.contains('stepper')) return 'stepper';
  return 'button';
}

/** The words that name a control: aria-label, then the visible text, then the title; at most 80
 *  characters. Never the value of a text box (a box's own text is never read). */
export function nameOf(el: El): string {
  if (el.classList.contains('nc')) {
    const n = el.getAttribute('data-n');
    if (n !== null) return `cell ${cut(n, 8)}`;
  }
  const isBox = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
  const aria = cut(el.getAttribute('aria-label'));
  if (el.classList.contains('chip')) {
    const t = cut(el.textContent, 40);
    if (t) return cut(`chip ${t}`);
  }
  if (aria) return aria;
  if (isBox) {
    // the label round the box, if there is one (its text, not the box's value)
    for (let p = el.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
      if (p.tagName === 'LABEL') { const t = cut(p.textContent); if (t) return t; break; }
    }
  } else {
    const text = cut(el.textContent);
    if (text) {
      const role = el.getAttribute('role');
      const group = el.parentElement;
      // an option of a set of choices: "Paint by: x"
      if (role === 'radio' && group && group.getAttribute('role') === 'radiogroup') {
        const g = cut(group.getAttribute('aria-label'), 40);
        if (g) return cut(`${g}: ${text}`);
      }
      return text;
    }
  }
  const title = cut(el.getAttribute('title'));
  if (title) return title;
  const ph = isBox ? cut(el.getAttribute('placeholder')) : '';
  if (ph) return ph;
  return el.tagName.toLowerCase();
}

/** The name a section's label gives, kept the same whatever the shape is called. */
function steady(label: string): string {
  return label.replace(/^(In|Out of) the \S+$/, '$1 the shape');
}

/** The panel an element is in: the fold panel's id, or the strip group's caption, or "figure" for the
 *  3D figure, or the section's name. Starts at the element itself. */
export function panelOf(start: El | null, byId: TextById = () => null): string {
  for (let el = start, i = 0; el && i < 40; el = el.parentElement, i++) {
    const id = el.id;
    if (id && id.startsWith('fold-') && el.tagName === 'SECTION') return cut(id.slice(5), 60);
    const has = (c: string) => el!.classList.contains(c);
    if (has('strip-group')) return cut(el.getAttribute('aria-label'), 40) || 'tool strip';
    if (has('fig-panel') || has('stagebox')) return 'figure';
    if (has('guide-bar') || has('menu-guides')) return 'guides';
    if (has('formula')) return 'formula bar';
    if (has('menu-presets')) return 'presets menu';
    if (has('menu')) return cut(`${cut(el.getAttribute('aria-label'), 40) || 'a'} menu`, 60);
    if (has('status')) return 'status bar';
    if (has('sound-strip')) return 'sound';
    if (has('views')) return 'dashboard';
    if (el.tagName === 'SECTION' || el.getAttribute('role') === 'region') {
      const label = cut(el.getAttribute('aria-label'), 60);
      if (label) return steady(label);
      const by = el.getAttribute('aria-labelledby');
      if (by) {
        const wire = /^wire-t-(.+)$/.exec(by);
        if (wire) return cut(`wire ${wire[1]}`, 60);
        const t = cut(byId(by), 60);
        if (t) return steady(t);
      }
    }
    if (has('bench-left')) return 'left dock';
    if (has('bench-right')) return 'right dock';
    if (has('top')) return 'tool strip';
  }
  return 'page';
}

/** A typed entry as a number, when it is one ("−12", "3.5", "90°"); anything else gives null, and the
 *  text itself is never kept. */
export function typedNumber(s: string): number | null {
  const t = s.replace(/−/g, '-').trim().replace(/°$/, '');
  if (!/^-?\d{1,6}(\.\d{1,6})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
