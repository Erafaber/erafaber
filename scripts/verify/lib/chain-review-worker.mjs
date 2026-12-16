// A browser worker of chain-money.mjs, served at /chain-review-worker.mjs: it runs the recorded scenario of
// review, cuts and planted judgements (blockchain/test/review-scenario.js) on blockchain/src (/src/, /test/)
// through lib/chain-review-probe.mjs, the same code Node runs, with the node of the copy of blockchain/src
// whose FIRST.young is YOUNG_COPY (/src-young/). Answers {ok: true, review} (without the block texts: their
// hashes are kept) or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as scenario from '/test/review-scenario.js';
import { reviewProbe } from '/chain-review-probe.mjs';

self.onmessage = async () => {
  try {
    const YoungNode = (await import('/src-young/node.js')).Node;
    const x = await reviewProbe({ Node: nodeMod.Node, MemoryStorage: nodeMod.MemoryStorage, canon, crypto, scenario, YoungNode });
    delete x.blockTexts; delete x.who;
    self.postMessage({ ok: true, review: x });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
