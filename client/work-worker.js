// The proof-of-work search of the relay link in a thread of its own (client/relay-link.js
// workerSolver; the work itself: sim/relay-work.js). The page's thread is never blocked by it.
// One message in: {genesis, roomId, tp, lc, window, bits, maxMs}; one out: the result of solveWork
// ({nonce, bits, tries, ms}, or null when it gave up), or {error}.
import './no-webrtc.js';   // first: no WebRTC in this worker either
import { solveWork } from '../sim/relay-work.js';

self.onmessage = async (e) => {
  try {
    const d = e.data || {};
    self.postMessage({ result: await solveWork({ genesis: d.genesis, roomId: d.roomId, tp: d.tp, lc: d.lc, window: d.window, bits: d.bits, maxMs: d.maxMs, sliceMs: Infinity }) });
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};
