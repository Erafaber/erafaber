// Gathering beyond one's land on a chain of version 8 with the chain's own budgets (blockchain/CONTRACT.md row 9e): 24 lands of 24 participants, every settler at a
// node somebody else keeps, on three nodes and beside the box; a node that replays it and one from a snapshot taken between a grant and its taking.
// Then all 24 lands ask chain.wild for the last items of one vein in the same block, while strangers write to it: orders of their own as dear as an order may be, and
// programs that send it messages. Every ask is heard in the next block, and the lands and the ground of nobody are, block by block, what they are without them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { WILD } from '../game/lands.js';
import { landsBench, lateNodes, warScenario } from './lands-programs.js';
import { mine6 } from './link-programs.js';
import { TEXTS } from './lands-war.js';
import { abroadInput, aroundOf } from './lands-grounds.js';

const J = JSON.stringify;
/** Rows granted that their takers have not taken: [keeper's plot, taker's plot, row]. */
const untaken = (B) => {
  const out = [], r = B.reader;
  for (let p = 0; p < r.num.world.plots; p++) for (const q of B.plots) for (const o of (r.owners.has(p) ? r.own(p, 'owed/' + q) : r.read(`${WILD}/${p}/owed/${q}`)) || []) if (o[0] > ((r.own(q, 'got') || {})[p] || 0)) out.push([p, q, o]);
  return out;
};

test('24 lands gather at each other\'s nodes, in the crater and in the wild for 24 blocks: three nodes and the box agree, and so does a late node whose snapshot was taken between a grant and its taking', { timeout: 100000 }, async (t) => {
  const { setup, orders } = abroadInput(3, { at: aroundOf, few: 4 });
  let snapshot = null, half = 0, open = [], bench = null, grants = 0, wild = 0, seen = new Set();
  const r = await warScenario(ed25519, { texts: TEXTS, blocks: 24, late: false, given: { setup, orders: orders.map((o) => ({ ...o, tick: 0 })) }, each: (B) => {
    const now = untaken(B);
    for (const [p, q, o] of now) { const k = J([p, q, o[0], o[1]]); if (!seen.has(k)) { seen.add(k); grants++; if (!B.reader.owners.has(p)) wild++; } }
    if (snapshot === null && now.length >= 3 && now.some(([p]) => !B.reader.owners.has(p))) { snapshot = B.a.snapshotText(); half = B.a.head.height; open = now; bench = B; }
  } });
  t.diagnostic(J({ orders: orders.length, grants, wild, open: open.length, half, height: r.head.height }));
  assert.ok(snapshot !== null, 'a block ends between a grant and its taking');
  assert.ok(grants > 60 && wild > 3);
  await lateNodes(ed25519, bench, snapshot, half);
  assert.deepEqual(r.checks.filter((c) => !c.ok), []);
  // what was open then has been taken since
  for (const [p, q, o] of open) assert.ok((bench.reader.own(q, 'got') || {})[p] >= o[0], `${q} took of ${p} what it was granted at ${o[0]}`);
});

/** 16 blocks of 24 lands at one vein; strangers: owners who write to chain.wild. -> [[the asks heard in the block, what every land and chain.wild hold], ...] */
async function atOnce(strangers) {
  const { setup, orders } = abroadInput(3, { at: () => [12], kind: 'gold_vein', few: 2 }), B = await landsBench(ed25519, { texts: TEXTS, input: setup, people: 24 + 1 + strangers, count: 1, name: 'erafaber-lands-wild' });
  await B.make(24);
  for (const p of B.plots) { const o = orders.find((x) => x.plot === p); await B.ask(p, 'order', { units: o.units, order: o.order }); }
  const SPAM = { source: 'entry fn go(x) { for i in range(0, 4) { send(x.to, x.v, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} };
  for (let i = 25; i < 25 + strangers; i++) await B.order(B.p(i), mine6('spam', SPAM));
  await B.block();
  const long = Array.from({ length: 8000 }, () => 1), out = [], said = [];
  let refused = 0, theirs = 0;
  for (let b = 0; b < 16; b++) {
    for (let i = 25; i < 25 + strangers; i++) {
      await B.call(i, B.pub(i) + '.spam', 'go', { to: WILD, v: [[7, 'n1', 'u1', 9, 1, B.a.head.height, 12]] });
      for (const [entry, x] of [['seal', long], ['ground', { nodes: long, plot: 12, t: 0, ticks: 10 }], ['asks', [[7, 'n1', 'u1', 9, 1, 1, 12]]]]) await B.call(i, WILD, entry, x);
    }
    await B.turns();
    const { block } = await B.block(), m = block.messages || { refused: [], runs: [] }, runs = m.runs.filter((x) => x.to === WILD);
    assert.ok(runs.every((x) => x.ending === 0));
    refused += m.refused.filter((x) => x.to === WILD).length; theirs += block.orders.filter((o) => o.program === WILD).length;
    said.push(B.plots.filter((p) => B.reader.own(p, 'units').some((u) => u.ask)).length);
    out.push([runs.length, B.plots.map((p) => B.pairs(p)), JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(WILD + '/'))]);
  }
  assert.deepEqual(B.checks, []);
  return { out, said, refused, theirs, gold: B.plots.reduce((n, p) => n + B.reader.own(p, 'units').reduce((k, u) => k + (u.carry.gold || 0), 0) + (B.reader.stock(p).s.gold || 0), 0) - 0 };
}
test('24 lands ask for the last items of one vein in one block: all are heard in the next, one gets them, and strangers who write to chain.wild delay none', { timeout: 60000 }, async (t) => {
  const quiet = await atOnce(0), loud = await atOnce(10);
  const heard = quiet.out.map(([n]) => n);
  t.diagnostic(J({ heard, said: quiet.said, theirs: loud.theirs, refused: loud.refused, gold: quiet.gold }));
  const first = heard.findIndex((n) => n > 0);
  assert.equal(heard[first], 24, 'every ask of the 24 in one block');
  assert.equal(quiet.said[first - 1], 24, 'the block after they were said');
 
  assert.equal(quiet.gold, 2 * heard.filter((n) => n === 24).length);
  assert.ok(loud.theirs >= 16 * 10 && loud.refused >= 300, J([loud.theirs, loud.refused]));
  assert.deepEqual(loud.out, quiet.out);
});
