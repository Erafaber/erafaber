// Runs the project's Worker (cloud/worker.js: the site of the World plus its relay with the shelf) on
// this machine with `wrangler dev --local`: workerd and Miniflare simulate the Worker, its static assets
// and its Durable Objects; nothing is sent to a Cloudflare account and nothing is published.
//
//   npm run cloud:dev [-- --port 8787] [-- --state DIR]     a World for tests: founded in DIR (without it in a
//       temporary folder, gone when it stops), its site built there, its first copy brought to the relay
//   npm run cloud:dev -- --dist [--state DIR]               dist/ as `npm run build:site` left it, for the World of
//       cloud/world.json: the rehearsal before publishing (cloud/README.md). Its relay holds no copy until
//       blockchain/relay/found.mjs brings it; DIR keeps what it holds between two runs
//   npm run cloud:dev -- --old [--dist [--no-build]] [--test]     the old game's Worker (wrangler.old.jsonc):
//       a local TEST site of the old World (build-site --old --dev-founding) in a temporary folder, or with
//       --dist the old site in dist/. --test sets ERAFABER_TEST=1 (the test controls of cloud/relay.js)
// Telemetry of wrangler is switched off (WRANGLER_SEND_METRICS=false).
//
// As a module: const dev = await startCloudDev({ port, test, build, siteDir, buildArgs, old, state, worker }) → {url, port, close(), log()}
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
/** The configurations: what is published, and the old game's. */
const CONFIG = path.join(ROOT, 'cloud', 'wrangler.jsonc');
export const OLD_CONFIG = path.join(ROOT, 'cloud', 'wrangler.old.jsonc');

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
export function devArgs({ port, test = false, persistTo, config = CONFIG, inspector = 0 }) {
  return [WRANGLER, 'dev', '--local', '--config', config, '--ip', '127.0.0.1', '--port', String(port),
    '--inspector-port', String(inspector), '--show-interactive-dev-session=false', '--persist-to', persistTo, '--log-level', 'warn',
    ...(test ? ['--var', 'ERAFABER_TEST:1'] : [])];
}

/** cloud/wrangler.jsonc, or another configuration, as an object (its // comments removed). */
export function readConfig(file = CONFIG) {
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
 * a copy of its configuration that differs only in the paths (the tests: their own build, never the
 * dist/ a developer may be rebuilding). old: the old game's site and Worker.
 * worker: the World's relay alone, with no site: {genesis: a module that exports GENESIS, state: a folder
 * that is kept when it stops (default: a temporary one), inspector: a port for its inspector}. Nothing
 * is built then, and it is ready when it answers at all. state: the same folder for a Worker with a site.
 * With no port given, one that another program took first is not the end: another is tried.
 */
export async function startCloudDev(options = {}) {
  for (let tries = 0; ; tries++) {
    try { return await startOnce(options); } catch (e) { if (options.port || !e.taken || tries >= 3) throw e; }
  }
}

const TAKEN = /Address already in use/i;

async function startOnce({ port = 0, test = false, build = true, siteDir = null, buildArgs = [], old = false, readyMs = 60000, quiet = true, state = null, worker = null } = {}) {
  if (!fs.existsSync(WRANGLER)) throw new Error('wrangler is not installed (npm install)');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-dev-'));
  const persistTo = worker?.state ?? state ?? path.join(tmp, 'state');
  let config = old ? OLD_CONFIG : CONFIG;
  if (worker) {
    const cfg = readConfig();
    cfg.main = path.join(ROOT, 'cloud', cfg.main);
    cfg.alias = { 'erafaber-chain-genesis': path.resolve(worker.genesis) };
    delete cfg.assets; delete cfg.$schema;
    config = path.join(tmp, 'wrangler.json');
    fs.writeFileSync(config, JSON.stringify(cfg, null, 2));
  } else if (build) {
    const b = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-site.mjs'), ...(old ? ['--old'] : []), ...(siteDir ? ['--out', siteDir] : []), ...buildArgs], { encoding: 'utf8' });
    if (b.status !== 0) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`build-site failed: ${b.stderr || b.stdout}`); }
  }
  if (siteDir && !worker) {
    const cfg = readConfig(config);
    cfg.main = path.join(ROOT, 'cloud', cfg.main);
    cfg.assets.directory = path.resolve(siteDir);
    cfg.alias = Object.fromEntries(Object.entries(cfg.alias).map(([name, file]) => [name, path.join(path.resolve(siteDir), path.basename(file))]));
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

/** A World for tests in `dir`, founded there once: its site built, its Worker started, its first copy brought. */
export async function startTestWorld({ dir, port = 0, quiet = true }) {
  const [{ worldIn }, { bring }] = await Promise.all([import('../scripts/dev-host.mjs'), import('../blockchain/relay/found.mjs')]);
  const { genesis, pin, signer } = await worldIn(dir, 'test');
  const dev = await startCloudDev({ port, quiet, siteDir: path.join(dir, 'site'), state: path.join(dir, 'state'), buildArgs: ['--world', path.join(dir, 'world.json'), '--test'] });
  try { return { ...dev, genesis, pin, brought: signer === null ? null : await bring({ genesis, signer, url: `${dev.url.replace('http:', 'ws:')}/relay` }) }; } catch (e) { await dev.close(); throw e; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const has = (n) => process.argv.includes(n), arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const old = has('--old'), dist = has('--dist'), port = Number(arg('--port', 8787)), kept = arg('--state', null);
  const tmp = dist || (kept && !old) ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-dev-site-'));
  if (tmp) process.once('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  // stopped before it is up: ended by exit(), at which startCloudDev ends wrangler (a signal alone would leave it running)
  let stop = () => process.exit(130);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => stop());
  try {
    const dev = old ? await startCloudDev({ old, port, test: has('--test'), build: !has('--no-build'), siteDir: dist ? null : tmp, buildArgs: dist ? [] : ['--dev-founding'], quiet: false })
      : dist ? await startCloudDev({ port, build: false, state: kept && path.resolve(kept), quiet: false })
        : await startTestWorld({ dir: kept ? path.resolve(kept) : tmp, port, quiet: false });
    console.log(`cloud:dev: the ${old ? 'old game\'s ' : ''}site and its relay at ${dev.url}/ (relay: ${dev.url.replace('http:', 'ws:')}/relay), local mode; Ctrl-C stops it`);
    if (!old) console.log(dist ? 'cloud:dev: dist/ as it was built. If its relay holds no copy yet: node blockchain/relay/found.mjs --world cloud/world.json --key FILE --relay ' + dev.url.replace('http:', 'ws:') + '/relay' : `cloud:dev: the World ${dev.pin.genesis.slice(0, 12)}, for tests${kept ? `, kept in ${kept}` : '; it is gone when this stops (--state DIR keeps it)'}`);
    stop = () => dev.close().then(() => process.exit(0));
  } catch (e) { console.error(`cloud:dev: ${e.message}`); process.exit(1); }
}
