// node blockchain/test/lands-record.mjs [--check]
// Runs the recorded scenario of row 9c (lands-programs.js landsScenario: 24 lands of 24 participants on a chain of version 7) in Node and
// writes its head into blockchain/test/lands-head.json, only when the file is not there: a recorded head is never rewritten (a change that
// moves it, of a program or of the chain, is a new version with a new record). --check writes nothing and fails if the head differs.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ed25519 } from '../src/crypto.js';
import { situation, setupOf, eraOrder } from '../game/situations.mjs';
import { landsSummary } from './lands-programs.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
/** The scenario's input: the programs, the World of `gather` as the game makes it, and its settlers' first orders. */
export function landsInput() {
  const s = situation('gather');
  return { texts: { land: text('land'), world: text('world') }, given: { setup: setupOf(s.world, s.owners, 1, undefined, { work: true }), orders: s.orders(s.world, 0).map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order) })) } };
}
export const HEAD = new URL('./lands-head.json', import.meta.url);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await landsSummary(ed25519, landsInput());
  if (r.failed.length) { console.log('the scenario fails ' + r.failed.length + ' checks: ' + r.failed.slice(0, 8).join('; ')); process.exit(1); }
  const record = { height: r.height, hash: r.hash, state: r.state, heads: r.heads, note: 'the head of landsScenario (lands-programs.js), and the hash of the heads of its blocks: the same in Node and Chromium' };
  if (fs.existsSync(HEAD)) {
    const old = JSON.parse(fs.readFileSync(HEAD, 'utf8')), same = ['height', 'hash', 'state', 'heads'].every((k) => old[k] === record[k]);
    console.log(same ? 'the head is the recorded one: ' + r.hash : 'DIFFERENT: recorded ' + old.hash + ' ' + old.state + ', now ' + r.hash + ' ' + r.state);
    if (!same) process.exitCode = 1;
  } else if (process.argv.includes('--check')) { console.log('no record (not written: --check)'); process.exitCode = 1; }
  else { fs.writeFileSync(HEAD, JSON.stringify(record, null, 1) + '\n'); console.log('recorded ' + r.hash); }
}
