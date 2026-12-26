// chain.terrain and the World that makes itself of it (blockchain/CONTRACT.md row 12c1), in the box: the text for a seed, what it answers beside what a setup by orders is given, the World it makes beside the one orders make of
// the same places, what each run costs, and faults that these comparisons find. Beside the game: lands-terrain-game.test.js; attacks and chains: lands-terrain-attacks.test.js, lands-terrain-chain.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, run } from '../src/box.js';
import { canon } from '../src/canon.js';
import { CLAIMS, Lands, wildSteps, worldSteps } from '../game/lands.js';
import { literal, terrainText, worldSeeds } from '../game/world-genesis.js';
import { runJobs } from './job-pool.mjs';
import { ALL_TEXTS, LAND_NUMBERS, NUM, TEMPLATE, TERRAIN, WILD, WILD_NUMBERS, WORLD, byOrders, groundOf, keysOf, madeOf, says, seedOf, setupFrom, textsOf, unlike } from './lands-terrain.js';

const J = JSON.stringify, ROOM = 440000;

test('the text for a seed: the same to the byte whatever the order of the numbers\' fields, another for another seed or number, and nothing but a seed is taken', () => {
  const turned = (v) => (Array.isArray(v) ? v.map(turned) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v), of = (x = {}) => terrainText({ text: TEMPLATE, seed: seedOf(1), num: NUM, ...x });
  assert.equal(of(), of({ num: turned(NUM), lands: turned(LAND_NUMBERS), wild: turned(WILD_NUMBERS) })); const all = [of(), of({ seed: seedOf(2) }), of({ ticks: 11 }), of({ wild: { ...WILD_NUMBERS, tries: 81 } })]; assert.equal(new Set(all).size, 4); assert.ok(all[0].length < 20000, String(all[0].length));
  for (const seed of [undefined, null, 7, '', seedOf(1).toUpperCase(), seedOf(1).slice(1), seedOf(1) + '0', '"' + seedOf(1).slice(1), seedOf(1) + '\n']) assert.throws(() => of({ seed }), /64 hexadecimal digits/);
  assert.throws(() => of({ ticks: 0 })); assert.throws(() => of({ num: { ...NUM, extra: 0.5 } }), /integers/); assert.throws(() => of({ text: TEMPLATE.replace('@tries@', '') + '@wild@' }), /a place for each/);
  // a value written into a text and read back by the language is the value
  for (const v of [LAND_NUMBERS, NUM, { a: ['"\\\n\u0001\u007f\u2028\ud83d\ude00', -5, true, false], 'while': { range: 0, 'a b': [] } }]) { const c = compile(`fn main(x) { return ${literal(v)}; }`, 6); assert.ok(c.ok, c.text); assert.equal(run(c.program, 'null', { version: 6 }).result, canon(v)); }
  // it is for a page too: nothing of Node, nothing of the game's own code
  for (const file of ['world-genesis.js', 'lands.js', 'lands-numbers.js', 'load.js']) { const t = fs.readFileSync(new URL('../game/' + file, import.meta.url), 'utf8'); for (const [, from] of t.matchAll(/^import .* from '([^']+)'/gm)) assert.ok(!from.startsWith('node:') && !from.includes('sim/'), `${file}: ${from}`); }
});

test('a genesis lists nine programs in the order of their names, of which three run by themselves', () => {
  const l = worldSeeds({ texts: ALL_TEXTS, seed: seedOf(1), num: NUM }); assert.deepEqual(l.map((s) => s.name), ['build', 'claims', 'land', 'market', 'plans', 'terrain', 'wild', 'works', 'world']);
  assert.deepEqual(l.filter((s) => s.every).map((s) => s.name), ['claims', 'wild', 'world']); assert.deepEqual(l.filter((s) => s.copies).map((s) => s.name), ['land', 'plans']); assert.equal(J(l), J(worldSeeds({ texts: { ...ALL_TEXTS }, seed: seedOf(1), num: NUM })));
});

test('chain.terrain answers what a setup is given, to the field, always the same, and only for plots there are', () => {
  const g = new Lands(textsOf(seedOf(6))), x = setupFrom(groundOf(g)), world = worldSteps(x, { ticks: 10 }), wild = wildSteps(x, { ticks: 10 }), { t, ...num } = world.find(([e]) => e === 'setup')[1];
  assert.equal(canon(says(g, 'num', null)), canon({ ...num, t: t ?? 0 }));
  const frames = world.filter(([e]) => e === 'ground').map(([, y]) => y), nodes = wild.filter(([e]) => e === 'ground').map(([, y]) => y); assert.equal(frames.length, NUM.world.plots);
  // (the circles of a strip in the order they were drawn in, where the list of all goes keeper by keeper, and a setup names circles of further strips too, which lie too far out to touch a cell: a grid is the same)
  const side = NUM.world.plot + 2 * NUM.world.wild, far = ([x, z, r]) => Math.max(-x, -z, x - side, z - side) > r + NUM.nav.inflate, set = (f) => canon({ ...f, shapes: f.shapes.filter((s) => !far(s)).map((s) => J(s)).sort() });
  for (const f of frames) assert.ok(!says(g, 'frame', f.plot).shapes.some(far)); for (const f of frames) assert.equal(set(says(g, 'frame', f.plot)), set({ parts: [], stations: [], water: [], ...f }), 'plot ' + f.plot);
  for (const n of nodes) assert.equal(canon(says(g, 'nodes', n.plot)), canon(n.nodes), 'plot ' + n.plot);
  for (const p of [-1, NUM.world.plots, 2 ** 53 - 1]) for (const e of ['nodes', 'frame']) assert.match(g.call(TERRAIN, e, p, null).text, /no such plot/); for (const p of [null, '3', {}, [1]]) for (const e of ['nodes', 'frame']) assert.notEqual(g.call(TERRAIN, e, p, null).ending, 0);
  assert.equal([...g.state.pairs()].length, 0); assert.equal(g.call(TERRAIN, 'main', null, 'chain').ending, 1);
});

test('400 Worlds that made themselves are, key by key, those that orders make of the same places, but for who made them', { timeout: 100000 }, async (t) => {
  const r = await runJobs(new URL('./lands-terrain-jobs.mjs', import.meta.url), Array.from({ length: 20 }, (_, i) => ({ from: 20 * i, to: 20 * i + 20 }))), most = (k) => Math.max(...r.map((x) => x[k])), sum = (k) => r.reduce((n, x) => n + x[k], 0);
  t.diagnostic(J({ blocks: most('blocks'), keys: sum('keys'), left: sum('left'), most: most('most') })); assert.deepEqual(r.flatMap((x) => x.differ), []); assert.ok(sum('keys') > 400 * 1500); assert.ok(most('most') <= ROOM); assert.equal(most('blocks'), 5);
});

test('what the runs cost: the making within its room, the dearest piece within the reserve, and a few hundred for each of the three when nothing is due', { timeout: 60000 }, (t) => {
  const runs = {}, pieces = { frame: 0, nodes: 0 }; for (let i = 0; i < 30; i++) madeOf(seedOf(5000 + i), { each: (r, name, h) => { assert.equal(r.ending, 0, r.text); runs[`${h} ${name}`] = Math.max(runs[`${h} ${name}`] || 0, r.fuel); } });
  const g = new Lands(textsOf(seedOf(5001))); for (let p = 0; p < NUM.world.plots; p++) for (const e of ['frame', 'nodes']) pieces[e] = Math.max(pieces[e], g.call(TERRAIN, e, p, null).fuel);
  const h = madeOf(seedOf(5002)), idle = []; for (let i = 0; i < 12; i++) { h.block(); idle.push([h.ruled.fuel, h.makers.get(WILD).fuel, h.makers.get(WORLD).fuel]); assert.deepEqual([h.ruled, ...h.makers.values()].map((r) => r.ending), [0, 0, 0]); }
  t.diagnostic(J({ runs, pieces, idle: idle[1] })); assert.ok(Object.values(runs).every((f) => f <= ROOM)); assert.ok(idle.every(([, a, b]) => a < 500 && b < 500) && Math.min(...idle.map((x) => x[0] + x[1] + x[2])) < 1500);
});

/** What is wrong with the World these texts make, beside the one the sound programs make of the ground the sound chain.terrain gives, and by a count of its nodes: [] nothing. */
function wrongs(seed, texts) {
  const sound = groundOf(new Lands(textsOf(seed))), g = madeOf(seed, { texts }), out = unlike(keysOf(g.state.pairs()), keysOf(byOrders(sound, g).state.pairs()), (k) => k === WORLD + '/by'), at = new Map();
  for (let p = 0; p < NUM.world.plots; p++) for (const [id, n] of Object.entries(g.kept(p) || {})) { const f = [n.x + (p % 5) * NUM.world.step, n.z + Math.floor(p / 5) * NUM.world.step].join(); if (at.has(f)) out.push(`${id} and ${at.get(f)} are one node`); at.set(f, id); }
  return out;
}
const fault = (of, a, b) => { if (ALL_TEXTS[of].split(a).length !== 2) throw new Error(of + '.era has changed: ' + a); return { ...ALL_TEXTS, [of]: ALL_TEXTS[of].replace(a, () => b) }; };
const FAULTS = [
  ['a node in two keepers', fault('terrain', 'if plotNear(G.world, p, o[1], o[2]) == p { n', 'if o[1] >= 0 { n'), /^chain\.wild\/|one node/],
  ['a circle left out of a grid', fault('terrain', 'if o[0][3] > 0 { push(shapes', 'if o[0][3] > 0 and (p != 7 or len(shapes) != 3) { push(shapes'), /^chain\.world\/grid\/7\//],
  ['a pond missing', fault('terrain', 'if o[0][4] and not o[3] { push(water', 'if o[0][4] and not o[3] and (p != 7 or len(water) > 0) { push(water'), /^chain\.world\/water\/7$/],
  ['the crater\'s pond among those of the wild', fault('terrain', 'if o[0][4] and not o[3] { push(water', 'if o[0][4] { push(water'), /^chain\.world\/water\/12$/],
  ['a plot of chain.world skipped', fault('world', '== 0 {\n    if f - fuel() > 330000', '== 0 and p != 24 {\n    if f - fuel() > 330000'), /^chain\.world\/grid\/24\//],
  ['the nodes of the plot\'s own ground given to nobody\'s wild', fault('terrain', 'W.wild + e + o3[2], true]', 'W.wild + e + o3[2], false]'), /^chain\.w/],
];
for (const [name, texts, where] of FAULTS) test('a planted fault is found: ' + name, () => { const bad = wrongs(seedOf(7), texts); assert.ok(bad.length > 0 && bad.some((k) => where.test(k)), J(bad.slice(0, 5))); });
test('and without a fault nothing is', () => { assert.deepEqual(wrongs(seedOf(7), ALL_TEXTS), []); assert.equal(madeOf(seedOf(7)).read(CLAIMS + '/sealed'), true); });
