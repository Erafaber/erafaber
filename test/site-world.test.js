// The site of the World (scripts/build-site.mjs, blockchain/tab/site.mjs): never without the World's pin, never a World for tests by accident, the same bytes each time, and nothing of the old game in it.
// It is built in a copy of the tree that holds nothing of the old game: no sim/, no server/, and none of the client's old modules.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { founding } from '../blockchain/relay/found.mjs';
import { genesisHash } from '../blockchain/src/chain.js';
import { WORK } from '../net/relay-work.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-site-world-')), tree = path.join(tmp, 'tree'), at = (...p) => path.join(tmp, ...p);
/** The old game's modules of the client: the page of the World loads none of them. */
const OLD = ['host-worker.js', 'idb-storage.js', 'old-page.css', 'old-page.js', 'old-relays.js', 'old-transport.js', 'world-host.js', 'world-panel.js', 'world-store.js'];
const build = (...args) => { const r = spawnSync(process.execPath, [path.join(tree, 'scripts/build-site.mjs'), ...args], { encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')])).sort();
const pinned = (name, kind) => { const { pin } = founding({ build: kind, founder: 'c'.repeat(64), seed: 'd'.repeat(64), now: 1798000000000 }); fs.writeFileSync(at(name), JSON.stringify(pin, null, 2) + '\n'); return pin; };

before(() => {
  for (const d of ['blockchain/game', 'blockchain/relay', 'blockchain/src', 'blockchain/tab', 'blockchain/CHARTER.md', 'client', 'net', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(tree, d), { recursive: true, filter: (s) => path.basename(s) !== 'verify' && !(path.dirname(s) === path.join(ROOT, 'client') && OLD.includes(path.basename(s))) });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tree, 'node_modules'), 'dir'); fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(tree, 'package.json'));
});
after(() => fs.rmSync(tmp, { force: true, recursive: true }));

test('without the World\'s pin no site is built, and it says so in plain words, with the command that founds one', () => {
  const r = build('--out', at('none')); assert.equal(r.code, 1); assert.match(r.text, /no World is founded yet/); assert.match(r.text, /blockchain\/relay\/found\.mjs --out cloud\/world\.json --new-key/); assert.doesNotMatch(r.text, /\n\s+at /); assert.equal(fs.existsSync(at('none')), false);
  const other = build('--world', at('nowhere.json'), '--out', at('none')); assert.equal(other.code, 1); assert.match(other.text, /there is no .*nowhere\.json/); assert.equal(fs.existsSync(at('none')), false);
});

test('the site of a World for players: from cloud/world.json, the page of that World alone, nothing of the old game, no other host, the genesis for the relay', async () => {
  const pin = pinned('tree/pin.json', 'game'); fs.mkdirSync(path.join(tree, 'cloud')); fs.renameSync(at('tree/pin.json'), path.join(tree, 'cloud/world.json'));
  const r = build('--out', at('game')); assert.equal(r.code, 0, r.text); assert.match(r.text, /founded for players/); assert.doesNotMatch(r.text, /TESTS/); const list = files(at('game')), read = (f) => fs.readFileSync(at('game', f), 'utf8');
  const { SITE } = await import(pathToFileURL(at('game/site-config.js')).href); assert.deepEqual(SITE, { mode: 'chain', relays: { own: ['/relay'], reserve: [] }, relayWork: { bits: WORK.BITS }, world: { data: './world/world.json', module: './world/tab/world.js', shared: pin } });
  assert.deepEqual(list.filter((f) => /^(sim|server)\/|\.era$|neighbours|\/test\//.test(f) || OLD.includes(f)), []); for (const f of ['index.html', 'main.js', 'tab-host.js', 'net/auth.js', 'world/tab/world.js', 'world/world.json', 'vendor/three/three.module.js', '_headers']) assert.ok(list.includes(f), f);
  for (const f of list.filter((x) => !x.startsWith('vendor/') && x.endsWith('.js'))) assert.doesNotMatch(read(f), /['"`][./]*sim\//, f);
  // no text of the old game that the new page would show, nor the elements it was in
  for (const f of ['index.html', 'style.css']) assert.doesNotMatch(read(f), /world-panel|solo-|chain-alarm|chain-discarded|ai-server|join-button|test phase|reserve relay/i, f);
  const csp = Object.fromEntries(/Content-Security-Policy: (.*)/.exec(read('_headers'))[1].split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)])); assert.deepEqual(csp['connect-src'], ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*']); assert.deepEqual(csp['worker-src'], ["'self'"]); assert.ok(csp['script-src'].every((s) => s === "'self'" || /^'sha256-/.test(s)));
  // the genesis that the Worker imports, and that it does not serve
  const { GENESIS } = await import(pathToFileURL(at('game/genesis.js')).href); assert.equal(genesisHash(GENESIS), pin.genesis); assert.equal(read('.assetsignore'), 'genesis.js\n');
  const again = build('--out', at('again')); assert.equal(again.code, 0, again.text); assert.deepEqual(files(at('again')), list); for (const f of list) assert.ok(fs.readFileSync(at('game', f)).equals(fs.readFileSync(at('again', f))), f + ' is the same to the byte');
  assert.match(build('--out', at('x'), '--test').text, /founded for players: build its site without --test/); assert.match(build('--out', at('x'), '--work-bits', '8').text, /--work-bits is for a site with --test/); assert.match(build('--out', at('x'), '--dev-founding').text, /--old/); assert.equal(fs.existsSync(at('x')), false);
});

test('what closing the page may lose is said wherever a player reads of it: the last minute, a land just given too, when others play on first', () => {
  // what one page alone saw since the relay's last copy is in no other place: others go on from the copy (blockchain/CONTRACT.md, "What it does not give")
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\s+/g, ' '), facts = /const SHARED_FACTS = \[(.*?)\];/.exec(read('client/main.js'))[1], quick = /## Quick start(.*?)## How to play/.exec(read('README.md'))[1];
  for (const [where, text] of [['the join screen', facts], ['npm start', /console\.log\(`The World .*?`\);/.exec(read('scripts/dev-host.mjs'))[0]], ['README.md', quick]]) {
    assert.match(text, /last minute[^.]*(a land just given|a new land)[^.]*may be lost if others play on before/i, where); assert.doesNotMatch(text, /loses nothing|nothing [^.]*lost|every land in it/i, where);
  }
});

test('a World for tests is refused, and with --test every word of the build says that it is never to be published', async () => {
  pinned('test.json', 'test'); const no = build('--world', at('test.json'), '--out', at('t')); assert.equal(no.code, 1); assert.match(no.text, /founded for tests \(test\): it is never published/); assert.equal(fs.existsSync(at('t')), false);
  const r = build('--world', at('test.json'), '--out', at('t'), '--test', '--work-bits', '8'); assert.equal(r.code, 0, r.text); const says = /NEVER TO BE PUBLISHED/; for (const x of [r.text, ...['site-config.js', 'genesis.js', '_headers'].map((f) => fs.readFileSync(at('t', f), 'utf8'))]) assert.match(x, says);
  assert.equal((await import(pathToFileURL(at('t/site-config.js')).href)).SITE.relayWork.bits, 8);
  // nor is it built in the folder that is published, which is where a build goes when no other is named
  for (const to of [[], ['--out', path.join(tree, 'dist')], ['--out', path.join(tree, 'dist/sub')]]) { const d = build('--world', at('test.json'), '--test', ...to); assert.equal(d.code, 1, d.text); assert.match(d.text, /not built in dist\/, the folder that is published/); assert.equal(fs.existsSync(path.join(tree, 'dist')), false); }
});

test('a World of another version of the game, a file that is no pin, a module that is missing: no site, and why', () => {
  const pin = pinned('was.json', 'game'); fs.writeFileSync(at('other.json'), JSON.stringify({ ...pin, genesis: 'ab'.repeat(32) })); fs.writeFileSync(at('no.json'), '{"build":"game"}');
  const other = build('--world', at('other.json'), '--out', at('y')); assert.equal(other.code, 1); assert.match(other.text, /another version of the game/); assert.match(build('--world', at('no.json'), '--out', at('y')).text, /is not what .*found\.mjs writes/);
  for (const [file, text, why] of [['client/util.js', "\nimport './gone.js';\n", /\/gone\.js is imported and not there/], ['client/util.js', '\nexport const z = () => ev' + 'al("1");\n', /\/util\.js makes code from text/], ['net/auth.js', `\n// ${['RTC', 'Peer', 'Connection'].join('')}\n`, /auth\.js names WebRTC/]]) {
    const f = path.join(tree, file), was = fs.readFileSync(f, 'utf8'); try { fs.writeFileSync(f, was + text); const r = build('--world', at('was.json'), '--out', at('z')); assert.equal(r.code, 1, r.text); assert.match(r.text, why); } finally { fs.writeFileSync(f, was); }
  }
});
