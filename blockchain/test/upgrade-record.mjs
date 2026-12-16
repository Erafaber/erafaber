// node blockchain/test/upgrade-record.mjs [--check]
// Runs the recorded scenario of delivery chain-upgrades (upgrade-scenario.js, a chain of version 2 with $FABER
// and a day of two blocks) in Node and writes its head into blockchain/test/upgrade-head.json, only when the
// file is not there: a recorded head is never rewritten (a change of the chain, of the box or of the
// scenario that moves it is a new version, with a new record). --check writes nothing and fails if the head
// differs.
import fs from 'node:fs';
import { ed25519 } from '../src/crypto.js';
import { upgradeSummary } from './upgrade-scenario.js';

const file = new URL('./upgrade-head.json', import.meta.url);
const r = await upgradeSummary(ed25519);
if (r.failed.length) { console.log('the scenario fails ' + r.failed.length + ' checks: ' + r.failed.join('; ')); process.exit(1); }
const record = { height: r.height, hash: r.hash, state: r.state, heads: r.heads, note: 'the head of upgrade-scenario.js, and the hash of the heads of the blocks the three nodes ran: the same in Node, Chromium and Firefox' };
if (fs.existsSync(file)) {
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const same = ['height', 'hash', 'state', 'heads'].every((k) => old[k] === record[k]);
  console.log(same ? 'the head is the recorded one: ' + r.hash : 'DIFFERENT: recorded ' + old.hash + ' ' + old.state + ', now ' + r.hash + ' ' + r.state);
  if (!same) process.exitCode = 1;
} else if (process.argv.includes('--check')) { console.log('no record (not written: --check)'); process.exitCode = 1; }
else { fs.writeFileSync(file, JSON.stringify(record, null, 1) + '\n'); console.log('recorded ' + r.hash); }
