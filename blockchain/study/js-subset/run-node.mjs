// Runs the samples in Node and prints the result as JSON.   node run-node.mjs [--no-bench]
import fs from 'node:fs';
import { digests, hostile, exactness, hostStackProbe, bench } from './samples.js';

const load = async (name) => fs.readFileSync(new URL('./programs/' + name, import.meta.url), 'utf8');
const out = { engine: 'node ' + process.version, digests: await digests(load), hostile: await hostile(), exactness: await exactness(load), hostStack: hostStackProbe() };
if (!process.argv.includes('--no-bench')) out.bench = await bench(load);
console.log(JSON.stringify(out, null, 1));
