// node blockchain/study/scale/engine/run.mjs TASK [--engines node,chromium,firefox] [--out FILE]
//   TASK: tick | kernel | price | frame | stack | compiling | integers | doubles | vectors | policy   (REPORT.md says what each measures)
// One measurement of the study in Node and in the cached Chromium and Firefox (each in a worker), one engine at a
// time, printed as the tables of REPORT.md. Options of a task: --candidates today,js,wasm  --lands 3,10  --n 10
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TASKS } from './lib/tasks.js';
import { withBrowsers } from './lib/browsers.mjs';
import { GAME, workSetup } from './setups.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const task = process.argv[2];
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const where = arg('--engines', 'node,chromium,firefox').split(',');
const list = (n, d) => arg(n, d).split(',');
const f2 = (x) => (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.round(x).toLocaleString('en-US'));
const f0 = (x) => Math.round(x).toLocaleString('en-US');
const vec = (f) => fs.readFileSync(path.join(here, '../../../test/vectors/programs', f), 'utf8');

let args, print;
if (task === 'tick') {
  const lands = list('--lands', '3,10').map(Number), ns = list('--n', '10').map(Number), cands = list('--candidates', 'today,js,c:doubles');
  const setups = {};
  for (const l of lands) setups[l] = workSetup(l);
  const rows = [];
  for (const l of lands) for (const n of ns) for (const c of cands) { const [engine, variant] = c.split(':'); rows.push({ engine, variant, lands: l, n }); }
  args = { game: GAME, setups, rows, reps: +arg('--reps', 3) };
  print = (name, r) => {
    console.log(`\n### ${name}\n| case | engine | fuel a block (median) | ms a block (median of ${args.reps} runs) | ns a unit: median (least .. most) | first block ms | results |\n|---|---|---|---|---|---|---|`);
    const ref = {};
    for (const x of r) { const k = x.lands + '/' + x.n + '/' + x.variant; if (ref[k] === undefined) ref[k] = x.trace; console.log(`| w ${x.lands} a land, ${x.n} tick(s) a block | ${x.engine}${x.variant ? ' + ' + x.variant : ''} | ${f0(x.fuel)} | ${f2(x.ms.median)} | ${f2(x.ns.median)} (${f2(x.ns.least)} .. ${f2(x.ns.most)}) | ${f2(x.firstBlockMs)} | ${x.trace.slice(0, 12)}${x.trace === ref[k] ? '' : ' DIFFERS'}${x.ended ? '' : ' (a block did not end)'} |`); }
  };
} else if (task === 'kernel') {
  args = { game: GAME, names: list('--candidates', 'today,js,js-array,wasm'), turns: 60 };
  print = (name, r) => { console.log(`\n### ${name}\n| engine | fuel | result | ms | ns a unit | against today |\n|---|---|---|---|---|---|`); for (const x of r) console.log(`| ${x.engine} | ${f0(x.fuel)} | ${x.result} | ${f2(x.ms)} | ${f2(x.ns)} | ${(r[0].ns / x.ns).toFixed(1)} times${x.digest === r[0].digest ? '' : ' DIGEST DIFFERS'} |`); };
} else if (task === 'price') {
  const cands = list('--candidates', 'today,js,wasm');
  args = cands.map((engine) => ({ engine, game: GAME, files: { p1: vec('p1-craft.era'), p2: vec('p2-needs.era'), p3: vec('p3-path.era'), p4: vec('p4-runaway.era') } }));
  print = (name, rs) => {
    for (const r of rs) {
      console.log(`\n### ${name}, ${r.engine}: ordinary ${f2(r.ordinary)} ns a unit (the samples: ${r.ordinaryRows.map((x) => x.id + ' ' + f2(x.ns)).join(', ') || 'not covered: the kernel instead'}; the arithmetic kernel ${f2(r.kernelNs)}); ${r.cases} cases, ${r.skipped} not covered\n| the costliest work of a unit | ns a unit | times the ordinary |\n|---|---|---|`);
      for (const x of r.worst) console.log(`| ${x.of}: ${x.id} | ${f2(x.ns)} | ${x.ratio.toFixed(1)} |`);
      for (const x of r.cold) console.log(`| FIRST RUN: ${x.id} (${f0(x.fuel)} fuel) | ${f2(x.ns)} (again: ${f2(x.again)}) | ${x.ratio.toFixed(1)} |`);
    }
  };
} else if (task === 'frame') {
  args = { names: list('--candidates', 'today,js,wasm') };
  print = (name, r) => {
    console.log(`\n### ${name}\n| engine | how | 500 items | 2,000 | 10,000 | fuel an item |\n|---|---|---|---|---|---|`);
    for (const x of r) for (const [k, label] of [['one', 'a call an item'], ['all', 'one call a frame, integers'], ['records', 'one call a frame, records in and out']]) {
      if (!x[k]) { console.log(`| ${x.engine} | ${label} | not covered | | | |`); continue; }
      console.log(`| ${x.engine} | ${label} | ${[500, 2000, 10000].map((n) => f2(x[k][n].median) + ' ms').join(' | ')} | ${f2(x[k][10000].fuel / 10000)} |`);
    }
  };
} else if (task === 'stack') {
  args = { names: list('--candidates', 'js-locals,js,wasm') };
  print = (name, r) => { console.log(`\n### ${name}`); for (const x of r.rows) console.log(`- ${x.engine}, ${x.depth} calls deep, ${x.id}: ${x.got}`); console.log(`- the host's own stack (the language needs 200): a JavaScript function of 256 locals calls itself ${typeof r.probe.js === 'number' ? 'about ' + f0(r.probe.js) + ' deep, of 48 locals about ' + f0(r.probe.jsSmall) : r.probe.js}; a WebAssembly function of 256 locals ${typeof r.probe.wasm === 'number' ? 'about ' + f0(r.probe.wasm) + ' deep, of 8 locals about ' + f0(r.probe.wasmSmall) : r.probe.wasm}`); };
} else if (task === 'compiling') {
  args = { game: GAME };
  print = (name, r) => {
    console.log(`\n### ${name}\n- the game's tick (${f0(r.era.chars)} characters, ${f0(r.era.instructions)} instructions): Era's compiler ${f2(r.era.ms)} ms; the JavaScript candidate writes ${f0(r.js.chars)} characters of JavaScript in ${f2(r.js.ms)} ms (its first run, a refusal at 1,000 fuel, ${f2(r.js.firstRunMs)} ms)`);
    for (const x of r.large) console.log(`- ${x.id} (${f0(x.chars)} characters, ${f0(x.instructions)} instructions; Era's compiler ${f2(x.eraMs)} ms): JavaScript ${f0(x.js.size)} characters made in ${f2(x.js.makeMs)} ms, first run ${f2(x.js.firstRunMs)} ms, second ${f2(x.js.secondRunMs)} ms; WebAssembly ${f0(x.wasm.size)} bytes made and compiled in ${f2(x.wasm.makeMs)} ms, first run ${f2(x.wasm.firstRunMs)} ms, second ${f2(x.wasm.secondRunMs)} ms`);
  };
} else if (task === 'vectors') {
  const dir = path.join(here, '../../../test/vectors'), files = {};
  for (const f of fs.readdirSync(path.join(dir, 'programs'))) files['programs/' + f] = fs.readFileSync(path.join(dir, 'programs', f), 'utf8');
  args = { names: list('--candidates', 'js,js-array'), files, sets: ['samples.json', 'attacks.json', 'faults.json', 'language.json', 'state.json', 'paths.json'].map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]) };
  print = (name, r) => { for (const x of r) console.log(`${name}, ${x.engine}: ${x.count} runs of the conformance vectors, ${x.differ} vectors differ from the recorded ending, fuel, result and digest${x.failures.map((f) => '\n  ' + f.file + ' "' + f.id + '": ' + f.differences.join('; ')).join('')}`); };
} else if (task === 'doubles') {
  args = { game: GAME };
  print = (name, r) => { console.log(`\n### ${name}`); for (const x of r) console.log(`- ${x.engine}: ${x.id}: ${f2(x.ns)} ns a unit (${x.ending})`); };
} else if (task === 'integers') {
  args = {};
  print = (name, r) => console.log(`${name}: a turn of + * / % on integers: as doubles with the overflow faults ${f2(r.f64.ns)} ns; as i64 with the same faults ${f2(r.i64.ns)} ns; as i64 with no check ${f2(r.raw.ns)} ns (results ${r.f64.result}, ${r.i64.result}, ${r.raw.result})`);
} else if (task !== 'policy') { console.log('run.mjs: a task is tick, kernel, price, frame, stack, compiling or policy'); process.exit(1); }

const report = {};
const one = async (name, run) => { const r = Array.isArray(args) && task === 'price' ? await Promise.all([]).then(async () => { const out = []; for (const a of args) out.push(await run(task, a)); return out; }) : await run(task, args); report[name] = r; print(name, r); };
if (task !== 'policy' && where.includes('node')) await one('node ' + process.version, async (t, a) => TASKS[t](a));
await withBrowsers(where.filter((e) => e !== 'node'), async (name, run, policy) => {
  if (task === 'policy') {
    for (const csp of ['site', 'wasm']) { const r = await policy(csp); console.log(`${name}, ${csp === 'site' ? "the published site's policy (script-src 'self')" : "the same with 'wasm-unsafe-eval'"}: page: new Function ${r.page.newFunction}, WebAssembly ${r.page.wasm}; worker: ${typeof r.worker === 'string' ? r.worker : 'new Function ' + r.worker.newFunction + ', WebAssembly ' + r.worker.wasm}`); }
    return;
  }
  await one(name, run);
});
const outFile = arg('--out', null);
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
