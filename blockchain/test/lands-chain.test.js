// The lands of 24 participants on a chain of version 8 with the budgets of the chain (blockchain/CONTRACT.md row 9c): the recorded scenario
// (lands-programs.js), whose head is the same in Chromium (game/measure-lands.mjs), and a vote that changes the lands' text while they work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519 } from '../src/crypto.js';
import { CHAIN, chainParams } from '../src/chain.js';
import { RULES } from '../src/limits.js';
import { Lands } from '../game/lands.js';
import { landsBench, landsSummary, newLand, settled } from './lands-programs.js';
import { landsInput, HEAD } from './lands-record.mjs';
import { yes } from './rules-scenario.js';

test('24 participants, each with a land, ask its turn a block for 30 blocks: three nodes agree, some lands stand still and go on, every land is what it is run alone, late nodes reach the same head: the recorded one', { timeout: 100000 }, async () => {
  const r = await landsSummary(ed25519, landsInput()), old = JSON.parse(fs.readFileSync(HEAD, 'utf8'));
  assert.deepEqual(r.failed, []);
  assert.deepEqual([r.height, r.hash, r.state, r.heads], [old.height, old.hash, old.state, old.heads]);
});

test('why an order is refused: the block says that it was, and the same call on the pairs of a node\'s snapshot, in the box, says why', { timeout: 60000 }, async () => {
  const { texts, given } = landsInput(), some = [0, 8], setup = { ...given.setup, owners: given.setup.owners.map((o, p) => (some.includes(p) ? o : '')) };
  const B = await landsBench(ed25519, { texts, input: setup, people: 3 });
  await B.make(2);
  const me = B.name(0), us = B.reader.own(0, 'units').map((u) => u.id), order = (o, units = us) => ['order', { units, order: o }];
  const cases = [
    [order({ type: 'raid', plotId: 0 }), 'you cannot raid or attack your own land or units'],
    [order({ type: 'raid', plotId: 7 }), 'nobody holds that plot, or its land has not begun'],
    [order({ type: 'attack', target: { kind: 'part', id: 'none', plotId: 8 } }), 'no such target on that land'],
    [order({ type: 'idle' }, ['nobody']), 'not one of your units'],
    [order({ type: 'gather', nodeId: 'none' }), 'no such node there: name the plot whose ground it is on, or in the wild the nearest, as plotId'],
    [['equip', { unit: us[0], weapon: 'crossbow' }], 'no such weapon in stock'],
    [order({ type: 'raid', plotId: 8 }), null],
  ];
  // blockchain/game/README.md, "Why an order was refused", as it is written there
  const text = async (name) => (await B.a.versions(name)).find((v) => v.state === 'in force').source, force = { build: await text('chain.build'), land: await text('chain.land'), world: await text('chain.world'), wild: await text('chain.wild') };
  assert.deepEqual(force, texts);
  const why = (entry, input, who = B.pub(0)) => {
    const box = new Lands(force);
    box.state.apply(JSON.parse(B.a.snapshotText()).pairs);
    box.height = B.a.head.height + 1;
    const r = box.call(me, entry, input, who);
    return r.ending === 0 ? null : r.text;
  };
  const said = cases.map(([[entry, input]]) => why(entry, input));
  assert.deepEqual(said, cases.map(([, text]) => text));
  assert.equal(why('turn', {}, B.pub(2)), 'a land obeys only its participant');
  for (const [[entry, input]] of cases) await B.ask(0, entry, input);
  // the chain ends each as the box did, and its receipt has no text
  const { block } = await B.block();
  assert.deepEqual(block.receipts.map((r) => [r.ending === 0, 'text' in r]), said.map((t) => [t === null, false]));
  // a node's own view is no way: it answers entries that only read
  assert.equal((await B.a.view(me, 'order', cases[0][0][1], B.pub(0))).reason, 113);
  // but it answers what a land's units need and wait for (README.md, "Needs and timers"), without an order or a price, now and at a later tick; the keys say the same through lands.js
  const now = B.reader.own(0, 'turn').t, needs = async (x) => JSON.parse((await B.a.view('chain.world', 'needs', JSON.stringify(x))).result);
  assert.deepEqual([await needs({ plot: 0 }), await needs({ plot: 0, t: now + 300 })], [B.reader.needs(0), B.reader.needs(0, now + 300)]);
  assert.deepEqual([(await needs({ plot: 0 })).t, Object.keys((await needs({ plot: 0 })).units).sort()], [now, us.slice().sort()]);
});

test('a vote changes the lands\' text while they work: from its block every land runs the new one and goes on from its state', { timeout: 60000 }, async () => {
  const { texts, given } = landsInput(), some = [0, 8, 13, 24], setup = { ...given.setup, owners: given.setup.owners.map((o, p) => (some.includes(p) ? o : '')) };
  // the settlers gather twice as fast
  const line = '  u.work = fadd(u.work, H.inc[u.low]);\n', NEXT = texts.land.replace(line, () => line + line);
  assert.notEqual(NEXT, texts.land);
  const B = await landsBench(ed25519, { texts, input: setup, people: 5 }), box = new Lands(texts), P = chainParams(B.genesis);
  assert.deepEqual([P.programFuel, P.groupFuel, P.orderFuel + RULES.fuel], [500000, 1500000, CHAIN.blockFuel], 'the budgets are the chain\'s own');
  assert.equal(box.setup(setup, { ticks: 10 }).ending, 0);
  await B.make(4);
  for (const o of given.orders.filter((x) => some.includes(x.plot))) { await B.ask(o.plot, 'order', { units: o.units, order: o.order }); assert.equal(box.call(box.name(o.plot), 'order', { units: o.units, order: o.order }, box.owners.get(o.plot)).ending, 0); }
  await B.block();
  await B.order(B.p(4), newLand(NEXT));
  let changed = null, old = null;
  for (let n = 1; n <= 24; n++) {
    if (n === 6) for (let i = 0; i < 5; i++) await B.order(B.p(i), yes(1));
    // who sleeps through the change: land 24 has no turn from the vote to four blocks after it
    const awake = some.filter((p) => p !== 24 || n < 6 || n > 12);
    await B.turns(awake);
    const b = await B.block();
    assert.ok(b.reasons.every((x) => x === 0), 'block ' + b.height + ': ' + b.reasons);
    const now = (await B.a.versions(B.name(0))).findIndex((v) => v.state === 'in force') + 1;
    if (now === 2 && changed === null) { changed = b.height; old = new Lands(texts); old.setup(setup, { ticks: 10 }); old.state.apply([...box.state.pairs()]); old.height = box.height; box.replace(NEXT); }
    for (const g of old === null ? [box] : [box, old]) { g.height++; for (const p of awake) assert.equal(g.turn(p).ending, 0); }
    for (const p of some) assert.equal(settled(B.pairs(p)), settled(box.pairs(p)), `block ${b.height}: land ${p}`);
  }
  assert.ok(changed !== null && changed < B.a.head.height - 5, 'the new text came into force at block ' + changed);
  for (const p of some) assert.notEqual(settled(box.pairs(p)), settled(old.pairs(p)), 'the change shows in land ' + p);
  assert.deepEqual(B.checks, []);
});
