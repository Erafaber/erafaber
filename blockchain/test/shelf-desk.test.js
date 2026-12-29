// The desk of the relay's shelf (blockchain/relay/desk.js; blockchain/CONTRACT.md, "Row 12c5a", "One at a time, and nobody shut out"), in simulated time: how long an honest copy waits beside one land that lies, several, and a flood of keys without a land; what is
// refused before anything is unpacked or run; one copy that several put.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCanon } from '../src/canon.js';
import { blockHash } from '../src/chain.js';
import { SHELF } from '../relay/bounds.js';
import { Gathered, fromBase64, putText, toBase64 } from '../relay/wire.js';
import { forged, markOf, person } from './keepers-bench.js';
import { Stand, codec, firstOf, putOf, row } from './shelf-lib.js';

const HASH = 'f'.repeat(64), WORLD = await row(6, 240), { W, texts } = WORLD, founder = W.founder;
/** A desk that holds the copy of block 60, given by the genesis's author. */
async function begun(o = {}) { const S = await new Stand(W, { at: 70, ...o }).open(), F = S.one(founder), r = await S.wait(F.give(await firstOf(W, texts))); assert.equal(r.value.why, undefined, JSON.stringify(r)); assert.deepEqual(S.desk.info.line.map((e) => e.height), [60]); return S; }
/** The put of block 120 whose last block says another state, signed by land i. */
const lie = async (who, n = 0) => putOf(W, texts, 60, 120, { last: await forged(texts[119], () => ({ state: n.toString(16).padStart(64, '0') }), who) });

test('the first copy is run from the genesis, the next from the one before; who asks gets the line, the shelf\'s second and the last copy whole; the marks of others are added', async () => {
  const S = await begun(), A = S.one(W.people[0], WORLD.node), line = (await S.wait(A.read())).value; assert.deepEqual([line.line[0].height, line.second, line.line[0].marked], [60, S.second, [...new Set([JSON.parse(texts[59]).author, founder.pub])].sort()]);
  await S.run(1000 * (125 - S.second)); const copy = await WORLD.node.copy(120), r = await S.wait(A.put({ ...copy, state: null })); assert.deepEqual([r.value.why, r.value.line.map((e) => e.height), r.value.number], [undefined, [120, 60], line.number + 1]);
  const got = (await S.wait(A.get(WORLD.node.hashAt(120)))).value; assert.equal(got.state, copy.state); assert.equal(got.block, texts[119]); const c = await WORLD.node.copyOf(got); assert.ok(c.ok && c.hash === WORLD.node.hashAt(120)); assert.equal((await S.wait(A.get(WORLD.node.hashAt(60)))).value, null);
  const m = await markOf(W.people.find((p) => p.pub !== JSON.parse(texts[119]).author), W.gh, 120, WORLD.node.hashAt(120)), { land, sig } = m; for (const marks of [[{ land, sig: 'a'.repeat(128) }], [{ land, sig }]]) await S.wait(A.put({ block: texts[119], marks, state: null })); assert.ok(S.desk.info.line[0].marked.includes(land)); assert.equal((await S.wait(A.get(WORLD.node.hashAt(120)))).value.marks.length, 1); assert.equal(S.desk.info.number, line.number + 1);
});

test('how long an honest copy waits beside lands that lie, each check of theirs as long as it may be: SHELF.check for each once, and a piece of work; afterwards nothing but a piece of work', async (t) => {
  for (const liars of [1, 2, 4]) {
    // a block in 400 ms, so that a check of 60 takes longer than SHELF.check; the honest one's own copy takes its 24 s besides
    const S = await begun({ pace: 1, seed: 'liars ' + liars }); await S.run(1000 * (125 - S.second)); S.pace = 400; const L = W.people.slice(1, 1 + liars).map((p) => S.one(p)), own = 62 * 400 + 500;
    const lies = []; for (const [i, c] of L.entries()) lies.push(c.give(await lie(W.people[1 + i]))); await S.run(500); assert.equal(S.desk.info.waiting.filter((j) => j.state === 'runs').length, 1);
    const r = await S.wait(S.one(W.people[0], WORLD.node).put(await WORLD.node.copy(120))); assert.equal(r.value.why, undefined, JSON.stringify(r.value)); assert.equal(r.value.line[0].height, 120);
    t.diagnostic(JSON.stringify({ cut: S.desk.stats.cut, liars, waited: r.ms - own })); assert.ok(r.ms - own <= liars * (SHELF.check + SHELF.step + 800), r.ms + ' ' + liars); assert.ok(S.desk.stats.cut >= liars);
    // the next copy: the same lands lie again, in the moment their time is over
    await S.run(1000 * Math.max(1, 185 - S.second)); await S.wait(Promise.all(lies), 100000); await S.run(SHELF.again * 2); for (const [i, c] of L.entries()) c.give(putOf(W, texts, 120, 180, { last: await forged(texts[179], () => ({ state: HASH }), W.people[1 + i]) })); await S.run(500);
    const q = await S.wait(S.one(W.people[0], WORLD.node).put(await WORLD.node.copy(180))); assert.equal(q.value.line[0].height, 180, JSON.stringify(q.value)); assert.ok(q.ms - own <= SHELF.step + 800, 'the second time ' + (q.ms - own));
  }
});

test('what others lost by a land that lies stays with it whatever it puts beside an honest land: the true copy after its lie was refused, or in the place of its lie once that was cut; and an honest land has its own time back when its copy is taken', async () => {
  const own = 62 * 400 + 500, honest = (S) => S.one(W.people[0], WORLD.node), next = async (S, h) => { S.pace = 1; await S.run(1000 * Math.max(1, h + 5 - S.second)); S.pace = 400; }, false_ = async (i, h, state = HASH) => putOf(W, texts, h - 60, h, { last: await forged(texts[h - 1], () => ({ state }), W.people[i]) });
  for (const refused of [true, false]) {
    const S = await begun({ pace: 1, seed: 'again ' + refused }), L = S.one(W.people[1]); await next(S, 120);
    const first = L.give(await false_(1, 120)); await S.run(500); const a = honest(S).put(await WORLD.node.copy(120)); if (!refused) { await S.run(SHELF.check + 2000); assert.equal(S.desk.stats.cut, 1); const beside = L.give(putOf(W, texts, 60, 120)); assert.equal((await S.wait(first)).value.why, 'another'); assert.equal((await S.wait(beside)).value.line[0].height, 120); }
    const r = await S.wait(a); assert.equal(r.value.line[0].height, 120); if (refused) { assert.ok(r.ms - own > SHELF.check - 2000, 'it cost its time once'); assert.equal((await S.wait(first)).value.why, 'false'); }
    // the true copy of 180, put by the liar too
    await next(S, 180); await S.run(SHELF.again * 2); const both = [honest(S).put(await WORLD.node.copy(180)), S.one(W.people[1]).give(putOf(W, texts, 120, 180))]; for (const p of both) assert.equal((await S.wait(p)).value.line[0].height, 180);
    await next(S, 240); S.one(W.people[1]).give(await false_(1, 240)); await S.run(500); const q = await S.wait(honest(S).put(await WORLD.node.copy(240))); assert.equal(q.value.line[0].height, 240, JSON.stringify(q.value)); assert.ok(q.ms - own <= SHELF.step + 800, refused + ': ' + (q.ms - own));
  }
  // an honest land whose long check was cut for a lie that came later, and whose copy was then taken: another land's first lie costs it no more than any first lie
  const S = await begun({ pace: 1, seed: 'given back' }); await next(S, 120); const a = honest(S).put(await WORLD.node.copy(120)); await S.run(500); const lies = S.one(W.people[1]).give(await false_(1, 120)); assert.equal((await S.wait(a)).value.line[0].height, 120); assert.ok(S.desk.stats.cut >= 1); await S.wait(lies);
  await next(S, 180); S.one(W.people[2]).give(await false_(2, 180)); await S.run(500); const q = await S.wait(honest(S).put(await WORLD.node.copy(180))); assert.equal(q.value.line[0].height, 180); assert.ok(q.ms - own <= SHELF.check + SHELF.step + 800, String(q.ms - own));
});

/** One who says that it sends all that may be sent, and sends a piece every `every` ms; `p`: of which copy. Asked again it begins again. */
async function trickles(S, who, p, { every = 9000, id = 900 } = {}) {
  const c = S.one(who), { nonce } = (await S.wait(c.read())).value, groups = Array.from({ length: 60 }, () => [1, 480000, 480000]), head = { at: p.block.at, by: c.pub, chars: 60 * 480000, from: p.from, groups, hash: p.hash, height: p.block.height, marks: [], nonce, writer: p.block.author, written: p.block.sig };
  c.guest.hear(JSON.stringify(['put', id, head, await who.sign(putText(W.gh, head))])); const piece = toBase64(new Uint8Array(SHELF.piece)), said = () => c.heard.filter((m) => m[1] === id); let begun = 0, i = 0;
  const drip = () => { const last = said().at(-1); if (last?.[0] === 'no') return; const n = said().filter((m) => m[0] === 'go' && m[2] === 0).length; if (n > begun) { begun = n; i = 0; } if (last?.[0] === 'go') c.guest.hear(JSON.stringify(['piece', id, i++, piece])); S.clock.add(drip, every); };
  S.clock.add(drip, every); await S.run(100); return Object.assign(c, { said });
}

test('a key without a land that puts the true copy (its owner claimed since the copy before, and nobody else is there) waits for one turn of each connection that came before it: beside one that trickles, beside several, and beside a flood that comes again with a new key after each refusal', async (t) => {
  const TURN = SHELF.gather + 2 * SHELF.tick, visitor = await person(600);
  for (const n of [1, 4]) {
    const S = await begun({ pace: 1, seed: 'trickle ' + n }); await S.run(1000 * (125 - S.second)); const slow = []; for (let i = 0; i < n; i++) { const who = await person(500 + i); slow.push(await trickles(S, who, await lie(who, i))); }
    assert.equal(S.desk.info.waiting.filter((j) => j.state === 'gathers').length, 1); const r = await S.wait(S.one(visitor).give(putOf(W, texts, 60, 120)), 600000); assert.equal(r.value?.line[0].height, 120, n + ': ' + JSON.stringify(r.value)); t.diagnostic(JSON.stringify({ slow: n, waited: r.ms })); assert.ok(r.ms <= n * TURN + 1000, n + ': ' + r.ms);
  }
  // twelve connections; each lies again at once, with a key never seen, as long as it lasts
  const S = await begun({ pace: 1, seed: 'flood' }); await S.run(1000 * (125 - S.second)); S.pace = 100; let on = true, k = 1000; const said = {}, check = 60 * 100 + 1000, CONNECTIONS = 12;
  const flood = async (c) => { while (on) { const who = await person(k++), r = await c.lies(who); said[r.why] = (said[r.why] ?? 0) + 1; } }, { SocketShelf } = await import('../relay/client.js');
  for (let i = 0; i < CONNECTIONS; i++) { let guest = null, who = await person(k++); const c = new SocketShelf({ codec, node: () => ({ genesisHash: W.gh }), send: (text) => { S.clock.add(() => guest.hear(text), 1); }, signer: { get pub() { return who.pub; }, sign: (x) => who.sign(x) } }); guest = S.desk.guest((text) => { S.clock.add(() => c.hear(text), 1); }); flood({ lies: async (w) => { who = w; return c.give(await lie(w, k)); } }).catch(() => {}); }
  await S.run(5000); assert.equal(S.desk.info.waiting.length, CONNECTIONS); const r = await S.wait(S.one(visitor).give(putOf(W, texts, 60, 120)), 1200000); on = false; t.diagnostic(JSON.stringify({ connections: CONNECTIONS, keys: k - 1000, said, waited: r.ms }));
  assert.equal(r.value?.line[0].height, 120, JSON.stringify(r.value)); assert.ok(r.ms <= (CONNECTIONS + 1) * check, String(r.ms)); assert.ok(said.false >= CONNECTIONS - 1 && k - 1000 > 2 * CONNECTIONS, JSON.stringify(said));
});

test('one connection has one put without a land waiting, whatever its keys; whoever trickles the very copy that others put is left for them: a key at once for a land, a land after SHELF.gather', async () => {
  const S = await begun({ pace: 1 }); await S.run(1000 * (125 - S.second)); S.pace = 100; const hold = S.one(await person(400)).give(await lie(await person(400), 77)); await S.run(200);
  const keys = await Promise.all([1, 2, 3].map((i) => person(410 + i))); let who = keys[0]; const { guest, heard } = S.one(who), nonces = () => heard.filter((m) => m[0] === 'line' || m[0] === 'no').at(-1)[2 + (heard.filter((m) => m[0] === 'line' || m[0] === 'no').at(-1)[0] === 'no' ? 1 : 0)].nonce;
  for (const [i, x] of keys.entries()) { who = x; guest.hear(JSON.stringify(['read', 50 + i])); await S.run(20); const p = await lie(x, 80 + i), head = { at: p.block.at, by: x.pub, chars: 6000, from: p.from, groups: [[60, 6000, 6000]], hash: p.hash, height: 120, marks: [], nonce: nonces(), writer: p.block.author, written: p.block.sig }; guest.hear(JSON.stringify(['put', 60 + i, head, await x.sign(putText(W.gh, head))])); await S.run(20); }
  assert.deepEqual(heard.filter((m) => m[0] === 'no').map((m) => [m[1], m[2]]), [[60, 'another'], [61, 'another']]); assert.equal(S.desk.info.waiting.length, 2); await S.wait(hold);
  for (const [first, most] of [[await person(420), 1500], [W.people[1], SHELF.gather + 2 * SHELF.tick + 500]]) { const T = await begun({ pace: 1 }); await T.run(1000 * (125 - T.second)); await trickles(T, first, putOf(W, texts, 60, 120)); const r = await T.wait(T.one(W.people[0], WORLD.node).put(await WORLD.node.copy(120)), 200000); assert.equal(r.value?.line[0].height, 120); assert.ok(r.ms <= most, r.ms + ' ' + most); }
});

test('a flood of keys without a land, each with a false copy it wrote itself: no copy of a land waits longer than a piece of work; the flood shares one place to gather, more than there are places for are sent away; and nothing is kept of the keys', async (t) => {
  const PLACES = 8, S = await begun({ bounds: { strangers: PLACES }, pace: 1 }); await S.run(1000 * (125 - S.second)); S.pace = 400; const flood = [], keys = await Promise.all(Array.from({ length: 60 }, (_, i) => person(500 + i))); for (const [i, p] of keys.entries()) flood.push(S.one(p).give(await lie(p, i)).then((r) => r.why)); await S.run(3000);
  const { waiting } = S.desk.info; assert.ok(waiting.length <= PLACES + 1, String(waiting.length)); assert.equal(waiting.filter((j) => j.state === 'runs').length, 1); assert.ok(waiting.filter((j) => j.state === 'gathers' || j.state === 'ready').length <= 1);
  const own = 62 * 400 + 500, r = await S.wait(S.one(W.people[0], WORLD.node).put(await WORLD.node.copy(120))); assert.equal(r.value.line[0].height, 120, JSON.stringify(r.value)); t.diagnostic(JSON.stringify({ waited: r.ms - own })); assert.ok(r.ms - own <= SHELF.step + 800);
  const said = (await S.wait(Promise.all(flood), 3600000)).value; assert.ok(said.every((w) => ['false', 'too many', 'fewer marks', 'not higher'].includes(w)), said.join()); assert.ok(said.includes('too many'));
});

test('a land that says it sends all that may be sent, and sends it slowly or not at all, keeps the room for SHELF.gather, once; pieces that are not what they should be are its fault, and another who puts the same copy is asked', async () => {
  const S = await begun({ pace: 1 }); await S.run(1000 * (125 - S.second)); const L = S.one(W.people[1]), p = await lie(W.people[1]), nonce = (await S.wait(L.read())).value.nonce, n = 60, head = { at: p.block.at, by: L.pub, chars: n * 489335, from: p.from, groups: Array.from({ length: n }, () => [1, 489335, 489335]), hash: p.hash, height: 120, marks: [], nonce, writer: p.block.author, written: p.block.sig };
  L.guest.hear(JSON.stringify(['put', 900, head, await W.people[1].sign(putText(W.gh, head))])); await S.run(100); assert.equal(S.desk.info.waiting[0].state, 'gathers'); assert.equal(S.desk.held, 0, 'no room is made for what is only said');
  const r = await S.wait(S.one(W.people[0], WORLD.node).put(await WORLD.node.copy(120))); assert.equal(r.value.line[0].height, 120); assert.ok(r.ms <= SHELF.gather + SHELF.tick + 1500, String(r.ms));
  // the same copy by two: the first sends other bytes
  const T = await begun({ pace: 1 }); await T.run(1000 * (125 - T.second)); const good = putOf(W, texts, 60, 120), bad = { ...good, texts: good.texts.map((x, i) => (i === 30 ? texts[3] : x)) }, a = T.one(W.people[1]).give(bad), b = T.one(W.people[2]).give(good);
  const both = (await T.wait(Promise.all([a, b]))).value; assert.deepEqual([both[0].why, both[1].why, both[1].line[0].height], ['blocks', undefined, 120]);
});

test('one copy put by five lands at once is gathered once and run once, and the marks of all count; a land\'s new put takes the place of its old one', async () => {
  const S = await begun({ pace: 5 }); await S.run(1000 * (125 - S.second)); const h = WORLD.node.hashAt(120), before = S.desk.stats.checks;
  const puts = []; for (const p of W.people.slice(0, 5)) { const { land, sig } = await markOf(p, W.gh, 120, h); puts.push(S.one(p).give(putOf(W, texts, 60, 120, { marks: [{ land, sig }] }))); }
  const r = (await S.wait(Promise.all(puts))).value; assert.ok(r.every((x) => x.why === undefined)); assert.equal(S.desk.stats.checks - before, 1); for (const p of W.people.slice(0, 5)) assert.ok(S.desk.info.line[0].marked.includes(p.pub));
  await S.run(1000 * (185 - S.second)); S.pace = 100; const one = S.one(W.people[1]), hold = S.one(W.people[2]).give(putOf(W, texts, 120, 180, { last: await forged(texts[179], () => ({ state: HASH }), W.people[2]) })); await S.run(100);
  const old = one.give(putOf(W, texts, 120, 180, { last: await forged(texts[179], () => ({ state: '1'.repeat(64) }), W.people[1]) })); await S.run(100); const now = one.give(putOf(W, texts, 120, 180)); assert.equal((await S.wait(old)).value.why, 'another'); assert.equal((await S.wait(now)).value.line[0].height, 180); await S.wait(hold);
});

test('what the head alone shows is refused before a byte of the blocks is asked for: shape, lengths, a second ahead, heights, a line it does not go on from, a signature, a number used twice or given to another, another\'s name; and an empty line takes nothing that the genesis\'s author does not put itself', async () => {
  const S = await begun({ pace: 1 }), A = S.one(W.people[0]), p = putOf(W, texts, 60, 120), sign = async (head, who = W.people[0]) => who.sign(putText(W.gh, head)); await S.run(1000 * (125 - S.second));
  const head = { at: p.block.at, by: A.pub, chars: 600, from: p.from, groups: [[60, 600, 500]], hash: p.hash, height: 120, marks: [], writer: p.block.author, written: p.block.sig }; let id = 5000;
  const say = async (change, { nonce, sig, who } = {}) => { const h = { ...head, nonce: nonce ?? (await S.wait(A.read())).value.nonce, ...change }, n = ++id; A.guest.hear(JSON.stringify(['put', n, h, sig ?? await sign(h, who)])); await S.run(400); const r = A.heard.find((m) => m[1] === n); return r === undefined ? null : r[0] === 'no' ? r[2] : r[0]; };
  for (const [change, why] of [[{ extra: 1 }, 'shape'], [{ hash: 'x' }, 'shape'], [{ groups: [[59, 600, 500]] }, 'shape'], [{ groups: [] }, 'shape'], [{ chars: 601 }, 'too long'], [{ chars: SHELF.group + 1, groups: [[60, SHELF.group + 1, 5]] }, 'too long'], [{ groups: [[60, 600, SHELF.bytes + 1]] }, 'too long'], [{ groups: [[60, 600, 700]] }, 'too long'], [{ chars: 60, groups: [...Array.from({ length: 59 }, () => [1, 1, 1]), [1, 1, 29000000]] }, 'too long'], [{ chars: SHELF.group, groups: [[60, SHELF.group, 2 * SHELF.group]] }, 'too long'], [{ marks: [{ land: 'x', sig: 'y' }] }, 'shape'],
    [{ at: S.second + 60 }, 'future'], [{ from: [60, HASH] }, 'names none'], [{ from: [0, W.gh], groups: [[120, 600, 500]] }, 'names none'], [{ groups: [[90, 600, 500]], height: 150 }, 'point'], [{ at: 119, groups: [[60, 600, 500]] }, 'seconds'], [{ written: 'a'.repeat(128) }, 'writer']]) assert.equal(await say(change), why, JSON.stringify(change).slice(0, 200));
  assert.equal(await say({}, { sig: 'b'.repeat(128) }), 'signature'); assert.equal(await say({ by: W.pub(1) }), 'signature'); assert.equal(await say({}, { nonce: 'token 1' }), 'nonce'); const { nonce } = (await S.wait(A.read())).value; assert.equal(await say({}, { nonce }), 'go'); assert.equal(await say({}, { nonce }), 'nonce'); assert.ok(S.desk.held === 0);
  // the writer's own mark beside its name is one mark and not two: with one like it in the line the copy is refused at once
  { const T = await begun({ pace: 1 }), one = T.one(W.people[0]), last = () => T.desk.info.line[0]; await T.run(1000 * (125 - T.second)); const q = putOf(W, texts, 60, 120), by = [...W.people, founder].find((x) => x.pub === q.block.author), markBy = async (hash) => { const { land, sig } = await markOf(by, W.gh, 120, hash); return { land, sig }; }, { stats } = T.desk;
    const f = (await T.wait(one.give({ ...q, marks: [await markBy(q.hash)] }))).value; assert.equal(f.line[0].hash, q.hash, f.why); assert.deepEqual(last().marked, [by.pub]); const other = await forged(texts[119], () => ({ state: 'd'.repeat(64) }), by), hash = blockHash(parseCanon(other)), ran = stats.checks;
    const r = (await T.wait(one.give({ ...q, block: parseCanon(other), hash, marks: [await markBy(hash)], texts: [...q.texts.slice(0, -1), other] }))).value; assert.equal(r.why, 'fewer marks'); assert.equal(stats.checks, ran); }
  // texts that are no message, and pieces nobody asked for
  for (const x of ['', '[', '{}', '[1]', '["put"]', '["put",1]', '["put",-1,{},""]', '["get",3]', '["get",3,"x",0,1e9]', '["marks",4,5,6]', '["piece",7,0,"AAAA"]', '["fill",8,{},"",{}]', 'x'.repeat(SHELF.message + 1), '["put",9,null,null]']) A.guest.hear(x); await S.run(50); assert.equal((await S.wait(A.read())).value.line[0].height, 60);
  // more questions than a connection may ask
  for (let i = 0; i < 400; i++) A.guest.hear('["read",' + (9000 + i) + ']'); await S.run(20); const said = A.heard.filter((m) => m[1] >= 9000); assert.ok(said.filter((m) => m[0] === 'line').length <= SHELF.burst + 5 && said.some((m) => m[2] === 'too many'));
  const E = await new Stand(W, { at: 70, pace: 1 }).open(), first = await firstOf(W, texts); assert.equal((await E.wait(E.one(W.people[0]).give(first))).value.why, 'author'); assert.equal((await E.wait(E.one(founder).give({ ...first, marks: [] }))).value.why, 'author'); assert.deepEqual(E.desk.info.line, []); assert.equal((await E.wait(E.one(founder).give(first))).value.line[0].height, 60);
});

test('a small text that unpacks to a hundred million characters is left where it passes what was said of it, by both ways of unpacking; they pack and unpack the same', async () => {
  const web = (await import('../relay/codec-web.js')).codec, bomb = await codec.pack('0'.repeat(1e8)); assert.ok(bomb.length < 110000); const before = process.memoryUsage().arrayBuffers;
  for (const c of [codec, web]) { const t = performance.now(); assert.equal(await c.unpack(bomb, 1000), null); assert.ok(performance.now() - t < 2000); assert.equal(await c.unpack(bomb.slice(0, 50), 1e6), null); assert.equal(await c.unpack(new Uint8Array([1, 2, 3, 255, 255]), 1e6), null); for (const x of [texts[5], texts.slice(0, 50).join('\n')]) for (const d of [codec, web]) assert.equal(await d.unpack(await c.pack(x), x.length), x); }
  assert.ok(process.memoryUsage().arrayBuffers - before < 5e7);
  const S = await begun({ pace: 1 }); await S.run(1000 * (125 - S.second)); const A = S.one(W.people[0]), p = putOf(W, texts, 60, 120), { nonce } = (await S.wait(A.read())).value, head = { at: p.block.at, by: A.pub, chars: 110000, from: p.from, groups: [[60, 110000, bomb.length]], hash: p.hash, height: 120, marks: [], nonce, writer: p.block.author, written: p.block.sig };
  A.guest.hear(JSON.stringify(['put', 77, head, await W.people[0].sign(putText(W.gh, head))])); await S.run(50); for (let i = 0; i * SHELF.piece < bomb.length; i++) A.guest.hear(JSON.stringify(['piece', 77, i, toBase64(bomb.subarray(i * SHELF.piece, (i + 1) * SHELF.piece))])); await S.run(3000); assert.deepEqual(A.heard.filter((m) => m[1] === 77).map((m) => (m[0] === 'no' ? m[2] : m[0])).at(-1), 'blocks');
});

test('pieces: rows of any lengths come out as they went in, whatever the sizes; one out of order, too long or not of its length is none', () => {
  const rnd = (() => { let s = 7; return (n) => { s = (s * 48271) % 2147483647; return s % n; }; })();
  for (let k = 0; k < 40; k++) { const rows = Array.from({ length: 1 + rnd(6) }, () => Uint8Array.from({ length: 1 + rnd(120000) }, () => rnd(256))), all = new Uint8Array(rows.reduce((n, r) => n + r.length, 0)); let at = 0; for (const r of rows) { all.set(r, at); at += r.length; }
    const g = new Gathered(rows.map((r) => r.length)); for (let i = 0; i < g.of; i++) { const b = all.subarray(i * SHELF.piece, (i + 1) * SHELF.piece); assert.equal(g.put(i + 1, b), 'piece'); assert.equal(g.put(i, b.subarray(1)), 'piece'); assert.equal(g.put(i, fromBase64(toBase64(b))), ''); } assert.ok(g.done); for (const [i, r] of rows.entries()) assert.deepEqual(g.take(i), r); }
  // a row's room is made once, when it begins, and not again when it is whole
  { const n = 1300000, g = new Gathered([n, n]), all = new Uint8Array(2 * n), at = process.memoryUsage().arrayBuffers; let most = 0; for (let i = 0; i < g.of; i++) { assert.equal(g.put(i, all.subarray(i * SHELF.piece, (i + 1) * SHELF.piece)), ''); most = Math.max(most, process.memoryUsage().arrayBuffers - at); } assert.ok(most <= 2 * n + 100000, String(most)); }
  assert.equal(fromBase64('***'), null); assert.equal(fromBase64(5), null);
});
