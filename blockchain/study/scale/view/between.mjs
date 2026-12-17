// node blockchain/study/scale/view/between.mjs [guard-raid raid-work]
// Part 2 of REPORT.md: with one block a second of 10 ticks the chain says where a unit is once a second. What a
// screen draws on the 9 ticks between, measured against the game's own position at every tick:
//   hold    the last block's position (nothing done)
//   (a)     a straight line between two block states (the screen is one block late)
//   (b')    the unit walked on from the block's state along the path that state holds, at the speed the state gives:
//           a guess ahead of the chain, by the screen alone (no rule run); the jump when the next block arrives
//   (c)     the rule writes a track into the unit: the ticks of the block at which its straight walk changed, with
//           where it was. Built here from the rule's own positions tick by tick (the same rule run a tick a block),
//           not by a changed game.era: the bytes are the canonical text the unit's record would grow by.
import { gameTicks, eraBlocks, dist, stats, NUM } from './replay.mjs';
import { canon } from '../../../src/canon.js';
import { machine } from './engines.mjs';

const N = 10;
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const f = (x) => (x < 0.1 ? x.toFixed(4) : x.toFixed(2));
const toNum = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);
const LOW = toNum(NUM.need.low);

/** A unit walked `ticks` ticks on from its state along the path the state holds (game.era moveToward, without the walls). */
function walked(u, ticks) {
  let x = u.x, z = u.z, pi = u.pi;
  const np = u.pa.length / 2;
  if (!np) return [x, z];
  const low = u.nd.filter((v) => toNum(v) < LOW).length, speed = NUM.units[u.k].sj[low];
  for (let t = 0; t < ticks; t++) {
    let step = speed;
    while (step > 0 && pi < np) {
      const dx = u.pa[2 * pi] - x, dz = u.pa[2 * pi + 1] - z, dd = Math.max(1, Math.floor(Math.sqrt(dx * dx + dz * dz)));
      if (dx === 0 && dz === 0) { pi++; continue; }
      const s = Math.min(step, dd);
      if (s < dd) { x += Math.round(dx * s / dd); z += Math.round(dz * s / dd); } else { x = u.pa[2 * pi]; z = u.pa[2 * pi + 1]; pi++; }
      step -= s;
    }
  }
  return [x, z];
}
/** The knots of a track: of the positions p[0 .. n] of a block, the ticks 1 .. n-1 a line between its neighbours misses by more than tol. */
function knots(p, tol) {
  const out = [];
  let a = 0;
  while (a < p.length - 1) {
    let b = a + 1;
    for (let c = a + 2; c < p.length; c++) {
      let ok = true;
      for (let i = a + 1; i < c && ok; i++) {
        const k = (i - a) / (c - a);
        if (Math.hypot(p[a][0] + (p[c][0] - p[a][0]) * k - p[i][0], p[a][1] + (p[c][1] - p[a][1]) * k - p[i][1]) > tol) ok = false;
      }
      if (!ok) break;
      b = c;
    }
    if (b < p.length - 1) out.push(b);
    a = b;
  }
  return out;
}
const lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];

console.log(`machine: ${machine()} (no timing here: every number below is a count, a length or a size, the same on every run)`);
for (const name of names.length ? names : ['guard-raid', 'raid-work']) {
  const game = gameTicks(name);
  const blocks = eraBlocks(name, N, game.orders, game.ticks);
  const every = eraBlocks(name, 1, game.orders, game.ticks);
  // the same rule at 10 ticks a block and at a tick a block: the same units at every block
  let apart = 0;
  for (let b = 0; b < blocks.states.length; b++) for (const [id, u] of blocks.states[b]) { const v = every.states[b * N].get(id); if (!v || v.x !== u.x || v.z !== u.z) apart++; }
  const units = [...game.pos.keys()];
  // the programs against the game at the blocks themselves (what the chain says)
  const atBlock = [];
  for (let b = 0; b < blocks.states.length; b++) for (const [id, u] of blocks.states[b]) { const gp = game.pos.get(id)[b * N]; if (gp) atBlock.push(dist([u.x, u.z], gp)); }
  const err = { hold: [], a: [], b: [], c1: [], c100: [], c1000: [] }, mv = { hold: [], a: [], b: [], c1: [] }, jump = [], moved = [];
  let ghost = 0, early = 0, movingBlocks = 0, unitBlocks = 0;
  const bytes = { c1: 0, c100: 0, c1000: 0 }, knotsN = { c1: 0, c100: 0, c1000: 0 };
  let unitBytes = 0;
  for (let b = 0; b + 1 < blocks.states.length; b++) {
    const S0 = blocks.states[b], S1 = blocks.states[b + 1];
    for (const [, u] of S1) unitBytes += canon(u).length;
    for (const id of units) {
      const u0 = S0.get(id), u1 = S1.get(id);
      if (!u0) continue;
      unitBlocks++;
      const p0 = [u0.x, u0.z], p1 = u1 ? [u1.x, u1.z] : null;
      const moves = !!(p1 && (p1[0] !== p0[0] || p1[1] !== p0[1]));
      if (moves) { movingBlocks++; moved.push(dist(p0, p1)); }
      if (u1) jump.push(dist(walked(u0, N), p1));
      // (c): the rule's own positions of the block's ticks, while the unit lives
      const track = [];
      for (let k = 0; k <= N; k++) { const e = every.states[b * N + k].get(id); if (!e) break; track.push([e.x, e.z]); }
      const sets = {};
      for (const [key, tol] of [['c1', 1], ['c100', 100], ['c1000', 1000]]) {
        const ks = track.length === N + 1 ? knots(track, tol) : track.map((_, i) => i).slice(1); // a unit that dies in the block keeps every tick it lived
        sets[key] = ks;
        if (ks.length) { const tr = []; for (const k of ks) tr.push(k, track[k][0] - p0[0], track[k][1] - p0[1]); bytes[key] += canon(tr).length + 6; knotsN[key] += ks.length; } // ,"tr":[...]
      }
      for (let k = 1; k < N; k++) {
        const gp = game.pos.get(id)[b * N + k];
        if (!gp) { ghost++; continue; } // the game's unit is dead at this tick and the screen still draws it
        err.hold.push(dist(p0, gp));
        err.a.push(dist(p1 ? lerp(p0, p1, k / N) : p0, gp));
        err.b.push(dist(walked(u0, k), gp));
        if (moves) { mv.hold.push(err.hold.at(-1)); mv.a.push(err.a.at(-1)); mv.b.push(err.b.at(-1)); }
        for (const key of ['c1', 'c100', 'c1000']) {
          if (track.length <= k) { early++; continue; }
          const pts = [0, ...sets[key].filter((x) => x <= N), track.length - 1];
          let i = 0;
          while (pts[i + 1] < k) i++;
          const a = pts[i], c = pts[i + 1];
          err[key].push(dist(c === a ? track[a] : lerp(track[a], track[c], (k - a) / (c - a)), gp));
          if (moves && key === 'c1') mv.c1.push(err.c1.at(-1));
        }
      }
    }
  }
  const nb = blocks.states.length - 1;
  console.log(`\n${name}: ${game.ticks} ticks, ${nb} blocks of ${N} ticks, ${units.length} units; the rule at ${N} ticks a block and at a tick a block differ at ${apart} unit-blocks; a unit moved in ${movingBlocks} of ${unitBlocks} unit-blocks (${f(stats(moved).median)} units a block the median, ${f(stats(moved).max)} the most)`);
  const sb = stats(atBlock);
  console.log(`the chain's position against the game's at the blocks: mean ${f(sb.mean)}, p99 ${f(sb.p99)}, largest ${f(sb.max)} world units`);
  console.log('| what the screen draws between blocks | error in world units: mean | p99 | largest | bytes it adds to the state a block (all units) | of the units\' own bytes a block |');
  console.log('|---|---|---|---|---|---|');
  const row = (label, xs, add) => { const s = stats(xs); console.log(`| ${label} | ${f(s.mean)} | ${f(s.p99)} | ${f(s.max)} | ${add === null ? '0' : Math.round(add / nb).toLocaleString('en-US')} | ${add === null ? '0' : (add / unitBytes * 100).toFixed(2) + ' %'} |`); };
  row('hold: the last block\'s position', err.hold, null);
  row('(a) a straight line between two blocks, one block late', err.a, null);
  row('(b\') walked on along the state\'s path, ahead of the chain', err.b, null);
  row(`(c) the track, exact to the rounding (${(knotsN.c1 / nb).toFixed(1)} knots a block)`, err.c1, bytes.c1);
  row(`(c) the track within 0.01 (${(knotsN.c100 / nb).toFixed(1)} knots a block)`, err.c100, bytes.c100);
  row(`(c) the track within 0.1 (${(knotsN.c1000 / nb).toFixed(1)} knots a block)`, err.c1000, bytes.c1000);
  const m = (xs) => { const t = stats(xs); return `mean ${f(t.mean)}, p99 ${f(t.p99)}, largest ${f(t.max)}`; };
  console.log(`on the ${movingBlocks} unit-blocks in which the unit moved only: hold ${m(mv.hold)}; (a) ${m(mv.a)}; (b') ${m(mv.b)}; (c) exact ${m(mv.c1)}; the exact track ${(bytes.c1 / Math.max(1, movingBlocks)).toFixed(1)} characters a moving unit a block`);
  const sj = stats(jump);
  console.log(`(b') the jump when the next block arrives: mean ${f(sj.mean)}, p99 ${f(sj.p99)}, largest ${f(sj.max)}; above 0.1 of a unit in ${jump.filter((x) => x > 0.1).length} of ${jump.length} unit-blocks (${(jump.filter((x) => x > 0.1).length / jump.length * 100).toFixed(1)} %), above 1 unit in ${jump.filter((x) => x > 1).length}`);
  console.log(`the units' own records: ${Math.round(unitBytes / nb).toLocaleString('en-US')} characters a block (${units.length} units, ${Math.round(unitBytes / nb / units.length)} a unit); ticks at which the screen draws a unit the game has dead already (it died inside the block): ${ghost}; the rule's fuel: ${Math.round(blocks.fuel / nb).toLocaleString('en-US')} a block`);
  console.log(`a track's writing, derived from the price of a write (3 a value, 1 a character; blockchain/LANGUAGE.md): exact ${Math.round((bytes.c1 + knotsN.c1 * 9) / nb).toLocaleString('en-US')} fuel a block, within 0.01 ${Math.round((bytes.c100 + knotsN.c100 * 9) / nb).toLocaleString('en-US')}`);
}
