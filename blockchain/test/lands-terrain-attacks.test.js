// Whoever tries to have a hand in the making of a World (blockchain/CONTRACT.md row 12c1): orders of strangers to every entry of its nine programs in every block of it, alone and filling the blocks, messages, and a program
// that calls them all. In a World by orders, whoever is not its maker writes nothing of chain.wild.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/box.js';
import { BUILD, CLAIMS, LAND, Lands, MARKET, PLANS, TERRAIN, WILD, WORKS, WORLD, claimSteps, wildSteps, worldSteps } from '../game/lands.js';
import { newcomer } from './lands-claims.js';
import { mine6 } from './link-programs.js';
import { ALL_TEXTS, TEXTS, groundOf, keysOf, madeOf, seedOf, setupFrom, textsOf, unlike } from './lands-terrain.js';
import { keysAt, plotAt, terrainBench } from './lands-terrain-bench.js';

const J = JSON.stringify, SEED = seedOf(4), CLOSED = 'The World is not open yet.', ITSELF = 'this World makes itself: nobody\'s order does', OPENS = 5;
const NAMES = { build: BUILD, claims: CLAIMS, land: LAND, market: MARKET, plans: PLANS, terrain: TERRAIN, wild: WILD, works: WORKS, world: WORLD };
/** Every entry an order may call, `main` too: [program's file, entry]. */
const ENTRIES = Object.entries(ALL_TEXTS).flatMap(([k, text]) => [...text.matchAll(/^entry fn (\w+)\(/gm)].map((m) => [k, m[1]]).concat([[k, 'main']]));
/** Inputs as whoever makes a World by orders gives them, of another ground; the other entries get what they take, or nothing. */
const other = setupFrom(groundOf(new Lands(textsOf(seedOf(5))))), steps = { claims: claimSteps(other), wild: wildSteps(other, { ticks: 10 }), world: worldSteps(other, { ticks: 10 }) };
const inputs = (k, entry, who) => {
  const l = (steps[k] || []).filter(([e]) => e === entry).map(([, x]) => x); if (l.length) return [l[0], l[l.length - 1]];
  if (k === 'claims' && entry === 'land') return [{ plot: 3, owner: who, stock: { goods: { wood: 100 }, room: 500 }, nodes: [], units: [], name: 'Mine' }];
  return entry === 'claim' || entry === 'rename' ? [{ name: 'Mine' }] : [{}, null];
};

test('in every block of the making each entry of the nine programs is refused to a stranger, and nothing of the World is another', { timeout: 60000 }, (t) => {
  const g = new Lands(textsOf(SEED)), quiet = new Lands(textsOf(SEED)), who = newcomer(1), refused = new Map(); let calls = 0;
  g.height = 0; g.block(); quiet.height = 0; quiet.block();
  for (let h = 1; h < OPENS; h++) {
    const before = J([...g.state.pairs()]);
    for (const [k, entry] of ENTRIES) for (const x of inputs(k, entry, who)) {
      const name = k === 'land' || k === 'plans' ? `${NAMES[k]}.${who}` : NAMES[k], r = g.call(name, entry, x, who); calls++;
      // (a turn of who has no land is no fault, in any World: it answers so and writes nothing)
      if (entry === 'turn') { assert.equal(r.ending, 0); assert.deepEqual([r.result.begun, r.result.ticks, r.result.why, r.writes], [false, 0, 'chain.claims gives this participant no land', []]); continue; }
      assert.equal(r.ending, 1, `${name}:${entry} at block ${h} ends ${r.ending}: ${r.text}`); refused.set(`${k} ${entry}`, r.text);
    }
    assert.equal(J([...g.state.pairs()]), before, 'block ' + h); g.block(); quiet.block();
  }
  t.diagnostic(J({ calls, entries: ENTRIES.length })); assert.equal(refused.get('world setup'), 'the World has begun'); assert.equal(refused.get('claims claim'), CLOSED);
  assert.deepEqual(g.call(CLAIMS, 'plan', { name: 'Ana', who }, null).result.why, ''); assert.deepEqual(unlike(keysOf(g.state.pairs()), keysOf(quiet.state.pairs())), []);
  // in the block of the seal a claim is taken; what makes a World is refused for ever
  for (const [k, entry] of [['world', 'setup'], ['world', 'ground'], ['world', 'seal'], ['wild', 'ground'], ['wild', 'seal'], ['claims', 'land'], ['claims', 'build'], ['claims', 'seal']]) for (const x of inputs(k, entry, who)) assert.equal(g.call(NAMES[k], entry, x, who).ending, 1, k + ' ' + entry);
  assert.equal(g.claim(who, { name: 'Ana' }).ending, 0);
});

test('before the first run, after a run that failed and in blocks without one, no order of a stranger makes the World, and it is the same in the end', { timeout: 60000 }, (t) => {
  const who = newcomer(1), want = keysOf(madeOf(SEED).state.pairs()), tries = (g) => { for (const k of ['world', 'wild', 'claims']) for (const [entry, x] of steps[k]) assert.equal(g.call(NAMES[k], entry, x, who).ending, 1, `${k} ${entry} at block ${g.height}`); };
  // (nothing has run yet: also the box's block 0)
  const fresh = new Lands(textsOf(SEED)); fresh.height = 0; tries(fresh); assert.equal(fresh.call(WORLD, 'setup', steps.world[0][1], who).text, ITSELF); assert.equal([...fresh.state.pairs()].length, 0); assert.equal(fresh.call(CLAIMS, 'plan', { name: 'Ana', who }, null).result.why, CLOSED);
  // runs left out, each program's own; then runs whose fuel ends in the middle, which write nothing
  const seen = [];
  for (const miss of [(h, n) => n === WORLD && h < 4, (h, n) => n === WILD && h < 9, (h, n) => n === CLAIMS && h < 11, (h) => h % 2 === 0, (h, n) => (h * 7 + n.length) % 3 === 0]) {
    const g = new Lands(textsOf(SEED)); g.miss = miss; g.height = 0; while (!g.read(CLAIMS + '/sealed')) { g.block(); if (!g.read(CLAIMS + '/sealed')) tries(g); assert.ok(g.height < 40); }
    seen.push(g.height); assert.deepEqual(unlike(keysOf(g.state.pairs()), want, (k) => k === CLAIMS + '/open'), []);
  }
  for (const room of [120000, 250000]) {
    const g = new Lands(textsOf(SEED)), call = g.call.bind(g); let cut = 0; g.call = (name, entry, x, by, fuel, ...rest) => { const r = call(name, entry, x, by, entry === 'main' && by === 'chain' && g.height % 2 === 1 ? room : fuel, ...rest); if (entry === 'main' && by === 'chain' && r.ending !== 0) cut++; return r; };
    g.height = 0; while (!g.read(CLAIMS + '/sealed')) { g.block(); if (!g.read(CLAIMS + '/sealed')) tries(g); assert.ok(g.height < 40); }
    assert.ok(cut > 0); seen.push(g.height); assert.deepEqual(unlike(keysOf(g.state.pairs()), want, (k) => k === CLAIMS + '/open'), []);
  }
  t.diagnostic(J({ opens: seen }));
});

test('a World by orders has one maker: a stranger\'s ground and seal of chain.wild are refused before, between and after his', () => {
  const nodes = groundOf(new Lands(textsOf(SEED))), x = setupFrom(nodes), g = new Lands(TEXTS), who = newcomer(1), wild = wildSteps(x, { ticks: 10 }), [ground] = wild.filter(([e]) => e === 'ground');
  const no = (why) => { for (const [e, y] of [ground, ['seal', {}]]) { const r = g.call(WILD, e, y, who); assert.equal(r.ending, 1); assert.equal(r.text, why); } };
  no('chain.world begins first, a block before'); for (const [e, y] of worldSteps(x, { ticks: 10 })) assert.equal(g.call(WORLD, e, y, 'maker').ending, 0);
  for (const [e, y] of wild) { no('the ground of nobody is made by who began the World'); assert.equal(g.call(WILD, e, y, 'maker').ending, 0); } no('the ground of nobody is sealed'); assert.equal(g.read(WILD + '/by'), null);
  // and the chain's own run makes nothing in such a World, sealed or not
  const h = new Lands(TEXTS); assert.equal(h.call(WORLD, 'setup', worldSteps(x)[0][1], 'maker').ending, 0); for (const n of [WILD, CLAIMS]) { assert.equal(h.call(n, 'main', { height: 1 }, 'chain').ending, 0); assert.ok(![...h.state.pairs()].some(([k]) => k.startsWith(n + '/')), n); }
});

/** A program of a stranger's: it asks what may be asked, and tries the rest: what each answered. */
const PROBE = { reach: { write: ['{self}/*'] }, source: `
entry fn all(x) { let out = []; for t in x { let r = attempt(t[0], t[1]); push(out, [r.ok, get(r, "reason", 0)]); } write(join([self(), "/out"], ""), out); return 0; }
entry fn burn(x) { let n = 0; while fuel() > 5000 { n = n + 1; } return n; }
entry fn post(x) { for t in x { send(t[0], t[1], null); } return 0; }
fn main(x) { return 0; }` };

test('on a chain: strangers fill every block of the making with the setup of another World, a program of theirs calls them all, messages come in block 1, orders wait for room; the World is the one nobody touched', { timeout: 100000 }, async (t) => {
  assert.equal(compile(PROBE.source, 6).ok, true); const N = 12, B = await terrainBench(SEED, { people: N + 8, count: 2 }), quiet = await terrainBench(SEED, { name: 'erafaber-terrain-quiet' }), most = { orders: 0, fuel: 0 }; let claimed = null; const left = [];
  const all = ['world', 'wild', 'claims'].flatMap((k) => steps[k].filter(([e], i, l) => l.findIndex(([f]) => f === e) === i).map(([e, x]) => [NAMES[k], e, x]));
  const probe = `${B.pub(0)}.probe`, asks = [[`${TERRAIN}:nodes`, 12], [`${TERRAIN}:frame`, 0], [`${WORLD}:main`, { height: 1 }], [`${WILD}:main`, { height: 1 }], [`${CLAIMS}:main`, { height: 1 }], [`${TERRAIN}:main`, null], [`${WORLD}:setup`, steps.world[0][1]], [`${WILD}:seal`, {}], [`${CLAIMS}:claim`, {}]];
  await B.order(B.p(0), mine6('probe', PROBE)); for (const to of [WILD, CLAIMS, MARKET, WORLD, TERRAIN]) await B.call(0, probe, 'post', [[to, { plot: 1, goods: { wood: 1 } }]]);
  for (let h = 1; h <= OPENS + 2; h++) {
    if (h > 1) await B.call(0, probe, 'all', asks);
    for (let i = 1; i < N; i++) for (const [name, entry, x] of all) await B.call(i, name, entry, x);
    for (let i = 1; i < 4; i++) await B.call(i, CLAIMS, 'claim', { name: 'N' + i });
    // (each is of a signer who has asked for nothing else, so these are first in turn and leave little room)
    if (h > 1) for (let i = N; i < N + 8; i++) await B.call(i, probe, 'burn', {});
    const b = await B.block(); await quiet.block(); most.orders = Math.max(most.orders, b.reasons.length); most.fuel = Math.max(most.fuel, b.block.receipts.reduce((n, r) => n + r.fuel, 0));
    for (const [k, o] of b.block.orders.entries()) if (o.kind === 'call' && !o.program.startsWith(B.pub(0)) && b.reasons[k] === 0) { assert.equal(o.entry, 'claim'); claimed ??= b.height; }
    left.push(B.a.queueLength);
    if (h > 1) { const out = B.reader.read(probe + '/out'); assert.deepEqual(out.map((r) => r[0]), asks.map((_, k) => k < 2), J(out)); }
    if (claimed === null) assert.deepEqual(unlike(keysAt(B), keysAt(quiet)), [], 'block ' + h);
  }
  t.diagnostic(J({ claimed, most, left })); assert.ok(claimed >= OPENS && claimed <= OPENS + 2); assert.ok(left[OPENS - 1] > 0, 'the blocks are full'); const mine = /^chain\.(world|wild|terrain)\//; assert.deepEqual(unlike(keysAt(B, B.a, mine), keysAt(quiet, quiet.a, mine)), []);
  assert.deepEqual(B.checks.filter((c) => !c.ok), []);
});

test('on a chain a claim is refused with its reason in the block before the seal, and taken in the block of the seal', { timeout: 60000 }, async () => {
  const B = await terrainBench(SEED, { people: 2 });
  for (let h = 1; h <= OPENS; h++) { await B.call(1, CLAIMS, 'claim', { name: 'Ana' }); const b = await B.block(); assert.equal(b.reasons[0], h < OPENS ? 214 : 0, 'block ' + h); if (h < OPENS) assert.equal(JSON.parse((await B.a.view(CLAIMS, 'plan', J({ name: 'Ana', who: B.pub(1) }))).result).why, CLOSED); }
  await B.block(); assert.equal(typeof plotAt(B, 1), 'number');
});
