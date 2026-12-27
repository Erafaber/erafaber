// node --expose-gc blockchain/test/keepers-measure.mjs [--back 1,5,60,1200] [--no-live]
// What who writes the blocks costs (blockchain/CONTRACT.md, "Row 12c2"), on a World of 24 lands that play (game/world-genesis.js worldGenesis), with real signatures, in Node: a block on chain version 9 beside version 8, going back to a
// better branch, coming back after an absence, a state taken from others, what is held in memory and in the storage; and, on the cheap World with 24 lands live, what marks and the rest send. The figures are in game/MEASURE.md.
import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import { ed25519, hash } from '../src/crypto.js';
import { chainParams, makeGenesis, signOrder, genesisHash } from '../src/chain.js';
import { faberSeed } from '../src/faber.js';
import { KEEPERS } from '../src/limits.js';
import { MemoryStorage, Node } from '../src/node.js';
import { shelfTakes } from '../src/shelf.js';
import { CLAIMS, LAND, LandsReader } from '../game/lands.js';
import { KEEPERS_AT, worldGenesis, worldSeeds } from '../game/world-genesis.js';
import { claimNumbers } from './lands-claims.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, seedOf } from './lands-terrain.js';
import { T0 } from './keepers-bench.js';
import { world } from './keepers-sim.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }, N = 24, charter = fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8');
const lands = { ...LAND_NUMBERS, ...claimNumbers({ every: 1 }) }, ms = (x) => Math.round(x * 10) / 10, mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, heap = () => { if (globalThis.gc) { gc(); gc(); } return process.memoryUsage().heapUsed / 1048576; };
const founder = await ed25519.signer(hash('measure founder')), people = []; for (let i = 0; i < N; i++) people.push(await ed25519.signer(hash('measure ' + i)));

/** The orders of every land for the next block, as its player's AI gives them: a claim, a turn of play each block, gathering now and then. */
function player(node, gh) {
  const reader = new LandsReader(NUM, (k) => node.read(k), new Map()), seqs = new Map(); let n = 0;
  return async (to) => {
    n++; const out = [], give = async (i, program, entry, input) => { const pub = people[i].pub, seq = seqs.get(i) ?? 1; seqs.set(i, seq + 1); out.push(await signOrder(people[i], gh, seq, { entry, input: JSON.stringify(input), kind: 'call', program })); };
    if (reader.read(CLAIMS + '/sealed')) reader.known();
    for (let i = 0; i < N; i++) {
      const p = reader.read(KEEPERS_AT + people[i].pub), name = LAND + '.' + people[i].pub;
      if (p === null) { if (n > 6 && reader.claims().waits === null && [...Array(i).keys()].every((k) => reader.read(KEEPERS_AT + people[k].pub) !== null)) await give(i, CLAIMS, 'claim', { name: 'N' + i }); continue; }
      await give(i, name, 'turn', {});
      if (reader.begun(p) && n % 6 === i % 6) for (const u of reader.own(p, 'units')) if (u.order.type === 'idle') { const l = Object.entries(reader.kept(p)).filter(([, x]) => ['berry_bush', 'tree', 'rock'].includes(x.kind) && x.amount > 0); if (l.length) await give(i, name, 'order', { order: { nodeId: l[(i + n) % l.length][0], type: 'gather' }, units: [u.id] }); }
    }
    for (const o of out) for (const x of to) { const r = await x.submit(o); if (!r.ok) throw new Error(JSON.stringify(r)); }
  };
}
/** A World of a version, played for `blocks` blocks by one writer: {node, texts, play}. */
async function played(version, blocks) {
  const more = { charter, day: 86400 }, seeds = worldSeeds({ lands, num: NUM, seed: seedOf(4), texts: ALL_TEXTS });
  const genesis = version === 9 ? worldGenesis({ charter, founder: founder.pub, lands, num: NUM, seed: seedOf(4), t0: T0, texts: ALL_TEXTS }) : makeGenesis('erafaber', founder.pub, [faberSeed(8), ...seeds], { chain: 8, ...more });
  const gh = genesisHash(genesis), first = await Node.create({ genesis, signer: founder }), give = player(first, gh), texts = [];
  if (version === 8) { for (let k = 0; k < blocks; k++) { await give([first]); const r = await first.author(); texts.push(r.text); } return { genesis, gh, node: first, texts }; }
  // the founder until land 0 holds one, then land 0 at every place it has in the turns
  const own = await Node.create({ genesis, signer: people[0], storage: new MemoryStorage() });
  for (let k = 0; k < blocks; k++) {
    await give([first, own]); const w = Number.isFinite(first.waitOf(people[0].pub) ?? NaN) ? [own, first] : [first, own], r = await w[0].author(); if (!r.ok) throw new Error(JSON.stringify(r)); await w[1].receive(r.text); texts.push(r.text);
    if (r.height % 30 === 0) for (const p of people) { const m = { hash: r.hash, height: r.height, land: p.pub, sig: await p.sign((await import('../src/keepers.js')).markText(gh, r.height, r.hash)) }; await own.hear(m); await first.hear(m); }
  }
  return { genesis, gh, give, node: own, texts };
}
const checked = async (genesis, texts, from) => { const n = await Node.create({ genesis }), out = []; for (const [i, t] of texts.entries()) { const a = performance.now(); const r = await n.receive(t); if (!r.ok) throw new Error(JSON.stringify(r)); if (i >= from) out.push(performance.now() - a); } return { n, ms: out }; };

const LEAD = 90, e8 = await played(8, LEAD), e9 = await played(9, LEAD), A = await checked(e8.genesis, e8.texts, 60), B = await checked(e9.genesis, e9.texts, 60), A2 = await checked(e8.genesis, e8.texts, 60), B2 = await checked(e9.genesis, e9.texts, 60);
const chars = (t) => mean(t.slice(60).map((x) => x.length)), marked = e9.texts.filter((t) => JSON.parse(t).marks); console.log(JSON.stringify({ what: 'a block, 24 lands', ms8: ms(Math.min(mean(A.ms), mean(A2.ms))), ms9: ms(Math.min(mean(B.ms), mean(B2.ms))), chars8: Math.round(chars(e8.texts)), chars9: Math.round(chars(e9.texts)), marksChars: marked.map((t) => JSON.stringify(JSON.parse(t).marks).length), holders: e9.node.last.holders.length }));

// going back: two nodes that share the first LEAD blocks; one goes on alone (land 0), the other's branch is written by lands 1 and 2
for (const back of arg('--back', '1,5,60,1200').split(',').map(Number)) {
  const storage = new MemoryStorage(), a = await Node.create({ genesis: e9.genesis, signer: people[0], storage }), b1 = await Node.create({ genesis: e9.genesis, signer: people[1] }), b2 = await Node.create({ genesis: e9.genesis, signer: people[2] });
  for (const t of e9.texts) for (const n of [a, b1, b2]) await n.receive(t);
  const base = heap(), giveA = seqsOf(a), giveB = seqsOf(b1), theirs = []; let t = performance.now();
  for (let k = 0; k < back; k++) { await giveA([a]); const r = await a.author(); if (!r.ok) throw new Error(JSON.stringify(r)); }
  const wrote = performance.now() - t;
  for (let k = 0; k < Math.max(back, 2); k++) { await giveB([b1, b2]); const w = k === 1 ? [b2, b1] : [b1, b2], r = await w[0].author(); if (!r.ok) throw new Error(JSON.stringify(r)); await w[1].receive(r.text); theirs.push(r.text); }
  const held = heap() - base, sizes = a.sizes, files = { blocks: storage.size('block/'), points: storage.size('point/'), trail: storage.size('trail/') }; t = performance.now(); const w = await a.weigh(theirs), weighed = performance.now() - t; if (!w.wins) throw new Error(JSON.stringify(w));
  t = performance.now(); const run = await a.tryBranch(w), began = performance.now() - t; let longest = 0; for (let s = { done: false }; !s.done;) { const x = performance.now(); s = await run.step(1); longest = Math.max(longest, performance.now() - x); } const g = await a.goTo(run), all = performance.now() - t; if (!g.ok) throw new Error(JSON.stringify(g));
  console.log(JSON.stringify({ what: 'back ' + back, theirs: theirs.length, weighMs: ms(weighed), beginMs: ms(began), msInAll: ms(all + weighed), msABlock: ms(all / theirs.length), longestPieceMs: ms(longest), writeMsABlock: ms(wrote / back), heapMBofThreeNodes: ms(held), sizes: { points: sizes.points, undoChars: sizes.undoChars }, storage: files }));
  if (back === 1200 || arg('--back', null) !== null) {
    // coming back: a node at LEAD that runs what the other has; and the last copy instead
    const c = await Node.create({ genesis: e9.genesis, signer: people[3] }); for (const x of e9.texts) await c.receive(x);
    const top = Math.min(600, theirs.length); t = performance.now(); for (let k = 0; k < top; k++) await c.receive(theirs[k]); const ran = performance.now() - t; console.log(JSON.stringify({ what: 'coming back', blocks: top, seconds: ms(ran / 1000), tenMinutesS: ms((ran / top) * 600 / 1000), anHourS: ms((ran / top) * 3600 / 1000) }));
    const h = KEEPERS.point * Math.floor(b1.head.height / KEEPERS.point) /* where a state is kept */, { markText } = await import('../src/keepers.js'); for (const p of people) await b1.hear({ hash: b1.hashAt(h), height: h, land: p.pub, sig: await p.sign(markText(e9.gh, h, b1.hashAt(h))) });
    const chars = (c) => c.block.length + c.state.length; t = performance.now(); const o = await b1.copy(h), made = performance.now() - t; if (o === null) throw new Error('no copy is kept');
    // the shelf, whose last copy is that of the point before: what the relay will do for each copy put (row 12c5)
    const on = { chain: e9.gh, crypto: ed25519, params: chainParams(e9.genesis) }, before = { copy: null, line: [{ at: 0, hash: b1.hashAt(h - KEEPERS.point), height: h - KEEPERS.point, holders: b1.last.holders, marked: [] }], number: 1 }; t = performance.now(); const taken = await shelfTakes(before, o, b1.last.at, on), took = performance.now() - t; if (!taken.took) throw new Error(taken.why);
    const d = await Node.create({ genesis: e9.genesis, signer: people[3], storage: new MemoryStorage() }); t = performance.now(); const s = await d.copyOf(o); if (!s.ok) throw new Error(s.why); await d.takeCopy(s); console.log(JSON.stringify({ what: 'a copy', height: h, chars: chars(o), deflated: deflateSync(o.block + o.state).length, makeMs: ms(made), shelfMs: ms(took), takeMs: ms(performance.now() - t) }));
  }
}
/** The players again, going on from a node's state. */
function seqsOf(node) {
  const reader = new LandsReader(NUM, (k) => node.read(k), new Map()); let n = LEAD;
  return async (to) => { n++; reader.known(); for (let i = 0; i < N; i++) { const p = reader.read(KEEPERS_AT + people[i].pub), name = LAND + '.' + people[i].pub; const give = async (entry, input) => { const o = await signOrder(people[i], e9.gh, await node.nextSeq(people[i].pub), { entry, input: JSON.stringify(input), kind: 'call', program: name }); for (const x of to) { const r = await x.submit(o); if (!r.ok) throw new Error(JSON.stringify(r)); } }; await give('turn', {});
    if (reader.begun(p) && n % 6 === i % 6) for (const u of reader.own(p, 'units')) if (u.order.type === 'idle') { const l = Object.entries(reader.kept(p)).filter(([, x]) => ['berry_bush', 'tree', 'rock'].includes(x.kind) && x.amount > 0); if (l.length) await give('order', { order: { nodeId: l[(i + n) % l.length][0], type: 'gather' }, units: [u.id] }); } } };
}
if (!process.argv.includes('--no-live')) {
  const S = await world(N, { every: 1000, ms: 30000, seed: 'traffic' }), before = JSON.parse(JSON.stringify(S.traffic)); await S.run(120000);
  const per = Object.fromEntries(Object.entries(S.traffic.kinds).map(([k, v]) => { const b = before.kinds[k] ?? { chars: 0, n: 0 }; return [k, { chars: Math.round((v.chars - b.chars) / 2 / N), messages: Math.round((v.n - b.n) / 2 / N) }]; }));
  console.log(JSON.stringify({ what: 'what a land receives a minute with 24 live, an order a second each (cheap World)', ...per, blocks: S.live.get(0).node.head.height, kept: KEEPERS.kept }));
}
