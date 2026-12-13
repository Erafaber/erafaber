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
//
// openChainStore(worldId): the same store for a world that runs on its chain (sim/chain.js),
// see the comment there for its keys. openIdbStorage stays for single-text saves.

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

// ---------- a world on its chain ----------
//
// Keys in the "saves" store (one world):
//   world:<id>               {v: 2, text, chain}  the world at the head of its chain (a World
//                            snapshot, secrets included) and the chain state there:
//                            chain = {v: 1, genesis, id, keepers, upgrades, head: {height, hash,
//                            tick, state, seqs, rules}, pending?}. A {v: 1, text} value is a save
//                            from before chains (it becomes the anchor of a new chain).
//                            pending: blocks not yet signed when the save was made (closing
//                            tab), the open block last [{h, from, to, rules, cmds, stateText
//                            (null for the last: computed from `text`), checkpoint, snapshot}];
//                            `text` is the world at the end of the last one, or one tick before
//                            it when an entry was recorded at the saved tick (every entry has
//                            at < to; the start-up runs that tick). head is the last signed block
//                            with the seqs and rules at it; the drafts' commands follow. The next
//                            start-up checks them as a follower would and signs them with the
//                            keeper key (ChainNode.create pending), or refuses them.
//   chain:<id>:b:<height>    a block (heights zero-padded to 12 digits, so keys sort by height)
//   chain:<id>:s:<height>    a checkpoint {height, hash, tick, state, seqs, rules, snapshot}
//   keeper:<id>              {priv, pub}: this world's keeper key (non-extractable CryptoKey)
// Every commit is ONE transaction (blocks, checkpoints, the head and the pruning together):
// IndexedDB transactions are atomic, so a crash leaves the previous commit or the new one, never
// a head without its blocks. Commits are written one at a time; commits queued behind a running
// one merge into one. A failed commit is merged into the next one (nothing is dropped).

const pad = (h) => String(h).padStart(12, '0');

/**
 * Opens the chain storage of world `worldId` and reads what it holds.
 * → { loaded: {head, blocks, checkpoints, keeper}, commit(op), putKeeper(pair), backupHead(suffix),
 *     flush(), close(), busy }
 * op = { head?: {text, chain}, blocks?: [block], checkpoints?: [checkpoint], pruneBelow?: height }:
 * blocks and checkpoints are added; blocks at or below pruneBelow and checkpoints below it go.
 */
export async function openChainStore(worldId, { dbName = DB_NAME } = {}) {
  if (typeof worldId !== 'string' || !worldId) throw new Error('openChainStore: bad world id');
  const db = await openDb(dbName);
  const HEAD = `world:${worldId}`;
  const B = `chain:${worldId}:b:`, S = `chain:${worldId}:s:`, KEEPER = `keeper:${worldId}`;
  const range = (prefix) => IDBKeyRange.bound(prefix + pad(0), prefix + '9'.repeat(12));

  const loaded = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const st = tx.objectStore(STORE);
    const out = {};
    st.get(HEAD).onsuccess = (e) => { out.head = e.target.result ?? null; };
    st.getAll(range(B)).onsuccess = (e) => { out.blocks = e.target.result || []; };
    st.getAll(range(S)).onsuccess = (e) => { out.checkpoints = e.target.result || []; };
    st.get(KEEPER).onsuccess = (e) => { out.keeper = e.target.result ?? null; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('read aborted'));
  });

  let pending = null;    // the merged op waiting to be written
  let running = null;
  let lastError = null;
  let closed = false;

  const merge = (a, b) => {
    if (!a) return { ...b, blocks: [...(b.blocks || [])], checkpoints: [...(b.checkpoints || [])] };
    return {
      head: b.head || a.head,
      blocks: [...(a.blocks || []), ...(b.blocks || [])],
      checkpoints: [...(a.checkpoints || []), ...(b.checkpoints || [])],
      pruneBelow: Math.max(a.pruneBelow ?? -1, b.pruneBelow ?? -1),
    };
  };
  const write = (op) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    const below = op.pruneBelow ?? -1;
    if (below >= 0) {
      st.delete(IDBKeyRange.bound(B + pad(0), B + pad(below)));
      if (below > 0) st.delete(IDBKeyRange.bound(S + pad(0), S + pad(below - 1)));
    }
    for (const b of op.blocks || []) if (b.h > below) st.put(b, B + pad(b.h));
    for (const c of op.checkpoints || []) if (c.height >= below) st.put(c, S + pad(c.height));
    if (op.head) st.put({ v: 2, text: op.head.text, chain: op.head.chain }, HEAD);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('save failed'));
    tx.onabort = () => reject(tx.error || new Error('save aborted'));
  });
  const drain = async () => {
    while (pending) {
      const op = pending;
      pending = null;
      try { await write(op); lastError = null; } catch (err) { lastError = err; pending = merge(op, pending || {}); return; }
    }
  };
  const kick = () => {
    if (running || closed) return running;
    running = drain().finally(() => { running = null; });
    return running;
  };
  const tx1 = (fn) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });

  return {
    loaded,
    /** Queues a commit; → a Promise that resolves once it (and everything before it) is written. */
    commit(op) {
      pending = merge(pending, op);
      kick();
      return this.flush();
    },
    /** Stores the keeper key pair of this world. */
    putKeeper(pair) { return tx1((s) => s.put(pair, KEEPER)); },
    /** Moves an unreadable head aside (`world:<id><suffix>`) and starts over. */
    backupHead(suffix) {
      const v = loaded.head;
      return tx1((s) => { if (v) s.put(v, HEAD + suffix); s.delete(HEAD); s.delete(range(B)); s.delete(range(S)); });
    },
    /** Resolves when everything committed so far is written; rejects with the last failure. */
    async flush() {
      while (running) await running;
      if (pending && !lastError) { kick(); while (running) await running; }
      if (lastError) throw lastError;
    },
    async close() { try { await this.flush(); } finally { closed = true; db.close(); } },
    get busy() { return !!running || !!pending; },
  };
}
