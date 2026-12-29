// The longest things the players of a shared World send one another (blockchain/CONTRACT.md, "Row 12c5b", "One connection"): the blocks somebody asks for, as long as blocks may be, through tab/players.js; and what the paces of the link (client/relay-link.js) and of the relay
// (cloud/relay-config.js) make of the last 120 blocks of a World of 24 busy lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINK_LIMITS } from '../../client/relay-link.js';
import { RELAY_LIMITS, bucket, take, waitFor } from '../../sim/relay-proto.js';
import { codec } from '../relay/codec-node.js';
import { codec as web } from '../relay/codec-web.js';
import { sha256 } from '../src/sha256.js';
import { KEEPERS, LIVE } from '../src/limits.js';
import { Players } from '../tab/players.js';
import { person, quickCrypto } from './keepers-bench.js';

/** Text that packs as badly as any the chain has: signatures and hashes. */
const noise = (n, seed) => { let s = ''; for (let i = 0; s.length < n; i++) s += sha256(seed + i); return s.slice(0, n); };
const settle = async (is) => { for (let i = 0; i < 400 && !is(); i++) await new Promise((r) => setTimeout(r, 5)); };

for (const [name, packs] of [['Node\'s', codec], ['the browsers\'', web]]) test(`an answer as long as one may be reaches the one who asked, and nobody else (${name} codec)`, async () => {
  const [a, b, c] = [await person('a'), await person('b'), await person('c')], ends = [], got = new Map([[a.pub, []], [b.pub, []], [c.pub, []]]), holders = [a.pub, b.pub, c.pub], genesis = sha256('long');
  const make = (me) => async ({ onMessage }) => { const names = new Set(), e = { accepted: new Set(), me, names, transport: sha256('t' + me.pub), take: onMessage }; ends.push(e); return { close() {}, join: async (n, { listen = true } = {}) => { if (listen) names.add(n); }, leave: (n) => names.delete(n), secret: '1'.repeat(64), send: async (n, data) => { assert.ok(data.length <= 4 * 1048576); for (const x of ends) if (x !== e && x.names.has(n)) setTimeout(() => x.take({ data, land: me.pub, stranger: !x.accepted.has(e.transport), transport: e.transport }), 1); }, setAccepted(list) { e.accepted = new Set(list.map((l) => l.transport)); }, transport: e.transport, up: true }; };
  const all = [a, b, c].map((me) => new Players({ clock: () => Date.now(), codec: packs, crypto: quickCrypto, genesis, make: make(me), me, on: { chat() {}, message: (from, text) => got.get(me.pub).push([from, text]), mine() {} }, random: () => 0.5, state: () => ({ coming: false, copy: holders, head: { at: 0, hash: genesis, height: 0 }, holders }), timers: { clearTimeout, setTimeout } }));
  try {
    for (const p of all) await p.open(); await settle(() => all.every((p) => p.reached === 2)); const text = 'page\n' + JSON.stringify({ texts: [noise(LIVE.block, 'x'), noise(LIVE.pageChars, 'y')] });
    all[0].send(b.pub, text); await settle(() => got.get(b.pub).some(([, t]) => t.length === text.length)); assert.ok(got.get(b.pub).some(([from, t]) => from === a.pub && t === text)); assert.ok(!got.get(c.pub).some(([, t]) => t.startsWith('page')));
  } finally { for (const p of all) p.close(); }
});

test('the last 120 blocks of 24 busy lands within the paces of the link and of the relay', async (t) => {
  /** Seconds until `pages` (characters of the payloads) are through: each asked for when the one before is there, which the pace of the sender decides, and none refused by whoever hears it or passes it on. */
  const seconds = (pages) => {
    const L = LINK_LIMITS, R = RELAY_LIMITS, piece = 16384; let now = 0; const s = [bucket(L.sendEventsBurst, L.sendEventsPerSecond, 0), bucket(L.sendCharsBurst, L.sendCharsPerSecond, 0)], r = [bucket(R.eventBurst, R.eventPerSecond, 0), bucket(R.bytesBurst, R.bytesPerSecond, 0), bucket(L.eventsBurst, L.eventsPerSecond, 0), bucket(L.charsBurst, L.charsPerSecond, 0)];
    for (const n of pages) { now += 100; for (let left = n; left > 0; left -= piece) { const chars = Math.ceil((Math.min(left, piece) + 700) / 3) * 4; now += Math.max(waitFor(s[0], 1, now), waitFor(s[1], chars, now)); take(s[0], 1, now); take(s[1], chars, now); assert.ok(take(r[0], 1, now) && take(r[1], chars + 700, now), 'refused by the relay'); assert.ok(take(r[2], 1, now) && take(r[3], chars, now), 'refused by who hears it'); } } return now / 1000;
  };
  const figures = {}; for (const [what, chars] of [['at work', 15348], ['building and trading', 52814], ['as long as they may be', 262144]]) {
    const pages = []; let left = KEEPERS.above; while (left > 0) { const n = Math.max(1, Math.min(left, LIVE.page, Math.floor(LIVE.pageChars / chars))); pages.push(4 * Math.ceil((await codec.pack(noise(n * chars, what))).length / 3) + 200); left -= n; }
    figures[what] = { characters: KEEPERS.above * chars, pages: pages.length, seconds: +seconds(pages).toFixed(1), sent: pages.reduce((a, b) => a + b, 0) };
  }
  t.diagnostic(JSON.stringify(figures)); assert.ok(figures['at work'].seconds < 5); assert.ok(figures['building and trading'].seconds < 15); assert.ok(figures['as long as they may be'].seconds < 60);
});
