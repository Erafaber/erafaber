// node rss.mjs: peak memory of the process (resident set) for the memory attacks, one child
// process per case so that the figures do not add up. Node only.
//   node rss.mjs                      the table
//   node rss.mjs case ATTACK INDEX    (child) one case of attacks/, prints its peak
//   node rss.mjs instances N RUNS     (child) candidate B: N instances loaded, RUNS of them run once
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const peakMb = () => Math.round(process.resourceUsage().maxRSS / 1024);
const [mode, x, y] = process.argv.slice(2);
if (mode === 'case') {
  const { ATTACKS } = await import('./attacks/index.js');
  const { runCase } = await import('./lib.js');
  const c = ATTACKS.find((a) => a.id.startsWith(x)).cases[Number(y)];
  const r = await runCase(c, async (name) => (await import('node:fs')).readFileSync(new URL('./' + name, import.meta.url), 'utf8'));
  console.log(JSON.stringify({ candidate: c.candidate, name: c.name, outcome: r.outcome, fuel: r.fuel, length: r.length, ms: Math.round(r.ms), info: r.info, peakMb: peakMb() }));
} else if (mode === 'instances') {
  const { instances } = await import('./instances.js');
  const r = await instances(Number(x), Number(y));
  console.log(JSON.stringify({ candidate: 'wasm', name: `${x} instances loaded, ${y} run once`, ...r, peakMb: peakMb() }));
} else {
  const me = fileURLToPath(import.meta.url);
  const child = (...args) => {
    const r = spawnSync(process.execPath, [me, ...args], { encoding: 'utf8', timeout: 300000 });
    const line = r.stdout.trim().split('\n').pop();
    try { return JSON.parse(line); } catch { return { name: args.join(' '), outcome: `process ended with ${r.signal || 'exit ' + r.status}`, stderr: r.stderr.split('\n').find((l) => /FATAL|Error|error/.test(l)) || '' }; }
  };
  const { ATTACKS } = await import('./attacks/index.js');
  const rows = [];
  for (const id of ['04', '03']) {
    const a = ATTACKS.find((t) => t.id.startsWith(id));
    a.cases.forEach((c, i) => { if (!c.heavy || process.argv.includes('--heavy')) rows.push(child('case', id, String(i))); });
  }
  for (const [n, runs] of [[1, 1], [100, 0], [100, 100], [1000, 0]]) rows.push(child('instances', String(n), String(runs)));
  console.log('| candidate | case | outcome | fuel | text length | ms | peak memory of the process, MB |\n|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.candidate || ''} | ${r.name} | ${r.outcome || (r.failed ? 'failed at ' + r.failed.at + ': ' + r.failed.error : `loaded ${r.loaded}, ran ${r.ran}`)}${r.stderr ? ' (' + r.stderr.trim().slice(0, 90) + ')' : ''} | ${r.fuel ?? ''} | ${r.length ?? ''} | ${r.ms ?? (r.loadMsEach !== undefined ? `load ${r.loadMsEach.toFixed(2)} each, first run ${r.firstRunMsEach.toFixed(2)} each` : '')} | ${r.peakMb ?? ''} |`);
}
