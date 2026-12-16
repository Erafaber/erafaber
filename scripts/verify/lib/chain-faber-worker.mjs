// A browser worker of chain-box.mjs part 9, served at /chain-faber-worker.mjs: it runs the recorded
// $FABER scenario (blockchain/test/faber-scenario.js) on blockchain/src (/src/, /test/) through
// lib/chain-faber-probe.mjs, the same code Node runs, with the nodes of the copies of blockchain/src whose
// FIRST.seat is 11 (/src-seat/), FIRST.waitDays 8 (/src-wait/) and FIRST.young 40 (/src-young/). Answers {ok: true, faber} (without the
// block texts: their hashes are kept) or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as chain from '/src/chain.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as faber from '/src/faber.js';
import * as judge from '/src/judge.js';
import * as scenario from '/test/faber-scenario.js';
import { faberProbe } from '/chain-faber-probe.mjs';

self.onmessage = async () => {
  try {
    const SeatNode = (await import('/src-seat/node.js')).Node;
    const WaitNode = (await import('/src-wait/node.js')).Node;
    const YoungNode = (await import('/src-young/node.js')).Node;
    const x = await faberProbe({ Node: nodeMod.Node, MemoryStorage: nodeMod.MemoryStorage, chain, canon, crypto, scenario, faber, judge, SeatNode, WaitNode, YoungNode });
    delete x.blockTexts; delete x.who;
    self.postMessage({ ok: true, faber: x });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
