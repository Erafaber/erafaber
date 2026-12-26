// The market on a chain of version 8 with the chain's own budgets (blockchain/CONTRACT.md row 11b): 24 lands trade, work and raid beside the box, a node that replays it and one from a snapshot taken while
// requests are under way; and who is no land and writes to the keeper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { crowd, setupOf } from '../game/situations.mjs';
import { crowdInput } from './lands-war.js';
import { Lands, MARKET, MARKET_INBOX, PLANS, plansParts } from '../game/lands.js';
import { landsBench, lateNodes, settled } from './lands-programs.js';
import { TEXTS, dice } from './lands-war.js';
import { mine6 } from './link-programs.js';

const J = JSON.stringify;
/** All the keys of a program and its copies, as one text. */
const keysOf = (pairs, name) => pairs.filter(([k]) => k.startsWith(name + '/') || k.startsWith(name + '.')).map(([k, v]) => k + ' ' + v).sort().join('\n');

test('24 lands offer, accept, cancel, save and sell blueprints for 16 blocks: three nodes and the box agree on every key, so do a node that replays it and one from a snapshot with requests under way', { timeout: 100000 }, async (t) => {
  const input = crowdInput(3), B = await landsBench(ed25519, { texts: TEXTS, input, name: 'erafaber-lands-market' }), box = new Lands(TEXTS), a = B.a, roll = dice(12), seen = { taken: 0, refused: 0, mail: 0, accepted: 0, late: 0 };
  assert.equal(box.setup(input, { ticks: 10, owner: (p) => B.pub(B.of(p)) }).ending, 0);
  assert.deepEqual((await B.make(24)).flatMap((b) => b.reasons).filter((r) => r !== 0), []); box.begunAt(a.head.height);
  const plots = [...box.owners.keys()], wood = [{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }]; let snapshot = null, half = 0;
  const goods = (p) => Object.entries(box.own(p, 'stock').goods).filter(([, n]) => n > 1);
  for (let n = 1; n <= 16; n++) {
    box.block(); const said = [], offers = box.offers(), last = new Map(offers.map((o) => [o.id, o]));
    for (const m of box.applied) if (m.to === MARKET) seen.mail = Math.max(seen.mail, box.applied.filter((x) => x.to === MARKET).reduce((s, x) => s + x.fuel, 0));
    for (const p of plots) {
      const have = goods(p), some = () => { const [k, v] = have[roll(have.length)] || ['wood', 1]; return { [k]: 1 + roll(Math.min(v, 5)) }; }, k = roll(9), mine = Object.keys(box.blueprints(p)).map(Number); let o = { type: 'offer', give: some(), want: some(), plans: mine.length && roll(2) ? [mine[0]] : [] };
      if (k > 3 && last.size) { const l = [...last.values()], x = l[roll(l.length)]; o = { type: k === 8 ? 'cancel' : 'accept', offer: x.id }; }
      const plan = await a.view(MARKET, 'plan', J({ order: o, plot: p })); await B.ask(p, 'trade', o); const r = box.trade(p, o); said.push(r.ending); seen[r.ending ? 'refused' : 'taken']++;
      // what a node says before it is signed is what the order does, on the last block's state
      assert.equal(plan.ending !== 0, r.ending !== 0, J([o, plan.text, r.text])); if (r.ending) assert.equal(plan.text, r.text);
      if (n % 4 === 1) { const x = { name: 'n' + n, parts: plansParts(wood) }, name = PLANS + '.' + B.pub(B.of(p)); await B.call(B.of(p), name, 'save', x); said.push(box.plans(p, 'save', x).ending); }
      if (box.bought(p).length) { await B.call(B.of(p), PLANS + '.' + B.pub(B.of(p)), 'take', {}); const r2 = box.plans(p, 'take'); said.push(r2.ending); if (!r2.ending) seen.took = (seen.took || 0) + r2.result.took.length; }
      if (roll(12)) { await B.ask(p, 'turn', {}); said.push(box.turn(p).ending); }
    }
    const b = await B.block(); assert.deepEqual(b.reasons.map((r) => r !== 0), said.map((e) => e !== 0), 'block ' + b.height);
    const all = JSON.parse(a.snapshotText()).pairs, here = [...box.state.pairs()];
    for (const name of [MARKET, PLANS]) assert.equal(hash(keysOf(all, name)), hash(keysOf(here, name)), `${name} in block ${b.height}`);
    if (n % 4 === 0) for (const p of plots) assert.equal(hash(settled(B.pairs(p))), hash(settled(box.pairs(p))), `land ${p} in block ${b.height}`);
    seen.accepted += plots.reduce((s, p) => s + box.dealings(p).said.filter((x) => x[0] === box.height && x[2] === 'accepted').length, 0);
    if (n === 8) { assert.ok(plots.some((p) => B.reader.dealings(p).asks.length), 'nothing under way'); snapshot = a.snapshotText(); half = b.height; }
  }
  t.diagnostic(J({ ...seen, height: a.head.height })); assert.ok(seen.accepted > 25 && seen.took > 5 && seen.refused > 20, J(seen));
  await lateNodes(ed25519, B, snapshot, half); assert.deepEqual(B.checks.filter((c) => !c.ok), []);
});

test('the dearest block of the keeper: 24 lands each send two offers of every good for every good, three blueprints in each, in one block: how many the chain lets it answer in a block, and how long the last waits', { timeout: 60000 }, async (t) => {
  const s = crowd(3, { work: true }), GOODS = ['bow', 'brick', 'clay', 'coal', 'coin', 'crossbow', 'crystal', 'fiber', 'food', 'glass', 'gold', 'iron', 'iron_ore', 'iron_tools', 'plank', 'rope', 'sand', 'stone', 'stone_tools', 'wood'], all = (n) => Object.fromEntries(GOODS.map((k) => [k, n]));
  for (const q of s.world.players.values()) q.stock = all(9);
  const B = await landsBench(ed25519, { texts: TEXTS, input: setupOf(s.world, s.owners, 1, undefined, { work: true }), name: 'erafaber-lands-market-full', count: 1 }), R = B.reader; assert.deepEqual((await B.make(24)).flatMap((b) => b.reasons).filter((r) => r !== 0), []); await B.turns(); await B.block();
  const part = plansParts([{ shape: 'cylinder', material: 'crystal', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1, rot: 12.345, color: '#ffffff' }]);
  for (let i = 0; i < 3; i++) { for (const p of B.plots) await B.call(B.of(p), PLANS + '.' + B.pub(B.of(p)), 'save', { name: 'x'.repeat(40), parts: part }); await B.block(); }
  for (const p of B.plots) for (let i = 0; i < 2; i++) await B.ask(p, 'trade', { type: 'offer', give: all(2), want: all(99999), plans: [1, 2, 3], to: p === 6 ? 7 : 6 });
  const b = await B.block(); assert.deepEqual(b.reasons.filter((r) => r !== 0), []); const open = []; let blocks = 0;
  while (open.at(-1) !== 48) { assert.ok(blocks++ < 6, J(open)); await B.block(); open.push(R.offers().length); }
  t.diagnostic(J({ open })); assert.ok(open[0] >= 20 && blocks <= 3, J(open));
});

test('a stranger\'s order, a stranger\'s program and a copy without a land write nothing at the keeper; its inbox is of lands and chain.claims alone', { timeout: 60000 }, async () => {
  const input = crowdInput(3, [6, 7]), B = await landsBench(ed25519, { texts: TEXTS, input, people: 6 }), who = B.pub(4); await B.make(5);
  await B.ask(6, 'trade', { type: 'offer', give: { wood: 1 }, want: { wood: 2 } }); await B.block(); await B.turns(); await B.block(); await B.turns(); await B.block();
  assert.equal(B.reader.offers().length, 1); const pairs = () => keysOf(JSON.parse(B.a.snapshotText()).pairs, MARKET), was = pairs(), raid = [[3, B.name(6) + '/', 'u1', 10, 1, B.a.head.height, 6]], { offer } = { offer: B.reader.offers()[0].id };
  await B.order(B.p(4), mine6('land', { source: 'entry fn go(x) { return send("chain.market", x, null); }\nentry fn direct(x) { return attempt("chain.market:wake", x); }\nfn main(x) { return 0; }\n', reach: {} })); await B.block();
  await B.call(4, MARKET, 'wake', raid); await B.call(4, who + '.land', 'go', raid); await B.call(4, who + '.land', 'direct', raid); await B.call(4, 'chain.land.' + who, 'trade', { type: 'accept', offer }); await B.call(4, B.name(6), 'trade', { type: 'cancel', offer }); await B.call(4, PLANS + '.' + who, 'save', { name: 'x', parts: [] });
  await B.call(4, PLANS + '.' + B.pub(B.of(6)), 'forget', { id: 1 }); await B.block(); await B.block(); await B.block();
  assert.equal(pairs(), was); assert.deepEqual([MARKET_INBOX.from], [['chain.claims', 'chain.land.*']]);
  // and the land itself goes on
  await B.ask(7, 'trade', { type: 'accept', offer }); await B.block(); await B.block(); assert.equal(B.reader.offers().length, 0); assert.deepEqual(B.checks, []);
});
