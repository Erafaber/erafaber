// The relay link's rules in memory (client/relay-link.js, delivery relay-link): what a link drops and
// counts (forged land signatures, replays, other rooms and worlds, unknown keys, bad transport
// signatures, oversized, stale, too fast, out of order), the proof of work of open rooms
// (net/relay-work.js), the broadcast provider, transport keys; the protocol module
// (net/relay-proto.js: NIP-01 ids and signatures, filters); domain separation of the land signature
// (net/auth.js); the no-WebRTC rule (client/no-webrtc.js, scripts/build-site.mjs).
//
// What needs real relays and real WebSockets (blockchain/relay/node-relay.mjs, the cloud Worker, floods from
// many loopback addresses, reconnects, the reserve) is in test/real/relay.test.js, run by
// `npm run test:real` (NOTES.md "Tests split: pure and real"). The lying relay
// here is SimLiar (test/lib/sim-liar.js) on a virtual clock (test/lib/sim-clock.js): bounds are virtual
// milliseconds.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RelayLink, broadcastProvider, siteWork, LINK_LIMITS } from '../client/relay-link.js';
import { newTransportKey, transportKeyFrom, signEvent, roomFromName, seal, unseal, schnorrVerify, verifyEventSig } from '../client/relay-crypto.js';
import { RELAY_PROTO, eventSerialization, eventIdBytes, verifyEvent, matchFilter, filterProblem, fromHex, toHex, sha256Hex } from '../net/relay-proto.js';
import { relayMessageBytes, verifyRelayMessage, createAuth, joinMessage, RELAY_MSG_PREFIX, verifyEd25519 } from '../net/auth.js';
import { WORK, sha256Sync, solveWork, landCommit, workBits, workBytes, workWindow, checkStamp, stampTag } from '../net/relay-work.js';
import { blockSigText, consentText, drawText, orderSigText } from '../blockchain/src/chain.js';
import { markText } from '../blockchain/src/keepers.js';
import { worldIn } from '../scripts/dev-host.mjs';
import { SimClock, rng } from './lib/sim-clock.js';
import { SimLiar } from './lib/sim-liar.js';
import { SimNet } from './lib/sim-net.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const G = 'a1'.repeat(32);
const cleanup = [];
after(async () => { for (const f of cleanup.splice(0).reverse()) await f(); });

// ---------- simulated time ----------

/** The open clock of the running simTest (one at a time: node:test runs a file's tests in order). */
let clock = null;
/** ms since 1970: the virtual clock's while a simTest runs, else the wall clock. */
const now = () => (clock ? clock.now() : Date.now());

/**
 * A test on a virtual clock (test/lib/sim-clock.js): S.until(cond, ms, what) and S.run(promise) drive
 * it; S.liar() is a lying relay in memory. The clock, every link and the global timers are given back
 * when the test ends, whatever happens.
 */
function simTest(name, fn) {
  test(name, async () => {
    clock = new SimClock({ seed: `relay:${name}` });
    const S = {
      clock,
      now: () => clock.now(),
      run: (p, opts) => clock.run(p, opts),
      until: (cond, ms = 5000, what = 'condition') => clock.run(cond, { maxMs: ms, what }),
      sleep: (ms) => clock.run(clock.sleep(ms)),
      liar: (opts) => new SimLiar(clock, opts),
    };
    try { await fn(S); } finally {
      for (const f of cleanup.splice(0).reverse()) await f();
      clock.close();
      clock = null;
    }
  });
}

async function party() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  const land = { pub: toHex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), sign: async (bytes) => toHex(new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, bytes))) };
  return { land, transport: await newTransportKey() };
}
const entry = (p) => ({ land: p.land.pub, transport: p.transport.pub });

/** A link with a message log, on the open clock, through `provider` (a SimLiar's or another). Link: a SimNet endpoint's. */
function link(me, accept, { provider, limits = {}, genesis = G, Link = RelayLink } = {}) {
  const log = { msgs: [], incomplete: [], drops: [] };
  const l = new Link({
    provider, genesis, land: me.land, transport: me.transport, now,
    accept: accept.map(entry), limits,
    onMessage: (m) => log.msgs.push(m), onIncomplete: (x) => log.incomplete.push(x), onDrop: (d) => log.drops.push(d),
  });
  l.log = log;
  cleanup.push(() => l.close());
  return l;
}
const subscribed = (S, ...links) => S.until(() => links.every((l) => l.stats().relays.some((r) => r.subscribed)), 5000, 'subscriptions');

/**
 * A proof of work (net/relay-work.js) for `sender` in a room, with hooks to make it wrong: another
 * room, genesis, land key or transport key, another window. → the stamp {lc, window, nonce, bits}.
 */
async function stampFor(sender, roomName, { bits = 10, genesis = G, room = null, land = null, tp = null, window = workWindow(Math.floor(now() / 1000)) } = {}) {
  const roomId = room || (await roomFromName(roomName)).id;
  const lc = landCommit(genesis, roomId, land || sender.land.pub);
  const r = await solveWork({ genesis, roomId, tp: tp || sender.transport.pub, lc, window, bits, sliceMs: Infinity });
  return { lc, window, nonce: r.nonce, bits: r.bits };
}

/**
 * The event a sender would publish, with hooks to break it (tests of what the receiver drops). stamp:
 * an open room's work. transportSig false: the real event id and a zero transport signature (as
 * test/lib/sim-net.js; for links that do not check it, LINK_LIMITS.verifyTransport false: Schnorr
 * costs about 3 ms an event in pure JavaScript).
 */
async function craft(sender, roomName, { seq, data = 'hi', genesis = G, headRoom = null, sealRoom = null, landSigner = null, t = Math.floor(now() / 1000), pieces = null, stamp = null, transportSig = true } = {}) {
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
    out.push(transportSig ? await signEvent({ created_at: t, tags, content }, sender.transport) : await unsignedEvent({ created_at: t, tags, content }, sender.transport));
  }
  return out;
}
/** An event with its real id and a zero transport signature (test/lib/sim-net.js unsignedEvent). */
async function unsignedEvent({ created_at, tags, content, kind = RELAY_PROTO.KIND }, key) {
  const ev = { pubkey: key.pub, created_at, kind, tags, content };
  return { id: toHex(await eventIdBytes(ev)), ...ev, sig: '0'.repeat(128) };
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

test('land signature: domain separation from joins and all that a key signs in the chain, bound to genesis, room, transport key, sequence', async () => {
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
  // nor what the same key signs in the chain, either way: an order, a consent, a block, its draw, the mark of a keeper
  const order = { by: p.land.pub, entry: 'order', input: '{}', kind: 'call', program: 'erafaber.lands', seq: 1 };
  const texts = [orderSigText(order, G), consentText(G, p.land.pub, 1), blockSigText(G), drawText(G, 1), markText(G, 1, G)];
  assert.equal(new Set(texts.map((x) => x.slice(0, x.indexOf('\n')))).size, texts.length, 'each has a first line of its own');
  for (const text of texts) {
    const as = new TextEncoder().encode(text), s = await p.land.sign(as);
    assert.equal(await verifyEd25519(p.land.pub, s, as), true);
    assert.equal(await verifyRelayMessage(head, piece, s), false, text.slice(0, 30));
    assert.equal(await auth.verifyJoin({ pub: p.land.pub, sig: s, nonce, hostId: 'local:x' }), false, text.slice(0, 30));
    assert.equal(await verifyEd25519(p.land.pub, sig, as), false, text.slice(0, 30));
    assert.equal(await verifyEd25519(p.land.pub, joinSig, as), false, text.slice(0, 30));
  }
  // the same bytes under the relay prefix are the only thing that verifies
  assert.equal(await verifyEd25519(p.land.pub, sig, bytes), true);
});

// ---------- the local relay ----------

simTest('forged land signature, replay, another room, another genesis, wrong keys, oversized: dropped and counted', async (S) => {
  const liar = S.liar();
  const [A, B, Z] = await Promise.all([party(), party(), party()]);
  // verifyTransport: this link also checks the transport signature (off by default: see the liveness test)
  const b = link(B, [A], { provider: liar.provider(), limits: { verifyTransport: true } });
  await S.run(b.join('room'));
  await subscribed(S, b);
  const dropped = () => b.stats().dropped;
  const seq = S.now() * 1024;
  // a good one first
  const [good] = await craft(A, 'room', { seq, data: 'good' });
  liar.inject(good);
  await S.until(() => b.log.msgs.length === 1, 2000, 'the good message');
  // the same event again (from another relay, say): delivered once, counted as duplicate
  liar.inject(good);
  await S.until(() => b.stats().counts.duplicates === 1, 2000, 'duplicate');
  // forged: the land key is A's, the signature Z's
  for (const ev of await craft(A, 'room', { seq: seq + 1, data: 'forged', landSigner: Z.land })) liar.inject(ev);
  await S.until(() => dropped().badLandSig === 1, 2000, 'badLandSig');
  // replay: the same signed message in a new event (re-sealed, re-signed by A's transport key: a new id)
  const room = await roomFromName('room');
  const plain = await unseal(room, good.content);
  const again = await signEvent({ created_at: good.created_at, tags: good.tags, content: await seal(room, plain) }, A.transport);
  assert.notEqual(again.id, good.id);
  liar.inject(again);
  await S.until(() => dropped().replay === 1, 2000, 'replay');
  // another room: header for another room inside this room's tag; or sealed with another room's key
  for (const ev of await craft(A, 'room', { seq: seq + 2, headRoom: (await roomFromName('other')).id })) liar.inject(ev);
  for (const ev of await craft(A, 'room', { seq: seq + 3, sealRoom: 'other' })) liar.inject(ev);
  await S.until(() => dropped().wrongRoom === 2, 2000, 'wrongRoom x2');
  // another genesis
  for (const ev of await craft(A, 'room', { seq: seq + 4, genesis: 'ff'.repeat(32) })) liar.inject(ev);
  await S.until(() => dropped().wrongGenesis === 1, 2000, 'wrongGenesis');
  // A's land message carried by another transport key that B maps to A? B maps Z's transport key to nothing: unknown
  const zAsA = { land: A.land, transport: Z.transport };
  for (const ev of await craft(zAsA, 'room', { seq: seq + 5 })) liar.inject(ev);
  await S.until(() => dropped().unknown === 1, 2000, 'unknown transport');
  // a transport signature that does not verify
  const [t] = await craft(A, 'room', { seq: seq + 6 });
  liar.inject({ ...t, sig: t.sig.slice(0, -2) + (t.sig.endsWith('00') ? '11' : '00') });
  await S.until(() => dropped().badTransportSig === 1, 2000, 'badTransportSig');
  // oversized content
  const big = await signEvent({ created_at: Math.floor(S.now() / 1000), tags: [[RELAY_PROTO.TAG, room.id]], content: 'A'.repeat(RELAY_PROTO.MAX_CONTENT_CHARS + 4) }, A.transport);
  liar.inject(big);
  await S.until(() => dropped().tooBig === 1, 2000, 'tooBig');
  // too old
  for (const ev of await craft(A, 'room', { seq: seq + 7, t: Math.floor(S.now() / 1000) - RELAY_PROTO.MAX_AGE_S - 10 })) liar.inject(ev);
  await S.until(() => dropped().stale === 1, 2000, 'stale');
  assert.equal(b.log.msgs.length, 1, 'only the good message was delivered');
  assert.deepEqual(b.log.msgs.map((m) => m.data), ['good']);
  // and a payload over the maximum is refused at send()
  const a = link(A, [B], { provider: liar.provider() });
  await S.run(a.join('room'));
  await assert.rejects(a.send('room', 'z'.repeat(RELAY_PROTO.MAX_PAYLOAD_BYTES + 1)), /payload over/);
  // messages arriving out of order within the window are delivered and counted as reordered
  for (const ev of await craft(A, 'room', { seq: seq + 20, data: 'later' })) liar.inject(ev);
  for (const ev of await craft(A, 'room', { seq: seq + 19, data: 'earlier' })) liar.inject(ev);
  await S.until(() => b.log.msgs.length === 3, 2000, 'reordered messages');
  assert.equal(b.stats().counts.reordered, 1);
});

simTest('too fast: a sender over its rate is dropped and counted', async (S) => {
  const liar = S.liar();
  const [A, B] = await Promise.all([party(), party()]);
  const b = link(B, [A], { provider: liar.provider(), limits: { eventsBurst: 3, eventsPerSecond: 0.5 } });
  await S.run(b.join('room'));
  await subscribed(S, b);
  const seq = S.now() * 1024;
  for (let i = 0; i < 6; i++) for (const ev of await craft(A, 'room', { seq: seq + i, data: `m${i}`, transportSig: false })) liar.inject(ev);
  await S.until(() => b.log.msgs.length + b.stats().dropped.tooFast === 6, 3000, 'all handled');
  assert.equal(b.log.msgs.length, 3);
  assert.equal(b.stats().dropped.tooFast, 3);
});

simTest('broadcast provider (BroadcastChannel shim): tabs of one browser, no relay; strangers filtered', async (S) => {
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
  await S.run(a.join('room'));
  await S.run(b.join('room'));
  await S.run(x.join('room'));
  await S.run(a.send('room', 'hello tab'));
  await S.run(x.send('room', 'stranger'));
  await S.run(b.send('room', 'x'.repeat(RELAY_PROTO.PIECE_BYTES * 2 + 5)));
  await S.until(() => b.log.msgs.length === 1 && a.log.msgs.length === 1 && x.log.msgs.length === 2, 3000, 'messages');
  await S.sleep(100);
  assert.equal(b.log.msgs[0].data, 'hello tab');
  assert.equal(b.log.msgs[0].relay, 'broadcast');
  assert.equal(a.log.msgs[0].parts, 3);
  assert.equal(a.log.msgs.length, 1, 'X is not accepted by A: filtered before any check');
  assert.equal(b.stats().relays[0].url, 'broadcast');
  assert.equal(b.stats().usingReserve, false);
});

test('transport keys: fresh per call, restored from the stored secret, events verify', async () => {
  const k1 = await newTransportKey();
  const k2 = await newTransportKey();
  assert.notEqual(k1.pub, k2.pub);
  assert.deepEqual(await transportKeyFrom(k1.secret), k1);
  const ev = await signEvent({ created_at: 1, tags: [], content: 'x' }, k1);
  assert.equal(ev.kind, RELAY_PROTO.KIND);
  assert.equal(await verifyEventSig(ev), true);
  assert.equal(await verifyEventSig({ ...ev, pubkey: k2.pub }), false);
});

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

simTest('open room: valid-looking events from many fresh land keys without the work are dropped before unsealing', async (S) => {
  const liar = S.liar();
  const [K, N] = await Promise.all([party(), party()]);
  const k = link(K, [], { provider: liar.provider(), limits: { workBits: 12 } });
  await S.run(k.join('hello', { open: true }));
  await subscribed(S, k);
  const room = (await roomFromName('hello')).id;
  const w = workWindow(Math.floor(S.now() / 1000));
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
    for (const ev of await craft(F, 'hello', { seq: S.now() * 1024, data: '{"t":"claim"}', stamp, transportSig: false })) liar.inject(ev);
  }
  await S.until(() => k.stats().dropped.noWork === 200, 5000, 'the 200 dropped');
  assert.equal(k.stats().counts.unsealed, 0, 'none was unsealed');
  assert.equal(k.stats().counts.workChecked, 200, 'one hash each');
  assert.equal(k.log.msgs.length, 0);
  assert.equal(k.strangerKeys.size, 0, 'no stranger budget was made for any of them');
  // a real newcomer with the work, right after: delivered
  for (const ev of await craft(N, 'hello', { seq: S.now() * 1024, data: '{"t":"claim"}', stamp: await stampFor(N, 'hello', { bits: 12 }), transportSig: false })) liar.inject(ev);
  await S.until(() => k.log.msgs.length === 1, 3000, 'the real claim');
  assert.equal(k.log.msgs[0].land, N.land.pub);
  assert.equal(k.stats().counts.unsealed, 1);
});

simTest('open room: work for another room, world, land key, transport key, an old or future window, or too little, is refused', async (S) => {
  const liar = S.liar();
  const [K, N, Z] = await Promise.all([party(), party(), party()]);
  const k = link(K, [], { provider: liar.provider(), limits: { workBits: 16 } });
  await S.run(k.join('hello', { open: true }));
  await subscribed(S, k);
  const w = workWindow(Math.floor(S.now() / 1000));
  const other = (await roomFromName('another room')).id;
  const bad = [
    ['another room', await stampFor(N, 'hello', { bits: 16, room: other })],
    ['another world', await stampFor(N, 'hello', { bits: 16, genesis: 'cd'.repeat(32) })],
    ['another transport key', await stampFor(N, 'hello', { bits: 16, tp: Z.transport.pub })],
    ['an old window', await stampFor(N, 'hello', { bits: 16, window: w - 2 })],
    ['a future window', await stampFor(N, 'hello', { bits: 16, window: w + 1 })],
    ['too little work', await (async () => { for (;;) { const s = await stampFor(N, 'hello', { bits: 8 }); if (s.bits < 16) return s; } })()],
  ];
  let seq = S.now() * 1024;
  for (const [, stamp] of bad) for (const ev of await craft(N, 'hello', { seq: seq++, stamp, transportSig: false })) liar.inject(ev);
  await S.until(() => k.stats().dropped.noWork === bad.length, 3000, 'refused before unsealing');
  assert.equal(k.stats().counts.unsealed, 0);
  // work done for another land key (Z's), carried by N's message: refused once unsealed
  for (const ev of await craft(N, 'hello', { seq: seq++, stamp: await stampFor(N, 'hello', { bits: 16, land: Z.land.pub }), transportSig: false })) liar.inject(ev);
  await S.until(() => k.stats().dropped.noWork === bad.length + 1, 3000, 'another land key refused');
  assert.equal(k.stats().counts.unsealed, 1);
  assert.equal(k.log.msgs.length, 0);
  // the control: the right work is delivered
  for (const ev of await craft(N, 'hello', { seq: seq++, stamp: await stampFor(N, 'hello', { bits: 16 }), transportSig: false })) liar.inject(ev);
  await S.until(() => k.log.msgs.length === 1, 3000, 'the right work');
});

simTest('open room: a newcomer that joins AFTER a burst of valid stamps gets its claim through at the fixed difficulty; its retries reuse the stamp', async (S) => {
  // In memory (test/lib/sim-net.js): a RelayCore relay behind in-memory sockets, the links SimNet's
  // (RelayLink but for the transport signature, which neither the relay nor the link checks here);
  // the anonymous publishers are raw RelayCore connections, each with an address of its own.
  // The relay limits nothing per address here, as if every attacker key came from its own address
  const net = new SimNet(S.clock, { seed: 'newcomer after a burst' });
  const r = net.relay('wss://own.sim', { limits: { openBurst: 1e6, openPerSecond: 1e6 } });
  const ep = (name) => net.endpoint(name);
  const lim = { workBits: 10 };
  const peer = (name, me, accept) => { const e = ep(name); return link(me, accept, { provider: e.relayProvider({ own: [r.url] }), limits: lim, Link: e.RelayLink }); };
  const anonSocket = (source) => {
    const ws = { oks: [] };
    const id = r.core.open((text) => { const m = JSON.parse(text); if (m[0] === 'OK') ws.oks.push(m); }, null, { source });
    ws.send = (text) => { S.clock.timers.setTimeout(() => r.core.receive(id, text), r.latencyMs); };
    return ws;
  };
  const K = await party();
  const k = peer('K', K, []);
  await S.run(k.join('hello', { open: true }));
  await subscribed(S, k);
  // the burst: 60 real land keys with valid stamps, 10 of them far above the difficulty (an attacker
  // with computing power), each sending 10 valid messages, 200 a second through 5 connections
  const att = await Promise.all(Array.from({ length: 60 }, () => party()));
  const pool = [];
  for (let j = 0; j < att.length; j++) {
    const stamp = await stampFor(att[j], 'hello', { bits: j < 10 ? 16 : 10 });
    const seq0 = S.now() * 1024;
    for (let i = 0; i < 10; i++) pool.push(...(await craft(att[j], 'hello', { seq: seq0 + i, data: `{"t":"claim","junk":${i}}`, stamp, transportSig: false })));
  }
  const shuffle = rng('newcomer after a burst: the order of the pool');
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(shuffle() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const socks = [0, 1, 2, 3, 4].map((i) => anonSocket(`127.0.0.${60 + i}`));
  let sent = 0;
  const t0 = S.now();
  await S.run(new Promise((done) => {
    const flood = setInterval(() => {
      for (let j = 0; j < 20 && sent < pool.length; j++, sent++) socks[sent % 5].send(JSON.stringify(['EVENT', pool[sent]]));
      if (sent === pool.length) { clearInterval(flood); done(); }
    }, 100);
  }));
  await S.until(() => k.log.msgs.length + k.stats().dropped.tooFast === pool.length, 10000, 'the burst handled');
  const burstS = (S.now() - t0) / 1000;
  const attackerDelivered = k.log.msgs.length;
  assert.ok(attackerDelivered <= LINK_LIMITS.strangerEventsBurst + LINK_LIMITS.strangerEventsPerSecond * burstS + 5, `the shared cap held the burst (${attackerDelivered} delivered in ${burstS.toFixed(1)} s)`);
  assert.equal(k.stats().dropped.noWork, 0, 'valid stamps at the fixed difficulty, whatever came before, are not refused');
  // a newcomer that heard none of it joins now: it searches at the site's difficulty, which is all it needs
  const N = await party();
  const n = peer('N', N, []);
  await S.run(n.join('hello', { open: true }));
  await subscribed(S, n);
  const t1 = S.now();
  await S.run(n.send('hello', '{"t":"claim","real":0}'));
  await S.until(() => k.log.msgs.some((m) => m.land === N.land.pub), 5000, 'the late newcomer\'s claim');
  const tookMs = S.now() - t1;
  // its retries (a page sends an unanswered claim again, seconds apart) reuse the same stamp while its
  // window is valid
  for (let i = 1; i <= 3; i++) { await S.sleep(1000); await S.run(n.send('hello', `{"t":"claim","real":${i}}`)); }
  await S.until(() => k.log.msgs.filter((m) => m.land === N.land.pub).length === 4, 3000, 'the retries');
  console.log(`late newcomer: burst of ${pool.length} valid events (${attackerDelivered} delivered); the newcomer's claim through in ${tookMs} ms (virtual); its search ${JSON.stringify(n.stats().work.last)}`);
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

test('what a player reads before joining the World that everybody shares: plain words, and who sees the network address of a page on the relay', () => {
  const list = /const SHARED_FACTS = \[\n([\s\S]*?)\n\];/.exec(fs.readFileSync(path.join(ROOT, 'client/main.js'), 'utf8'))[1];
  const facts = [...list.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, '\''));
  assert.ok(facts.length >= 4, String(facts.length));
  for (const w of [/\brelays?\b/i, /\bkeepers?\b/i, /\bblocks?\b/i, /\bbranch(es)?\b/i, /\bchain\b/i, /\bnodes?\b/i, /\bvalidators?\b/i, /\boperators?\b/i]) assert.doesNotMatch(facts.join(' '), w, `no "${w.source}" in the join screen's facts`);
  assert.ok(facts.some((f) => /Whoever runs this site also sees your network address/.test(f)), 'the relay\'s side sees the address');
  assert.ok(facts.some((f) => /may be lost/.test(f)), 'what may be lost is said');
});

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

test('build-site: no WebRTC name anywhere in the site, connect-src names no relay but the site itself, the work of open rooms in site-config.js', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-relay-build-'));
  cleanup.push(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const { pin } = await worldIn(path.join(tmp, 'world'), 'test');
  const build = (out, extra = []) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--world', path.join(tmp, 'world/world.json'), '--test', '--out', out, ...extra], { encoding: 'utf8' });
  const config = async (dir) => (await import(pathToFileURL(path.join(dir, 'site-config.js')))).SITE;
  const out = path.join(tmp, 'site');
  const res = build(out);
  assert.equal(res.status, 0, res.stderr);
  const csp = /Content-Security-Policy: (.*)/.exec(fs.readFileSync(path.join(out, '_headers'), 'utf8'))[1].split('; ');
  // the relay is on the site's own origin; beside it only the AI's helper on this computer: no blanket wss:, no other host
  assert.equal(csp.find((d) => d.startsWith('connect-src ')), "connect-src 'self' ws://127.0.0.1:* ws://localhost:*");
  const site = await config(out);
  assert.deepEqual(site.relays, { own: ['/relay'], reserve: [] });
  assert.equal(site.world.shared.genesis, pin.genesis);
  // the proof of work of open rooms: the fixed difficulty, by default and for a test, read by the page with siteWork
  assert.deepEqual(site.relayWork, { bits: WORK.BITS });
  assert.deepEqual(siteWork(site), { workBits: WORK.BITS });
  const out2 = path.join(tmp, 'site-work');
  assert.equal(build(out2, ['--work-bits', '18']).status, 0);
  assert.deepEqual(siteWork(await config(out2)), { workBits: 18 });
  assert.deepEqual(siteWork({ mode: 'chain' }), {}, 'none given: the link defaults (WORK.BITS)');
  assert.notEqual(build(path.join(tmp, 'site-bad'), ['--work-bits', 'lots']).status, 0);
  assert.ok(fs.existsSync(path.join(out, 'work-worker.js')), 'the proof-of-work worker is in the site');
  assert.ok(fs.existsSync(path.join(out, 'vendor/noble-secp256k1/index.js')), 'the secp256k1 library is vendored');
  // (that a build with the name in one file fails: test/site-world.test.js)
  const re = new RegExp(['RTC', 'Peer', 'Connection'].join(''), 'i');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(out)) assert.ok(!re.test(fs.readFileSync(f, 'latin1')), `${f} names WebRTC`);
});
