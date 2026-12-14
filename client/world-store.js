// The World's chain store in IndexedDB (delivery one-world; contract: docs/plan/stage2.md "The World's
// node", "Store"; decisions: NOTES.md "One World on the site"). The page's World node
// (client/world-host.js) keeps its chain here: the store interface of sim/world-node.js
// (memoryChainStore, scripts/world-node.mjs dirChainStore) with the same guarantees:
//
//   store = await openWorldStore(gid)          // gid: the World's genesis id; reads what is saved
//   store.loaded                               // {head: {text, chain, first, liveAt} | null, blocks, checkpoints}
//   await store.commit({head?, blocks?, checkpoints?, pruneBelow?, blocksBelow?})
//       // checkpoints below pruneBelow and blocks at or below blocksBelow (default pruneBelow) are
//       // dropped, then the given ones are written; ONE transaction (a crash leaves the previous
//       // commit or this one). A failed write rejects (reported: onError) and is NOT lost: it is
//       // written again, first, with the next commit or flush.
//   await store.flush() / store.close()
//   await store.setAside(why)                  // the saved chain moves whole under an "aside" id with
//       // `why` (the node's {at, block1, height, hash?, why, kind}); the store is emptied; the newest
//       // WORLD_NODE.ASIDE_MAX are kept. ONE transaction; when it fails it rejects and nothing changed.
//   await store.asides()                       // [{id, at, kind, why, height, block1, hash}], oldest first
//   await store.takeBack(id)                   // the player's "take my set-aside World back": that
//       // chain becomes the saved chain again (only while the store holds none); → {ok, why}
//   await store.reload()                       // reads store.loaded again (after takeBack)
//   await store.transportKey(land, make)       // the land's relay transport key, kept with the World
//
// The logic runs over a small transactional key-value interface (kv.tx(mode, fn(ops))), so it is the
// same code in a browser (idbKv: one IndexedDB object store) and in Node's unit tests (memoryKv).
// Database "erafaber-world" (separate from "erafaber-worlds", where solo worlds stay untouched, and
// from "erafaber", the identity), object store "kv". Keys (strings, so ranges sort by height):
//   w|<gid>|head                 {text, chain, first, liveAt}: the world at the end of a sealed block
//   w|<gid>|b|<h, 12 digits>     a block           w|<gid>|s|<h>   a checkpoint
//   a|<gid>|<id>|meta            {id, why}: a chain kept aside (id = <ms, 13 digits>-<n, 4 digits>: sorts by age)
//   a|<gid>|<id>|head, a|<gid>|<id>|b|<h>, a|<gid>|<id>|s|<h>    its head, blocks and checkpoints
//   t|<gid>|<land>               {secret}: the land's transport key in this World
import { WORLD_NODE } from '../sim/world-node.js';

export const WORLD_DB = 'erafaber-world';
const OBJ = 'kv';
const HI = '￿';
const pad = (h, n = 12) => String(h).padStart(n, '0');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------- key-value backends ----------

/**
 * The IndexedDB backend: database `dbName`, one object store. kv.tx(mode, fn) runs fn(ops) in ONE
 * transaction; fn may await the ops' reads (an IndexedDB transaction stays open across promise
 * continuations of its own requests). A throw in fn aborts it: nothing is written.
 */
export async function idbKv(dbName = WORLD_DB) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(OBJ)) req.result.createObjectStore(OBJ); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('the World\'s database is blocked by another tab'));
  });
  const asP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  return {
    async tx(mode, fn) {
      const t = db.transaction(OBJ, mode);
      const st = t.objectStore(OBJ);
      const done = new Promise((resolve, reject) => {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error || new Error('the World could not be saved'));
        t.onabort = () => reject(t.error || new Error('the World\'s save was aborted'));
      });
      done.catch(() => {});
      const range = (lo, hi) => IDBKeyRange.bound(lo, hi);
      const ops = {
        get: (k) => asP(st.get(k)),
        async entries(lo, hi) {
          const [keys, vals] = await Promise.all([asP(st.getAllKeys(range(lo, hi))), asP(st.getAll(range(lo, hi)))]);
          return keys.map((k, i) => [k, vals[i]]);
        },
        keys: (lo, hi) => asP(st.getAllKeys(range(lo, hi))),
        put: (k, v) => { st.put(v, k); },
        del: (k) => { st.delete(k); },
        delRange: (lo, hi) => { st.delete(range(lo, hi)); },
      };
      let out;
      try { out = await fn(ops); } catch (err) { try { t.abort(); } catch { /* finished */ } throw err; }
      await done;
      return out;
    },
    close() { db.close(); },
  };
}

/**
 * The same interface in memory (Node's unit tests). A transaction works on a copy and replaces the
 * data only when fn returns: atomic like IndexedDB's. `fail(mode)`: a test makes transactions fail.
 */
export function memoryKv() {
  let data = new Map();
  const kv = {
    fail: null,                       // (mode) => true: that transaction fails (tests)
    txs: 0,
    get data() { return data; },
    async tx(mode, fn) {
      kv.txs++;
      const copy = new Map(data);
      const sorted = () => [...copy.keys()].sort();
      const inRange = (lo, hi) => sorted().filter((k) => k >= lo && k <= hi);
      const clone = (v) => (v === undefined ? undefined : structuredClone(v));
      const ops = {
        get: async (k) => clone(copy.get(k)),
        entries: async (lo, hi) => inRange(lo, hi).map((k) => [k, clone(copy.get(k))]),
        keys: async (lo, hi) => inRange(lo, hi),
        put: (k, v) => { if (mode !== 'readwrite') throw new Error('read-only transaction'); copy.set(k, clone(v)); },
        del: (k) => { if (mode !== 'readwrite') throw new Error('read-only transaction'); copy.delete(k); },
        delRange: (lo, hi) => { if (mode !== 'readwrite') throw new Error('read-only transaction'); for (const k of inRange(lo, hi)) copy.delete(k); },
      };
      const out = await fn(ops);
      if (kv.fail && kv.fail(mode)) throw new Error('the World could not be saved (test)');
      if (mode === 'readwrite') data = copy;
      return out;
    },
    close() {},
  };
  return kv;
}

// ---------- the store ----------

/**
 * Opens the World store of genesis `gid` and reads what it holds.
 * kv: a backend (default: IndexedDB `dbName`). onError(err): a write failed (the page is told).
 * asideMax: chains kept aside (WORLD_NODE.ASIDE_MAX). now(): wall clock for the aside ids.
 */
export async function openWorldStore(gid, { kv = null, dbName = WORLD_DB, onError = null, asideMax = WORLD_NODE.ASIDE_MAX, now = () => Date.now() } = {}) {
  if (typeof gid !== 'string' || !/^[0-9a-f]{64}$/.test(gid)) throw new Error('openWorldStore: the World\'s genesis id (64 hex)');
  const db = kv || await idbKv(dbName);
  const W = `w|${gid}|`, A = `a|${gid}|`, T = `t|${gid}|`;
  const HEAD = `${W}head`, B = `${W}b|`, S = `${W}s|`;

  async function readChain(ops, prefix) {
    const head = (await ops.get(`${prefix}head`)) ?? null;
    const blocks = (await ops.entries(`${prefix}b|`, `${prefix}b|${HI}`)).map(([, v]) => v);
    const checkpoints = (await ops.entries(`${prefix}s|`, `${prefix}s|${HI}`)).map(([, v]) => v);
    return { head, blocks, checkpoints };
  }
  /** The chains kept aside, oldest first: [{id, why}]. */
  async function readAsides(ops) {
    const metas = await ops.entries(A, A + HI);
    return metas.filter(([k]) => k.endsWith('|meta')).map(([, v]) => v).filter(isObj).sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  let loaded = await db.tx('readonly', (ops) => readChain(ops, W));
  let queue = [];                       // commits not written yet (a failed one stays first)
  let chainQ = Promise.resolve();       // every write, one after the other
  const counts = { commits: 0, failures: 0, asides: 0 };
  let lastError = null;
  let closed = false;
  const serial = (fn) => { const p = chainQ.then(fn); chainQ = p.catch(() => {}); return p; };
  const report = (err) => { counts.failures++; lastError = String(err && err.message || err).slice(0, 300); try { onError?.(err); } catch { /* the reporter failed */ } };

  /** One commit in one transaction (the same rules as memoryChainStore and dirChainStore). */
  const write = (op) => db.tx('readwrite', async (ops) => {
    const pruneBelow = Number.isSafeInteger(op.pruneBelow) ? op.pruneBelow : -1;
    const blocksBelow = Number.isSafeInteger(op.blocksBelow) ? op.blocksBelow : pruneBelow;
    if (blocksBelow >= 0) ops.delRange(B, B + pad(blocksBelow));
    if (pruneBelow > 0) ops.delRange(S, S + pad(pruneBelow - 1));
    for (const b of op.blocks || []) if (isObj(b) && Number.isSafeInteger(b.h) && b.h >= 0 && b.h > blocksBelow) ops.put(B + pad(b.h), b);
    for (const c of op.checkpoints || []) if (isObj(c) && Number.isSafeInteger(c.height) && c.height >= 0 && c.height >= pruneBelow) ops.put(S + pad(c.height), c);
    if (op.head) ops.put(HEAD, op.head);
  });
  /** Writes the queued commits in order; a failure stops there (that commit is kept, first). */
  const drain = async () => {
    while (queue.length) {
      try { await write(queue[0]); } catch (err) { report(err); throw err; }
      queue.shift();
      counts.commits++;
      lastError = null;
    }
  };

  const store = {
    get loaded() { return loaded; },
    commit(op = {}) {
      if (closed) return Promise.reject(new Error('the World store is closed'));
      queue.push({ ...op });
      return serial(drain);
    },
    flush() { return serial(drain); },
    async close() {
      try { await store.flush(); } finally { closed = true; db.close(); }
    },
    /** Frees the chain read at open (the node holds it once started). */
    forgetLoaded() { loaded = { head: null, blocks: [], checkpoints: [] }; },
    /** What the page shows in its details: writes, failures, the last error, chains kept aside, commits waiting. */
    stats() { return { ...counts, lastError, waiting: queue.length }; },

    /**
     * A saved chain the node does not continue (another block 1 than the pin, too far behind, started
     * over, given up whole): moved whole under a new aside id with `why`, the store emptied, the newest
     * `asideMax` kept. Commits still waiting are written first; when anything fails it rejects and
     * nothing is given up (the node keeps its chain).
     */
    setAside(why) {
      return serial(async () => {
        await drain();
        const id = await db.tx('readwrite', async (ops) => {
          const cur = await readChain(ops, W);
          const taken = new Set((await readAsides(ops)).map((a) => a.id));
          const ms = pad(Math.max(0, Math.floor(now())), 13);
          let n = 0;
          while (taken.has(`${ms}-${pad(n, 4)}`)) n++;
          const id = `${ms}-${pad(n, 4)}`;
          const P = `${A}${id}|`;
          const info = isObj(why) ? why : { why: String(why ?? '') };
          ops.put(`${P}meta`, { id, why: info, height: cur.head?.chain?.height ?? info.height ?? null, at: Math.floor(now()) });
          if (cur.head) ops.put(`${P}head`, cur.head);
          for (const b of cur.blocks) ops.put(`${P}b|${pad(b.h)}`, b);
          for (const c of cur.checkpoints) ops.put(`${P}s|${pad(c.height)}`, c);
          ops.delRange(W, W + HI);
          // the newest asideMax are kept (ids sort by age)
          const ids = [...taken, id].sort();
          for (const old of ids.slice(0, Math.max(0, ids.length - asideMax))) ops.delRange(`${A}${old}|`, `${A}${old}|${HI}`);
          return id;
        }).catch((err) => { report(err); throw err; });
        counts.asides++;
        loaded = { head: null, blocks: [], checkpoints: [] };
        return id;
      });
    },

    /** The chains kept aside, oldest first: [{id, at, kind, why, height, block1, hash}]. */
    async asides() {
      const list = await db.tx('readonly', (ops) => readAsides(ops));
      return list.map((m) => ({ id: m.id, at: m.why?.at ?? m.at ?? null, kind: m.why?.kind ?? null, why: m.why?.why ?? null, height: m.height ?? m.why?.height ?? null, block1: m.why?.block1 ?? null, hash: m.why?.hash ?? null }));
    },

    /**
     * The player's "take my set-aside World back": the chain kept aside under `id` becomes the saved
     * chain again, in one transaction, only while the store holds no chain of its own (a waiting node).
     * → {ok, why}
     */
    takeBack(id) {
      return serial(async () => {
        await drain();
        const r = await db.tx('readwrite', async (ops) => {
          if (typeof id !== 'string' || !/^\d{13}-\d{4}$/.test(id)) return { ok: false, why: 'No such chain kept aside.' };
          const P = `${A}${id}|`;
          if (!(await ops.get(`${P}meta`))) return { ok: false, why: 'No such chain kept aside.' };
          if ((await ops.get(HEAD)) || (await ops.keys(B, B + HI)).length) return { ok: false, why: 'This browser already holds a chain of the World.' };
          const back = await readChain(ops, P);
          if (!back.head) return { ok: false, why: 'The chain kept aside has no saved world.' };
          ops.put(HEAD, back.head);
          for (const b of back.blocks) ops.put(B + pad(b.h), b);
          for (const c of back.checkpoints) ops.put(S + pad(c.height), c);
          ops.delRange(P, P + HI);
          return { ok: true, why: 'taken back', height: back.head.chain?.height ?? null };
        }).catch((err) => { report(err); throw err; });
        if (r.ok) loaded = await db.tx('readonly', (ops) => readChain(ops, W));
        return r;
      });
    },

    /** Reads `loaded` again from the database. */
    async reload() {
      await store.flush();
      loaded = await db.tx('readonly', (ops) => readChain(ops, W));
      return loaded;
    },

    /**
     * The land's transport key in this World (client/relay-crypto.js), kept with the World: `make()`
     * gives a new {pub, secret} the first time. → {secret}
     */
    async transportKey(land, make) {
      const k = `${T}${land}`;
      const have = await db.tx('readonly', (ops) => ops.get(k));
      if (isObj(have) && typeof have.secret === 'string' && /^[0-9a-f]{64}$/.test(have.secret)) return have;
      const fresh = await make();
      await db.tx('readwrite', async (ops) => { ops.put(k, { secret: fresh.secret }); });
      return { secret: fresh.secret };
    },
  };
  return store;
}
