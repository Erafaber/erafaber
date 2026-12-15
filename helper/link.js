// The tab side of the helper (docs/plan/stage2.md "The AI helper"): a WebSocket server on
// 127.0.0.1 that one open game tab links to, paired by a one-time code.
//
//   const link = new TabLink({ origins, ... });  await link.listen();  → port
//   link.pair(code)            → { ok, message }   (the `pair` MCP tool)
//   await link.callTool(name, args) → { ok, result } | { ok: false, error }   (every game tool)
//   link.close()
//
// Wire protocol v3 (JSON text frames; NOTES.md "AI helper"; the key exchange, the shared numbers
// and the sealed channel are client/link-crypto.js, which the page imports too):
//   helper → tab: {t:'hello', v:3, app:'erafaber-helper', version, nonce}   on connect
//                 {t:'prove', salt, y, mac}  the AI called pair: our CPace share and our tag
//                 {t:'codeRevoked', reason}  'expired' | 'guesses': that offer is gone (the tab
//                                            offers again; its code's lifetime is its own)
//   tab → helper: {t:'offer', salt, y}       a pairing run: fresh salt and the tab's CPace share
//                 {t:'proof', mac} | {t:'nack'}   the answer to a prove (only to a prove)
//   after pairing, both ways only sealed frames {t:'s', n, d} (AES-GCM), which carry
//     helper → tab: {t:'paired', client}  {t:'tool', id, name, args}
//     tab → helper: {t:'result', id, ok, result | error}
// Anything else closes the connection (4400). An offer is used for one prove: the tab sends a new
// one after a nack. The pairing code itself never crosses the link, and a recording of the link
// gives nothing to test guesses against (client/link-crypto.js). The tab never sends its key, its
// land's AI secret or anything else: only pairing steps and tool results.
//
// Holding the slots: at most MAX_TABS unpaired connections. One that has not offered within
// OFFER_WAIT_MS, or has waited longer than UNPAIRED_MAX_MS, is closed; when the slots are full a
// new connection replaces the oldest unpaired one (4429 to that one), so a fresh "Link my AI" gets
// in. Before pairing a frame is at most MAX_UNPAIRED_FRAME_CHARS.
//
// The pairing code is made by the tab and shown only there; the player tells it to their AI, which
// calls `pair`. An offer lives CODE_TTL_MS from the moment the helper receives it, a code works
// once, and MAX_WRONG wrong codes in a row lock pairing for LOCK_MS. The code never appears in a
// tool result or a log line.
import { WebSocketServer } from 'ws';
import { TOOLS } from '../sim/tools.js';
import { DEFAULT_LIMITS, retryWait } from '../sim/host.js';
import { inputSchema } from '../server/tool-schemas.js';
import {
  LINK_PROTOCOL, HELPER_PORT, HELPER_PORT_COUNT, CODE_ALPHABET, CODE_LENGTH, CODE_TTL_MS, CODES_PER_SEARCH,
  MAX_WRONG, PROVE_TIMEOUT_MS, MAX_UNPAIRED_FRAME_CHARS, MAX_MSGS_PER_S, CODE_RE, CLOSE_UNLINKED, CLOSE_GAME_STOPPED,
  randomB64, isNonce, isShare, isTag, startPake, macEquals, queue, normalizeCode,
} from '../client/link-crypto.js';

export { CODE_ALPHABET, CODE_LENGTH, CODE_TTL_MS, MAX_WRONG, PROVE_TIMEOUT_MS, MAX_UNPAIRED_FRAME_CHARS, CLOSE_UNLINKED, CLOSE_GAME_STOPPED, normalizeCode };
export const HELPER_VERSION = '1.1.0';
export const PROTOCOL = LINK_PROTOCOL;
/** The ports a helper tries, in order, and the tab scans (client/link-crypto.js). */
export const DEFAULT_PORT = HELPER_PORT;
export const PORT_COUNT = HELPER_PORT_COUNT;            // 47800..47809
export const DEFAULT_PORTS = Array.from({ length: PORT_COUNT }, (_, i) => DEFAULT_PORT + i);
/** The published site (the deploy delivery confirms it) — more with --origin / ERAFABER_ORIGINS. */
export const DEFAULT_ORIGINS = ['https://erafaber.pages.dev'];

export const LOCK_MS = 60_000;           // after MAX_WRONG wrong codes in a row pair refuses for this long
export const MAX_TABS = 4;               // unpaired tab connections at once (the oldest gives way)
export const OFFER_WAIT_MS = 5000;       // an unpaired connection offers within this, or is closed
/** An unpaired connection is closed after this: the tab itself stops waiting after its codes. */
export const UNPAIRED_MAX_MS = CODES_PER_SEARCH * CODE_TTL_MS + 60_000;
export const OFFER_GRACE_MS = 1500;      // pair waits this long for a tab's next offer (after a nack)
export const MAX_FRAME_BYTES = 4 * 1024 * 1024;   // a tool result (get_land with every part) fits
export const MAX_TAB_MSGS_PER_S = MAX_MSGS_PER_S;
export const CALLS_BURST = 20;           // tool calls: bucket size and refill per second, as the
export const CALLS_PER_S = 10;           // game host's own per-player limit (sim/host.js)
export const MAX_PENDING = 8;            // tool calls waiting for the tab
export const CALL_TIMEOUT_MS = 60_000;
/** The game host closes a connection on a longer tool call (sim/host.js maxToolMessageChars). */
export const HOST_MAX_CHARS = DEFAULT_LIMITS.maxToolMessageChars;

const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isLoopbackHost = (h) => /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(h || '');

/**
 * Whether a WebSocket Origin may link: one of `origins` exactly, or (dev, off unless --dev-origins)
 * http(s)://localhost, 127.0.0.1 or [::1] on any port. No Origin (not a browser page) is refused.
 */
export function originAllowed(origin, { origins = DEFAULT_ORIGINS, dev = false } = {}) {
  if (typeof origin !== 'string' || !origin || origin === 'null') return false;
  let u;
  try { u = new URL(origin); } catch { return false; }
  if (u.origin !== origin.replace(/\/$/, '')) return false;   // an origin has no path, query or credentials
  if (origins.some((o) => o.replace(/\/$/, '') === u.origin)) return true;
  return dev && (u.protocol === 'http:' || u.protocol === 'https:') && isLoopbackHost(u.host);
}

export const MESSAGES = {
  notPaired: 'This helper is not paired with a game tab yet. Ask the player to open the game, click "Connect my AI", then "Link my AI", and to tell you the pairing code the game shows. Then call the pair tool with that code.',
  tabClosed: 'The game tab that was linked to this helper closed or lost its link. Ask the player to open the game again, click "Connect my AI" → "Link my AI" and tell you the new pairing code, then call pair with it.',
  unlinked: 'The player unlinked the AI in the game. If they want you to play again, they will click "Link my AI" and tell you a new pairing code; call pair with it.',
  gameStopped: 'The game stopped in the tab that was linked to this helper (its world closed, or the player opened the game in another tab). Ask the player to reload the game, click "Connect my AI" → "Link my AI" and tell you the new pairing code, then call pair with it.',
  noTab: 'No game tab is waiting to pair with this helper. Ask the player to open the game, click "Connect my AI", then "Link my AI" (the browser may ask to allow access to apps on this device: they must allow it), and to tell you the code it shows.',
  already: 'Already paired with a game tab: the game tools work now. To link another tab, the player first clicks "Unlink" in the game.',
  expired: 'The pairing code expired. Ask the player to click "Link again" in the game if it does not show a code, and to tell you the code it shows; then call pair with it.',
  busy: 'A pairing attempt is already running: wait for its answer, then try again.',
  wrong: (left) => `Wrong or expired pairing code. Ask the player to read the code shown under "Connect my AI" again (${left} more wrong code${left === 1 ? '' : 's'} and pairing locks for ${LOCK_MS / 1000} s).`,
  locked: (s) => `Too many wrong pairing codes: pairing is locked for ${s} more second${s === 1 ? '' : 's'}. After the wait, ask the player to read the code the game shows again, then call pair with it.`,
  paired: 'Paired with the game tab. The game tools now act on the player\'s land. Start with get_rules, then get_land.',
};

export class TabLink {
  /**
   * ports: ports to try in order (default DEFAULT_PORTS; [0] = any free port). origins: allowed
   * site origins; dev: also allow localhost / 127.0.0.1 pages (--dev-origins). log(text): one line
   * to stderr (the stdio transport owns stdout). Timings and the clock are options for the tests.
   */
  constructor({
    ports = DEFAULT_PORTS, origins = DEFAULT_ORIGINS, dev = false, log = () => {},
    codeTtlMs = CODE_TTL_MS, lockMs = LOCK_MS, callTimeoutMs = CALL_TIMEOUT_MS, proveTimeoutMs = PROVE_TIMEOUT_MS,
    offerWaitMs = OFFER_WAIT_MS, unpairedMaxMs = UNPAIRED_MAX_MS, offerGraceMs = OFFER_GRACE_MS,
    now = () => Date.now(),
  } = {}) {
    this.ports = ports;
    this.origins = origins;
    this.dev = dev;
    this.log = log;
    this.codeTtlMs = codeTtlMs;
    this.lockMs = lockMs;
    this.callTimeoutMs = callTimeoutMs;
    this.proveTimeoutMs = proveTimeoutMs;
    this.offerWaitMs = offerWaitMs;
    this.unpairedMaxMs = unpairedMaxMs;
    this.offerGraceMs = offerGraceMs;
    this.now = now;
    this.port = null;
    this.wss = null;
    this.tabs = new Set();       // open tab connections (paired one included), oldest first
    this.paired = null;          // the paired tab connection, or null
    this.unpairedWhy = MESSAGES.notPaired;
    this.clientName = null;      // the AI client's name (MCP clientInfo), shown in the tab
    this.wrong = 0;
    this.lockedUntil = 0;
    this.pairing = false;        // a pair call is waiting for the tabs' answers
    this.pending = new Map();    // call id -> { resolve, timer }
    this._n = 0;
    this._bucket = { tokens: CALLS_BURST, at: now() };
    this._sweeper = null;
  }

  /** Listens on 127.0.0.1 on the first free port of `ports`. → the port */
  async listen() {
    let lastErr = null;
    for (const p of this.ports) {
      try {
        await this._listenOn(p);
        this._sweeper = setInterval(() => this.sweep(), 1000);
        this._sweeper.unref?.();
        return this.port;
      } catch (err) {
        lastErr = err;
        if (err.code !== 'EADDRINUSE' && err.code !== 'EACCES') throw err;
      }
    }
    const list = this.ports.length > 1 ? `${this.ports[0]}-${this.ports.at(-1)}` : String(this.ports[0]);
    throw new Error(`No free port for the helper (tried 127.0.0.1:${list}: ${lastErr?.code || lastErr}). Close another helper or start this one with --port N.`);
  }

  _listenOn(port) {
    return new Promise((resolve, reject) => {
      const wss = new WebSocketServer({
        host: '127.0.0.1',           // loopback only, never 0.0.0.0
        port,
        maxPayload: MAX_FRAME_BYTES,
        perMessageDeflate: false,
        verifyClient: (info, cb) => this._verify(info, cb),
      });
      const onError = (err) => { wss.close(); reject(err); };
      wss.once('error', onError);
      wss.once('listening', () => {
        wss.off('error', onError);
        wss.on('error', (err) => this.log(`server error: ${err.message}`));
        this.wss = wss;
        this.port = wss.address().port;
        wss.on('connection', (ws, req) => this._connected(ws, req));
        resolve();
      });
    });
  }

  _verify(info, cb) {
    const origin = info.req.headers.origin;
    // the Host check stops a DNS-rebinding page (its Origin check alone would too; both are cheap).
    // A program outside a browser can forge both: pairing does not rely on them (client/link-crypto.js).
    if (!isLoopbackHost(info.req.headers.host)) { this.log('refused a connection: Host is not loopback'); return cb(false, 403, 'Forbidden'); }
    if (!originAllowed(origin, { origins: this.origins, dev: this.dev })) {
      this.log(`refused a connection from origin ${JSON.stringify(String(origin ?? '(none)').slice(0, 100))}`);
      return cb(false, 403, 'Origin not allowed');
    }
    cb(true);
  }

  _connected(ws, req) {
    const origin = String(req.headers.origin);
    if (this.paired) { ws.close(4409, 'this helper is linked to another tab'); return; }
    if (this.tabs.size >= MAX_TABS) {
      // the slots are full: the oldest unpaired connection that is not answering a prove gives way,
      // so a fresh "Link my AI" always gets in (and a program holding the slots must keep at it)
      const oldest = [...this.tabs].find((t) => t !== this.paired && !t.attempt);
      if (!oldest) { ws.close(4429, 'too many tabs'); return; }
      this.log(`${MAX_TABS} tabs were waiting: closed the oldest (from ${oldest.origin}) for a new one`);
      this._drop(oldest, 4429, 'replaced by a newer connection');
    }
    const now = this.now();
    const tab = {
      ws, origin, nonce: randomB64(), connectedAt: now, offered: false, salt: null, y: null, offerAt: 0, expired: false,
      attempt: null,            // { keys, done(result) } while a pair call waits for this tab
      owed: 0,                  // proves sent that the tab has not answered yet (a late answer is fine)
      chan: null, q: queue(),   // after pairing: the sealed channel, in order
      winStart: 0, winCount: 0,
    };
    this.tabs.add(tab);
    this.log(`tab connected from ${origin}`);
    this._send(tab, { t: 'hello', v: PROTOCOL, app: 'erafaber-helper', version: HELPER_VERSION, nonce: tab.nonce });
    ws.on('message', (data, isBinary) => this._message(tab, data, isBinary));
    ws.on('close', (code) => this._gone(tab, code));
    ws.on('error', () => {});
  }

  _send(tab, msg) {
    if (tab.ws.readyState !== tab.ws.OPEN) return false;
    tab.ws.send(JSON.stringify(msg));
    return true;
  }

  /** A sealed frame to the paired tab, in order. → Promise<bool> sent */
  _sendSealed(tab, msg) {
    return tab.q(async () => {
      const text = await tab.chan.seal(msg);
      if (tab.ws.readyState !== tab.ws.OPEN) return false;
      tab.ws.send(text);
      return true;
    }).catch(() => false);
  }

  _drop(tab, code, reason) {
    try { tab.ws.close(code, reason); } catch { /* already closing */ }
    this._gone(tab, code);
  }

  _message(tab, data, isBinary) {
    if (!this.tabs.has(tab)) return undefined;
    const now = this.now();
    if (now - tab.winStart >= 1000) { tab.winStart = now; tab.winCount = 0; }
    if (++tab.winCount > MAX_TAB_MSGS_PER_S) return this._drop(tab, 4429, 'too many messages');
    if (isBinary) return this._drop(tab, 4400, 'text frames only');
    if (tab !== this.paired && data.length > MAX_UNPAIRED_FRAME_CHARS) return this._drop(tab, 1009, 'frame too large before pairing');
    let msg;
    try { msg = JSON.parse(String(data)); } catch { return this._drop(tab, 4400, 'invalid JSON'); }
    if (!isObj(msg)) return this._drop(tab, 4400, 'unknown message');
    if (tab === this.paired) {
      if (msg.t !== 's') return this._drop(tab, 4400, 'unsealed message');
      tab.q(async () => {
        let inner;
        try { inner = await tab.chan.open(msg, MAX_FRAME_BYTES); } catch { inner = null; }
        if (!this.tabs.has(tab)) return;
        if (!isObj(inner) || inner.t !== 'result') { this._drop(tab, 4400, 'bad sealed frame'); return; }
        this._result(tab, inner);
      });
      return undefined;
    }
    if (msg.t === 'offer') {
      if (!isNonce(msg.salt) || !isShare(msg.y)) return this._drop(tab, 4400, 'bad offer');
      tab.salt = msg.salt;
      tab.y = msg.y;
      tab.offered = true;
      tab.offerAt = now;
      tab.expired = false;
      tab.attempt?.done('nack');   // a new run: the one being proven is gone
      return undefined;
    }
    if (msg.t === 'proof' || msg.t === 'nack') {
      // only ever the answer to a prove: an answer nobody asked for closes the connection
      if (tab.owed <= 0) return this._drop(tab, 4400, 'unexpected answer');
      tab.owed--;
      const a = tab.attempt;
      if (!a) return undefined;    // a late answer to a prove that timed out or was called off
      if (msg.t === 'proof' && isTag(msg.mac) && macEquals(msg.mac, a.keys.tabMac)) a.done('match');
      else a.done('nack');
      return undefined;
    }
    return this._drop(tab, 4400, 'unknown message');
  }

  _result(tab, msg) {
    const p = this.pending.get(msg.id);
    if (!p) return;                   // answered after its timeout: nothing waits for it
    if (typeof msg.ok !== 'boolean') { this._drop(tab, 4400, 'bad result'); return; }
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    p.resolve(msg.ok ? { ok: true, result: msg.result ?? null } : { ok: false, error: String(msg.error || 'The game refused the call.').slice(0, 2000) });
  }

  /**
   * Every second and before each pair: revokes offers older than the code lifetime, closes unpaired
   * connections that never offered within OFFER_WAIT_MS or have waited longer than UNPAIRED_MAX_MS.
   */
  sweep() {
    const now = this.now();
    for (const t of [...this.tabs]) {
      if (t === this.paired) continue;
      if (!t.offered && now - t.connectedAt >= this.offerWaitMs) { this._drop(t, 4408, 'no offer'); continue; }
      if (now - t.connectedAt >= this.unpairedMaxMs && !t.attempt) { this._drop(t, 4408, 'waited too long'); continue; }
      if (!t.salt || now - t.offerAt < this.codeTtlMs) continue;
      t.salt = null;
      t.y = null;
      t.expired = true;
      t.attempt?.done('nack');
      this._send(t, { t: 'codeRevoked', reason: 'expired' });
    }
  }

  _gone(tab, code) {
    if (!this.tabs.delete(tab)) return;
    tab.salt = null;
    tab.attempt?.done('gone');
    if (tab === this.paired) {
      this.paired = null;
      this.unpairedWhy = code === CLOSE_UNLINKED ? MESSAGES.unlinked : code === CLOSE_GAME_STOPPED ? MESSAGES.gameStopped : MESSAGES.tabClosed;
      this.log(code === CLOSE_UNLINKED ? 'the player unlinked the tab' : code === CLOSE_GAME_STOPPED ? 'the game stopped in the linked tab' : 'the linked tab went away');
      for (const [id, p] of this.pending) { clearTimeout(p.timer); p.resolve({ ok: false, error: this.unpairedWhy }); this.pending.delete(id); }
    } else if (tab.offered && this.unpairedWhy === MESSAGES.unlinked && ![...this.tabs].some((t) => t.offered)) {
      this.unpairedWhy = MESSAGES.tabClosed;   // unlinked, then the tab looked again and closed
    }
  }

  _waiting() { return [...this.tabs].filter((t) => t !== this.paired && t.salt && t.y); }

  /**
   * The pair tool. Each waiting tab gets this helper's CPace share and tag for the code; the tab
   * that holds that code answers with its own tag. Never echoes or logs the code.
   * → Promise<{ ok, message }>
   */
  async pair(text) {
    if (this.paired) return { ok: false, message: MESSAGES.already };
    if (this.pairing) return { ok: false, message: MESSAGES.busy };
    this.pairing = true;
    let match = null;
    try {
      this.sweep();
      const now = this.now();
      if (now < this.lockedUntil) return { ok: false, message: MESSAGES.locked(Math.ceil((this.lockedUntil - now) / 1000)) };
      // a tab sends its next offer right after a nack: give it a moment
      const end = Date.now() + this.offerGraceMs;
      while (!this._waiting().length && [...this.tabs].some((t) => t.offered && !t.expired) && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
      const waiting = this._waiting();
      if (!waiting.length) return { ok: false, message: [...this.tabs].some((t) => t.expired) ? MESSAGES.expired : MESSAGES.noTab };
      const code = normalizeCode(text);
      if (CODE_RE.test(code)) match = await this._prove(code, waiting);
    } finally { this.pairing = false; }
    if (this.paired) return { ok: false, message: MESSAGES.already };
    if (!match || !this.tabs.has(match)) return this._wrongCode();
    this.wrong = 0;
    this.paired = match;
    this.unpairedWhy = MESSAGES.tabClosed;
    for (const t of [...this.tabs]) if (t !== match) this._drop(t, 4001, 'another tab paired');
    this._sendSealed(match, { t: 'paired', client: this.clientName });
    this.log(`paired with a tab from ${match.origin}`);
    return { ok: true, message: MESSAGES.paired };
  }

  /**
   * One pairing run with every waiting tab (each offer is used once). → the first tab that proves
   * it holds the code (the others are called off at once), or null
   */
  _prove(code, waiting) {
    return new Promise((resolve) => {
      let left = waiting.length;
      let winner = null;
      const runs = [];
      const settle = (t) => {
        if (winner) return;
        if (t && this.tabs.has(t)) {
          winner = t;
          for (const r of runs) if (r.tab !== t) r.attempt?.done('nack');
          resolve(t);
        } else if (--left === 0) resolve(null);
      };
      for (const t of waiting) {
        const salt = t.salt;
        const y = t.y;
        t.salt = null;              // this offer is spent, whatever happens
        t.y = null;
        const run = { tab: t, attempt: null };
        runs.push(run);
        (async () => {
          let pake, keys;
          try {
            pake = await startPake('helper', code, t.nonce, salt);
            keys = await pake.finish(y);
          } catch { return null; }   // a malformed or low-order share: not a real tab
          if (winner || !this.tabs.has(t) || t.attempt) return null;
          return new Promise((res) => {
            const timer = setTimeout(() => done('timeout'), this.proveTimeoutMs);
            timer.unref?.();
            const done = (how) => {
              if (t.attempt !== attempt) return;
              clearTimeout(timer);
              t.attempt = null;
              if (how === 'match') t.chan = keys.channel('helper');
              res(how === 'match' ? t : null);
            };
            const attempt = { keys, done };
            t.attempt = attempt;
            run.attempt = attempt;
            t.owed++;
            if (!this._send(t, { t: 'prove', salt, y: pake.y, mac: keys.helperMac })) { t.owed--; done('gone'); }
          });
        })().then(settle, () => settle(null));
      }
    });
  }

  _wrongCode() {
    this.wrong++;
    this.log(`pair: wrong code (${this.wrong}/${MAX_WRONG})`);
    if (this.wrong < MAX_WRONG) return { ok: false, message: MESSAGES.wrong(MAX_WRONG - this.wrong) };
    this.wrong = 0;
    this.lockedUntil = this.now() + this.lockMs;
    // every waiting tab hears why (its next offer may still be on its way): it offers again, and
    // the code it shows stays the same
    for (const t of this.tabs) {
      if (t === this.paired || !t.offered) continue;
      t.salt = null;
      t.y = null;
      this._send(t, { t: 'codeRevoked', reason: 'guesses' });
    }
    this.log(`pair: ${MAX_WRONG} wrong codes, pairing locked for ${this.lockMs / 1000} s`);
    return { ok: false, message: MESSAGES.locked(Math.ceil(this.lockMs / 1000)) };
  }

  /** One call from the bucket: → 0 (taken), or the ms until one is there again. */
  _takeCall(now) {
    const b = this._bucket;
    b.tokens = Math.min(CALLS_BURST, b.tokens + (Math.max(0, now - b.at) / 1000) * CALLS_PER_S);
    b.at = now;
    if (b.tokens < 1) return Math.max(1, Math.ceil(((1 - b.tokens) / CALLS_PER_S) * 1000));
    b.tokens -= 1;
    return 0;
  }

  /**
   * One game tool, forwarded to the paired tab. Arguments are checked against the tool's zod
   * schema here too (the MCP server already did), so nothing malformed ever reaches the tab.
   * → { ok: true, result } | { ok: false, error }
   */
  callTool(name, args = {}) {
    if (typeof name !== 'string' || !TOOL_NAMES.has(name)) return Promise.resolve({ ok: false, error: `Unknown tool ${JSON.stringify(String(name).slice(0, 40))}` });
    const parsed = inputSchema(name).safeParse(args ?? {});
    if (!parsed.success) return Promise.resolve({ ok: false, error: `Invalid arguments for ${name}: ${parsed.error.message}` });
    const tab = this.paired;
    if (!tab) return Promise.resolve({ ok: false, error: this.unpairedWhy });
    if (this.pending.size >= MAX_PENDING) return Promise.resolve({ ok: false, error: `Too many calls at once (at most ${MAX_PENDING} waiting for the game tab's answers): nothing was sent. Try again in about a second (wait ${retryWait(1000).text}), once some are answered.` });
    const waitMs = this._takeCall(this.now());
    if (waitMs) return Promise.resolve({ ok: false, error: `Rate limit: at most ${CALLS_PER_S} tool calls per second (${CALLS_BURST} at once). Nothing was sent: wait ${retryWait(waitMs).text}, then send it again (fewer, larger calls are better).` });
    const id = `h${++this._n}`;
    const msg = { t: 'tool', id, name, args: parsed.data };
    // the tab sends {t:'tool', id:'ai:<n>', name, args} to its host, which closes the whole game
    // connection on a tool call over HOST_MAX_CHARS. Valid arguments always fit (sim/host.js);
    // this only guards against a schema that grows past the limit.
    const size = JSON.stringify(msg).length;
    if (size + 16 > HOST_MAX_CHARS) {
      return Promise.resolve({ ok: false, error: `This call is too large for the game's connection (${size} characters, at most about ${HOST_MAX_CHARS - 64}). Split it into smaller calls.` });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pending.delete(id)) return;
        resolve({ ok: false, error: 'The game tab did not answer in time (it may be busy or hidden). Try again.' });
      }, this.callTimeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, timer });
      this._sendSealed(tab, msg).then((sent) => {
        if (sent || !this.pending.delete(id)) return;
        clearTimeout(timer);
        resolve({ ok: false, error: this.tabs.has(tab) ? MESSAGES.tabClosed : this.unpairedWhy });
      });
    });
  }

  close() {
    clearInterval(this._sweeper);
    for (const t of [...this.tabs]) this._drop(t, 1001, 'helper stopped');
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.resolve({ ok: false, error: 'The helper is stopping.' }); }
    this.pending.clear();
    return new Promise((resolve) => (this.wss ? this.wss.close(() => resolve()) : resolve()));
  }
}
