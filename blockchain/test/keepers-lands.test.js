// A World as the game's will be (game/world-genesis.js worldGenesis): chain version 9, $FABER, the charter and the nine programs, its lands writing the blocks by turns, live, in simulated time (keepers-sim.js).
// It makes its ground, takes claims, and is played; its network is cut and healed; one who comes back and one who knows only the genesis hold the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { faberSeed } from '../src/faber.js';
import { chainParams, genesisHash } from '../src/chain.js';
import { CLAIMS, LAND, LandsReader } from '../game/lands.js';
import { DAY, KEEPERS_AT, worldGenesis } from '../game/world-genesis.js';
import { claimNumbers } from './lands-claims.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, keysOf, madeOf, seedOf, unlike } from './lands-terrain.js';
import { keysAt } from './lands-terrain-bench.js';
import { T0, person, quickCrypto } from './keepers-bench.js';
import { Sim, told, turnFaults } from './keepers-sim.js';
import './shelf-sim.js';
import { Node } from '../src/node.js';

const charter = fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8');
const lands = { ...LAND_NUMBERS, ...claimNumbers({ every: 1 }) }; // claims one after another
const genesisOf = (founder, more = {}) => worldGenesis({ charter, founder, num: NUM, seed: seedOf(4), t0: T0, texts: ALL_TEXTS, ...more });
const call = (program, entry, input) => ({ entry, input: JSON.stringify(input), kind: 'call', program });

test('the genesis of a World: its programs, $FABER, the charter, its beginning; the same arguments give the same one, another moment or founder another', () => {
  const g = genesisOf('a'.repeat(64)), P = chainParams(g); assert.deepEqual([P.version, P.keepers, P.t0, P.author, P.day, KEEPERS_AT], [9, 'chain.claims/of/', T0, 'a'.repeat(64), 86400, CLAIMS + '/of/']); assert.equal(DAY, 86400);
  assert.deepEqual(g.seeds[0], faberSeed(9)); assert.equal(g.seeds.length, 10); assert.equal(g.charter, charter); assert.equal(genesisHash(g), genesisHash(genesisOf('a'.repeat(64))));
  for (const other of [genesisOf('b'.repeat(64)), genesisOf('a'.repeat(64), { t0: T0 + 1 }), genesisOf('a'.repeat(64), { seed: seedOf(5) })]) assert.notEqual(genesisHash(other), genesisHash(g));
});

test('a founder and five players live in it from its first block: ground, claims, turns of play; the lands write by the lot; cut and healed; one comes back, one joins from the genesis alone', { timeout: 110000 }, async (t) => {
  const people = await Promise.all([0, 1, 2, 3, 4].map((i) => person(i))), founder = await person('founder'), genesis = genesisOf(founder.pub, { lands }), S = new Sim({ boot: true, guard: true, orders: false, seed: 'a real World' });
  S.begin({ first: [], founder, genesis, gh: genesisHash(genesis), index: (pub) => people.findIndex((p) => p.pub === pub), people, pub: (i) => people[i].pub });
  await S.join(9, { who: founder }); await S.run(20000); const f = S.live.get(9).node; assert.ok(f.head.height >= 15 && f.head.height <= 22, 'the founder writes a block a second: ' + f.head.height);
  // the World made by the live chain is the one the box makes from the same seed
  const made = madeOf(seedOf(4), { more: { lands } }); assert.deepEqual(unlike(keysAt(null, f), keysOf(made.state.pairs())).slice(0, 5), []);
  for (let i = 0; i < 5; i++) await S.join(i, { fresh: true });
  await S.run(12000); const at = new LandsReader(NUM, (k) => f.read(k), new Map()), tried = new Map(), given = []; let failed = 0;
  // what a player's AI does: a claim, then its turn of play each second
  const play = async (seconds, who = [...S.live.values()].filter((x) => x.i < 5)) => { for (let s = 0; s < seconds; s++) {
    for (const x of who) {
      if (!S.live.has(x.i) || x.keeper.info.waiting > 3) continue; const pub = x.pub, plot = x.node.read(KEEPERS_AT + pub);
      if (plot === undefined || plot === null) { if (S.now > (tried.get(x.i) ?? 0) + 7000) { tried.set(x.i, S.now + 700 * x.i); await askedOf(x, call(CLAIMS, 'claim', { name: 'N' + x.i })); } continue; }
      const r = await askedOf(x, call(LAND + '.' + pub, 'turn', {})); if (r.ok) given.push(r.hash); else failed++;
    }
    await S.run(1000);
  } };
  const askedOf = async (x, fields) => { const p = x.keeper.order(fields); await x.keeper.idle(); return p; };
  await play(100); at.known(); const holders = f.last.holders; t.diagnostic(JSON.stringify({ failed, given: given.length, height: f.head.height, holders: holders.length }));
  assert.equal(holders.length, 5, 'each of the five holds a land'); assert.ok(given.length > 100);
  await play(75); const writers = new Set((await S.blocks(S.live.get(9))).slice(-120).map((b) => S.index(b.author))); assert.ok(!writers.has(-1) && writers.size >= 2, [...writers].join()); assert.ok(S.one());
  assert.equal([...at.owners.keys()].filter((p) => at.begun(p)).length, 5);
  // three and two (and the founder) apart for a minute
  S.cut([[0, 1, 2], [3, 4, 9]]); await play(60); assert.ok(!S.one()); S.heal(); await play(25); assert.ok(S.one(), JSON.stringify(S.heads().map((h) => h.height)));
  const moved = [...S.live.values()].filter((x) => x.keeper.stats.moved > 0); assert.ok(moved.length >= 1 && moved.every((x) => told(x, 'branch').length > 0));
  // land 2 closes its page for a while and opens it again
  const kept = S.leave(2).storage; await play(40); await S.join(2, { storage: kept }); await play(25); assert.ok(S.one());
  await S.run(8000); const x = S.live.get(0), blocks = await S.blocks(x), all = [...S.live.values()]; assert.ok(S.one(all));
  // the turns, from the block after which nobody came to hold a land
  const last = 1 + blocks.findLastIndex((b) => b.orders.some((o) => o.program === CLAIMS)); assert.ok(last > 0); assert.deepEqual(turnFaults(blocks, x.node.last.holders).filter((s) => Number(s.split(':')[0]) > last + 130), []);
  const n = await Node.create({ crypto: quickCrypto, genesis }); for (const b of blocks) assert.ok((await n.receive(JSON.stringify(b))).ok); assert.equal(n.head.hash, x.node.head.hash); assert.equal(n.snapshotText(), x.node.snapshotText());
});
