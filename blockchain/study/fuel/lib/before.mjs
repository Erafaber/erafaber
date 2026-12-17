// The game as it was before the regions (commit d35b193, "Era version 4 ... measured again": one run of the World a
// block, the same box as today: blockchain/src has not changed since), taken out of git into gen/before/ so that its
// one-land case can be measured again beside today's. Nothing of the repository is checked out or changed: each file
// is read with `git show` and written under gen/ with its imports pointed at today's blockchain/src and sim/.
//
//   const { oneLand, wb } = await before();   oneLand(share, blocks) -> {blocks: [{fuel, ms, done, ending}], units}
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CHAIN, GEN } from './make-box.mjs';

const COMMIT = 'd35b193';
const FILES = ['chain-game.js', 'game.era', 'load.js', 'measure-core.js', 'move.era', 'numbers.json', 'numbers.mjs', 'record.mjs', 'situations.mjs'];
export async function before() {
  const repo = path.join(CHAIN, '..'), dir = path.join(GEN, 'before', 'game');
  if (execFileSync('git', ['diff', '--stat', COMMIT, 'HEAD', '--', 'blockchain/src', 'sim'], { cwd: repo, encoding: 'utf8' }).trim() !== '') throw new Error('before: blockchain/src or sim/ changed since ' + COMMIT + ': the comparison would not be of the same box');
  fs.mkdirSync(dir, { recursive: true });
  const src = pathToFileURL(path.join(CHAIN, 'src')).href, sim = pathToFileURL(path.join(repo, 'sim')).href;
  for (const f of FILES) {
    let t = execFileSync('git', ['show', `${COMMIT}:blockchain/game/${f}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 });
    t = t.split("'../src/").join(`'${src}/`).split("'../../sim/").join(`'${sim}/`);
    // record.mjs names the fixtures beside the tests: today's folder
    t = t.split("path.join(here, '..', 'test', 'game')").join(JSON.stringify(path.join(CHAIN, 'test', 'game')));
    fs.writeFileSync(path.join(dir, f), t);
  }
  const at = (f) => pathToFileURL(path.join(dir, f)).href;
  const { crowd, setupOf } = await import(at('situations.mjs'));
  const { measureCase } = await import(at('measure-core.js'));
  const GAME = fs.readFileSync(path.join(dir, 'game.era'), 'utf8');
  const s = crowd(10, { work: true });
  const cellOf = (num, x, z) => { const W = num.world, ax = (v) => Math.min(W.grid - 1, Math.max(0, Math.floor((v - W.wild) / W.step))); return ax(z) * W.grid + ax(x); };
  function cutTo(setup, lands) {
    const keep = new Set(lands), out = { ...setup };
    out.owners = setup.owners.map((o, p) => (keep.has(p) ? o : ''));
    out.units = setup.units.filter((u) => keep.has(u[3]));
    out.plots = setup.plots.filter((pl) => keep.has(pl.p));
    out.nodes = setup.nodes.filter((n) => keep.has(cellOf(setup.num, n[0], n[1])));
    if (setup.rs) out.rs = setup.rs.filter((r) => keep.has(cellOf(setup.num, r[3], r[4])));
    if (setup.stock) out.stock = setup.stock.map((st, p) => (keep.has(p) ? st : {}));
    return out;
  }
  const full = setupOf(s.world, s.owners, 1, undefined, { work: true });
  const run = async (setup, name, share, blocks) => {
    const r = await measureCase({ name, way: 'tick', game: GAME, setup, n: 10, ticks: blocks * 10, plan: 'working', share });
    return { units: r.units, blocks: r.runs.map((x) => ({ fuel: x.fuel, ms: x.ms + x.msApply, done: x.done, ending: x.ending })) };
  };
  return {
    oneLand: (share, blocks = 20) => run(cutTo(full, [0]), 'before: one land of 10', share, blocks),
    wb: (share, blocks = 20) => run(full, 'before: w(b)', share, blocks),
  };
}
