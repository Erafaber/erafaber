// World storage in IndexedDB, for the in-tab host (client/host-worker.js). Works in a worker or
// a page. Same interface as memoryStorage() in sim/storage.js — read() → string|null,
// write(text), backup(suffix) — plus flush() and close().
//
// World.save() and World.load() call the storage synchronously, IndexedDB is asynchronous:
// - openIdbStorage() is async and reads the save into memory first; read() returns that copy.
// - write(text) replaces the in-memory copy at once (so read() is always the latest) and queues
//   the write. One writer per storage: the operations run one after the other, and writes that
//   pile up while one is running collapse into one (only the latest text is written).
// - Each write is a single put() in its own transaction. IndexedDB transactions are atomic: a
//   crash, a killed worker or a closed tab leaves either the previous save or the new one,
//   never a mix or a half-written text.
// - backup(suffix) moves the current text to `<key><suffix>` (one transaction) and clears it.
// - flush() resolves once everything queued so far is committed (it rejects if the last write
//   failed). A failed write keeps the text in memory; the next write() tries again.
//
// Database "erafaber-worlds" (separate from the identity database "erafaber", so neither
// module has to know the other's schema version), object store "saves": key = world id,
// value = { v: 1, text }.

const DB_NAME = 'erafaber-worlds';
const STORE = 'saves';

function openDb(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('the save database is blocked by another tab'));
  });
}

function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result;
    const r = fn(tx.objectStore(STORE));
    if (r) r.onsuccess = () => { result = r.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('save failed'));
    tx.onabort = () => reject(tx.error || new Error('save aborted'));
  });
}

/**
 * Opens the storage of world `key` and loads its save into memory.
 * → { read, write, backup, flush, close, key }
 */
export async function openIdbStorage(key, { dbName = DB_NAME } = {}) {
  if (typeof key !== 'string' || !key) throw new Error('openIdbStorage: key must be a non-empty string');
  const db = await openDb(dbName);
  const stored = await run(db, 'readonly', (s) => s.get(key));
  let text = stored && typeof stored.text === 'string' ? stored.text : null;

  const queue = [];      // { kind: 'write', text } | { kind: 'backup', suffix, text }
  let running = null;    // promise of the loop draining the queue
  let lastError = null;  // error of the last failed operation (cleared by a successful write)
  let closed = false;

  const exec = (op) => {
    if (op.kind === 'write') {
      return run(db, 'readwrite', (s) => (op.text === null ? s.delete(key) : s.put({ v: 1, text: op.text }, key)));
    }
    return run(db, 'readwrite', (s) => { s.put({ v: 1, text: op.text }, key + op.suffix); s.delete(key); });
  };

  const drain = async () => {
    while (queue.length) {
      const op = queue.shift();
      try { await exec(op); lastError = null; } catch (err) { lastError = err; }
    }
  };
  const kick = () => {
    if (running || closed) return running;
    running = drain().finally(() => { running = null; if (queue.length) kick(); });
    return running;
  };

  return {
    key,
    read() { return text; },
    write(t) {
      text = String(t);
      const last = queue[queue.length - 1];
      if (last && last.kind === 'write') last.text = text;   // not started yet: only the latest counts
      else queue.push({ kind: 'write', text });
      kick();
    },
    backup(suffix) {
      if (text === null) return;
      queue.push({ kind: 'backup', suffix: String(suffix), text });
      text = null;
      kick();
    },
    /** Resolves when every operation queued so far is committed; rejects with the last failure. */
    async flush() {
      while (running) await running;
      if (lastError) throw lastError;
    },
    /** Flushes, then closes the database. */
    async close() {
      try { await this.flush(); } finally { closed = true; db.close(); }
    },
    /** True while operations are queued or running. */
    get busy() { return !!running || queue.length > 0; },
  };
}

/** Deletes the save of world `key` (and nothing else). */
export async function deleteIdbSave(key, { dbName = DB_NAME } = {}) {
  const db = await openDb(dbName);
  try { await run(db, 'readwrite', (s) => s.delete(key)); } finally { db.close(); }
}
