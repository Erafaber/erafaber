// node blockchain/test/lands-record.mjs [--check]
// Runs the two recorded scenarios of the lands (lands-programs.js, 24 lands of 24 participants on a chain of version 8) in Node: that of row 9c, work and
// needs (landsScenario: lands-head.json), and that of row 9d, war (warScenario: lands-war-head.json). Each head is written only when its file is not there.
//
// WHEN A HEAD MAY BE RECORDED AGAIN. The lands' rule is in no World yet, so its text may change, and with it the state digest of every block: that alone is
// a reason to delete the file and record again, and only after the end of the scenario was compared with that of the text before (units, stocks, nodes, stations,
// parts, walk grids of every land) and what differs, or that nothing does, is written in NOTES.md. A head that moves while neither land.era, world.era, claims.era, wild.era, build.era, works.era, market.era, plans.era,
// lands-numbers.js, numbers.json, what lands.js declares (LAND_REACH, LAND_INBOX, WILD_REACH, WILD_INBOX) nor the version of the chain changed is a fault of the chain and is not recorded. Once the lands run in a World others hold, a change of their text is a vote
// and a new record beside the old one. --check writes nothing and fails if a head differs.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ed25519 } from '../src/crypto.js';
import { situation, setupOf, eraOrder } from '../game/situations.mjs';
import { landsScenario, landsSummary, warScenario } from './lands-programs.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
/** The programs of the lands, as their files are now. */
export const LAND_TEXTS = Object.freeze({ build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') });
/** The scenario's input: the programs, the World of `gather` as the game makes it, and its settlers' first orders. */
export function landsInput() {
  const s = situation('gather');
  return { texts: { ...LAND_TEXTS }, given: { setup: setupOf(s.world, s.owners, 1, undefined, { work: true }), orders: s.orders(s.world, 0).map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order) })) } };
}
/** The input of row 9d's scenario: the World of `busy`, and the orders the game's own situation gives, each at its tick (the game runs to the last of them). */
export function warInput() {
  const s = situation('busy'), given = { setup: setupOf(s.world, s.owners, 1, undefined, { work: true }), orders: [] };
  for (let t = 0; t <= 140; t++) {
    for (const o of s.orders(s.world, t)) { given.orders.push({ tick: t, plot: o.plot, units: o.units, order: eraOrder(o.order) }); s.world.orderUnits(s.world.plots[o.plot].ownerId, o.units, o.order); }
    s.world.tick(1);
  }
  return { texts: { ...LAND_TEXTS }, given };
}
export const HEAD = new URL('./lands-head.json', import.meta.url), WAR_HEAD = new URL('./lands-war-head.json', import.meta.url);
/** The two records: [file, scenario, input, what it is]. */
export const RECORDS = [[HEAD, landsScenario, landsInput, 'landsScenario'], [WAR_HEAD, warScenario, warInput, 'warScenario']];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 for (const [HEAD, scenario, input, name] of RECORDS) {
  const r = await landsSummary(ed25519, input(), scenario);
  if (r.failed.length) { console.log(name + ' fails ' + r.failed.length + ' checks: ' + r.failed.slice(0, 8).join('; ')); process.exit(1); }
  const record = { height: r.height, hash: r.hash, state: r.state, heads: r.heads, note: 'the head of ' + name + ' (lands-programs.js), and the hash of the heads of its blocks: the same in Node and Chromium' };
  if (fs.existsSync(HEAD)) {
    const old = JSON.parse(fs.readFileSync(HEAD, 'utf8')), same = ['height', 'hash', 'state', 'heads'].every((k) => old[k] === record[k]);
    console.log(same ? name + ': the head is the recorded one: ' + r.hash : name + ' DIFFERENT: recorded ' + old.hash + ' ' + old.state + ', now ' + r.hash + ' ' + r.state);
    if (!same) process.exitCode = 1;
  } else if (process.argv.includes('--check')) { console.log(name + ': no record (not written: --check)'); process.exitCode = 1; }
  else { fs.writeFileSync(HEAD, JSON.stringify(record, null, 1) + '\n'); console.log(name + ': recorded ' + r.hash); }
 }
}
