// The pure parts of the cloud relay's configuration (cloud/relay-config.js): the client address a
// budget is charged to (sourceOf, prefixOf, clientAddress), the CLOUD bounds' memory budget, and that
// a whole World fits its bounds: its lands behind one address, the lists of its filters, its open room.
// Nothing here starts the Worker; what needs it is in test/real/cloud.test.js and
// test/real/cloud-shared.test.js (`npm run test:real`; NOTES.md "Tests split: pure and real").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOUD, cloudLimits, sourceOf, prefixOf, clientAddress } from '../cloud/relay-config.js';
import { LAND_NUMBERS } from '../blockchain/game/lands-numbers.js';
import { playersLimits } from '../blockchain/relay/limits.js';
import { roomsOf } from '../blockchain/relay/wire.js';
import { LINK } from '../blockchain/tab/players.js';
import { roomFromName } from '../client/relay-crypto.js';
import { RELAY_LIMITS, RELAY_PROTO } from '../net/relay-proto.js';
import { WORK } from '../net/relay-work.js';

test('the client address: IPv4 whole, IPv6 by its /64, IPv4-mapped as IPv4, anything else one shared "unknown"', () => {
  assert.equal(sourceOf('203.0.113.7'), '203.0.113.7');
  assert.equal(sourceOf('2001:db8:1:2::a'), '2001:db8:1:2::/64');
  assert.equal(sourceOf('2001:DB8:1:2:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64');
  assert.equal(sourceOf('2001:0db8:0001:0002:0:0:0:1'), '2001:db8:1:2::/64');
  assert.notEqual(sourceOf('2001:db8:1:3::a'), sourceOf('2001:db8:1:2::a'));
  assert.equal(sourceOf('::ffff:198.51.100.9'), '198.51.100.9');
  assert.equal(sourceOf('fe80::1%eth0'), 'fe80:0:0:0::/64');
  for (const junk of ['', 'x', '1.2.3.256', '01.2.3.4', '1::2::3', '1:2:3:4:5:6:7:8:9', null, undefined, 'a'.repeat(100)]) assert.equal(sourceOf(junk), 'unknown', String(junk));
  // the wider group of an IPv6 address: its /48 (CLOUD.maxConnectionsPerPrefix); none for IPv4
  assert.equal(prefixOf('2001:db8:56:f::1'), '2001:db8:56::/48');
  assert.equal(prefixOf('2001:db8:56:0::1'), prefixOf('2001:db8:56:ff:1::2'));
  assert.notEqual(prefixOf('2001:db8:57::1'), prefixOf('2001:db8:56::1'));
  for (const v4 of ['203.0.113.7', '::ffff:198.51.100.9', 'x', '', null]) assert.equal(prefixOf(v4), null, String(v4));
  // the address is CF-Connecting-IP only: CF-Connecting-IPv6 is set by Cloudflare only for Pseudo
  // IPv4 "overwrite" zones (not workers.dev), so there only a client could send it
  assert.equal(clientAddress(new Headers({ 'CF-Connecting-IP': '203.0.113.5', 'CF-Connecting-IPv6': '2001:db8::1' })), '203.0.113.5');
  assert.equal(clientAddress(new Headers({ 'CF-Connecting-IPv6': '2001:db8::1' })), '');
});


test('CLOUD: the worst case of unread frames fits the memory budget, and an honest snapshot burst fits one socket', () => {
  const MiB = 1024 * 1024;
  const worstUnread = CLOUD.maxUnreadTotal + CLOUD.maxConnections * (CLOUD.unreadAlways + 256);
  assert.ok(worstUnread <= 41 * MiB, `worst unread ${worstUnread}`);   // NOTES.md "Cloud relay": 40.1 MiB
  // with frames waiting to be checked and every subscription: under the 128 MB of an isolate, with room for the rest
  assert.ok(worstUnread + CLOUD.maxPendingTotal + CLOUD.maxConnections * 2 * 40 * 1024 <= 96 * MiB);
  // a 1.4 MB snapshot: 86 pieces of RELAY_PROTO.PIECE_BYTES, sealed and base64 about 23.3 KB each on the wire, on two subscriptions
  const pieces = Math.ceil(1.4e6 / RELAY_PROTO.PIECE_BYTES);
  assert.ok(2 * pieces * 23.3e3 <= CLOUD.maxBufferedBytes, 'a reader that reads nothing while a snapshot arrives on two subscriptions keeps it');
  assert.ok(CLOUD.unreadAlways >= 40 * 1024 + 256, 'one largest message always fits what a socket may always hold');
});

test('a whole World behind one address fits the relay, a filter holds every key a page listens to, and page and relay name the same open room', async () => {
  const lands = LAND_NUMBERS.claim.lands, genesis = 'a'.repeat(64);
  assert.ok(CLOUD.maxConnectionsPerSource >= lands + 8, 'every land and some who watch, behind one address');
  assert.ok(CLOUD.maxConnectionsPerPrefix >= CLOUD.maxConnectionsPerSource);
  const limits = await playersLimits(genesis);
  // the keys heard last, the other pages of the player's own key, and the page's own (client/relay-link.js _filters)
  const listed = LINK.accepted + LINK.twins + 1;
  assert.ok(listed >= lands + LINK.peers, 'every land and the keys without one that are remembered');
  assert.ok(limits.maxFilterValues >= listed, `${listed} keys in a filter`);
  assert.ok(RELAY_LIMITS.maxFilterValues >= listed);
  // the room in which the work is asked: the relay asks it there and nowhere else, so a page must mean the same one
  const rooms = roomsOf(genesis);
  assert.deepEqual(limits.openRooms, [(await roomFromName(rooms.open)).id]);
  assert.ok(![rooms.all, rooms.to(genesis)].includes(rooms.open));
  assert.deepEqual(limits.work, { genesis, bits: WORK.BITS });
  assert.throws(() => cloudLimits({ genesis: 'x', bits: WORK.BITS }), /genesis/);
  assert.throws(() => cloudLimits({ genesis, bits: 0 }), /bits/);
});
