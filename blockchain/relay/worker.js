// The chain's relay on Cloudflare (blockchain/CONTRACT.md, "Row 12c5a"): an entry of its own beside the published one (cloud/worker.js), which it extends and does not change. Two Durable Objects:
//   ChainRelay   the relay of cloud/worker.js (WorldRelay: every connection, its bounds, the players' messages) and the desk (desk.js): it answers what is on the shelf from memory, gathers the blocks of a put, and says whose turn it is
//   ChainShelf   what is kept and the check (back.js): the storage, and the blocks run, a second of work in each call. No timer and no connection of its own: between two copies nothing keeps it awake, and what it was doing when it was put to sleep is begun again
// The players' messages and the shelf's use one connection: the shelf's begin with a small letter (wire.js isAsked).
//
// MEMORY. Both may run in one isolate, of 128 MB. What others can make them hold, at most: 96 connections, each with 32 KB it has not read, and 4 MB beyond that for all (7 MB); messages waiting 4 MB; subscriptions 8 MB; blocks of puts 28 MB, wherever they are at the moment (SHELF.room:
// gathered in the first object, then handed over to the second), and one group on its way twice (2 MB: a group has 1.3 at most, as its characters do); what is said of the puts that wait, one of each connection, with its marks (2 MB): 51 MB. The check itself, with the code, runs in a heap of 56 MB for a World of 24 lands at work and of 72 for one in which all of them build, save plans and trade all
// the time (a state of 5.5 million characters): 107 and 123 MB. A state larger than that does not fit beside all the rest at once: game/MEASURE.md.
import { DurableObject } from 'cloudflare:workers';
import { schnorr } from '@noble/secp256k1';
import { GENESIS } from 'erafaber-chain-genesis';
import { CLOUD, WORKER_HEADERS } from '../../cloud/relay-config.js';
import relay, { WorldRelay } from '../../cloud/worker.js';
import { RelayCore } from '../../sim/relay-proto.js';
import { genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { Back } from './back.js';
import { codec } from './codec-web.js';
import { Desk } from './desk.js';
import { playersLimits } from './limits.js';
import { isAsked } from './wire.js';

const schnorrVerify = async (sig, msg, pub) => { try { return (await schnorr.verifyAsync(sig, msg, pub)) === true; } catch { return false; } };
const MB = 1048576, PART = 1000000; // bytes of a row, at most
export const BOUNDS = Object.freeze({ ...CLOUD, maxConnections: 96, maxPendingBytes: MB, maxPendingTotal: 4 * MB, maxUnreadTotal: 4 * MB, unreadAlways: 32768 });

export default {
  fetch(request, env) { return GENESIS === null ? new Response('no World is founded here\n', { headers: WORKER_HEADERS, status: 503 }) : relay.fetch(request, env); },
};

export class ChainRelay extends WorldRelay {
  constructor(ctx, env) { super(ctx, env); this.bounds = { ...BOUNDS }; this.desk = null; }
  /** The players' messages, under the limits of this World: its stamps are made for its own genesis. */
  async _core() { if (this.core === null || this.core === undefined) { const limits = await playersLimits(genesisHash(GENESIS)); this.core ??= new RelayCore({ limits, now: () => Date.now(), schnorrVerify }); } return this.core; }
  /** The desk, once the shelf has said what it holds; one that could not is asked again by the next message. */
  _desk() {
    if (this.desk === null) {
      const { CHAIN_SHELF } = this.env, back = Object.fromEntries(['open', 'begin', 'give', 'step', 'drop', 'marks', 'fill'].map((k) => [k, (...a) => CHAIN_SHELF.get(CHAIN_SHELF.idFromName('shelf:' + genesisHash(GENESIS)))[k](...a)]));
      const timers = { clearTimeout: (t) => clearTimeout(t), setTimeout: (fn, ms) => setTimeout(fn, ms) };
      this.desk = new Desk({ back, clock: () => Date.now(), crypto: ed25519, genesis: GENESIS, random: Math.random, timers, token: () => crypto.randomUUID() }).open(); this.desk.catch(() => { this.desk = null; });
    }
    return this.desk;
  }
  _message(server, c, data) {
    if (!isAsked(data)) { super._message(server, c, data); return; }
    if (!this.conns.has(server)) return;
    const size = data.length;
    if (c.pending + size > this.bounds.maxPendingBytes || this.pendingTotal + size > this.bounds.maxPendingTotal) { this._drop(server, 1008, 'too many messages waiting'); return; }
    c.pending += size; this.pendingTotal += size;
    c.guest ??= this._desk().then((desk) => desk.guest(c.send, () => this._drop(server, 1008, 'too many questions')));
    // (what is said while the desk opens waits for it, in its order)
    c.guest.then((guest) => guest.hear(data), () => { c.guest = undefined; }).finally(() => { c.pending -= size; this.pendingTotal -= size; });
  }
  _gone(server) { const c = this.conns.get(server); if (c?.guest !== undefined) c.guest.then((guest) => guest.gone(), () => {}); }
  _drop(server, ...more) { this._gone(server); super._drop(server, ...more); }
  _release(server) { this._gone(server); super._release(server); }
}

/** back.js's storage in the object's own SQLite: a name's bytes in parts, all written or none; a put resolves when it is on the disk. */
export class SqlStore {
  #storage; #sql;
  constructor(storage) { this.#storage = storage; this.#sql = storage.sql; this.#sql.exec('CREATE TABLE IF NOT EXISTS kept (name TEXT NOT NULL, part INTEGER NOT NULL, text TEXT, bytes BLOB, PRIMARY KEY (name, part)) WITHOUT ROWID'); }
  async get(name) {
    const rows = this.#sql.exec('SELECT text, bytes FROM kept WHERE name = ? ORDER BY part', name).toArray(); if (rows.length === 0) return undefined;
    if (rows[0].text !== null) return rows.map((r) => r.text).join('');
    const parts = rows.map((r) => new Uint8Array(r.bytes)), all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all;
  }
  async put(name, value) {
    this.#storage.transactionSync(() => {
      const n = Math.max(1, Math.ceil(value.length / PART)), text = typeof value === 'string'; this.#sql.exec('DELETE FROM kept WHERE name = ? AND part >= ?', name, n);
      for (let i = 0; i < n; i++) { const x = value.slice(i * PART, (i + 1) * PART); this.#sql.exec('INSERT OR REPLACE INTO kept (name, part, text, bytes) VALUES (?, ?, ?, ?)', name, i, text ? x : null, text ? null : x); }
    });
    await this.#storage.sync();
  }
  async delete(name) { this.#sql.exec('DELETE FROM kept WHERE name = ?', name); }
  async list(prefix) { return this.#sql.exec('SELECT DISTINCT name FROM kept ORDER BY name').toArray().map((r) => r.name).filter((x) => x.startsWith(prefix)); }
}

export class ChainShelf extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // (a Worker's clock stands still while it computes: a timer of 0 ms lets it go on, and lets the calls that came be taken in)
    this.back = new Back({ clock: () => Date.now(), codec, crypto: ed25519, genesis: GENESIS, pause: () => new Promise((r) => { setTimeout(r, 0); }), storage: new SqlStore(ctx.storage) });
  }
  open() { return this.back.open(); }
  begin(...a) { return this.back.begin(...a); }
  give(...a) { return this.back.give(...a); }
  step(...a) { return this.back.step(...a); }
  drop() { return this.back.drop(); }
  marks(...a) { return this.back.marks(...a); }
  fill(...a) { return this.back.fill(...a); }
}
