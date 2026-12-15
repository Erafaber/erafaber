// SHA-256 (FIPS 180-4) of a text of bytes: every character of the text is one byte (a code from
// 0 to 255). The box's own, so that a digest needs no host library and no asynchronous call, and
// is the same in every engine: only 32-bit integer operations (| 0, >>>, ^, &, ~), no float.

import { charCodeAt, Int32 } from './capture.js';

const K = new Int32([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const HEX = '0123456789abcdef';
const W = new Int32(64);

/**
 * The SHA-256 of `head` followed by `text` (one byte per character) as 64 lowercase hex digits.
 * The two are hashed as one message without being joined, so a long text is never copied.
 */
export function sha256(text, head = '') {
  const p = head.length, n = p + text.length;
  let h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0;
  let h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
  const blocks = ((n + 8) >>> 6) + 1; // the message, the byte 0x80, the 64-bit length
  const byteAt = (i) => {
    if (i < n) { const c = i < p ? charCodeAt(head, i) : charCodeAt(text, i - p); if (c > 255) throw new Error('box defect: a digest of a character above 255'); return c; }
    if (i === n) return 0x80;
    const end = blocks * 64;
    if (i >= end - 8) { // length in bits, big-endian; n < 2^29 so it fits in the last four bytes
      const k = end - 1 - i;
      return k < 4 ? ((n * 8) >>> (8 * k)) & 255 : 0;
    }
    return 0;
  };
  for (let blk = 0; blk < blocks; blk++) {
    const o = blk * 64;
    if (o >= p && o + 64 <= n) {
      for (let t = 0; t < 16; t++) {
        const j = o - p + 4 * t;
        const c0 = charCodeAt(text, j), c1 = charCodeAt(text, j + 1), c2 = charCodeAt(text, j + 2), c3 = charCodeAt(text, j + 3);
        if ((c0 | c1 | c2 | c3) > 255) throw new Error('box defect: a digest of a character above 255');
        W[t] = (c0 << 24) | (c1 << 16) | (c2 << 8) | c3;
      }
    } else {
      for (let t = 0; t < 16; t++) {
        const j = o + 4 * t;
        W[t] = (byteAt(j) << 24) | (byteAt(j + 1) << 16) | (byteAt(j + 2) << 8) | byteAt(j + 3);
      }
    }
    for (let t = 16; t < 64; t++) {
      const x = W[t - 15], y = W[t - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  let out = '';
  for (let i = 0; i < 8; i++) for (let s = 28; s >= 0; s -= 4) out += HEX[(hs[i] >>> s) & 15];
  return out;
}
