// What gathering beyond one's land lets nobody do (blockchain/CONTRACT.md row 9e). No shield: blows are said and heard before asks for nodes, whether the attacked
// land's allies gather on its ground, all 22 at once, or the attacker gathers elsewhere. No gain: a participant who sends its units here and there while they
// ask has no more than one who lets them work; a unit asks only where it stood at the node; what is asked for a unit that is no longer, or not the asker's, goes
// to the asker's heaps or nowhere, never to a third land. No node is emptied at another's pace, no keeper that stands still stops answering, and every land has its turn to ask. And who is no land of the World, or says what no land says, moves nothing at either keeper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDING } from '../src/box.js';
import { canon } from '../src/canon.js';
import { toD } from '../game/numbers.mjs';
import { LAND, WILD, WILD_INBOX, WORLD } from '../game/lands.js';
import { besieged, dice, goodsOf, place, sent, tell } from './lands-war.js';
import { nodesOf, NodeCount } from './lands-grounds.js';

const J = JSON.stringify, V = 6, A = 7;
const origin = (g, p) => ({ x: (p % 5) * g.num.world.step, z: Math.floor(p / 5) * g.num.world.step });
/** The settlers of land p by nodes that land V keeps on its own ground, the i-th by the one `pick` says. */
const beside = (g, p, pick, more = {}) => {
  const o = origin(g, p), f = origin(g, V), list = Object.entries(g.own(V, 'nodes')).filter(([, n]) => n.own && n.kind !== 'pond' && n.amount > 0);
  const to = [];
  g.put(p, 'units', g.own(p, 'units').map((u, i) => { const [id, n] = list[pick(i) % list.length]; to.push([u.id, id]); return { ...u, weapon: 0, needs: u.needs.map(() => toD(100)), x: n.x + 13000 + f.x - o.x, z: n.z + f.z - o.z, ...more }; }));
  g.put(p, 'stock', { goods: { iron_tools: 1 }, room: 900 });
  return to;
};
const deep = (g, p) => g.put(p, 'nodes', Object.fromEntries(Object.entries(g.own(p, 'nodes')).map(([id, n]) => [id, n.amount > 0 && n.kind !== 'pond' ? { ...n, amount: 1000, max: 1000 } : n])));

/** Three archers of land A at three settlers of land V for 40 blocks: the blows V hears of A in each. allies: lands that gather at V's nodes; also: A's other three gather at three other lands'. */
function fight({ allies = [], also = false }) {
  const { g } = besieged({ n: also === false ? 3 : 6, V, weapon: 0, some: also === false ? null : [V, A, 1, 8, 11] }), tough = { hp: toD(1000000) }, f = origin(g, V), a = origin(g, A);
  g.put(V, 'units', g.own(V, 'units').map((u) => ({ ...u, ...tough })));
  g.put(A, 'units', g.own(A, 'units').map((u, i) => ({ ...u, ...tough, needs: u.needs.map(() => toD(100)), weapon: i < 3 ? 2 : 0, ...(i < 3 ? { x: 240000 + i * 6000 + f.x - a.x, z: 240000 + f.z - a.z } : {}) })));
  g.put(A, 'stock', { goods: { iron_tools: 1 }, room: 900 });
  for (const p of [V, 1, 8, 11]) deep(g, p);
  g.block();
  const jobs = allies.map((p) => [p, beside(g, p, (i) => p * 5 + i, tough)]), theirs = g.own(V, 'units').map((u) => u.id), mine = g.own(A, 'units').map((u) => u.id);
  if (also) {
    const at = [1, 8, 11].map((q) => [q, Object.entries(g.own(q, 'nodes')).filter(([, n]) => n.own && n.kind === 'tree')]);
    g.put(A, 'units', g.own(A, 'units').map((u, i) => { if (i < 3) return u; const [q, l] = at[i % 3], n = l[i % l.length][1], o = origin(g, q); return { ...u, x: n.x + 13000 + o.x - a.x, z: n.z + o.z - a.z }; }));
    mine.slice(3).forEach((id, i) => { const [q, l] = at[(i + 3) % 3]; sent(g, A, [id], { type: 'gather', nodeId: l[(i + 3) % l.length][0], plotId: q }); });
  }
  g.block();
  mine.slice(0, 3).forEach((id, i) => sent(g, A, [id], { type: 'attack', target: { kind: 'unit', id: theirs[i], plotId: V } }));
  for (const [p, list] of jobs) for (const [id, nodeId] of list) sent(g, p, [id], { type: 'gather', nodeId, plotId: V });
  const blows = [], asks = [], ticks = [], got = new Set();
  for (let b = 0; b < 40; b++) {
    g.block();
    const to = g.applied.filter((m) => m.to === g.name(V));
    blows.push(to.filter((m) => m.from === g.name(A)).flatMap((m) => m.value).filter((e) => e[0] === 0).map((e) => [e[1], e[4], e[5]]));
    asks.push(g.applied.filter((m) => m.value.some((e) => e[0] === 7)).length);
    for (const m of to) assert.equal(m.ending, 0);
    for (const p of g.owners.keys()) { const r = g.turn(p); assert.equal(r.ending, 0, r.text); if (p === V || p === A) ticks.push(r.result.ticks); }
    for (const p of allies) if (g.own(p, 'got')) got.add(p);
  }
  return { blows, asks, ticks, got: got.size };
}
test('gathering is no shield: with 22 allies at a land\'s nodes, and with an attacker\'s others at three lands\', every blow is heard in the block it is heard without them', { timeout: 60000 }, (t) => {
  const others = Array.from({ length: 25 }, (_, p) => p).filter((p) => ![V, A, 12].includes(p));
  for (const [x, y, least] of [[{}, { allies: others }, 20], [{ also: null }, { also: true }, 3]]) {
    const alone = fight(x), full = fight(y), all = full.asks.reduce((n, k) => n + k, 0);
    t.diagnostic(J({ blows: full.blows.flat().length, asks: full.asks.join(), got: full.got, ticks: [Math.min(...alone.ticks), Math.min(...full.ticks)] }));
    assert.ok(alone.blows.flat().length > 30 && all >= least, J([alone.blows.flat().length, all]));
    assert.deepEqual(full.blows, alone.blows);
    assert.deepEqual([...new Set([...full.ticks, ...alone.ticks])], [10], 'and neither land does fewer ticks for them');
    if (y.allies) { assert.ok(Math.max(...full.asks) <= 4, 'a place of the five is always left'); assert.equal(full.got, others.length, 'and every ally is answered'); }
  }
});

test('orders given in every block while units ask bring no more than letting them work; a unit asks only at the node', { timeout: 60000 }, () => {
  const run = (trick) => {
    const { g } = besieged({ n: 3, V, some: [V, A], weapon: 0, at: () => null });
    deep(g, V); g.block();
    const jobs = beside(g, A, (i) => i * 3), count = new NodeCount(g), near = new Map(), num = g.num, all = nodesOf(g);
    g.block();
    const o = origin(g, A), f = origin(g, V);
    for (const [id, nodeId] of jobs) sent(g, A, [id], { type: 'gather', nodeId, plotId: V });
    const start = goodsOf(g);
    let far = 0;
    for (let b = 0; b < 60; b++) {
      g.block();
      // the land's units where they stood before the turn that asks, and after it
      const was = new Map(g.own(A, 'units').map((u) => [u.id, u]));
      assert.equal(g.turn(V).ending, 0); assert.equal(g.turn(A).ending, 0);
      for (const m of g.waiting) if (m.from === g.name(A) && m.block === g.height) for (const e of JSON.parse(m.value)) if (e[0] === 7) {
        const n = all.get(e[1]), u = was.get(e[2]), d = Math.hypot(u.x + o.x - n.x - f.x, u.z + o.z - n.z - f.z);
        if (u.dug.length && d > num.hv.reach + 40000) far++;
      }
      jobs.forEach(([id, nodeId], i) => { const order = trick(b, i, nodeId); if (order && was.has(id)) sent(g, A, [id], order); });
      const { bad } = count.next();
      assert.deepEqual(bad, []);
    }
    for (let i = 0; i < 4; i++) { g.block(); g.turn(V); g.turn(A); count.next(); }
    assert.equal(far, 0);
    const taken = Object.values(count.taken).reduce((n, v) => n + v, 0), have = goodsOf(g);
    assert.equal(Object.keys(have).reduce((n, k) => n + have[k] - (start[k] || 0), 0), taken);
    return taken;
  };
  const steady = run(() => null);
  assert.ok(steady >= 30, 'steady work: ' + steady);
  const same = (b, i, nodeId) => ({ type: 'gather', nodeId, plotId: V });
  for (const [what, trick] of [
    ['the same order again in every block', same],
    ['home and back', (b, i, n) => (b % 2 ? same(b, i, n) : { type: 'home' })],
    ['idle and back', (b, i, n) => (b % 3 ? same(b, i, n) : { type: 'idle' })],
    ['a raid between', (b, i, n) => (b % 4 ? same(b, i, n) : { type: 'raid', plotId: V })],
  ]) { const n = run(trick); assert.ok(n <= steady, `${what}: ${n}, steady ${steady}`); }
});

test('no land, no unit, no node, values of every shape: a keeper gives nothing and the message ends; what is asked for another\'s unit goes to no other land', { timeout: 60000 }, () => {
  const { g } = besieged({ n: 3, V, some: [V, A, 8], weapon: 0, at: () => null }), by = g.own(A, 'units')[0].id, other = g.own(8, 'units')[0].id, h = () => g.height;
  const tree = Object.entries(g.own(V, 'nodes')).find(([, n]) => n.own && n.kind === 'tree')[0], gold = Object.entries(g.kept(12)).find(([, n]) => n.kind === 'gold_vein')[0];
  const wild = (from, value) => g.call(WILD, 'asks', null, null, WILD_INBOX.fuel, { block: g.height, carry: [], from, fuel: WILD_INBOX.fuel, number: 1, payer: g.owners.get(A), value: canon(value) });
  const all = () => J([...g.state.pairs()].filter(([k]) => !k.endsWith('/spent') && !k.endsWith('/due')).sort());
  const keepers = [[(from, v) => tell(g, V, from, v), tree, V], [wild, gold, 12]];
  const next = () => { g.block(); for (const p of g.owners.keys()) assert.equal(g.turn(p).ending, 0); g.block(); };
  for (const [say, node, plot] of keepers) {
    const ask = (x = {}) => { const e = { what: 7, node, unit: by, n: 3, times: 1, block: h(), plot, ...x }; return [[e.what, e.node, e.unit, e.n, e.times, e.block, e.plot]]; };
    // who is no land of the World: a stranger's copy, a program of a participant, the rule itself, a stranger, chain.wild
    let was = all();
    for (const from of [LAND + '.' + 'f'.repeat(64), g.owners.get(A) + '.land', LAND, 'f'.repeat(64), WILD, 'chain.world']) { const r = say(from, ask()); assert.equal(all(), was, from); assert.ok(r.fuel <= 24000); }
    // an ask too old, of no node, of water, for nothing or less, of a plot that is another's
    const pond = Object.entries(g.kept(plot)).find(([, n]) => n.kind === 'pond');
    for (const x of [{ block: h() - 21 }, { node: 'n0' }, { node: '__proto__' }, { node: '' }, { n: 0 }, { n: -5 }, { n: -9007199254740991 }, ...(pond ? [{ node: pond[0] }] : []), ...(plot === 12 ? [{ plot: V }, { plot: -1 }, { plot: 99 }, { plot: 1e15 }] : [])]) {
      const r = say(g.name(A), ask(x)); assert.equal(r.fuel <= 24000 && r.ending !== ENDING.outOfFuel, true, J(x)); assert.equal(all(), was, J(x));
    }
    // values no land sends: nothing comes of them, whether the message ends well, ends in an error or uses all it brings
    for (const v of [null, 5, 'x', {}, [null], [5], [[]], [[7]], [[7, node, by]], [[7, node, by, 'x', 1, h(), plot]], [[7, [node], by, 1, 1, h(), plot]], [[7, node, by, 1, 1, 'x', plot]], [[7, 'n'.repeat(4000), by, 1, 1, h(), plot]], Array.from({ length: 2000 }, () => [7, node, by, 0, 1, h(), plot])]) {
      say(g.name(A), v); assert.equal(all(), was, J(v).slice(0, 60));
    }
    // more than there is, for a unit of another land: the asker's own list has it, what the node had and no more; the other land has nothing
    next();
    const had = g.kept(plot)[node].amount, before = goodsOf(g), theirs = J(g.pairs(8).filter(([k]) => k !== 'due'));
    const r = say(g.name(A), ask({ unit: other, n: 1e15, block: h() }));
    assert.equal(r.ending, 0, r.text);
    const after = goodsOf(g), more = Object.entries(after).map(([k, v]) => v - (before[k] || 0)).filter((x) => x);
    assert.deepEqual([more, g.kept(plot)[node].amount], [[had], 0]);
    assert.equal(J(g.pairs(8).filter(([k]) => k !== 'due')), theirs);
    was = all();
    // said again, there is nothing left to give
    say(g.name(A), ask({ unit: other, n: 5, block: h() }));
    assert.equal(all(), was);
  }
});

/** A settler of land A alone in reach of two nodes land V keeps: a vein of 10 iron ore, slow to dig, and a tree of 10, quick. {g, u, go(blocks), order(node), load()} */
const between = () => {
  const { g } = besieged({ n: 3, V, some: [V, A], weapon: 0, at: () => null }), o = origin(g, A), f = origin(g, V), u = g.own(A, 'units')[0].id, half = 12000;
  const node = (n, kind, x) => ({ amount: 10, by: 0, kind, max: 10, n, own: false, regrow: 0, x, z: 60000 });
  g.put(V, 'nodes', { ...g.own(V, 'nodes'), n900001: node(900001, 'iron_vein', 200000 - half), n900002: node(900002, 'tree', 200000 + half) });
  g.put(A, 'stock', { goods: { stone_tools: 1 }, room: 900 });
  place(g, A, g.own(A, 'units').map((v, i) => (i ? v : { ...v, needs: v.needs.map(() => toD(100)), x: 200000 + f.x - o.x, z: 60000 + f.z - o.z })));
  g.block();
  assert.ok(half < g.num.hv.reach, 'both in reach from between them');
  const unit = () => g.own(A, 'units').find((v) => v.id === u);
  return { g, u, unit, order: (nodeId) => sent(g, A, [u], { type: 'gather', nodeId, plotId: V }), go: () => { g.block(); for (const p of [V, A]) { const r = g.turn(p); assert.equal(r.ending, 0, r.text); } }, left: () => ['n900001', 'n900002'].map((id) => g.own(V, 'nodes')[id].amount) };
};
test('a unit sent from a vein to a tree within reach of both is given by each what it dug at each: no vein is emptied at a tree\'s pace', { timeout: 60000 }, (t) => {
  // [the block in which its hands are full, what is in them, what is left in the vein, in the tree]
  const run = (swaps) => {
    const b = between();
    b.order('n900001');
    for (let i = 0; i < 80; i++) {
      if (swaps[i]) b.order(swaps[i]);
      b.go();
      const { carry } = b.unit();
      if ((carry.iron_ore || 0) + (carry.wood || 0) >= 10) return [i, carry, ...b.left()];
    }
    return assert.fail('its hands are never full');
  };
  const [stays, bag, vein, tree] = run({});
  assert.deepEqual([bag, vein, tree], [{ iron_ore: 10 }, 0, 10]);
  const [, mixed, vein2, tree2] = run({ 3: 'n900002' });
  assert.ok(mixed.iron_ore >= 1 && mixed.iron_ore <= 3, 'of the vein what three blocks dig: ' + J(mixed));
  assert.deepEqual([vein2, tree2], [10 - mixed.iron_ore, 10 - mixed.wood]);
  // back and forth, two blocks at each: no more ore than staying brings in as many blocks
  const [blocks, both, vein3, tree3] = run(Object.fromEntries(Array.from({ length: 80 }, (_, i) => [i, i % 4 === 2 ? 'n900002' : i % 4 === 0 && i ? 'n900001' : null])));
  t.diagnostic(J({ stays, mixed, back: [blocks, both] }));
  assert.deepEqual([vein3, tree3], [10 - (both.iron_ore || 0), 10 - (both.wood || 0)]);
  assert.ok((both.iron_ore || 0) / blocks <= 10 / stays, J([blocks, both, stays]));
});

test('a keeper that takes no turn answers asks for ever: four lands strike its settlers and gather at its nodes, go home, and a fifth is given what it digs', { timeout: 60000 }, (t) => {
  const foes = [7, 5, 1, 11], C = 8, { g } = besieged({ n: 12, V, some: [V, C, ...foes], weapon: 0, at: () => null }), num = g.num;
  const nodes = Object.entries(g.own(V, 'nodes')).filter(([, n]) => num.nt[n.kind].g && num.nt[n.kind].tl === 0 && n.amount > 0), theirs = g.own(V, 'units'), ids = new Map(), [lastId, last] = nodes.at(-1);
  g.put(V, 'nodes', Object.fromEntries(Object.entries(g.own(V, 'nodes')).map(([id, n]) => [id, { ...n, amount: n.amount > 0 ? 3 : 0 }])));
  const shift = (p) => { const a = origin(g, p), f = origin(g, V); return [f.x - a.x, f.z - a.z]; };
  // four of each strike, eight gather, none at the last node: the fifth land's
  foes.forEach((p, j) => {
    const [dx, dz] = shift(p), units = g.own(p, 'units'); ids.set(p, units.map((u) => u.id));
    place(g, p, units.map((u, i) => { const v = theirs[(3 * j + i) % 12], n = nodes[(7 * j + i) % (nodes.length - 1)][1]; return i < 4 ? { ...u, x: v.x + dx + 8000 + 3000 * j, z: v.z + dz + 3000 * j } : { ...u, x: n.x + dx + 13000, z: n.z + dz + 2000 * j }; }));
  });
  const [cx, cz] = shift(C), mine = g.own(C, 'units');
  place(g, C, mine.map((u, i) => (i ? u : { ...u, x: last.x + cx + 13000, z: last.z + cz })));
  g.block();
  foes.forEach((p, j) => ids.get(p).forEach((id, i) => sent(g, p, [id], i < 4 ? { type: 'attack', target: { kind: 'unit', id: theirs[(3 * j + i) % 12].id, plotId: V } } : { type: 'gather', nodeId: nodes[(7 * j + i) % (nodes.length - 1)][0], plotId: V })));
  let waits = 0, blows = 0;
  const lost = [], had = () => Object.values(g.own(V, 'nodes')).reduce((n, x) => n + x.amount, 0), began = had(), given = () => foes.flatMap((p) => g.own(V, 'owed/' + p) || []).length;
  for (let b = 0; b < 75; b++) {
    if (b === 30) for (const p of foes) sent(g, p, ids.get(p), { type: 'home' });
    if (b === 45) { assert.equal(g.own(V, 'nodes')[lastId].amount, 3); sent(g, C, [mine[0].id], { type: 'gather', nodeId: lastId, plotId: V }); }
    g.block();
    for (const m of g.applied) { if (m.ending !== 0) lost.push(m.block); if (m.value.some((e) => e[0] === 0)) blows++; assert.ok(m.value.every((e) => e[0] === 7) || m.value.every((e) => e[0] !== 7), 'asks for what was dug go by themselves'); }
    const due = (g.own(V, 'due') || []).filter(([, e]) => e[0] === 7);
    waits = Math.max(waits, due.length);
    assert.ok(due.length <= 8 && due.every(([, e]) => g.height - e[5] <= 20), `block ${b}: ${J(due)}`);
    for (const p of [...foes, C]) assert.equal(g.turn(p).ending, 0);
  }
  t.diagnostic(J({ blows, waits, lost: lost.length, gone: began - had(), given: given() }));
  assert.ok(blows > 10 && began - had() >= 40, 'most of what they dug is given while the keeper sleeps: ' + (began - had()));
  assert.equal(g.own(V, 'nodes')[lastId].amount, 0);
  assert.equal(g.own(V, 'owed/' + C).reduce((n, o) => n + Object.values(o[2]).reduce((x, y) => x + y, 0), 0), 3, 'and the fifth has all of its node');
});

test('asks that wait at a keeper: old ones go, more than eight are not taken but said again, and an empty ask brings the rest on', { timeout: 60000 }, () => {
  const { g } = besieged({ n: 12, V, some: [V, A, 8], weapon: 0, at: () => null }), by = g.own(8, 'units').map((u) => u.id), us = g.own(A, 'units').map((u) => u.id), list = Object.entries(g.own(V, 'nodes')).filter(([, n]) => n.kind === 'tree' && n.amount > 0).map(([id]) => id);
  const ask = (unit, i, age = 0) => [7, list[i % list.length], unit, 1, 1, g.height - age, V], due = (n, age = 0) => g.put(V, 'due', by.slice(0, n).map((u, i) => [8, ask(u, i, age)])), waits = () => (g.own(V, 'due') || []).length;
  due(12, 21); g.block();
  assert.equal(tell(g, V, g.name(A), [[4, '', '', 0, 1, g.height, 0]]).ending, 0);
  assert.equal(waits(), 0, 'older than their lands wait for them');
  due(6);
  const four = () => us.slice(0, 4).map((u, i) => ask(u, i)), was = J(g.own(V, 'due')), r = tell(g, V, g.name(A), four());
  assert.match(r.text, /too many asks wait/); assert.equal(J(g.own(V, 'due')), was);
  const none = tell(g, V, g.name(A), [[4, '', '', 0, 1, g.height, 0]]);
  assert.equal(none.ending, 0); assert.ok(waits() <= 2, 'left: ' + waits());
  assert.equal(tell(g, V, g.name(A), four()).ending, 0);
});

test('whoever comes and goes at a keeper, every land has its turn to ask there in twelve blocks, and two have it a block, four at most', { timeout: 60000 }, () => {
  const { g } = besieged({ n: 3, V, weapon: 0, at: () => null }), plots = [...g.owners.keys()].filter((p) => p !== V), roll = dice(7), num = g.num.world, half = num.plot / 2;
  const f = origin(g, V), square = Math.floor((f.z + num.wild) / half) * 16 + Math.floor((f.x + num.wild) / half), since = new Map(plots.map((p) => [p, 0])), blocks = [];
  let longest = 0;
  for (let b = 0; b < 150; b++) {
    // from all of them to nobody and back, and each now and then
    const many = Math.abs((b % 48) - 24), near = new Set(plots.filter(() => roll(24) < many));
    g.state.apply(plots.map((p) => [g.name(p) + '/out', near.has(p) ? canon({ heaps: [], units: [square] }) : null]));
    g.block();
    let gone = 0, there = 0;
    for (const p of plots) {
      const r = g.call(WORLD, 'letters', { mail: { [V]: [V, [[7, 'n1', 'u1', 3, 1, g.height, V]], 0] }, plot: p, sent: 0 }, 'anyone');
      assert.equal(r.ending, 0, r.text);
      since.set(p, since.get(p) + 1);
      if (r.result.length) { if (near.has(p)) there++; else gone++; longest = Math.max(longest, since.get(p)); since.set(p, 0); }
    }
    blocks.push(there); assert.ok(there <= 2 && there + gone <= 4, `block ${b}: ${there} and ${gone}`);
    if (near.size <= 2) assert.equal(there, near.size, 'two or fewer need no turns');
  }
  assert.ok(Math.max(longest, ...since.values()) <= 12, 'the longest wait: ' + longest);
  assert.ok(blocks.filter((n) => n === 2).length > 60);
});
