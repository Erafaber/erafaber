// (combat) War between two lands: a soldier kills an intruder, who drops what he carried; an open stockpile is raided, the most valuable first; walls with a gate keep raiders out and let the owner in until one is
// broken; a land in truce can be neither raided nor attacked, and its owner's return ends the truce. Four Worlds of the chain in memory, on lands that lie side by side; everybody walks, everything is ordered by the
// AI's tools, and what is asked is what the two pages are told (lib/rules-world.mjs). What is refused is refused by the program too, to an order signed past the page.
import { AWAY, TRUCE } from '../../../blockchain/game/rules.js';
import { Report } from '../lib/check.mjs';
import { MATERIALS, UNITS, box } from '../lib/rules-numbers.mjs';
import { LAND_NUMBERS, RulesWorld, dist, order, refused, taken, tool, total } from '../lib/rules-world.mjs';

export const name = 'combat';
export const description = 'soldier kill and loot, open raid, walled stockpile blocks until a wall breaks, gate, truce';

const SIDE = [6, 7], move = (units, at) => order(units, { type: 'move', x: at.x, z: at.z }), told = (p, kind, f = () => true) => p.shown.events.filter((e) => e.kind === kind && f(e)), unit = (p, id) => p.shown.units.get(id);
const pileOf = (p) => ({ x: p.origin.x + p.ground.stockpile.x, z: p.origin.z + p.ground.stockpile.z }), signedOrder = (p, u, o) => (g) => g.order(p.plot, [u.id], o);

function soldierAndLoot(r) {
  const w = new RulesWorld({ names: ['Alice', 'Bob'], plots: SIDE, seed: 7 }), [a, b] = w.players; a.clear(); a.goods({ bow: 1 });
  const [archer, runner, third] = a.units(), [victim] = b.units(), tree = b.nodes('tree').sort((p, q) => dist(p, victim) - dist(q, victim))[0], post = { x: a.origin.x + 18, z: a.origin.z + 18 };
  taken(r, 'equip a bow', a, tool('equip_unit', { unit_id: archer.id, weapon: 'bow' })); r.equal('the bow left the stock', a.land().stock.bow ?? 0, 0); r.equal('... and is in his hands, for both players', [a, b].map((p) => unit(p, archer.id).weapon), ['bow', 'bow']);
  a.must(move([archer], post)); a.must(move([runner, third], { x: a.origin.x + 4, z: a.origin.z + 4 }));
  // the intruder has cut some wood of his own, and comes with it
  b.must(order([victim], { node_id: tree.id, type: 'gather' })); w.run(60, () => (unit(b, victim.id).carry.wood ?? 0) >= 4); b.must(move([victim], { x: post.x + 4, z: post.z })); let load = {}, near = null;
  w.run(60, () => { const v = unit(b, victim.id); if (v) { load = v.carry; if (near === null && dist(v, unit(a, archer.id)) <= UNITS.AGGRO) near = w.now; } return !v; });
  r.ok('the archer killed the intruder within 20 s', near !== null && !unit(a, victim.id) && w.now - near <= 20, { came: near, now: w.now }); r.atLeast('the intruder carried wood', load.wood ?? 0, 1);
  const kills = [a, b].map((p) => told(p, 'kill', (e) => e.unitId === victim.id).map((e) => [e.plotId, e.byPlotId])); r.equal('kill event names both lands', kills, [[[b.plot, a.plot]], [[b.plot, a.plot]]]);
  r.equal('kills counted', a.land().stats.kills, 1); r.equal('... and the loss at the other land', [b.land().stats.losses, b.land().unit_count], [1, 2]);
  r.equal('the carried wood dropped as loot', [a, b].map((p) => p.shown.loot.map((l) => l.items)), [[load], [load]]); const [heap] = a.shown.loot; if (!heap) return;
  a.must(move([runner], heap)); w.run(30, () => total(unit(a, runner.id).carry) > 0); r.equal('a settler walking over the loot picks it up', [unit(a, runner.id).carry, a.shown.loot], [load, []]);
}

function openRaid(r) {
  const w = new RulesWorld({ names: ['Alice', 'Bob'], plots: SIDE, seed: 7 }), [a, b] = w.players, had = { gold: 3, iron: 4, wood: 30 }; a.stock(had); const [thief] = b.units(), carry = UNITS.settler.carry, gold = b.stockNow.gold ?? 0;
  refused(r, 'raiding your own land is refused', b, order([thief], { plot_id: b.plot, type: 'raid' }), /cannot raid your own land/, signedOrder(b, thief, { plotId: b.plot, type: 'raid' }));
  b.must(order([thief], { plot_id: a.plot, type: 'raid' })); w.run(60, () => told(a, 'raid').length > 0 && told(b, 'raid').length > 0); const [ev] = told(a, 'raid');
  r.equal('raid event on an open stockpile', [a, b].map((p) => told(p, 'raid').map((e) => [e.fromPlotId, e.toPlotId])), Array(2).fill([[b.plot, a.plot]])); r.equal('a full load was taken', total(ev?.items), carry);
  // the best kinds first, each to its last piece
  const best = {}; let room = carry; for (const k of Object.keys(had).sort((p, q) => MATERIALS[q].tier - MATERIALS[p].tier)) { const n = Math.min(room, had[k]); if (n) best[k] = n; room -= n; } r.equal('highest tier first (gold)', ev?.items, best);
  r.equal('victim stock lost the load', a.land().stock, Object.fromEntries(Object.entries(had).map(([k, n]) => [k, n - (best[k] ?? 0)]).filter(([, n]) => n))); r.equal('both players count the goods', [a.land().stats.raided, b.land().stats.stolen], [carry, carry]);
  w.run(90, () => (b.stockNow.gold ?? 0) >= gold + had.gold); r.equal('the loot reached the thief land (gold)', b.land().stock.gold ?? 0, gold + had.gold); r.metric('openRaidItems', ev?.items);
}

function walledStockpile(r) {
  const w = new RulesWorld({ names: ['Atk', 'Def'], plots: SIDE, seed: 7 }), [atk, def] = w.players, o = def.origin, sp = def.ground.stockpile, pile = pileOf(def), corner = { x: o.x + 21, z: o.z + 21 }, sum = () => def.land().stock; def.clear();
  // nobody inside the ring while it is built
  def.must(move(def.units(), corner)); w.run(15); def.goods({ plank: 20, wood: 80 });
  const R = 2.5, L = 2 * R + 0.2, H = 1.8, T = 0.2, ring = [
    box(sp.x, 0, sp.z - R, L, H, T), box(sp.x - R, 0, sp.z, T, H, L), box(sp.x + R, 0, sp.z, T, H, L), box(sp.x - 1.6, 0, sp.z + R, 1.8, H, T), box(sp.x + 1.6, 0, sp.z + R, 1.8, H, T), box(sp.x, 0, sp.z + R, 1.6, H, T, { gate: true, material: 'plank' }),
  ];
  const placed = taken(r, 'ring of walls with a gate around the stockpile', def, tool('place_parts', { parts: ring })); if (!placed) return; const [wall] = placed.ids, before = sum();
  // the owner's way in: through the gate and nowhere else
  const [own] = def.units(), inside = (u) => Math.abs(u.x - pile.x) < R && Math.abs(u.z - pile.z) < R; let last = own, door = null; def.must(move([own], pile));
  w.run(30, () => { const u = unit(def, own.id); if (door === null && inside(u) && !inside(last)) door = [last, u]; last = u; return dist(u, pile) < 0.5; });
  r.below("owner's settler reaches the walled stockpile through the gate (distance)", +dist(unit(def, own.id), pile).toFixed(2), 1); r.ok('gate cell is open to the owner', door !== null && door[0].z > pile.z + R && Math.abs(door[1].x - pile.x) < 1, door); def.must(move([own], corner));
  // a raider gets no farther than the walls, whether he comes to raid or only to walk in
  const [raider, walker, shooter] = atk.units(); atk.must(order([raider], { plot_id: def.plot, type: 'raid' })); atk.must(move([walker], pile)); let closest = 99; w.run(60, () => { closest = Math.min(closest, ...[raider, walker].map((u) => Math.max(Math.abs(unit(def, u.id).x - pile.x), Math.abs(unit(def, u.id).z - pile.z)))); return false; });
  r.equal('no raid through the walls in 60 s', told(def, 'raid'), []); r.equal('raider state', unit(def, raider.id).state, 'blocked'); r.atLeast('raider stayed outside the ring', +closest.toFixed(2), R); r.ok('gate cell is closed to other lands', dist(unit(def, walker.id), pile) > R && dist(unit(def, walker.id), pile) < 12, unit(def, walker.id)); r.equal('walled stock untouched', sum(), before);
  // a crossbow breaks the north wall, and the raid goes through
  atk.goods({ crossbow: 1 }); atk.must(tool('equip_unit', { unit_id: shooter.id, weapon: 'crossbow' })); atk.must(move([shooter], { x: pile.x, z: pile.z - 8 })); w.run(30, () => dist(unit(atk, shooter.id), { x: pile.x, z: pile.z - 8 }) < 1);
  const hp = def.ground.parts.find((p) => p.id === wall).maxHp, from = w.now; atk.must(order([shooter], { target: { id: wall, kind: 'part', plot_id: def.plot }, type: 'attack' })); let worn = false;
  const broke = w.run(240, () => { const p = def.ground.parts.find((q) => q.id === wall); worn ||= p !== undefined && p.hp < p.maxHp; return p === undefined; }); r.metric('secondsToBreakWall', w.now - from); r.metric('wallHp', hp);
  r.ok('the crossbow broke the wall within 240 s', broke && worn, { broke, worn }); r.equal('destroyed event for the part', [def, atk].map((p) => told(p, 'destroyed').map((e) => [e.plotId, e.what, e.byPlotId])), Array(2).fill([[def.plot, 'part', atk.plot]])); r.equal('the other walls stand', def.ground.parts.map((p) => p.id), placed.ids.slice(1));
  atk.must(order([shooter], { type: 'idle' })); atk.must(order([raider], { plot_id: def.plot, type: 'raid' })); w.run(90, () => told(def, 'raid').length > 0);
  r.ok('the raid succeeds through the breach', told(def, 'raid').some((e) => e.toPlotId === def.plot && e.fromPlotId === atk.plot && total(e.items) > 0), told(def, 'raid'));
}

function truce(r) {
  const w = new RulesWorld({ names: ['Alice', 'Bob'], plots: SIDE, seed: 7 }), [a, b] = w.players, after = LAND_NUMBERS.truce, [mine, late] = b.units(), [victim] = a.units(), of = () => b.shown.plots[a.plot].truce, his = () => w.g.own(a.plot, 'stock').goods;
  r.equal('a truce begins after the seconds the rules say', after, AWAY.OFFLINE_S + TRUCE.OFFLINE_S); const before = his(), from = w.now, raid = order([mine], { plot_id: a.plot, type: 'raid' }), strike = order([mine], { target: { id: victim.id, kind: 'unit' }, type: 'attack' });
  w.away(a); w.run(after - 5); b.must(order([late], { plot_id: a.plot, type: 'raid' })); r.equal(`no truce ${after - 5} s after his page was closed`, of(), false); w.run(10, of); r.equal('truce once he was away so long', of(), true); r.ok('... to the second', Math.abs(w.now - from - after) <= 1, w.now - from);
  r.equal('truce event', told(b, 'truce').map((e) => [e.plotId, e.on]), [[a.plot, true]]);
  refused(r, 'raid on a land in truce is refused', b, raid, /in truce/, signedOrder(b, mine, { plotId: a.plot, type: 'raid' })); refused(r, 'attacking a unit of a land in truce is refused', b, strike, /protected by truce/, signedOrder(b, mine, { target: { id: victim.id, kind: 'unit', plotId: a.plot }, type: 'attack' }));
  // nor does a raider who was sent before it began and arrives after
  w.run(45, () => unit(b, late.id).order.type !== 'raid'); r.equal('a raider on his way when the truce began turns back with nothing', [unit(b, late.id).order.type === 'raid', unit(b, late.id).carry, told(b, 'raid')], [false, {}, []]);
  // one who stands at the stockpile finds nothing to take either
  b.must(move([mine], pileOf(a))); w.run(20); r.below('an enemy stands at the stockpile of the land in truce (distance)', +dist(unit(b, mine.id), pileOf(a)).toFixed(1), 3); refused(r, '... and may not raid it from there', b, raid, /in truce/, signedOrder(b, mine, { plotId: a.plot, type: 'raid' }));
  r.equal('stock of the land in truce untouched', his(), before); r.equal('its people are unhurt', b.shown.units.get(victim.id)?.hp, UNITS.settler.hp);
  w.back(a); w.run(5, () => !of()); r.equal('its owner back at his page ends the truce', of(), false); r.equal('... which is told', told(b, 'truce').map((e) => e.on), [true, false]); w.run(20); r.equal('nothing asked for in the truce is taken after it', told(b, 'raid'), []); taken(r, 'and then it can be raided', b, raid);
}

export async function run() {
  const r = new Report(); for (const part of [soldierAndLoot, openRaid, walledStockpile, truce]) { try { part(r); } catch (e) { r.ok(`${part.name} ran to its end`, false, String(e.stack ?? e).slice(0, 600)); } } return r.result();
}
