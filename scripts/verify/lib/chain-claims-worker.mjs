// A browser worker of chain-claims.mjs, served at /chain-claims-worker.mjs: claims, names and notices through lib/chain-claims-probe.mjs, the same code Node runs, on
// the served /src/, /test/ and modules of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built are served.
// Answers {ok: true, claims} or {ok: false, error}.
import * as canon from '/src/canon.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as messages from '/src/messages.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as lands from '/game/lands.js';
import * as load from '/game/load.js';
import * as notices from '/game/notices.js';
import * as numbers from '/game/lands-numbers.js';
import * as programs from '/test/lands-programs.js';
import * as links from '/test/link-programs.js';
import { claimsProbe } from '/chain-claims-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    self.postMessage({ ok: true, claims: await claimsProbe({ canon, chain, crypto, messages, Node, MemoryStorage, lands, load, notices, numbers, programs, links }, inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
