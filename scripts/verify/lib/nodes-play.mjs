// A play of the game's World for scenarios/chain.mjs: people at their pages (blockchain/game/seat.js), whose orders one node (blockchain/src/node.js) puts in blocks. Each block is written by whoever of those present has the turn first, a second or more after the last by the
// World's own count: nothing waits for a clock.
//   const P = await Play.begin({ names, day, away }); await P.block(); await P.ask(p, call); P.texts[h - 1]: block h
import { canon } from '../../../blockchain/src/canon.js';
import { signOrder } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { MemoryStorage, Node } from '../../../blockchain/src/node.js';
import { IN_FORCE } from '../../../blockchain/src/registry.js';
import { LAND_NUMBERS } from '../../../blockchain/game/lands-numbers.js';
import { CLAIMS } from '../../../blockchain/game/lands.js';
import { Seat } from '../../../blockchain/game/seat.js';
import { terrainText, worldGenesis } from '../../../blockchain/game/world-genesis.js';
import { worldData } from '../../../blockchain/tab/data.mjs';

/** The key of person i of these tests; `founder`: who founds the World. */
export const seedOf = (i) => (0x5a00 + i).toString(16).repeat(16), keyOf = (i) => ed25519.signer(seedOf(i));
export const SEED = '6'.repeat(64), T0 = 1750000000000; // (the same play, to the letter, at every run)

export class Play {
  texts = []; signed = new Map(); done = []; n = 0; pause = 0; // seconds in which nobody writes, before the next block
  /** names: of the people; build: whose numbers (tab/data.mjs); t0: when the World's seconds begin; day: the blocks of a day, by which votes are counted; away: numbers of a land left alone other than the game's. */
  static async begin({ away = {}, build = 'rich', day, names, t0 = T0 }) {
    const P = new Play(), { charter, lands: rich, num, texts } = worldData(build), claim = { ...LAND_NUMBERS.claim, ...rich.claim }, L = { ...LAND_NUMBERS, ...rich, claim: { ...claim, away: { ...claim.away, ...away } } };
    P.founder = await keyOf(99); P.genesis = worldGenesis({ charter, day, founder: P.founder.pub, lands: L, num, seed: SEED, t0, texts }); P.programs = { ...texts, terrain: terrainText({ lands: L, num, seed: SEED, text: texts.terrain }) };
    P.people = await Promise.all(names.map(async (name, i) => ({ answers: new Map(), here: true, name, seat: null, who: await keyOf(i) })));
    P.node = await Node.create({ genesis: P.genesis, signer: P.signer(), storage: P.storage = new MemoryStorage() }); P.gh = P.node.genesisHash; P.node.listen((what) => { P.told = what; });
    while (P.node.read(CLAIMS + '/sealed') === undefined) { if (P.node.head.height > 100) throw new Error('the World is not made in 100 blocks'); await P.block(); }
    for (const p of P.people) P.sits(p);
    return P;
  }
  /** Who signs for the node: whoever it is now. */
  signer() { const P = this; P.now = P.founder; return { get pub() { return P.now.pub; }, sign: (text) => P.now.sign(text) }; }
  /** p opens the page: what it is told first. */
  sits(p) { p.seat = new Seat({ get: (k) => this.node.read(k), texts: this.programs, who: p.who.pub }); return p.seat.open({ genesis: this.gh, hash: this.node.head.hash, height: this.node.head.height }).flat(); }
  get height() { return this.node.head.height; }
  person(pub) { return this.people.find((p) => p.who.pub === pub); }
  #answered(p, list) { if (p.seat.lastError) throw p.seat.lastError; for (const a of list) { p.answers.set(a.id, a); this.done.push({ ...a, call: p.answers.get('call ' + a.id), p }); } }
  /** Says a call at p's page: its id. */
  say(p, call) { const id = 'c' + ++this.n; p.answers.set('call ' + id, call); this.#answered(p, p.seat.call(id, call, this.height * 1000)); return id; }
  /** An order beside those of the pages: of a vote. It is in the next block. */
  async order(p, fields) { const o = await signOrder(p.who, this.gh, await this.node.nextSeq(p.who.pub), fields), r = await this.node.submit(o); if (!r.ok) throw new Error('the node does not take an order: ' + JSON.stringify(r)); this.signed.set(r.hash, o); return r.hash; }
  /** The next block: the pages' orders are signed, the first in the turns writes, all hear of it. */
  async block() {
    const now = this.height * 1000;
    for (const p of this.people) if (p.seat !== null && p.here) {
      const n = p.seat.next(now); this.#answered(p, n.answers);
      for (const o of n.orders) p.seat.signed(o.key, await this.order(p, { entry: o.entry, input: canon(o.input), kind: 'call', program: o.program }));
    }
    const turn = [this.founder, ...this.people.filter((p) => p.here).map((p) => p.who)].map((who) => ({ wait: this.node.waitOf(who.pub), who })).sort((a, b) => a.wait - b.wait)[0]; this.now = turn.who;
    const r = await this.node.author({ at: this.node.last.at + turn.wait + this.pause }); this.pause = 0; if (!r.ok) throw new Error('block ' + (this.height + 1) + ' is not written: ' + JSON.stringify(r));
    this.texts.push(r.text);
    if (r.height % KEEPERS.milestone === 0) for (const p of this.people) if (p.here && p.seat !== null) { this.now = p.who; await this.node.mark(r.height); }
    if (r.height % KEEPERS.point === 0) { this.now = this.founder; await this.node.mark(r.height); }
    const told = this.told; for (const p of this.people) if (p.seat !== null && p.here) this.#answered(p, p.seat.heard(told, now + 1000).answers);
    return told;
  }
  async until(what, fn, most = 90) { for (let i = 0; !fn(); i++) { if (i >= most) throw new Error(`${what}: not in ${most} blocks`); await this.block(); } }
  /** Several calls said at once, [p, call] each: their answers, once all are there. */
  async all(list) { const ids = list.map(([p, call]) => [p, this.say(p, call)]); await this.until('answers to ' + JSON.stringify(list.map(([, call]) => call)).slice(0, 300), () => ids.every(([p, id]) => p.answers.has(id))); return ids.map(([p, id]) => p.answers.get(id)); }
  async ask(p, call) { return (await this.all([[p, call]]))[0]; }
  tool(p, tool, args) { return this.ask(p, { args, tool }); }
}
/** A node is given blocks, one after another: {bad: the first it refuses, or null; digests: its state after each; rules: after which blocks the program `name` became another one, [height, id]}. */
export async function runs(node, texts, name = null) {
  const digests = [], rules = []; let id = null;
  for (const t of texts) { const r = await node.receive(t); if (!r.ok) return { bad: r, digests, rules }; digests.push(node.head.state); if (name !== null) { const now = (await node.versions(name)).find((v) => v.state === IN_FORCE).id; if (now !== id) rules.push([r.height, now]); id = now; } }
  return { bad: null, digests, rules };
}
