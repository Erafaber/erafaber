// What a node of chain version 9 keeps in its storage (src/past.js; blockchain/CONTRACT.md, "Row 12c2"): it opens again where it was, running no more blocks than
// those since its last kept state; it can still go back, and take a copy of the World in place of its own chain; a storage that fails at any point of any work loses nothing that was saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHash, readBlock } from '../src/chain.js';
import { KEEPERS } from '../src/limits.js';
import { MemoryStorage, Node } from '../src/node.js';
import { Past } from '../src/past.js';
import { Lands9, markOf, quickCrypto } from './keepers-bench.js';

const load = (W, storage, i = 0, more = {}) => Node.load({ crypto: quickCrypto, genesis: W.genesis, signer: W.people[i], storage, ...more });
const all = async (s) => { const out = {}; for (const n of await s.list('')) out[n] = await s.get(n); return out; };
/** A storage over another: the k-th thing it is asked to write or delete fails, and everything after it (a tab that closed, a full disk). */
class Failing { constructor(under, k) { this.under = under; this.left = k; } #do() { if (this.left-- <= 0) throw new Error('the disk is full'); } get(n) { return this.under.get(n); } list(p) { return this.under.list(p); } async put(n, t) { this.#do(); return this.under.put(n, t); } async delete(n) { this.#do(); return this.under.delete(n); } }
const copy = async (s) => { const c = new MemoryStorage(); for (const [n, t] of Object.entries(await all(s))) await c.put(n, t); return c; };
/** `n` blocks by whoever may write, on W.nodes. */
const play = async (W, n) => { for (let k = 0; k < n; k++) { if (k % 3 === 0) await W.add(k % W.nodes.length); const r = await W.write(soonest(W, W.nodes.map((n, i) => i), W.nodes[0])); assert.ok(r.ok); } };
/** Of these lands, the one that may write the next block of node n first (or second). */
const soonest = (W, lands, n, second = false) => lands.filter((i) => n.waitOf(W.pub(i)) !== null).sort((x, y) => n.waitOf(W.pub(x)) - n.waitOf(W.pub(y)))[second ? 1 : 0];

test('a node opened again is at the head it had, with at most 60 blocks run, at every height around a kept state; what it judges branches by is as it was', async () => {
  const W = await Lands9.make(3, { nodes: 0 }), storage = new MemoryStorage(); W.nodes = [await W.join(0, { storage }), await W.join(1), await W.join(2)];
  for (const more of [0, 1, 40, 17, 1, 1, 58, 1, 600, 3]) {
    await play(W, more); const was = await all(storage), n = await load(W, storage), a = W.nodes[0];
    assert.equal(n.head.hash, a.head.hash); assert.equal(n.snapshotText(), a.snapshotText()); assert.ok(n.stats.checked <= KEEPERS.point, n.stats.checked + ' blocks run at ' + a.head.height);
    assert.deepEqual(n.last.turns, a.last.turns); for (const h of [1, a.head.height >> 1, a.head.height]) if (h > 0) { assert.equal(n.hashAt(h), a.hashAt(h)); assert.equal(await n.block(h), await a.block(h)); assert.equal(n.atOf(h), a.atOf(h)); }
    assert.deepEqual(Object.keys(await all(storage)), Object.keys(was), 'opening writes nothing');
  }
  // a clock set back by an hour does not make it forget its own blocks
  const behind = await load(W, storage, 0, { clock: () => W.genesis.t0 }); assert.equal(behind.head.hash, W.nodes[0].head.hash);
});

test('a node opened again goes back 5, 100 and 650 blocks to a better branch, from the states in its storage', async () => {
  for (const back of [5, 100, 650]) {
    const W = await Lands9.make(4, { nodes: 0 }), storage = new MemoryStorage(); W.nodes = [await W.join(0, { storage }), await W.join(1), await W.join(2)];
    await play(W, 700); const fork = W.nodes[0].head.height, a0 = W.nodes[0], pair = W.nodes.slice(1);
    for (let k = 0; k < back; k++) await a0.author();
    for (let k = 0; k < back; k++) { assert.ok((await W.write(soonest(W, [1, 2], pair[0], k === 3), { to: pair })).ok); }
    const a = await load(W, storage); assert.equal(a.head.hash, a0.head.hash); const texts = []; for (let h = fork + 1; h <= pair[0].head.height; h++) texts.push(await pair[0].block(h));
    const w = await a.weigh(texts); assert.ok(w.wins, JSON.stringify([w.by, w.lands])); const r = await a.tryBranch(w); assert.ok(r !== null); while (!(await r.step(200)).done); const g = await a.goTo(r); assert.ok(g.ok); assert.equal(g.blocks, back);
    assert.equal(a.snapshotText(), pair[0].snapshotText()); assert.equal((await load(W, storage)).head.hash, a.head.hash);
  }
});

test('a storage that fails at any write or deletion of a block, of a kept state, of a move to another branch and of a copy taken: what is opened after is the chain before or after it, whole', { timeout: 100000 }, async () => {
  const W = await Lands9.make(4, { nodes: 0 }), base = new MemoryStorage(); W.nodes = [await W.join(0, { storage: base }), await W.join(1), await W.join(2)];
  await play(W, 57); const a = W.nodes[0], pair = W.nodes.slice(1), fork = a.head.height; // 58: the state at 60 is near
  const next = []; for (let k = 0; k < 6; k++) { const r = await W.write(soonest(W, [1, 2], pair[0], k === 2), { to: pair }); next.push(r.text); }
  const before = await copy(base), hashes = new Set([a.head.hash]); let failedAt = 0;
  for (let k = 0; ; k++) { // blocks 59 to 64, and the state at 60
    const under = await copy(before), n = await load(W, new Failing(under, k)); let last = n.head.hash, failed = false;
    for (const t of next) { try { const r = await n.receive(t); assert.ok(r.ok); last = r.hash; } catch (e) { assert.match(e.message, /full/); failed = true; break; } }
    const again = await load(W, under); assert.equal(again.head.hash, last, 'failure ' + k + ': every block that was taken is there'); if (!failed && !n.stats.unsaved) { failedAt = k; break; }
  }
  assert.ok(failedAt >= 9, failedAt + ' places to fail at');
  // a move from an own branch of 5 blocks to theirs
  for (let k = 0; k < 5; k++) await a.author(); const parted = await copy(base), own = a.head.hash, theirs = pair[0].head.hash; assert.notEqual(own, theirs); hashes.add(own);
  const seen = new Set();
  for (let k = 0; ; k++) {
    const under = await copy(parted), n = await load(W, new Failing(under, k)), w = await n.weigh(next); assert.ok(w.wins); const r = await n.tryBranch(w); while (!(await r.step(9)).done); let failed = false;
    try { assert.ok((await n.goTo(r)).ok); assert.equal(n.head.hash, theirs); } catch (e) { assert.match(e.message, /full/); failed = true; assert.equal(n.head.hash, own, 'the node is where it was'); await assert.rejects(n.author(), /full/); assert.equal(n.head.hash, own); }
    const again = await load(W, under); assert.ok([own, theirs].includes(again.head.hash)); if (!failed) assert.equal(again.head.hash, theirs); seen.add(again.head.hash);
    if (n.head.hash === theirs && n.last.height === again.head.height && k > 40) break;
  }
  assert.equal(seen.size, 2);
  // a copy in place of its own chain
  assert.ok((await pair[0].hear(await markOf(W.people[1], W.gh, 60, pair[0].hashAt(60)))).ok); const o = { ...await pair[0].copy(60), hash: pair[0].hashAt(60) };
  for (let k = 0; k < 30; k++) {
    const under = await copy(parted), n = await load(W, new Failing(under, k)), s = await n.copyOf(o); assert.ok(s.ok, s.why); let ok = true;
    try { await n.takeCopy(s); assert.equal(n.head.hash, o.hash); } catch (e) { assert.match(e.message, /full/); ok = false; assert.equal(n.head.hash, own); }
    const again = await load(W, under); assert.equal(again.head.hash === (ok ? o.hash : own) || (!ok && again.head.hash === o.hash), true, 'copy, failure ' + k);
  }
});

/** The same storage, whose k-th write or deletion alone fails: what it did not delete stays among what comes after. */
class Once extends Failing { async put(n, t) { if (this.left-- === 0) throw new Error('the disk is full'); return this.under.put(n, t); } async delete(n) { if (this.left-- === 0) throw new Error('the disk is full'); return this.under.delete(n); } }
/** What a node opened from `under` holds is one chain, block by block, and nothing else is in its storage; it is one of `chains` (nodes that hold it whole): which. */
async function oneChain(W, under, chains, what) {
  const n = await load(W, under), { from, to } = n.held, names = (await under.list('block/')), of = chains.findIndex((c) => c.hashAt(to) === n.head.hash); assert.ok(of >= 0, what + ': a head of nobody');
  assert.equal(n.stats.damaged, undefined, what); assert.equal(to, n.head.height); assert.equal(names.length, to - from + 1, what + ': as many blocks as it holds');
  for (let h = from; h <= to; h++) { const text = await n.block(h), b = readBlock(text, 9).block; assert.equal(blockHash(b), n.hashAt(h), what + ', ' + h); assert.equal(n.hashAt(h), chains[of].hashAt(h), what + ': block ' + h + ' is of another chain'); if (h > from) assert.equal(b.prev, n.hashAt(h - 1), what + ', ' + h); assert.ok(names[h - from].includes(n.hashAt(h))); }
  const points = await under.list('point/'), trails = await under.list('trail/'); for (const x of [...points, ...trails]) { const [h, hash] = x.slice(6).split('-'); assert.equal(chains[of].hashAt(Number(h)), hash, what + ': ' + x); } assert.ok(trails.length <= 1);
  return of;
}

// own: blocks alone after the fork; theirs: of the others. Forks right at, before and after a kept state
for (const [start, own, theirs] of [[130, 45, 40], [118, 5, 9], [119, 30, 75], [125, 3, 70]]) test('fork at ' + start + ', ' + own + ' and ' + theirs + ' blocks: a page closed after any single write or deletion of a move, of a copy taken, of the chain left for it forgotten and of the way back to it, or one of them failing alone: what is opened is one chain, every block the one before the next, and nothing of the other is left', { timeout: 100000 }, async (t) => {
  {
    const W = await Lands9.make(4, { nodes: 0 }), base = new MemoryStorage(); W.nodes = [await W.join(0, { storage: base }), await W.join(1), await W.join(2)]; await play(W, start);
    const a = W.nodes[0], pair = W.nodes.slice(1), fork = a.head.height; for (let k = 0; k < own; k++) assert.ok((await a.author()).ok);
    for (let k = 0; k < theirs; k++) { const r = await W.write(soonest(W, [1, 2], pair[0], k === 2), { to: pair }); assert.ok(r.ok); if (r.height % 30 === 0) for (const i of [1, 2, 3]) await pair[0].hear(await markOf(W.people[i], W.gh, r.height, r.hash)); }
    const texts = []; for (let h = fork + 1; h <= pair[0].head.height; h++) texts.push(await pair[0].block(h)); const at = pair[0].head.height - (pair[0].head.height % KEEPERS.point), o = at > fork ? { ...await pair[0].copy(at), hash: pair[0].hashAt(at) } : null, count = {}, take = async (n) => { const s = await n.copyOf(o); assert.ok(s.ok, s.why); await n.takeCopy(s); };
    const works = { move: async (n) => { const w = await n.weigh(texts); assert.ok(w.wins); const r = await n.tryBranch(w); while (!(await r.step(99)).done); await n.goTo(r); }, ...(o === null ? {} : { copy: take, kept: async (n) => { await take(n); await n.settle({ hash: o.hash, height: at }); }, back: async (n) => { await take(n); await n.settle({ hash: a.head.hash, height: a.head.height }); } }) };
    for (const [what, work] of Object.entries(works)) for (const Bad of [Failing, Once]) {
      const seen = new Set(); let k = 0;
      for (; k < 400; k += what === 'kept' && k >= 12 ? 9 : 1) { // (from there on it is one block after the other that goes)
        const under = await copy(base), disk = new Bad(under, 1e9), n = await load(W, disk); disk.left = k; let failed = false;
        try { await work(n); } catch (e) { assert.match(e.message, /full/); assert.equal(e.storage, true); failed = true; }
        const all = disk.left > 0; if (Bad === Once && !failed) { disk.left = -1; /* it goes on, and is opened later */ await n.receive(await pair[0].block(n.head.height + 1) ?? ''); await n.saveSnapshot(); }
        const name = [start, what, Bad.name, k].join(' '), to = await load(W, await copy(under)); seen.add(await oneChain(W, under, [a, pair[0]], name)); if (all) break;
        // closed there, it is where it was or where it went, never on the way
        if (Bad === Failing) assert.ok([a.head.hash, what === 'move' ? pair[0].head.hash : o.hash].includes(to.head.hash), name + ': it opens at ' + to.head.height);
      }
      (count[what] ??= []).push(k); assert.ok(k >= (what === 'copy' ? 3 : 6) && k < 400, what + ' ' + k); assert.equal(seen.size, 2, what + ': both chains are seen');
    }
    t.diagnostic(JSON.stringify({ count, fork }));
  }
});

test('blocks let go after a kept state: closed after any single deletion, or one of them failing, what is opened is one chain without a gap', async () => {
  const chain = 'c'.repeat(64), h = (i) => (i === 0 ? chain : String(i).padStart(64, 'a')), fact = (i) => ({ at: i, author: 'x', hash: h(i), height: i, holders: [], marks: null, seats: null, turns: null, wait: 1 }), top = KEEPERS.kept + 60, S = new MemoryStorage(), p = new Past(S, new MemoryStorage(), chain, fact(0));
  for (let i = 1; i <= top; i++) { await p.store(i, h(i), h(i - 1), 'text ' + i); p.take(fact(i), 'text ' + i, [], () => []); }
  // (the state is kept now, and nothing was let go yet)
  await p.save(JSON.stringify({ hash: h(top), pairs: [] })); const full = await copy(S); assert.equal((await S.list('block/')).length, top);
  const run = async (storage) => { const q = new Past(storage, new MemoryStorage(), chain, fact(0)), o = await q.open(); q.restored(o.facts, fact(top)); return q; };
  for (const Bad of [Failing, Once]) for (let k = 0; k <= 60; k++) {
    const under = await copy(full), disk = new Bad(under, 1e9), q = await run(disk); disk.left = k; await q.letGo();
    const again = await run(under), names = await under.list('block/'); assert.equal(again.head.hash, h(top)); assert.equal(again.held.to - again.held.from + 1, names.length, Bad.name + ' ' + k); assert.ok(names.length >= KEEPERS.kept);
    names.forEach((x, i) => assert.ok(x.includes(h(again.held.from + i) + '-' + h(again.held.from + i - 1)), Bad.name + ' ' + k + ': ' + x));
  }
});

test('a storage that was damaged: a block that does not read ends what is opened, and the rest is asked of others; one that holds another chain is refused', async () => {
  const W = await Lands9.make(3, { nodes: 0 }), storage = new MemoryStorage(); W.nodes = [await W.join(0, { storage }), await W.join(1), await W.join(2)]; await play(W, 100);
  const names = await storage.list('block/'), hurt = names.find((n) => Number(n.slice(6, 18)) === 80); await storage.put(hurt, 'x');
  const n = await load(W, storage); assert.equal(n.head.height, 79); for (let h = 80; h <= 101; h++) assert.ok((await n.receive(await W.nodes[1].block(h))).ok); assert.equal(n.head.hash, W.nodes[0].head.hash);
  assert.equal((await load(W, storage)).head.hash, n.head.hash);
  const other = await Lands9.make(3, { genesis: { t0: 5 }, nodes: 0 }); await assert.rejects(load(other, storage), /another chain/);
  assert.equal(readBlock(await n.block(80), 9).bad, undefined);
});
