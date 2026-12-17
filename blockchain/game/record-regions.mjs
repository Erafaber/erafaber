// node blockchain/game/record-regions.mjs [--check]
// The regions' references of `busy` and `start` (delivery chain-game-regions, README.md "Regions"): since the limit of
// path searches a tick is a group's, not the World's, a situation where more than 16 units of the World ask for a path
// in one tick (busy: every land raiding, guarding or attacking its neighbour at once, 72 units; start: every land's
// three settlers ordered at tick 0, 72 units) is no longer the game's tick for tick; its replay compares it with what
// the Era programs give by region, recorded here once from the game's own orders (blockchain/test/game/<name>.json) in
// the fixture's format, the units' places exact. game-regions.test.js shows the cause is that limit alone: lifted on
// both sides, the regions give the one World's unit by unit at every tick. A reference that is there is never
// rewritten (delete it to record it again); --check fails unless the programs give it now.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { situation, setupOf, ownerName } from './situations.mjs';
import { fixtureText, fixtureFile } from './record.mjs';
import { GameWorld, doubleOf } from './load.js';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The situations whose replay is compared with the regions' reference. */
export const REGIONED = ['busy', 'start'];
export const regionsFile = (name) => fixtureFile(name + '-regions');
const GAME = fs.readFileSync(path.join(here, 'game.era'), 'utf8');

/** The recording of situation `name` on the Era programs by region, from the game's fixture's orders. */
export function regionsRecording(name = 'busy') {
  const fx = JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8')), s = situation(name);
  const g = new GameWorld({ game: GAME });
  const su = g.setup(setupOf(s.world, s.owners, 1));
  if (su.ending !== 0) throw new Error('setup: ' + su.text);
  const out = { name: name + '-regions', ticks: fx.ticks, setup: fx.setup, orders: fx.orders, kills: [], destroyed: [], snaps: [] };
  const snapAt = new Set(fx.snaps.map((x) => x.tick));
  for (let t = 0; t <= fx.ticks; t++) {
    if (t > 0) {
      const r = g.tick(t);
      if (r.ending !== 0 || r.result.ok !== 1) throw new Error(`tick ${t}: ${r.text}`);
      for (const e of r.result.ev) (e[0] === 'kill' ? out.kills : out.destroyed).push([t, e[1], e[2]]);
    }
    if (snapAt.has(t)) {
      const units = [...g.units().values()].filter((u) => u.hp[0] > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
      out.snaps.push({ tick: t, units: units.map((u) => [u.id, u.x, u.z, Math.round(doubleOf(u.hp) * 1000), u.s, u.o.t, u.ri]) });
    }
    for (const o of fx.orders.filter((x) => x.tick === t)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let bad = 0;
  for (const name of REGIONED) {
    const text = fixtureText(regionsRecording(name)), file = regionsFile(name);
    if (process.argv.includes('--check')) {
      const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
      console.log(`${name}-regions: ${same ? 'the programs give the recorded reference' : 'DIFFERENT from the programs now'}`);
      if (!same) bad++;
    } else if (fs.existsSync(file)) console.log(`${name}-regions: recorded already (${file}); delete it to record it again`);
    else { fs.writeFileSync(file, text); console.log(`${name}-regions: recorded ${file} (${text.length} characters)`); }
  }
  process.exitCode = bad ? 1 : 0;
}
