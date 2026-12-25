// A browser worker of chain-market.mjs, served at /chain-market-worker.mjs: the market as programs through lib/chain-market-probe.mjs, the same code Node
// runs, on the served /src/, /test/ and modules of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built
// are served. Answers {ok: true, market} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as registry from '/src/registry.js';
import { Node, MemoryStorage } from '/src/node.js';
import { StateStore } from '/src/state-store.js';
import * as lands from '/game/lands.js';
import * as load from '/game/load.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import { marketProbe } from '/chain-market-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    self.postMessage({ ok: true, market: await marketProbe({ chain, crypto, Node, MemoryStorage, StateStore, registry, lands, load, programs, links }, inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
