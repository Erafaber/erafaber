// The cloud relay in the shape of scripts/dev-relay.mjs startDevRelay, so the protocol tests of
// test/real/relay.test.js run UNCHANGED against the Worker in local mode (test/real/cloud-shared.test.js
// runs that file in a child `node --test` with ERAFABER_RELAY_TEST=cloud, which makes it import this
// file instead of the dev relay). Each startDevRelay() is a relay of its own: a Durable Object of the Worker (a "test relay",
// /__test/relay/<name>, test mode only) with the limits the test gives on top of RELAY_LIMITS, the
// same defaults as the dev relay, behind the Worker's own bounds (cloud/relay-config.js CLOUD).
//
//   ERAFABER_CLOUD_URL=http://127.0.0.1:<port>   the Worker (cloud/dev.mjs startCloudDev({test: true}))
//
// What the dev relay gives synchronously (relay.core.counts, .authors, .sources; relay.connections;
// dropClients()) is read from the object at the moment of the call, with a synchronous request made
// by a helper thread (Atomics.wait), so a test sees the state the object has then.
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import net from 'node:net';

const BASE = process.env.ERAFABER_CLOUD_URL;
if (!BASE) throw new Error('cloud/test/relay-fixture.mjs: ERAFABER_CLOUD_URL is not set');
const WS_BASE = BASE.replace(/^http/, 'ws');

// ---------- a synchronous HTTP request, through a helper thread ----------

const HELPER = `
const { parentPort } = require('node:worker_threads');
parentPort.on('message', async ({ url, method, body, shared, port }) => {
  let out;
  try {
    const r = await fetch(url, { method, body });
    out = { status: r.status, text: await r.text() };
  } catch (err) { out = { status: 0, text: String(err && err.message || err) }; }
  port.postMessage(out);
  const flag = new Int32Array(shared);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
});`;
let helper = null;
function syncRequest(url, method = 'GET', body = undefined) {
  if (!helper) { helper = new Worker(HELPER, { eval: true }); helper.unref(); }
  const shared = new SharedArrayBuffer(4);
  const { port1, port2 } = new MessageChannel();
  helper.postMessage({ url, method, body, shared, port: port2 }, [port2]);
  const flag = new Int32Array(shared);
  if (Atomics.wait(flag, 0, 0, 15000) === 'timed-out') throw new Error(`no answer from ${url}`);
  const got = receiveMessageOnPort(port1);
  port1.close();
  if (!got || got.message.status !== 200) throw new Error(`${method} ${url}: ${got ? `${got.message.status} ${got.message.text}` : 'no answer'}`);
  return got.message.text;
}

// ---------- the relays ----------

/** A free port that nothing listens on: the dev relay's port, which tests reuse to restart "the same" relay. */
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const byPort = new Map();   // port -> relay name
let n = 0;

export async function startDevRelay({ port = 0, limits = {}, delayMs = 0, refuse = null, bounds = undefined } = {}) {
  let p = port, name = byPort.get(port);
  if (!name) {
    p = port || await freePort();
    name = `r${process.pid}x${++n}x${p}`;
    byPort.set(p, name);
  }
  const ctl = `${BASE}/__test/world/${name}`;
  const res = await fetch(ctl, { method: 'POST', body: JSON.stringify({ limits, delayMs, refuse, bounds }) });
  if (!res.ok) throw new Error((await res.text()).trim());
  const options = { delayMs, refuse };
  const state = () => JSON.parse(syncRequest(`${ctl}/state`));
  return {
    port: p,
    url: `${WS_BASE}/__test/relay/${name}`,
    options,
    name,
    /** What the dev relay's RelayCore shows the tests, read from the object now. */
    get core() {
      const s = state();
      return { counts: s.counts, authors: new Map(s.authors.map((k) => [k, true])), sources: new Map(s.sources.map((k) => [k, true])), sourceChecks: new Map(s.sourceChecks.map((k) => [k, true])), L: s.limits, state: s };
    },
    get connections() { return state().connections; },
    dropClients() { syncRequest(`${ctl}/drop`, 'POST', ''); },
    async close() {
      const r = await fetch(`${ctl}/close`, { method: 'POST' });
      if (!r.ok) throw new Error(await r.text());
    },
  };
}
