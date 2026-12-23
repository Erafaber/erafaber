// A browser worker of chain-fights.mjs, served at /chain-fights-worker.mjs: lands at war through lib/chain-fights-probe.mjs, the
// same code Node runs, on the served /src/, /test/ and modules of /game/ that import nothing of the game. The message names
// the parts to run and gives the inputs Node built. Answers {ok: true, fights} or {ok: false, error}.
import * as crypto from '/src/crypto.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as lands from '/game/lands.js';
import * as load from '/game/load.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import * as rules from '/test/rules-scenario.js';
import { fightsProbe } from '/chain-fights-probe.mjs';

self.onmessage = async (e) => {
  try {
    self.postMessage({ ok: true, fights: await fightsProbe({ crypto, Node, MemoryStorage, lands, load, programs, links, rules }, e.data.inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
