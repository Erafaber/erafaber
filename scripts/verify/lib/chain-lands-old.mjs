// The lands as an earlier commit had them, played on today's blockchain/src: that commit's blockchain/game, blockchain/test and sim (its rules) in a
// temporary folder of its own, whose blockchain/src is a link to today's. For the scenarios that ask what an earlier text of the lands
// gave (chain-inbox.mjs, chain-grounds.mjs). Node only.
//
//   await recordedOf(commit, which, {on, watch, late}) -> {record: that commit's recorded head, r: what its own scenario gives today: {head, heads, checks, bench}}
//   which: 'work' (landsScenario, lands-head.json) or 'war' (warScenario, lands-war-head.json); on: landsBench's options, for commits that know them;
//   watch(LandsBench of that commit): the class of its chain; late: false, no node that comes later
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as crypto from '../../../blockchain/src/crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export async function recordedOf(commit, which, { on = undefined, watch = null, late = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-lands-'));
  try {
    const tar = execFileSync('git', ['archive', commit, 'blockchain/game', 'blockchain/test', 'sim', 'package.json'], { cwd: ROOT, maxBuffer: 1 << 28 });
    execFileSync('tar', ['-x', '-C', dir], { input: tar });
    fs.symlinkSync(path.join(ROOT, 'blockchain', 'src'), path.join(dir, 'blockchain', 'src'));
    const module = (name) => import(pathToFileURL(path.join(dir, 'blockchain', 'test', name)).href);
    const records = await module('lands-record.mjs'), programs = await module('lands-programs.js'), war = which === 'war';
    const input = { ...(war ? records.warInput() : records.landsInput()), ...(late ? {} : { late }) };
    if (watch) on = { ...on, bench: watch(programs.LandsBench) };
    const r = await (war ? programs.warScenario : programs.landsScenario)(crypto.ed25519, on ? { ...input, on } : input);
    return { record: JSON.parse(fs.readFileSync(war ? records.WAR_HEAD : records.HEAD, 'utf8')), r };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/** The head of a scenario of the lands as their records hold it: [height, hash, state digest, the hash of every block's head]. */
export const headOf = (r) => [r.head.height, r.head.hash, r.head.state, crypto.hash(r.heads.join('\n'))];
export const failedOf = (r) => r.checks.filter((c) => !c.ok).map((c) => c.what);
