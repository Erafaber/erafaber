// Somebody who lies to keep a node from the others, or to stop it (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js): an answer that never ends, a World said to one who wakes alone or to a newcomer,
// seconds said of blocks never given. By keys that hold no land, or by lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHash, readBlock } from '../src/chain.js';
import { MemoryStorage, Node } from '../src/node.js';
import { forged, person } from './keepers-bench.js';
import { say } from './keepers-liars.js';
import { Sim, settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000, good = async (S, most) => { S.liars.clear(); const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };
const secondOf = (S) => Math.floor((S.now - S.W.genesis.t0) / 1000);

test('whoever is asked for a branch and answers with a page that never ends, a text at a time and each just in time: the node goes to the others\' chain all the same, within seconds of a stranger, within half a minute of a land', { timeout: 60000 }, async (t) => {
  for (const [who, blocks] of [['stranger', false], ['stranger', true], ['land', false], ['land', true]]) {
    const S = await world(4, { lands: 5, ms: 30000, seed: 'drip ' + who + blocks }), me = who === 'land' ? 4 : 99, liar = who === 'land' ? S.W.people[4] : await person(99), y = S.live.get(3); S.cut([[0, 1, 2], [3, me]]); await S.run(40000);
    const real = await y.node.block(y.node.head.height), H = 1e9, chain = new Map(); let asked = 0;
    S.liars.set(me, { pub: liar.pub, keeper: { take: (from, text) => {
      const [kind, line] = text.split('\n'); if (kind !== 'ask' || from !== y.pub) return ''; asked++;
      const x = JSON.parse(line), at = x.from.length > 3 ? x.from[2] : x.from[0];
      S.clock.add(async () => {
        // blocks that follow one another well, or a text that is none
        const text2 = blocks ? await forged(real, () => ({ at: 1 + (chain.get(at[1]) ?? secondOf(S) - 20), height: at[0] + 1, orders: [], prev: at[1], receipts: [] }), liar) : 'junk', h = blocks ? blockHash(readBlock(text2, 9).block) : 'e'.repeat(64);
        if (blocks) chain.set(h, readBlock(text2, 9).block.at);
        S.send(me, from, say('page', { after: at[0], head: { at: secondOf(S), hash: 'f'.repeat(64), height: at[0] + 900 }, id: x.id, last: [at[0] + 1, h], marks: [], more: true }, text2));
      }, 4500);
      return '';
    } } });
    const hello = () => { S.send(me, y.pub, say('head', { at: secondOf(S), hash: 'f'.repeat(64), height: H })); if (S.liars.has(me)) S.clock.add(hello, 2000); }; hello();
    await S.run(20000); assert.ok(asked >= 1 && !S.one()); S.heal(); const took = await S.until(() => S.one(), 5 * MIN); t.diagnostic(JSON.stringify({ asked, blocks, took: took / 1000, who }));
    assert.ok(took >= 0 && took <= (who === 'land' ? 30000 : 10000), who + ': ' + took); assert.equal(y.keeper.stats.moved, 1); await good(S);
  }
});

test('a land that wakes the World alone beside a stranger who says it has another, higher and longer, and gives none: it lives within twelve seconds, writes a block a second and takes orders', async () => {
  const S = await new Sim({ guard: true, seed: 'woken beside a stranger' }).found(3), kept = new MemoryStorage(); await S.join(0, { storage: kept }); await S.join(1); await S.run(100000); const liar = await person(99); S.leave(0); S.leave(1); await S.run(120000);
  const head = () => ({ at: secondOf(S) - 5, hash: 'f'.repeat(64), height: 3000 }); S.liars.set(99, { pub: liar.pub, keeper: { take: (from, text) => { const [kind, line] = text.split('\n'); if (kind === 'hi') S.send(99, from, say('head', head())); if (kind === 'ask') S.send(99, from, say('none', { head: head(), id: JSON.parse(line).id })); return ''; } } });
  const x = await S.join(0, { storage: kept }), was = x.node.head.height; await S.run(12000); assert.equal(x.keeper.info.phase, 'live'); await S.run(48000); assert.ok(x.node.head.height >= was + 40, String(x.node.head.height - was)); assert.match(told(x, 'live')[0].text, /Nobody else is in the World now/);
  const at = x.node.head.height, r = await x.keeper.order({ entry: 'note', input: '5', kind: 'call', program: 'chain.register' }); assert.ok(r.ok); await S.run(4 * MIN); assert.ok(x.node.head.height >= at + 230); assert.equal(x.node.read('chain.register/note/' + x.pub), '5'); assert.equal(x.keeper.stats.moved, 0); await good(S);
});

for (const [n, L, signed, what] of [[6, [4, 5], false, 'by two lands of six: no honest land takes its clock for wrong, and a silent writer is replaced'], [6, [4, 5], true, 'by two lands of six, with their signatures: the same'], [5, [2, 3, 4], true, 'by three of five, with their signatures: the World goes on all the same']]) {
  test('seconds claimed in blocks never given, ' + what, { timeout: 60000 }, async (t) => {
    const S = await world(n, { ms: 30000, seed: 'seconds ' + n + signed }), pubs = L.map((i) => S.W.pub(i)), a = S.live.get(0).node, honest = [...S.live.values()].filter((x) => !L.includes(x.i));
    // one of them writes as slowly as nobody takes over from, so that milestones are far apart
    { const { node } = S.live.get(L[0]); let last = 0; node.author = async (o) => { if (S.now - last < 2750) return { ok: false }; const r = await Node.prototype.author.call(node, o); if (r.ok) last = S.now; return r; }; }
    for (let i = 0; a.last.turns.by !== pubs[0] || a.head.height - a.last.turns.first > 3; i++) { assert.ok(i < 40000); await S.run(250); }
    const lie = async () => { for (const [k, i] of L.entries()) { const real = await a.block(a.head.height), text = signed ? await forged(real, (b) => ({ at: secondOf(S) + 1000, height: b.height + 1, prev: 'b'.repeat(64) }), S.W.people[i]) : 'x'; S.send(i, null, say('block', { at: secondOf(S) + 1000, by: pubs[k], hash: signed ? blockHash(readBlock(text, 9).block) : 'a'.repeat(64), height: a.head.height + 1, prev: 'b'.repeat(64) }, text)); } if (lying) S.clock.add(lie, 1000); };
    let lying = true; await lie(); await S.run(75000); for (const i of L) { S.leave(i); S.liars.set(i, { keeper: { take: () => '' }, pub: S.W.pub(i) }); }
    const from = a.head.height; await S.run(5 * MIN); const grew = a.head.height - from; t.diagnostic(JSON.stringify({ grew, lands: n, liars: L.length, signed }));
    if (L.length * 2 < n) { assert.ok(grew >= 285, String(grew)); for (const x of honest) assert.equal(told(x, 'clock').length, 0); } else assert.ok(grew >= 4, String(grew));
    lying = false; await S.run(4 * MIN); for (const x of honest) assert.equal(x.keeper.info.clockWrong, 0); await good(S);
  });
}

test('a newcomer beside three honest lands and a key without a land that says a World of its own, and signs blocks 1,000 s ahead: it takes the last copy, is told nothing of its clock and lives; one whose clock is wrong is told so by the copy, also with nobody there', { timeout: 60000 }, async () => {
  for (const lie of [false, true]) {
    const S = await world(3, { every: 9000, guard: true, ms: 65 * MIN, seed: 'made up' }), a = S.live.get(0).node, liar = await person(99), real = await a.block(a.head.height), head = () => ({ at: secondOf(S), hash: 'f'.repeat(64), height: 9000 });
    S.liars.set(99, { pub: liar.pub, keeper: { take: (from, t) => { const [kind, line] = t.split('\n'); if (kind === 'hi') S.send(99, from, say('head', head())); if (kind === 'ask') S.send(99, from, say('none', { head: head(), id: JSON.parse(line).id })); return ''; } } });
    const tick = async () => {
      if (!S.liars.has(99)) return; S.send(99, null, say('head', head()));
      if (lie) { const at = secondOf(S) + 1000, text = await forged(real, () => ({ at, height: 9001, prev: 'b'.repeat(64) }), liar); S.send(99, null, say('block', { at, by: liar.pub, hash: blockHash(readBlock(text, 9).block), height: 9001, prev: 'b'.repeat(64) }, text)); }
      S.clock.add(tick, 2000);
    }; await tick();
    const n = await S.join(60, { fresh: true, who: await person(60) }); n.quiet = true; await S.run(20000); assert.equal(n.keeper.info.phase, 'live'); assert.ok(S.one()); await S.run(5 * MIN);
    assert.ok(S.one()); assert.equal(told(n, 'missed').length, 1); for (const x of S.live.values()) assert.deepEqual([told(x, 'clock').length, x.keeper.info.clockWrong], [0, 0]); await good(S);
  }
  const S = await world(2, { ms: 100000, seed: 'clock behind' }); S.leave(0); S.leave(1); const n = await S.join(60, { fresh: true, off: -600000, who: await person(60) }); await S.run(20000);
  assert.match(told(n, 'clock')[0].text, /This computer's clock is 1?0? ?.*behind the World's/); assert.equal(n.keeper.stats.written, 0);
});
