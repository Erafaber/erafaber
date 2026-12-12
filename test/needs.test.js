// Hunger, thirst and tiredness (SPEC "Needs"). Deterministic: world.tick only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World, TICK_DT } from '../server/world.js';
import { fileStorage, memoryStorage } from '../server/storage.js';
import { CONFIG, CRATER_PLOT, plotOrigin, plotAt } from '../server/config.js';
import { NEEDS, NEED_KINDS, NODES, START, STATIONS, STORAGE, TRUCE, UNITS, RAID } from '../server/rules.js';
import { StateEncoder, applyState } from '../server/state-delta.js';
import { needsReport } from '../server/mcp.js';

const DT = TICK_DT;   // the fixed tick (1/CONFIG.TICK_HZ s)
function run(w, seconds) { w.tick(Math.round(seconds / DT)); }
/** Runs until `cond()` holds (→ seconds taken) or fails after `max` seconds. */
function until(w, cond, max, what = 'condition') {
  for (let t = 0; t <= max; t += DT) { if (cond()) return t; w.tick(); }
  assert.fail(`timed out waiting for ${what}`);
}

function setup() {
  const w = new World({ seed: 7 });
  const a = w.join('Ana');
  const b = w.join('Beto');
  const log = [];
  w.on('event', (e) => log.push(e));
  const settlers = (p) => [...w.units.values()].filter((u) => u.plotId === p.plotId && u.kind === 'settler');
  for (const u of w.units.values()) setNeeds(u, 100);
  return { w, a, b, log, oa: plotOrigin(a.plotId), settlers };
}
function setNeeds(u, v) { for (const k of Object.keys(u.needs)) u.needs[k] = v; }
const nodesOn = (w, plotId, type) => [...w.nodes.values()].filter((n) => n.plotId === plotId && (!type || n.type === type));
/** Clears the land except its pond (planting/building tests want known ground). */
function clearExceptPond(w, p) {
  for (const n of nodesOn(w, p.plotId)) if (n.type !== 'pond') w.removeNode(p.id, n.id);
}
const near = (actual, expected, tol, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${actual} vs ${expected} (±${tol})`);

test('new units: settlers have three needs, dogs two, ballistas none; all start at NEEDS.START', () => {
  const w = new World({ seed: 3 });
  const a = w.join('Ana');
  const p = w.players.get(a.id);
  p.stock = { food: 100, plank: 20, rope: 20, iron: 20 };
  const s = [...w.units.values()].find((u) => u.plotId === a.plotId);
  assert.deepEqual(s.needs, { hunger: NEEDS.START, thirst: NEEDS.START, energy: NEEDS.START });
  const dog = w.recruit(a.id, 'animal');
  assert.deepEqual(Object.keys(dog.needs).sort(), [...NEED_KINDS.animal].sort());
  assert.equal('energy' in dog.needs, false, 'a dog has no energy need');
  const bal = w.recruit(a.id, 'ballista');
  assert.deepEqual(bal.needs, {});
  // the dog never gets tired, however long it runs
  const d = w.units.get(dog.id);
  run(w, 30);
  assert.equal('energy' in d.needs, false);
  assert.ok(d.needs.hunger < NEEDS.START);
});

test('needs decay over time, WORK_MULT faster while harvesting', () => {
  const { w, a, settlers } = setup();
  const [idle, worker] = settlers(a);
  const tree = nodesOn(w, a.plotId, 'tree')[0];
  // stand the worker right next to the tree so it harvests from the first tick
  Object.assign(worker, { x: tree.x + 1, z: tree.z });
  w.orderUnits(a.id, [worker.id], { type: 'gather', nodeId: tree.id });
  const T = 6;   // < 10 units * 1.5 s: still harvesting, never full
  run(w, T);
  assert.equal(worker.state, 'harvesting');
  for (const k of NEED_KINDS.settler) {
    near(100 - idle.needs[k], NEEDS[k].decayPerS * T, 1e-6, `idle ${k}`);
    // the first tick counts at the normal rate (the state was still idle)
    near(100 - worker.needs[k], NEEDS[k].decayPerS * (NEEDS.WORK_MULT * (T - DT) + DT), 1e-6, `worker ${k}`);
  }
  // the client view is rounded up to integers
  const view = w.dynamicState().units.find((u) => u.id === idle.id).needs;
  assert.equal(view.hunger, Math.ceil(idle.needs.hunger));
});

test('a hungry settler stops gathering, eats from the stock and resumes the same order', () => {
  const { w, a, settlers } = setup();
  const [u] = settlers(a);
  const tree = nodesOn(w, a.plotId, 'tree')[0];
  w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: tree.id });
  u.needs.hunger = NEEDS.hunger.seekAt + 0.05;
  const food0 = w.players.get(a.id).stock.food;
  until(w, () => u.state === 'eating', 40, 'eating');
  const sp = w._stockpileWorld(a.plotId);
  assert.ok(Math.hypot(u.x - sp.x, u.z - sp.z) <= RAID.REACH + 1e-6, 'eats at the stockpile');
  assert.deepEqual(u.order, { type: 'gather', nodeId: tree.id }, 'the order is kept');
  until(w, () => u.state !== 'eating', 20, 'done eating');
  assert.ok(u.needs.hunger >= 90);
  const eaten = Math.ceil((90 - NEEDS.hunger.seekAt) / NEEDS.hunger.perFood);
  assert.equal(w.players.get(a.id).stock.food, food0 - eaten);
  until(w, () => u.state === 'harvesting', 40, 'back at work');
  assert.deepEqual(u.order, { type: 'gather', nodeId: tree.id });
});

test('no food in stock: the owner is told, the unit keeps working hungry, starves and dies (cause hunger)', () => {
  const { w, a, log, settlers } = setup();
  const [u] = settlers(a);
  const p = w.players.get(a.id);
  p.stock.food = 0;
  const tree = nodesOn(w, a.plotId, 'tree')[0];
  w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: tree.id });
  u.needs.hunger = 1;
  run(w, 3);
  const noFood = log.filter((e) => e.kind === 'notice' && e.playerId === a.id && /food/i.test(e.text));
  assert.equal(noFood.length, 1, 'one (rate-limited) notice');
  assert.equal(u._care, null, 'did not walk to an empty stockpile');
  assert.equal(u.order.type, 'gather');
  // at 0 hunger it loses health even at home (no regeneration while starving)
  until(w, () => u.needs.hunger === 0, 10, 'hunger at 0');
  u.hp = 30;
  run(w, 10);
  near(u.hp, 30 - NEEDS.hunger.zeroDamagePerS * 10, 0.06, 'starvation damage');
  assert.ok(log.some((e) => e.kind === 'notice' && /dying of hunger/.test(e.text)));
  u.hp = 1;
  until(w, () => !w.units.has(u.id), 5, 'death');
  const kill = log.find((e) => e.kind === 'kill' && e.unitId === u.id);
  assert.equal(kill.cause, 'hunger');
  assert.equal(kill.byPlotId, null);
  assert.equal(p.stats.losses, 1);
  assert.ok(log.some((e) => e.kind === 'notice' && /died of hunger/.test(e.text)));
  run(w, 60);
  assert.equal(log.filter((e) => e.kind === 'notice' && e.playerId === a.id && /No food/.test(e.text)).length >= 1, true);
});

test('thirst at 0 kills faster (cause thirst)', () => {
  const { w, a, log, settlers } = setup();
  const [u] = settlers(a);
  u.needs.thirst = 0;
  u._careCd.thirst = 1e9;   // keep it from drinking
  u.hp = 3;
  run(w, 3.2);
  assert.equal(w.units.has(u.id), false);
  assert.equal(log.find((e) => e.kind === 'kill' && e.unitId === u.id).cause, 'thirst');
});

test('thirst is satisfied at the land\'s pond, then the order resumes', () => {
  const { w, a, settlers } = setup();
  const [u] = settlers(a);
  const pond = nodesOn(w, a.plotId, 'pond')[0];
  assert.ok(pond, 'every land starts with a pond');
  assert.equal(nodesOn(w, a.plotId, 'pond').length, START.NODES.pond);
  const sp = w._stockpileWorld(a.plotId);
  w.orderUnits(a.id, [u.id], { type: 'guard', x: sp.x + 2, z: sp.z });
  u.needs.thirst = NEEDS.thirst.seekAt - 1;
  until(w, () => u.state === 'drinking', 30, 'drinking');
  assert.ok(Math.hypot(u.x - pond.x, u.z - pond.z) <= NEEDS.thirst.reach + 1e-6, 'drinks at the pond');
  until(w, () => u.state !== 'drinking', NEEDS.thirst.drinkS + 1, 'done drinking');
  assert.ok(u.needs.thirst > 99);
  until(w, () => u.state === 'guarding', 30, 'back on guard');
  assert.equal(u.order.type, 'guard');
});

test('a well is a water source; a pond can be removed only when the land has a well', () => {
  const { w, a, settlers } = setup();
  clearExceptPond(w, a);
  const pond = nodesOn(w, a.plotId, 'pond')[0];
  const [u] = settlers(a);
  assert.throws(() => w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: pond.id }), /cannot be gathered/);
  assert.throws(() => w.removeNode(a.id, pond.id), /build a well/);
  w.players.get(a.id).stock = { ...STATIONS.well.cost };
  const o = plotOrigin(a.plotId);
  // the well goes on the far side of the land from the pond
  const wx = pond.x - o.x < 12 ? 20 : 4, wz = pond.z - o.z < 12 ? 20 : 4;
  const well = w.buildStation(a.id, { type: 'well', x: wx, z: wz });
  assert.deepEqual(w.removeNode(a.id, pond.id), { removed: pond.id });
  assert.equal(nodesOn(w, a.plotId, 'pond').length, 0);
  Object.assign(u, { x: o.x + 12, z: o.z + 12 });
  u.needs.thirst = 20;
  until(w, () => u.state === 'drinking', 30, 'drinking at the well');
  assert.equal(u._care.stationId, well.id);
  until(w, () => u.state !== 'drinking', NEEDS.thirst.drinkS + 1, 'done');
  assert.ok(u.needs.thirst > 99);
  assert.ok(Math.hypot(u.x - (o.x + wx), u.z - (o.z + wz)) < 3);
});

test('no water on the land: a notice, settlers walk to a wild pond (never a foreign one), dogs cannot drink', () => {
  const { w, a, b, log, settlers } = setup();
  for (const n of nodesOn(w, a.plotId, 'pond')) w.nodes.delete(n.id);
  const [u] = settlers(a);
  u.needs.thirst = 20;
  run(w, 0.2);
  assert.ok(log.some((e) => e.kind === 'notice' && e.playerId === a.id && /has no water/.test(e.text)));
  const target = w.nodes.get(u._care.nodeId);
  assert.equal(target.type, 'pond');
  assert.ok(target.plotId === null || target.plotId === CRATER_PLOT, 'a wild or crater pond');
  assert.notEqual(target.plotId, b.plotId);
  until(w, () => u.state === 'drinking', 60, 'drinking in the wild');
  until(w, () => u.state !== 'drinking', 5, 'done');
  assert.ok(u.needs.thirst > 99);
  // a dog never leaves its land, so with no water there it stays thirsty
  w.players.get(a.id).stock.food = 50;
  const dog = w.units.get(w.recruit(a.id, 'animal').id);
  dog.needs.thirst = 10;
  run(w, 1);
  assert.equal(dog._care, null);
});

test('abroad a unit turns back only at abroadAt; thirst may use a nearer wild pond', () => {
  const { w, a, oa, settlers } = setup();
  const [u, v] = settlers(a);
  // a wild pond, and a spot 3 from it in the wild
  const wild = [...w.nodes.values()].filter((n) => n.type === 'pond' && n.plotId === null)
    .sort((p, q) => Math.hypot(p.x - oa.x - 12, p.z - oa.z - 12) - Math.hypot(q.x - oa.x - 12, q.z - oa.z - 12))[0];
  const spot = w.nav.nearestFree(wild.x + 3, wild.z);
  assert.equal(plotAt(spot.x, spot.z), -1, 'the test spot is in the wild');
  Object.assign(u, { x: spot.x, z: spot.z });
  w.orderUnits(a.id, [u.id], { type: 'guard', x: spot.x, z: spot.z });
  // below seekAt but above abroadAt: keeps its post
  u.needs.hunger = NEEDS.hunger.abroadAt + 5;
  u.needs.thirst = NEEDS.thirst.abroadAt + 5;
  run(w, 2);
  assert.equal(u._care, null);
  assert.equal(u.state, 'guarding');
  // at abroadAt it turns back home to eat
  u.needs.hunger = NEEDS.hunger.abroadAt - 0.1;
  run(w, 0.2);
  assert.equal(u._care?.need, 'hunger');
  const sp = w._stockpileWorld(a.plotId);
  const d0 = Math.hypot(u.x - sp.x, u.z - sp.z);
  run(w, 3);
  assert.ok(Math.hypot(u.x - sp.x, u.z - sp.z) < d0 - 3, 'walking home');
  // thirst: the wild pond is nearer than home, so it drinks there
  Object.assign(v, { x: spot.x, z: spot.z });
  w.orderUnits(a.id, [v.id], { type: 'guard', x: spot.x, z: spot.z });
  v.needs.thirst = NEEDS.thirst.abroadAt - 0.1;
  until(w, () => v.state === 'drinking', 10, 'drinking at the wild pond');
  assert.equal(v._care.nodeId, wild.id);
});

test('a tired settler sleeps in a free bed (one per bed) and recovers faster than one on the ground', () => {
  const { w, a, oa, settlers } = setup();
  clearExceptPond(w, a);
  w.players.get(a.id).stock = { ...STATIONS.bed.cost };
  const bed = w.buildStation(a.id, { type: 'bed', x: 6, z: 6 });
  const [u, v] = settlers(a);
  for (const s of [u, v]) { s.needs.energy = NEEDS.energy.seekAt - 0.5; w.orderUnits(a.id, [s.id], { type: 'move', x: oa.x + 12, z: oa.z + 16 }); }
  Object.assign(u, { x: oa.x + 8, z: oa.z + 6 });   // u is nearer the bed and takes it
  Object.assign(v, { x: oa.x + 12, z: oa.z + 9 });
  run(w, 0.2);
  assert.equal(u._care.bedId, bed.id);
  assert.equal(v._care.bedId, undefined, 'the bed is taken: v sleeps on the ground');
  until(w, () => u.state === 'sleeping' && v.state === 'sleeping', 20, 'both asleep');
  const e0u = u.needs.energy, e0v = v.needs.energy;
  run(w, 10);
  near(u.needs.energy - e0u, NEEDS.energy.bedRecoverPerS * 10, 0.5, 'bed rate');
  near(v.needs.energy - e0v, NEEDS.energy.groundRecoverPerS * 10, 0.5, 'ground rate');
  assert.ok(Math.hypot(v.x - (oa.x + 12), v.z - (oa.z + 12)) <= RAID.REACH + 1 + 1e-6, 'on the ground by the stockpile');
  until(w, () => u.state !== 'sleeping', 60, 'u wakes up');
  assert.ok(u.needs.energy >= NEEDS.energy.wakeAt);
  assert.equal(u.order.type, 'move', 'resumes its order');
  assert.equal(v.state, 'sleeping', 'v is still asleep on the ground');
});

test('at 0 energy a settler collapses where it stands for zeroSleepS, then resumes its order', () => {
  const { w, a, oa, log, settlers } = setup();
  const [u] = settlers(a);
  w.orderUnits(a.id, [u.id], { type: 'move', x: oa.x + 20, z: oa.z + 20 });
  run(w, 1);
  u.needs.energy = 0.01;
  run(w, 0.2);
  assert.equal(u.state, 'sleeping');
  assert.equal(u._care.kind, 'collapse');
  assert.ok(log.some((e) => e.kind === 'notice' && /collapsed/.test(e.text)));
  const x = u.x, z = u.z;
  run(w, NEEDS.energy.zeroSleepS - 1);
  assert.equal(u.state, 'sleeping');
  assert.equal(u.x, x); assert.equal(u.z, z);
  run(w, 1.5);
  assert.notEqual(u.state, 'sleeping');
  assert.equal(u.order.type, 'move');
  near(u.needs.energy, NEEDS.energy.groundRecoverPerS * NEEDS.energy.zeroSleepS, 1.5, 'recovered on the ground');
  // a collapsed unit can still be hurt
  u.needs.energy = 0.01;
  run(w, 0.2);
  const hp = u.hp;
  w._damageUnit(u, 5, null, null);
  assert.equal(u.hp, hp - 5);
});

test('low needs slow movement and work (penalties multiply)', () => {
  const { w, a, oa, settlers } = setup();
  clearExceptPond(w, a);
  const [u, v, x] = settlers(a);
  assert.deepEqual(w._needMult(u), { speed: 1, work: 1 });
  u.needs.thirst = NEEDS.LOW_AT - 1; u._careCd.thirst = 1e9;
  assert.deepEqual(w._needMult(u), { speed: NEEDS.LOW_SPEED, work: NEEDS.LOW_WORK });
  x.needs.thirst = 5; x.needs.hunger = 5; x._careCd = { thirst: 1e9, hunger: 1e9 };
  near(w._needMult(x).speed, NEEDS.LOW_SPEED ** 2, 1e-9, 'two low needs');
  // movement: same straight walk, the thirsty one covers LOW_SPEED of the distance
  Object.assign(u, { x: oa.x + 2, z: oa.z + 2 }); Object.assign(v, { x: oa.x + 2, z: oa.z + 4 });
  w.orderUnits(a.id, [u.id], { type: 'move', x: oa.x + 22, z: oa.z + 2 });
  w.orderUnits(a.id, [v.id], { type: 'move', x: oa.x + 22, z: oa.z + 4 });
  run(w, 0.3);   // paths planned
  const ux = u.x, vx = v.x;
  run(w, 2);
  near((u.x - ux) / (v.x - vx), NEEDS.LOW_SPEED, 0.02, 'speed ratio');
  // work: harvesting yields LOW_WORK as fast
  w.players.get(a.id).stock = { wood: 10, food: 10 };
  const t1 = w.plantTree(a.id, { x: 6, z: 12 }), t2 = w.plantTree(a.id, { x: 18, z: 12 });
  for (const t of [t1, t2]) { t.amount = t.max; w.regrow.delete(t.id); }
  w._rebuildNodeNav();
  Object.assign(u, { x: t1.x + 1, z: t1.z }); Object.assign(v, { x: t2.x + 1, z: t2.z });
  w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: t1.id });
  w.orderUnits(a.id, [v.id], { type: 'gather', nodeId: t2.id });
  run(w, 7.6);
  assert.equal(v.carry.wood, 5);
  assert.equal(u.carry.wood, 3);   // 7.6 s * 0.6 / 1.5 s
});

test('needs are frozen while the land is in truce', () => {
  const { w, a, settlers } = setup();
  const [u] = settlers(a);
  w.setOnline(a.id, false);
  run(w, TRUCE.OFFLINE_S + 1);
  assert.equal(w.getPlot(a.plotId).truce, true);
  u.needs.hunger = 10;   // below seekAt: still nothing happens in truce
  const before = { ...u.needs };
  run(w, 30);
  assert.deepEqual(u.needs, before);
  assert.equal(u._care, null);
  w.setOnline(a.id, true);
  run(w, 1);
  assert.ok(u.needs.thirst < before.thirst, 'decays again after the truce');
});

test('plant_bush: costs PLANT_BUSH_COST, starts bare and bears fruit after regrowS', () => {
  const { w, a } = setup();
  clearExceptPond(w, a);
  const p = w.players.get(a.id);
  p.stock = {};
  assert.throws(() => w.plantBush(a.id, { x: 4, z: 4 }), /plant a bush: missing/);
  p.stock = { ...START.PLANT_BUSH_COST };
  const pond = nodesOn(w, a.plotId, 'pond')[0];
  const o = plotOrigin(a.plotId);
  assert.throws(() => w.plantBush(a.id, { x: pond.x - o.x + 0.5, z: pond.z - o.z }), /overlaps node \S+ \(pond\)/);
  const spot = pond.x - o.x < 12 ? { x: 20, z: 20 } : { x: 4, z: 4 };
  const bush = w.plantBush(a.id, spot);
  assert.equal(bush.type, 'bush');
  assert.equal(bush.planted, true);
  assert.equal(bush.amount, 0);
  assert.deepEqual(p.stock, {});
  run(w, NODES.bush.regrowS + 1);
  assert.equal(bush.amount, NODES.bush.amount);
});

test('state deltas carry needs; applyState merges them', () => {
  const { w, a, settlers } = setup();
  const enc = new StateEncoder({ keyframeTicks: 1000 });
  let view = applyState(new Map(), enc.next(w.dynamicState()));
  const [u] = settlers(a);
  u.needs.hunger = 42.2;
  const msg = enc.next(w.dynamicState());
  const mv = msg.moves.find((m) => m[0] === u.id);
  assert.ok(mv, 'a needs change alone produces a move entry');
  assert.equal(mv[6].hunger, 43);
  view = applyState(view, msg);
  assert.equal(view.get(u.id).needs.hunger, 43);
  // nothing changed: no entry
  assert.equal(enc.next(w.dynamicState()).moves.some((m) => m[0] === u.id), false);
});

test('get_land needs report: water, food and plain problems', () => {
  const { w, a, settlers } = setup();
  const plot = w.getPlot(a.plotId);
  const units = () => w.dynamicState().units.filter((u) => u.plotId === a.plotId);
  let r = needsReport(w, plot, units(), w.landState(a.id).stock);
  assert.equal(r.water_sources.length, 1);
  assert.ok(r.nearest_wild_pond);
  assert.equal(r.food_in_stock, START.STOCK.food);
  assert.equal(r.problems.some((t) => /no food/.test(t)), false);
  w.players.get(a.id).stock.food = 0;
  for (const n of nodesOn(w, a.plotId, 'pond')) w.nodes.delete(n.id);
  settlers(a)[0].needs.thirst = 0;
  r = needsReport(w, plot, units(), w.landState(a.id).stock);
  assert.ok(r.problems.some((t) => /no food in stock/.test(t)));
  assert.ok(r.problems.some((t) => /no water source/.test(t)));
  assert.ok(r.problems.some((t) => /dying of thirst/.test(t)));
});

test('an old version-2 save gets needs at START and a pond on every claimed land without water', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-needs-'));
  const file = path.join(dir, 'world.json');
  try {
    const w = new World({ storage: fileStorage(file), seed: 5 });
    const a = w.join('Ana'), b = w.join('Beto');
    // Beto has a well: his land already has water and gets no pond
    w.players.get(b.id).stock = { ...STATIONS.well.cost };
    const o = plotOrigin(b.plotId);
    for (const n of nodesOn(w, b.plotId)) if (n.type !== 'pond') w.removeNode(b.id, n.id);
    w.buildStation(b.id, { type: 'well', x: 3, z: 3 });
    w.save();
    // turn it into a save from before the feature
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete data.features;
    data.nodes = data.nodes.filter((n) => n.type !== 'pond');
    for (const u of data.units) delete u.needs;
    fs.writeFileSync(file, JSON.stringify(data));

    const w2 = new World({ storage: fileStorage(file), seed: 5 });
    assert.equal(w2.load(), true);
    for (const u of w2.units.values()) {
      assert.deepEqual(Object.keys(u.needs).sort(), [...NEED_KINDS[u.kind]].sort());
      for (const k in u.needs) assert.equal(u.needs[k], NEEDS.START);
    }
    const ponds = (pid) => [...w2.nodes.values()].filter((n) => n.plotId === pid && n.type === 'pond');
    assert.equal(ponds(a.plotId).length, 1);
    assert.equal(plotAt(ponds(a.plotId)[0].x, ponds(a.plotId)[0].z), a.plotId);
    assert.equal(ponds(b.plotId).length, 0, 'the well is water enough');
    assert.ok([...w2.nodes.values()].some((n) => n.type === 'pond' && n.plotId === null), 'wild ponds');
    assert.ok(ponds(CRATER_PLOT).length >= 1, 'a crater pond');
    // saved again it is a current save: loading does not add anything
    w2.save();
    const count = w2.nodes.size;
    const w3 = new World({ storage: fileStorage(file), seed: 5 });
    w3.load();
    assert.equal(w3.nodes.size, count);
    assert.ok(o);
    // needs survive a save/load
    const u = [...w3.units.values()][0];
    u.needs.hunger = 33.3;
    w3.save();
    const w4 = new World({ storage: fileStorage(file), seed: 5 });
    w4.load();
    assert.equal(w4.units.get(u.id).needs.hunger, 33.3);   // saved exactly (the client view rounds up)
    assert.equal(w4._unitView(w4.units.get(u.id)).needs.hunger, 34, 'the client view still rounds up');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a guard dog eats from the stockpile and drinks at the pond of its land', () => {
  const { w, a } = setup();
  w.players.get(a.id).stock.food = 40;
  const dog = w.units.get(w.recruit(a.id, 'animal').id);
  setNeeds(dog, 100);
  dog.needs.hunger = NEEDS.hunger.seekAt - 1;
  until(w, () => dog.state === 'eating', 30, 'dog eating');
  until(w, () => dog.state !== 'eating', 20, 'dog done');
  assert.ok(dog.needs.hunger >= 90);
  dog.needs.thirst = NEEDS.thirst.seekAt - 1;
  until(w, () => dog.state === 'drinking', 30, 'dog drinking');
  assert.equal(w.nodes.get(dog._care.nodeId).plotId, a.plotId);
  assert.ok(UNITS.animal);
});

test('a raider that stops to eat on the way home still delivers its loot', () => {
  const { w, a, b, settlers } = setup();
  const pa = w.players.get(a.id), pb = w.players.get(b.id);
  pa.stock = { iron: 5, food: 20 };
  pb.stock.food = 20;
  const [thief] = settlers(b);
  w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: a.plotId });
  until(w, () => thief.carry.iron > 0, 120, 'theft');
  thief.needs.hunger = NEEDS.hunger.abroadAt - 1;   // hungry abroad: goes home to eat
  until(w, () => thief.state === 'eating', 120, 'eating at home');
  until(w, () => thief.order.type === 'idle', 60, 'raid finished');
  assert.equal(pb.stock.iron, 5, 'loot delivered, no second raid');
});

// ---------- fixes: care trips give way, fights end at 0, orders interrupt care, beds, deltas, water ----------

test('a sleeper wakes up for a lower need earlier in CARE_ORDER, and hunger or thirst at 0', () => {
  const { w, a, settlers } = setup();
  const [u, v] = settlers(a);
  for (const s of [u, v]) s.needs.energy = NEEDS.energy.seekAt - 0.5;
  until(w, () => u.state === 'sleeping' && u._care?.acting && v.state === 'sleeping' && v._care?.acting, 30, 'both asleep');
  u.needs.thirst = NEEDS.thirst.seekAt - 1;   // thirst comes before sleep
  run(w, 0.2);
  assert.equal(u._care?.need, 'thirst', 'woke up to drink');
  until(w, () => u.state === 'drinking', 30, 'drinking');
  // hunger at 0 wakes a sleeper too (food in stock)
  v.needs.hunger = 0;
  run(w, 0.2);
  assert.equal(v._care?.need, 'hunger');
  until(w, () => v.state === 'eating', 30, 'eating');
});

test('a sleep trip planned abroad looks after hunger first once it is back on home land', () => {
  const { w, a, oa, settlers } = setup();
  const [u] = settlers(a);
  const wild = [...w.nodes.values()].filter((n) => n.type === 'pond' && n.plotId === null)
    .sort((p, q) => Math.hypot(p.x - oa.x - 12, p.z - oa.z - 12) - Math.hypot(q.x - oa.x - 12, q.z - oa.z - 12))[0];
  const spot = w.nav.nearestFree(wild.x + 3, wild.z);
  assert.equal(plotAt(spot.x, spot.z), -1);
  Object.assign(u, { x: spot.x, z: spot.z });
  w.orderUnits(a.id, [u.id], { type: 'guard', x: spot.x, z: spot.z });
  u.needs.energy = NEEDS.energy.abroadAt - 0.1;
  u.needs.hunger = NEEDS.hunger.seekAt - 5;   // fine abroad, low at home
  run(w, 0.2);
  assert.equal(u._care?.kind, 'sleep', 'abroad: goes home to sleep');
  until(w, () => u._care?.need === 'hunger', 60, 'eats first at home');
  assert.equal(plotAt(u.x, u.z), a.plotId);
  until(w, () => u.state === 'eating', 30, 'eating');
  until(w, () => u.state === 'sleeping', 60, 'then sleeps');
});

test('the expedition case: back home exhausted, starving and thirsty, a settler eats and drinks before it sleeps', () => {
  const w = new World({ seed: 3 });
  const a = w.join('Ana'); w.join('Beto');
  const log = []; w.on('event', (e) => log.push(e));
  const us = [...w.units.values()].filter((u) => u.plotId === a.plotId);
  w.players.get(a.id).stock.food = 60;
  const sp = w._stockpileWorld(a.plotId);
  const far = [...w.nodes.values()].filter((n) => n.plotId === null && n.type === 'tree')
    .sort((p, q) => Math.hypot(q.x - sp.x, q.z - sp.z) - Math.hypot(p.x - sp.x, p.z - sp.z))[0];
  far.amount = far.max = 1e6;
  for (const u of us) setNeeds(u, 25);
  w.orderUnits(a.id, us.map((u) => u.id), { type: 'gather', nodeId: far.id });
  for (let i = 0; i < 1500 / DT; i++) { if (i % 400 === 0) w.setOnline(a.id, true); w.tick(); }
  assert.deepEqual(log.filter((e) => e.kind === 'kill'), [], 'nobody died');
});

test('an auto-defending unit leaves the fight when a need reaches 0', () => {
  const { w, a, b, log, settlers } = setup();
  w.setOnline(a.id, true); w.setOnline(b.id, true);
  const [u] = settlers(a);
  const [foe] = settlers(b);
  u.weapon = 'bow';
  const sp = w._stockpileWorld(a.plotId);
  const post = w.nav.nearestFree(sp.x + 3, sp.z, a.plotId);
  Object.assign(u, { x: post.x, z: post.z });
  w.orderUnits(a.id, [u.id], { type: 'guard', x: post.x, z: post.z });
  const spot = w.nav.nearestFree(sp.x + 6, sp.z, a.plotId);
  Object.assign(foe, { x: spot.x, z: spot.z, hp: 1e9, maxHp: 1e9 });   // cannot be killed
  u.needs.thirst = 2;
  run(w, 1);
  assert.equal(u.state, 'fighting', 'fights first while the need is above 0');
  until(w, () => u.state === 'drinking', 40, 'drinking');
  assert.ok(w.units.has(u.id));
  assert.equal(log.some((e) => e.kind === 'kill' && e.unitId === u.id), false);
  assert.equal(u.order.type, 'guard', 'keeps its order');
});

test('a player order interrupts sleeping or eating at once; a need at 0 still wins later', () => {
  const { w, a, oa, settlers } = setup();
  const [u, v] = settlers(a);
  u.needs.energy = 20;
  until(w, () => u.state === 'sleeping' && u._care?.acting, 30, 'asleep');
  w.orderUnits(a.id, [u.id], { type: 'move', x: oa.x + 3, z: oa.z + 3 });
  assert.equal(u._care, null);
  run(w, 1);
  assert.equal(u.state, 'walking', 'walks at once');
  // the low need waits while the order runs...
  run(w, 3);
  assert.equal(u._care, null);
  // ...but a need at 0 wins
  u.needs.thirst = 0;
  run(w, 0.2);
  assert.equal(u._care?.need, 'thirst');
  // eating is interrupted too
  v.needs.hunger = NEEDS.hunger.seekAt - 1;
  until(w, () => v.state === 'eating', 30, 'eating');
  w.orderUnits(a.id, [v.id], { type: 'move', x: oa.x + 20, z: oa.z + 20 });
  run(w, 0.5);
  assert.equal(v.state, 'walking');
});

test('a sleeper in a bed lies on it, and gets up on free ground', () => {
  const { w, a, oa, settlers } = setup();
  clearExceptPond(w, a);
  w.players.get(a.id).stock = { ...STATIONS.bed.cost };
  const bed = w.buildStation(a.id, { type: 'bed', x: 6, z: 6 });
  const [u] = settlers(a);
  Object.assign(u, { x: oa.x + 9, z: oa.z + 6 });
  u.needs.energy = NEEDS.energy.seekAt - 1;
  until(w, () => u.state === 'sleeping', 30, 'asleep');
  assert.equal(u._care.bedId, bed.id);
  assert.deepEqual([u.x, u.z], [oa.x + bed.x, oa.z + bed.z], 'on the bed (what the client draws)');
  // saved where it got in, not inside the bed
  const view = w.dynamicState().units.find((x) => x.id === u.id);
  assert.equal(view.x, oa.x + bed.x);
  until(w, () => u.state !== 'sleeping', 60, 'awake');
  assert.equal(w.nav.isBlocked(u.x, u.z, u.plotId), false, 'stands on free ground');
  assert.ok(Math.hypot(u.x - (oa.x + bed.x), u.z - (oa.z + bed.z)) < 3);
});

test('state deltas: needs are sent only when they change, only the changed ones, slow drift with the next move', () => {
  const { w, a, settlers } = setup();
  const enc = new StateEncoder({ keyframeTicks: 1000 });
  let view = applyState(new Map(), enc.next(w.dynamicState()));
  const [u] = settlers(a);
  u.hp -= 5;   // something else changes: an entry without needs
  let mv = enc.next(w.dynamicState()).moves.find((m) => m[0] === u.id);
  assert.equal(mv.length, 6);
  u.needs.thirst = 50.5;
  const msg = enc.next(w.dynamicState());
  mv = msg.moves.find((m) => m[0] === u.id);
  assert.deepEqual(mv[6], { thirst: 51 });
  view = applyState(view, msg);
  assert.deepEqual(view.get(u.id).needs, { hunger: 100, thirst: 51, energy: 100 });
  // the slow decay alone (a point or two) waits for the next move or keyframe...
  u.needs.thirst = 49.5;
  assert.equal(enc.next(w.dynamicState()).moves.some((m) => m[0] === u.id), false);
  // ...and goes with it, measured from what was last sent
  u.x += 0.5;
  mv = enc.next(w.dynamicState()).moves.find((m) => m[0] === u.id);
  assert.deepEqual(mv[6], { thirst: 50 });
  // a need reaching 0 is sent at once
  u.needs.thirst = 0;
  mv = enc.next(w.dynamicState()).moves.find((m) => m[0] === u.id);
  assert.deepEqual(mv[6], { thirst: 0 });
});

test('the last water source cannot be removed: no well removal without a pond', () => {
  const { w, a } = setup();
  clearExceptPond(w, a);
  const o = plotOrigin(a.plotId);
  const pond = nodesOn(w, a.plotId, 'pond')[0];
  const p = w.players.get(a.id);
  p.stock = { ...STATIONS.well.cost };
  const wx = pond.x - o.x < 12 ? 20 : 4, wz = pond.z - o.z < 12 ? 20 : 4;
  const well = w.buildStation(a.id, { type: 'well', x: wx, z: wz });
  w.removeNode(a.id, pond.id);
  assert.throws(() => w.removeStation(a.id, well.id), (e) => /build another well first/.test(e.message) && /water source/.test(e.message));
  assert.equal(w.getPlot(a.plotId).stations.some((s) => s.id === well.id), true);
  // with a second water source the well may go
  const pond2 = w._newNode('pond', o.x + 12, o.z + 4, a.plotId);
  assert.deepEqual(w.removeStation(a.id, well.id).removed, well.id);
  // no well left: the pond stays (SPEC: a pond is removed only when the land has a well)
  assert.throws(() => w.removeNode(a.id, pond2.id), /build a well/);
});

test('a need death gives one notice with the advice', () => {
  const { w, a, log, settlers } = setup();
  const [u] = settlers(a);
  u.needs.thirst = 0; u._careCd.thirst = 1e9; u.hp = 0.5;
  run(w, 1);
  assert.equal(w.units.has(u.id), false);
  const notes = log.filter((e) => e.kind === 'notice' && e.playerId === a.id && /died of thirst/.test(e.text));
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /needs water/);
});

test('after collapsing away from home a settler goes home to finish its sleep', () => {
  const { w, a, oa, settlers } = setup();
  const [u] = settlers(a);
  const wild = [...w.nodes.values()].filter((n) => n.type === 'pond' && n.plotId === null)
    .sort((p, q) => Math.hypot(p.x - oa.x - 12, p.z - oa.z - 12) - Math.hypot(q.x - oa.x - 12, q.z - oa.z - 12))[0];
  const spot = w.nav.nearestFree(wild.x + 3, wild.z);
  Object.assign(u, { x: spot.x, z: spot.z });
  w.orderUnits(a.id, [u.id], { type: 'guard', x: spot.x, z: spot.z });
  u.needs.energy = 0.01;
  run(w, 0.2);
  assert.equal(u._care.kind, 'collapse');
  run(w, NEEDS.energy.zeroSleepS + 0.5);
  assert.equal(u._care?.kind, 'sleep', 'goes home to sleep, does not resume its post');
  until(w, () => u.state === 'sleeping' && u._care?.acting, 60, 'asleep at home');
  assert.equal(plotAt(u.x, u.z), a.plotId);
  until(w, () => u.state !== 'sleeping', 120, 'awake');
  assert.ok(u.needs.energy >= NEEDS.energy.wakeAt);
  assert.equal(u.order.type, 'guard');
});

test('balance: a fresh land with nobody on the bushes does not starve in 30 minutes', () => {
  for (const seed of [1, 3]) {
    const w = new World({ seed });
    const a = w.join('Ana'), b = w.join('Beto');   // Beto never gives an order
    const log = []; w.on('event', (e) => log.push(e));
    const us = [...w.units.values()].filter((u) => u.plotId === a.plotId);
    const trees = nodesOn(w, a.plotId, 'tree');
    us.forEach((u, i) => w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: trees[i].id }));
    for (let i = 0; i < 1800 / DT; i++) { if (i % 500 === 0) { w.setOnline(a.id, true); w.setOnline(b.id, true); } w.tick(); }
    assert.deepEqual(log.filter((e) => e.kind === 'kill').map((e) => e.cause), [], `seed ${seed}: nobody died`);
    assert.ok(w.players.get(a.id).stock.food > 0 && w.players.get(b.id).stock.food > 0, 'food left');
  }
});

test('a save from before needs: the land\'s food is topped up to START.STOCK.food', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-needs-'));
  const file = path.join(dir, 'world.json');
  try {
    const w = new World({ storage: fileStorage(file), seed: 5 });
    const a = w.join('Ana');
    w.players.get(a.id).stock.food = 10;
    w.save();
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete data.features;
    fs.writeFileSync(file, JSON.stringify(data));
    const w2 = new World({ storage: fileStorage(file), seed: 5 });
    w2.load();
    assert.equal(w2.players.get(a.id).stock.food, START.STOCK.food);
    // a current save is not topped up
    w2.players.get(a.id).stock.food = 3;
    w2.save();
    const w3 = new World({ storage: fileStorage(file), seed: 5 });
    w3.load();
    assert.equal(w3.players.get(a.id).stock.food, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a fruit-bush gatherer waits by its empty bush and picks again when it regrows (a tree gatherer goes idle)', () => {
  const { w, a, settlers } = setup();
  w.setOnline(a.id, true);
  const p = w.players.get(a.id);
  const [u, v] = settlers(a);
  const bushes = nodesOn(w, a.plotId, 'bush');
  for (const n of bushes.slice(1)) w.removeNode(a.id, n.id);   // no other bush to switch to
  const trees = nodesOn(w, a.plotId, 'tree');
  for (const n of trees.slice(1)) w.removeNode(a.id, n.id);
  const bush = bushes[0], tree = trees[0];
  w.orderUnits(a.id, [u.id], { type: 'gather', nodeId: bush.id });
  w.orderUnits(a.id, [v.id], { type: 'gather', nodeId: tree.id });
  const food0 = p.stock.food;
  until(w, () => bush.amount === 0 && u.state === 'waiting', 120, 'the bush gatherer waits by the empty bush');
  assert.equal(p.stock.food, food0 + NODES.bush.amount, 'the fruit was delivered first');
  assert.equal(u.order.type, 'gather');
  assert.equal(u.order.nodeId, bush.id, 'same order, same bush');
  assert.ok(Math.hypot(u.x - bush.x, u.z - bush.z) <= 1.6 + 1e-6, 'standing by the bush');
  until(w, () => p.stock.food >= food0 + 2 * NODES.bush.amount - 2, NODES.bush.regrowS + 120, 'second harvest after the bush regrows');
  assert.equal(u.order.nodeId, bush.id);
  // a felled tree does not keep its gatherer: the order ends (SPEC: else go idle)
  until(w, () => v.order.type === 'idle', 200, 'the tree gatherer goes idle');
});

test('the starting stock leaves 120 units of room in the stockpile (food does not fill it early)', () => {
  assert.ok(STORAGE.BASE - Object.values(START.STOCK).reduce((s, n) => s + n, 0) >= 120);
  const w = new World({ seed: 1 });
  const a = w.join('Ana');
  w.setOnline(a.id, true);
  const ls = w.landState(a.id);
  assert.equal(ls.cap, STORAGE.BASE);
  assert.ok(ls.cap - ls.used >= 120, `room ${ls.cap - ls.used}`);
  // two settlers on trees and one on a bush: the pile is not full within the first two minutes
  let full = null;
  w.on('event', (e) => { if (e.kind === 'notice' && /Stockpile full/.test(e.text) && full === null) full = w.time; });
  const us = [...w.units.values()].filter((u) => u.plotId === a.plotId);
  const ns = nodesOn(w, a.plotId);
  w.orderUnits(a.id, [us[0].id, us[1].id], { type: 'gather', nodeId: ns.find((n) => n.type === 'tree').id });
  w.orderUnits(a.id, [us[2].id], { type: 'gather', nodeId: ns.find((n) => n.type === 'bush').id });
  run(w, 120);
  assert.equal(full, null, `stockpile full at ${full}s`);
});
