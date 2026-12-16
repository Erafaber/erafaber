// A browser worker of chain-box.mjs part 7, served at /chain-judge-worker.mjs: it runs the recorded
// judgement scenario of blockchain/test/judge-scenario.js on blockchain/src (/src/, /test/) through
// lib/chain-judge-probe.mjs, the same code Node runs. Answers {ok: true, judge} or {ok: false, error}.
import * as nodeMod from '/src/node.js';
import * as chain from '/src/chain.js';
import * as canon from '/src/canon.js';
import * as crypto from '/src/crypto.js';
import * as judge from '/test/judge-scenario.js';
import { judgeProbe } from '/chain-judge-probe.mjs';

self.onmessage = async () => {
  try {
    self.postMessage({ ok: true, judge: await judgeProbe({ Node: nodeMod.Node, chain, canon, crypto, judge }) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
