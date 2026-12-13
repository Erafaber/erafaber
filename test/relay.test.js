// The relay link (client/relay-link.js, delivery relay-link): rooms, land-signed messages inside
// Nostr events, whom a link listens to, limits, split payloads, several relays, reconnects, the
// reserve; the local relay (scripts/dev-relay.mjs) and the protocol module (sim/relay-proto.js);
// domain separation of the land signature (sim/auth.js); the no-WebRTC rule (client/no-webrtc.js,
// scripts/build-site.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket as WsClient } from 'ws';
import { startDevRelay } from '../scripts/dev-relay.mjs';
import { RelayLink, relayProvider, broadcastProvider, relayStatus, siteRelays, siteWork, DEFAULT_RELAYS, LINK_LIMITS } from '../client/relay-link.js';
import { newTransportKey, transportKeyFrom, signEvent, roomFromName, seal, unseal, schnorrVerify, verifyEventSig } from '../client/relay-crypto.js';
import { RELAY_PROTO, RELAY_LIMITS, eventSerialization, verifyEvent, matchFilter, filterProblem, fromHex, toHex, sha256Hex } from '../sim/relay-proto.js';
import { relayMessageBytes, verifyRelayMessage, createAuth, joinMessage, RELAY_MSG_PREFIX, verifyEd25519 } from '../sim/auth.js';
import { WORK, sha256Sync, solveWork, landCommit, workBits, workBytes, workWindow, checkStamp, stampTag } from '../sim/relay-work.js';
import { keySigner, commandText, signCommand, verifyCommand } from '../sim/chain.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const G = 'a1'.repeat(32);
const FAST = { backoffMs: 50, maxBackoffMs: 200, spreadMs: 20, reserveAfterMs: 300, ownSteadyMs: 400, tickMs: 50, connectTimeoutMs: 2000 };
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f(); });

async function party() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  return { land: await keySigner(pair), transport: await newTransportKey() };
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
  const r = await startDevRelay(opts);
  cleanup.push(() => r.close());
  return r;
}

/**
 * A proof of work (sim/relay-work.js) for `sender` in a room, with hooks to make it wrong: another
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

test('NIP-01: id and signature of a real event (taken from a public relay on 2026-12-13) verify; changes do not', async () => {
  const ev = {
    content: '\u{1F7E2} Bitcoin Price: $47,985\n\u26A1 $1 USD = 2,084 sats\n\n#bitcoin #nostr #sats', created_at: 1797132704,
    id: '9d3bdda47b2e7f7be17427fc98c8d5b1c72eaf57c0d3b135303af57c1a502459', kind: 1,
    pubkey: '38f3b105ab9f4297433f3ecca04d569347f7e7566592af9fcf090b64feb5e4e4',
    sig: '3a7c14b498f343b7a92b6d93e25523a202fc850573595a522bf0314f6132fb57bc7f921d938578e5e5ede032bba7e3fa045f282ff497f01e1c458954fdd2a474',
    tags: [['t', 'bitcoin'], ['t', 'nostr'], ['t', 'sats']],
  };
  assert.equal(await sha256Hex(eventSerialization(ev)), ev.id, 'newlines, an emoji outside the BMP, tags');
  assert.equal(await verifyEvent(ev, schnorrVerify), true);
  assert.equal(await verifyEvent({ ...ev, content: ev.content + '!' }, schnorrVerify), false, 'changed content');
  assert.equal(await verifyEvent({ ...ev, tags: ev.tags.slice(1) }, schnorrVerify), false, 'changed tags');
  assert.equal(await verifyEvent({ ...ev, sig: ev.sig.replace(/^3/, '4') }, schnorrVerify), false, 'changed signature');
  // only the seven characters NIP-01 lists are escaped; other control characters stay verbatim
  assert.equal(eventSerialization({ ...ev, content: 'a\n"\\\u0001b' }).endsWith('"a\\n\\"\\\\\u0001b"]'), true);
});

test('secp256k1: BIP-340 test vectors 0 and 1 (sign with aux 0/1, verify), and a vector that must fail', async () => {
  const { schnorr } = await import('@noble/secp256k1');
  const V = [
    ['0000000000000000000000000000000000000000000000000000000000000003', 'F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9',
      '0000000000000000000000000000000000000000000000000000000000000000', '0000000000000000000000000000000000000000000000000000000000000000',
      'E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0'],
    ['B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF', 'DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659',
      '0000000000000000000000000000000000000000000000000000000000000001', '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89',
      '6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A'],
  ];
  for (const [sk, pk, aux, msg, sig] of V) {
    const h = (x) => fromHex(x.toLowerCase());
    assert.equal(toHex(schnorr.getPublicKey(h(sk))), pk.toLowerCase());
    assert.equal(toHex(await schnorr.signAsync(h(msg), h(sk), h(aux))), sig.toLowerCase());
    assert.equal(await schnorrVerify(h(sig), h(msg), h(pk)), true);
  }
  // vector 5: public key not on the curve
  assert.equal(await schnorrVerify(fromHex('6896bd60eeae296db48a229ff71dfe071bde413e6d43f917dc8dcf8c78de33418906d11ac976abccb20b091292bff4ea897efcb639ea871cfa95f6de339e4b0a'),
    fromHex('243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89'), fromHex('eefdea4cdb677750a420fee807eacf21eb9898ae79b9768766e4faa04a2d4a34')), false);
});

test('filters: lists are ORs, fields ANDs, an empty list matches nothing; unknown fields are refused', () => {
  const ev = { id: 'a'.repeat(64), pubkey: 'b'.repeat(64), created_at: 100, kind: RELAY_PROTO.KIND, tags: [['x', 'c'.repeat(64)]], content: '', sig: 'd'.repeat(128) };
  assert.equal(matchFilter(ev, { kinds: [RELAY_PROTO.KIND], '#x': ['c'.repeat(64)], authors: ['b'.repeat(64)] }), true);
  assert.equal(matchFilter(ev, { authors: [] }), false);
  assert.equal(matchFilter(ev, { '#x': ['e'.repeat(64)] }), false);
  assert.equal(matchFilter(ev, { since: 101 }), false);
  assert.equal(matchFilter(ev, { until: 100, since: 100 }), true);
  assert.equal(filterProblem({ kinds: [1], foo: 1 }), 'unsupported: filter contains unknown elements');
  assert.equal(filterProblem({ authors: ['B'.repeat(64)] }), 'invalid: bad authors');
  assert.equal(filterProblem({ '#x': ['anything'], limit: 0 }), null);
});

test('land signature: domain separation from joins and chain commands, bound to genesis, room, transport key, sequence', async () => {
  const p = await party();
  const piece = new TextEncoder().encode('{"t":"cmd"}');
  const head = { v: 1, g: G, room: 'b2'.repeat(32), tp: p.transport.pub, land: p.land.pub, seq: 7, t: 1000, m: 7, i: 0, n: 1, len: piece.length, h: await sha256Hex(piece) };
  const bytes = relayMessageBytes(head, piece);
  assert.equal(new TextDecoder().decode(bytes.subarray(0, RELAY_MSG_PREFIX.length)), RELAY_MSG_PREFIX);
  const sig = await p.land.sign(bytes);
  assert.equal(await verifyRelayMessage(head, piece, sig), true);
  for (const [k, v] of [['g', 'c3'.repeat(32)], ['room', 'd4'.repeat(32)], ['tp', 'e5'.repeat(32)], ['seq', 8], ['t', 1001]]) {
    const other = { ...head, [k]: v };
    if (k === 'seq') other.m = 8;
    assert.equal(await verifyRelayMessage(other, piece, sig), false, `another ${k}`);
  }
  // a relay message signature is never a join, and a join signature is never a relay message
  const auth = createAuth();
  const nonce = 'ab'.repeat(16);
  assert.equal(await auth.verifyJoin({ pub: p.land.pub, sig, nonce, hostId: 'local:x' }), false);
  const joinSig = await p.land.sign(joinMessage('local:x', nonce));
  assert.equal(await auth.verifyJoin({ pub: p.land.pub, sig: joinSig, nonce, hostId: 'local:x' }), true);
  assert.equal(await verifyRelayMessage(head, piece, joinSig), false);
  // nor a chain command, either way
  const c = { v: 1, g: G, land: p.land.pub, seq: 1, tk: 0, k: 'cmd', a: { t: 'order' } };
  const { s } = await signCommand(c, p.land.sign);
  assert.equal(await verifyCommand(c, s, G), true);
  assert.equal(await verifyRelayMessage(head, piece, s), false);
  assert.equal(await verifyEd25519(p.land.pub, sig, new TextEncoder().encode(commandText(c))), false);
  // the same bytes under the relay prefix are the only thing that verifies
  assert.equal(await verifyEd25519(p.land.pub, sig, bytes), true);
});

// ---------- the local relay ----------

test('dev relay: ephemeral events only, signatures checked, OK for every EVENT, EOSE at once, authors and tag filters, NIP-11', async () => {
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
  assert.ok(got.some((m) => m[0] === 'NOTICE'));
  assert.match(got.find((m) => m[0] === 'CLOSED')[2], /^unsupported:/);
  ws.close();
  const info = await (await fetch(r.url.replace('ws:', 'http:'), { headers: { accept: 'application/nostr+json' } })).json();
  assert.equal(info.limitation.max_message_length, RELAY_LIMITS.maxMessageBytes);
  assert.deepEqual(info.supported_nips, [1, 11]);
});

test('dev relay: per-author rate limit answers rate-limited with a delay; oversized messages are refused', async () => {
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

test('forged land signature, replay, another room, another genesis, wrong keys, oversized: dropped and counted', async () => {
  const liar = await lyingRelay();
  const [A, B, Z] = await Promise.all([party(), party(), party()]);
  // verifyTransport: this link also checks the transport signature (off by default: see the liveness test)
  const b = link(B, [A], { urls: [liar.url], limits: { verifyTransport: true } });
  await b.join('room');
  await subscribed(b);
  const dropped = () => b.stats().dropped;
  const seq = Date.now() * 1024;
  // a good one first
  const [good] = await craft(A, 'room', { seq, data: 'good' });
  liar.inject(good);
  await until(() => b.log.msgs.length === 1, 2000, 'the good message');
  // the same event again (from another relay, say): delivered once, counted as duplicate
  liar.inject(good);
  await until(() => b.stats().counts.duplicates === 1, 2000, 'duplicate');
  // forged: the land key is A's, the signature Z's
  for (const ev of await craft(A, 'room', { seq: seq + 1, data: 'forged', landSigner: Z.land })) liar.inject(ev);
  await until(() => dropped().badLandSig === 1, 2000, 'badLandSig');
  // replay: the same signed message in a new event (re-sealed, re-signed by A's transport key: a new id)
  const room = await roomFromName('room');
  const plain = await unseal(room, good.content);
  const again = await signEvent({ created_at: good.created_at, tags: good.tags, content: await seal(room, plain) }, A.transport);
  assert.notEqual(again.id, good.id);
  liar.inject(again);
  await until(() => dropped().replay === 1, 2000, 'replay');
  // another room: header for another room inside this room's tag; or sealed with another room's key
  for (const ev of await craft(A, 'room', { seq: seq + 2, headRoom: (await roomFromName('other')).id })) liar.inject(ev);
  for (const ev of await craft(A, 'room', { seq: seq + 3, sealRoom: 'other' })) liar.inject(ev);
  await until(() => dropped().wrongRoom === 2, 2000, 'wrongRoom x2');
  // another genesis
  for (const ev of await craft(A, 'room', { seq: seq + 4, genesis: 'ff'.repeat(32) })) liar.inject(ev);
  await until(() => dropped().wrongGenesis === 1, 2000, 'wrongGenesis');
  // A's land message carried by another transport key that B maps to A? B maps Z's transport key to nothing: unknown
  const zAsA = { land: A.land, transport: Z.transport };
  for (const ev of await craft(zAsA, 'room', { seq: seq + 5 })) liar.inject(ev);
  await until(() => dropped().unknown === 1, 2000, 'unknown transport');
  // a transport signature that does not verify
  const [t] = await craft(A, 'room', { seq: seq + 6 });
  liar.inject({ ...t, sig: t.sig.slice(0, -2) + (t.sig.endsWith('00') ? '11' : '00') });
  await until(() => dropped().badTransportSig === 1, 2000, 'badTransportSig');
  // oversized content
  const big = await signEvent({ created_at: Math.floor(Date.now() / 1000), tags: [[RELAY_PROTO.TAG, room.id]], content: 'A'.repeat(RELAY_PROTO.MAX_CONTENT_CHARS + 4) }, A.transport);
  liar.inject(big);
  await until(() => dropped().tooBig === 1, 2000, 'tooBig');
  // too old
  for (const ev of await craft(A, 'room', { seq: seq + 7, t: Math.floor(Date.now() / 1000) - RELAY_PROTO.MAX_AGE_S - 10 })) liar.inject(ev);
  await until(() => dropped().stale === 1, 2000, 'stale');
  assert.equal(b.log.msgs.length, 1, 'only the good message was delivered');
  assert.deepEqual(b.log.msgs.map((m) => m.data), ['good']);
  // and a payload over the maximum is refused at send()
  const a = link(A, [B], { urls: [liar.url] });
  await a.join('room');
  await assert.rejects(a.send('room', 'z'.repeat(RELAY_PROTO.MAX_PAYLOAD_BYTES + 1)), /payload over/);
  // messages arriving out of order within the window are delivered and counted as reordered
  for (const ev of await craft(A, 'room', { seq: seq + 20, data: 'later' })) liar.inject(ev);
  for (const ev of await craft(A, 'room', { seq: seq + 19, data: 'earlier' })) liar.inject(ev);
  await until(() => b.log.msgs.length === 3, 2000, 'reordered messages');
  assert.equal(b.stats().counts.reordered, 1);
});

test('too fast: a sender over its rate is dropped and counted', async () => {
  const liar = await lyingRelay();
  const [A, B] = await Promise.all([party(), party()]);
  const b = link(B, [A], { urls: [liar.url], limits: { eventsBurst: 3, eventsPerSecond: 0.5 } });
  await b.join('room');
  await subscribed(b);
  const seq = Date.now() * 1024;
  for (let i = 0; i < 6; i++) for (const ev of await craft(A, 'room', { seq: seq + i, data: `m${i}` })) liar.inject(ev);
  await until(() => b.log.msgs.length + b.stats().dropped.tooFast === 6, 3000, 'all handled');
  assert.equal(b.log.msgs.length, 3);
  assert.equal(b.stats().dropped.tooFast, 3);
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

test('broadcast provider (BroadcastChannel shim): tabs of one browser, no relay; strangers filtered', async () => {
  const chans = new Map();
  class Shim {
    constructor(name) { this.name = name; this.onmessage = null; if (!chans.has(name)) chans.set(name, new Set()); chans.get(name).add(this); }
    postMessage(data) { for (const c of chans.get(this.name)) if (c !== this) setTimeout(() => c.onmessage?.({ data: structuredClone(data) }), 0); }
    close() { chans.get(this.name).delete(this); }
  }
  const [A, B, X] = await Promise.all([party(), party(), party()]);
  const a = link(A, [B], { provider: broadcastProvider({ Channel: Shim }) });
  const b = link(B, [A], { provider: broadcastProvider({ Channel: Shim }) });
  const x = link(X, [A, B], { provider: broadcastProvider({ Channel: Shim }) });
  await a.join('room');
  await b.join('room');
  await x.join('room');
  await a.send('room', 'hello tab');
  await x.send('room', 'stranger');
  await b.send('room', 'x'.repeat(RELAY_PROTO.PIECE_BYTES * 2 + 5));
  await until(() => b.log.msgs.length === 1 && a.log.msgs.length === 1 && x.log.msgs.length === 2, 3000, 'messages');
  await sleep(100);
  assert.equal(b.log.msgs[0].data, 'hello tab');
  assert.equal(b.log.msgs[0].relay, 'broadcast');
  assert.equal(a.log.msgs[0].parts, 3);
  assert.equal(a.log.msgs.length, 1, 'X is not accepted by A: filtered before any check');
  assert.equal(b.stats().relays[0].url, 'broadcast');
  assert.equal(b.stats().usingReserve, false);
});

test('transport keys: fresh per call, restored from the stored secret, events verify; siteRelays falls back to the defaults', async () => {
  const k1 = await newTransportKey();
  const k2 = await newTransportKey();
  assert.notEqual(k1.pub, k2.pub);
  assert.deepEqual(await transportKeyFrom(k1.secret), k1);
  const ev = await signEvent({ created_at: 1, tags: [], content: 'x' }, k1);
  assert.equal(ev.kind, RELAY_PROTO.KIND);
  assert.equal(await verifyEventSig(ev), true);
  assert.equal(await verifyEventSig({ ...ev, pubkey: k2.pub }), false);
  assert.deepEqual(siteRelays({ mode: 'static' }), { own: [...DEFAULT_RELAYS.own], reserve: [...DEFAULT_RELAYS.reserve] });
  assert.deepEqual(siteRelays({ relays: { own: ['wss://own.example'], reserve: [] } }), { own: ['wss://own.example'], reserve: [] });
  for (const u of DEFAULT_RELAYS.reserve) assert.match(u, /^wss:\/\//);
});

test('dev relay: forged events naming another key do not spend its budget; a connection sending junk is limited, then closed', async () => {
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

// ---------- proof of work in open rooms (sim/relay-work.js) ----------

test('proof of work: SHA-256 as WebCrypto; a stamp is bound to world, room, transport key, land key and a recent window; the default in Node', async () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 176, 1000, 23000]) {
    const b = crypto.getRandomValues(new Uint8Array(Math.min(n, 65536)));
    assert.equal(toHex(sha256Sync(b)), toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', b))), `${n} bytes`);
  }
  const N = await party();
  const room = (await roomFromName('hello')).id;
  const st = await stampFor(N, 'hello', { bits: 16 });
  assert.ok(st.bits >= 16);
  const wc = new Uint8Array(await crypto.subtle.digest('SHA-256', workBytes(G, room, N.transport.pub, st.lc, st.window, st.nonce)));
  assert.ok(wc[0] === 0 && wc[1] === 0, 'WebCrypto agrees: 16 zero bits');
  assert.equal(workBits(G, room, N.transport.pub, st.lc, st.window, st.nonce), st.bits);
  const t = st.window * WORK.WINDOW_S + 10;
  const ev = (extra = {}, s2 = st) => ({ pubkey: N.transport.pub, created_at: t, tags: [['x', room], stampTag(s2)], ...extra });
  assert.ok(checkStamp(ev(), G, room).bits >= 16, 'valid');
  assert.ok(checkStamp(ev({ created_at: t + WORK.WINDOW_S }), G, room).bits >= 16, 'valid in the next window too');
  assert.equal(checkStamp(ev({ created_at: t + 2 * WORK.WINDOW_S }), G, room).problem, 'old or future window', 'an old window');
  assert.equal(checkStamp(ev({ created_at: t - WORK.WINDOW_S }), G, room).problem, 'old or future window', 'a future window');
  assert.ok(checkStamp(ev(), G, 'ab'.repeat(32)).bits < 16, 'another room');
  assert.ok(checkStamp(ev(), 'cd'.repeat(32), room).bits < 16, 'another world');
  assert.ok(checkStamp(ev({ pubkey: (await newTransportKey()).pub }), G, room).bits < 16, 'another transport key');
  assert.ok(checkStamp(ev({}, { ...st, lc: landCommit(G, room, (await party()).land.pub) }), G, room).bits < 16, 'another land key');
  assert.equal(checkStamp(ev({ tags: [['x', room]] }), G, room).problem, 'no stamp');
  assert.equal(checkStamp(ev({ tags: [['x', room], ['pow', st.lc, String(st.window), 'zz'.repeat(8)]] }), G, room).problem, 'no stamp', 'malformed');
  // the default difficulty, searched on this thread (the page searches it in a worker)
  const t0 = performance.now();
  const def = await stampFor(N, 'hello', { bits: WORK.BITS });
  const ms = performance.now() - t0;
  console.log(`proof of work: ${WORK.BITS} bits in Node took ${Math.round(ms)} ms (random: the average is about 0.6 s on a Ryzen 9 5900X)`);
  assert.ok(def.bits >= WORK.BITS);
});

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
    if (i % 3 === 2) tags.push(['pow', 'ab'.repeat(32), String(workWindow(now)), toHex(crypto.getRandomValues(new Uint8Array(8)))]);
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

test('open room: valid-looking events from many fresh land keys without the work are dropped before unsealing', async () => {
  const liar = await lyingRelay();
  const [K, N] = await Promise.all([party(), party()]);
  const k = link(K, [], { urls: [liar.url], limits: { workBits: 12 } });
  await k.join('hello', { open: true });
  await subscribed(k);
  const room = (await roomFromName('hello')).id;
  const w = workWindow(Math.floor(Date.now() / 1000));
  const fakes = await Promise.all(Array.from({ length: 200 }, () => party()));
  let i = 0;
  for (const F of fakes) {
    // sealed for the room and signed by a real land key, as a claim would be; half without a stamp,
    // half with a stamp of the right shape whose work falls short
    let stamp = null;
    if (i++ % 2) {
      const lc = landCommit(G, room, F.land.pub);
      let nonce;
      do nonce = toHex(crypto.getRandomValues(new Uint8Array(8))); while (workBits(G, room, F.transport.pub, lc, w, nonce) >= 12);
      stamp = { lc, window: w, nonce };
    }
    for (const ev of await craft(F, 'hello', { seq: Date.now() * 1024, data: '{"t":"claim"}', stamp })) liar.inject(ev);
  }
  await until(() => k.stats().dropped.noWork === 200, 5000, 'the 200 dropped');
  assert.equal(k.stats().counts.unsealed, 0, 'none was unsealed');
  assert.equal(k.stats().counts.workChecked, 200, 'one hash each');
  assert.equal(k.log.msgs.length, 0);
  assert.equal(k.strangerKeys.size, 0, 'no stranger budget was made for any of them');
  // a real newcomer with the work, right after: delivered
  for (const ev of await craft(N, 'hello', { seq: Date.now() * 1024, data: '{"t":"claim"}', stamp: await stampFor(N, 'hello', { bits: 12 }) })) liar.inject(ev);
  await until(() => k.log.msgs.length === 1, 3000, 'the real claim');
  assert.equal(k.log.msgs[0].land, N.land.pub);
  assert.equal(k.stats().counts.unsealed, 1);
});

test('open room: work for another room, world, land key, transport key, an old or future window, or too little, is refused', async () => {
  const liar = await lyingRelay();
  const [K, N, Z] = await Promise.all([party(), party(), party()]);
  const k = link(K, [], { urls: [liar.url], limits: { workBits: 16 } });
  await k.join('hello', { open: true });
  await subscribed(k);
  const w = workWindow(Math.floor(Date.now() / 1000));
  const other = (await roomFromName('another room')).id;
  const bad = [
    ['another room', await stampFor(N, 'hello', { bits: 16, room: other })],
    ['another world', await stampFor(N, 'hello', { bits: 16, genesis: 'cd'.repeat(32) })],
    ['another transport key', await stampFor(N, 'hello', { bits: 16, tp: Z.transport.pub })],
    ['an old window', await stampFor(N, 'hello', { bits: 16, window: w - 2 })],
    ['a future window', await stampFor(N, 'hello', { bits: 16, window: w + 1 })],
    ['too little work', await (async () => { for (;;) { const s = await stampFor(N, 'hello', { bits: 8 }); if (s.bits < 16) return s; } })()],
  ];
  let seq = Date.now() * 1024;
  for (const [, stamp] of bad) for (const ev of await craft(N, 'hello', { seq: seq++, stamp })) liar.inject(ev);
  await until(() => k.stats().dropped.noWork === bad.length, 3000, 'refused before unsealing');
  assert.equal(k.stats().counts.unsealed, 0);
  // work done for another land key (Z's), carried by N's message: refused once unsealed
  for (const ev of await craft(N, 'hello', { seq: seq++, stamp: await stampFor(N, 'hello', { bits: 16, land: Z.land.pub }) })) liar.inject(ev);
  await until(() => k.stats().dropped.noWork === bad.length + 1, 3000, 'another land key refused');
  assert.equal(k.stats().counts.unsealed, 1);
  assert.equal(k.log.msgs.length, 0);
  // the control: the right work is delivered
  for (const ev of await craft(N, 'hello', { seq: seq++, stamp: await stampFor(N, 'hello', { bits: 16 }) })) liar.inject(ev);
  await until(() => k.log.msgs.length === 1, 3000, 'the right work');
});

test('open room: a newcomer that joins AFTER a burst of valid stamps gets its claim through at the fixed difficulty; its retries reuse the stamp', async () => {
  // the relay limits nothing per address here, as if every attacker key came from its own address
  const r = await relay({ limits: { openBurst: 1e6, openPerSecond: 1e6 } });
  const K = await party();
  const lim = { workBits: 10 };
  const k = link(K, [], { urls: [r.url], limits: lim });
  await k.join('hello', { open: true });
  await subscribed(k);
  // the burst: 60 real land keys with valid stamps, 10 of them far above the difficulty (an attacker
  // with computing power), each sending 10 valid messages, 200 a second through 5 connections
  const att = await Promise.all(Array.from({ length: 60 }, () => party()));
  const pool = [];
  for (let j = 0; j < att.length; j++) {
    const stamp = await stampFor(att[j], 'hello', { bits: j < 10 ? 16 : 10 });
    const seq0 = Date.now() * 1024;
    for (let i = 0; i < 10; i++) pool.push(...(await craft(att[j], 'hello', { seq: seq0 + i, data: `{"t":"claim","junk":${i}}`, stamp })));
  }
  pool.sort(() => Math.random() - 0.5);
  const socks = await Promise.all([0, 1, 2, 3, 4].map(() => anonSocket(r.url)));
  let sent = 0;
  const t0 = Date.now();
  await new Promise((done) => {
    const flood = setInterval(() => {
      for (let j = 0; j < 20 && sent < pool.length; j++, sent++) socks[sent % 5].send(JSON.stringify(['EVENT', pool[sent]]));
      if (sent === pool.length) { clearInterval(flood); done(); }
    }, 100);
  });
  await until(() => k.log.msgs.length + k.stats().dropped.tooFast === pool.length, 10000, 'the burst handled');
  const burstS = (Date.now() - t0) / 1000;
  const attackerDelivered = k.log.msgs.length;
  assert.ok(attackerDelivered <= LINK_LIMITS.strangerEventsBurst + LINK_LIMITS.strangerEventsPerSecond * burstS + 5, `the shared cap held the burst (${attackerDelivered} delivered in ${burstS.toFixed(1)} s)`);
  assert.equal(k.stats().dropped.noWork, 0, 'valid stamps at the fixed difficulty, whatever came before, are not refused');
  // a newcomer that heard none of it joins now: it searches at the site's difficulty, which is all it needs
  const N = await party();
  const n = link(N, [], { urls: [r.url], limits: lim });
  await n.join('hello', { open: true });
  await subscribed(n);
  const t1 = Date.now();
  await n.send('hello', '{"t":"claim","real":0}');
  await until(() => k.log.msgs.some((m) => m.land === N.land.pub), 5000, 'the late newcomer\'s claim');
  const tookMs = Date.now() - t1;
  // its retries (one-world resends an unanswered claim, seconds apart) reuse the same stamp while its
  // window is valid
  for (let i = 1; i <= 3; i++) { await sleep(1000); await n.send('hello', `{"t":"claim","real":${i}}`); }
  await until(() => k.log.msgs.filter((m) => m.land === N.land.pub).length === 4, 3000, 'the retries');
  console.log(`late newcomer: burst of ${pool.length} valid events (${attackerDelivered} delivered); the newcomer's claim through in ${tookMs} ms; its search ${JSON.stringify(n.stats().work.last)}`);
  assert.ok(tookMs <= 5000);
  assert.equal(n.stats().work.bits, 10, 'the newcomer searched at the fixed difficulty');
  assert.equal(n.stats().counts.workSolved, 1, 'one search: the retries reused the stamp');
  assert.equal(k.log.drops.filter((d) => d.transport === N.transport.pub).length, 0, 'nothing of the newcomer dropped');
});

test('open room: the pre-check of a junk event costs one hash, however much valid traffic came before', async () => {
  // no relay: the link's synchronous pre-check (_precheck, what runs in the socket handler before
  // anything is queued) is fed directly; the per-relay pre-check bucket is opened wide to measure it
  const stub = { name: 'stub', start() {}, setFilter() {}, publish() {}, relays: () => [], usingReserve: () => false, close() {} };
  const bits = 6;
  const k = new RelayLink({ provider: stub, genesis: G, land: { pub: 'e1'.repeat(32), sign: async () => '00'.repeat(64) }, transport: { pub: 'e2'.repeat(32), secret: 'e3'.repeat(32) },
    limits: { workBits: bits, strangerPrecheckBurst: 1e9, strangerPrecheckPerSecond: 1e9 }, solveWork: async () => null });
  cleanup.push(() => k.close());
  {
    const roomId = await k.join('hello', { open: true });
    const now = Math.floor(Date.now() / 1000);
    const w = workWindow(now);
    const hex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));
    const ev = (pubkey, extraTags) => ({ id: hex(32), pubkey, created_at: now, kind: RELAY_PROTO.KIND, tags: [['x', roomId], ...extraTags], content: 'x', sig: hex(64) });
    // junk: half without a stamp, half with a made-up one whose work falls short
    const junk = Array.from({ length: 2000 }, (_, i) => {
      const tp = hex(32);
      if (i % 2) return ev(tp, []);
      let s;
      do s = { lc: hex(32), window: w, nonce: hex(8) }; while (workBits(G, roomId, tp, s.lc, s.window, s.nonce) >= bits);
      return ev(tp, [stampTag(s)]);
    });
    const pass = () => {
      const c0 = k.stats().counts.workChecked, d0 = k.stats().dropped.noWork;
      const t = performance.now();
      for (const e of junk) assert.equal(k._precheck(e, 'r'), null);
      const us = ((performance.now() - t) * 1000) / junk.length;
      assert.equal(k.stats().counts.workChecked - c0, junk.length, 'one stamp check (one hash) per junk event');
      assert.equal(k.stats().dropped.noWork - d0, junk.length);
      return us;
    };
    pass();   // warm up
    const before = Math.min(pass(), pass());
    // the history: 16384 events with distinct valid stamps (new transport and land commitments each)
    for (let i = 0; i < 16384; i++) {
      const tp = hex(32), lc = hex(32);
      const r = await solveWork({ genesis: G, roomId, tp, lc, window: w, bits, sliceMs: Infinity });
      assert.ok(k._precheck(ev(tp, [stampTag({ lc, window: w, nonce: r.nonce })]), 'r'), 'a valid stamp passes the pre-check');
    }
    const after = Math.min(pass(), pass());
    console.log(`pre-check of a junk event: ${before.toFixed(1)} µs before, ${after.toFixed(1)} µs after 16384 valid stamps`);
    assert.ok(after <= 3 * before + 20, `the pre-check does not grow with past traffic (${before.toFixed(1)} µs before, ${after.toFixed(1)} µs after)`);
    assert.equal(k.strangerKeys.size, 0, 'nothing before the land signature made a stranger budget');
  }
});

test('dev relay: the World-wide ceiling on new keys in open rooms holds whatever the number of addresses (command-line flags); it needs the work checked', async () => {
  // scripts/dev-relay.mjs as the project's relay would run: the World's genesis and work, and the ceiling
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/dev-relay.mjs'), '--port', '0', '--genesis', G, '--work-bits', '8', '--world-new-keys', '4,0.01'], { stdio: ['ignore', 'pipe', 'pipe'] });
  cleanup.push(() => child.kill());
  const { url, line } = await new Promise((res, rej) => {
    let out = '';
    child.stdout.on('data', (d) => { out += d; const m = /listening on (ws:\/\/[^/\s]+)\//.exec(out); if (m) res({ url: m[1], line: out }); });
    child.once('exit', (code) => rej(new Error(`dev-relay exited ${code}`)));
  });
  assert.match(line, /World-wide ceiling: worldNewKeys 4 burst, 0\.01\/s/);
  // without --genesis the relay does not check work, a new key would cost nothing: refused
  const noWork = spawnSync(process.execPath, [path.join(ROOT, 'scripts/dev-relay.mjs'), '--port', '0', '--world-new-keys', '4,0.01'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(noWork.status, 2);
  assert.match(noWork.stderr, /--world-new-keys needs --genesis/);
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const answer = async (ws, ev) => {
    ws.send(JSON.stringify(['EVENT', ev]));
    await until(() => ws.oks.some((m) => m[1] === ev.id), 3000, 'an answer');
    return ws.oks.find((m) => m[1] === ev.id);
  };
  const stamped = async (P, content) => signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(P, 'hello', { bits: 8 }))], content }, P.transport);
  // junk spends no ceiling: a valid stamp on an event whose signature fails, and an event without work
  const J = await party();
  const j = await anonSocket(url, '127.0.0.20');
  const bad = await stamped(J, 'real');
  for (let i = 0; i < 5; i++) assert.match((await answer(j, { ...bad, content: `forged ${i}` }))[3], /^invalid: bad id or signature/);
  assert.match((await answer(j, await signEvent({ created_at: now, tags: [['x', room], ['pow', 'ab'.repeat(32), String(workWindow(now)), '00'.repeat(8)]], content: 'no work' }, J.transport)))[3], /^pow: /);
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
  // the same in-process, with the counts: a RelayCore option, off by default, refused without work
  assert.equal(RELAY_LIMITS.worldNewKeys, null);
  assert.ok(!Object.keys(RELAY_LIMITS).some((k) => /^world/.test(k) && k !== 'worldNewKeys'), 'no other World-wide ceiling');
  await assert.rejects(startDevRelay({ port: 0, limits: { worldNewKeys: { burst: 2, perSecond: 0.01 } } }), /worldNewKeys needs limits\.work/);
  const r = await relay({ limits: { work: { genesis: G, bits: 8 }, worldNewKeys: { burst: 2, perSecond: 0.01 } } });
  const ws = await Promise.all([0, 1, 2].map((i) => anonSocket(r.url, `127.0.0.${50 + i}`)));
  const oks = [];
  for (let i = 0; i < 3; i++) oks.push((await answer(ws[i], await stamped(P[i], `in-process ${i}`)))[2]);
  oks.push((await answer(ws[0], await stamped(P[0], 'in-process again')))[2]);
  oks.push((await answer(ws[1], await stamped(P[1], 'in-process again')))[2]);
  assert.deepEqual(oks, [true, true, false, true, true]);
  assert.equal(r.core.counts.newKeysLimited, 1);
  assert.equal(r.core.counts.openLimited, 0, 'no address went over its own budget');
});

test('dev relay: one transport key with one stamp, flooding an open room from many addresses as fast as its buckets allow, does not lock a newcomer out', async () => {
  // the project's relay as cloud-relay would configure it: the work checked, the new-key ceiling on
  const r = await relay({ limits: { work: { genesis: G, bits: 8 }, worldNewKeys: { burst: 4, perSecond: 0.01 } } });
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const answer = async (ws, ev) => {
    ws.send(JSON.stringify(['EVENT', ev]));
    await until(() => ws.oks.some((m) => m[1] === ev.id), 5000, 'an answer');
    return ws.oks.find((m) => m[1] === ev.id);
  };
  // a keeper already in the room before the flood
  const K = await party();
  const kws = await anonSocket(r.url, '127.0.1.1');
  assert.equal((await answer(kws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(K, 'hello', { bits: 8 }))], content: 'keeper' }, K.transport)))[2], true);
  // the attacker: ONE key, ONE stamp (one search), 20 addresses, each address's whole open-room budget
  const A = await party();
  const st = stampTag(await stampFor(A, 'hello', { bits: 8 }));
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
  const claim = await answer(nws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(N, 'hello', { bits: 8 }))], content: 'claim' }, N.transport));
  assert.equal(claim[2], true, `the newcomer's claim is accepted (${claim[3]})`);
  // and the keeper's answer in the open room too
  const ans = await answer(kws, await signEvent({ created_at: now, tags: [['x', room], stampTag(await stampFor(K, 'hello', { bits: 8 }))], content: 'answer' }, K.transport));
  assert.equal(ans[2], true, `the keeper's answer is accepted (${ans[3]})`);
  assert.equal(r.core.counts.newKeysLimited, 0, 'three new keys, under the ceiling: the flood spent one unit of it');
});

test('dev relay: open-room events are charged per source address (its connections share it); with a genesis the relay checks the work itself', async () => {
  const r = await relay({ limits: { openBurst: 3, openPerSecond: 0.01 } });
  const room = (await roomFromName('hello')).id;
  const now = Math.floor(Date.now() / 1000);
  const N = await party();
  const st = await stampFor(N, 'hello', { bits: 12 });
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
  assert.deepEqual([...r.core.sources.keys()].sort(), ['127.0.0.1', '127.0.0.3']);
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

// ---------- no WebRTC ----------

test('no-webrtc: the guard removes the peer connection, its aliases and the rest of the RTC family', async () => {
  const name = ['RTC', 'Peer', 'Connection'].join('');
  globalThis[name] = class {};
  globalThis[`webkit${name}`] = globalThis[name];
  globalThis.RTCDataChannel = class {};
  globalThis.RTCnotAnInterface = 1;   // lowercase after RTC: not an interface name, left alone
  const mod = await import(`../client/no-webrtc.js?fresh=${Date.now()}`);
  assert.equal(globalThis[name], undefined);
  assert.equal(globalThis[`webkit${name}`], undefined);
  assert.equal(globalThis.RTCDataChannel, undefined);
  assert.deepEqual([...mod.REMOVED_RTC].sort(), [name, 'RTCDataChannel', `webkit${name}`].sort());
  assert.equal(mod.noWebRTC(), true);
  delete globalThis.RTCnotAnInterface;
});

test('build-site: no WebRTC name anywhere in dist/, connect-src lists exactly the relays, relays in site-config.js', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-relay-build-'));
  cleanup.push(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const build = (out, extra = [], cwdRoot = ROOT) => spawnSync(process.execPath, [path.join(cwdRoot, 'scripts/build-site.mjs'), '--out', out, ...extra], { encoding: 'utf8', env: { ...process.env, ERAFABER_OWN_RELAYS: '', ERAFABER_RESERVE_RELAYS: '', ERAFABER_WORK_BITS: '' } });
  const out = path.join(tmp, 'dist');
  const res = build(out, ['--own-relay', 'wss://relay.erafaber.example', '--own-relay', 'ws://127.0.0.1:7777']);
  assert.equal(res.status, 0, res.stderr);
  const csp = /Content-Security-Policy: (.*)/.exec(fs.readFileSync(path.join(out, '_headers'), 'utf8'))[1].split('; ');
  const connect = csp.find((d) => d.startsWith('connect-src ')).split(' ').slice(1);
  const origins = DEFAULT_RELAYS.reserve.map((u) => new URL(u).origin.replace('https:', 'wss:'));
  assert.deepEqual(connect, ["'self'", 'wss://relay.erafaber.example', 'ws://127.0.0.1:7777', ...DEFAULT_RELAYS.reserve, 'ws://127.0.0.1:*', 'ws://localhost:*']);
  assert.ok(!connect.includes('wss:'), 'no blanket wss:');
  assert.ok(origins.length > 0);
  const cfg = fs.readFileSync(path.join(out, 'site-config.js'), 'utf8');
  assert.match(cfg, /relays: \{"own":\["wss:\/\/relay\.erafaber\.example","ws:\/\/127\.0\.0\.1:7777"\],"reserve":\[/);
  // the proof of work of open rooms: the fixed difficulty, by default and overridden, read by the page with siteWork
  assert.ok(cfg.includes(`relayWork: ${JSON.stringify({ bits: WORK.BITS })}`), cfg);
  const out2 = path.join(tmp, 'dist-work');
  assert.equal(build(out2, ['--work-bits', '18']).status, 0);
  assert.ok(fs.readFileSync(path.join(out2, 'site-config.js'), 'utf8').includes('relayWork: {"bits":18}'));
  assert.deepEqual(siteWork({ relayWork: { bits: 18 } }), { workBits: 18 });
  assert.deepEqual(siteWork({ mode: 'static' }), {}, 'none given: the link defaults (WORK.BITS)');
  assert.notEqual(build(path.join(tmp, 'dist-bad'), ['--work-bits', 'lots']).status, 0);
  assert.ok(fs.existsSync(path.join(out, 'work-worker.js')), 'the proof-of-work worker is in dist/');
  assert.ok(fs.existsSync(path.join(out, 'vendor/noble-secp256k1/index.js')), 'the secp256k1 library is vendored');
  const re = new RegExp(['RTC', 'Peer', 'Connection'].join(''), 'i');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(out)) assert.ok(!re.test(fs.readFileSync(f, 'latin1')), `${f} names WebRTC`);
  // a plain ws:// relay that is not loopback is refused
  const bad = build(path.join(tmp, 'bad'), ['--own-relay', 'ws://relay.example']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /wss:\/\/ only/);
  // a copy of the sources with the name planted in one client file: the build fails
  const copy = path.join(tmp, 'src');
  for (const d of ['client', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
  fs.appendFileSync(path.join(copy, 'client/util.js'), `\n// new ${['RTC', 'Peer', 'Connection'].join('')}()\n`);
  const planted = build(path.join(tmp, 'planted'), [], copy);
  assert.equal(planted.status, 1);
  assert.match(planted.stderr, /util\.js names WebRTC/);
});
