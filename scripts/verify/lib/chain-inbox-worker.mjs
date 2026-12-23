// A browser worker of chain-inbox.mjs, served at /chain-inbox-worker.mjs: inboxes that name their senders through
// lib/chain-inbox-probe.mjs, the same code Node runs, on the served /src/ and /test/. The message names the parts to run.
// Answers {ok: true, inbox} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as scenario from '/test/inbox-scenario.js';
import * as programs from '/test/link-programs.js';
import * as copies from '/test/copy-programs.js';
import * as senders from '/test/message-programs.js';
import * as rules from '/test/rules-scenario.js';
import * as apart from '/test/apart.js';
import { inboxProbe } from '/chain-inbox-probe.mjs';

self.onmessage = async (e) => {
  try {
    self.postMessage({ ok: true, inbox: await inboxProbe({ chain, crypto, Node, MemoryStorage, scenario, programs, copies, senders, rules, apart }, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
