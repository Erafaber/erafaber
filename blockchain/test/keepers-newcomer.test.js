// An honest newcomer among other keys that hold no land and never stop (src/keeper.js `EACH`; blockchain/CONTRACT.md, "Row 12c5b"), in simulated time: a node hears its questions, and its claim gets into the World.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hash } from '../src/crypto.js';
import { person, order } from './keepers-bench.js';
import { say } from './keepers-liars.js';
import { Sim, settled } from './keepers-sim.js';
import './shelf-sim.js';

test('forty keys without a land send each node fifty messages a second each, questions, heads, marks and orders: a newcomer\'s questions are answered, it has the World within twenty seconds and its claim is in a block soon after', { timeout: 60000 }, async (t) => {
  const S = await new Sim({ orders: false, seed: 'crowd' }).found(4); for (let i = 0; i < 3; i++) await S.join(i); await S.run(70000);
  const crowd = await Promise.all(Array.from({ length: 40 }, (_, i) => person(400 + i))), junk = await Promise.all(crowd.map((p) => order(p, S.W.gh, 1, 'add', 1))), next = crowd.map(() => 0); let on = true, given = 0;
  const flood = () => {
    if (!on) return; const at = Math.floor((S.now - S.W.genesis.t0) / 1000);
    for (const [i, p] of crowd.entries()) for (const x of S.live.values()) if (x.pub !== p.pub) for (let k = 0; k < 5; k++) { given++; const n = next[i]++, h = hash('x' + i + n); x.keeper.take(p.pub, [say('ask', { from: [[0, S.W.gh]], id: n }), say('head', { at, hash: h, height: 9000 + n }), 'order\n' + JSON.stringify(junk[i]), say('hi', { at, hash: h, height: 1 }), say('mark', { hash: h, height: 30, land: p.pub, sig: 'a'.repeat(128) })][n % 5]); }
    S.clock.add(flood, 100);
  }; flood(); await S.run(5000);
  const who = await person(60), n = await S.join(60, { fresh: true, who }), took = await S.until(() => n.keeper.info.phase === 'live' && S.live.get(0).node.head.height - n.node.head.height <= 2, 120000);
  let r = null; n.keeper.order({ entry: 'claim', input: '0', kind: 'call', program: 'chain.register' }).then((x) => { r = x; }); const at = S.now; const held = await S.until(() => S.live.get(0).node.last.holders.includes(who.pub), 60000); on = false;
  t.diagnostic(JSON.stringify({ claimed: held, given, lived: took })); assert.ok(took >= 0 && took <= 20000, String(took)); assert.ok(r?.ok, JSON.stringify(r)); assert.ok(held >= 0 && held <= 15000 && at > 0, String(held)); await S.run(3000); assert.deepEqual((await settled(S)).faults, []);
});
