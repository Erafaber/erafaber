// A rule of all of which each participant has a copy (blockchain/CONTRACT.md row 9b2), and the bench of a chain of version 7
// the tests of copies drive. Plain ES module, the same in Node and in a browser.

import { seed } from '../src/registry.js';
import { linkBench, LinkBench } from './link-programs.js';

export const RULE = 'chain.land';
/**
 * A small land, the pattern row 9c's lands follow. turn() is given by an order: at most once a block, by the land's owner,
 * by a land linked with it (whose own turn asks for it) or by the owner of one, and it gives the turn of the lands linked
 * with it. A land nobody woke stood still: its next turn is one turn, whatever blocks passed. The rule under its own name is
 * no land: it holds the numbers of the text, written once by whoever asks, for the programs of others to read.
 *
 * Every land has the same text, and the owner of a linked one is of the house in the budget they share. So two things are
 * the pattern's too. LINKS: a land lets in only the lands its owner named (go({mate}), or go({link}), which asks too), and
 * let_in writes nothing, since any order may call it. An owner that parts for good drops the name (go({unlink})): after the
 * order `unlink` alone a mate may ask again. BUDGET: a turn gives a mate's only while a whole turn (500,000, what a land has
 * alone) still fits in what the run may use; the others wait for their owners' orders. So an order never ends for want of
 * fuel because of how many are linked.
 */
export const LAND = {
  name: 'land',
  source: `// a land: each participant has a copy
fn key(k) { return join([self(), "/", k], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
// only a copy of chain.land has a name that begins so: the chain's word, nobody can take one
fn isLand(name) { return len(name) > 64 and slice(name, 0, len(name) - 64) == "chain.land."; }
fn owner() { return slice(self(), len(self()) - 64, len(self())); }
fn mine() { if not isLand(self()) or caller() != owner() { fail("only its owner"); } return 0; }
fn rates() { return {food: 1, wood: 2}; }
fn land() { return have(key("land"), {at: 0, food: 100, turns: 0, wood: 0}); }
// its owner; a land linked with it, whose turn needs this one; the owner of such a land
fn mayWake(who) {
  if who == owner() { return true; }
  if len(who) == 64 { return linked(join(["chain.land.", who], "")) == "stands"; }
  return isLand(who) and linked(who) == "stands";
}
// the lands its owner named: they alone may link with this one
fn mates() { return have(key("mates"), []); }
fn among(l, p) { for q in l { if q == p { return true; } } return false; }
fn choose(p) { let m = mates(); if among(m, p) { return 0; } if not isLand(p) or len(m) >= 16 { fail("no land, or too many"); } push(m, p); write(key("mates"), m); return 0; }
fn drop(p) { let m = []; for q in mates() { if q != p { push(m, q); } } write(key("mates"), m); return 0; }
// x: an order gives anything; a land that asks for this turn, the fuel it leaves
entry fn turn(x) {
  let f = fuel();
  if not isLand(self()) { fail("the rule itself is no land"); }
  if not mayWake(caller()) { fail("a stranger wakes no land"); }
  let l = land();
  if l.at == height() { return l.turns; }
  let r = rates();
  l.at = height();
  l.turns = l.turns + 1;
  l.food = l.food - r.food;
  l.wood = l.wood + r.wood;
  write(key("land"), l);
  // the lands joined with this one have their turn in the same run, while a whole one fits in what is left of it: an order may use
  // 500,000 for this land and each it sees linked, 1,500,000 at most; 212: the one that asked for this turn, already having its own
  let on = [];
  for p in mates() { if linked(p) == "stands" { push(on, p); } }
  let most = min(3, 1 + len(on)) * 500000 - 10000;
  if isLand(caller()) { most = x; }
  for p in on { let left = most - (f - fuel()); if left >= 500000 { attempt(join([p, ":turn"], ""), left); } }
  return l.turns;
}
// what its owner asks: lands it lets in, links, closes, wood given live to a linked land, messages, letters in its slot of another program
entry fn go(x) {
  mine();
  let out = [];
  for p in get(x, "mate", []) { choose(p); }
  for p in get(x, "link", []) { choose(p); push(out, link(p)); }
  for p in get(x, "unlink", []) { drop(p); push(out, unlink(p)); }
  for g in get(x, "give", []) { let l = land(); l.wood = l.wood - g[1]; if l.wood < 0 { fail("not that much wood"); } write(key("land"), l); push(out, call(join([g[0], ":given"], ""), g[1])); }
  for g in get(x, "send", []) { push(out, send(g[0], g[1], null)); }
  for g in get(x, "put", []) { push(out, call(join([g[0], ":put"], ""), g[1])); }
  return out;
}
entry fn given(n) { if not isLand(caller()) or n < 0 { fail("only a land gives"); } let l = land(); l.wood = l.wood + n; write(key("land"), l); return l.wood; }
entry fn told(n) { let k = key(join(["told/", stamp().from], "")); write(k, have(k, 0) + n * rates().wood); return 0; }
entry fn let_in(x) { return caller() == x.from and among(mates(), x.from) and x.size + x.brings <= 8; }
entry fn publish(x) { if isLand(self()) { fail("only the rule itself"); } write(key("numbers"), rates()); return 0; }
view fn look(x) { return {colour: "green", land: land()}; }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] },
  inbox: { entry: 'told', fuel: 1500, queue: 100, sender: 10 },
  links: { entry: 'let_in', fuel: 4000 },
  copies: true,
};
/** The land with another text: `changes` pairs [from, to], each found; more: other fields. */
export function landWith(changes, more = {}) {
  let source = LAND.source;
  for (const [from, to] of changes) { if (!source.includes(from)) throw new Error('not in the land: ' + from); source = source.replace(from, () => to); }
  return { ...LAND, source, ...more };
}
export const seedOf = (p) => seed(p.name, p.source, p.reach, 6, { entries: p.entries, inbox: p.inbox, links: p.links, copies: p.copies });

/** The bench of the tests of copies: land(i) is the name of p_i's copy of chain.land. */
export class CopyBench extends LinkBench {
  land(i) { return RULE + '.' + this.pub(i); }
  turn(i, of = i) { return this.call(i, this.land(of), 'turn', null); }
  go(i, x) { return this.call(i, this.land(i), 'go', x); }
  /** p_j names p_i's land, and p_i's asks it for a link: it stands two blocks later. */
  async join(i, j) { await this.go(j, { mate: [this.land(i)] }); await this.go(i, { link: [this.land(j)] }); }
  at(i) { return this.json(this.land(i) + '/land'); }
}
/** `count` nodes on a chain of version 7 with $FABER and the land as a seed (seeds: others in its place). */
export const copyBench = (crypto, { name = 'erafaber-copies-test', seeds = [seedOf(LAND)], ...opts } = {}) => linkBench(crypto, { name, seeds, chain: 7, bench: CopyBench, ...opts });
