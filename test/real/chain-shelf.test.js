// REAL test: the chain's relay on Cloudflare's local engine (blockchain/relay/worker.js; blockchain/CONTRACT.md, "Row 12c5a"): `wrangler dev --local` (cloud/dev.mjs), nothing sent to an account. A World is founded, copies are taken over WebSockets, a false one
// is refused, a node opens from the copy, the Worker is stopped and started on the same storage, and players' messages pass while a check runs. Run it when blockchain/relay/, cloud/worker.js or cloud/dev.mjs change (`npm run test:real`).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { schnorr } from '@noble/secp256k1';
import { startCloudDev } from '../../cloud/dev.mjs';
import { RELAY_PATH } from '../../cloud/relay-config.js';
import { MemoryStorage, Node } from '../../blockchain/src/node.js';
import { ed25519 } from '../../blockchain/src/crypto.js';
import { connected } from '../../blockchain/relay/client.js';
import { codec } from '../../blockchain/relay/codec-node.js';
import { fillShelf } from '../../blockchain/relay/fill.mjs';
import { forged, markOf, order } from '../../blockchain/test/keepers-bench.js';
import { founded, sleep, until } from '../../blockchain/test/shelf-live.js';
import { putOf } from '../../blockchain/test/shelf-lib.js';
import { sha256Hex, toHex } from '../../sim/relay-proto.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-relay-')), open = new Set();
after(async () => { for (const x of open) await x.close(); fs.rmSync(tmp, { force: true, recursive: true }); });
const start = async (genesis, state) => { const file = path.join(tmp, 'genesis.js'); fs.writeFileSync(file, 'export const GENESIS = ' + JSON.stringify(genesis) + ';\n'); const dev = await startCloudDev({ worker: { alias: { 'erafaber-chain-genesis': file }, config: path.join(HERE, '../../blockchain/relay/wrangler.jsonc'), state } }); open.add(dev); return dev; };
const stop = async (dev) => { await dev.close(); open.delete(dev); };

test('a World on the chain\'s relay: founded, copies taken, a false one refused, a new node from the copy, stopped and started, lost and filled again, and players\' messages while a check runs', { timeout: 110000 }, async (t) => {
  // a World that began ten minutes ago, all of whose blocks are written: 24 orders in each
  const W = await founded(3, { crypto: ed25519, t0: Date.now() - 900000 }), node = await Node.create({ crypto: ed25519, genesis: W.genesis }), nodes = await Promise.all(W.people.map((signer) => W.join(0, { signer }))), texts = [...W.first], seqs = W.people.map(() => 2); await node.receive(texts[0]);
  while (texts.length < 300) { for (let k = 0; k < 12; k++) { const i = k % 4, o = await order(W.people[i], W.gh, seqs[i]++, 'add', 1); for (const n of nodes) await n.submit(o); } const w = W.people.findIndex((p) => nodes[0].waitOf(p.pub) === 1), r = await nodes[w].author({ at: nodes[w].last.at + 1 }); assert.ok(r.ok, JSON.stringify(r)); for (const n of [...nodes.filter((_, i) => i !== w), node]) await n.receive(r.text); texts.push(r.text); }
  const state = path.join(tmp, 'state'); let dev = await start(W.genesis, state); const url = () => dev.url.replace('http:', 'ws:') + RELAY_PATH, links = new Set(), link = (signer, more = {}) => { const l = connected({ codec, node: () => node, signer, url: url(), ...more }); links.add(l); return l; }, ready = (l) => until('the shelf', () => l.shelf.read().catch(() => null));
  try {
    const [F, A, B] = [W.founder, W.people[1], W.people[2]].map((s) => link(s)); const begun = await ready(F); assert.deepEqual(begun.line, []); assert.ok(Math.abs(begun.second - (Date.now() - W.genesis.t0) / 1000) < 3); await ready(A); await ready(B);
    const { land, sig } = await markOf(W.founder, W.gh, 60, node.hashAt(60)), one = await F.shelf.give({ ...putOf(W, texts, 0, 60), marks: [{ land, sig }] }); assert.deepEqual([one.why, one.line.map((e) => e.height)], [undefined, [60]]);
    // a false one, that stands on the true blocks: refused; and its hash is remembered
    const last = await forged(texts[119], () => ({ state: 'e'.repeat(64) }), W.people[1]), lie = putOf(W, texts, 60, 120, { last }), said = await A.shelf.give(lie); assert.equal(said.why, 'false'); assert.deepEqual(said.line.map((e) => e.height), [60]); assert.equal((await B.shelf.give(lie)).why, 'false');
    // players' messages, on the connections of the shelf and on others, while a check runs
    const priv = crypto.getRandomValues(new Uint8Array(32)), tp = toHex(schnorr.getPublicKey(priv)), got = new Map(), P = link(W.people[3], { other: (x) => { const m = JSON.parse(x); if (m[0] === 'EVENT') got.set(m[2].id, performance.now()); } }), Q = link(W.people[3]); await ready(P); await ready(Q); P.send(JSON.stringify(['REQ', 'x', { authors: [tp], kinds: [25910] }]));
    const event = async (n) => { const e = { content: 'n' + n, created_at: Math.floor(Date.now() / 1000), kind: 25910, pubkey: tp, tags: [['r', 'a'.repeat(64)]] }; e.id = await sha256Hex(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])); e.sig = toHex(await schnorr.signAsync(Uint8Array.from(e.id.match(/../g), (x) => parseInt(x, 16)), priv)); return e; };
    let done = false; await sleep(200); const two = B.shelf.give(putOf(W, texts, 60, 120)).then((r) => { done = true; return r; }), late = []; let during = 0;
    for (let n = 0; n < 400 && (!done || n < 10); n++) { const e = await event(n), at = performance.now(); Q.send(JSON.stringify(['EVENT', e])); await until('a player\'s message', () => got.has(e.id), 5000); late.push(got.get(e.id) - at); if (!done) during++; }
    const r = await two; assert.deepEqual([r.why, r.line.map((e) => e.height)], [undefined, [120, 60]]); late.sort((a, b) => a - b); t.diagnostic(JSON.stringify({ during, messages: late.length, slowest: Math.round(late.at(-1)) })); assert.ok(during >= 1); assert.ok(late.at(-1) < 2000, String(late.at(-1)));
    // a new node, from the copy alone
    const copy = await A.shelf.get(node.hashAt(120)), n = await Node.create({ crypto: ed25519, genesis: W.genesis, storage: new MemoryStorage() }), c = await n.copyOf(copy); assert.ok(c.ok); await n.takeCopy(c); for (const x of texts.slice(120, 130)) assert.ok((await n.receive(x)).ok); assert.equal(n.head.hash, node.hashAt(130));
    // stopped and started: the same line, the same copy, and it goes on
    const { line, number } = await A.shelf.read(); for (const l of links) l.close(); links.clear(); await stop(dev); dev = await start(W.genesis, state); const C = link(W.people[2]), again = await ready(C); assert.deepEqual([again.line, again.number], [line, number]); assert.deepEqual(await C.shelf.get(node.hashAt(120)), copy);
    const three = await C.shelf.give(putOf(W, texts, 120, 180)); assert.deepEqual([three.why, three.line[0].height, three.number], [undefined, 180, number + 1]);
    // lost, some seconds after it began (a shelf's number is its clock's second, and one more for each write since), and filled by the statement of the genesis's author
    await until('a later second', () => Date.now() / 1000 > three.number + 1);
    for (const l of links) l.close(); links.clear(); await stop(dev); dev = await start(W.genesis, path.join(tmp, 'other')); const G = link(W.founder), empty = await ready(G); assert.deepEqual(empty.line, []); assert.ok(empty.number > three.number); const full = await node.copy(240);
    assert.match((await fillShelf({ copy: full, genesis: W.genesis, shelf: G.shelf, signer: W.people[1] })).why, /not that of the author/); const filled = await fillShelf({ copy: full, genesis: W.genesis, shelf: G.shelf, signer: W.founder }); assert.deepEqual([filled.why, filled.height], [undefined, 240]); assert.equal((await G.shelf.get(node.hashAt(240))).state, full.state);
    assert.equal((await G.shelf.give(putOf(W, texts, 240, 300))).line[0].height, 300);
  } finally { for (const l of links) l.close(); if (process.env.SHELF_LOG) t.diagnostic(dev.log().slice(-3000)); }
});

test('an entry with no genesis answers 503, and holds no World', { timeout: 60000 }, async () => { const dev = await start(null, path.join(tmp, 'none')); assert.equal((await fetch(dev.url + RELAY_PATH)).status, 503); await stop(dev); });
