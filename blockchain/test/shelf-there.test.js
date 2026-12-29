// Whom the relay's shelf names to who comes: the others that take part, and where they are heard (blockchain/relay/desk.js `here`, `who`; blockchain/CONTRACT.md, "Row 12c5b", "Nobody plays on beside others he does not hear"), in simulated time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELF } from '../relay/bounds.js';
import { NICK, thereText } from '../relay/wire.js';
import { person } from './keepers-bench.js';
import { Stand, firstOf, row } from './shelf-lib.js';

const WORLD = await row(3, 60), { W, texts } = WORLD;
const begun = async () => { const S = await new Stand(W, { at: 70 }).open(), r = await S.wait(S.one(W.founder).give(await firstOf(W, texts))); assert.equal(r.value.why, undefined, JSON.stringify(r)); return S; };
/** What a page says of its place in the rooms: by its shape alone here, for the relay does not look at it. */
const place = (n, since) => [n.toString(16).padStart(64, '0'), since, (n * 1000 + since).toString(16).padStart(8, '0').repeat(16)], nick = (x) => x[2].slice(0, NICK);
const seen = async (S, who, stated) => (await S.wait(who.read(true, stated))).value;

test('whoever takes part is named to the others with where it is heard, the lands of the last copy first; only those are counted, and of two connections of one key the later one', async () => {
  const S = await begun(), [a, b] = W.people, key = await person(900), A = S.one(a), B = S.one(b), K = S.one(key), [pa, pb, pk, pb2] = [place(1, 5), place(2, 6), place(3, 7), place(4, 9)];
  assert.deepEqual([(await seen(S, K, pk)).others, (await seen(S, A, pa)).others], [0, 0]);
  const L = await seen(S, B, pb); assert.equal(L.others, 1); assert.equal(L.who, nick(pa) + nick(pk)); assert.deepEqual((await S.wait(B.who())).value, [[a.pub, ...pa], [key.pub, ...pk]]);
  assert.equal((await seen(S, K, pk)).others, 2);
  // the same land on another computer, since later: it is named in the place of the first, and is nobody else to itself
  const B2 = S.one(b), l = await seen(S, B2, pb2); assert.equal(l.others, 1); const m = await seen(S, A, pa); assert.equal(m.others, 1); assert.equal(m.who, nick(pb2) + nick(pk));
  // it takes the land again on that computer: whoever knew its place sees that there is something new
  const pb3 = place(4, 12), n = await seen(S, B2, pb3); assert.equal(n.others, 1); assert.equal((await seen(S, A, pa)).who, nick(pb3) + nick(pk)); assert.notEqual(nick(pb3), nick(pb2)); assert.deepEqual((await S.wait(A.who())).value[0], [b.pub, ...pb3]);
});

test('nobody is named by the word of another, nor without a place, nor once it is silent or gone', async () => {
  const S = await begun(), [a, b, c] = W.people, A = S.one(a), B = S.one(b), C = S.one(c); await seen(S, A, place(1, 5));
  // b's key, signed by c; c's own signature for another connection; a place that is none
  const sent = async (who, x) => { who.guest.hear(JSON.stringify(['here', 700, ...x])); await S.run(100); }, L = (await S.wait(C.read())).value, sig = await c.sign(thereText(W.gh, L.you));
  await sent(C, [b.pub, sig, place(2, 6)]); await sent(B, [c.pub, sig, place(2, 6)]); await sent(C, [c.pub, sig, ['x', 1, 2]]); assert.equal((await seen(S, A, place(1, 5))).who, '');
  await sent(C, [c.pub, sig, place(3, 8)]); assert.equal((await seen(S, A, place(1, 5))).others, 1); await S.run(SHELF.there + 1000); assert.equal((await seen(S, A, place(1, 5))).others, 0);
  await sent(C, [c.pub, sig, place(3, 8)]); assert.equal((await seen(S, A, place(1, 5))).others, 1); C.close(); assert.deepEqual((await S.wait(A.who())).value, []);
});
