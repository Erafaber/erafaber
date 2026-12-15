// node run-node.mjs [--json FILE]: digests and measurements in Node.
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { all } from './bench.js';
import { SAMPLE_FILES } from './samples.js';

export function loadSources() {
  const dir = fileURLToPath(new URL('./programs/', import.meta.url));
  return Object.fromEntries(SAMPLE_FILES.map((f) => [f, fs.readFileSync(dir + f, 'utf8')]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const load = os.loadavg().map((x) => x.toFixed(2)).join(' ');
  const res = await all(loadSources());
  res.engine = 'Node ' + process.version; res.load = load;
  const i = process.argv.indexOf('--json');
  if (i > 0) fs.writeFileSync(process.argv[i + 1], JSON.stringify(res, null, 1));
  for (const d of res.digests) console.log(d.digest.slice(0, 16), String(d.fuel).padStart(8), d.outcome.padEnd(14), d.id, '|', d.detail);
  for (const [k, m] of Object.entries(res.measures)) console.log(k.padEnd(18), JSON.stringify(m, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
  console.log('load', load);
}
