// The relay's shelf in Node, over real sockets (blockchain/relay/node-relay.mjs, client.js, fill.mjs; blockchain/CONTRACT.md, "Row 12c5a"): Keepers live with it, it is stopped and started on the same folder, lost, and filled again by the command.
import { canon } from '../src/canon.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from '../src/crypto.js';
import { ed25519 } from '../src/crypto.js';
import { connected } from '../relay/client.js';
import { codec } from '../relay/codec-node.js';
import { MemoryStorage } from '../src/node.js';
import { FileStore } from '../relay/files.js';
import { startShelfRelay } from '../relay/node-relay.mjs';
import { T0, person } from './keepers-bench.js';
import { Live, founded, until } from './shelf-live.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-shelf-')), PACE = 40; after(() => fs.rmSync(tmp, { force: true, recursive: true }));
const FILL = fileURLToPath(new URL('../relay/fill.mjs', import.meta.url)), fill = (...a) => new Promise((done) => { execFile(process.execPath, [FILL, ...a], { timeout: 30000 }, (e, out, err) => done({ code: e === null ? 0 : e.code, text: out + err })); });

test('three lands live on the relay\'s shelf over WebSockets: copies are taken, a newcomer opens from the last, the relay is stopped and started on its folder; then its folder is lost, they wait, and the maintainer\'s command fills it again', { timeout: 100000 }, async (t) => {
  const W = await founded(2, { crypto: ed25519, t0: T0 }), dir = path.join(tmp, 'shelf'), genesis = path.join(tmp, 'genesis.json'), key = path.join(tmp, 'key'), wrong = path.join(tmp, 'wrong'), L = new Live(W, '', { crypto: ed25519, pace: PACE });
  fs.writeFileSync(genesis, JSON.stringify(W.genesis)); const seed = hash('erafaber keeper founder'); fs.writeFileSync(key, JSON.stringify({ seed }), { mode: 0o600 }); fs.writeFileSync(wrong, hash('erafaber keeper 0') + '\n', { mode: 0o600 });
  let relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, storage: new FileStore(dir) }); const { port } = relay; L.url = relay.url; const top = () => relay.desk.info.line[0]?.height ?? 0;
  try {
    for (const i of [0, 1, 2]) await L.join(i, { storage: i === 1 ? new FileStore(path.join(tmp, 'node')) : undefined }); await until('two copies', () => top() >= 120);
    L.leave(2); const n = await L.join(2, { alone: true, fresh: true }); await until('the newcomer lives', () => n.keeper.info.phase === 'live'); assert.ok(n.node.head.height >= 120 && n.tells.some((e) => e.type === 'missed'), JSON.stringify(n.tells)); n.alone = false;
    // stopped, and started on the same folder
    const was = relay.desk.info; await relay.close(); relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, port, storage: new FileStore(dir) }); assert.ok(top() >= was.line[0].height && relay.desk.info.number >= was.number); const h = top(); await until('a copy after it', () => top() > h);
    // its folder is lost
    const lost = relay.desk.info.number; await relay.close(); const kept = path.join(tmp, 'kept'); fs.renameSync(dir, kept); relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, port, storage: new FileStore(dir) }); assert.deepEqual(relay.desk.info.line, []); assert.ok(relay.desk.info.number > lost);
    await until('they are told', () => [...L.lands.values()].some((x) => x.tells.some((e) => e.type === 'waiting')));
    const no = await fill('--relay', relay.url, '--genesis', genesis, '--key', wrong, '--storage', kept); assert.equal(no.code, 1); assert.match(no.text, /not that of the author/);
    fs.chmodSync(key, 0o644); if (process.platform !== 'win32') assert.match((await fill('--relay', relay.url, '--genesis', genesis, '--key', key, '--storage', kept)).text, /may be read by others/); fs.chmodSync(key, 0o600); assert.equal((await fill('--relay', relay.url)).code, 2);
    const yes = await fill('--relay', relay.url, '--genesis', genesis, '--key', key, '--storage', kept); assert.equal(yes.code, 0, yes.text); assert.match(yes.text, /The shelf holds block \d+/); assert.ok(!yes.text.includes(seed) && !no.text.includes(hash('erafaber keeper 0'))); const from = top(); assert.ok(from >= h);
    const again = await fill('--relay', relay.url, '--genesis', genesis, '--key', key, '--storage', kept); assert.equal(again.code, 1); assert.match(again.text, /not empty/);
    await until('they go on from it', () => top() > from, 40000); t.diagnostic(JSON.stringify({ last: top(), stats: relay.desk.stats }));
    // and from the folder of a node, once it holds that copy
    await until('the node with a folder is as far', () => L.lands.get(1).node.head.height >= from);
    L.close(); await relay.close(); fs.rmSync(dir, { recursive: true }); relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, port, storage: new FileStore(dir) }); const node = await fill('--relay', relay.url, '--genesis', genesis, '--key', key, '--storage', path.join(tmp, 'node')); assert.equal(node.code, 0, node.text); assert.ok(top() >= from);
  } finally { L.close(); await relay.close(); }
});

test('a folder is one World\'s: a relay of another World does not start on it, says so with both names and changes nothing there, also when no copy is in it yet; the relay of its own World goes on from it; and it fills no other World\'s shelf', { timeout: 60000 }, async () => {
  const A = await founded(2, { crypto: ed25519, t0: T0 }), B = await founded(2, { crypto: ed25519, t0: T0 + 1000 }), dir = path.join(tmp, 'first'), genesis = path.join(tmp, 'second.json'), key = path.join(tmp, 'second.key'), L = new Live(A, '', { crypto: ed25519, pace: PACE }), all = (d) => Object.fromEntries(fs.readdirSync(d).sort().map((f) => [f, hash(fs.readFileSync(path.join(d, f)).toString('base64'))]));
  fs.writeFileSync(genesis, JSON.stringify(B.genesis)); fs.writeFileSync(key, hash('erafaber keeper founder'), { mode: 0o600 }); assert.notEqual(A.gh, B.gh); let relay = await startShelfRelay({ clock: L.now, genesis: A.genesis, storage: new FileStore(dir) });
  try {
    L.url = relay.url; for (const i of [0, 1, 2]) await L.join(i); await until('a copy', () => relay.desk.info.line.length > 0); L.close(); await relay.close(); relay = null; const { line } = JSON.parse(fs.readFileSync(path.join(dir, 'shelf.txt'), 'utf8')), was = all(dir); assert.ok(line.length > 0 && Object.keys(was).length >= 2);
    const empty = path.join(tmp, 'third'); await (await startShelfRelay({ genesis: A.genesis, storage: new FileStore(empty) })).close();
    for (const d of [dir, empty]) { const kept = all(d); await assert.rejects(startShelfRelay({ genesis: B.genesis, storage: new FileStore(d) }).then((x) => x.close()), (e) => e.message.includes(A.gh) && e.message.includes(B.gh)); assert.deepEqual(all(d), kept); }
    const said = await new Promise((done) => { execFile(process.execPath, [fileURLToPath(new URL('../relay/node-relay.mjs', import.meta.url)), '--genesis', genesis, '--dir', dir, '--port', '0'], { timeout: 20000 }, (e, out, err) => done({ code: e === null ? 0 : e.code, err, out })); }); assert.equal(said.code, 1); assert.equal(said.out, ''); assert.ok(said.err.includes(A.gh) && said.err.includes(B.gh) && !said.err.includes('    at '), said.err); assert.deepEqual(all(dir), was);
    relay = await startShelfRelay({ genesis: B.genesis, storage: new FileStore(path.join(tmp, 'fourth')) }); const no = await fill('--relay', relay.url, '--genesis', genesis, '--key', key, '--storage', dir); assert.equal(no.code, 1); assert.match(no.text, /another World/); assert.deepEqual(relay.desk.info.line, []); await relay.close();
    relay = await startShelfRelay({ clock: L.now, genesis: A.genesis, storage: new FileStore(dir) }); assert.deepEqual(relay.desk.info.line, line);
  } finally { L.close(); await relay?.close(); }
});

test('a relay that was closed writes nothing more, also when it was still looking at marks then: the folder may be another relay\'s by now', { timeout: 60000 }, async () => {
  const W = await founded(2, { crypto: ed25519, t0: T0 }), dir = path.join(tmp, 'closed'), file = path.join(dir, 'shelf.txt'), L = new Live(W, '', { crypto: ed25519, pace: PACE }); let relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, storage: new FileStore(dir) }), open = () => {}, looks = 0;
  try {
    L.url = relay.url; for (const i of [0, 1, 2]) await L.join(i); await until('a copy with two marks', () => { const x = JSON.parse(fs.readFileSync(file, 'utf8')); return x.line.length > 0 && x.marks.length > 1; }); L.close(); await relay.close();
    // one of its marks is taken away and comes again: a relay that looks at it for as long as the test will
    const x = JSON.parse(fs.readFileSync(file, 'utf8')), [one, ...others] = x.marks, gate = new Promise((done) => { open = done; }); fs.writeFileSync(file, canon({ ...x, line: x.line.map((e, i) => (i === 0 ? { ...e, marked: e.marked.filter((l) => l !== one.land) } : e)), marks: others }));
    relay = await startShelfRelay({ clock: L.now, crypto: { ...ed25519, verify: async (...a) => { looks++; await gate; return ed25519.verify(...a); } }, genesis: W.genesis, storage: new FileStore(dir) }); const heard = relay.desk.guest(() => {}, () => {}).hear(JSON.stringify(['marks', 1, x.line[0].hash, [one]])); await until('it looks at the mark', () => looks > 0);
    await relay.close(); const was = fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name)).toString('hex')]); open(); await heard; await new Promise((done) => { setTimeout(done, 200); }); assert.deepEqual(fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name)).toString('hex')]), was);
    // the same without closing it: the mark is written
    relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, storage: new FileStore(dir) }); await relay.desk.guest(() => {}, () => {}).hear(JSON.stringify(['marks', 1, x.line[0].hash, [one]])); await until('the mark is there', () => JSON.parse(fs.readFileSync(file, 'utf8')).marks.length === x.marks.length);
  } finally { open(); L.close(); await relay.close(); }
});

test('beside a page the relay gives its card at its own path alone, and an address that cannot be read ends no relay: it goes to the page, as any other', { timeout: 20000 }, async () => {
  const W = await founded(2, { crypto: ed25519, t0: T0 }), seen = [], relay = await startShelfRelay({ genesis: W.genesis, page: (req, res) => { seen.push(req.url); res.writeHead(404); res.end('the page'); }, path: '/relay', storage: new MemoryStorage() });
  // by hand: fetch sends no such address
  const ask = (target, ...headers) => new Promise((done, fail) => { const s = net.connect(relay.port, '127.0.0.1', () => s.write(['GET ' + target + ' HTTP/1.1', 'Host: relay', ...headers, '', ''].join('\r\n'))); let text = ''; s.on('data', (d) => { text += d; }); s.on('close', () => done(text)); s.on('error', fail); s.setTimeout(3000, () => s.destroy(new Error('no answer to ' + target))); }), card = ['Accept: application/nostr+json', 'Connection: close'];
  try {
    for (const at of ['/relay', '/relay?x=1']) { const text = await ask(at, ...card); assert.match(text, /^HTTP\/1\.1 200 /); assert.match(text, /content-type: application\/nostr\+json/); assert.match(text, /supported_nips/); } assert.deepEqual(seen, []);
    const others = ['//', '//[', 'http://[', '/', '/relay/x']; for (const at of others) assert.match(await ask(at, ...card), /^HTTP\/1\.1 404 [^]*the page/, at); assert.deepEqual(seen, others);
    assert.match(await ask('//', 'Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=='), /^HTTP\/1\.1 400 /);
    assert.match(await ask('/relay', ...card), /^HTTP\/1\.1 200 /, 'the relay goes on');
  } finally { await relay.close(); }
});

test('over a socket: a false copy is refused and the true one taken; a relay that goes away fails what was asked, and is asked again', { timeout: 60000 }, async () => {
  const W = await founded(2, { crypto: ed25519, t0: T0 }), L = new Live(W, '', { crypto: ed25519, pace: PACE }), relay = await startShelfRelay({ clock: L.now, genesis: W.genesis, storage: new FileStore(path.join(tmp, 'other')) }); L.url = relay.url;
  try {
    for (const i of [0, 1, 2]) await L.join(i); await until('a copy', () => relay.desk.info.line[0]?.height === 60); const x = L.lands.get(1), { putOf } = await import('./shelf-lib.js'), { forged } = await import('./keepers-bench.js'); await until('block 120', () => x.node.head.height >= 119);
    const liar = connected({ codec, node: () => x.node, signer: await person(50, ed25519), url: relay.url }), texts = []; for (let h = 1; h <= 119; h++) texts.push(await x.node.block(h)); await until('its socket', () => { try { liar.send('["read",0]'); return true; } catch { return false; } });
    const b = JSON.parse(texts[118]), last = await forged(texts[118], () => ({ at: b.at + 1, height: 120, orders: [], prev: x.node.hashAt(119), receipts: [], state: 'e'.repeat(64) }), await person(50, ed25519)); texts.push(last);
    const p = putOf(W, texts, 60, 120, { last }); const r = await liar.shelf.give(p); assert.ok(r.why !== undefined && !r.line.some((e) => e.hash === p.hash), String(r.why)); await until('the true one', () => relay.desk.info.line[0].height >= 120); assert.ok(relay.desk.info.line.every((e) => e.hash !== p.hash));
    const asked = liar.shelf.read(); relay.dropClients(); await asked.catch((e) => assert.match(e.message, /does not answer/)); await until('it is back', () => liar.shelf.read().then((l) => l.line.length > 0, () => false)); liar.close();
  } finally { L.close(); await relay.close(); }
});
