// Turns inside the two parts of a block's fuel for messages (blockchain/CONTRACT.md row 9d3; src/messages.js THE TWO PARTS): nobody waits
// past the bound, whatever is drawn, linked or not; one program with many long messages holds nobody for ever; the dearest and longest
// message is applied in either part of the smallest messageFuel; and what a group does depends on nothing of what the others leave it. The parts: mail-parts.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { LINKS } from '../src/limits.js';
import { copyName } from '../src/registry.js';
import { linkBench } from './link-programs.js';
import { seedOf } from './copy-programs.js';
import { node, ruleSeed, runsOf, answersOf, took, at, ofRule, DEAR, BURN, LEAST, Traffic, trafficSeeds } from './parts-programs.js';
import { CELL, runPopulation } from './population.js';
import { dice } from './lands-war.js';

for (const seed of [1, 2, 3]) test(`turns drawn from seed ${seed}, on the smallest messageFuel a genesis may name: both parts are cut in nearly every block, and no group, linked or not, dear or cheap, waits longer than the bound: as many blocks as groups of its part have something waiting; in the rules' part, as there are rules with something, times the groups of its own`, { timeout: 60000 }, async () => {
  const PEOPLE = 9, B = await linkBench(ed25519, { name: 'parts ' + seed, people: PEOPLE, count: 1, chain: 8, seeds: trafficSeeds(), messageFuel: LEAST }), T = await new Traffic(B, PEOPLE, dice(seed)).begin();
  const BLOCKS = 45;
  for (let n = 0; n < BLOCKS; n++) await T.block();
  console.log('seed', seed, 'the longest wait in blocks, and its bound:', JSON.stringify(T.worst), 'both parts cut in', T.both, 'of', BLOCKS, 'blocks; linked groups with something waiting:', T.groups.size);
  assert.deepEqual(T.bad, []);
  assert.ok(T.both > BLOCKS / 2 && T.groups.size >= 3 && T.worst.others[0] >= 5 && T.worst.rules[0] >= 3, JSON.stringify([T.worst, T.both, [...T.groups]]));
  assert.deepEqual(B.checks, []);
});

test('a program whose messages are long and cheap, enough of them to fill every block, holds its line for one block and not for ever, in either part; on version 7 nobody else is heard while it has some', { timeout: 60000 }, async () => {
  const FEED = 28, long = { x: 'x'.repeat(60000) }; // read, one counts 30,300 and brings 200
  const played = async (chain, name) => {
    const B = await linkBench(ed25519, { people: FEED + 2, count: 1, chain, seeds: [ruleSeed('cheap', 200)], messageFuel: LEAST });
    for (const i of [0, 1]) await B.install(i, node('m', 200));
    for (let i = 2; i < FEED + 2; i++) await B.install(i, node('f', 1000), 'f');
    await B.block();
    const [first, second] = [name(B, 0), name(B, 1)].sort(), filled = [];
    let sent = 0, heard = null;
    for (let n = 0; n < 9; n++) {
      if (n < 4) for (let i = 2; i < FEED + 2; i++) await B.call(i, B.name(i, 'f'), 'go', { send: [[first, long, 3]] });
      if (n === 2) { await B.call(1, B.name(1), 'go', { send: [[second, {}, 1]] }); sent = n; }
      const b = await B.block();
      if (heard === null && runsOf(b).some((r) => r.to === second)) heard = n - sent;
      filled.push(runsOf(b).filter((r) => r.to === first).reduce((x, r) => x + r.count, 0));
    }
    assert.ok(filled.slice(1).every((x) => x > 30) && (await B.a.messages(first)).count > 0, 'its messages fill every block: ' + filled);
    assert.deepEqual(B.checks, []);
    return heard;
  };
  const mine = (B, i) => B.name(i), copy = (B, i) => copyName('cheap', B.pub(i));
  assert.equal(await played(7, mine), null);
  for (const name of [mine, copy]) { const h = await played(8, name); assert.ok(h !== null && h <= 2, 'heard after ' + h); }
});

test('the longest message at the most an inbox may ask is applied in each part of the smallest messageFuel, while the other part is full and others in its own have as dear ones', { timeout: 60000 }, async () => {
  // a program's budget twice the usual, or none could pay for sending such a message
  const N = 8, B = await linkBench(ed25519, { people: N, count: 2, chain: 8, seeds: [ruleSeed('dear', DEAR), ruleSeed('dear2', DEAR)], messageFuel: LEAST, programFuel: 1000000 });
  for (let i = 0; i < N; i++) { await B.install(i, node('m', DEAR)); for (const n of ['f', 'g', 'h']) await B.install(i, node(n, 1000), n); }
  await B.block();
  // a value of 65,536 characters, nearly each a quote, so written twice as long in its record
  const value = { burn: true, x: '"'.repeat(32758) }, last = { others: B.name(0), rules: copyName('dear2', B.pub(0)) }, heard = {}, from = (part) => B.name(part === 'rules' ? 1 : 2, 'h');
  assert.equal(JSON.stringify(value).length, 65536);
  const feed = async (k) => { for (let i = k % 2; i < N; i += 2) { await B.call(i, B.name(i, 'f'), 'go', { send: [[B.name(i), BURN, 1]] }); await B.call(i, B.name(i, 'g'), 'go', { send: [[copyName('dear', B.pub(i)), BURN, 1]] }); } };
  for (let k = 0; k < 4; k++) { await feed(k); await B.block(); }
  for (const [part, to] of Object.entries(last)) await B.call(part === 'rules' ? 1 : 2, from(part), 'go', { send: [[to, value, 1]] });
  await B.block();
  for (let n = 1; n < 30 && Object.keys(heard).length < 2; n++) {
    await feed(n);
    const kept = at(B);
    await B.block();
    for (const part of Object.keys(last)) if (heard[part] === undefined && (await B.a.sent(from(part), 1)).state === 'applied') heard[part] = [n, kept.others !== null && kept.rules.length > 0];
  }
  assert.ok(Object.keys(heard).length === 2 && heard.others[0] <= N && heard.rules[0] <= 2 * (N + 1) && heard.others[1] && heard.rules[1], JSON.stringify(heard));
  assert.deepEqual(B.checks, []);
});

test('what a group does is the same whatever the rules\' first half leaves it: a population whose copies ask for more than that half and which fits in the block gives one World and one record whole, in other orders of its groups, and each group alone', { timeout: 60000 }, async () => {
  // each message applied burns 9,000 and the copies ask for links: more than the 750,000 of the half in each block, less than the 1,500,000 of the whole
  const COUNT = 80, HALF = 750000, cell = { ...CELL, name: 'cell', copies: true, source: CELL.source.replace('entry fn take(v) {', 'entry fn take(v) { let to = fuel() - 9000; while fuel() > to { }'), inbox: { ...CELL.inbox, fuel: 12000 } };
  const B = await linkBench(ed25519, { name: 'parts apart', people: COUNT, count: 1, day: 4, seeds: [seedOf(cell)], chain: 8, messageFuel: HALF * 2 }), name = (i) => copyName('cell', B.pub(i)), over = [], block = B.block.bind(B);
  for (let i = 0; i < COUNT; i++) await B.call(i, name(i), 'main', { height: 0 });
  while (B.a.queueLength > 0) await B.block();
  B.block = async () => { const b = await block(); over.push(took(b, ofRule) + answersOf(b).reduce((n, x) => n + LINKS.each + x.fuel, 0)); assert.equal(at(B), null, 'it all fits'); return b; };
  const said = await runPopulation(B, { count: COUNT, blocks: 6, seed: 5, name });
  console.log('fuel of messages and asks in each block, of a half of', HALF, ':', over.join(' '), JSON.stringify(said));
  assert.ok(over.filter((x) => x > HALF).length >= 5, over.join(' '));
});
