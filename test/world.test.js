import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World, TICK_DT } from '../sim/world.js';
import { fileStorage, memoryStorage } from '../server/storage.js';
import { CONFIG, CRATER_PLOT, plotOrigin, plotAt } from '../sim/config.js';
import { START, WILD, UNITS, STATIONS, STORAGE, PART, partCost, bagTotal, storageCap, STRENGTH } from '../sim/rules.js';

const DT = TICK_DT;   // the fixed tick (1/CONFIG.TICK_HZ s)
function run(w, seconds) { w.tick(Math.round(seconds / DT)); }

function setup({ events = true } = {}) {
  const w = new World({ seed: 7 });
  const a = w.join('Ana');
  const b = w.join('Beto');
  const log = [];
  if (events) w.on('event', (e) => log.push(e));
  return { w, a, b, log, oa: plotOrigin(a.plotId), ob: plotOrigin(b.plotId) };
}
/** Removes every node of the player's land so geometry tests are not at the mercy of the random scatter. */
function clearNodes(w, p) {
  // the pond may only be removed with a well on the land (needs rules): drop it directly
  for (const n of [...w.nodes.values()]) if (n.plotId === p.plotId) { if (n.type === 'pond') w.nodes.delete(n.id); else w.removeNode(p.id, n.id); }
}
const unitsOf = (w, p, kind = 'settler') => [...w.units.values()].filter((u) => u.plotId === p.plotId && u.kind === kind);
const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });
const nodesOn = (w, plotId) => [...w.nodes.values()].filter((n) => n.plotId === plotId);

test('claiming a land: starting nodes, stock and settlers', () => {
  const { w, a, b, oa } = setup();
  assert.notEqual(a.plotId, b.plotId);
  assert.notEqual(a.plotId, CRATER_PLOT);
  const plot = w.getPlot(a.plotId);
  assert.equal(plot.ownerId, a.id);
  assert.equal(plot.ownerName, 'Ana');
  assert.deepEqual(w.landState(a.id).stock, START.STOCK);
  assert.equal(unitsOf(w, a).length, START.SETTLERS);
  // nodes per type match START.NODES and lie inside the land, away from the stockpile
  const counts = {};
  for (const n of nodesOn(w, a.plotId)) {
    counts[n.type] = (counts[n.type] || 0) + 1;
    assert.equal(plotAt(n.x, n.z), a.plotId);
    assert.ok(Math.hypot(n.x - oa.x - plot.stockpile.x, n.z - oa.z - plot.stockpile.z) >= 3, 'node too close to the stockpile');
  }
  assert.deepEqual(counts, START.NODES);
  for (const u of unitsOf(w, a)) assert.equal(plotAt(u.x, u.z), a.plotId);
  assert.equal(w.landState(a.id).cap, STORAGE.BASE);
  assert.equal(w.landState(a.id).housing, UNITS.BASE_HOUSING);
});

test('wild strips and the crater get their nodes; the crater cannot be claimed', () => {
  const { w } = setup();
  const crater = nodesOn(w, CRATER_PLOT);
  const want = Object.values(WILD.CRATER).reduce((s, n) => s + n, 0);
  assert.equal(crater.length, want);
  assert.ok(crater.some((n) => n.type === 'gold_vein'));
  assert.ok([...w.nodes.values()].some((n) => n.plotId === null && n.type === 'coal_vein'));
  const w2 = new World({ seed: 1 });
  const claimed = new Set();
  for (let i = 0; i < CONFIG.MAX_PLAYERS; i++) claimed.add(w2.join(`P${i}`).plotId);
  assert.equal(claimed.size, CONFIG.MAX_PLAYERS);
  assert.ok(!claimed.has(CRATER_PLOT));
  assert.throws(() => w2.join('Extra'), /WORLD_FULL/);
});

test('join with a public key returns the same player; a keyless player is never claimed by name', () => {
  const w = new World({ seed: 7 });
  const k = w.join('Kai', 'key-kai');
  assert.equal(k.pub, 'key-kai');
  const again = w.join('Kai', 'key-kai');
  assert.equal(again.id, k.id);
  assert.equal(w.getPlayerByPub('key-kai').id, k.id);
  assert.equal(w.getPlayerByPub('nope'), null);
  assert.equal(w.getPlayerBySecret(k.aiSecret).id, k.id);
  assert.equal(w.getPlayerBySecret('nope'), null);
  assert.throws(() => w.join('Bad', 'has space'), /public key/);
  // a keyless player (tests, scripts) is not claimable: names are public
  const old = w.join('Ana');
  assert.equal(old.pub, null);
  const other = w.join(' ana ', 'key-ana');
  assert.notEqual(other.id, old.id);
  assert.notEqual(other.name, 'Ana');
  assert.equal(w.players.get(old.id).pub, null);
});

test('an old save\'s players keep their token as proof until claimed; only the token claims', () => {
  // a save from before public keys: players carry `token`, no `pub`
  const w0 = new World({ seed: 7 });
  const ana = w0.join('Ana'), beto = w0.join('Beto');
  w0.tick(20);
  const snap = JSON.parse(JSON.stringify(w0.snapshot()));
  const tokens = { [ana.id]: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa', [beto.id]: 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb' };
  for (const p of snap.players) { delete p.pub; delete p.legacyToken; delete p.aiSecret; p.token = tokens[p.id]; }
  const storage = memoryStorage(JSON.stringify(snap));
  const w = new World({ seed: 7, storage });
  w.load();
  assert.equal(w.players.get(ana.id).pub, null);
  // the token survives a save while unclaimed (in the save, never in the hashed state)
  const hashed = w.snapshot({ secrets: false }).players.find((p) => p.id === ana.id);
  assert.ok(!('legacyToken' in hashed) && !('token' in hashed));
  w.save();
  const w2 = new World({ seed: 7, storage });
  w2.load();
  assert.equal(w2.stateHash(), w.stateHash());
  assert.equal(w2.findClaimable(tokens[ana.id])?.id, ana.id);
  assert.equal(w2.findClaimable('Ana'), null, 'a name is not a token');
  // the name alone (an attacker who read the land's owner name) gets a new player
  const thief = w2.join('Ana', 'key-thief');
  assert.notEqual(thief.id, ana.id);
  assert.equal(w2.join('Ana', 'key-thief-2', { legacyToken: tokens[beto.id].replace('b', 'c') }).id === ana.id, false);
  // a keyless join cannot use a token either
  assert.notEqual(w2.join('Ana', null, { legacyToken: tokens[ana.id] }).id, ana.id);
  // the owner: key + token, under any name
  const oldSecret = w2.players.get(ana.id).aiSecret;
  const claimed = w2.join('Ana again', 'key-ana', { legacyToken: tokens[ana.id] });
  assert.equal(claimed.id, ana.id);
  assert.equal(claimed.pub, 'key-ana');
  assert.equal(claimed.legacyToken, null);
  assert.notEqual(claimed.aiSecret, oldSecret, 'a claimed player gets a fresh AI secret');
  assert.equal(w2.getPlayerBySecret(oldSecret), null);
  // used up: the token claims nothing any more, also after a save and load
  assert.equal(w2.findClaimable(tokens[ana.id]), null);
  assert.notEqual(w2.join('Ana', 'key-other', { legacyToken: tokens[ana.id] }).id, ana.id);
  w2.save();
  const saved = JSON.parse(storage.read()).players;
  assert.equal(saved.find((p) => p.id === ana.id).legacyToken, null);
  assert.equal(saved.find((p) => p.id === beto.id).legacyToken, tokens[beto.id], 'an unclaimed token is kept');
  const w3 = new World({ seed: 7, storage });
  w3.load();
  assert.equal(w3.getPlayerByPub('key-ana').id, ana.id);
  assert.equal(w3.findClaimable(tokens[beto.id])?.id, beto.id);
});

test('gather order raises the stock', () => {
  const { w, a } = setup();
  const tree = nodesOn(w, a.plotId).find((n) => n.type === 'tree');
  const before = w.landState(a.id).stock.wood;
  const ids = unitsOf(w, a).map((u) => u.id);
  assert.equal(w.orderUnits(a.id, ids, { type: 'gather', nodeId: tree.id }).ordered, ids.length);
  run(w, 30);
  const after = w.landState(a.id).stock.wood;
  assert.ok(after > before, `wood ${before} -> ${after}`);
  assert.ok(tree.amount < tree.max || after - before >= 1);
});

test('tool tier gates ore nodes', () => {
  const { w, a } = setup();
  const coal = [...w.nodes.values()].find((n) => n.type === 'coal_vein');
  const id = unitsOf(w, a)[0].id;
  assert.throws(() => w.orderUnits(a.id, [id], { type: 'gather', nodeId: coal.id }), /tool tier 1/);
  w.craft(a.id, 'stone_tools');
  assert.equal(w.landState(a.id).toolTier, 1);
  assert.equal(w.orderUnits(a.id, [id], { type: 'gather', nodeId: coal.id }).ordered, 1);
  const gold = [...w.nodes.values()].find((n) => n.type === 'gold_vein');
  assert.throws(() => w.orderUnits(a.id, [id], { type: 'gather', nodeId: gold.id }), /tool tier 2/);
});

test('crafting needs the station and the inputs', () => {
  const { w, a } = setup();
  clearNodes(w, a);   // the start nodes (now with a pond and one more bush) may sit where the workbench goes
  assert.throws(() => w.craft(a.id, 'plank'), /needs a workbench/);
  assert.throws(() => w.craft(a.id, 'nonsense'), /Unknown recipe/);
  const r = w.craft(a.id, 'stone_tools');
  assert.deepEqual(r.made, { stone_tools: 1 });
  assert.equal(w.landState(a.id).stock.stone_tools, 1);
  // not enough for a second pair of tools
  assert.throws(() => w.craft(a.id, 'stone_tools', 5), /missing/);
  w.players.get(a.id).stock = { wood: 10, stone: 4 };
  w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  assert.throws(() => w.craft(a.id, 'plank'), /missing 2 wood/);   // all wood was spent
  w.players.get(a.id).stock.wood = 10;
  assert.deepEqual(w.craft(a.id, 'plank', 2).made, { plank: 6 });
  assert.equal(w.landState(a.id).stock.wood, 6);
});

test('storage cap blocks crafting; crates raise it', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  const p = w.players.get(a.id);
  p.stock = { wood: STORAGE.BASE };
  assert.throws(() => w.craft(a.id, 'plank'), /storage/);
  p.stock = { plank: 8, wood: STORAGE.BASE - 8 };
  w.buildStation(a.id, { type: 'crate', x: 20, z: 20 });
  assert.equal(w.landState(a.id).cap, STORAGE.BASE + STORAGE.PER_CRATE);
  assert.deepEqual(w.craft(a.id, 'plank').made, { plank: 3 });
});

test('parts: cost, missing materials and atomic failure', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  const part = box(3, 0, 3, 1, 2, 1);
  const cost = partCost(part);
  const r = w.placeParts(a.id, [part]);
  assert.equal(r.placed, 1);
  assert.deepEqual(r.cost, { wood: cost });
  assert.equal(p.stock.wood, START.STOCK.wood - cost);
  assert.equal(w.getPlot(a.plotId).parts.length, 1);
  const stored = w.getPlot(a.plotId).parts[0];
  assert.equal(stored.maxHp, cost * STRENGTH.wood);
  // too expensive: the error says exactly what is missing and nothing changes
  const stockBefore = { ...p.stock };
  assert.throws(() => w.placeParts(a.id, [box(10, 0, 3, 4, 4, 4)]), /Not enough materials: missing \d+ wood/);
  assert.deepEqual(p.stock, stockBefore);
  // atomic: a valid part followed by an invalid one places nothing
  assert.throws(() => w.placeParts(a.id, [box(6, 0, 6, 1, 1, 1), box(8, 5, 8, 1, 1, 1)]), /not supported/);
  assert.equal(w.getPlot(a.plotId).parts.length, 1);
  assert.deepEqual(p.stock, stockBefore);
  // unknown fields and bad values are rejected
  assert.throws(() => w.placeParts(a.id, [{ ...box(6, 0, 6, 1, 1, 1), foo: 1 }]), /unknown field/);
  assert.throws(() => w.placeParts(a.id, [box(6, 0, 6, 1, 1, 1, { material: 'unobtainium' })]), /material/);
  assert.throws(() => w.placeParts(a.id, [box(6, 0, 6, NaN, 1, 1)]));
});

test('parts: support rule, bounds and stacking', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  w.players.get(a.id).stock.wood = 100;
  assert.throws(() => w.placeParts(a.id, [box(3, 2, 3, 1, 1, 1)]), /not supported/);
  assert.throws(() => w.placeParts(a.id, [box(23.8, 0, 3, 1, 1, 1)]), /sticks out/);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 3, 1, 3, { rot: 45 }), box(1, 0, 1, 3, 1, 3, { rot: 45 })]), /sticks out/);
  // a part resting on top of another one placed in the same call is fine
  const r = w.placeParts(a.id, [box(3, 0, 3, 1, 1, 1), box(3, 1, 3, 1, 1, 1), box(3, 2.1, 3, 1, 1, 1)]);
  assert.equal(r.placed, 3);
  // within SUPPORT_GAP of the top counts, beyond does not
  assert.throws(() => w.placeParts(a.id, [box(3, 3.1 + PART.SUPPORT_GAP + 0.05, 3, 1, 1, 1)]), /not supported/);
  // not on the stockpile spot
  assert.throws(() => w.placeParts(a.id, [box(12, 0, 12, 1, 1, 1)]), /stockpile/);
});

test('parts: maximum top depends on the material', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 1, 7, 1)], { dryRun: true }), /too tall for wood/);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 1, 4.5, 1, { material: 'clay' })], { dryRun: true }), /too tall for clay/);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 1, 5, 1, { material: 'fiber' })], { dryRun: true }), /too tall for fiber/);
  const iron = w.placeParts(a.id, [box(3, 0, 3, 1, 12, 1, { material: 'iron' })], { dryRun: true });
  assert.equal(iron.count, 1);
  // iron reaches higher than stone: a second, stacked iron part up to y=16
  assert.equal(w.placeParts(a.id, [box(3, 0, 3, 1, 12, 1, { material: 'iron' }), box(3, 12, 3, 1, 4, 1, { material: 'iron' })], { dryRun: true }).count, 2);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 1, 12, 1, { material: 'iron' }), box(3, 12, 3, 1, 5, 1, { material: 'iron' })], { dryRun: true }), /too tall for iron/);
  assert.throws(() => w.placeParts(a.id, [box(3, 0, 3, 1, 11, 1, { material: 'stone' })], { dryRun: true }), /too tall for stone/);
  assert.deepEqual(iron.missing, iron.cost);   // dry run reports the whole cost as missing
  const stone = w.placeParts(a.id, [box(3, 0, 3, 1, 10, 1, { material: 'stone' })], { dryRun: true });
  assert.ok(stone.cost.stone > 0);
});

test('parts: dry run changes nothing', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  const stock = { ...p.stock };
  const r = w.placeParts(a.id, [box(3, 0, 3, 2, 1, 2), box(6, 0, 6, 5, 3, 5)], { dryRun: true });
  assert.equal(r.placed, 0);
  assert.equal(r.dryRun, true);
  assert.deepEqual(r.ids, []);
  assert.equal(r.cost.wood, partCost(box(3, 0, 3, 2, 1, 2)) + partCost(box(6, 0, 6, 5, 3, 5)));
  assert.ok(r.missing.wood > 0);
  assert.equal(w.getPlot(a.plotId).parts.length, 0);
  assert.deepEqual(p.stock, stock);
});

test('parts: removal refunds half and unsupported parts collapse', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  p.stock = { wood: 100 };
  const pillar = box(3, 0, 3, 1, 2, 1), slab = box(3, 2, 3, 3, 0.2, 3), top = box(3, 2.2, 3, 1, 1, 1);
  const { ids } = w.placeParts(a.id, [pillar, slab, top]);
  const total = partCost(pillar) + partCost(slab) + partCost(top);
  assert.equal(p.stock.wood, 100 - total);
  // removing a part that holds nothing up
  assert.deepEqual(w.removeParts(a.id, { ids: [ids[2]] }).collapsed, 0);
  const r = w.removeParts(a.id, { ids: [ids[0]] });
  assert.equal(r.removed, 1);
  assert.equal(r.collapsed, 1);    // the slab fell
  assert.deepEqual(r.collapsedIds, [ids[1]]);
  assert.equal(w.getPlot(a.plotId).parts.length, 0);
  const refund = Math.floor(partCost(pillar) * PART.REFUND) + Math.floor(partCost(slab) * PART.REFUND) + Math.floor(partCost(top) * PART.REFUND);
  assert.ok(r.refund.wood >= Math.floor(partCost(pillar) * PART.REFUND) + Math.floor(partCost(slab) * PART.REFUND));
  assert.ok(p.stock.wood >= 100 - total + r.refund.wood);
  assert.ok(refund > 0);
  assert.throws(() => w.removeParts(a.id, { ids: ['pt-nope'] }), /not on your land/);
  // box selection
  w.placeParts(a.id, [box(3, 0, 3, 1, 1, 1), box(20, 0, 20, 1, 1, 1)]);
  assert.equal(w.removeParts(a.id, { box: { x1: 0, z1: 0, x2: 6, z2: 6 } }).removed, 1);
  assert.equal(w.getPlot(a.plotId).parts.length, 1);
  // other players cannot touch your parts
  assert.throws(() => w.removeParts('p-unknown', { ids: [] }));
});

test('stations: max per land, footprint and cost', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  p.stock = { wood: 100, stone: 50, plank: 100, fiber: 50 };
  const st = w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  assert.equal(st.type, 'workbench');
  assert.equal(p.stock.wood, 100 - STATIONS.workbench.cost.wood);
  assert.throws(() => w.buildStation(a.id, { type: 'workbench', x: 8, z: 4 }), /already has 1 workbench/);
  assert.throws(() => w.buildStation(a.id, { type: 'crate', x: 4.5, z: 4 }), /overlaps station/);
  assert.throws(() => w.buildStation(a.id, { type: 'crate', x: 12, z: 12 }), /stockpile/);
  assert.throws(() => w.buildStation(a.id, { type: 'crate', x: 0.2, z: 4 }), /sticks out/);
  assert.throws(() => w.buildStation(a.id, { type: 'castle', x: 4, z: 4 }), /type must be one of/);
  for (let i = 0; i < STATIONS.crate.max; i++) w.buildStation(a.id, { type: 'crate', x: 2 + (i % 4) * 2, z: 20 + Math.floor(i / 4) * 2 });
  assert.throws(() => w.buildStation(a.id, { type: 'crate', x: 20, z: 6 }), /max 8/);
  assert.equal(storageCap(w.getPlot(a.plotId).stations), STORAGE.BASE + 8 * STORAGE.PER_CRATE);
  // a part cannot be placed on a station
  assert.throws(() => w.placeParts(a.id, [box(4, 0, 4, 1, 1, 1)]), /on top of station/);
  // removal refunds
  const before = p.stock.wood;
  w.removeStation(a.id, st.id);
  assert.equal(p.stock.wood, before + Math.floor(STATIONS.workbench.cost.wood * PART.REFUND));
  assert.throws(() => w.removeStation(a.id, st.id), /not on your land/);
});

test('housing limits settlers; animals and ballistas do not need beds', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  p.stock = { food: 100, plank: 50, fiber: 50, rope: 10, iron: 20 };
  assert.equal(unitsOf(w, a).length, UNITS.BASE_HOUSING);
  assert.throws(() => w.recruit(a.id, 'settler'), /housing/);
  w.buildStation(a.id, { type: 'bed', x: 4, z: 4 });
  assert.equal(w.landState(a.id).housing, UNITS.BASE_HOUSING + 1);
  const u = w.recruit(a.id, 'settler');
  assert.equal(u.kind, 'settler');
  assert.equal(unitsOf(w, a).length, UNITS.BASE_HOUSING + 1);
  assert.equal(p.stock.food, 100 - UNITS.settler.cost.food);
  assert.equal(w.recruit(a.id, 'animal').kind, 'animal');
  assert.equal(w.recruit(a.id, 'ballista').kind, 'ballista');
  assert.throws(() => w.recruit(a.id, 'dragon'), /kind/);
  p.stock = {};
  assert.throws(() => w.recruit(a.id, 'animal'), /missing 10 food/);
  // dismiss returns the settler's goods
  w.dismissUnit(a.id, u.id);
  assert.equal(w.units.has(u.id), false);
});

// A walled hut (6x6 at local 3..9) with a 2-wide gate in the south wall.
function buildHut(w, a) {
  clearNodes(w, a);
  w.players.get(a.id).stock.wood = 140;
  const wall = (x, z, sx, sz, extra) => box(x, 0, z, sx, 2, sz, extra);
  return w.placeParts(a.id, [
    wall(6, 3, 6.4, 0.4), wall(3, 6, 0.4, 6.4), wall(9, 6, 0.4, 6.4),
    wall(4.2, 9, 2.4, 0.4), wall(8, 9, 2, 0.4),
    wall(6.5, 9, 2, 0.4, { gate: true }),
  ]);
}

test('gates and pathing: only the owner walks through the gate', () => {
  const { w, a, b, oa } = setup();
  buildHut(w, a);
  const mine = unitsOf(w, a)[0];
  const intruder = unitsOf(w, b)[0];
  Object.assign(intruder, { x: oa.x + 6.5, z: oa.z + 14 });
  const inside = { x: oa.x + 6, z: oa.z + 6 };
  w.orderUnits(a.id, [mine.id], { type: 'move', ...inside });
  w.orderUnits(b.id, [intruder.id], { type: 'move', ...inside });
  run(w, 20);
  assert.ok(Math.hypot(mine.x - inside.x, mine.z - inside.z) < 1, `owner ended at ${mine.x - oa.x}, ${mine.z - oa.z}`);
  assert.ok(intruder.z - oa.z > 9.3, 'the foreign unit must stay outside the wall');
  assert.equal(intruder.state, 'blocked');
});

test('combat: an archer kills an intruder, loot drops and a settler picks it up', () => {
  const { w, a, b, oa, log } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  p.stock.bow = 1;
  const [archer, runner] = unitsOf(w, a);
  w.equipUnit(a.id, archer.id, 'bow');
  assert.equal(archer.weapon, 'bow');
  assert.equal(p.stock.bow, undefined);
  const victim = unitsOf(w, b)[0];
  Object.assign(victim, { x: archer.x + 4, z: archer.z, carry: { wood: 5 } });
  const vx = victim.x, vz = victim.z;
  // the other settlers stand away from the fight so nobody picks the loot up by chance
  for (const u of unitsOf(w, a)) if (u !== archer) Object.assign(u, { x: archer.x - 5, z: archer.z });
  run(w, 12);
  assert.equal(w.units.has(victim.id), false, 'the intruder should be dead');
  const kill = log.find((e) => e.kind === 'kill');
  assert.ok(kill);
  assert.equal(kill.plotId, b.plotId);
  assert.equal(kill.byPlotId, a.plotId);
  assert.equal(w.players.get(a.id).stats.kills, 1);
  assert.equal(w.players.get(b.id).stats.losses, 1);
  const loot = w.dynamicState().loot;
  assert.equal(loot.length, 1);
  assert.equal(loot[0].items.wood, 5);
  // a settler walks over the loot and takes it
  Object.assign(runner, { x: vx - 3, z: vz });
  w.orderUnits(a.id, [runner.id], { type: 'move', x: loot[0].x, z: loot[0].z });
  run(w, 5);
  assert.equal(runner.carry.wood, 5);
  assert.equal(w.dynamicState().loot.length, 0);
  assert.ok(oa);
});

test('raid steals from an unwalled stockpile, highest tier first', () => {
  const { w, a, b, log } = setup();
  const pa = w.players.get(a.id), pb = w.players.get(b.id);
  pa.stock = { wood: 30, iron: 4, gold: 3 };
  const thief = unitsOf(w, b)[0];
  w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: a.plotId });
  assert.throws(() => w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: b.plotId }), /own land/);
  run(w, 45);
  const ev = log.find((e) => e.kind === 'raid');
  assert.ok(ev, 'a raid event');
  assert.equal(ev.fromPlotId, b.plotId);
  assert.equal(ev.toPlotId, a.plotId);
  assert.equal(ev.items.gold, 3);
  assert.equal(ev.items.iron, 4);
  assert.equal(bagTotal(ev.items), UNITS.settler.carry);
  assert.equal(bagTotal(pa.stock), 37 - UNITS.settler.carry);
  assert.equal(pa.stats.raided, UNITS.settler.carry);
  assert.equal(pb.stats.stolen, UNITS.settler.carry);
  run(w, 60);
  assert.equal(thief.state, 'idle');
  assert.ok((pb.stock.gold || 0) >= 3, 'the loot reached the thief land');
});

test('part destruction: shooting a pillar collapses what rests on it', () => {
  const { w, a, b, oa, log } = setup();
  clearNodes(w, a);
  const pa = w.players.get(a.id);
  pa.stock.wood = 100;
  const { ids } = w.placeParts(a.id, [box(3, 0, 3, 1, 2, 1), box(3, 2, 3, 3, 0.2, 3)]);
  const stockBefore = { ...pa.stock };
  const pb = w.players.get(b.id);
  pb.stock.bow = 1;
  const shooter = unitsOf(w, b)[0];
  w.equipUnit(b.id, shooter.id, 'bow');
  Object.assign(shooter, { x: oa.x + 9, z: oa.z + 3 });
  w.orderUnits(b.id, [shooter.id], { type: 'attack', target: { kind: 'part', id: ids[0], plotId: a.plotId } });
  assert.throws(() => w.orderUnits(a.id, [unitsOf(w, a)[0].id], { type: 'attack', target: { kind: 'part', id: ids[0], plotId: a.plotId } }), /own land/);
  run(w, 15);
  assert.equal(w.getPlot(a.plotId).parts.length, 0, 'pillar destroyed and slab collapsed');
  assert.ok(log.some((e) => e.kind === 'destroyed' && e.what === 'part' && e.plotId === a.plotId && e.byPlotId === b.plotId));
  assert.deepEqual(pa.stock, stockBefore, 'destroyed parts are not refunded');
});

test('truce: offline lands are protected and online again ends it', () => {
  const { w, a, b, log } = setup();
  const pa = w.players.get(a.id);
  const stray = unitsOf(w, a)[0];
  Object.assign(stray, { x: plotOrigin(a.plotId).x - 6, z: plotOrigin(a.plotId).z + 12 });   // idle in the wild strip
  w.orderUnits(a.id, [stray.id], { type: 'move', x: stray.x, z: stray.z });
  w.setOnline(a.id, false);
  run(w, 30);
  assert.equal(w.getPlot(a.plotId).truce, false);
  run(w, 35);
  assert.equal(w.getPlot(a.plotId).truce, true);
  assert.ok(log.some((e) => e.kind === 'truce' && e.plotId === a.plotId && e.on));
  const mine = unitsOf(w, b)[0];
  const victim = unitsOf(w, a)[1];
  assert.throws(() => w.orderUnits(b.id, [mine.id], { type: 'raid', plotId: a.plotId }), /truce/);
  assert.throws(() => w.orderUnits(b.id, [mine.id], { type: 'attack', target: { kind: 'unit', id: victim.id } }), /truce/);
  // the unit left abroad is sent home and idles there
  run(w, 20);
  assert.equal(plotAt(stray.x, stray.z), a.plotId);
  assert.equal(stray.order.type, 'idle');
  // an MCP touch counts as online and ends the truce
  w.touch(a.id);
  assert.equal(w.getPlot(a.plotId).truce, false);
  assert.ok(pa);
});

test('blueprints: save, price rotated, place', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const p = w.players.get(a.id);
  p.stock.wood = 140;
  w.placeParts(a.id, [box(3, 0, 3, 4, 1, 0.5), box(3, 1, 3, 1, 1, 0.5)]);
  assert.throws(() => w.saveBlueprint(a.id, 'x', ['pt-nope']), /not on your land/);
  const bp = w.saveBlueprint(a.id, 'Muro');
  assert.equal(bp.partCount, 2);
  assert.equal(w.landState(a.id).blueprints.length, 1);
  assert.equal(w.landState(a.id).blueprints[0].id, bp.id);
  const cost = partCost(box(0, 0, 0, 4, 1, 0.5)) + partCost(box(0, 0, 0, 1, 1, 0.5));
  assert.equal(bp.cost.wood, cost);
  const dry = w.placeBlueprint(a.id, bp.id, { x: 10, z: 18, rot: 90, dryRun: true });
  assert.equal(dry.placed, 0);
  assert.equal(dry.cost.wood, cost);
  assert.equal(w.getPlot(a.plotId).parts.length, 2);
  const res = w.placeBlueprint(a.id, bp.id, { x: 10, z: 18, rot: 90 });
  assert.equal(res.placed, 2);
  const placed = w.getPlot(a.plotId).parts.slice(2);
  // rotated 90 degrees: the 4-long wall now extends along z and starts at the requested corner
  assert.ok(placed.every((q) => q.rot === 90));
  const zs = placed.map((q) => q.z);
  assert.ok(Math.min(...zs) >= 18 - 1e-6);
  assert.throws(() => w.placeBlueprint(a.id, bp.id, { x: 23, z: 23 }), /does not fit|sticks out/);
  assert.throws(() => w.placeBlueprint(a.id, bp.id, { x: 5, z: 5, rot: 45 }), /rot/);
  assert.throws(() => w.placeBlueprint(a.id, 'bp-nope', { x: 5, z: 5 }));
});

test('plant a tree and set land info', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  const tree = w.plantTree(a.id, { x: 4, z: 4 });
  assert.equal(tree.planted, true);
  assert.equal(tree.amount, 0);
  assert.equal(w.landState(a.id).stock.wood, START.STOCK.wood - 2);
  run(w, 160);
  assert.equal(tree.amount, tree.max);
  w.setLandInfo(a.id, { name: 'New Land', color: '#112233', description: 'hi' });
  const plot = w.getPlot(a.plotId);
  assert.equal(plot.name, 'New Land');
  assert.equal(plot.color, '#112233');
  assert.throws(() => w.setLandInfo(a.id, { color: 'red' }), /color/);
  w.removeNode(a.id, tree.id);
  assert.equal(w.nodes.has(tree.id), false);
});

test('persistence: save and load restore the world', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-world-'));
  const file = path.join(dir, 'world.json');
  try {
    const w = new World({ storage: fileStorage(file), seed: 3 });
    const a = w.join('Ana');
    clearNodes(w, a);
    w.players.get(a.id).stock.wood = 60;
    w.placeParts(a.id, [box(3, 0, 3, 1, 2, 1), box(3, 2, 3, 3, 0.2, 3)]);
    w.buildStation(a.id, { type: 'workbench', x: 6, z: 18 });
    w.saveBlueprint(a.id, 'Torre');
    const u = unitsOf(w, a)[0];
    w.orderUnits(a.id, [u.id], { type: 'move', x: plotOrigin(a.plotId).x + 5, z: plotOrigin(a.plotId).z + 5 });
    run(w, 3);
    w.save();
    const w2 = new World({ storage: fileStorage(file), seed: 99 });
    assert.equal(w2.load(), true);
    const a2 = w2.getPlayerBySecret(a.aiSecret);
    assert.equal(a2.id, a.id);
    assert.deepEqual(w2.landState(a.id), w.landState(a.id));
    assert.deepEqual(w2.getPlot(a.plotId).parts, w.getPlot(a.plotId).parts);
    assert.deepEqual(w2.getPlot(a.plotId).stations, w.getPlot(a.plotId).stations);
    assert.equal(w2.units.size, w.units.size);
    assert.equal(w2.units.get(u.id).x, w.units.get(u.id).x);   // positions are saved exactly
    assert.equal(w2.nodes.size, w.nodes.size);
    assert.equal(w2.time, w.time);
    assert.equal(w2.landState(a.id).blueprints.length, 1);
    assert.equal(w2.stateHash(), w.stateHash(), 'the loaded world has the same state hash');
    // ids keep growing after a load
    const fresh = w2.placeParts(a.id, [box(8, 0, 3, 1, 1, 1)]).ids[0];
    assert.ok(![...w.getPlot(a.plotId).parts.map((p) => p.id)].includes(fresh));
    w2.tick();
    // a v1 file is moved aside
    fs.writeFileSync(file, JSON.stringify({ version: 1, plots: [] }));
    const w3 = new World({ storage: fileStorage(file) });
    assert.equal(w3.load(), false);
    assert.ok(fs.existsSync(`${file}.v1.bak`));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a land without settlers receives a wanderer', () => {
  const { w, a } = setup();
  for (const u of unitsOf(w, a)) w.dismissUnit(a.id, u.id);
  assert.equal(unitsOf(w, a).length, 0);
  run(w, UNITS.WANDERER_S + 5);
  assert.equal(unitsOf(w, a).length, 1);
});
