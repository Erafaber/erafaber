// The game's working cases of the study, built in the real game as blockchain/game/measure-regions.mjs builds them
// (Node only: situations.mjs reads the recordings of the old game, blockchain/test/tape.js): one land of 10 settlers working (w(b) cut to land 0), w(b) (24 lands of 10
// working), guard-raid (the recorded battle, a tick a block: its lands 2 and 7 are joined while they fight).
import fs from 'node:fs';
import path from 'node:path';
import { CHAIN } from './make-box.mjs';
import { situation, setupOf, crowd } from '../../../game/situations.mjs';
import { fixtureFile } from '../../../game/record.mjs';
import { regionOf } from '../../../game/load.js';

export const GAME = fs.readFileSync(path.join(CHAIN, 'game', 'game.era'), 'utf8');
/** The share the cases are set up on when a script names none: the box's most, so that no run is cut. */
export const TOP = 10000000;
/** The shares MEASURE.md "By region" found: the smallest on which every run of every block ends its tick. */
export const NEED = { one: 410000, wb: 630000, gr: 800000 };

function cutTo(setup, lands) {
  const keep = new Set(lands), out = { ...setup };
  out.owners = setup.owners.map((o, p) => (keep.has(p) ? o : ''));
  out.units = setup.units.filter((u) => keep.has(u[3]));
  out.plots = setup.plots.filter((pl) => keep.has(pl.p));
  out.nodes = setup.nodes.filter((n) => keep.has(regionOf(setup.num, n[0], n[1])));
  out.rs = setup.rs.filter((r) => keep.has(regionOf(setup.num, r[3], r[4])));
  out.stock = setup.stock.map((s, p) => (keep.has(p) ? s : {}));
  return out;
}
/** The cases, each set up on `share` a region: {one, wb, gr}. blocks: of 10 ticks for one and wb (20 in MEASURE.md). */
export function cases({ share = null, blocks = 20 } = {}) {
  const sh = (k) => (share === null ? NEED[k] : share);
  const s = crowd(10, { work: true });
  const wb = (x) => setupOf(s.world, s.owners, 1, x, { work: true });
  const gr = situation('guard-raid'), fx = JSON.parse(fs.readFileSync(fixtureFile('guard-raid'), 'utf8'));
  return {
    one: { key: 'one', name: 'one land of 10, working', setup: cutTo(wb(sh('one')), [0]), n: 10, blocks, share: sh('one'), plan: 'working' },
    wb: { key: 'wb', name: 'w(b): 24 lands of 10, working', setup: wb(sh('wb')), n: 10, blocks, share: sh('wb'), plan: 'working' },
    gr: { key: 'gr', name: 'guard-raid, a tick a block', setup: setupOf(gr.world, gr.owners, 1, sh('gr')), n: 1, blocks: fx.ticks, share: sh('gr'), plan: 'replay', orders: fx.orders },
  };
}
export const spread = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { median: s.length ? s[s.length >> 1] : 0, worst: s.length ? s[s.length - 1] : 0, best: s.length ? s[0] : 0, mean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0, n: s.length };
};
export const f0 = (x) => Math.round(x).toLocaleString('en-US');
export const f1 = (x) => x.toFixed(1);
export const f2 = (x) => (Math.abs(x) < 10 ? x.toFixed(2) : x.toFixed(1));
