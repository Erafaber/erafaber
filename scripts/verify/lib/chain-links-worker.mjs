// A browser worker of chain-links.mjs, served at /chain-links-worker.mjs: live links, groups, their budget and slots
// through lib/chain-links-probe.mjs, the same code Node runs, on the served /src/ and /test/. The message names the parts
// to run, so that several workers share them. Answers {ok: true, links} or {ok: false, error}.
import * as box from '/src/box.js';
import * as chain from '/src/chain.js';
import * as crypto from '/src/crypto.js';
import * as canon from '/src/canon.js';
import * as limits from '/src/limits.js';
import { Node, MemoryStorage } from '/src/node.js';
import * as scenario from '/test/links-scenario.js';
import * as programs from '/test/link-programs.js';
import * as apart from '/test/apart.js';
import * as vectors from '/test/vectors.js';
import { linksProbe } from '/chain-links-probe.mjs';

self.onmessage = async (e) => {
  try {
    const [files, era6] = await Promise.all(['/programs.json', '/test/vectors/era6.json'].map(async (u) => (await fetch(u)).json()));
    self.postMessage({ ok: true, links: await linksProbe({ box, chain, crypto, canon, limits, Node, MemoryStorage, scenario, programs, apart, vectors, files, era6 }, e.data.parts) });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
