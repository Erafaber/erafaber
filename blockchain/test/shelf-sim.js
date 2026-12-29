// The relay's shelf, which runs the blocks (blockchain/relay/; blockchain/CONTRACT.md, "Row 12c5a"), in simulated time (keepers-sim.js). Whoever imports this has it as the shelf of every simulation that does not say which; with ERAFABER_SHELF=counts it stays the one that
// counts marks. For Node alone: keepers-sim.js by itself also runs in a browser (keepers-engines.mjs, the scenario chain-keepers).
import { canon, parseCanon } from '../src/canon.js';
import { blockHash, genesisHash, readBlock } from '../src/chain.js';
import { Back } from '../relay/back.js';
import { SocketShelf } from '../relay/client.js';
import { codec } from '../relay/codec-node.js';
import { Desk } from '../relay/desk.js';
import { SHELF, SHELVES, Shelf, Store, settle } from './keepers-sim.js';
import { quickCrypto, quickSig } from './keepers-bench.js';

/**
 * The relay's shelf (blockchain/relay/), which runs the blocks, in the place of the one that counts marks: the same to ask and to look at. The keepers ask it as they do over a socket (relay/client.js); a block takes `pace` ms to run, and its clock is `off` ms wrong. What give() is given, by whoever it is, is put as somebody would who
 * has every block that was ever sent: the copy's block, whoever wrote it signing the put, and the blocks under it as far as they are known (where one is not, a true one of that height stands in its place).
 */
export class RunShelf extends Shelf {
  pace = 20; off = 0; #hurry = 0; #paused = new Set(); #by = new Map(); #guests = new Map(); #tokens = 0;
  constructor(S, boot = false) { super(S, boot); this.storage = new Store(); if (!boot) this.storage.m.set('shelf', canon({ chain: genesisHash(S.W.genesis), kept: [], line: this.now.line, marks: [], number: 0 })); this.ready = this.open(); }
  /** The relay starts, on what its storage holds. */
  async open() {
    const { S } = this, clock = () => S.now + this.off, B = new Back({ clock, codec, crypto: quickCrypto, genesis: S.W.genesis, pause: () => (this.pace > 0 && this.#hurry === 0 ? new Promise((r) => { const go = () => { this.#paused.delete(go); r(); }; this.#paused.add(go); S.clock.add(go, this.pace); }) : null), storage: this.storage });
    const kept = async (r) => { if (r.line !== undefined && r.number !== undefined) { const copy = r.copy === undefined ? (r.marks === undefined || this.now.copy === null ? this.now.copy : { ...this.now.copy, marks: r.marks }) : r.copy === null ? null : await this.#unpacked(r.copy); if (r.took) this.took({ line: r.line }, this.#by.get(r.line[0].hash), r.why); this.now = { copy, line: r.line, number: r.number }; } return r; };
    this.back = Object.fromEntries(['open', 'begin', 'give', 'drop', 'step', 'marks', 'fill'].map((k) => [k, async (...a) => kept(await B[k](...a) ?? {})]));
    this.desk = new Desk({ back: this.back, clock, crypto: quickCrypto, genesis: S.W.genesis, random: S.rnd, timers: S.clock.timers, token: () => 'token ' + ++this.#tokens }); this.#guests.clear();
    await this.desk.open(); return this;
  }
  async #unpacked({ body, marks }) { const t = await codec.unpack(body, 1e9), n = t.indexOf('\n'); return { block: t.slice(0, n), marks, state: t.slice(n + 1) }; }
  empty() { this.storage.m.clear(); for (const c of this.clients ?? []) c.lost(); this.ready = this.open(); return this.ready; }
  /** A client of the desk with a connection of its own. */
  client(signer, node) {
    let guest = null, desk = null; const c = new SocketShelf({ codec, node, send: (text) => { this.ready.then(() => { if (desk !== this.desk) { desk = this.desk; guest = desk.guest((t) => c.hear(t)); } guest.hear(text); }); }, signer }); (this.clients ??= []).push(c); return c;
  }
  of(i, x = null, who = null) {
    const land = () => x ?? this.S.live.get(i), c = this.client(who ?? { get pub() { return land().pub; }, sign: async (t) => quickSig(land().pub, t) }, () => land().node), noted = async (copy) => { this.#by.set(blockHash(parseCanon(copy.block)), i); const r = await c.put(copy); if (r.why !== undefined) this.refused[r.why] = (this.refused[r.why] || 0) + 1; return { line: r.line, number: r.number, second: r.second, ...(r.why === undefined ? {} : { why: r.why }) }; };
    return { get: (h) => this.ask(i, () => c.get(h)), put: (copy) => this.ask(i, () => noted(copy), copy.block.length), read: () => this.ask(i, async () => { const r = await c.read(), was = this.before(); return was === null ? r : { line: was.line, number: was.number, second: r.second }; }), runs: true };
  }
  /** by: a word (a liar) or a land's number; who: the key that puts it, the writer of its block when it is not said. It answers in the instant it is given, whatever else is under way; 'waits' when its turn does not come in it. */
  async give(copy, by, who = null) {
    let said = null; const p = this.#give(copy, by, who).then((x) => { said = x; });
    this.#hurry++; for (const go of [...this.#paused]) go();
    try { do await Promise.race([settle(), p]); while (said === null && this.desk.info.waiting.some((j) => j.state !== 'waits')); } finally { this.#hurry--; }
    return said ?? { shelf: this.now, took: false, why: 'waits' };
  }
  async #give(copy, by, who) {
    await this.ready;
    const r = readBlock(copy.block, 9), no = (why) => { this.refused[why] = (this.refused[why] || 0) + 1; return { shelf: this.now, took: false, why }; };
    if (r.bad) return no('block');
    const { S } = this, b = r.block, hash = blockHash(b), pub = who ?? b.author, nodes = [...S.live.values(), ...S.liars.values(), ...S.closed].map((x) => x.node).filter((n) => n?.block !== undefined), { line } = this;
    if (line.some((e) => e.hash === hash)) { const c = this.client({ pub, sign: async (t) => quickSig(pub, t) }, () => nodes[0]), was = this.now.number + JSON.stringify(line); await c.put(copy); return { shelf: this.now, took: false, why: was === this.now.number + JSON.stringify(this.line) ? 'there already' : 'marks' }; }
    const texts = [copy.block]; let prev = b.prev, h = b.height - 1, from = null;
    const find = async () => { if (copy.chain?.[h - 1] !== undefined) return copy.chain[h - 1]; const known = S.guard ? S.guard.blocks.get(prev)?.text : undefined; if (typeof known === 'string') return known; for (const n of nodes) if (n.hashAt(h) === prev) { const t = await n.block(h); if (t !== undefined) return t; } return null; };
    for (; h >= 0 && b.height - h <= 130; h--) { const e = line.find((x) => x.hash === prev); if (e !== undefined || (line.length === 0 && h === 0)) { from = [h, prev]; break; } const t = await find(); if (t === null) break; texts.unshift(t); prev = readBlock(t, 9).block.prev; }
    if (from === null) { const e = line.find((x) => x.height < b.height && b.height - x.height <= 120) ?? line.at(-1); from = [e?.height ?? 0, e?.hash ?? S.W.gh]; while (texts.length > b.height - from[0]) texts.shift(); while (texts.length < b.height - from[0]) texts.unshift(copy.block); }
    this.#by.set(hash, by); const node = nodes[0] ?? { genesisHash: S.W.gh }, said = await this.client({ pub, sign: async (t) => quickSig(pub, t) }, () => node).give({ block: b, from, hash, marks: copy.marks, texts });
    return said.why === undefined && this.log.at(-1)?.hash === hash ? { shelf: this.now, took: true, why: this.log.at(-1).why } : no(said.why ?? 'line');
  }
}
SHELVES.runs = RunShelf; SHELF.kind = process.env.ERAFABER_SHELF ?? 'runs';
