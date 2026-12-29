// Runs the project's Worker (cloud/worker.js: the static site plus the relay function) on this
// machine with `wrangler dev --local`: workerd and Miniflare simulate the Worker, its static assets
// and its Durable Object; nothing is sent to a Cloudflare account and nothing is published. Builds
// dist/ first (the Worker serves it and reads dist/site-config.js).
//
//   npm run cloud:dev [-- --port 8787] [-- --no-build] [-- --test] [-- --dist]
//
// --test sets the variable ERAFABER_TEST=1 (the test controls of cloud/worker.js; test/cloud.test.js).
// The World (delivery one-world): `npm run cloud:dev` builds a local TEST site of the World
// (build-site --dev-founding: with no pin a tab may found the World, no public reserve relays) into a
// temporary folder, so dist/ is never left holding a site that must not be published; two tabs (two
// browser profiles) on it join one local World. --dist builds and serves dist/ as `npm run build:site`
// makes it (a production build: nobody founds; --no-build serves dist/ as it is).
// Telemetry of wrangler is switched off (WRANGLER_SEND_METRICS=false); local state goes to a
// temporary folder (the relay stores nothing, but Miniflare keeps its Durable Object files there).
//
// As a module: const dev = await startCloudDev({ port, test, build, siteDir, buildArgs, worker }) → {url, port, close(), log()}
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

/**
 * A free TCP port on 127.0.0.1, below those the system gives out by itself (from 32768 or 49152 on):
 * one of those can be given to another program in the seconds until wrangler listens on it, and
 * while a Worker is stopped and started again on its port.
 */
export async function freePort() {
  for (let tries = 0; tries < 50; tries++) {
    const port = 20000 + crypto.randomInt(12000);
    if (await isFree(port)) return port;
  }
  throw new Error('no free port');
}

const isFree = (port) => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
});

/** The command line of wrangler in local mode (never a command that talks to the account). */
export function devArgs({ port, test = false, persistTo, config = path.join(ROOT, 'cloud', 'wrangler.jsonc'), inspector = 0 }) {
  return [WRANGLER, 'dev', '--local', '--config', config, '--ip', '127.0.0.1', '--port', String(port),
    '--inspector-port', String(inspector), '--show-interactive-dev-session=false', '--persist-to', persistTo, '--log-level', 'warn',
    ...(test ? ['--var', 'ERAFABER_TEST:1'] : [])];
}

/** cloud/wrangler.jsonc as an object (its // comments removed). */
export function readConfig(file = path.join(ROOT, 'cloud', 'wrangler.jsonc')) {
  const src = fs.readFileSync(file, 'utf8');
  let out = '', inStr = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) { out += ch; if (ch === '\\') out += src[++i]; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; out += '\n'; continue; }
    out += ch;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

/**
 * siteDir: build the site there (with buildArgs) instead of dist/, and run the Worker on it through
 * a copy of cloud/wrangler.jsonc that differs only in the paths (the tests: their own build, with
 * their own proof-of-work difficulty, never the dist/ a developer may be rebuilding).
 * worker: another entry than cloud/worker.js, with no site: {config: its wrangler.jsonc, alias: {name: file} in
 * place of the config's own, state: a folder that is kept when it stops (default: a temporary one), inspector:
 * a port for its inspector}. Nothing is built then, and it is ready when it answers at all.
 * With no port given, one that another program took first is not the end: another is tried.
 */
export async function startCloudDev(options = {}) {
  for (let tries = 0; ; tries++) {
    try { return await startOnce(options); } catch (e) { if (options.port || !e.taken || tries >= 3) throw e; }
  }
}

const TAKEN = /Address already in use/i;

async function startOnce({ port = 0, test = false, build = true, siteDir = null, buildArgs = [], readyMs = 60000, quiet = true, worker = null } = {}) {
  if (!fs.existsSync(WRANGLER)) throw new Error('wrangler is not installed (npm install)');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-dev-'));
  const persistTo = worker?.state ?? path.join(tmp, 'state');
  let config = path.join(ROOT, 'cloud', 'wrangler.jsonc');
  if (worker) {
    const cfg = readConfig(worker.config), at = path.dirname(path.resolve(worker.config));
    cfg.main = path.resolve(at, cfg.main);
    cfg.alias = Object.fromEntries(Object.entries({ ...cfg.alias, ...worker.alias }).map(([name, file]) => [name, path.resolve(at, file)]));
    delete cfg.$schema;
    config = path.join(tmp, 'wrangler.json');
    fs.writeFileSync(config, JSON.stringify(cfg, null, 2));
  } else if (build) {
    const b = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-site.mjs'), ...(siteDir ? ['--out', siteDir] : []), ...buildArgs], { encoding: 'utf8' });
    if (b.status !== 0) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`build-site failed: ${b.stderr || b.stdout}`); }
  }
  if (siteDir && !worker) {
    const cfg = readConfig();
    cfg.main = path.join(ROOT, 'cloud', cfg.main);
    cfg.assets.directory = path.resolve(siteDir);
    cfg.alias = { 'erafaber-site-config': path.join(path.resolve(siteDir), 'site-config.js') };
    delete cfg.$schema;
    config = path.join(tmp, 'wrangler.json');
    fs.writeFileSync(config, JSON.stringify(cfg, null, 2));
  }
  const p = port || await freePort();
  // whoever holds the port would answer in place of this Worker (the one stopped just now lets go of it soon)
  for (let tries = 0; !await isFree(p); tries++) {
    if (tries >= 25) { fs.rmSync(tmp, { recursive: true, force: true }); throw Object.assign(new Error(`port ${p} is taken by another program`), { taken: true }); }
    await new Promise((r) => setTimeout(r, 200));
  }
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1', FORCE_COLOR: '0' };
  const child = spawn(process.execPath, devArgs({ port: p, test, persistTo, config, inspector: worker?.inspector ?? 0 }), { cwd: path.dirname(config), env, stdio: ['ignore', 'pipe', 'pipe'] });
  // never leave a local Worker behind when this process ends without close()
  const reap = () => { if (child.exitCode === null) child.kill('SIGTERM'); fs.rmSync(tmp, { recursive: true, force: true }); };
  process.once('exit', reap);
  let out = '';
  child.stdout.on('data', (d) => { out += d; if (!quiet) process.stdout.write(d); });
  child.stderr.on('data', (d) => { out += d; if (!quiet) process.stderr.write(d); });
  const url = `http://127.0.0.1:${p}`;
  const end = Date.now() + readyMs;
  let ready = false;
  while (Date.now() < end && child.exitCode === null && !TAKEN.test(out)) {
    try {
      const r = await fetch(`${url}/site-config.js`);
      // (an answer can be another program's, when this one found the port taken)
      if (r.ok || worker) { await new Promise((done) => setTimeout(done, 300)); ready = child.exitCode === null && !TAKEN.test(out); break; }
    } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const close = () => new Promise((resolve) => {
    if (child.exitCode !== null) { fs.rmSync(tmp, { recursive: true, force: true }); resolve(); return; }
    child.once('exit', () => { process.removeListener('exit', reap); fs.rmSync(tmp, { recursive: true, force: true }); resolve(); });
    child.kill('SIGTERM');
    setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 5000).unref();
  });
  if (!ready) {
    await close();
    throw Object.assign(new Error(`wrangler dev did not start within ${readyMs} ms (exit ${child.exitCode}):\n${out.slice(-4000)}`), { taken: TAKEN.test(out) });
  }
  return { url, port: p, pid: child.pid, close, log: () => out };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const build = !process.argv.includes('--no-build');
  const testSite = build && !process.argv.includes('--dist');
  const siteDir = testSite ? fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-dev-site-')) : null;
  if (siteDir) process.once('exit', () => fs.rmSync(siteDir, { recursive: true, force: true }));
  const dev = await startCloudDev({ port: Number(arg('--port', 8787)), test: process.argv.includes('--test'), build, siteDir, buildArgs: testSite ? ['--dev-founding'] : [], quiet: false });
  console.log(`cloud:dev: the site and its relay at ${dev.url}/ (relay: ${dev.url.replace('http:', 'ws:')}/relay), local mode; Ctrl-C stops it`);
  if (testSite) console.log('cloud:dev: a local TEST site of the World (a tab may found it while block 1 is not pinned; no public reserve relays), built in a temporary folder; --dist serves a production build of dist/ instead');
  const stop = () => dev.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
