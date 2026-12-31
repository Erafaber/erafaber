// The chain's relay in Node, over ws (blockchain/CONTRACT.md, "Row 12c5a"): the same desk and shelf as on Cloudflare (worker.js), kept in a folder, and beside it the relay that passes the players' messages (net/relay-proto.js). For tests, and for a World on
// one's own computer. One of the files here that join the shelf to the outside; desk.js and what it uses import `../src/` alone.
//
//   node blockchain/relay/node-relay.mjs --genesis FILE --dir FOLDER [--port 7787] [--host 127.0.0.1]     FILE: the World, as found.mjs wrote it (or its whole genesis, JSON); FOLDER: where the shelf is kept, one for each World
// It prints the copies it takes, those it refuses and why, and each new error of the storage. One relay a folder: a second one is refused (files.js lock).
//   const relay = await startShelfRelay({genesis, storage, port: 0})     relay.url, relay.desk, await relay.close()
//     note(e)     what the desk says to whoever runs it (desk.js); page(req, res): answers what is no WebSocket, for a page on the same port (but the relay's own card, NIP-11, for who accepts application/nostr+json); path: the one WebSocket path that is the relay (null: any)
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { schnorr } from '@noble/secp256k1';
import { WebSocketServer } from 'ws';
import { RelayCore } from '../../net/relay-proto.js';
import { genesisHash } from '../src/chain.js';
import { ed25519, hash } from '../src/crypto.js';
import { Back } from './back.js';
import { SHELF } from './bounds.js';
import { codec } from './codec-node.js';
import { Desk } from './desk.js';
import { FileStore } from './files.js';
import { playersLimits } from './limits.js';
import { isAsked } from './wire.js';

const schnorrVerify = async (sig, msg, pub) => { try { return (await schnorr.verifyAsync(sig, msg, pub)) === true; } catch { return false; } };

/** The path that a request asks for, null when its address cannot be read ("//"). */
const pathOf = (url) => { try { return new URL(url, 'http://relay').pathname; } catch { return null; } };
/** A browser says which page opens the socket: a page of another site, open in the same browser, is refused, as on Cloudflare (cloud/relay.js). Programs say no origin and are let in. */
export const ofThisSite = ({ host, origin }) => origin === undefined || origin === `http://${host}`;

export async function startShelfRelay({ note, storage, ...o }) {
  const release = await storage.lock?.();
  try { return await started({ note, release: release ?? (async () => {}), storage, ...o }); } catch (e) { await release?.(); throw e; }
}
async function started({ bits, bounds = SHELF, clock = () => Date.now(), crypto = ed25519, genesis, host = '127.0.0.1', limits = {}, note, page = null, path: at = null, port = 0, release, storage }) {
  const salt = globalThis.crypto.randomUUID();
  const back = new Back({ bounds, clock, codec, crypto, genesis, pause: () => new Promise((r) => setImmediate(r)), storage }), timers = { clearTimeout, setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; } };
  const desk = await new Desk({ back, bounds, clock, crypto, genesis, note, random: Math.random, timers, token: () => globalThis.crypto.randomUUID() }).open(), core = new RelayCore({ limits: { ...await playersLimits(genesisHash(genesis), bits), ...limits }, now: clock, schnorrVerify }), sockets = new Set();
  const card = (req) => req.method === 'GET' && /application\/nostr\+json/.test(req.headers.accept ?? '') && (at === null || pathOf(req.url) === at);
  const server = http.createServer((req, res) => { if (card(req)) { res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/nostr+json' }); res.end(JSON.stringify(core.info())); return; } if (page !== null) { page(req, res); return; } res.writeHead(426, { 'content-type': 'text/plain' }); res.end('This is a relay: connect with a WebSocket.\n'); }), wss = new WebSocketServer({ maxPayload: SHELF.message + 1024, server, verifyClient: ({ req }) => ofThisSite(req.headers), ...(at === null ? {} : { path: at }) });
  wss.on('connection', (ws, req) => {
    sockets.add(ws); const send = (text) => { if (ws.readyState === 1) ws.send(text); }, shut = (why) => ws.close(1008, why);
    const id = core.open(send, () => shut('too many invalid events'), { source: hash(salt + ' ' + String(req.socket.remoteAddress ?? 'unknown')) }), guest = desk.guest(send, () => shut('too many questions'));
    ws.on('message', (data, binary) => { if (binary) { core.receive(id, null); return; } const text = data.toString('utf8'); if (isAsked(text)) guest.hear(text); else core.receive(id, text); });
    ws.on('close', () => { sockets.delete(ws); core.closed(id); guest.gone(); }); ws.on('error', () => {});
  });
  // (a page is some eighty files: a connection kept for the next one is not closed under a request)
  wss.on('error', () => {});   // the server's own, told again: whoever starts the relay is told by the promise below
  server.keepAliveTimeout = 65000; await new Promise((done, fail) => { server.once('error', fail); server.listen(port, host, done); });
  return { back, core, desk, dropClients: () => { for (const ws of sockets) ws.terminate(); }, port: server.address().port, url: `ws://${host.includes(':') ? `[${host}]` : host}:${server.address().port}`, close: async () => { for (const ws of sockets) ws.terminate(); wss.close(); await new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }); await desk.stop(); await back.stop(); await release(); } };
}
/** What the desk says, in lines for whoever runs the relay: an error of the storage once, until it is another or all is well again. */
export function noted(print, clock = () => new Date()) {
  let error = null; const line = (text) => print(clock().toISOString().slice(0, 19) + 'Z  ' + text);
  return (e) => {
    if (e.type === 'took') line('took the copy of block ' + e.height + ' (' + e.hash.slice(0, 12) + ')');
    else if (e.type === 'filled') line('was filled with block ' + e.height + ' (' + e.hash.slice(0, 12) + ')');
    else if (e.type === 'refused') line('refused a copy' + (e.height === null ? '' : ' at block ' + e.height) + ' (' + e.hash.slice(0, 12) + '): ' + e.why);
    else if (e.type === 'storage') { const text = String(e.error?.message ?? e.error); if (text !== error) line('CANNOT SAVE OR READ what it keeps: ' + text + '. Without it the World stands still some two minutes after the last copy'); error = text; }
    else if (e.type === 'well' && error !== null) { error = null; line('saves and reads again'); }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const of = (name, other) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : other; }, file = of('--genesis'), dir = of('--dir');
  if (file === undefined || dir === undefined) { console.error('node-relay: --genesis FILE --dir FOLDER [--port 7787] [--host 127.0.0.1]'); process.exit(2); }
  const { genesisIn } = await import('../tab/data.mjs'); let genesis = null; try { genesis = genesisIn(file); } catch (e) { console.error('node-relay: ' + e.message); process.exit(1); }
  const relay = await startShelfRelay({ genesis, note: noted((text) => console.log(text)), host: of('--host', '127.0.0.1'), port: Number(of('--port', 7787)), storage: new FileStore(dir) }).catch((e) => { console.error('node-relay: ' + dir + ': ' + e.message); process.exit(1); }), { line, number } = relay.desk.info;
  console.log(`The World ${genesisHash(genesis).slice(0, 12)} at ${relay.url}: ${line.length === 0 ? 'its shelf is empty (number ' + number + ')' : 'the last copy is of block ' + line[0].height}`);
  const stop = () => relay.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
