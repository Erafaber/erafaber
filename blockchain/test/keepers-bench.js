// What the tests of who writes the blocks share (blockchain/CONTRACT.md, "Row 12c2"): a World that costs about a millisecond a block, and a chain
// of version 9 whose lands write by turns with no driver (the driver's own bench is keepers-sim.js). Plain ES module, the same in Node and in a browser.
import { ed25519, hash } from '../src/crypto.js';
import { makeGenesis, signOrder, blockHash, blockSigText, blockText, readBlock } from '../src/chain.js';
import { markText } from '../src/keepers.js';
import { Node } from '../src/node.js';
import { seed } from '../src/registry.js';

/** A register of lands, and for each participant how many of its orders were applied. out: the land of somebody who is away is given up (in the game a rule does it, here whoever says so). */
export const REGISTER = `// who holds a land, and how far each participant counted
fn key(k) { return join([self(), "/", k, "/", signer()], ""); }
entry fn claim(x) { write(key("of"), 1); return 0; }
entry fn leave(x) { delete(key("of")); return 0; }
entry fn out(who) { delete(join([self(), "/of/", who], "")); return 0; }
entry fn add(x) { let k = key("n"); let n = 0; if exists(k) { n = read(k); } write(k, n + 1); return n; }
entry fn note(x) { write(key("note"), x); return 0; }
fn main(x) { return 0; }
`;
export const KEEPERS_AT = 'chain.register/of/';
export const registerSeed = () => seed('register', REGISTER, { write: ['{self}/*'] }, 6);
export const T0 = 1750000000000;

/** Signatures for simulated time: made and checked by the hash of the key and the text, so that a test of thousands of blocks spends its time on the chain. Whoever signs must hold the signer. */
export const quickCrypto = Object.freeze({
  signer: async (s) => { const { pub } = await ed25519.signer(s); return Object.freeze({ pub, sign: async (text) => quickSig(pub, text) }); },
  verify: async (pub, sig, text) => sig === quickSig(pub, text),
});
export function quickSig(pub, text) { const h = hash('quick\n' + pub + '\n' + text); return h + h; }

const keys = new Map();
/** The i-th participant of the tests: a real key; its signatures by `crypto`. */
export async function person(i, crypto = quickCrypto) {
  const k = crypto === quickCrypto ? 'q' + i : 'e' + i;
  if (!keys.has(k)) keys.set(k, await crypto.signer(hash('erafaber keeper ' + i)));
  return keys.get(k);
}
export const registerGenesis = (author, { name = 'erafaber-keepers', seeds = [registerSeed()], keepers = KEEPERS_AT, ...more } = {}) => makeGenesis(name, author, seeds, { chain: 9, charter: 'The charter of the keepers test chain.', day: 100, keepers, t0: T0, ...more });
export const order = async (who, gh, seq, entry, x = 0) => signOrder(who, gh, seq, { kind: 'call', program: 'chain.register', entry, input: JSON.stringify(x) });

/** Lands on nodes of their own, with no driver: write(i, at) makes land i write the next block of its node and gives its text. */
export class Lands9 {
  constructor(crypto, genesis, people, founder) { this.crypto = crypto; this.genesis = genesis; this.people = people; this.founder = founder; this.nodes = []; this.count = new Map(); }
  /** `count` lands whose claims the founder wrote into block 1; `nodes` of them, each a node signing as that land. opts: Node.create's. */
  static async make(count, { crypto = quickCrypto, nodes = count, genesis = {}, node = {} } = {}) {
    const people = []; for (let i = 0; i < count; i++) people.push(await person(i, crypto));
    const founder = await person('founder', crypto), W = new Lands9(crypto, registerGenesis(founder.pub, genesis), people, founder);
    const first = await Node.create({ genesis: W.genesis, signer: founder, crypto }); W.gh = first.genesisHash;
    for (const p of people) await first.submit(await order(p, W.gh, 1, 'claim'));
    W.first = [(await first.author()).text];
    for (let i = 0; i < nodes; i++) W.nodes.push(await W.join(i, node));
    return W;
  }
  /** A node of land i that holds the claims' block. */
  async join(i, opts = {}) {
    const n = await Node.create({ genesis: this.genesis, signer: this.people[i], crypto: this.crypto, ...opts });
    for (const t of this.first) await n.receive(t);
    return n;
  }
  pub(i) { return this.people[i].pub; }
  index(pub) { return this.people.findIndex((p) => p.pub === pub); }
  /** The next order of land i, given to `nodes`. */
  async add(i, nodes = this.nodes) {
    const seq = await nodes[0].nextSeq(this.pub(i)), o = await order(this.people[i], this.gh, seq, 'add', seq);
    for (const n of nodes) { const r = await n.submit(o); if (!r.ok) throw new Error('the order of land ' + i + ' is refused: ' + JSON.stringify(r)); }
    return o;
  }
  /** Land i's node writes the next block (at: its second), and `to` take it. */
  async write(i, { at, to = this.nodes } = {}) {
    const r = await this.nodes[i].author(at === undefined ? {} : { at });
    if (!r.ok) return r;
    for (const n of to) if (n !== this.nodes[i]) { const x = await n.receive(r.text); if (!x.ok) throw new Error('block ' + r.height + ' is refused: ' + JSON.stringify(x)); }
    return r;
  }
  /** Who may write the next block of a node first, without a silence. */
  next(node = this.nodes[0]) { return this.people.findIndex((p) => node.waitOf(p.pub) === 1); }
}
/** A block's text with fields changed, hashed and signed again by `who`: what a liar makes. */
export async function forged(text, change, who) {
  const b = readBlock(text, 9).block, x = { ...b, ...change(b) };
  if (who) { x.author = who.pub; x.sig = await who.sign(blockSigText(blockHash(x))); }
  return blockText(x);
}
export const markOf = async (who, gh, height, h) => ({ hash: h, height, land: who.pub, sig: await who.sign(markText(gh, height, h)) });
