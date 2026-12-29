// Real Keepers on a real socket (blockchain/CONTRACT.md, "Row 12c5a"), used by shelf-socket.test.js and test/real/chain-shelf.test.js: lands whose clocks and timers all run `pace` times as fast as the computer's, so that two minutes of a World pass in seconds;
// what they say to one another goes by hand, the shelf over a WebSocket.
import { MemoryStorage, Node } from '../src/node.js';
import { Keeper } from '../src/keeper.js';
import { connected } from '../relay/client.js';
import { codec } from '../relay/codec-node.js';
import { Lands9, order, person, registerGenesis } from './keepers-bench.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, most = 30000) { const end = Date.now() + most; for (;;) { const x = await fn(); if (x) return x; if (Date.now() > end) throw new Error('waited too long for ' + what); await sleep(20); } }
/** A World whose lands are the genesis's author's and `more` others, begun at t0. */
export async function founded(more, { crypto, t0 }) {
  const founder = await person('founder', crypto), people = [founder, ...await Promise.all(Array.from({ length: more }, (_, i) => person(i, crypto)))], W = new Lands9(crypto, registerGenesis(founder.pub, { t0 }), people, founder);
  const first = await Node.create({ crypto, genesis: W.genesis, signer: founder }); W.gh = first.genesisHash; for (const p of people) await first.submit(await order(p, W.gh, 1, 'claim')); W.first = [(await first.author()).text]; return W;
}
export class Live {
  lands = new Map(); #from = performance.now();
  constructor(W, url, { crypto, pace }) { Object.assign(this, { W, crypto, pace, url }); }
  now = () => this.W.genesis.t0 + (performance.now() - this.#from) * this.pace;
  get timers() { return { clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, Math.max(1, ms / this.pace)) }; }
  /** alone: what it says and what others say does not get through, until x.alone is false. */
  async join(i, { alone = false, fresh = false, storage = new MemoryStorage() } = {}) {
    const { W, crypto, now, timers } = this, land = W.people[i], x = { alone, i, storage, tells: [] }, known = (await storage.get('chain')) !== undefined;
    x.node = await (known ? Node.load : Node.create)({ clock: now, crypto, genesis: W.genesis, signer: land, storage }); if (!known && !fresh) for (const t of W.first) await x.node.receive(t);
    x.link = connected({ codec, node: () => x.node, signer: land, timers, url: this.url });
    x.keeper = new Keeper({ clock: now, land, link: { send: (to, text) => { for (const y of this.lands.values()) if (y !== x && !x.alone && !y.alone && (to === null || W.pub(y.i) === to)) setTimeout(() => { if (this.lands.get(y.i) === y) y.keeper.take(land.pub, text); }, 1); } }, node: x.node, random: Math.random, shelf: x.link.shelf, storage, tell: (e) => x.tells.push(e), timers });
    this.lands.set(i, x); x.keeper.start(); return x;
  }
  leave(i) { const x = this.lands.get(i); x.keeper.stop(); x.link.close(); this.lands.delete(i); return x; }
  close() { for (const i of [...this.lands.keys()]) this.leave(i); }
}
