// A browser worker of chain-grounds.mjs, served at /chain-grounds-worker.mjs: gathering on another's ground through
// lib/chain-grounds-probe.mjs, the same code Node runs, on the served /src/, /test/ and modules of /game/ that import nothing of the game. The
// message names the parts to run and gives the inputs Node built. Answers {ok: true, grounds} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { Node, MemoryStorage } from '/src/node.js';
import { StateStore } from '/src/state-store.js';
import * as lands from '/game/lands.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import { groundsProbe } from '/chain-grounds-probe.mjs';

self.onmessage = async (e) => {
  try {
    self.postMessage({ ok: true, grounds: await groundsProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, programs, links }, e.data.inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
