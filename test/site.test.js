// The old game's static site build (scripts/build-site.mjs --old) and its local server (scripts/serve-site.mjs):
// what dist/ holds, the Content-Security-Policy of _headers, and that the server applies those
// headers, refuses what it must and survives malformed requests.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-site-'));
const out = path.join(tmp, 'dist');
const build = (dir) => execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--old', '--out', dir], { encoding: 'utf8' });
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

test('build-site: client at the root, sim/, vendor files, a strict CSP; same input, same bytes', () => {
  build(out);
  for (const f of ['index.html', 'main.js', 'net.js', 'identity.js', 'sim/auth.js', 'sim/world.js', 'vendor/three/three.module.js', '_headers']) {
    assert.ok(fs.existsSync(path.join(out, f)), `${f} is in dist/`);
  }
  const headers = fs.readFileSync(path.join(out, '_headers'), 'utf8');
  const csp = /Content-Security-Policy: (.*)/.exec(headers)[1].split('; ');
  const dir = (name) => csp.find((d) => d.startsWith(name + ' '));
  assert.match(dir('script-src'), /^script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')*$/);
  assert.equal(dir('object-src'), "object-src 'none'");
  assert.equal(dir('base-uri'), "base-uri 'none'");
  assert.equal(dir('frame-ancestors'), "frame-ancestors 'none'");
  // relays are listed host by host (test/relay.test.js checks the exact list): no blanket wss:
  const connect = dir('connect-src').split(' ').slice(1);
  assert.ok(!connect.includes('wss:') && !connect.includes('ws:'), 'no blanket wss: or ws:');
  for (const src of ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*']) assert.ok(connect.includes(src), src);
  for (const src of connect.slice(1)) assert.match(src, /^(wss:\/\/[^*\s]+|ws:\/\/(127\.0\.0\.1|localhost)(:\d+|:\*)?)$/, `${src}: one relay host or the loopback`);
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

test('the published site holds nothing of the World that one tab keeps alone, and its mode is static', async () => {
  if (!fs.existsSync(path.join(out, 'index.html'))) build(out);
  const { SITE } = await import(pathToFileURL(path.join(out, 'site-config.js')).href);
  assert.equal(SITE.mode, 'static');
  assert.equal(SITE.world, undefined, 'no module to load a World from');
  const all = files(out);
  assert.deepEqual(all.filter((f) => /^world\/|\.era$|world\.json$|neighbours/.test(f)), []);
  for (const f of all.filter((name) => /\.(js|json|html)$/.test(name) && !name.startsWith('vendor/'))) {
    assert.ok(!/blockchain|\/world\/tab\//i.test(fs.readFileSync(path.join(out, f), 'utf8')), `${f} speaks of the chain`);
  }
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
