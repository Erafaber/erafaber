// A browser worker of chain-terrain.mjs, served at /chain-terrain-worker.mjs: Worlds that make themselves through lib/chain-terrain-probe.mjs, the same code Node runs, on the served /src/, /test/ and modules
// of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built are served. Answers {ok: true, terrain: {digest, ms}} (what was found is Node's when the digests are)
// or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as faber from '/src/faber.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as genesis from '/game/world-genesis.js';
import * as lands from '/game/lands.js';
import * as numbers from '/game/lands-numbers.js';
import * as judge from '/test/judge-scenario.js';
import * as link from '/test/chain-link.js';
import * as links from '/test/link-programs.js';
import * as programs from '/test/lands-programs.js';
import { terrainProbe } from '/chain-terrain-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    const { digest, ms } = await terrainProbe({ chain, crypto, faber, Node, MemoryStorage, genesis, lands, numbers, judge, link, links, programs }, inputs, e.data.parts);
    self.postMessage({ ok: true, terrain: { digest, ms } });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
