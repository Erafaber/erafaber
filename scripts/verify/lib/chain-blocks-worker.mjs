// A browser worker of chain-box.mjs part 6, served at /chain-blocks-worker.mjs: it fetches the
// recorded blocks (/blocks.json, authored in Node), replays them with lib/chain-blocks-probe.mjs on
// blockchain/src (/src/), then on the copy with one price changed (/src-price/), then runs the
// probe of allowances (Mallory's game, orders changed after signing) and registryProbe (retired
// versions, the chain's own records). Answers {ok: true, replay, price, allowances, registry} or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as chain from '/src/chain.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as scenario from '/test/chain-scenario.js';
import * as ledger from '/test/chain-ledger.js';
import * as registry from '/src/registry.js';
import { replayProbe, priceProbe, allowanceProbe, registryProbe } from '/chain-blocks-probe.mjs';

self.onmessage = async (e) => {
  const { tamperAt, first, allowance } = e.data;
  try {
    const t0 = performance.now();
    const texts = await (await fetch('/blocks.json')).json();
    const fetchMs = Math.round(performance.now() - t0);
    const m = { Node: nodeMod.Node, chain, canon, crypto, scenario, ledger, registry };
    const replay = await replayProbe(m, texts, { tamperAt });
    const price = await priceProbe((await import('/src-price/node.js')).Node, m, texts, first);
    const allowances = await allowanceProbe(m, allowance);
    const registryOut = await registryProbe(m);
    self.postMessage({ ok: true, fetchMs, replay, price, allowances, registry: registryOut });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
