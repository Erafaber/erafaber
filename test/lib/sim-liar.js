// A lying relay in memory, on virtual time (test/lib/sim-clock.js): what test/real/relay.test.js
// lyingRelay() is over a real WebSocket server, as a provider for client/relay-link.js RelayLink.
// It ignores filters and limits and sends every event to every subscribed link (a misbehaving or
// malicious relay), so a test can hand a link any event and watch what the link itself drops.
//
//   const liar = new SimLiar(clock, { url, latencyMs })
//   const link = new RelayLink({ provider: liar.provider(), now: clock.now, ... })
//   liar.inject(ev)        // to every subscribed link, latencyMs later (virtual), in order
//
// What a link publishes is answered (the real one says OK) and injected the same way. The
// provider's report (stats().relays) has the fields the link's tests read: url, connected,
// subscribed. Nothing here checks anything: the link's checks are the ones under test.
export class SimLiar {
  constructor(clock, { url = 'wss://liar.sim', latencyMs = 20 } = {}) {
    this.clock = clock;
    this.url = url;
    this.latencyMs = latencyMs;
    this.subs = new Set();
    this.injected = 0;
  }

  /** Every subscribed link gets `ev` after latencyMs (the same object for all: links copy what they keep). */
  inject(ev) {
    this.injected++;
    const to = [...this.subs].filter((p) => p.filters);
    this.clock.timers.setTimeout(() => { for (const p of to) if (p.handlers && p.filters) p.handlers.event(ev, this.url); }, this.latencyMs);
  }

  /** A provider (client/relay-link.js "Providers") for one link. */
  provider() {
    const liar = this;
    const p = {
      name: 'liar', handlers: null, filters: null, published: 0,
      start(handlers) { p.handlers = handlers; liar.subs.add(p); },
      setFilter(f) { p.filters = Array.isArray(f) && f.length ? f : null; },
      publish(ev) { p.published++; liar.inject(ev); },
      relays() { return [{ url: liar.url, role: 'own', state: 'open', connected: true, subscribed: !!p.filters, accepted: p.published, refused: 0, reconnects: 0 }]; },
      usingReserve() { return false; },
      close() { liar.subs.delete(p); p.handlers = null; p.filters = null; },
    };
    return p;
  }
}
