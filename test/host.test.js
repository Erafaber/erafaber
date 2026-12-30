// GameHost (sim/host.js) driven with fake connections: handshake, commands, privacy of the
// owner-only messages, rate limits, tool calls, reconnects and portability.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { World } from '../sim/world.js';
import { GameHost, DEFAULT_LIMITS, retryWait } from '../sim/host.js';
import { createAuth, toHex, joinText } from '../sim/auth.js';

const HOST = 'h.test:3000';   // the name the signing host answers to in these tests
const JOIN_PREFIX = `erafaber-join:${HOST}:`;   // what a client of HOST signs before the nonce
import { plotOrigin, CONFIG } from '../sim/config.js';
import { START } from '../sim/rules.js';

/** A fake client connection: records what the host sends and how it was closed. */
function fakeConn(host, remote = 'r1') {
  const c = { msgs: [], closedWith: null };
  c.id = host.open({
    remote,
    send: (m) => { assert.ok(!c.closedWith || m.t === 'error', 'nothing but a last error after close'); c.msgs.push(JSON.parse(JSON.stringify(m))); },
    close: (code, reason) => { c.closedWith = { code, reason }; },
  });
  c.send = (m) => host.receive(c.id, m);
  c.of = (t) => c.msgs.filter((m) => m.t === t);
  c.last = (t) => c.of(t).at(-1);
  c.errors = () => c.of('error').map((m) => m.message);
  return c;
}

function setup(opts = {}) {
  const world = new World({ seed: 3 });
  const host = new GameHost({ world, log: () => {}, ...opts });
  return { world, host };
}

async function joined(host, name, pub = null, extra = {}) {
  const c = fakeConn(host);
  await c.send({ t: 'join', name, ...(pub ? { pub } : {}), ...extra });
  const w = c.last('welcome');
  assert.ok(w, `${name} got a welcome (errors: ${c.errors().join('; ')})`);
  c.me = w.you;
  return c;
}

async function identity() {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await subtle.exportKey('raw', pair.publicKey)));
  return { pub, sign: async (text) => toHex(new Uint8Array(await subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(text)))) };
}

test('hello, then a signed join gets welcome (with aiSecret) and the full state; bad proofs are refused', async () => {
  const { world, host } = setup({ auth: createAuth(), hostIds: [HOST] });
  const id = await identity();
  const c = fakeConn(host);
  const hello = c.msgs[0];
  assert.equal(hello.t, 'hello');
  assert.match(hello.nonce, /^[0-9a-f]{32}$/);
  await c.send({ t: 'join', name: 'Ana', pub: id.pub, sig: await id.sign(JOIN_PREFIX + hello.nonce), host: HOST });
  const w = c.last('welcome');
  assert.ok(w);
  const p = world.players.get(w.you.id);
  assert.equal(p.pub, id.pub);
  assert.equal(w.you.aiSecret, p.aiSecret);
  assert.equal(w.you.plotId, p.plotId);
  assert.equal(w.you.token, undefined);
  assert.ok(w.rules && w.world.plots.length === 25 && w.land && Array.isArray(w.offers));
  const st = c.msgs[c.msgs.indexOf(w) + 1];
  assert.equal(st.t, 'state');
  assert.equal(st.full, true);
  assert.equal(p.online, true);
  // a second join on the same connection is ignored
  await c.send({ t: 'join', name: 'Ana', pub: id.pub, sig: await id.sign(JOIN_PREFIX + hello.nonce), host: HOST });
  assert.equal(c.of('welcome').length, 1);

  // nonces differ per connection and are single use
  const d = fakeConn(host);
  assert.notEqual(d.msgs[0].nonce, hello.nonce);
  await d.send({ t: 'join', name: 'Ana', pub: id.pub, sig: await id.sign(JOIN_PREFIX + hello.nonce), host: HOST });   // replayed signature
  assert.equal(d.of('welcome').length, 0);
  assert.match(d.errors()[0], /identity/);
  assert.equal(d.closedWith.code, 1008);
  // a signature by another key, a missing signature, an old token join: refused
  const other = await identity();
  for (const msg of [
    async (n) => ({ t: 'join', name: 'Eve', pub: id.pub, sig: await other.sign(JOIN_PREFIX + n), host: HOST }),
    async () => ({ t: 'join', name: 'Eve', pub: id.pub, host: HOST }),
    async () => ({ t: 'join', name: 'Eve', token: 'x' }),
  ]) {
    const e = fakeConn(host);
    await e.send(await msg(e.msgs[0].nonce));
    assert.equal(e.of('welcome').length, 0);
    assert.equal(e.closedWith?.code, 1008);
  }
  assert.equal(world.players.size, 1, 'refused joins create nobody');
  // a command before join
  const f = fakeConn(host);
  f.send({ t: 'craft', recipe: 'stone_tools' });
  assert.deepEqual(f.errors(), ['Send join first.']);
});

test('orders and commands reach the world; bad commands answer an error; inherited names are ignored', async () => {
  const { world, host } = setup();
  const a = await joined(host, 'Ana');
  const unit = [...world.units.values()].find((u) => u.ownerId === a.me.id);
  const o = plotOrigin(a.me.plotId);
  a.send({ t: 'order', unitIds: [unit.id], order: { type: 'move', x: o.x + 3, z: o.z + 3 } });
  assert.equal(world.units.get(unit.id).order.type, 'move');
  assert.equal(a.errors().length, 0);
  a.send({ t: 'order', unitIds: ['nope'], order: { type: 'idle' } });
  assert.match(a.errors()[0], /not one of your units/);
  a.send({ t: 'craft', recipe: 'stone_tools', times: 0 });
  assert.equal(a.errors()[1], 'Invalid quantity.');
  for (const t of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) a.send({ t });
  a.send('{not json');
  assert.equal(a.errors()[2], 'Invalid message.');
  assert.equal(a.errors().length, 3);
  a.send({ t: 'craft', recipe: 'stone_tools' });
  assert.equal(world.players.get(a.me.id).stock.stone_tools, 1);
  // a JSON string is accepted like an object
  a.send(JSON.stringify({ t: 'chat', text: 'hi' }));
  assert.equal(a.last('event').text, 'hi');
});

test('advance ticks the world and sends state deltas to joined connections only', async () => {
  const { world, host } = setup();
  const lurker = fakeConn(host);
  const a = await joined(host, 'Ana');
  const n = a.of('state').length;
  host.advance(3);
  assert.equal(world.tickCount, 3);
  assert.equal(a.of('state').length, n + 1, 'one delta per advance');
  assert.equal(lurker.of('state').length, 0);
  host.advance(0);
  assert.equal(world.tickCount, 3);
});

test('privacy: land, notices, welcome and the AI secret go to their player only', async () => {
  const { world, host } = setup();
  const a = await joined(host, 'Ana');
  const b = await joined(host, 'Beto');
  const lurker = fakeConn(host);   // connected, never joined
  host.advance(1);   // the lands claimed by the joins
  const landsA = a.of('land').length, landsB = b.of('land').length;
  a.send({ t: 'craft', recipe: 'stone_tools' });
  host.advance(1);
  assert.equal(a.of('land').length, landsA + 1, 'the owner gets its land');
  assert.equal(a.last('land').land.stock.stone_tools, 1);
  assert.equal(b.of('land').length, landsB, 'nobody else does');
  assert.ok(b.of('land').every((m) => !m.land.stock.stone_tools));
  world.emit('event', { kind: 'notice', playerId: a.me.id, text: 'for Ana only' });
  world.emit('event', { kind: 'kill', name: 'x' });
  assert.equal(a.of('event').filter((e) => e.text === 'for Ana only').length, 1);
  assert.equal(b.of('event').filter((e) => e.kind === 'notice').length, 0);
  assert.equal(b.of('event').filter((e) => e.kind === 'kill').length, 1, 'other events are broadcast');
  world.market.createOffer(a.me.id, { give: { items: { food: 1 } }, want: { items: { wood: 1 } } });
  assert.equal(b.last('market').offers.length, 1, 'market changes are broadcast');
  for (const c of [b, lurker]) {
    assert.ok(!JSON.stringify(c.msgs).includes(a.me.aiSecret), 'no one else ever sees the AI secret');
    assert.equal(c.of('welcome').filter((w) => w.you.id === a.me.id).length, 0);
  }
  assert.equal(lurker.msgs.length, 1, 'a connection that has not joined gets only hello');
});

test('rate limits: drop above maxMsgPerSecond, close above floodPerSecond, chat pace, all in game time', async () => {
  const { world, host } = setup();
  const a = await joined(host, 'Ana');
  for (let i = 0; i < DEFAULT_LIMITS.maxMsgPerSecond + 20; i++) a.send({ t: 'craft', recipe: 'nope' });
  // the join counted as one message of this window
  assert.equal(a.errors().length, DEFAULT_LIMITS.maxMsgPerSecond - 1, 'messages above the limit are dropped unanswered');
  for (let i = 0; i < CONFIG.TICK_HZ; i++) host.advance(1);   // one game second later the window is fresh
  const before = a.errors().length;
  a.send({ t: 'craft', recipe: 'nope' });
  assert.equal(a.errors().length, before + 1);
  for (let i = 0; i < DEFAULT_LIMITS.floodPerSecond; i++) a.send({ t: 'craft', recipe: 'nope' });
  assert.deepEqual(a.closedWith, { code: 1008, reason: 'too many messages' });
  assert.equal(world.players.get(a.me.id).online, false, 'a flooding player goes offline at once');
  const n = a.msgs.length;
  a.send({ t: 'chat', text: 'after close' });
  assert.equal(a.msgs.length, n, 'a closed connection is ignored');
  // chat pace
  const b = await joined(host, 'Beto');
  b.send({ t: 'chat', text: 'one' });
  b.send({ t: 'chat', text: 'two' });
  assert.deepEqual(b.errors(), ['Slow down with the chat.']);
  for (let i = 0; i < Math.ceil(DEFAULT_LIMITS.chatGapS * CONFIG.TICK_HZ); i++) host.advance(1);
  b.send({ t: 'chat', text: 'three' });
  assert.deepEqual(b.of('event').filter((e) => e.kind === 'chat').map((e) => e.text), ['one', 'three']);
  // a raw message that is too long closes the connection
  const c = await joined(host, 'Caio');
  c.send('x'.repeat(DEFAULT_LIMITS.maxMessageChars + 1));
  assert.equal(c.closedWith.code, 1009);
});

test('a tool call may be longer than other messages: place_parts with 200 parts goes through as text; nothing else does', async () => {
  const { host } = setup();
  const a = await joined(host, 'Ana');
  // the longest values the schema allows, 200 parts (the most place_parts takes)
  const part = { shape: 'cylinder', material: 'stone', x: 12.345678901234567, y: 29.99999999999999, z: 12.345678901234567, sx: 1.2345678901234567, sy: 1.2345678901234567, sz: 1.2345678901234567, rot: -359.99999999999994, gate: false, color: '#abcdef' };
  const call = { t: 'tool', id: 'ai:1', name: 'place_parts', args: { parts: Array.from({ length: 200 }, () => part), dry_run: true } };
  const text = JSON.stringify(call);
  assert.ok(text.length > DEFAULT_LIMITS.maxMessageChars && text.length <= DEFAULT_LIMITS.maxToolMessageChars, String(text.length));
  // remove_parts with the most ids of the longest form also fits
  const ids = JSON.stringify({ t: 'tool', id: 'ai:2', name: 'remove_parts', args: { ids: Array.from({ length: 600 }, () => 'p'.repeat(64)) } });
  assert.ok(ids.length <= DEFAULT_LIMITS.maxToolMessageChars, String(ids.length));
  a.send(text);
  assert.equal(a.closedWith, null, 'not closed');
  const r = a.last('toolResult');
  assert.equal(r.id, 'ai:1');
  assert.ok(r.ok || !/too/i.test(r.error), r.error);
  // a long message that is not a tool call still closes, even if it starts like one
  const b = await joined(host, 'Bia');
  b.send(`{"t":"tool","x":"${'y'.repeat(DEFAULT_LIMITS.maxMessageChars)}","t":"chat","text":"hi"}`);
  assert.equal(b.closedWith.code, 1009);
  const c = await joined(host, 'Cid');
  c.send(JSON.stringify({ t: 'chat', text: 'z'.repeat(DEFAULT_LIMITS.maxMessageChars) }));
  assert.equal(c.closedWith.code, 1009);
  const d = await joined(host, 'Dan');
  d.send(JSON.stringify({ ...call, pad: 'q'.repeat(DEFAULT_LIMITS.maxToolMessageChars) }));
  assert.equal(d.closedWith.code, 1009);
});

test('join limits: per key in game time, the gate refuses per address, join timeout', async () => {
  const seen = [];
  const { world, host } = setup({
    limits: { joinsPerMinutePerKey: 2 },
    gate: {
      check: ({ remote, isNew }) => (remote === 'banned' ? { message: 'No.', code: 1008, reason: 'too many players' } : (seen.push(isNew), null)),
      joined: ({ playerId, isNew }) => seen.push([playerId, isNew]),
    },
  });
  const a = await joined(host, 'Ana', 'key-a');
  assert.deepEqual(seen, [true, [a.me.id, true]]);
  await joined(host, 'Ana', 'key-a');   // a reconnect: 1st key-limited join
  await joined(host, 'Ana', 'key-a');   // 2nd
  const third = fakeConn(host);
  await third.send({ t: 'join', name: 'Ana', pub: 'key-a' });
  assert.equal(third.closedWith.code, 1013, 'try again later');
  assert.match(third.errors()[0], /Too many connections/);
  host.advance(60 * CONFIG.TICK_HZ);
  await joined(host, 'Ana', 'key-a');
  const banned = fakeConn(host, 'banned');
  await banned.send({ t: 'join', name: 'Zed', pub: 'key-z' });
  assert.deepEqual(banned.errors(), ['No.']);
  assert.equal(banned.closedWith.code, 1008);
  assert.equal(world.getPlayerByPub('key-z'), null);
  // a connection that never joins is closed after joinTimeoutS of game time
  const idle = fakeConn(host);
  host.advance(DEFAULT_LIMITS.joinTimeoutS * CONFIG.TICK_HZ - 1);
  assert.equal(idle.closedWith, null);
  host.advance(1);
  assert.deepEqual(idle.closedWith, { code: 1008, reason: 'join timeout' });
});

test('a full world refuses a new player with 1008', async () => {
  const { world, host } = setup();
  for (let i = 0; i < CONFIG.MAX_PLAYERS; i++) world.join(`P${i}`);
  const c = fakeConn(host);
  await c.send({ t: 'join', name: 'Late' });
  assert.match(c.errors()[0], /world is full/);
  assert.equal(c.closedWith.code, 1008);
});

test('reconnect with the same key replaces the old connection (4000); the player stays online', async () => {
  const { world, host } = setup();
  const a1 = await joined(host, 'Ana', 'key-a');
  const a2 = await joined(host, 'Ana', 'key-a');
  assert.equal(a2.me.id, a1.me.id);
  assert.equal(a2.me.aiSecret, a1.me.aiSecret);
  assert.deepEqual(a1.closedWith, { code: 4000, reason: 'replaced' });
  assert.match(a1.errors().at(-1), /another tab/);
  // the old connection no longer speaks for the player, and its close does not take it offline
  const unit = [...world.units.values()].find((u) => u.ownerId === a1.me.id);
  a1.send({ t: 'order', unitIds: [unit.id], order: { type: 'move', x: 1, z: 1 } });
  assert.notEqual(world.units.get(unit.id).order.type, 'move');
  host.closed(a1.id);
  assert.equal(world.players.get(a1.me.id).online, true);
  host.advance(1);
  assert.equal(a1.of('state').length, 1, 'only the full frame it got at its join');
  assert.ok(a2.of('state').length >= 2);
  // the new one going away takes the player offline
  host.closed(a2.id);
  assert.equal(world.players.get(a1.me.id).online, false);
  assert.equal(host.playerCount, 0);
  // a closed connection's id is forgotten
  assert.equal(host.receive(a2.id, { t: 'chat', text: 'x' }), undefined);
});

test('an old save\'s player is claimed only with its old token, never by name', async () => {
  const { world, host } = setup();
  // a player loaded from a save made before public keys: no key, the old token kept as proof
  const old = world.join('Ana');
  old.legacyToken = 'old-token-of-ana-0123';
  world.byLegacyToken.set(old.legacyToken, old);
  world.setOnline(old.id, false);
  // the attacker knows the name (it is public) but not the token: a new player, Ana keeps her land
  const thief = await joined(host, 'Ana', 'key-thief');
  assert.notEqual(thief.me.id, old.id);
  assert.equal(world.players.get(old.id).pub, null);
  const guess = await joined(host, 'Ana', 'key-thief-2', { legacyToken: 'not-the-token-0000' });
  assert.notEqual(guess.me.id, old.id, 'a wrong token claims nothing');
  // the owner's browser brings the token: claimed, the token is used up
  const a = await joined(host, 'whatever', 'key-new', { legacyToken: 'old-token-of-ana-0123' });
  assert.equal(a.me.id, old.id);
  assert.equal(world.players.get(old.id).pub, 'key-new');
  assert.equal(world.players.get(old.id).legacyToken, null);
  const b = await joined(host, 'Ana', 'key-other', { legacyToken: 'old-token-of-ana-0123' });
  assert.notEqual(b.me.id, old.id, 'the token claims once');
});

test('a failed claim counts as a new player for the gate', async () => {
  const seen = [];
  const { world } = setup();
  const host = new GameHost({ world, log: () => {}, gate: { check: (x) => { seen.push(x.isNew); return null; } } });
  const old = world.join('Ana');
  old.legacyToken = 'old-token-of-ana-0123';
  world.byLegacyToken.set(old.legacyToken, old);
  await joined(host, 'Ana', 'key-a');                                         // name only
  await joined(host, 'Ana', 'key-b', { legacyToken: 'wrong-token-00000' });   // wrong token
  await joined(host, 'Ana', 'key-c', { legacyToken: 'old-token-of-ana-0123' }); // the real one
  assert.deepEqual(seen, [true, true, false]);
});

test('a join signed for another host is refused (no relay through a malicious host)', async () => {
  assert.throws(() => new GameHost({ world: new World({ seed: 3 }), auth: createAuth() }), /hostIds/);
  const { world, host } = setup({ auth: createAuth(), hostIds: [HOST] });
  const victim = await identity();
  // M opened its own connection to H, passed H's nonce to the victim as if it were M's own;
  // the victim signs for the host it connected to: M
  const fromM = fakeConn(host);
  const sigForM = await victim.sign(joinText('evil.test', fromM.msgs[0].nonce));
  await fromM.send({ t: 'join', name: 'Vic', pub: victim.pub, sig: sigForM, host: 'evil.test' });
  assert.equal(fromM.of('welcome').length, 0);
  assert.equal(fromM.closedWith.code, 1008);
  // claiming H's name with the signature made for M fails the signature check
  const fromM2 = fakeConn(host);
  await fromM2.send({ t: 'join', name: 'Vic', pub: victim.pub, sig: await victim.sign(joinText('evil.test', fromM2.msgs[0].nonce)), host: HOST });
  assert.equal(fromM2.of('welcome').length, 0);
  assert.equal(fromM2.closedWith.code, 1008);
  // no host at all
  const none = fakeConn(host);
  await none.send({ t: 'join', name: 'Vic', pub: victim.pub, sig: await victim.sign(joinText(HOST, none.msgs[0].nonce)) });
  assert.equal(none.of('welcome').length, 0);
  assert.equal(world.players.size, 0);
  // the victim joining H directly works, and a function list of names is read at each join
  const names = [];
  const host2 = new GameHost({ world, log: () => {}, auth: createAuth(), hostIds: () => names });
  const direct = fakeConn(host2);
  names.push(HOST);
  await direct.send({ t: 'join', name: 'Vic', pub: victim.pub, sig: await victim.sign(joinText(HOST, direct.msgs[0].nonce)), host: HOST });
  assert.ok(direct.last('welcome'));
});

test('tool calls run through callTool for the connection\'s player, with a per-player rate limit', async () => {
  const { world, host } = setup();
  const a = await joined(host, 'Ana');
  const b = await joined(host, 'Beto');
  a.send({ t: 'tool', id: 1, name: 'get_land', args: {} });
  const r = a.last('toolResult');
  assert.equal(r.id, 1);
  assert.equal(r.ok, true);
  assert.equal(r.result.land.id, a.me.plotId);
  assert.deepEqual(r.result.stock, START.STOCK);
  assert.equal(world.players.get(a.me.id).lastTouch, world.time, 'a tool call counts as presence');
  a.send({ t: 'tool', id: 'x', name: 'craft', args: { recipe: 'plank' } });
  assert.deepEqual([a.last('toolResult').ok, /workbench/.test(a.last('toolResult').error)], [false, true]);
  a.send({ t: 'tool', id: 'y', name: 'no_such_tool' });
  assert.match(a.last('toolResult').error, /Unknown tool/);
  a.send({ t: 'tool', id: 'z', name: 'get_land', args: [1] });
  assert.equal(a.last('toolResult').ok, false);
  // a tool acts only on the caller's land: B's settler cannot be ordered by A
  const bUnit = [...world.units.values()].find((u) => u.ownerId === b.me.id);
  a.send({ t: 'tool', id: 'w', name: 'order_units', args: { unit_ids: [bUnit.id], order: { type: 'idle' } } });
  assert.equal(a.last('toolResult').ok, false);
  assert.equal(b.of('toolResult').length, 0, 'results go to the caller only');
  // the bucket: toolBurst calls, then refused until game time refills it
  let ok = 0, limited = 0;
  for (let i = 0; i < DEFAULT_LIMITS.toolBurst + 5; i++) {
    a.send({ t: 'tool', id: i, name: 'market_list' });
    const res = a.last('toolResult');
    if (res.ok) ok++; else if (/Rate limit/.test(res.error)) limited++;
  }
  assert.ok(ok < DEFAULT_LIMITS.toolBurst && limited >= 5, `ok ${ok}, limited ${limited}`);
  host.advance(CONFIG.TICK_HZ);
  a.send({ t: 'tool', id: 'later', name: 'market_list' });
  assert.equal(a.last('toolResult').ok, true);
});

test('every rate refusal of the tool bucket names the wait, rounded up to 0.1 s; with `clock` the windows run on it while the world stands still', async () => {
  assert.deepEqual(retryWait(1), { ms: 100, text: '0.1 s' });
  assert.deepEqual(retryWait(0), { ms: 100, text: '0.1 s' });
  assert.deepEqual(retryWait(101), { ms: 200, text: '0.2 s' });
  assert.deepEqual(retryWait(2000), { ms: 2000, text: '2.0 s' });
  let t = 1000;   // seconds of a real-time clock; the world never ticks in this test
  const { world, host } = setup({ clock: () => t });
  const a = await joined(host, 'Ana');
  const time0 = world.time;
  const answers = [];
  for (let i = 0; i < DEFAULT_LIMITS.toolBurst + 3; i++) { a.send({ t: 'tool', id: i, name: 'market_list' }); answers.push(a.last('toolResult')); }
  const refused = answers.filter((r) => !r.ok);
  assert.equal(refused.length, 3, 'the burst, then refused');
  for (const r of refused) {
    const m = /^Rate limit: .* wait (\d+\.\d) s, then send it again/.exec(r.error);
    assert.ok(m, r.error);
    assert.ok(Number(m[1]) >= 0.1 && Number(m[1]) <= 1 / DEFAULT_LIMITS.toolsPerSecond + 1e-9, `one call's refill: ${m[1]} s`);
  }
  // the clock moves, the world does not (a World tab held while it catches up): the bucket refills
  t += 1 / DEFAULT_LIMITS.toolsPerSecond;
  a.send({ t: 'tool', id: 'later', name: 'market_list' });
  assert.equal(a.last('toolResult').ok, true, 'refilled on the clock');
  // the message window too: 3 x 50 messages over three seconds of the clock, none dropped
  const before = a.of('error').length;
  for (let s2 = 0; s2 < 3; s2++) {
    t += 1;
    for (let i = 0; i < 50; i++) a.send({ t: 'chat', text: '' });   // empty chat: no answer, but counted
    a.send({ t: 'no_such_message' });
  }
  a.send({ t: 'craft', recipe: 'plank' });
  assert.ok(a.of('error').length > before, 'a command after 150 messages is still answered (an error: no workbench)');
  assert.equal(world.time, time0, 'the world did not move');
});

test('dispose stops forwarding world events', async () => {
  const { world, host } = setup();
  const a = await joined(host, 'Ana');
  host.dispose();
  const n = a.msgs.length;
  world.emit('event', { kind: 'kill' });
  world.emit('market');
  assert.equal(a.msgs.length, n);
});

// ---------- portability ----------

const SIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../sim');
const code = (f) => fs.readFileSync(path.join(SIM, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

test('host.js, tools.js, auth.js and what they take from net/ import only sim/ and net/ modules and use no Node, DOM, clock or timers', () => {
  const BAD = [
    [/\bDate\.now\b|\bnew Date\b|\bDate\(\)/, 'the wall clock'],
    [/\bperformance\b/, 'performance'],
    [/\bMath\.random\b/, 'Math.random'],
    [/\bprocess\b/, 'process'],
    [/\b(setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame)\b/, 'timers'],
    [/\brequire\s*\(/, 'require'],
    [/\b(window|document|localStorage|indexedDB|Buffer)\b/, 'DOM or Node globals'],
    [/\bMath\.(sin|cos|tan|atan2?|hypot|pow|exp|log|cbrt)\b|\*\*/, 'engine-dependent math'],
  ];
  for (const f of ['host.js', 'tools.js', 'auth.js', '../net/auth.js', '../net/limits.js']) {
    const src = code(f);
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1] || m[2];
      assert.ok(/^(\.|\.\.\/net)\/[\w-]+\.js$/.test(spec), `${f} imports "${spec}"`);
    }
    for (const [re, what] of BAD) assert.ok(!re.test(src), `${f} uses ${what}`);
  }
  // the only randomness of the host: WebCrypto's getRandomValues, for join nonces
  assert.deepEqual([...code('host.js').matchAll(/\bcrypto\.\w+/g)].map((m) => m[0]), ['crypto.getRandomValues']);
  assert.ok(!/\bcrypto\b/.test(code('tools.js')));
});
