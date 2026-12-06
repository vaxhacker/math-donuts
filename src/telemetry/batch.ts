/* Telemetry (SPEC.md section 29): events wait in a queue and go out in batches, every 5 seconds or at
   40 events, and on leaving the page as a beacon. A failed post stops posting for a minute; after a
   few failures in a row the page gives up for good. Pure: the sending and the clock are passed in. */

export type Ev = Record<string, unknown>;

export interface BatchDeps {
  /** Post one batch; resolve true if it arrived. `beacon` is set when the page is being left. */
  send(body: string, beacon: boolean): Promise<boolean> | boolean;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface BatchOptions {
  /** Send at once when this many events are waiting. */
  max: number;
  /** Otherwise send this long after the first waiting event. */
  every: number;
  /** At most this many events wait; older ones are dropped. */
  cap: number;
  /** After a failed post, nothing is sent for this long. */
  retry: number;
  /** After this many failures in a row, nothing more is ever sent or kept. */
  giveUp: number;
  /** One post carries at most this many characters (the collector takes 64 KB). */
  bytes: number;
}

export const DEFAULTS: BatchOptions = { max: 40, every: 5000, cap: 400, retry: 60000, giveUp: 3, bytes: 60000 };

export class Batcher {
  queue: Ev[] = [];
  dead = false;
  fails = 0;
  private downUntil = 0;
  private timer: unknown = null;
  private busy = false;
  private readonly o: BatchOptions;

  constructor(private readonly d: BatchDeps, o: Partial<BatchOptions> = {}) {
    this.o = { ...DEFAULTS, ...o };
  }

  push(ev: Ev): void {
    if (this.dead) return;
    this.queue.push(ev);
    if (this.queue.length > this.o.cap) this.queue.splice(0, this.queue.length - this.o.cap);
    if (this.queue.length >= this.o.max && !this.busy && this.d.now() >= this.downUntil) this.flush();
    else this.arm(this.o.every);
  }

  private arm(ms: number): void {
    if (this.timer !== null || this.dead) return;
    this.timer = this.d.setTimer(() => { this.timer = null; this.flush(); }, Math.max(0, ms));
  }

  /** The next batch: as many waiting events as fit in one post (at most 200). */
  take(): Ev[] {
    let n = Math.min(this.queue.length, 200);
    while (n > 1 && JSON.stringify(this.queue.slice(0, n)).length > this.o.bytes) n = Math.ceil(n / 2);
    const out = this.queue.splice(0, n);
    // a single event too large for any post is dropped
    if (out.length === 1 && JSON.stringify(out).length > this.o.bytes) return [];
    return out;
  }

  /** Send what is waiting now. With `beacon`, everything goes (the page is closing) and nothing waits
   *  for an answer. */
  flush(beacon = false): void {
    if (this.timer !== null) { this.d.clearTimer(this.timer); this.timer = null; }
    if (this.dead || !this.queue.length) return;
    const now = this.d.now();
    if (now < this.downUntil) { if (!beacon) this.arm(this.downUntil - now); return; }
    if (beacon) {
      while (this.queue.length) {
        const batch = this.take();
        if (!batch.length) continue;
        if (this.d.send(JSON.stringify(batch), true) === false) { this.failed(batch); return; }
      }
      return;
    }
    if (this.busy) { this.arm(this.o.every); return; }
    const batch = this.take();
    if (!batch.length) { if (this.queue.length) this.arm(0); return; }
    this.busy = true;
    Promise.resolve(this.d.send(JSON.stringify(batch), false)).then(
      (ok) => this.done(ok, batch),
      () => this.done(false, batch),
    );
  }

  private done(ok: boolean, batch: Ev[]): void {
    this.busy = false;
    if (!ok) { this.failed(batch); return; }
    this.fails = 0;
    if (this.queue.length >= this.o.max) this.flush();
    else if (this.queue.length) this.arm(this.o.every);
  }

  private failed(batch: Ev[]): void {
    this.fails += 1;
    if (this.fails >= this.o.giveUp) { this.dead = true; this.queue = []; return; }
    // keep the batch to try again, in front of what came since
    this.queue = batch.concat(this.queue).slice(-this.o.cap);
    this.downUntil = this.d.now() + this.o.retry;
    this.arm(this.o.retry);
  }
}
