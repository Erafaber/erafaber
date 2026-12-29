// What the relay's shelf costs on Cloudflare's local engine (blockchain/CONTRACT.md, "Row 12c5a"; the results: game/MEASURE.md): `wrangler dev --local`, workerd, nothing sent to an account.
//   node blockchain/relay/measure.mjs [--cases quiet,work,busy,long,fuel] [--day]
//     quiet, work, busy: test/shelf-world.mjs, 24 lands; long, fuel: blocks as long, and of as much fuel, as blocks may be (test/shelf-lib.js dearRow)
//     each case: a copy of 60 and one of 120 blocks put and run: the time in all and a block; the longest a player's message took to come back meanwhile; what the isolate holds at most, both objects in it, measured after its garbage was collected
//     --day: in simulated time, a World of 1, 10 and 24 lands for twenty minutes: what a day of it costs in requests, seconds and rows
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { schnorr } from '@noble/secp256k1';
import { WebSocket as Ws } from 'ws';
import { freePort, startCloudDev } from '../../cloud/dev.mjs';
import { RELAY_PATH } from '../../cloud/relay-config.js';
import { sha256Hex, toHex } from '../../sim/relay-proto.js';
import { genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { sha256 } from '../src/sha256.js';
import { connected } from './client.js';
import { codec } from './codec-node.js';
import { fillShelf } from './fill.mjs';

const args = process.argv.slice(2), of = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d), here = path.dirname(fileURLToPath(import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), MB = (n) => Math.round(n / 1e5) / 10;
const { putOf, dearRow } = await import('../test/shelf-lib.js'), { markOf } = await import('../test/keepers-bench.js'), { playedWorld } = await import('../test/shelf-world.mjs');

/** The isolate's memory, by its inspector: live after a collection, and what it held just before it. */
async function memory(port) {
  let ws = null; for (let k = 0; k < 40 && ws === null; k++) { try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const w = new Ws(list[0].webSocketDebuggerUrl); await new Promise((ok, no) => { w.once('open', ok); w.once('error', no); }); ws = w; } catch { await sleep(250); } }
  if (ws === null) return null;
  let n = 0; const asked = new Map(); ws.on('message', (d) => { const m = JSON.parse(d); asked.get(m.id)?.(m.result ?? {}); asked.delete(m.id); }); const ask = (method) => new Promise((r) => { asked.set(++n, r); ws.send(JSON.stringify({ id: n, method })); }), sum = (u) => (u.usedSize ?? 0) + (u.backingStorageSize ?? 0);
  return { close: () => ws.terminate(), look: async () => { const with_ = sum(await ask('Runtime.getHeapUsage')); await ask('HeapProfiler.collectGarbage'); return { live: sum(await ask('Runtime.getHeapUsage')), with: with_ }; } };
}
/** A World of a kind: {W: {genesis, gh}, texts: its blocks from block 1 or from the copy on, base: the height before the first, copy, founder}. */
async function made(kind) {
  if (kind === 'long' || kind === 'fuel') { const r = await dearRow({ blocks: 180, crypto: ed25519, [kind]: 120, t0: Date.now() - 1800000 }), m = await markOf(r.W.founder, r.W.gh, 60, r.node.hashAt(60)); return { W: r.W, copy: null, founder: r.W.founder, lander: r.W.people[1], marks: [{ land: m.land, sig: m.sig }], texts: r.texts }; }
  const w = await playedWorld({ blocks: 180, kind, real: Date.now() - 1800000 }); return { W: { genesis: w.genesis, gh: genesisHash(w.genesis) }, copy: w.copy, founder: await ed25519.signer(sha256('founder')), from: w.from, lander: w.people[0], texts: [...Array(w.from - 1).fill(null), w.copy.block, ...w.texts] };
}
async function measured(kind) {
  const X = await made(kind), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-shelf-measure-')), file = path.join(tmp, 'genesis.js'), inspector = await freePort(); let port = inspector; while (port === inspector) port = await freePort(); fs.writeFileSync(file, 'export const GENESIS = ' + JSON.stringify(X.W.genesis) + ';\n');
  const dev = await startCloudDev({ port, worker: { alias: { 'erafaber-chain-genesis': file }, config: path.join(here, 'wrangler.jsonc'), inspector } }), url = dev.url.replace('http:', 'ws:') + RELAY_PATH, links = []; let mem = null;
  const link = async (signer, more = {}) => { const l = connected({ codec, node: () => ({ genesisHash: X.W.gh }), signer, url, ...more }); links.push(l); for (let k = 0; k < 200; k++) { try { await l.shelf.read(); return l; } catch { await sleep(50); } } throw new Error('no answer'); };
  try {
    const F = await link(X.founder), A = await link(X.lander); mem = await memory(inspector); let base = 60;
    if (X.copy === null) { const r = await F.shelf.give({ ...putOf(X.W, X.texts, 0, 60), marks: X.marks }); if (r.why !== undefined) throw new Error(r.why); } else { base = X.from; const r = await fillShelf({ copy: X.copy, genesis: X.W.genesis, shelf: F.shelf, signer: X.founder }); if (r.why !== undefined) throw new Error(r.why); }
    // a player's messages, there and back, all along
    const priv = globalThis.crypto.getRandomValues(new Uint8Array(32)), tp = toHex(schnorr.getPublicKey(priv)), sent = new Map(), late = []; const P = await link(X.lander, { other: (t) => { const m = JSON.parse(t); if (m[0] === 'EVENT') { late.push(performance.now() - sent.get(m[2].id)); sent.delete(m[2].id); } } }); P.send(JSON.stringify(['REQ', 'x', { authors: [tp], kinds: [25910] }]));
    const event = async (n) => { const e = { content: 'n' + n, created_at: Math.floor(Date.now() / 1000), kind: 25910, pubkey: tp, tags: [['r', 'a'.repeat(64)]] }; e.id = await sha256Hex(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])); e.sig = toHex(await schnorr.signAsync(Uint8Array.from(e.id.match(/../g), (x) => parseInt(x, 16)), priv)); return e; };
    const under = async (fn, look) => { let done = false, n = 0, live = 0, most = 0; late.length = 0; const at = performance.now(), p = fn().then((r) => { done = true; return { ms: performance.now() - at, r }; }), pings = (async () => { while (!done) { const e = await event(kind + base + look + ++n); sent.set(e.id, performance.now()); P.send(JSON.stringify(['EVENT', e])); await sleep(60); } })(), looks = (async () => { while (look && !done) { const m = await mem.look(); live = Math.max(live, m.live); most = Math.max(most, m.with); await sleep(150); } })(); const x = await p; await Promise.all([pings, looks]); await sleep(200); return { ...x, late: Math.max(0, ...late), live, most, unanswered: sent.size }; };
    const rest = mem === null ? null : await mem.look(); const out = { kind, rest: rest && MB(rest.live) };
    for (const [blocks, look] of [[60, false], [60, true]]) {
      const p = putOf(X.W, X.texts, base, base + blocks), chars = p.texts.reduce((n, t) => n + t.length, 0), x = await under(() => A.shelf.give(p), look && mem !== null); if (x.r.why !== undefined) throw new Error(kind + ': ' + x.r.why); base += blocks;
      if (look) Object.assign(out, { heldMost: MB(x.live), withGarbage: MB(x.most) }); else Object.assign(out, { blockMs: Math.round(x.ms / blocks), blocks, chars, slowestMessage: Math.round(x.late), wholeMs: Math.round(x.ms) });
    }
    const t = performance.now(), c = await A.shelf.last(); out.lastCopy = { bytes: c.body.length, ms: Math.round(performance.now() - t) }; return out;
  } finally { mem?.close(); for (const l of links) l.close(); await dev.close(); fs.rmSync(tmp, { force: true, recursive: true }); }
}

/** What a day of a World of so many lands costs, from twenty minutes of it in simulated time after its first five. */
async function day(lands) {
  await import('../test/shelf-sim.js'); const { Sim } = await import('../test/keepers-sim.js'), S = await new Sim({ every: 8000, seed: 'day ' + lands, shelf: 'runs' }).found(lands); for (let i = 0; i < lands; i++) await S.join(i);
  let calls = 0, steps = 0, writes = 0, asked = 0; for (const k of ['open', 'begin', 'give', 'drop', 'step', 'marks', 'fill']) { const f = S.shelf.back[k]; S.shelf.back[k] = (...a) => { calls++; if (k === 'step') steps++; return f(...a); }; }
  const put = S.shelf.storage.put.bind(S.shelf.storage), del = S.shelf.storage.delete.bind(S.shelf.storage); S.shelf.storage.put = (...a) => { writes++; return put(...a); }; S.shelf.storage.delete = (...a) => { writes++; return del(...a); };
  const guest = S.shelf.desk.guest.bind(S.shelf.desk); S.shelf.desk.guest = (...a) => { const g = guest(...a); return { ...g, hear: (t) => { asked++; return g.hear(t); } }; };
  // (whoever joined before asked nothing yet: the clock did not move; a message to all is one that comes to the relay)
  let said = 0; const send = S.send.bind(S); S.send = (...x) => { said++; return send(...x); };
  await S.run(300000); const was = { asked, calls, steps, took: S.shelf.desk.stats.took, said, writes }, MIN = 20; await S.run(MIN * 60000); const a = (n) => Math.round((n * 1440) / MIN);
  return { lands, copies: a(S.shelf.desk.stats.took - was.took), objectCalls: a(calls - was.calls), playersMessages: a(said - was.said), rowsWritten: a(writes - was.writes), shelfMessages: a(asked - was.asked), requests: a(calls - was.calls + (asked - was.asked + said - was.said) / 20) };
}

if (args.includes('--day')) for (const n of [1, 10, 24]) console.log(JSON.stringify(await day(n)));
else for (const kind of of('--cases', 'quiet,work,busy,long,fuel').split(',')) console.log(JSON.stringify(await measured(kind)));
