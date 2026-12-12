// The pairing and sealing of the AI helper link (helper/link.js ⇄ client/ai-link.js), shared by
// the page and the helper. WebCrypto only (browsers and Node), no dependency. NOTES.md "AI helper".
//
// The pairing code never crosses the link. Both sides turn it into a key:
//   base = PBKDF2-SHA256(code, "erafaber-link-v2" | helperNonce | tabSalt, KDF_ITERATIONS)
// helperNonce comes from the helper's hello, tabSalt from the tab's offer (fresh per offer), so no
// table can be computed ahead of time. Pairing is a mutual proof of the code:
//   helper → tab  {t:'prove', mac: HMAC(base, "helper proves")}   (only once the AI called pair)
//   tab → helper  {t:'proof', mac: HMAC(base, "tab proves")}      (only after the helper's mac checked)
// The side that proves first is the helper, which only does so after the AI gave it the code: a
// program that merely listens on a port of the range (or relays) learns no value it could test a
// guessed code against. After pairing every frame is AES-256-GCM sealed, one key per direction,
// with a counter as the nonce: a relay in the middle can drop frames but not read, change, replay
// or inject them.

export const LINK_PROTOCOL = 2;
export const KDF_ITERATIONS = 100_000;
const LABEL = 'erafaber-link-v2';
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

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

/** Constant-time comparison of two byte arrays. */
export function equalBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

async function hmac(keyBytes, label) {
  const k = await subtle().importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, enc.encode(label)));
}

/**
 * The keys of one pairing attempt. code: the normalized code; helperNonce, tabSalt: base64url.
 * → { helperMac, tabMac (base64url), channel(side) → Channel } — side 'helper' or 'tab'.
 */
export async function deriveLink(code, helperNonce, tabSalt, iterations = KDF_ITERATIONS) {
  const pw = await subtle().importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const salt = enc.encode(`${LABEL}|${helperNonce}|${tabSalt}`);
  const base = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, pw, 256));
  const [hm, tm, kht, kth] = await Promise.all(['helper proves', 'tab proves', 'key helper to tab', 'key tab to helper'].map((l) => hmac(base, l)));
  const aes = (raw) => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const [kHT, kTH] = await Promise.all([aes(kht), aes(kth)]);
  return {
    helperMac: toB64(hm),
    tabMac: toB64(tm),
    channel: (side) => (side === 'helper' ? new Channel(kHT, kTH) : new Channel(kTH, kHT)),
  };
}

/** A mac received on the wire against the expected one (both base64url). */
export const macEquals = (got, want) => equalBytes(fromB64(got, 32), fromB64(want, 32));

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
