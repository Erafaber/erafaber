// A browser worker of scenarios/chain-terrain.mjs (lib/chain-faster.mjs), put as /verify/chain-faster-worker.mjs beside the files of a built site: lib/chain-faster-probe.mjs, the code Node runs too, on the site's own modules under the site's own headers.
// The message: {world: URL of a World that Node wrote} or {pin}; the numbers and texts of the pinned World are the site's own world.json. Answers {ok: true, found} or {ok: false, error}.
import * as box from '/world/src/box.js';
import * as chain from '/world/src/chain.js';
import * as limits from '/world/src/limits.js';
import * as sha from '/world/src/sha256.js';
import * as values from '/world/src/values.js';
import { Node } from '/world/src/node.js';
import * as pin from '/world/tab/pin.js';
import { fasterProbe } from '/verify/chain-faster-probe.mjs';

const json = async (url) => (await fetch(url)).json();
self.onmessage = async ({ data }) => {
  try {
    const ask = data.world ? { world: await json(data.world) } : { data: await json('/world/world.json'), pin: data.pin };
    self.postMessage({ found: await fasterProbe({ Node, box, chain, limits, pin, sha, values }, ask), ok: true });
  } catch (e) { self.postMessage({ error: String((e && e.stack) || e), ok: false }); }
};
