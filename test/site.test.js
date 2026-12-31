// The site's build (scripts/build-site.mjs) and its local server (scripts/serve-site.mjs): what dist/ holds, the Content-Security-Policy of _headers, and that the server applies those
// headers, refuses what it must and survives malformed requests.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { founding } from '../blockchain/relay/found.mjs';
import { notAsItLies, siteHolds } from '../scripts/verify/lib/site-holds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-site-'));
const out = path.join(tmp, 'dist');
const pin = founding({ founder: 'c'.repeat(64), seed: 'd'.repeat(64), now: 1798000000000 }).pin;   // a World for players, with a founder nobody is
fs.writeFileSync(path.join(tmp, 'world.json'), JSON.stringify(pin));
const build = (dir) => execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--world', path.join(tmp, 'world.json'), '--out', dir], { encoding: 'utf8' });
let child = null;

after(() => {
  if (child) child.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function files(dir, base = dir) {
  const list = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) list.push(...files(p, base)); else list.push(path.relative(base, p));
  }
  return list.sort();
}

test('build-site: client at the root, net/, vendor files, a strict CSP; same input, same bytes', () => {
  build(out);
  for (const f of ['index.html', 'main.js', 'net.js', 'identity.js', 'net/auth.js', 'world/tab/world.js', 'vendor/three/three.module.js', '_headers']) {
    assert.ok(fs.existsSync(path.join(out, f)), `${f} is in dist/`);
  }
  const headers = fs.readFileSync(path.join(out, '_headers'), 'utf8');
  const csp = /Content-Security-Policy: (.*)/.exec(headers)[1].split('; ');
  const dir = (name) => csp.find((d) => d.startsWith(name + ' '));
  assert.match(dir('script-src'), /^script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')*$/);
  assert.equal(dir('object-src'), "object-src 'none'");
  assert.equal(dir('base-uri'), "base-uri 'none'");
  assert.equal(dir('frame-ancestors'), "frame-ancestors 'none'");
  // the site's own origin and the helper on this computer: no blanket wss:, and no other host
  const connect = dir('connect-src').split(' ').slice(1);
  assert.ok(!connect.includes('wss:') && !connect.includes('ws:'), 'no blanket wss: or ws:');
  for (const src of ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*']) assert.ok(connect.includes(src), src);
  assert.equal(connect.length, 3, connect.join(' '));
  assert.equal(dir('worker-src'), "worker-src 'self'", 'no blob: workers');
  // vendor file names carry no version: they must be revalidated, never cached for a day
  assert.match(headers, /\/vendor\/\*\n {2}Cache-Control: no-cache/);
  // deterministic
  const again = path.join(tmp, 'dist2');
  build(again);
  const a = files(out), b = files(again);
  assert.deepEqual(a, b);
  for (const f of a) assert.ok(fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(again, f))), `${f} is byte-identical`);
});

test('the published site holds the files written down and no other, nothing of a World that one tab keeps alone, and names its own', async () => {
  if (!fs.existsSync(path.join(out, 'index.html'))) build(out);
  const { SITE } = await import(pathToFileURL(path.join(out, 'site-config.js')).href);
  assert.deepEqual(SITE.world.shared, pin);
  assert.equal(SITE.world.module, './world/tab/world.js', 'not the module with the neighbours of a World for tests');
  const all = files(out);
  assert.deepEqual(all, siteHolds({ pin: true }));
  assert.deepEqual(notAsItLies(out), []);
  for (const f of all.filter((name) => /\.(js|json|html)$/.test(name) && !name.startsWith('vendor/'))) {
    assert.ok(!/class Beside|=== 'beside'/.test(fs.readFileSync(path.join(out, f), 'utf8')), `${f} holds a test's part`);
  }
});

test('a site whose configuration names no World is known as such, and the source is one; a built site is not', async () => {
  if (!fs.existsSync(path.join(out, 'index.html'))) build(out);
  const [source, built] = await Promise.all([import('../client/site.js'), import(pathToFileURL(path.join(out, 'site.js')).href)]);
  assert.deepEqual([source.NAMES_WORLD, source.SHARED], [false, null]);
  assert.deepEqual([built.NAMES_WORLD, built.SHARED], [true, pin]);
});

test('serve-site: loopback only by default, _headers applied, bad requests do not crash it', async () => {
  if (!fs.existsSync(path.join(out, 'index.html'))) build(out);
  child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--port', '0', '--dir', out], { stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    let text = '';
    child.stdout.on('data', (d) => { text += d; const m = /(http:\/\/\S+?)\//.exec(text); if (m) resolve(m[1]); });
    child.once('exit', (code) => reject(new Error(`serve-site exited (${code})`)));
    setTimeout(() => reject(new Error('serve-site did not start')), 5000);
  });
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/, 'listens on 127.0.0.1');
  const index = await fetch(base + '/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(index.headers.get('cache-control'), 'no-cache');
  const vendor = await fetch(base + '/vendor/three/three.module.js');
  assert.equal(vendor.status, 200);
  assert.match(vendor.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(base + '/_headers')).status, 404);
  assert.equal((await fetch(base + '/%2e%2e/package.json')).status, 404);
  // a malformed escape: 400, and the server is still up
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
  assert.equal((await fetch(base + '/index.html')).status, 200);
  assert.equal(child.exitCode, null);
});

test('serve-site: an option that it does not know, one without its value, a port that is none and a folder without a site are refused in words', () => {
  const ask = (...args) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), ...args], { encoding: 'utf8', timeout: 10000 }); return [r.status, r.stderr.trim()]; };
  for (const [args, why] of [[['--relay'], /^serve-site: --relay is not known here/], [['--dev-founding', '--dir', out], /^serve-site: --dev-founding is not known here/], [['4173'], /^serve-site: 4173 is not known here/],
    [['--port'], /^serve-site: --port needs a value$/], [['--dir', '--port'], /^serve-site: --dir needs a value$/], [['--port', 'x', '--dir', out], /^serve-site: --port: a port from 0 to 65535, not x$/], [['--dir', path.join(tmp, 'none')], /^serve-site: there is no site in .*none \(npm run build:site\)$/]]) {
    const [status, text] = ask(...args); assert.equal(status, 1, args.join(' ')); assert.match(text, why); assert.equal(text.split('\n').length, 1, text);
  }
});
