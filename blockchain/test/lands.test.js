// A land as a program (blockchain/CONTRACT.md row 9c; blockchain/game/README.md, "A land as a program"): the 24 lands of the recorded
// situations in which none touches another, each a copy of chain.land run alone, beside the real game at every tick (game-lockstep.js:
// places within 0.01, all else exact); ten ticks in one run beside ten runs of one, with orders, crafts and weapons at a block's
// border; and what an order given before its block's turn, or after it, means.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runJobs } from './job-pool.mjs';
import { situation, setupOf, eraOrder, LANDS } from '../game/situations.mjs';
import { Lands } from '../game/lands.js';
import { settled } from './lands-programs.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
const TEXTS = { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') };
const SHARES = 3;
/** A situation's 24 lands shared among threads, put together. */
async function beside(names) {
  const jobs = names.flatMap((name) => Array.from({ length: name === 'long' ? 2 * SHARES : SHARES }, (_, i, n = name === 'long' ? 2 * SHARES : SHARES) => ({ name, only: LANDS.filter((_p, j) => j % n === i) })));
  const all = new Map(names.map((n) => [n, { parted: [], compared: 0, kills: null, states: new Set(), cares: new Set(), crafts: { ok: 0, refused: 0 }, stocks: new Map(), bows: [] }]));
  for (const r of await runJobs(new URL('./lands-jobs.mjs', import.meta.url), jobs, { threads: 8 })) {
    const a = all.get(r.name);
    a.parted.push(...r.parted); a.compared += r.compared; a.kills = r.kills; a.bows.push(...r.bows);
    for (const s of r.states) a.states.add(s);
    for (const c of r.cares) a.cares.add(c);
    a.crafts.ok += r.crafts.ok; a.crafts.refused += r.crafts.refused;
    for (const [p, s] of r.stocks) a.stocks.set(p, s);
  }
  return all;
}
/**
 * The lands that part from the comparison, measured, each for a cause README.md lists and game-lockstep.js checks of the unit that
 * differs: gather 24 and 21 (a path of equal cost), long 17 (the same), 23 and 14 (a reach within the position error). With row 9's
 * program 24, 21, 17 and 23 part at the same places.
 */
const PARTED = { start: [], gather: [21, 24], craft: [], hunger: [], long: [14, 17, 23] };
const check = (name, r) => {
  assert.deepEqual(r.parted.map((x) => x[1]).filter((p) => !PARTED[name].includes(p)), [], `${name}: lands parted ${JSON.stringify(r.parted)}`);
  for (const x of r.parted) assert.match(x[2], /^(path|reach) /);
};

test('24 lands walking, gathering, crafting, hungry, each a copy of its own run alone, beside the game at every tick', { timeout: 60000 }, async () => {
  const all = await beside(['gather', 'hunger', 'craft', 'start']);
  for (const [name, r] of all) check(name, r);
  const { gather, hunger, craft, start } = Object.fromEntries(all);
  assert.ok(start.compared === 72 * 301 && gather.compared > 0.9 * 72 * 900 && craft.compared === 72 * 601, 'every unit at every tick');
  for (const s of ['harvesting', 'hauling', 'waiting', 'walking']) assert.ok(gather.states.has(s), s);
  for (const s of ['eating', 'drinking', 'sleeping']) assert.ok(hunger.states.has(s), s);
  for (const c of ['eat', 'drink', 'sleep', 'collapse']) assert.ok(hunger.cares.has(c), c);
  assert.ok(hunger.kills.filter((k) => k[3] === 'hunger' && k[2] === null).length >= 2, 'settlers of the land without food died of hunger');
  assert.ok(craft.crafts.ok >= 8 && craft.crafts.refused >= 6, JSON.stringify(craft.crafts));
  for (const k of ['iron_tools', 'stone_tools', 'coin', 'brick', 'plank']) assert.ok(craft.stocks.get(13).s[k] > 0, 'land 13 made ' + k);
  assert.ok(craft.bows.includes(13), 'a settler of land 13 holds the bow it crafted');
});

test('24 lands at work for 3,000 ticks, beside the game at every tick: needs, health, goods and storage exact', { timeout: 60000 }, async () => {
  // lands 0, 4 and 15 leave their ground here (the ponds of the wild strip): never their frame, and they touch nothing of another
  const r = (await beside(['long'])).get('long');
  check('long', r);
  for (const s of ['harvesting', 'hauling', 'eating', 'drinking', 'sleeping', 'full']) assert.ok(r.states.has(s), s);
  assert.ok(r.crafts.ok > 0 && r.crafts.refused > 0);
  assert.ok(r.compared >= 0.88 * 72 * 3000, `nearly every unit at every tick (${r.compared})`);
});

/** The lands of a situation with `ticks` a turn, its orders given after the turn of their tick: a state each ten ticks. */
function played(name, ticks, until, lands) {
  const s = situation(name), g = new Lands(TEXTS), input = setupOf(s.world, s.owners, 1, undefined, { work: true });
  assert.equal(g.setup({ ...input, owners: input.owners.map((o, p) => (lands.includes(p) ? o : '')) }, { ticks }).ending, 0);
  const states = [], answers = [], amounts = new Map();
  let grown = 0;
  for (let t = 0; t <= until; t += ticks) {
    if (t > 0) assert.equal(g.tick().ending, 0);
    if (t % 10 === 0) states.push(lands.map((p) => settled(g.pairs(p))));
    for (const p of lands) for (const [id, n] of Object.entries(g.own(p, 'nodes'))) { if (amounts.get(id) === 0 && n.amount > 0) grown++; amounts.set(id, n.amount); }
    for (const o of s.orders(s.world, t)) {
      if (!lands.includes(o.plot)) continue;
      const r = o.craft ? g.craft(o.plot, o.craft.recipe, o.craft.times) : o.equip ? g.equip(o.plot, o.equip.unit, o.equip.weapon) : g.order(o.plot, o.units, eraOrder(o.order));
      answers.push([t, r.ending, r.result]);
    }
  }
  return { states, answers, grown };
}
test('ten ticks in one run give the keys of ten runs of one, orders, crafts and weapons given at the block\'s border', { timeout: 60000 }, () => {
  // in `long` bushes of lands 9 and 3 fall due while a settler is on its way to them and others harvest: the regrowth is kept either way
  for (const [name, until, lands] of [['craft', 400, LANDS], ['gather', 200, LANDS], ['long', 1060, [3, 9]]]) {
    const one = played(name, 1, until, lands), ten = played(name, 10, until, lands);
    assert.deepEqual(ten.answers, one.answers, name + ': the same answers');
    ten.states.forEach((lands, i) => lands.forEach((k, j) => assert.equal(k, one.states[i][j], `${name}: land ${lands[j]} at tick ${10 * i}`)));
    if (name === 'long') assert.ok(one.grown > 0 && ten.grown > 0, 'nodes grew again: ' + [one.grown, ten.grown]);
  }
});

test('an order means the same wherever it stands in its block: its units take it with the first tick of a later block\'s turn; of two of one block, the last', () => {
  const make = () => { const s = situation('gather'), g = new Lands(TEXTS); assert.equal(g.setup(setupOf(s.world, s.owners, 1, undefined, { work: true }), { ticks: 10 }).ending, 0); return g; };
  const A = make(), B = make(), p = 13, ids = A.own(p, 'units').map((u) => u.id), order = (g, x, z, who = ids) => { const r = g.call(g.name(p), 'order', { order: { type: 'move', x, z }, units: who }, g.owners.get(p)); assert.equal(r.ending, 0, r.text); return r.result; };
  for (const [first, second] of [[(g) => g.turn(p), null], [null, (g) => g.turn(p)]]) {
    const g = first === null ? B : A;
    for (let b = 0; b < 6; b++) {
      g.height++;
      // in every block an order more: the one of the block before is taken all the same
      if (first !== null) assert.equal(first(g).ending, 0);
      order(g, 130000, 130000, [ids[0]]);
      assert.deepEqual(order(g, 130000 + 1000 * b, 350000), { ordered: 3, skipped: [], waits: 3 });
      if (b === 3) order(g, 300000, 300000, [ids[1]]);
      if (second !== null) assert.equal(second(g).ending, 0);
      if (b === 0) assert.ok(g.own(p, 'units').every((u) => u.order.type === 'idle'), 'nothing before a later block');
    }
  }
  assert.equal(settled(A.pairs(p)), settled(B.pairs(p)));
  const us = A.own(p, 'units'), taken = us.map((u) => u.order.x);
  assert.deepEqual(taken, [134000, 134000, 134000], 'the last orders of the block before the last');
  assert.deepEqual(ids.map((id) => A.own(p, 'given')[id].map((x) => x.order.x)), ids.map(() => [135000]), 'the last block\'s wait');
});
