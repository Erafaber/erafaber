// Regression tests for the pass-3 review: stockpile dodging, reclaim of built lands, ballista
// balance, wall/gate HP against weapons, HP deltas instead of whole plots, join rate limit,
// land colours, clear error for too many blueprints in an offer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World, LAND_COLORS, landColor, STOCKPILE_MOVE, RECLAIM, TICK_DT } from '../server/world.js';
import { fileStorage, memoryStorage } from '../server/storage.js';
import { plotOrigin, CONFIG, CRATER_PLOT } from '../server/config.js';
import { UNITS, STRENGTH, WEAPONS, PART, partMaxHp } from '../server/rules.js';
import { makeRateWindow } from '../server/index.js';

const DT = TICK_DT;   // the fixed tick (1/CONFIG.TICK_HZ s)
const DAY = 24 * 3600 * 1000;
function run(w, seconds) { w.tick(Math.round(seconds / DT)); }
function setup(opts = {}) {
  const w = new World({ seed: 3, ...opts });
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

// ---------- 1. the stockpile cannot be moved to dodge a raid ----------

test('a raid still steals when the defender keeps moving its stockpile away (dodge loop)', () => {
  const { w, a, b, ob } = setup();
  clearNodes(w, b);
  const pb = w.players.get(b.id);
  pb.stock = { iron: 50 };
  const raiders = unitsOf(w, a);
  for (const r of raiders) { r.x = ob.x - 2; r.z = ob.z + 12; }
  w.orderUnits(a.id, raiders.map((r) => r.id), { type: 'raid', plotId: b.plotId });
  const spots = [{ x: 3, z: 3 }, { x: 21, z: 21 }, { x: 3, z: 21 }, { x: 21, z: 3 }];
  let moves = 0, refused = 0;
  for (let i = 0; i < 1200; i++) {
    w.tick();
    if (i % 5) continue;
    // the defender's AI: if a raider is within 6 of the pile, move it to the corner farthest from them
    const sp = w.plots[b.plotId].stockpile;
    const alive = raiders.filter((r) => w.units.has(r.id));
    if (!alive.some((r) => Math.hypot(r.x - ob.x - sp.x, r.z - ob.z - sp.z) < 6)) continue;
    const far = spots.map((s) => ({ s, d: Math.min(...alive.map((r) => Math.hypot(r.x - ob.x - s.x, r.z - ob.z - s.z))) })).sort((p, q) => q.d - p.d)[0].s;
    try { w.setLandInfo(b.id, { stockpile: far }); moves++; } catch { refused++; }
  }
  assert.equal(moves, 0, 'the stockpile could not be moved while raiders were around');
  assert.ok(refused > 0);
  assert.ok((pb.stock.iron || 0) < 50, `the raid stole iron (left ${pb.stock.iron})`);
  assert.ok(pb.stats.raided > 0);
});

test('stockpile moves: cooldown, foreign units nearby, recent attack', () => {
  const { w, a, b, oa, ob } = setup();
  clearNodes(w, b);
  // far away: allowed once, then a cooldown
  for (const u of unitsOf(w, a)) Object.assign(u, { x: oa.x + 12, z: oa.z + 12 });
  w.setLandInfo(b.id, { stockpile: { x: 5, z: 5 } });
  assert.deepEqual(w.getPlot(b.plotId).stockpile, { x: 5, z: 5 });
  assert.throws(() => w.setLandInfo(b.id, { stockpile: { x: 6, z: 6 } }), /moved \d+ s ago: wait/);
  w.setLandInfo(b.id, { stockpile: { x: 5, z: 5 }, name: 'Mesmo lugar' });   // same spot: not a move
  assert.equal(w.getPlot(b.plotId).name, 'Mesmo lugar');
  run(w, STOCKPILE_MOVE.COOLDOWN_S + 1);
  // a foreign unit within FOREIGN_NEAR of the land blocks the move
  const scout = unitsOf(w, a)[0];
  Object.assign(scout, { x: ob.x - STOCKPILE_MOVE.FOREIGN_NEAR + 1, z: ob.z + 12, order: { type: 'idle' } });
  assert.throws(() => w.setLandInfo(b.id, { stockpile: { x: 6, z: 6 } }), /foreign units/);
  Object.assign(scout, { x: ob.x - STOCKPILE_MOVE.FOREIGN_NEAR - 2 });
  // settlers of a neighbour standing on their own land do not count
  const home = unitsOf(w, a)[1];
  Object.assign(home, { x: oa.x + 1, z: oa.z + 12 });
  assert.ok(Math.abs(oa.x - ob.x) <= 36 && Math.abs(oa.z - ob.z) <= 36);
  // a recent attack blocks it too
  w._markAttacked(b.plotId);
  assert.throws(() => w.setLandInfo(b.id, { stockpile: { x: 6, z: 6 } }), /attacked or raided/);
  run(w, STOCKPILE_MOVE.AFTER_ATTACK_S + 1);
  Object.assign(scout, { x: oa.x + 12, z: oa.z + 12 });
  w.setLandInfo(b.id, { stockpile: { x: 6, z: 6 } });
  assert.deepEqual(w.getPlot(b.plotId).stockpile, { x: 6, z: 6 });
});

test('the stockpile move cooldown survives a save and load', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-p3-'));
  const dataFile = path.join(dir, 'world.json');
  try {
    const w = new World({ storage: fileStorage(dataFile), seed: 3 });
    const a = w.join('Ana');
    clearNodes(w, a);
    w.setLandInfo(a.id, { stockpile: { x: 5, z: 5 } });
    w.save();
    const w2 = new World({ storage: fileStorage(dataFile), seed: 3 });
    w2.load();
    assert.throws(() => w2.setLandInfo(a.id, { stockpile: { x: 6, z: 6 } }), /wait/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- 2. built lands are freed after a long absence ----------
// Absence is game time (the simulation has no wall clock). Days of it are skipped by moving the
// tick counter forward and running one tick, instead of simulating millions of ticks.
function skip(w, ms) { w.tickCount += Math.round(ms / 1000 / DT); w.tick(); }

test('a land with a workbench is freed after IDLE_BUILT_PLOT_DAYS of absence (game time)', () => {
  const { w, a, b } = setup();
  clearNodes(w, a);
  w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  w.placeParts(b.id, [box(3, 0, 3, 0.5, 0.5, 0.5)]);
  w.setOnline(a.id, false);
  w.setOnline(b.id, false);
  run(w, 400);                         // well past the 5 min MCP window and any short limit
  skip(w, 6 * DAY);
  assert.deepEqual(w.reclaimIdlePlots(60000), [], 'built lands are kept for days');
  skip(w, 2 * DAY);
  const freed = w.reclaimIdlePlots(60000);
  assert.deepEqual(freed.sort(), [a.plotId, b.plotId].sort());
  assert.equal(w.getPlot(a.plotId).ownerId, null);
  assert.equal(w.getPlot(a.plotId).stations.length, 0);
  assert.equal(w.players.has(a.id), false);
  // builtMs 0 turns it off
  const { w: w2, a: a2 } = setup();
  clearNodes(w2, a2);
  w2.buildStation(a2.id, { type: 'workbench', x: 4, z: 4 });
  w2.setOnline(a2.id, false);
  run(w2, 400);
  skip(w2, 30 * DAY);
  assert.deepEqual(w2.reclaimIdlePlots(60000, { builtMs: 0 }), []);
  assert.equal(RECLAIM.BUILT_MS, 7 * DAY);
});

test('an online player or a recent MCP call keeps a built land', () => {
  const { w, a, b } = setup();
  clearNodes(w, a);
  w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 });
  w.setOnline(b.id, false);
  skip(w, 10 * DAY);
  w.touch(b.id);                       // MCP activity now
  skip(w, 1000);
  assert.deepEqual(w.reclaimIdlePlots(60000), [], 'a is online, b just made an MCP call');
});

test('absence is persisted; a player online at save time counts as present until the restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-p3-'));
  const dataFile = path.join(dir, 'world.json');
  try {
    const w = new World({ storage: fileStorage(dataFile), seed: 3 });
    const a = w.join('Ana'), b = w.join('Beto');
    clearNodes(w, a); clearNodes(w, b);
    w.buildStation(a.id, { type: 'workbench', x: 2, z: 2 });
    w.buildStation(b.id, { type: 'workbench', x: 2, z: 2 });
    w.setOnline(a.id, false);          // a leaves now
    skip(w, 5 * DAY);
    w.save();                          // b is still online
    const w2 = new World({ storage: fileStorage(dataFile), seed: 3 });
    w2.load();
    assert.equal(w2.players.get(b.id).online, true, 'presence is part of the saved state');
    // what server/index.js does after loading: nobody is connected yet
    for (const p of [...w2.players.values()]) if (p.online) w2.setOnline(p.id, false);
    skip(w2, 3 * DAY);
    assert.deepEqual(w2.reclaimIdlePlots(60000), [a.plotId], 'a has been away 8 days, b only 3');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a full world frees the land of the player away longest (at least 24 h)', () => {
  const w = new World({ seed: 2 });
  const ps = [];
  for (let i = 0; i < CONFIG.MAX_PLAYERS; i++) ps.push(w.join(`P${i}`));
  for (const p of ps) { clearNodes(w, p); w.buildStation(p.id, { type: 'workbench', x: 2, z: 2 }); }
  w.setOnline(ps[5].id, false);
  skip(w, 2 * 3600 * 1000);
  w.setOnline(ps[9].id, false);
  skip(w, 10 * 3600 * 1000);
  assert.throws(() => w.join('Extra'), /WORLD_FULL/, 'nobody has been away 24 h yet');
  skip(w, 14 * 3600 * 1000);           // ps[5]: 26 h, ps[9]: 24 h
  const extra = w.join('Extra');
  assert.equal(extra.plotId, ps[5].plotId, 'the longest absent player lost the land');
  assert.equal(w.players.has(ps[5].id), false);
  assert.ok(w.players.has(ps[9].id));
});

// ---------- 3. a ballista stops a raider at the stockpile ----------

test('a ballista beside the stockpile kills a single unarmed raider before it steals', () => {
  const { w, a, b, ob, log } = setup();
  const pb = w.players.get(b.id);
  pb.stock = { plank: 10, rope: 6, iron: 8, food: 20 };
  w.recruit(b.id, 'ballista', { x: 12, z: 18 });
  for (const u of unitsOf(w, b)) w.dismissUnit(b.id, u.id);
  const thief = unitsOf(w, a)[0];
  Object.assign(thief, { x: ob.x - 2, z: ob.z + 16 });
  w.orderUnits(a.id, [thief.id], { type: 'raid', plotId: b.plotId });
  run(w, 40);
  assert.equal(w.units.has(thief.id), false, `the raider died (hp ${thief.hp})`);
  assert.equal(log.find((e) => e.kind === 'raid'), undefined, 'nothing was stolen');
  assert.ok(UNITS.ballista.attack.damage * 2 >= UNITS.settler.hp, 'two bolts kill a settler');
});

// ---------- 4. walls and gates resist weapons ----------

function breakTime(partSpec, weapon, { seconds = 120 } = {}) {
  const { w, a, b, oa } = setup();
  clearNodes(w, a);
  const pa = w.players.get(a.id);
  pa.stock = { wood: 200, plank: 200 };
  const { ids } = w.placeParts(a.id, [partSpec]);
  const pb = w.players.get(b.id);
  const att = unitsOf(w, b)[0];
  if (weapon) { pb.stock[weapon] = 1; w.equipUnit(b.id, att.id, weapon); }
  Object.assign(att, { x: oa.x + partSpec.x, z: oa.z + partSpec.z + (weapon ? 6 : 1) });
  w.orderUnits(b.id, [att.id], { type: 'attack', target: { kind: 'part', id: ids[0], plotId: a.plotId } });
  for (let t = 0; t < seconds; t += DT) {
    w.tick();
    if (!w.getPlot(a.plotId).parts.length) return t;
  }
  return Infinity;
}

test('a crossbow needs many bolts to break a thin wall; bare hands take long on a gate', () => {
  const wall = box(12, 0, 6, 5.2, 1.8, 0.2);
  const bolts = Math.ceil(partMaxHp(wall) / (WEAPONS[2].damage * WEAPONS[2].vsParts));
  assert.ok(bolts >= 6, `a 0.2 wood wall takes ${bolts} crossbow bolts`);
  assert.ok(breakTime(wall, 'crossbow') >= 6, 'and at least 6 s of shooting');
  const thick = box(12, 0, 6, 5.2, 1.8, 0.3);
  assert.ok(Math.ceil(partMaxHp(thick) / (WEAPONS[2].damage * WEAPONS[2].vsParts)) >= 7);
  const gate = { ...box(12, 0, 6, 1.6, 1.8, 0.2, { gate: true }), material: 'plank' };
  assert.equal(partMaxHp(gate), PART.GATE_HP_MULT * partMaxHp({ ...gate, gate: false }));
  const hands = breakTime(gate, null);
  assert.ok(hands >= 12, `bare hands broke the gate in ${hands.toFixed(1)} s`);
  assert.ok(hands < Infinity);
  assert.ok(STRENGTH.plank > 0);
});

// ---------- 5. part HP changes are small deltas ----------

test('a hit on a part sends an hp delta, not the whole plot; destruction sends the plot', () => {
  const { w, a, b, oa } = setup();
  clearNodes(w, a);
  w.players.get(a.id).stock.wood = 100;
  const { ids } = w.placeParts(a.id, [box(4, 0, 4, 2, 1.8, 0.3)]);
  w.tick();                            // notifications go out at the end of a tick
  const plots = [], hps = [];
  w.on('plot', (p) => plots.push(p.id));
  w.on('hp', (list) => hps.push(...list));
  const part = w.getPlot(a.plotId).parts[0];
  w._damagePart(a.plotId, part, 5, b.plotId);
  w._damagePart(a.plotId, part, 5, b.plotId);
  assert.deepEqual(hps, [], 'nothing before the tick ends');
  w.tick();
  w.tick();
  assert.deepEqual(plots, [], 'no full plot for a plain hit');
  assert.deepEqual(hps, [[a.plotId, ids[0], part.maxHp - 10]], 'one batched delta with the latest hp');
  const st = w.buildStation(a.id, { type: 'campfire', x: 10, z: 4 });
  w.tick();
  plots.length = 0; hps.length = 0;
  w._damageStation(a.plotId, w.getPlot(a.plotId).stations[0], 7, b.plotId);
  w.tick();
  assert.deepEqual(hps, [[a.plotId, st.id, st.hp]]);
  w._damagePart(a.plotId, part, 1e6, b.plotId);
  w.tick();
  w.tick();
  assert.deepEqual(plots, [a.plotId], 'a destroyed part changes the plot, once');
  assert.ok(oa);
});

test('joins are rate limited per key (token or IP) in a sliding minute', () => {
  const lim = makeRateWindow(5);
  for (let i = 0; i < 5; i++) assert.equal(lim.allow('tok', 1000 + i), true);
  assert.equal(lim.allow('tok', 2000), false);
  assert.equal(lim.allow('other', 2000), true);
  assert.equal(lim.allow('tok', 61001), true, 'the window slides');
  lim.sweep(10 ** 7);
  assert.equal(lim.hits.size, 0);
});

// ---------- 6. land colours ----------

test('land colours: 24 distinct hues, neighbouring lands far apart', () => {
  const hue = (c) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  assert.equal(LAND_COLORS.length, 24);
  const hues = LAND_COLORS.map(hue);
  for (let i = 0; i < hues.length; i++) for (let j = i + 1; j < hues.length; j++) {
    const d = Math.abs(hues[i] - hues[j]);
    assert.ok(Math.min(d, 360 - d) >= 10, `${LAND_COLORS[i]} and ${LAND_COLORS[j]} have nearly the same hue`);
  }
  const lands = [];
  for (let id = 0; id < CONFIG.GRID ** 2; id++) if (id !== CRATER_PLOT) lands.push(id);
  assert.equal(new Set(lands.map(landColor)).size, 24, 'every land gets its own colour');
  for (const p of lands) for (const q of lands) {
    if (p >= q) continue;
    const dc = Math.abs((p % 5) - (q % 5)), dr = Math.abs(Math.floor(p / 5) - Math.floor(q / 5));
    if (dc > 1 || dr > 1) continue;
    const d = Math.abs(hue(landColor(p)) - hue(landColor(q)));
    assert.ok(Math.min(d, 360 - d) >= 55, `lands ${p} and ${q} (${landColor(p)}, ${landColor(q)}) look alike`);
  }
  const w = new World({ seed: 1 });
  const a = w.join('Ana');
  assert.equal(w.getPlot(a.plotId).color, landColor(a.plotId));
});

// ---------- 7. too many blueprints in an offer ----------

test('too many blueprints in an offer gets a clear message', () => {
  const { w, a } = setup();
  assert.throws(() => w.market.createOffer(a.id, { give: { blueprints: ['b1', 'b2', 'b3', 'b4'] }, want: { items: { coin: 1 } } }),
    /up to 3 blueprint ids/);
});
