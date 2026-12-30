// Branches of the World of a play (lib/nodes-play.mjs): nodes that hold the same blocks and then each its own, written by lands chosen here, and what a node says of another's.
import { canon } from '../../../blockchain/src/canon.js';
import { orderHash, readBlock, signOrder } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { Node } from '../../../blockchain/src/node.js';
import { CLAIMS } from '../../../blockchain/game/lands.js';

const LATER = 100000; // seconds after the last common block at which every block here is long past

/** A node that began from the last copy of the play and ran what came after it. */
export class Side {
  texts = []; told = [];
  static async of(P) {
    const s = new Side(); s.P = P; s.from = P.height; s.base = P.node.last.at; s.second = s.base + LATER;
    s.node = await Node.create({ clock: () => P.genesis.t0 + s.second * 1000, genesis: P.genesis, signer: { get pub() { return (s.now ?? P.founder).pub; }, sign: (t) => s.now.sign(t) } });
    const point = P.height - (P.height % KEEPERS.point), c = await s.node.copyOf(await P.node.copy(point)); if (!c.ok) throw new Error('a copy is refused: ' + c.why);
    await s.node.takeCopy(c); await s.node.settle({ hash: c.hash, height: c.height }); for (const t of P.texts.slice(point)) { const r = await s.node.receive(t); if (!r.ok) throw new Error(JSON.stringify(r)); }
    s.node.listen((x) => s.told.push(x)); return s;
  }
  /** `who` writes the next block, at the second `at`: as soon as it may, without one. */
  async write(who, at = this.node.last.at + this.node.waitOf(who.pub)) { this.now = who; const r = await this.node.author({ at }); if (!r.ok) throw new Error('a branch is not written: ' + JSON.stringify(r)); this.texts.push(r.text); return r; }
  /** n more blocks by `who`, `every` seconds apart. */
  async on(who, n, every = 1) { for (let i = 0; i < n; i++) await this.write(who, this.node.last.at + every); return this; }
  /** A block by each of `who`, whoever may soonest first. */
  async each(who, at) { const left = [...who]; while (left.length) { left.sort((a, b) => this.node.waitOf(a.pub) - this.node.waitOf(b.pub)); await this.write(left.shift(), at); at = undefined; } return this; }
  async order(who, program, entry, input) { const r = await this.node.submit(await signOrder(who, this.node.genesisHash, await this.node.nextSeq(who.pub), { entry, input: canon(input), kind: 'call', program })); if (!r.ok) throw new Error(JSON.stringify(r)); return r.hash; }
  async mark(who, height) { this.now = who; return this.node.mark(height); }
  /** What this node says of the other's blocks: does it go over, why, and the lands that stand behind each since the fork (its own first). */
  async of(b) { const w = await this.node.weigh(b.texts, b.node.marksAfter(b.from, b.node.head.height)); return { by: w.by, lands: w.lands, w, wins: w.wins }; }
}
/** What each of two says of the other: [does the first go over, does the second, by what, the lands behind the first and behind the second]. */
export async function between(a, b) { const x = await a.of(b), y = await b.of(a); return [x.wins, y.wins, x.by, x.lands]; }

/** The branches of the play's World, and what nodes say of them. */
export async function forks(P) {
  const out = {}, here = P.people.filter((p) => p.here).map((p) => p.who), first = here.find((w) => P.node.waitOf(w.pub) === 1), rest = here.filter((w) => w !== first), side = () => Side.of(P);
  if (first === undefined) throw new Error('nobody of those present has the turn');
  out.shared = P.height;
  // twelve blocks of one land, which hold an order; four lands with a block each
  const a = await side(), order = await a.order(rest[0], `chain.land.${rest[0].pub}`, 'turn', { ticks: 0 }); await a.on(first, 12); const b = await (await side()).each(rest);
  out.lands = await between(a, b);
  // the four lands again, but their blocks are of a second that has not come
  const c = await (await side()).each(rest, a.base + KEEPERS.ahead + 60), late = await side(); await late.on(first, 1);
  late.second = late.base + 30; out.ahead = [(await late.of(c)).wins]; late.second = c.node.last.at; out.ahead.push((await late.of(c)).wins);
  // the same land: more blocks; as many, at the same second
  out.blocks = await between(await (await side()).on(first, 6, 2), a);
  const d = [late]; { const s = await side(); await s.order(rest[1], `chain.land.${rest[1].pub}`, 'turn', { ticks: 0 }); d.push(await s.on(first, 1)); } d.sort((x, y) => (x.node.head.hash < y.node.head.hash ? 1 : -1)); late.second = late.base + LATER; out.hash = await between(...d);
  // a land that somebody claimed in one of them, and that stands behind it with its mark
  const mark = P.height - (P.height % KEEPERS.milestone) + KEEPERS.milestone, blocks = mark - P.height, born = await ed25519.signer('ab'.repeat(32)), e = await side(), long = await (await side()).on(first, blocks + 4);
  await e.order(born, CLAIMS, 'claim', { name: 'Late' }); await e.on(first, blocks, 2); const m = await e.mark(born, mark); await e.on(first, 1, 2);
  out.born = { holds: e.node.read(`${CLAIMS}/of/${born.pub}`) !== undefined, marked: m !== null && e.node.marksOf(mark).includes(born.pub), said: await between(e, long) };
  // the node of the first goes over to the second's
  const { w } = await a.of(b), run = await a.node.tryBranch(w); await run.step(b.texts.length); a.told = []; const r = await a.node.goTo(run), told = a.told.find((x) => x.kind === 'branch');
  out.move = { heads: [a.node.head, b.node.head], left: told?.left, ok: r.ok, order, state: a.node.snapshotText() === b.node.snapshotText() };
  const next = await a.write(rest.at(-1)), held = readBlock(next.text, 9).block.orders.map(orderHash), seen = await b.node.receive(next.text); out.after = { height: next.height, held, seen: seen.ok };
  return out;
}
