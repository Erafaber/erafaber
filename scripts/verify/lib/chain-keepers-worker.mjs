// A browser worker of chain-keepers.mjs, served at /chain-keepers-worker.mjs: lands that write the blocks by turns through lib/chain-keepers-probe.mjs, the same code Node runs, on the served /src/, /test/ and
// modules of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built are served. Answers {ok: true, keepers: {digest, ms}} (what was found is Node's when the
// digests are) or {ok: false, error}.
import * as canon from '/src/canon.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as genesis from '/game/world-genesis.js';
import * as lands from '/game/lands.js';
import * as bench from '/test/keepers-bench.js';
import * as liars from '/test/keepers-liars.js';
import * as shelf from '/src/shelf.js';
import * as sim from '/test/keepers-sim.js';
import { keepersProbe } from '/chain-keepers-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    const { digest, ms } = await keepersProbe({ bench, canon, chain, crypto, genesis, lands, liars, shelf, sim, Node, MemoryStorage }, inputs, e.data.parts);
    self.postMessage({ ok: true, keepers: { digest, ms } });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
