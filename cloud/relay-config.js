// The project's relay function on Cloudflare (cloud/worker.js): what it is configured with, as pure
// functions with no Cloudflare import, so the Worker, the site build and the tests share them.
// Decisions and sources: NOTES.md "Cloud relay"; the contract: docs/plan/stage2.md "Transports"
// (what cloud-relay must do) and "Site build".
import { RELAY_PROTO, RELAY_LIMITS, sha256Hex, isHex64 } from '../sim/relay-proto.js';
import { WORK } from '../sim/relay-work.js';

/**
 * The path of the relay on the site's own origin. The page lists it as a relative URL in
 * SITE.relays.own (the build's default), so it needs no host of its own in the CSP: connect-src
 * 'self' covers a WebSocket to the page's own host. cloud/wrangler.jsonc names it in
 * assets.run_worker_first (test/cloud.test.js checks the two agree).
 */
export const RELAY_PATH = '/relay';

/** The room id the relays see for a room name (client/relay-crypto.js roomFromName: the same text). */
export const roomIdOf = (name) => sha256Hex(`erafaber-room:v1\n${name}`);

/**
 * The Worker's own bounds, around RelayCore (cloud/worker.js), per World (one Durable Object).
 * Memory: 128 MB per isolate (NOTES.md "Cloud relay"); these keep the worst case of what clients
 * can make it hold well under that, so nobody can get the object reset (and its limits with it) by
 * filling its memory.
 */
export const CLOUD = Object.freeze({
  maxConnections: 256,            // all addresses together (24 lands, watchers; 100 tabs fit)
  // one address (IPv4) or one /64 (IPv6): a household, a school or an office behind one NAT, where
  // every land of the World and 16 watchers may sit (world-node: the World's 24 lands behind one
  // address must not be refused, or the refused tabs move to the reserve; was 16). The memory
  // bounds below rest on maxConnections only, so they hold; 7 addresses (was 16) can now fill the
  // relay, which then reclaims idle places (reclaimIdleMs) as before.
  maxConnectionsPerSource: 40,
  maxConnectionsPerPrefix: 64,    // one IPv6 /48 (prefixOf): a delegated home /56 or a site cannot take every place through its many /64s (was 32)
  connectBurst: 48, connectPerSecond: 0.5,   // new connections per source: all 40 places at once, then one per 2 s (the link backs off 1, 2, 4 ... 30 s; was 20)
  maxPendingBytes: 1024 * 1024,   // frames of one connection waiting to be handled (the link sends at most 1 MiB burst)
  maxPendingTotal: 32 * 1024 * 1024,         // all connections together
  // frames the object has sent and the client has not read yet (WebSocket bufferedAmount). workerd
  // keeps them until the client reads them or its connection ends, even after close(): it has no way
  // to abort a socket (NOTES.md "Cloud relay"). So a socket the relay closes keeps its place until its
  // close/error event or until its bufferedAmount reads 0, and the bounds count live AND closing sockets.
  // Per socket: over maxBufferedBytes it is closed (1008 "not reading"). An honest tab reads as fast as
  // the relay sends; its largest burst is a publisher's (client/relay-link.js sendCharsBurst 1 MiB /
  // sendEventsBurst 40 events, about 0.93 MB, then 640 KiB/s), so a 1.4 MB snapshot (86 pieces, about
  // 2.0 MB on the wire) on two subscriptions is at most about 4.0 MB unread for a reader that reads
  // nothing while it arrives, and far less for one that reads.
  maxBufferedBytes: 4 * 1024 * 1024,
  // In all: a frame that leaves its socket at most unreadAlways unread is always sent (a socket that
  // reads keeps receiving, whatever the others hold); beyond that only while the sum over live and
  // closing sockets stays under maxUnreadTotal, else the socket is closed (1008 "not reading: relay
  // busy"). Worst case, every place held by a non-reader from many addresses: maxUnreadTotal +
  // maxConnections x (unreadAlways + a close frame or NOTICE, under 256 B) = 24 MiB + 256 x 64.25 KiB
  // = 40.1 MiB unread. With the 32 MiB of frames waiting (maxPendingTotal) and 20 MiB of subscriptions,
  // 92.1 MiB at most of the 128 MB, the rest for RelayCore's maps and the isolate.
  unreadAlways: 64 * 1024,
  maxUnreadTotal: 24 * 1024 * 1024,
  // when the relay is full, a newcomer takes the place of a connection that holds it for nothing:
  // first one without a subscription open for reclaimUnsubscribedMs, else the one whose last accepted
  // event (or its opening) is the oldest, if older than reclaimIdleMs; otherwise 503
  reclaimUnsubscribedMs: 10000,
  reclaimIdleMs: 60000,
  maxSourceTracked: 10000,        // connect buckets kept (least recently used evicted)
});

/**
 * The RelayCore limits of the World's relay (sim/relay-proto.js RELAY_LIMITS for the rest):
 * docs/plan/stage2.md "Transports", what cloud-relay must configure. genesis: the World's genesis
 * id; bits: SITE.relayWork.bits (the same fixed difficulty the page searches at); openRooms: the
 * room ids of the World's open rooms (worldOpenRooms).
 */
export function cloudLimits({ genesis, bits, openRooms = [] }) {
  if (!isHex64(genesis)) throw new Error('cloudLimits: genesis must be the World genesis id (64 hex)');
  if (!Number.isInteger(bits) || bits < 1 || bits > 40) throw new Error('cloudLimits: bits must be an integer from 1 to 40');
  return {
    kinds: [RELAY_PROTO.KIND],                  // the game's one ephemeral kind, nothing else
    work: { genesis, bits },                    // the relay checks the proof of work itself
    openRooms: openRooms.length ? [...openRooms] : null,
    openBurst: 10, openPerSecond: 1 / 6,        // join requests per address: 10, then one per 6 s
    worldNewKeys: { burst: 20, perSecond: 2 },  // keys new to the open rooms, all addresses together
    // the cost of checking, per address over all its connections (a tab sends at most 25 events a second, 40 burst)
    sourceEventBurst: 200, sourceEventPerSecond: 100,
    sourceBytesBurst: 8 * 1024 * 1024, sourceBytesPerSecond: 4 * 1024 * 1024,
    // what one connection can make the object hold: the link keeps one subscription of two filters,
    // and its largest event is about 23.3 KB on the wire (RELAY_PROTO.PIECE_BYTES sealed, base64)
    maxSubscriptions: 2,
    maxFilters: 4,
    // values per filter list: a World link lists the 24 lands' transport keys, at most 64 keys heard in
    // rosters (sim/world-node.js), its own, and a few rooms; 1000 (RelayCore's default) let idle
    // connections make every event cost 3 times more to match (BACKLOG, filter size). world-node.
    maxFilterValues: 128,
    maxMessageBytes: 40 * 1024,
    maxContentChars: RELAY_PROTO.MAX_CONTENT_CHARS,
    maxSources: 10000,
    maxAuthors: 20000,
    openKeys: 20000,
    recentIds: 20000,
  };
}

/**
 * The room ids of the World's open rooms, from SITE.relayOpenRooms: room names, where "{genesis}"
 * stands for the World's genesis id. Empty until delivery one-world names them; until then the
 * relay still treats every event with a proof-of-work tag as an open-room event and checks it.
 */
export async function worldOpenRooms(site, genesis) {
  const names = Array.isArray(site?.relayOpenRooms) ? site.relayOpenRooms : [];
  const out = [];
  for (const n of names) {
    if (typeof n !== 'string' || !n) throw new Error('SITE.relayOpenRooms: room names (strings)');
    out.push(await roomIdOf(n.split('{genesis}').join(genesis)));
  }
  return out;
}

/** The difficulty the page searches at (client/relay-link.js siteWork): SITE.relayWork.bits, else WORK.BITS. */
export function siteBits(site) {
  const b = site?.relayWork?.bits;
  return Number.isInteger(b) && b >= 1 && b <= 40 ? b : WORK.BITS;
}

// ---------- the client's address ----------

/** 8 groups of 16 bits of an IPv6 address in text, or null. Handles "::" and an IPv4 tail. */
function ipv6Groups(text) {
  let s = text.toLowerCase();
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return null;
  let tail = [];
  const dot = s.lastIndexOf(':');
  if (s.slice(dot + 1).includes('.')) {
    const v4 = ipv4(s.slice(dot + 1));
    if (!v4) return null;
    const p = v4.split('.').map(Number);
    tail = [(p[0] << 8) | p[1], (p[2] << 8) | p[3]];
    s = s.slice(0, dot + 1);                              // "...:" or "...::"
    if (!s.endsWith('::')) s = s.slice(0, -1);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const part = (x) => (x === '' ? [] : x.split(':'));
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  if ([...head, ...rest].some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  const known = head.length + rest.length + tail.length;
  if (halves.length === 1 ? known !== 8 : known > 7) return null;
  const zeros = halves.length === 2 ? Array(8 - known).fill(0) : [];
  return [...head.map((g) => parseInt(g, 16)), ...zeros, ...rest.map((g) => parseInt(g, 16)), ...tail];
}
function ipv4(text) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (!m || m.slice(1).some((x) => Number(x) > 255 || (x.length > 1 && x[0] === '0'))) return null;
  return m.slice(1).map(Number).join('.');
}

/**
 * The SOURCE of a connection for the relay's per-address budgets, from the client address
 * Cloudflare gives the Worker: IPv4 whole ("203.0.113.7"), IPv6 grouped by its /64
 * ("2001:db8:1:2::/64", so one host cannot rotate through the 2^64 addresses of its own network),
 * an IPv4-mapped IPv6 address as its IPv4. Unknown or malformed: "unknown" (all such clients share
 * one budget). Kept only in the relay's bucket maps, never logged or stored.
 */
export function sourceOf(address) {
  if (typeof address !== 'string' || !address || address.length > 64) return 'unknown';
  const a = address.trim();
  const v4 = ipv4(a);
  if (v4) return v4;
  const g = ipv6Groups(a);
  if (!g) return 'unknown';
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}

/**
 * The wider group of an address for CLOUD.maxConnectionsPerPrefix: an IPv6 address's /48
 * ("2001:db8:1::/48"), null for IPv4 (and IPv4-mapped) and anything malformed (no wider group).
 */
export function prefixOf(address) {
  if (typeof address !== 'string' || !address || address.length > 64) return null;
  const a = address.trim();
  if (ipv4(a)) return null;
  const g = ipv6Groups(a);
  if (!g) return null;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return null;
  return `${g.slice(0, 3).map((x) => x.toString(16)).join(':')}::/48`;
}

/**
 * The client's address from the request headers of the Worker: CF-Connecting-IP only. Cloudflare
 * sets it from the connection. CF-Connecting-IPv6 is deliberately NOT read: Cloudflare sets it only
 * for a zone with Pseudo IPv4 in "overwrite" mode, which a workers.dev address does not have, so
 * there the only party that could send it is the client itself (NOTES.md "Cloud relay"). wrangler dev
 * sets CF-Connecting-IP from the socket's address unless the client sends one (local tests use that).
 */
export function clientAddress(headers) {
  return headers.get('cf-connecting-ip') || '';
}

/** Headers of the responses the Worker makes itself (_headers covers only static assets). */
export const WORKER_HEADERS = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
});

export { RELAY_LIMITS };
