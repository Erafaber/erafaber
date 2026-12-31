// REAL relay tests (test/real/: not in `npm test`; `npm run test:real`, CONTRIBUTING.md "Which
// tests to run"). Run them when you change any of: net/relay-proto.js, net/relay-work.js,
// client/relay-link.js, client/relay-crypto.js, blockchain/relay/node-relay.mjs, cloud/* (this file's
// bodies also run against the Worker: test/real/cloud-shared.test.js), and before every commit.
//
// The relay link on real relays: the relay in Node (blockchain/relay/node-relay.mjs, through
// test/real/node-relay.mjs) and real
// WebSockets: rooms, whom a link listens to, limits, split payloads, several relays, reconnects, the
// reserve, open rooms under floods from many loopback addresses, the relay's budgets per key, per
// connection and per source address, the relay's command line. Every test here starts a relay,
// so test/real/cloud-shared.test.js runs each body unchanged against the cloud relay too
// (ERAFABER_RELAY_TEST=cloud below). The rules these tests share with RelayCore and RelayLink alone
// (filters, signatures, drops, budgets, reassembly, proof of work) are tested in memory on simulated
// time in test/relay.test.js (NOTES.md "Tests split: pure and real").
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket as WsClient } from 'ws';
import { RelayLink, relayProvider, relayStatus, LINK_LIMITS } from '../../client/relay-link.js';
import { newTransportKey, signEvent, roomFromName, seal, unseal } from '../../client/relay-crypto.js';
import { RELAY_PROTO, RELAY_LIMITS, eventSerialization, toHex, sha256Hex } from '../../net/relay-proto.js';
import { relayMessageBytes } from '../../net/auth.js';
import { WORK, solveWork, landCommit, workBits, workWindow, stampTag } from '../../net/relay-work.js';
import { playersLimits } from '../../blockchain/relay/limits.js';
import { roomsOf } from '../../blockchain/relay/wire.js';
import { genesisHash } from '../../blockchain/src/chain.js';

// The relay under test: the relay in Node (test/real/node-relay.mjs), or with ERAFABER_RELAY_TEST=cloud
// the Worker in local mode through cloud/test/relay-fixture.mjs (the same startTestRelay shape; it needs
// ERAFABER_CLOUD_URL). Chosen here, explicitly, so a run against the cloud can never fall back to the
// relay in Node unnoticed: relay() below checks which one answered.
const UNDER_TEST = process.env.ERAFABER_RELAY_TEST === 'cloud' ? 'cloud' : 'Node';
const { startTestRelay } = UNDER_TEST === 'cloud' ? await import('../../cloud/test/relay-fixture.mjs') : await import('./node-relay.mjs');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const G = 'a1'.repeat(32);
const FAST = { backoffMs: 50, maxBackoffMs: 200, spreadMs: 20, reserveAfterMs: 300, ownSteadyMs: 400, tickMs: 50, connectTimeoutMs: 2000 };
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f(); });

/** A land: its key, which signs bytes, and its transport key. */
async function party() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  const land = { pub: toHex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), sign: async (bytes) => toHex(new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, bytes))) };
  return { land, transport: await newTransportKey() };
}
const entry = (p) => ({ land: p.land.pub, transport: p.transport.pub });

/** A link with a message log. */
function link(me, accept, { urls, provider, limits = {}, genesis = G, timing = FAST } = {}) {
  const log = { msgs: [], incomplete: [], drops: [] };
  const l = new RelayLink({
    provider: provider || relayProvider({ own: urls, timing }), genesis, land: me.land, transport: me.transport,
    accept: accept.map(entry), limits,
    onMessage: (m) => log.msgs.push(m), onIncomplete: (x) => log.incomplete.push(x), onDrop: (d) => log.drops.push(d),
  });
  l.log = log;
  cleanup.push(() => l.close());
  return l;
}
async function until(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await sleep(20); }
  assert.fail(`timed out waiting for ${what}`);
}
const subscribed = (...links) => until(() => links.every((l) => l.stats().relays.some((r) => r.subscribed)), 5000, 'subscriptions');
async function relay(opts = {}) {
  const r = await startTestRelay(opts);
  cleanup.push(() => r.close());
  // the cloud fixture's relays are test relays of the Worker; those in Node are ws servers of their own
  assert.equal(r.url.includes('/__test/relay/'), UNDER_TEST === 'cloud', `the relay under test is the ${UNDER_TEST} relay (${r.url})`);
  return r;
}

/**
 * A proof of work (net/relay-work.js) for `sender` in a room, with hooks to make it wrong: another
 * room, genesis, land key or transport key, another window. → the stamp {lc, window, nonce, bits}.
 */
async function stampFor(sender, roomName, { bits = 10, genesis = G, room = null, land = null, tp = null, window = workWindow(Math.floor(Date.now() / 1000)) } = {}) {
  const roomId = room || (await roomFromName(roomName)).id;
  const lc = landCommit(genesis, roomId, land || sender.land.pub);
  const r = await solveWork({ genesis, roomId, tp: tp || sender.transport.pub, lc, window, bits, sliceMs: Infinity });
  return { lc, window, nonce: r.nonce, bits: r.bits };
}

/** The event a sender would publish, with hooks to break it (tests of what the receiver drops). stamp: an open room's work. */
async function craft(sender, roomName, { seq, data = 'hi', genesis = G, headRoom = null, sealRoom = null, landSigner = null, t = Math.floor(Date.now() / 1000), pieces = null, stamp = null } = {}) {
  const room = await roomFromName(roomName);
  const bytes = new TextEncoder().encode(data);
  const P = RELAY_PROTO.PIECE_BYTES;
  const n = Math.max(1, Math.ceil(bytes.length / P));
  const h = await sha256Hex(bytes);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (pieces && !pieces.includes(i)) continue;
    const piece = bytes.subarray(i * P, Math.min(bytes.length, (i + 1) * P));
    const head = { v: 1, g: genesis, room: headRoom || room.id, tp: sender.transport.pub, land: sender.land.pub, seq: seq + i, t, m: seq, i, n, len: bytes.length, h };
    const sig = await (landSigner || sender.land).sign(relayMessageBytes(head, piece));
    const text = new TextEncoder().encode(JSON.stringify({ ...head, sig }) + '\n');
    const plain = new Uint8Array(text.length + piece.length);
    plain.set(text);
    plain.set(piece, text.length);
    const content = await seal(sealRoom ? await roomFromName(sealRoom) : room, plain);
    const tags = stamp ? [[RELAY_PROTO.TAG, room.id], stampTag(stamp)] : [[RELAY_PROTO.TAG, room.id]];
    out.push(await signEvent({ created_at: t, tags, content }, sender.transport));
  }
  return out;
}

/** An anonymous publisher's socket to a relay, from a loopback address of its own (the relay's per-address budget sees another source). */
async function anonSocket(url, localAddress = '127.0.0.2') {
  const ws = new WsClient(url, { localAddress });
  ws.oks = [];
  ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') ws.oks.push(m); });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  cleanup.push(() => ws.terminate());
  return ws;
}

/** A relay that ignores filters and limits: it sends every EVENT to every subscription (a misbehaving or malicious relay). */
async function lyingRelay() {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((r) => wss.once('listening', r));
  const subs = new Map();
  const sockets = new Set();
  const inject = (ev) => { for (const [ws, id] of subs) if (ws.readyState === 1) ws.send(JSON.stringify(['EVENT', id, ev])); };
  wss.on('connection', (ws) => {
    sockets.add(ws);
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m[0] === 'REQ') { subs.set(ws, m[1]); ws.send(JSON.stringify(['EOSE', m[1]])); }
      if (m[0] === 'EVENT') { ws.send(JSON.stringify(['OK', m[1].id, true, ''])); inject(m[1]); }
    });
    ws.on('close', () => { subs.delete(ws); sockets.delete(ws); });
  });
  const r = { url: `ws://127.0.0.1:${wss.address().port}`, inject, close: () => { for (const s of sockets) s.terminate(); return new Promise((res) => wss.close(() => res())); } };
  cleanup.push(() => r.close());
  return r;
}

// ---------- the protocol ----------

test('relay: ephemeral events only, signatures checked, OK for every EVENT, EOSE at once, authors and tag filters, NIP-11', async () => {
  const r = await relay();
  const ws = new WebSocket(r.url);
  const got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  await new Promise((res) => { ws.onopen = res; });
  const key = await newTransportKey();
  const other = await newTransportKey();
  const room = 'f0'.repeat(32);
  const now = Math.floor(Date.now() / 1000);
  ws.send(JSON.stringify(['REQ', 's1', { kinds: [RELAY_PROTO.KIND], '#x': [room], authors: [key.pub], limit: 0 }]));
  const ok = await signEvent({ created_at: now, tags: [['x', room]], content: 'a' }, key);
  const stranger = await signEvent({ created_at: now, tags: [['x', room]], content: 'b' }, other);
  const otherRoom = await signEvent({ created_at: now, tags: [['x', 'f1'.repeat(32)]], content: 'c' }, key);
  const stored = await signEvent({ created_at: now, tags: [['x', room]], content: 'd', kind: 1 }, key);
  const forged = { ...(await signEvent({ created_at: now, tags: [['x', room]], content: 'f' }, key)), content: 'changed' };
  const old = await signEvent({ created_at: now - 3600, tags: [['x', room]], content: 'e' }, key);
  for (const ev of [ok, stranger, otherRoom, stored, forged, old, ok]) ws.send(JSON.stringify(['EVENT', ev]));
  ws.send('not json');
  ws.send(new Uint8Array([1, 2, 3]));
  ws.send(JSON.stringify(['REQ', 's2', { kinds: [1], bogus: true }]));
  await until(() => got.filter((m) => m[0] === 'OK').length === 7 && got.some((m) => m[0] === 'CLOSED'), 3000, 'answers');
  const oks = got.filter((m) => m[0] === 'OK');
  const okOf = (ev) => oks.filter((m) => m[1] === ev.id);
  assert.equal(got[0][0], 'EOSE');
  assert.deepEqual(okOf(ok).map((m) => m[2]), [true, true]);
  assert.match(okOf(ok)[1][3], /^duplicate:/);
  assert.equal(okOf(stranger)[0][2], true);
  assert.match(okOf(stored)[0][3], /^blocked:/);
  assert.equal(oks.find((m) => m[1] === forged.id && m[3].startsWith('invalid')) !== undefined, true);
  assert.match(okOf(old)[0][3], /^invalid: created_at/);
  const events = got.filter((m) => m[0] === 'EVENT');
  assert.deepEqual(events.map((m) => m[2].id), [ok.id], 'only the subscribed author, room and kind, once');
  assert.deepEqual(got.filter((m) => m[0] === 'NOTICE').map((m) => m[1]), ['invalid: not JSON', 'invalid: binary frames are not supported']);
  assert.match(got.find((m) => m[0] === 'CLOSED')[2], /^unsupported:/);
  ws.close();
  const info = await (await fetch(r.url.replace('ws:', 'http:'), { headers: { accept: 'application/nostr+json' } })).json();
  assert.equal(info.limitation.max_message_length, RELAY_LIMITS.maxMessageBytes);
  assert.deepEqual(info.supported_nips, [1, 11]);
});

test('relay: per-author rate limit answers rate-limited with a delay; oversized messages are refused', async () => {
  const r = await relay({ limits: { eventBurst: 3, eventPerSecond: 1 } });
  const ws = new WebSocket(r.url);
  const got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  await new Promise((res) => { ws.onopen = res; });
  const key = await newTransportKey();
  const now = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 5; i++) ws.send(JSON.stringify(['EVENT', await signEvent({ created_at: now, tags: [], content: `n${i}` }, key)]));
  ws.send(JSON.stringify(['EVENT', await signEvent({ created_at: now, tags: [], content: 'y'.repeat(40000) }, key)]));
  await until(() => got.length >= 6, 3000, 'answers');
  const oks = got.filter((m) => m[0] === 'OK');
  assert.equal(oks.filter((m) => m[2] === true).length, 3);
  const limited = oks.filter((m) => m[3].startsWith('rate-limited'));
  assert.equal(limited.length, 2);
  assert.match(limited[0][4], /^[1-9]\d*$/, 'the back-off in ms');
  assert.ok(oks.some((m) => m[3] === 'invalid: content too large'));
  ws.close();
});

// ---------- links ----------

test('two links exchange messages in a room; a link in a third room sees none of them; several rooms at once', async () => {
  const r = await relay();
  const [A, B, C] = await Promise.all([party(), party(), party()]);
  const a = link(A, [B, C], { urls: [r.url] });
  const b = link(B, [A, C], { urls: [r.url] });
  const c = link(C, [A, B], { urls: [r.url] });
  const roomId = await a.join('world:test');
  await b.join('world:test');
  await a.join('second room');
  await c.join('third room');
  assert.match(roomId, /^[0-9a-f]{64}$/);
  assert.equal(a.stats().rooms.length, 2);
  await subscribed(a, b, c);
  await a.send('world:test', '{"t":"cmd","n":1}');
  await b.send('world:test', '{"t":"cmd","n":2}');
  await a.send('second room', 'only for room two');
  await until(() => a.log.msgs.length === 1 && b.log.msgs.length === 1, 3000, 'messages');
  await sleep(200);
  assert.equal(b.log.msgs[0].data, '{"t":"cmd","n":1}');
  assert.equal(b.log.msgs[0].land, A.land.pub);
  assert.equal(b.log.msgs[0].transport, A.transport.pub);
  assert.equal(b.log.msgs[0].room, 'world:test');
  assert.equal(b.log.msgs[0].roomId, roomId);
  assert.equal(a.log.msgs[0].data, '{"t":"cmd","n":2}');
  assert.equal(c.log.msgs.length, 0, 'the third room hears nothing');
  assert.equal(c.stats().counts.received, 0, 'the relay does not even send it');
  // the readable name never reaches the relay: the room is its hash
  assert.equal((await roomFromName('world:test')).id, roomId);
  // the page's read-only hook
  const s = relayStatus();
  assert.equal(s.provider, 'relay');
  assert.equal(s.usingReserve, false);
  assert.equal(s.relays[0].connected, true);
});

test('an unknown author is not delivered: the relay filters it out, and what still arrives is dropped and counted', async () => {
  const r = await relay();
  const [A, B, X] = await Promise.all([party(), party(), party()]);
  const b = link(B, [A], { urls: [r.url] });
  const x = link(X, [B], { urls: [r.url] });
  await b.join('room');
  await x.join('room');
  await subscribed(b, x);
  await x.send('room', 'let me in');
  await sleep(300);
  assert.equal(b.log.msgs.length, 0);
  assert.equal(b.stats().counts.received, 0, 'the authors filter kept it at the relay');
  // a relay that ignores filters: the link drops it itself
  const liar = await lyingRelay();
  const b2 = link(B, [A], { urls: [liar.url] });
  await b2.join('room');
  await subscribed(b2);
  for (const ev of await craft(X, 'room', { seq: 1 })) liar.inject(ev);
  await until(() => b2.stats().dropped.unknown === 1, 2000, 'unknown dropped');
  assert.equal(b2.log.msgs.length, 0);
  assert.equal(b2.log.drops[0].reason, 'unknown');
  // accepting it later: setAccepted replaces the set and the subscription
  b.setAccepted([entry(A), entry(X)]);
  await sleep(100);
  await x.send('room', 'now known');
  await until(() => b.log.msgs.length === 1, 3000, 'delivery after accept');
  assert.equal(b.log.msgs[0].land, X.land.pub);
});

test('a split payload (1.4 MB) reassembles; a missing piece is reported', async () => {
  const r = await relay();
  const [A, B] = await Promise.all([party(), party()]);
  const a = link(A, [B], { urls: [r.url] });
  const b = link(B, [A], { urls: [r.url], limits: { assembleTimeoutMs: 400 } });
  await a.join('room');
  await b.join('room');
  await subscribed(a, b);
  const snapshot = JSON.stringify({ t: 'snapshot', blob: 'é'.repeat(10) + 'x'.repeat(1400000) });
  const sent = await a.send('room', snapshot);
  assert.equal(sent.parts, Math.ceil(new TextEncoder().encode(snapshot).length / RELAY_PROTO.PIECE_BYTES));
  assert.ok(sent.parts > 80);
  await until(() => b.log.msgs.length === 1, 15000, 'the snapshot');
  assert.equal(b.log.msgs[0].data, snapshot);
  assert.equal(b.log.msgs[0].parts, sent.parts);
  assert.equal(b.log.msgs[0].seq, sent.seq);
  // missing piece 3 of a 5-piece payload: reported with its index once no piece came for a while
  const liar = await lyingRelay();
  const b2 = link(B, [A], { urls: [liar.url], limits: { assembleTimeoutMs: 300 } });
  await b2.join('room');
  await subscribed(b2);
  const data = 'q'.repeat(RELAY_PROTO.PIECE_BYTES * 4 + 10);
  for (const ev of await craft(A, 'room', { seq: Date.now() * 1024, data, pieces: [0, 1, 2, 4] })) liar.inject(ev);
  await until(() => b2.log.incomplete.length === 1, 3000, 'incomplete report');
  assert.deepEqual(b2.log.incomplete[0].missing, [3]);
  assert.equal(b2.log.incomplete[0].count, 5);
  assert.equal(b2.log.incomplete[0].land, A.land.pub);
  assert.equal(b2.stats().counts.incomplete, 1);
  assert.equal(b2.log.msgs.length, 0);
});

test('three relays: one down still delivers; duplicates from several relays are delivered once', async () => {
  const [r1, r2, r3] = await Promise.all([relay(), relay(), relay()]);
  const deadPort = r3.port;
  await r3.close();
  const urls = [r1.url, r2.url, `ws://127.0.0.1:${deadPort}`];
  const [A, B] = await Promise.all([party(), party()]);
  const a = link(A, [B], { urls });
  const b = link(B, [A], { urls });
  await a.join('room');
  await b.join('room');
  await until(() => [a, b].every((l) => l.stats().relays.filter((x) => x.subscribed).length === 2), 5000, 'two relays each');
  for (let i = 0; i < 10; i++) await a.send('room', `m${i}`);
  await until(() => b.log.msgs.length === 10, 5000, 'ten messages');
  await sleep(300);
  assert.deepEqual(b.log.msgs.map((m) => m.data), Array.from({ length: 10 }, (_, i) => `m${i}`));
  assert.equal(b.stats().counts.duplicates, 10, 'each came from two relays');
  const rel = a.stats().relays;
  assert.equal(rel[2].connected, false);
  assert.ok(rel[2].reconnects >= 1, 'the dead relay is retried');
  for (const x of rel.slice(0, 2)) {
    assert.equal(x.accepted, 10);
    assert.equal(x.refused, 0);
    assert.ok(x.echoSamples >= 9, 'our own events came back');
    assert.equal(typeof x.echoMedianMs, 'number');
  }
});

test('a relay that refuses, a slow relay: counted per relay, messages still arrive through the others', async () => {
  const [ok, refusing, slow] = await Promise.all([relay(), relay({ refuse: 'blocked: not here' }), relay({ delayMs: 400 })]);
  const urls = [ok.url, refusing.url, slow.url];
  const [A, B] = await Promise.all([party(), party()]);
  const a = link(A, [B], { urls });
  const b = link(B, [A], { urls });
  await a.join('room');
  await b.join('room');
  await until(() => [a, b].every((l) => l.stats().relays.every((x) => x.subscribed)), 5000, 'subscriptions');
  for (let i = 0; i < 4; i++) await a.send('room', `m${i}`);
  await until(() => b.log.msgs.length === 4, 3000, 'messages');
  await until(() => a.stats().relays[2].echoSamples === 4, 3000, 'slow echoes');
  const [rOk, rRef, rSlow] = a.stats().relays;
  assert.equal(rRef.refused, 4);
  assert.equal(rRef.lastRefusal, 'blocked: not here');
  assert.ok(rSlow.echoMedianMs >= 400, `slow echo ${rSlow.echoMedianMs}`);
  assert.ok(rOk.echoMedianMs < 400);
  assert.equal(b.stats().counts.delivered, 4);
});

test('reconnect after the relay restarts; a relay that drops its clients', async () => {
  const r = await relay();
  const port = r.port;
  const [A, B] = await Promise.all([party(), party()]);
  const a = link(A, [B], { urls: [r.url] });
  const b = link(B, [A], { urls: [r.url] });
  await a.join('room');
  await b.join('room');
  await subscribed(a, b);
  await a.send('room', 'before');
  await until(() => b.log.msgs.length === 1, 3000, 'before');
  await r.close();
  await until(() => !a.stats().relays[0].connected && !b.stats().relays[0].connected, 3000, 'disconnected');
  const r2 = await relay({ port });
  await subscribed(a, b);
  await a.send('room', 'after');
  await until(() => b.log.msgs.length === 2, 5000, 'after');
  assert.ok(a.stats().relays[0].reconnects >= 1);
  r2.dropClients();
  await sleep(50);
  await subscribed(a, b);
  await a.send('room', 'after drop');
  await until(() => b.log.msgs.length === 3, 5000, 'after drop');
  assert.deepEqual(b.log.msgs.map((m) => m.data), ['before', 'after', 'after drop']);
  assert.equal(b.stats().counts.gaps, 0);
});

test('the reserve: used only while no own relay serves, reported, left again when the own relay is back', async () => {
  const own = await relay();
  const ownPort = own.port;
  const reserve = await relay();
  const [A, B] = await Promise.all([party(), party()]);
  const mk = (me, other) => link(me, [other], { provider: relayProvider({ own: [own.url], reserve: [reserve.url], timing: FAST }) });
  const a = mk(A, B), b = mk(B, A);
  await a.join('room');
  await b.join('room');
  await subscribed(a, b);
  assert.equal(a.stats().usingReserve, false);
  assert.equal(reserve.connections, 0, 'the reserve is not contacted while the own relay serves');
  await own.close();
  await until(() => a.stats().usingReserve && b.stats().usingReserve, 3000, 'reserve on');
  await until(() => [a, b].every((l) => l.stats().relays[1].subscribed), 3000, 'reserve subscribed');
  await a.send('room', 'via the reserve');
  await until(() => b.log.msgs.length === 1, 3000, 'delivery through the reserve');
  assert.equal(b.log.msgs[0].relay, reserve.url);
  await relay({ port: ownPort });
  await until(() => !a.stats().usingReserve && !b.stats().usingReserve, 5000, 'reserve off');
  await until(() => reserve.connections === 0, 2000, 'reserve sockets closed');
  await a.send('room', 'own again');
  await until(() => b.log.msgs.length === 2, 3000, 'own again');
  // no own relay at all (before cloud-relay): the reserve from the start
  const p = relayProvider({ own: [], reserve: [reserve.url], timing: FAST });
  assert.equal(p.usingReserve(), true);
  p.close();
});

test('relay: forged events naming another key do not spend its budget; a connection sending junk is limited, then closed', async () => {
  const r = await relay({ limits: { eventBurst: 5, eventPerSecond: 0.01, maxBadEvents: 20 } });
  const victim = await newTransportKey();
  const open = async () => {
    const ws = new WebSocket(r.url);
    const got = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    ws.closedP = new Promise((res) => { ws.onclose = res; });
    await new Promise((res) => { ws.onopen = res; });
    return { ws, got };
  };
  const now = Math.floor(Date.now() / 1000);
  const junk = (i) => ({ id: toHex(crypto.getRandomValues(new Uint8Array(32))), pubkey: victim.pub, created_at: now, kind: RELAY_PROTO.KIND, tags: [], content: `junk ${i}`, sig: '0'.repeat(128) });
  // the attacker: 30 junk events in the victim's name; refused as invalid, then the connection is closed
  const att = await open();
  for (let i = 0; i < 30; i++) att.ws.send(JSON.stringify(['EVENT', junk(i)]));
  await att.ws.closedP;
  const attOks = att.got.filter((m) => m[0] === 'OK');
  assert.ok(attOks.length >= 20 && attOks.every((m) => m[2] === false && /^invalid:/.test(m[3])), 'every junk event refused as invalid');
  assert.ok(att.got.some((m) => m[0] === 'NOTICE' && /^blocked:/.test(m[1])), 'told why');
  assert.equal(r.core.counts.kicked, 1);
  assert.equal(r.core.authors.has(victim.pub), false, 'no bucket for a key that signed nothing');
  // the victim's whole budget (5) is still there
  const v = await open();
  for (let i = 0; i < 5; i++) v.ws.send(JSON.stringify(['EVENT', await signEvent({ created_at: now, tags: [], content: `real ${i}` }, victim)]));
  await until(() => v.got.filter((m) => m[0] === 'OK').length === 5, 3000, 'victim answers');
  assert.deepEqual(v.got.filter((m) => m[0] === 'OK').map((m) => m[2]), [true, true, true, true, true]);
  v.ws.close();
  // the cost of checking is charged per connection, before the check
  const r2 = await relay({ limits: { connEventBurst: 3, connEventPerSecond: 0.01, maxBadEvents: 100 } });
  const ws2 = new WebSocket(r2.url);
  const got2 = [];
  ws2.onmessage = (e) => got2.push(JSON.parse(e.data));
  await new Promise((res) => { ws2.onopen = res; });
  for (let i = 0; i < 10; i++) ws2.send(JSON.stringify(['EVENT', junk(i)]));
  await until(() => got2.filter((m) => m[0] === 'OK').length === 10, 3000, 'answers');
  assert.equal(r2.core.counts.badSig, 3, 'only three signature checks ran');
  assert.equal(got2.filter((m) => m[0] === 'OK' && /^rate-limited: too many events on this connection/.test(m[3])).length, 7);
  ws2.close();
});

test('liveness: a hostile relay flooding forged events does not delay what an honest relay delivers', async () => {
  const honest = await relay();
  const liar = await lyingRelay();
  const [A, B, Z] = await Promise.all([party(), party(), party()]);
  const a = link(A, [B], { urls: [honest.url] });
  const arrived = [];
  const b = link(B, [A], { urls: [honest.url, liar.url] });
  const onMsg = b.onMessage;
  b.onMessage = (m) => { arrived.push(Date.now() - JSON.parse(m.data).at); onMsg(m); };
  await a.join('room');
  await b.join('room');
  await until(() => b.stats().relays.every((x) => x.subscribed) && a.stats().relays[0].subscribed, 5000, 'subscriptions');
  // forged events: A's transport key, the room, a valid id, a garbage transport signature, a land
  // signature by Z; distinct ids (an extra tag), so none is a duplicate of another
  const [tpl] = await craft(A, 'room', { seq: Date.now() * 1024, data: 'x'.repeat(2000), landSigner: Z.land });
  const pool = [];
  for (let i = 0; i < 4000; i++) {
    const ev = { ...tpl, tags: [...tpl.tags, ['y', String(i)]], sig: '0'.repeat(128) };
    ev.id = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(eventSerialization(ev)))));
    pool.push(ev);
  }
  let k = 0;
  const flood = setInterval(() => { for (let i = 0; i < 200 && k < pool.length; i++) liar.inject(pool[k++]); }, 50);   // 4000 a second
  try {
    await sleep(100);
    for (let i = 0; i < 10; i++) { await a.send('room', JSON.stringify({ at: Date.now(), i })); await sleep(100); }
    await until(() => arrived.length === 10, 5000, 'the honest messages');
  } finally { clearInterval(flood); }
  const d = b.stats().dropped;
  assert.ok(d.badLandSig > 0, 'forgeries reached the land check');
  assert.equal(d.badTransportSig, 0, 'no Schnorr check by default: forgeries cost native checks only');
  assert.ok(d.tooFast > 0, 'the hostile relay is held to its budget');
  assert.equal(b.log.drops.filter((x) => x.relay === honest.url).length, 0, 'nothing from the honest relay was dropped');
  const worst = Math.max(...arrived);
  console.log(`liveness: delays ${arrived.join(' ')} ms; dropped ${JSON.stringify(Object.fromEntries(Object.entries(d).filter(([, v]) => v)))}`);
  assert.ok(worst < 1000, `honest messages arrive in time under the flood (worst ${worst} ms, all ${arrived.join(' ')})`);
});

test('first contact: an open room hears keys the link does not know, flagged and bounded; closed rooms still do not', async () => {
  const r = await relay();
  const [K, N, A] = await Promise.all([party(), party(), party()]);
  const k = link(K, [A], { urls: [r.url] });   // the keeper knows A, not the newcomer
  const n = link(N, [], { urls: [r.url] });    // the newcomer knows nobody yet: only the genesis
  await k.join('hello', { open: true });
  await k.join('blocks');
  await n.join('hello', { open: true });
  await n.join('blocks');
  assert.equal(k.stats().openRooms.length, 1);
  await subscribed(k, n);
  await n.send('hello', '{"t":"claim"}');
  await until(() => k.log.msgs.length === 1, 3000, 'the claim');
  assert.equal(k.log.msgs[0].stranger, true);
  assert.equal(k.log.msgs[0].land, N.land.pub);
  assert.equal(k.log.msgs[0].transport, N.transport.pub);
  await k.send('hello', '{"t":"welcome"}');
  await until(() => n.log.msgs.length === 1, 3000, 'the answer');
  assert.equal(n.log.msgs[0].stranger, true);
  assert.equal(n.log.msgs[0].land, K.land.pub);
  // the closed room of the same link: the relay does not even deliver the stranger's events
  const before = k.stats().counts.received;
  await n.send('blocks', 'not for you');
  await sleep(300);
  assert.equal(k.log.msgs.length, 1);
  assert.equal(k.stats().counts.received, before);
  // a stranger's payload is small: more than strangerMaxParts pieces is dropped
  await n.send('hello', 'q'.repeat(RELAY_PROTO.PIECE_BYTES * 5));
  await until(() => k.stats().dropped.tooBig === 5, 3000, 'a large payload from a stranger (5 pieces)');
  assert.equal(k.log.msgs.length, 1);
  // a known sender in the open room is not a stranger
  const ka = link(A, [K], { urls: [r.url] });
  await ka.join('hello', { open: true });
  await subscribed(ka);
  await ka.send('hello', 'known');
  await until(() => k.log.msgs.length === 2, 3000, 'a known sender');
  assert.equal(k.log.msgs[1].stranger, false);
  // budgets are charged only once the land signature verified: a stranger cannot sign for another
  // land, and its forgery takes no token; each stranger land key has its own bucket, and strangers
  // together a shared cap on what is delivered
  const liar = await lyingRelay();
  const M = await party();
  const k2 = link(K, [A], { urls: [liar.url], limits: { workBits: 10, strangerKeyBurst: 3, strangerKeyPerSecond: 0.01, strangerEventsBurst: 5, strangerEventsPerSecond: 0.01 } });
  await k2.join('hello', { open: true });
  await subscribed(k2);
  const forger = { land: A.land, transport: N.transport };
  for (const ev of await craft(forger, 'hello', { seq: Date.now() * 1024, landSigner: N.land, stamp: await stampFor(forger, 'hello') })) liar.inject(ev);
  await until(() => k2.stats().dropped.badLandSig === 1, 2000, 'a stranger naming A');
  const seq = Date.now() * 1024 + 100;
  const stN = await stampFor(N, 'hello');
  const stM = await stampFor(M, 'hello');
  for (let i = 0; i < 8; i++) for (const ev of await craft(N, 'hello', { seq: seq + i, data: `s${i}`, stamp: stN })) liar.inject(ev);
  await until(() => k2.log.msgs.length + k2.stats().dropped.tooFast === 8, 3000, 'N handled');
  assert.equal(k2.log.msgs.length, 3, "N's own bucket: three; the forgery took none");
  for (let i = 0; i < 8; i++) for (const ev of await craft(M, 'hello', { seq: seq + i, data: `m${i}`, stamp: stM })) liar.inject(ev);
  await until(() => k2.log.msgs.length + k2.stats().dropped.tooFast === 16, 3000, 'M handled');
  assert.equal(k2.log.msgs.length, 5, 'the shared cap: five delivered in all');
  assert.equal(k2.log.msgs.filter((m) => m.land === M.land.pub).length, 2);
  assert.equal(k2.stats().dropped.tooFast, 11);
  assert.ok(k2.log.msgs.every((m) => m.stranger && (m.land === N.land.pub || m.land === M.land.pub)));
});

// ---------- proof of work in open rooms (net/relay-work.js) ----------

test('open room: junk from fresh transport keys through an honest relay does not stop a real newcomer\'s claim', async () => {
  // the attack of the review: anonymous sockets send junk with the room tag and fresh, correctly
  // signed transport keys; before, about 20 a second used up the strangers' budget and claims were dropped
  const r = await relay();
  const [K, N] = await Promise.all([party(), party()]);
  const lim = { workBits: 12 };
  const k = link(K, [], { urls: [r.url], limits: lim });
  const n = link(N, [], { urls: [r.url], limits: lim });
  await k.join('hello', { open: true });
  await n.join('hello', { open: true });
  await subscribed(k, n);
  await n.prepare('hello');
  const room = (await roomFromName('hello')).id;
  const keys = await Promise.all(Array.from({ length: 50 }, () => newTransportKey()));
  const socks = await Promise.all([0, 1, 2].map(() => anonSocket(r.url)));
  const now = Math.floor(Date.now() / 1000);
  const pool = [];
  for (let i = 0; i < 750; i++) {
    // two in three without a stamp, one in three with a made-up one (the right shape, no work)
    const tags = [['x', room]];
    if (i % 3 === 2) {
      // drawn again when it is work by chance (1 in 4,096: among 250 stamps, one run in twenty had one)
      let s;
      do s = { lc: 'ab'.repeat(32), window: workWindow(now), nonce: toHex(crypto.getRandomValues(new Uint8Array(8))) }; while (workBits(G, room, keys[i % keys.length].pub, s.lc, s.window, s.nonce) >= lim.workBits);
      tags.push(stampTag(s));
    }
    pool.push(await signEvent({ created_at: now, tags, content: `${'A'.repeat(100)}${i}` }, keys[i % keys.length]));
  }
  let sent = 0;
  const flood = setInterval(() => { for (let j = 0; j < 15 && sent < pool.length; j++, sent++) socks[sent % 3].send(JSON.stringify(['EVENT', pool[sent]])); }, 100);   // 150 a second
  const before = k.stats().counts.unsealed;
  try {
    await sleep(1000);
    // a claim and its retries, ten in three seconds as in the review (within a newcomer's session: LINK_LIMITS.strangerKeyBurst)
    for (let i = 0; i < 10; i++) { await n.send('hello', `claim${i}`); await sleep(300); }
    await until(() => k.log.msgs.filter((m) => m.data.startsWith('claim')).length === 10, 3000, 'the ten claims');
  } finally { clearInterval(flood); }
  const d = k.stats().dropped;
  console.log(`open room junk: ${sent} junk events sent; keeper dropped ${JSON.stringify(Object.fromEntries(Object.entries(d).filter(([, v]) => v)))}; work checks ${k.stats().counts.workChecked}`);
  assert.ok(d.noWork >= 300, 'the junk reached the keeper and was dropped at the proof of work');
  assert.equal(d.tooFast, 0, 'no budget ran out');
  assert.equal(k.stats().counts.unsealed - before, 10, 'only the real claims were unsealed');
  assert.ok(k.log.msgs.every((m) => m.stranger && m.land === N.land.pub));
  // the relay's per-address budget (RelayCore source = the socket's address) held back the made-up stamps
  assert.ok(r.core.counts.openLimited > 0, 'the relay limited open-room events from the junk address');
  assert.ok(socks.some((s) => s.oks.some((m) => /^rate-limited: too many open-room events from this address/.test(m[3]))));
});

test('relay: the World-wide ceiling on new keys in open rooms holds whatever the number of addresses; it needs the work checked, and a World\'s relay has both without being asked (command line)', async () => {
  // the ceiling lowered, and the work, so that a test can reach it
  const { url } = await relay({ limits: { work: { genesis: G, bits: 8 }, worldNewKeys: { burst: 4, perSecond: 0.01 } } });
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const answer = async (ws, ev) => {
    ws.send(JSON.stringify(['EVENT', ev]));
    await until(() => ws.oks.some((m) => m[1] === ev.id), 3000, 'an answer');
    return ws.oks.find((m) => m[1] === ev.id);
  };
  const window = workWindow(now);   // (every event here is of that moment, whenever it is made)
  const stamped = async (P, content) => signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(P, 'hello', { bits: 8, window }))], content }, P.transport);
  // junk spends no ceiling: a valid stamp on an event whose signature fails, and an event without work
  const J = await party();
  const j = await anonSocket(url, '127.0.0.20');
  const bad = await stamped(J, 'real');
  for (let i = 0; i < 5; i++) assert.match((await answer(j, { ...bad, content: `forged ${i}` }))[3], /^invalid: bad id or signature/);
  // (a nonce that is work by chance, 1 in 256 for a random key at 8 bits, is passed over)
  const madeUp = Array.from({ length: 32 }, (_, i) => ({ lc: 'ab'.repeat(32), window: workWindow(now), nonce: toHex(new Uint8Array(8).fill(i)) })).find((s) => workBits(G, room, J.transport.pub, s.lc, s.window, s.nonce) < 8);
  assert.match((await answer(j, await signEvent({ created_at: now, tags: [['x', room], stampTag(madeUp)], content: 'no work' }, J.transport)))[3], /^pow: /);
  // eight new keys, each from an address of its own (each far under its per-address budget): four get in
  const P = await Promise.all(Array.from({ length: 8 }, () => party()));
  const socks = [];
  for (let i = 0; i < 8; i++) socks.push(await anonSocket(url, `127.0.0.${30 + i}`));
  const first = [];
  for (let i = 0; i < 8; i++) first.push(await answer(socks[i], await stamped(P[i], `claim ${i}`)));
  assert.deepEqual(first.map((m) => m[2]), [true, true, true, true, false, false, false, false], 'four new keys in the World, then the ceiling');
  for (const m of first.slice(4)) { assert.match(m[3], /^rate-limited: too many new keys in open rooms of this World/); assert.ok(Number(m[4]) >= 100); }
  // the keys already in are not new: their further events are not charged to it (no per-event World ceiling)
  const more = [];
  for (let i = 0; i < 4; i++) for (let n = 0; n < 3; n++) more.push(await answer(socks[i], await stamped(P[i], `retry ${i} ${n}`)));
  assert.ok(more.every((m) => m[2] === true), 'keys already seen in the open room are not limited by the new-key ceiling');
  // and a refused new key is still refused (the ceiling did not refill)
  assert.match((await answer(socks[5], await stamped(P[5], 'again')))[3], /^rate-limited: too many new keys in open rooms of this World/);
  // closed-room traffic is not open-room traffic: no ceiling
  const c = await anonSocket(url, '127.0.0.40');
  assert.equal((await answer(c, await signEvent({ created_at: now, tags: [['x', 'f0'.repeat(32)]], content: 'a block' }, (await party()).transport)))[2], true);
  // the same with the counts: a RelayCore option, off by default, refused without work
  assert.equal(RELAY_LIMITS.worldNewKeys, null);
  assert.ok(!Object.keys(RELAY_LIMITS).some((k) => /^world/.test(k) && k !== 'worldNewKeys'), 'no other World-wide ceiling');
  await assert.rejects(startTestRelay({ port: 0, limits: { worldNewKeys: { burst: 2, perSecond: 0.01 } } }), /worldNewKeys needs limits\.work/);
  const r = await relay({ limits: { work: { genesis: G, bits: 8 }, worldNewKeys: { burst: 2, perSecond: 0.01 } } });
  const ws = await Promise.all([0, 1, 2].map((i) => anonSocket(r.url, `127.0.0.${50 + i}`)));
  const oks = [];
  for (let i = 0; i < 3; i++) oks.push((await answer(ws[i], await stamped(P[i], `in-process ${i}`)))[2]);
  oks.push((await answer(ws[0], await stamped(P[0], 'in-process again')))[2]);
  oks.push((await answer(ws[1], await stamped(P[1], 'in-process again')))[2]);
  assert.deepEqual(oks, [true, true, false, true, true]);
  assert.equal(r.core.counts.newKeysLimited, 1);
  assert.equal(r.core.counts.openLimited, 0, 'no address went over its own budget');
  // a World's relay: its limits have the ceiling and the full work, and the one that the command starts takes no work below it
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-relay-')), genesis = { name: 'a World for the command', programs: {} }, chain = genesisHash(genesis), file = path.join(dir, 'genesis.json');
  cleanup.push(() => fs.rmSync(dir, { force: true, recursive: true }));
  const L = await playersLimits(chain);
  assert.deepEqual([L.work, L.worldNewKeys], [{ genesis: chain, bits: WORK.BITS }, { burst: 20, perSecond: 2 }]);
  fs.writeFileSync(file, JSON.stringify(genesis));
  const child = spawn(process.execPath, [path.join(ROOT, 'blockchain/relay/node-relay.mjs'), '--genesis', file, '--dir', path.join(dir, 'shelf'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  cleanup.push(() => new Promise((done) => { if (child.exitCode !== null) done(); else { child.once('exit', done); child.kill(); } }));
  const its = await new Promise((res, rej) => {
    let out = '';
    for (const from of [child.stdout, child.stderr]) from.on('data', (d) => { out += d; const m = / at (ws:\/\/[^\s]+): /.exec(out); if (m) res(m[1]); });
    child.once('exit', (code) => rej(new Error(`node-relay exited ${code}: ${out}`)));
  });
  const open = roomsOf(chain).open, there = await anonSocket(its, '127.0.0.60'), of = { id: (await roomFromName(open)).id };
  const said = async (tags) => (await answer(there, await signEvent({ created_at: now, tags: [['x', of.id], ...tags], content: 'hello' }, J.transport)))[3];
  assert.match(await said([]), /^pow: no stamp/);
  let little;
  do little = await stampFor(J, open, { bits: 8, genesis: chain, window }); while (little.bits >= WORK.BITS);
  assert.match(await said([stampTag(little)]), new RegExp(`^pow: \\d+ bits of work, ${WORK.BITS} needed`));
  assert.equal(await said([stampTag(await stampFor(J, open, { bits: WORK.BITS, genesis: chain, window }))]), '');
});

test('relay: one transport key with one stamp, flooding an open room from many addresses as fast as its buckets allow, does not lock a newcomer out', async () => {
  // as a World's relay is configured: the work checked, the new-key ceiling on
  const r = await relay({ limits: { work: { genesis: G, bits: 8 }, worldNewKeys: { burst: 4, perSecond: 0.01 } } });
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const answer = async (ws, ev) => {
    ws.send(JSON.stringify(['EVENT', ev]));
    await until(() => ws.oks.some((m) => m[1] === ev.id), 5000, 'an answer');
    return ws.oks.find((m) => m[1] === ev.id);
  };
  const window = workWindow(now);   // (every event here is of that moment, whenever it is made)
  // a keeper already in the room before the flood
  const K = await party();
  const kws = await anonSocket(r.url, '127.0.1.1');
  assert.equal((await answer(kws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(K, 'hello', { bits: 8, window }))], content: 'keeper' }, K.transport)))[2], true);
  // the attacker: ONE key, ONE stamp (one search), 20 addresses, each address's whole open-room budget
  const A = await party();
  const st = stampTag(await stampFor(A, 'hello', { bits: 8, window }));
  const addrs = 20;
  const per = RELAY_LIMITS.openBurst;
  const socks = [];
  for (let i = 0; i < addrs; i++) socks.push(await anonSocket(r.url, `127.0.2.${10 + i}`));
  const evs = [];
  for (let i = 0; i < addrs; i++) for (let n = 0; n < per + 2; n++) evs.push([socks[i], await signEvent({ created_at: now, tags: [['x', room], st], content: `flood ${i} ${n}` }, A.transport)]);
  for (const [s, ev] of evs) s.send(JSON.stringify(['EVENT', ev]));
  await until(() => socks.reduce((t, s) => t + s.oks.length, 0) === evs.length, 15000, 'the flood answered');
  const oks = socks.flatMap((s) => s.oks);
  const accepted = oks.filter((m) => m[2] === true).length;
  console.log(`flood: one key, one stamp, ${addrs} addresses, ${evs.length} events, ${accepted} accepted by the relay`);
  assert.ok(accepted >= RELAY_LIMITS.eventBurst, `the flood went as far as the key's own bucket (${accepted} accepted)`);
  assert.ok(oks.some((m) => /^rate-limited: too many (events from this key|open-room events from this address)/.test(m[3])), 'its own buckets, not a World ceiling, stopped it');
  // the newcomer: a new key with its own stamp, from an address of its own: its claim is accepted
  const N = await party();
  const nws = await anonSocket(r.url, '127.0.3.1');
  const claim = await answer(nws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(N, 'hello', { bits: 8, window }))], content: 'claim' }, N.transport));
  assert.equal(claim[2], true, `the newcomer's claim is accepted (${claim[3]})`);
  // and the keeper's answer in the open room too
  const ans = await answer(kws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(K, 'hello', { bits: 8, window }))], content: 'answer' }, K.transport));
  assert.equal(ans[2], true, `the keeper's answer is accepted (${ans[3]})`);
  assert.equal(r.core.counts.newKeysLimited, 0, 'three new keys, under the ceiling: the flood spent one unit of it');
});

test('relay: open-room events are charged per source address (its connections share it); with a genesis the relay checks the work itself', async () => {
  const r = await relay({ limits: { openBurst: 3, openPerSecond: 0.01 } });
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const N = await party();
  const st = await stampFor(N, 'hello', { bits: 12, window: workWindow(now) });
  const stamped = async () => signEvent({ created_at: now, tags: [['x', room], stampTag({ ...st })], content: String(Math.random()) }, await newTransportKey());
  const a1 = await anonSocket(r.url, '127.0.0.1');
  const a2 = await anonSocket(r.url, '127.0.0.1');
  const b = await anonSocket(r.url, '127.0.0.3');
  for (const s of [a1, a1, a2, a2]) s.send(JSON.stringify(['EVENT', await stamped()]));
  for (const s of [b, b]) s.send(JSON.stringify(['EVENT', await stamped()]));
  a1.send(JSON.stringify(['EVENT', await signEvent({ created_at: now, tags: [['x', room]], content: 'closed room traffic' }, await newTransportKey())]));
  await until(() => a1.oks.length + a2.oks.length === 5 && b.oks.length === 2, 3000, 'answers');
  const a = [...a1.oks, ...a2.oks];
  assert.equal(a.filter((m) => m[2] === true).length, 4, 'three open-room events from 127.0.0.1 (two connections together), and the unstamped one');
  assert.equal(a.filter((m) => /^rate-limited: too many open-room events from this address/.test(m[3])).length, 1);
  assert.deepEqual(b.oks.map((m) => m[2]), [true, true], 'another address has its own budget');
  // (the relay in Node keeps no address: a hash of each, salted anew at every start)
  const known = [...r.core.sources.keys()].sort();
  if (UNDER_TEST === 'cloud') assert.deepEqual(known, ['127.0.0.1', '127.0.0.3']); else assert.ok(known.length === 2 && known.every((x) => /^[0-9a-f]{64}$/.test(x)), String(known));
  // the work checked by the relay (the project's relay knows the World's genesis and its open room)
  const r2 = await relay({ limits: { work: { genesis: G, bits: 12 }, openRooms: [room] } });
  const c = await anonSocket(r2.url, '127.0.0.4');
  let weak;
  do weak = { lc: st.lc, window: st.window, nonce: toHex(crypto.getRandomValues(new Uint8Array(8))) }; while (workBits(G, room, N.transport.pub, weak.lc, weak.window, weak.nonce) >= 12);
  const evs = {
    good: await signEvent({ created_at: now, tags: [['x', room], stampTag(st)], content: 'good' }, N.transport),
    weak: await signEvent({ created_at: now, tags: [['x', room], stampTag(weak)], content: 'weak' }, N.transport),
    none: await signEvent({ created_at: now, tags: [['x', room]], content: 'none' }, N.transport),
    closed: await signEvent({ created_at: now, tags: [['x', 'f0'.repeat(32)]], content: 'closed' }, N.transport),
  };
  for (const ev of Object.values(evs)) c.send(JSON.stringify(['EVENT', ev]));
  await until(() => c.oks.length === 4, 3000, 'answers');
  const res = Object.fromEntries(Object.entries(evs).map(([name, ev]) => [name, c.oks.find((m) => m[1] === ev.id)]));
  assert.equal(res.good[2], true);
  assert.match(res.weak[3], /^pow: \d+ bits of work, 12 needed/);
  assert.match(res.none[3], /^pow: no stamp/);
  assert.equal(res.closed[2], true, 'a closed room needs no work');
  assert.equal(r2.core.counts.noWork, 2);
});
