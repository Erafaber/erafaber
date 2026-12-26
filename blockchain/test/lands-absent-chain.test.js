// A land given up on a chain of version 8 with the chain's own budgets (blockchain/CONTRACT.md row 12b): a full World, of which some go away; their plots are claimed by others and by themselves again, while the rest
// play beside them. Three nodes agree, the box beside them holds the same keys, one node replays all and one goes on from a snapshot taken in the middle of a closing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CLAIMS, LAND, MARKET, plansParts } from '../game/lands.js';
import { landOrder } from '../game/lands.js';
import { twoWorlds } from './lands-claims-bench.js';
import { away, leftOf } from './lands-absent.js';
import { lateNodes } from './lands-programs.js';

const J = JSON.stringify;
test('a full World in which lands are given up and claimed again: three nodes and the box agree, and so do one that replays it and one from a snapshot taken in the middle of a closing', { timeout: 100000 }, async (t) => {
  const { B, box, block, same } = await twoWorlds(27, away({ empty: 9, built: 26, every: 4 }), 'erafaber-lands-absent', { held: 24 }), who = (i) => B.pub(i), plot = (i) => B.reader.read(`${CLAIMS}/of/${who(i)}`), land = (i) => `${LAND}.${who(i)}`;
  // three go away: the first with nothing on it, the second with a part, the third with offers and blueprints; the others take a turn in five blocks
  const gone = [2, 9, 15], was = new Map(gone.map((i) => [i, plot(i)])), seen = { closing: 0, freed: new Map(), claimed: new Map(), told: 0, late: 0 }; let snapshot = null, half = 0;
  await block([[9, land(9), 'build', landOrder(B.reader.num, { type: 'place', parts: [{ shape: 'box', material: 'wood', x: 4, y: 0, z: 4, sx: 1, sy: 1, sz: 0.3, rot: 0 }] })], [15, land(15), 'trade', { type: 'offer', give: { wood: 2 }, want: { stone: 1 } }], [15, `chain.plans.${who(15)}`, 'save', { name: 'a hut', parts: plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }]) }], [3, land(3), 'trade', { type: 'offer', give: { wood: 3 }, want: {}, to: plot(15) }],
    ...[...Array(24).keys()].map((i) => [i, land(i), 'turn', {}])]);
  const built = B.reader.own(was.get(9), 'land').parts; assert.equal(built, 1);
  for (let n = 0; n < 78; n++) {
    const asks = [], closing = B.reader.closing();
    for (let i = 0; i < 24; i++) if (!gone.includes(i) && (i + n) % 5 === 0) { const p = plot(i); asks.push([i, land(i), 'turn', {}]); if (n % 3 === 0) { const q = closing.length ? closing[0].plot : p, x = Object.entries(B.reader.kept(q) || {}).find(([, m]) => m.kind === 'tree' && !m.own && m.amount > 0); if (x) asks.push([i, land(i), 'order', { units: [B.reader.own(p, 'units')[0].id], order: { type: 'gather', nodeId: x[0], plotId: q } }]); } }
    // newcomers want a plot all the time; who was away comes back in the middle of it, and then claims as well
    for (const i of [24, 25]) if (plot(i) === null) asks.push([i, CLAIMS, 'claim', { name: 'New ' + i }]); else asks.push([i, land(i), 'turn', {}]);
    for (const i of gone) if (plot(i) === null && n > 24) { asks.push([i, land(i), 'turn', {}]); asks.push([i, CLAIMS, 'claim', {}]); }
    for (const i of gone) if (plot(i) !== null && seen.freed.has(i)) asks.push([i, land(i), 'turn', {}]);
    const b = await block(asks); assert.deepEqual((b.block.rules || []).map((r) => [r.name, r.ending]), [['claims', 0]]);
    for (const c of B.reader.closing()) { seen.closing++; if (snapshot === null && c.shut !== null && B.a.read(`${MARKET}/shut/${c.plot}`)) { snapshot = B.a.snapshotText(); half = b.height; } }
    for (const i of gone) if (!seen.freed.has(i) && B.reader.read(`${CLAIMS}/last/${was.get(i)}`)) { seen.freed.set(i, b.height); assert.deepEqual(leftOf({ read: (k) => B.reader.read(k), state: { pairs: () => JSON.parse(B.a.snapshotText()).pairs } }, who(i), null), []); }
    for (const [p, w] of B.reader.owners) if ([...was.values()].includes(p) && !seen.claimed.has(p) && w !== who(gone.find((i) => was.get(i) === p))) seen.claimed.set(p, w);
    if (n % 13 === 12) same();
  }
  same(); t.diagnostic(J({ height: B.a.head.height, half, closing: seen.closing, freed: [...seen.freed], claimed: [...seen.claimed].map(([p, w]) => [p, [...Array(27).keys()].find((i) => who(i) === w)]) }));
  assert.equal(seen.freed.size, 3); assert.ok(seen.freed.get(9) > seen.freed.get(2), 'a land with something built is kept longer'); assert.ok(seen.claimed.size >= 2, 'their plots have other holders');
  assert.ok([24, 25].every((i) => plot(i) !== null && B.reader.begun(plot(i))), 'the newcomers play'); assert.equal(B.reader.offers({ of: was.get(15) }).filter((o) => o.who === who(15)).length, 0);
  assert.ok(snapshot !== null); await lateNodes(ed25519, B, snapshot, half); assert.deepEqual(B.checks.filter((c) => !c.ok), []); assert.equal(new Set(B.nodes.map((n) => n.head.hash)).size, 1); void box;
});
