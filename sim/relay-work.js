// Proof of work for strangers in open rooms (client/relay-link.js; NOTES.md "Relay link", "Proof of
// work"; docs/plan/stage2.md "Transports"). Portable: no Node, no DOM, synchronous SHA-256 written
// out here (WebCrypto's digest is asynchronous: about 2 µs of work but 10 to 30 µs of promise per
// call, so a search of millions of attempts would spend most of its time waiting; the verifier
// also needs it synchronous, to drop junk before it is queued). Shared by the link, the worker
// that searches (client/work-worker.js), RelayCore (sim/relay-proto.js) and the tests.
//
// A STAMP is what a key outside a receiver's accepted set must attach to every event it sends to an
// open room. It travels in the clear, as the event tag
//     ["pow", lc, window, nonce]
// lc      64 hex: landCommit(genesis, room, land key) = SHA-256("erafaber-relay-land:v1\n" | genesis |
//         room | land): binds the work to the sender's land key without showing the key to relays
//         (the land key is inside the sealed content; the receiver checks lc against it once unsealed)
// window  decimal: floor(t / WINDOW_S) of the time the work was done for; accepted while the event's
//         created_at is in that window or the next (created_at itself is at most 300 s old and 120 s
//         ahead of the receiver's clock: a stamp is usable from 2 minutes before its window until 5
//         minutes after the next one ends, and cannot be made further in advance)
// nonce   16 hex (8 bytes)
// The work: SHA-256 of 176 bytes
//     domain (32: "erafaber-relay-pow:v1\n", zero padded) | genesis (32) | room id (32) |
//     transport key (32, the event's pubkey) | lc (32) | window (8, big-endian) | nonce (8)
// must start with at least `bits` zero bits. One hash checks it (three SHA-256 blocks); bound to
// the world, the room, the transport key that signs the event and the land key behind it, and to a
// recent time window: it cannot be reused in another room or world, with another key, or later.
// The searcher hashes the first two blocks once (they do not depend on the nonce) and then one
// block per attempt.
//
// One stamp covers a short SESSION of one stranger key (transport key + land key) in one room: every
// event it sends there during the window, under the receiver's per-key budget (a claim, its retries
// and follow-ups). The difficulty is FIXED by the site (SITE.relayWork.bits), the same for every
// sender and every receiver: nobody needs to have heard earlier traffic to know it.

export const WORK = Object.freeze({
  VERSION: 1,
  TAG: 'pow',
  WINDOW_S: 300,
  // The default difficulty (site configuration: SITE.relayWork.bits, scripts/build-site.mjs
  // --work-bits). 21 bits = 2.1 million attempts on average. Measured on one Ryzen 9 5900X core
  // (NOTES.md "Proof of work"): 3.5 million attempts a second in Node, 3.2 in a Chromium 153 worker,
  // 2.5 in a Firefox 155 worker (1.8 to 2.3 with two game pages running beside), so 0.6 to 1.2 s on
  // average; a mid-range laptop (0.6 to 0.7 of that core) about 1 to 2 s, a mid-range phone (a
  // quarter to a third; an estimate) about 3 to 5 s. The time is random (exponential): half the
  // searches end before 0.7 of the average, one in twenty takes three times it.
  BITS: 21,
});

const HEX64 = /^[0-9a-f]{64}$/;
const HEX16 = /^[0-9a-f]{16}$/;
const DIGITS = /^(0|[1-9][0-9]{0,15})$/;
const enc = new TextEncoder();

// ---------- SHA-256 (FIPS 180-4), synchronous ----------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

/** One compression: state H (8 words) updated in place with the 16 words of `w` (w has room for 64). */
function compress(H, w) {
  for (let i = 16; i < 64; i++) {
    const a = w[i - 15], b = w[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
  H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
}

const loadBlock = (w, bytes, off) => {
  for (let i = 0; i < 16; i++) {
    const j = off + i * 4;
    w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
  }
};

/** SHA-256 of `bytes` (Uint8Array or string), synchronous. → 32 bytes. */
export function sha256Sync(input) {
  const bytes = typeof input === 'string' ? enc.encode(input) : input;
  const n = bytes.length;
  const total = (Math.floor((n + 8) / 64) + 1) * 64;
  const m = new Uint8Array(total);
  m.set(bytes);
  m[n] = 0x80;
  const bits = n * 8;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(total - 4, bits >>> 0);
  const H = new Int32Array(IV);
  const w = new Int32Array(64);
  for (let off = 0; off < total; off += 64) { loadBlock(w, m, off); compress(H, w); }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setInt32(i * 4, H[i]);
  return out;
}

/** Number of leading zero bits of a 32-bit word (0..32). */
const clz = (x) => Math.clz32(x);
/** Leading zero bits of the state words (big-endian digest). */
function leadingZeros(H) {
  let z = 0;
  for (let i = 0; i < 8; i++) {
    const c = clz(H[i]);
    z += c;
    if (c < 32) break;
  }
  return z;
}

// ---------- the stamp ----------

const fromHex = (hex) => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};
const toHex = (bytes) => { let s = ''; for (const b of bytes) s += b.toString(16).padStart(2, '0'); return s; };

const DOMAIN = (() => { const d = new Uint8Array(32); d.set(enc.encode('erafaber-relay-pow:v1\n')); return d; })();
const LAND_DOMAIN = enc.encode('erafaber-relay-land:v1\n');

/** lc: the land key's commitment in this world and room (64 hex). */
export function landCommit(genesis, roomId, land) {
  if (![genesis, roomId, land].every((x) => typeof x === 'string' && HEX64.test(x))) throw new Error('landCommit: 64 hex each');
  const m = new Uint8Array(LAND_DOMAIN.length + 96);
  m.set(LAND_DOMAIN, 0);
  m.set(fromHex(genesis), LAND_DOMAIN.length);
  m.set(fromHex(roomId), LAND_DOMAIN.length + 32);
  m.set(fromHex(land), LAND_DOMAIN.length + 64);
  return toHex(sha256Sync(m));
}

/** The first 160 bytes of the work message (what does not depend on the window and the nonce). */
function workMessage(genesis, roomId, tp, lc) {
  const m = new Uint8Array(160);
  m.set(DOMAIN, 0);
  m.set(fromHex(genesis), 32);
  m.set(fromHex(roomId), 64);
  m.set(fromHex(tp), 96);
  m.set(fromHex(lc), 128);
  return m;
}

/** The whole 176-byte work message (exported for the tests, which hash it with WebCrypto too). */
export function workBytes(genesis, roomId, tp, lc, window, nonceHex) {
  const m = new Uint8Array(176);
  m.set(workMessage(genesis, roomId, tp, lc), 0);
  const dv = new DataView(m.buffer);
  dv.setUint32(160, Math.floor(window / 0x100000000));
  dv.setUint32(164, window >>> 0);
  m.set(fromHex(nonceHex), 168);
  return m;
}

/** The leading zero bits of a stamp's work (one SHA-256). Arguments as in the tag; not validated here. */
export function workBits(genesis, roomId, tp, lc, window, nonceHex) {
  const d = sha256Sync(workBytes(genesis, roomId, tp, lc, window, nonceHex));
  const H = new Int32Array(8);
  const dv = new DataView(d.buffer);
  for (let i = 0; i < 8; i++) H[i] = dv.getInt32(i * 4);
  return leadingZeros(H);
}

/** The window a time (seconds) falls in. */
export const workWindow = (tS) => Math.floor(tS / WORK.WINDOW_S);

/** The stamp tag of an event, parsed: {lc, window, nonce}, or null when it has none or it is malformed. */
export function readStamp(ev) {
  let tag = null;
  for (const t of ev.tags) if (t[0] === WORK.TAG) { if (tag) return null; tag = t; }
  if (!tag || tag.length !== 4) return null;
  const [, lc, w, nonce] = tag;
  if (!HEX64.test(lc) || !DIGITS.test(w) || !HEX16.test(nonce)) return null;
  const window = Number(w);
  if (!Number.isSafeInteger(window)) return null;
  return { lc, window, nonce };
}
/** The tag for a stamp. */
export const stampTag = (s) => [WORK.TAG, s.lc, String(s.window), s.nonce];

/**
 * Checks the stamp of an event for (genesis, room): → {bits, lc, window} or {problem}. `bits` is
 * what the work achieved (the caller compares it with the site's fixed difficulty). The window
 * must be the one of the event's created_at or the one before. One SHA-256, and nothing else.
 */
export function checkStamp(ev, genesis, roomId) {
  const s = readStamp(ev);
  if (!s) return { problem: 'no stamp' };
  const w = workWindow(ev.created_at);
  if (s.window !== w && s.window !== w - 1) return { problem: 'old or future window' };
  const bits = workBits(genesis, roomId, ev.pubkey, s.lc, s.window, s.nonce);
  return { bits, lc: s.lc, window: s.window };
}

/**
 * Searches a nonce: SHA-256 of the work message with at least `bits` leading zero bits. Synchronous
 * slices of `sliceMs`, then `await pause()` (the caller's way to let its thread breathe; in a
 * worker it can be omitted with sliceMs = Infinity). Gives up after `maxMs` (→ null).
 * → {nonce, bits (achieved), tries, ms}
 */
export async function solveWork({ genesis, roomId, tp, lc, window, bits, sliceMs = 8, maxMs = 600000, pause = null, now = () => performance.now(), random = Math.random }) {
  if (!Number.isInteger(bits) || bits < 0 || bits > 64) throw new Error('solveWork: bits 0..64');
  const head = workMessage(genesis, roomId, tp, lc);
  // the first two blocks (domain, genesis, room, transport key) do not change: hash them once
  const mid = new Int32Array(IV);
  const w = new Int32Array(64);
  loadBlock(w, head, 0); compress(mid, w);
  loadBlock(w, head, 64); compress(mid, w);
  // the last block (176 + 9 bytes of padding fit in three blocks): lc (words 0-7), window (8-9),
  // nonce (10-11), 0x80 then zeros (12-14), the length in bits 176 * 8 = 1408 (15)
  const last = new Int32Array(16);
  for (let i = 0; i < 8; i++) last[i] = (head[128 + i * 4] << 24) | (head[129 + i * 4] << 16) | (head[130 + i * 4] << 8) | head[131 + i * 4];
  last[8] = Math.floor(window / 0x100000000) | 0;
  last[9] = window | 0;
  last[12] = 0x80000000 | 0;
  last[13] = 0;
  last[14] = 0;
  last[15] = 1408;
  const hi = (random() * 0x100000000) >>> 0;
  last[10] = hi | 0;
  const H = new Int32Array(8);
  const t0 = now();
  let tries = 0;
  let lo = 0;
  for (;;) {
    const sliceEnd = now() + sliceMs;
    // a slice: check the clock every 4096 attempts
    for (;;) {
      for (let k = 0; k < 4096; k++) {
        last[11] = lo | 0;
        for (let i = 0; i < 16; i++) w[i] = last[i];
        H.set(mid);
        compress(H, w);
        tries++;
        if (leadingZeros(H) >= bits) {
          const nonce = toHex(new Uint8Array([hi >>> 24, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, lo >>> 24, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255]));
          return { nonce, bits: leadingZeros(H), tries, ms: Math.round(now() - t0) };
        }
        lo = (lo + 1) >>> 0;
        if (lo === 0) { last[10] = (last[10] + 1) | 0; }
      }
      const t = now();
      if (t - t0 > maxMs) return null;
      if (t >= sliceEnd) break;
    }
    if (pause) await pause();
  }
}
