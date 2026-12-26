// What a page and a player's AI read and are told around claims and lands given up (blockchain/CONTRACT.md rows 12a and 12b): the reader for a land that has not begun, a truce by the state's block, names that are no text,
// orders of any form in the notices, the words of a beginning; and what a beginning costs beside neighbours who built up to their borders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAIMS, LAND, LandsReader, WILD } from '../game/lands.js';
import { noticesOf } from '../game/notices.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { START } from '../../sim/rules.js';
import { away, claimed, drawOf, newcomer, sated, untilFree, worldOf } from './lands-absent.js';

const J = JSON.stringify, ok = (r) => { assert.equal(r.ending, 0, `${r.text} (line ${r.line})`); return r.result; };
const readerOf = (g) => new LandsReader(null, (k) => g.state.get(k), new Map()).known();

test('a land that was claimed and has not begun: its goods are those it begins with, it has no needs yet, and no reading throws', () => {
  const { g } = worldOf(3, 2, { claim: away() }), who = newcomer(1), p = claimed(g, who), r = readerOf(g); assert.ok(r.owners.has(p) && !r.begun(p));
  assert.deepEqual(r.stock(p).s, START.stock ?? r.read(`${CLAIMS}/land/${p}`).stock.goods); assert.equal(r.needs(p), null); assert.equal(r.told(p), null); assert.equal(r.truce(p), false); assert.deepEqual(r.unitsOf(p), []); assert.equal(r.stock(12), null); assert.equal(r.needs(12), null);
  assert.ok(Object.keys(r.kept(p)).length > 0); assert.deepEqual(r.closing(), []); assert.equal(r.gaveUp(who), null); assert.equal(r.gaveUp(newcomer(9)), null);
});

test('the words around a beginning are a player\'s', () => {
  const { g } = worldOf(3, 2, { claim: away() }), who = newcomer(1), p = claimed(g, who), at = `${LAND}.${who}`, window = LAND_NUMBERS.claim.window; g.block();
  const early = g.call(at, 'order', { units: [], order: { type: 'home' } }, who); assert.notEqual(early.ending, 0); assert.equal(early.text, 'your land has not begun: take a turn first');
  const first = ok(g.turn(p)); assert.equal(first.why, `Your land is being prepared: take a turn in one of the next ${window} blocks, and it begins`);
  for (let b = 0; b < window + 2; b++) g.block(); const late = ok(g.turn(p)); assert.match(late.why, /^Your land (was prepared and no turn followed: it can be prepared again from block \d+ on\. Take two turns then, one after the other|is being prepared)/);
  for (const w of [early.text, first.why, late.why]) assert.doesNotMatch(w, /chain\.|plot|participant/);
});

test('a truce goes by the block of the state, not by the last turn of any land', () => {
  const { g } = worldOf(3, 2, {}), [p, q] = [...g.owners.keys()], truce = g.read('chain.world/war').truce; g.block(); for (const x of [p, q]) ok(g.turn(x)); const awake = g.own(p, 'pace').awake;
  for (const n of [truce - 1, truce]) { g.height = awake + n - 1; g.block(); const r = readerOf(g); assert.equal(r.truce(p, g.height), n >= truce); assert.equal(r.told(p, g.height).truce, n >= truce); assert.deepEqual(r.told(p, g.height).truces, n >= truce ? [q] : []); assert.equal(r.truce(p), false); }
});

test('a name, a description or a colour that is no text is refused in the game\'s words before anything is signed', () => {
  const { g } = worldOf(3, 2, { claim: away() }), p = [...g.owners.keys()][0], text = (r) => { assert.notEqual(r.ending, 0); return r.text; };
  for (const name of [5, null, {}, ['a'], true]) { assert.equal(text(g.claim(newcomer(1), { name })), 'Invalid name.'); if (name !== null) assert.equal(text(g.rename(p, { player: name })), 'Invalid name.'); }
  for (const k of ['name', 'description', 'color']) assert.equal(text(g.rename(p, { [k]: 7 })), k + ' must be a string'); for (const x of [null, [], 'Ana', 3]) { assert.match(text(g.claim(newcomer(1), x)), /is a record/); assert.match(text(g.rename(p, x)), /is a record/); }
  ok(g.claim(newcomer(1), { name: 'Ana' })); ok(g.rename(p, { name: 'A land', description: null }));
});

test('orders of any form tell nothing and break nothing', () => {
  const { g } = worldOf(3, 2, { claim: away() }), p = [...g.owners.keys()][0], before = g.told(p, g.height); g.block(); ok(g.turn(p)); const after = g.told(p, g.height), plain = noticesOf({ before, after });
  const orders = [{ entry: 'order' }, { entry: 'order', input: null }, { entry: 'order', input: {} }, { entry: 'order', input: { units: 5 } }, { entry: 'order', input: { units: null } }, { entry: 'build', input: null, result: { id: 'u1' } }, { entry: 'build', input: {}, result: null }, null, undefined, {}];
  for (const memory of [undefined, null, {}, { muted: null }]) for (const list of [orders, null, undefined, []]) assert.deepEqual(noticesOf({ memory, before, after, orders: list }).list, plain.list);
});

test('what a player is told whose land was given up, and nothing when another was given up there since', () => {
  const { g } = worldOf(3, 2, { claim: away(), num: sated }), [p, q] = [...g.owners.keys()], who = g.owners.get(p); while (g.owners.has(p)) { g.block(); ok(g.turn(q)); }
  const r = readerOf(g), told = r.gaveUp(who); assert.deepEqual([told.plot, told.at, told.clearing], [p, g.height, true]); assert.deepEqual(r.closing().map((c) => [c.plot, c.who, c.at, c.shut]), [[p, who, g.height, null]]); assert.equal(r.told(p), null); assert.equal(r.stock(p), null);
  untilFree(g, p, { turns: () => [q] }); assert.equal(readerOf(g).gaveUp(who).clearing, false); g.lot = () => drawOf(g, p); const other = newcomer(2); assert.equal(claimed(g, other), p); assert.equal(readerOf(g).gaveUp(who).plot, p); assert.equal(readerOf(g).gaveUp(other), null);
  while (g.owners.has(p)) { g.block(); ok(g.turn(q)); } untilFree(g, p, { turns: () => [q] }); assert.equal(readerOf(g).gaveUp(who), null); assert.equal(readerOf(g).gaveUp(other).plot, p);
});

test('a land begins beside neighbours who built up to their borders, with loads owed to all: within the fuel that the claims of row 12a were given', (t) => {
  const { g } = worldOf(2, 23, {}), P = 25, p = Array.from({ length: P }, (_, q) => q).filter((q) => !g.owners.has(q) && q !== 12)[0], beside = [...g.owners.keys()].filter((q) => Math.abs((q % 5) - (p % 5)) <= 1 && Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) <= 1), fuel = {}; let walls = 0;
  for (const q of beside) { g.put(q, 'stock', { goods: { wood: 3000 }, room: 9000 }); g.block(); for (const [x, z, sx, sz] of [[6, 0.15, 12, 0.3], [18, 0.15, 12, 0.3], [6, 23.85, 12, 0.3], [18, 23.85, 12, 0.3], [0.15, 6, 0.3, 11], [0.15, 18, 0.3, 11], [23.85, 6, 0.3, 11], [23.85, 18, 0.3, 11]]) { if (g.build(q, { type: 'place', parts: [{ shape: 'box', material: 'wood', x, y: 0, z, sx, sy: 1, sz, rot: 0 }] }).ending === 0) walls++; g.block(); g.turn(q); } }
  assert.ok(beside.length >= 3 && walls >= 5 * beside.length, J([beside, walls]));
  g.lot = () => drawOf(g, p); assert.equal(claimed(g, newcomer(1)), p); g.block(); ok(g.turn(p)); g.block(); const alone = g.turn(p); assert.equal(ok(alone).begun, true); fuel.walls = alone.fuel;
  // the same World before that claim, with twelve loads that each of the others has not taken
  const b = worldOf(2, 23, {}).g; for (const [k, v] of g.state.pairs()) if (!k.includes(newcomer(1)) && !k.startsWith(CLAIMS + '/')) b.state.apply([[k, v]]); b.height = g.height; b.block(); b.lot = () => drawOf(b, p); assert.equal(claimed(b, newcomer(2)), p); b.block(); ok(b.turn(p));
  b.state.apply([...b.owners.keys()].filter((q) => q !== p).map((q) => [`${WILD}/${p}/owed/${q}`, J(Array.from({ length: 12 }, (_, i) => [b.height, `u${q}.10${i}`, { iron_ore: 8, sand: 2 }, 345678, 456789, `n${p}.1000000`]))])); b.block();
  const r = b.turn(p); assert.equal(ok(r).begun, true); fuel.loads = r.fuel; assert.equal(b.own(p, 'owed/' + [...b.owners.keys()].find((q) => q !== p)).length, 12); t.diagnostic(J(fuel)); assert.ok(fuel.walls <= 245000 && fuel.loads <= 245000, J(fuel));
});
