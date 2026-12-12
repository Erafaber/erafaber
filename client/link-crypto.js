// The AI helper link's shared protocol module (helper/link.js ⇄ client/ai-link.js): the numbers both
// sides must agree on, the pairing code, the pairing key exchange and the sealed channel. The page
// and the helper import this one file, so they cannot drift. WebCrypto only (browsers and Node), no
// dependency. NOTES.md "AI helper" says what it protects against and what it does not.
//
// Pairing is CPace (draft-irtf-cfrg-cpace, the X25519 / SHA-512 cipher suite "CPace255"), a
// balanced PAKE: the code is a password both sides hold, and the exchange gives a fresh shared key
// only when both used the same code. One run:
//   g  = Elligator2(SHA-512(lv_cat("CPace255", code, zero pad, CI, sid))[0..32])   CI = LABEL,
//        sid = helperNonce | tabSalt (the nonce from the helper's hello, the salt from the offer)
//   tab:    ya random, Ya = X25519(ya, g)            → {t:'offer', salt, y: Ya}
//   helper: yb random, Yb = X25519(yb, g)            (only once the AI called pair with a code)
//   K   = X25519(ya, Yb) = X25519(yb, Ya)            (a low-order share is refused)
//   ISK = SHA-512(lv_cat("CPace255_ISK", sid, K) | lv_cat(Ya, "") | lv_cat(Yb, ""))
//   HKDF-SHA256(ISK) → the helper's and the tab's confirmation tags and one AES key per direction.
//   helper → tab {t:'prove', salt, y: Yb, mac: helper tag}; the tab checks it and only then
//   tab → helper {t:'proof', mac: tab tag} (else {t:'nack'}).
// What this buys: a recording of a whole pairing (a relay, a fake tab, a fake helper) gives no value
// to test code guesses against offline; an active attacker gets one guess per run it takes part in
// (each side limits runs: helper/link.js MAX_WRONG, client/ai-link.js MAX_WRONG_PROOFS); keys are
// ephemeral, so a code that leaks later does not open a recorded session. Each offer is used for one
// run only. After pairing every frame is AES-256-GCM sealed, one key per direction, a counter as the
// nonce: a relay in the middle can drop frames (which ends the link) but not read, change, replay,
// reorder or inject them.
// Not checked against the draft's test vectors: both sides use this same file, the tests check the
// properties (points on the curve, same code → same keys, wrong code / low-order share → refused).

/** The link protocol (helper hello `v`). v2: PBKDF2 of the code (offline-guessable); v3: CPace. */
export const LINK_PROTOCOL = 3;
const LABEL = 'erafaber-link-v3';

// ---- numbers both sides must agree on ----
/** The helper's port range: 47800..47809. The page scans it; a helper takes the first free port. */
export const HELPER_PORT = 47800;
export const HELPER_PORT_COUNT = 10;
/** The pairing code: easy to read aloud (no I L O U 0 1), 30^8 = 6.6e11 codes. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const CODE_LENGTH = 8;
/** A code lives this long on the tab's clock; an offer this long on the helper's. */
export const CODE_TTL_MS = 5 * 60_000;
/** Codes one "Link my AI" shows before the page stops waiting (15 minutes). */
export const CODES_PER_SEARCH = 3;
/** Wrong codes in a row at the helper, then it locks pair for a minute. */
export const MAX_WRONG = 5;
/** Wrong proofs the page takes from one helper connection, then it closes it. More than MAX_WRONG:
 * a real helper locks itself first. */
export const MAX_WRONG_PROOFS = 2 * MAX_WRONG;
/** The helper waits this long for each tab's answer to a prove. */
export const PROVE_TIMEOUT_MS = 5000;
/** The page waits this long for the sealed 'paired' after its proof (well above PROVE_TIMEOUT_MS). */
export const CONFIRM_TIMEOUT_MS = 2 * PROVE_TIMEOUT_MS;
/** A frame before pairing is at most this long (an offer or a prove is about 150 characters). */
export const MAX_UNPAIRED_FRAME_CHARS = 1024;
/** Frames per second either side takes from one connection. */
export const MAX_MSGS_PER_S = 50;
/** Close codes from the tab: the player unlinked; the game stopped in the tab (its world ended). */
export const CLOSE_UNLINKED = 4100;
export const CLOSE_GAME_STOPPED = 4101;

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

// ---- the pairing code ----
/** A uniform random code of CODE_LENGTH characters of CODE_ALPHABET. */
export function newPairingCode(random = (b) => globalThis.crypto.getRandomValues(b)) {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);   // rejection sampling: no bias
  let out = '';
  while (out.length < CODE_LENGTH) {
    const bytes = random(new Uint8Array(16));
    for (const b of bytes) if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % n];
  }
  return out;
}
export const formatCode = (code) => (code ? `${code.slice(0, 4)}-${code.slice(4)}` : '');
/** 'abcd-efgh', ' ABCD EFGH ' → 'ABCDEFGH'. */
export function normalizeCode(text) {
  return typeof text === 'string' ? text.toUpperCase().replace(/[\s-]/g, '') : '';
}
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

// ---- bytes ----
/** base64url without padding. */
export function toB64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** → Uint8Array, or null when `text` is not base64url of at most maxBytes bytes. */
export function fromB64(text, maxBytes = Infinity) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  if (Math.floor((text.length * 3) / 4) > maxBytes) return null;
  try {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch { return null; }
}
export const randomB64 = (n = 16) => toB64(globalThis.crypto.getRandomValues(new Uint8Array(n)));
/** A nonce or salt as the protocol sends it: 16 random bytes, base64url. */
export const isNonce = (v) => typeof v === 'string' && v.length === 22 && fromB64(v, 16)?.length === 16;
/** A key share (an X25519 u-coordinate) as the protocol sends it: 32 bytes, base64url. */
export const isShare = (v) => typeof v === 'string' && v.length === 43 && fromB64(v, 32)?.length === 32;
/** A confirmation tag: 32 bytes, base64url. */
export const isTag = (v) => typeof v === 'string' && v.length === 43 && fromB64(v, 32)?.length === 32;

/** Constant-time comparison of two byte arrays. */
export function equalBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
/** A tag received on the wire against the expected one (both base64url). */
export const macEquals = (got, want) => equalBytes(fromB64(got, 32), fromB64(want, 32));

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const bytesOf = (v) => (typeof v === 'string' ? enc.encode(v) : v);
/** CPace prepend_len: the length as LEB128, then the bytes. */
function prependLen(v) {
  const b = bytesOf(v);
  const len = [];
  let n = b.length;
  do { let x = n & 0x7f; n = Math.floor(n / 128); if (n) x |= 0x80; len.push(x); } while (n);
  return concat(Uint8Array.from(len), b);
}
const lvCat = (...parts) => concat(...parts.map(prependLen));
const sha512 = async (bytes) => new Uint8Array(await subtle().digest('SHA-512', bytes));

// ---- Curve25519 field arithmetic, only for Elligator2 (X25519 itself is WebCrypto's) ----
const P = 2n ** 255n - 19n;
const J = 486662n;   // Curve25519: v^2 = u^3 + J u^2 + u
const mod = (a) => { const r = a % P; return r < 0n ? r + P : r; };
function powMod(b, e) {
  let r = 1n;
  b = mod(b);
  while (e > 0n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; }
  return r;
}
const isSquare = (a) => a === 0n || powMod(a, (P - 1n) / 2n) === 1n;
/** Whether u is the u-coordinate of a point on Curve25519 (not its twist). For the tests. */
export const onCurve = (u) => isSquare(mod(((u + J) * u + 1n) * u));
/** Elligator2 onto Curve25519 (RFC 9380 §6.7.1, Z = 2): field element → u of a curve point. */
export function elligator2(r) {
  let tv1 = mod(2n * r * r);
  if (tv1 === P - 1n) tv1 = 0n;
  const x1 = mod(-J * powMod(tv1 + 1n, P - 2n));
  return onCurve(x1) ? x1 : mod(-x1 - J);
}
const decodeU = (b) => { let n = 0n; for (let i = 31; i >= 0; i--) n = (n << 8n) | BigInt(i === 31 ? b[i] & 0x7f : b[i]); return mod(n); };
const encodeU = (n) => { const b = new Uint8Array(32); for (let i = 0; i < 32; i++) { b[i] = Number(n & 255n); n >>= 8n; } return b; };

/** The CPace generator for this code and session (32 bytes, a u-coordinate). */
export async function cpaceGenerator(code, sid) {
  const dsi = enc.encode('CPace255');
  const prs = enc.encode(code);
  const zpad = new Uint8Array(Math.max(0, 128 - 1 - prependLen(prs).length - prependLen(dsi).length));
  const h = await sha512(lvCat(dsi, prs, zpad, LABEL, sid));
  return encodeU(elligator2(decodeU(h.subarray(0, 32))));
}

const importShare = (raw) => subtle().importKey('raw', raw, { name: 'X25519' }, false, []);
async function hkdf(ikm, info, bits = 256) {
  const k = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(`${LABEL} ${info}`) }, k, bits));
}

/**
 * One side of one pairing run. side: 'tab' (the initiator, its share goes in the offer) or 'helper'.
 * code: the normalized code; helperNonce, tabSalt: base64url. Use it for one run only.
 * → { y: our share (base64url), finish(peerShare) → keys } — finish throws on a malformed or
 *   low-order share. keys = { helperMac, tabMac (base64url), channel(side) → Channel }.
 */
export async function startPake(side, code, helperNonce, tabSalt) {
  if (side !== 'tab' && side !== 'helper') throw new Error('side is tab or helper');
  const sid = enc.encode(`${helperNonce}|${tabSalt}`);
  const g = await cpaceGenerator(code, sid);
  const kp = await subtle().generateKey({ name: 'X25519' }, false, ['deriveBits']);
  const own = new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: await importShare(g) }, kp.privateKey, 256));
  let used = false;
  return {
    y: toB64(own),
    async finish(peerB64) {
      if (used) throw new Error('a pairing run is used once');
      used = true;
      const peer = isShare(peerB64) ? fromB64(peerB64, 32) : null;
      if (!peer || equalBytes(peer, own)) throw new Error('bad share');
      // WebCrypto refuses a low-order share (an all-zero result); checked here too
      const K = new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: await importShare(peer) }, kp.privateKey, 256));
      if (K.every((b) => b === 0)) throw new Error('bad share');
      const [ya, yb] = side === 'tab' ? [own, peer] : [peer, own];
      const isk = await sha512(concat(lvCat('CPace255_ISK', sid, K), lvCat(ya, new Uint8Array(0)), lvCat(yb, new Uint8Array(0))));
      const [hm, tm, kht, kth] = await Promise.all(['helper proves', 'tab proves', 'key helper to tab', 'key tab to helper'].map((l) => hkdf(isk, l)));
      const aes = (raw) => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
      const [kHT, kTH] = await Promise.all([aes(kht), aes(kth)]);
      return {
        helperMac: toB64(hm),
        tabMac: toB64(tm),
        channel: (s) => (s === 'helper' ? new Channel(kHT, kTH) : new Channel(kTH, kHT)),
      };
    },
  };
}

const iv = (n) => {
  const b = new Uint8Array(12);
  new DataView(b.buffer).setBigUint64(4, BigInt(n));
  return b;
};

/**
 * Sealed frames after pairing: {t:'s', n, d}. n counts the frames of one direction from 0; a
 * frame is accepted only with the next n, so nothing can be replayed, reordered or dropped
 * silently. Sealing and opening are async: callers keep their order (see `queue`).
 */
export class Channel {
  constructor(sendKey, recvKey) { this.sendKey = sendKey; this.recvKey = recvKey; this.sendN = 0; this.recvN = 0; }

  async seal(obj) {
    const n = this.sendN++;
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv(n) }, this.sendKey, enc.encode(JSON.stringify(obj)));
    return JSON.stringify({ t: 's', n, d: toB64(new Uint8Array(ct)) });
  }

  /** → the message object; throws when the frame is not the next authentic one. */
  async open(msg, maxBytes = Infinity) {
    if (msg?.t !== 's' || msg.n !== this.recvN) throw new Error('out of order');
    const ct = fromB64(msg.d, maxBytes);
    if (!ct || ct.length < 16) throw new Error('bad frame');
    this.recvN++;
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: iv(msg.n) }, this.recvKey, ct);
    return JSON.parse(dec.decode(pt));
  }
}

/** Runs async steps one after another (frames must be sealed, sent and opened in order). */
export function queue() {
  let tail = Promise.resolve();
  return (fn) => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
}
