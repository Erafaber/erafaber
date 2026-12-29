// Who means harm to the World of `chain-world`, and one who only looks: a process of its own, outside every browser, at addresses of its own (127.0.0.x: the relay counts by address, and the players' is 127.0.0.1).
//   node chain-world-strangers.mjs WORLD.json URL ANA(her public key) BITS      by messages of its parent: {do: 'watch'}, {do: 'flood'}, {do: 'stop'}, {do: 'blocks'}; each answered with {done, ...}
//   watch    an honest node without a land, the page's own modules in Node: it takes every block and compares the state's digest with its own before it keeps it. blocks: height -> [hash, digest] of what it holds
//   flood    KEYS keys without a land write into the World's rooms without pause: what is no message, heads that are none, orders and blocks that are false, lies about who is who, words as if a land spoke; one more connection sends what the relay has to refuse,
//            opened again whenever the relay closes it; and one puts false copies on the shelf: true blocks and a last one that is changed
import fs from 'node:fs';
import { createPrivateKey, sign as signBytes } from 'node:crypto';
import WS from 'ws';
import { sharedRooms } from '../../../client/relay-link.js';
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { blockHash } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { codec } from '../../../blockchain/relay/codec-node.js';
import { roomsOf, toBase64 } from '../../../blockchain/relay/wire.js';
import { MemoryStorage } from '../../../blockchain/src/node.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { hereText } from '../../../blockchain/tab/players.js';
import { openWorld } from '../../../blockchain/tab/world.js';
import { Asker, until } from './chain-shelf-lib.mjs';
import { sleep } from './check.mjs';

const KEYS = 4, PAUSE = 250, JUNK_PAUSE = 100, JUNK = 12, COPY_PAUSE = 200, EARLY = 15; // ms, ms, messages, ms; one lie of that many rounds is of a height at which no copy is taken
const [file, url, ana, bits] = process.argv.slice(2), pin = JSON.parse(fs.readFileSync(file, 'utf8')), rooms = roomsOf(pin.genesis);
const hex = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');
/** A WebSocket from an address of this computer that is not the players'. */
const from = (address) => class extends WS { constructor(to) { super(to, [], { localAddress: address }); this.on('error', () => {}); } };
async function key() {
  const seed = hex(32), k = createPrivateKey({ format: 'der', key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seed, 'hex')]), type: 'pkcs8' });
  return { rooms: sharedRooms({ limits: { workBits: Number(bits) }, sign: async (_, bytes) => signBytes(null, bytes, k).toString('hex') }), signer: await ed25519.signer(seed) };
}

const out = { connections: 0, copies: [], errors: [], heard: 0, junk: 0, sent: 0 }; let watcher = null, over = false; const ends = [];

async function watch() {
  const k = await key();
  watcher = await openWorld({ clock: () => Date.now(), codec, data: worldData(pin.build), log: (e) => out.errors.push(String(e?.message ?? e)), me: { pub: k.signer.pub, sign: (t) => k.signer.sign(t) }, post() {}, random: Math.random, seed: () => hex(32),
    shared: { pin, rooms: k.rooms, socket: { WebSocket: from('127.0.0.3'), url } }, stopwatch: () => performance.now(), storage: new MemoryStorage(), tell() {}, timers: { clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms) } });
  const node = () => watcher.node.last; if (!await until(() => node().height > 60 && watcher.player.keeper.info.phase === 'live', 40000)) throw new Error('the node that looks on is not in the World: ' + JSON.stringify(watcher.player.keeper.info));
}
async function blocks() { const { node } = watcher, all = {}; for (let h = node.head.height; h > 0 && h > node.head.height - 400; h--) { const t = await node.block(h); if (t === undefined) break; const b = parseCanon(t); all[h] = [blockHash(b), b.state]; } return all; }

async function flooder(i) {
  const { rooms: make, signer } = await key(), R = await make({ genesis: pin.genesis, me: { pub: signer.pub }, onChange() {}, onMessage: () => { out.heard++; }, secret: null, url, WebSocket: from('127.0.0.' + (10 + i)) }); ends.push(() => R.close());
  await R.join(rooms.open, { open: true }); await R.join(rooms.all, {}); await R.join(rooms.to(ana), { listen: false }); if (!await until(() => R.up, 10000)) throw new Error('a stranger is not let in');
  const bomb = 'z' + toBase64(await codec.pack('{"m":["' + '0'.repeat(3500000) + '"]}')), here = async (since) => [R.transport, since, await signer.sign(hereText(pin.genesis, signer.pub, R.transport, since))];
  for (let n = i; !over; n++) {
    const h = await here(Date.now()), top = watcher.node.last, false1 = { at: top.at + 1, by: signer.pub, hash: 'ab'.repeat(32), height: top.height + 1, prev: top.hash }, high = { at: 100, hash: 'ab'.repeat(32), height: 99999 };
    // a true block with another state, and one that names this key as its writer
    const x = { ...parseCanon(await watcher.node.block(top.height)) }; if (n % 2 === 0) x.state = 'ab'.repeat(32); else x.author = signer.pub; const line = { at: x.at, by: x.author, hash: blockHash(x), height: x.height, prev: x.prev };
    const say = [{ here: h, m: ['hi\n' + canon(high)] }, { chat: ['STRANGER WORDS'], here: h }, { here: h, m: ['block\n' + canon(line) + '\n' + canon(x)] }, { ask: 1, head: [100, 'cd'.repeat(32), 99999], here: h }, { here: h, m: ['block\n' + canon(false1) + '\n{"a":1}'] }, bomb,
      { here: h, to: [[ana, 'ask\n' + canon({ from: [[0, pin.genesis]], id: n }), true]] }, { here: h, list: [[ana, 'ee'.repeat(32), Date.now() + 9e6, 'aa'.repeat(64)]] }, { here: h, m: ['order\n' + 'x'.repeat(3000)] }, 'a{"here":', { here: [R.transport, 1e15, h[2]], m: Array(300).fill('head\n{}') }][n % 11];
    try { await R.send([rooms.open, rooms.open, rooms.all, rooms.to(ana)][n % 4], typeof say === 'string' ? say : 'a' + JSON.stringify(say)); out.sent++; } catch { /* the link itself keeps to a pace */ }
    await sleep(PAUSE);
  }
}
/** What is no message of anybody's, JUNK at a time, on a connection that the relay closes sooner or later. */
async function junk() {
  const Far = from('127.0.0.9');
  while (!over) {
    const ws = new Far(url); await new Promise((r) => { ws.once('open', r); ws.once('close', r); }); out.connections++;
    for (let n = 0; ws.readyState === 1 && !over; n++) {
      for (let k = 0; k < JUNK; k++) { const e = { content: 'z'.repeat(2000), created_at: Math.floor(Date.now() / 1000), id: hex(32), kind: 25910, pubkey: hex(32), sig: hex(64), tags: [['r', hex(32)]] }; ws.send([JSON.stringify(['EVENT', e]), JSON.stringify(['put', n, { at: 1 }, 'x']), '["read"', JSON.stringify(['get', k, hex(32), 0, 2])][k % 4]); out.junk++; }
      await sleep(JUNK_PAUSE);
    }
    ws.terminate(); await sleep(500);
  }
}
/** True blocks and a last one that is not, put as a copy: at the height it is at, and at the World's next point as soon as that is there. */
async function falseCopies() {
  globalThis.WebSocket = from('127.0.0.8'); const { signer } = await key(); let a = null; ends.push(() => a?.close());
  for (let n = 0; !over; n++) {
    if (a === null || a.ws.readyState !== 1) a = await Asker.to(url, signer, pin.genesis);
    const { line } = await a.read(), [last] = line ?? [], { node } = watcher; if (last === undefined) throw new Error('the shelf is empty');
    const point = last.height + 60, there = node.last.height >= point, to = there ? point : node.last.height, texts = []; if (!there && n % EARLY > 0) { await sleep(COPY_PAUSE); continue; } for (let h = last.height + 1; h <= to; h++) texts.push(await node.block(h));
    if (texts.length > 0 && !texts.includes(undefined)) {
      const x = { ...parseCanon(texts.at(-1)) }; if (n % 3 === 0) x.state = 'ab'.repeat(32); else if (n % 3 === 1) x.author = signer.pub; else x.at += 5;
      const r = await Promise.race([a.put({ block: x, from: [last.height, last.hash], hash: blockHash(x), marks: [], texts: [...texts.slice(0, -1), canon(x)] }), sleep(12000).then(() => ({ why: 'no answer yet' }))]);
      out.copies.push([to % 60 === 0, r.why, (r.line ?? []).some((e) => e.hash === blockHash(x))]);
    }
    await sleep(COPY_PAUSE);
  }
}

process.on('message', async (m) => {
  const done = (x = {}) => process.send({ done: m.do, ...x });
  try {
    if (m.do === 'watch') { await watch(); done(); } else if (m.do === 'blocks') done({ blocks: await blocks() });
    else if (m.do === 'flood') { const failed = (e) => out.errors.push(String(e?.stack ?? e)); for (let i = 0; i < KEYS; i++) flooder(i).catch(failed); junk().catch(failed); falseCopies().catch(failed); await until(() => out.sent >= KEYS && out.junk > 0, 10000); done(); } else if (m.do === 'stop') { over = true; await sleep(300); for (const f of ends) f(); done({ out }); }
  } catch (e) { process.send({ done: m.do, error: String(e?.stack ?? e) }); }
});
process.on('disconnect', () => process.exit(0));
