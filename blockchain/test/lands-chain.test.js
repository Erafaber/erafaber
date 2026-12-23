// The lands of 24 participants on a chain of version 7 with the budgets of the chain (blockchain/CONTRACT.md row 9c): the recorded scenario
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

test('a vote changes the lands\' text while they work: from its block every land runs the new one and goes on from its state', { timeout: 60000 }, async () => {
  const { texts, given } = landsInput(), some = [0, 8, 13, 24], setup = { ...given.setup, owners: given.setup.owners.map((o, p) => (some.includes(p) ? o : '')) };
  // the settlers gather twice as fast
  const line = '  u.work = fadd(u.work, H.inc[low(w, u)]);\n', NEXT = texts.land.replace(line, () => line + line);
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
