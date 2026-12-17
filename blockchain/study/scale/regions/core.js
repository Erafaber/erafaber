// The study of regions (REPORT.md): what runs the same in Node and in a browser's worker. It imports the game's
// loader and measurement core (blockchain/game) and changes nothing of them; nothing of sim/ is imported here: the
// setups come from lib.mjs (Node), cut down to the lands of one region.
//
//   regionCase(c)   one region run as its producer runs it, block by block (orders of the lands, then the rule), and
//                   at the sampled blocks run again by a juror that starts from nothing: it is given the state before
//                   the block and the block's calls, checks the state's digest, runs the block and compares the digest
//   c: {name, game, setup, n (ticks a block), ticks, plan: 'working' | 'idle', share, sample: every how many blocks a
//       fresh juror re-executes}
import { GameWorld } from '../../../game/load.js';
export { measureCase, spread } from '../../../game/measure-core.js';

const now = () => performance.now();
const landsOf = (setup) => setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);

/** The working plan of measure-core.js (workIdle), giving back the calls it made so that a juror can make them again. */
function workCalls(g, setup, block, tick) {
  const calls = [];
  const kinds = ['tree', 'rock', 'bush', 'reeds'];
  for (const p of landsOf(setup)) {
    const nodes = (setup.rs || []).filter((r) => r[7] === p && kinds.includes(r[2]));
    const idle = (g.read('game/u/' + p) || []).filter((u) => u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0);
    idle.forEach((u, i) => { if (nodes.length) calls.push(['order', p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]]); });
    if (tick % 50 === 0) calls.push(['craft', p, 'stone_tools', 1, setup.owners[p]]);
  }
  return calls;
}
function doCalls(g, calls) {
  const out = { count: 0, fuel: 0, ms: 0, refused: 0, chars: 0 };
  for (const c of calls) {
    const r = c[0] === 'order' ? g.order(c[1], c[2], c[3], c[4]) : g.craft(c[1], c[2], c[3], c[4]);
    out.count++; out.fuel += r.fuel; out.ms += r.ms + r.msApply; out.chars += JSON.stringify(c).length;
    if (r.ending !== 0) out.refused++;
  }
  return out;
}

export function regionCase(c) {
  const g = new GameWorld({ game: c.game, share: c.share });
  const su = g.setup({ ...c.setup, n: c.n, share: c.share });
  if (su.ending !== 0) return { name: c.name, refused: su.text };
  g.digest();
  const blocks = Math.ceil(c.ticks / c.n);
  const runs = [], jury = [];
  let tick = 0;
  for (let b = 1; b <= blocks; b++) {
    const sampled = c.sample && b % c.sample === 0;
    let pre = null, preDigest = null;
    if (sampled) { pre = [...g.state.pairs()].map(([k, v]) => [k, v]); preDigest = g.digest(); }
    const calls = c.plan === 'working' ? workCalls(g, c.setup, b, tick) : [];
    const o = doCalls(g, calls);
    const r = g.tick(b);
    const t1 = now();
    const digest = g.digest();
    const msDigest = now() - t1;
    const done = r.result && r.result.ok !== undefined ? r.result.ok : 0;
    runs.push({ ending: r.ending, fuel: r.fuel, counted: r.result ? r.result.f : 0, ms: r.ms, msApply: r.msApply, msDigest, keys: r.keys, chars: r.chars, done, orders: o });
    if (sampled) {
      // the juror: a new world, the state it is handed, its digest checked, the block's calls and the rule, the digest
      const t0 = now();
      const j = new GameWorld({ game: c.game, share: c.share });
      j.state.apply(pre);
      const t2 = now();
      const samePre = j.digest() === preDigest;
      const t3 = now();
      const jo = doCalls(j, calls);
      const jr = j.tick(b);
      const t4 = now();
      const same = j.digest() === digest;
      const t5 = now();
      jury.push({ block: b, samePre, same, sameFuel: jr.fuel === r.fuel && jo.fuel === o.fuel, msLoad: t2 - t0, msPreDigest: t3 - t2, msRun: t4 - t3, msDigest: t5 - t4, stateChars: pre.reduce((n, [k, v]) => n + k.length + v.length, 0), stateKeys: pre.length });
    }
    tick += c.n;
  }
  // the state by family of key (characters of keys and values)
  const fam = {};
  for (const [k, v] of g.state.pairs()) { const f = k.split('/').slice(0, 2).join('/').replace(/\d+$/, ''); fam[f] = (fam[f] || 0) + k.length + v.length; }
  return { name: c.name, n: c.n, share: c.share, units: su.result.units, lands: landsOf(c.setup).length, runs, jury, state: g.sizeOf(''), fam };
}

/** True when every block of the case ended its n ticks ok (the share holds the region). */
export const holds = (r) => !r.refused && r.runs.every((x) => x.ending === 0 && x.done === r.n);
