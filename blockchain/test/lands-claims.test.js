// Claimed lands (blockchain/CONTRACT.md row 12a) in the box, beside the game: a lot that is even and nobody steers, a plot each, the game's starting land, which goes on as
// the game's does, and others beside it that nothing changes. The hand-over of the nodes near the plot: lands-claims-hand.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from './tape.js';
import { NODES, START, STORAGE } from '../game/rules.js';
import { CLAIMS, CLAIMS_INBOX } from '../game/lands.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { doubleOf } from '../game/load.js';
import { sha256 } from '../src/sha256.js';
import { working } from './lands-build.js';
import { TEXTS } from './lands-war.js';
import { nodesOf } from './lands-grounds.js';
import { begins, claimed, claimedPair, drawOf, newcomer, plotOf, worldOf } from './lands-claims.js';

const J = JSON.stringify, C = LAND_NUMBERS.claim;
/** Blocks between two new lands, for a World that has a wait: the game's own numbers have none. */
const WAIT = 600;

test('24 participants fill a World that began with no land: a plot each, never the crater, the game\'s starting land on each; then it is full', { timeout: 100000 }, () => {
  const { g } = worldOf(5, 0, { claim: { every: WAIT } }), wild = nodesOf(g).size, plots = [], most = { claim: 0, lot: 0, call: 0, begin: 0 }, game = new World({ seed: 5 });
  assert.deepEqual([g.owners.size, g.nodes().length], [0, wild]);
  const pl = game.join('One', 'k'), theirs = [...game.nodes.values()].filter((n) => n.plotId === pl.plotId).map((n) => [n.type, n.amount, n.max]).sort();
  for (let i = 0; i < 24; i++) {
    const r = g.claim(newcomer(i)); assert.equal(r.ending, 0, r.text); most.claim = Math.max(most.claim, r.fuel);
    // it waits for its lot: nobody else may ask, and it asks for nothing twice
    assert.match(g.claim(newcomer(i)).text, /Another claim waits|Your claim waits for its lot/); assert.match(g.claim(newcomer(30)).text, /Another claim waits/);
    g.block(); const m = g.applied.find((a) => a.to === CLAIMS); assert.equal(m.ending, 0, m.text); most.lot = Math.max(most.lot, m.fuel);
    const p = plotOf(g, newcomer(i)); plots.push(p); assert.match(g.claim(newcomer(i)).text, /already has a land/);
    if (i < 23) assert.equal(g.claim(newcomer(30)).text, `A new land opens every ${WAIT} blocks; the next at block ${g.height + WAIT}.`);
    const others = nodesOf(g);
    g.block(); let t = g.turn(p); assert.deepEqual([t.ending, t.result.begun], [0, false]); most.call = Math.max(most.call, t.fuel); assert.equal(nodesOf(g).size, others.size);
    g.block(); t = g.turn(p); assert.deepEqual([t.ending, t.result.begun], [0, true]); most.begin = Math.max(most.begin, t.fuel);
    // the game's nodes, by its rules of scattering, and nobody else's changed
    const now = nodesOf(g), e = g.num.world.wild, own = [...now].filter(([id]) => !others.has(id)).map(([, n]) => n);
    for (const [id, n] of others) assert.deepEqual([now.get(id).plot, now.get(id).amount, now.get(id).x, now.get(id).z], [n.plot, n.amount, n.x, n.z]);
    assert.deepEqual(own.map((n) => [n.kind, n.amount, n.max]).sort(), theirs);
    for (const [k, a] of own.entries()) {
      assert.ok(a.x >= e + C.margin && a.x <= e + g.num.world.plot - C.margin && a.z >= e + C.margin && a.z <= e + g.num.world.plot - C.margin);
      assert.ok(Math.hypot(a.x - e - C.pile, a.z - e - C.pile) >= C.clear); for (const b of own.slice(k + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= C.spacing);
    }
    const us = g.own(p, 'units'), s = g.own(p, 'stock'), grid = (x, z) => Math.floor((g.own(p, 'grid/' + Math.floor(z / 5000)) || [0, 0, 0, 0])[Math.floor(x / 120000)] / 4 ** (Math.floor(x / 5000) % 24)) % 4;
    assert.deepEqual([us.length, s.goods, s.room], [START.SETTLERS, START.STOCK, STORAGE.BASE]);
    for (const u of us) { const d = Math.hypot(u.x - e - C.pile, u.z - e - C.pile); assert.ok(d > 19900 && d < 30100, 'a settler ' + d); assert.equal(grid(u.x, u.z), 0); assert.deepEqual([doubleOf(u.hp), u.needs.map(doubleOf)], [60, [80, 80, 80]]); }
    for (const n of own) assert.equal(grid(n.x, n.z), NODES[n.kind].radius > 0 ? 1 : 0, n.kind);
    // (the clock of openings is not waited for here: tests of the chain do)
    g.state.apply([[CLAIMS + '/next', '0']]); g.block();
  }
  assert.deepEqual([...plots].sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i).filter((p) => p !== 12)); assert.notDeepEqual(plots, [...plots].sort((a, b) => a - b));
  for (const i of [24, 25]) assert.equal(g.claim(newcomer(i)).text, 'The World is full (24 lands): you can watch it and claim when a land is free.');
  // what the inbox says a lot may use is more than any uses, and a land begins within a block's budget with all its neighbours there
  assert.ok(most.lot < CLAIMS_INBOX.fuel * 0.75 && most.begin < 245000 && most.claim < 130000, J(most));
  for (let k = 0; k < 5; k++) assert.equal(g.tick().ending, 0);
});

test('with the game\'s own numbers nobody waits for a land to open: 24 who ask one after another have one each within three blocks, and the 25th is told that the World is full', { timeout: 100000 }, () => {
  assert.equal(C.every, 0); const { g } = worldOf(5, 0), plots = new Set();
  for (let i = 0; i < 24; i++) { const at = g.height; assert.equal(g.claim(newcomer(i)).ending, 0); while (plotOf(g, newcomer(i)) === null) { assert.ok(g.height - at < 3, 'claim ' + i); g.block(); } plots.add(plotOf(g, newcomer(i))); }
  assert.equal(plots.size, 24); assert.match(g.claim(newcomer(24)).text, /^The World is full \(24 lands\)/);
});

test('the lot: every number of tries is within the inbox\'s fuel, all nodes find a place, and 6,000 draws fall evenly on the plots whoever asks and whatever name he gives', { timeout: 100000 }, () => {
  const view = `\nview fn probe(x) { let C = read("chain.world/claim"); let plots = free(C); let s = scattered(C, plots[digits(x, 0) % len(plots)], {a: digits(x, 12) % 2147483562 + 1, b: digits(x, 24) % 2147483398 + 1}); return [plots[digits(x, 0) % len(plots)], len(s.nodes), s.seen[0].x, s.seen[0].z]; }\n`;
  const { g } = worldOf(3, 0, { texts: { ...TEXTS, claims: TEXTS.claims + view } }), n = new Map(), at = new Set(), half = [0, 0];
  for (let i = 0; i < 6000; i++) { const r = g.call(CLAIMS, 'probe', sha256('draw ' + i), null); assert.equal(r.ending, 0, r.text); const [p, nodes, x, z] = r.result; n.set(p, (n.get(p) || 0) + 1); assert.equal(nodes, 23); at.add(x + ' ' + z); half[x > 240000 ? 1 : 0]++; }
  const chi = [...n.values()].reduce((s, k) => s + (k - 250) ** 2 / 250, 0); assert.ok(n.size === 24 && chi < 49.7, 'chi squared of 23 degrees: ' + chi); // 0.1 %
  assert.ok(at.size > 5000 && Math.abs(half[0] - half[1]) < 300, J([at.size, half]));
  // the same lot for another participant with another name: the same plot and the same places
  const draw = sha256('one'), lots = [['', 0], ['Somebody', 1]].map(([name, i]) => { const { g: h } = worldOf(3, 0); h.lot = () => draw; const p = claimed(h, newcomer(i), name); const { nodes, seen } = h.read(`${CLAIMS}/land/${p}`); return [p, nodes, seen]; }); assert.deepEqual(lots[0], lots[1]);
  // numbers with which no lot finds all its places still use no more than the inbox gives, and the land begins with fewer nodes, as in the game
  for (const claim of [{ spacing: 60000, tries: 12 }, { spacing: 45000, tries: 20 }]) { const { g: h } = worldOf(3, 0, { claim }); const p = claimed(h, newcomer(0)); const m = h.applied.find((a) => a.to === CLAIMS); assert.ok(m.fuel < CLAIMS_INBOX.fuel, String(m.fuel)); assert.ok(h.read(`${CLAIMS}/land/${p}`).land.nodes < 23); begins(h, p); }
});

test('the dearest lot there can be is within its message\'s fuel: places that fail at the last node looked at, in an empty World and in a full one whose names are all taken', { timeout: 100000 }, (t) => {
  const once = (s, a, b) => { assert.equal(s.split(a).length, 2, a); return s.replace(a, () => b); }, seed = 'b: digits(s.draw, 24) % 2147483398 + 1}';
  // the generator goes on as it does, and gives the places of a list (C.seq)
  const texts = { ...TEXTS, claims: once(once(TEXTS.claims, 'return z % n; }', 'g.i = g.i + 1; return g.seq[g.i - 1] % n; }'), seed, seed.slice(0, -1) + ', i: 0, seq: C.seq}') };
  const grid = Array.from({ length: 20 }, (_, i) => [Math.floor(i / 4) * 17000, (i % 4) * 17000]), base = 'a'.repeat(20), most = [];
  // after so many nodes placed at once, the last of them at `at`, every place is beside that one
  for (const [placed, last, beside] of [[20, [], [51001, 0]], [21, [[200000, 200000]], [200001, 200000]], [22, [[200000, 200000], [200000, 180000]], [200001, 180000]]]) for (const lands of [0, 23]) {
    const seq = [...grid, ...last, ...Array(C.all).fill(beside)].flat(), { g } = worldOf(5, lands, { texts, claim: { seq } });
    let k = 0; const low = g.read(CLAIMS + '/holders').map((o) => (o === '' ? '' : ++k === 1 ? base : base.slice(0, Math.min(17, 19 - String(k).length)) + ' ' + k)); if (lands) g.state.apply([[CLAIMS + '/low', J(low)], [CLAIMS + '/names', J(low)]]);
    assert.equal(g.claim(newcomer(0), { name: base.toUpperCase() }).ending, 0); g.lot = () => '0'.repeat(64); g.block(); const m = g.applied.find((a) => a.to === CLAIMS), p = plotOf(g, newcomer(0));
    assert.equal(m.ending, 0, `${placed} placed, ${lands} lands: ${m.text}`); most.push([m.fuel, placed, lands]); assert.equal(g.player(p), lands ? 'A'.repeat(17) + ' 24' : base.toUpperCase()); const n = g.read(`${CLAIMS}/land/${p}`).land.nodes; assert.ok(n >= placed && n < 23, 'nodes: ' + n);
  }
  t.diagnostic(J(most)); const d = Math.max(...most.map((m) => m[0])); assert.ok(d > 55000 && d < 56000, 'the dearest is what README.md says: ' + d);
});

test('who may claim and when: many in one block, a claim lost, refused or late, one never followed, programs, strangers and the lands of a setup', () => {
  const { g } = worldOf(7, 2, { claim: { every: 3 } });
  assert.match(g.call(CLAIMS, 'claim', {}, [...g.owners.values()][0]).text, /already has a land/);
  for (const [entry, x] of [['land', { owner: newcomer(3), plot: 1 }], ['seal', {}], ['build', { plot: 1 }]]) for (const who of ['maker', newcomer(3)]) assert.match(g.call(CLAIMS, entry, x, who).text, /are sealed/);
  // the first of a block has it; the others' orders are cheap to refuse
  const all = Array.from({ length: 30 }, (_, i) => g.claim(newcomer(i))); assert.deepEqual(all.map((r) => r.ending).filter((e) => e === 0).length, 1); assert.ok(all.slice(1).every((r) => r.fuel < 4000));
  // nobody else's message draws, nor an old one: the entry is an order's no more than another's message
  assert.match(g.call(CLAIMS, 'lot', newcomer(5), newcomer(5)).text, /only the message of a claim/); assert.match(g.call(CLAIMS, 'again', {}, newcomer(9)).text, /on its way/);
  // refused, lost: nothing is lost for the claimant; anybody says it again, and in the twenty blocks nobody takes its turn
  for (const what of ['refused', 'lost']) { g.fate = () => what; g.block(); g.fate = null; g.block(); assert.equal(plotOf(g, newcomer(0)), null); assert.match(g.claim(newcomer(1)).text, /Another claim waits/); assert.equal(g.call(CLAIMS, 'again', {}, newcomer(9)).ending, 0); assert.match(g.call(CLAIMS, 'again', {}, newcomer(9)).text, /on its way/); }
  let late = 3; g.fate = () => (late-- > 0 ? 'late' : 'applied'); for (let i = 0; i < 3; i++) { g.block(); assert.equal(plotOf(g, newcomer(0)), null); assert.match(g.claim(newcomer(0)).text, /Your claim waits/); } g.block(); g.fate = null;
  const first = plotOf(g, newcomer(0)); assert.equal(typeof first, 'number'); assert.equal(g.claims().waits, null);
  // a claim nobody says again blocks the World for twenty blocks and no longer
  g.block(); g.block(); g.block(); assert.equal(g.claim(newcomer(1)).ending, 0); const at = g.height; g.fate = () => 'lost'; g.block(); g.fate = null; g.block();
  while (g.height <= at + C.patience) { assert.match(g.claim(newcomer(2)).text, /Another claim waits/); g.block(); }
  assert.equal(g.claim(newcomer(2)).ending, 0); g.block(); assert.equal(plotOf(g, newcomer(1)), null); assert.equal(typeof plotOf(g, newcomer(2)), 'number');
  // a land nobody begins: it blocks nobody, its nodes stay with chain.wild, which goes on granting them
  assert.equal(g.begun(first), false); assert.ok(Object.keys(g.kept(first)).length > 0); assert.match(g.call(g.name(first), 'turn', {}, newcomer(5)).text, /only its participant/);
});

test('claimed lands go on as the game\'s with the same places: stock, needs, work, building and every unit for 1,000 ticks', { timeout: 100000 }, (t) => {
  const r = working(3, { lands: 12, ticks: 1000, make: claimedPair }); t.diagnostic(J({ count: r.count, states: r.states, parted: r.parted, ties: r.ties }));
  assert.deepEqual([r.bad, r.ordersTied], [[], []]); assert.ok(r.left >= 11 && r.compared > 11000 && r.states.includes('sleeping') && r.states.includes('harvesting') && r.cares.length === 3, J(r));
});

test('a land claimed, begun and played beside others at work at home changes no key of theirs', () => {
  const make = () => { const { g } = worldOf(9, 9); g.block(); for (const p of g.owners.keys()) g.own(p, 'units').forEach((u, i) => { const l = Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own && ['tree', 'rock', 'bush'].includes(n.kind)); assert.equal(g.order(p, [u.id], { type: 'gather', nodeId: l[i * 6][0] }).ending, 0); }); return g; };
  const a = make(), b = make(), plots = [...a.owners.keys()], V = 1, fuel = [0, 0]; assert.ok(plots.includes(2) && plots.includes(6) && !plots.includes(V));
  b.lot = () => drawOf(b, V); assert.equal(b.claim(newcomer(0)).ending, 0);
  for (let i = 0; i < 100; i++) {
    a.block(); b.block(); for (const p of plots) { const x = a.turn(p), y = b.turn(p); assert.deepEqual([x.ending, y.ending], [0, 0], x.text + y.text); fuel[0] += x.fuel; fuel[1] += y.fuel; }
    if (i > 1) { assert.equal(b.turn(V).ending, 0); if (i === 4) for (const [k, u] of b.own(V, 'units').entries()) assert.equal(b.order(V, [u.id], { type: 'gather', nodeId: Object.keys(b.own(V, 'nodes')).filter((n) => n.startsWith('n1.'))[k] }).ending, 0); }
    if (i % 10 === 9) for (const p of plots) assert.deepEqual(b.pairs(p), a.pairs(p), `block ${i}, land ${p}`);
  }
  assert.ok(b.own(V, 'stock').goods.wood > START.STOCK.wood || Object.keys(b.own(V, 'stock').goods).length > 0); assert.ok(fuel[1] < fuel[0] * 1.01, J(fuel));
});
