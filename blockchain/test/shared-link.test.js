// The players' rooms as the page hands them to a shared World (client/relay-link.js sharedRooms; blockchain/CONTRACT.md, "Row 12c5b"), over real sockets to the relay of blockchain/relay/: what goes to one is heard by one, a refused word into the open room goes again,
// and one land's key on two computers whose clocks differ is heard from both.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign as signBytes } from 'node:crypto';
import { sharedRooms } from '../../client/relay-link.js';
import { startShelfRelay } from '../relay/node-relay.mjs';
import { founding } from '../relay/found.mjs';
import { ed25519 } from '../src/crypto.js';
import { MemoryStorage } from '../src/node.js';
import { until } from './shared-live.js';

const { genesis, pin } = founding({ build: 'test', founder: 'd'.repeat(64) }), open = []; after(async () => { for (const c of open.reverse()) await c.close(); });
const relay = async (limits) => { const r = await startShelfRelay({ bits: 8, genesis, limits, storage: new MemoryStorage() }); open.push(r); return r; };
/** One computer: its rooms, what it heard, and the sockets it opened. */
async function computer(url, n) {
  const seed = n.toString(16).padStart(2, '0').repeat(32), key = createPrivateKey({ format: 'der', key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seed, 'hex')]), type: 'pkcs8' }), me = await ed25519.signer(seed), heard = [], sockets = [];
  class Socket extends WebSocket { constructor(at) { super(at); sockets.push(at); } }
  const R = await sharedRooms({ limits: { workBits: 8 }, sign: async (_, bytes) => signBytes(null, bytes, key).toString('hex') })({ WebSocket: Socket, genesis: pin.genesis, me, onChange() {}, onMessage: (m) => heard.push(m), secret: null, url }); open.push(R); return { R, heard, me, sockets };
}
const accept = (...all) => { for (const x of all) x.R.setAccepted(all.map((y) => ({ land: y.me.pub, transport: y.R.transport }))); };
const said = (c, data) => c.heard.filter((m) => m.data === data).length;

test('a room that is only sent to is not heard; what is for one reaches one; one socket each, to the address handed in and no other', async () => {
  const r = await relay(), [a, b, c] = [await computer(r.url, 1), await computer(r.url, 2), await computer(r.url, 3)]; accept(a, b, c);
  await a.R.join('to/b', { listen: false }); await b.R.join('to/b'); await c.R.join('to/c'); for (const x of [a, b, c]) await x.R.join('all'); await until('all three', () => a.R.up && b.R.up && c.R.up);
  await a.R.send('to/b', 'for b'); await b.R.send('to/b', 'b to itself'); await c.R.send('all', 'for all'); await until('the messages', () => said(b, 'for b') && said(a, 'for all') && said(b, 'for all')); assert.equal(said(c, 'for b'), 0); assert.deepEqual(a.heard.map((m) => m.data), ['for all'], 'a room it does not listen to');
  assert.equal(b.heard.find((m) => m.data === 'for b').land, a.me.pub); assert.deepEqual([a, b, c].map((x) => x.sockets), [[r.url], [r.url], [r.url]]);
});

test('more words into the open room at once than the relay takes from one address: each arrives once, and what goes to the other rooms does not wait for them', async () => {
  const r = await relay({ openBurst: 2, openPerSecond: 1 }), [a, b] = [await computer(r.url, 4), await computer(r.url, 5)]; accept(a, b); for (const x of [a, b]) { await x.R.join('open', { open: true }); await x.R.join('all'); }
  await until('both', () => a.R.up && b.R.up); const words = ['1', '2', '3', '4', '5']; await Promise.all(words.map((w) => a.R.send('open', w))); await a.R.send('all', 'now'); const now = await until('the other room', () => said(b, 'now')); assert.ok(now < 1000, now + ' ms'); assert.ok(a.R.waiting > 0, 'it says that some are still on their way'); assert.equal(b.R.waiting, 0);
  await until('all five', () => words.every((w) => said(b, w) > 0), 15000); assert.deepEqual(words.map((w) => said(b, w)), [1, 1, 1, 1, 1]); await until('none on its way', () => a.R.waiting === 0, 2000);
});

test('the same land on two computers, one with a clock behind: both are heard', async () => {
  const r = await relay(), [a, a2, b] = [await computer(r.url, 6), await computer(r.url, 6), await computer(r.url, 7)]; accept(a, a2, b); const real = Date.now, behind = async (f) => { Date.now = () => real() - 20000; try { await f(); } finally { Date.now = real; } }; await behind(() => a2.R.join('all')); await a.R.join('all'); await b.R.join('all'); // (a room counts its messages from the clock when it is joined)
  await until('all', () => a.R.up && a2.R.up && b.R.up); assert.notEqual(a.R.transport, a2.R.transport);
  await a.R.send('all', 'from the other'); await until('it', () => said(b, 'from the other')); await behind(() => a2.R.send('all', 'from the one behind')); await a.R.send('all', 'and again');
  await until('all of them', () => b.heard.length >= 3, 5000); assert.deepEqual(new Set(b.heard.map((m) => m.transport)), new Set([a.R.transport, a2.R.transport]));
});
