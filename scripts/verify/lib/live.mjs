// A real server on a free port (in this process, so scenarios can also look at its World),
// plus small WebSocket and MCP clients. The live and browser scenarios share one server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../../../server/index.js';
import { atEnd } from './at-end.mjs';
import { toHex, joinText } from '../../../net/auth.js';

let live = null;

/** Starts the shared server once: { base, port, world, dataFile }. */
export async function liveServer() {
  if (live) return live;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-data-'));
  const dataFile = path.join(dir, 'world.json');
  const app = startServer({
    port: 0, dataFile,
    // one address plays every role here: lift the per-IP limits
    maxPlayersPerIp: 1000, newPlayersPerMinute: 1000, joinsPerMinuteToken: 1000, joinsPerMinuteIp: 1000, maxConnectionsPerIp: 1000,
  });
  await new Promise((resolve, reject) => {
    if (app.server.listening) return resolve();
    app.server.once('listening', resolve);
    app.server.once('error', reject);
  });
  const port = app.server.address().port;
  atEnd(stopLiveServer);
  live = { ...app, port, base: `http://localhost:${port}`, dataFile, dir };
  return live;
}

export async function stopLiveServer() {
  if (!live) return;
  const l = live;
  live = null;
  await Promise.race([l.close(), new Promise((r) => setTimeout(r, 3000))]);
  fs.rmSync(l.dir, { recursive: true, force: true });
}

/** A player identity like client/identity.js makes: an Ed25519 key pair (WebCrypto). → { pub, sign(text) → hex } */
export async function newIdentity() {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await subtle.exportKey('raw', pair.publicKey)));
  return { pub, sign: async (text) => toHex(new Uint8Array(await subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(text)))) };
}

/**
 * A WebSocket game client. `state` keeps the latest full unit list (deltas applied loosely).
 * join() answers the host's {t:'hello', nonce} with a signed join; `identity` (newIdentity())
 * defaults to a fresh one, kept in c.identity so another client can join as the same player.
 */
export function wsClient(base, name, identity = null) {
  const url = new URL(base.replace(/^http/, 'ws') + '/ws');
  const ws = new WebSocket(url);
  const c = { ws, msgs: [], errors: [], welcome: null, land: null, units: new Map() };
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'state') {
      if (m.full) c.units.clear();
      for (const u of m.units || []) c.units.set(u.id, { ...(c.units.get(u.id) || {}), ...u });
      for (const t of m.moves || []) { const u = c.units.get(t[0]); if (u) Object.assign(u, { x: t[1], z: t[2] }); }
      for (const id of m.gone || []) c.units.delete(id);
    } else c.msgs.push(m);
    if (m.t === 'welcome') { c.welcome = m; c.land = m.land; }
    if (m.t === 'land') c.land = m.land;
    if (m.t === 'error') c.errors.push(m.message);
    for (const wt of [...waiters]) if (wt.pred(m)) { waiters.splice(waiters.indexOf(wt), 1); clearTimeout(wt.timer); wt.resolve(m); }
  });
  c.opened = new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  c.send = (o) => ws.send(JSON.stringify(o));
  /** Next message (from now on) matching pred. */
  c.next = (pred, ms = 6000) => new Promise((resolve, reject) => {
    const wt = { pred, resolve };
    wt.timer = setTimeout(() => { waiters.splice(waiters.indexOf(wt), 1); reject(new Error(`timeout waiting for a WebSocket message (${ms} ms)`)); }, ms);
    waiters.push(wt);
  });
  c.join = async () => {
    c.identity = identity || c.identity || await newIdentity();
    await c.opened;
    const hello = c.msgs.find((m) => m.t === 'hello') || await c.next((m) => m.t === 'hello');
    const p = c.next((m) => m.t === 'welcome');
    // signs the host it opened, like client/net.js
    c.send({ t: 'join', name, pub: c.identity.pub, host: url.host, sig: await c.identity.sign(joinText(url.host, hello.nonce)) });
    return p;
  };
  c.close = () => { try { ws.close(); } catch {} };
  return c;
}

let rpcId = 1;
/** One JSON-RPC call to /mcp. → { status, body } */
export async function mcpCall(base, token, method, params = {}) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
  });
  const text = await res.text();
  const line = text.split('\n').find((l) => l.startsWith('data:'));
  let body;
  try { body = JSON.parse(line ? line.slice(5) : text); } catch { body = text; }
  return { status: res.status, body };
}

/** tools/call → { status, isError, data, text } */
export async function mcpTool(base, token, name, args = {}) {
  const r = await mcpCall(base, token, 'tools/call', { name, arguments: args });
  const res = r.body?.result;
  if (r.status !== 200 || !res) return { status: r.status, isError: true, data: null, text: JSON.stringify(r.body).slice(0, 300) };
  const text = res.content?.[0]?.text ?? '';
  let data = text;
  try { data = JSON.parse(text); } catch {}
  return { status: r.status, isError: !!res.isError, data, text };
}
