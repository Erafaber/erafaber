// The player's identity: an Ed25519 key pair made in the browser (WebCrypto) and kept in
// IndexedDB (database "erafaber", object store "identity"). There is no account: whoever
// holds the private key is the player, so the game asks for an export (a small JSON file)
// when a land is first claimed. See docs/plan/stage2.md ("Identity").
//
// The private CryptoKey is stored extractable (the export needs its PKCS8 bytes); it never
// leaves this module except through exportToFile().
import { toHex, fromHex, isPublicKeyHex } from '../sim/auth.js';

const DB = 'erafaber';
const STORE = 'identity';
const FILE_FORMAT = 'erafaber-identity';
const FILE_VERSION = 1;
const ED = { name: 'Ed25519' };

let cache = null;   // { priv: CryptoKey, pub: hex }

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      // other modules (world storage) may share this database: only add our store
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result;
      const r = fn(tx.objectStore(STORE));
      if (r) r.onsuccess = () => { result = r.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const get = (key) => idb('readonly', (s) => s.get(key));
const put = (key, value) => idb('readwrite', (s) => s.put(value, key));

async function storePair(priv, pub, exported) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ priv, pub }, 'pair');
      tx.objectStore(STORE).put(!!exported, 'exported');
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
  cache = { priv, pub };
}

/** Loads the stored key pair, creating one on first use. Resolves to the public key (hex). */
export async function loadOrCreate() {
  if (cache) return cache.pub;
  const stored = await get('pair');
  if (stored && stored.priv && isPublicKeyHex(stored.pub)) {
    cache = stored;
    return cache.pub;
  }
  const pair = await crypto.subtle.generateKey(ED, true, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  await storePair(pair.privateKey, pub, false);
  return pub;
}

/** The stored public key (hex), or null when this browser has none yet. Never creates one. */
export async function storedPublicKey() {
  if (cache) return cache.pub;
  const stored = await get('pair');
  return stored && stored.priv && isPublicKeyHex(stored.pub) ? stored.pub : null;
}

/** The public key as 64 hex characters. */
export async function publicKeyHex() { return loadOrCreate(); }

/** Signs bytes (Uint8Array or string) and returns the 128-hex-character signature. */
export async function sign(bytes) {
  await loadOrCreate();
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return toHex(new Uint8Array(await crypto.subtle.sign(ED, cache.priv, data)));
}

/**
 * Signs bytes with the stored key only if it is `pub`; never creates a key. The in-tab host
 * (client/host-worker.js) signs its player's chain commands with this: the player proved this
 * key when joining, and a key replaced since (import, forget) must not sign for the old land.
 */
export async function signAs(pub, bytes) {
  const stored = cache && cache.pub === pub ? cache : await get('pair');
  if (!stored || !stored.priv || stored.pub !== pub) throw new Error('Your key changed in another tab. Reload the page.');
  cache = stored;
  return toHex(new Uint8Array(await crypto.subtle.sign(ED, stored.priv, bytes)));
}

/** True once the player has saved the identity file (or imported one). */
export async function hasExported() {
  return (await get('exported')) === true;
}
export async function markExported() { await put('exported', true); }

/** The identity file as an object { format, version, publicKey, privateKey } (hex). */
async function toFileObject() {
  await loadOrCreate();
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', cache.priv));
  return { format: FILE_FORMAT, version: FILE_VERSION, publicKey: cache.pub, privateKey: toHex(pkcs8) };
}

/** Downloads erafaber-identity.json and marks the identity as exported. Keep that file secret. */
export async function exportToFile() {
  const obj = await toFileObject();
  const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'erafaber-identity.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  await markExported();
  return obj.publicKey;
}

async function parseFile(file) {
  let obj;
  try { obj = JSON.parse(typeof file === 'string' ? file : await file.text()); }
  catch { throw new Error('This is not an Erafaber identity file.'); }
  if (!obj || obj.format !== FILE_FORMAT) throw new Error('This is not an Erafaber identity file.');
  if (obj.version !== FILE_VERSION) throw new Error('Unsupported identity file version.');
  const pkcs8 = fromHex(obj.privateKey);
  if (!pkcs8 || !isPublicKeyHex(obj.publicKey)) throw new Error('The identity file is damaged.');
  let priv;
  try { priv = await crypto.subtle.importKey('pkcs8', pkcs8, ED, true, ['sign']); }
  catch { throw new Error('The identity file is damaged.'); }
  // the private key must match the public key the file claims
  const probe = new Uint8Array([1, 2, 3]);
  const sig = await crypto.subtle.sign(ED, priv, probe);
  const pubKey = await crypto.subtle.importKey('raw', fromHex(obj.publicKey), ED, false, ['verify']);
  if (!(await crypto.subtle.verify(ED, pubKey, sig, probe))) throw new Error('The identity file is damaged.');
  return { priv, pub: obj.publicKey };
}

/** Checks a file without storing it; resolves to its public key. Throws a readable Error. */
export async function previewImport(file) { return (await parseFile(file)).pub; }

/**
 * Restores an identity from a file (a File, Blob or JSON string), REPLACING the stored pair.
 * The caller must have asked the player to confirm that replacement first (previewImport()
 * tells which identity the file holds). Resolves to the public key.
 */
export async function importFromFile(file) {
  const { priv, pub } = await parseFile(file);
  await storePair(priv, pub, true);   // a file exists, so the identity counts as exported
  return pub;
}

/** Deletes the stored identity. The next loadOrCreate() makes a new one. */
export async function forget() {
  cache = null;
  await idb('readwrite', (s) => { s.delete('pair'); s.delete('exported'); });
}
