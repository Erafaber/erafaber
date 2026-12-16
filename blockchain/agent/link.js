// The link by which blocks and orders travel between the validator agent's node and the chain. It is
// an interface: in this delivery only a chain in memory (tests and the demo); the game's network comes
// with delivery 9, behind the same interface.
//
//   link.genesis                 the chain's genesis (chain.js makeGenesis)
//   await link.blocksAfter(h)    the texts of the blocks after height h, in order (to catch up)
//   await link.pending(pub)      pub's orders the chain holds for a coming block (what was sent before a restart)
//   await link.send(order)       gives a signed order to the chain: {ok: true} | {ok: false, why}
//   link.onBlock(fn)             await fn(text) for each new block; returns the function that stops it
//
// MemoryChain: a chain in memory whose blocks one node authors when its owner says (await chain.block()),
// handing each one to every link's listeners in turn and waiting for each: so a test or the demo knows
// that every agent has taken a block (and judged what it brought) before the next one is made.

import { Node } from '../src/node.js';
import { makeGenesis, readBlock } from '../src/chain.js';

export class MemoryChain {
  #blocks = []; // #blocks[i] is the text of block i + 1
  #listeners = new Set();
  constructor(genesis, node) { this.genesis = genesis; this.node = node; }

  /** A chain whose blocks `author` (a signer) makes: makeGenesis(name, author.pub, seeds). */
  static async create({ name = 'erafaber-agent-chain', author, seeds = [], crypto } = {}) {
    const genesis = makeGenesis(name, author.pub, seeds);
    const node = await Node.create({ genesis, signer: author, ...(crypto ? { crypto } : {}) });
    return new MemoryChain(genesis, node);
  }

  get height() { return this.#blocks.length; }
  /** Gives an order to the author's node (its queue). */
  send(order) { return this.node.submit(order); }

  /** The next block: made by the author's node, then given to every link's listeners, one after the other. */
  async block() {
    const r = await this.node.author();
    this.#blocks.push(r.text);
    for (const fn of [...this.#listeners]) {
      try { await fn(r.text); } catch { /* a listener's trouble is its own */ }
    }
    return { ...r, block: readBlock(r.text).block };
  }

  /** A link to this chain, as an agent's node uses it. */
  link() {
    const chain = this;
    let mine = [];
    return {
      genesis: chain.genesis,
      async blocksAfter(h) { return chain.#blocks.slice(h); },
      async pending(pub) { return chain.node.queued(pub); },
      async send(order) { const r = await chain.node.submit(order); return r.ok ? { ok: true } : { ok: false, why: r.why }; },
      onBlock(fn) {
        chain.#listeners.add(fn); mine.push(fn);
        return () => { chain.#listeners.delete(fn); mine = mine.filter((f) => f !== fn); };
      },
      close() { for (const fn of mine) chain.#listeners.delete(fn); mine = []; },
    };
  }
}
