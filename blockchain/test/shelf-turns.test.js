// What a put costs the desk of the relay's shelf before it is refused, whose marks count, whose turn it is after a fault, and an error of what keeps the copies (blockchain/relay/desk.js; blockchain/CONTRACT.md, "Row 12c5b", "From the verifiers of row 12c5a"), in simulated time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELF } from '../relay/bounds.js';
import { putText, toBase64 } from '../relay/wire.js';
import { forged, markOf, person, quickCrypto } from './keepers-bench.js';
import { Stand, Store, firstOf, putOf, row } from './shelf-lib.js';

const WORLD = await row(4, 240), { W, texts } = WORLD, founder = W.founder, OWN = 62 * 300 + 500;
async function begun(o = {}) { const S = await new Stand(W, { at: 70, ...o }).open(), r = await S.wait(S.one(founder).give(await firstOf(W, texts))); assert.equal(r.value.why, undefined, JSON.stringify(r)); await S.run(1000 * (125 - S.second)); return S; }
const lie = async (who, n = 0, h = 120) => putOf(W, texts, h - 60, h, { last: await forged(texts[h - 1], () => ({ state: n.toString(16).padStart(64, '0') }), who) });
const sorted = (marks) => marks.sort((a, b) => (a.land < b.land ? -1 : 1));
const counting = () => { const c = { n: 0, signer: quickCrypto.signer, verify: async (...a) => { c.n++; return quickCrypto.verify(...a); } }; return c; };

test('what costs nothing to refuse is refused before any signature is looked at: a hash known as false, a land that is to wait, a copy that is not higher, heights and seconds; and of a put\'s marks only those are looked at that can count', async () => {
  const crypto = counting(), S = await begun({ crypto, pace: 1 }), L = W.people[1], bad = await lie(L), A = S.one(W.people[0]);
  const marks = async (h, hash, from = 700, n = 24) => sorted(await Promise.all(Array.from({ length: n }, async (_, i) => { const { land, sig } = await markOf(await person(from + i), W.gh, h, hash); return { land, sig }; })));
  const say = async (who, p, more = {}) => { const c = S.one(who), before = crypto.n, r = (await S.wait(c.give({ ...p, ...more }))).value; return { looked: crypto.n - before, why: r.why }; };
  assert.equal((await say(L, bad)).why, 'false');
  assert.deepEqual(await say(W.people[2], bad, { marks: await marks(120, bad.hash) }), { looked: 0, why: 'false' });
  assert.deepEqual(await say(L, await lie(L, 7), { marks: await marks(120, 'e'.repeat(64)) }), { looked: 0, why: 'wait' });
  assert.deepEqual(await say(W.people[2], putOf(W, texts, 60, 180)), { looked: 0, why: 'future' });
  // 24 marks of keys that hold nothing: the put's two signatures and no more, here and before it runs (its blocks have their own)
  await S.run(200); const p = putOf(W, texts, 60, 120), looked = crypto.n, { nonce } = (await S.wait(A.read())).value, head = { at: p.block.at, by: A.pub, chars: 600, from: p.from, groups: [[60, 600, 500]], hash: p.hash, height: 120, marks: await marks(120, p.hash), nonce, writer: p.block.author, written: p.block.sig };
  A.guest.hear(JSON.stringify(['put', 900, head, await W.people[0].sign(putText(W.gh, head))])); await S.run(100); assert.equal(A.heard.at(-1)[0], 'go'); assert.equal(crypto.n - looked, 2);
});

test('made-up keys fill no place among the marks of a copy: puts full of them, and then the true marks of the lands, all of which the line shows', async () => {
  const S = await begun({ bounds: { marks: 25 }, pace: 1 }), h = WORLD.node.hashAt(120), marks = async (from) => sorted(await Promise.all(Array.from({ length: 24 }, async (_, i) => { const { land, sig } = await markOf(await person(from + i), W.gh, 120, h); return { land, sig }; }))); S.pace = 100;
  const all = []; for (const [k, from] of [[0, 700], [1, 750]]) { all.push(S.one(W.people[k]).give(putOf(W, texts, 60, 120, { marks: await marks(from) }))); await S.run(50); }
  const own = await Promise.all(W.people.map(async (p) => { const { land, sig } = await markOf(p, W.gh, 120, h); return { land, sig }; })); all.push(S.one(W.people[2]).give(putOf(W, texts, 60, 120, { marks: sorted(own) }))); await S.wait(Promise.all(all));
  assert.equal(S.desk.info.line[0].height, 120); assert.deepEqual(S.desk.info.line[0].marked.filter((k) => W.people.some((p) => p.pub === k)), W.people.map((p) => p.pub).sort());
});

test('a land that lies again and again while nobody but a key without a land is there: the key\'s true copy comes in after one more turn of the land, however the land goes on; before its first fault the land comes first', async (t) => {
  const S = await begun({ pace: 1 }); S.pace = 300; const L = W.people[1], visitor = await person(99); let n = 0, on = true;
  const again = async () => { while (on) { const r = await S.one(L).give(await lie(L, ++n)); if (r.why === 'wait') await new Promise((go) => S.clock.add(go, 1000)); } }; const lies = again(); await S.run(300);
  const r = await S.wait(S.one(visitor).give(putOf(W, texts, 60, 120)), 400000); on = false; t.diagnostic(JSON.stringify({ lies: n, waited: r.ms }));
  assert.equal(r.value?.line?.[0]?.height, 120, JSON.stringify(r)); assert.ok(r.ms <= 2 * (OWN + SHELF.step + 1000) + SHELF.gather, String(r.ms)); S.run(120000).catch(() => {}); await lies;
});

test('a land that was cut, and gathers all the room slowly for as long as it likes: a key without a land has the room after SHELF.gather', async (t) => {
  const S = await begun({ pace: 1 }), L = W.people[1], visitor = await person(98), first = S.one(L).give(await lie(L)); assert.equal((await S.wait(first)).value.why, 'false'); await S.run(SHELF.again + 1000);
  // it says that it sends all that may be sent, and gives a piece every nine seconds
  const p = await lie(L, 5), c = S.one(L), { nonce } = (await S.wait(c.read())).value, head = { at: p.block.at, by: c.pub, chars: 60 * 489335, from: p.from, groups: Array.from({ length: 60 }, () => [1, 489335, 489335]), hash: p.hash, height: 120, marks: [], nonce, writer: p.block.author, written: p.block.sig };
  c.guest.hear(JSON.stringify(['put', 900, head, await L.sign(putText(W.gh, head))])); await S.run(100); assert.equal(c.heard.at(-1)[0], 'go'); let i = 0; const drip = () => { if (i < 60) { c.guest.hear(JSON.stringify(['piece', 900, i++, toBase64(new Uint8Array(SHELF.piece))])); S.clock.add(drip, 9000); } }; S.clock.add(drip, 100);
  const r = await S.wait(S.one(visitor).give(putOf(W, texts, 60, 120)), 300000); t.diagnostic(JSON.stringify({ waited: r.ms })); assert.equal(r.value?.line?.[0]?.height, 120, JSON.stringify(r)); assert.ok(r.ms <= SHELF.gather + 2 * SHELF.tick + 2000, String(r.ms));
});

test('what keeps the copies fails: after the copy was written, so that only the answer is lost, or before; the desk asks it again, says what is so, gives the new last copy, and tells whoever runs it once each', async () => {
  for (const [when, height] of [['answer', 120], ['write', 60]]) {
    const said = [], storage = new Store(); const S = new Stand(W, { at: 70, pace: 1, storage }); let fail = false; const put = storage.put.bind(storage); storage.put = async (...a) => { if (fail && when === 'write') throw new Error('no room on the disk'); return put(...a); };
    await S.open(); S.desk = null; const { Desk } = await import('../relay/desk.js'), clock = () => S.clock.now; let k = 0;
    const back = new Proxy(S.back, { get: (b, name) => (typeof b[name] !== 'function' ? b[name] : async (...a) => { const r = await b[name](...a); if (fail && when === 'answer' && name === 'step' && r.took) { fail = false; throw new Error('the object was put away'); } return r; }) });
    S.desk = await new Desk({ back, bounds: S.bounds, clock, crypto: S.crypto, genesis: W.genesis, note: (e) => said.push(e), random: S.rnd, timers: S.clock.timers, token: () => 'token ' + ++k }).open();
    assert.equal((await S.wait(S.one(founder).give(await firstOf(W, texts)))).value.why, undefined); await S.run(1000 * (125 - S.second)); fail = true;
    const A = S.one(W.people[0]), r = (await S.wait(A.give(putOf(W, texts, 60, 120)))).value; fail = false; assert.equal(r.why, 'storage'); assert.equal(r.line[0].height, height, when); assert.equal(said.filter((e) => e.type === 'storage').length >= 1, true);
    const top = S.desk.info.line[0], c = (await S.wait(A.get(top.hash))).value; assert.ok(c !== null && c.block === texts[height - 1], when); assert.equal(said.at(-1).type, 'well');
    if (when === 'write') assert.equal((await S.wait(A.give(putOf(W, texts, 60, 120)))).value.line[0].height, 120); assert.ok(said.some((e) => e.type === 'took'));
  }
});
