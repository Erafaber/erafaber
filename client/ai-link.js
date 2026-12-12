// The tab side of the AI helper (docs/plan/stage2.md "The AI helper", helper/link.js). No DOM:
// the HUD draws `view()` (client/hud.js).
//
// On "Link my AI" the page opens a WebSocket to ws://127.0.0.1:<port> for every port of the
// helper's range (and a port the player entered), keeps those that greet it as an Erafaber helper,
// makes ONE pairing code and offers each of them a pairing (a fresh salt, never the code itself:
// client/link-crypto.js). The player tells their AI the code; the AI calls `pair` on its own
// helper; that helper proves it knows the code ({t:'prove'}), the page checks the proof and proves
// back, and from then on every frame is sealed with keys derived from the code. The first helper
// that proves and confirms ({t:'paired'}, sealed) keeps the link; the page closes the others.
// From then on the helper sends {t:'tool', id, name, args}; the page sends the call to its own host
// through the game connection (`send`, i.e. Net.send: the in-tab world's GameHost runs it for this
// player, sim/tools.js) and returns the host's toolResult as {t:'result', id, ok, result | error}.
// Only pairing steps and tool results cross the link: never the code, the player's key or the
// land's AI secret. A program that merely listens on a port of the range cannot pair or send
// tool calls: it never learns the code and cannot forge a proof or a sealed frame.
//
// States: 'off' → 'searching' → 'waiting' (code shown) → 'linked'; 'notfound' (no helper answered
// for SEARCH_MS), 'lost' (the linked helper went away).
import { LINK_PROTOCOL, randomB64, isNonce, deriveLink, macEquals, queue } from './link-crypto.js';

/** The helper's port range (helper/link.js DEFAULT_PORT and PORT_COUNT; a test checks they match). */
export const HELPER_PORT = 47800;
export const HELPER_PORT_COUNT = 10;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const CODE_LENGTH = 8;
/** The game host closes its connection on a longer tool call (sim/host.js maxToolMessageChars; a test checks they match). */
export const HOST_MAX_CHARS = 131072;
/** A result, before sealing: sealed (base64, 4/3) it stays under the helper's 4 MiB frame limit. */
export const MAX_RESULT_CHARS = 3 * 1024 * 1024 - 65536;
export const MAX_INBOUND_CHARS = 1024 * 1024;   // a frame from a helper (tool calls are far smaller)
export const MAX_WRONG_PROOFS = 10;              // wrong proofs for one code, then a new code
export const SEARCH_MS = 120_000;
export const RESCAN_MS = 2000;
export const RESCAN_MAX_MS = 10_000;
export const HELLO_TIMEOUT_MS = 3000;
export const HOST_TIMEOUT_MS = 30_000;
export const MAX_PENDING = 8;
const PORT_KEY = 'erafaber.aiPort';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validId = (id) => (typeof id === 'string' && id.length <= 64) || Number.isFinite(id);

/** A uniform random code of CODE_LENGTH characters of CODE_ALPHABET. */
export function newPairingCode(random = (b) => crypto.getRandomValues(b)) {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);   // rejection sampling: no bias
  let out = '';
  while (out.length < CODE_LENGTH) {
    const bytes = random(new Uint8Array(16));
    for (const b of bytes) if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % n];
  }
  return out;
}
export const formatCode = (code) => (code ? `${code.slice(0, 4)}-${code.slice(4)}` : '');

/** The port the player entered for a helper outside the range ('' = none). */
export const savedPort = {
  get() { try { const v = Number(localStorage.getItem(PORT_KEY)); return Number.isInteger(v) && v > 0 && v < 65536 ? v : null; } catch { return null; } },
  set(v) { try { v ? localStorage.setItem(PORT_KEY, String(v)) : localStorage.removeItem(PORT_KEY); } catch {} },
};

/**
 * The permission a public https page needs to open ws://127.0.0.1 in current Chromium and Firefox
 * (Local Network Access: 'loopback-network'). → 'granted' | 'prompt' | 'denied' | null (unknown).
 * Never query the old name 'local-network-access': it crashes the renderer of older Chrome.
 */
export async function loopbackPermission() {
  try {
    const st = await navigator.permissions.query({ name: 'loopback-network' });
    return st.state;
  } catch { return null; }
}

export class AiLink {
  /**
   * send(msg) → bool: a message to this tab's game host (Net.send; false when not joined).
   * onChange(): the state changed (draw view()). makeSocket(url): a WebSocket (tests pass one).
   * ports(): the ports to scan. random: for the code (tests).
   */
  constructor({ send, onChange = () => {}, makeSocket = (url) => new WebSocket(url), ports = null, random, now = () => Date.now() }) {
    this.send = send;
    this.onChange = onChange;
    this.makeSocket = makeSocket;
    this.portsFn = ports || (() => {
      const list = Array.from({ length: HELPER_PORT_COUNT }, (_, i) => HELPER_PORT + i);
      const extra = savedPort.get();
      if (extra && !list.includes(extra)) list.unshift(extra);
      return list;
    });
    this.random = random;
    this.now = now;
    this.state = 'off';
    this.note = '';            // a line under the state (why a code changed, a busy helper...)
    this.code = null;
    this.client = null;        // the AI client's name, when its helper knows it
    this.port = null;          // the linked helper's port
    this.socks = new Map();    // port -> { ws, port, helper: bool, timer }
    this.linked = null;        // the sock of the linked helper
    this.proving = null;       // the sock we sent our proof to, until it confirms (sealed 'paired')
    this.wrongProofs = 0;      // wrong proofs received for the current code
    this.pending = new Map();  // host call id -> { sock, id, timer }
    this._n = 0;
    this._searchStart = 0;
    this._scans = 0;
    this._rescan = null;
    this.busyPorts = new Set();
  }

  view() {
    return { state: this.state, note: this.note, code: this.state === 'waiting' ? formatCode(this.code) : '', client: this.client, port: this.port };
  }

  _set(state, note = this.note) {
    this.state = state;
    this.note = note;
    try { this.onChange(); } catch (err) { console.error('AI link view failed', err); }
  }

  /** "Link my AI": look for helpers and offer them a fresh code. */
  start() {
    if (this.state === 'linked') return;
    this._closeAll(4001, 'search again');
    this._newCode();
    this.busyPorts.clear();
    this._searchStart = this.now();
    this._scans = 0;
    this._set('searching', '');
    this._scan();
  }

  /** The player unlinks (or cancels the search): the helper then refuses every tool call. */
  unlink() {
    const was = this.state;
    this._stopSearch();
    this._closeAll(4100, 'unlinked by the player');
    this.code = null;
    this.client = null;
    this.port = null;
    this._set('off', was === 'linked' ? 'Your AI was unlinked: its game tools now fail until you link it again.' : '');
  }

  _stopSearch() { clearTimeout(this._rescan); this._rescan = null; }

  _closeAll(code, reason) {
    for (const s of [...this.socks.values()]) this._closeSock(s, code, reason, true);
    this.linked = null;
    this.proving = null;
    this._failPending('The AI link was closed.');
  }

  _newCode() {
    this.code = newPairingCode(this.random);
    this.wrongProofs = 0;
    this.proving = null;
  }

  /** A new code replaces the old one at every helper (each gets a fresh salt). */
  _rotate(note) {
    this._newCode();
    for (const o of this.socks.values()) if (o.helper && !o.closed) this._offer(o);
    this._set('waiting', note);
  }

  _offer(s) {
    s.salt = randomB64();
    s.chan = null;
    this._send(s, { t: 'offer', salt: s.salt });
    s.offered = true;
  }

  /** Closes one helper socket ourselves. quiet: part of a reset (no state change). */
  _closeSock(s, code, reason, quiet = false) {
    this.socks.delete(s.port);
    clearTimeout(s.timer);
    s.closed = true;
    try { s.ws.close(code, reason); } catch { /* not open yet */ }
    if (s === this.proving) {
      this.proving = null;
      if (!quiet && this.state === 'waiting') this._rotate('The pairing did not finish. Give your AI this new code.');
    }
    if (!quiet && s === this.linked) {
      this.linked = null;
      this._failPending('The AI link was closed.');
      this._set('lost', 'The helper sent something this page does not accept, so the link was closed. Link again to retry.');
    }
  }

  _scan() {
    this._rescan = null;
    if (this.state !== 'searching' && this.state !== 'waiting') return;
    const ports = this.portsFn().filter((p) => !this.socks.has(p));
    let left = ports.length;
    const settled = () => {
      if (--left > 0) return;
      this._afterScan();
    };
    if (!ports.length) { this._afterScan(); return; }
    for (const port of ports) this._try(port, settled);
  }

  _afterScan() {
    if (this.state !== 'searching' && this.state !== 'waiting') return;
    const elapsed = this.now() - this._searchStart;
    if (this.state === 'searching' && elapsed >= SEARCH_MS) {
      this._set('notfound', this.busyPorts.size ? `A helper answered on port ${[...this.busyPorts].join(', ')} but it is linked to another tab.` : this.note);
      return;
    }
    // no helper yet: look again, less and less often (each failed port is a console error in the
    // browser), until the search window ends. Once a helper answered, no more scans.
    if (this.state === 'searching' && elapsed < SEARCH_MS) {
      const delay = Math.min(RESCAN_MAX_MS, RESCAN_MS * 2 ** this._scans++);
      this._rescan = setTimeout(() => this._scan(), delay);
    }
  }

  _try(port, settled) {
    let ws;
    let done = false;
    const settle = () => { if (!done) { done = true; settled(); } };
    try { ws = this.makeSocket(`ws://127.0.0.1:${port}`); } catch { settle(); return; }
    const s = { ws, port, helper: false, offered: false, timer: null, closed: false, nonce: null, salt: null, chan: null, q: queue() };
    this.socks.set(port, s);
    // The hello timer starts once the socket is open, never before: while the browser asks the
    // player for local network access (Firefox waits up to 5 minutes), the connection is pending.
    ws.onopen = () => {
      if (s.closed || s.helper) return;
      s.timer = setTimeout(() => { if (!s.helper) { this._closeSock(s, 4408, 'no hello'); settle(); } }, HELLO_TIMEOUT_MS);
    };
    ws.onmessage = (ev) => {
      if (s.closed) return;
      let msg;
      try { msg = typeof ev.data === 'string' && ev.data.length <= MAX_INBOUND_CHARS ? JSON.parse(ev.data) : null; } catch { msg = null; }
      if (!isObj(msg)) { this._closeSock(s, 4400, 'invalid message'); settle(); return; }
      this._message(s, msg);
      settle();
    };
    ws.onclose = (ev) => {
      settle();
      if (s.closed) return;
      s.closed = true;
      clearTimeout(s.timer);
      this.socks.delete(port);
      if (ev?.code === 4409) this.busyPorts.add(port);
      if (s === this.proving) {
        // it had our proof but never confirmed: this code is spent, make a new one
        this.proving = null;
        if (this.state === 'waiting') this._rotate('The pairing did not finish. Give your AI this new code.');
      }
      if (s === this.linked) {
        this.linked = null;
        this._failPending('The AI helper went away.');
        this._set('lost', 'The AI helper stopped (the AI client closed it or quit). Link again once your AI client is running.');
      } else if (this.state === 'waiting' && ![...this.socks.values()].some((x) => x.helper)) {
        // the only helper we offered our code to went away: look again
        this._set('searching', '');
        this._searchStart = this.now();
        this._scans = 0;
        if (!this._rescan) this._rescan = setTimeout(() => this._scan(), RESCAN_MS);
      }
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  _message(s, msg) {
    if (!s.helper) {
      if (msg.t !== 'hello' || msg.app !== 'erafaber-helper') { this._closeSock(s, 4400, 'not an Erafaber helper'); return; }
      if (msg.v !== LINK_PROTOCOL) {
        this._closeSock(s, 4426, 'other protocol version', true);
        this.note = `The helper on port ${s.port} is a different version than this page: update it (or reload the game).`;
        return;
      }
      if (!isNonce(msg.nonce)) { this._closeSock(s, 4400, 'bad hello'); return; }
      s.helper = true;
      s.nonce = msg.nonce;
      clearTimeout(s.timer);
      if (this.state === 'searching' || this.state === 'waiting') {
        this._offer(s);
        if (this.state === 'searching') this._set('waiting', this.note);
      } else this._closeSock(s, 4001, 'not searching');
      return;
    }
    if (s.chan) {
      // after our proof: sealed frames only, opened in order
      if (msg.t !== 's') { this._closeSock(s, 4400, 'unsealed message'); return; }
      const chan = s.chan;
      s.q(async () => {
        let inner;
        try { inner = await chan.open(msg, MAX_INBOUND_CHARS); } catch { inner = null; }
        if (s.closed || s.chan !== chan) return;
        if (!isObj(inner)) { this._closeSock(s, 4400, 'bad sealed frame'); return; }
        this._sealed(s, inner);
      });
      return;
    }
    switch (msg.t) {
      case 'prove':
        if (!s.offered || typeof msg.mac !== 'string' || msg.mac.length > 64) { this._closeSock(s, 4400, 'unexpected prove'); return; }
        s.q(() => this._prove(s, msg.mac));
        return;
      case 'codeRevoked':
        if (this.state !== 'waiting' || this.proving) return;
        // one code for every helper: a new one replaces it everywhere
        this._rotate(msg.reason === 'guesses'
          ? 'Too many wrong codes were tried, so the code changed. Give your AI this new one (pairing waits a minute).'
          : 'The previous code expired. Give your AI this new one.');
        return;
      default:
        // 'paired' and 'tool' only count sealed, after both sides proved the code
        this._closeSock(s, 4400, 'unknown message');
    }
  }

  /** A helper proves it knows our code; if so, prove back and wait for its sealed 'paired'. */
  async _prove(s, mac) {
    const code = this.code;
    const salt = s.salt;
    if (this.state !== 'waiting' || !code || !salt || s.closed) { this._send(s, { t: 'nack' }); return; }
    const keys = await deriveLink(code, s.nonce, salt);
    if (s.closed) return;
    if (this.code !== code || s.salt !== salt || this.state !== 'waiting' || !macEquals(mac, keys.helperMac)) {
      this._send(s, { t: 'nack' });
      if (this.code === code && this.state === 'waiting' && !this.proving && ++this.wrongProofs >= MAX_WRONG_PROOFS) {
        this._rotate('Too many wrong codes were tried, so the code changed. Give your AI this new one.');
      }
      return;
    }
    if (this.proving || this.linked) { this._closeSock(s, 4001, 'another helper is pairing', true); return; }
    this.proving = s;
    s.chan = keys.channel('tab');
    this._send(s, { t: 'proof', mac: keys.tabMac });
    clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      if (this.proving !== s) return;
      this._closeSock(s, 4408, 'no confirmation', true);
      this.proving = null;
      if (this.state === 'waiting') this._rotate('The pairing did not finish. Give your AI this new code.');
    }, HELLO_TIMEOUT_MS * 2);
  }

  _sealed(s, msg) {
    switch (msg.t) {
      case 'paired':
        if (s !== this.proving || this.linked) { this._closeSock(s, 4400, 'unexpected pairing'); return; }
        clearTimeout(s.timer);
        this._stopSearch();
        this.proving = null;
        this.linked = s;
        this.port = s.port;
        this.code = null;
        this.client = typeof msg.client === 'string' ? msg.client.slice(0, 60) : null;
        for (const o of [...this.socks.values()]) if (o !== s) this._closeSock(o, 4001, 'another helper paired', true);
        this._set('linked', '');
        return;
      case 'tool':
        if (s !== this.linked) { this._closeSock(s, 4400, 'not linked'); return; }
        this._tool(s, msg);
        return;
      default:
        this._closeSock(s, 4400, 'unknown message');
    }
  }

  _send(s, msg) {
    try { if (s.ws.readyState === 1) { s.ws.send(JSON.stringify(msg)); return true; } } catch { /* closed */ }
    return false;
  }

  /** A sealed result to the linked helper, in order. */
  _reply(s, id, out) {
    let msg = { t: 'result', id, ...out };
    if (JSON.stringify(msg).length > MAX_RESULT_CHARS) msg = { t: 'result', id, ok: false, error: 'The answer is too large to send to the AI (ask for less, e.g. get_land without include_parts).' };
    const chan = s.chan;
    if (!chan) return;
    s.q(async () => {
      const text = await chan.seal(msg);
      try { if (!s.closed && s.ws.readyState === 1) s.ws.send(text); } catch { /* closed */ }
    });
  }

  _tool(s, msg) {
    if (!validId(msg.id)) { this._closeSock(s, 4400, 'bad id'); return; }
    if (typeof msg.name !== 'string' || !/^[a-z_]{1,40}$/.test(msg.name) || !(msg.args === undefined || isObj(msg.args))) {
      this._reply(s, msg.id, { ok: false, error: 'Invalid tool call.' });
      return;
    }
    if (this.pending.size >= MAX_PENDING) { this._reply(s, msg.id, { ok: false, error: 'Too many calls at once: wait for the answers first.' }); return; }
    const hostId = `ai:${++this._n}`;
    const call = { t: 'tool', id: hostId, name: msg.name, args: msg.args ?? {} };
    if (JSON.stringify(call).length > HOST_MAX_CHARS) {
      this._reply(s, msg.id, { ok: false, error: `This call is too large for the game's connection (at most ${HOST_MAX_CHARS} characters): split it into smaller calls.` });
      return;
    }
    // registered before sending: a host may answer synchronously
    const timer = setTimeout(() => {
      if (!this.pending.delete(hostId)) return;
      this._reply(s, msg.id, { ok: false, error: 'The game did not answer in time. Try again.' });
    }, HOST_TIMEOUT_MS);
    this.pending.set(hostId, { sock: s, id: msg.id, timer });
    if (!this.send(call)) {
      clearTimeout(timer);
      this.pending.delete(hostId);
      this._reply(s, msg.id, { ok: false, error: 'The game tab is not connected to its world right now (it may be starting or reconnecting). Try again in a moment.' });
    }
  }

  /** A toolResult from the game host (Net handler). → true when it answered one of our calls. */
  onToolResult(msg) {
    const p = isObj(msg) ? this.pending.get(msg.id) : null;
    if (!p) return false;
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    if (p.sock === this.linked) this._reply(p.sock, p.id, msg.ok ? { ok: true, result: msg.result ?? null } : { ok: false, error: String(msg.error || 'The game refused the call.') });
    return true;
  }

  /** The game connection dropped: calls in flight will get no answer. */
  hostDown() { this._failPending('The game tab lost its connection to its world. Try again in a moment.'); }

  _failPending(error) {
    for (const [hid, p] of [...this.pending]) {
      clearTimeout(p.timer);
      this.pending.delete(hid);
      this._reply(p.sock, p.id, { ok: false, error });
    }
  }
}
