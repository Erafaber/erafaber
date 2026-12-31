import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuth, toHex, fromHex, isPublicKeyHex, JOIN_PREFIX, joinText } from '../net/auth.js';

const HOST = 'play.example:443';

const ED = { name: 'Ed25519' };
async function newPair() {
  const pair = await crypto.subtle.generateKey(ED, true, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const signText = async (text) => toHex(new Uint8Array(await crypto.subtle.sign(ED, pair.privateKey, new TextEncoder().encode(text))));
  const signNonce = (nonce, host = HOST) => signText(joinText(host, nonce));
  return { pub, signNonce, signText };
}
const rng = (a) => crypto.getRandomValues(a);

test('hex helpers round-trip and reject malformed input', () => {
  const b = new Uint8Array([0, 1, 15, 16, 255]);
  assert.equal(toHex(b), '00010f10ff');
  assert.deepEqual([...fromHex('00010f10FF')], [...b]);
  for (const bad of ['abc', 'zz', 12, null, undefined, 'a b']) assert.equal(fromHex(bad), null);
  assert.ok(isPublicKeyHex('a'.repeat(64)) && !isPublicKeyHex('A'.repeat(64)) && !isPublicKeyHex('a'.repeat(63)));
});

test('newNonce: 32 hex chars, from the supplied source, different each time', () => {
  const auth = createAuth();
  const a = auth.newNonce(rng), b = auth.newNonce(rng);
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
  // the bare method works too, and a deterministic source gives a deterministic nonce
  assert.match(auth.newNonce(crypto.getRandomValues), /^[0-9a-f]{32}$/);
  assert.equal(auth.newNonce((arr) => arr.fill(7)), '07'.repeat(16));
});

test('verifyJoin accepts a valid signature over the nonce', async () => {
  const auth = createAuth();
  const { pub, signNonce } = await newPair();
  const nonce = auth.newNonce(rng);
  assert.equal(joinText(HOST, nonce), `${JOIN_PREFIX}${HOST}:${nonce}`);
  assert.equal(await auth.verifyJoin({ pub, sig: await signNonce(nonce), nonce, hostId: HOST }), true);
});

test('verifyJoin rejects a wrong nonce, a wrong key, a wrong prefix, another host and a flipped bit', async () => {
  const auth = createAuth();
  const A = await newPair(), B = await newPair();
  const n1 = auth.newNonce(rng), n2 = auth.newNonce(rng);
  const sig = await A.signNonce(n1);
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig, nonce: n1, hostId: HOST }), true);
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig, nonce: n2, hostId: HOST }), false, 'signature is for another nonce');
  assert.equal(await auth.verifyJoin({ pub: B.pub, sig, nonce: n1, hostId: HOST }), false, 'signed by another key');
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig: await A.signText('other:' + HOST + ':' + n1), nonce: n1, hostId: HOST }), false);
  // the relay: a signature made for host M does not verify at host H with the same nonce
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig: await A.signNonce(n1, 'evil.example'), nonce: n1, hostId: HOST }), false, 'signed for another host');
  // the stage 2a format without a host is refused
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig: await A.signText(JOIN_PREFIX + n1), nonce: n1, hostId: HOST }), false, 'signed without a host');
  const flipped = (sig[0] === '0' ? '1' : '0') + sig.slice(1);
  assert.equal(await auth.verifyJoin({ pub: A.pub, sig: flipped, nonce: n1, hostId: HOST }), false);
});

test('verifyJoin rejects malformed input without throwing', async () => {
  const auth = createAuth();
  const { pub, signNonce } = await newPair();
  const nonce = auth.newNonce(rng);
  const sig = await signNonce(nonce);
  assert.equal(await auth.verifyJoin({ pub, sig, nonce, hostId: HOST }), true);
  const h = (c) => ({ ...c, hostId: HOST });        // only the named field is wrong
  const cases = [
    undefined, null, 42, 'x', [], {},
    { pub, sig, nonce },                            // no host
    { pub, sig, nonce, hostId: '' },
    { pub, sig, nonce, hostId: 'with space' },
    { pub, sig, nonce, hostId: 'x'.repeat(256) },
    h({ pub, sig }),                                // no nonce
    h({ pub, sig, nonce: 5 }),
    h({ pub: pub.slice(2), sig, nonce }),           // short key
    h({ pub: pub + '00', sig, nonce }),
    h({ pub: 'g'.repeat(64), sig, nonce }),         // not hex
    h({ pub: pub.toUpperCase(), sig, nonce }),      // only lowercase is accepted
    h({ pub: '0'.repeat(64), sig, nonce }),         // well-formed but not a valid verifier
    h({ pub, sig: sig.slice(2), nonce }),
    h({ pub, sig: 'zz' + sig.slice(2), nonce }),
    h({ pub, sig: null, nonce }),
    h({ pub: { toString: () => pub }, sig, nonce }), // not a string
    h({ pub, sig, nonce: nonce.slice(1) }),
    h({ pub, sig, nonce: nonce.toUpperCase() }),
  ];
  for (const c of cases) assert.equal(await auth.verifyJoin(c), false, JSON.stringify(c));
});

// Replay of an old nonce is NOT detected here: verifyJoin only checks the signature for the
// nonce it is given. The caller (client/tab-host.js) must hand out a fresh nonce per connection and
// forget it after one join attempt. This test documents that contract.
test('verifyJoin is stateless: a captured join verifies again, so the caller must retire nonces', async () => {
  const auth = createAuth();
  const { pub, signNonce } = await newPair();
  const nonce = auth.newNonce(rng);
  const join = { pub, sig: await signNonce(nonce), nonce, hostId: HOST };
  assert.equal(await auth.verifyJoin(join), true);
  assert.equal(await auth.verifyJoin(join), true);
});
