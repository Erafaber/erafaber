// Delivery 7, second part (blockchain/CONTRACT.md; blockchain/game/README.md): the settlers' work and needs of
// today's game as Era programs. The numbers they read are the game's; the game's doubles (needs, health, the time of a
// harvest and of a meal) are added and subtracted exactly as the game's floats are; the recorded situations of the
// second part are what the game gives now; gathering and hauling, and crafting, replayed beside the game give its
// results tick by tick (game-lockstep.js); a land's call touches only its own stock, units and keys; three nodes
// agree on every block of a working day. Needs, raids and the stress of the new orders: game-needs.test.js; the long
// run: game-long.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEEDS, NODES, HARVEST, RECIPES, MATERIALS, STORAGE, UNITS, WEAPONS } from '../../sim/rules.js';
import { ORDER_HOLD_S } from '../../sim/needs.js';
import { TICK_DT } from '../../sim/world.js';
import { countDown, toD, fromD, privateNumbers } from '../game/numbers.mjs';
import { situation, setupOf, ownerName, WORK_SITUATIONS, LANDS, GAME_SHARE } from '../game/situations.mjs';
import { workRecording, workDigests } from '../game/record.mjs';
import { GameWorld } from '../game/load.js';
import { GameChain } from '../game/chain-game.js';
import { ed25519, hash } from '../src/crypto.js';
import { lockstep, POSITION_ERROR } from './game-lockstep.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAME = fs.readFileSync(path.join(here, '..', 'game', 'game.era'), 'utf8');
const NUM = JSON.parse(fs.readFileSync(path.join(here, '..', 'game', 'numbers.json'), 'utf8'));
const NEED = ['hunger', 'thirst', 'energy'];

/**
 * The lands a replay may part from the comparison (game-lockstep.js: a path the integer costs choose otherwise, or a
 * reach decided within the position error, README.md "The reference"), measured: gather parts land 24 at tick 6 and
 * land 21 at tick 625 (both a path of equal cost); craft none.
 */
export const PARTED = { gather: 2, craft: 0 };

test('the numbers of work and needs the programs read are the game\'s', () => {
  const P = privateNumbers();
  NEED.forEach((n, j) => {
    assert.equal(fromD(NUM.need.dec[j][0]), NEEDS[n].decayPerS * 1 * TICK_DT, n + ' decay');
    assert.equal(fromD(NUM.need.dec[j][1]), NEEDS[n].decayPerS * NEEDS.WORK_MULT * TICK_DT, n + ' decay at work');
    assert.equal(fromD(NUM.need.seek[j]), NEEDS[n].seekAt);
    assert.equal(fromD(NUM.need.ab[j]), NEEDS[n].abroadAt);
  });
  assert.equal(fromD(NUM.need.low), NEEDS.LOW_AT);
  assert.equal(fromD(NUM.need.food), NEEDS.hunger.perFood);
  assert.equal(fromD(NUM.need.until), P.eatUntil);
  assert.equal(fromD(NUM.need.wake), NEEDS.energy.wakeAt);
  assert.equal(fromD(NUM.need.bed), NEEDS.energy.bedRecoverPerS * TICK_DT);
  assert.equal(fromD(NUM.need.zero[1]), NEEDS.thirst.zeroDamagePerS * TICK_DT);
  assert.deepEqual(NUM.need.order, P.careOrder.map((n) => NEED.indexOf(n)));
  assert.equal(NUM.need.retry, countDown(P.careRetryS));
  assert.equal(NUM.need.hold, countDown(ORDER_HOLD_S), 'an order holds care in the game\'s ticks');
  for (const [k, u] of Object.entries(UNITS).filter(([, v]) => v && v.hp)) {
    assert.equal(fromD(NUM.units[k].hd), u.hp);
    assert.equal(NUM.units[k].sj[0], Math.round(u.speed * TICK_DT * NUM.scale.pos), k + ' a step with no need low');
    assert.equal(NUM.units[k].sj[1], Math.round(u.speed * NEEDS.LOW_SPEED * TICK_DT * NUM.scale.pos), k + ' a step with one need low');
  }
  WEAPONS.forEach((w, i) => assert.equal(NUM.atk[i].cj[1], countDown(w.cooldownS / NEEDS.LOW_WORK), 'a cooldown with one need low'));
  for (const [t, n] of Object.entries(NODES)) {
    assert.deepEqual([NUM.nt[t].a, NUM.nt[t].g, NUM.nt[t].tl, NUM.nt[t].wa], [n.amount, n.gives || '', n.tool, !!n.water], t);
    assert.equal(NUM.nt[t].rg, n.regrowS > 0 ? countDown(n.regrowS) : 0, t + ' grows again in the game\'s ticks');
  }
  [0, 1, 2].forEach((d) => assert.equal(fromD(NUM.hv.iv[d]), HARVEST.intervalS(d, 0), 'a harvest ' + d + ' tools above'));
  assert.equal(fromD(NUM.hv.inc[0]), TICK_DT);
  for (const [k, r] of Object.entries(RECIPES)) assert.deepEqual(NUM.rec[k], { i: r.in, o: r.out, s: r.station || '' }, k);
  for (const [k, m] of Object.entries(MATERIALS)) assert.deepEqual(NUM.mat[k], [m.tier, m.tool || 0, m.weapon || 0], k);
  assert.deepEqual(NUM.store, { base: STORAGE.BASE, crate: STORAGE.PER_CRATE });
  assert.deepEqual(NUM.loot, { drop: UNITS.DEATH_DROP * 1000, pick: P.lootPick * NUM.scale.pos, ttl: countDown(UNITS.LOOT_TTL_S) });
  assert.equal(NUM.craftMax, P.craftMax);
  // the Era text holds no number of the game's work or needs: every one comes from game/num
  for (const n of [1501, 2401, 1801, 151, 1201, 250, 450, 190]) assert.ok(!new RegExp('\\b' + n + '\\b').test(GAME), `game.era does not write ${n}`);
});

test('the game\'s doubles, added, subtracted and compared exactly as the game\'s floats', () => {
  const s = situation('start'), g = new GameWorld({ game: GAME });
  g.setup(setupOf(s.world, s.owners, 1));
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const known = [0.1, 0.25, 0.05, 1.5, 0.06, 35, 100, 0.016666666666666666, 0.02666666666666667, 2, 3, 0.9375, 0.6818181818181818];
  const pick = () => { const r = rnd(); if (r < 0.2) return Math.floor(rnd() * 200); if (r < 0.35) return known[Math.floor(rnd() * known.length)]; if (r < 0.5) return rnd() * 2 ** (Math.floor(rnd() * 60) - 50); const b = rnd() * 128; return r < 0.7 ? b : b + (rnd() < 0.5 ? 1 : -1) * b * 2 ** -(40 + Math.floor(rnd() * 14)); };
  const pairs = [];
  for (let i = 0; i < 3000; i++) { const x = Math.abs(pick()); let y = Math.abs(pick()); if (rnd() < 0.1) y = x * (1 - 2 ** -Math.floor(rnd() * 54)); if (rnd() < 0.05) y = x; pairs.push([x, y]); }
  // the edges of a binade: powers of two, the doubles beside them, shifts of 0 to 55 bits
  for (let e = -60; e <= 7; e += 3) for (const m1 of [1, 1 + 2 ** -52, 2 - 2 ** -52, 1.5]) for (const m2 of [1, 1 + 2 ** -52, 2 - 2 ** -52, 1.25]) for (const sh of [0, 1, 2, 52, 53, 54, 55]) pairs.push([2 ** e * m1, 2 ** e * m2 * 2 ** -sh]);
  const args = pairs.map(([x, y]) => [toD(x), toD(y)]);
  for (const op of ['dadd', 'dsub', 'dcmp']) {
    const r = g.view('math', { op, args });
    assert.equal(r.ending, 0, r.text);
    r.result.forEach((v, i) => {
      const [x, y] = pairs[i];
      const want = op === 'dadd' ? x + y : op === 'dsub' ? Math.max(0, x - y) : x < y ? -1 : x > y ? 1 : 0;
      assert.equal(op === 'dcmp' ? v : fromD(v), want, `${op} ${x} ${y}`);
      if (op !== 'dcmp' && v[0] !== 0) assert.ok(v[0] >= 2 ** 52 && v[0] < 2 ** 53, 'a double is kept with its mantissa in [2^52, 2^53)');
    });
  }
  assert.ok(pairs.length > 5000);
});

test('the second part\'s recorded situations are what the game gives now', () => {
  const kept = workDigests();
  for (const name of WORK_SITUATIONS) assert.equal(workRecording(name).digest, kept[name], name + ': record it again (blockchain/game/record.mjs) only when the game changed on purpose');
});

test('gathering and hauling: 24 lands at their trees, rocks and bushes, replayed beside the game', () => {
  // 72 gatherers ask for a path at tick 1: the World run as one group, its limit of path searches the game's
  // (game-regions.test.js: the regions give the one group's results with that limit lifted on both sides)
  const r = lockstep('gather', { game: GAME, one: true });
  assert.ok(r.parted.length <= PARTED.gather, `lands parted: ${JSON.stringify(r.parted)}`);
  for (const p of r.parted) assert.match(p[2], /^(path|reach) /);
  for (const st of ['harvesting', 'hauling', 'waiting', 'walking']) assert.ok(r.states.has(st), st);
  assert.ok(r.compared > 0.9 * 72 * 900, 'nearly every unit compared at every tick');
  // the goods came home: every land not parted holds more wood, stone and food than it started with, as the game does
  const s = situation('gather'), start = new Map([...s.world.players.values()].map((p) => [p.plotId, { ...p.stock }]));
  const parted = new Set(r.parted.map((p) => p[1]));
  for (const p of LANDS.filter((x) => !parted.has(x))) {
    const st = r.g.stock(p).s, s0 = start.get(p);
    assert.ok((st.wood || 0) > (s0.wood || 0) && (st.stone || 0) > (s0.stone || 0), `land ${p}: ${JSON.stringify(s0)} -> ${JSON.stringify(st)}`);
  }
  assert.ok(r.worst <= POSITION_ERROR || r.parted.length > 0);
});

test('crafting: a chain of recipes through a workbench, a kiln and a furnace, tools speeding the gathering, a bow equipped', () => {
  const r = lockstep('craft', { game: GAME });
  assert.equal(r.parted.length, PARTED.craft, JSON.stringify(r.parted));
  // every craft made or refused as the game made or refused it (game-lockstep.js): a missing station, missing goods,
  // a full stockpile; the chain wood -> plank, fiber -> rope, wood -> coal, ore and coal -> iron, iron, plank and rope
  // -> iron tools, and clay -> brick, gold -> coin
  assert.ok(r.crafts.ok >= 8 && r.crafts.refused >= 6, JSON.stringify(r.crafts));
  const st = r.g.stock(13).s;
  for (const k of ['iron_tools', 'stone_tools', 'coin', 'brick', 'plank']) assert.ok(st[k] > 0, `land 13 made ${k}: ${JSON.stringify(st)}`);
  const u0 = [...r.g.units().values()].find((u) => u.p === 13 && u.w === 1);
  assert.ok(u0, 'a settler of land 13 holds the bow crafted');
  assert.ok(r.states.has('harvesting'));
});

test('a land\'s order, craft and weapon touch only its own units and stock, and another land\'s key is refused', () => {
  const s = situation('craft'), g = new GameWorld({ game: GAME, share: GAME_SHARE });
  assert.equal(g.setup(setupOf(s.world, s.owners, 1, GAME_SHARE, { work: true })).ending, 0);
  const snapshot = () => new Map(g.state.pairs());
  const changed = (a, b) => [...b.keys()].filter((k) => a.get(k) !== b.get(k)).sort();
  const mine = [...g.units().values()].filter((u) => u.p === 13).map((u) => u.id), theirs = [...g.units().values()].filter((u) => u.p === 14).map((u) => u.id);
  const node = g.nodes().find((n) => n.p === 13 && n.t === 'tree');
  // by region (chain-game-regions) a unit is a key of its own; the order also writes the region's summary
  const calls = [
    ['order', () => g.order(13, mine, { type: 'gather', nodeId: node.i }, ownerName(13)), mine.map((id) => 'game/13/u/' + id).sort()],
    ['craft', () => g.craft(13, 'plank', 2, ownerName(13)), ['game/13/k']],
    ['equip', () => g.equip(13, mine[0], 'bow', ownerName(13)), ['game/13/k', 'game/13/u/' + mine[0]]],
  ];
  // land 13 crafts a bow first, so it has one to give
  assert.equal(g.craft(13, 'rope', 2, ownerName(13)).ending, 0);
  assert.equal(g.craft(13, 'bow', 1, ownerName(13)).ending, 0);
  for (const [what, call, keys] of calls) {
    const a = snapshot(), r = call();
    assert.equal(r.ending, 0, `${what}: ${r.text}`);
    assert.deepEqual(changed(a, snapshot()), keys, `${what} writes only its land's keys (never the path queue, another's stock or units)`);
  }
  // land 14's key ordering land 13's units, crafting from its stock, arming its settler; land 13 naming 14's units
  const before = snapshot();
  for (const r of [g.order(13, mine, { type: 'idle' }, ownerName(14)), g.craft(13, 'plank', 1, ownerName(14)), g.equip(13, mine[0], null, ownerName(14))]) {
    assert.deepEqual([r.ending, r.reason], [1, 214]);
    assert.match(r.text, /obeys only its own land/);
  }
  const stolen = g.order(13, theirs, { type: 'idle' }, ownerName(13));
  assert.equal(stolen.ending, 1);
  assert.match(stolen.text, /not one of your units/);
  const armed = g.equip(13, theirs[0], 'bow', ownerName(13));
  assert.match(armed.text, /not one of your units/);
  assert.deepEqual(changed(before, snapshot()), [], 'nothing refused wrote anything');
});

test('three nodes agree on every block of a working day: 24 lands gathering, a block of 10 ticks a run of the rule', async () => {
  const name = 'gather', s = situation(name), W = s.world;
  const keys = new Map();
  for (const p of LANDS) keys.set(p, await ed25519.signer(hash('erafaber game work land ' + p)));
  const owners = {};
  for (const p of LANDS) owners[p] = keys.get(p).pub;
  // the World as one group (72 gatherers ask for a path at tick 1: the game's limit of searches a tick is the World's),
  // so that its stocks are the game's; the guard-raid battle runs on a chain by region (game.test.js)
  const setup = { ...setupOf(W, owners, 10, GAME_SHARE, { work: true }), num: { ...NUM, region: { ...NUM.region, one: true } } };
  const c = await GameChain.create({ crypto: ed25519, game: GAME, setup, people: [keys.get(0), keys.get(1)] });
  const [b1, b2] = await c.start();
  assert.ok(b1.agree && b2.agree);
  assert.equal(b1.receipts[0].ending, 0, 'the setup');
  const orders = s.orders(W, 0);
  for (const o of orders) await c.order(keys.get(o.plot), o.plot, o.units, o.order);
  const b3 = await c.block();
  assert.ok(b3.agree);
  assert.ok(b3.receipts.slice(1).every((r) => r.ending === 0), 'the gather orders of tick 0');
  // the game, the same orders; the chain's blocks until 300 ticks at least (a block of one chain holds the ticks the
  // memory its rule's run gives its calls holds: num.region.mem), then the game to the chain's tick
  for (const o of orders) W.orderUnits(W.plots[o.plot].ownerId, o.units, o.order);
  const heads = new Set();
  let blocks = 0;
  const rd = c.reader();
  while (rd.progress()[0] < 300) {
    const r = await c.block();
    assert.ok(r.agree, `block ${r.height}: the three nodes agree on its digest`);
    assert.equal(r.rules.length, 1);
    assert.equal(r.rules[0].ending, 0);
    heads.add(r.head.state);
    blocks++;
    assert.ok(blocks <= 100, 'at least 3 ticks a block');
  }
  assert.equal(heads.size, blocks, 'every block changed the state');
  assert.ok(rd.progress()[1] === 0 && rd.progress()[2] === 0, 'between two ticks');
  W.tick(rd.progress()[0]);
  // the lands that never parted in the replay of this situation (gather) hold the game's stock at that tick
  for (const p of LANDS.filter((x) => x !== 24)) {
    const st = rd.stock(p).s, want = [...W.players.values()].find((x) => x.plotId === p).stock;
    assert.deepEqual(st, Object.fromEntries(Object.entries(want).filter(([, v]) => v > 0).sort()), `land ${p}'s stock on the chain`);
  }
});
