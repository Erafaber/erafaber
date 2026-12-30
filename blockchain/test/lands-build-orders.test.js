// Orders to build (blockchain/CONTRACT.md row 11a), in the box: decided on what stands now and not on the block before; who may give them; what one costs, beside the turn of its block;
// what a land under attack still does; what nobody may gain by them; numbers used once; and that the checks of lands-build.test.js see faults put there on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { BUILD_TEXTS, DESIGNS, Pair, blows, crowded, crowds, dice, drawnPart, falling, gameWorld, overlapped, settling, struck, tall, village } from './lands-build.js';
import { besieged, goodsOf, sent, tell, withFault } from './lands-war.js';
import { refusal } from './tape.js';
import { frameOf } from '../game/load.js';
import { STATIONS, NODES, START, UNITS, PART } from '../game/rules.js';

const J = JSON.stringify, slab = (x, y, z, sx, sy, sz, material = 'stone', more = {}) => ({ shape: 'box', material, x, y, z, sx, sy, sz, ...more });
const RICH = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'food', 'rope'].map((k) => [k, 5000]));
/** A turn of these lands in this block: only a land whose owner is at play gives its orders more than the smaller part of its fuel. */
const awake = (g, plots) => { for (const p of plots) assert.equal(g.turn(p).ending, 0); };
/** One land and what stands on it, its nodes but the pond taken away; another beside it. */
function open(n = 2, stock = RICH) {
  const w = gameWorld(5, n, { stock }), W = w.world; for (const nd of [...W.nodes.values()]) if (w.plots.includes(nd.plotId) && nd.type !== 'pond') W.nodes.delete(nd.id); W._rebuildNodeNav();
  const P = new Pair(w); awake(P.g, w.plots); P.g.block(); return { P, g: P.g, W, p: w.plots[0], q: w.plots[1] };
}
const ok = (r) => { assert.equal(r.ending, 0, `${r.text} (line ${r.line})`); return r.result; }, no = (r, why) => { assert.notEqual(r.ending, 0, 'taken: ' + J(r.result)); assert.match(r.text, why); return r; };
const alive = (g, p) => g.own(p, 'parts').map((a, i) => [i, a[0], a[7]]).filter((a) => a[2] > 0);
const goods = (g, p) => ({ ...g.own(p, 'stock').goods }), many = (bag) => Object.values(bag).reduce((a, b) => a + b, 0);

test('several orders of one block are decided each on what the ones before it left, though a reading sees the last block', () => {
  const { g, p } = open(1), first = ok(g.build(p, { type: 'place', parts: [slab(5, 0, 5, 2, 2, 2)] }));
  // on the part of this block; a station in it; what it cost is gone
  const top = ok(g.build(p, { type: 'place', parts: [slab(5, 2, 5, 1, 1, 1)] }));
  no(g.build(p, { type: 'station', kind: 'well', x: 5, z: 5, rot: 0 }), new RegExp('on part ' + first.ids[0].replace('.', '\\.')));
  const spot = (id) => [g.own(p, 'parts').findIndex((a) => a[0] === id), id];
  const down = ok(g.build(p, { type: 'remove', parts: [spot(first.ids[0])] })); assert.equal(down.fell, 1); assert.equal(alive(g, p).length, 0); assert.ok(top.ids.length === 1);
  no(g.build(p, { type: 'place', parts: [slab(5, 2, 5, 1, 1, 1)] }), /part 0: .*(hold|support)/);
  ok(g.build(p, { type: 'station', kind: 'well', x: 5, z: 5, rot: 0 }));
  no(g.build(p, { type: 'remove', parts: [[0, first.ids[0]]] }), /part/);
  // a crafted thing and an armed unit of the same block are seen too
  g.put(p, 'stock', { goods: { ...RICH, bow: 1 }, room: 100000 }); const u = g.own(p, 'units')[0]; ok(g.equip(p, u.id, 'bow')); ok(g.build(p, { type: 'dismiss', id: u.id }));
  assert.equal(goods(g, p).bow, 1); no(g.build(p, { type: 'dismiss', id: u.id }), /not one of your units/);
  // the turn after it in the same block goes on from there
  const r = g.turn(p); assert.equal(r.ending, 0, r.text); assert.ok(r.result.ticks >= 1);
});

test('only the owner builds; an enemy may ask for the land\'s turn between two of its orders, and nothing is decided on a land before that turn', () => {
  const { g, W, P, p, q } = open(2), foe = g.owners.get(q), spot = { type: 'place', parts: [slab(6, 0, 6, 3, 2, 0.4)] };
  no(g.build(p, spot, foe), /owner|participant|may not|only/); no(g.build(p, spot, 'f'.repeat(64)), /owner|participant|may not|only/);
  const u = [...W.units.values()].find((v) => v.plotId === q); g.put(q, 'units', g.own(q, 'units').map((v, i) => (i ? v : { ...v, ...(() => { const f = frameOf(g.num, p), h = frameOf(g.num, q); return { x: f.x + 180000 - h.x, z: f.z + 180000 - h.z }; })() })));
  g.block(); ok(g.build(p, spot)); const t = g.turn(p, {}, foe); assert.equal(t.ending, 0, t.text); assert.equal(u.plotId, q);
  const second = g.build(p, { type: 'place', parts: [slab(6, 2, 6, 3, 1, 0.4)] }); assert.equal(second.ending, 0, second.text);
  g.block(); ok(g.build(p, { type: 'place', parts: [slab(6, 3, 6, 3, 1, 0.4)] })); assert.equal(alive(g, p).length, 3); assert.equal(P.g, g);
  // on the raider itself nothing is placed: a land sees it once its owner's turn has said where it stands
  assert.equal(g.turn(q).ending, 0); g.block(); const back = g.own(q, 'units')[0], f = frameOf(g.num, p), h = frameOf(g.num, q);
  const here = { x: (back.x + h.x - f.x - g.num.world.wild) / 1e4, z: (back.z + h.z - f.z - g.num.world.wild) / 1e4 }; assert.ok(here.x > 1 && here.x < 23 && here.z > 1 && here.z < 23, J(here));
  no(g.build(p, { type: 'place', parts: [slab(here.x, 0, here.z, 1, 2, 1)] }), /not yours/);
});

test('a blow on its way hits nothing new: the part it was for is gone, and another stands where it stood under another number', () => {
  const { g, p, q } = open(2), id = ok(g.build(p, { type: 'place', parts: [slab(6, 0, 6, 3, 2, 0.4)] })).ids[0]; g.block();
  ok(g.build(p, { type: 'remove', parts: [[0, id]] })); for (let i = 0; i < 6 && falling(g, p); i++) { g.turn(p); g.block(); }
  const now = ok(g.build(p, { type: 'place', parts: [slab(6, 0, 6, 3, 2, 0.4)] })).ids[0]; assert.notEqual(now, id); g.block(); const before = alive(g, p)[0], place = before[0];
  assert.equal(tell(g, p, g.name(q), [[1, id, 'x', 4, 5, g.height, place]]).ending, 0); assert.deepEqual(alive(g, p)[0], before);
  assert.equal(tell(g, p, g.name(q), [[1, now, 'x', 4, 1, g.height, place]], 2).ending, 0); assert.ok(alive(g, p).length === 0 || alive(g, p)[0][2] < before[2]);
  // the same with a station and a unit
  const s = ok(g.build(p, { type: 'station', kind: 'sign', x: 15, z: 5, rot: 0, text: 'one' })).id; ok(g.build(p, { type: 'unstation', id: s })); const s2 = ok(g.build(p, { type: 'station', kind: 'sign', x: 15, z: 5, rot: 0, text: 'two' })).id; g.block();
  const hp = g.own(p, 'stations').find((e) => e.id === s2).hp; assert.equal(tell(g, p, g.name(q), [[2, s, 'x', 4, 5, g.height, 0]], 3).ending, 0); assert.equal(g.own(p, 'stations').find((e) => e.id === s2).hp, hp);
});

test('who was sent at a part or a unit that its owner takes away stands idle again, and its blows find nothing', () => {
  const { g, p, q } = open(2), id = ok(g.build(p, { type: 'place', parts: [slab(6, 0, 6, 3, 2, 0.4)] })).ids[0], dog = ok(g.build(p, { type: 'recruit', kind: 'animal' })).id; g.block();
  const [a, b] = g.own(q, 'units').map((u) => u.id); sent(g, q, [a], { type: 'attack', target: { kind: 'part', id, plotId: p } }); sent(g, q, [b], { type: 'attack', target: { kind: 'unit', id: dog, plotId: p } });
  for (let i = 0; i < 5; i++) assert.equal(g.tick().ending, 0);
  ok(g.build(p, { type: 'remove', parts: [[0, id]] })); ok(g.build(p, { type: 'dismiss', id: dog }));
  for (let i = 0; i < 40; i++) { const r = g.tick(); assert.equal(r.ending, 0, r.text); }
  assert.deepEqual(g.own(q, 'units').filter((u) => u.id === a || u.id === b).map((u) => u.order.type), ['idle', 'idle']);
});

test('a blow on a unit, by a message of the same block, stays when the owner then orders to build: the dead stays dead, its goods are counted once, and the hurt keeps what it lost', () => {
  for (const order of ['recruit', 'dismiss', 'place']) for (const kills of [true, false]) assert.deepEqual(struck(order, kills).bad, [], `${order}, ${kills ? 'killed' : 'hurt'}`);
});

test('ground under many parts at once is cleared whatever a row of it costs: 40 and 60 gates one through the other, by the owner\'s turns; walls and turned floors on a lost part, by messages alone', () => {
  for (const [how, n, wide, blocks] of [['order', 40, false, 6], ['order', 60, false, 8], ['alone', 5, false, 14], ['alone', 9, false, 20], ['alone', 4, true, 90]]) {
    const r = overlapped(how, n, { wide }), what = `${how} ${n}: ${J(r)}`; assert.deepEqual(r.bad, [], what); assert.ok(r.blocks <= blocks && r.still <= 2 && r.most < (how === 'alone' ? 24000 : 240000), what);
  }
});

test('what a blow left hanging on a silent land falls though the attackers went home and no message comes: anybody may ask for it, piece by piece, and gets nothing else', () => {
  const { w, P: p, Q: q } = tall('tower'), P = new Pair(w), g = P.g, W = w.world, foe = g.owners.get(q), stand = () => alive(g, p).length, all = () => J([goodsOf(g), g.own(p, 'units'), g.own(p, 'pace'), g.own(p, 'turn').t]);
  no(g.collapse(p, foe), /nothing falls/); W._damagePart(p, W.plots[p].parts[0], 1e9, q);
  // the attacker's blow, its unit called home; the owner's land stands still for longer than the truce waits
  assert.equal(tell(g, p, g.name(q), [[1, alive(g, p)[0][1], 'x', 4, 1000, g.height, 0]]).ending, 0); for (let i = 0; i < 150; i++) { g.block(); assert.equal(g.turn(q).ending, 0); }
  assert.ok(stand() > 100 && settling(g, p)); no(g.turn(p, {}, foe), /participant/); const before = all(); let n = 0;
  while (falling(g, p) && n < 20) { g.block(); const r = g.collapse(p, n % 2 ? foe : 'f'.repeat(64)); assert.equal(r.ending, 0, r.text); assert.ok(r.fuel < 100000, 'fuel ' + r.fuel); n++; }
  assert.ok(n <= 8, n + ' blocks'); assert.equal(stand(), 0); assert.deepEqual(P.differs(p), []); assert.equal(all(), before, 'goods, units or time of the land changed'); no(g.collapse(p, foe), /nothing falls/);
  // two in one block, and one beside the owner's own turn and order, take nothing from them
  const T = open(2), id = ok(T.g.build(T.p, { type: 'place', parts: Array.from({ length: 40 }, (_, k) => slab(5, k * 0.1, 5, 1, 0.1, 1)) })).ids[0]; T.g.turn(T.p); T.g.block();
  assert.equal(tell(T.g, T.p, T.g.name(T.q), [[1, id, 'x', 4, 1000, T.g.height, 0]]).ending, 0); T.g.block(); ok(T.g.collapse(T.p, T.g.owners.get(T.q))); T.g.collapse(T.p, T.g.owners.get(T.q));
  const t = ok(T.g.turn(T.p)); assert.equal(t.ticks, 1); ok(T.g.build(T.p, { type: 'station', kind: 'sign', x: 18, z: 5, rot: 0 }));
});

test('the dry run of a removal promises what the storage has room for, and no more', () => {
  for (const free of [0, 2, 1000]) {
    const { g, p } = open(1), made = ok(g.build(p, { type: 'place', parts: [slab(5, 0, 5, 2, 1, 2)] })), had = goods(g, p), back = Math.floor(made.cost.stone / 2); assert.ok(back > 2); g.turn(p); g.block();
    g.put(p, 'stock', { goods: had, room: many(had) + free }); g.block(); const o = { type: 'remove', parts: [[0, made.ids[0]]] }, plan = ok(g.plan(p, o)).goods, r = ok(g.build(p, o));
    assert.deepEqual(plan, free ? { stone: Math.min(free, back) } : {}, 'room for ' + free); assert.deepEqual(r.goods || {}, plan); assert.equal(r.settled, true); assert.equal(many(goods(g, p)), many(had) + Math.min(free, back));
  }
});

test('building and taking down in a loop makes no goods, whatever the sizes, in one order or in many', () => {
  const { g, p } = open(1), roll = dice(4); let have = many(goods(g, p)), start = have;
  for (let i = 0; i < 60; i++) {
    g.block(); const parts = Array.from({ length: 1 + roll(6) }, () => ({ ...drawnPart(roll), y: 0, sy: 0.1 + roll(20) / 100 })), r = g.build(p, { type: 'place', parts }); if (r.ending) continue;
    const list = r.result.ids.map((id) => [g.own(p, 'parts').findIndex((a) => a[0] === id), id]); for (const l of i % 2 ? [list] : list.map((e) => [e])) { const d = g.build(p, { type: 'remove', parts: l }); if (d.ending) { assert.match(d.text, /used what they may/); g.block(); ok(g.build(p, { type: 'remove', parts: l })); } }
    const now = many(goods(g, p)); assert.ok(now <= have, `${have} -> ${now}`); have = now; g.turn(p);
  }
  assert.ok(start - have > 20, 'nothing was built'); have = many(goods(g, p));
  for (let i = 0; i < 12; i++) { g.block(); const s = ok(g.build(p, { type: 'station', kind: 'bed', x: 4, z: 4, rot: 0 })); ok(g.build(p, { type: 'unstation', id: s.id })); const u = g.build(p, { type: 'recruit', kind: 'animal' }); if (!u.ending) ok(g.build(p, { type: 'dismiss', id: u.result.id })); const now = many(goods(g, p)); assert.ok(now < have); have = now; }
});

test('numbers are used once, whatever was taken away, and end below 1,048,576 for what the draw counts', () => {
  const { g, p } = open(1), seen = new Set();
  for (let i = 0; i < 25; i++) {
    g.turn(p); g.block(); const l = [...ok(g.build(p, { type: 'place', parts: [slab(5, 0, 5, 1, 1, 1)] })).ids, ok(g.build(p, { type: 'station', kind: 'sign', x: 18, z: 5, rot: 0 })).id, ok(g.build(p, { type: 'plant', kind: 'bush', x: 18, z: 18 })).id, ok(g.build(p, { type: 'recruit', kind: 'animal' })).id];
    for (const id of l) { assert.ok(!seen.has(id), id); seen.add(id); assert.ok(id.slice(1).startsWith(p + '.'), id); }
    ok(g.build(p, { type: 'remove', parts: [[g.own(p, 'parts').findIndex((a) => a[0] === l[0]), l[0]]] })); ok(g.build(p, { type: 'unstation', id: l[1] })); g.turn(p); g.block(); ok(g.build(p, { type: 'unplant', id: l[2] })); ok(g.build(p, { type: 'dismiss', id: l[3] }));
  }
  g.put(p, 'made', { ...g.own(p, 'made'), n: 1048574 }); g.turn(p); g.block(); ok(g.build(p, { type: 'recruit', kind: 'animal' })); no(g.build(p, { type: 'recruit', kind: 'animal' }), /as many units/);
});

test('a land without a settler has one after 60 s of its own ticks, in quiet turns too, none while it stands still, where its number and nobody\'s choice puts it', () => {
  const { g, p } = open(1); for (const u of g.own(p, 'units')) { g.block(); ok(g.build(p, { type: 'dismiss', id: u.id })); }
  assert.equal(g.own(p, 'units').length, 0); let ticks = 0;
  for (let i = 0; i < 3; i++) { g.block(); ticks += ok(g.turn(p)).ticks; } for (let i = 0; i < 700; i++) g.block();
  const after = UNITS.WANDERER_S * 10; assert.equal(g.own(p, 'units').length, 0, 'it came while the land stood still');
  while (g.own(p, 'units').length === 0 && ticks < after + 700) { g.block(); const n = ok(g.turn(p)).ticks; ticks += n; }
  assert.ok(ticks >= after && ticks <= after + 10, 'after ' + ticks); const [u] = g.own(p, 'units'); assert.equal(u.kind, 'settler'); assert.match(u.id, new RegExp(`^u${p}\\.`));
  for (let i = 0; i < 700; i++) { g.block(); g.turn(p); } assert.equal(g.own(p, 'units').length, 1);
});

test('a sapling stands in nobody\'s way until it has grown, after the time of its kind, and then it does; what stands there by then stays', () => {
  const { g, p } = open(1), id = ok(g.build(p, { type: 'plant', kind: 'tree', x: 5.25, z: 5.25 })).id, solid = () => J(g.pairs(p).filter(([k, v]) => k.startsWith('grid/') && /[1-9]/.test(v))), before = solid(); assert.equal(g.own(p, 'nodes')[id].amount, 0); let ticks = 0;
  while (g.own(p, 'nodes')[id].sown !== 2 && solid() === before && ticks < NODES.tree.regrowS * 10 + 100) { g.block(); ticks += ok(g.turn(p)).ticks; } assert.ok(Math.abs(ticks - NODES.tree.regrowS * 10) <= 10, 'after ' + ticks);
  assert.notEqual(solid(), before, 'a grown tree is in the way'); ok(g.build(p, { type: 'unplant', id })); assert.equal(solid(), before);
});

test('the most of each kind, the last water, and the texts of what is refused', () => {
  const { g, p } = open(1); g.put(p, 'stock', { goods: Object.fromEntries(Object.keys(RICH).map((k) => [k, 90000])), room: 2000000 }); const spots = []; for (let x = 1; x < 23; x += 2.2) for (let z = 1; z < 23; z += 2.2) spots.push([+x.toFixed(1), +z.toFixed(1)]);
  for (const [kind, s] of Object.entries(STATIONS)) { let n = g.own(p, 'stations').filter((e) => e.type === kind).length; for (const [x, z] of spots) { if (n >= s.max) break; g.block(); if (g.build(p, { type: 'station', kind, x, z, rot: 0 }).ending === 0) n++; } assert.equal(n, s.max, kind); g.block(); no(g.build(p, { type: 'station', kind, x: 1, z: 1, rot: 0 }), /the most|has \d+/); }
  let nodes = Object.keys(g.own(p, 'nodes')).length; for (let i = 0; i < 4000 && nodes < START.MAX_NODES_PER_PLOT; i++) { g.block(); if (g.build(p, { type: 'plant', kind: i % 2 ? 'tree' : 'bush', x: 0.6 + (i % 57) * 0.4, z: 0.6 + Math.floor(i / 57) * 0.4 }).ending === 0) nodes++; }
  assert.equal(nodes, START.MAX_NODES_PER_PLOT, 'nodes: ' + nodes); while (g.own(p, 'units').length < UNITS.MAX_PER_LAND) { g.block(); ok(g.build(p, { type: 'recruit', kind: 'animal' })); }
  // the largest land the game allows still has the least of a turn, and the least of one with little fuel
  const l = g.own(p, 'land'), s = { nodes: l.nodes, stations: l.stations, units: 12, water: l.water.length }; assert.equal(l.stations, Object.values(STATIONS).reduce((n, e) => n + e.max, 0)); assert.equal(l.nodes, START.MAX_NODES_PER_PLOT);
  assert.ok(g.call(g.name(p), 'floor', s, 'anyone').result <= 240000 && g.call(g.name(p), 'bare', s, 'anyone').result <= 119000); let low = 9; for (let i = 0; i < 30; i++) low = Math.min(low, g.tick().runs?.length ?? 9); assert.ok(low >= 1);
  // water: the pond may go while a well is there, the last well not
  const pond = Object.entries(g.own(p, 'nodes')).find(([, n]) => n.kind === 'pond' && n.own); if (pond) { g.block(); ok(g.build(p, { type: 'unplant', id: pond[0] })); }
  const wells = g.own(p, 'stations').filter((e) => e.type === 'well'); for (const [i, w] of wells.entries()) { g.block(); const r = g.build(p, { type: 'unstation', id: w.id }); if (i < wells.length - 1) ok(r); else no(r, /water/); }
});

test('the dearest orders: 25 parts on a land of 575, what falls, stations and units, all within what one block has beside a turn', (t) => {
  // the densest rubble a land can hold, part upon part by chance: five more at once are always taken
  for (const seed of [5, 6, 7, 8]) { const c = crowded(seed, PART.MAX_PER_PLOT - 25), C = new Pair(c.w), five = [], own = c.w.world.plots[c.P].ownerId; for (let i = 0; i < 60000 && five.length < 5; i++) { const q = drawnPart(c.at); try { c.w.world.placeParts(own, [q], { dryRun: true }); five.push(q); } catch (e) { refusal(e); /* not there */ } } awake(C.g, [c.P]); C.g.block(); const five5 = C.g.build(c.P, { type: 'place', parts: five }); assert.equal(five5.ending, 0, five5.text); }
  const { w, P: p, at: roll, more: parts } = village(1, PART.MAX_PER_PLOT - 25), P = new Pair(w), g = P.g, most = {}, n0 = w.world.plots[p].parts.length; assert.ok(n0 >= 570 && parts.length === 25, n0 + ' ' + parts.length);
  awake(g, [p]); g.block(); const r = P.give(p, { type: 'place', parts }); assert.ok(!r.here.refused, J(r.here)); assert.equal(r.here.placed, 25); most.place = r.run.fuel; assert.ok(r.run.fuel < 251000);
  const turn = g.turn(p); assert.equal(turn.ending, 0, turn.text); assert.ok(turn.result.ticks >= 1 && r.run.fuel + turn.fuel <= 500000, `${r.run.fuel} + ${turn.fuel}`); most.turn = turn.fuel;
  // the most parts of one order taken down at once: how long till all of it is settled, and what the turns of that time cost
  // (in the village of 560 the limit of 2,000 looks is met: a part of the 92 that fall there stands in the game, README.md "What falls")
  for (const [name, c, blocks, more] of [['village of 560', village(1, 560, 0), 25, 1], ['village of 300', village(1, 300, 0), 15, 0], ['crowded', crowded(5, 540), 16, 0]]) {
    const C = new Pair(c.w), G = C.g, own = c.w.world.plots[c.P].parts, some = new Set(); while (some.size < 60) some.add(own[c.at(own.length)].id); awake(G, [c.P]); G.block();
    const e = C.give(c.P, { type: 'remove', ids: [...some] }); assert.ok(!e.here.refused, J(e.here)); assert.equal(e.here.settled, false); let n = 0, dear = 0; for (; falling(G, c.P) && n < 60; n++) { const r = G.turn(c.P); assert.equal(r.ending, 0, r.text); dear = Math.max(dear, r.fuel); if (n) assert.ok(r.result.ticks >= 1, `${name}, turn ${n}: no tick`); G.block(); }
    t.diagnostic(J({ name, blocks: n, order: e.run.fuel, turn: dear })); assert.ok(n <= blocks && e.run.fuel < 251000 && dear < 240000, `${n} blocks`);
    const d = C.differs(c.P), fell = d.filter((x) => /^part \S+: null, in the game \[/.test(x)); assert.ok(fell.length <= more && d.length === fell.length, J(d));
  }
  // all together in one block: what is over is refused and costs little. (An order refused for another reason leaves no trace, its fuel is the owner's to lose.)
  g.block(); let used = 0, refused = 0; for (let i = 0; i < 60; i++) { const l = alive(g, p), e = g.build(p, { type: 'remove', parts: [l[roll(l.length)].slice(0, 2)] }); if (!e.ending) used += e.fuel; if (e.ending && /used what they may/.test(e.text)) { refused++; most.refused = Math.max(most.refused || 0, e.fuel); } }
  t.diagnostic(J({ parts: n0, most, used, refused })); assert.ok(refused > 0 && most.refused < 20000 && used < 262000, J({ most, used, refused })); const last = g.turn(p); assert.equal(last.ending, 0, last.text); assert.ok(last.result.ticks >= 1);
});

test('a land besieged by 60 whose owner builds and takes down in every block does whole ticks as one whose owner does nothing', (t) => {
  const run = (build) => {
    const { g, V, plots } = besieged({ n: 12, some: [6, 7, 8, 11, 12, 13] }), aim = g.own(V, 'units').map((u) => u.id), roll = dice(3); g.put(V, 'stock', { goods: { ...RICH }, room: 100000 });
    for (const p of plots) g.own(p, 'units').forEach((u, i) => sent(g, p, [u.id], { type: 'attack', target: { kind: 'unit', id: aim[(p + i) % aim.length], plotId: V } }));
    const out = { ticks: [], built: 0, refused: 0, most: 0, order: 0 };
    for (let b = 0; b < 25; b++) {
      g.block(); if (build) for (let k = 0; k < 3; k++) { const l = alive(g, V), o = k === 1 && l.length ? { type: 'remove', parts: [l[roll(l.length)].slice(0, 2)] } : { type: 'place', parts: DESIGNS.house(2 + roll(200) / 10, 2 + roll(200) / 10) }, r = g.build(V, o); out.order = Math.max(out.order, r.fuel); if (r.ending) out.refused++; else out.built++; }
      for (const p of [V, ...plots]) { const r = g.turn(p); assert.equal(r.ending, 0, `land ${p}: ${r.text} (line ${r.line})`); if (p === V) { out.ticks.push(r.result.ticks); out.most = Math.max(out.most, r.fuel); } }
    }
    return out;
  };
  const idle = run(false), busy = run(true); t.diagnostic(J({ idle, busy })); assert.ok(busy.built > 10, J(busy)); assert.ok(busy.ticks.every((n) => n >= 1), J(busy.ticks)); assert.equal(idle.ticks.length, busy.ticks.length);
});

test('blows and what falls in the same messages, on a silent land: no message runs out of fuel, whatever the blow and the call cost; nothing that is to fall is forgotten; and a fall waits behind blows for a few messages, never for good', { timeout: 60000 }, async (t) => {
  const run = async (seeds, texts = BUILD_TEXTS) => { const l = await runJobs(new URL('./lands-build-jobs.mjs', import.meta.url), seeds.map((seed) => ({ run: 'pelted', args: [seed, { texts }] }))), of = (k) => l.map((r) => r[k]), sum = (k) => of(k).reduce((a, n) => a + n, 0); return { bad: l.flatMap((r) => r.bad), most: Math.max(...of('most')), still: Math.max(...of('still')), lost: sum('lost'), fell: sum('fell'), total: sum('total') }; };
  const r = await run([1, 2, 3, 4, 5, 6, 7, 8, 13, 20, 32, 40, 44, 45, 46, 57]); t.diagnostic(J(r)); assert.deepEqual([r.bad, r.lost], [[], 0]); assert.ok(r.most <= 23100 && r.still <= 6 && r.fell > 500 && r.total > 600, J(r));
  const with1 = (a, b, of = 'land') => ({ ...BUILD_TEXTS, [of]: withFault(a, b, of)[of] });
  // the fuel of the call itself not counted; a first piece that asks for no fuel; a request forgotten when a blow comes after the fall in one message; a fall put off that goes behind the blows
  assert.ok((await run([1, 2], with1('L.stop = x.stop; L.out = 4400;', 'L.stop = x.stop - 5000; L.out = 4400;', 'build'))).bad.length > 0);
  assert.ok((await run([32, 44], with1('if left(L) < need { break; } h = i / 100;', 'h = i / 100;', 'build'))).bad.length > 0);
  assert.ok((await run([13, 20, 40], with1('if w.b.fallen { w.b.falling = len(thingOr(w, "fall", {})) > 0; return; }', 'if w.b.fallen { return; }'))).lost > 0);
  assert.ok((await run([1, 2, 3], with1('if w.b.fallen { push(left, f); } else { w.due = [f]; for o in left { push(w.due, o); } }', 'push(left, f);'))).still > 20);
});

test('faults put there on purpose are seen: a cycle left standing, a cell not cleared, a refund a unit too high, a number used twice, an order decided on the block before', { timeout: 60000 }, async () => {
  const bad = async (text, list) => { const l = await runJobs(new URL('./lands-build-jobs.mjs', import.meta.url), list.map(([run, ...a]) => ({ run, args: [...a.slice(0, -1), { ...a.at(-1), texts: text }] }))).catch((e) => [{ bad: [String(e)] }]); return l.flatMap((r) => r.bad); };
  const orders = [['crowds', 100, { n: 300 }], ['crowds', 103, { n: 300, kinds: 'all' }]], fault = (a, b, of = 'build') => withFault(a, b, of);
  const list = [
    ['what is in doubt stands', fault('F.at = 3; F.low = 0; F.y = -1; F.base = list(13, 0); F.by = list(13, 0); return true;', 'F.at = 3; F.set = list(13, 0); F.low = 0; F.y = -1; F.base = list(13, 0); F.by = list(13, 0); return true;'), [['blows', 50, { n: 60 }]]],
    ['a cell not cleared', fault('for k0, m0 in L.marks { paint(L, k0); } L.marks = {}; return true;', 'let some = false; for k0, m0 in L.marks { if some { paint(L, k0); } some = true; } L.marks = {}; return true;'), orders],
    ['a cell not cleared where it goes a few rows at a time', fault('for cz in range(L.from, L.to + 1) {\n    let k = join([cz], "");\n    if has(L.marks, k) {\n', 'for cz in range(L.from + 1, L.to + 1) {\n    let k = join([cz], "");\n    if has(L.marks, k) {\n'), [['overlapped', 'alone', 5, {}]]],
    // a row that must be paid for whole, by a piece that never has as much
    ['ground that is never cleared', fault('if n > 0 { m[1] = min(e, m[0] + n - 1);', 'if n > 700 { m[1] = min(e, m[0] + n - 1);'), [['overlapped', 'order', 40, {}]]],
    ['the same, by messages alone', fault('if n > 0 { m[1] = min(e, m[0] + n - 1);', 'if n > 90 { m[1] = min(e, m[0] + n - 1);'), [['overlapped', 'alone', 5, {}]]],
    ['a plan that promises more than there is room for', fault('r.goods = give(L, L.due); keep(L, F);', 'if L.dry { r.goods = L.due; } else { r.goods = give(L, L.due); } keep(L, F);'), orders],
    ['a blow on a unit that the block\'s next order does not see', withFault(' w.b.keys.seen = 1;', ''), [['struck', 'recruit', true, {}]]],
    ['a refund a unit too high', fault('if n > 0 { out[k] = n; } } return out; }\nfn told', 'if n > 0 { out[k] = n + 1; } } return out; }\nfn told'), orders],
    ['a number used twice', fault('m[what] = m[what] + 1; put(L, "made", m, 200);', 'm[what] = m[what] + 1;', 'works'), [['crowds', 103, { n: 300, kinds: 'all' }]]],
  ];
  for (const [what, text, runs] of list) assert.ok((await bad(text, runs)).length > 0, what);
  assert.deepEqual(await bad(BUILD_TEXTS, [...orders, ['blows', 50, { n: 60 }], ['overlapped', 'order', 40, {}], ['overlapped', 'alone', 5, {}], ['struck', 'recruit', true, {}]]), []);
});
