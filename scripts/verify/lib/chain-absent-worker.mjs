// A browser worker of chain-absent.mjs, served at /chain-absent-worker.mjs: lands given up through lib/chain-absent-probe.mjs, the same code Node runs, on
// the served /src/, /test/ and modules of /game/ that import nothing of the game. The message names the parts to run and where the inputs Node built are served.
// Answers {ok: true, absent} or {ok: false, error}.
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as messages from '/src/messages.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as lands from '/game/lands.js';
import * as numbers from '/game/lands-numbers.js';
import * as programs from '/test/lands-programs.js';
import { absentProbe } from '/chain-absent-probe.mjs';

self.onmessage = async (e) => {
  try {
    const inputs = await (await fetch(e.data.inputs)).json();
    self.postMessage({ ok: true, absent: await absentProbe({ chain, crypto, messages, Node, MemoryStorage, lands, numbers, programs }, inputs, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
