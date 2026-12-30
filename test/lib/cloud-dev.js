// The cloud Worker for the REAL tests of test/real/cloud*.test.js: one local Worker per test file
// (cloud/dev.mjs startCloudDev, `wrangler dev --local`: workerd and Miniflare, nothing sent to a
// Cloudflare account), started before the file's first test and stopped after its last, on a free
// port, with the test controls on and a site built into a folder of its own with `bits` of
// proof-of-work difficulty (the Worker reads the same site-config.js as the page).
//
//   const W = cloudWorker({ bits: 12 })   // registers node:test before/after hooks
//   W.url, W.siteDir, W.tmp               // set once the hooks ran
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
import { solveWork, workWindow } from '../../sim/relay-work.js';
import { toHex } from '../../sim/relay-proto.js';
import { genesisId } from '../../sim/chain.js';
import { SITE } from '../../client/site-config.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await sleep(20); }
  assert.fail(`timed out waiting for ${what}`);
}

export function cloudWorker({ bits }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-test-'));
  const W = { tmp, siteDir: path.join(tmp, 'site'), dev: null, url: null, sockets: [], bits };
  before(async () => {
    W.dev = await startCloudDev({ old: true, test: true, siteDir: W.siteDir, buildArgs: ['--work-bits', String(bits)] });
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
  W.worldGenesis = () => genesisId({ ...SITE.genesis, name: 'world' });
  /** A stamp at `bits` for a transport key in a room of the World (the relay checks it against the key that signs). */
  W.stamp = async (tp, roomId, { genesis, bits: b = bits } = {}) => {
    const lc = toHex(crypto.getRandomValues(new Uint8Array(32)));   // the relay cannot see the land key; the tabs check lc
    const window = workWindow(Math.floor(Date.now() / 1000));
    const r = await solveWork({ genesis, roomId, tp, lc, window, bits: b, sliceMs: Infinity });
    return { lc, window, nonce: r.nonce };
  };
  return W;
}
