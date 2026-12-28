// Where a World of the tab is kept (blockchain/CONTRACT.md, "Row 12c4"): one storage {get, put, delete, list(prefix)}, handed in, whose put resolves only when what it wrote is safe. A page's is an IndexedDB database of its own
// (client/tab-host.js), a test's is in memory. Names:
//
//   world/<key>                 which World this key plays: {aside: [{at, n, why}, ...], n}. Written in one put, and last: a World half made is no World, and one put aside is still whole under its number
//   of/<key>/<n>/genesis        {genesis, seed}: how World n of this key began
//   of/<key>/<n>/node/...       the node's own names (src/past.js), and the player's last orders (src/keeper.js)
//   of/<key>/<n>/shelf          the shelf (src/shelf.js): the last copy of the World, its line, its number
//   of/<key>/<n>/calls          the calls of several orders that are under way (game/seat.js kept), written before the orders they are about are signed
//   of/<key>/<n>/memory         what the page counted and the chain does not keep (game/page.js memory), and the name the player last gave
import { hasFields, isRecord, parseCanon } from '../src/canon.js';
import { EMPTY, readLine, shelfTakes } from '../src/shelf.js';

/** A part of a storage, under its own beginning of the names. */
export const under = (storage, prefix) => Object.freeze({
  delete: (name) => storage.delete(prefix + name),
  get: (name) => storage.get(prefix + name),
  list: async (of) => (await storage.list(prefix + of)).map((name) => name.slice(prefix.length)),
  put: (name, text) => storage.put(prefix + name, text),
});

const whole = (x) => Number.isSafeInteger(x) && x >= 0;
/** The record of a key's Worlds; one that does not read is none: then `n` goes on above every number that is taken, so nothing kept is written over. */
export async function readRecord(storage, pub) {
  const text = await storage.get('world/' + pub), r = text === undefined ? null : parsed(text);
  if (hasFields(r, ['aside', 'n']) && whole(r.n) && Array.isArray(r.aside)) return r;
  const most = (await storage.list(`of/${pub}/`)).reduce((n, name) => Math.max(n, Number(name.split('/')[2]) || 0), 0);
  return { aside: most > 0 && text !== undefined ? [{ at: 0, n: most, why: 'record' }] : [], n: null, next: text === undefined ? 1 : most + 1 };
}
export const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };

/** The shelf of a World that one browser keeps: what src/keeper.js asks of a shelf, one copy at a time, and none is taken before it is written. Players of the same worker may share it. */
export class TabShelf {
  #storage; #second; #on; #turn = Promise.resolve();
  now = EMPTY;
  /** storage: a World's part of it; second: () -> the seconds of the World; on: {chain, crypto, params} (src/shelf.js readCopy). */
  constructor({ storage, second, on }) { this.#storage = storage; this.#second = second; this.#on = on; }
  /** What was written of it; one that does not read counts as empty. */
  async open() {
    const text = await this.#storage.get('shelf'), x = text === undefined ? null : parsed(text), line = isRecord(x) ? readLine(x) : null;
    this.now = line !== null && line.line.length > 0 && isRecord(x.copy) && typeof x.copy.block === 'string' && typeof x.copy.state === 'string' && parseCanon(x.copy.block) !== null ? { copy: x.copy, ...line } : EMPTY;
    return this;
  }
  async read() { return { line: this.now.line, number: this.now.number }; }
  async get(hash) { return this.now.line[0]?.hash === hash ? this.now.copy : null; }
  put(copy) {
    const done = this.#turn.then(async () => {
      const { shelf } = await shelfTakes(this.now, copy, this.#second(), this.#on);
      if (shelf !== this.now) { await this.#storage.put('shelf', JSON.stringify(shelf)); this.now = shelf; }
      return this.read();
    });
    this.#turn = done.then(() => {}, () => {});
    return done;
  }
}
