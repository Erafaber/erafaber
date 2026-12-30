#!/usr/bin/env node
// Erafaber verification suite. Usage: see scripts/verify/README.md.
//   node scripts/verify/run.mjs [--only a,b | --changed] [--no-browser] [--engine chromium|firefox] [--jobs N] [--draw-all] [--out DIR] [--list]
// Prints a table and a JSON summary; exits 1 when any scenario fails.
//
// Each scenario runs in a process of its own (this file with --child NAME, in a process group of its
// own): a scenario's global state (the shared live server, process-wide handlers, a crash, a hang)
// never reaches another, and a timed-out scenario is stopped with everything it started. --jobs N:
// up to N heavy scenarios at a time, the light ones beside them; --jobs 1 runs everything one after
// the other. With more than one job, a scenario's output is buffered and printed when it ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENGINE_ENV } from './lib/check.mjs';
import { canOwnNet, inOwnNet } from './lib/own-net.mjs';
import { runEnd } from './lib/at-end.mjs';
import { readChainScenarios, changedPaths, scenariosFor } from './lib/changed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(HERE, '..', '..');
const ENGINES = ['chromium', 'firefox'];
// the scenarios of blockchain/ and their seconds: lib/chain-scenarios.json (why apart: lib/changed.mjs)
const CHAIN = readChainScenarios();
const chainSeconds = (k) => Object.fromEntries(Object.entries(CHAIN).filter(([, o]) => o[k]).map(([n, o]) => [n, o[k]]));
const ORDER = ['economy', 'production', 'building', 'combat', 'market', 'determinism', 'chain', ...Object.keys(CHAIN), 'live', 'browser', 'site', 'helper', 'relay', 'cloud', 'world', 'one-world', 'ai-world'];
const TIMEOUT_S = { browser: 120, live: 90, chain: 150, ...chainSeconds('timeoutS'), site: 300, helper: 180, relay: 240, cloud: 240, world: 300, 'one-world': 420, 'ai-world': 420 };   // per scenario; everything else gets 90 s
const BROWSER_ONLY = ['browser', 'site', 'helper', 'ai-world'];   // skipped by --no-browser
// What may run together, measured on the maintainer's machine (12 cores, 24 threads; NOTES.md "The
// verification suite in parallel" and "The scene drawn every 5 s"). A HEAVY scenario opens the game's pages
// (browser, site, helper, relay, cloud, one-world, ai-world): drawn without pause they kept about 11.5 of the 24
// threads busy, and three such scenarios at once failed checks; their scene is drawn every 5 s now
// (lib/calm-scene.mjs), and four run at once. `chain-tab`, `chain-world` and `chain-site` open them too, so they count as such (each calms its own browser). `world` waits most of the time (0.2 threads) but its liar check is a
// race that a loaded machine decides the other way, so it counts as heavy too.
// --jobs N: at most N heavy scenarios at a time (default 4); the light ones (under 1.5 threads, quick)
// run beside them. --draw-all: every page draws every frame, as before; the default is then 2.
const DEFAULT_JOBS = 4, DRAW_ALL_JOBS = 2;
const HEAVY = ['browser', 'site', 'helper', 'relay', 'cloud', 'world', 'one-world', 'ai-world', 'chain-tab', 'chain-world', 'chain-site'];
// The threads each keeps busy (measured alone, 2026-12-29), and how many of all together: with relay, cloud, chain-tab
// and site at once, some 45 threads' work on 24, pages were not open within 8 s. (Not with --jobs or --draw-all given.)
const THREADS = { relay: 14, cloud: 14, 'ai-world': 12, browser: 12, 'one-world': 11, helper: 9, 'chain-tab': 8, 'chain-world': 8, 'chain-site': 8, site: 7, world: 1 }, MOST_THREADS = 32;
// The heavy scenario whose page draws every frame, as a player's does: the one that looks at the scene itself.
const DRAWS_ALL = ['browser'];
// With --draw-all, heavy scenarios that run with no other heavy one: site ("second tab shows single-host" within
// 8 s failed whenever another heavy scenario ran beside it: --jobs 2, 3 and 4).
const ALONE = ['site'];
// Light scenarios that keep several threads busy for up to two minutes: two at a time, beside heavy ones (all of them
// at the start left the pages of one-world without an answer for 10 s) and without any (some of the chain ones start
// a thread for each part in Node and in the browser: five of them at once passed their own time bounds and failed).
const STEADY = ['chain', 'determinism', ...Object.keys(CHAIN)], STEADY_JOBS = 2;
// Seconds a scenario takes alone (measured): with several jobs the longest start first, so the
// suite's wall time is close to its heavy scenarios' time divided by the jobs.
const EXPECTED_S = { 'ai-world': 240, 'one-world': 215, world: 209, cloud: 172, site: 155, relay: 130, helper: 50, browser: 37, chain: 27, ...chainSeconds('expectedS'), determinism: 6 };
// Where each scenario has a network of its own (lib/own-net.mjs) no two meet on a port. Elsewhere, scenarios
// that hold the same resource never run at the same time: the AI helper's fixed ports
// (127.0.0.1:47800-47809, helper/link.js DEFAULT_PORTS) are filled by `helper` (helpers and impostors)
// and by `ai-world`, `chain-tab`, `chain-world` and `chain-site`. `site` only opens the "Connect my AI" panel: a page looks for a helper when "Link my AI" is
// clicked, and site checks that its pages open none of these ports, so it needs no lock.
// `one-world` and `ai-world` (several World tabs with software 3D each, about half the machine) run side
// by side again: one-world's "reopened holder is catching up" check, which missed a notice shown for under
// 4 s with its 150 ms poll in 2 of 2 side-by-side runs, now reads what the page drew (a MutationObserver
// records every draw of world-behind; one run saw it up for 5 ms). Two side-by-side runs in both engines
// passed at load 6 to 12; two earlier ones at load 20 to 37 (other work on the machine) failed other
// timing checks, as any heavy scenario does on a machine that loaded.
const LOCKS = { helper: ['helper-ports'], 'ai-world': ['helper-ports'], 'chain-tab': ['helper-ports'], 'chain-world': ['helper-ports'], 'chain-site': ['helper-ports'] };

function parseArgs(argv) {
  const o = { only: null, changed: false, browser: true, engine: null, out: null, list: false, jobs: null, drawAll: false, child: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = a.includes('=') ? a.split('=').slice(1).join('=') : argv[++i]; if (!v) throw new Error(`${a} needs a value`); return v; };
    if (a === '--only' || a.startsWith('--only=')) o.only = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--changed') o.changed = true;
    else if (a === '--no-browser') o.browser = false;
    else if (a === '--draw-all') o.drawAll = true;
    else if (a === '--engine' || a.startsWith('--engine=')) {
      const v = val();
      if (!ENGINES.includes(v)) throw new Error(`--engine needs one of ${ENGINES.join(', ')}, not ${v}`);
      o.engine = v;
    }
    else if (a === '--out' || a.startsWith('--out=')) o.out = val();
    else if (a === '--jobs' || a.startsWith('--jobs=') || a === '-j') {
      const v = val();
      if (!/^[1-9][0-9]*$/.test(v)) throw new Error(`--jobs needs a whole number of 1 or more, not ${v}`);
      o.jobs = Number(v);
    }
    else if (a === '--child') o.child = val();
    else if (a === '--list') o.list = true;
    else if (a === '-h' || a === '--help') { o.help = true; }
    else throw new Error(`unknown argument ${a}`);
  }
  if (o.changed && o.only) throw new Error('--changed and --only exclude each other');
  return o;
}

const pad = (s, n) => String(s).padEnd(n).slice(0, n);
const ranToEnd = (detail) => ({ metrics: {}, checks: [{ name: 'scenario ran to the end', pass: false, detail }] });

/** --child NAME: runs one scenario in this process and sends its result to the parent. */
async function child(args) {
  const n = args.child;
  const ctx = { outDir: args.out, browser: args.browser, log: (...a) => console.log('   ', ...a) };
  let res;
  try {
    if (args.browser && !args.drawAll && HEAVY.includes(n) && !DRAWS_ALL.includes(n)) (await import('./lib/calm-scene.mjs')).calmScenes();
    const mod = await import(pathToFileURL(path.join(HERE, 'scenarios', `${n}.mjs`)).href);
    res = await mod.run(ctx);
  } catch (e) {
    res = ranToEnd(e?.stack?.split('\n').slice(0, 4).join(' | ') || String(e));
  }
  await runEnd();
  let msg;
  try { msg = JSON.parse(JSON.stringify({ result: res })); } catch (e) { msg = { result: ranToEnd(`its result is not JSON: ${e.message}`) }; }
  process.send(msg, () => process.exit(0));
}

/** Kills a scenario's process group (the child and what it started that stayed in its group). */
function killGroup(pid) {
  try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ }
}

/**
 * Runs scenario `n` in a child process. onOutput(chunk): its stdout and stderr as they come.
 * → { res, seconds }
 */
function runScenario(n, args, outDir, onOutput, running, ownNet) {
  const t0 = performance.now();
  const limit = TIMEOUT_S[n] || 90;
  return new Promise((resolve) => {
    const node = [process.execPath, [SELF, '--child', n, '--out', outDir, ...(args.browser ? [] : ['--no-browser']), ...(args.drawAll ? ['--draw-all'] : [])]];
    const cp = spawn(...(ownNet ? inOwnNet(...node) : node), {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], detached: true,
    });
    running.add(cp.pid);
    let result = null, tail = '', timedOut = false;
    const keep = (d) => { tail = (tail + d).slice(-2000); onOutput(d); };
    cp.stdout.on('data', keep);
    cp.stderr.on('data', keep);
    cp.on('message', (m) => { if (m && m.result) result = m.result; });
    const timer = setTimeout(() => { timedOut = true; killGroup(cp.pid); }, limit * 1000);
    let done = false;
    const finish = (code, signal) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      killGroup(cp.pid);   // whatever it left behind in its group
      running.delete(cp.pid);
      const seconds = +((performance.now() - t0) / 1000).toFixed(1);
      let res = result;
      if (timedOut && !res) res = ranToEnd(`${n} timed out after ${limit} s`);
      if (!res) res = ranToEnd(`its process ended (code ${code}, signal ${signal}) without a result: ${tail.split('\n').slice(-6).join(' | ')}`);
      resolve({ res, seconds });
    };
    cp.on('error', (e) => { tail += `\n${e.message}`; finish(null, null); });
    // 'close': the process ended and its stdout and stderr are read to the end
    cp.on('close', finish);
  });
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (args.child) return child(args);
  if (args.help) {
    console.log(`node scripts/verify/run.mjs [--only economy,production,... | --changed] [--no-browser] [--engine chromium|firefox] [--jobs N (default ${DEFAULT_JOBS})] [--draw-all] [--out DIR] [--list]`);
    process.exit(0);
  }
  if (args.list) {
    for (const n of ORDER) {
      const mod = await import(pathToFileURL(path.join(HERE, 'scenarios', `${n}.mjs`)).href);
      console.log(`${pad(n, 11)} ${mod.description || ''}`);
    }
    process.exit(0);
  }

  let names = args.only || ORDER, chosen = null;
  if (args.changed) {
    let paths = null;
    try { paths = changedPaths(ROOT); } catch { /* not known: every scenario */ }
    chosen = scenariosFor(paths, ORDER);
    names = chosen.names;
  }
  const unknown = names.filter((n) => !ORDER.includes(n));
  if (unknown.length) { console.error(`unknown scenario(s): ${unknown.join(', ')}. Known: ${ORDER.join(', ')}`); process.exit(2); }
  if (!args.browser) names = names.filter((n) => !BROWSER_ONLY.includes(n));
  if (!names.length) { console.error('nothing to run'); process.exit(2); }

  const outDir = path.resolve(args.out || process.env.ERAFABER_VERIFY_OUT
    || path.join(os.tmpdir(), 'erafaber-verify', new Date().toISOString().replace(/[:.]/g, '-')));
  fs.mkdirSync(outDir, { recursive: true });
  const jobs = args.jobs || (args.drawAll ? DRAW_ALL_JOBS : DEFAULT_JOBS), alone = args.drawAll ? ALONE : [];
  const ownNet = canOwnNet(), locks = ownNet ? {} : LOCKS;
  // --engine NAME: the two-engine scenarios run in that engine only (for iterating on one; not a gate run)
  if (args.engine) process.env[ENGINE_ENV] = args.engine; else delete process.env[ENGINE_ENV];   // never one engine by accident
  console.log(`Erafaber verify: ${names.join(', ')}\n${chosen ? `changed: ${chosen.why}\n` : ''}output folder: ${outDir}\njobs: ${jobs}${args.engine ? `\nengine: ${args.engine} only (not a gate run)` : ''}\nnetwork: ${ownNet ? 'each scenario its own' : 'the machine\'s (a change of it can fail a page)'}\n`);

  // stop every running scenario's group when this process is interrupted
  const running = new Set();
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { for (const pid of running) killGroup(pid); process.exit(130); });

  // one job: the given order, output as it comes; several: the longest first, output when it ends
  const queue = jobs > 1 ? [...names].sort((a, b) => (EXPECTED_S[b] || 1) - (EXPECTED_S[a] || 1) || ORDER.indexOf(a) - ORDER.indexOf(b)) : [...names];
  const held = new Set();
  const heavy = new Set(), steady = new Set();   // the heavy and the steady scenarios running
  const threadsFit = (n) => args.jobs !== null || args.drawAll || heavy.size === 0 || [...heavy, n].reduce((sum, x) => sum + THREADS[x], 0) <= MOST_THREADS;
  const byName = new Map();
  const wall0 = performance.now();
  await new Promise((allDone) => {
    let active = 0;
    const startNext = () => {
      for (;;) {
        // one job: one scenario at a time. Several: a heavy one while fewer than `jobs` heavy ones run
        // (one of ALONE only when no other heavy one runs, and none beside it), a light one any time (a
        // STEADY one: two at a time)
        const steadyFits = (n) => !STEADY.includes(n) || steady.size < STEADY_JOBS;
        const fits = (n) => !(locks[n] || []).some((l) => held.has(l)) && (jobs === 1 ? active === 0
          : !HEAVY.includes(n) ? steadyFits(n) : (heavy.size < jobs && threadsFit(n) && ![...heavy].some((h) => alone.includes(h)) && (!alone.includes(n) || heavy.size === 0)));
        const i = queue.findIndex(fits);
        if (i < 0) break;
        const [n] = queue.splice(i, 1);
        active++;
        if (HEAVY.includes(n)) heavy.add(n);
        if (STEADY.includes(n)) steady.add(n);
        for (const l of locks[n] || []) held.add(l);
        const chunks = [];
        const onOutput = jobs > 1 ? (d) => chunks.push(d) : (d) => process.stdout.write(d);
        if (jobs > 1) console.log(`  started ${n}`);
        runScenario(n, args, outDir, onOutput, running, ownNet).then(({ res, seconds }) => {
          const failed = res.checks.filter((c) => !c.pass);
          const pass = res.checks.length > 0 && failed.length === 0;
          byName.set(n, { name: n, pass, seconds, checks: res.checks.length, failed, metrics: res.metrics });
          let text = '';
          if (jobs > 1) {
            const out = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
            text += out ? `\n--- ${n} ---\n${out}${out.endsWith('\n') ? '' : '\n'}` : '\n';
          }
          text += `${pad(n, 11)} ${pass ? 'PASS' : 'FAIL'} ${String(seconds).padStart(5)} s  ${res.checks.length - failed.length}/${res.checks.length} checks\n`;
          for (const f of failed) text += `      x ${f.name}${f.detail ? ` -- ${f.detail}` : ''}\n`;
          process.stdout.write(text);
          for (const l of locks[n] || []) held.delete(l);
          heavy.delete(n);
          steady.delete(n);
          active--;
          if (!queue.length && !active) allDone();
          else startNext();
        });
      }
    };
    startNext();
  });
  const wallSeconds = +((performance.now() - wall0) / 1000).toFixed(1);

  const results = names.filter((n) => byName.has(n)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((n) => byName.get(n));
  const total = results.reduce((s, r) => s + r.seconds, 0);
  console.log('\n' + ['scenario   ', 'result', 'time s', 'checks'].join(' | '));
  console.log('-'.repeat(40));
  for (const r of results) console.log([pad(r.name, 11), pad(r.pass ? 'PASS' : 'FAIL', 6), String(r.seconds).padStart(6), `${r.checks - r.failed.length}/${r.checks}`].join(' | '));
  console.log(`\nwall time ${wallSeconds} s with ${jobs} job${jobs > 1 ? 's' : ''} (the scenarios' times add up to ${total.toFixed(1)} s)`);
  const ok = results.every((r) => r.pass);
  const summary = { ok, seconds: +total.toFixed(1), wallSeconds, jobs, ...(args.engine ? { engine: args.engine } : {}), ...(chosen ? { changed: chosen.why } : {}), outDir, scenarios: results };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nJSON summary (also in ' + path.join(outDir, 'summary.json') + '):');
  console.log(JSON.stringify({ ok, seconds: summary.seconds, wallSeconds, jobs, outDir, scenarios: results.map((r) => ({ name: r.name, pass: r.pass, seconds: r.seconds, failed: r.failed.map((f) => f.name), metrics: r.metrics })) }));
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
