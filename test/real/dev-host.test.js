// REAL test: `npm start` (scripts/dev-host.mjs) on a port and a folder of its own: a World founded once, the page and the relay on one port, and after it is stopped and started again the same World, with the lands in it. The pages are the World's module in Node
// (blockchain/test/shared-live.js) over real sockets. Run it when scripts/dev-host.mjs, blockchain/tab/ or blockchain/relay/ change (`npm run test:real`).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { worldData } from '../../blockchain/tab/data.mjs';
import { LivePage, until } from '../../blockchain/test/shared-live.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-dev-host-')), dir = path.join(tmp, 'world'), open = new Set();
after(async () => { for (const x of open) await x.close(); fs.rmSync(tmp, { force: true, recursive: true }); });
/** The command as a person starts it: {url, text(), close(): as Ctrl+C, resolved with its exit code}, or, when it ends by itself, {code, text}. */
function start({ port = 0, args = ['--test'], data = dir } = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/dev-host.mjs'), ...args], { env: { ...process.env, DATA_DIR: data, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] }); let text = ''; const ended = new Promise((r) => { child.once('exit', r); });
  const host = { close: async () => { open.delete(host); child.kill('SIGINT'); return ended; }, text: () => text }; open.add(host);
  return new Promise((done) => { for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d; const m = /To play: (http:\S+\/) /.exec(text); if (m) done(Object.assign(host, { url: m[1] })); }); ended.then((code) => { open.delete(host); done({ code, text }); }); });
}

test('founded, stopped and started again: the same World with the same land in it, the page and the relay on one port, and its key in no file that is served', { timeout: 110000 }, async () => {
  let host = await start(); assert.ok(host.url, host.text); assert.match(host.text(), /is founded \(for tests\)/); assert.match(host.text(), /last minute[^.]*may be lost if others play on before/); assert.doesNotMatch(host.text(), /nothing played is lost/); const port = Number(new URL(host.url).port), pin = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8')), seed = fs.readFileSync(path.join(dir, 'founder.key'), 'utf8').trim();
  const page = await fetch(host.url); assert.equal(page.status, 200); assert.match(await page.text(), /Enter the World/); assert.match(page.headers.get('content-security-policy'), /connect-src 'self' ws:\/\/127\.0\.0\.1:\* ws:\/\/localhost:\*;/); const site = await (await fetch(host.url + 'site-config.js')).text(); assert.ok(site.includes(pin.genesis)); assert.equal((await fetch(host.url + 'genesis.js')).status, 404);
  for (const f of fs.readdirSync(path.join(dir, 'site'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) assert.ok(!fs.readFileSync(path.join(f.parentPath, f.name), 'utf8').includes(seed), f.name); assert.ok(!host.text().includes(seed)); assert.equal(fs.statSync(path.join(dir, 'founder.key')).mode & 0o077, 0);
  const url = host.url.replace('http', 'ws') + 'relay', data = worldData('test'), A = await LivePage.make({ bits: 8, data, name: 'Ana', pin, url }); open.add(A); await A.open(); await until('a land', () => A.plot !== null, 60000); const { plot } = A; await until('the land begun', () => A.world.player.seat.page.world.reader.begun(plot), 60000);
  // a page of another site, open in the same browser, is not let in; the host's own page and programs are
  const socket = (o) => new Promise((done) => { const ws = new WebSocket(url, o); ws.once('open', () => { ws.terminate(); done('open'); }); ws.once('unexpected-response', (q, r) => { q.destroy(); done(r.statusCode); }); ws.once('error', () => {}); });
  assert.deepEqual(await Promise.all([{}, { origin: host.url.slice(0, -1) }, { origin: 'https://other.example' }, { origin: 'http://127.0.0.1:1' }, { origin: 'null' }].map(socket)), ['open', 'open', 401, 401, 401]);
  const put = await A.tool('set_land_info', { description: 'by the river' }); assert.ok(put.ok, put.error);
  // a second one on the same folder, or on the same port, says why it cannot, and the first goes on
  const twice = await start(); assert.equal(twice.code, 1); assert.match(twice.text, /used by another relay/); const taken = await start({ data: path.join(tmp, 'b'), port }); assert.equal(taken.code, 1); assert.match(taken.text, new RegExp(`port ${port} is taken by another program`)); assert.equal((await fetch(host.url)).status, 200);
  // it stops under Ana's open page, which plays on once it is there again; who comes then sees her land
  assert.equal(await host.close(), 0);
  host = await start({ port }); assert.ok(host.url, host.text); assert.match(host.text(), /goes on \(for tests\)/); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8')), pin);
  const B = await LivePage.make({ bits: 8, data, name: 'Bea', pin, url }); open.add(B); await B.open(); await until('Bea in the World', () => B.told !== null && B.told.coming === '', 40000); await until('Ana\'s land, by its name', () => B.nameOf(A.signer.pub) === 'Ana', 30000); assert.equal(A.plot, plot);
  await until('a land for Bea', () => B.plot !== null, 40000); assert.notEqual(B.plot, plot, 'Ana\'s land is still hers'); for (const p of [A, B]) { p.close(); open.delete(p); } assert.equal(await host.close(), 0);
});

test('what it does not know, a World of another kind and one that does not open: said in one line, and nothing is changed', { timeout: 60000 }, async () => {
  const says = async (o, why) => { const r = await start(o); assert.equal(r.code, 1, r.text); assert.match(r.text, why); assert.doesNotMatch(r.text, /\n\s+at /); };
  await says({ args: ['--tset'] }, /--tset is not known here/); await says({ args: ['--rich'] }, /--rich is for a World with --test/); await says({ args: [] }, /founded for tests \(test\): start it with --test/);
  const bad = path.join(tmp, 'bad'); fs.mkdirSync(bad); fs.writeFileSync(path.join(bad, 'world.json'), '{"build":"test"}'); await says({ data: bad }, /does not open: .*another folder begins another World/); assert.equal(fs.readFileSync(path.join(bad, 'world.json'), 'utf8'), '{"build":"test"}');
  // no World, and so no founder's key, in a folder of the repository that git would take, nor beside a site/ that is somebody's
  const inside = path.join(ROOT, 'a-world-of-the-tests'); await says({ data: inside }, /a World is not kept in .*only in a folder of data\//); assert.equal(fs.existsSync(inside), false); await says({ data: path.dirname(ROOT) }, /a World is not kept in/);
  const theirs = path.join(tmp, 'theirs'); fs.mkdirSync(path.join(theirs, 'site'), { recursive: true }); fs.writeFileSync(path.join(theirs, 'site/mine.txt'), 'x'); await says({ data: theirs }, /give a folder of its own/); assert.deepEqual(fs.readdirSync(theirs, { recursive: true }).sort(), ['site', 'site/mine.txt']);
  const server = http.createServer((q, r) => r.end('somebody else')); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); try { await says({ data: path.join(tmp, 'c'), port: server.address().port }, /is taken by another program/); } finally { server.close(); }
});
