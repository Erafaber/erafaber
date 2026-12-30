// A worker of a browser (lib/nodes-chromium.mjs): a node with nothing but the genesis of /play.json runs the blocks there. Says {bad: the first it refuses, or null; digests: the state it reckons after each; genesis: its hash; head; state: the whole of it, hashed}.
import { hash } from '/src/crypto.js';
import { Node } from '/src/node.js';

try {
  const { genesis, texts } = await (await fetch('/play.json')).json(), node = await Node.create({ genesis }), digests = []; let bad = null;
  for (const t of texts) { const r = await node.receive(t); if (!r.ok) { bad = r; break; } digests.push(node.head.state); }
  self.postMessage({ bad, digests, genesis: node.genesisHash, head: node.head, state: hash(node.snapshotText()) });
} catch (e) { self.postMessage({ error: String(e?.stack ?? e) }); }
