// What the tests of the relay's shelf share (blockchain/CONTRACT.md, "Row 12c5a"): a desk with what it keeps, in simulated time, that any number of people ask over connections of their own; and a World whose blocks were written beforehand, a block a second.
import { canon, parseCanon } from '../src/canon.js';
import { blockHash, genesisHash, signOrder } from '../src/chain.js';
import { Node } from '../src/node.js';
import { Back } from '../relay/back.js';
import { KEEPERS } from '../src/limits.js';
import { seed as program } from '../src/registry.js';
import { SHELF } from '../relay/bounds.js';
import { SocketShelf } from '../relay/client.js';
import { codec } from '../relay/codec-node.js';
import { Desk } from '../relay/desk.js';
import { Clock, Store, dice } from './keepers-sim.js';
import { Lands9, T0, markOf, order, person, quickCrypto, registerGenesis, registerSeed } from './keepers-bench.js';

export { Store, T0, codec, order };
/** `n` lands and that of the genesis's author, and their World's first `blocks` blocks, a second each, from second 1 on; an order in each. {W, node: one that holds them all, texts}. */
export async function row(n, blocks, { crypto = quickCrypto, orders = 1 } = {}) {
  const W = await Lands9.make(n, { crypto, nodes: 0 }), node = await W.join(0), texts = [...W.first], all = [...W.people, W.founder], nodes = await Promise.all(all.map((signer) => W.join(0, { signer }))), seqs = W.people.map(() => 2); for (const x of nodes) await x.submit(await order(W.founder, W.gh, 1, 'claim'));
  while (texts.length < blocks) {
    for (let k = 0; k < orders; k++) { const i = (texts.length + k) % n, o = await order(W.people[i], W.gh, seqs[i]++, 'add', 1); for (const x of nodes) await x.submit(o); }
    const w = all.findIndex((p) => nodes[0].waitOf(p.pub) === 1), r = await nodes[w].author({ at: nodes[w].last.at + 1 }); if (!r.ok) throw new Error(JSON.stringify(r));
    for (const x of [...nodes.filter((y, i) => i !== w), node]) { const g = await x.receive(r.text); if (!g.ok) throw new Error(JSON.stringify(g)); } texts.push(r.text);
  }
  return { W, node, texts };
}
/** A program whose orders burn all the fuel its budget of a block has (each order one of another program: one budget is a small part of a block). */
const FURNACE = `// nothing but work
entry fn burn(x) { let n = 0; let s = 0; while fuel() > 3000 { n = n + 1; s = (s * 31 + n) % 1000003; } return s; }
fn main(x) { return 0; }
`;
/** Characters that hardly pack: a line of them, `n` long, by a dice. */
const noise = (n, rnd) => { let s = ''; while (s.length < n) { let x = Math.floor(rnd() * 57289761); for (let k = 0; k < 4; k++) { s += String.fromCharCode(35 + (x % 87)).replace('\\', '!'); x = Math.floor(x / 87); } } return s.slice(0, n); };
/**
 * The genesis's author and one more land, and their World's first `blocks` blocks of which the last ones are as dear as blocks may be: `fuel` of them with orders that burn all the fuel a block has, after `long` of them as long as a block may be, of what hardly packs.
 * {W, node, texts, dear: [the fuel of each], sizes}
 */
export async function dearRow({ blocks = 60, crypto = quickCrypto, fuel = 0, long = 0, t0 = T0 } = {}) {
  const founder = await person('founder', crypto), other = await person(0, crypto), ovens = Array.from({ length: 48 }, (_, i) => 'oven' + String(i).padStart(2, '0')), genesis = registerGenesis(founder.pub, { seeds: [...ovens.map((name) => program(name, '// ' + name + '\n' + FURNACE, {}, 6)), registerSeed()], t0 }), W = new Lands9(crypto, genesis, [founder, other], founder), rnd = dice('dear'), seqs = [1, 1], texts = [], dear = [], sizes = [];
  const nodes = await Promise.all(W.people.map((signer) => Node.create({ crypto, genesis, signer }))); W.gh = nodes[0].genesisHash; const give = async (i, fields) => { const o = await signOrder(W.people[i], W.gh, seqs[i]++, { kind: 'call', ...fields }); for (const n of nodes) { const r = await n.submit(o); if (!r.ok) throw new Error(JSON.stringify(r)); } }, note = (i, n) => give(i, { entry: 'note', input: JSON.stringify(noise(n, rnd)), program: 'chain.register' });
  for (const i of [0, 1]) await give(i, { entry: 'claim', input: '0', program: 'chain.register' });
  while (texts.length < blocks) {
    const left = blocks - texts.length; if (left <= fuel) for (const name of ovens.slice(0, ovens.length - nodes[0].queueLength)) await give(0, { entry: 'burn', input: '0', program: 'chain.' + name }); else if (left <= fuel + long) { await note(0, KEEPERS.order - 600); await note(1, KEEPERS.block - KEEPERS.order - 3000); }
    const w = texts.length === 0 ? 0 : W.people.findIndex((p) => nodes[0].waitOf(p.pub) === 1), r = await nodes[w].author(texts.length === 0 ? {} : { at: nodes[w].last.at + 1 }); if (!r.ok) throw new Error(JSON.stringify(r)); const g = await nodes[1 - w].receive(r.text); if (!g.ok) throw new Error(JSON.stringify(g)); texts.push(r.text); dear.push(JSON.parse(r.text).fuel); sizes.push(r.text.length);
  }
  return { W, dear, node: nodes[0], sizes, texts };
}
/** A desk in simulated time. pace: ms a block takes to run; at: the World's second it begins at. */
export class Stand {
  clock = new Clock(); told = []; #tokens = 0; steps = 0;
  constructor(W, { at = 0, bounds = {}, crypto = quickCrypto, pace = 28, seed = 'stand', storage = new Store() } = {}) {
    Object.assign(this, { W, bounds: { ...SHELF, ...bounds }, crypto, pace, rnd: dice(seed), storage }); this.clock.now = T0 + 1000 * at;
  }
  get second() { return Math.floor((this.clock.now - T0) / 1000); }
  async open() {
    const clock = () => this.clock.now, pause = () => new Promise((r) => this.clock.add(r, typeof this.pace === 'function' ? this.pace() : this.pace));
    this.back = new Back({ bounds: this.bounds, clock, codec, crypto: this.crypto, genesis: this.W.genesis, pause, storage: this.storage });
    this.desk = await new Desk({ back: this.back, bounds: this.bounds, clock, crypto: this.crypto, genesis: this.W.genesis, random: this.rnd, timers: this.clock.timers, token: () => 'token ' + ++this.#tokens }).open();
    return this;
  }
  /** The clock goes on by `ms`, and all that was under way before and after is done. */
  async run(ms) { const still = async () => { do await new Promise((r) => setImmediate(r)); while (this.storage.busy?.()); }; await still(); await this.clock.run(ms); await still(); }
  /** Somebody with a connection of its own; heard: everything the desk said to it. */
  one(signer, node = null) {
    const heard = []; let guest = null; const c = new SocketShelf({ bounds: this.bounds, codec, node: () => node ?? { genesisHash: this.W.gh }, send: (text) => { this.clock.add(() => guest.hear(text), 1); }, signer });
    guest = this.desk.guest((text) => { heard.push(JSON.parse(text)); this.clock.add(() => c.hear(text), 1); }); return Object.assign(c, { close: () => guest.gone(), guest, heard, pub: signer.pub });
  }
  /** Waits for a promise while the clock runs, `most` ms at most: {ms, value} or {ms, value: undefined}. */
  async wait(p, most = 600000) { let done = false, value, error; p.then((x) => { done = true; value = x; }, (e) => { done = true; error = e; }); const from = this.clock.now; while (!done && this.clock.now - from < most) await this.run(50); if (error) throw error; return { ms: this.clock.now - from, value }; }
}
/** What a put of the blocks `texts` (all of a chain's, from block 1 on) up to `height` says, going on from `from`; last: another text in the place of the last. */
export function putOf(W, texts, from, height, { last = texts[height - 1], marks = [] } = {}) {
  const b = parseCanon(last); return { block: b, from: from === 0 ? [0, genesisHash(W.genesis)] : [from, blockHash(parseCanon(texts[from - 1]))], hash: blockHash(b), marks, texts: [...texts.slice(from, height - 1), last] };
}
/** The first copy of all, block 60, with the mark of the genesis's author. */
export async function firstOf(W, texts) { const p = putOf(W, texts, 0, 60), { land, sig } = await markOf(W.founder, W.gh, 60, p.hash); return { ...p, marks: [{ land, sig }] }; }
export { canon };
