// client/tab-host.js itself in Node: the host that the page of the World talks to, with the World behind it, for the tests of the host (test/host.test.js) and of what a player's AI reaches through a page (test/helper.test.js, test/real/helper.test.js).
// The file runs as it is; what it finds in a browser is given to it here: a worker's `self`, a Web Lock, an IndexedDB in memory, the player's key (in the place of client/identity.js), what the site is built for (client/site-config.js), and a clock that
// moves only when H.run(ms) is called. Each host has its own of all of these, so several stand side by side. The scenarios of scripts/verify have the same file in real browsers.
//
//   const H = await tabHost({ data, openWorld, wait, shared, hostId })     data: a World's (blockchain/test/tab-lib.js QUICK when not given); openWorld: another World in the place of blockchain/tab/world.js; wait: false: not until it is ready
//     H.pub, H.sign(text): the player's key; H.secret: its private half, as nobody but identity.js should ever see it
//     H.out: all the worker said to its page (of a connection that H.open did not make: here alone); H.faults: what it wrote to the console; H.post(m): the page to the worker; H.run(ms): its time goes by
//     H.handed: what the World was opened with (blockchain/tab/world.js, openWorld); H.world: what it gave back
//   const c = H.open()     a connection of the page: c.msgs, c.of(t), c.last(t), c.errors(), c.closed ({code, reason} or null), c.send(message or text)
//   await H.join(c, name)     joins as client/net.js does, and waits until the host took it (H.joined: the names) or closed the connection; await H.proof(c, name, more): that join, not sent; more: fields that differ
//   const p = await playing(name)     a host whose player has joined and holds a land that has begun: {H, conn, plotId}
//   const t = await pageTab(name, { track })     the same as the page's AI link has it (client/ai-link.js): t.send(m) is what the link sends with, t.link the link its answers go to, t.toHost and t.fromHost what went each way; its clock goes on
//                     beside the timers of the test, PACE times as fast, until t.stop(). track: with a SimClock, its track
import { registerHooks } from 'node:module';
import { quickCrypto, quickSig } from '../../blockchain/test/keepers-bench.js';
import { Clock, settle } from '../../blockchain/test/keepers-sim.js';
import { QUICK } from '../../blockchain/test/tab-lib.js';
import { openWorld as itsWorld } from '../../blockchain/tab/world.js';
import { joinText, toHex } from '../../net/auth.js';

const HOSTS = new Map(), HOST = /[?]host=(\d+)$/, WORLD = 'the-world-of-this-test'; let count = 0;
globalThis[Symbol.for('erafaber.test.hosts')] = HOSTS;
const mine = (n) => `globalThis[Symbol.for('erafaber.test.hosts')].get(${n})`;
/** What client/tab-host.js takes of a browser: each name stands for this host's own. */
const NAMES = ['Date', 'IDBKeyRange', 'clearTimeout', 'console', 'fetch', 'globalThis', 'indexedDB', 'navigator', 'performance', 'self', 'setTimeout'];

registerHooks({
  resolve(spec, context, next) {
    const n = HOST.exec(context.parentURL ?? '')?.[1]; if (n === undefined) return next(spec, context); if (spec === 'a-browser') return { shortCircuit: true, url: `test-browser:${n}` };
    if (spec.endsWith('/' + WORLD + '.js')) return { shortCircuit: true, url: `test-world:${n}` };
    const r = next(spec, context); return /\/client\/(identity|site|site-config)\.js$/.test(r.url) ? { ...r, url: `${r.url}?host=${n}` } : r;
  },
  load(url, context, next) {
    const world = /^test-world:(\d+)$/.exec(url); if (world) return { format: 'module', shortCircuit: true, source: `export const openWorld = (o) => ${mine(world[1])}.openWorld(o);` };
    const browser = /^test-browser:(\d+)$/.exec(url); if (browser) return { format: 'module', shortCircuit: true, source: `const its = ${mine(browser[1])}.browser; ${NAMES.map((x) => `const its_${x} = its.${x}; export { its_${x} as ${x} };`).join(' ')}` };
    const n = HOST.exec(url)?.[1]; if (n === undefined) return next(url, context); const is = (f) => url.includes(`/client/${f}.js?`);
    if (is('site-config')) return { format: 'module', shortCircuit: true, source: `export const SITE = ${mine(n)}.site;` };
    if (is('identity')) return { format: 'module', shortCircuit: true, source: `const H = ${mine(n)}; export const storedPublicKey = async () => H.pub, signAs = async (pub, bytes) => { if (pub !== H.pub) throw new Error('another key'); return H.signBytes(bytes); };` };
    const r = next(url.replace(HOST, ''), context); return is('tab-host') ? { ...r, source: `import { ${NAMES.join(', ')} } from 'a-browser'; ` + String(r.source) } : r;
  },
});

/** As much of IndexedDB as the host uses: one store of texts by name; a transaction is complete after its request. */
function memoryDb(all) {
  const later = (fn) => queueMicrotask(fn), request = (tx, make) => { const req = {}; later(() => { req.result = make(); req.onsuccess?.(); later(() => tx.oncomplete?.()); }); return req; };
  const store = (tx) => ({ delete: (k) => request(tx, () => { all.delete(k); }), get: (k) => request(tx, () => all.get(k)), getAllKeys: ({ from, to }) => request(tx, () => [...all.keys()].filter((k) => k >= from && k <= to).sort()), put: (v, k) => request(tx, () => { all.set(k, v); }) });
  const db = { close() {}, createObjectStore() {}, transaction() { const tx = { objectStore: () => store(tx) }; return tx; } };
  return { open() { const req = { result: db }; later(() => { req.onupgradeneeded?.(); req.onsuccess?.(); }); return req; } };
}

export async function tabHost({ data = QUICK, hostId = 'local:tab', openWorld = (o) => itsWorld({ ...o, crypto: quickCrypto, me: { pub: o.me.pub, sign: async (text) => quickSig(o.me.pub, text) } }), shared, wait = true } = {}) {
  const n = ++count, clock = new Clock(), { subtle } = globalThis.crypto, pair = await subtle.generateKey('Ed25519', true, ['sign', 'verify']), hex = (b) => toHex(new Uint8Array(b)), from = clock.now, conns = new Map(), text = new TextEncoder();
  const signBytes = async (bytes) => hex(await subtle.sign('Ed25519', pair.privateKey, bytes)), said = (...a) => { H.faults.push(a.map((x) => String(x?.stack ?? x)).join(' ')); };
  const self = { WebSocket: class { constructor(url) { this.url = url; } }, location: { href: 'https://play.example/tab-host.js' }, navigator: { locks: { request: async (name, options, fn) => { (fn ?? options)({ name }); } } }, onmessage: null, postMessage: (m) => heard(JSON.parse(JSON.stringify(m))) };
  const db = memoryDb(new Map()), H = {
    browser: { globalThis: { indexedDB: db }, Date: { now: () => clock.now }, IDBKeyRange: { bound: (from, to) => ({ from, to }) }, console: { ...console, error: said }, fetch: async () => ({ json: async () => data, ok: true }), indexedDB: db, navigator: self.navigator, performance: { now: () => clock.now - from }, self, ...clock.timers },
    clock, faults: [], handed: null, hostId, joined: [], openWorld: async (o) => { H.handed = o; const world = await openWorld(o), join = world.join.bind(world); world.join = (name) => { H.joined.push(name); join(name); }; H.world = world; return world; }, out: [], world: null, pub: hex(await subtle.exportKey('raw', pair.publicKey)), secret: hex(await subtle.exportKey('pkcs8', pair.privateKey)).slice(-64), sign: (what) => signBytes(text.encode(what)), signBytes,
    site: { mode: 'chain', relayWork: { bits: 8 }, relays: { own: [], reserve: [] }, world: { data: `./${WORLD}.json`, module: `./${WORLD}.js`, ...(shared ? { shared } : {}) } },
    post: (m) => self.onmessage({ data: m }), run: (ms) => clock.run(ms),
    /** Until `is` says so, in its time or without it (a signature is checked in no time of its own). */
    async until(is, most = 60000) { const end = clock.now + most; for (let i = 0; !is(); i++) { if (clock.now > end) throw new Error('not within ' + most / 1000 + ' s: ' + is + (H.faults.length ? '\n' + H.faults.join('\n') : '')); await settle(); await new Promise((r) => setImmediate(r)); if (i > 20) await clock.run(50); } },
    open() { const c = { closed: null, msgs: [], n: conns.size + 1, onMessage: null }; Object.assign(c, { errors: () => c.of('error').map((m) => m.message), last: (t) => c.of(t).at(-1), of: (t) => c.msgs.filter((m) => m.t === t), send: (m) => H.post({ c: c.n, data: typeof m === 'string' ? m : JSON.stringify(m), k: 'recv' }) }); conns.set(c.n, c); H.post({ c: c.n, k: 'open' }); return c; },
    proof: async (c, name = 'Ada', more = {}) => ({ host: hostId, name, pub: H.pub, sig: await H.sign(joinText(hostId, c.msgs[0].nonce)), t: 'join', ...more }),
    // The signature is checked in real time, and the clock stands still meanwhile: how busy the computer is must not decide in which second of the World a join falls (the bounds of a connection go by the second).
    async join(c, name) { const n = H.joined.length, most = performance.now() + 30000; c.send(await H.proof(c, name)); while (c.closed === null && H.joined.length === n) { if (performance.now() > most) throw new Error('the join was not answered' + (H.faults.length ? '\n' + H.faults.join('\n') : '')); await new Promise((r) => setImmediate(r)); } },
  };
  function heard(m) { H.out.push(m); const c = conns.get(m.c); if (c === undefined) return; if (m.k === 'msg') { const x = JSON.parse(m.data); c.msgs.push(x); c.onMessage?.(x); } else if (m.k === 'close') c.closed = { code: m.code, reason: m.reason }; }
  HOSTS.set(n, H); await import(`../../client/tab-host.js?host=${n}`); H.post({ hostId, k: 'start' });
  if (wait) await H.until(() => H.out.some((m) => m.k === 'ready' || m.k === 'error')); return H;
}

/** The World's milliseconds to one of the test's: a call that waits for a block is answered in a moment. */
const PACE = 10;
export async function pageTab(name, { track = (p) => p } = {}) {
  const { H, conn, plotId } = await playing(name), t = { H, fromHost: [], link: null, plotId, toHost: [], send(m) { t.toHost.push(m); conn.send(m); return true; } }; let busy = false;
  conn.onMessage = (m) => { t.fromHost.push(m); if (m.t === 'toolResult') t.link?.onToolResult(m); };
  const each = setInterval(() => { if (busy) return; busy = true; track(H.run(20 * PACE).finally(() => { busy = false; })); }, 20); t.stop = () => clearInterval(each); return t;
}

/** A player at his page: his host, the connection he joined over, and his land, begun. */
export async function playing(name = 'Ada', options = {}) {
  const H = await tabHost(options), conn = H.open(); await H.join(conn, name); await H.until(() => { const { plotId } = conn.last('welcome')?.you ?? {}; return Number.isInteger(plotId) && H.world.player.seat.page.world.reader.begun(plotId); }); return { H, conn, plotId: conn.last('welcome').you.plotId };
}
