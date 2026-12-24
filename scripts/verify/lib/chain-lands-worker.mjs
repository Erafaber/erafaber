// A browser worker of chain-lands.mjs, served at /chain-lands-worker.mjs: lands as programs through lib/chain-lands-probe.mjs, the
// same code Node runs, on the served /src/, /test/ and three modules of /game/ that import nothing of the game. The message names
// the parts to run; the inputs Node built are at /inputs.json (5 million characters: a page's arguments take seconds for that). Answers {ok: true, lands} or {ok: false, error}.
import * as crypto from '/src/crypto.js';
import * as chain from '/src/chain.js';
import { Node, MemoryStorage } from '/src/node.js';
import { StateStore } from '/src/state-store.js';
import * as lands from '/game/lands.js';
import * as core from '/game/lands-core.js';
import * as load from '/game/load.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import * as rules from '/test/rules-scenario.js';
import { landsProbe } from '/chain-lands-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch('/inputs.json')).json();
    self.postMessage({ ok: true, lands: await landsProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, core, load, programs, links, rules }, inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
