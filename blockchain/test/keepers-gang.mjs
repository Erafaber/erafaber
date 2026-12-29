// Keys and lands in one hand that put copies of their own on the shelf (src/shelf.js): the cases of keepers-gang.test.js, each a job of its own on a thread (job-pool.mjs).
import { person } from './keepers-bench.js';
import { Gang, falseCopy, putCopy, undone } from './keepers-liars.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { serveJobs } from './job-pool.mjs';

/**
 * Three lands play two minutes, `stay` of them go on. For five minutes `keys` people without a land put a false copy, marked by all of them, in the first second there can be one: nobody but they hold a land in it, or (`names`) all are
 * the same as before. {took: copies of theirs the shelf took, gone: the most seconds one was the last, missed: how often a land that lives went to one, height: blocks the World grew in those minutes, faults}.
 */
async function keysAlone({ keys, names = false, shelf = 'runs', stay }) {
  const S = await world(3, { shelf, every: 8000, guard: true, ms: 121000, seed: ['keys', keys, names, stay].join(' ') }), who = await Promise.all(Array.from({ length: keys }, (_, i) => person(300 + i))); for (let i = stay; i < 3; i++) S.leave(i);
  const from = S.live.get(0).node.head.height, lie = () => S.shelf.lies.has(S.shelf.line[0].hash); let took = 0, since = null, gone = 0;
  for (let k = 0; k < 300; k++) {
    if (!lie()) { if (since !== null) gone = Math.max(gone, (S.now - since) / 1000); since = null; const c = await falseCopy(S, who, { lands: names ? null : who.map((p) => p.pub) }); if (c !== null && (await S.shelf.give(c, 'keys')).took) { took++; since = S.now; } }
    await S.run(1000);
  }
  const height = S.live.get(0).node.head.height - from; await S.run(130000); if (lie()) gone = Infinity;
  return { faults: (await settled(S)).faults, gone, height, missed: [...S.live.values()].reduce((n, x) => n + told(x, 'missed').length, 0), took };
}
/**
 * `n` honest lands and a gang of `k`, all in the World for 100 s; then the gang writes a chain nobody hears of and puts its copies in the first second it can, for `ms`, and gives its blocks to whoever asks (`show`) or not.
 * {blocks, seconds: undone at most the first time an honest land leaves its chain, moves: how often one did at most, copies: of the gang's the shelf took, faults: at the end, with the gang away}.
 */
async function lands({ k, ms, n, show = true }) {
  const who = Array.from({ length: k }, (_, i) => n + i), S = await world(n, { lands: n + k, seed: ['lands', n, k, ms, show].join(' ') }), G = await Gang.make(S, who, { alive: true }); await S.run(100000);
  G.part(); const since = S.now - S.W.genesis.t0, now = () => Math.floor((S.now - S.W.genesis.t0) / 1000); let copies = 0, at = G.node.head.height;
  for (let t = 0; t < ms; t += 1000) { await G.build(now()); if (show && t % 5000 === 0) await G.show(); if (G.node.head.height - (G.node.head.height % 60) > at) { const r = await putCopy(G); if (r !== null) { at = G.node.head.height; if (r.took) copies++; } } await S.run(1000); }
  const xs = [...S.live.values()], moves = Math.max(...xs.map((x) => x.keeper.stats.moved)), u = undone(S, since); S.liars.clear(); await S.run(150000);
  return { ...u, copies, faults: (await settled(S)).faults.filter((f) => !/written \\d+ s after/.test(f)), k, moves, ms, n };
}
serveJobs((x) => (x.keys !== undefined ? keysAlone(x) : lands(x)));
