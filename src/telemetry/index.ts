/* Telemetry (SPEC.md section 29): which controls are pressed, where the page and its docks are
   scrolled, how long each panel is on screen, and the state that explains the presses. Batches go to
   /sim-log on the page's own address, and nowhere else.

   Off entirely when the page is opened from disk, when the browser sends "do not track" or Global
   Privacy Control, and (after a few failed posts, one try a minute) for the rest of the visit.

   Speed (SPEC section 18): passive listeners only; nothing runs per frame (a store listener compares a
   few fields and returns); no layout reads except the scroll position, at most twice a second per
   column while it is moving; time on screen comes from one IntersectionObserver. Stillness (section
   28): the only change to the page is one line of text added at its very bottom. */

import { useStore, type State } from '../store';
import { usePull } from '../pull/state';
import { Batcher, type Ev } from './batch';
import { controlOf, cut, kindOf, nameOf, panelOf, typedNumber } from './name';
import { diffRows, rowsOf, type Row } from './terms';

const LOG_URL = '/sim-log';
const WHO_KEY = 'donut-sim.telemetry.who';
export const NOTE =
  'This page records which controls are pressed and where it is scrolled, with no names or addresses, to improve it.';

/** Whether this page load may be recorded at all. */
export function shouldRecord(env: { protocol: string; host?: string; dnt?: string | null; winDnt?: string | null; gpc?: boolean; hasFetch: boolean }): boolean {
  if (env.protocol !== 'http:' && env.protocol !== 'https:') return false;
  // the public copy on GitHub Pages has no collector: nothing is recorded or sent there
  if (env.host !== undefined && /(^|\.)github\.io$/i.test(env.host)) return false;
  if (env.dnt === '1' || env.dnt === 'yes' || env.winDnt === '1' || env.gpc === true) return false;
  return env.hasFetch;
}

/** The panels and sections whose time on screen is counted. */
const SEEN_SEL = [
  'section[id^="fold-"]', '.top', '.guide-bar', '.fig-panel', '.bench-col > section.panel', '.views',
  'section.plane', 'section.poly', '#wire', '.sound-strip',
].join(',');

/** The main store's fields that explain presses (each sent when it changes). */
const STATE_KEYS = ['shapeId', 'paint', 'relief', 'reliefSize', 'measure', 'paintAll', 'contours', 'lineAxis', 'loop', 'labels'] as const;

let started = false;

export function initTelemetry(): void {
  if (started) return;
  started = true;
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    const ok = shouldRecord({
      protocol: location.protocol,
      host: location.hostname,
      dnt: nav.doNotTrack,
      winDnt: (window as Window & { doNotTrack?: string }).doNotTrack ?? null,
      gpc: nav.globalPrivacyControl,
      hasFetch: typeof fetch === 'function' && typeof IntersectionObserver !== 'undefined',
    });
    if (ok) start();
  } catch { /* telemetry never breaks the page */ }
}

function start(): void {
  const now = () => Math.round(performance.now());
  const sid = Array.from(crypto.getRandomValues(new Uint32Array(2)), (v) => v.toString(16).padStart(8, '0')).join('');
  let who: string | undefined;
  try {
    if (location.hash === '#me') localStorage.setItem(WHO_KEY, 'owner');
    if (localStorage.getItem(WHO_KEY) === 'owner') who = 'owner';
  } catch { /* no storage: a visitor */ }

  const batch = new Batcher({
    send(body, beacon) {
      if (beacon && typeof navigator.sendBeacon === 'function') {
        try { return navigator.sendBeacon(LOG_URL, new Blob([body], { type: 'text/plain' })); } catch { return false; }
      }
      return fetch(LOG_URL, {
        method: 'POST', body, headers: { 'content-type': 'text/plain' }, credentials: 'omit', cache: 'no-store',
        redirect: 'error', keepalive: body.length < 60000,
      }).then((r) => r.ok, () => false);
    },
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
  });
  const ev = (e: string, fields: Ev = {}) => {
    if (batch.dead) return;
    batch.push({ e, t: now(), s: sid, ...(who ? { who } : {}), ...fields });
  };
  const byId = (id: string) => document.getElementById(id)?.textContent ?? null;

  /* ---- start ---- */
  const st0 = useStore.getState();
  ev('start', {
    w: window.innerWidth, h: window.innerHeight,
    dark: document.documentElement.dataset.theme === 'dark',
    page: cut(document.lastModified, 40),
    shape: st0.shapeId, paint: st0.paint, relief: st0.relief, measure: st0.measure,
  });
  let lastRows: Row[] = rowsOf(st0.terms);
  ev('terms', { list: lastRows, add: [], rm: [], amt: [] });

  /* ---- the one line at the bottom ---- */
  const note = document.createElement('p');
  note.className = 'tm-note';
  note.textContent = NOTE;
  document.body.appendChild(note);

  /* ---- state ---- */
  let termsTimer = 0;
  const sendTerms = () => {
    termsTimer = 0;
    if (useStore.getState().run) return; // sent when the run stops
    const rows = rowsOf(useStore.getState().terms);
    const d = diffRows(lastRows, rows);
    if (!d.add.length && !d.rm.length && !d.amt.length) return;
    lastRows = rows;
    ev('terms', { list: rows, ...d });
  };
  useStore.subscribe((s: State, p: State) => {
    for (const k of STATE_KEYS) if (s[k] !== p[k]) ev('state', { k, v: s[k] });
    // a Run (SPEC 41) changes the list 30 times a second: one "terms" event when it stops, none meanwhile
    if (s.run !== p.run) ev('state', { k: 'run', v: s.run ?? 'stopped' });
    if (((s.terms !== p.terms && !s.run) || (p.run && !s.run)) && !termsTimer) termsTimer = window.setTimeout(sendTerms, 600);
  });
  usePull.subscribe((s, p) => {
    if (s.k !== p.k) ev('state', { k: 'pull k', v: s.k });
    if (s.mode !== p.mode) ev('state', { k: 'pull mode', v: s.mode });
    if (s.shelf !== p.shelf) ev('state', { k: 'pull shelf', v: s.shelf.slice(0, 60).map((x) => x.n) });
  });

  /* The guide bar (SPEC section 37): which guide and step are open, read from the bar's data
     attributes after a press there (no layout). Sent as before: n of of, the step's name. */
  let lastLearn = '';
  const checkLearn = () => {
    const bar = document.querySelector<HTMLElement>('.guide-bar');
    const key = bar ? `${bar.dataset.guide}|${bar.dataset.step}` : '';
    if (!bar || key === lastLearn) return;
    lastLearn = key;
    ev('learn', { n: Number(bar.dataset.step), of: Number(bar.dataset.of), step: cut(bar.dataset.guide, 30), hidden: false });
  };
  let lastTheme = document.documentElement.dataset.theme ?? '';

  /* ---- time on screen ---- */
  interface Seen { name: string; vis: boolean; since: number | null }
  const tracked = new Map<Element, Seen>();
  const totals = new Map<string, number>();
  const known = new Set<string>();
  const close = (r: Seen, t: number) => {
    if (r.since !== null) { totals.set(r.name, (totals.get(r.name) ?? 0) + (t - r.since)); r.since = null; }
  };
  const io = new IntersectionObserver((entries) => {
    const t = performance.now();
    for (const e of entries) {
      const r = tracked.get(e.target);
      if (!r) continue;
      const rb = e.rootBounds;
      r.vis = e.isIntersecting && (e.intersectionRatio >= 0.5 || (!!rb && e.intersectionRect.height >= rb.height * 0.25));
      if (r.vis && r.since === null && !document.hidden) r.since = t;
      else if (!r.vis) close(r, t);
    }
  }, { threshold: [0, 0.05, 0.1, 0.25, 0.5, 0.75, 1] });
  const rescan = () => {
    const fresh: string[] = [];
    document.querySelectorAll(SEEN_SEL).forEach((el) => {
      if (tracked.has(el)) return;
      const name = panelOf(el, byId);
      tracked.set(el, { name, vis: false, since: null });
      io.observe(el);
      if (!known.has(name)) { known.add(name); fresh.push(name); }
    });
    const t = performance.now();
    for (const [el, r] of tracked) {
      if (el.isConnected) continue;
      close(r, t);
      io.unobserve(el);
      tracked.delete(el);
    }
    if (fresh.length) ev('panels', { add: fresh.slice(0, 100) });
  };
  let rescanTimer = 0;
  const rescanSoon = () => { if (!rescanTimer) rescanTimer = window.setTimeout(() => { rescanTimer = 0; rescan(); }, 400); };
  let lastSeen = '';
  const sendSeen = () => {
    const t = performance.now();
    const ms: Record<string, number> = {};
    for (const [name, v] of totals) ms[name] = v;
    for (const r of tracked.values()) if (r.since !== null) ms[r.name] = (ms[r.name] ?? 0) + (t - r.since);
    for (const k in ms) ms[k] = Math.round(ms[k]! / 100) * 100;
    const key = JSON.stringify(ms);
    if (key === lastSeen) return;
    lastSeen = key;
    ev('seen', { ms });
  };
  window.setTimeout(() => { rescan(); checkLearn(); }, 1500);
  window.setInterval(() => { if (!document.hidden && !batch.dead) { rescan(); sendSeen(); } }, 10000);

  /* ---- presses: recorded as the pointer goes down (a click is lost when the control is re-drawn or
     moves before the pointer comes up), or on a click made from the keyboard ---- */
  const pressedControl = (target: Element): Element | null => {
    const c = controlOf(target) as Element | null;
    if (c) return c;
    // the title of a fold panel folds it too: name it as its fold button
    const ft = target.closest('.fold-title');
    return ft ? ft.parentElement?.querySelector('.fold-btn') ?? null : null;
  };
  const press = (c: Element, f: Ev) => {
    // a preset in the menu: its name, not its name run together with its description
    const menuName = cut(c.querySelector('.menu-name')?.textContent, 80);
    ev('press', { c: menuName || nameOf(c), k: kindOf(c), p: panelOf(c, byId), ...f });
  };
  window.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
    const c = pressedControl(e.target);
    if (c) press(c, { x: Math.round(e.clientX), y: Math.round(e.clientY) });
  }, { capture: true, passive: true });
  document.addEventListener('click', (e: MouseEvent) => {
    const c = e.target instanceof Element ? pressedControl(e.target) : null;
    if (c && e.detail === 0) press(c, { key: true });
    const p = c ? panelOf(c, byId) : '';
    if (c && p === 'presets menu') {
      const name = cut(c.querySelector('.menu-name')?.textContent, 80);
      if (name) ev('preset', { v: name });
    }
    const fold = c?.classList.contains('fold-btn') ? c.closest('section[id^="fold-"]') : null;
    window.setTimeout(() => {
      if (fold) ev('fold', { p: cut(fold.id.slice(5), 60), open: !fold.classList.contains('is-folded') });
      if (p === 'guides' || p === 'Guides menu') checkLearn();
      const theme = document.documentElement.dataset.theme ?? '';
      if (theme !== lastTheme) { lastTheme = theme; ev('state', { k: 'theme', v: theme }); }
      rescanSoon();
    }, 0);
  }, { capture: true, passive: true });

  /* ---- numbers typed into a box (the number only; any other text is never kept) ---- */
  let lastTyped: { el: Element | null; v: string } = { el: null, v: '' };
  const typed = (el: Element) => {
    if (!(el instanceof HTMLInputElement) || ['checkbox', 'radio', 'password', 'email', 'file', 'hidden'].includes(el.type)) return;
    const v = el.value;
    if (lastTyped.el === el && lastTyped.v === v) return;
    lastTyped = { el, v };
    ev('type', { c: nameOf(el), p: panelOf(el, byId), n: typedNumber(v) });
  };
  document.addEventListener('change', (e) => { if (e.target instanceof Element) typed(e.target); }, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) typed(e.target);
  }, { capture: true, passive: true });

  /* ---- gestures on the 3D figure: one event each, at the end ---- */
  let g: { at: number; id: number; picks: number; p2: unknown } | null = null;
  window.addEventListener('pointerdown', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !t.closest('.stagebox') || controlOf(t)) return;
    const s = useStore.getState();
    g = { at: now(), id: e.pointerId, picks: s.picks, p2: s.probe2 };
  }, { capture: true, passive: true });
  const up = (e: PointerEvent) => {
    if (!g || e.pointerId !== g.id) return;
    const s = useStore.getState();
    const k = s.probe2 !== g.p2 ? 'second dot' : s.picks !== g.picks ? 'dot' : 'turn';
    ev('gesture', { k, at: g.at, ms: now() - g.at });
    g = null;
  };
  window.addEventListener('pointerup', up, { capture: true, passive: true });
  window.addEventListener('pointercancel', up, { capture: true, passive: true });
  let zoom: { at: number; last: number } | null = null;
  const zoomEnd = () => {
    if (!zoom) return;
    if (performance.now() - zoom.last < 400) { window.setTimeout(zoomEnd, 300); return; }
    ev('gesture', { k: 'zoom', at: Math.round(zoom.at), ms: Math.round(zoom.last - zoom.at) });
    zoom = null;
  };
  window.addEventListener('wheel', (e) => {
    const t = performance.now();
    if (zoom) { zoom.last = t; return; }
    if (!(e.target instanceof Element) || !e.target.closest('.stagebox')) return;
    zoom = { at: t, last: t };
    window.setTimeout(zoomEnd, 500);
  }, { capture: true, passive: true });

  /* ---- scrolling: the page and the two docks, at most twice a second each ---- */
  const lastAt: Record<string, number> = {};
  const lastY: Record<string, string> = {};
  const trailing: Record<string, number> = {};
  const elOf: Record<string, Element> = {};
  const sample = (w: string) => {
    const el = elOf[w];
    if (!el) return;
    lastAt[w] = performance.now();
    const y = Math.round(el.scrollTop), of = Math.max(0, Math.round(el.scrollHeight - el.clientHeight));
    const key = `${y}/${of}`;
    if (key === lastY[w]) return;
    lastY[w] = key;
    ev('scroll', { w, y, of });
  };
  window.addEventListener('scroll', (e) => {
    const tg = e.target;
    let w: string;
    if (tg === document) { w = 'page'; elOf[w] = document.scrollingElement ?? document.documentElement; }
    else if (tg instanceof Element && tg.classList.contains('bench-left')) { w = 'left dock'; elOf[w] = tg; }
    else if (tg instanceof Element && tg.classList.contains('bench-right')) { w = 'right dock'; elOf[w] = tg; }
    else return;
    const since = performance.now() - (lastAt[w] ?? -1e9);
    if (since >= 500) { sample(w); rescanSoon(); }
    else if (!trailing[w]) trailing[w] = window.setTimeout(() => { trailing[w] = 0; sample(w); rescanSoon(); }, 520 - since);
  }, { capture: true, passive: true });

  /* ---- uncaught errors (the message only) ---- */
  let errors = 0;
  const err = (msg: unknown) => { if (errors++ < 20) ev('error', { msg: cut(String(msg), 200) }); };
  window.addEventListener('error', (e) => err(e.message));
  window.addEventListener('unhandledrejection', (e) => {
    const r: unknown = e.reason;
    err(r instanceof Error ? r.message : typeof r === 'string' ? r : 'rejected');
  });

  /* ---- leaving, and coming back ---- */
  document.addEventListener('visibilitychange', () => {
    const t = performance.now();
    if (document.hidden) {
      for (const r of tracked.values()) close(r, t);
      sendSeen();
      batch.flush(true);
    } else {
      for (const r of tracked.values()) if (r.vis && r.since === null) r.since = t;
    }
  });
  window.addEventListener('pagehide', () => {
    sendSeen();
    ev('end');
    batch.flush(true);
  });
}
