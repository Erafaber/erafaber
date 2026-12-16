// A plain link in memory between nodes of the chain, handed to them by a test: a block published
// by one node is given to every other node, in the order they joined, when the test publishes it.
// No time and no network: the test decides when a block travels.

export class MemoryLink {
  nodes = [];
  join(node) { this.nodes.push(node); return this; }
  /** Gives the block's text to every node but `from`; their answers, in the order they joined. */
  async publish(from, text) {
    const out = [];
    for (const n of this.nodes) if (n !== from) out.push(await n.receive(text));
    return out;
  }
}
