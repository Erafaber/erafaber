// The cloud Worker for the REAL tests of test/real/cloud*.test.js: one local Worker per test file
// (cloud/dev.mjs startCloudDev, `wrangler dev --local`: workerd and Miniflare, nothing sent to a
// Cloudflare account), started before the file's first test and stopped after its last, on a free
// port, with the test controls on. It is the Worker that is published (cloud/wrangler.jsonc), with the
// site of a World for tests founded in a folder of its own; its relay asks every stamp the full work.
//
//   const W = cloudWorker()               // registers node:test before/after hooks
//   W.url, W.siteDir, W.tmp, W.genesis    // set once the hooks ran; genesis: the hash that names the World
//   await W.client(path, { address, origin, headers })   // a ws client as a client at `address` (CF-Connecting-IP)
//   await W.answer(ws, ev)                // the OK for one EVENT
//   await W.state(name)                   // a relay object's state (test controls)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket as WsClient } from 'ws';
import { startCloudDev } from '../../cloud/dev.mjs';
import { RELAY_PATH } from '../../cloud/relay-config.js';
import { WORK, solveWork, workWindow } from '../../net/relay-work.js';
import { toHex } from '../../net/relay-proto.js';
import { worldIn } from '../../scripts/dev-host.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await sleep(20); }
  assert.fail(`timed out waiting for ${what}`);
}

export function cloudWorker() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-test-'));
  const W = { tmp, siteDir: path.join(tmp, 'site'), dev: null, genesis: null, url: null, sockets: [] };
  before(async () => {
    const world = path.join(tmp, 'world');
    W.genesis = (await worldIn(world, 'test')).pin.genesis;
    W.dev = await startCloudDev({ test: true, siteDir: W.siteDir, buildArgs: ['--world', path.join(world, 'world.json'), '--test'] });
    W.url = W.dev.url;
  });
  after(async () => {
    for (const ws of W.sockets) ws.terminate();
    await W.dev?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  W.wsUrl = (p) => `${W.url.replace('http:', 'ws:')}${p}`;
  /** A socket to the Worker as a client at `address` (Cloudflare puts it in CF-Connecting-IP; locally the client sends it). */
  W.client = async (p = RELAY_PATH, { address = null, origin = undefined, headers = {} } = {}) => {
    const ws = new WsClient(W.wsUrl(p), { headers: { ...(address ? { 'CF-Connecting-IP': address } : {}), ...headers }, ...(origin ? { origin } : {}) });
    W.sockets.push(ws);
    ws.got = [];
    ws.on('message', (d, bin) => ws.got.push(bin ? ['BINARY'] : JSON.parse(String(d))));
    ws.closed = new Promise((res) => ws.once('close', (code, reason) => res({ code, reason: String(reason) })));
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); ws.once('unexpected-response', (req, r) => rej(Object.assign(new Error(`HTTP ${r.statusCode}`), { status: r.statusCode }))); });
    return ws;
  };
  W.oks = (ws) => ws.got.filter((m) => m[0] === 'OK');
  W.answer = async (ws, ev) => {
    ws.send(JSON.stringify(['EVENT', ev]));
    await until(() => ws.got.some((m) => m[0] === 'OK' && m[1] === ev.id), 5000, 'an OK');
    return ws.got.find((m) => m[0] === 'OK' && m[1] === ev.id);
  };
  W.state = async (name = 'world') => (await fetch(`${W.url}/__test/world/${name}/state`)).json();
  /** now: the created_at (s) of the events it goes with. A stamp of `bits` of work for a transport key in a room of the World (the relay checks it against the key that signs). */
  W.stamp = async (tp, roomId, { genesis = W.genesis, bits = WORK.BITS, now = Math.floor(Date.now() / 1000) } = {}) => {
    const lc = toHex(crypto.getRandomValues(new Uint8Array(32)));   // the relay cannot see the land key; the tabs check lc
    const window = workWindow(now);
    const r = await solveWork({ genesis, roomId, tp, lc, window, bits, sliceMs: Infinity });
    return { lc, window, nonce: r.nonce };
  };
  return W;
}
