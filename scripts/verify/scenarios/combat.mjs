// (4) Combat and raids: a soldier kills an intruder and its loot is picked up; an open
// stockpile is raided; a walled stockpile stops raiders until a wall is broken; a gate lets only
// its owner through; a land in truce cannot be raided or attacked.
import { Report } from '../lib/check.mjs';
import { newWorld, advance, unitsOf, stockOf, give, clearNodes, box, fillNeeds, origin, dist } from '../lib/sim.mjs';
import { UNITS, bagTotal } from '../../../server/rules.js';

export const name = 'combat';
export const description = 'soldier kill and loot, open raid, walled stockpile blocks until a wall breaks, gate, truce';

function soldierAndLoot(r) {
  const { w, players: [a, b], events } = newWorld(7, ['Alice', 'Bob']);
  clearNodes(w, a);
  fillNeeds(w);
  give(w, a, { bow: 1 });
  const [archer, runner] = unitsOf(w, a);
  r.succeeds('equip a bow', () => w.equipUnit(a.id, archer.id, 'bow'));
  r.equal('the bow left the stock', stockOf(w, a).bow || 0, 0);
  const victim = unitsOf(w, b)[0];
  Object.assign(victim, { x: archer.x + 4, z: archer.z, carry: { wood: 5 } });
  for (const u of unitsOf(w, a)) if (u !== archer) Object.assign(u, { x: archer.x - 5, z: archer.z });
  const killedT = advance(w, 20, () => !w.units.has(victim.id));
  r.ok('the archer killed the intruder within 20 s', killedT);
  const kill = events.find((e) => e.kind === 'kill' && e.unitId === victim.id);
  r.ok('kill event names both lands', kill && kill.plotId === b.plotId && kill.byPlotId === a.plotId, kill);
  r.equal('kills counted', w.players.get(a.id).stats.kills, 1);
  const loot = w.dynamicState().loot;
  r.equal('the carried wood dropped as loot', loot[0]?.items?.wood, 5);
  if (loot[0]) {
    Object.assign(runner, { x: loot[0].x - 3, z: loot[0].z });
    w.orderUnits(a.id, [runner.id], { type: 'move', x: loot[0].x, z: loot[0].z });
    advance(w, 6);
    r.equal('a settler walking over the loot picks it up', runner.carry?.wood, 5);
  }
}

function openRaid(r) {
  const { w, players: [a, b], events } = newWorld(7, ['Alice', 'Bob']);
  fillNeeds(w);
  const pa = w.players.get(a.id), pb = w.players.get(b.id);
  pa.stock = { wood: 30, iron: 4, gold: 3 };
  const thief = unitsOf(w, b)[0];
  r.throws('raiding your own land is refused', () => w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: b.plotId }));
  w.orderUnits(b.id, [thief.id], { type: 'raid', plotId: a.plotId });
  advance(w, 60, () => events.some((e) => e.kind === 'raid'));
  const ev = events.find((e) => e.kind === 'raid');
  r.ok('raid event on an open stockpile', !!ev);
  r.equal('a full load was taken', ev && bagTotal(ev.items), UNITS.settler.carry);
  r.equal('highest tier first (gold)', ev?.items?.gold, 3);
  r.equal('victim stock lost the load', bagTotal(pa.stock), 37 - UNITS.settler.carry);
  advance(w, 90, () => (pb.stock.gold || 0) >= 3);
  r.atLeast('the loot reached the thief land (gold)', pb.stock.gold || 0, 3);
  r.metric('openRaidItems', ev?.items);
}

function walledStockpile(r) {
  const { w, players: [atk, def], events } = newWorld(7, ['Atk', 'Def']);
  clearNodes(w, def);
  fillNeeds(w);
  const od = origin(def);
  const sp = w.getPlot(def.plotId).stockpile;
  const spW = { x: od.x + sp.x, z: od.z + sp.z };
  // nobody inside the ring while it is built
  for (const u of unitsOf(w, def)) Object.assign(u, { x: od.x + 20, z: od.z + 20 });
  give(w, def, { wood: 80, plank: 20 });
  const R = 2.5, L = 2 * R + 0.2, H = 1.8, T = 0.2;
  const ring = [
    box(sp.x, 0, sp.z - R, L, H, T),                 // north (-z): the one that gets broken
    box(sp.x - R, 0, sp.z, T, H, L),
    box(sp.x + R, 0, sp.z, T, H, L),
    box(sp.x - 1.6, 0, sp.z + R, 1.8, H, T),
    box(sp.x + 1.6, 0, sp.z + R, 1.8, H, T),
    box(sp.x, 0, sp.z + R, 1.6, H, T, { material: 'plank', gate: true }),
  ];
  const placed = r.succeeds('ring of walls with a gate around the stockpile', () => w.placeParts(def.id, ring));
  if (!placed) return;
  const gateW = { x: spW.x, z: spW.z + R };
  r.ok('gate cell is open to the owner', !w.nav.isBlocked(gateW.x, gateW.z, def.plotId));
  r.ok('gate cell is closed to other lands', w.nav.isBlocked(gateW.x, gateW.z, atk.plotId));

  // the owner walks through the gate to the stockpile
  const own = unitsOf(w, def)[0];
  Object.assign(own, { x: spW.x, z: spW.z + 7 });
  w.orderUnits(def.id, [own.id], { type: 'move', x: spW.x, z: spW.z });
  advance(w, 20);
  r.below("owner's settler reaches the walled stockpile through the gate (distance)", +dist(own, spW).toFixed(2), 1);
  w.orderUnits(def.id, [own.id], { type: 'move', x: od.x + 20, z: od.z + 20 });

  // a raider gets stuck outside and steals nothing
  const defStock = JSON.stringify(stockOf(w, def));
  const raider = unitsOf(w, atk)[0];
  Object.assign(raider, { x: od.x - 3, z: od.z + 12 });
  w.orderUnits(atk.id, [raider.id], { type: 'raid', plotId: def.plotId });
  advance(w, 60);
  r.ok('no raid through the walls in 60 s', !events.some((e) => e.kind === 'raid'));
  r.equal('raider state', raider.state, 'blocked');
  r.ok('raider stayed outside the ring', dist(raider, spW) > R, `distance ${dist(raider, spW).toFixed(2)}`);
  r.equal('walled stock untouched', JSON.stringify(stockOf(w, def)), defStock);

  // a crossbowman breaks the north wall, then the raid goes through
  give(w, atk, { crossbow: 1 });
  const shooter = unitsOf(w, atk)[1];
  w.equipUnit(atk.id, shooter.id, 'crossbow');
  Object.assign(shooter, { x: spW.x, z: spW.z - 8 });
  const wall = w.getPlot(def.plotId).parts.find((p) => !p.gate && p.z < sp.z);
  w.orderUnits(atk.id, [shooter.id], { type: 'attack', target: { kind: 'part', id: wall.id, plotId: def.plotId } });
  let tBreak = null;
  advance(w, 240, (t) => { if (!w.getPlot(def.plotId).parts.some((p) => p.id === wall.id)) { tBreak = t; return true; } });
  r.ok('the crossbow broke the wall within 240 s', tBreak !== null);
  r.ok('destroyed event for the part', events.some((e) => e.kind === 'destroyed' && e.what === 'part' && e.plotId === def.plotId));
  w.orderUnits(atk.id, [shooter.id], { type: 'idle' });
  w.orderUnits(atk.id, [raider.id], { type: 'raid', plotId: def.plotId });
  advance(w, 90, () => events.some((e) => e.kind === 'raid'));
  r.ok('the raid succeeds through the breach', events.some((e) => e.kind === 'raid' && e.toPlotId === def.plotId));
  r.metric('wallHp', wall.maxHp);
  r.metric('secondsToBreakWall', tBreak === null ? null : +(tBreak - 0).toFixed(1));
}

function truce(r) {
  const { w, players: [a, b], events } = newWorld(7, ['Alice', 'Bob']);
  fillNeeds(w);
  w.setOnline(a.id, false);
  advance(w, 30);
  r.equal('no truce 30 s after going offline', w.getPlot(a.plotId).truce, false);
  advance(w, 40);
  r.equal('truce after TRUCE.OFFLINE_S offline', w.getPlot(a.plotId).truce, true);
  r.ok('truce event', events.some((e) => e.kind === 'truce' && e.plotId === a.plotId && e.on));
  const mine = unitsOf(w, b)[0];
  const victim = unitsOf(w, a)[0];
  const stock = JSON.stringify(stockOf(w, a));
  r.throws('raid on a land in truce is refused', () => w.orderUnits(b.id, [mine.id], { type: 'raid', plotId: a.plotId }));
  r.throws('attacking a unit of a land in truce is refused', () => w.orderUnits(b.id, [mine.id], { type: 'attack', target: { kind: 'unit', id: victim.id } }));
  advance(w, 20);
  r.equal('stock of the land in truce untouched', JSON.stringify(stockOf(w, a)), stock);
  w.touch(a.id);
  r.equal('an MCP touch ends the truce', w.getPlot(a.plotId).truce, false);
}

export async function run() {
  const r = new Report();
  soldierAndLoot(r);
  openRaid(r);
  walledStockpile(r);
  truce(r);
  return r.result();
}
