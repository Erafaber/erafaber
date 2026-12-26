// The next holder of a plot and a participant that claims again (blockchain/CONTRACT.md row 12b): they find nothing of before, and nothing of what was grows in the state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupOf } from '../game/situations.mjs';
import { plansParts } from '../game/lands.js';
import { CLAIMS, LAND, Lands, MARKET, WILD, absences, away, begins, claimed, dice, drawOf, leftOf, newcomer, sated, untilFree } from './lands-absent.js';
import { gameWorld } from './lands-build.js';
import { claimNumbers } from './lands-claims.js';
import { TEXTS } from './lands-war.js';

const J = JSON.stringify, ok = (r) => { assert.equal(r.ending, 0, `${r.text} (line ${r.line})`); return r.result; };
/** The box with the lands of a World of the game, or without the one on plot `empty`, on whose ground nobody ever was. */
function boxOf(seed, n, empty = null) {
  const { world, owners } = gameWorld(seed, n), g = new Lands(TEXTS); let w = world;
  if (empty !== null) { w = Object.assign(Object.create(world), { nodes: new Map([...world.nodes].filter(([, x]) => x.plotId !== empty)), units: new Map([...world.units].filter(([, u]) => u.plotId !== empty)), plots: world.plots.map((p, q) => (q === empty ? { ...p, ownerId: null } : p)) }); owners[empty] = ''; }
  const x = setupOf(w, owners, 1, undefined, { work: true, build: true }); ok(g.setup({ ...x, num: sated(x.num) }, { lands: claimNumbers(away()), names: Object.fromEntries(owners.map((o, p) => [p, 'Holder ' + p])), ticks: 10 })); g.block(); return g;
}
/** What is under every key, but those `but` matches. */
const keysBut = (g, but) => [...g.state.pairs()].filter(([k]) => !but.test(k));
function same(a, b, but, what) {
  const x = new Map(keysBut(a, but)), y = new Map(keysBut(b, but)), bad = [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k));
  assert.deepEqual(bad.slice(0, 6).map((k) => [k, (x.get(k) || '').slice(0, 300), (y.get(k) || '').slice(0, 300)]), [], what);
}
/** What a land is told to do in block b of its life, the same for the same `roll`. */
function lives(g, p, roll) {
  const list = Object.entries(g.kept(p)).filter(([, n]) => n.kind !== 'pond'), at = () => 2 + roll(20);
  for (const u of g.own(p, 'units')) if (u.order.type === 'idle' || roll(30) === 0) g.order(p, [u.id], { type: 'gather', nodeId: list[roll(list.length)][0], plotId: p });
  const k = roll(8); if (k < 2) g.build(p, { type: 'place', parts: [{ shape: 'box', material: 'wood', x: at(), y: 0, z: at(), sx: 1, sy: 1, sz: 0.4, rot: 0 }] }); if (k === 2) g.build(p, { type: 'station', kind: 'campfire', x: at(), z: at(), rot: 0 }); if (k === 3) g.build(p, { type: 'plant', kind: 'bush', x: at(), z: at() });
  if (k === 4) g.trade(p, { type: 'offer', give: { wood: 1 }, want: { stone: 1 } }); if (k === 5) g.plans(p, 'save', { name: 'a hut', parts: plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 2, sy: 1, sz: 1 }]) });
}

for (const again of [false, true]) test(`${again ? 'the same participant claims the same plot again' : 'another claims the plot'}: every key for 1,000 ticks as in a World where nobody held it before`, { timeout: 90000 }, () => {
  for (const seed of [3, 8]) {
    const first = boxOf(seed, 6), p = [...first.owners.keys()][seed % 6], old = first.owners.get(p), who = again ? old : newcomer(7), fresh = boxOf(seed, 6, p), both = [first, fresh], roll = dice(seed);
    first.put(p, 'stock', { goods: { coin: 9, fiber: 90, plank: 90, stone: 90, wood: 300 }, room: 5000 }); first.block(); fresh.block();
    const turns = (g) => { for (const q of g.owners.keys()) if (g.begun(q) && g.owners.get(q) !== old) ok(g.turn(q)); };
    // the last holder builds, plants, offers and keeps blueprints; its settlers dig in its own ground alone, so that the wild about it is as in the other World
    for (let b = 0; b < 12; b++) { for (const u of first.own(p, 'units')) if (u.order.type === 'idle') { const n = Object.entries(first.own(p, 'nodes')).find(([, x]) => x.own && x.kind !== 'pond'); first.order(p, [u.id], { type: 'gather', nodeId: n[0], plotId: p }); }
      const x = 2 + b * 1.6; first.build(p, { type: 'place', parts: [{ shape: 'box', material: 'wood', x, y: 0, z: 3, sx: 1, sy: 1, sz: 1, rot: 0 }] }); first.build(p, { type: 'station', kind: 'bed', x, z: 21, rot: 0 }); first.build(p, { type: 'plant', kind: 'bush', x, z: 18 }); first.trade(p, { type: 'offer', give: { stone: 1 }, want: { wood: 1 } }); first.plans(p, 'save', { name: 'x' + b, parts: plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }]) });
      ok(first.turn(p)); for (const g of both) { turns(g); g.block(); } }
    assert.ok(first.own(p, 'land').parts > 3 && first.own(p, 'stations').length > 2 && Object.keys(first.blueprints(p)).length > 5 && first.offers().length > 2);
    for (let b = 0; first.owners.has(p) || first.read(CLAIMS + '/names')[p] !== ''; b++) { assert.ok(b < 160); for (const g of both) { turns(g); g.block(); } } assert.deepEqual(leftOf(first, old, p), []);
    // numbers go on: those of the World in which nobody held it are given the same start, and then nothing at all may differ
    const mark = first.read(`${CLAIMS}/last/${p}`); assert.ok(mark.i > 3); fresh.state.apply([[`${CLAIMS}/last/${p}`, J(mark)]]);
    const but = new RegExp(`^(${CLAIMS}/count|${WILD}/back/${p}|${MARKET}/shut/${p})$`); same(first, fresh, but, `seed ${seed}: the plot is free`);
    for (const g of both) { g.lot = () => drawOf(g, p); assert.equal(claimed(g, who, 'Ana'), p); begins(g, p, () => { for (const q of g.owners.keys()) if (q !== p) ok(g.turn(q)); }); } same(first, fresh, but, `seed ${seed}: it has begun`);
    const dice2 = [dice(seed + 50), dice(seed + 50)];
    for (let b = 0; b < 100; b++) { both.forEach((g, i) => { g.block(); lives(g, p, dice2[i]); for (const q of g.owners.keys()) ok(g.turn(q)); }); if (b % 10 === 9) same(first, fresh, but, `seed ${seed}, block ${b}`); }
    assert.ok(first.own(p, 'land').parts > 0 && roll(2) < 2);
  }
});

/** The same box once more. */
function copyOf(g) { const h = new Lands(TEXTS); h.state.apply([...g.state.pairs()]); h.num = g.num; h.height = g.height; h.waiting = g.waiting.map((m) => ({ ...m })); h.fates = new Map(g.fates); h.last = new Map(g.last); h.known(); return h; }
let done = 0;
for (const seed of [21, 22, 23, 24]) test(`after random play with trade, raids and digging, seed ${seed}: what is left of the last holder changes nothing for the next`, { timeout: 90000 }, () => {
  const { bad, g } = absences(seed, { blocks: 100 }); assert.equal(bad, null); while (g.read(CLAIMS + '/wait')) g.block(); g.block(); const p = g.read(CLAIMS + '/names').findIndex((n, q) => n === '' && g.read(`${CLAIMS}/last/${q}`) !== null); if (p < 0) return; done++;
  const a = copyOf(g), b = copyOf(g), last = a.read(`${CLAIMS}/last/${p}`), rid = [[`${CLAIMS}/last/${p}`, J({ at: 0, away: 0, i: last.i, n: last.n, who: '' })], [`${WILD}/back/${p}`, null], [`${MARKET}/shut/${p}`, null]];
  for (const [k, v] of b.state.pairs()) { if (k.startsWith(`${WILD}/${p}/owed/`) || (k.startsWith(LAND + '.') && k.endsWith('/owed/' + p)) || (k.startsWith(WILD + '/') && k.endsWith('/owed/' + p)) || k === `${MARKET}/owed/${p}`) rid.push([k, null]); void v; }
  b.state.apply(rid);
  const but = new RegExp(`^(${CLAIMS}/last/${p}|${WILD}/back/${p}|${MARKET}/shut/${p}|${WILD}/\\d+/owed/\\d+|${LAND}\\.[0-9a-f]+/(owed/\\d+|got))$`), rolls = [dice(seed), dice(seed)];
  for (const x of [a, b]) { x.lot = () => drawOf(x, p); assert.equal(claimed(x, newcomer(77), 'Eve'), p); begins(x, p, () => { for (const q of x.owners.keys()) if (q !== p && x.begun(q)) ok(x.turn(q)); }); }
  for (let n = 0; n < 100; n++) { [a, b].forEach((x, i) => { x.block(); lives(x, p, rolls[i]); for (const q of x.owners.keys()) if (x.begun(q)) ok(x.turn(q)); }); if (n % 10 === 9) same(a, b, but, `seed ${seed}, block ${n}`); }
  assert.deepEqual(a.own(p, 'got'), b.own(p, 'got'));
});
test('and three of those Worlds at the least had a free plot to claim', () => { assert.ok(done >= 3, String(done)); });
