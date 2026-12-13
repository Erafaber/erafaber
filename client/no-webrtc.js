// No WebRTC (docs/DESIGN.md "The network": browsers never connect to each other, so no player
// learns another's IP address). Imported FIRST by the page (client/main.js) and by every worker
// (client/host-worker.js): a module with no imports is evaluated before any module imported after
// it, so this runs before any other code of the page or the worker.
//
// It deletes every WebRTC interface from the global object: the peer connection and its prefixed
// aliases (webkit, moz), data channels, ICE candidates, session descriptions, transceivers and the
// rest of the RTC family. The names are matched by pattern, never written out: scripts/build-site.mjs
// fails the build if the peer connection's name appears anywhere in dist/ (this file included).
//
// What it does not do: stop code that is determined to get WebRTC back (a same-origin frame has its
// own globals). It stops our code and any library we ship from using it by accident; the build
// check stops anyone from adding it on purpose without the build failing.
const RTC_NAME = /^(?:webkit|moz)?RTC[A-Z]/;

function strip() {
  const removed = [];
  const g = globalThis;
  for (const name of Object.getOwnPropertyNames(g)) {
    if (!RTC_NAME.test(name)) continue;
    let gone = false;
    try { gone = delete g[name]; } catch { gone = false; }
    if (!gone || name in g) {
      try { Object.defineProperty(g, name, { value: undefined, writable: false, configurable: false }); } catch { /* keep going */ }
    }
    if (g[name] === undefined) removed.push(name);
  }
  return removed;
}

/** The names removed at start-up (read-only; the test hooks show it). */
export const REMOVED_RTC = Object.freeze(strip());
/** True when no WebRTC interface is left on the global object. */
export const noWebRTC = () => !Object.getOwnPropertyNames(globalThis).some((n) => RTC_NAME.test(n) && globalThis[n] !== undefined);
