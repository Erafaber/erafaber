// The page's host (client/tab-host.js) as its page meets it: the signed join, what reaches the World and what does not, the bounds of what one connection may send (net/limits.js), an AI's tool calls and their rate, a connection that takes the place of another. The
// file itself runs, in Node (test/real/page-host.mjs), on a clock that moves only when it is told. Its lock among tabs and its database are looked at in real browsers (scripts/verify/scenarios/chain-tab.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RECIPES } from '../blockchain/game/rules.js';
import { LocalTransport, TabHost } from '../client/transport.js';
import { joinText, toHex } from '../net/auth.js';
import { DEFAULT_LIMITS as L, retryWait } from '../net/limits.js';
import { playing, tabHost } from './real/page-host.mjs';

/** A World that keeps what reaches it, for what the host does by itself. */
const still = () => { const w = { left: 0, names: [], post: null, taken: [], join: (name) => { w.names.push(name); w.post({ t: 'welcome', you: { id: 'x', plotId: null } }); }, leave: () => { w.left++; }, stats: () => ({}), take: (m) => { w.taken.push(m); } }; return w; };
/** A host with that World: {H, world}. */
async function alone(options = {}) { const world = still(), H = await tabHost({ openWorld: async (o) => { world.post = o.post; return world; }, ...options }); return { H, world }; }
const joined = async (H, name) => { const c = H.open(); await H.join(c, name); assert.ok(c.last('welcome'), `${name} got a welcome (errors: ${c.errors().join('; ')})`); return c; };
async function another() { const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']), hex = (b) => toHex(new Uint8Array(b)); return { pub: hex(await crypto.subtle.exportKey('raw', pair.publicKey)), sign: async (text) => hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(text))) }; }
const ended = (H, c) => H.until(() => c.closed !== null);

test('hello, then a signed join gets welcome and the full state; bad proofs are refused', async () => {
  const H = await tabHost(), c = H.open(), [hello] = c.msgs;
  assert.equal(hello.t, 'hello'); assert.match(hello.nonce, /^[0-9a-f]{32}$/);
  // a command before the join
  c.send({ recipe: 'stone_tools', t: 'craft' }); assert.deepEqual(c.errors(), ['Send join first.']);
  const proof = await H.proof(c, 'Ana'); c.send(proof); await H.until(() => c.last('state'));
  const w = c.last('welcome'); assert.equal(w.you.id, H.pub); assert.ok(w.rules && w.world.plots.length === 25 && Array.isArray(w.offers));
  assert.deepEqual([c.msgs[c.msgs.indexOf(w) + 1].t, c.msgs[c.msgs.indexOf(w) + 1].full], ['state', true]);
  // a second join on the same connection is ignored
  c.send(proof); await H.run(500); assert.deepEqual(H.joined, ['Ana']); assert.equal(c.closed, null);

  // nonces differ and are used once: the same signature on another connection is refused
  const d = H.open(); assert.notEqual(d.msgs[0].nonce, hello.nonce); d.send(proof); await ended(H, d); assert.match(d.errors()[0], /identity/); assert.equal(d.closed.code, 1008);
  // signed by another key; not signed; the words of a token
  const eve = await another();
  for (const make of [async (e) => H.proof(e, 'Eve', { sig: await eve.sign(joinText(H.hostId, e.msgs[0].nonce)) }), async (e) => H.proof(e, 'Eve', { sig: undefined }), async () => ({ host: H.hostId, name: 'Eve', t: 'join', token: 'x' })]) { const e = H.open(); e.send(await make(e)); await ended(H, e); assert.equal(e.closed.code, 1008); assert.match(e.errors()[0], /identity/); assert.equal(e.of('welcome').length, 0); }
  // a true signature of a key that is not this browser's
  const f = H.open(); f.send(await H.proof(f, 'Eve', { pub: eve.pub, sig: await eve.sign(joinText(H.hostId, f.msgs[0].nonce)) })); await ended(H, f); assert.deepEqual(f.closed, { code: 1008, reason: 'another key' });
  assert.deepEqual(H.joined, ['Ana'], 'refused joins reach no World'); assert.equal(c.closed, null, 'and take nobody\'s place'); assert.deepEqual(H.faults, []);
});

test('orders and commands reach the World; bad commands answer an error; inherited names are nothing', async () => {
  const { H, conn: c } = await playing('Ana'), mine = c.of('state').filter((m) => m.full).at(-1).units.find((u) => u.kind === 'settler' && u.ownerId === H.pub);
  const seen = () => c.of('state').flatMap((m) => m.units).filter((u) => u.id === mine.id && u.order).at(-1);
  c.send({ order: { type: 'move', x: mine.x + 1, z: mine.z }, t: 'order', unitIds: [mine.id] }); await H.until(() => seen().order.type === 'move'); assert.deepEqual(c.errors(), []);
  c.send({ order: { type: 'idle' }, t: 'order', unitIds: ['nope'] }); await H.until(() => c.errors().length === 1); assert.match(c.errors()[0], /not one of your units/);
  c.send({ recipe: 'stone_tools', t: 'craft', times: 0 }); await H.until(() => c.errors().length === 2); assert.equal(c.errors()[1], 'Invalid quantity.');
  for (const t of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) c.send({ t }); await H.until(() => c.errors().length === 6); assert.deepEqual(c.errors().slice(2), Array(4).fill('Unknown command.'));
  c.send('{not json'); assert.equal(c.errors().at(-1), 'Invalid message.');
  for (const x of ['null', '[]', '7', '"join"']) c.send(x); await H.run(1000); assert.equal(c.errors().length, 7, 'what is no message is not answered');
  c.send({ recipe: 'stone_tools', t: 'craft' }); await H.until(() => c.last('land')?.land.stock.stone_tools === 1); assert.deepEqual(H.faults, []);
});

test('each block reaches the connection that joined, as state deltas; one that has not joined gets hello alone', async () => {
  const { H, conn: a } = await playing('Ana'), lurker = H.open(), n = a.of('state').length, { height } = a.last('chain');
  await H.run(4000); const more = a.of('state').slice(n); assert.ok(a.last('chain').height >= height + 2 && more.length > 0); assert.ok(more.every((m) => !m.full), 'deltas');
  // its land, its notices and its answers are for who plays it
  a.send({ recipe: 'stone_tools', t: 'craft' }); a.send({ args: {}, id: 1, name: 'get_land', t: 'tool' }); await H.until(() => a.last('land')?.land.stock.stone_tools === 1 && a.last('toolResult'));
  assert.deepEqual(lurker.msgs.map((m) => m.t), ['hello']);
  // and nobody is given what opens a land: the welcome has no secret, and no message holds the key
  assert.equal(a.last('welcome').you.aiSecret, null); assert.ok(!JSON.stringify(H.out).includes(H.secret));
});

test('rate limits: drop above maxMsgPerSecond, close above floodPerSecond, a message too long', async () => {
  const { H, world } = await alone(), a = await joined(H, 'Ana');
  for (let i = 0; i < L.maxMsgPerSecond + 20; i++) a.send({ i, t: 'craft' });
  assert.equal(world.taken.length, L.maxMsgPerSecond - 1, 'the join counted as one message of this second; those above the limit are dropped unanswered'); assert.deepEqual(a.errors(), []);
  await H.run(1001); a.send({ t: 'craft' }); assert.equal(world.taken.length, L.maxMsgPerSecond, 'a second later (and its millisecond, as below) there is room again');
  for (let i = 0; i < L.floodPerSecond; i++) a.send({ t: 'craft' });
  assert.deepEqual(a.closed, { code: 1008, reason: 'too many messages' }); assert.equal(world.left, 1, 'the World is told that its page is gone');
  const n = a.msgs.length, taken = world.taken.length; a.send({ t: 'chat', text: 'after close' }); world.post({ t: 'chain' }); assert.equal(a.msgs.length, n, 'a closed connection is ignored and told nothing'); assert.equal(world.taken.length, taken);
  // before the join the same holds
  const b = H.open(); for (let i = 0; i <= L.floodPerSecond; i++) b.send('x'); assert.equal(b.closed.code, 1008); assert.equal(b.errors().length, L.maxMsgPerSecond);
  const c = await joined(H, 'Caio'); c.send('x'.repeat(L.maxMessageChars + 1)); assert.deepEqual(c.closed, { code: 1009, reason: 'message too big' });
});

test('a tool call may be longer than other messages: place_parts with 200 parts goes through as text; nothing else does', async () => {
  const { H, world } = await alone(), a = await joined(H, 'Ana');
  // the longest values the schema allows, 200 parts (the most place_parts takes)
  const part = { angle: 0, color: '#abcdef', gate: false, material: 'stone', rot: -359.99999999999994, shape: 'cylinder', sx: 1.2345678901234567, sy: 1.2345678901234567, sz: 1.2345678901234567, x: 12.345678901234567, y: 29.99999999999999, z: 12.345678901234567 };
  const call = { t: 'tool', id: 'ai:1', name: 'place_parts', args: { dry_run: true, parts: Array.from({ length: 200 }, () => part) } }, text = JSON.stringify(call);
  assert.ok(text.length > L.maxMessageChars && text.length <= L.maxToolMessageChars, String(text.length));
  // remove_parts with the most ids of the longest form also fits
  const ids = JSON.stringify({ t: 'tool', id: 'ai:2', name: 'remove_parts', args: { ids: Array.from({ length: 600 }, () => 'p'.repeat(64)) } }); assert.ok(ids.length <= L.maxToolMessageChars, String(ids.length));
  a.send(text); a.send(ids); assert.equal(a.closed, null, 'not closed'); assert.deepEqual(world.taken.map((m) => m.id), ['ai:1', 'ai:2']); assert.equal(world.taken[0].args.parts.length, 200);
  // a long message that is no tool call closes, even if it starts like one, and so does a tool call past its own bound
  await H.run(60000); const b = await joined(H, 'Bia'); b.send(JSON.stringify({ t: 'chat', text: 'z'.repeat(L.maxMessageChars) })); assert.equal(b.closed.code, 1009);
  const c = await joined(H, 'Cid'); c.send(`{"t":"tool","x":"${'y'.repeat(L.maxMessageChars)}","t":"chat","text":"hi"}`); assert.deepEqual(c.closed, { code: 1009, reason: 'message too big' }); assert.equal(world.taken.length, 2, 'and reaches no World');
  const d = await joined(H, 'Dan'); d.send(JSON.stringify({ ...call, pad: 'q'.repeat(L.maxToolMessageChars) })); assert.equal(d.closed.code, 1009); assert.equal(world.taken.length, 2);
});

test('join limits: so many joins a minute, then try again later; a connection that never joins is closed', async () => {
  const { H, world } = await alone();
  for (let i = 0; i < L.joinsPerMinutePerKey; i++) await joined(H, 'Ana');
  const more = H.open(); more.send(await H.proof(more)); await ended(H, more); assert.equal(more.closed.code, 1013, 'try again later'); assert.match(more.errors()[0], /Too many connections/); assert.equal(world.names.length, L.joinsPerMinutePerKey);
  await H.run(60000); await joined(H, 'Ana');
  const idle = H.open(); await H.run(L.joinTimeoutS * 1000 - 1); assert.equal(idle.closed, null); await H.run(1); assert.deepEqual(idle.closed, { code: 1008, reason: 'join timeout' });
});

test('a new connection replaces the old one (4000); the World stays joined', async () => {
  const { H, world } = await alone(), a = await joined(H, 'Ana'), b = await joined(H, 'Ana');
  assert.deepEqual(a.closed, { code: 4000, reason: 'replaced' }); assert.match(a.errors().at(-1), /another tab/); assert.equal(world.left, 0, 'nobody left the World'); assert.deepEqual(world.names, ['Ana', 'Ana'], 'whoever joined is shown it anew');
  // the old connection no longer speaks for the player and hears nothing more, and its end takes nobody away
  const n = a.msgs.length; a.send({ t: 'craft' }); world.post({ t: 'chain' }); H.post({ c: a.n, k: 'close' }); assert.deepEqual(world.taken, []); assert.equal(a.msgs.length, n); assert.equal(b.last('chain').t, 'chain'); assert.equal(world.left, 0);
  b.send({ t: 'craft' }); assert.equal(world.taken.length, 1);
  // the new one going away does; nothing that the World says then goes to anybody
  H.post({ c: b.n, k: 'close' }); assert.equal(world.left, 1); const all = H.out.length; world.post({ t: 'chain' }); b.send({ t: 'craft' }); assert.equal(H.out.length, all); assert.equal(world.taken.length, 1);
});

test('a join signed for another host is refused (no relay through a malicious host)', async () => {
  const { H, world } = await alone(), signed = async (c, host) => H.sign(joinText(host, c.msgs[0].nonce));
  // M handed the nonce of this host to the victim as if it were its own; the victim signs for the host it connected to: M
  const a = H.open(); a.send(await H.proof(a, 'Vic', { host: 'evil.test', sig: await signed(a, 'evil.test') })); await ended(H, a); assert.deepEqual(a.closed, { code: 1008, reason: 'wrong host' });
  // this host's name with the signature made for M; and no host at all
  const b = H.open(); b.send(await H.proof(b, 'Vic', { sig: await signed(b, 'evil.test') })); await ended(H, b); assert.deepEqual(b.closed, { code: 1008, reason: 'bad identity' });
  const c = H.open(); c.send(await H.proof(c, 'Vic', { host: undefined })); await ended(H, c); assert.deepEqual(c.closed, { code: 1008, reason: 'wrong host' });
  assert.deepEqual(world.names, []); await joined(H, 'Vic');
});

test('tool calls are answered for the player of the connection, with a rate limit', async () => {
  const { H, conn: a, plotId } = await playing('Ana'), ask = async (id, name, args) => { a.send({ args, id, name, t: 'tool' }); await H.until(() => a.last('toolResult')?.id === id); return a.last('toolResult'); };
  const r = await ask(1, 'get_land', {}); assert.equal(r.ok, true); assert.equal(r.result.land.id, plotId); assert.deepEqual(r.result.stock, a.last('welcome').land.stock);
  const x = await ask('x', 'craft', { recipe: 'plank' }); assert.deepEqual([x.ok, /workbench/.test(x.error)], [false, true]); assert.ok(RECIPES.plank);
  assert.match((await ask('y', 'no_such_tool')).error, /Unknown tool/); assert.equal((await ask('z', 'get_land', [1])).ok, false);
  const w = await ask('w', 'order_units', { order: { type: 'idle' }, unit_ids: ['u-of-another'] }); assert.equal(w.ok, false); assert.match(w.error, /not one of your units/);
  // the bucket: toolBurst calls, then refused until its time refills it
  await H.run(5000); const before = a.of('toolResult').length; for (let i = 0; i < L.toolBurst + 5; i++) a.send({ id: i, name: 'market_list', t: 'tool' });
  await H.until(() => a.of('toolResult').length === before + L.toolBurst + 5); const had = a.of('toolResult').slice(before); assert.deepEqual([had.filter((m) => m.ok).length, had.filter((m) => /^Rate limit/.test(m.error)).length], [L.toolBurst, 5]);
  await H.run(1000); assert.equal((await ask('later', 'market_list')).ok, true); assert.deepEqual(H.faults, []);
});

test('every rate refusal of the tool bucket names the wait, rounded up to 0.1 s, and the bucket refills by the clock alone', async () => {
  assert.deepEqual(retryWait(1), { ms: 100, text: '0.1 s' }); assert.deepEqual(retryWait(0), { ms: 100, text: '0.1 s' }); assert.deepEqual(retryWait(101), { ms: 200, text: '0.2 s' }); assert.deepEqual(retryWait(2000), { ms: 2000, text: '2.0 s' });
  const { H, world } = await alone(), a = await joined(H, 'Ana'); for (let i = 0; i < L.toolBurst + 3; i++) a.send({ id: i, name: 'market_list', t: 'tool' });
  const refused = a.of('toolResult'); assert.deepEqual(refused.map((r) => [r.id, r.ok]), [0, 1, 2].map((i) => [L.toolBurst + i, false]), 'the burst, then refused under the id of each'); assert.equal(world.taken.length, L.toolBurst);
  for (const r of refused) { const m = /^Rate limit: .* wait (\d+\.\d) s, then send it again/.exec(r.error); assert.ok(m, r.error); assert.ok(Number(m[1]) >= 0.1 && Number(m[1]) <= 1 / L.toolsPerSecond + 1e-9, `one call's refill: ${m[1]} s`); }
  // whoever waits as long as he was told is taken, whatever the World does meanwhile (a millisecond more: 0.1 s is no round number for a computer); a new connection does not fill the bucket
  await H.run(1000 / L.toolsPerSecond + 1); a.send({ id: 'later', name: 'market_list', t: 'tool' }); assert.equal(world.taken.at(-1).id, 'later'); a.send({ id: 'more', name: 'market_list', t: 'tool' }); assert.equal(a.last('toolResult').id, 'more');
  const b = await joined(H, 'Ana'); b.send({ id: 'anew', name: 'market_list', t: 'tool' }); assert.equal(b.last('toolResult').id, 'anew');
  // the count of messages goes by the clock too: 150 over three seconds (each with its millisecond more), none dropped
  const n = world.taken.length; for (let s = 0; s < 3; s++) { await H.run(1001); for (let i = 0; i < 50; i++) b.send({ t: 'chat', text: '' }); } assert.equal(world.taken.length, n + 150);
});

test('the page knows whether something it sent still waits: for the worker to look at it, or for the block that answers it', async () => {
  // the page's own half (client/transport.js) before the worker's: what the one posts reaches the other when the test says so
  const H = await tabHost({ wait: false }), T = new TabHost(), said = [], toWorker = [], toPage = [], w = { onmessage: null, postMessage: (m) => { toWorker.push(m); }, terminate() {} }; T._spawn = () => w; T.onWaiting = (yes) => said.push(yes); let at = 0;
  const deliver = () => { for (const m of toWorker.splice(0)) H.post(m); for (; at < H.out.length; at++) toPage.push(H.out[at]); for (const m of toPage.splice(0)) w.onmessage({ data: m }); }, goes = async (is) => { await H.until(() => { deliver(); return is(); }); };
  const c = new LocalTransport(T), msgs = []; c.onMessage = (m) => msgs.push(m); const opened = c.open(); await goes(() => T.status === 'ready'); await opened; await goes(() => msgs.some((m) => m.t === 'hello')); assert.equal(T.waiting, false); assert.deepEqual(said, []);
  c.send({ host: H.hostId, name: 'Ana', pub: H.pub, sig: await H.sign(joinText(H.hostId, msgs[0].nonce)), t: 'join' }); await goes(() => H.world?.player.seat && msgs.some((m) => m.t === 'welcome' && Number.isInteger(m.you.plotId))); await goes(() => H.world.player.seat.page.world.reader.begun(H.world.player.seat.page.plot)); deliver(); said.length = 0;
  // an order: it waits from the click on, before the worker has seen it, until its block; once
  c.send({ recipe: 'stone_tools', t: 'craft' }); assert.equal(T.waiting, true, 'at once'); deliver(); assert.equal(T.waiting, true, 'the worker has it, no block does'); await goes(() => msgs.findLast((m) => m.t === 'land')?.land.stock.stone_tools === 1); assert.equal(T.waiting, false); assert.deepEqual(said, [true, false]);
  // what is answered without a block waits no longer than the worker takes to look at it: a refusal, a tool that reads
  for (const m of [{ recipe: 'nothing', t: 'craft' }, { args: {}, id: 1, name: 'get_land', t: 'tool' }, { t: 'no such command' }]) { c.send(m); assert.equal(T.waiting, true); deliver(); assert.equal(T.waiting, false, m.t); }
  // several at once; the connection closed with one under way: nobody waits for it any more
  for (let i = 0; i < 3; i++) c.send({ args: { recipe: 'stone_tools' }, id: 'c' + i, name: 'craft', t: 'tool' }); await goes(() => msgs.filter((m) => m.t === 'toolResult' && String(m.id).startsWith('c')).length === 3); assert.equal(T.waiting, false);
  const { page } = H.world.player.seat, [u] = page.world.units(page.plot); c.send({ order: { type: 'move', x: u.x + 1, z: u.z }, t: 'order', unitIds: [u.id] }); deliver(); assert.equal(T.waiting, true, 'an order to a settler'); c.close(); deliver(); assert.equal(T.waiting, false);
  // a worker that has died keeps nobody
  const d = new LocalTransport(T); d.open(); await goes(() => d.c !== null); d.send({ t: 'craft' }); assert.equal(T.waiting, true); w.onerror({ message: 'gone' }); assert.equal(T.waiting, false); assert.deepEqual(H.faults, []);
});

test('the page of a World that several people share opens one relay, on its own origin, and signs what goes there with the player\'s key', async () => {
  const pin = { genesis: 'ab'.repeat(32) }, { H } = await alone({ shared: pin }), { shared } = H.handed;
  assert.deepEqual(shared.pin, pin); assert.equal(shared.socket.url, 'wss://play.example/relay'); assert.equal(shared.socket.WebSocket, H.browser.self.WebSocket); assert.ok(shared.rooms);
  assert.equal((await alone()).H.handed.shared, undefined, 'a World kept alone reaches nobody'); assert.deepEqual(H.faults, []);
});

// ---------- portability ----------

test('net/ is pure: its modules import only one another and use no Node, DOM, clock or timers', () => {
  const at = new URL('../net/', import.meta.url), code = (f) => fs.readFileSync(new URL(f, at), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const BAD = [
    [/\bDate\.now\b|\bnew Date\b|\bDate\(\)/, 'the wall clock'], [/\bperformance\b/, 'performance'], [/\bMath\.random\b/, 'Math.random'], [/\bprocess\b/, 'process'],
    [/\b(setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame)\b/, 'timers'], [/\brequire\s*\(/, 'require'], [/\b(window|document|localStorage|indexedDB|Buffer)\b\s*[.([]/, 'DOM or Node globals'],
    [/\bMath\.(sin|cos|tan|atan2?|hypot|pow|exp|log|cbrt)\b|\*\*/, 'engine-dependent math'],
  ], files = fs.readdirSync(at).filter((f) => f.endsWith('.js'));
  for (const f of ['auth.js', 'limits.js', 'relay-proto.js', 'relay-work.js']) assert.ok(files.includes(f), f);
  const DEFAULTS = 'now = () => performance.now(), random = Math.random'; assert.ok(code('relay-work.js').includes(DEFAULTS), 'what solveWork takes when its caller gives no clock and no chance of its own');
  for (const f of files) {
    const src = f === 'relay-work.js' ? code(f).replace(DEFAULTS, '') : code(f); for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) assert.match(m[1] || m[2], /^\.\/[\w-]+\.js$/, `${f} imports "${m[1] || m[2]}"`);
    for (const [re, what] of BAD) assert.ok(!re.test(src), `${f} uses ${what}: ${re.exec(src)?.[0]}`);
  }
});
