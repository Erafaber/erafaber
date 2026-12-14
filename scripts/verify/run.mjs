#!/usr/bin/env node
// Erafaber verification suite. Usage: see scripts/verify/README.md.
//   node scripts/verify/run.mjs [--only a,b] [--no-browser] [--out DIR] [--list]
// Prints a table and a JSON summary; exits 1 when any scenario fails.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopLiveServer } from './lib/live.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ORDER = ['economy', 'production', 'building', 'combat', 'market', 'determinism', 'chain', 'live', 'browser', 'site', 'helper', 'relay', 'cloud', 'world'];
const TIMEOUT_S = { browser: 120, live: 90, chain: 150, site: 300, helper: 180, relay: 240, cloud: 240, world: 300 };   // per scenario; everything else gets 90 s
const BROWSER_ONLY = ['browser', 'site', 'helper'];   // skipped by --no-browser

function parseArgs(argv) {
  const o = { only: null, browser: true, out: null, list: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = a.includes('=') ? a.split('=').slice(1).join('=') : argv[++i]; if (!v) throw new Error(`${a} needs a value`); return v; };
    if (a === '--only' || a.startsWith('--only=')) o.only = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--no-browser') o.browser = false;
    else if (a === '--out' || a.startsWith('--out=')) o.out = val();
    else if (a === '--list') o.list = true;
    else if (a === '-h' || a === '--help') { o.help = true; }
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

function withTimeout(promise, s, label) {
  let t;
  return Promise.race([promise, new Promise((_, j) => { t = setTimeout(() => j(new Error(`${label} timed out after ${s} s`)), s * 1000); t.unref?.(); })])
    .finally(() => clearTimeout(t));
}

const pad = (s, n) => String(s).padEnd(n).slice(0, n);

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (args.help) {
    console.log('node scripts/verify/run.mjs [--only economy,production,...] [--no-browser] [--out DIR] [--list]');
    process.exit(0);
  }
  const mods = {};
  for (const n of ORDER) mods[n] = await import(path.join(HERE, 'scenarios', `${n}.mjs`));
  if (args.list) { for (const n of ORDER) console.log(`${pad(n, 11)} ${mods[n].description || ''}`); process.exit(0); }

  let names = args.only || ORDER;
  const unknown = names.filter((n) => !ORDER.includes(n));
  if (unknown.length) { console.error(`unknown scenario(s): ${unknown.join(', ')}. Known: ${ORDER.join(', ')}`); process.exit(2); }
  if (!args.browser) names = names.filter((n) => !BROWSER_ONLY.includes(n));
  if (!names.length) { console.error('nothing to run'); process.exit(2); }

  const outDir = path.resolve(args.out || process.env.ERAFABER_VERIFY_OUT
    || path.join(os.tmpdir(), 'erafaber-verify', new Date().toISOString().replace(/[:.]/g, '-')));
  fs.mkdirSync(outDir, { recursive: true });
  const ctx = { outDir, browser: args.browser, log: (...a) => console.log('   ', ...a) };
  console.log(`Erafaber verify: ${names.join(', ')}\noutput folder: ${outDir}\n`);

  const results = [];
  for (const n of names) {
    const t0 = performance.now();
    let res;
    try {
      res = await withTimeout(Promise.resolve(mods[n].run(ctx)), TIMEOUT_S[n] || 90, n);
    } catch (e) {
      res = { metrics: {}, checks: [{ name: 'scenario ran to the end', pass: false, detail: e?.stack?.split('\n').slice(0, 4).join(' | ') || String(e) }] };
    }
    const seconds = +((performance.now() - t0) / 1000).toFixed(1);
    const failed = res.checks.filter((c) => !c.pass);
    const pass = res.checks.length > 0 && failed.length === 0;
    results.push({ name: n, pass, seconds, checks: res.checks.length, failed, metrics: res.metrics });
    console.log(`${pad(n, 11)} ${pass ? 'PASS' : 'FAIL'} ${String(seconds).padStart(5)} s  ${res.checks.length - failed.length}/${res.checks.length} checks`);
    for (const f of failed) console.log(`      x ${f.name}${f.detail ? ` -- ${f.detail}` : ''}`);
  }
  await stopLiveServer();

  const total = results.reduce((s, r) => s + r.seconds, 0);
  console.log('\n' + ['scenario   ', 'result', 'time s', 'checks'].join(' | '));
  console.log('-'.repeat(40));
  for (const r of results) console.log([pad(r.name, 11), pad(r.pass ? 'PASS' : 'FAIL', 6), String(r.seconds).padStart(6), `${r.checks - r.failed.length}/${r.checks}`].join(' | '));
  const ok = results.every((r) => r.pass);
  const summary = { ok, seconds: +total.toFixed(1), outDir, scenarios: results };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nJSON summary (also in ' + path.join(outDir, 'summary.json') + '):');
  console.log(JSON.stringify({ ok, seconds: summary.seconds, outDir, scenarios: results.map((r) => ({ name: r.name, pass: r.pass, seconds: r.seconds, failed: r.failed.map((f) => f.name), metrics: r.metrics })) }));
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
