// A browser worker of chain-page.mjs, served at /chain-page-worker.mjs: a World of the chain played through the page's modules by lib/chain-page-probe.mjs, the same code Node runs, on the served /src/ and modules of
// /game/ that import nothing of the game. The message names where the inputs Node built are served. Answers {ok: true, page: {digest, ms, stopped}} (what was found is Node's when the digests are) or {ok: false, error}.
import * as canon from '/src/canon.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { Node } from '/src/node.js';
import * as genesis from '/game/world-genesis.js';
import * as lands from '/game/lands.js';
import * as pages from '/game/page.js';
import * as rules from '/game/game-rules.js';
import * as seat from '/game/seat.js';
import { pageProbe } from '/chain-page-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    const { digest, ms, stopped } = await pageProbe({ canon, chain, crypto, genesis, lands, page: pages, rules, seat, Node }, inputs);
    self.postMessage({ ok: true, page: { digest, ms, stopped } });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
