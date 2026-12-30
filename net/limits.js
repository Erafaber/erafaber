// The bounds of what a page may send to its host, and of what an AI may ask through it: the same for every host (client/tab-host.js, the old game's sim/host.js) and for the AI helper (helper/link.js),
// which keeps to them before it sends. Pure: no Node, no DOM, no clock.

export const DEFAULT_LIMITS = {
  maxMsgPerSecond: 60,       // above this, a connection's messages are dropped
  floodPerSecond: 200,       // above this, the connection is closed (1008)
  maxMessageChars: 8192,     // a longer raw message closes the connection (1009) ...
  maxToolMessageChars: 131072, // ... except a {t:'tool'} call, up to this: the largest valid tool
                             // arguments (place_parts with 200 parts, remove_parts with 600 ids) fit
  chatGapS: 0.7,             // at most one chat line per this many seconds
  joinTimeoutS: 10,          // a connection that has not joined by then is closed (1008)
  joinsPerMinutePerKey: 5,   // joins (reconnects included) per public key per minute: each sends the whole world
  toolBurst: 20,             // tool calls per player: bucket size ...
  toolsPerSecond: 10,        // ... and refill rate
  keyframeS: 10,             // a full state frame every this many seconds
};

/**
 * A wait an AI can obey (every rate refusal it can get says one: the host, the helper, the World's share):
 * ms rounded UP to a tenth of a second, at least 0.1 s. → {ms, text} ('0.3 s'); ms is what retryMs says.
 * Rounded down or to the nearest, "wait 0.0 s" made an obedient AI retry at once and be refused again.
 */
export function retryWait(ms) {
  const r = Math.max(100, Math.ceil((Number(ms) || 0) / 100) * 100);
  return { ms: r, text: `${(r / 1000).toFixed(1)} s` };
}
