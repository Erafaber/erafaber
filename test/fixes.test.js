// Regression tests for the v2 review fixes (land reclaim, escrow vs storage, tree walls,
// Portuguese errors, part HP, get_world targets, units in the way, memory, refunds, state deltas,
// support on pointed tops).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, PLANT_SPACING, LAND_COLORS } from '../server/world.js';
import { plotOrigin, plotAt, CONFIG } from '../server/config.js';
import { UNITS, STORAGE, NODES, STRENGTH, PART, partCost, partMaxHp, bagTotal } from '../server/rules.js';
import { toPortuguese } from '../server/errors-pt.js';
import { worldOverview } from '../server/mcp.js';
import { makeIpLimiter, playerMessage } from '../server/index.js';
import { StateEncoder, applyState } from '../server/state-delta.js';

const DT = 0.1;
function run(w, seconds, dt = DT) { for (let i = 0, n = Math.round(seconds / dt); i < n; i++) w.tick(dt); }
function setup() {
  const w = new World({ seed: 7 });
  const a = w.join('Ana');
  const b = w.join('Beto');
  const log = [];
  w.on('event', (e) => log.push(e));
  return { w, a, b, log, oa: plotOrigin(a.plotId), ob: plotOrigin(b.plotId) };
}
// The pond may only be removed with a well on the land (needs rules): tests that want bare ground drop it directly.
function clearNodes(w, p) {
  for (const n of [...w.nodes.values()]) if (n.plotId === p.plotId) { if (n.type === 'pond') w.nodes.delete(n.id); else w.removeNode(p.id, n.id); }
}
const unitsOf = (w, p, kind = 'settler') => [...w.units.values()].filter((u) => u.plotId === p.plotId && u.kind === kind);
const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });
const flush = () => new Promise((r) => setTimeout(r, 150));

// ---------- 1. idle lands are reclaimed ----------

test('reclaimIdlePlots frees empty lands of players offline for too long', async () => {
  const { w, a, b } = setup();
  const pa = w.players.get(a.id);
  const plotId = a.plotId;
  // b offers something to a, a has a blueprint-free offer of its own and an empty land
  w.players.get(b.id).stock.wood = 20;
  const toA = w.market.createOffer(b.id, { give: { items: { wood: 5 } }, want: {}, to: 'Ana' });
  w.market.createOffer(a.id, { give: { items: { food: 2 } }, want: { items: { stone: 1 } } });
  const plots = [], nodes = [];
  w.on('plot', (p) => plots.push(p.id));
  w.on('nodes', (list) => nodes.push(...list));
  w.setOnline(a.id, false);
  w.setOnline(b.id, false);
  run(w, 50);
  assert.deepEqual(w.reclaimIdlePlots(60000), [], 'not idle for long enough yet');
  run(w, 15);
  // b built something: its land is kept
  w.placeParts(b.id, [box(3, 0, 3, 0.5, 0.5, 0.5)]);
  const freed = w.reclaimIdlePlots(60000);
  assert.deepEqual(freed, [plotId]);
  assert.equal(w.players.has(a.id), false);
  assert.equal(w.getPlayerByToken(pa.token), null);
  assert.equal(w.getPlot(plotId).ownerId, null);
  assert.equal([...w.units.values()].filter((u) => u.plotId === plotId).length, 0);
  assert.equal([...w.nodes.values()].filter((n) => n.plotId === plotId).length, 0);
  assert.equal(w.market.listOffers().length, 0, "a's offers and the offer addressed to a are gone");
  assert.equal(w.players.get(b.id).stock.wood, 20 - partCost(box(3, 0, 3, 0.5, 0.5, 0.5)), 'the gift to the reclaimed player went back to its sender');
  assert.ok(toA);
  assert.ok(w.players.has(b.id), 'a land with parts is never reclaimed');
  await flush();
  assert.ok(plots.includes(plotId), "a 'plot' event announced the free land");
  assert.ok(nodes.some((n) => n.removed), "a 'nodes' event removed its nodes");
  // the land is claimable again
  const c = w.join('Caio');
  assert.equal(c.plotId, plotId);
});

test('reclaimIdlePlots keeps online players and counts MCP activity', () => {
  const { w, a, b } = setup();
  w.setOnline(b.id, false);
  run(w, 100);
  w.touch(b.id);              // an MCP call keeps the land
  run(w, 30);
  assert.deepEqual(w.reclaimIdlePlots(60000), []);
  assert.ok(w.players.has(a.id) && w.players.has(b.id));
});

test('a full world frees a land after reclaim', () => {
  const w = new World({ seed: 2 });
  const ps = [];
  for (let i = 0; i < CONFIG.MAX_PLAYERS; i++) ps.push(w.join(`P${i}`));
  assert.throws(() => w.join('Extra'), /WORLD_FULL/);
  w.setOnline(ps[3].id, false);
  run(w, 70);
  w.reclaimIdlePlots(60000);
  assert.equal(w.join('Extra').plotId, ps[3].plotId);
});

// ---------- 2. escrow counts against the storage cap and can be raided ----------

test('escrow cannot be used to get around the storage cap', () => {
  const { w, a } = setup();
  const pa = w.players.get(a.id);
  pa.stock = { wood: STORAGE.BASE };
  w.market.createOffer(a.id, { give: { items: { wood: STORAGE.BASE } }, want: { items: { gold: 100000 } } });
  assert.equal(w.landState(a.id).used, STORAGE.BASE);
  // a settler cannot deliver: the escrow still takes the room
  const s = unitsOf(w, a)[0];
  s.carry = { stone: 5 };
  s.order = { type: 'home' };
  const sp = w._stockpileWorld(a.plotId);
  Object.assign(s, { x: sp.x + 1, z: sp.z });
  run(w, 2);
  assert.equal(pa.stock.stone, undefined, 'nothing delivered over the cap');
  assert.equal(s.carry.stone, 5);
  // crafting that grows the stock is refused (2 wood -> 3 planks would make it 151)
  pa.stock = { wood: 10, stone: 4 };
  clearNodes(w, a);
  w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  pa.stock = { wood: 2 };
  assert.throws(() => w.craft(a.id, 'plank'), /Not enough storage[\s\S]*escrow/);
  // cancelling brings it back without going over the cap
  pa.stock = {};
  w.market.cancelOffer(a.id, w.market.listOffers()[0].id);
  assert.equal(bagTotal(pa.stock), STORAGE.BASE);
});

test('accepting an offer counts the escrow of both sides', () => {
  const { w, a, b } = setup();
  const pa = w.players.get(a.id), pb = w.players.get(b.id);
  pa.stock = { wood: 100 };
  pb.stock = { stone: 10 };
  w.market.createOffer(a.id, { give: { items: { wood: 60 } }, want: { items: { stone: 10 } } });
  // b has 140 in an offer of its own: 10 stone + 140 escrow = 150, +60 wood -10 stone = 200 > 150
  pb.stock = { stone: 10, fiber: 140 };
  w.market.createOffer(b.id, { give: { items: { fiber: 140 } }, want: { items: { iron: 1 } } });
  const offer = w.market.listOffers().find((o) => o.sellerId === a.id);
  assert.throws(() => w.market.acceptOffer(b.id, offer.id), /overflow/);
});

test('raiders take escrowed goods too and the offer is cancelled', () => {
  const { w, a, b, log } = setup();
  const pa = w.players.get(a.id);
  pa.stock = { food: 2 };
  pa.stock.gold = 6;
  w.market.createOffer(a.id, { give: { items: { gold: 6 } }, want: { items: { coin: 50 } } });
  assert.equal(pa.stock.gold, undefined);
  const thief = unitsOf(w, b)[0];
  w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: a.plotId });
  run(w, 45);
  const ev = log.find((e) => e.kind === 'raid');
  assert.ok(ev, 'a raid happened');
  assert.equal(ev.items.gold, 6, 'the escrowed gold was stolen');
  assert.equal(ev.items.food, 2);
  assert.equal(w.market.listOffers().length, 0, 'the raided offer is gone');
});

// ---------- 3. planted trees cannot wall in the stockpile ----------

test('saplings do not block and trees cannot be planted close enough to make a wall', () => {
  const { w, a, oa } = setup();
  clearNodes(w, a);
  const pa = w.players.get(a.id);
  pa.stock = { wood: 100, food: 100 };
  const sp = w.getPlot(a.plotId).stockpile;
  const r = 2.45;
  const planted = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    try { planted.push(w.plantTree(a.id, { x: sp.x + Math.cos(ang) * r, z: sp.z + Math.sin(ang) * r })); } catch (e) {
      assert.match(e.message, /Too close/);
    }
  }
  assert.ok(planted.length <= 5, `only a few trees fit on that ring (got ${planted.length})`);
  for (let i = 1; i < planted.length; i++) {
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(planted[i].x - planted[j].x, planted[i].z - planted[j].z) >= PLANT_SPACING - 1e-9);
  }
  // a sapling is walkable, a grown tree is not
  const t = planted[0];
  assert.equal(w.nav.isBlocked(t.x, t.z), false, 'a sapling does not block');
  run(w, NODES.tree.regrowS + 2);
  assert.equal(t.amount, t.max);
  assert.equal(w.nav.isBlocked(t.x, t.z), true, 'a grown tree blocks');
  // the ring leaves gaps: a raider still reaches the stockpile
  const { b } = { b: [...w.players.values()].find((p) => p.id !== a.id) };
  pa.stock = { wood: 30 };
  const thief = unitsOf(w, b)[0];
  w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: a.plotId });
  let stole = false;
  w.on('event', (e) => { if (e.kind === 'raid') stole = true; });
  run(w, 45);
  assert.ok(stole, `the raider got through (state ${thief.state})`);
  assert.ok(oa);
});

// ---------- 4. Portuguese errors for the browser ----------

test('world errors are translated to Portuguese for the browser', () => {
  const cases = [
    ['No free housing: 3 settlers for 3 places. Build a bed (cost 6 plank, 6 fiber) to house one more', /moradia/],
    ['Harvesting coal_vein needs tool tier 1; your land has 0. Craft stone_tools first', /ferramentas de pedra/],
    ['Land 11 is in truce (its owner is offline) and cannot be raided now', /trégua/],
    ['The bed overlaps node n454 (bush) at local (3, 4)', /cama.*arbusto/i],
    ['Unit "u486" is not one of your units', /não é sua/],
    ['Not enough materials to craft plank x2: missing 4 wood (needs 4 wood)', /Faltam materiais.*madeira/],
    ['Your land already has 24 nodes (max 24); remove one first', /recursos/],
  ];
  for (const [en, pt] of cases) {
    const out = toPortuguese(en);
    assert.match(out, pt, `${en} → ${out}`);
    assert.doesNotMatch(out, /\b(the|your|needs|land)\b/i, `still English: ${out}`);
  }
  assert.match(toPortuguese('something new and unexpected'), /Não foi possível/);
  // index.js keeps its own Portuguese errors as they are
  assert.equal(playerMessage(Object.assign(new Error('Posição inválida.'), { pt: true })), 'Posição inválida.');
  assert.match(playerMessage(new Error('Unit "u1" is not one of your units')), /não é sua/);
  // every real world error from a UI action gets a specific translation (not the generic one)
  const { w, a } = setup();
  const msgs = [];
  const tryIt = (fn) => { try { fn(); } catch (e) { msgs.push(e.message); } };
  tryIt(() => w.recruit(a.id, 'settler'));
  tryIt(() => w.craft(a.id, 'plank'));
  tryIt(() => w.buildStation(a.id, { type: 'furnace', x: 4, z: 4 }));
  tryIt(() => w.orderUnits(a.id, ['nope'], { type: 'idle' }));
  tryIt(() => w.orderUnits(a.id, [unitsOf(w, a)[0].id], { type: 'raid', plotId: a.plotId }));
  tryIt(() => w.market.acceptOffer(a.id, 'offer-x'));
  assert.equal(msgs.length, 6);
  for (const m of msgs) assert.doesNotMatch(toPortuguese(m), /Não foi possível fazer isso/, m);
});

// ---------- 5. part HP has an area floor ----------

test('thin walls get hit points from their area', () => {
  // pass 2: the area floor no longer makes HP independent of thickness (a 0.2 wall used to be as
  // strong as a 1.0 wall); it still lifts thin walls well above cost * STRENGTH.
  const wall = box(5, 0, 5, 5.2, 1.8, 0.2);
  assert.equal(partCost(wall), 4);
  assert.ok(partMaxHp(wall) >= 2 * partCost(wall) * STRENGTH.wood, `thin wood wall hp ${partMaxHp(wall)}`);
  assert.ok(partMaxHp(wall) >= 70, `thin wood wall hp ${partMaxHp(wall)}`);
  const stone = { ...box(5, 0, 5, 4, 1.8, 0.3), material: 'stone' };
  assert.ok(partMaxHp(stone) >= 110, `0.3 stone wall hp ${partMaxHp(stone)}`);
  // a part at least 1 thick keeps cost * STRENGTH
  const block = box(5, 0, 5, 1, 2, 1);
  assert.equal(partMaxHp(block), partCost(block) * STRENGTH.wood);
  assert.ok(PART.HP_MIN_THICKNESS > 0);
  const { w, a } = setup();
  clearNodes(w, a);
  w.players.get(a.id).stock.wood = 50;
  w.placeParts(a.id, [wall]);
  assert.equal(w.getPlot(a.plotId).parts[0].maxHp, partMaxHp(wall));
});

test('part HP grows with thickness: a 0.1 wall is clearly weaker than a 0.5 wall', () => {
  const wall = (t, material = 'wood') => ({ ...box(5, 0, 5, 12, 6, t), material });
  const hp = [0.1, 0.2, 0.3, 0.5, 1].map((t) => partMaxHp(wall(t)));
  for (let i = 1; i < hp.length; i++) assert.ok(hp[i] > hp[i - 1], `thicker is stronger: ${hp.join(' < ')}`);
  assert.ok(partMaxHp(wall(0.1)) <= 0.5 * partMaxHp(wall(0.5)), `0.1: ${partMaxHp(wall(0.1))}, 0.5: ${partMaxHp(wall(0.5))}`);
  assert.ok(partMaxHp(wall(0.1)) <= 0.35 * partMaxHp(wall(1)));
  // a cheap 4x1.8x0.1 stone slab is no longer a 200+ HP wall
  const slab = { ...box(5, 0, 5, 4, 1.8, 0.1), material: 'stone' };
  assert.equal(partCost(slab), 2);
  assert.ok(partMaxHp(slab) < 100, `slab hp ${partMaxHp(slab)}`);
  // same for stone
  assert.ok(partMaxHp(wall(0.1, 'stone')) < partMaxHp(wall(0.5, 'stone')));
});

// ---------- 6. get_world gives war targets ----------

test('get_world lists the stockpile, defences and foreign units near you', () => {
  const { w, a, b, oa, ob } = setup();
  clearNodes(w, b);
  w.players.get(b.id).stock.wood = 50;
  const sp = w.getPlot(b.plotId).stockpile;
  const { ids } = w.placeParts(b.id, [box(sp.x, 0, sp.z + 3, 4, 1.8, 0.3), box(2, 0, 2, 0.5, 0.5, 0.5)]);
  const intruder = unitsOf(w, b)[0];
  Object.assign(intruder, { x: oa.x + 5, z: oa.z + 5 });
  const view = worldOverview(w, w.players.get(a.id));
  const land = view.lands.find((l) => l.id === b.plotId);
  assert.deepEqual(land.stockpile_world, { x: ob.x + sp.x, z: ob.z + sp.z });
  assert.ok(land.defences.some((d) => d.kind === 'part' && d.id === ids[0] && d.plot_id === b.plotId && d.hp > 0));
  assert.ok(!land.defences.some((d) => d.id === ids[1]), 'parts far from the stockpile are left out');
  assert.equal(view.lands.find((l) => l.id === a.plotId).defences, undefined, 'own land is not listed as a target');
  const f = view.foreign_units_near_you.find((u) => u.id === intruder.id);
  assert.ok(f && f.on_your_land && f.plot_id === b.plotId);
});

// ---------- 7. units in the way ----------

test('dry runs ignore units; own units step aside; foreign units block', () => {
  const { w, a, b, oa } = setup();
  clearNodes(w, a);
  w.players.get(a.id).stock.wood = 100;
  const mine = unitsOf(w, a)[0];
  Object.assign(mine, { x: oa.x + 5, z: oa.z + 5 });
  const wall = box(5, 0, 5, 3, 1.8, 0.4);
  assert.equal(w.placeParts(a.id, [wall], { dryRun: true }).dryRun, true);
  const r = w.placeParts(a.id, [wall]);
  assert.equal(r.placed, 1);
  assert.equal(w.nav.isBlocked(mine.x, mine.z, a.plotId), false, 'own unit moved off the wall');
  assert.equal(plotAt(mine.x, mine.z), a.plotId);
  const foe = unitsOf(w, b)[0];
  Object.assign(foe, { x: oa.x + 9, z: oa.z + 9 });
  const wall2 = box(9, 0, 9, 3, 1.8, 0.4);
  assert.equal(w.placeParts(a.id, [wall2], { dryRun: true }).dryRun, true, 'dry run ignores the foreign unit');
  assert.throws(() => w.placeParts(a.id, [wall2]), /not yours/);
});

// ---------- 8. memory ----------

test('notice cooldowns are pruned and the IP limiter forgets idle addresses', () => {
  const { w, a } = setup();
  for (let i = 0; i < 200; i++) w._notice(a.id, `death:u${i}`, 'x');
  assert.ok(w._noticeAt.size >= 200);
  run(w, 30);
  assert.equal(w._noticeAt.size, 0);
  const alive = new Set(['p1']);
  const lim = makeIpLimiter({ maxPlayersPerIp: 3, newPlayersPerMinute: 3, hasPlayer: (id) => alive.has(id) });
  assert.equal(lim.check('1.2.3.4', 0), null);
  lim.note('1.2.3.4', 'p1', 0);
  assert.equal(lim.check('9.9.9.9', 0), null);
  assert.equal(lim.ipJoins.has('9.9.9.9'), false, 'a check alone stores nothing');
  alive.delete('p1');
  lim.sweep(61000);
  assert.equal(lim.ipJoins.size, 0);
  assert.equal(lim.ipPlayers.size, 0);
});

// ---------- 9. refunds respect the cap ----------

test('refunds stop at the storage cap', () => {
  const { w, a, oa } = setup();
  clearNodes(w, a);
  const pa = w.players.get(a.id);
  pa.stock = { wood: 100 };
  const { ids } = w.placeParts(a.id, [box(4, 0, 4, 4, 1, 2)]);   // 16 wood
  pa.stock = { stone: STORAGE.BASE - 2 };
  const r = w.removeParts(a.id, { ids });
  assert.deepEqual(r.refund, { wood: 2 });
  assert.deepEqual(r.lostNoStorage, { wood: 6 });
  assert.equal(bagTotal(pa.stock), STORAGE.BASE);
  // a dismissed unit's goods that do not fit are dropped as loot
  const u = unitsOf(w, a)[0];
  Object.assign(u, { x: oa.x + 6, z: oa.z + 6, carry: { food: 4 } });
  w.dismissUnit(a.id, u.id);
  assert.equal(bagTotal(pa.stock), STORAGE.BASE);
  assert.equal(w.dynamicState().loot[0].items.food, 4);
});

// ---------- 10. state deltas ----------

test('state deltas rebuild the same units and are much smaller', () => {
  const { w } = setup();
  for (let i = 3; i < 20; i++) w.join(`P${i}`);
  const enc = new StateEncoder({ keyframeTicks: 1000 });
  let view = new Map();
  let fullBytes = 0, deltaBytes = 0;
  view = applyState(view, enc.next(w.dynamicState()));     // first message is a keyframe
  for (const p of w.players.values()) {
    const units = [...w.units.values()].filter((u) => u.ownerId === p.id);
    w.orderUnits(p.id, [units[0].id], { type: 'move', x: units[0].x + 3, z: units[0].z });
  }
  w.dismissUnit([...w.players.values()][0].id, [...w.units.values()][1].id);
  for (let i = 0; i < 30; i++) {
    w.tick(0.1);
    const dyn = w.dynamicState();
    const msg = enc.next(dyn);
    fullBytes += JSON.stringify({ t: 'state', ...dyn }).length;
    deltaBytes += JSON.stringify(msg).length;
    view = applyState(view, msg);
    assert.deepEqual([...view.values()].sort((x, y) => x.id.localeCompare(y.id)), [...dyn.units].sort((x, y) => x.id.localeCompare(y.id)));
  }
  assert.ok(deltaBytes * 3 < fullBytes, `delta ${deltaBytes} B vs full ${fullBytes} B`);
});

// ---------- 11. support on pointed tops ----------

test('a slab off-centre on a cone tip is not supported; centred it is', () => {
  const { w, a } = setup();
  clearNodes(w, a);
  w.players.get(a.id).stock = { stone: 100, wood: 100 };
  const cone = { shape: 'cone', material: 'stone', x: 6, y: 0, z: 6, sx: 1, sy: 1, sz: 1 };
  const slab = (dx) => box(6 + dx, 1, 6, 2, 0.2, 2);
  assert.throws(() => w.placeParts(a.id, [cone, slab(0.9)], { dryRun: true }), /not supported[\s\S]*point/);
  assert.equal(w.placeParts(a.id, [cone, slab(0)], { dryRun: true }).dryRun, true);
  // a wedge holds only along its high edge (-z before rotation)
  const wedge = { shape: 'wedge', material: 'wood', x: 12, y: 0, z: 18, sx: 2, sy: 1, sz: 2 };
  assert.throws(() => w.placeParts(a.id, [wedge, box(12, 1, 18.8, 1, 0.2, 0.3)], { dryRun: true }), /not supported/);
  assert.equal(w.placeParts(a.id, [wedge, box(12, 1, 17.1, 1, 0.2, 0.3)], { dryRun: true }).dryRun, true);
  // a box keeps supporting anything over it, and removing the support still collapses
  const { ids } = w.placeParts(a.id, [box(16, 0, 6, 1, 1, 1), box(16.4, 1, 6, 1.5, 0.2, 1)]);
  const r = w.removeParts(a.id, { ids: [ids[0]] });
  assert.equal(r.collapsed, 1);
});

test('land colours are not pale (free lands are drawn pale grey)', () => {
  for (const c of LAND_COLORS) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
    assert.ok(Math.min(r, g, b) < 0.5, `${c} is too close to white`);
  }
  assert.equal(new Set(LAND_COLORS).size, LAND_COLORS.length);
  assert.ok(UNITS);
});

// ---------- pass 2 ----------

function raidAgainst(defend, { seconds = 60 } = {}) {
  const { w, a, b, log } = setup();
  const pb = w.players.get(b.id);
  pb.stock = { plank: 10, rope: 6, iron: 8, food: 20, bow: 1, crossbow: 1 };
  const def = defend(w, b);
  const thief = unitsOf(w, a)[0];
  w.orderUnits(a.id, [thief.id], { type: 'raid', plotId: b.plotId });
  const shots = new Set();
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) { w.tick(DT); for (const s of w.shots) shots.add(s.id); }
  const hits = log.filter((e) => e.kind === 'hit').length;
  return { w, a, b, log, def, thief, shots: shots.size, hits, raid: log.find((e) => e.kind === 'raid') };
}

test('ranged shots track a moving unit: a ballista hits a raider walking past', () => {
  const r = raidAgainst((w, b) => w.recruit(b.id, 'ballista', { x: 12, z: 18 }));
  assert.ok(r.shots >= 2, `the ballista fired (${r.shots})`);
  assert.equal(r.hits, r.shots, `every bolt hits the moving raider (${r.hits}/${r.shots})`);
});

test('a ballista alone kills a raider walking to the stockpile', () => {
  // placed on the raider's way in (the attacker's land lies to the +x, -z side)
  const r = raidAgainst((w, b) => w.recruit(b.id, 'ballista', { x: 15, z: 9 }));
  assert.equal(r.w.units.has(r.thief.id), false, `the raider died (hp ${r.thief.hp}, ${r.hits}/${r.shots} hits)`);
  assert.equal(r.raid, undefined, 'nothing was stolen');
  assert.equal(r.w.players.get(r.b.id).stock.food, 20);
});

test('bow and crossbow guards hit and kill a moving raider', () => {
  for (const weapon of ['bow', 'crossbow']) {
    const r = raidAgainst((w, b) => {
      const g = unitsOf(w, b)[0];
      w.equipUnit(b.id, g.id, weapon);
      const o = plotOrigin(b.plotId);
      w.orderUnits(b.id, [g.id], { type: 'guard', x: o.x + 12, z: o.z + 18 });
      run(w, 10);
      return g;
    });
    assert.ok(r.shots >= 2, `${weapon} fired`);
    assert.ok(r.hits >= r.shots - 1, `${weapon}: ${r.hits}/${r.shots} hits`);
    assert.equal(r.w.units.has(r.thief.id), false, `${weapon} guard killed the raider (hp ${r.thief.hp})`);
  }
});

test('a shot at a unit is still stopped by a solid wall', () => {
  const { w, a, b, oa } = setup();
  clearNodes(w, a);
  const pa = w.players.get(a.id);
  pa.stock = { stone: 200, iron: 8, plank: 10, rope: 6 };
  const ball = w.units.get(w.recruit(a.id, 'ballista', { x: 4, z: 12 }).id);
  w.placeParts(a.id, [{ ...box(8, 0, 12, 0.5, 2, 12), material: 'stone' }]);
  const foe = unitsOf(w, b)[0];
  Object.assign(foe, { x: oa.x + 12, z: oa.z + 12, order: { type: 'idle' } });
  w.shots.push({ id: 'sh-test', x: ball.x, z: ball.z, ownerPlotId: a.plotId, _vx: 26, _vz: 0, _speed: 26, _left: 20, _dmg: 18,
    _from: ball.id, _tKind: 'unit', _tId: foe.id, _tPlot: b.plotId });
  const before = foe.hp;
  run(w, 1.5);
  assert.equal(foe.hp >= before, true, 'the wall took the bolt');
  assert.equal(w.shots.length, 0);
});

test('raid notice names materials in lowercase mid-sentence', () => {
  const { w, a, b, log } = setup();
  w.players.get(b.id).stock = { iron: 8, iron_ore: 2 };
  w.orderUnits(a.id, [unitsOf(w, a)[0].id], { type: 'raid', plotId: b.plotId });
  run(w, 45);
  const n = log.find((e) => e.kind === 'notice' && /saqueada/.test(e.text));
  assert.ok(n, 'a raid notice');
  assert.equal(n.text, 'Sua terra foi saqueada: 8 ferro, 2 minério de ferro.');
});
