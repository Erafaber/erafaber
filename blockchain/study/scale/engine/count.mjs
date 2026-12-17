// node blockchain/study/scale/engine/count.mjs [--lands 10] [--n 10] [--step 250000]
// The tighter count and the doubles built into the box, on w(a) or w(b) at n ticks a block (Node; fuel is the same in
// every engine): for game.era as it is and for its variants (lib/variants.js, the study's Era version 4), the fuel a
// block spends, and the smallest share (in steps) on which every block of 200 ticks ends its n ticks. Each variant's
// units, stocks and nodes after every block are compared with game.era's on the box's largest share.
import crypto from 'node:crypto';
import { GAME, workSetup } from './setups.mjs';
import { engines } from './lib/engines.js';
import { workCase, median } from './lib/world.js';
import { withDoubles, withFuel } from './lib/variants.js';
import { programsOf } from '../../../game/load.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const per = +arg('--lands', 10), n = +arg('--n', 10), step = +arg('--step', 250000), ticks = 200;
const setup = workSetup(per);
const { game, land } = programsOf(GAME);
const variants = [['game.era as it is (Era 3)', game, 3], ['the doubles built in', withDoubles(game), 4], ['the tighter count (fuel())', withFuel(game), 4], ['both', withFuel(withDoubles(game)), 4]];
const box = engines.c();
/** What the world holds after a block, without the tick's own bookkeeping (game/cfg): units, stocks, nodes, loot, shots. */
const world = (g) => { let t = ''; for (const [k, v] of g.state.pairs()) if (/^game\/(u|s|r|b)\/|^game\/(loot|shots|nodes)$/.test(k)) t += k + v; return crypto.createHash('sha256').update(t).digest('hex'); };
let reference = null;
console.log(`w ${per} a land, ${n} tick(s) a block, ${ticks} ticks\n| the tick | fuel a block, median / worst | of today's | smallest share that ends every tick | share over worst fuel | the world against game.era's |\n|---|---|---|---|---|---|`);
let base = 0;
for (const [name, text, era] of variants) {
  const run = (share) => { const seen = []; const r = workCase({ box, game: text, land, setup, n, ticks, share, era, keep: (g) => seen.push(world(g)) }); r.seen = seen.join(''); return r; };
  const full = run(10000000);
  if (reference === null) reference = full.seen;
  const fuels = full.runs.map((x) => x.fuel), worst = Math.max(...fuels);
  if (!base) base = median(fuels);
  if (full.runs.some((x) => x.ending !== 0 || x.done !== n)) throw new Error(name + ': a block did not end its ticks on the largest share');
  let share = Math.ceil(worst / step) * step, got = null;
  for (; share <= 10000000; share += step) {
    let r;
    try { r = run(share); } catch (e) { continue; } // a share the setup refuses
    if (r.runs.every((x) => x.ending === 0 && x.done === n)) { got = r; break; }
  }
  let same = got === null ? '-' : got.seen === reference ? 'the same after every block' : 'differs';
  if (got !== null && got.seen !== reference && full.seen === reference) {
    // the smallest share on which the world is game.era's after every block (the path work a run may do is a part of its share)
    let s2 = share + step;
    for (; s2 <= 10000000; s2 += step) { const r = run(s2); if (r.seen === reference && r.runs.every((x) => x.done === n)) break; }
    same = 'differs on this share (paths later); the same from ' + (s2 <= 10000000 ? s2 : 'the largest share only');
  }
  console.log(`| ${name} | ${median(fuels)} / ${worst} | ${(100 * median(fuels) / base).toFixed(0)} % | ${got === null ? 'more than 10,000,000' : share} | ${got === null ? '-' : (share / worst).toFixed(2)} | ${same} |`);
}
