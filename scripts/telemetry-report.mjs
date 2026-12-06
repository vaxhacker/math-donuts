#!/usr/bin/env node
/* The telemetry report (SPEC.md section 29), as plain text tables.

   node scripts/telemetry-report.mjs [--who owner|visitor] [--day 2026-11-28] [--session <id>] [--dir <folder>]

   Reads <dir>/sim-YYYY-MM-DD.jsonl (default dir: ../telemetry), written by telemetry-server.mjs.
   Anyone on the internet can post to the collector, so every string from the files is printed as data
   only: cut short, and anything that is not a letter, digit, punctuation, symbol or plain space is
   shown as "?". Numbers that are not finite count as 0. */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIR = resolve(ROOT, '..', 'telemetry');

/* ---------------- reading, as data ---------------- */

/** A string from the files, safe to print: printable characters only, at most `max` of them. */
export function safe(v, max = 60) {
  const s = typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'boolean' ? String(v) : '';
  const t = s.replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, '?');
  const chars = Array.from(t);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '~' : t;
}

/** A number from the files: finite, else 0. */
export const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** The events in one file's text: each line is {at, ev:[...]}; bad lines are skipped. Each event gets
 *  `_at`, the time its batch arrived (the collector's own clock). */
export function parseLines(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    if (!rec || !Array.isArray(rec.ev)) continue;
    const at = typeof rec.at === 'string' ? Date.parse(rec.at) : NaN;
    for (const e of rec.ev) {
      if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.s !== 'string' || typeof e.e !== 'string') continue;
      out.push({ ...e, _at: Number.isFinite(at) ? at : 0 });
    }
  }
  return out;
}

/* ---------------- the sums ---------------- */

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function bump(map, key, by = 1) { map.set(key, (map.get(key) ?? 0) + by); }

/** Group events by session (ordered by time) and work out every sum the report prints. */
export function summarize(events, { who = null, session = null } = {}) {
  const bySession = new Map();
  for (const e of events) {
    const id = safe(e.s, 20);
    if (!bySession.has(id)) bySession.set(id, []);
    bySession.get(id).push(e);
  }
  const sessions = [];
  for (const [id, evs] of bySession) {
    evs.sort((a, b) => num(a.t) - num(b.t));
    const owner = evs.some((e) => e.who === 'owner');
    if (who === 'owner' && !owner) continue;
    if (who === 'visitor' && owner) continue;
    sessions.push({ id, owner, evs });
  }
  sessions.sort((a, b) => (a.evs[0]?._at ?? 0) - (b.evs[0]?._at ?? 0));

  const out = {
    sessions: [],
    controls: new Map(), // "control|kind|panel" -> { count, sessions:Set }
    panels: new Map(), // panel -> { count, sessions:Set }
    seen: new Map(), // panel -> { ms, sessions }
    known: new Set(),
    scroll: new Map(), // column -> [deepest fraction per session that scrolled]
    scrollPx: new Map(),
    presets: new Map(), // name -> { loads, add, rm, amt, removed: Map(n -> count), edits }
    shapes: new Map(), paints: new Map(), reliefs: new Map(), measures: new Map(), other: new Map(),
    gestures: new Map(), // kind -> [ms]
    typed: new Map(),
    learn: { sessions: 0, best: new Map(), steps: new Map(), presses: 0 },
    errors: new Map(),
    pick: null,
  };

  for (const s of sessions) {
    const row = { id: s.id, owner: s.owner, at: s.evs[0]?._at ?? 0, len: 0, presses: 0, w: 0, h: 0, events: s.evs.length, page: 0 };
    const seenLast = new Map();
    const deepest = new Map();
    let preset = null;
    let learnBest = 0;
    for (const e of s.evs) {
      row.len = Math.max(row.len, num(e.t));
      switch (e.e) {
        case 'start':
          row.w = num(e.w); row.h = num(e.h);
          bump(out.shapes, safe(e.shape, 30) || '?');
          bump(out.paints, safe(e.paint, 30) || '?');
          break;
        case 'press': {
          row.presses += 1;
          const c = safe(e.c, 60) || '?', k = safe(e.k, 10) || '?', p = safe(e.p, 40) || '?';
          const key = `${c}\u0000${k}\u0000${p}`;
          if (!out.controls.has(key)) out.controls.set(key, { c, k, p, count: 0, sessions: new Set() });
          const cc = out.controls.get(key); cc.count += 1; cc.sessions.add(s.id);
          if (!out.panels.has(p)) out.panels.set(p, { count: 0, sessions: new Set() });
          const pp = out.panels.get(p); pp.count += 1; pp.sessions.add(s.id);
          // (before the guides, SPEC 37, the panel was "experiments")
          const inGuides = p === 'experiments' || p === 'guides' || p === 'Guides menu';
          if (inGuides) out.learn.presses += 1;
          // Start over, or a guide setting the shape up, ends "what was done to the preset"
          if (c === 'Start over' || inGuides) preset = null;
          break;
        }
        case 'seen':
          // totals so far: the last one of the session counts
          if (e.ms && typeof e.ms === 'object' && !Array.isArray(e.ms)) for (const [k, v] of Object.entries(e.ms)) seenLast.set(safe(k, 40), num(v));
          break;
        case 'panels':
          if (Array.isArray(e.add)) for (const n of e.add) out.known.add(safe(n, 40));
          break;
        case 'scroll': {
          const w = safe(e.w, 20) || '?';
          const of = num(e.of), y = num(e.y);
          const f = of > 0 ? Math.min(1, Math.max(0, y / of)) : 0;
          if (y > 0 && f >= (deepest.get(w) ?? 0)) deepest.set(w, f);
          if (y > 0) out.scrollPx.set(w, Math.max(out.scrollPx.get(w) ?? 0, y));
          break;
        }
        case 'preset': {
          const name = safe(e.v, 50) || '?';
          if (!out.presets.has(name)) out.presets.set(name, { loads: 0, add: 0, rm: 0, amt: 0, edits: 0, removed: new Map(), changed: new Map() });
          out.presets.get(name).loads += 1;
          preset = { name, t: num(e.t), loaded: false };
          break;
        }
        case 'terms': {
          if (!preset) break;
          // the first change after picking a preset is the preset itself
          if (!preset.loaded && num(e.t) - preset.t < 3000) { preset.loaded = true; break; }
          const p = out.presets.get(preset.name);
          const list = (v) => (Array.isArray(v) ? v.map((x) => safe(x, 12)) : []);
          const add = list(e.add), rm = list(e.rm), amt = list(e.amt);
          p.add += add.length; p.rm += rm.length; p.amt += amt.length;
          if (add.length || rm.length || amt.length) p.edits += 1;
          for (const n of rm) bump(p.removed, n);
          for (const n of amt) bump(p.changed, n);
          break;
        }
        case 'state': {
          const k = safe(e.k, 20), v = Array.isArray(e.v) ? `[${e.v.slice(0, 8).map((x) => safe(x, 6)).join(' ')}${e.v.length > 8 ? ' ...' : ''}]` : safe(e.v, 30);
          if (k === 'shapeId') bump(out.shapes, v);
          else if (k === 'paint') bump(out.paints, v);
          else if (k === 'relief') bump(out.reliefs, v);
          else if (k === 'measure') bump(out.measures, v);
          else bump(out.other, `${k} = ${v}`);
          break;
        }
        case 'gesture': {
          const k = safe(e.k, 20) || '?';
          if (!out.gestures.has(k)) out.gestures.set(k, []);
          out.gestures.get(k).push(num(e.ms));
          break;
        }
        case 'type': bump(out.typed, `${safe(e.c, 40)} (${safe(e.p, 30)})${typeof e.n === 'number' ? '' : ' [not a number]'}`); break;
        case 'learn': {
          learnBest = Math.max(learnBest, num(e.n));
          bump(out.learn.steps, `${safe(e.step, 20) || '?'}${e.hidden === true ? ' (hidden)' : ''}`);
          break;
        }
        case 'fold': bump(out.other, `${e.open === true ? 'unfolded' : 'folded'} ${safe(e.p, 40)}`); break;
        case 'error': bump(out.errors, safe(e.msg, 100)); break;
        default: break;
      }
    }
    for (const [k, v] of seenLast) {
      if (!out.seen.has(k)) out.seen.set(k, { ms: 0, sessions: 0 });
      const x = out.seen.get(k);
      x.ms += v;
      if (v > 0) x.sessions += 1;
    }
    for (const [w, f] of deepest) {
      if (!out.scroll.has(w)) out.scroll.set(w, []);
      out.scroll.get(w).push(f);
    }
    row.page = deepest.get('page') ?? 0;
    if (learnBest) { out.learn.sessions += 1; bump(out.learn.best, learnBest); }
    out.sessions.push(row);
  }
  const chosen = session ? sessions.find((s) => s.id.startsWith(session)) : [...sessions].sort((a, b) => b.evs.length - a.evs.length)[0];
  out.pick = chosen ?? null;
  return out;
}

/* ---------------- printing ---------------- */

export function table(head, rows) {
  const w = head.map((h, i) => Math.max(Array.from(h).length, ...rows.map((r) => Array.from(String(r[i])).length)));
  const line = (r) => r.map((c, i) => { const s = String(c); const pad = ' '.repeat(Math.max(0, w[i] - Array.from(s).length)); return typeof c === 'number' ? pad + s : s + pad; }).join('  ').trimEnd();
  return [line(head), w.map((n) => '-'.repeat(n)).join('  '), ...rows.map(line)].join('\n');
}

export function dur(ms) {
  const s = Math.round(num(ms) / 1000);
  if (s < 60) return `${(num(ms) / 1000).toFixed(1)} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
const pct = (f) => `${Math.round(f * 100)}%`;
const when = (ms) => {
  if (!ms) return '?';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const top = (map, n = 15) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

/** One event of the sequence, as one line. */
function say(e) {
  const t = `${(num(e.t) / 1000).toFixed(1).padStart(7)} s  `;
  switch (e.e) {
    case 'start': return `${t}start      window ${num(e.w)}x${num(e.h)}, ${e.dark === true ? 'dark' : 'light'}, ${safe(e.shape, 20)}, page of ${safe(e.page, 30)}`;
    case 'press': return `${t}press      ${safe(e.c, 60)}  [${safe(e.k, 10)}, ${safe(e.p, 30)}]${e.key === true ? ' (key)' : ''}`;
    case 'preset': return `${t}preset     ${safe(e.v, 50)}`;
    case 'terms': {
      const l = (v) => (Array.isArray(v) && v.length ? v.slice(0, 12).map((x) => safe(x, 8)).join(' ') + (v.length > 12 ? ' ...' : '') : '');
      const parts = [];
      if (l(e.add)) parts.push(`+ ${l(e.add)}`);
      if (l(e.rm)) parts.push(`- ${l(e.rm)}`);
      if (l(e.amt)) parts.push(`amount ${l(e.amt)}`);
      const n = Array.isArray(e.list) ? e.list.length : 0;
      return `${t}list       ${parts.join('; ') || '(as loaded)'}  (${n} in it)`;
    }
    case 'state': return `${t}state      ${safe(e.k, 20)} = ${Array.isArray(e.v) ? `[${e.v.slice(0, 10).map((x) => safe(x, 6)).join(' ')}]` : safe(e.v, 40)}`;
    case 'scroll': return `${t}scroll     ${safe(e.w, 20)} ${num(e.y)} of ${num(e.of)} px`;
    case 'gesture': return `${t}figure     ${safe(e.k, 20)}, ${dur(e.ms)}`;
    case 'fold': return `${t}fold       ${safe(e.p, 40)} ${e.open === true ? 'opened' : 'folded'}`;
    case 'learn': return `${t}guide      ${safe(e.step, 20)}, step ${num(e.n)} of ${num(e.of)}${e.hidden === true ? ' (hidden)' : ''}`;
    case 'type': return `${t}typed      ${safe(e.c, 40)}: ${typeof e.n === 'number' ? num(e.n) : '(not a number)'}`;
    case 'seen': return null;
    case 'panels': return `${t}panels     ${Array.isArray(e.add) ? e.add.length : 0} on the page`;
    case 'error': return `${t}ERROR      ${safe(e.msg, 100)}`;
    case 'end': return `${t}end`;
    default: return `${t}${safe(e.e, 12)}`;
  }
}

export function render(r, { maxSeq = 80 } = {}) {
  const out = [];
  const h = (s) => out.push('', s, '='.repeat(s.length));
  const owners = r.sessions.filter((s) => s.owner).length;
  h(`Sessions: ${r.sessions.length} (owner ${owners}, visitors ${r.sessions.length - owners})`);
  out.push(table(['session', 'who', 'started', 'length', 'presses', 'events', 'page scrolled', 'window'],
    r.sessions.map((s) => [s.id.slice(0, 8), s.owner ? 'owner' : 'visitor', when(s.at), dur(s.len), s.presses, s.events, pct(s.page), s.w ? `${s.w}x${s.h}` : '?'])));
  if (r.sessions.length) out.push(`median length ${dur(median(r.sessions.map((s) => s.len)))}, median presses ${median(r.sessions.map((s) => s.presses))}`);

  h('Presses by control (top 30)');
  out.push(table(['control', 'kind', 'panel', 'presses', 'sessions'],
    [...r.controls.values()].sort((a, b) => b.count - a.count).slice(0, 30).map((c) => [c.c, c.k, c.p, c.count, c.sessions.size])));

  h('Presses by panel');
  out.push(table(['panel', 'presses', 'sessions'], [...r.panels].sort((a, b) => b[1].count - a[1].count).map(([p, v]) => [p, v.count, v.sessions.size])));

  h('Panels by time on screen');
  out.push(table(['panel', 'on screen', 'sessions', 'per session'],
    [...r.seen].filter(([, v]) => v.ms > 0).sort((a, b) => b[1].ms - a[1].ms).map(([p, v]) => [p, dur(v.ms), v.sessions, dur(v.sessions ? v.ms / v.sessions : 0)])));
  const never = [...r.known].filter((p) => (r.seen.get(p)?.ms ?? 0) < 1000).sort();
  out.push('', `On the page but never on screen (under 1 s in all): ${never.length ? never.join(', ') : 'none'}`);
  const unpressed = [...r.known].filter((p) => !r.panels.has(p)).sort();
  out.push(`On the page but never pressed in: ${unpressed.length ? unpressed.join(', ') : 'none'}`);

  h('Scrolling: deepest point reached per session');
  out.push(table(['column', 'sessions that scrolled', 'median deepest', 'deepest', 'deepest px'],
    ['page', 'left dock', 'right dock'].map((w) => {
      const xs = r.scroll.get(w) ?? [];
      return [w, xs.length, pct(median(xs)), pct(xs.length ? Math.max(...xs) : 0), r.scrollPx.get(w) ?? 0];
    })));

  h('Presets, and what was done to them after');
  out.push(table(['preset', 'loads', 'edits after', 'removed', 'added', 'amount changed', 'most removed'],
    [...r.presets].sort((a, b) => b[1].loads - a[1].loads).map(([n, p]) => [n, p.loads, p.edits, p.rm, p.add, p.amt, top(p.removed, 6).map(([k, v]) => `${k}${v > 1 ? ` x${v}` : ''}`).join(' ')])));
  h('Shapes, paints, reliefs, measures (the opening one counts once per session)');
  const kv = (m) => top(m, 12).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
  out.push(`shapes:   ${kv(r.shapes)}`, `paints:   ${kv(r.paints)}`, `reliefs:  ${kv(r.reliefs)}`, `measures: ${kv(r.measures)}`);
  out.push('', 'Other changes (top 20):', ...top(r.other, 20).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`));

  h('Guides (Experiments before 2026-11-28)');
  out.push(`sessions that moved through one: ${r.learn.sessions}; presses in the bar or the list: ${r.learn.presses}`);
  if (r.learn.best.size) out.push(`furthest step reached: ${[...r.learn.best].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} (${v})`).join(', ')}`);
  if (r.learn.steps.size) out.push(`guides seen: ${kv(r.learn.steps)}`);

  h('The 3D figure');
  out.push(table(['gesture', 'count', 'total', 'median'], [...r.gestures].sort((a, b) => b[1].length - a[1].length).map(([k, xs]) => [k, xs.length, dur(xs.reduce((a, b) => a + b, 0)), dur(median(xs))])));

  if (r.typed.size) { h('Numbers typed'); out.push(...top(r.typed, 15).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`)); }
  h('Errors');
  out.push(r.errors.size ? top(r.errors, 15).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`).join('\n') : 'none');

  if (r.pick) {
    h(`The sequence of one session: ${r.pick.id.slice(0, 8)} (${r.pick.owner ? 'owner' : 'visitor'}, ${r.pick.evs.length} events)`);
    const lines = r.pick.evs.map(say).filter(Boolean);
    out.push(...lines.slice(0, maxSeq));
    if (lines.length > maxSeq) out.push(`  ... ${lines.length - maxSeq} more (use --session ${r.pick.id.slice(0, 8)} --all)`);
  }
  return out.join('\n').replace(/^\n/, '');
}

/* ---------------- the command line ---------------- */

function args() {
  const a = {};
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i++) {
    if (!v[i].startsWith('--')) continue;
    const next = v[i + 1];
    if (next === undefined || next.startsWith('--')) a[v[i].slice(2)] = true;
    else { a[v[i].slice(2)] = next; i++; }
  }
  return a;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = args();
  const dir = a.dir ? resolve(String(a.dir)) : DEFAULT_DIR;
  if (a.day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(a.day))) { console.error('--day takes a date like 2026-11-28'); process.exit(2); }
  if (a.who !== undefined && a.who !== 'owner' && a.who !== 'visitor') { console.error('--who takes owner or visitor'); process.exit(2); }
  if (!existsSync(dir)) { console.error(`no folder ${dir}`); process.exit(1); }
  const files = readdirSync(dir).filter((f) => /^sim-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && (!a.day || f === `sim-${a.day}.jsonl`)).sort();
  const events = [];
  for (const f of files) events.push(...parseLines(readFileSync(join(dir, f), 'utf8')));
  console.log(`${files.length} file(s) in ${dir}${a.day ? ` for ${a.day}` : ''}; ${events.length} events${a.who ? `; ${a.who} only` : ''}`);
  const r = summarize(events, { who: a.who ?? null, session: typeof a.session === 'string' ? safe(a.session, 20) : null });
  console.log(render(r, { maxSeq: a.all ? 100000 : 80 }));
}
