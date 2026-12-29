// The folder of a Node relay is one relay's (blockchain/relay/files.js lock), the copy a node's folder gives a lost shelf (fill.mjs copyIn), and the relay prints what it takes, refuses and cannot save (node-relay.mjs noted; blockchain/CONTRACT.md, "Row 12c5b").
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FileStore } from '../relay/files.js';
import { copyIn } from '../relay/fill.mjs';
import { MemoryStorage } from '../src/node.js';
import { noted, startShelfRelay } from '../relay/node-relay.mjs';
import { Lands9, T0, quickCrypto } from './keepers-bench.js';
import { founded, until } from './shelf-live.js';
import { ed25519 } from '../src/crypto.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-folder-')), RELAY = fileURLToPath(new URL('../relay/node-relay.mjs', import.meta.url)); after(() => fs.rmSync(tmp, { force: true, recursive: true }));
const W = await founded(1, { crypto: ed25519, t0: T0 }), genesis = path.join(tmp, 'genesis.json'); fs.writeFileSync(genesis, JSON.stringify(W.genesis));

test('two relays on one folder: the second says who holds it and changes nothing, in one process and in two; the folder is free when the first is closed, and when it was killed', { timeout: 60000 }, async () => {
  const dir = path.join(tmp, 'one'), a = await startShelfRelay({ genesis: W.genesis, storage: new FileStore(dir) }), names = () => fs.readdirSync(dir).sort(), was = names(); assert.ok(was.includes('lock')); assert.equal(fs.readFileSync(path.join(dir, 'lock'), 'utf8'), String(process.pid));
  await assert.rejects(startShelfRelay({ genesis: W.genesis, storage: new FileStore(dir) }), /used by another relay/); assert.deepEqual(names(), was);
  const no = spawnSync(process.execPath, [RELAY, '--genesis', genesis, '--dir', dir, '--port', '0'], { encoding: 'utf8', timeout: 20000 }); assert.equal(no.status, 1); assert.match(no.stderr, new RegExp('used by another relay \\(the process ' + process.pid + '\\)')); assert.ok(!no.stderr.includes('    at ')); assert.deepEqual(names(), was);
  await a.close(); assert.ok(!names().includes('lock'));
  const child = spawn(process.execPath, [RELAY, '--genesis', genesis, '--dir', dir, '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; child.stdout.on('data', (x) => { out += x; }); await until('it runs', () => /The World /.test(out)); await assert.rejects(startShelfRelay({ genesis: W.genesis, storage: new FileStore(dir) }), new RegExp('the process ' + child.pid));
  const gone = new Promise((done) => { child.once('exit', done); }); child.kill('SIGKILL'); await gone; assert.ok(names().includes('lock')); const many = await Promise.allSettled([1, 2, 3].map(() => startShelfRelay({ genesis: W.genesis, storage: new FileStore(dir) }))), on = many.filter((r) => r.status === 'fulfilled'); assert.equal(on.length, 1, JSON.stringify(many.map((r) => r.reason?.message))); await on[0].value.close(); assert.deepEqual(names().filter((x) => x.startsWith('lock')), []);
  // a relay that does not start gives the folder back
  const other = await founded(1, { crypto: ed25519, t0: T0 + 1000 }); await assert.rejects(startShelfRelay({ genesis: other.genesis, storage: new FileStore(dir) }), /another World/); assert.ok(!names().includes('lock'));
});

test('what it prints: a copy taken, a copy refused and why, an error of the storage once until it is another or all is well', () => {
  const out = [], say = noted((x) => out.push(x), () => new Date(0)), hash = 'ab'.repeat(32); for (const e of [{ hash, height: 60, type: 'took' }, { hash, height: 97, type: 'refused', why: 'state' }, { error: new Error('EROFS: read-only'), type: 'storage' }, { error: new Error('EROFS: read-only'), type: 'storage' }, { type: 'well' }, { type: 'well' }, { error: new Error('EROFS: read-only'), type: 'storage' }, { hash, height: 60, type: 'filled' }]) say(e);
  assert.deepEqual(out.map((x) => x.slice(22)), ['took the copy of block 60 (abababababab)', 'refused a copy at block 97 (abababababab): state', 'CANNOT SAVE OR READ what it keeps: EROFS: read-only. Without it the World stands still some two minutes after the last copy', 'saves and reads again', 'CANNOT SAVE OR READ what it keeps: EROFS: read-only. Without it the World stands still some two minutes after the last copy', 'was filled with block 60 (abababababab)']);
});

test('the folder of a node that has just gone over to another branch gives the last point it went through, and is left as it was', async () => {
  const W = await Lands9.make(5, { nodes: 0 }), storage = new MemoryStorage(); W.nodes = [await W.join(0, { storage }), await W.join(1), await W.join(2)]; const [a, b] = W.nodes;
  const write = async (n, by, to) => { for (let k = 0; k < n; k++) { const [i] = by.map((x) => [x, W.nodes[x].waitOf(W.pub(x))]).sort((x, y) => x[1] - y[1])[0]; assert.ok((await W.write(i, { to })).ok); } };
  await write(130, [0, 1, 2], W.nodes); const from = a.head.height + 1; await write(5, [0], [a]); await write(84, [1, 2], W.nodes.slice(1));
  const texts = []; for (let h = from; h <= b.head.height; h++) texts.push(await b.block(h)); const w = await a.weigh(texts); assert.ok(w.wins); const r = await a.tryBranch(w); while (!(await r.step(64)).done); assert.ok((await a.goTo(r)).ok); assert.equal(a.head.hash, b.head.hash);
  const dir = path.join(tmp, 'moved'), store = new FileStore(dir); for (const name of await storage.list('')) await store.put(name, await storage.get(name)); assert.notEqual(JSON.parse(await storage.get('chain')).tip.height % 60, 0);
  const all = () => fs.readdirSync(dir).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]), was = all(), copy = await copyIn(dir, W.genesis, quickCrypto), there = await b.copy(180); assert.deepEqual([copy?.block === there.block, copy?.state === there.state], [true, true]); assert.deepEqual(all(), was);
});
