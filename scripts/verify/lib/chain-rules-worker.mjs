// A browser worker of chain-box.mjs part 8, served at /chain-rules-worker.mjs: it runs the recorded
// scenario of a rule of all (blockchain/test/rules-scenario.js) on blockchain/src (/src/, /test/) through
// lib/chain-rules-probe.mjs, the same code Node runs, with the node of the copy of blockchain/src whose
// RULES.delayDays is 2 (/src-delay/). Answers {ok: true, rules} (without the block texts: their
// hashes are kept) or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as chain from '/src/chain.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as scenario from '/test/rules-scenario.js';
import { rulesProbe } from '/chain-rules-probe.mjs';

self.onmessage = async () => {
  try {
    const DelayNode = (await import('/src-delay/node.js')).Node;
    const x = await rulesProbe({ Node: nodeMod.Node, MemoryStorage: nodeMod.MemoryStorage, chain, canon, crypto, scenario, DelayNode });
    delete x.blockTexts; delete x.who;
    self.postMessage({ ok: true, rules: x });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
