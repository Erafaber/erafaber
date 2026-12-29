// The check (blockchain/CONTRACT.md, "Row 12c5a"): the blocks after a copy of the World, run by the chain's own rules from the state this shelf made or took itself. No state that anybody sends is read here. Plain ES module, no clock and no storage of its own.
//   const c = new Check({codec, crypto, genesis, head, groups, held})     head: a put's (wire.js); groups: its packed blocks; held: at most so many characters stay unpacked between looking and running
//   await c.look()        the next group is unpacked within its bound and its blocks are read: do they join the copy they say they go on from to the hash that was put? {done} or {bad, fault}
//   await c.open(from)    a node on the state of that copy: {block, state} as this shelf kept it, or null for the genesis
//   await c.run()         the next block is run, or its node begun again (`past`): {done} (true after the last), or {bad, fault, height}
//   await c.copy()        after the last: {at, hash, height, holders, names, state: its text, text: the block's, writer}
// fault: 'giver' when what was sent is not what the hash names (another may give the same copy whole), 'blocks' when the blocks under that hash are false: then the copy is, whoever gives it.
import { parseCanon } from '../src/canon.js';
import { blockHash, chainParams, genesisHash, readBlock } from '../src/chain.js';
import { KKEY } from '../src/keepers.js';
import { Node } from '../src/node.js';

/** Where the node of a check writes: nowhere, but for the moment in which it is begun again. */
class Nowhere {
  held = null;
  async delete(name) { this.held?.delete(name); }
  async get(name) { return this.held?.get(name); }
  async list(prefix) { return this.held === null ? [] : [...this.held.keys()].filter((x) => x.startsWith(prefix)); }
  async put(name, text) { if (!name.startsWith('block/')) this.held?.set(name, text); }
}

export class Check {
  #codec; #crypto; #genesis; #params; #head; #groups; #texts; #keep; #node = null; #last; #at; #looked = 0; #ran = 0; #group = null; #i = 0; #past; #storage = new Nowhere();
  constructor({ codec, crypto, genesis, groups, head, held = 0, past = Infinity }) {
    this.#past = past;
    this.#codec = codec; this.#crypto = crypto; this.#genesis = genesis; this.#params = chainParams(genesis); this.#head = head; this.#groups = groups;
    this.#keep = head.chars <= held; this.#texts = groups.map(() => null); this.#last = head.from[1]; this.#at = head.from[0];
  }
  began = 0; // times its node was begun again
  get ran() { return this.#ran; }
  async #unpack(k) {
    if (this.#texts[k] !== null) { const t = this.#texts[k]; this.#texts[k] = null; return t; }
    const [n, chars] = this.#head.groups[k], text = await this.#codec.unpack(this.#groups[k], chars), list = text === null || text.length !== chars ? null : text.split('\n');
    return list === null || list.length !== n ? null : list;
  }
  async look() {
    const k = this.#looked, no = (bad) => ({ bad, fault: 'giver' }), list = await this.#unpack(k);
    if (list === null) return no('unpacked');
    for (const text of list) {
      const r = readBlock(text, this.#params.version);
      if (r.bad) return no('block');
      if (r.block.height !== this.#at + 1 || r.block.prev !== this.#last) return no('row');
      this.#at++; this.#last = blockHash(r.block);
      if (this.#at === this.#head.height && (this.#last !== this.#head.hash || r.block.author !== this.#head.writer || r.block.at !== this.#head.at)) return no('hash');
    }
    if (this.#keep) this.#texts[k] = list;
    return { done: ++this.#looked === this.#groups.length };
  }
  async open(from) {
    const node = await Node.create({ crypto: this.#crypto, genesis: this.#genesis, storage: this.#storage });
    if (from !== null) {
      const c = await node.copyOf({ block: from.block, marks: [], state: from.state });
      if (!c.ok || c.hash !== this.#head.from[1]) return false;
      await node.takeCopy(c); await node.settle({ hash: c.hash, height: c.height });
    } else if (this.#head.from[0] !== 0 || genesisHash(this.#genesis) !== this.#head.from[1]) return false;
    this.#node = node;
    return true;
  }
  /**
   * A node keeps what it needs to go back, up to 33 million characters, and a check never does: past `past` of them its state is written down, and a new node opens on it, as when a page is opened again.
   */
  async #again() {
    const S = this.#storage, { hash } = this.#node.head; S.held = new Map(); await this.#node.saveSnapshot(); this.#node = null;
    this.#node = await Node.load({ crypto: this.#crypto, genesis: this.#genesis, storage: S }); S.held = null;
    if (this.#node.head.hash !== hash) throw new Error('the check does not go on from its own state');
  }
  async run() {
    const { textChars, undoChars } = this.#node.sizes;
    if (textChars + undoChars > this.#past) { await this.#again(); this.began++; return { done: false }; }
    if (this.#group === null) { const k = this.#i++; this.#group = await this.#unpack(k); this.#groups[k] = null; this.#group.reverse(); }
    const r = await this.#node.receive(this.#group.pop());
    if (!r.ok) return { bad: r.why, fault: r.why === 'signature' ? 'giver' : 'blocks', height: r.height };
    if (this.#group.length === 0) this.#group = null;
    this.#ran++;
    return { done: r.height === this.#head.height };
  }
  async copy() {
    const N = this.#node, { at, author, hash, height, holders } = N.last, c = await N.copy(height);
    this.#node = null; // (nothing more is run: what is written down next need not lie beside a whole World)
    return { at, hash, height, holders, names: parseCanon(N.read(KKEY.line)), state: c.state, text: c.block, writer: author };
  }
}
