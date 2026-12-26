// The notices of lands beside the game's (blockchain/CONTRACT.md row 12a, game/README.md "Notices"): on every recorded situation and on scenes for those that none of them shows, the same texts for the same land, a block later
// at most; and what only one of the two says, each for a cause that the table of the README names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUND_SITUATIONS, SITUATIONS, WORK_SITUATIONS } from '../game/situations.mjs';
import { STATIONS, STORAGE } from '../../sim/rules.js';
import { NOTICES } from '../game/lands-numbers.js';
import { goodsText, noticesOf, unitName } from '../game/notices.js';
import { bagNames } from '../../sim/units.js';
import { Lands } from '../game/lands.js';
import { toD } from '../game/numbers.mjs';
import { gameWorld } from './lands-build.js';
import { matched, toldOf, Watch } from './lands-notices.js';
import { crowdInput, TEXTS } from './lands-war.js';
import { stand } from './lands-market.js';

const J = JSON.stringify, kinds = (l) => l.map((n) => [n[0], n[1].split(':')[0]]), of = (l, k) => l.filter((n) => n[1].startsWith(k));
/** Nothing different but the time, which is at most a block (and what a message brings, two) late. */
const alike = (m, late = 20) => { for (const [p, key, text, d] of m.same) { assert.ok(!text.includes(' | '), text); assert.ok(d <= late && d >= -10, J([p, key, d])); } };

test('the recorded situations of work and of gathering abroad: every notice of the game, with its text and its pauses', { timeout: 100000 }, (t) => {
  const seen = new Set();
  for (const name of [...WORK_SITUATIONS, ...GROUND_SITUATIONS]) {
    const m = matched(toldOf(name)); alike(m); for (const n of m.same) seen.add(n[1].split(':')[0]); t.diagnostic(`${name}: ${m.same.length} the same, of the game alone ${J(kinds(m.none))}, here alone ${J(kinds(m.more))}`);
    // `hunger`: its order of tick 3 is taken in the next block here, and the settler lay down first: it never fell
    assert.deepEqual([kinds(m.none), m.more], name === 'hunger' ? [[[9, 'collapse']], []] : [[], []], name);
  }
  assert.deepEqual([...seen].sort(), ['attacked', 'death', 'dying', 'full', 'no-food', 'raided', 'truce-node']);
});

test('the situations of war: the same but for who falls where blows are heard a block later', { timeout: 100000 }, (t) => {
  for (const name of SITUATIONS) {
    const m = matched(toldOf(name)), fates = [...m.none, ...m.more].filter((n) => !/^(death|attacked|raided)/.test(n[1])); t.diagnostic(`${name}: ${m.same.length} the same, of the game alone ${J(kinds(m.none))}, here alone ${J(kinds(m.more))}`);
    assert.deepEqual(fates, []); if (name !== 'busy' && name !== 'ballista') { assert.deepEqual([m.none, m.more], [[], []], name); alike(m, 50); }
  }
});

/** A scene of three lands of the game's World at play. do_(W, plots) changes it before both begin. */
function scene(do_, more) { const { world, owners, plots } = gameWorld(12, 3); for (const u of world.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 90; const s = { build: true, lands: plots, orders: () => [], owners, ticks: 200, world, ...more(plots, world) }; do_(world, plots); return toldOf('', { s }); }
const player = (W, p) => W.players.get(W.plots[p].ownerId), mine = (W, p) => [...W.units.values()].filter((u) => u.plotId === p);
/** The needs of the same unit in both. */
const needs = (W, g, p, id, x) => { Object.assign(W.units.get(id).needs, x); g.put(p, 'units', g.own(p, 'units').map((u) => (u.id === id ? { ...u, needs: ['hunger', 'thirst', 'energy'].map((k, i) => (k in x ? toD(x[k]) : u.needs[i])) } : u))); };
const goods = (W, g, p, x) => { player(W, p).stock = { ...x }; g.put(p, 'stock', { ...g.own(p, 'stock'), goods: { ...x } }); };

test('scenes for the notices no recorded situation shows: no water, collapse, thirst, tools, truces, a refund without room, a wanderer', { timeout: 100000 }, () => {
  let r = scene((W, [p]) => { for (const n of [...W.nodes.values()]) if (n.plotId === p && n.type === 'pond') W.nodes.delete(n.id); W._rebuildNodeNav(); }, ([p]) => ({ ticks: 900, both: (k, W, g) => { if (k === 20) needs(W, g, p, mine(W, p)[0].id, { thirst: 34 }); } })), m = matched(r);
  alike(m); assert.deepEqual([kinds(m.none), kinds(m.more)], [[], []]); assert.equal(of(m.same, 'no-water').length, 1, J(m));

  r = scene(() => {}, ([p]) => ({ ticks: 300, orders: (W, k) => (k === 20 ? [{ plot: p, units: [mine(W, p)[1].id], order: { type: 'move', x: mine(W, p)[1].x + 6, z: mine(W, p)[1].z } }] : []), both: (k, W, g) => { if (k === 40) { const [a, b, c] = mine(W, p); needs(W, g, p, b.id, { energy: 0.2 }); needs(W, g, p, c.id, { thirst: 0, hunger: 0 }); needs(W, g, p, a.id, { hunger: 0 }); } } })); m = matched(r);
  alike(m); assert.deepEqual([kinds(m.none), kinds(m.more)], [[], []]); assert.ok(of(m.same, 'collapse').length === 1 && of(m.same, 'dying').some((n) => /thirst/.test(n[2])) && of(m.same, 'dying').some((n) => /hunger/.test(n[2])), J(m));

  // its tools go after it was sent to a vein that needs them
  const vein = (W, p) => [...W.nodes.values()].filter((n) => n.type === 'iron_vein' && n.plotId === 12).sort((a, b) => Math.hypot(a.x - mine(W, p)[0].x, a.z - mine(W, p)[0].z) - Math.hypot(b.x - mine(W, p)[0].x, b.z - mine(W, p)[0].z))[0];
  r = scene((W, [p]) => { player(W, p).stock.stone_tools = 1; }, ([p]) => ({ ticks: 300, orders: (W, k) => (k === 0 ? [{ plot: p, units: [mine(W, p)[0].id], order: { type: 'gather', nodeId: vein(W, p).id } }] : []), both: (k, W, g) => { if (k === 40) goods(W, g, p, { wood: 5 }); } })); m = matched(r);
  alike(m); assert.deepEqual([kinds(m.none), kinds(m.more)], [[], []]); assert.equal(of(m.same, 'tool:iron_vein')[0][2], 'Your land needs better tools to gather Iron vein.');

  for (const [key, order] of [['truce-raid', (W, q) => ({ type: 'raid', plotId: q })], ['truce-target', (W, q) => ({ type: 'attack', target: { kind: 'unit', id: mine(W, q)[0].id, plotId: q } })]]) {
    r = scene((W, [p]) => { player(W, p).stock.food = 30; }, ([p, , q]) => ({ ticks: 200, truce: { from: 20, plot: q }, orders: (W, k) => (k === 10 ? [{ plot: p, units: [mine(W, p)[0].id], order: order(W, q) }] : []) })); m = matched(r); alike(m, 30); assert.deepEqual([kinds(m.none), kinds(m.more), of(m.same, key).length], [[], [], 1], key);
  }

  // a crate taken down in a full land: half of what it cost finds no room
  r = scene((W, [p]) => { Object.assign(player(W, p).stock, { wood: 60, plank: 60 }); const st = W.buildStation(W.plots[p].ownerId, { type: 'campfire', x: 4, z: 4 }); assert.ok(st.id); player(W, p).stock = { wood: STORAGE.BASE }; }, ([p]) => ({ ticks: 60, both: (k, W, g, watch) => { if (k !== 20) return; const st = W.plots[p].stations[0]; W.removeStation(W.plots[p].ownerId, st.id); const x = { type: 'unstation', id: st.id }, lost = g.lost(p, x).result, run = g.build(p, x); assert.equal(run.ending, 0, run.text); assert.equal(lost.wood, Math.floor(STATIONS.campfire.cost.wood / 2), J(lost)); watch.orders(p, 'build', x, run, lost); } })); m = matched(r);
  alike(m); assert.deepEqual([kinds(m.none), kinds(m.more), of(m.same, 'refund-full').length], [[], [], 1]);

  // the last settler of a land dies, and one comes by itself: of another number and name than the game's
  r = scene((W, [p]) => { for (const u of mine(W, p)) W.units.delete(u.id); }, () => ({ ticks: 700 })); assert.deepEqual([of(r.game, 'wanderer').length, of(r.lands, 'wanderer').length], [1, 1]);
  assert.match(of(r.lands, 'wanderer')[0][2], /^A wanderer arrived on your land: /); assert.ok(Math.abs(of(r.lands, 'wanderer')[0][3] - of(r.game, 'wanderer')[0][3]) <= 10);
});

test('who is recruited is no wanderer, a turn not looked at makes a notice late and not false, and raiders of what is offered are told of', () => {
  const g = new Lands(TEXTS); assert.equal(g.setup(crowdInput(3, [6, 7]), { ticks: 10 }).ending, 0); g.begunAt(g.height);
  g.put(6, 'stock', { goods: { food: 90, wood: 50, iron_tools: 1 }, room: 500 }); g.put(6, 'units', []); g.block(); const w = new Watch(g); const run = g.build(6, { type: 'recruit', kind: 'settler' }); assert.equal(run.ending, 0, run.text); w.orders(6, 'build', { type: 'recruit', kind: 'settler' }, run); g.turn(6); g.turn(7);
  assert.deepEqual(w.next(), []); assert.equal(g.own(6, 'units').length, 1);
  // goods on offer lie at the same stockpile: with nothing else there, the raiders have those, and the land is told what
  g.put(6, 'stock', { goods: { gold: 4, wood: 9 }, room: 500 }); const sold = g.trade(6, { type: 'offer', give: { gold: 4, wood: 9 }, want: { food: 1 }, plans: [] }); assert.equal(sold.ending, 0, sold.text); for (let i = 0; i < 3; i++) { g.tick(); assert.deepEqual(of(w.next(), 'raided'), []); }
  assert.deepEqual(g.stock(6).s, {}); stand(g, 7, 6, [g.own(7, 'units')[0].id]); const raided = []; for (let i = 0; i < 5; i++) { g.tick(); raided.push(...of(w.next(), 'raided')); } assert.deepEqual(raided.map((n) => n.slice(0, 3)), [[6, 'raided', 'Your land was raided: 4 gold, 6 wood.']]);
  // nothing is said twice of the same keys, and nothing at all without a land
  const one = g.told(6); assert.deepEqual(noticesOf({ before: one, after: one }).list, []); assert.deepEqual(noticesOf({ before: null, after: one }).list, []); assert.deepEqual(noticesOf({ before: one, after: null }).list, []);
  const hit = { ...one, hit: one.t + 5, t: one.t + 30, height: one.height + 3 }, a = noticesOf({ before: one, after: hit }); assert.deepEqual(a.list.map((n) => n.key), ['attacked']);
  const again = { ...hit, hit: hit.hit + 10, t: hit.t + 100 }, b = noticesOf({ memory: a.memory, before: hit, after: again }); assert.deepEqual(b.list, []); const c = noticesOf({ memory: b.memory, before: again, after: { ...again, hit: again.hit + 100, t: again.t + 100 } }); assert.equal(c.list.length, 1, 'a pause of 200 ticks');
});

test('its texts are the game\'s and it needs neither Node nor a page; names of units and goods are from the game\'s lists', () => {
  const text = fs.readFileSync(new URL('../game/notices.js', import.meta.url), 'utf8'); assert.deepEqual([...text.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]), ['./lands-numbers.js']); assert.doesNotMatch(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''), /\b(document|window|process|Date|Math\.random|fetch)\b/);
  const sim = ['needs', 'units', 'world'].map((f) => fs.readFileSync(new URL(`../../sim/${f}.js`, import.meta.url), 'utf8')).join('\n'); for (const [k, t] of Object.entries(NOTICES.texts)) assert.ok(sim.includes(t), k);
  // every notice of the game's source is known here
  const keys = [...sim.matchAll(/_notice\([\w.]+, (?:'([\w-]+)'|`([\w-]+):)/g)].map((m) => m[1] || m[2]).concat([...sim.matchAll(/giveUp\((?:'([\w-]+)'|`([\w-]+):)/g)].map((m) => m[1] || m[2])), known = Object.keys(NOTICES.texts).map((k) => k.replace(/^dying-.*/, 'dying')); for (const k of new Set(keys)) assert.ok(known.includes(k), k); assert.equal(new Set(keys).size, 14);
  const bag = { iron_ore: 2, wood: 10, gold: 1 }; assert.equal(goodsText(bag), bagNames(bag)); assert.deepEqual([unitName('u7.312'), unitName('u312'), unitName('u3.5', 'ballista')], [NOTICES.unitNames.settler[312 % NOTICES.unitNames.settler.length], unitName('u7.312'), 'Ballista']);
});
