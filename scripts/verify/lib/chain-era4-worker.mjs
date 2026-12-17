// A browser worker of chain-box.mjs part 11 (delivery chain-era-v4), served at /chain-era4-worker.mjs: Era version 4
// through lib/chain-era4-probe.mjs, the same code Node runs, on the served /src/ and /test/: fuel() read at several
// points on several budgets, the decimals against the Era functions they replace, chains of version 3 and 4, and the
// price test's rule on price-cases.js WORST_V4. Run alone on its page (no other worker beside it while it measures).
// The message carries the Era functions of version 3 (read from git by Node). Answers {ok: true, era4} or {ok: false, error}.
import * as box from '/src/box.js';
import * as chain from '/src/chain.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as crypto from '/src/crypto.js';
import * as canon from '/src/canon.js';
import { ordinaryCases, WORST_V4 } from '/test/price-cases.js';
import { perUnit, samplesOf } from '/test/price-measure.js';
import { pathPrice } from '/chain-paths-probe.mjs';
import { era4Probe } from '/chain-era4-probe.mjs';

self.onmessage = async (e) => {
  try {
    const files = await (await fetch('/programs.json')).json();
    const era4 = await era4Probe({ box, chain, Node, MemoryStorage, crypto, canon, era3Decimals: e.data.era3Decimals,
      price: { pathPrice, perUnit, ordinaryCases, WORST_V4, samples: samplesOf(files), factor: box.PRICE_FACTOR } });
    self.postMessage({ ok: true, era4 });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
