// The in-tab host: a module Web Worker that runs a World and a GameHost for the page that
// started it (client/transport.js LocalHost / LocalTransport). docs/plan/stage2.md "Transports".
//
// - One tab hosts a given world at a time: the worker holds the Web Lock
//   "erafaber:world:<id>" for its whole life (released by the browser when the tab or worker
//   goes away). If another tab holds it, the worker reports 'busy' and waits in the lock queue:
//   when that tab closes, this one takes over by itself. Without the Web Locks API it falls
//   back to a BroadcastChannel handshake.
// - Time: the worker owns real time. A timer measures real elapsed time and runs the ticks that
//   are due, as many as the elapsed time asks for (bounded: at most MAX_BACKLOG_TICKS are kept;
//   a longer stop, such as a sleeping laptop, counts as a pause). A hidden or throttled tab
//   falls behind and catches up: the work is cut into slices of at most SLICE_MS, with a yield
//   between slices so page messages (orders, saves) are handled in between. The world only
//   ever sees whole fixed ticks (GameHost.advance).
// - Saves: client/idb-storage.js (latest text in memory, atomic single-writer writes to
//   IndexedDB). Every SAVE_EVERY_MS, and whenever the page asks (hidden, closing, reload).
//
// Page → worker: {k:'start', worldId, hostId} | {k:'open', c} | {k:'recv', c, data} | {k:'close', c}
//   | {k:'save', id} | {k:'stats', id} | {k:'stall', id, ms} (test hook: blocks the worker for ms)
// Worker → page: {k:'busy'} | {k:'ready', tick, created} | {k:'error', message} | {k:'saveError', message}
//   | {k:'msg', c, data (JSON text)} | {k:'close', c, code, reason} | {k:'reply', id, value}
import { CONFIG } from '../sim/config.js';
import { World } from '../sim/world.js';
import { GameHost } from '../sim/host.js';
import { createAuth } from '../sim/auth.js';
import { openIdbStorage } from './idb-storage.js';

const TICK_MS = 1000 / CONFIG.TICK_HZ;
const MAX_BACKLOG_TICKS = 10 * 60 * CONFIG.TICK_HZ;   // 10 game minutes of catch-up at most
const SLICE_MS = 12;            // work per slice while catching up, then yield
const CATCHUP_CHUNK = CONFIG.TICK_HZ;   // ticks per advance() while behind (one state frame per game second)
const SAVE_EVERY_MS = 5000;

const post = (m) => self.postMessage(m);
let started = false;
let world = null, host = null, storage = null;
const conns = new Map();   // page connection number -> GameHost connection id
const stats = { behind: 0, dropped: 0, maxSliceMs: 0, slices: 0, catchUpTicks: 0, saves: 0, saveErrors: 0, lastSaveMs: 0 };

self.onmessage = (ev) => {
  const m = ev.data;
  if (!m || typeof m !== 'object') return;
  try {
    switch (m.k) {
      case 'start': if (!started) { started = true; start(m).catch(fatal); } break;
      case 'open': openConn(m.c); break;
      case 'recv': {
        const id = conns.get(m.c);
        if (id === undefined || !host) return;
        const p = host.receive(id, typeof m.data === 'string' ? m.data : '');
        if (p) p.catch((err) => console.error('join error', err));
        break;
      }
      case 'close': {
        const id = conns.get(m.c);
        conns.delete(m.c);
        if (id !== undefined) host?.closed(id);
        break;
      }
      case 'save': saveNow().then((ok) => post({ k: 'reply', id: m.id, value: ok })); break;
      case 'stall': {
        // test hook: blocks this worker like a frozen or heavily throttled tab would, up to 2 min
        const until = performance.now() + Math.min(120000, Math.max(0, Number(m.ms) || 0));
        while (performance.now() < until) { /* busy */ }
        post({ k: 'reply', id: m.id, value: true });
        break;
      }
      case 'stats': post({ k: 'reply', id: m.id, value: { tick: world?.tickCount ?? null, time: world?.time ?? null, ...stats, players: host?.playerCount ?? 0 } }); break;
    }
  } catch (err) {
    console.error('host worker:', err);
  }
};

function fatal(err) {
  post({ k: 'error', message: String(err?.message || err) });
}

// Messages go to the page as JSON text, exactly what a WebSocket carries (a structured clone
// would fail on the functions in RULES and keep fields JSON drops). A broadcast hands the same
// object to every connection: serialize it once.
const wire = new WeakMap();
const encode = (msg) => {
  let data = wire.get(msg);
  if (data === undefined) { data = JSON.stringify(msg); wire.set(msg, data); }
  return data;
};

function openConn(c) {
  if (!host) return;   // the page opens connections only after 'ready'
  let id = null;
  id = host.open({
    send: (msg) => post({ k: 'msg', c, data: encode(msg) }),
    close: (code, reason) => {
      post({ k: 'close', c, code, reason });
      conns.delete(c);
      queueMicrotask(() => host.closed(id));
    },
  });
  conns.set(c, id);
}

// ---------- one host per world ----------

/** Resolves once this worker is the only host of the world (waits while another tab is). */
function holdWorld(worldId) {
  const name = `erafaber:world:${worldId}`;
  if (self.navigator?.locks?.request) {
    return new Promise((resolve, reject) => {
      let waiting = false;
      const hold = () => { resolve(); return new Promise(() => {}); };   // held until the worker ends
      navigator.locks.request(name, { ifAvailable: true }, (lock) => {
        if (lock) return hold();
        waiting = true;
        post({ k: 'busy' });
        navigator.locks.request(name, hold).catch(reject);
        return undefined;
      }).catch((err) => { if (!waiting) reject(err); });
    });
  }
  // fallback: ask on a BroadcastChannel whether another tab hosts it; ask again until nobody answers
  return new Promise((resolve) => {
    const ch = new BroadcastChannel(name);
    let answered = false, hosting = false;
    ch.onmessage = (e) => {
      if (e.data === 'who' && hosting) ch.postMessage('here');
      else if (e.data === 'here') answered = true;
    };
    const ask = () => {
      answered = false;
      ch.postMessage('who');
      setTimeout(() => {
        if (answered) { post({ k: 'busy' }); setTimeout(ask, 1000); return; }
        hosting = true;
        resolve();
      }, 300);
    };
    ask();
  });
}

// ---------- start ----------

const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

async function start({ worldId, hostId }) {
  if (typeof worldId !== 'string' || !/^[0-9a-f]{8,64}$/.test(worldId)) throw new Error('bad world id');
  if (hostId !== `local:${worldId}`) throw new Error('bad host id');
  if (!globalThis.indexedDB) throw new Error('This browser does not offer IndexedDB here, so the world cannot be saved (private windows of some browsers do this).');
  await holdWorld(worldId);
  storage = await openIdbStorage(`world:${worldId}`);
  world = new World({ storage, newSecret: () => hex(16) });
  const loaded = world.load();
  // nobody is connected to a host that just started: players saved as online go offline now
  for (const p of [...world.players.values()]) if (p.online) world.setOnline(p.id, false);
  host = new GameHost({
    world,
    auth: createAuth(),
    hostIds: [hostId],
    random: (buf) => crypto.getRandomValues(buf),
    log: (...a) => console.error('[host]', ...a),
  });
  if (!loaded) await saveNow();   // the new world exists from now on, even if the tab closes at once
  startClock();
  setInterval(() => { saveNow(); }, SAVE_EVERY_MS);
  post({ k: 'ready', tick: world.tickCount, created: !loaded });
}

let saveChain = Promise.resolve();
/** world.save() and wait for IndexedDB; one at a time. → true when committed. */
function saveNow() {
  const p = saveChain.then(async () => {
    if (!world) return false;
    const t0 = performance.now();
    try {
      world.save();
      await storage.flush();
      stats.saves++;
      stats.lastSaveMs = Math.round(performance.now() - t0);
      return true;
    } catch (err) {
      stats.saveErrors++;
      post({ k: 'saveError', message: String(err?.message || err) });
      return false;
    }
  });
  saveChain = p.catch(() => {});
  return p;
}

// ---------- the clock ----------

function startClock() {
  let last = performance.now();
  let behind = 0;   // ticks due and not run yet (fractional)
  const yieldNow = (() => {
    // a zero-delay continuation (setTimeout(0) is clamped after a few nested calls)
    const ch = new MessageChannel();
    let fn = null;
    ch.port1.onmessage = () => { const f = fn; fn = null; f?.(); };
    return (f) => { fn = f; ch.port2.postMessage(0); };
  })();
  let timer = null;

  const pump = () => {
    timer = null;
    const now = performance.now();
    behind += (now - last) / TICK_MS;
    last = now;
    if (behind > MAX_BACKLOG_TICKS) { stats.dropped += Math.floor(behind - MAX_BACKLOG_TICKS); behind = MAX_BACKLOG_TICKS; }
    const t0 = performance.now();
    try {
      while (behind >= 1) {
        // on time: one tick per advance (one state frame per tick); behind: bigger steps
        const n = behind >= 2 ? Math.min(Math.floor(behind), CATCHUP_CHUNK) : 1;
        host.advance(n);
        behind -= n;
        if (n > 1) stats.catchUpTicks += n;
        if (performance.now() - t0 >= SLICE_MS) break;
      }
    } catch (err) {
      console.error('tick error', err);
      behind = 0;
    }
    const spent = performance.now() - t0;
    stats.slices++;
    if (spent > stats.maxSliceMs) stats.maxSliceMs = Math.round(spent * 10) / 10;
    stats.behind = Math.floor(behind);
    if (behind >= 1) yieldNow(pump);   // still behind: continue right after pending messages
    else timer = setTimeout(pump, Math.max(1, (1 - behind) * TICK_MS));
  };
  timer = setTimeout(pump, TICK_MS);
}
