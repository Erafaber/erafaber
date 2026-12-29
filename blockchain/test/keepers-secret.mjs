// One branch kept secret and shown late: the cases of keepers-secret.test.js, each a job of its own on a thread (job-pool.mjs).
import { Node } from '../src/node.js';
import { Gang, undone } from './keepers-liars.js';
import { settled, world } from './keepers-sim.js';
import './shelf-sim.js';
import { serveJobs } from './job-pool.mjs';

/**
 * `n` honest lands and a gang of `k`. The gang's lands live in public like anybody, but its writers leave out of their blocks every mark (and with `slow` write one in 2.75 s, the
 * slowest nobody takes over from; `apart`: they live in public no more once the branch begins); at block `phase` of one's term the branch begins, and it is shown `ms` later: {blocks, seconds: undone at most, faults: of the end}.
 */
export async function secret({ apart = false, k, ms, n, phase, slow = false }) {
  const who = Array.from({ length: k }, (_, i) => n + i), S = await world(n + k, { seed: ['secret', n, k, phase, ms, slow].join(' ') });
  for (const i of who) {
    const { node } = S.live.get(i); node.hear = async () => ({ ok: true }); let t = 0;
    if (slow) node.author = async (o) => { if (S.now - t < 2750) return { ok: false }; const r = await Node.prototype.author.call(node, o); if (r.ok) t = S.now; return r; };
  }
  const G = await Gang.make(S, who); await S.run(100000);
  const a = S.live.get(0).node, now = () => Math.floor((S.now - S.W.genesis.t0) / 1000), begins = () => who.includes(S.index(a.last.turns.by)) && a.head.height - a.last.turns.first === phase;
  for (let i = 0; !begins(); i++) { if (i > 12000) throw new Error('the gang never writes'); await S.run(250); }
  const since = S.now - S.W.genesis.t0; G.part(); if (apart) for (const i of who) S.leave(i); await S.run(ms); await G.build(now() + 55); await G.show(); await S.run(3000); await G.tell(); await S.run(20000);
  for (const i of who) S.live.delete(i);
  const u = undone(S, since); S.liars.clear(); return { k, ms, n, phase, ...u, faults: (await settled(S)).faults };
}
serveJobs(secret);
