#!/usr/bin/env node
/* The telemetry collector (SPEC.md section 29). Plain Node, no packages.

   node scripts/telemetry-server.mjs [--port 8794] [--dir <folder>]
   node scripts/telemetry-server.mjs --self-test

   Listens on 127.0.0.1 only. Takes POSTs of JSON (an array of at most 200 plain objects, at most 64 KB)
   and appends one line per batch to <dir>/sim-YYYY-MM-DD.jsonl (default dir: ../telemetry, next to
   share/), as {"at": <the server's time>, "ev": [...]}. Answers 204 to everything.

   Once Funnel points at it, anyone on the internet can post to it, so:
   - no part of the request (path, headers, body) is ever used for a file name: the file is named by
     the server's own date;
   - the body is read with a hard cap and the connection is dropped past it;
   - only arrays of plain objects are kept; every string is cut to 200 characters with control and
     format characters removed; numbers must be finite; nesting no deeper than 3; keys named
     __proto__, constructor or prototype are dropped;
   - at most 600 batches a minute and 50 MB a day are written; past that, nothing is;
   - the caller's address and the headers are never stored; nothing from a request is echoed back or
     printed. */

import { createServer, request, Agent } from 'node:http';
import { appendFile, mkdirSync, statSync, mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DIR = resolve(ROOT, '..', 'telemetry');
export const DEFAULT_PORT = 8794;

export const LIMITS = {
  body: 64 * 1024,
  events: 200,
  str: 200,
  key: 60,
  keys: 64,
  arr: 200,
  depth: 3,
  perMinute: 600,
  perDay: 50 * 1024 * 1024,
};

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const TOO_DEEP = Symbol('too deep');

/** A string as data: control and format characters removed, cut to `max` characters. */
export function cleanString(s, max = LIMITS.str) {
  const t = String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '');
  const chars = Array.from(t);
  return chars.length > max ? chars.slice(0, max).join('') : t;
}

/** One value, cleaned; TOO_DEEP when a container sits deeper than LIMITS.depth. `level` is the level
 *  of this value (an event is level 1). */
function clean(v, level) {
  if (typeof v === 'string') return cleanString(v);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) {
    if (level > LIMITS.depth) return TOO_DEEP;
    const out = [];
    for (const x of v.slice(0, LIMITS.arr)) {
      const c = clean(x, level + 1);
      if (c === TOO_DEEP) return TOO_DEEP;
      out.push(c);
    }
    return out;
  }
  if (typeof v === 'object') {
    if (level > LIMITS.depth) return TOO_DEEP;
    const out = {};
    let n = 0;
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k)) continue;
      if (++n > LIMITS.keys) break;
      const c = clean(v[k], level + 1);
      if (c === TOO_DEEP) return TOO_DEEP;
      const key = cleanString(k, LIMITS.key);
      if (key && !BAD_KEYS.has(key)) Object.defineProperty(out, key, { value: c, enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  return null;
}

/** Check one posted body. Returns { events } to keep, or { refused: reason }. */
export function accept(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { refused: 'not JSON' }; }
  if (!Array.isArray(data) || data.length === 0) return { refused: 'wrong shape' };
  if (data.length > LIMITS.events) return { refused: 'too many events' };
  const events = [];
  for (const e of data) {
    if (e === null || typeof e !== 'object' || Array.isArray(e)) return { refused: 'wrong shape' };
    const c = clean(e, 1);
    if (c === TOO_DEEP) return { refused: 'too deep' };
    events.push(c);
  }
  return { events };
}

const pad = (n) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The collector: an http server (not yet listening) and its counts. */
export function createCollector({ dir = DEFAULT_DIR } = {}) {
  mkdirSync(dir, { recursive: true });
  const stats = { kept: 0, events: 0, refused: {} };
  const refuse = (why) => { stats.refused[why] = (stats.refused[why] ?? 0) + 1; };
  const recent = []; // times of the batches written in the last minute
  const day = { name: '', bytes: 0 };
  let writing = Promise.resolve();

  function store(events) {
    const now = Date.now();
    while (recent.length && recent[0] <= now - 60000) recent.shift();
    if (recent.length >= LIMITS.perMinute) { refuse('over 600 a minute'); return; }
    const name = today();
    const file = join(dir, `sim-${name}.jsonl`);
    if (day.name !== name) {
      day.name = name;
      try { day.bytes = existsSync(file) ? statSync(file).size : 0; } catch { day.bytes = 0; }
    }
    const line = JSON.stringify({ at: new Date(now).toISOString(), ev: events }) + '\n';
    const size = Buffer.byteLength(line);
    if (day.bytes + size > LIMITS.perDay) { refuse('over 50 MB today'); return; }
    recent.push(now);
    day.bytes += size;
    stats.kept += 1;
    stats.events += events.length;
    writing = writing.then(() => new Promise((ok) => appendFile(file, line, { mode: 0o600 }, () => ok())));
  }

  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000, maxHeaderSize: 8192 }, (req, res) => {
    req.on('error', () => {});
    res.on('error', () => {});
    const answer = () => { if (!res.headersSent && !res.destroyed) { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); } };
    if (req.method !== 'POST') { req.resume(); answer(); return; }
    const declared = Number(req.headers['content-length']);
    if (declared > LIMITS.body) { refuse('too big'); req.socket.destroy(); return; }
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > LIMITS.body) { over = true; refuse('too big'); req.socket.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      const r = accept(Buffer.concat(chunks).toString('utf8'));
      if (r.refused) refuse(r.refused);
      else store(r.events);
      answer();
    });
  });
  server.maxConnections = 64;
  server.keepAliveTimeout = 5000;
  server.on('clientError', (_e, socket) => { socket.destroy(); });
  return { server, stats, flushed: () => writing };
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

/** Post a body to the collector; resolves with the status, or 'dropped' when the connection was cut. */
function post(port, body, agent, chunked = false) {
  return new Promise((done) => {
    const headers = { 'content-type': 'text/plain' };
    if (!chunked) headers['content-length'] = Buffer.byteLength(body);
    const req = request({ host: '127.0.0.1', port, path: '/sim-log', method: 'POST', headers, agent }, (res) => {
      res.resume();
      res.on('end', () => done(res.statusCode));
    });
    req.on('error', () => done('dropped'));
    if (chunked) {
      // send it in pieces with no declared length, so only the running count can stop it
      const piece = body.slice(0, 16 * 1024);
      let sent = 0;
      const more = () => {
        if (sent >= body.length || req.destroyed) { req.end(); return; }
        sent += piece.length;
        req.write(piece, () => setTimeout(more, 5));
      };
      more();
    } else req.end(body);
  });
}

async function selfTest(dirArg) {
  const dir = dirArg ? resolve(String(dirArg)) : mkdtempSync(join(tmpdir(), 'sim-log-selftest-'));
  const { server, stats, flushed } = createCollector({ dir });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  const agent = new Agent({ keepAlive: true, maxSockets: 4 });
  const rows = [];
  const run = async (what, body, expect, chunked) => {
    const before = { kept: stats.kept, refused: { ...stats.refused } };
    const status = await post(port, body, agent, chunked);
    const why = Object.keys(stats.refused).find((k) => stats.refused[k] !== (before.refused[k] ?? 0));
    const result = stats.kept > before.kept ? 'kept' : why ? `refused (${why})` : 'nothing';
    rows.push([what, String(status), result, result.startsWith(expect) ? 'ok' : 'WRONG']);
  };

  const long = 'x'.repeat(500);
  await run('good batch (2 events)', JSON.stringify([{ e: 'start', t: 1, s: 'abc', w: 1440 }, { e: 'press', t: 9, c: `bell\u0007 rtl${String.fromCharCode(0x202e)} ${long}`, list: [[1, 0, 1, 0]] }]), 'kept');
  await run('__proto__ key', '[{"e":"press","__proto__":{"admin":true},"constructor":1,"c":"x"}]', 'kept');
  await run('not a number (1e999)', '[{"e":"press","x":1e999}]', 'kept');
  await run('too big, 70 KB with length', JSON.stringify([{ e: 'x', c: 'y'.repeat(70 * 1024) }]), 'refused');
  await run('too big, 200 KB chunked', JSON.stringify([{ e: 'x', c: 'y'.repeat(200 * 1024) }]), 'refused', true);
  await run('not JSON', 'hello {', 'refused');
  await run('an object, not an array', '{"e":"press"}', 'refused');
  await run('an array of numbers', '[1,2,3]', 'refused');
  await run('an empty array', '[]', 'refused');
  await run('arrays inside the array', '[[{"e":"x"}]]', 'refused');
  await run('201 events', JSON.stringify(Array.from({ length: 201 }, (_, i) => ({ e: 'p', t: i }))), 'refused');
  await run('nesting 4 deep', '[{"e":"x","a":{"b":{"c":{"d":1}}}}]', 'refused');
  await run('nesting 3 deep (allowed)', '[{"e":"x","a":{"b":[1,2]}}]', 'kept');
  const getRes = await new Promise((ok) => request({ host: '127.0.0.1', port, path: '/../../etc/passwd', method: 'GET', agent }, (r) => { r.resume(); r.on('end', () => ok(r.statusCode)); }).on('error', () => ok('dropped')).end());
  rows.push(['GET /../../etc/passwd', String(getRes), 'nothing', 'ok']);

  // 700 batches in a minute: at most 600 may be written (counting the ones above)
  const keptBefore = stats.kept;
  const refusedBefore = stats.refused['over 600 a minute'] ?? 0;
  const one = JSON.stringify([{ e: 'press', t: 1, c: 'flood' }]);
  for (let i = 0; i < 700; i++) await post(port, one, agent);
  const floodKept = stats.kept - keptBefore;
  const floodRefused = (stats.refused['over 600 a minute'] ?? 0) - refusedBefore;
  rows.push(['700 batches in a minute', '204', `kept ${floodKept}, refused ${floodRefused} (over 600 a minute)`, stats.kept === 600 && floodRefused === 700 - floodKept ? 'ok' : 'WRONG']);

  await flushed();
  agent.destroy();
  await new Promise((ok) => server.close(ok));

  const file = join(dir, `sim-${today()}.jsonl`);
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const first = lines.length ? JSON.parse(lines[0]) : null;
  const w = [30, 8, 46];
  console.log(['case'.padEnd(w[0]), 'answer'.padEnd(w[1]), 'result'.padEnd(w[2]), 'check'].join('  '));
  for (const r of rows) console.log([r[0].padEnd(w[0]), r[1].padEnd(w[1]), r[2].padEnd(w[2]), r[3]].join('  '));
  console.log('');
  console.log(`lines in the file: ${lines.length} (batches kept: ${stats.kept}, events kept: ${stats.events})`);
  console.log(`refused: ${Object.entries(stats.refused).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (first) {
    const c = first.ev[1].c;
    console.log(`first line keys: ${Object.keys(first).join(', ')}; long string stored as ${Array.from(c).length} characters; control characters left: ${/[\p{Cc}\p{Cf}]/u.test(c) ? 'yes' : 'none'}`);
  }
  const proto = lines[1] ? JSON.parse(lines[1]).ev[0] : null;
  if (proto) console.log(`__proto__ batch stored keys: ${Object.keys(proto).join(', ')}; Object.prototype touched: ${({}).admin === undefined ? 'no' : 'YES'}`);
  const bad = rows.some((r) => r[3] !== 'ok') || lines.length !== stats.kept;
  if (!dirArg) rmSync(dir, { recursive: true, force: true });
  console.log(bad ? 'SELF-TEST FAILED' : 'self-test passed');
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = args();
  if (a['self-test']) {
    await selfTest(a.dir);
  } else {
    const port = a.port === undefined ? DEFAULT_PORT : Number(a.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error('--port takes a number from 0 to 65535'); process.exit(2); }
    const dir = a.dir ? resolve(String(a.dir)) : DEFAULT_DIR;
    const { server } = createCollector({ dir });
    server.on('error', (e) => { console.error(`cannot listen on 127.0.0.1:${port}: ${e.code ?? 'error'}`); process.exit(1); });
    server.listen(port, '127.0.0.1', () => {
      console.log(`telemetry collector on http://127.0.0.1:${server.address().port}/ writing ${join(dir, 'sim-YYYY-MM-DD.jsonl')}`);
    });
    const stop = () => server.close(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }
}
