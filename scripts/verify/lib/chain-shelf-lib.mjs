// What scenarios/chain-shelf.mjs needs: a World whose blocks were written beforehand and the lies told on it, the local Worker of blockchain/relay/ started, killed and stopped by PID, somebody who speaks to its shelf by the
// messages of blockchain/relay/wire.js (written here from that description, not relay/client.js, so that it can say what an honest client never would), and players who live on it with the real driver in real time.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { schnorr } from '@noble/secp256k1';
import { startCloudDev } from '../../../cloud/dev.mjs';
import { RELAY_PATH } from '../../../cloud/relay-config.js';
import { sha256Hex, toHex } from '../../../sim/relay-proto.js';
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { blockHash, readBlock, signOrder } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { Keeper } from '../../../blockchain/src/keeper.js';
import { KKEY } from '../../../blockchain/src/keepers.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { MemoryStorage, Node } from '../../../blockchain/src/node.js';
import { seed as program } from '../../../blockchain/src/registry.js';
import { StateStore } from '../../../blockchain/src/state-store.js';
import { connected } from '../../../blockchain/relay/client.js';
import { codec } from '../../../blockchain/relay/codec-node.js';
import { putText } from '../../../blockchain/relay/wire.js';
import { KEEPERS_AT, Lands9, forged, markOf, order, person, registerGenesis, registerSeed } from '../../../blockchain/test/keepers-bench.js';
import { sleep } from './check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PIECE = 49152;          // bytes of a piece (relay/bounds.js; the wire's own number)
export const hashOf = (text) => blockHash(readBlock(text, 9).block);
export const digestOf = (state) => StateStore.fromPairs(parseCanon(state)).digest();
/** Waits until fn() gives something, `most` ms at most: that, or null. */
export async function until(fn, most, every = 25) { const end = Date.now() + most; for (;;) { const x = await fn(); if (x) return x; if (Date.now() > end) return null; await sleep(every); } }

// ---------------------------------------------------------------- the World

/** Programs whose orders burn all the fuel their budget of a block has: this many in one block are as dear as a block may be. */
const OVENS = Array.from({ length: 48 }, (_, i) => 'oven' + String(i).padStart(2, '0'));
const oven = (name) => program(name, `// ${name}: nothing but work
entry fn burn(x) { let n = 0; let s = 0; while fuel() > 3000 { n = n + 1; s = (s * 31 + n) % 1000003; } return s; }
fn main(x) { return 0; }
`, {}, 6);
/**
 * Four lands (the genesis's author's is people[0]) on a World begun at t0, `blocks` blocks of `orders` orders each, a second apart; those of the heights `dear` hold orders that burn all the fuel of a block instead.
 * texts[h - 1]: block h; points: height -> the state there; nodes: one a land, at the last block; fuel: of the dearest block.
 */
export async function makeWorld({ blocks, dear, orders, t0 }) {
  const crypto = ed25519, people = [await person('founder', crypto), ...await Promise.all([0, 1, 2].map((i) => person(i, crypto)))], W = new Lands9(crypto, registerGenesis(people[0].pub, { seeds: [...OVENS.map(oven), registerSeed()], t0 }), people, people[0]);
  W.texts = []; W.points = new Map(); W.seqs = people.map(() => 1);
  W.nodes = await Promise.all(people.map((signer) => Node.create({ clock: Date.now, crypto, genesis: W.genesis, signer, storage: new MemoryStorage() }))); W.gh = W.nodes[0].genesisHash;
  for (let i = 0; i < people.length; i++) await give(W, i, 'claim');
  await writeNext(W, 1);
  while (W.texts.length < blocks) {
    if (dear.includes(W.texts.length + 1)) for (const name of OVENS) await give(W, 0, 'burn', 0, 'chain.' + name); else for (let k = 0; k < orders; k++) await give(W, k % people.length, 'add', 1);
    await writeNext(W, W.nodes[0].last.at + 1);
  }
  W.fuel = Math.max(...W.texts.map((t) => readBlock(t, 9).block.fuel)); return W;
}
async function give(W, i, entry, x = 0, of = 'chain.register') { const o = await signOrder(W.people[i], W.gh, W.seqs[i]++, { entry, input: JSON.stringify(x), kind: 'call', program: of }); for (const n of W.nodes) { const r = await n.submit(o); if (!r.ok) throw new Error('an order is refused: ' + JSON.stringify(r)); } }
/** The land whose turn it is writes the next block, at the second `at`; every node takes it. */
async function writeNext(W, at) {
  const first = W.texts.length === 0 ? 0 : W.people.map((p, i) => [W.nodes[0].waitOf(p.pub) ?? Infinity, i]).sort((a, b) => a[0] - b[0])[0][1], r = await W.nodes[first].author({ at });
  if (!r.ok) throw new Error('block ' + (W.texts.length + 1) + ' is not written: ' + JSON.stringify(r));
  for (const n of W.nodes) if (n !== W.nodes[first]) { const g = await n.receive(r.text); if (!g.ok) throw new Error('block ' + r.height + ' is refused: ' + JSON.stringify(g)); }
  W.texts.push(r.text);
  if (r.height % KEEPERS.point === 0) W.points.set(r.height, (await W.nodes[0].copy(r.height)).state);
}
/** `n` more blocks, the last in the World's second that is now, by orders of the lands `who` alone. */
export async function goOn(W, n, who) { for (let k = n - 1; k >= 0; k--) { for (const i of who) await give(W, i, 'add', 1); await writeNext(W, Math.floor((Date.now() - W.genesis.t0) / 1000) - k); } }
/** Who judges a lie here: a node of nobody's (or of `signer`) on the true blocks up to `height`, begun at the point below it. */
export async function nodeAt(W, height, signer) {
  const n = await Node.create({ clock: Date.now, crypto: ed25519, genesis: W.genesis, ...(signer ? { signer } : {}) }), point = height - (height % KEEPERS.point), c = await n.copyOf({ block: W.texts[point - 1], marks: [], state: W.points.get(point) });
  if (!c.ok) throw new Error(JSON.stringify(c)); await n.takeCopy(c); await n.settle({ hash: c.hash, height: c.height });
  for (const t of W.texts.slice(point, height)) { const r = await n.receive(t); if (!r.ok) throw new Error(JSON.stringify(r)); }
  return n;
}

/** What a put says: the blocks after `from` up to `height`; last: another text in the last one's place; texts: others altogether. */
export function putOf(W, from, height, { last = null, marks = [], texts = W.texts } = {}) {
  const list = [...texts.slice(from, height - 1), last ?? texts[height - 1]], b = readBlock(list.at(-1), 9).block;
  return { block: b, from: from === 0 ? [0, W.gh] : [from, hashOf(W.texts[from - 1])], hash: blockHash(b), marks, texts: list };
}
export const markFor = async (W, i, height, hash) => { const { land, sig } = await markOf(W.people[i], W.gh, height, hash); return { land, sig }; };

/** Block `height` with an order changed by the block's own writer, who signs it anew. */
export async function orderChanged(W, height) {
  const text = W.texts[height - 1], who = W.people.find((p) => p.pub === readBlock(text, 9).block.author);
  return forged(text, (b) => ({ orders: b.orders.map((o, i) => (i === 0 ? { ...o, input: '7' } : o)) }), who);
}
/** Block `height` by a land that is not first in the turns, as it could write it after the silence, but a second after the block before: nothing else in it is wrong, its state is the one such a block has. {fair: at its time, text} */
export async function outOfTurn(W, height) {
  const n = await nodeAt(W, height - 1), late = W.people.find((p) => n.waitOf(p.pub) > 1), mine = await nodeAt(W, height - 1, late), wait = mine.waitOf(late.pub), fair = await mine.author({ at: mine.last.at + wait });
  if (!fair.ok) throw new Error('out of turn: ' + JSON.stringify(fair));
  const at = mine.last.at - wait + 1, state = parseCanon((await mine.copy(height)).state).map(([k, v]) => [k, k === KKEY.now ? canon({ at, by: late.pub }) : v]);
  return { by: late, fair: fair.text, text: await forged(fair.text, () => ({ at, state: StateStore.fromPairs(state).digest() }), late), wait };
}
/** Block `height` as a key without a land may write it when nobody else does, and the same with a state in which that key alone holds a land. */
export async function nightLie(W, height, who) {
  const mine = await nodeAt(W, height - 1, who), wait = mine.waitOf(who.pub), fair = await mine.author({ at: mine.last.at + wait });
  if (!fair.ok) throw new Error('at night: ' + JSON.stringify(fair));
  const state = [...parseCanon((await mine.copy(height)).state).filter(([k]) => !k.startsWith(KEEPERS_AT)), [KEEPERS_AT + who.pub, '1']].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return { fair: fair.text, state: canon(state), text: await forged(fair.text, () => ({ state: StateStore.fromPairs(state).digest() }), who), wait };
}
/** Block `height` longer than a block may be, by two orders within their own bound; short: the same with one of them, which reads. */
export async function tooLong(W, height, who) {
  const note = (seq) => order(who, W.gh, seq, 'note', 'n'.repeat(140000)), two = [await note(1), await note(2)], text = W.texts[height - 1], made = (orders) => forged(text, (b) => ({ orders, receipts: orders.map(() => b.receipts[0]) }), who);
  return { long: await made(two), short: await made(two.slice(0, 1)) };
}
/** Another World's beginning from the same genesis: the author's alone, 60 blocks. */
export async function otherBeginning(W) {
  const n = await Node.create({ crypto: ed25519, genesis: W.genesis, signer: W.people[0] }), texts = []; await n.submit(await order(W.people[0], W.gh, 1, 'claim'));
  while (texts.length < KEEPERS.point) { const r = await n.author(texts.length === 0 ? {} : { at: n.last.at + 1 }); if (!r.ok) throw new Error(JSON.stringify(r)); texts.push(r.text); }
  return texts;
}

// ---------------------------------------------------------------- the Worker

const processes = () => execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,comm='], { encoding: 'utf8' }).trim().split('\n').map((l) => { const [pid, ppid, rss, ...comm] = l.trim().split(/\s+/); return { comm: comm.join(' '), pid: +pid, ppid: +ppid, rss: +rss }; });
function family(root) { const all = processes(), out = all.filter((p) => p.pid === root); for (let i = 0; i < out.length; i++) out.push(...all.filter((p) => p.ppid === out[i].pid)); return out; }
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export class Workers {
  up = new Set(); left = [];
  constructor(tmp, genesis) { this.file = path.join(tmp, 'genesis.js'); this.tmp = tmp; fs.writeFileSync(this.file, 'export const GENESIS = ' + JSON.stringify(genesis) + ';\n'); }
  /** The Worker on the storage folder `name`, kept when it stops. */
  async start(name) {
    const from = Date.now(), dev = await startCloudDev({ worker: { alias: { 'erafaber-chain-genesis': this.file }, config: path.join(ROOT, 'blockchain/relay/wrangler.jsonc'), state: path.join(this.tmp, name) } });
    const w = { dev, http: dev.url + RELAY_PATH, ms: Date.now() - from, pids: family(dev.pid).map((p) => p.pid), url: dev.url.replace('http:', 'ws:') + RELAY_PATH }; this.up.add(w); return w;
  }
  /** Bytes in memory of its engine (workerd). */
  memory(w) { return family(w.dev.pid).filter((p) => /workerd/.test(p.comm)).reduce((n, p) => n + p.rss * 1024, 0); }
  /** All its processes, each by its PID, with no word before: what was in memory is gone. */
  async kill(w) {
    this.up.delete(w); const pids = [...new Set([...w.pids, ...family(w.dev.pid).map((p) => p.pid)])];
    for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone already */ } }
    if (!(await until(() => !pids.some(alive), 10000))) this.left.push(...pids.filter(alive));
    return pids.length;
  }
  async close() { for (const w of [...this.up]) await this.kill(w); }
}

// ---------------------------------------------------------------- who speaks to the shelf

export class Asker {
  #n = 0; #open = new Map(); players = () => {};
  /** signer: who puts. */
  static async to(url, signer, gh) {
    const a = new Asker(); a.signer = signer; a.gh = gh; a.ws = new WebSocket(url);
    a.ws.addEventListener('message', (e) => a.#hear(e.data)); a.ws.addEventListener('close', () => { for (const x of a.#open.values()) x.done({ why: 'closed' }); a.#open.clear(); });
    await new Promise((done, fail) => { a.ws.addEventListener('open', done, { once: true }); a.ws.addEventListener('error', () => fail(new Error('no connection to ' + url)), { once: true }); }); return a;
  }
  close() { this.ws.close(); }
  #hear(text) {
    const m = JSON.parse(text), x = this.#open.get(m[1]);
    if (/^[A-Z]/.test(m[0])) { this.players(m); return; }
    if (x === undefined) return;
    const end = (v) => { this.#open.delete(m[1]); x.done(v); };
    if (m[0] === 'line') end({ why: '', ...m[2] }); else if (m[0] === 'no') end({ ...m[3], why: m[2] }); else if (m[0] === 'gone') end(null);
    else if (m[0] === 'go') {
      const n = Math.ceil(x.body.length / PIECE); for (let i = m[2]; i < Math.min(n, m[2] + m[3]); i++) this.ws.send(JSON.stringify(['piece', m[1], i, Buffer.from(x.body.subarray(i * PIECE, (i + 1) * PIECE)).toString('base64')])); if (m[2] + m[3] >= n) x.sent();
    } else if (m[0] === 'part') {
      if (m[2] === 0) x.marks = m[5]; x.parts.push(Buffer.from(m[4], 'base64'));
      if (x.parts.length === m[3]) end({ body: Buffer.concat(x.parts), marks: x.marks }); else if (x.parts.length % 2 === 0) this.ws.send(JSON.stringify(['get', m[1], x.hash, x.parts.length, 2]));
    }
  }
  /** answer: a promise of {why: '' or the reason, line, nonce, number, second}; sent: of the moment its last piece went. */
  #ask(what, x, more = {}) { const id = ++this.#n; let sent; const all = new Promise((r) => { sent = r; }), answer = new Promise((done) => { this.#open.set(id, { done, parts: [], sent, ...more }); this.ws.send(JSON.stringify([what, id, ...x])); }); return { answer, sent: all }; }
  read() { return this.#ask('read', []).answer; }
  /** The last copy {block, marks, state}, or null. */
  async get(hash) { const x = await this.#ask('get', [hash, 0, 2], { hash }).answer; if (x === null || x.body === undefined) return null; const t = inflateRawSync(x.body).toString('latin1'), cut = t.indexOf('\n'); return { block: t.slice(0, cut), marks: x.marks, state: t.slice(cut + 1) }; }
  /** Puts it: groups of 20 blocks. body, groups: what is said and sent instead. {answer, sent} */
  async putting(p, { body = null, groups = null } = {}) {
    const rows = [], said = []; for (let i = 0; i < p.texts.length; i += 20) { const t = p.texts.slice(i, i + 20).join('\n'), x = deflateRawSync(Buffer.from(t, 'latin1')); rows.push(x); said.push([Math.min(20, p.texts.length - i), t.length, x.length]); }
    const of = groups ?? said, { nonce } = await this.read(), b = p.block, head = { at: b.at, by: this.signer.pub, chars: of.reduce((n, g) => n + g[1], 0), from: p.from, groups: of, hash: p.hash, height: b.height, marks: p.marks, nonce, writer: b.author, written: b.sig };
    return this.#ask('put', [head, await this.signer.sign(putText(this.gh, head))], { body: body ?? Buffer.concat(rows) });
  }
  async put(p, more) { return (await this.putting(p, more)).answer; }
  fill(statement, sig, body) { return this.#ask('fill', [statement, sig, { bytes: body.length }], { body }).answer; }
}

/** A player's messages over two connections: ping() sends one on the first and gives the ms until the second has it. */
export async function players(url, signer, gh) {
  const priv = crypto.getRandomValues(new Uint8Array(32)), pubkey = toHex(schnorr.getPublicKey(priv)), from = await Asker.to(url, signer, gh), to = await Asker.to(url, signer, gh), got = new Map(); let n = 0;
  to.players = (m) => { if (m[0] === 'EVENT') got.get(m[2].id)?.(performance.now()); };
  const heard = new Promise((r) => { const was = to.players; to.players = (m) => { if (m[0] === 'EOSE') r(); was(m); }; }); to.ws.send(JSON.stringify(['REQ', 'x', { authors: [pubkey], kinds: [25910] }])); await Promise.race([heard, sleep(2000)]);
  return {
    async ping() {
      const e = { content: 'message ' + ++n, created_at: Math.floor(Date.now() / 1000), kind: 25910, pubkey, tags: [['r', 'b'.repeat(64)]] }; e.id = await sha256Hex(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])); e.sig = toHex(await schnorr.signAsync(Uint8Array.from(Buffer.from(e.id, 'hex')), priv));
      const at = performance.now(), back = new Promise((r) => { got.set(e.id, r); }); from.ws.send(JSON.stringify(['EVENT', e])); const t = await Promise.race([back, sleep(10000).then(() => null)]); got.delete(e.id); return t === null ? Infinity : t - at;
    },
    close() { from.close(); to.close(); },
  };
}

// ---------------------------------------------------------------- who lives on it

/** Lands with the real driver, the computer's clock and timers, the shelf over a WebSocket of their own (relay/client.js); what they say to one another goes by hand, a millisecond on the way. */
export class Table {
  at = new Map();
  constructor(W, url) { this.W = W; this.url = url; }
  /** node: one that holds the World's blocks, or none: a computer that has the genesis alone. alone: nothing passes between it and the others. */
  async sit(i, { alone = false, node = null } = {}) {
    const { W } = this, land = W.people[i], x = { alone, i, tells: [] }, storage = new MemoryStorage(); x.node = node ?? await Node.create({ clock: Date.now, crypto: ed25519, genesis: W.genesis, signer: land, storage });
    x.link = connected({ codec, node: () => x.node, signer: land, url: this.url });
    x.keeper = new Keeper({ clock: Date.now, land, link: { send: (to, text) => { for (const y of this.at.values()) if (y !== x && !x.alone && !y.alone && (to === null || W.people[y.i].pub === to)) setTimeout(() => y.keeper.take(land.pub, text), 1); } }, node: x.node, random: Math.random, shelf: x.link.shelf, storage, tell: (e) => x.tells.push(e), timers: { clearTimeout, setTimeout } });
    this.at.set(i, x); x.keeper.start(); return x;
  }
  close() { for (const x of this.at.values()) { x.keeper.stop(); x.link.close(); } this.at.clear(); }
}
