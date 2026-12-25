// Building on a chain of version 8 with the chain's own budgets (blockchain/CONTRACT.md row 11a): the lands beside the box, `chain.build` asked on a node before anything is signed, a tower
// shot down at its foot, a node that replays it and one from a snapshot taken while parts still fall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { situation, setupOf } from '../game/situations.mjs';
import { BUILD, Lands, landOrder } from '../game/lands.js';
import { landsBench, lateNodes, settled } from './lands-programs.js';
import { TEXTS, dice } from './lands-war.js';
import { heldBy } from './lands-grounds.js';
import { DESIGNS, falling } from './lands-build.js';

const J = JSON.stringify;

test('eight lands build, take down, plant, recruit and dismiss for 16 blocks: what a node answers before is what the order does, three nodes and the box agree, and so does a late node whose snapshot was taken in the middle of a fall', { timeout: 100000 }, async (t) => {
  const s = situation('busy'); for (const q of s.world.players.values()) q.stock = { ...q.stock, wood: 90, plank: 90, stone: 90, brick: 60, fiber: 40, iron: 150, food: 30 };
  const some = [6, 7, 8, 11, 12, 13, 16, 17].filter((p) => s.owners[p] !== ''), input = heldBy(setupOf(s.world, s.owners, 1, undefined, { work: true, build: true }), some);
  const B = await landsBench(ed25519, { texts: TEXTS, input, name: 'erafaber-lands-build' }), box = new Lands(TEXTS), a = B.a, roll = dice(8), seen = { taken: 0, refused: 0, fell: 0, most: 0 };
  assert.equal(box.setup(input, { ticks: 10, owner: (p) => B.pub(B.of(p)) }).ending, 0);
  assert.deepEqual((await B.make(24)).flatMap((b) => b.reasons).filter((r) => r !== 0), []); box.begunAt(a.head.height);
  // a tower of 120 thin floors on one foot, in three orders, and what it takes
  const tower = (at, from = 0) => ({ type: 'place', parts: Array.from({ length: 40 }, (_, i) => ({ shape: 'box', material: 'iron', ...at, y: +((from + i) * 0.1).toFixed(1), sx: 0.8, sy: 0.1, sz: 0.8 })) });
  const foot = [...Array(400).keys()].map((i) => ({ x: 2 + (i % 20), z: 2 + Math.floor(i / 20) })).find((at) => box.plan(some[0], tower(at)).ending === 0), high = tower(foot);
  const both = async (p, entry, x) => { await B.ask(p, entry, x); return box.call(box.name(p), entry, x, box.owners.get(p)); };
  let snapshot = null, half = 0, open = 0; const wants = [];
  for (let n = 1; n <= 16; n++) {
    box.block(); const said = [];
    for (const [i, p] of some.entries()) {
      const at = () => 2 + roll(20001) / 1000, name = (l) => l[roll(l.length)], parts = B.reader.own(p, 'parts').map((x, k) => [k, x[0], x[7]]).filter((x) => x[2] > 0), units = B.reader.own(p, 'units'), k = roll(8);
      let o = { type: 'place', parts: name(Object.values(DESIGNS))(at(), at()) };
      if (k === 1 && parts.length) o = { type: 'remove', parts: [name(parts).slice(0, 2)] };
      if (k === 2) o = { type: 'station', kind: name(['bed', 'crate', 'sign', 'campfire']), x: at(), z: at(), rot: 0 }; if (k === 3) o = { type: 'plant', kind: 'bush', x: at(), z: at() }; if (k === 4) o = { type: 'recruit', kind: 'animal' }; if (k === 5 && units.length > 2) o = { type: 'dismiss', id: name(units).id };
      if (i === 0 && n === 1) o = high; if (i === 0 && n > 1 && n < 9) o = n === 2 || n === 3 ? tower(foot, 40 * (n - 1)) : n === 5 ? { type: 'remove', parts: [parts.find((x) => x[1] === wants[0]).slice(0, 2)] } : null;
      if (o) {
        const x = landOrder(input.num, o), plan = await a.view(BUILD, 'plan', J({ order: x, plot: p })), r = await both(p, 'build', x); seen.most = Math.max(seen.most, r.fuel);
        said.push(r.ending); if (r.ending) seen.refused++; else { seen.taken++; seen.fell += r.result.fell || 0; if (i === 0 && n === 1) wants.push(r.result.ids[0]); }
        // the first order of a block, on what the last one left: the dry run says the same, but for what it lacks, which it lists
        const here = plan.ending ? plan.text : J(plan.value ?? JSON.parse(plan.result)); if (plan.ending) assert.equal(here, r.text); else { const v = JSON.parse(here); if (Object.keys(v.missing).length) assert.match(r.text, /not enough/); else { assert.equal(r.ending, 0, r.text); assert.deepEqual(v.cost, r.result.cost); } }
      }
      // its foot taken away, the tower's owner stands still for two blocks: what fell is not all cleared yet
      // in the second a stranger asks for it: anybody may, and the chain takes the order
      if (i === 0 && n === 6) { const F = J(box.own(p, 'fall')); assert.ok(falling(box, p)); await B.call(9, B.name(p), 'collapse', {}); said.push(box.collapse(p, 'e'.repeat(64)).ending); assert.equal(said.at(-1), 0); assert.notEqual(J(box.own(p, 'fall')), F); }
      if (i > 0 || (n !== 5 && n !== 6)) said.push((await both(p, 'turn', {})).ending);
    }
    const b = await B.block(); assert.deepEqual(b.reasons.map((r) => r !== 0), said.map((e) => e !== 0), 'block ' + b.height);
    for (const p of some) assert.equal(hash(settled(B.pairs(p))), hash(settled(box.pairs(p))), `land ${p} in block ${b.height}`);
    if (falling(B.reader, some[0])) { open++; if (snapshot === null) { snapshot = a.snapshotText(); half = b.height; } }
  }
  t.diagnostic(J({ ...seen, open, half, height: a.head.height })); assert.ok(snapshot !== null, 'no block ended in the middle of a fall'); assert.ok(seen.taken > 60 && seen.fell > 30, J(seen));
  await lateNodes(ed25519, B, snapshot, half); assert.deepEqual(B.checks.filter((c) => !c.ok), []);
  // nobody else builds there
  await B.call(9, B.name(some[0]), 'build', landOrder(input.num, high)); assert.ok((await B.block()).reasons.every((r) => r !== 0));
});
