// A browser worker of chain-copies.mjs, served at /chain-copies-worker.mjs: rules with a copy for each participant through
// lib/chain-copies-probe.mjs, the same code Node runs, on the served /src/ and /test/. The message names the parts to run,
// so that two workers share them. Answers {ok: true, copies} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as canon from '/src/canon.js';
import * as registry from '/src/registry.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as scenario from '/test/copies-scenario.js';
import * as programs from '/test/link-programs.js';
import * as copies from '/test/copy-programs.js';
import * as rules from '/test/rules-scenario.js';
import * as apart from '/test/apart.js';
import { copiesProbe } from '/chain-copies-probe.mjs';

self.onmessage = async (e) => {
  try {
    self.postMessage({ ok: true, copies: await copiesProbe({ chain, crypto, canon, registry, Node, MemoryStorage, scenario, programs, copies, rules, apart }, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
