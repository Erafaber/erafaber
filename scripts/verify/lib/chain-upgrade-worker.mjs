// A browser worker of chain-money.mjs (part 2), served at /chain-upgrade-worker.mjs: it runs the recorded scenario of
// improving what exists (blockchain/test/upgrade-scenario.js) on blockchain/src (/src/, /test/) through
// lib/chain-upgrade-probe.mjs, the same code Node runs, with the nodes of the copies of blockchain/src whose price
// measures the free $FABER in existence (/src-old/) and whose UPGRADE.caseFuel is one more (/src-bound/).
// Answers {ok: true, upgrade} or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as chain from '/src/chain.js';
import * as scenario from '/test/upgrade-scenario.js';
import { upgradeProbe } from '/chain-upgrade-probe.mjs';

self.onmessage = async () => {
  try {
    const OldNode = (await import('/src-old/node.js')).Node, BoundNode = (await import('/src-bound/node.js')).Node;
    const x = await upgradeProbe({ Node: nodeMod.Node, MemoryStorage: nodeMod.MemoryStorage, canon, crypto, chain, scenario, OldNode, BoundNode });
    self.postMessage({ ok: true, upgrade: x });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
