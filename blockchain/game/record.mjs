// node blockchain/game/record.mjs [name ...] [--check] [--out DIR]
// Records the game's own behaviour on the situations of situations.mjs (the old game, as blockchain/test/tape.js plays it back): the reference
// the replays of blockchain/test/game.test.js and game-work.test.js compare with. Each recording holds the orders given
// (as the Era entries take them), the units at every snapshot ([id, x, z, hp, state, order, the unit that hit it
// last], in the scale of README.md; the second part's also the health and needs as the game's doubles, what the unit
// carries and its care, and each snapshot the stocks, the nodes not full and the loot), the kills [tick, unit, by
// plot (, cause)] and the parts and stations destroyed [tick, plot, id].
// The first part's six are fixtures, blockchain/test/game/<name>.json: a fixture that is there is never rewritten
// (delete it to record it again). The second part's six are recorded again whenever a test needs them (a few hundred
// milliseconds each; the long one is 4,000 ticks of 24 lands): only the SHA-256 of each recording's text is kept, in
// blockchain/test/game/work.json, so the game cannot change under them unseen. --check fails unless every fixture and
// every digest is what the game gives now; --out DIR writes the second part's recordings there to read.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { record, SITUATIONS, WORK_SITUATIONS } from './situations.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(here, '..', 'test', 'game');
export const fixtureFile = (name) => path.join(FIXTURES, name + '.json');
export const WORK_FILE = path.join(FIXTURES, 'work.json');

/** The text of a recording: one line a field, and one line a snapshot. */
export function fixtureText(r) {
  const head = ['name', 'ticks', 'setup', 'orders', 'kills', 'destroyed'].map((k) => JSON.stringify(k) + ':' + JSON.stringify(r[k]));
  return '{' + head.join(',\n') + ',\n"snaps":[\n' + r.snaps.map((s) => JSON.stringify(s)).join(',\n') + '\n]}\n';
}
export const textDigest = (text) => createHash('sha256').update(text).digest('hex');
const kept = new Map();
/** A second part's recording, made once a process; with the digest of its text (compare with work.json). */
export function workRecording(name) {
  if (!kept.has(name)) { const r = record(name); kept.set(name, { r, digest: textDigest(fixtureText(r)) }); }
  return kept.get(name);
}
export const workDigests = () => (fs.existsSync(WORK_FILE) ? JSON.parse(fs.readFileSync(WORK_FILE, 'utf8')) : {});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--out');
  const check = process.argv.includes('--check');
  const outAt = process.argv.indexOf('--out');
  const outDir = outAt > 0 ? process.argv[outAt + 1] : null;
  fs.mkdirSync(FIXTURES, { recursive: true });
  let bad = 0;
  for (const name of (names.length ? names : SITUATIONS).filter((n) => SITUATIONS.includes(n))) {
    const text = fixtureText(record(name));
    const file = fixtureFile(name);
    if (check) {
      const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
      console.log(`${name}: ${same ? 'the game gives the recorded fixture' : 'DIFFERENT from the game now'}`);
      if (!same) bad++;
    } else if (fs.existsSync(file)) console.log(`${name}: recorded already (${file}); delete it to record it again`);
    else { fs.writeFileSync(file, text); console.log(`${name}: recorded ${file} (${text.length} characters)`); }
  }
  const digests = workDigests();
  let changed = false;
  for (const name of (names.length ? names : WORK_SITUATIONS).filter((n) => WORK_SITUATIONS.includes(n))) {
    const { r, digest } = workRecording(name);
    if (outDir) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, name + '.json'), fixtureText(r)); }
    if (check) {
      const same = digests[name] === digest;
      console.log(`${name}: ${same ? 'the game gives the recorded digest' : 'DIFFERENT from the game now'}`);
      if (!same) bad++;
    } else if (digests[name]) console.log(`${name}: recorded already (${WORK_FILE}); remove its line to record it again`);
    else { digests[name] = digest; changed = true; console.log(`${name}: recorded its digest (${r.snaps.length} snapshots, ${r.ticks} ticks)`); }
  }
  if (changed) fs.writeFileSync(WORK_FILE, JSON.stringify(digests, Object.keys(digests).sort(), 1) + '\n');
  process.exitCode = bad ? 1 : 0;
}
