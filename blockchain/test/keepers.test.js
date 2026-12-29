// Who writes the blocks, chain version 9 (blockchain/CONTRACT.md, "Row 12c2"), with no driver: the turns against a lot worked out here from the
// blocks alone, the second of a block, milestones and marks, and what a block or a genesis may not say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { CHAIN, blockHash, chainParams, genesisHash, makeGenesis, readBlock } from '../src/chain.js';
import { KEEPERS } from '../src/limits.js';
import { KKEY, holdersOf, waitOf } from '../src/keepers.js';
import { MemoryStorage, Node } from '../src/node.js';
import { KEEPERS_AT, Lands9, T0, forged, markOf, order, person, quickCrypto, registerGenesis } from './keepers-bench.js';
import { turnFaults } from './keepers-sim.js';
import './shelf-sim.js';

const B = (t) => readBlock(t, 9).block;
/** Writes `n` blocks, each by whoever may write without a silence, `orders` lands giving one each. */
async function play(W, n, orders = W.nodes.length) {
  const out = [];
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < orders; i++) if ((k + i) % 7 === 0) await W.add(i);
    const r = await W.write(W.next()); assert.ok(r.ok, JSON.stringify(r)); out.push(B(r.text));
  }
  return out;
}

test('the turns: 600 blocks of seven lands, each writer the one of a lot worked out here from the blocks alone; every node the same state; the writer changes every 60 blocks', async () => {
  const W = await Lands9.make(7), all = [B(W.first[0]), ...await play(W, 600)], holders = W.people.map((p) => p.pub).sort();
  assert.deepEqual(turnFaults(all, holders), []);
  const terms = []; for (const b of all.slice(1)) { if (terms.length === 0 || terms.at(-1)[0] !== b.author) terms.push([b.author, 0]); terms.at(-1)[1]++; }
  assert.ok(terms.length >= 10 && terms.every(([, n]) => n % 60 === 0 || n === terms.at(-1)[1]), JSON.stringify(terms.map((t) => t[1])));
  assert.ok(new Set(terms.map((t) => t[0])).size >= 4, 'the lot goes round');
  assert.equal(new Set(W.nodes.map((n) => n.head.hash)).size, 1);
  // a node that runs them all from the genesis with real checks comes to the same, and so does one with no signer
  const late = await Node.create({ crypto: quickCrypto, genesis: W.genesis });
  for (const b of all) assert.ok((await late.receive(JSON.stringify(b))).ok);
  assert.equal(late.head.hash, W.nodes[0].head.hash);
});

test('a silence: whoever is n places down the line writes 3 + n seconds after the last block and no sooner, and begins a term; the lands that signed nothing come last', async () => {
  const W = await Lands9.make(8); await play(W, 245, 4); // lands 4 to 7 sign nothing: out of every lot
  const n = W.nodes[0], t = n.last.turns, waits = W.people.map((p, i) => [n.waitOf(p.pub), i]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(waits.map((w) => w[0]), [1, 3, 4, 5, 6, 7, 8, 9]);
  const awake = waits.slice(0, 4).map((w) => w[1]).sort(); assert.deepEqual(awake, [0, 1, 2, 3]);
  const third = waits[3][1], early = await W.nodes[third].author({ at: t.at + 4 });
  assert.deepEqual([early.ok, early.why], [false, 'turn']);
  // the same block signed all the same is refused by every node, and changes nothing
  const good = await W.nodes[third].author({ at: t.at + 5 }); assert.ok(good.ok);
  const bad = await forged(good.text, () => ({ at: t.at + 4 }), W.people[third]), was = n.head.hash, r = await n.receive(bad);
  assert.deepEqual([r.ok, r.why, n.head.hash], [false, 'turn', was]);
  assert.ok((await n.receive(good.text)).ok);
  assert.deepEqual([n.last.turns.by, n.last.turns.first, n.waitOf(W.pub(third))], [W.pub(third), good.height, 1]);
});

test('a writer that leaves everybody\'s orders out for its whole term is not alone in the next lot, and comes after it; alone among many lands it writes on without a pause', async () => {
  const W = await Lands9.make(6); await play(W, 120);
  const liar = W.next(); for (let k = 0; k < 60 && W.next() === liar; k++) assert.ok((await W.write(liar)).ok);
  const n = W.nodes[0], next = W.next(); assert.notEqual(next, liar);
  assert.ok(n.waitOf(W.pub(liar)) > 3, 'its own turn is after the others of the lot'); assert.ok((await W.write(next)).ok);
  assert.ok(n.last.turns.lot.length >= 5, 'the lot looks back over more than a term');
  // 24 lands and one player: the end of its term does not stop the World
  const A = await Lands9.make(24, { nodes: 1 }), a = A.nodes[0];
  // (all 24 signed their claims in block 1: from the lot of the third term on it is alone)
  let last = 0; for (let k = 0; k < 400; k++) { if (k % 20 === 0) await A.add(0); const w = a.waitOf(A.pub(0)); if (k > 130) assert.equal(w, 1, 'block ' + a.head.height); last = (await a.author()).height; }
  assert.equal(last, 401);
});

test('the first block is the genesis\'s author\'s alone; while nobody holds a land it writes at any second and after 10 s anyone; a land given up in the middle of its term ends it', async () => {
  const W = await Lands9.make(3), stranger = W.people[0], n = await Node.create({ crypto: quickCrypto, genesis: W.genesis, signer: stranger });
  assert.deepEqual([n.waitOf(W.founder.pub), n.waitOf(stranger.pub), KEEPERS.nobody], [1, Infinity, 10]);
  const early = await n.author({ at: 1000000 }); assert.deepEqual([early.ok, early.why], [false, 'turn']); assert.match(early.text, /the first block is the genesis's author's/);
  const f = await Node.create({ crypto: quickCrypto, genesis: W.genesis, signer: W.founder }), one = await f.author({ at: 1 }); assert.ok(one.ok); assert.ok((await n.receive(one.text)).ok); assert.equal(n.waitOf(stranger.pub), 10);
  assert.equal((await n.author({ at: 10 })).why, 'turn'); assert.ok((await n.author({ at: 11 })).ok);
  await play(W, 70);
  const w = W.next(), a = W.nodes[0], seq = await a.nextSeq(W.pub(w)), o = await order(W.people[w], W.gh, seq, 'leave'); for (const x of W.nodes) await x.submit(o);
  assert.ok((await W.write(w)).ok); assert.deepEqual([a.waitOf(W.pub(w)), a.last.holders.length], [3 + 2 + 20, 2]);
  const next = W.next(); assert.notEqual(next, w); assert.ok((await W.write(next)).ok); assert.equal(a.last.turns.first, a.head.height);
  assert.ok(!a.last.turns.lot.includes(W.pub(w)));
});

test('all who hold a land are away: after the last land\'s place and 10 s the genesis\'s author may write, 10 s later anybody, each once; a land that comes back writes at once; and what they wrote loses to a branch with one land in it', async () => {
  const W = await Lands9.make(3), join = (who) => Node.create({ crypto: quickCrypto, genesis: W.genesis, signer: who }), v = await person(60), F = await join(W.founder), V = await join(v), all = [...W.nodes, F, V];
  for (const n of [F, V]) await n.receive(W.first[0]); await play(W, 70); for (const n of [F, V]) for (let h = 2; h <= W.nodes[0].head.height; h++) await n.receive(await W.nodes[0].block(h));
  const last = F.last.at, fork = F.head.height; assert.deepEqual([F.waitOf(W.founder.pub), F.waitOf(v.pub)], [16, 26]);
  for (const [n, who, at] of [[F, W.founder, 15], [V, v, 25]]) {
    assert.equal((await n.author({ at: last + at })).why, 'turn');
    const good = await (await (async () => { const c = await join(who); for (let h = 1; h <= fork; h++) await c.receive(await F.block(h)); return c; })()).author({ at: last + at + 1 }), bad = await forged(good.text, () => ({ at: last + at }), who);
    assert.ok(good.ok); for (const m of W.nodes) assert.deepEqual([(await m.receive(bad)).why, m.head.height], ['turn', fork]);
  }
  // the founder writes, and any land that comes back is before it again
  { const c = await join(W.founder); for (let h = 1; h <= fork; h++) await c.receive(await F.block(h)); assert.ok((await c.author({ at: last + 16 })).ok); assert.equal(c.waitOf(W.founder.pub), 16); assert.deepEqual(W.people.map((p) => c.waitOf(p.pub)).sort(), [1, 4, 5]); }
  // the visitor's claim enters, and from the next block on it has its place among the lands
  const claim = await order(v, W.gh, 1, 'claim'); await V.submit(claim); const r = await V.author({ at: last + 26 }); assert.ok(r.ok); assert.ok((await F.receive(r.text)).ok);
  assert.ok(F.last.holders.includes(v.pub)); assert.equal(F.waitOf(v.pub), 1); assert.deepEqual(W.people.map((p) => F.waitOf(p.pub)).sort(), [3, 4, 5]);
  // one land wrote a block after the same fork: it wins, however much the others wrote
  const texts = [r.text]; for (let k = 0; k < 5; k++) { const x = await V.author({ at: V.last.at + V.waitOf(v.pub) }); assert.ok(x.ok); texts.push(x.text); }
  const land = W.nodes[W.next()], own = await land.author(); assert.ok(own.ok); const w = await land.weigh(texts); assert.deepEqual([w.ok, w.wins, w.by, w.lands], [true, false, 'lands', [1, 0]]);
  assert.equal((await F.weigh([own.text])).wins, true); assert.equal(all.length, 5);
});

test('the second of a block comes after the last one\'s, and is at most 60 s ahead of the clock of the node that reads it (for now: later it is taken)', async () => {
  const W = await Lands9.make(3, { nodes: 0 }); let now = T0 + 5000;
  const a = await W.join(0), b = await W.join(0, { clock: () => now }); await a.author();
  const last = B(await a.block(2)), at = last.at, ahead = await a.author({ at: 80 });
  assert.ok((await b.receive(JSON.stringify(last))).ok); assert.ok(ahead.ok);
  assert.deepEqual([(await b.receive(ahead.text)).why, b.head.height], ['future', 2]);
  for (const same of [at, at - 1]) assert.equal((await b.receive(await forged(ahead.text, () => ({ at: same }), W.people[0]))).why, 'second');
  now += 20000; assert.ok((await b.receive(ahead.text)).ok);
  for (const bad of ['5', -1, null]) assert.equal((await b.receive(await forged(ahead.text, (x) => ({ at: bad, height: 4, prev: b.head.hash }), W.people[0]))).ok, false);
});

test('marks: the lands\' marks of a milestone go into the next 30 blocks, each once, and are refused when forged, repeated, of another block or height, out of order, of somebody without a land, or before any milestone', async () => {
  const W = await Lands9.make(5); await play(W, 28);
  const a = W.nodes[0]; assert.equal(a.head.height, 29);
  const first = await W.nodes[W.next()].author(); // block 30, only on its writer: a mark in it
  const none = await forged(first.text, () => ({ marks: [{ land: W.pub(0), sig: 'a'.repeat(128) }] }), W.people[W.next()]); assert.equal((await W.nodes[(W.next() + 1) % 5].receive(none)).why, 'marks');
  for (const n of W.nodes) if (n.head.height === 29) await n.receive(first.text);
  const h = a.head.hash, marks = await Promise.all([0, 1, 2].map((i) => markOf(W.people[i], W.gh, 30, h)));
  for (const n of W.nodes) for (const m of marks) assert.equal((await n.hear(m)).ok, true);
  assert.equal(a.markNews(marks[0]), 'known');
  assert.deepEqual([a.markNews({ ...marks[0], hash: '1'.repeat(64) }), a.markNews(await markOf(W.founder, W.gh, 30, h)), a.markNews({ ...marks[0], height: 31 })], ['another block', 'no land', 'another block']);
  assert.equal((await a.hear({ ...await markOf(W.people[3], W.gh, 30, '2'.repeat(64)), hash: h })).why, 'signature');
  const w = W.next(), r = await W.write(w), b = B(r.text);
  assert.deepEqual(b.marks.map((m) => m.land), [0, 1, 2].map((i) => W.pub(i)).sort());
  assert.deepEqual(JSON.parse(a.read(KKEY.mark)), { by: b.marks.map((m) => m.land), hash: h, height: 30 });
  // block 32 and what a liar may try in it
  const next = await W.nodes[w].author(), other = W.nodes[(w + 1) % 5], say = async (list) => (await other.receive(await forged(next.text, () => ({ marks: list }), W.people[w]))).why;
  const sig = async (i, height, x) => { const m = await markOf(W.people[i], W.gh, height, x); return { land: m.land, sig: m.sig }; }, four = await sig(4, 30, h), three = await sig(3, 30, h);
  assert.equal(await say([await sig(0, 30, h)]), 'marks', 'a land marks once');
  assert.equal(await say([await sig(4, 30, '3'.repeat(64))]), 'marks', 'of another block');
  assert.equal(await say([await sig(4, 60, h)]), 'marks', 'of another height');
  assert.equal(await say([{ land: W.founder.pub, sig: (await markOf(W.founder, W.gh, 30, h)).sig }]), 'marks', 'no land');
  assert.equal(await say([{ land: four.land, sig: three.sig }]), 'marks', 'signed by another');
  for (const list of [[], [four, four], [four, three].sort((x, y) => (x.land < y.land ? 1 : -1)), [{ ...four, x: 1 }], 'x']) assert.ok(!(await other.receive(await forged(next.text, () => ({ marks: list }), W.people[w]))).ok);
  assert.equal(await say([four, three].sort((x, y) => (x.land < y.land ? -1 : 1))), 'state digest', 'good marks whose record its writer left out of the state');
  assert.ok((await other.receive(next.text)).ok);
});

test('the records of the turns and marks are the chain\'s: no program reads or writes them; the block\'s hash covers its second and its marks', async () => {
  const W = await Lands9.make(3); await play(W, 40);
  const t = await W.nodes[0].block(35), b = B(t);
  assert.notEqual(blockHash({ ...b, at: b.at + 1 }), blockHash(b));
  assert.notEqual(blockHash({ ...b, marks: [{ land: W.pub(0), sig: 'a'.repeat(128) }] }), blockHash(b));
  assert.throws(() => registerGenesis(W.founder.pub, { seeds: [{ ...W.genesis.seeds[0], reach: { read: ['~keep/*'], write: ['{self}/*'] } }] }));
  assert.throws(() => registerGenesis(W.founder.pub, { seeds: [{ ...W.genesis.seeds[0], reach: { read: [], write: ['~keep/now'] } }] }));
});

test('a register that holds more than 256 lands counts its first 256 in key order: the rest wait outside the turns', () => {
  const keys = new Map(), pub = (i) => hash('many ' + i); for (let i = 0; i < 300; i++) keys.set(KEEPERS_AT + pub(i), '1'); keys.set(KEEPERS_AT + 'x', '1'); keys.set(KEEPERS_AT + 'A'.repeat(64), '1');
  const store = { scan: (p, from, n) => [...keys.keys()].filter((k) => k.startsWith(p)).sort().slice(0, n) }, got = holdersOf(store, KEEPERS_AT);
  assert.ok(got.length >= KEEPERS.lands - 2 && got.length <= KEEPERS.lands); assert.ok(got.every((x) => /^[0-9a-f]{64}$/.test(x)));
  const out = [...Array(300).keys()].map(pub).sort().at(-1); assert.equal(waitOf({ at: 5, by: got[0], first: 1, lot: [got[0]], seed: 's' }, got, 9, out, 'a'), 3 + got.length + 20);
});

test('version 9 is version 8 with t0 and keepers; genesis of earlier versions are as they were, refuse both fields, and keep one author', async () => {
  const me = 'd'.repeat(64), of = (chain, more = {}) => makeGenesis('x', me, [], { chain, day: 2, charter: 'c', ...more }), nine = of(9, { keepers: 'a/', t0: 5 }), eight = of(8);
  assert.deepEqual([CHAIN.version, KEEPERS.chain], [9, 9]); const { keepers, t0, ...rest } = nine;
  assert.deepEqual([keepers, t0, { ...rest, chain: 8, era: eight.era }], ['a/', 5, eight]);
  assert.equal(chainParams(eight).keepers, undefined); assert.notEqual(genesisHash(nine), genesisHash(of(9, { keepers: 'a/', t0: 6 })));
  for (const more of [{}, { keepers: '' }, { keepers: '~keep/' }, { keepers: 'a'.repeat(KEEPERS.prefix + 1) }, { keepers: 'a/', t0: 1.5 }, { keepers: 'a/', t0: -1 }]) assert.throws(() => of(9, more), JSON.stringify(more));
  for (const v of [2, 5, 8]) assert.throws(() => of(v, { keepers: 'a/', t0: 5 }));
  const author = await ed25519.signer(hash('one author')), n = await Node.create({ genesis: makeGenesis('one', author.pub, [], { chain: 8, day: 2, charter: 'c' }), signer: author });
  const r = await n.author(); assert.ok(r.ok); assert.equal(JSON.parse(r.text).at, undefined);
});

test('real signatures: three lands with Ed25519 keys, their marks, a node saved and opened again', async () => {
  const W = await Lands9.make(3, { crypto: ed25519 }), storage = new MemoryStorage(), s = await W.join(0, { storage });
  for (let k = 0; k < 70; k++) {
    if (k % 10 === 0) { await W.add(k % 3); }
    const r = await W.write(W.next()); assert.ok(r.ok); assert.ok((await s.receive(r.text)).ok);
    if (r.height === 30) for (const n of W.nodes) { const m = await n.mark(30); for (const x of W.nodes) assert.ok((await x.hear(m)).ok); }
  }
  assert.equal(JSON.parse(s.read(KKEY.mark)).height, 60);
  const back = await Node.load({ crypto: ed25519, genesis: W.genesis, signer: W.people[0], storage }); assert.equal(back.head.hash, s.head.hash);
  assert.equal(back.waitOf(W.pub(1)), s.waitOf(W.pub(1)));
});

test('what makes a node live asks its caller for the clock, the timers, chance and the link, and names nothing of Node, of a page or of the game', async () => {
  const fs = await import('node:fs');
  for (const name of ['keeper', 'keepers', 'branches', 'past', 'shelf']) {
    const code = fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, (s) => (s.startsWith('\'./') ? s : '\'\''));
    for (const m of code.matchAll(/from (\S+);/g)) assert.match(m[1], /^'\.\/[a-z-]+\.js'$/, name);
    assert.doesNotMatch(code, /\b(Date|performance|process|window|document|globalThis|self|require|localStorage|indexedDB|WebSocket|Worker|setImmediate|setInterval)\b|Math\.random|(?<![.#])\b(setTimeout|clearTimeout|fetch)\(|import\(/, name);
  }
});
