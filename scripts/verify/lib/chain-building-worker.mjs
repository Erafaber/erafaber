// A browser worker of chain-building.mjs, served at /chain-building-worker.mjs: building as programs through lib/chain-building-probe.mjs, the same code Node
// runs, on the served /src/, /test/ and modules of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built
// are served. Answers {ok: true, building} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { Node, MemoryStorage } from '/src/node.js';
import { StateStore } from '/src/state-store.js';
import * as lands from '/game/lands.js';
import * as load from '/game/load.js';
import * as numbers from '/game/lands-numbers.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import { buildingProbe } from '/chain-building-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    self.postMessage({ ok: true, building: await buildingProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, load, numbers, programs, links }, inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
