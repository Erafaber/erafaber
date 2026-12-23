// What the tests of the two parts of a block's fuel for messages share (blockchain/CONTRACT.md row 9d3; mail-parts.test.js,
// mail-turns.test.js): programs that burn what a message brings, rules of all of the same text, and the traffic drawn from a seed that keeps
// both parts full, with who waits and for how long. Plain ES module, the same in Node and in a browser.

import { MESSAGES, MESSAGES_V6 } from '../src/limits.js';
import { MKEY, costOf6 } from '../src/messages.js';
import { copyName } from '../src/registry.js';
import { mine6 } from './link-programs.js';
import { seedOf } from './copy-programs.js';

/** It sends, links and calls what its order says; a message {burn: true} uses all the fuel it brought. `note` makes another program of it. */
export const node = (note, fuel, more = {}) => ({
  source: `// ${note}
entry fn go(x) {
  for n in get(x, "link", []) { link(n); }
  for n in get(x, "call", []) { attempt(join([n, ":on"], ""), 0); }
  for s in get(x, "send", []) { for i in range(0, s[2]) { send(s[0], s[1], null); } }
  return 0;
}
entry fn take(x) { if get(x, "burn", false) { while fuel() > 3000 { } } return 0; }
entry fn on(x) { return 0; }
entry fn yes(x) { return true; }
fn main(x) { return 0; }
`,
  reach: {}, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000 }, links: { entry: 'yes', fuel: 300 }, ...more,
});
/** A rule of all of that text as a genesis lists it, with a copy for each participant unless said. */
export const ruleSeed = (name, fuel, more = {}, copies = true) => seedOf({ name, ...(copies ? { copies } : {}), ...node('rule ' + name, fuel, more) });
export const DEAR = MESSAGES.most, BURN = { burn: true };
/** The smallest messageFuel of a genesis of version 8. */
export const LEAST = 2 * costOf6(MESSAGES.most, MESSAGES.record);
export const runsOf = (b) => (b.block.messages ? b.block.messages.runs : []), answersOf = (b) => (b.block.links ? b.block.links.answers : []);
export const ofRule = (name) => name.startsWith('chain.');
/** What the runs of these receivers took of messageFuel, as the start of a block counts it but for the characters of the records. */
export const took = (b, which) => runsOf(b).filter((r) => which(r.to)).reduce((s, r) => s + r.fuel + MESSAGES_V6.turn + r.count * MESSAGES.each + (r.alone ? r.alone.fuel + r.count * MESSAGES_V6.turn : 0), 0);
export const at = (B) => { const t = B.a.read(MKEY.at); return t === undefined || t === null ? null : JSON.parse(t); };
/** What waits for the programs `names`, by group: [{key, rules: the rules in it, part: "rules" or "others", names, count}]. */
export async function groupsWaiting(B, names) {
  const out = new Map();
  for (const name of names) {
    const { count } = await B.a.messages(name), { asks, group } = await B.a.links(name), n = count + asks.length;
    if (n === 0) continue;
    const key = group.join(' ');
    if (!out.has(key)) out.set(key, { key, names: group, part: group.every(ofRule) ? 'rules' : 'others', rules: [...new Set(group.filter(ofRule).map((x) => x.split('.')[1]))], count: 0 });
    out.get(key).count += n;
  }
  return [...out.values()];
}

/** The rules of the traffic: one whose messages are the dearest and one of middling ones, with a copy for each participant, and one without copies. */
export const trafficSeeds = () => [ruleSeed('dear', DEAR), ruleSeed('mid', 20000), ruleSeed('plain', 60000, {}, false)];
/**
 * Traffic drawn by next(n) among `people` participants: each has a copy of two rules, two programs that take messages and two that only send. Some
 * are linked, among themselves and across the parts, and call along so that they stay so. wait: after each block, how long each group with something waiting has
 * had nothing done, and the bound it must keep (worst: the longest seen by part); bad: every one past it.
 */
export class Traffic {
  constructor(B, people, next) {
    Object.assign(this, { B, people, next, since: new Map(), worst: { rules: [0, 0], others: [0, 0] }, bad: [], both: 0, groups: new Set() });
    this.all = Array.from({ length: people }, (_, i) => i);
    this.names = ['chain.plain', ...this.all.flatMap((i) => [copyName('dear', B.pub(i)), copyName('mid', B.pub(i)), B.pub(i) + '.m', B.pub(i) + '.n'])];
    const d = (i) => copyName('dear', B.pub(i)), m = (i) => B.pub(i) + '.m';
    // copies with a copy, a copy with somebody's program, and programs with programs
    this.pairs = [[0, d(0), d(1)], [2, d(2), m(3)], [4, m(4), m(5)], [4, m(4), B.pub(0) + '.n']];
  }
  async begin() {
    const { B } = this;
    for (const i of this.all) for (const [n, fuel] of [['m', DEAR], ['n', 3000], ['f', 1000], ['g', 1000]]) await B.order(B.p(i), mine6(n, node(n, fuel)));
    while (B.a.queueLength > 0) await B.block();
    for (const [i, from, to] of this.pairs) await B.call(i, from, 'go', { link: [to] });
    for (let k = 0; k < 3; k++) await B.block();
    return this;
  }
  /** The orders of a block: a message or a few from each program that only sends, to anyone, of any size and price; now and then the calls that keep the links. */
  async orders() {
    const { B, next } = this;
    if (B.a.head.height % 3 === 0) for (const [i, from, to] of this.pairs) await B.call(i, from, 'go', { call: [to] });
    for (const i of this.all) for (const f of ['.f', '.g']) {
      const to = this.names[next(this.names.length)], long = next(4) === 0;
      await B.call(i, B.pub(i) + f, 'go', { send: [[to, { burn: next(3) > 0, x: long ? 'x'.repeat(1 + next(20000)) : 0 }, to.includes('dear') || to.endsWith('.m') ? 1 : 1 + next(3)]] });
    }
  }
  /** One block of it, watched. */
  async block() {
    const { B, since } = this, waiting = await groupsWaiting(B, this.names);
    await this.orders();
    const b = await B.block(), had = new Set([...runsOf(b), ...answersOf(b)].map((r) => r.to)), kept = at(B);
    for (const m of b.block.messages ? b.block.messages.lost : []) had.add(m.to);
    if (kept !== null && kept.others !== null && kept.rules.length > 0) this.both++;
    const keys = new Set(waiting.map((g) => g.key));
    for (const k of [...since.keys()]) if (!keys.has(k)) since.delete(k);
    for (const g of waiting) {
      if (g.names.length > 1) this.groups.add(g.key);
      if (!since.has(g.key)) since.set(g.key, { blocks: 0, seen: new Set(), rules: new Set() });
      const w = since.get(g.key);
      w.blocks++;
      for (const x of waiting) if (x.part === g.part) { for (const r of x.rules) if (g.part === 'rules') w.rules.add(r); if (g.part === 'others' || x.rules.some((r) => g.rules.includes(r))) w.seen.add(x.key); }
      const bound = g.part === 'others' ? w.seen.size : w.rules.size * w.seen.size;
      if (w.blocks > this.worst[g.part][0]) this.worst[g.part] = [w.blocks, bound];
      if (w.blocks > bound) this.bad.push([b.height, g.key, w.blocks, bound]);
      if (g.names.some((n) => had.has(n))) since.delete(g.key);
    }
    return b;
  }
}
