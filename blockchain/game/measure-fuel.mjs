// The parts of the measurement (measure.mjs) that are fuel and endings alone: the same in every engine and under any
// load, so measure.mjs runs them on threads (test/job-pool.mjs), a job each. A job is {op, ...}:
//   case          {c}             a case's runs (measure-core.js measureCase), their fuel and endings: the times are left out
//   need          {c, step, top}  the smallest share, in steps of `step`, on which every block of the N-ticks case c ends its n ticks
//   fidelity      {name, share}   a recorded situation replayed on a share, against the game's fixture
//   fidelityWork  {name, share}   a situation of the second part replayed beside the game on a share
//   twice         {c, twice}      the fuel of case c with one piece of its work done twice: 'paths' or 'needs'
//   floor         {setup | name}  what one run of a world may need at the most (setup's floor, README.md "The fuel of a run")
import fs from 'node:fs';
import { serveJobs } from '../test/job-pool.mjs';
import { lockstep } from '../test/game-lockstep.js';
import { measureCase } from './measure-core.js';
import { GameWorld } from './load.js';
import { situation, setupOf, ownerName, NUM } from './situations.mjs';
import { fixtureFile } from './record.mjs';

const GAME = fs.readFileSync(new URL('./game.era', import.meta.url), 'utf8');
const MOVE = fs.readFileSync(new URL('./move.era', import.meta.url), 'utf8');
const POSITION_ERROR = 0.01; // game.test.js: a unit's position within 0.01 of the game's

/** What one run of the World set up may need: the share below which setup refuses it. */
function floorOf(setup) {
  const text = new GameWorld({ game: GAME, share: 1 }).setup({ ...setup, share: 1 }).text;
  const m = /may need (\d+)/.exec(text);
  if (!m) throw new Error('measure: setup on a share of 1 did not say what a run may need: ' + text);
  return Number(m[1]);
}

/**
 * The share a rule's run needs. On a node that runs the regions apart (load.js) it is a region's share of one tick: a
 * run stops at its own count of its work (README.md, "The fuel of a run"), which is above what it spends, and setup
 * refuses a share below the floor. The smallest that holds is nearly always the first step above the floor, and a share
 * that does not hold shows it in the first blocks: so the steps from the floor up are tried first, one by one, then
 * `top` (null: not even it holds), and only then the smallest is looked for by halving, as measure-regions.mjs does.
 */
const NEAR_FLOOR = 8;
async function need({ c, step, top }) {
  let counted = null;
  const holds = async (steps) => {
    const r = await measureCase({ ...c, share: steps * step, untilShort: true, game: GAME, move: MOVE });
    if (!r.runs.every((x) => x.ending === 0 && x.done === c.n)) return false;
    counted = r.runs.reduce((m, x) => Math.max(m, x.counted), 0);
    return true;
  };
  const first = Math.ceil(floorOf({ ...c.setup, n: c.n }) / step), last = top / step;
  for (let k = first; k < first + NEAR_FLOOR && k <= last; k++) if (await holds(k)) return { counted, need: k * step };
  let lo = first + NEAR_FLOOR - 1, hi = last;
  if (lo >= hi || !(await holds(hi))) return null;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await holds(mid)) hi = mid; else lo = mid; }
  await holds(hi); // the count on the share found, not on the last one tried
  return { counted, need: hi * step };
}

async function runsOf({ c }) {
  const r = await measureCase({ ...c, game: GAME, move: MOVE });
  return { ...r, runs: r.runs.map(({ ms, msApply, msDigest, ...x }) => x) };
}

function fidelity({ name, share }) {
  const s = situation(name), g = new GameWorld({ game: GAME, share }), fx = JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8'));
  // a share below what one run of the world may need is refused at setup (README.md, "The fuel of a run")
  if (g.setup(setupOf(s.world, s.owners, 1, share)).ending !== 0) return { share, refused: true };
  const kills = [];
  let first = null, worst = 0, notOk = 0;
  for (let t = 0; t <= fx.ticks; t++) {
    if (t > 0) { const r = g.tick(t); if (r.ending) notOk++; else for (const e of r.result.ev) if (e[0] === 'kill') kills.push([t, e[1], e[2]]); }
    const snap = fx.snaps.find((x) => x.tick === t);
    if (snap) {
      const us = g.units();
      for (const [id, x, z] of snap.units) {
        const u = us.get(id), d = u ? Math.hypot(u.x - x, u.z - z) / NUM.scale.pos : Infinity;
        worst = Math.max(worst, d);
        if (d > POSITION_ERROR && first === null) first = t;
      }
    }
    for (const o of fx.orders.filter((x) => x.tick === t)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
  }
  const sameKills = JSON.stringify(kills) === JSON.stringify(fx.kills);
  return { share, same: first === null && sameKills, first, worst, sameKills, notOk };
}

function fidelityWork({ name, share }) {
  try {
    const r = lockstep(name, { game: GAME, share });
    return { share, parted: r.parted.map((p) => [p[0], p[1], p[2].split(' ')[0]]) };
  } catch (e) { return { share, failed: /cannot hold a tick/.test(e.message) ? 'refused at setup' : e.message.split(':').slice(0, 2).join(':') }; }
}

// a piece of work done twice, the same answer, the second kept: the difference is that work's fuel (a lower bound for
// paths: the first search's path work also lowers what the run may spend on later searches; the needs twice decay
// twice as fast, so later work differs a little)
const TWICE = {
  paths: ['let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);', 'let r0 = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);\n    let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);'],
  needs: ['  if decay(w, u) { return; }\n  let K = w.kinds[u.k];', '  if decay(w, u) { return; }\n  if decay(w, u) { return; }\n  let K = w.kinds[u.k];'],
};
async function twice({ c, twice: work }) {
  if (!GAME.includes(TWICE[work][0])) throw new Error('measure: game.era no longer has the search of paths() or the decay of act() this measurement doubles');
  const r = await measureCase({ ...c, game: GAME.replace(TWICE[work][0], TWICE[work][1]) });
  return r.runs.reduce((a, x) => a + x.fuel, 0);
}

function floor({ setup, name }) {
  if (setup) return floorOf(setup);
  const s = situation(name);
  return floorOf(setupOf(s.world, s.owners, 1, undefined, { work: !!s.work }));
}

const OPS = { case: runsOf, need, fidelity, fidelityWork, twice, floor };
serveJobs((job) => OPS[job.op](job));
