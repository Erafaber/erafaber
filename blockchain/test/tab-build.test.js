// The build of the page on a World of one tab (blockchain/tab/build.mjs; blockchain/CONTRACT.md, "Row 12c4" and "Row 12c6b"): what it holds, what it may not hold, and that the World opens from the files it wrote.
// Every build here goes to a new folder of the system's temporary one.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Browser } from './tab-lib.js';
import { ALL_TEXTS, NUM } from './lands-terrain.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-tab-')), run = (script, ...args) => spawnSync(process.execPath, [path.join(ROOT, script), ...args], { encoding: 'utf8' });
after(() => fs.rmSync(tmp, { force: true, recursive: true }));
const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name))])).sort();
const read = (dir, name) => fs.readFileSync(path.join(tmp, dir, name), 'utf8'), config = async (dir) => (await import(pathToFileURL(path.join(tmp, dir, 'site-config.js')).href)).SITE;

test('the build is what the page of the World reaches: files of client/ and net/ as they are, and the World\'s modules, texts and numbers; nothing of the old game', async () => {
  assert.equal(run('scripts/build-site.mjs', '--old', '--out', path.join(tmp, 'site')).status, 0); const made = run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'tab')); assert.equal(made.status, 0, made.stderr);
  const site = files(path.join(tmp, 'site')), tab = files(path.join(tmp, 'tab')), own = tab.filter((f) => !f.startsWith('world/')); assert.deepEqual(own.filter((f) => !site.includes(f)), []);
  for (const f of own) if (f !== 'site-config.js' && f !== '_headers') assert.equal(read('tab', f), read('site', f), f);
  // the old game's own files, which its site has and this one has not
  assert.deepEqual(site.filter((f) => !own.includes(f) && !f.startsWith('sim/')), ['host-worker.js', 'idb-storage.js', 'old-page.css', 'old-page.js', 'old-relays.js', 'old-transport.js', 'world-host.js', 'world-panel.js', 'world-store.js']);
  for (const f of tab) assert.ok(!f.startsWith('vendor/') && f.endsWith('.js') ? !/['"`][./]*sim\//.test(read('tab', f)) : true, f);
  const was = await config('site'), is = await config('tab'); assert.equal(was.mode, 'static'); assert.deepEqual(is, { mode: 'chain', relays: { own: [], reserve: [] }, relayWork: was.relayWork, world: { data: './world/world.json', module: './world/tab/world.js' } });
  const data = JSON.parse(read('tab', 'world/world.json')); assert.deepEqual(data.texts, { ...ALL_TEXTS }); assert.deepEqual(data.num, NUM); assert.deepEqual(data.lands, {}); assert.equal(data.charter, fs.readFileSync(path.join(ROOT, 'blockchain/CHARTER.md'), 'utf8'));
  // nothing of the tests: no neighbours, no question they answer
  for (const f of tab) assert.ok(!/neighbours/.test(f) && (!f.endsWith('.js') || f.startsWith('vendor/') || !/class Beside|k: 'beside'/.test(read('tab', f))), f);
});

test('a build for tests says so, holds the neighbours and gives lands soon; one with goods gives goods', async () => {
  const made = run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'rich'), '--test', '--rich'); assert.equal(made.status, 0, made.stderr); assert.match(read('rich', 'site-config.js'), /A SITE FOR TESTS: NEVER TO BE PUBLISHED/);
  assert.equal((await config('rich')).world.module, './world/tab/neighbours.js'); assert.ok(files(path.join(tmp, 'rich')).includes('world/tab/neighbours.js')); const { lands, num } = JSON.parse(read('rich', 'world/world.json')); assert.equal(lands.claim.every, 1); assert.equal(lands.claim.stock.wood, 900); assert.equal(num.store.base, 3000);
  const inside = run('blockchain/tab/build.mjs', '--out', 'blockchain/no-such-folder'); assert.notEqual(inside.status, 0); assert.match(inside.stderr, /emptied first/, 'a folder of the repository is never emptied');
  assert.notEqual(run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'x'), '--rich').status, 0, 'goods for the players of a real World'); assert.equal(fs.existsSync(path.join(tmp, 'x')), false); assert.notEqual(run('blockchain/tab/build.mjs').status, 0);
});

test('the page of the World that several people share: the same site with that World pinned, one relay on its own origin, nothing of the tests; and served beside its relay, with the site\'s headers', async () => {
  const { founding } = await import('../relay/found.mjs'), { serveShared } = await import('../tab/serve.mjs'), { MemoryStorage } = await import('../src/node.js'), { pin, genesis } = founding({ founder: 'c'.repeat(64) }); fs.writeFileSync(path.join(tmp, 'pin.json'), JSON.stringify(pin));
  const made = run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'shared'), '--shared', path.join(tmp, 'pin.json')); assert.equal(made.status, 0, made.stderr); assert.deepEqual(files(path.join(tmp, 'shared')).filter((f) => !['.assetsignore', 'genesis.js'].includes(f)), files(path.join(tmp, 'tab')));
  for (const f of files(path.join(tmp, 'tab'))) if (f !== 'site-config.js') assert.equal(read('shared', f), read('tab', f), f);
  const was = await config('tab'); assert.deepEqual(await config('shared'), { ...was, relays: { own: ['/relay'], reserve: [] }, world: { ...was.world, shared: pin } }); assert.equal(read('tab', 'site-config.js').includes('shared'), false);
  const tests = run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'z'), '--shared', path.join(tmp, 'pin.json'), '--test'); assert.notEqual(tests.status, 0); assert.match(tests.stderr, /founded for players/); assert.equal(fs.existsSync(path.join(tmp, 'z')), false); assert.notEqual(run('blockchain/tab/build.mjs', '--out', path.join(tmp, 'z'), '--shared').status, 0);
  const s = await serveShared({ bits: 8, dir: path.join(tmp, 'shared'), genesis, storage: new MemoryStorage() }); try {
    const page = await fetch(s.url); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src|script-src/); assert.match(page.headers.get('content-type'), /text\/html/); assert.equal((await fetch(s.url + 'world/world.json')).status, 200);
    for (const no of ['_headers', '.assetsignore', 'genesis.js', '..%2fpin.json', 'world', '%', 'nothing.js']) assert.ok([400, 404].includes((await fetch(s.url + no)).status), no);
  } finally { await s.close(); }
});

test('the World opens and gives a land from the files of the build alone', async () => {
  const { openWorld } = await import(pathToFileURL(path.join(tmp, 'tab/world/tab/world.js')).href), B = new Browser({ data: JSON.parse(read('tab', 'world/world.json')) }); B.opener = openWorld; await B.open(); await B.settle('Ada');
  assert.equal(B.world.stats().wrong, null); assert.ok((await B.tool('get_land')).ok); B.close();
});
