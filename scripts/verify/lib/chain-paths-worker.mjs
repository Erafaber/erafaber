// A browser worker of chain-box.mjs part 10 (delivery chain-box-paths), served at /chain-paths-worker.mjs: the path
// search built into the box (Era version 3) through lib/chain-paths-probe.mjs, the same code Node runs, on the served
// /src/ and /test/: the cases run twice, earlier versions, the chains of version 2 and 3, and the price test's rule on
// the adversarial grids of price-cases.js WORST_V3. Run alone on its page (no other worker beside it while it
// measures). Answers {ok: true, paths} or {ok: false, error}.
import * as box from '/src/box.js';
import * as chain from '/src/chain.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as crypto from '/src/crypto.js';
import * as canon from '/src/canon.js';
import { gridStore, ordinaryCases, WORST_V3 } from '/test/price-cases.js';
import { perUnit, samplesOf } from '/test/price-measure.js';
import { pathsProbe } from '/chain-paths-probe.mjs';

self.onmessage = async () => {
  try {
    const files = await (await fetch('/programs.json')).json();
    const paths = await pathsProbe({ box, gridStore, chain, Node, MemoryStorage, crypto, canon, price: { perUnit, ordinaryCases, WORST_V3, samples: samplesOf(files) } });
    self.postMessage({ ok: true, paths });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
