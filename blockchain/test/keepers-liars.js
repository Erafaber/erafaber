// Lands that lie, for the tests of who writes the blocks (blockchain/CONTRACT.md, "Row 12c2"): a gang of lands whose nodes follow the World in silence and then make what
// they like of it. A liar holds real lands and real keys; what it cannot do is sign for others.
import { Node } from '../src/node.js';
import { canon, parseCanon } from '../src/canon.js';
import { blockHash, orderHash, readBlock } from '../src/chain.js';
import { hash } from '../src/crypto.js';
import { KKEY } from '../src/keepers.js';
import { KEEPERS } from '../src/limits.js';
import { StateStore } from '../src/state-store.js';
import { forged, markOf, order, person, quickCrypto } from './keepers-bench.js';

export const say = (kind, line, ...texts) => [kind, ...(line === null ? [] : [canon(line)]), ...texts].join('\n');
export const blockLine = (r, prev, by, at) => ({ at, by, hash: r.hash, height: r.height, prev });

/** Lands `who` (numbers) of the simulation S, in one hand: a node of its own for each, which hears everything the World says. */
export class Gang {
  constructor(S, who) { this.S = S; this.who = who; this.orders = new Map(); this.nodes = []; }
  /** alive: each gives an order now and then, so that it is in the lots like anybody (its honest twin, where it has one, does that already). */
  static async make(S, who, { alive = false } = {}) {
    const G = new Gang(S, who);
    for (const [k, i] of who.entries()) {
      const node = await Node.create({ crypto: quickCrypto, genesis: S.W.genesis, signer: S.W.people[i] });
      for (const t of S.W.first) await node.receive(t);
      G.nodes.push(node);
      S.liars.set(i, { i, get node() { return G.nodes[k]; }, keeper: { take: (from, text) => G.hear(i, from, text) }, pub: S.W.pub(i) });
    }
    const next = async () => {
      if (G.secret || !S.liars.has(who[0])) return;
      for (const [k, i] of who.entries()) { const o = await order(S.W.people[i], G.node.genesisHash, await G.nodes[k].nextSeq(S.W.pub(i)), 'add', 1); for (const n of G.nodes) await n.submit(o); S.send(i, null, 'order\n' + canon(o)); }
      S.clock.add(next, 9000);
    };
    if (alive) S.clock.add(next, 3000);
    return G;
  }
  get node() { return this.nodes[0]; }
  /** What reaches the first of them reaches all: blocks of the World's chain (while it follows), marks, orders. asked: what it does with a question. */
  hear(i, from, text) {
    if (i !== this.who[0] && !/^(ask|want|get|hi)\n/.test(text)) return '';
    const [kind, ...rest] = text.split('\n');
    if (kind === 'order') { const o = JSON.parse(rest[0]); this.orders.set(orderHash(o), o); if (!this.secret) for (const n of this.nodes) n.submit(o); }
    else if (kind === 'block' && !this.secret) for (const n of this.nodes) n.receive(rest[1]);
    else if (kind === 'mark' && !this.secret) for (const n of this.nodes) n.hear(JSON.parse(rest[0]));
    else if (this.asked) this.asked(i, from, kind, rest);
    return '';
  }
  /** From here on nothing more of the World's chain is taken: what the gang makes is a branch of its own. */
  part() { this.secret = true; this.fork = this.node.head.height; this.base = this.node.last.at; }
  /**
   * The gang's branch up to second `to`: at every second the land that may write does, and the one that has written nothing yet first when two may
   * (more lands stand behind it); every order heard is copied in, and every one of the gang marks its milestones.
   */
  async build(to) {
    const wrote = this.wrote ||= new Set();
    await this.together();
    for (const n of this.nodes) for (const o of this.orders.values()) await n.submit(o);
    while (this.node.last.at < to) {
      const last = this.node.last.at, can = this.nodes.map((n, k) => ({ at: last + (n.waitOf(this.S.W.pub(this.who[k])) ?? 1e9), k, new: !wrote.has(k) }));
      const quick = Math.min(...can.map((c) => c.at)), pick = can.find((c) => c.new && c.at <= last + 6 && wrote.size < this.nodes.length) || can.find((c) => c.at === quick);
      if (pick.at > to) break;
      const r = await this.nodes[pick.k].author({ at: pick.at });
      if (!r.ok) throw new Error('the liar may not write: ' + JSON.stringify(r));
      wrote.add(pick.k);
      for (const n of this.nodes) if (n !== this.nodes[pick.k]) await n.receive(r.text);
      if (r.height % 30 === 0 && !this.noMarks) for (const n of this.nodes) { const m = await n.mark(r.height); for (const o of this.nodes) await o.hear(m); }
    }
    return this.node.head.height;
  }
  /** Nodes that only take what follows their head stay behind for good after a block they missed: those not on the longest chain among them run it again. */
  async together() {
    const best = this.nodes.reduce((a, b) => (b.head.height > a.head.height ? b : a));
    for (const [k, n] of this.nodes.entries()) if (n.head.hash !== best.head.hash) {
      const node = await Node.create({ crypto: quickCrypto, genesis: this.S.W.genesis, signer: this.S.W.people[this.who[k]] });
      for (let h = 1; h <= best.head.height; h++) { const r = await node.receive(await best.block(h)); if (!r.ok) throw new Error('the liar cannot follow its friend: ' + JSON.stringify(r)); }
      for (const [height, marks] of best.marksAfter(0, best.head.height)) for (const m of marks) await node.hear({ ...m, hash: best.hashAt(height), height });
      this.nodes[k] = node;
    }
    if (this.wrote.size === 0) { this.fork = best.head.height; this.base = best.last.at; }
  }
  /** It answers questions with its branch, and says its head to everybody (or to `list`). */
  async show(list = null) {
    this.asked = (i, from, kind, rest) => { if (kind === 'ask') this.answer(i, from, JSON.parse(rest[0])); };
    await this.tell(list);
  }
  async tell(list = null) {
    const n = this.node, f = n.last, text = await n.block(f.height), prev = n.hashAt(f.height - 1);
    for (const i of this.who) for (const to of list === null ? [null] : list) this.S.send(i, to, say('block', { at: f.at, by: f.author, hash: f.hash, height: f.height, prev }, text));
  }
  async answer(i, from, { id, from: list }) {
    const n = this.node, head = { at: n.last.at, hash: n.last.hash, height: n.last.height }, at = list.find(([h, x]) => h >= n.held.from - 1 && (h === 0 ? x === n.genesisHash : n.hashAt(h) === x));
    if (at === undefined) return;
    const texts = [];
    for (let h = at[0] + 1; h <= head.height && texts.length < 64; h++) texts.push(await n.block(h));
    const last = at[0] + texts.length;
    this.S.send(i, from, say('page', { after: at[0], head, id, last: [last, n.hashAt(last)], marks: n.marksAfter(at[0], last), more: last < head.height }, ...texts));
  }
}
/** Puts on the shelf the last point of the gang's chain, with the marks its nodes know: what the shelf says of it. */
export async function putCopy(G) { const n = G.node, h = n.head.height - (n.head.height % KEEPERS.point), copy = h > 0 && n.keeps(h) ? await n.copy(h) : null; return copy === null || copy.marks.length === 0 ? null : G.S.shelf.give(copy, 'the gang'); }
/**
 * A false copy that says it goes on from the last one: a World in which its makers `who` (people) hold what they like. lands: who holds one in it (null: the same as before); up: how many blocks above. Whole in all
 * that can be seen without running a block. early: of the first second it may say, so that after a pause of the World others can stand on it. null while the shelf's clock has not come so far, or while there is no copy to make it from.
 */
export async function falseCopy(S, who, { base = S.shelf.line[0], early = false, lands = null, marks = who, up = KEEPERS.point } = {}) {
  const from = S.shelf.now.copy, at = early ? base.at + up : Math.max(base.at + up, S.shelf.second - 1), height = base.height + up;
  if (from === null || at > S.shelf.second) return null;
  const skipped = Array.from({ length: up / KEEPERS.point - 1 }, (_, i) => [height - (i + 1) * KEEPERS.point, hash('skipped ' + height + i)]), state = parseCanon(from.state).filter(([k]) => !k.startsWith('~keep/') && !(lands !== null && k.startsWith('chain.register/of/')));
  const names = [...skipped, [base.height, base.hash]];
  for (const [h, x] of parseCanon(parseCanon(from.state).find(([k]) => k === KKEY.line)[1])) if (h < base.height && names.length < KEEPERS.line) names.push([h, x]);
  for (const p of lands ?? []) state.push(['chain.register/of/' + p, '1']);
  state.push([KKEY.now, canon({ at, by: who[0].pub })], [KKEY.term, canon({ first: height, lot: [who[0].pub], seed: hash('seed') })], [KKEY.mark, canon({ by: [], hash: hash('mark'), height: height - KEEPERS.milestone })], [KKEY.line, canon(names)]);
  state.sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const block = await forged(from.block, () => ({ at, height, orders: [], prev: hash('nobody'), receipts: [], state: StateStore.fromPairs(state).digest() }), who[0]), h = blockHash(readBlock(block, 9).block);
  return { block, hash: h, height, marks: (await Promise.all(marks.map((p) => markOf(p, S.W.gh, height, h)))).map(({ land, sig }) => ({ land, sig })).sort((x, y) => (x.land < y.land ? -1 : 1)), state: canon(state) };
}
/**
 * A false copy that stands on the true blocks: those of the World up to the one before it, as far as anybody has them, then `who`'s own, each in the first second the turns let that key write; and a last one with a lie in it. lie: 'state' (its state is another: those
 * of `lands` hold the land, and nobody else; null: the same as before, and the counts are gone), 'receipt' (an order of its own ended otherwise than it says) or 'order' (another land gives up its land, badly signed). Whole in all that can be seen without running a
 * block, so the shelf that only counts marks takes it. null while its key may not have written so much. {..., chain: the block's texts under it, lie, turn: whether the last one is in its turn}.
 */
export async function falseRow(S, who, { base = S.shelf.line[0], lands = null, lie = 'state', marks = who, up = KEEPERS.point } = {}) {
  const has = [...S.live.values(), ...S.liars.values(), ...S.closed].map((x) => x.node).filter((n) => n?.hashAt?.(base.height) === base.hash), src = has.reduce((a, b) => (a === null || b.head.height > a.head.height ? b : a), null), height = base.height + up, [me] = who;
  if (src === null) return null;
  const L = await Node.create({ crypto: quickCrypto, genesis: S.W.genesis, signer: me }), chain = [];
  // from the state of the copy it goes on from, when it is still there
  const under = base.height > 0 && src.keeps(base.height) ? await src.copy(base.height) : null, c = under === null ? null : await L.copyOf({ ...under, marks: [] }), whole = c !== null && c.ok; if (whole) { await L.takeCopy(c); await L.settle({ hash: c.hash, height: c.height }); chain.length = base.height; }
  for (let h = whole ? base.height + 1 : 1; h < height && h <= src.head.height; h++) { const t = await src.block(h); if (t === undefined || !(await L.receive(t)).ok) return null; chain.push(t); }
  while (L.head.height < height - 1) { const at = L.last.at + (L.waitOf(me.pub) ?? 1e9); if (at > S.shelf.second) return null; const r = await L.author({ at }); if (!r.ok) return null; chain.push(r.text); }
  const at = L.last.at + (L.waitOf(me.pub) ?? 1e9), turn = at <= S.shelf.second, bad = lie === 'order' ? { ...await order(me, S.W.gh, 1, 'leave'), signer: base.holders.find((p) => p !== me.pub) ?? me.pub } : null;
  if (lie === 'receipt') await L.submit(await order(me, S.W.gh, await L.nextSeq(me.pub), 'add', 1));
  let text, state;
  if (turn) { const r = await L.author({ at }); if (!r.ok) return null; text = r.text; state = parseCanon((await L.copy(height)).state); } else {
    // not in its turn: the block it would like to have written
    const f = L.last, second = Math.max(f.at + 1, S.shelf.second - 1), names = [[base.height, base.hash]]; if (second > S.shelf.second) return null;
    for (const [h, x] of parseCanon(L.read(KKEY.line) ?? '[]')) if (h < base.height && names.length < KEEPERS.line) names.push([h, x]);
    if (up > KEEPERS.point) names.unshift([base.height + KEEPERS.point, L.hashAt(base.height + KEEPERS.point)]);
    const kept = await L.copy(base.height); if (kept === null) return null; state = parseCanon(kept.state).filter(([k]) => !k.startsWith('~keep/'));
    state.push([KKEY.now, canon({ at: second, by: me.pub })], [KKEY.term, canon({ first: height, lot: [me.pub], seed: f.hash })], [KKEY.mark, canon({ by: [], hash: L.hashAt(height - KEEPERS.milestone), height: height - KEEPERS.milestone })], [KKEY.line, canon(names)]);
    const { draw, marks: without, ...plain } = parseCanon(chain.at(-1)); void draw; void without;
    text = await forged(canon(plain), () => ({ at: second, fuel: 0, height, orders: [], prev: f.hash, receipts: [] }), me);
  }
  if (lie === 'state') { state = state.filter(([k]) => !(lands === null ? k.startsWith('chain.register/n/') : k.startsWith('chain.register/of/'))); for (const p of lands ?? []) state.push(['chain.register/of/' + p, '1']); }
  if (lie === 'order') state = state.filter(([k]) => k !== 'chain.register/of/' + bad.signer);
  state.sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const receipt = { digest: hash('0'), ending: 0, fuel: 1, reason: 0 }, digest = StateStore.fromPairs(state).digest();
  const block = await forged(text, (b) => ({ ...(lie === 'order' ? { orders: [bad], receipts: [receipt] } : lie === 'receipt' ? { receipts: b.receipts.map((r) => ({ ...r, digest: hash('something else') })) } : {}), state: digest }), me), h = blockHash(readBlock(block, 9).block);
  return { block, chain, hash: h, height, lie, marks: (await Promise.all(marks.map((p) => markOf(p, S.W.gh, height, h)))).map(({ land, sig }) => ({ land, sig })).sort((x, y) => (x.land < y.land ? -1 : 1)), state: canon(state), turn };
}
/** Such a copy given to the shelf in the first second it can be, for two minutes at most, while `only` says so; and `copies` in all, each on the one before in the same instant. what: {why} of the first, {all: [why, ...]} once they were given. */
export function giveFalse(S, who, { copies = 1, only = () => true, tries = 120, ...opts } = {}) {
  const what = { all: [] }, go = async (n) => {
    if (n === 0 || !only()) return;
    const c = await falseCopy(S, who, { ...opts, early: copies > 1 }); if (c === null) { S.clock.add(() => go(n - 1), 1000); return; }
    const r = await S.shelf.give(c, 'a liar'); what.copy = c; what.why = r.why; what.all.push(r.why);
    for (let k = 1; k < copies; k++) { const next = await falseCopy(S, who, { ...opts, early: true }); what.all.push(next === null ? null : (await S.shelf.give(next, 'a liar')).why); }
  };
  S.clock.add(() => go(tries), 1);
  return what;
}
/** The most an honest land had undone of the World's chain, in seconds and in blocks: the first time its keeper left it for another branch or for the last copy since `since` (ms of the World). What it leaves later is the liar's. */
export function undone(S, since = 0) {
  let seconds = 0, blocks = 0;
  for (const x of S.live.values()) { const f = x.tells.find((y) => (y.type === 'branch' || (y.type === 'missed' && y.alone !== null)) && y.when >= since), e = f?.alone ?? f; if (e !== undefined) { seconds = Math.max(seconds, e.seconds); blocks = Math.max(blocks, e.blocks); } }
  return { blocks, seconds };
}

// ---------------------------------------------------------------- one lie at a time
// Each takes the simulation, a gang whose nodes follow the World, and does its harm once; the honest twin of the land may live on beside it.

/** A block of the gang's k-th land for the next height at second `at`, whoever's turn it is, signed well: {text, line}. */
export async function wrongBlock(G, k, { at, change = () => ({}) } = {}) {
  const n = G.node, t = await n.block(n.head.height), who = G.S.W.people[G.who[k]];
  const text = await forged(t, (b) => ({ at: at ?? n.last.at + 1, height: b.height + 1, prev: n.head.hash, orders: [], receipts: [], ...change(b) }), who), b = readBlock(text, 9).block;
  return { line: { at: b.at, by: who.pub, hash: blockHash(b), height: b.height, prev: b.prev }, text };
}
/**
 * The block `who` (a land or not) could write after the head of the gang's node once its place had passed, said to be of second `at` instead: good in all but its turn, its state too (that
 * of the same block with its second in the chain's record). So whoever refuses it does it for the turn alone.
 */
export async function earlyBlock(G, who, at = G.node.last.at + 1) {
  const n = G.node, c = await Node.create({ crypto: quickCrypto, genesis: G.S.W.genesis, signer: who });
  for (let h = 1; h <= n.head.height; h++) { const r = await c.receive(await n.block(h)); if (!r.ok) throw new Error('a copy: ' + JSON.stringify(r)); }
  const r = await c.author({ at: n.last.at + c.waitOf(who.pub) }); if (!r.ok) throw new Error('not even in its turn: ' + JSON.stringify(r));
  const pairs = JSON.parse(c.snapshotText()).pairs.map(([k, v]) => (k === '~keep/now' ? [k, canon({ at, by: who.pub })] : [k, v]));
  const text = await forged(r.text, () => ({ at, state: StateStore.fromPairs(pairs).digest() }), who), b = readBlock(text, 9).block;
  return { line: { at, by: who.pub, hash: blockHash(b), height: b.height, prev: b.prev }, text };
}
/** Out of its turn, a silence claimed that was not (at: as many seconds later as its place asks), or ahead of the clock. */
export async function outOfTurn(S, G, k = 0, at) { const x = await wrongBlock(G, k, { at }); S.send(G.who[k], null, say('block', x.line, x.text)); return x; }
/** The land claims a silence nobody saw: a good block, its second as late as its place asks, sent at once. */
export async function claimSilence(S, G, k = 0) {
  const n = G.nodes[k], prev = n.last, r = await n.author({ at: prev.at + n.waitOf(S.W.pub(G.who[k])) });
  if (r.ok) S.send(G.who[k], null, say('block', blockLine(r, prev.hash, S.W.pub(G.who[k]), n.last.at), r.text));
  return r;
}
/** Two chains for as long as its term lasts: a block each second to each half, never the same one. The twin of the land must be gone. */
export async function twoFaces(S, G, halves, seconds) {
  const [A, B] = [await copyOf(G, 0), await copyOf(G, 0)], me = S.W.pub(G.who[0]);
  for (let s = 0; s < seconds; s++) {
    for (const [n, half, odd] of [[A, halves[0], 0], [B, halves[1], 1]]) {
      const prev = n.last, at = Math.floor((S.now - S.W.genesis.t0) / 1000);
      if (n.waitOf(me) !== 1 || at <= prev.at) continue;
      // another order of its own in one of them, so that the two are never one
      if (odd) await n.submit(await order(S.W.people[G.who[0]], n.genesisHash, await n.nextSeq(me), 'note', s));
      const r = await n.author({ at });
      if (r.ok) for (const i of half) S.send(G.who[0], S.live.get(i).pub, say('block', blockLine(r, prev.hash, me, at), r.text));
    }
    await S.run(1000);
  }
}
/** A node like the gang's k-th, on its own from here. */
export async function copyOf(G, k) {
  const n = await Node.create({ crypto: quickCrypto, genesis: G.S.W.genesis, signer: G.S.W.people[G.who[k]] }), from = G.nodes[k];
  for (let h = 1; h <= from.head.height; h++) { const r = await n.receive(await from.block(h)); if (!r.ok) throw new Error('a copy: ' + JSON.stringify(r)); }
  return n;
}
/** The gang's branch with a last block that cannot be run: its state is another. Shown by every land of it, again and again. */
export async function poison(G) {
  const n = G.node, f = n.last, bad = await forged(await n.block(f.height), () => ({ state: '0'.repeat(64) }), G.S.W.people[G.S.W.index(f.author)]), h = blockHash(readBlock(bad, 9).block);
  G.asked = async (i, from, kind, rest) => {
    if (kind !== 'ask') return;
    const { id, from: list } = JSON.parse(rest[0]), at = list.find(([h2, x]) => h2 >= n.held.from - 1 && (h2 === 0 ? x === n.genesisHash : h2 < f.height && n.hashAt(h2) === x)); if (at === undefined) return;
    G.gave = (G.gave || 0) + 1;
    const texts = []; for (let h2 = at[0] + 1; h2 <= f.height && texts.length < 64; h2++) texts.push(h2 === f.height ? bad : await n.block(h2));
    const last = at[0] + texts.length, lastHash = last === f.height ? h : n.hashAt(last);
    G.S.send(i, from, say('page', { after: at[0], head: { at: f.at, hash: h, height: f.height }, id, last: [last, lastHash], marks: n.marksAfter(at[0], Math.min(last, f.height - 1)), more: last < f.height }, ...texts));
  };
  return { show: () => { for (const i of G.who) G.S.send(i, null, say('head', { at: f.at, hash: h, height: f.height })); } };
}
