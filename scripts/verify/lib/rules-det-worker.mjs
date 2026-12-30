// The worker of scenarios/determinism.mjs in Chromium, served at /rules-det-worker.mjs: lib/rules-det-play.mjs on the served modules of blockchain/. Asked with the options of a play, it answers {ok: true, played} or {ok: false, error}.
import * as canon from '/src/canon.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import { MemoryStorage, Node } from '/src/node.js';
import * as genesis from '/game/world-genesis.js';
import * as lands from '/game/lands.js';
import * as page from '/game/page.js';
import * as seat from '/game/seat.js';
import { play } from '/rules-det-play.mjs';

self.onmessage = async (e) => {
  try { self.postMessage({ ok: true, played: await play({ canon, chain, crypto, genesis, lands, MemoryStorage, Node, page, seat }, await (await fetch('/inputs.json')).json(), e.data) }); } catch (err) { self.postMessage({ error: String(err?.stack ?? err), ok: false }); }
};
