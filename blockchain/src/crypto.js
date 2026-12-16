// Signatures and hashes of the chain, behind one small interface.
//
// A participant is an Ed25519 public key, written as 64 lowercase hex digits, canonical and not of
// small order (edwards.js). Signing and checking go through WebCrypto (globalThis.crypto.subtle, in
// Node and in browsers, as the game does), but what is accepted is the chain's, not the engine's:
// the engines' WebCrypto disagree on keys and R of small order and on points written in two ways
// (Node 26 refuses what Chromium 159 or Firefox 155 accept), so verify first holds the key and the
// signature to the rules of edwards.js, then asks WebCrypto, then (once a key) checks that the key
// is of the group of order L. Inside those rules the three engines answer alike (vectors:
// test/signature-cases.js, run in every engine by engines.mjs).
//   ed25519.verify(pub, sig, text)  -> Promise<boolean>   never throws; text is ASCII (canon.js)
//   ed25519.signer(seed)            -> Promise<{pub, sign(text) -> Promise<sig>}>   from a fixed
//                                      32-byte seed (64 hex): the tests' fixed keys
//   ed25519.generate()              -> Promise<{pub, sign}>   a new key
// A signature is 128 lowercase hex digits. Ed25519 signatures are deterministic (RFC 8032), so a
// fixed key signs a text the same way in every engine.
//
// Hashes are SHA-256: hash(text) is the box's own (sha256.js, synchronous, the same in every
// engine), of an ASCII text, as 64 lowercase hex digits.

import { sha256 } from './sha256.js';
import { isCanonicalPoint, isCanonicalSignature, inPrimeGroup } from './edwards.js';

export const hash = (text) => sha256(text);

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;
/** Is x a participant: an Ed25519 public key, 64 lowercase hex digits, canonical and not of small order? */
export const isParticipant = (x) => typeof x === 'string' && HEX64.test(x) && isCanonicalPoint(x);
/** Is x a hash: 64 lowercase hex digits? */
export const isHash = (x) => typeof x === 'string' && HEX64.test(x);
export const isSignature = (x) => typeof x === 'string' && HEX128.test(x);

const ED = { name: 'Ed25519' };
const subtle = () => globalThis.crypto.subtle;
const bytesOf = (text) => { const b = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) b[i] = text.charCodeAt(i) & 255; return b; };
const HEX = '0123456789abcdef';
const toHex = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += HEX[b[i] >> 4] + HEX[b[i] & 15]; return s; };
const fromHex = (h) => { const b = new Uint8Array(h.length >> 1); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16); return b; };
const fromBase64url = (s) => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)); const b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; };
// the PKCS #8 envelope of an Ed25519 private key around its 32-byte seed (RFC 8410)
const PKCS8_HEAD = '302e020100300506032b657004220420';

const keys = new Map(); // pub -> Promise<CryptoKey>, at most KEEP
const KEEP = 4096;
function verifyKey(pub) {
  let k = keys.get(pub);
  if (k === undefined) {
    if (keys.size >= KEEP) keys.clear();
    k = subtle().importKey('raw', fromHex(pub), ED, false, ['verify']);
    k.catch(() => keys.delete(pub));
    keys.set(pub, k);
  }
  return k;
}

async function signerOf(privateKey, pub) {
  return Object.freeze({ pub, sign: async (text) => toHex(new Uint8Array(await subtle().sign(ED, privateKey, bytesOf(text)))) });
}

export const ed25519 = Object.freeze({
  async verify(pub, sig, text) {
    try {
      if (!isParticipant(pub) || !isSignature(sig) || !isCanonicalSignature(sig) || typeof text !== 'string') return false;
      if ((await subtle().verify(ED, await verifyKey(pub), fromHex(sig), bytesOf(text))) !== true) return false;
      return inPrimeGroup(pub);
    } catch { return false; }
  },
  async signer(seed) {
    if (!isHash(seed)) throw new Error('a seed is 64 lowercase hex digits');
    const key = await subtle().importKey('pkcs8', fromHex(PKCS8_HEAD + seed), ED, true, ['sign']);
    const jwk = await subtle().exportKey('jwk', key);
    return signerOf(key, toHex(fromBase64url(jwk.x)));
  },
  async generate() {
    const pair = await subtle().generateKey(ED, true, ['sign', 'verify']);
    return signerOf(pair.privateKey, toHex(new Uint8Array(await subtle().exportKey('raw', pair.publicKey))));
  },
});
