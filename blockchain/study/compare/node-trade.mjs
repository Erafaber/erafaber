// node node-trade.mjs: the three market-trade programs in Node, each checked against plain JavaScript.
import fs from 'node:fs';
import { tradeCases } from './trade/cases.js';
import { runCase } from './lib.js';
const load = async (name) => fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8');
for (const c of tradeCases(load)) {
  const r = await runCase(c);
  console.log(`${r.candidate} | ${r.name} | ${r.outcome} | fuel ${r.fuel} | ${r.info} | ${r.detail}`);
}
