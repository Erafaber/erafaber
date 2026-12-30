// The relays of the old game's page (client/world-host.js, scripts/build-site.mjs --old), public ones among them. The page of the new World knows /relay on its own origin alone (client/tab-host.js).

/**
 * The relays a page uses when site-config.js names none, as on the Node development host
 * (scripts/build-site.mjs writes the site's list into dist/site-config.js, the project's relay
 * "/relay" on the site's own origin first, and the CSP's connect-src from it). own: none here (the
 * Node host runs no relay function; the static site's is cloud/worker.js). reserve: public Nostr
 * relays, used only while no own relay answers; their operators then see the player's IP address
 * (the page says so).
 * Chosen by scripts/measure-relays.mjs (NOTES.md "Relay link").
 */
export const DEFAULT_RELAYS = Object.freeze({
  own: Object.freeze([]),
  // measured 2026-12-13 (NOTES.md "Relay link"): each took 4 commands and a 4 KB block a second
  // and a 1.4 MB snapshot with no refusal; relay.damus.io, relay.nostr.net and offchain.pub refused
  // (rate limits, web of trust), relay.nostr.band did not answer
  reserve: Object.freeze([
    'wss://relay.primal.net',
    'wss://nos.lol',
    'wss://relay.snort.social',
    'wss://nostr.mom',
  ]),
});

/**
 * The relays of this site: SITE.relays (dist/site-config.js) when it lists any, else DEFAULT_RELAYS.
 * An entry that is a path ("/relay": the project's relay function on the site's own origin,
 * cloud/worker.js) becomes a WebSocket URL on `base` (the page's own address: wss:// on an https
 * page, ws:// on http); without a base (Node) such entries are left out.
 */
export function siteRelays(site, base = globalThis.location?.href) {
  const s = site && site.relays;
  const ok = (a) => Array.isArray(a) && a.every((u) => typeof u === 'string');
  if (s && ok(s.own) && ok(s.reserve) && s.own.length + s.reserve.length > 0) {
    const abs = (list) => list.flatMap((u) => {
      if (!u.startsWith('/') || u.startsWith('//')) return [u];
      if (!base) return [];
      const url = new URL(u, base);
      return url.protocol === 'https:' || url.protocol === 'http:' ? [`${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}${url.pathname}`] : [];
    });
    const own = abs(s.own), reserve = abs(s.reserve);
    if (own.length + reserve.length > 0) return { own, reserve };
  }
  return { own: [...DEFAULT_RELAYS.own], reserve: [...DEFAULT_RELAYS.reserve] };
}
