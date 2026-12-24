// Units that gather beyond their land, each situation beside the real game (blockchain/CONTRACT.md row 9e, game/situations.mjs GROUND): at another land's trees, in
// the crater, in the wild whoever keeps it, two lands at the last items of a node, a bush waited for, gatherers struck on another's ground, a truce that begins
// while they work; at a tick a block and at ten. Every load of the game comes home here, the same goods, later by the waits for a keeper's answer: a unit
// asks in one block, the keeper hears in the next, and its land sees it in the one after. What differs besides is written here with its cause.
// Then what an order to gather needs, with the reasons it is refused for, and where an AI finds the nodes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { toD } from '../game/numbers.mjs';
import { GROUND_SITUATIONS } from '../game/situations.mjs';
import { WILD, WORLD } from '../game/lands.js';
import { besieged, place, sent } from './lands-war.js';
import { grounds, TRUCE } from './lands-grounds.js';

const J = JSON.stringify;
/** What the first ask, the way to the next node seen a little later and the last step to the stockpile may add, in ticks: two blocks an ask, one more for the rest of each. */
const may = (asks, T) => (asks === 0 ? T - 1 : 3 * T * asks + 2 * T);
/** Loads that differ, by unit; early: who comes home before the game's, in ticks at most; dead: who dies at another time, in ticks at most; goods: a land's stock against the game's. */
const WANT = {
  // its way to the vein is two ticks shorter here than in the game (another path of the same cells), and the wait for the answer to its one item takes back one of them
  last: () => ({ early: { u578: 1 } }),
  // the armed settler goes for the next gatherer it sees on its ground when the first is dead. At ten ticks a block the second still waits there for its answer,
  // and dies with the load the game's brings home; at one it dies as in the game, on its way back
  struck: (T) => ({ dead: T === 1 ? { u659: 2, u660: 4 } : { u659: 11, u660: 109 }, loads: T === 1 ? {} : { u660: [['wood', 10, 0]] } }),
  // what it dug and had not asked for when the truce came is refused and stays in the tree; the game's has it in its hands and brings it home
  truce: (T) => ({ loads: { u659: [['wood', T === 1 ? 5 : 6, 0]] } }),
};
for (const T of [1, 10]) for (const name of GROUND_SITUATIONS) test(`${name} at ${T} tick${T > 1 ? 's' : ''} a block: every load of the game comes home, but what is said here`, { timeout: 60000 }, () => {
  const r = grounds(name, T), want = { loads: {}, dead: {}, early: {}, ...(WANT[name] ? WANT[name](T) : {}) };
  assert.equal(r.late, 0, 'every turn did its ticks');
  let compared = 0, asked = 0;
  for (const [id, [game, here]] of Object.entries(r.brought)) {
    if (want.loads[id]) {
      const all = (l) => l.reduce((n, [bag]) => { for (const [k, v] of Object.entries(bag)) n[k] = (n[k] || 0) + v; return n; }, {});
      for (const [good, a, b] of want.loads[id]) assert.deepEqual([id, all(game)[good] || 0, all(here)[good] || 0], [id, a, b]);
      continue;
    }
    for (const [i, [bag, t]] of game.entries()) {
      const asks = (r.asks[id] || []).filter((x) => x <= t + may(3 * (i + 1), T) && (!here[i] || x <= here[i][1])).length;
      // still on its way when the situation ends
      if (!here[i] && t + may(asks, T) >= r.s.ticks) continue;
      assert.ok(here[i], `${id} never brings ${J(bag)}, in the game at ${t}`);
      assert.deepEqual([id, here[i][0]], [id, bag]);
      const late = here[i][1] - t;
      assert.ok(late >= -(want.early[id] ?? 0) && late <= may(asks, T), `${id} brings ${J(bag)} ${late} ticks later after ${asks} asks`);
      compared++; asked += asks;
    }
    assert.ok(here.length <= game.length, id + ' brings no more than in the game');
  }
  assert.ok(name === 'truce' || name === 'struck' || compared > 0);
  // who dies, and when
  const at = (list) => Object.fromEntries(list);
  const [game, here] = r.died.map(at);
  assert.deepEqual(Object.keys(here).sort(), Object.keys(game).sort());
  for (const id of Object.keys(game)) assert.ok(Math.abs(game[id] - here[id]) <= (want.dead[id] ?? 0), `${id} dies at ${here[id]}, in the game at ${game[id]}`);
  // two lands share the last five of a vein as in the game, 4 and 1 (row 9e2: before, one had all): nothing more than there was
  if (name === 'last') { assert.deepEqual(['u524', 'u578'].map((id) => r.brought[id].map((l) => l.reduce((n, [bag]) => n + (bag.gold || 0), 0))), [[4, 4], [1, 1]]); const gold = r.s.lands.reduce((n, p) => n + (r.stock[p][1].gold || 0), 0); assert.equal(gold, 5); assert.equal(r.stock[7][1].wood + r.stock[13][1].wood, 25); }
  if (T === 1 && !['struck', 'truce'].includes(name)) { for (const p of r.s.lands) assert.deepEqual([p, r.stock[p][1]], [p, r.stock[p][0]]); assert.deepEqual(r.nodes, [], 'and every node holds what the game\'s does'); }
  if (name === 'struck') {
    // the load of the first lies where it died, what the death drop leaves of it; what was dug and not asked for is in no heap
    const heaps = r.g.loot().map((l) => l.i);
    assert.deepEqual(heaps, T === 1 ? [{ wood: 8 }] : [{ wood: 8 }, { wood: 10 }]);
  }
  if (name === 'truce') assert.deepEqual(r.nodes.map((n) => n[2]), [8], 'the tree in truce has all it had');
  if (name === 'bush') assert.ok(asked >= 2, 'it came back to the bush that grew again');
});

test('an order to gather names the plot whose ground a node is on; it is refused by what the last block shows, with what mends it', { timeout: 60000 }, () => {
  const { g } = besieged({ n: 3, some: [6, 7], weapon: 0, lands: { truce: TRUCE }, at: () => null }), A = 7, B = 6, u = g.own(A, 'units')[0].id;
  // as an AI finds them: who holds the plot says whose key has its nodes
  const holders = g.read(`${WORLD}/holders`), keeper = (p) => (holders[p] === '' ? `${WILD}/${p}/nodes` : `chain.land.${holders[p]}/nodes`);
  const at = (p, f) => { const [id] = Object.entries(g.read(keeper(p))).find(([, n]) => f(n)) || []; assert.ok(id, 'a node on ' + p); return id; };
  assert.equal(holders[B], g.owners.get(B)); assert.equal(holders[12], '');
  const tree = at(B, (n) => n.own && n.kind === 'tree'), wild = at(B, (n) => !n.own && n.kind === 'tree'), gold = at(12, (n) => n.own && n.kind === 'gold_vein'), pond = at(12, (n) => n.kind === 'pond'), mine = at(A, (n) => n.own && n.kind === 'tree');
  const give = (order) => { const r = g.order(A, [u], { type: 'gather', ...order }); return r.ending === 0 ? null : r.text; }, tools = (goods) => { g.put(A, 'stock', { ...g.own(A, 'stock'), goods }); };
  tools({});
  const none = 'no such node there: name the plot whose ground it is on, or in the wild the nearest, as plotId';
  assert.deepEqual([
    give({ nodeId: mine }), give({ nodeId: mine, plotId: A }), give({ nodeId: tree }), give({ nodeId: tree, plotId: B }), give({ nodeId: wild, plotId: B }), give({ nodeId: tree, plotId: 12 }), give({ nodeId: tree, plotId: 3 }), give({ nodeId: 'n0', plotId: B }),
  ], [null, null, none, null, null, none, none, none]);
  for (const plotId of [-1, 25, 1e9]) assert.equal(give({ nodeId: tree, plotId }), "a plot is 0 to the World's last");
  assert.match(give({ nodeId: gold, plotId: 12 }), /tools/);
  tools({ stone_tools: 1 });
  assert.match(give({ nodeId: gold, plotId: 12 }), /tools/);
  tools({ iron_tools: 1 });
  assert.equal(give({ nodeId: gold, plotId: 12 }), null);
  assert.match(give({ nodeId: pond, plotId: 12 }), /water/);
  // malformed values are refused, not taken for something else
  for (const x of [{ nodeId: null, plotId: B }, { nodeId: tree, plotId: 'chain' }, { nodeId: tree, plotId: 6.5 }, { nodeId: tree, plotId: [6] }, { nodeId: {}, plotId: B }]) { let r; try { r = g.order(A, [u], { type: 'gather', ...x }); } catch { continue; } assert.notEqual(r.ending, 0, J(x)); }
  // land 6 stands still: a truce. Its own ground is refused, the wild it keeps is not
  for (let i = 0; i <= TRUCE; i++) { g.block(); assert.equal(g.turn(A).ending, 0); }
  g.block();
  assert.equal(give({ nodeId: tree, plotId: B }), 'that land is in truce: its owner is away, and the nodes of its ground are its own');
  assert.equal(give({ nodeId: wild, plotId: B }), null);
  // and its participant finds the order it gave as it gave it
  assert.deepEqual(Object.values(g.own(A, 'given')).flat().at(-1).order, { node: wild, plot: B, type: 'gather' });
});

test('two equal lands at a full node have half each, as in the game: each asks once, in the same block, for the five it dug, whichever has the lower name', { timeout: 60000 }, () => {
  // before row 9e2 each asked for all ten and the ask applied first, that of the lower name, had them
  for (const [keeper, kind] of [[12, 'gold_vein'], [6, 'tree']]) for (const pair of [[7, 13], [11, 17]]) {
    const { g } = besieged({ n: 3, some: [6, ...pair], weapon: 0, at: () => null }), size = g.num.world.step, at = (p) => [(p % 5) * size, Math.floor(p / 5) * size], [kx, kz] = at(keeper);
    const [id, n] = Object.entries(g.kept(keeper)).find(([, x]) => x.kind === kind && x.own && x.amount > 0), units = pair.map((p) => g.own(p, 'units')[0].id);
    const full = { ...n, amount: 10, max: Math.max(10, n.max) };
    if (keeper === 6) g.put(6, 'nodes', { ...g.own(6, 'nodes'), [id]: full }); else g.state.apply([[`${WILD}/12/nodes`, canon({ ...g.kept(12), [id]: full })]]);
    pair.forEach((p, i) => {
      const [x, z] = at(p);
      g.put(p, 'stock', { goods: { iron_tools: 1 }, room: 900 });
      place(g, p, g.own(p, 'units').map((u, j) => (j ? u : { ...u, needs: u.needs.map(() => toD(100)), x: n.x + kx - x + (i ? 13000 : -13000), z: n.z + kz - z })));
    });
    g.block();
    pair.forEach((p, i) => sent(g, p, [units[i]], { type: 'gather', nodeId: id, plotId: keeper }));
    const got = pair.map(() => 0), asks = [];
    for (let b = 0, end = 40; b < end; b++) {
      g.block();
      if (asks.length > 1) end = Math.min(end, b + 2); // the block in which they are answered, and one more
      for (const p of [6, ...pair]) assert.equal(g.turn(p).ending, 0);
      for (const m of g.waiting) if (m.block === g.height) for (const e of JSON.parse(m.value)) if (e[0] === 7) asks.push([e[2], e[3], g.height]);
      pair.forEach((p, i) => { got[i] = Math.max(got[i], Object.values(g.own(p, 'units').find((u) => u.id === units[i]).carry).reduce((a, v) => a + v, 0)); });
    }
    assert.deepEqual(asks.map(([u]) => u).sort(), [...units].sort(), 'each asked once');
    assert.deepEqual([asks[0][1], asks[0][2]], [asks[1][1], asks[1][2]], 'for as much, in the same block');
    assert.deepEqual([...got, g.kept(keeper)[id].amount], [5, 5, 0], `${kind}, lands ${pair}`);
    for (const [i, p] of pair.entries()) { const u = g.own(p, 'units').find((v) => v.id === units[i]); assert.deepEqual([u.ask, u.dug.length > 0 && u.dug[1] === id], [false, false], 'and waits for nothing more of it'); }
  }
});
