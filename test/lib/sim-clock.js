// A virtual clock for tests of the World's node (NOTES.md "Simulated time for the World node's
// tests"). The node takes `now`, `timers` and `random` from its caller (sim/world-node.js WorldNode);
// here they are virtual: no test waits wall-clock time for a silence, a hold or a budget, it moves
// the clock.
//
//   const clock = new SimClock({ seed })         // virtual ms since 1970, starting at SIM_EPOCH
//   clock.now()                                  // the node's `now`
//   clock.timers                                 // the node's `timers` {setTimeout, clearTimeout, setInterval, clearInterval}
//   await clock.advance(ms)                      // fires every timer due within ms, in time order
//   await clock.run(cond | promise, { maxMs, what })  // fires timers until cond() is truthy (-> its value)
//                                                // or the promise settles (-> its value, or it throws);
//                                                // throws when maxMs of VIRTUAL time pass first
//   clock.sleep(ms)                              // a virtual wait (it ends only while run/advance drive the clock)
//   clock.track(promise)                         // other real asynchronous work settle() must wait for (files)
//   clock.note(text) / clock.trace / clock.digest()   // what happened, in order (the determinism checks)
//   clock.stats                                  // {fired, settles, turns, cryptoOps, fastOps}
//   clock.close()                                // gives back everything it replaced (below)
//
// While a clock is open it replaces, for the whole process: globalThis.setTimeout, setInterval,
// clearTimeout and clearInterval (so the relay link's own timers, client/relay-link.js relayProvider's
// back-off, spread and tick, RelayLink's pacing and sweep, run on virtual time: that code takes no
// timers option); crypto.getRandomValues (seeded from the clock's seed: the AES-GCM nonces, the
// subscription ids); and the methods of crypto.subtle (see "Deterministic"). setImmediate, queueMicrotask
// and promises stay real: they are how settle() lets real work finish. Only one clock may be open in a
// process at a time: the tests of a file using it run one after the other (node:test's default).
//
// The driver. Time moves only in run() and advance(): the earliest timer (by its due time, then by
// the order the timers were made: a total order) fires, then the clock SETTLES before the next one.
// Settled means all three of:
//   1. no WebCrypto call made through the wrapper is pending;
//   2. no promise passed to track() is pending;
//   3. one macrotask turn (a setImmediate, so every microtask queued before it has run) passed during
//      which no WebCrypto call and no track() started.
// Every continuation of the node's asynchronous work (its chain queue, signatures and hashes, the
// memory stores, the relays' checks, the simulated network) is a microtask, a WebCrypto promise, a
// tracked promise or a virtual timer; so once settled, nothing is left but virtual timers, and
// nothing runs until the clock fires the next one. Work that settle() cannot see (a file written
// without track()) would make a run depend on the machine's speed: wrap it (test/lib/sim-world.js
// trackedStore does it for a store on disk).
//
// Deterministic: the same test gives the same order of events on every run. Timers fire in a total
// order; between two firings everything runs to quiescence; random bytes and choices come from seeds
// (rng(), getRandomValues, the keys in test/lib/sim-world.js); and WebCrypto (the only work that
// finishes on other threads) is serialized: each wrapped call's promise settles only after the
// previous call's did, each in a macrotask of its own, whatever the thread pool finishes first.
// The trace (note(), digest()) records the deliveries and role changes; the tests compare digests.
//
// Speed (fastCrypto, on by default): the operations the node and the link make by the thousand
// (SHA-256 digests, Ed25519 signatures and their checks, importing Ed25519 keys, the room keys'
// HKDF, AES-GCM) are computed at once with node:crypto, which gives the same bytes as WebCrypto (the
// same algorithms; the test 'the fast WebCrypto path gives WebCrypto's bytes' checks it); their
// promises still settle in a later macrotask, in order, as above. Anything else (a key WebCrypto made
// and will not export, another algorithm, any call the fast path does not recognize exactly) goes
// to WebCrypto itself.
import nodeCrypto from 'node:crypto';
import { sha256Sync } from '../../sim/relay-work.js';

/** The virtual clock's start: 2026-07-01T00:00:00Z, after every test World's t0 (SITE.genesis.t0 is 2026-01-01). */
export const SIM_EPOCH = Date.UTC(2026, 6, 1);

const SUBTLE_METHODS = ['encrypt', 'decrypt', 'sign', 'verify', 'digest', 'generateKey', 'deriveKey', 'deriveBits', 'importKey', 'exportKey', 'wrapKey', 'unwrapKey'];

/** The WebCrypto wrapper: one per process, shared by the open clock. */
const CRYPTO = { installed: 0, pending: new Set(), started: 0, fast: 0, originals: null, tail: Promise.resolve() };

// ---------- the fast path (node:crypto, synchronous) ----------

const NO = Symbol('not handled');
const algName = (a) => (typeof a === 'string' ? a : a && typeof a === 'object' ? a.name : null);
const bytesOf = (x) => {
  if (x instanceof ArrayBuffer) return Buffer.from(x);
  if (ArrayBuffer.isView(x)) return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  return null;
};
const toAB = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
// the node:crypto key behind a CryptoKey: those the fast path made (importKey, deriveKey) and extractable
// ones; any other (a non-extractable key WebCrypto made) is left to WebCrypto
const KEYS = new WeakMap();
const keyObject = (k) => {
  let o = KEYS.get(k);
  if (!o && k.extractable === true) { o = nodeCrypto.KeyObject.from(k); KEYS.set(k, o); }
  return o || null;
};
const made = (ko, alg, extractable, usages) => {
  if (typeof ko.toCryptoKey !== 'function') return NO;
  const ck = ko.toCryptoKey(alg, !!extractable, usages);
  KEYS.set(ck, ko);
  return ck;
};
const isKey = (k, name, type, usage) => k && typeof k === 'object' && k.algorithm?.name === name && k.type === type && Array.isArray(k.usages) && k.usages.includes(usage);
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

/** The result of a call the fast path handles exactly, else NO (WebCrypto does it). Throws as WebCrypto would reject. */
function fast(name, args) {
  switch (name) {
    case 'digest': {
      const [alg, data] = args;
      const b = bytesOf(data);
      if (algName(alg) !== 'SHA-256' || !b) return NO;
      return toAB(nodeCrypto.createHash('sha256').update(b).digest());
    }
    case 'sign': {
      const [alg, key, data] = args;
      const b = bytesOf(data);
      if (algName(alg) !== 'Ed25519' || !isKey(key, 'Ed25519', 'private', 'sign') || !b) return NO;
      const ko = keyObject(key);
      return ko ? toAB(nodeCrypto.sign(null, b, ko)) : NO;
    }
    case 'verify': {
      const [alg, key, sig, data] = args;
      const b = bytesOf(data), s = bytesOf(sig);
      if (algName(alg) !== 'Ed25519' || !isKey(key, 'Ed25519', 'public', 'verify') || !b || !s) return NO;
      const ko = keyObject(key);
      if (!ko) return NO;
      if (s.length !== 64) return false;
      return nodeCrypto.verify(null, b, ko, s);
    }
    case 'importKey': {
      const [format, data, alg, extractable, usages] = args;
      const b = bytesOf(data);
      const one = (u) => Array.isArray(usages) && usages.length === 1 && usages[0] === u;
      if (!b) return NO;
      if (format === 'raw' && algName(alg) === 'Ed25519' && b.length === 32 && one('verify')) {
        return made(nodeCrypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, b]), format: 'der', type: 'spki' }), { name: 'Ed25519' }, extractable, ['verify']);
      }
      if (format === 'pkcs8' && algName(alg) === 'Ed25519' && one('sign')) {
        return made(nodeCrypto.createPrivateKey({ key: b, format: 'der', type: 'pkcs8' }), { name: 'Ed25519' }, extractable, ['sign']);
      }
      if (format === 'raw' && algName(alg) === 'HKDF' && !extractable && one('deriveKey')) {
        return made(nodeCrypto.createSecretKey(Buffer.from(b)), { name: 'HKDF' }, false, ['deriveKey']);
      }
      return NO;
    }
    case 'deriveKey': {
      const [alg, base, derived, extractable, usages] = args;
      if (algName(alg) !== 'HKDF' || algName(alg.hash) !== 'SHA-256' || !isKey(base, 'HKDF', 'secret', 'deriveKey')) return NO;
      if (algName(derived) !== 'AES-GCM' || ![128, 192, 256].includes(derived.length) || !Array.isArray(usages)) return NO;
      const ko = keyObject(base), salt = bytesOf(alg.salt), info = bytesOf(alg.info);
      if (!ko || !salt || !info) return NO;
      const raw = Buffer.from(nodeCrypto.hkdfSync('sha256', ko, salt, info, derived.length / 8));
      return made(nodeCrypto.createSecretKey(raw), { name: 'AES-GCM', length: derived.length }, extractable, [...usages]);
    }
    case 'encrypt': case 'decrypt': {
      const [alg, key, data] = args;
      const b = bytesOf(data);
      if (algName(alg) !== 'AES-GCM' || !isKey(key, 'AES-GCM', 'secret', name) || !b || !keyObject(key)) return NO;
      if (alg.tagLength !== undefined && alg.tagLength !== 128) return NO;
      const iv = bytesOf(alg.iv), aad = alg.additionalData === undefined ? null : bytesOf(alg.additionalData);
      if (!iv || iv.length !== 12 || (alg.additionalData !== undefined && !aad)) return NO;
      const bits = key.algorithm.length;
      if (![128, 192, 256].includes(bits)) return NO;
      const cipher = `aes-${bits}-gcm`;
      if (name === 'encrypt') {
        const c = nodeCrypto.createCipheriv(cipher, keyObject(key), iv);
        if (aad) c.setAAD(aad);
        return toAB(Buffer.concat([c.update(b), c.final(), c.getAuthTag()]));
      }
      if (b.length < 16) throw new DOMException('The operation failed for an operation-specific reason', 'OperationError');
      const d = nodeCrypto.createDecipheriv(cipher, keyObject(key), iv);
      if (aad) d.setAAD(aad);
      d.setAuthTag(b.subarray(b.length - 16));
      try { return toAB(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()])); } catch {
        throw new DOMException('The operation failed for an operation-specific reason', 'OperationError');
      }
    }
    default: return NO;
  }
}

function installCrypto({ fastCrypto = true } = {}) {
  if (CRYPTO.installed) throw new Error('SimClock: another clock is open in this process (close it first)');
  CRYPTO.installed = 1;
  const subtle = globalThis.crypto.subtle;
  CRYPTO.originals = new Map();
  for (const name of SUBTLE_METHODS) {
    const orig = subtle[name];
    if (typeof orig !== 'function') continue;
    CRYPTO.originals.set(name, Object.prototype.hasOwnProperty.call(subtle, name) ? orig : null);
    subtle[name] = function wrapped(...args) {
      CRYPTO.started++;
      // the operation starts now (side by side with the others on the thread pool, or at once on the
      // fast path) but its promise settles only after the previous call's did, and always in a
      // macrotask of its own: calls settle in the order they were made, each one's microtasks run to
      // the end before the next one settles, and what the thread pool finished first changes nothing
      let op;
      try {
        const r = fastCrypto ? fast(name, args) : NO;
        op = r === NO ? Promise.resolve(orig.apply(subtle, args)) : Promise.resolve(r);
        if (r !== NO) CRYPTO.fast++;
      } catch (err) { op = Promise.reject(err); }
      const prev = CRYPTO.tail;
      const p = new Promise((resolve, reject) => {
        Promise.allSettled([op, prev]).then(() => { setImmediate(() => { op.then(resolve, reject); }); });
      });
      CRYPTO.tail = p.then(() => {}, () => {});
      CRYPTO.pending.add(p);
      const done = () => { CRYPTO.pending.delete(p); };
      p.then(done, done);
      return p;
    };
  }
}
function uninstallCrypto() {
  if (!CRYPTO.installed) return;
  CRYPTO.installed = 0;
  const subtle = globalThis.crypto.subtle;
  for (const [name, own] of CRYPTO.originals) {
    if (own) subtle[name] = own; else delete subtle[name];
  }
  CRYPTO.originals = null;
}

const turn = () => new Promise((r) => { setImmediate(r); });

/** A seeded generator: () → [0, 1). Same seed (any string), same sequence (sfc32 seeded from SHA-256). */
export function rng(seed) {
  const h = sha256Sync(String(seed));
  let a = (h[0] << 24 | h[1] << 16 | h[2] << 8 | h[3]) >>> 0, b = (h[4] << 24 | h[5] << 16 | h[6] << 8 | h[7]) >>> 0;
  let c = (h[8] << 24 | h[9] << 16 | h[10] << 8 | h[11]) >>> 0, d = (h[12] << 24 | h[13] << 16 | h[14] << 8 | h[15]) >>> 0;
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

/** A timer handle (what Node's timers give, as far as the node and the link use it). */
class Handle {
  constructor(clock, fn, at, every) { this.clock = clock; this.fn = fn; this.at = at; this.every = every; this.seq = clock._seq++; this.cancelled = false; }
  unref() { return this; }
  ref() { return this; }
  hasRef() { return false; }
  refresh() { return this; }
}

const TIMER_NAMES = ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'];

/** The process-wide replacements of an open clock: the global timers and crypto.getRandomValues. */
function installGlobals(clock, seed) {
  const saved = { timers: {}, getRandomValues: null };
  for (const name of TIMER_NAMES) saved.timers[name] = globalThis[name];
  const real = saved.timers;
  globalThis.setTimeout = (fn, ms, ...args) => clock.timers.setTimeout(args.length ? () => fn(...args) : fn, ms);
  globalThis.setInterval = (fn, ms, ...args) => clock.timers.setInterval(args.length ? () => fn(...args) : fn, ms);
  // a handle of a real timer (made before the clock opened) is cleared for real
  globalThis.clearTimeout = (h) => (h instanceof Handle ? clock._cancel(h) : real.clearTimeout(h));
  globalThis.clearInterval = (h) => (h instanceof Handle ? clock._cancel(h) : real.clearInterval(h));
  const c = globalThis.crypto;
  const own = Object.prototype.hasOwnProperty.call(c, 'getRandomValues');
  saved.getRandomValues = { own, fn: c.getRandomValues };
  const bytes = rng(`${seed}:getRandomValues`);
  c.getRandomValues = function getRandomValues(a) {
    if (!ArrayBuffer.isView(a) || a instanceof Float32Array || a instanceof Float64Array || a instanceof DataView) throw new TypeError('getRandomValues: an integer typed array');
    const u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < u8.length; i++) u8[i] = Math.floor(bytes() * 256);
    return a;
  };
  return () => {
    for (const name of TIMER_NAMES) globalThis[name] = real[name];
    if (saved.getRandomValues.own) c.getRandomValues = saved.getRandomValues.fn; else delete c.getRandomValues;
  };
}

export class SimClock {
  /**
   * seed: any string (the random bytes of getRandomValues). epoch: the virtual start (ms since 1970).
   * maxTurns: macrotask turns one settle() may take before it reports a livelock. fastCrypto: false
   * sends every WebCrypto call to WebCrypto (slower, same results).
   */
  constructor({ seed = 'sim', epoch = SIM_EPOCH, maxTurns = 200000, fastCrypto = true } = {}) {
    installCrypto({ fastCrypto });
    this.open = true;
    this.t = epoch;
    this.epoch = epoch;
    this.maxTurns = maxTurns;
    this._seq = 0;
    this.heap = [];
    this.external = new Set();
    this.externalStarted = 0;
    this.trace = [];
    this.stats = { fired: 0, settles: 0, turns: 0, cryptoOps: 0, fastOps: 0 };
    this._cryptoAt0 = CRYPTO.started;
    this._fastAt0 = CRYPTO.fast;
    this.now = () => this.t;
    this.timers = {
      setTimeout: (fn, ms = 0) => this._add(fn, ms, false),
      setInterval: (fn, ms = 0) => this._add(fn, ms, true),
      clearTimeout: (h) => this._cancel(h),
      clearInterval: (h) => this._cancel(h),
    };
    this._uninstall = installGlobals(this, seed);
  }

  /** Virtual milliseconds since the clock was made. */
  get elapsed() { return this.t - this.epoch; }

  // Node's rule for a delay: truncated to whole milliseconds, and 1 when below 1 or above 2^31 - 1
  // (so the clock, like Date.now(), only ever reads whole milliseconds: the node saves times it
  // reads and checks them with Number.isSafeInteger)
  _add(fn, ms, every) {
    if (typeof fn !== 'function') throw new Error('SimClock: a timer needs a function');
    const n = Math.trunc(Number(ms));
    const d = n >= 1 && n <= 2147483647 ? n : 1;
    const h = new Handle(this, fn, this.t + d, every ? d : null);
    this._push(h);
    return h;
  }
  _cancel(h) { if (h instanceof Handle && h.clock === this) h.cancelled = true; }

  // a binary heap on (at, seq): a total order
  _less(x, y) { return x.at < y.at || (x.at === y.at && x.seq < y.seq); }
  _push(h) {
    const a = this.heap;
    a.push(h);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this._less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  _pop() {
    const a = this.heap;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && this._less(a[l], a[m])) m = l;
        if (r < a.length && this._less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
  /** The next live timer, or null (cancelled ones are dropped on the way). */
  _peek() {
    while (this.heap.length && this.heap[0].cancelled) this._pop();
    return this.heap.length ? this.heap[0] : null;
  }
  /** Pending timers (for diagnostics). */
  get pendingTimers() { return this.heap.filter((h) => !h.cancelled).length; }

  /** Real asynchronous work settle() must also wait for (a store on disk, anything outside WebCrypto). → the promise. */
  track(p) {
    this.externalStarted++;
    const q = Promise.resolve(p);
    this.external.add(q);
    const done = () => { this.external.delete(q); };
    q.then(done, done);
    return p;
  }

  /** Runs every piece of real asynchronous work to quiescence (see the top of this file). Time does not move. */
  async settle() {
    this.stats.settles++;
    for (let turns = 0; ; turns++) {
      if (turns > this.maxTurns) throw new Error(`SimClock: no quiescence after ${this.maxTurns} turns (a loop that never waits?)`);
      if (CRYPTO.pending.size || this.external.size) {
        await Promise.allSettled([...CRYPTO.pending, ...this.external]);
        continue;
      }
      const mark = CRYPTO.started + this.externalStarted;
      await turn();
      this.stats.turns++;
      if (!CRYPTO.pending.size && !this.external.size && CRYPTO.started + this.externalStarted === mark) {
        this.stats.cryptoOps = CRYPTO.started - this._cryptoAt0;
        this.stats.fastOps = CRYPTO.fast - this._fastAt0;
        return;
      }
    }
  }

  async _fire(h) {
    this._pop();
    if (h.at > this.t) this.t = h.at;
    if (h.every !== null) { h.at = this.t + h.every; h.seq = this._seq++; this._push(h); }
    this.stats.fired++;
    try { h.fn(); } catch (err) { this.note(`timer threw: ${err && err.message}`); throw err; }
  }

  /** Fires every timer due within `ms` of now (settling after each), then sets the clock to now + ms. */
  async advance(ms) {
    if (!this.open) throw new Error('SimClock: closed');
    const end = this.t + Math.max(0, Math.trunc(Number(ms)) || 0);
    await this.settle();
    for (;;) {
      const h = this._peek();
      if (!h || h.at > end) break;
      await this._fire(h);
      await this.settle();
    }
    this.t = end;
    await this.settle();
  }

  /**
   * Fires timers in order, settling after each, until `target` is done: a function (→ its first truthy
   * value; it is checked after every timer) or a promise (→ its value; its rejection is thrown). Throws
   * when `maxMs` of virtual time pass first, or when nothing is scheduled and the target is not done.
   */
  async run(target, { maxMs = 10 * 60000, what = null } = {}) {
    if (!this.open) throw new Error('SimClock: closed');
    let check;
    let state = null;
    if (typeof target === 'function') check = target;
    else {
      state = { done: false };
      Promise.resolve(target).then((value) => { state.done = true; state.value = value; }, (error) => { state.done = true; state.error = error; });
      check = () => state.done;
    }
    const start = this.t;
    const end = start + maxMs;
    const label = () => (typeof what === 'function' ? what() : what || (state ? 'a promise' : 'a condition'));
    for (;;) {
      await this.settle();
      const v = await check();
      if (v) {
        if (!state) return v;
        if (state.error) throw state.error;
        return state.value;
      }
      const h = this._peek();
      if (!h) throw new Error(`SimClock: nothing scheduled while waiting for ${label()} (virtual ${this.t - start} ms)`);
      if (h.at > end) {
        this.t = end;
        throw new Error(`SimClock: virtual timeout after ${maxMs} ms waiting for ${label()}`);
      }
      await this._fire(h);
    }
  }

  /** A virtual wait: resolves when the clock reaches now + ms (something must be driving it: run, advance). */
  sleep(ms) { return new Promise((r) => { this.timers.setTimeout(r, ms); }); }

  /** One line of the trace, stamped with the virtual time since the start. */
  note(text) { this.trace.push(`${this.t - this.epoch} ${text}`); }

  /** SHA-256 (hex) of the trace: equal digests, equal histories. */
  digest() {
    const h = sha256Sync(this.trace.join('\n'));
    return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Drops every timer and gives back the WebCrypto wrapper. */
  close() {
    if (!this.open) return;
    this.open = false;
    for (const h of this.heap) h.cancelled = true;
    this.heap = [];
    this._uninstall();
    uninstallCrypto();
  }
}
