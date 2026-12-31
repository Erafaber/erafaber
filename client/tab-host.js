// The World this browser keeps alone: a module Web Worker of the page (client/transport.js TabHost) around the World's own module, which the
// configuration names (SITE.world.module) and this file knows only by what it is handed and gives back.
//
// Here is what belongs to the browser and the page:
// - one tab at a time keeps the World: this worker holds a Web Lock for its whole life. A second tab is told 'busy' and waits; when the first closes it goes on from what is saved;
// - the player's key (client/identity.js signAs) signs for the World, and never leaves that module;
// - the join of SPEC.md ("WebSocket protocol"): hello with a nonce, a signed join, and the limits for sizes and rates (net/limits.js DEFAULT_LIMITS). A page is answered by this worker alone, but its messages
//   come partly from the player's AI, so they are bounded all the same;
// - the storage: texts by name in an IndexedDB database of its own (client/site.js TAB_DB). A put is answered when its transaction is complete, and not before: the World shows nothing that is not saved.
//
// A World that several people share (SITE.world.shared, the pin of that World): the same worker, module and page, and here besides what belongs to the network, which the World's module is handed and does not know:
// - one WebSocket, to /relay on the page's own origin and nowhere else, whatever relays the site lists: its class and its address;
// - the players' rooms (client/relay-link.js): sealed, signed by the player's key, over a WebSocket of the class it is given, which is that one connection.
//
// Page → worker: {k:'start', hostId} | {k:'open', c} | {k:'recv', c, data} | {k:'close', c} | {k:'stats', id} | {k:'again', id}: the player takes his land back from another computer | {k:'stall', id, ms} (test hook: blocks the worker for ms)
// Worker → page: {k:'up'}: it runs | {k:'busy'} | {k:'ready', created} | {k:'error', message} | {k:'world', info} | {k:'msg', c, data (JSON text)} | {k:'close', c, code, reason} | {k:'reply', id, value}
//   {k:'waiting', calls} | {k:'waiting', calls, c, taken}: how many calls of the page no block has answered yet, and how many 'recv' of connection c this worker has looked at
//   info: {making: null or {height, of}: how far the World is made, warn: what the player must do something about or '', note: said once, or '', shared: null, or of a shared World what it tells of itself {away, coming, elsewhere, land, others, share}}
import { REMOVED_RTC, noWebRTC } from './no-webrtc.js';   // first: no WebRTC in this worker either
import { createAuth } from '../net/auth.js';
import { DEFAULT_LIMITS as L, retryWait } from '../net/limits.js';
import { signAs, storedPublicKey } from './identity.js';
import { SHARED, TAB_DB, TAB_TEXTS as STORE } from './site.js';
import { SITE } from './site-config.js';

const LOCK = 'erafaber:tab-world';
const post = (m) => self.postMessage(m);
const now = () => performance.now() / 1000;
let started = false, hostId = '', pub = null, world = null, joined = null, openedMs = 0;
const conns = new Map();   // the page's connection number -> what is known of it
const joins = [];          // seconds of the last joins (each sends the whole World)
const bucket = { at: 0, tokens: L.toolBurst };
const info = { making: null, note: '', shared: null, warn: '' };
let calls = 0;             // of the page, that no block has answered yet
const auth = createAuth();

self.onmessage = (ev) => {
  const m = ev.data;
  if (!m || typeof m !== 'object') return;
  try {
    switch (m.k) {
      case 'start': if (!started) { started = true; post({ k: 'up' }); hostId = String(m.hostId); start().catch(fatal); } break;
      case 'open': open(m.c); break;
      case 'recv': { const c = conns.get(m.c); if (c) try { c.taken++; receive(c, typeof m.data === 'string' ? m.data : ''); } finally { post({ c: c.n, calls, k: 'waiting', taken: c.taken }); } break; }
      case 'close': { const c = conns.get(m.c); if (c) gone(c); break; }
      case 'stats': post({ k: 'reply', id: m.id, value: { ...(world ? world.stats() : {}), openedMs, webrtc: { removed: REMOVED_RTC, gone: noWebRTC() } } }); break;
      case 'again': world?.again?.(); post({ k: 'reply', id: m.id, value: !!world }); break;
      case 'stall': {
        const until = performance.now() + Math.min(120000, Math.max(0, Number(m.ms) || 0));
        while (performance.now() < until) { /* busy */ }
        post({ k: 'reply', id: m.id, value: true });
        break;
      }
    }
  } catch (err) {
    console.error('tab host:', err);
  }
};

function fatal(err) { post({ k: 'error', message: String(err?.message || err) }); }

// ---------- one tab at a time ----------

/** Resolves once this worker alone keeps the World (it waits while another tab does). */
function hold() {
  if (!self.navigator?.locks?.request) throw new Error('This browser cannot tell whether another tab has your World open (it offers no Web Locks here), so the World is not opened.');
  return new Promise((resolve, reject) => {
    const mine = () => { resolve(); return new Promise(() => {}); };   // held until the worker ends
    navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
      if (lock) return mine();
      post({ k: 'busy' });
      navigator.locks.request(LOCK, mine).catch(reject);
      return undefined;
    }).catch(reject);
  });
}

// ---------- the storage ----------

let db = null;
/** The database, opened again when the browser closed it. */
function database() {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(TAB_DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => { const d = req.result; d.onclose = () => { db = null; }; d.onversionchange = () => { d.close(); db = null; }; resolve(d); };
    req.onerror = () => { db = null; reject(req.error); };
  });
  return db;
}
/** fn on the store in a transaction of its own; resolves with its request's result when the transaction is complete. 'strict': the browser says so only when the disk has it. */
async function run(mode, fn, again = true) {
  const d = await database();
  let tx;
  try { tx = d.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); } catch (err) { db = null; if (again) return run(mode, fn, false); throw err; }
  return new Promise((resolve, reject) => {
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error || new Error('the write was aborted'));
    tx.onerror = () => { /* onabort follows */ };
  });
}
const storage = {
  get: (name) => run('readonly', (s) => s.get(name)),
  put: (name, text) => run('readwrite', (s) => s.put(text, name)).then(() => {}),
  delete: (name) => run('readwrite', (s) => s.delete(name)).then(() => {}),
  list: (prefix) => run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
};

// ---------- a shared World: the relay and the players' rooms ----------

async function sharedParts() {
  const { sharedRooms, siteWork, workerSolver } = await import('./relay-link.js');
  const at = new URL('/relay', self.location.href), url = `${at.protocol === 'https:' ? 'wss' : 'ws'}://${at.host}/relay`, text = new TextEncoder();
  // what goes into the rooms is signed by the player's key in this browser, as every order is
  const rooms = sharedRooms({ limits: siteWork(SITE), sign: (pub, bytes) => signAs(pub, typeof bytes === 'string' ? text.encode(bytes) : bytes), solveWork: workerSolver() });
  return { pin: SHARED, rooms, socket: { WebSocket: self.WebSocket, url } };
}

// ---------- start ----------

const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

async function start() {
  if (!SITE.world?.module || !SITE.world.data) throw new Error('This site has no World of its own.');
  if (!globalThis.indexedDB) throw new Error('This browser does not offer IndexedDB here, so the World cannot be saved (private windows of some browsers do this).');
  await hold();
  const from = performance.now();
  pub = await storedPublicKey();   // read now: another tab may have changed it while this one waited
  if (!pub) throw new Error('This browser has no key now. Reload the page.');
  const at = (path) => new URL(path, import.meta.url).href;
  const [{ openWorld }, data] = await Promise.all([import(at(SITE.world.module)), fetch(at(SITE.world.data)).then((r) => { if (!r.ok) throw new Error(`The World's programs could not be loaded (${r.status}). Reload the page.`); return r.json(); })]);
  const text = new TextEncoder(), shared = SHARED ? { shared: await sharedParts() } : {};
  world = await openWorld({
    ...shared,
    me: { pub, sign: (what) => signAs(pub, text.encode(what)) },
    data, storage, tell,
    clock: () => Date.now(),
    timers: { clearTimeout: (h) => clearTimeout(h), setTimeout: (fn, ms) => setTimeout(fn, ms) },
    random: () => Math.random(),
    seed: () => hex(32),
    stopwatch: () => performance.now(),   // the World's seconds go by this one while the page is open: a clock that is set does not move them
    post: (m) => { if (joined) say(joined, m); },
    log: (err) => console.error('tab host: the saved World could not be opened:', err),
  });
  openedMs = performance.now() - from;
  // the browser may clear what a site saved when the disk is full, unless it is asked to keep it
  navigator.storage?.persist?.().catch(() => {});
  post({ k: 'ready', created: info.making !== null });
}

/** What the World tells of itself: it is being made, it is made, something the player must know. */
function tell(e) {
  if (e.type === 'waiting') { calls = e.calls; post({ calls, k: 'waiting' }); return; }
  if (e.type === 'making') info.making = { height: e.height, of: e.of };
  else if (e.type === 'made') info.making = null;
  else if (e.type === 'warn') info.warn = e.text;
  else if (e.type === 'aside') info.note = e.text;
  else if (e.type === 'shared') { const { type, ...what } = e; info.shared = what; }
  post({ k: 'world', info: { ...info } });
}

// ---------- the page's connections (SPEC.md, "WebSocket protocol") ----------

const say = (c, m) => { if (!c.closing) post({ k: 'msg', c: c.n, data: JSON.stringify(m) }); };

function open(n) {
  if (!world) return;   // the page opens connections only after 'ready'
  const c = { closing: false, count: 0, from: now(), joining: false, n, nonce: auth.newNonce((buf) => crypto.getRandomValues(buf)), taken: 0 };
  conns.set(n, c);
  c.timer = setTimeout(() => { if (joined !== c && !c.joining) close(c, 1008, 'join timeout'); }, L.joinTimeoutS * 1000);
  say(c, { t: 'hello', nonce: c.nonce });
}
function gone(c) {
  c.closing = true;
  clearTimeout(c.timer);
  conns.delete(c.n);
  if (joined === c) { joined = null; world.leave(); }
}
function close(c, code, reason) {
  if (c.closing) return;
  gone(c);
  post({ k: 'close', c: c.n, code, reason });
}
function refuse(c, message, code, reason) { say(c, { t: 'error', message }); close(c, code, reason); }

function receive(c, data) {
  if (c.closing) return;
  const at = now();
  if (at - c.from >= 1) { c.from = at; c.count = 0; }
  c.count++;
  if (c.count > L.floodPerSecond) { close(c, 1008, 'too many messages'); return; }
  if (c.count > L.maxMsgPerSecond) return;
  // only a tool call may be long (an AI's place_parts through the page, client/ai-link.js)
  const long = data.length > L.maxMessageChars;
  if (long && (data.length > L.maxToolMessageChars || !data.startsWith('{"t":"tool"'))) { close(c, 1009, 'message too big'); return; }
  let m;
  try { m = JSON.parse(data); } catch { say(c, { t: 'error', message: 'Invalid message.' }); return; }
  if (long && m?.t !== 'tool') { close(c, 1009, 'message too big'); return; }   // it began as a tool call and is none: a later "t" wins
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return;
  if (m.t === 'join') { join(c, m).catch((err) => { console.error('tab host: join', err); refuse(c, 'Could not join.', 1011, 'join error'); }); return; }
  if (joined !== c) { if (!c.joining) say(c, { t: 'error', message: 'Send join first.' }); return; }
  if (m.t === 'tool') {
    const wait = takeTool(at);
    if (wait > 0) {
      const w = retryWait(wait);
      say(c, { t: 'toolResult', id: m.id ?? null, ok: false, error: `Rate limit: at most ${L.toolsPerSecond} tool calls per second (${L.toolBurst} at once). Nothing was done: wait ${w.text}, then send it again (fewer, larger calls are better: place_parts takes up to 200 parts).` });
      return;
    }
  }
  world.take(m);
}

/** One call from the player's tool bucket: 0 (taken), or the ms until there is one again. */
function takeTool(at) {
  bucket.tokens = Math.min(L.toolBurst, bucket.tokens + Math.max(0, at - bucket.at) * L.toolsPerSecond);
  bucket.at = at;
  if (bucket.tokens < 1) return Math.max(1, Math.ceil(((1 - bucket.tokens) / L.toolsPerSecond) * 1000));
  bucket.tokens -= 1;
  return 0;
}

async function join(c, m) {
  if (joined === c || c.joining) return;
  c.joining = true;
  try {
    const nonce = c.nonce;
    c.nonce = null;   // one join a nonce
    const at = now();
    while (joins.length && at - joins[0] >= 60) joins.shift();
    if (joins.length >= L.joinsPerMinutePerKey) { refuse(c, 'Too many connections in a row. Retrying shortly...', 1013, 'too many joins'); return; }
    if (m.host !== hostId) { refuse(c, 'This World does not answer to the address you used.', 1008, 'wrong host'); return; }
    const ok = nonce !== null && await auth.verifyJoin({ pub: m.pub, sig: m.sig, nonce, hostId });
    if (c.closing) return;
    if (!ok) { refuse(c, 'Could not verify your identity. Reload the page to try again.', 1008, 'bad identity'); return; }
    if (m.pub !== pub) { refuse(c, 'Your key changed in another tab. Reload the page.', 1008, 'another key'); return; }
    joins.push(at);
    const old = joined;
    joined = c;
    if (old) { say(old, { t: 'error', message: 'You joined from another tab; this connection was closed.' }); close(old, 4000, 'replaced'); }
    world.join(typeof m.name === 'string' ? m.name : '');
  } finally {
    c.joining = false;
  }
}
