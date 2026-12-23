// Attacks on the lands (blockchain/game/README.md, "A land as a program"): strangers who ask first and with long inputs, a participant who would
// cheat with its own land, programs between a land and its participant, inputs of every shape, and chain.world written by who did not make it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { ENDING } from '../src/box.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { Lands, WORLD, LAND, LAND_REACH } from '../game/lands.js';
import { landsBench, settled } from './lands-programs.js';
import { landsInput } from './lands-record.mjs';
import { HAND, mine6 } from './link-programs.js';

const { texts, given } = landsInput();
const cut = (plots) => ({ ...given.setup, owners: given.setup.owners.map((o, p) => (plots.includes(p) ? o : '')) });
const state = (B, plot) => settled(B.pairs(plot));

test('five strangers with long inputs, first in every block, change nothing and take no turn from a land\'s participant: 12 of 12', { timeout: 60000 }, async () => {
  const B = await landsBench(ed25519, { texts, input: cut([0, 13]), people: 7 }), box = new Lands(texts), junk = Array.from({ length: 20000 }, () => 1);
  assert.equal(box.setup(cut([0, 13]), { ticks: 10 }).ending, 0);
  await B.make(6);
  const units = B.reader.own(13, 'units').map((u) => u.id), x = [
    ['turn', junk], ['turn', { fuel: 490000, junk }], ['order', { units: junk, order: { type: 'idle' } }], ['craft', { recipe: 'stone_tools', times: 1, junk }], ['equip', { unit: units[0], weapon: null, junk }],
    ['order', { units, order: { type: 'move', x: 130000, z: 130000 } }], ['turn', {}], ['craft', { recipe: 'plank', times: 1 }], ['equip', { unit: units[0], weapon: null }], ['turn', null]];
  let turns = 0;
  for (let h = 0; h < 12; h++) {
    // land 0's participant is one of them, who owns a land too
    for (let i = 0; i < 5; i++) await B.ask(13, ...x[(h + i) % x.length], [0, 2, 3, 4, 5][i]);
    await B.ask(13, 'turn', {});
    const { block } = await B.block();
    block.orders.forEach((o, i) => { if (o.kind === 'call' && o.program === B.name(13)) { if (o.signer === B.pub(1)) turns += block.receipts[i].ending === ENDING.ok ? 1 : 0; else assert.notEqual(block.receipts[i].ending, ENDING.ok, 'a stranger is refused'); } });
    box.height++; assert.equal(box.turn(13).ending, 0);
    assert.equal(state(B, 13), settled(box.pairs(13)), 'block ' + block.height);
  }
  assert.equal(turns, 12);
  assert.deepEqual(B.checks, []);
});

test('a participant has one turn a block and one beginning, makes no goods, commands no unit but its own, writes no other land; the rule itself, a copy without a land and a program of the same text are no land', { timeout: 60000 }, async () => {
  const B = await landsBench(ed25519, { texts, input: cut([0, 13]), people: 5 }), name = B.name(0);
  // before the World is sealed no land begins, and none but its maker writes it
  await B.ask(0, 'turn', {});
  assert.deepEqual([(await B.block()).reasons, B.pairs(0)], [[0], []]);
  await B.make(4);
  const begun = state(B, 0), theirs = B.reader.own(13, 'units').map((u) => u.id), mine = B.reader.own(0, 'units').map((u) => u.id);
  for (const [entry, x] of [['setup', { num: given.setup.num, t: 0, ticks: 1000 }], ['land', { plot: 1, owner: B.pub(2) }], ['build', { plot: 0, own: true, parts: [], stations: [] }], ['seal', {}]]) for (const i of [0, 4]) await B.call(i, WORLD, entry, x);
  assert.ok((await B.block()).reasons.every((r) => r !== 0), 'the World is sealed, for its maker too');
  // two turns in one block are one; the beginning is not taken again: after ten blocks more its stock is what work made it
  for (let h = 0; h < 3; h++) { await B.ask(0, 'turn', {}); await B.ask(0, 'turn', {}); await B.ask(0, 'turn', { fuel: 100000 }); const b = await B.block(); assert.deepEqual(b.reasons.map((r) => r === 0), [true, false, false]); assert.equal(B.tick(0), given.setup.tick + 10 * (h + 1)); }
  assert.notEqual(state(B, 0), begun);
  const before = state(B, 0), other = state(B, 13);
  const refused = [
    ['order', { units: theirs, order: { type: 'home' } }], ['order', { units: [mine[0], theirs[0]], order: { type: 'home' } }],
    ['craft', { recipe: 'coin', times: 1 }], ['craft', { recipe: 'iron_tools', times: 1 }], ['equip', { unit: mine[0], weapon: 'crossbow' }], ['equip', { unit: theirs[0], weapon: null }],
  ];
  for (const [e, x] of refused) await B.ask(0, e, x);
  for (const [e, x] of [['turn', {}], ['order', { units: mine, order: { type: 'home' } }], ['craft', { recipe: 'stone_tools', times: 1 }], ['equip', { unit: mine[0], weapon: null }]]) await B.call(0, LAND, e, x); // the rule itself
  assert.ok((await B.block()).reasons.every((r) => r !== 0));
  // a participant without a land: its turn says so and writes nothing; the rest is refused
  await B.call(3, LAND + '.' + B.pub(3), 'turn', {});
  await B.call(3, LAND + '.' + B.pub(3), 'order', { units: mine, order: { type: 'home' } });
  let b = await B.block();
  assert.deepEqual([b.reasons.map((r) => r === 0), JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(LAND + '.' + B.pub(3)))], [[true, false], []]);
  // a program of its participant is not the participant; one that would write a land is refused; one of the same text is no land
  await B.order(B.p(0), mine6('hand', HAND));
  await B.order(B.p(0), mine6('pen', { source: 'fn main(x) { return 0; }\n', reach: { write: [name + '/*'] } }));
  await B.order(B.p(0), mine6('land', { source: texts.land, reach: LAND_REACH }));
  await B.call(0, B.name(0).replace(LAND + '.', '') + '.hand', 'go', [[name + ':turn', {}], [name + ':order', { units: mine, order: { type: 'home' } }], [WORLD + ':seal', {}]]);
  await B.call(0, B.pub(0) + '.land', 'turn', {});
  b = await B.block();
  assert.deepEqual([b.reasons[0], b.reasons[1], b.reasons[2] === 0 || b.reasons[2], b.reasons[4] !== 0], [0, R.writesOthers, true, true]);
  assert.deepEqual([state(B, 0), state(B, 13)], [before, other]);
  assert.deepEqual(B.checks, []);
});

test('inputs of every shape are refused, or do what they say and no more; every order has an answer', { timeout: 60000 }, () => {
  const g = new Lands(texts), p = 13, x = cut([13]);
  assert.equal(g.setup(x, { ticks: 10 }).ending, 0);
  const own = g.own(p, 'units').map((u) => u.id), node = Object.keys(g.own(p, 'nodes'))[0], name = g.name(p), who = g.owners.get(p), pond = Object.entries(g.own(p, 'nodes')).find(([, n]) => n.kind === 'pond');
  const start = settled(g.pairs(p)), bad = (entry, input, why) => { const r = g.call(name, entry, input, who); assert.notEqual(r.ending, ENDING.ok, JSON.stringify([entry, input]).slice(0, 120)); assert.notEqual(r.ending, ENDING.outOfFuel); if (why) assert.match(r.text, why); assert.equal(settled(g.pairs(p)), start); };
  const order = (o, units = own) => ({ units, order: o });
  for (const o of [null, 5, 'x', [], {}, { type: null }, { type: 5 }, { type: '__proto__' }, { type: 'constructor' }, { type: 'move' }, { type: 'move', x: '1', z: 1 }, { type: 'move', x: -1080001, z: 5 }, { type: 'guard', x: 840000, z: 5 },
    { type: 'move', x: 9e15, z: 9e15 }, { type: 'move', x: [1], z: 1 }, { type: 'gather' }, { type: 'gather', nodeId: 5 }, { type: 'gather', nodeId: '__proto__' }, { type: 'gather', nodeId: 'n999999' }, { type: 'gather', nodeId: null }]) bad('order', order(o));
  // whom it may be sent against (lands-siege.test.js has a land that stands there)
  for (const plotId of [-1, 25, 1e15, null, '8', {}, [8]]) { bad('order', order({ type: 'raid', plotId })); bad('order', order({ type: 'attack', target: { kind: 'unit', id: 'u1', plotId } })); }
  bad('order', order({ type: 'raid', plotId: 8 }), /nobody holds that plot/); bad('order', order({ type: 'attack', target: { kind: 'unit', id: 'u1', plotId: 8 } }), /nobody holds that plot/);
  bad('order', order({ type: 'raid', plotId: p }), /your own land/); bad('order', order({ type: 'attack', target: { kind: 'unit', id: own[0], plotId: p } }), /your own land/);
  const another = g.nodesGiven(given.setup).find((id) => !(id in g.own(p, 'nodes')));
  bad('order', order({ type: 'gather', nodeId: another }), /no such node there: name the plot/);
  if (pond) bad('order', order({ type: 'gather', nodeId: pond[0] }), /water/);
  for (const u of [[], null, 5, 'u1', {}, ['__proto__'], [null], [5], [['u1']], own.concat('u999999'), Array.from({ length: 101 }, () => own[0])]) bad('order', order({ type: 'home' }, u));
  for (const v of [null, 5, [], {}, { recipe: '__proto__', times: 1 }, { recipe: 'constructor', times: 1 }, { recipe: 'plank' }, { recipe: 'plank', times: 0 }, { recipe: 'plank', times: -5 }, { recipe: 'plank', times: 1e15 }, { recipe: 'plank', times: '1' }, { recipe: 5, times: 1 }, { recipe: ['plank'], times: 1 }]) bad('craft', v);
  for (const v of [null, 5, {}, { unit: '__proto__', weapon: null }, { unit: own[0], weapon: '__proto__' }, { unit: own[0], weapon: 'wood' }, { unit: own[0], weapon: 'bow' }, { unit: own[0], weapon: 5 }, { unit: own[0], weapon: ['bow'] }, { unit: [own[0]], weapon: null }]) bad('equip', v);
  g.height++;
  for (const v of [null, 5, 'x', [1], { fuel: 'much' }, { fuel: [1] }, { fuel: null }]) { const r = g.call(name, 'turn', v, who); if (r.ending !== ENDING.ok) assert.equal(settled(g.pairs(p)), start); else assert.fail('a turn is asked with a record: ' + JSON.stringify(v)); }
  // the same unit named a hundred times is one, and what an order says besides is not kept
  const r = g.call(name, 'order', { units: Array.from({ length: 100 }, () => own[0]), order: { type: 'gather', nodeId: node, junk: 'x'.repeat(1000) } }, who);
  if (r.ending === ENDING.ok) { assert.equal(r.result.ordered, 1); assert.ok(!JSON.stringify(g.own(p, 'given')).includes('junk')); }
  // a hundred orders of a block keep one a unit; a hundred turns are one
  for (let i = 0; i < 100; i++) g.call(name, 'order', order({ type: 'move', x: 130000 + i, z: 130000 }), who);
  assert.deepEqual(own.map((id) => g.own(p, 'given')[id].length), own.map(() => 1));
  assert.deepEqual(g.own(p, 'given')[own[0]][0].order.x, 130099);
  // a point anywhere in the World is one, beyond the land's frame too
  for (const [x, z] of [[-1, 5], [480000, 5], [-1080000, -720000], [839999, 1199999]]) assert.equal(g.call(name, 'order', order({ type: 'move', x, z }), who).ending, 0);
  for (const [x, z] of [[-1080001, 5], [840000, 5], [5, -720001], [5, 1200000]]) assert.match(g.call(name, 'order', order({ type: 'guard', x, z }), who).text, /a point of the World/);
});
