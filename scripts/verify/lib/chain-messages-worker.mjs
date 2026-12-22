// A browser worker of chain-messages.mjs, served at /chain-messages-worker.mjs: programs that meet by reading and by
// message through lib/chain-messages-probe.mjs, the same code Node runs, on the served /src/ and /test/. The message
// names the parts to run, so that several workers share them. Answers {ok: true, messages} or {ok: false, error}.
import * as box from '/src/box.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as canon from '/src/canon.js';
import * as registry from '/src/registry.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as scenario from '/test/messages-scenario.js';
import * as programs from '/test/message-programs.js';
import * as vectors from '/test/vectors.js';
import { messagesProbe } from '/chain-messages-probe.mjs';

self.onmessage = async (e) => {
  try {
    const [files, era5] = await Promise.all(['/programs.json', '/test/vectors/era5.json'].map(async (u) => (await fetch(u)).json()));
    self.postMessage({ ok: true, messages: await messagesProbe({ box, chain, crypto, canon, registry, Node, MemoryStorage, scenario, programs, vectors, files, era5 }, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
