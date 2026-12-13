// The cryptography of the relay link (client/relay-link.js, NOTES.md "Relay link"):
// transport keys and Nostr event signatures (BIP-340 Schnorr over secp256k1, through the one
// vendored library @noble/secp256k1: WebCrypto has no secp256k1), room ids and room keys
// (SHA-256 / HKDF / AES-GCM through WebCrypto). No DOM; runs in pages, workers and Node.
//
// The library is loaded on first use: in a browser from /vendor/noble-secp256k1/index.js (copied
// into dist/ by scripts/build-site.mjs), in Node from node_modules. It is used only for the
// transport layer: the land signature inside every event (Ed25519, WebCrypto, sim/auth.js) is
// what the game trusts, so a flaw in it could let a relay accept or a link pass on an event that
// the land check then drops, never make a forged game message valid.
import { RELAY_PROTO, eventIdBytes, toHex, fromHex, sha256Hex, isHex64, verifyEvent } from '../sim/relay-proto.js';

const NODE_SPEC = '@noble/secp256k1';   // a variable: the site build follows only literal imports
let libPromise = null;
const isNode = () => typeof globalThis.process === 'object' && !!globalThis.process?.versions?.node && typeof globalThis.window === 'undefined';

/** The secp256k1 module (async; one load per page or worker). */
export function secp() {
  if (!libPromise) {
    libPromise = (isNode() ? import(NODE_SPEC) : import('/vendor/noble-secp256k1/index.js'));
    libPromise.catch(() => { libPromise = null; });
  }
  return libPromise;
}

// ---------- transport keys ----------

/**
 * A transport key: signs the Nostr events that carry this land's messages. Made per world (the
 * caller keeps it with that world and registers its public half next to the land key), replaceable
 * at any time, never derived from the land key and never used for anything else. pub: 64 hex
 * (x-only), secret: 64 hex (keep it with the world; it is not the land key).
 */
export async function newTransportKey() {
  const { schnorr, utils } = await secp();
  const secret = utils.randomSecretKey();
  return { pub: toHex(schnorr.getPublicKey(secret)), secret: toHex(secret) };
}
/** A transport key from its stored secret (64 hex). */
export async function transportKeyFrom(secretHex) {
  const secret = fromHex(secretHex);
  if (!secret || secret.length !== 32) throw new Error('bad transport key');
  const { schnorr } = await secp();
  return { pub: toHex(schnorr.getPublicKey(secret)), secret: secretHex };
}

/** A signed Nostr event of the link's kind: {id, pubkey, created_at, kind, tags, content, sig}. */
export async function signEvent({ created_at, tags, content, kind = RELAY_PROTO.KIND }, key) {
  const { schnorr } = await secp();
  const ev = { pubkey: key.pub, created_at, kind, tags, content };
  const id = await eventIdBytes(ev);
  const sig = await schnorr.signAsync(id, fromHex(key.secret));
  return { id: toHex(id), ...ev, sig: toHex(sig) };
}

/** schnorrVerify(sig, msg, pub) for sim/relay-proto.js verifyEvent / RelayCore. Never throws. */
export async function schnorrVerify(sig, msg, pub) {
  try {
    const { schnorr } = await secp();
    return (await schnorr.verifyAsync(sig, msg, pub)) === true;
  } catch {
    return false;
  }
}
/** Id and Schnorr signature of a whole event. */
export const verifyEventSig = (ev) => verifyEvent(ev, schnorrVerify, { maxContentChars: RELAY_PROTO.MAX_CONTENT_CHARS });

// ---------- rooms ----------

const enc = new TextEncoder();
const ROOM_DOMAIN = 'erafaber-room:v1\n';
const ROOM_KEY_DOMAIN = 'erafaber-room-key:v1';

/**
 * A room from its name (any text the callers agree on, e.g. derived from the World's genesis):
 * id = SHA-256("erafaber-room:v1\n" + name), the tag relays see; key = AES-256-GCM key from
 * HKDF-SHA-256(name) with its own label, which seals the content. The name never leaves the tab.
 */
export async function roomFromName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 512) throw new Error('bad room name');
  const subtle = globalThis.crypto.subtle;
  const id = await sha256Hex(ROOM_DOMAIN + name);
  const ikm = await subtle.importKey('raw', enc.encode(name), 'HKDF', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(ROOM_KEY_DOMAIN), info: enc.encode(id) },
    ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { id, key };
}

// ---------- sealing (AES-GCM, the room id as associated data) ----------

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  try {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** base64(iv | AES-GCM(bytes)), bound to the room id. */
export async function seal(room, bytes) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(room.id) }, room.key, bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0);
  out.set(ct, 12);
  return toBase64(out);
}
/** The bytes sealed by seal() for this room, or null (another room, changed, or not ours). */
export async function unseal(room, text) {
  const raw = fromBase64(text);
  if (!raw || raw.length < 12 + 16) return null;
  try {
    return new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: enc.encode(room.id) }, room.key, raw.subarray(12)));
  } catch {
    return null;
  }
}

export { isHex64 };
