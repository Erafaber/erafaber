// node node-attacks.mjs [--only 03,05] [--heavy] [--candidate wasm]: the attacks in Node only.
import { ATTACKS } from './attacks/index.js';
import fs from 'node:fs';
import { runCase } from './lib.js';
const load = async (name) => fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--only'), cand = arg('--candidate'), heavy = process.argv.includes('--heavy');
for (const a of ATTACKS) {
  if (only && !only.split(',').some((o) => a.id.startsWith(o))) continue;
  console.log(`\n== ${a.id} [${a.kind}]`);
  for (const c of a.cases) {
    if (cand && c.candidate !== cand) continue;
    if (c.heavy && !heavy) { console.log(`${c.candidate} | ${c.name} | skipped (heavy)`); continue; }
    const r = await runCase(c, load);
    console.log(`${r.candidate} | ${r.name} | ${r.outcome} | fuel ${r.fuel} | ${r.ms.toFixed(1)} ms${r.runMs !== undefined ? ' (run ' + r.runMs.toFixed(1) + ')' : ''} | ${r.digest.slice(0, 12)} | ${r.detail}${r.info ? ' | ' + r.info : ''}`);
  }
}
