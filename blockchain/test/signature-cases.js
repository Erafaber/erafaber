// The signature cases the chain's verify must answer alike in every engine (crypto.js, edwards.js):
// keys and R of small order, points written in two ways, S at or above L, keys of mixed order. Raw
// WebCrypto answers several of them differently in Node 26, Chromium 159 and Firefox 155 (NOTES.md,
// "Blockchain: registry and blocks"); the chain's verify must give `expect` in each. Built in the
// engine that runs them (the same module in Node and in a browser), from a fixed scalar, so every
// engine sees the same cases.
//
//   const cases = await signatureCases(ed25519)   [{what, pub, sig, text, expect}]
//   await signatureFailures(ed25519)              the cases whose answer is not `expect` ([] when none)

import { decode, encode, add, times, toLittleEndian, littleEndian, L } from '../src/edwards.js';

const P = (1n << 255n) - 19n;
const TEXT = 'erafaber-chain-order:v1\nthe signature cases';
const bytesOf = (text) => { const b = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) b[i] = text.charCodeAt(i); return b; };
const fromHex = (h) => { const b = new Uint8Array(h.length >> 1); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16); return b; };

/** The base point (y = 4/5). */
function base() {
  let inv = 1n, b = 5n, e = P - 2n;
  while (e > 0n) { if (e & 1n) inv = (inv * b) % P; b = (b * b) % P; e >>= 1n; }
  return decode(toLittleEndian((4n * inv) % P));
}
/** k = SHA-512(R || A || text) mod L, as Ed25519 computes it. */
async function challenge(R, A, text) {
  const m = new Uint8Array([...fromHex(R), ...fromHex(A), ...bytesOf(text)]);
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-512', m));
  let n = 0n;
  for (let i = 63; i >= 0; i--) n = (n << 8n) | BigInt(h[i]);
  return n % L;
}

export async function signatureCases(ed25519) {
  const out = [];
  const c = (what, pub, sig, expect, text = TEXT) => out.push({ what, pub, sig, text, expect });
  const B = base();
  const T8 = decode('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a'); // of order 8
  const s = await ed25519.signer('5e' + '00'.repeat(31));
  const good = await s.sign(TEXT);
  c('a good signature', s.pub, good, true);
  c('a good signature of another text', s.pub, good, false, TEXT + '.');
  c('S + L: the same signature written another way', s.pub, good.slice(0, 64) + toLittleEndian(littleEndian(good, 64) + L), false);
  const ID = '01' + '00'.repeat(31), IDNEG = '01' + '00'.repeat(30) + '80', IDP = 'ee' + 'ff'.repeat(30) + '7f', IDPNEG = 'ee' + 'ff'.repeat(31);
  const O2 = 'ec' + 'ff'.repeat(30) + '7f', O4 = '00'.repeat(32), O4N = '00'.repeat(31) + '80', Z = '00'.repeat(32);
  c('the neutral key, R neutral, S = 0 (signs anything)', ID, ID + Z, false);
  c('the neutral key, R neutral with the sign bit', ID, IDNEG + Z, false);
  c('the neutral key with the sign bit', IDNEG, ID + Z, false);
  c('the neutral key written y = p + 1', IDP, ID + Z, false);
  c('the neutral key written y = p + 1 with the sign bit', IDPNEG, ID + Z, false);
  c('the neutral key, R written y = p + 1', ID, IDP + Z, false);
  c('the neutral key, S = L', ID, ID + toLittleEndian(L), false);
  c('a key of order 2, R neutral', O2, ID + Z, false);
  c('a key of order 2, R the key', O2, O2 + Z, false);
  for (const [n, r] of [['neutral', ID], ['of order 2', O2], ['of order 4', O4], ['of order 4, negated', O4N]]) {
    c('a key of order 4, R ' + n, O4, r + Z, false);
    c('a key of order 4 negated, R ' + n, O4N, r + Z, false);
  }
  c('a key of order 8, R neutral', encode(T8), ID + Z, false);
  c('a good key, R neutral, S = 0', s.pub, ID + Z, false);
  c('a key with no point', 'ff'.repeat(31) + '0f', good, false);
  // keys of mixed order (an honest key plus a point of order 8), signed by whoever knows the scalar
  const a = 0x1d2c3b4a59687706n;
  const honest = encode(times(B, a)), mixed = encode(add(times(B, a), T8));
  const found = {};
  for (let r = 1000n; Object.keys(found).length < 2; r++) {
    const R = encode(times(B, r)), k = await challenge(R, mixed, TEXT);
    const which = k % 8n === 0n ? 'zero' : 'other';
    if (found[which]) continue;
    found[which] = true;
    const sig = R + toLittleEndian((r + k * a) % L);
    if (which === 'zero') c('a key of mixed order, a signature valid without the cofactor (WebCrypto accepts it)', mixed, sig, false);
    else c('a key of mixed order, a signature valid only with the cofactor', mixed, sig, false);
  }
  { // R of mixed order under an honest key: valid only with the cofactor
    const r = 777n, R = encode(add(times(B, r), T8)), k = await challenge(R, honest, TEXT);
    c('an honest key, R of mixed order (valid only with the cofactor)', honest, R + toLittleEndian((r + k * a) % L), false);
  }
  { // the same key and scalar, signed honestly: accepted (the cases above fail for their points, not their arithmetic)
    const r = 778n, R = encode(times(B, r)), k = await challenge(R, honest, TEXT);
    c('an honest key from a scalar, signed honestly', honest, R + toLittleEndian((r + k * a) % L), true);
  }
  return out;
}

export async function signatureFailures(ed25519) {
  const bad = [];
  for (const x of await signatureCases(ed25519)) {
    const got = await ed25519.verify(x.pub, x.sig, x.text);
    if (got !== x.expect) bad.push(x.what + ': expected ' + x.expect + ', got ' + got);
  }
  return bad;
}
