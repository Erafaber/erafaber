// What the numbers of the World are for (game/rules.js): that a door is no cheap wall, that a thin wall is weak and yet no paper, that a ballista keeps a thief away, that a new land has room, that
// lands are told apart by their colour. The other tests hold the lands to the numbers; these hold the numbers to what a player must find. What a part costs, how much it stands and how long it takes
// to break is asked of a World at play, not worked out here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../game/game-rules.js';
import { CONFIG, CRATER_PLOT, LAND_COLORS, PART, START, STORAGE, UNITS, WEAPONS } from '../game/rules.js';
import { Table, seated, youngWorld } from './lands-seat.js';
import { newcomer } from './lands-claims.js';

const tool = (name, args = {}) => ({ args, tool: name });
/** A call of seat s and its answer, which must be yes. */
const done = (T, s, what) => { const id = T.call(s, what); if (!s.had.has(id)) T.settle(); const a = s.had.get(id); assert.ok(a.ok, `${JSON.stringify(what)}: ${a.error}`); return a.result; };
/** Two lands with goods and nothing on the ground of the first but its settlers. */
function yard(seed = 5) { const T = seated(seed, 2), [a, b] = T.seats; for (const n of [...a.seat.page.world.nodes(a.seat.page.plot).values()]) if (n.plotId === a.seat.page.plot && n.type !== 'pond') done(T, a, tool('remove_node', { node_id: n.id })); return { T, a, b }; }
/** A free spot for a part of this size on the bare land of seat s. */
function clear(s, { sx, sz }) {
  const V = s.seat.page.world, p = s.seat.page.plot, o = V.origin(p), taken = [[12, 12, 1.5, 1.5], ...[...V.nodes(p).values()].filter((n) => n.plotId === p).map((n) => [n.x - o.x, n.z - o.z, 2, 2]), ...V.parts(p).map((q) => [q.x, q.z, q.sx / 2, q.sz / 2])];
  for (let z = sz / 2 + 0.2; z < 24 - sz / 2; z += 0.5) for (let x = sx / 2 + 0.2; x < 24 - sx / 2; x += 0.5) if (taken.every(([a, b, w, d]) => Math.abs(a - x) > w + sx / 2 + 0.3 || Math.abs(b - z) > d + sz / 2 + 0.3)) return { x, z };
  throw new Error('no room for it');
}
/** Places one part and says what it cost and how much it stands. */
function built({ T, a }, part) { const at = { y: 0, ...part, ...clear(a, part) }, r = done(T, a, tool('place_parts', { parts: [at] })), q = a.seat.page.world.parts(a.seat.page.plot).find((x) => x.id === r.ids[0]); assert.equal(q.hp, q.maxHp); return { cost: r.cost[part.material], hp: q.maxHp, id: q.id, part: q }; }

test('a gate is not stronger per material spent than a plain wall', () => {
  const Y = yard(); let dearer = 0;
  for (const size of [{ sx: 5.2, sy: 1.8, sz: 0.2 }, { sx: 6, sy: 4, sz: 0.1 }, { sx: 1, sy: 2, sz: 0.3 }]) {
    const wall = built(Y, { material: 'wood', shape: 'box', ...size }), gate = built(Y, { gate: true, material: 'wood', shape: 'box', ...size });
    assert.equal(gate.cost, PART.GATE_HP_MULT * wall.cost); assert.ok(gate.hp / gate.cost <= wall.hp / wall.cost + 1e-9, JSON.stringify([size, wall, gate])); assert.ok(gate.hp > wall.hp); dearer++;
  }
  assert.equal(dearer, 3);
});

test('a thin wall stands by its area, more the thicker it is: 0.1 is much weaker than 0.5, and 0.2 is no paper', () => {
  const Y = yard(), wall = (sz, material = 'wood', size = { sx: 6, sy: 4 }) => built(Y, { material, shape: 'box', ...size, sz }), by = [0.1, 0.2, 0.3, 0.5, 1].map((t) => wall(t).hp);
  for (let i = 1; i < by.length; i++) assert.ok(by[i] > by[i - 1], 'thicker is stronger: ' + by.join(' < ')); assert.ok(by[0] <= 0.5 * by[3] && by[0] <= 0.35 * by[4], by.join());
  assert.ok(wall(0.1, 'stone').hp < wall(0.5, 'stone').hp);
  const house = wall(0.2, 'wood', { sx: 5.2, sy: 1.8 }); assert.equal(house.cost, 4); assert.ok(house.hp >= 70, 'a wall of a house stands ' + house.hp);
  assert.ok(wall(0.3, 'stone', { sx: 4, sy: 1.8 }).hp >= 110); const slab = wall(0.1, 'stone', { sx: 4, sy: 1.8 }); assert.equal(slab.cost, 2); assert.ok(slab.hp < 100, 'a slab that costs 2 stands ' + slab.hp);
});

/** Seconds (blocks) from the first blow on a part of a's to its end, by one settler of b's with this in his hands. */
function broken(Y, id, weapon) {
  const { T, a, b } = Y, V = b.seat.page.world, p = a.seat.page.plot, u = V.units(b.seat.page.plot).find((x) => x.kind === 'settler'); done(T, b, tool('equip_unit', { unit_id: u.id, weapon }));
  // nobody of the land strikes back
  for (const m of V.units(p).filter((x) => x.kind === 'settler').slice(1)) done(T, a, tool('dismiss_unit', { unit_id: m.id }));
  done(T, b, tool('order_units', { order: { target: { id, kind: 'part', plot_id: p }, type: 'attack' }, unit_ids: [u.id] })); let first = null;
  for (let i = 0; i < 400; i++) { T.block(); const q = V.parts(p).find((x) => x.id === id); if (!q) { assert.ok(first !== null || weapon, 'seen while it was struck'); return i - (first ?? i); } if (first === null && q.hp < q.maxHp) first = i; }
  throw new Error('it stands after 400 s');
}
test('a crossbow needs many bolts to break a thin wall; bare hands take long on a gate', () => {
  const bow = WEAPONS.find((w) => w.id === 'crossbow'); let Y = yard(); const wall = built(Y, { material: 'wood', shape: 'box', sx: 5.2, sy: 1.8, sz: 0.2 }), thick = built(Y, { material: 'wood', shape: 'box', sx: 5.2, sy: 1.8, sz: 0.3 });
  const bolts = (w) => Math.ceil(w.hp / (bow.damage * bow.vsParts)); assert.ok(bolts(wall) >= 6, `${bolts(wall)} bolts`); assert.ok(bolts(thick) >= 7, `${bolts(thick)} bolts`); const shooting = broken(Y, wall.id, 'crossbow'); assert.ok(shooting >= 5, `${shooting} s of shooting after the first bolt`);
  Y = yard(6); const gate = built(Y, { gate: true, material: 'plank', shape: 'box', sx: 1.6, sy: 1.8, sz: 0.2 }), hands = broken(Y, gate.id, null); assert.ok(hands >= 11, `bare hands broke the gate in ${hands} s after the first blow`);
});

test('a ballista beside the stockpile, alone, kills a single unarmed raider before he is off the land: what he laid hands on lies there for its owner', () => {
  // (a block is a second, and a bolt is felt a block after it struck: the thief who is quick has a load in his hands when the second bolt ends him)
  for (const [x, z] of [[12, 15], [15, 12], [9, 12], [12, 9]]) {
    const { T, a: home, b: thief } = yard(), V = home.seat.page.world, p = home.seat.page.plot, q = thief.seat.page.plot, [u] = V.units(q).filter((e) => e.kind === 'settler'), alive = () => V.units(q).some((e) => e.id === u.id), had = home.mirror.land.stock, theirs = thief.mirror.land.stock;
    done(T, home, tool('recruit', { kind: 'ballista', x, z })); for (const m of V.units(p).filter((e) => e.kind === 'settler')) done(T, home, tool('dismiss_unit', { unit_id: m.id })); assert.ok(V.units(p).every((e) => e.kind === 'ballista'), 'nobody else is there');
    const before = { ...home.mirror.land.stock }; done(T, thief, tool('order_units', { order: { plot_id: p, type: 'raid' }, unit_ids: [u.id] })); let i = 0; for (; i < 200 && alive(); i++) T.block(); assert.ok(i < 200, 'the raider died'); T.block(); T.block();
    const now = { ...home.mirror.land.stock }, o = V.origin(p), heaps = home.mirror.loot.filter((h) => h.x >= o.x && h.x <= o.x + GAME.land && h.z >= o.z && h.z <= o.z + GAME.land); for (const h of heaps) for (const [k, n] of Object.entries(h.items)) now[k] = (now[k] || 0) + n;
    assert.deepEqual(now, before, 'every good is in the stockpile or lies on the land'); assert.deepEqual(thief.mirror.land.stock, theirs, 'and none came to the thief\'s'); assert.ok(home.mirror.land.stats.raided <= UNITS.settler.carry, 'one load at most'); assert.ok(had);
  }
  assert.ok(UNITS.ballista.attack.damage * 2 >= UNITS.settler.hp, 'two bolts kill a settler');
});

test('a new land has room for 120 more in its stockpile, and food for its settlers', () => {
  const T = new Table(youngWorld(3), [newcomer(1)]), [a] = T.seats; T.call(a, { name: 'Ada', t: 'join' }); for (let i = 0; i < 9 && !(a.seat.page.plot !== null && T.g.begun(a.seat.page.plot)); i++) T.block(); const { cap, stock, used } = a.mirror.land;
  assert.equal(cap, STORAGE.BASE); assert.equal(used, Object.values(stock).reduce((n, v) => n + v, 0)); assert.ok(cap - used >= 120, `${cap - used} free`); assert.equal(stock.food, START.STOCK.food); assert.ok(stock.food >= 10 * a.seat.page.world.units(a.seat.page.plot).length);
});

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const hue = (c) => { const [r, g, b] = rgb(c), max = Math.max(r, g, b), d = max - Math.min(r, g, b), h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
const between = (a, b) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };
test('land colours: 24 distinct hues, none pale, neighbouring lands far apart, and each land claimed has that of its plot', () => {
  assert.equal(LAND_COLORS.length, CONFIG.GRID ** 2 - 1); for (const c of LAND_COLORS) assert.ok(Math.min(...rgb(c)) < 0.5, `${c} is too close to white`);
  LAND_COLORS.forEach((c, i) => LAND_COLORS.slice(i + 1).forEach((d) => assert.ok(between(c, d) >= 10, `${c} and ${d} have nearly the same hue`)));
  // as the World gives them: every plot claimed
  const T = new Table(youngWorld(3), Array.from({ length: 24 }, (_, i) => newcomer(i + 1))); T.seats.forEach((s, i) => T.call(s, { name: 'Player ' + i, t: 'join' })); for (let i = 0; i < 200 && T.seats.some((s) => s.seat.page.plot === null); i++) { T.block(); for (const s of T.seats) if (s.seat.page.plot === null && s.asked.size === 0) T.call(s, { name: 'Again', t: 'join' }); }
  const plots = T.seats[0].mirror.plots, lands = plots.filter((p) => p.ownerId !== null); assert.equal(lands.length, 24); assert.ok(!lands.some((p) => p.id === CRATER_PLOT)); assert.equal(new Set(lands.map((p) => p.color)).size, 24, 'a colour each');
  let pairs = 0; for (const p of lands) for (const q of lands) if (p.id < q.id && Math.abs((p.id % GAME.grid) - (q.id % GAME.grid)) <= 1 && Math.abs(Math.floor(p.id / GAME.grid) - Math.floor(q.id / GAME.grid)) <= 1) { pairs++; assert.ok(between(p.color, q.color) >= 55, `lands ${p.id} and ${q.id} (${p.color}, ${q.color}) look alike`); } assert.ok(pairs > 40);
});
