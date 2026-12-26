// What gathering beyond one's land may use (blockchain/CONTRACT.md row 9e): an ask at a keeper with the most nodes there may be fits in the fuel of a message, at a land and
// at chain.wild; no piece of the turn of a land whose units are all abroad passes what land.era counts for it, though four keepers of 61 nodes are looked through;
// and 24 lands of 12 settlers all abroad go on, each turn within what it may use. So too with rivals (row 9e2): an ask of the block in which another land's emptied the node
// gets nothing, and its message ends; the look for rivals beside the nodes (chain.world, `beside`) stops at the fuel it was given; and the 24 lands go on two by two at one node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { toD } from '../game/numbers.mjs';
import { withPieces } from '../game/lands-core.js';
import { Lands, LAND_INBOX, WILD, WILD_INBOX, WORLD, TURN_FUEL } from '../game/lands.js';
import { TEXTS, besieged, sent, tell } from './lands-war.js';
import { abroadInput, aroundOf } from './lands-grounds.js';
import { pairedInput } from './lands-rivals.js';

const J = JSON.stringify, A = 7, V = 6, MOST = 61; // no region of the game has more than 50 nodes
/** n nodes of one kind round (x, z), numbered from `first`; those before `full` empty. */
const nodesAt = (n, first, x, z, { empty = () => false, own = false, kind = 'crystal_node', by = 0 } = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['n' + (first + i), { amount: empty(i) ? 0 : 5, by: empty(i) ? by : 0, kind, max: 12, n: first + i, own, regrow: empty(i) ? 1e6 : 0, x: x + (i % 10) * 11000, z: z + Math.floor(i / 10) * 11000 }]));

test('an ask at the keeper with the most nodes, all changed before, for four units, with all that may be owed before it: within the fuel of a message', { timeout: 60000 }, (t) => {
  const { g } = besieged({ n: 12, V, some: [V, A], weapon: 0, at: () => null }), by = g.own(A, 'units').map((u) => u.id), many = nodesAt(MOST, 1000, 234567, 345678), used = {};
  const taken = Object.fromEntries(Object.keys(many).map((id, i) => [id, i % 4 === 1 ? [0, 1234567, 1234567] : [12]])), owed = Array.from({ length: 8 }, (_, i) => [i + 1, by[0], { crystal: 10, iron_ore: 3 }, 240000, 240000, 'n' + (1020 + i)]);
  const asks = (n, plot) => Array.from({ length: n }, (_, i) => [7, 'n' + (1000 + 2 * i), by[i], 9, 1, g.height, plot]);
  const wild = (value) => g.call(WILD, WILD_INBOX.entry, null, null, WILD_INBOX.fuel, { block: g.height, carry: [], from: g.name(A), fuel: WILD_INBOX.fuel, number: 1, payer: g.owners.get(A), value: canon(value) });
  for (const n of [1, 4]) {
    for (const [k, v] of [['nodes', many], ['taken', taken], ['owed/' + A, owed], ['due', null]]) g.put(V, k, v);
    g.state.apply([['nodes', many], ['taken', taken], ['owed/' + A, owed]].map(([k, v]) => [`${WILD}/12/${k}`, canon(v)]));
    g.block();
    for (const [who, r] of [['a land', tell(g, V, g.name(A), asks(n, V))], ['chain.wild', wild(asks(n, 12))]]) { assert.equal(r.ending, 0, who + ': ' + r.text); used[`${who}, ${n}`] = r.fuel; }
    // done in the message, and not left to the land's turn
    assert.equal(g.own(V, 'due'), null);
    for (const rows of [g.own(V, 'owed/' + A), g.read(`${WILD}/12/owed/${A}`)]) assert.equal(rows.length, 8 + n);
  }
  t.diagnostic(J(used));
  assert.ok(Math.max(...Object.values(used)) <= LAND_INBOX.fuel, J(used));
});

// A thing's name is a letter, the plot, a point and a count, 11 characters at most; names of 9 count to 99,999. No land comes to keep more than 54 nodes with all it may plant (1,000 Worlds of other seeds).
for (const [chars, nodes] of [[5, MOST], [9, 55], [11, 52]]) test(`any message finds up to eight asks of four lands waiting at the keeper of ${nodes} nodes, names of ${chars} characters: it ends within its fuel, and an empty one brings them on`, { timeout: 60000 }, (t) => {
  const long = (id) => id[0] + id.slice(1).padStart(chars - 1, '1'), node = (i) => long('n' + (1000 + i));
  const others = [1, 5, 8, 11], { g } = besieged({ n: 12, V, some: [V, A, ...others], weapon: 0, at: () => null }), many = Object.fromEntries(Object.entries(nodesAt(nodes, 1000, 234567, 345678)).map(([id, n]) => [long(id), n])), ids = (p) => g.own(p, 'units').map((u) => long(u.id)), by = ids(A), vs = g.own(V, 'units').map((u) => u.id), seen = g.own(V, 'seen');
  const taken = Object.fromEntries(Object.keys(many).map((id, i) => [id, i % 4 === 1 ? [0, 1234567, 1234567] : [12]])), ask = (p, i) => [7, node(2 * i), ids(p)[i], 9, 1, g.height, V], times = (k, f) => Array.from({ length: k }, (_, i) => f(i));
  const blow = (id, i) => [0, id, by[i], 0, 1, g.height, 0], says = { empty: () => [[4, '', '', 0, 1, g.height, 0]] };
  for (const k of [1, 2, 3, 4]) says[k + ' asks'] = () => times(k, (i) => ask(A, i));
  for (const k of [1, 2, 3, 6, 12]) { says[k + ' blows'] = () => times(k, (i) => blow(vs[i], i)); says[k + ' blows at nobody'] = () => times(k, (i) => blow('u0', i)); }
  let most = [0];
  for (const each of [4, 2, 1]) for (let n = 0; n <= 8; n++) for (const [what, value] of Object.entries(says)) {
    for (const p of [A, ...others]) g.put(V, 'owed/' + p, times(8, (i) => [i + 1, ids(p)[0], { crystal: 10, iron_ore: 3 }, 240000, 240000, node(20 + i)]));
    for (const [k, v] of [['nodes', many], ['taken', taken], ['seen', seen]]) g.put(V, k, v);
    g.block();
    g.put(V, 'due', n ? times(n, (i) => { const p = others[Math.floor(i / each) % 4]; return [p, ask(p, i % 4)]; }) : null);
    const r = tell(g, V, g.name(A), value()), left = (g.own(V, 'due') || []).length, say = `${n} wait, ${each} of a land, ${what}`, asks = what.endsWith('asks') ? parseInt(what, 10) : 0;
    if (n + asks > 8) { assert.match(r.text, /too many asks wait/, say); assert.equal(left, n); continue; }
    assert.equal(r.ending, 0, say + ': ' + r.text);
    assert.ok(left < n + asks || (n + asks === 0 && left === 0) || what.includes('blows'), `${say}: ${left} left`);
    if (r.fuel > most[0]) most = [r.fuel, say];
  }
  t.diagnostic(J(most));
  assert.ok(most[0] <= LAND_INBOX.fuel, J(most));
});

test('asks for nodes that other lands\' asks emptied in the same block: they get nothing, what the others were granted stays theirs, and the message ends whatever waits to be taken', { timeout: 60000 }, (t) => {
  const others = [1, 5, 8, 11], { g } = besieged({ n: 12, V, some: [V, A, ...others], weapon: 0, at: () => null }), ids = (p) => g.own(p, 'units').map((u) => u.id), by = ids(A), times = (k, f) => Array.from({ length: k }, (_, i) => f(i));
  const wild = (value) => g.call(WILD, WILD_INBOX.entry, null, null, WILD_INBOX.fuel, { block: g.height, carry: [], from: g.name(A), fuel: WILD_INBOX.fuel, number: 1, payer: g.owners.get(A), value: canon(value) });
  const most = { land: [0], wild: [0] };
  let tried = 0;
  // the keeper's nodes, all changed since its turn or none; what waits to be taken by the asker and by the others; the asks, those for emptied nodes, by how many lands
  for (const nodes of [14, 32, 44, 50, MOST]) for (const changed of [0, nodes]) for (const mine of [0, 4, 8, 11]) for (const its of [0, 8]) for (const n of [1, 2, 4]) for (const [c, of] of [[1, 1], [n, 1], [n, 4]]) {
    const H = g.height + 1, many = nodesAt(nodes, 1000, 234567, 345678), row = (p) => (i) => [i + 1, ids(p)[0], { crystal: 10, iron_ore: 3 }, 240000, 240000, 'n' + (1020 + i)];
    const taken = Object.fromEntries(Object.keys(many).slice(0, changed).map((id) => [id, [12]]));
    for (let i = 0; i < c; i++) taken['n' + (1000 + 2 * i)] = [0, 1234567, 1234567];
    const owed = (p) => (p === A ? times(mine, row(p)) : [...times(its, row(p)), ...times(4, (i) => { const x = many['n' + (1000 + 2 * i)]; return [H, ids(p)[i], { crystal: 5 }, x.x, x.z, 'n' + (1000 + 2 * i)]; })]);
    g.block();
    for (const [k, v] of [['nodes', many], ['taken', taken], ...[A, ...others].map((p) => ['owed/' + p, owed(p)])]) { g.put(V, k, v); g.state.apply([[`${WILD}/12/${k}`, canon(v)]]); }
    g.put(V, 'due', null);
    const asks = (plot) => times(n, (i) => [7, 'n' + (1000 + 2 * i), by[i], 5, 1, H, plot]), say = J({ nodes, changed, mine, its, n, c, of });
    for (const [who, r, rows] of [['land', tell(g, V, g.name(A), asks(V)), (p) => g.own(V, 'owed/' + p)], ['wild', wild(asks(12)), (p) => g.read(`${WILD}/12/owed/${p}`)]]) {
      assert.equal(r.ending, 0, `${who} ${say}: ${r.text}`);
      if (r.fuel > most[who][0]) most[who] = [r.fuel, say];
      // of an emptied node there are the five it gave, all with who was granted them
      const at = (p, i) => (rows(p) || []).filter((o) => o[0] === H && o[3] === many['n' + (1000 + 2 * i)].x && o[4] === many['n' + (1000 + 2 * i)].z).reduce((k, o) => k + (o[2].crystal || 0), 0);
      for (let i = 0; i < c; i++) { assert.deepEqual([at(A, i), at(others[i % of], i)], [0, 5], say); }
    }
    tried += c;
  }
  t.diagnostic(J({ most, of: tried }));
  assert.ok(Math.max(most.land[0], most.wild[0]) <= LAND_INBOX.fuel, J(most));
});

test('the look for rivals beside the nodes: with 22 lands of twelve there, whatever they are ordered to, it uses no more than it was given and 20,000, and then takes every node for shared; with one land near, the node it was sent to alone', { timeout: 60000 }, (t) => {
  const others = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== V && p !== 12), { g } = besieged({ n: 12, V, some: [V, ...others], weapon: 0, at: () => null }), step = g.num.world.step, at = (p) => [(p % 5) * step, Math.floor(p / 5) * step], [fx, fz] = at(V);
  const list = Object.entries(g.own(V, 'nodes')).filter(([, n]) => ['tree', 'rock', 'bush', 'reeds'].includes(n.kind)).slice(0, 12), used = {};
  const ask = (most, k) => { const r = g.call(WORLD, 'beside', { most, nodes: Object.fromEntries(list.slice(0, k).map(([id, n]) => [id, [id, V, n.x, n.z]])), plot: V, world: g.num.world }, 'anyone'); assert.equal(r.ending, 0, r.text); return r; };
  const home = new Map(others.map((p) => [p, g.own(p, 'units')]));
  const come = (lands) => {
    for (const p of others) { const [x, z] = at(p); g.put(p, 'units', home.get(p).map((u, i) => { const n = list[i][1]; return lands.includes(p) ? { ...u, x: n.x + 13000 + fx - x, z: n.z + fz - z } : u; })); }
    g.block();
    for (const p of [V, ...others]) assert.equal(g.turn(p).ending, 0);
    g.block();
  };
  const order = (lands, node) => { for (const p of lands) sent(g, p, g.own(p, 'units').map((u) => u.id), { type: 'gather', nodeId: list[node][0], plotId: V }); };
  // the whole look, the others at home and one land there: nothing without an order, and then the node it was sent to
  come([A]);
  assert.deepEqual(ask(60000, 12).result, {});
  order([A], 3);
  g.block();
  assert.deepEqual(ask(60000, 12).result, { [list[3][0]]: true });
  come(others);
  for (const say of ['one ordered', 'all at one node']) {
    for (const most of [20000, 60000]) for (const k of [1, 4, 12]) {
      const r = ask(most, k);
      used[`${say}, ${most}, ${k}`] = r.fuel;
      assert.ok(r.fuel <= most + 20000, `${say}: ${r.fuel} of ${most}`);
      assert.equal(Object.keys(r.result).length, k, 'not all looked at: every node counts as shared');
    }
    order(others, 0);
    g.block();
  }
  t.diagnostic(J(used));
});

test('no piece of a turn passes what is counted for it with all 12 units abroad, their nodes run out and four keepers of 61 nodes looked through', { timeout: 60000 }, (t) => {
  const { g } = besieged({ n: 12, V, some: [V, A, 8, 13], weapon: 0, texts: { ...TEXTS, land: withPieces(TEXTS.land, 'max') }, at: () => null }), W = g.num.world, most = {};
  // the corner of the wild where the grounds of 7, 8, 12 (nobody's) and 13 meet, in land 7's frame and in theirs
  const c = W.wild + W.plot + W.wild / 2, dx = { 7: 0, 8: 1, 12: 0, 13: 1 }, dz = { 7: 0, 8: 0, 12: 1, 13: 1 }, full = [toD(100), toD(100), toD(100)];
  for (const p of [7, 8, 12, 13]) {
    // all near but empty, so that the nearest is looked for among all; one with goods for each unit to work at
    const all = nodesAt(MOST, 1000 * p, c - 50000 - dx[p] * W.step, c - 30000 - dz[p] * W.step, { kind: 'tree', empty: (i) => i > 3, by: 1e9 });
    if (g.owners.has(p)) g.put(p, 'nodes', all); else g.state.apply([[`${WILD}/${p}/nodes`, canon(all)]]);
  }
  g.put(A, 'land', { ...g.own(A, 'land'), nodes: MOST });
  g.put(A, 'units', g.own(A, 'units').map((u, i) => ({ ...u, needs: full, x: c + i * 3000 - 18000, z: c - 6000 })));
  g.block();
  g.own(A, 'units').forEach((u, i) => { const p = [8, 12, 13][i % 3]; sent(g, A, [u.id], { type: 'gather', nodeId: 'n' + (1000 * p + (i >> 2)), plotId: p }); });
  let asked = 0;
  for (let b = 0; b < 40; b++) {
    g.block();
    asked += g.applied.length;
    for (const p of [8, 13]) assert.equal(g.turn(p).ending, 0);
    const land = g.own(A, 'land'), sizes = { nodes: land.nodes, stations: land.stations, units: 12, water: land.water.length }, r = g.turn(A);
    assert.equal(r.ending, 0, r.text);
    for (const [k, v] of Object.entries(r.result.m || {})) most[k] = Math.max(most[k] || 0, v);
    // land.era: unitCost, fightCost, 16,000 more for one that gathers abroad; a letter is chosen with room for a sending, and sent with room for one
    const unit = 5000 + Math.max(sizes.nodes * 160 + sizes.stations * 50, sizes.stations * 230 + sizes.water * 130 + sizes.units * 100);
    assert.ok(most.war <= unit + 30000 + 16000 && most.unit <= unit + 30000 && most.post <= 2 * 55000 && most.end <= 6000 + 12 * 1000 + MOST * 110, `${b}: ${J(most)}, a unit ${unit}`);
  }
  t.diagnostic(J({ asked, most }));
  assert.ok(asked > 6 && most.war > 0);
});

for (const [say, input, whole] of [['', () => abroadInput(12, { at: aroundOf }), 0.85], [', two lands at each', () => pairedInput(12), 0.92]]) test(`24 lands of 12 settlers, all at other keepers' nodes${say} for 45 blocks: every turn ends within what it may use and does a tick at least`, { timeout: 60000 }, (t) => {
  const { setup, orders, rivals = 0 } = input(), g = new Lands(TEXTS), fuel = [], ticks = [], mail = new Map();
  assert.equal(g.setup(setup, { ticks: 10 }).ending, 0);
  assert.ok(orders.length >= 280 && (!say || rivals >= 240), 'units at work abroad: ' + orders.length);
  for (const o of orders) sent(g, o.plot, o.units, o.order);
  for (let b = 0; b < 45; b++) {
    const r = g.tick();
    assert.equal(r.ending, 0, r.text);
    for (const x of r.runs) { fuel.push(x.fuel); ticks.push(x.ticks); }
    for (const m of g.applied) { assert.equal(m.ending, 0); mail.set(m.to, [...(mail.get(m.to) || []), m.fuel]); }
  }
  fuel.sort((a, b) => a - b);
  t.diagnostic(J({ median: fuel[fuel.length >> 1], worst: fuel.at(-1), whole: ticks.filter((x) => x === 10).length, turns: ticks.length, fewest: Math.min(...ticks), asks: [...mail.values()].flat().length, dearest: Math.max(...[...mail.values()].flat()) }));
  assert.ok(fuel.at(-1) <= TURN_FUEL && Math.min(...ticks) >= 1);
  assert.ok(ticks.filter((x) => x === 10).length > whole * ticks.length, 'nearly all do their ten ticks');
  for (const p of g.owners.keys()) assert.ok(g.own(p, 'turn').t >= setup.tick + 400, `land ${p} at tick ${g.own(p, 'turn').t}`);
});
