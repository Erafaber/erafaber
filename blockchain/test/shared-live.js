// Pages of a shared World without a browser (blockchain/CONTRACT.md, "Row 12c5b"), on real sockets and the computer's own clock: the World's module (tab/world.js) with the rooms the page hands it (client/relay-link.js sharedRooms).
// For test/real/chain-world.test.js and for what is measured beside a page (shared-crowd.mjs).
import { createPrivateKey, sign as signBytes } from 'node:crypto';
import { sharedRooms } from '../../client/relay-link.js';
import { codec } from '../relay/codec-node.js';
import { ed25519 } from '../src/crypto.js';
import { MemoryStorage } from '../src/node.js';
import { openWorld } from '../tab/world.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, most = 30000) { const from = Date.now(); for (;;) { const x = await fn(); if (x) return Date.now() - from; if (Date.now() - from > most) throw new Error('waited too long for ' + what); await sleep(20); } }
const hex = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');

/** Signs bytes with a key, as client/identity.js does (the chain's signer signs texts). */
function signerOf(seed) {
  const key = createPrivateKey({ format: 'der', key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seed, 'hex')]), type: 'pkcs8' });
  return async (pub, bytes) => signBytes(null, bytes, key).toString('hex');
}

export class LivePage {
  world = null; told = null; said = []; answers = new Map(); #n = 0;
  constructor({ bits, data, name, pin, seed, signer, url }) { Object.assign(this, { data, name, pin, signer, storage: new MemoryStorage(), url }); this.rooms = sharedRooms({ limits: bits === undefined ? {} : { workBits: bits }, sign: signerOf(seed) }); }
  static async make(o) { const seed = o.seed ?? hex(32); return new LivePage({ ...o, seed, signer: await ed25519.signer(seed) }); }
  async open() {
    const { signer } = this, socket = { WebSocket: globalThis.WebSocket, url: this.url };
    this.world = await openWorld({ me: { pub: signer.pub, sign: (text) => signer.sign(text) }, data: this.data, storage: this.storage, codec, clock: () => Date.now(), random: Math.random, seed: () => hex(32), stopwatch: () => performance.now(), timers: { clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms) }, shared: { pin: this.pin, rooms: this.rooms, socket },
      log: (e) => this.said.push(String(e?.stack ?? e)), post: (m) => { if (m.t === 'toolResult') this.answers.set(m.id, m); else if (m.t === 'event') this.said.push(m); }, tell: (e) => { if (e.type === 'shared') this.told = e; } });
    this.world.join(this.name); return this;
  }
  close() { this.world?.stop(); this.world = null; }
  get node() { return this.world.node; }
  get info() { return this.world.player.keeper.info; }
  get plot() { return this.world?.player.seat?.page.plot ?? null; }
  get lines() { return this.said.filter((m) => m.kind === 'notice').map((m) => m.text); }
  async tool(name, args, most = 45000) { const id = 'n' + ++this.#n; this.world.take({ args, id, name, t: 'tool' }); await until('the answer to ' + name, () => this.answers.has(id), most); return this.answers.get(id); }
  /** What this page's own state says of another's land: its name. */
  nameOf(pub) { return this.world.nameOf(pub); }
}
