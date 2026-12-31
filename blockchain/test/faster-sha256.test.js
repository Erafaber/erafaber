// The box's SHA-256 against Node's own (src/sha256.js, blockchain/CONTRACT.md row 12d), the hashes of the tree of the state digest, and the state digest itself against one worked out whole from its definition (src/state-store.js, the top).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { hashPair, hashTexts, hexOf, sha256 } from '../src/sha256.js';
import { BUCKETS, StateStore, bucketOf } from '../src/state-store.js';
import { quote } from '../src/values.js';
import { pinned } from '../tab/pin.js';
import { worldData } from '../tab/data.mjs';

const node = (t) => createHash('sha256').update(t, 'latin1').digest('hex');
let s = 99; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
/** n characters from 0 to 255, every one of them met. */
const bytes = (n) => { let t = ''; for (let i = 0; i < n; i++) t += String.fromCharCode(rnd(256)); return t; };

test('the vectors of FIPS 180-4', () => {
  assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'); assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  assert.equal(sha256('abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu'), 'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1');
  assert.equal(sha256('a'.repeat(1000000)), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});
test('every length from 0 to 300, around every multiple of 64 to 4,096, and a megabyte, as Node hashes them', () => {
  const long = bytes(4200); for (let n = 0; n <= 300; n++) assert.equal(sha256(long.slice(n, 2 * n)), node(long.slice(n, 2 * n)), String(n));
  for (let m = 64; m <= 4096; m += 64) for (let n = m - 10; n <= m + 2; n++) assert.equal(sha256(long.slice(0, n)), node(long.slice(0, n)), String(n));
  const mega = bytes(1048576); assert.equal(sha256(mega), node(mega)); assert.equal(sha256(mega.slice(3), mega.slice(0, 3)), node(mega));
});
test('every split between head and text gives the digest of the two joined', () => {
  for (const n of [0, 1, 3, 4, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129, 200]) { const t = bytes(n), want = node(t); for (let p = 0; p <= n; p++) assert.equal(sha256(t.slice(p), t.slice(0, p)), want, `${p} of ${n}`); }
});
test('a character above 255 is refused wherever it stands, and the next digest is right all the same', () => {
  for (const n of [1, 4, 5, 63, 64, 65, 130]) for (let i = 0; i < n; i++) { const t = 'x'.repeat(i) + '\u0100' + 'x'.repeat(n - i - 1); for (const p of [0, i, i + 1]) assert.throws(() => sha256(t.slice(p), t.slice(0, p)), /a character above 255/); assert.equal(sha256('abc'), node('abc')); }
  assert.equal(sha256('\u00ff\u0000\u0080'), node('\u00ff\u0000\u0080'));
});
test('the hashes of the tree: two digests side by side, and digests one after another, as their hex texts hash', () => {
  const words = new Int32Array(8 * 8), out = new Int32Array(8 * 3), edge = [0, -1, 0x09a0f9af | 0, 0x9a0f9af0 | 0, 0x7fffffff, -2147483648, 0x01234567, 0x89abcdef | 0];
  for (let k = 0; k < 400; k++) { for (let i = 0; i < 64; i++) words[i] = k < 8 ? edge[(i + k) % 8] : rnd(65536) << 16 | rnd(65536); const p = rnd(7), left = hexOf(words, p), right = hexOf(words, p + 1); assert.match(left, /^[0-9a-f]{64}$/); assert.equal(left, Array.from({ length: 8 }, (_, i) => (words[8 * p + i] >>> 0).toString(16).padStart(8, '0')).join('')); hashPair(words, p, out, 1); assert.equal(hexOf(out, 1), node(left + right)); }
  assert.deepEqual([...out.slice(0, 8), ...out.slice(16)], Array(16).fill(0), 'only its own place is written');
  for (let n = 0; n <= 20; n++) { const list = Array.from({ length: n }, (_, i) => node(n + '/' + i)); hashTexts(list, out, 2); assert.equal(hexOf(out, 2), node(list.join(''))); }
  assert.throws(() => hashTexts([node('a'), 'ab'], out, 0), /box defect/); hashPair(words, 0, words, 0); assert.match(hexOf(words, 0), /^[0-9a-f]{64}$/);
});

/** The digest of a set of pairs, whole, from what the top of state-store.js says, with Node's SHA-256. */
const whole = (pairs) => {
  const buckets = Array.from({ length: BUCKETS }, () => []); for (const [k, v] of [...pairs].sort(([a], [b]) => (a < b ? -1 : 1))) buckets[parseInt(node(quote(k)).slice(0, 3), 16)].push(node(quote(k) + ' ' + v));
  let row = buckets.map((b) => node(b.join(''))); while (row.length > 1) row = Array.from({ length: row.length / 2 }, (_, i) => node(row[2 * i] + row[2 * i + 1])); return node('erafaber-chain-state:v1\n' + row[0]);
};
test('the state digest, kept up through writes, deletes and blocks that are undone, is the one worked out whole', () => {
  const st = new StateStore(), is = new Map(), same = (what) => assert.equal(st.digest(), whole(is), what); same('of nothing');
  // keys of one bucket too, where each change moves the others
  const crowd = []; for (let i = 0; crowd.length < 6; i++) if (bucketOf('c' + i) < 3) crowd.push('c' + i); const key = () => (rnd(3) === 0 ? crowd[rnd(crowd.length)] : rnd(9) === 0 ? 'ā"' + rnd(5) : 'k/' + rnd(60)), write = () => { const k = key(), v = rnd(3) === 0 ? null : '[' + rnd(4) + ']'; st.apply([[k, v]]); return [k, v]; };
  for (let r = 0; r < 60; r++) {
    st.begin(); const wrote = Array.from({ length: rnd(12) }, write); if (rnd(2)) st.digest();
    if (rnd(3) === 0) st.rollback(); else { st.commit(); for (const [k, v] of wrote) if (v === null) is.delete(k); else is.set(k, v); }
    same('round ' + r); assert.deepEqual(st.pairs(), [...is].sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  assert.equal(StateStore.fromPairs([...is]).digest(), whole(is)); const w = { ...st.work }; st.apply([...is]); st.digest(); assert.deepEqual(st.work, w, 'what did not change is not hashed again');
  const [[k]] = is; st.apply([[k, '"new"']]); st.digest(); assert.deepEqual({ buckets: st.work.buckets - w.buckets, leaves: st.work.leaves - w.leaves, nodes: st.work.nodes - w.nodes }, { buckets: 1, leaves: 1, nodes: 12 });
});

test('the World that cloud/world.json pins still begins alike', () => {
  const pin = JSON.parse(fs.readFileSync(new URL('../../cloud/world.json', import.meta.url), 'utf8')); assert.notEqual(pinned(pin, worldData(pin.build)), null); assert.equal(pinned({ ...pin, genesis: 'ab'.repeat(32) }, worldData(pin.build)), null);
});
