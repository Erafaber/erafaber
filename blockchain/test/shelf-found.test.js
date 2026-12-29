// Founding a World that people share (blockchain/relay/found.mjs; blockchain/CONTRACT.md, "Row 12c5b"), as whoever runs it does: the commands, against the real Node relay on a port of its own.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { genesisHash } from '../src/chain.js';
import { connected } from '../relay/client.js';
import { founding } from '../relay/found.mjs';
import { genesisIn } from '../tab/data.mjs';
import { isPin } from '../tab/pin.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-found-')), at = (name) => path.join(tmp, name), kids = new Set(); after(() => { for (const k of kids) k.kill('SIGKILL'); fs.rmSync(tmp, { force: true, recursive: true }); });
/** A command to its end, or until `until` shows in what it says: {code, out, kid}. */
const run = (args, until = null) => new Promise((done) => { const kid = spawn(process.execPath, args, { cwd: ROOT }); kids.add(kid); let out = ''; const on = (d) => { out += d; if (until !== null && until.test(out)) done({ code: null, kid, out }); }; kid.stdout.on('data', on); kid.stderr.on('data', on); kid.on('exit', (code) => { kids.delete(kid); done({ code, kid, out }); }); });
const found = (...args) => run(['blockchain/relay/found.mjs', ...args]), relay = (...args) => run(['blockchain/relay/node-relay.mjs', ...args, '--port', '0'], /ws:\/\/\S+/), end = (kid) => new Promise((done) => { if (kid.exitCode !== null) done(); else { kid.once('exit', done); kid.kill('SIGTERM'); } });

test('founded once into a file with nothing secret; the relay starts from it, takes the first copy of its founder alone, and has it still when it is started again', async () => {
  const made = await found('--out', at('world.json'), '--new-key', at('key'), '--build', 'test'); assert.equal(made.code, 0, made.out); const seed = fs.readFileSync(at('key'), 'utf8').trim(), text = fs.readFileSync(at('world.json'), 'utf8'), pin = JSON.parse(text);
  assert.match(seed, /^[0-9a-f]{64}$/); assert.equal(fs.statSync(at('key')).mode & 0o777, 0o600); assert.ok(!made.out.includes(seed) && !text.includes(seed)); assert.ok(isPin(pin)); assert.equal(genesisHash(genesisIn(at('world.json'))), pin.genesis); assert.match(made.out, new RegExp(pin.genesis.slice(0, 12)));
  const twice = await found('--out', at('world.json'), '--key', at('key')); assert.notEqual(twice.code, 0); assert.match(twice.out, /founded once/); const over = await found('--out', at('b.json'), '--new-key', at('key')); assert.notEqual(over.code, 0); assert.equal(fs.readFileSync(at('key'), 'utf8').trim(), seed); assert.equal(fs.existsSync(at('b.json')), false); assert.equal(fs.readFileSync(at('world.json'), 'utf8'), text);
  let r = await relay('--genesis', at('world.json'), '--dir', at('shelf')), url = /ws:\/\/[\w.]+:\d+/.exec(r.out)?.[0]; assert.ok(url, r.out);
  const other = await found('--out', at('c.json'), '--new-key', at('other'), '--build', 'test'); assert.equal(other.code, 0); const stranger = await found('--world', at('world.json'), '--key', at('other'), '--relay', url); assert.notEqual(stranger.code, 0); assert.match(stranger.out, /not that of this World's founder/);
  const first = await found('--world', at('world.json'), '--key', at('key'), '--relay', url); assert.equal(first.code, 0, first.out); assert.match(first.out, /holds the first copy, of block 60/); assert.ok(!first.out.includes(seed)); const again = await found('--world', at('world.json'), '--key', at('key'), '--relay', url); assert.equal(again.code, 0); assert.match(again.out, /holds the World already/);
  await end(r.kid); r = await relay('--genesis', at('world.json'), '--dir', at('shelf')); url = /ws:\/\/[\w.]+:\d+/.exec(r.out)[0]; assert.match((await found('--world', at('world.json'), '--key', at('key'), '--relay', url)).out, /holds the World already: its last copy is of block 60/); await end(r.kid);
});

test('a relay that is slow to begin is tried again every second by the commands that wait for it, and less and less often by a page', () => {
  for (const [slowest, least, most] of [[1000, 28, 31], [undefined, 4, 6]]) {
    let now = 0, tries = 0; const due = [], timers = { clearTimeout() {}, setTimeout(fn, ms) { due.push([now + ms, fn]); return due.length; } };
    class Refused { constructor() { tries++; this.ears = {}; due.push([now, () => this.ears.close?.({})]); } addEventListener(kind, fn) { this.ears[kind] = fn; } send() {} close() {} }
    const link = connected({ codec: null, node: () => null, signer: null, ...(slowest === undefined ? {} : { slowest }), timers, url: 'ws://nobody', WebSocket: Refused }); while (due.length > 0) { due.sort((a, b) => a[0] - b[0]); if (due[0][0] > 30000) break; const [at, fn] = due.shift(); now = at; fn(); }
    link.close(); assert.ok(tries >= least && tries <= most, tries + ' tries');
  }
});

test('the module of the relay on Cloudflare; a file that is of other programs, or none of a World, founds and starts nothing', async () => {
  const { pin } = founding({ build: 'test', founder: 'a'.repeat(64) }); fs.writeFileSync(at('m.json'), JSON.stringify(pin)); const m = await found('--world', at('m.json'), '--module', at('genesis.mjs')); assert.equal(m.code, 0, m.out); assert.equal(genesisHash((await import(pathToFileURL(at('genesis.mjs')).href)).GENESIS), pin.genesis);
  fs.writeFileSync(at('changed.json'), JSON.stringify({ ...pin, genesis: 'b'.repeat(64) })); fs.writeFileSync(at('no.json'), '{"seed": 1}');
  for (const name of ['changed.json', 'no.json', 'nothing.json']) { const r = await relay('--genesis', at(name), '--dir', at('x' + name)); assert.ok(r.code > 0, name + ' ' + r.out); assert.doesNotMatch(r.out, /\n\s+at /); const w = await run(['blockchain/tab/build.mjs', '--out', at('page' + name), '--shared', at(name), '--test']); assert.ok(w.code > 0); assert.equal(fs.existsSync(at('page' + name)), false); }
  for (const args of [[], ['--out', at('y.json')], ['--out', at('y.json'), '--key', at('key'), '--new-key', at('k2')], ['--world', at('m.json')]]) assert.equal((await found(...args)).code, 2);
});
