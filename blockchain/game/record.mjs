// node blockchain/game/record.mjs [name ...] [--check]
// Records the game's own behaviour on the situations of situations.mjs (the real game, sim/, headless) into
// blockchain/test/game/<name>.json, the reference the replays of blockchain/test/game.test.js compare with: the orders
// given (as the Era order entry takes them), the units at every snapshot ([id, x, z, hp, state, order, the unit
// that hit it last], in the scale of README.md), the kills [tick, unit, by plot] and the parts and stations
// destroyed [tick, plot, id]. A fixture that is there is never rewritten (delete it to record it again); --check
// fails unless every fixture is what the game gives now.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { record, SITUATIONS } from './situations.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(here, '..', 'test', 'game');
export const fixtureFile = (name) => path.join(FIXTURES, name + '.json');

/** The text of a recording: one line a field, and one line a snapshot. */
export function fixtureText(r) {
  const head = ['name', 'ticks', 'setup', 'orders', 'kills', 'destroyed'].map((k) => JSON.stringify(k) + ':' + JSON.stringify(r[k]));
  return '{' + head.join(',\n') + ',\n"snaps":[\n' + r.snaps.map((s) => JSON.stringify(s)).join(',\n') + '\n]}\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const check = process.argv.includes('--check');
  fs.mkdirSync(FIXTURES, { recursive: true });
  let bad = 0;
  for (const name of names.length ? names : SITUATIONS) {
    const text = fixtureText(record(name));
    const file = fixtureFile(name);
    if (check) {
      const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
      console.log(`${name}: ${same ? 'the game gives the recorded fixture' : 'DIFFERENT from the game now'}`);
      if (!same) bad++;
    } else if (fs.existsSync(file)) console.log(`${name}: recorded already (${file}); delete it to record it again`);
    else { fs.writeFileSync(file, text); console.log(`${name}: recorded ${file} (${text.length} characters)`); }
  }
  process.exitCode = bad ? 1 : 0;
}
