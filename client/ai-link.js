// The tab side of the AI helper (docs/plan/stage2.md "The AI helper", helper/link.js). No DOM:
// the HUD draws `view()` (client/hud.js).
//
// On "Link my AI" the page opens a WebSocket to ws://127.0.0.1:<port> for every port of the
// helper's range (and a port the player entered; the port that last paired is tried alone first, and
// when a helper answers there the rest waits REST_AFTER_MS), keeps those that greet it as an Erafaber helper,
// makes ONE pairing code and offers each of them a pairing run (a fresh salt and the page's CPace
// share for that code, never the code itself: client/link-crypto.js). The player tells their AI
// the code; the AI calls `pair` on its own helper; that helper answers with its own share and a tag
// ({t:'prove'}); the page checks the tag and proves back, and from then on every frame is sealed
// with keys from that exchange. The first helper that proves and confirms ({t:'paired'}, sealed)
// keeps the link; the page closes the others. From then on the helper sends {t:'tool', id, name,
// args}; the page sends the call to its own host through the game connection (`send`, i.e.
// Net.send: the in-tab world's GameHost runs it for this player, sim/tools.js) and returns the
// host's toolResult as {t:'result', id, ok, result | error}. Only pairing steps and tool results
// cross the link: never the code, the player's key or the land's AI secret.
//
// A program that listens on a port of the range is not trusted with anything: it cannot pair or
// send tool calls without the code, it gets one guess per run (MAX_WRONG_PROOFS per port and
// search, then the page closes it and does not scan that port again), one prove at a time,
// MAX_MSGS_PER_S frames a second, and its `codeRevoked` only makes the page offer it a fresh run
// (MAX_REVOKES per code): the code on screen changes only on the page's own clock (CODE_TTL_MS,
// CODES_PER_SEARCH codes per search) or after a pairing that did not finish.
//
// States: 'off' → 'searching' → 'waiting' (code shown) → 'linked'; 'notfound' (no helper answered
// for SEARCH_MS), 'lost' (the linked helper went away).
import {
  LINK_PROTOCOL, HELPER_PORT, HELPER_PORT_COUNT, CODE_ALPHABET, CODE_LENGTH, CODE_TTL_MS, CODES_PER_SEARCH,
  MAX_WRONG_PROOFS, CONFIRM_TIMEOUT_MS, MAX_UNPAIRED_FRAME_CHARS, MAX_MSGS_PER_S, CLOSE_UNLINKED, CLOSE_GAME_STOPPED,
  newPairingCode, formatCode, randomB64, isNonce, isShare, isTag, startPake, macEquals, queue,
} from './link-crypto.js';

export {
  HELPER_PORT, HELPER_PORT_COUNT, CODE_ALPHABET, CODE_LENGTH, CODE_TTL_MS, CODES_PER_SEARCH, MAX_WRONG_PROOFS,
  CONFIRM_TIMEOUT_MS, newPairingCode, formatCode,
};
/** The game host closes its connection on a longer tool call (net/limits.js maxToolMessageChars; a test checks they match). */
export const HOST_MAX_CHARS = 131072;
/** A result, before sealing: sealed (base64, 4/3) it stays under the helper's 4 MiB frame limit. */
export const MAX_RESULT_CHARS = 3 * 1024 * 1024 - 65536;
export const MAX_INBOUND_CHARS = 1024 * 1024;   // a sealed frame from the linked helper (tool calls are far smaller)
export const MAX_REVOKES = 3;                    // codeRevoked frames one connection may send per code
export const SEARCH_MS = 120_000;
export const RESCAN_MS = 2000;
export const RESCAN_MAX_MS = 10_000;
export const PORT_RETRIES = 5;                   // reconnects to a helper that turned the page away (4429)
export const HELLO_TIMEOUT_MS = 3000;
export const HOST_TIMEOUT_MS = 30_000;
export const MAX_PENDING = 8;
const PORT_KEY = 'erafaber.aiPort';
const LAST_PORT_KEY = 'erafaber.aiLastPort';
// A helper answered on the port that last worked: the rest of the range waits this long for a pairing
// before it is scanned too (a second helper, of another AI client, is still found). Each port of the range
// with nothing listening is a console error in the browser (live-cleanup).
export const REST_AFTER_MS = 10_000;
export const FIRST_PORT_WAIT_MS = 1500;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validId = (id) => (typeof id === 'string' && id.length <= 64) || Number.isFinite(id);

/** The port the player entered for a helper outside the range ('' = none). */
export const savedPort = {
  get() { try { const v = Number(localStorage.getItem(PORT_KEY)); return Number.isInteger(v) && v > 0 && v < 65536 ? v : null; } catch { return null; } },
  set(v) { try { v ? localStorage.setItem(PORT_KEY, String(v)) : localStorage.removeItem(PORT_KEY); } catch {} },
};

/**
 * The port of the helper this page last paired with (null = none), kept in this browser: a search tries it
 * first. The page's localStorage only (Node has none to read without a warning: tests pass their own).
 */
export const lastPortStore = {
  get() { try { const v = Number(globalThis.window?.localStorage?.getItem(LAST_PORT_KEY)); return Number.isInteger(v) && v > 0 && v < 65536 ? v : null; } catch { return null; } },
  set(v) { try { globalThis.window?.localStorage?.setItem(LAST_PORT_KEY, String(v)); } catch { /* not kept */ } },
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
   * unavailable() → string | null: why the tab has no game connection now, for the AI (the World page:
   *   looking, waiting, syncing; sim/world-node.js callRefusal), else the generic "not connected".
   * onChange(): the state changed (draw view()). makeSocket(url): a WebSocket (tests pass one).
   * ports(): the ports to scan. random: for the code (tests). codeTtlMs: a code's life (tests).
   * lastPort: {get() → port | null, set(port)}, the port that last paired (default: this browser's).
   * hostTimeoutMs: how long a call may wait for the game's answer (a World whose blocks answer takes longer over a large
   * call; the helper itself waits 60 s, so never as long as that).
   */
  constructor({ send, unavailable = null, onChange = () => {}, makeSocket = (url) => new WebSocket(url), ports = null, random, now = () => Date.now(), codeTtlMs = CODE_TTL_MS, lastPort = lastPortStore, hostTimeoutMs = HOST_TIMEOUT_MS }) {
    this.hostTimeoutMs = hostTimeoutMs;
    this.send = send;
    this.unavailable = typeof unavailable === 'function' ? unavailable : () => null;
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
    this.codeTtlMs = codeTtlMs;
    this.lastPort = lastPort;
    this._firstPort = null;    // a search's first scan tries only this port (the one that last paired), then the rest
    this._restTimer = null;
    this.state = 'off';
    this.note = '';            // a line under the state (why a code changed, a busy helper...)
    this.code = null;
    this.codeAt = 0;           // when the code was made (this page's clock)
    this.codesShown = 0;       // codes made in this search
    this.client = null;        // the AI client's name, when its helper knows it
    this.lastCall = null;      // the linked AI's last tool call: {name, at, answeredAt?} (this page's clock), shown by the AI linked button
    this.onCall = null;        // (lastCall): set by the page to show it at once
    this.port = null;          // the linked helper's port
    this.socks = new Map();    // port -> { ws, port, helper: bool, timer, ... }
    this.linked = null;        // the sock of the linked helper
    this.proving = null;       // the sock we sent our proof to, until it confirms (sealed 'paired')
    this.pending = new Map();  // host call id -> { sock, id, timer, shown }
    this._n = 0;
    this._searchStart = 0;
    this._scans = 0;
    this._rescan = null;
    this._codeTimer = null;
    this._retryTimers = new Set();
    this.busyPorts = new Set();      // a helper there is linked to another tab (4409)
    this.crowdedPorts = new Set();   // a helper there turned this page away for other connections (4429)
    this.refused = new Set();        // ports this page closed for misbehaving: not scanned again this search
    this._retries = new Map();       // port -> reconnects after a 4429
    this.wrongByPort = new Map();    // port -> wrong proofs in this search
  }

  view() {
    return { state: this.state, note: this.note, code: this.state === 'waiting' ? formatCode(this.code) : '', client: this.client, port: this.port, lastCall: this.state === 'linked' ? this.lastCall : null };
  }

  _set(state, note = this.note) {
    this.state = state;
    this.note = note;
    try { this.onChange(); } catch (err) { console.error('AI link view failed', err); }
  }

  /** "Link my AI": look for helpers and offer them a fresh code. */
  start() {
    if (this.state === 'linked') return;
    this._stopSearch();
    this._closeAll(4001, 'search again');
    this.busyPorts.clear();
    this.crowdedPorts.clear();
    this.refused.clear();
    this._retries.clear();
    this.wrongByPort.clear();
    this.codesShown = 0;
    this._newCode();
    this._searchStart = this.now();
    this._scans = 0;
    let first = null;
    try { first = this.lastPort?.get() ?? null; } catch { first = null; }
    this._firstPort = first;
    this._set('searching', '');
    this._scan();
  }

  /** The player unlinks (or cancels the search): the helper then refuses every tool call. */
  unlink() {
    const was = this.state;
    this._stopSearch();
    this._closeAll(CLOSE_UNLINKED, 'unlinked by the player');
    this.code = null;
    this.client = null;
    this.port = null;
    this.lastCall = null;
    this._set('off', was === 'linked' ? 'Your AI was unlinked: its game tools now fail until you link it again.' : '');
  }

  /** The game connection ended for good (another tab took over, the world stopped): end the link too. */
  gameStopped() {
    const was = this.state;
    if (was === 'off' || was === 'notfound') return;
    this._stopSearch();
    this._closeAll(CLOSE_GAME_STOPPED, 'the game stopped in this tab');
    this.code = null;
    this._set(was === 'linked' ? 'lost' : 'off', 'The game stopped in this tab, so the link to your AI was closed. Reload the game to link it again.');
  }

  _stopSearch() {
    clearTimeout(this._rescan);
    this._rescan = null;
    clearTimeout(this._restTimer);
    this._restTimer = null;
    this._firstPort = null;
    clearTimeout(this._codeTimer);
    this._codeTimer = null;
    for (const t of this._retryTimers) clearTimeout(t);
    this._retryTimers.clear();
  }

  _closeAll(code, reason) {
    for (const s of [...this.socks.values()]) this._closeSock(s, code, reason, true);
    this.linked = null;
    this.proving = null;
    this._failPending('The AI link was closed.');
  }

  /** A new code, with its own lifetime on this page's clock. */
  _newCode() {
    this.code = newPairingCode(this.random);
    this.codeAt = this.now();
    this.codesShown++;
    this.proving = null;
    for (const s of this.socks.values()) s.revokes = 0;
    clearTimeout(this._codeTimer);
    this._codeTimer = setTimeout(() => this._codeExpired(), this.codeTtlMs);
  }

  _codeExpired() {
    clearTimeout(this._codeTimer);   // also reached from a codeRevoked: never let the old timer fire for the next code
    this._codeTimer = null;
    if (this.state !== 'searching' && this.state !== 'waiting') return;
    if (this.proving) { this._codeTimer = setTimeout(() => this._codeExpired(), CONFIRM_TIMEOUT_MS); return; }   // a pairing is finishing
    if (this.codesShown >= CODES_PER_SEARCH) {
      this._stopSearch();
      this._closeAll(4001, 'stopped waiting');
      this.code = null;
      this._set('off', `No AI paired with this tab in ${Math.round((CODES_PER_SEARCH * this.codeTtlMs) / 60000)} minutes, so it stopped waiting. Click "Link my AI" for a new code.`);
      return;
    }
    this._rotate('The previous code expired. Give your AI this new one.');
  }

  /** A new code replaces the old one at every helper (each gets a fresh run). */
  _rotate(note) {
    this._newCode();
    for (const o of this.socks.values()) if (o.helper && !o.closed) this._offer(o);
    if (this.state === 'waiting') this._set('waiting', note);
  }

  /** A pairing run for this helper: fresh salt, our CPace share for the current code. */
  _offer(s) {
    const code = this.code;
    const salt = randomB64();
    s.salt = salt;
    s.offerCode = code;
    s.pake = null;
    s.chan = null;
    s.q(async () => {
      const pake = await startPake('tab', code, s.nonce, salt);
      if (s.closed || s.salt !== salt) return;
      s.pake = pake;
      if (this._send(s, { t: 'offer', salt, y: pake.y })) s.offered = true;
    }).catch((err) => console.error('AI link: offer failed', err));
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
    if (!quiet) this._helpersLeft();
  }

  /** Closes a helper socket that misbehaved; its port is not scanned again in this search. */
  _refuse(s, code, reason, note) {
    this.refused.add(s.port);
    this.note = note;
    this._closeSock(s, code, reason);
    try { this.onChange(); } catch { /* drawn on the next change */ }
  }

  /** While waiting: when no helper socket is left, look again. */
  _helpersLeft() {
    if (this.state !== 'waiting' || [...this.socks.values()].some((x) => x.helper)) return;
    this._set('searching', this.note);
    this._searchStart = this.now();
    this._scans = 0;
    clearTimeout(this._restTimer); this._restTimer = null;   // the rescan below covers the rest of the range: one scan chain
    if (!this._rescan) this._rescan = setTimeout(() => this._scan(), RESCAN_MS);
  }

  _scan() {
    this._rescan = null;
    if (this.state !== 'searching' && this.state !== 'waiting') return;
    const all = this.portsFn().filter((p) => !this.socks.has(p) && !this.refused.has(p));
    // the port that last paired, alone first (live-cleanup): a helper there is usually the player's, and
    // then no other port of the range is opened for REST_AFTER_MS. Nothing there: the rest at once; no
    // answer within FIRST_PORT_WAIT_MS (a connect that stays pending): the rest too, as before.
    const first = this._firstPort;
    if (first !== null) {
      this._firstPort = null;
      if (all.includes(first)) {
        let decided = false;
        const rest = (helperThere) => {
          if (decided) return;
          decided = true;
          clearTimeout(this._restTimer);
          this._restTimer = null;
          if (this.state !== 'searching' && this.state !== 'waiting') return;
          if (helperThere) this._restTimer = setTimeout(() => { this._restTimer = null; this._scan(); }, REST_AFTER_MS);
          else this._scan();
        };
        this._restTimer = setTimeout(() => rest(false), FIRST_PORT_WAIT_MS);
        this._try(first, () => rest(!!this.socks.get(first)?.helper));
        return;
      }
    }
    const ports = all;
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
      const why = [];
      if (this.busyPorts.size) why.push(`A helper answered on port ${[...this.busyPorts].join(', ')} but says it is linked to another tab.`);
      if (this.crowdedPorts.size) why.push(`A helper on port ${[...this.crowdedPorts].join(', ')} turned this page away because other connections were waiting on it (other game tabs, or another program on this computer).`);
      this._stopSearch();
      this.code = null;
      this._set('notfound', why.length ? why.join(' ') : this.note);
      return;
    }
    // no helper yet: look again, less and less often (each failed port is a console error in the
    // browser), until the search window ends. Once a helper answered, no more scans.
    if (this.state === 'searching' && elapsed < SEARCH_MS) {
      const delay = Math.min(RESCAN_MAX_MS, RESCAN_MS * 2 ** this._scans++);
      this._rescan = setTimeout(() => this._scan(), delay);
    }
  }

  /** A helper turned us away (4429: its slots were taken): try that port again a few times. */
  _retryPort(port) {
    const n = this._retries.get(port) || 0;
    if (n >= PORT_RETRIES) return;
    this._retries.set(port, n + 1);
    const timer = setTimeout(() => {
      this._retryTimers.delete(timer);
      if ((this.state === 'searching' || this.state === 'waiting') && !this.socks.has(port) && !this.refused.has(port)) this._try(port, () => {});
    }, Math.min(RESCAN_MAX_MS, RESCAN_MS * 2 ** n));
    this._retryTimers.add(timer);
  }

  _try(port, settled) {
    let ws;
    let done = false;
    const settle = () => { if (!done) { done = true; settled(); } };
    try { ws = this.makeSocket(`ws://127.0.0.1:${port}`); } catch { settle(); return; }
    const s = {
      ws, port, helper: false, offered: false, timer: null, closed: false, nonce: null, salt: null, offerCode: null,
      pake: null, chan: null, q: queue(), revokes: 0, proveBusy: false, winStart: 0, winCount: 0,
    };
    this.socks.set(port, s);
    // The hello timer starts once the socket is open, never before: while the browser asks the
    // player for local network access (Firefox waits up to 5 minutes), the connection is pending.
    ws.onopen = () => {
      if (s.closed || s.helper) return;
      s.timer = setTimeout(() => { if (!s.helper) { this._closeSock(s, 4408, 'no hello'); settle(); } }, HELLO_TIMEOUT_MS);
    };
    ws.onmessage = (ev) => {
      if (s.closed) return;
      const t = this.now();
      if (t - s.winStart >= 1000) { s.winStart = t; s.winCount = 0; }
      if (++s.winCount > MAX_MSGS_PER_S) {
        this._refuse(s, 4429, 'too many messages', `Something on port ${port} sent this page too many messages, so the page stopped talking to it.`);
        settle();
        return;
      }
      const max = s === this.linked || s.chan ? MAX_INBOUND_CHARS : MAX_UNPAIRED_FRAME_CHARS;
      let msg;
      try { msg = typeof ev.data === 'string' && ev.data.length <= max ? JSON.parse(ev.data) : null; } catch { msg = null; }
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
      if (ev?.code === 4429 && s !== this.linked && (this.state === 'searching' || this.state === 'waiting')) {
        this.crowdedPorts.add(port);
        this.note = `The helper on port ${port} turned this page away because other connections are waiting on it (other game tabs, or another program on this computer). The page tries again.`;
        try { this.onChange(); } catch { /* drawn on the next change */ }
        this._retryPort(port);
      }
      if (s === this.proving) {
        // it had our proof but never confirmed: this code is spent, make a new one
        this.proving = null;
        if (this.state === 'waiting') this._rotate('The pairing did not finish. Give your AI this new code.');
      }
      if (s === this.linked) {
        this.linked = null;
        this._failPending('The AI helper went away.');
        this._set('lost', 'The AI helper stopped (the AI client closed it or quit). Link again once your AI client is running.');
      } else this._helpersLeft();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  _message(s, msg) {
    if (!s.helper) {
      if (msg.t !== 'hello' || msg.app !== 'erafaber-helper') { this._closeSock(s, 4400, 'not an Erafaber helper'); return; }
      if (msg.v !== LINK_PROTOCOL) {
        this._closeSock(s, 4426, 'other protocol version', true);
        const v = Number.isInteger(msg.v) && msg.v > 0 && msg.v < 1000 ? ` (link protocol ${msg.v}, this page speaks ${LINK_PROTOCOL})` : '';
        this.note = `Something on port ${s.port} answered as an Erafaber helper of another version${v}: if it is your AI's helper, update it (or reload the game).`;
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
        if (!s.offered || !isNonce(msg.salt) || !isShare(msg.y) || !isTag(msg.mac)) { this._closeSock(s, 4400, 'unexpected prove'); return; }
        // one at a time: a real helper waits for our answer before it proves again
        if (s.proveBusy) { this._refuse(s, 4429, 'one prove at a time', `Something on port ${s.port} sent pairing proofs faster than a helper does, so the page stopped talking to it.`); return; }
        s.proveBusy = true;
        s.q(() => this._prove(s, msg));
        return;
      case 'codeRevoked':
        // Not authenticated: it may only make the page offer this connection a fresh run. The code
        // shown changes on this page's own clock, never because one connection asked.
        if (this.state !== 'waiting') return;
        if (++s.revokes > MAX_REVOKES) { this._refuse(s, 4429, 'too many revokes', `Something on port ${s.port} kept asking for new pairing runs, so the page stopped talking to it.`); return; }
        if (this.proving) return;
        if (this.now() - this.codeAt >= this.codeTtlMs) { this._codeExpired(); return; }
        if (msg.reason === 'guesses') this._set('waiting', `The helper on port ${s.port} says too many wrong codes were tried: it takes codes again in a minute. The code has not changed.`);
        this._offer(s);
        return;
      default:
        // 'paired' and 'tool' only count sealed, after both sides proved the code
        this._closeSock(s, 4400, 'unknown message');
    }
  }

  /** A helper's CPace share and tag: if it used our code, prove back and wait for its sealed 'paired'. */
  async _prove(s, msg) {
    try {
      const pake = s.pake;
      if (this.state !== 'waiting' || !pake || msg.salt !== s.salt || s.offerCode !== this.code || this.proving || this.linked) {
        // an answer to an older run, or another helper is finishing: no guess was tested
        this._send(s, { t: 'nack' });
        return;
      }
      s.pake = null;                       // a run is used once
      let keys = null;
      try { keys = await pake.finish(msg.y); } catch { keys = null; }
      if (s.closed) return;
      const good = !!keys && macEquals(msg.mac, keys.helperMac);
      if (good && this.state === 'waiting' && s.offerCode === this.code && !this.proving && !this.linked) {
        this.proving = s;
        s.chan = keys.channel('tab');
        this._send(s, { t: 'proof', mac: keys.tabMac });
        clearTimeout(s.timer);
        s.timer = setTimeout(() => {
          if (this.proving !== s) return;
          this._closeSock(s, 4408, 'no confirmation', true);
          this.proving = null;
          if (this.state === 'waiting') this._rotate('The pairing did not finish. Give your AI this new code.');
          this._helpersLeft();
        }, CONFIRM_TIMEOUT_MS);
        return;
      }
      this._send(s, { t: 'nack' });
      // counted per port for the whole search: reconnecting does not buy more guesses
      const wrong = good ? 0 : (this.wrongByPort.get(s.port) || 0) + 1;
      if (!good) this.wrongByPort.set(s.port, wrong);
      if (wrong >= MAX_WRONG_PROOFS) {
        this._refuse(s, 4429, 'too many wrong proofs', `The helper on port ${s.port} tried ${MAX_WRONG_PROOFS} wrong codes, so the page stopped talking to it. Check the code and click "Link again".`);
        return;
      }
      if (this.state === 'waiting' && !s.closed) this._offer(s);   // a fresh run for the next try
    } finally { s.proveBusy = false; }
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
        try { this.lastPort?.set(s.port); } catch { /* not kept */ }
        this.code = null;
        this.client = typeof msg.client === 'string' ? msg.client.slice(0, 60) : null;
        this.lastCall = null;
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
    // what the player sees by the AI linked button: the last tool the AI used, and when its answer went
    // back (answeredAt, set by _answered; until then the call is in flight)
    const shown = this.lastCall = { name: msg.name, at: this.now() };
    try { this.onCall?.(this.lastCall); } catch { /* drawn on the next change */ }
    if (this.pending.size >= MAX_PENDING) { this._answered(shown); this._reply(s, msg.id, { ok: false, error: `Too many calls at once (at most ${MAX_PENDING} waiting for the game's answers): nothing was sent. Try again in about a second (wait 1.0 s), once some are answered.` }); return; }
    const hostId = `ai:${++this._n}`;
    const call = { t: 'tool', id: hostId, name: msg.name, args: msg.args ?? {} };
    if (JSON.stringify(call).length > HOST_MAX_CHARS) {
      this._answered(shown);
      this._reply(s, msg.id, { ok: false, error: `This call is too large for the game's connection (at most ${HOST_MAX_CHARS} characters): split it into smaller calls.` });
      return;
    }
    // registered before sending: a host may answer synchronously
    const timer = setTimeout(() => {
      if (!this.pending.delete(hostId)) return;
      this._answered(shown);
      this._reply(s, msg.id, { ok: false, error: `The game tab did not answer within ${this.hostTimeoutMs / 1000} s. If the call changes your land it may still be applied: check (get_land) before sending it again.` });
    }, this.hostTimeoutMs);
    this.pending.set(hostId, { sock: s, id: msg.id, timer, shown });
    if (!this.send(call)) {
      clearTimeout(timer);
      this.pending.delete(hostId);
      this._answered(shown);
      let why = null;
      try { why = this.unavailable(); } catch { why = null; }
      this._reply(s, msg.id, { ok: false, error: why || 'The game tab is not connected to its world right now (it may be starting or reconnecting): nothing was sent. Try again in a few seconds.' });
    }
  }

  /** A toolResult from the game host (Net handler). → true when it answered one of our calls. */
  onToolResult(msg) {
    const p = isObj(msg) ? this.pending.get(msg.id) : null;
    if (!p) return false;
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    this._answered(p.shown);
    if (p.sock === this.linked) this._reply(p.sock, p.id, msg.ok ? { ok: true, result: msg.result ?? null } : { ok: false, error: String(msg.error || 'The game refused the call.') });
    return true;
  }

  /** The game connection dropped: calls in flight will get no answer. */
  hostDown() { this._failPending('The game tab\'s connection to its world was closed and is being made again while this call was in flight (the World changed in the tab, or the tab reconnects). If the call changes your land it may still be applied: check (get_land) in a few seconds, then send it again if needed.'); }

  _failPending(error) {
    for (const [hid, p] of [...this.pending]) {
      clearTimeout(p.timer);
      this.pending.delete(hid);
      this._answered(p.shown);
      this._reply(p.sock, p.id, { ok: false, error });
    }
  }

  /** The answer to the call `shown` (a lastCall) goes back now: the indicator counts from here, if it is still the last call. */
  _answered(shown) {
    if (!shown || shown !== this.lastCall || Number.isFinite(shown.answeredAt)) return;
    this.lastCall = { ...shown, answeredAt: this.now() };
    try { this.onCall?.(this.lastCall); } catch { /* drawn on the next change */ }
  }
}
