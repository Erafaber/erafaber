// The chain's relay in Node, over ws (blockchain/CONTRACT.md, "Row 12c5a"): the same desk and shelf as on Cloudflare (worker.js), kept in a folder, and beside it the relay that passes the players' messages (sim/relay-proto.js). For tests, and for a World on
// one's own computer. One of the files here that join the shelf to the outside; desk.js and what it uses import `../src/` alone.
//
//   node blockchain/relay/node-relay.mjs --genesis FILE --dir FOLDER [--port 7787] [--host 127.0.0.1]     FILE: the World's genesis, JSON; FOLDER: where the shelf is kept, one for each World
//   const relay = await startShelfRelay({genesis, storage, port: 0})     relay.url, relay.desk, await relay.close()
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { schnorr } from '@noble/secp256k1';
import { WebSocketServer } from 'ws';
import { RelayCore } from '../../sim/relay-proto.js';
import { genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { Back } from './back.js';
import { SHELF } from './bounds.js';
import { codec } from './codec-node.js';
import { Desk } from './desk.js';
import { FileStore } from './files.js';
import { isAsked } from './wire.js';

const schnorrVerify = async (sig, msg, pub) => { try { return (await schnorr.verifyAsync(sig, msg, pub)) === true; } catch { return false; } };

export async function startShelfRelay({ bounds = SHELF, clock = () => Date.now(), crypto = ed25519, genesis, host = '127.0.0.1', limits = {}, port = 0, storage }) {
  const back = new Back({ bounds, clock, codec, crypto, genesis, pause: () => new Promise((r) => setImmediate(r)), storage }), timers = { clearTimeout, setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; } };
  const desk = await new Desk({ back, bounds, clock, crypto, genesis, random: Math.random, timers, token: () => globalThis.crypto.randomUUID() }).open(), core = new RelayCore({ limits, now: clock, schnorrVerify }), sockets = new Set();
  const server = http.createServer((req, res) => { res.writeHead(426, { 'content-type': 'text/plain' }); res.end('This is a relay: connect with a WebSocket.\n'); }), wss = new WebSocketServer({ maxPayload: SHELF.message + 1024, server });
  wss.on('connection', (ws, req) => {
    sockets.add(ws); const send = (text) => { if (ws.readyState === 1) ws.send(text); }, shut = (why) => ws.close(1008, why);
    const id = core.open(send, () => shut('too many invalid events'), { source: String(req.socket.remoteAddress ?? 'unknown') }), guest = desk.guest(send, () => shut('too many questions'));
    ws.on('message', (data, binary) => { if (binary) return; const text = data.toString('utf8'); if (isAsked(text)) guest.hear(text); else core.receive(id, text); });
    ws.on('close', () => { sockets.delete(ws); core.closed(id); guest.gone(); }); ws.on('error', () => {});
  });
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, done); });
  return { back, core, desk, dropClients: () => { for (const ws of sockets) ws.terminate(); }, port: server.address().port, url: `ws://${host.includes(':') ? `[${host}]` : host}:${server.address().port}`, close: async () => { for (const ws of sockets) ws.terminate(); wss.close(); await new Promise((done) => { server.close(() => done()); }); await desk.stop(); await back.idle(); } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const of = (name, other) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : other; }, file = of('--genesis'), dir = of('--dir');
  if (file === undefined || dir === undefined) { console.error('node-relay: --genesis FILE --dir FOLDER [--port 7787] [--host 127.0.0.1]'); process.exit(2); }
  const genesis = JSON.parse(fs.readFileSync(file, 'utf8')), relay = await startShelfRelay({ genesis, host: of('--host', '127.0.0.1'), port: Number(of('--port', 7787)), storage: new FileStore(dir) }).catch((e) => { console.error('node-relay: ' + dir + ': ' + e.message); process.exit(1); }), { line, number } = relay.desk.info;
  console.log(`The World ${genesisHash(genesis).slice(0, 12)} at ${relay.url}: ${line.length === 0 ? 'its shelf is empty (number ' + number + ')' : 'the last copy is of block ' + line[0].height}`);
  const stop = () => relay.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
