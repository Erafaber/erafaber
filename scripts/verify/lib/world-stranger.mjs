// A stranger of the World (the `one-world` scenario), in its own process: a key never registered on any
// chain that, in the World's open room, sends every `everyMs` a roster of the PINNED World (the pin is
// public: anyone can state it) whose head is far above any real one, and answers every request for
// blocks or a snapshot addressed to it (`syncReq` in the open room, `need` in the main room) with a
// signed `notKept` (it keeps none of the asker's blocks; anyone can sign one). The same messages as
// test/world-sim*.test.js strangerRosters(..., {notKept: true}); the product's RelayLink carries them.
//
//   node --import scripts/verify/lib/world-proc.mjs scripts/verify/lib/world-stranger.mjs
//   env ERAFABER_VERIFY_WORLD = {address, workerOrigin}   (world-proc.mjs: this process's CF-Connecting-IP)
//   env ERAFABER_VERIFY_STRANGER = {relay, genesis: SITE.genesis, pin, bits, everyMs}
//
// Prints one JSON line {ready: true, land} once subscribed; over IPC (spawn with 'ipc'):
//   {id, op: 'stats'} → {sent, asked, nacks, land, relays}      {id, op: 'stop'} → stops sending
import { RelayLink, relayProvider } from '../../../client/relay-link.js';
import { newTransportKey } from '../../../client/relay-crypto.js';
import { worldRooms, worldGenesis } from '../../../sim/world-node.js';
import * as chain from '../../../sim/chain.js';

const o = JSON.parse(process.env.ERAFABER_VERIFY_STRANGER || '{}');
const rndHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
const land = await chain.keySigner(pair);
const transport = await newTransportKey();
const gid = await chain.genesisId(worldGenesis(o.genesis));
const rooms = worldRooms(gid);
const st = { sent: 0, asked: 0, nacks: 0, land: land.pub, askers: [] };
let L = null;
const onMessage = async (m) => {
  let msg;
  try { msg = JSON.parse(typeof m.data === 'string' ? m.data : new TextDecoder().decode(m.data)); } catch { return; }
  if (!((msg.t === 'syncReq' || msg.t === 'need') && msg.to === land.pub)) return;
  st.asked++;
  if (!st.askers.includes(m.land)) st.askers.push(m.land);
  const room = rooms.sync(m.land);
  await L.join(room);
  st.nacks++;
  L.send(room, JSON.stringify({ t: 'nack', re: 'blocks', why: 'notKept', kept: 9000000, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: o.pin, block: null })).catch(() => {});
};
L = new RelayLink({ provider: relayProvider({ own: [o.relay] }), genesis: gid, land, transport, accept: [], limits: { workBits: o.bits }, onMessage });
await L.join(rooms.main);
await L.join(rooms.open, { open: true });
for (const end = Date.now() + 15000; Date.now() < end && !L.stats().relays.some((r) => r.subscribed);) await new Promise((r) => setTimeout(r, 50));
const send = () => {
  st.sent++;
  L.send(rooms.open, JSON.stringify({ t: 'roster', to: null, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: o.pin, keeper: land.pub, lands: [] })).catch(() => {});
};
send();
let timer = setInterval(send, o.everyMs || 1000);
console.log(JSON.stringify({ ready: true, land: land.pub, subscribed: L.stats().relays.some((r) => r.subscribed) }));

process.on('message', (m) => {
  if (!m || typeof m !== 'object' || m.id === undefined) return;
  let value = null;
  if (m.op === 'stats') value = { ...st, relays: L.stats().relays.map((r) => ({ url: r.url, connected: r.connected, subscribed: r.subscribed, accepted: r.accepted, refused: r.refused, rateLimited: r.rateLimited })) };
  else if (m.op === 'stop') { clearInterval(timer); timer = null; value = { stopped: true }; }
  try { process.send({ id: m.id, ok: true, value }); } catch { /* channel closed */ }
});
process.on('SIGTERM', () => { try { L.close(); } catch { /* gone */ } process.exit(0); });
