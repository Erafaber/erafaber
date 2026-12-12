// Join authentication: Ed25519 signatures over a server-chosen nonce, through WebCrypto
// (globalThis.crypto.subtle, present in Node and in browsers). No Node or DOM APIs.
//
// Wire formats (all lowercase hex):
//   pub   64 chars  raw Ed25519 public key (32 bytes)
//   sig  128 chars  Ed25519 signature (64 bytes)
//   nonce 32 chars  16 random bytes, made by newNonce()
//   host  1-255 printable ASCII characters, no spaces: the host the CLIENT believes it is
//         talking to, which it knows on its own (for a WebSocket: the `host` part of the URL
//         it opened, i.e. location.host for the page's own server; for a peer world: the host
//         key from the invite). Never a value the host sent.
// The signed message is the UTF-8 text  "erafaber-join:" + host + ":" + nonce.
// Binding the host stops a relay: a malicious host M that opened its own connection to world H
// cannot hand H's nonce to a victim V and forward V's signature to H, because V signs M's
// name and H accepts only its own names (verifyJoin's hostId is the host's, never the client's
// word). The nonce is always the last 32 characters, so a host containing ':' is unambiguous.
//
// Replay: verifyJoin only proves that the holder of `pub` signed THIS nonce. Making a nonce
// single-use and short-lived is the caller's job (GameHost): send a fresh nonce per
// connection in {t:'hello'} and discard it once a join was attempted. Nonces are not part
// of the simulation state, which is why newNonce takes a random source from the host.

export const JOIN_PREFIX = 'erafaber-join:';
const HOST_RE = /^[\x21-\x7e]{1,255}$/;
const PUB_RE = /^[0-9a-f]{64}$/;
const SIG_RE = /^[0-9a-f]{128}$/;
const NONCE_RE = /^[0-9a-f]{32}$/;

export function toHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

/** Lowercase or uppercase hex of even length -> Uint8Array; null when malformed. */
export function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const isPublicKeyHex = (s) => typeof s === 'string' && PUB_RE.test(s);
export const isHostId = (s) => typeof s === 'string' && HOST_RE.test(s);
/** The text a client signs to join host `hostId` with the nonce of its hello. */
export const joinText = (hostId, nonce) => `${JOIN_PREFIX}${hostId}:${nonce}`;
export const joinMessage = (hostId, nonce) => new TextEncoder().encode(joinText(hostId, nonce));

/**
 * @returns {{ newNonce(rng: Function): string, verifyJoin(j: {pub, sig, nonce, hostId}): Promise<boolean> }}
 * verifyJoin: `nonce` is the one this host sent on this connection, `hostId` one of this host's
 * own names (the caller checks the client's claimed host against its own list first).
 * `rng` fills a typed array with random bytes, e.g. crypto.getRandomValues (called with
 * `this` set to globalThis.crypto, so the bare method works) or `(a) => crypto.getRandomValues(a)`.
 */
export function createAuth() {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  return {
    newNonce(rng) {
      const buf = new Uint8Array(16);
      rng.call(globalThis.crypto, buf);
      return toHex(buf);
    },
    async verifyJoin(j) {
      try {
        if (!j || typeof j !== 'object') return false;
        const { pub, sig, nonce, hostId } = j;
        if (!isHostId(hostId)) return false;
        if (typeof pub !== 'string' || !PUB_RE.test(pub)) return false;
        if (typeof sig !== 'string' || !SIG_RE.test(sig)) return false;
        if (typeof nonce !== 'string' || !NONCE_RE.test(nonce)) return false;
        const key = await subtle.importKey('raw', fromHex(pub), { name: 'Ed25519' }, false, ['verify']);
        return (await subtle.verify({ name: 'Ed25519' }, key, fromHex(sig), joinMessage(hostId, nonce))) === true;
      } catch {
        return false;   // never throws on bad input (or an unsupported engine)
      }
    },
  };
}
