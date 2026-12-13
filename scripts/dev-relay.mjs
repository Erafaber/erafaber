// A small local relay speaking the project's subset of the Nostr relay protocol
// (sim/relay-proto.js RelayCore: ephemeral events only, nothing stored, authors and tag filters,
// size and rate limits, Schnorr signature checks). For the tests, the verification suite and
// development; the reference for the relay function on Cloudflare (delivery cloud-relay).
//
//   node scripts/dev-relay.mjs [--port 7777] [--host 127.0.0.1] [--kinds 25910]
//                              [--genesis <64 hex> --work-bits 21] [--open-room <room id>]...
//                              [--world-new-keys <burst>,<per second>]
//
// Open-room events (those with the game's proof of work, sim/relay-work.js, or in an --open-room) are
// charged to a budget per SOURCE: here the socket's remote address, so every connection from one
// address shares it (RELAY_LIMITS.openBurst / openPerSecond); the cloud relay does the same with the
// client's address (docs/plan/stage2.md, delivery cloud-relay). With --genesis the relay also checks
// the work itself and refuses it below --work-bits. --world-new-keys sets the World-wide ceiling
// (RELAY_LIMITS.worldNewKeys) on open-room events from transport keys new to the World's open rooms,
// whatever their addresses (a per-address limit alone does not stop someone holding many); it needs
// --genesis, since only a relay that checks the work makes each new key cost a search. There is no
// per-event World ceiling on purpose: one key with one stamp could spend it from many addresses and
// lock every newcomer out.
//
// As a module:
//   const relay = await startDevRelay({ port: 0 })   // relay.url = ws://127.0.0.1:<port>
//   relay.core.counts, relay.connections, await relay.close()
// Test controls: { delayMs } holds every frame to a client that long (a slow relay);
// { refuse: 'reason' } answers every EVENT with OK false (a relay that refuses);
// relay.dropClients() closes every socket (a relay that disconnects).
// HTTP GET with "Accept: application/nostr+json" answers the NIP-11 information document.
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { schnorr } from '@noble/secp256k1';
import { RelayCore, RELAY_LIMITS } from '../sim/relay-proto.js';
import { WORK } from '../sim/relay-work.js';

export const schnorrVerify = async (sig, msg, pub) => {
  try { return (await schnorr.verifyAsync(sig, msg, pub)) === true; } catch { return false; }
};

export async function startDevRelay({ port = 0, host = '127.0.0.1', limits = {}, delayMs = 0, refuse = null, log = null, name = 'erafaber dev relay' } = {}) {
  const core = new RelayCore({ schnorrVerify, now: () => Date.now(), limits, log });
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && /application\/nostr\+json/.test(req.headers.accept || '')) {
      res.writeHead(200, { 'content-type': 'application/nostr+json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify(core.info(name)));
      return;
    }
    res.writeHead(426, { 'content-type': 'text/plain' });
    res.end('This is a relay: connect with a WebSocket.\n');
  });
  const wss = new WebSocketServer({ server, maxPayload: (limits.maxMessageBytes ?? RELAY_LIMITS.maxMessageBytes) + 1024 });
  const sockets = new Set();
  const opts = { delayMs, refuse };
  wss.on('connection', (ws, req) => {
    sockets.add(ws);
    const source = String(req?.socket?.remoteAddress || 'unknown');
    const out = (text) => {
      if (opts.delayMs > 0) setTimeout(() => { if (ws.readyState === 1) ws.send(text); }, opts.delayMs);
      else if (ws.readyState === 1) ws.send(text);
    };
    const id = core.open(out, () => setTimeout(() => ws.close(1008, 'too many invalid events'), opts.delayMs + 50), { source });
    ws.on('message', (data, isBinary) => {
      if (isBinary) { out(JSON.stringify(['NOTICE', 'invalid: binary frames are not supported'])); return; }
      const text = data.toString('utf8');
      if (opts.refuse) {
        try {
          const m = JSON.parse(text);
          if (Array.isArray(m) && m[0] === 'EVENT') { out(JSON.stringify(['OK', m[1]?.id ?? '', false, opts.refuse])); return; }
        } catch { /* the core answers */ }
      }
      core.receive(id, text);
    });
    ws.on('close', () => { sockets.delete(ws); core.closed(id); });
    ws.on('error', () => {});
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const actual = server.address().port;
  return {
    core,
    port: actual,
    url: `ws://${host.includes(':') ? `[${host}]` : host}:${actual}`,
    options: opts,
    get connections() { return sockets.size; },
    dropClients() { for (const ws of sockets) ws.terminate(); },
    close() {
      for (const ws of sockets) ws.terminate();
      wss.close();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
  const args = (name) => process.argv.flatMap((a, i) => (a === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));
  const kinds = arg('--kinds', null);
  const genesis = arg('--genesis', null);
  const limits = {};
  if (kinds) limits.kinds = kinds.split(',').map(Number);
  if (genesis) {
    if (!/^[0-9a-f]{64}$/.test(genesis)) { console.error('dev-relay: --genesis is 64 lowercase hex'); process.exit(2); }
    limits.work = { genesis, bits: Number(arg('--work-bits', WORK.BITS)) };
  }
  const rate = (name) => {
    const v = arg(name, null);
    if (v === null) return null;
    const [burst, perSecond] = v.split(',').map(Number);
    if (!(burst >= 1 && perSecond > 0)) { console.error(`dev-relay: ${name} is <burst>,<per second> (for example 40,20)`); process.exit(2); }
    return { burst, perSecond };
  };
  const newKeys = rate('--world-new-keys');
  if (newKeys) {
    if (!limits.work) { console.error('dev-relay: --world-new-keys needs --genesis (the relay must check the work, or a new key costs nothing)'); process.exit(2); }
    limits.worldNewKeys = newKeys;
  }
  const open = args('--open-room');
  if (open.length) {
    if (!open.every((x) => /^[0-9a-f]{64}$/.test(x))) { console.error('dev-relay: --open-room is a room id (64 lowercase hex)'); process.exit(2); }
    limits.openRooms = open;
  }
  const relay = await startDevRelay({
    port: Number(arg('--port', 7777)), host: arg('--host', '127.0.0.1'),
    limits,
    log: (line) => process.stderr.write(`${line}\n`),
  });
  const k = limits.worldNewKeys;
  console.log(`dev-relay: listening on ${relay.url}/ (ephemeral events only, nothing stored${k ? `; World-wide ceiling: worldNewKeys ${k.burst} burst, ${k.perSecond}/s` : ''})`);
  const stop = () => relay.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
