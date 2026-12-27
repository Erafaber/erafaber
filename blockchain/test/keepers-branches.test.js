// Two branches of one chain of version 9 (blockchain/CONTRACT.md, "Row 12c2"): which one wins, whoever judges; going back 1 to 1,200 blocks, from the changes
// undone or from a state kept whole; orders left behind; a branch that fails when it is run; what the line of the shelf says of two branches; a copy taken in place of a chain, and the way back from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHash, orderHash, readBlock } from '../src/chain.js';
import { hash, isParticipant } from '../src/crypto.js';
import { bound, milestoneBefore, proven, standing, weigh } from '../src/branches.js';
import { markText } from '../src/keepers.js';
import { KEEPERS } from '../src/limits.js';
import { MemoryStorage, Node } from '../src/node.js';
import { Lands9, forged, markOf, order, quickCrypto } from './keepers-bench.js';

const f = (height, author, more = {}) => ({ at: height, author, hash: 'h' + height + author, height, marks: null, wait: 1, ...more });
const run = (from, n, author, more = {}) => Array.from({ length: n }, (_, i) => f(from + 1 + i, author, { ...more, ...(more.at === undefined ? {} : { at: more.at + i }) }));

test('which branch wins, rule by rule, and always the same one whoever judges', () => {
  const H = ['a', 'b', 'c', 'd', 'e'], cases = [
    ['lands', run(10, 5, 'a'), [...run(10, 2, 'b'), f(13, 'c')], true], // two lands against one, with fewer blocks
    ['lands', run(10, 40, 'a'), [...run(10, 24, 'b'), f(35, 'b', { marks: ['c', 'd'] })], true], // marks of a milestone after the fork
    ['hash', run(10, 5, 'a'), [...run(10, 5, 'b'), f(16, 'b', { marks: ['c', 'd'] })], false], // of one before it they count for nothing; 5 blocks each up to the last common second
    ['lands', run(10, 5, 'a'), [...run(10, 2, 'x'), f(13, 'y')], false], // of no land at the fork: nothing
    ['hash', run(10, 100, 'a'), run(10, 120, 'b'), false], ['blocks', run(10, 100, 'a'), run(10, 161, 'b'), true], // ends 20 s apart: as many up to the common second; 61 s apart: all count
    ['blocks', [...run(10, 5, 'a'), f(16, 'a', { at: 40 })], run(10, 30, 'b'), true],
    ['turn', run(10, 5, 'a', { wait: 3 }), run(10, 5, 'b', { wait: 4 }), false], ['second', [f(11, 'a'), f(12, 'a', { at: 13 })], [f(11, 'b', { at: 12 }), f(12, 'b', { at: 13 })], false],
    ['hash', [f(11, 'a', { hash: '2' })], [f(11, 'b', { hash: '1' })], true], ['goes on', [], run(10, 1, 'b'), true], ['nothing', run(10, 1, 'b'), [], false],
  ];
  for (const [by, ours, theirs, wins] of cases) {
    const r = weigh(ours, theirs, 10, H), back = weigh(theirs, ours, 10, H);
    assert.deepEqual([r.by, r.theirs], [by, wins], by);
    if (ours.length > 0 && theirs.length > 0) assert.equal(back.theirs, !r.theirs, by + ': the other side says the same');
  }
  assert.equal(standing([f(12, 'a', { marks: ['b', 'c'] })], 5, H).size, 1); assert.equal(standing([f(32, 'a', { marks: ['b', 'c', 'x'] })], 5, H, ['d', 'y']).size, 4);
  // 2,000 random pairs: never both, never neither
  let s = 7; const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
  for (let k = 0; k < 2000; k++) {
    const make = (tag) => { let at = 10; return Array.from({ length: 1 + rnd(70) }, (_, i) => { at += 1 + (rnd(8) === 0 ? rnd(40) : 0); return f(11 + i, H[rnd(2 + rnd(4))] || 'x', { at, hash: tag + i, marks: rnd(9) === 0 ? H.slice(0, rnd(5)) : null, wait: 1 + rnd(3) }); }); };
    const a = make('p'), b = make('q'), heard = [H.slice(0, rnd(3)), H.slice(0, rnd(3))]; assert.notEqual(weigh(a, b, 10, H, heard).theirs, weigh(b, a, 10, H, [heard[1], heard[0]]).theirs);
  }
});

/** Two halves of five lands part after `before` blocks: land 0 writes `mine` more on node 0; lands 1 and 2 write `theirs` on nodes 1 and 2. */
async function parted(before, mine, theirs, opts = {}) {
  const checks = { n: 0 }, crypto = { signer: quickCrypto.signer, verify: (...a) => { checks.n++; return quickCrypto.verify(...a); } }, W = await Lands9.make(5, { nodes: 0 }), storage = new MemoryStorage(); W.crypto = crypto; W.checks = checks;
  W.nodes = [await W.join(0, { storage, ...opts }), await W.join(1), await W.join(2)];
  const say = async (nodes, by, n) => { for (let k = 0; k < n; k++) {
    for (const i of by) if ((k + i) % 5 === 0) await W.add(i, nodes);
    // the one that may write soonest, and each of them within the first term: its land counts
    const can = by.map((i) => [W.nodes[i].waitOf(W.pub(i)), i]).sort((a, b) => a[0] - b[0]), i = k === 3 && can.length > 1 ? can[1][1] : can[0][1]; const r = await W.write(i, { to: nodes }); assert.ok(r.ok);
    if (r.height % 30 === 0) for (const x of by) { const m = await W.nodes[x].mark(r.height); for (const y of nodes) await y.hear(m); }
  } };
  await say(W.nodes, [0, 1, 2], before); const fork = W.nodes[0].head.height, tag = W.nodes[0].read('chain.register/n/' + W.pub(0));
  await say([W.nodes[0]], [0], mine); await say([W.nodes[1], W.nodes[2]], [1, 2], theirs);
  const texts = async (n, from) => { const out = []; for (let h = from; h <= n.head.height; h++) out.push(await n.block(h)); return out; };
  return { W, a: W.nodes[0], b: W.nodes[1], fork, storage, tag, texts };
}
const go = async (n, texts, marks, step = 32) => { const w = await n.weigh(texts, marks); if (!w.ok || !w.wins) return { w }; const r = await n.tryBranch(w); if (r === null) return { r, w }; for (let s = { done: false }; !s.done;) s = await r.step(step); return { g: await n.goTo(r), r, w }; };

test('going back 1, 5, 59, 60, 61, 64, 65, 200 and 1,200 blocks: the state, the turns and what a program counted are the other branch\'s, key by key; 1,201 are too many', { timeout: 100000 }, async () => {
  for (const back of [1, 5, 59, 60, 61, 64, 65, 200, 1200]) {
    const { W, a, b, fork, texts, storage } = await parted(back === 200 ? 130 : 20, back, back > 4 ? back : 4), t = await texts(b, fork + 1), { g } = await go(a, t, b.marksAfter(fork, b.head.height), 100);
    assert.ok(g && g.ok, back + ': ' + JSON.stringify(g)); assert.deepEqual([g.blocks, g.fork, a.head.hash], [back, fork, b.head.hash]);
    assert.equal(a.snapshotText(), b.snapshotText()); for (let i = 0; i < 5; i++) assert.equal(a.waitOf(W.pub(i)), b.waitOf(W.pub(i)));
    // it goes on from there, and opens again there with nothing of the branch it left in its storage
    await W.add(1, [a, b]); const r = await W.write(W.people.findIndex((p, i) => i < 3 && b.waitOf(p.pub) === 1) === 2 ? 2 : 1, { to: [a, b] }); if (r.ok) assert.equal(a.head.hash, b.head.hash);
    const again = await Node.load({ crypto: quickCrypto, genesis: W.genesis, signer: W.people[0], storage }); assert.equal(again.head.hash, a.head.hash);
    const names = await storage.list('block/'); assert.equal(new Set(names.map((x) => x.slice(6, 18))).size, names.length, 'one block of each height');
  }
  const { a, b, fork, texts } = await parted(3, 1201, 10); assert.equal((await a.weigh(await texts(b, fork + 1))).why, 'apart');
});

test('orders of the blocks left behind wait again, those the new branch holds do not, and one whose number was taken is lost and named', async () => {
  const { W, a, b, fork, texts } = await parted(30, 6, 0), kept = [];
  const seq = (await a.nextSeq(W.pub(3))), mine = await order(W.people[3], W.gh, seq, 'note', 'a'), other = await order(W.people[3], W.gh, seq, 'note', 'b'), both = await order(W.people[4], W.gh, await a.nextSeq(W.pub(4)), 'note', 'c');
  await a.submit(mine); await a.submit(both); assert.ok((await W.write(0, { to: [a] })).ok); kept.push(await W.add(0, [a]));
  for (const n of [b, W.nodes[2]]) { await n.submit(other); await n.submit(both); }
  for (let k = 0; k < 5; k++) assert.ok((await W.write([1, 2].sort((x, y) => b.waitOf(W.pub(x)) - b.waitOf(W.pub(y)))[k === 2 ? 1 : 0], { to: [b, W.nodes[2]] })).ok);
  const { g, w } = await go(a, await texts(b, fork + 1)); assert.ok(g?.ok, JSON.stringify([w.wins, w.by, w.lands, w.stop, w.blocks]));
  assert.ok(g.lost.some((x) => x.hash === orderHash(mine) && x.why === 'replay')); assert.ok(!g.back.includes(orderHash(both)) && !g.lost.some((x) => x.hash === orderHash(both)));
  assert.ok(g.back.length >= 1, 'orders of land 0'); const queue = await a.queued(W.pub(0)); assert.ok(queue.some((o) => orderHash(o) === orderHash(kept[0])));
  assert.deepEqual(queue.map((o) => o.seq), queue.map((o, i) => queue[0].seq + i));
});

test('a branch that would win and fails when it is run changes nothing, whichever block fails, and is not run again; shorter, up to that block, it is judged again', async () => {
  const { W, a, b, fork, texts } = await parted(20, 5, 40), t = await texts(b, fork + 1), was = [a.head.hash, a.snapshotText()];
  // the 30th block of it says another state, signed by its writer; those after it follow it no more
  const k = 29, at = readBlock(t[k], 9).block, bad = await forged(t[k], () => ({ state: '7'.repeat(64) }), W.people[W.index(at.author)]), list = [...t.slice(0, k), bad];
  const first = await go(a, list); assert.ok(first.w.wins); assert.equal(first.g.why, 'not run'); assert.equal(first.r.ran >= k, true);
  assert.deepEqual([a.head.hash, a.snapshotText()], was);
  const second = await a.weigh(list); assert.ok(second.ok && second.stop.includes('failed')); assert.equal(second.list.length, k);
  const { g } = await go(a, list); assert.ok(g.ok); assert.equal(a.head.height, fork + k); assert.equal((await a.weigh(t)).why, 'next');
  // a text that is no block, one whose signature is not good, and one out of turn never get that far
  const x = await parted(20, 5, 10), y = await x.texts(x.b, x.fork + 1);
  const unsigned = JSON.parse(y[0]); unsigned.sig = 'a'.repeat(128); let w = await x.a.weigh([JSON.stringify(unsigned), ...y.slice(1)]); assert.ok(!w.ok || !w.wins);
  w = await x.a.weigh([y[0], 'nothing']); assert.ok(w.stop !== ''); assert.equal((await x.a.weigh(['{}'])).why, 'text');
  const early = await forged(y[0], () => ({ at: 1 + x.a.atOf(x.fork) }), W.people[3]); w = await x.a.weigh([early]); assert.deepEqual([w.wins, w.stop], [false, 'a block out of turn']);
});

test('the marks a node heard count like those in the blocks: a writer that leaves them out does not make its public branch weak; forged, of another block or of the fork itself they count for nothing', async () => {
  const { W, a, b, fork, texts } = await parted(29, 40, 40), t = await texts(b, fork + 1); assert.equal(fork, 30);
  const w0 = await a.weigh(t); assert.deepEqual(w0.lands, [1, 2]); assert.ok(w0.wins);
  const h = a.hashAt(60); for (const i of [3, 4]) assert.ok((await a.hear(await markOf(W.people[i], W.gh, 60, h))).ok);
  assert.deepEqual([(await a.weigh(t)).wins, (await a.weigh(t)).lands], [false, [3, 2]]);
  const sig = async (i, height, x) => { const m = await markOf(W.people[i], W.gh, height, x); return { land: m.land, sig: m.sig }; }, y = b.hashAt(60);
  const good = await Promise.all([3, 4].map((i) => sig(i, 60, y))), wrong = await Promise.all([3, 4].map((i) => sig(i, 60, h)));
  assert.deepEqual((await a.weigh(t, [[60, good]])).lands, [3, 4]); assert.equal((await a.weigh(t, [[60, good]])).wins, true);
  for (const marks of [[[60, wrong]], [[60, good.map((m) => ({ ...m, sig: 'b'.repeat(128) }))]], [[30, good]], [[90, good]], [[60, [{ land: W.founder.pub, sig: good[0].sig }]]]]) assert.equal((await a.weigh(t, marks)).wins, false);
});

test('what a branch costs before it is run: a key without a land makes a node check no signature of its own keys and one false one at most, whatever it sends; an honest branch costs one a block and two a land', async () => {
  const N = 150, { W, a, b, fork, texts } = await parted(40, 60, 90), hx = (s) => hash('stuffed ' + s), all = await texts(b, fork + 1), n = W.nodes[0], liar = W.founder, t0 = await a.block(fork); W.checks.n = 0;
  // blocks of its own, each with 250 marks of 250 other keys, well signed (quickCrypto's signature is the hash twice); names(h): marks said to be of lands, that are none
  const make = async (names) => {
    const out = [], hashes = new Map(); let prev = a.hashAt(fork), at = a.atOf(fork) + 40;
    for (let h = fork + 1; h <= fork + N; h++, at++) {
      const m = milestoneBefore(h), text = markText(W.gh, m, hashes.get(m) ?? a.hashAt(m)), marks = Array.from({ length: 250 }, (_, i) => { const land = hx(h + ' ' + i), s = hash('quick\n' + land + '\n' + text); return { land, sig: s + s }; }).filter((x) => isParticipant(x.land));
      for (const i of names(h)) marks.push({ land: W.pub(i), sig: hx(h + 'x' + i) + hx('y') }); marks.sort((x, y) => (x.land < y.land ? -1 : 1));
      const x = await forged(t0, () => ({ at, fuel: 0, height: h, marks, orders: [], prev, receipts: [] }), liar), k = blockHash(readBlock(x, 9).block); out.push(x); hashes.set(h, k); prev = k;
    }
    return out;
  };
  const cost = async (list, marks) => { W.checks.n = 0; const w = await n.weigh(list, marks); assert.ok(w.ok, w.why); assert.equal(w.wins, false); return W.checks.n; }, none = await make(() => []);
  assert.equal(await cost(none), 0);
  for (const names of [(h) => (h === fork + N ? [0, 1, 2, 3, 4] : []), (h) => (h > 60 ? [h % 5] : []), (h) => (h > 60 ? [0, 1, 2, 3, 4] : [])]) assert.ok((await cost(await make(names))) <= 1);
  // the same beside the blocks, a hundred times over, and of heights that are no milestone
  const m = 60, said = W.people.map((p) => ({ land: p.pub, sig: hx('z') + hx(p.pub) })); assert.ok((await cost(none, Array.from({ length: 100 }, (_, i) => [i % 2 ? m : m + 1 + (i % 25), said]))) <= 1);
  // the honest one, with its marks beside it: the same verdict, and every one of its marks is known after
  W.checks.n = 0; const w = await n.weigh(all, b.marksAfter(fork, b.head.height)); assert.ok(w.ok && w.wins); assert.ok(W.checks.n <= all.length + 2 * W.people.length + 2, W.checks.n + ' for ' + all.length); assert.equal(w.list.length, all.length);
});

test('which signatures decide: in 3,000 made up branches with false ones here and there, what wins stands on good ones alone, what is all good is judged as it says, and no more are checked than blocks and two a land', async () => {
  let s = 11; const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; }, L = ['a', 'b', 'c', 'd', 'e', 'x', 'y'], H = L.slice(0, 5); let won = 0, cut = 0;
  for (let k = 0; k < 3000; k++) {
    const fork = 10 + rnd(30), bad = rnd(3) === 0 ? 0 : 1 + rnd(12), sig = () => (bad > 0 && rnd(40) < bad ? 'false' : 'good'), ours = run(fork, 1 + rnd(80), L[rnd(7)]).map((x) => (rnd(12) ? x : { ...x, author: L[rnd(7)] }));
    const blocks = run(fork, 1 + rnd(100), L[rnd(7)]).map((x) => { const marks = x.height > 30 && rnd(12) === 0 ? L.filter(() => rnd(2)).map((land) => ({ land, sig: sig() })) : undefined, author = rnd(12) ? x.author : L[rnd(7)]; return { block: { author, height: x.height, marks: marks?.length ? marks : undefined, sig: sig() }, fact: { ...x, author, marks: marks?.length ? marks.map((m) => m.land) : null } }; });
    const said = []; for (let m = 30; m <= fork + blocks.length; m += 30) if (m > fork) for (const land of H) if (rnd(3) === 0) said.push({ hash: blocks[m - fork - 1].fact.hash, height: m, land, sig: sig() });
    let n = 0; const crypto = { verify: async (pub, x) => { n++; return x === 'good'; } }, p = await proven({ blocks, chain: 'c', crypto, fork, heard: [], holders: H, ours, said });
    const facts = p.blocks.map((x) => x.fact), again = weigh(ours, facts, fork, H, [[], p.marks.map((m) => m.land)]);
    assert.ok(p.marks.every((m) => m.sig === 'good' && m.height <= fork + p.blocks.length)); assert.deepEqual(p.blocks, blocks.slice(0, p.blocks.length)); assert.equal(p.bad, p.blocks.length < blocks.length); if (p.bad) cut++;
    if (p.r.theirs) {
      won++; assert.deepEqual(p.r, again); assert.ok(p.blocks.every((x) => x.block.sig === 'good'));
      for (const land of standing(facts, fork, H)) { const x = p.blocks.find((y) => y.block.author === land || (milestoneBefore(y.block.height) > fork && y.block.marks?.some((m) => m.land === land))); assert.ok(x.block.author === land || x.block.marks.find((m) => m.land === land).sig === 'good'); }
      assert.ok(n <= blocks.length + 2 * H.length + 2 + said.length);
    } else assert.ok(n <= blocks.length + 2 * H.length + 2);
    if (bad === 0) { const all = weigh(ours, blocks.map((x) => x.fact), fork, H, [[], said.map((m) => m.land)]); assert.deepEqual([p.r.theirs, p.r.by, p.r.lands], [all.theirs, all.by, all.lands]); }
  }
  assert.ok(won > 300 && cut > 300, won + ' won, ' + cut + ' cut');
});

test('what the line says of two branches, before the lands are counted: nobody leaves the last copy, nobody goes behind the one 120 blocks below it, and whoever is on its way to a copy goes where it is', async () => {
  const e = (height, tag) => ({ hash: tag + height, height }), chain = (...tags) => (h) => (tags[h / 60 - 1] === undefined ? undefined : tags[h / 60 - 1] + h), line = [e(300, 'w'), e(240, 'w'), e(180, 'w'), e(120, 'w'), e(60, 'w')];
  const W5 = chain('w', 'w', 'w', 'w', 'w'), cases = [
    [line, null, W5, chain('w', 'w', 'w', 'w', 'o'), 'stays'], [line, null, chain('w', 'w', 'w', 'w', 'o'), W5, ''], [line, null, chain('w', 'w', 'w', 'w'), chain('w', 'w', 'w', 'w', 'o'), ''], // the last copy; who does not hold it is held by nothing
    [line, null, chain('w', 'w', 'w', 'o', 'o'), chain('w', 'w', 'o', 'o', 'o', 'o', 'o'), 'stays'], [line, null, chain('w', 'w', 'o', 'o', 'o'), chain('w', 'w', 'w', 'o', 'o'), 'goes'], [line, null, chain('w', 'w', 'o'), chain('w', 'w'), 'stays'], // 180: 120 below the last
    [line, e(240, 'w'), chain('w', 'w', 'w', 'o'), chain('w', 'w', 'w', 'w'), 'goes'], [line, e(300, 'w'), chain('w', 'w', 'w', 'o'), chain('w', 'w', 'w', 'w'), ''], [line, e(300, 'w'), chain('w'), W5, 'goes'], [[], null, W5, chain('o'), ''], [[e(60, 'w')], null, chain('o'), chain('w'), ''], [[e(60, 'w')], null, chain('w'), chain('o'), 'stays'],
  ];
  for (const [i, [l, to, ours, theirs, says]] of cases.entries()) assert.equal(bound(l, to, ours, theirs), says, String(i));
  // and of a node's own: two lands against one win, but not over the last copy; nor does the shorter side win against it, but on the way there
  const { W, a, b, fork, texts } = await parted(40, 60, 90), theirs = await texts(b, fork + 1), at = (n, h) => ({ hash: n.hashAt(h), height: h }); assert.equal(fork, 41);
  assert.deepEqual(((w) => [w.wins, w.by])(await a.weigh(theirs, [], { line: [at(a, 60)] })), [false, 'line']); assert.deepEqual(((w) => [w.wins, w.by])(await a.weigh(theirs, [], { line: [at(b, 60)] })), [true, 'lands']);
  const back = await texts(a, fork + 1); assert.deepEqual(((w) => [w.wins, w.by])(await b.weigh(back)), [false, 'lands']); const by = { line: [at(a, 60)], to: at(a, 60) }, w = await b.weigh(back, [], by); assert.deepEqual([w.wins, w.by], [true, 'line']);
  const r = await b.tryBranch(w); while (!(await r.step(50)).done); assert.equal((await b.goTo(r, { line: [at(b, 60)] })).why, 'no longer wins'); assert.ok((await b.goTo(r, by)).ok); assert.equal(b.head.hash, a.head.hash); assert.equal(W.nodes[1], b);
});

test('a copy taken in place of a chain: the node goes on from it as the others do, does not mark it, and can still tell what of its own is gone; read anew, the line may send it back to the chain it left, whole', async () => {
  for (const goes of [true, false]) {
    const { W, a, b, fork, storage } = await parted(70, 40, 70), copy = await b.copy(120), was = a.snapshotText(), head = a.head, c = await a.copyOf(copy), names = (await storage.list('')).length; assert.equal(fork, 71); assert.ok(c.ok, c.why); assert.ok(b.keeps(120) && !b.keeps(119) && copy.marks.length === 2);
    assert.deepEqual([(await a.copyOf({ ...copy, state: '[]' })).why, a.head.hash], ['digest', head.hash]);
    const r = await a.takeCopy(c); assert.deepEqual([r.ok, r.blocks, r.alone.blocks, a.head.hash, a.head.height, a.held.from], [true, 120 - head.height, head.height - 60, b.hashAt(120), 120, 120]); assert.ok(r.alone.seconds >= 40);
    // the points before it are known by name, it runs what follows, and it marks nothing it did not run
    assert.equal(a.hashAt(60), b.hashAt(60)); assert.equal(await a.mark(120), null); for (let h = 121; h <= b.head.height; h++) assert.ok((await a.receive(await b.block(h))).ok); assert.equal(a.snapshotText(), b.snapshotText());
    assert.equal(await a.settle({ hash: goes ? 'e'.repeat(64) : head.hash, height: goes ? 120 : head.height }), !goes); assert.equal(await a.settle({ hash: head.hash, height: head.height }), false, 'the other one is gone');
    assert.equal(a.snapshotText(), goes ? b.snapshotText() : was); const again = await Node.load({ crypto: quickCrypto, genesis: W.genesis, signer: W.people[0], storage }); assert.equal(again.head.hash, a.head.hash); assert.equal((await storage.list('block/')).length, a.held.to - a.held.from + 1); if (!goes) assert.ok((await storage.list('')).length <= names + 1);
    assert.ok((await a.author()).ok);
  }
});
