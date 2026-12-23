// Programs of Era version 6 that link, call along links, fall back to messages and keep slots (blockchain/CONTRACT.md row
// 9b), and the bench of a chain of version 6 the tests of links drive. Plain ES module, the same in Node and in a browser.

import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis } from '../src/chain.js';
import { faberSeed } from '../src/faber.js';
import { MemoryLink } from './chain-link.js';
import { judgeKeys } from './judge-scenario.js';
import { FaberBench } from './faber-scenario.js';

const KEYS = 'fn key(kind, x) { return join([self(), "/", kind, "/", x], ""); }\n';

/**
 * A member of a group. Its rule for links is what its owner last wrote under `rule`: "mates" (those of its list
 * `mates`, and a stranger only when its group already has as many: their places are never given away), a number (the most programs), true, false, "spin",
 * "fault". add() adds x.n to a sum of its own for who calls it, then goes on along x.on; tell() is the same by message.
 */
export const MEMBER = {
  source: `// a member of a group of programs: it links, is called live by those linked with it, and by message by the rest
${KEYS}fn mine() { if caller() != slice(self(), 0, 64) { fail("only its owner"); } return 0; }
fn have(k, d) { if exists(k) { return read(k); } return d; }
view fn state(name) { return linked(name); }
view fn sum(who) { return have(key("sum", who), 0); }
entry fn rule(x) { mine(); write(key("set", "rule"), x.rule); if has(x, "mates") { write(key("set", "mates"), x.mates); } return 0; }
entry fn ask(names) { mine(); let out = []; for name in names { push(out, link(name)); } return out; }
entry fn close(name) { mine(); return unlink(name); }
entry fn fate(n) { return sent(n); }
entry fn let_in(x) {
  write(key("seen", x.from), [x.brings, x.room, x.size]);
  let r = have(key("set", "rule"), "true");
  if r == "spin" { while true { } }
  if r == "fault" { fail("a rule that faults"); }
  if r == "mates" {
    let mates = have(key("set", "mates"), []);
    for m in mates { if m == x.from { return true; } }
    return x.size > len(mates);
  }
  if r == "true" { return true; }
  return r;
}
entry fn add(x) {
  if has(x, "bad") { fail("a bad call"); }
  if has(x, "work") { spend(x.work); }
  let k = key("sum", caller());
  let n = have(k, 0) + x.n;
  write(k, n);
  let out = [n];
  if has(x, "on") and len(x.on) > 0 {
    let rest = [];
    for i in range(1, len(x.on)) { push(rest, x.on[i]); }
    let to = x.on[0];
    let r = attempt(join([to, ":add"], ""), {n: x.n, on: rest});
    if r.ok { for v in r.value { push(out, v); } }
    else { push(out, r.reason); if r.reason == 219 { push(out, send(to, {n: x.n}, null)); } }
  }
  return out;
}
entry fn told(x) { let k = key("told", stamp().from); write(k, have(k, 0) + x.n); return 0; }
fn spend(most) { let to = fuel() - most; let i = 0; while fuel() > to { i = i + 1; } return i; }
entry fn work(x) { let i = spend(x); write(key("set", "worked"), have(key("set", "worked"), 0) + 1); return i; }
view fn worked(x) { return have(key("set", "worked"), 0); }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] },
  inbox: { entry: 'told', fuel: 1500, queue: 200, sender: 20 },
  links: { entry: 'let_in', fuel: 6000 },
};

/**
 * A program meant for many: a post office. put() writes only the calling program's own slot, live and without a link; take()
 * (its owner, or a rule) counts what the slots held when the last block ended, and marks how far it took each; the next
 * put() of a caller, which sees the mark, drops what was taken.
 */
export const POST = {
  source: `// a post office: each program puts letters in its own box; the office takes them from the boxes a block later
fn box(who) { return join([self(), "/box/", who, "/letters"], ""); }
fn mark(who) { return join([self(), "/taken/", who], ""); }
entry fn put(x) {
  let k = box(caller());
  let old = {from: 0, list: []};
  if exists(k) { old = read(k); }
  let taken = 0;
  if exists(mark(caller())) { taken = read(mark(caller())); }
  let kept = [];
  for i in range(0, len(old.list)) { if old.from + i >= taken { push(kept, old.list[i]); } }
  let first = old.from + len(old.list) - len(kept);
  push(kept, x);
  write(k, {from: first, list: kept});
  return first + len(kept);
}
entry fn take(names) {
  let sum = 0;
  for who in names {
    let taken = 0;
    if exists(mark(who)) { taken = read(mark(who)); }
    if exists(box(who)) {
      let b = read(box(who));
      for i in range(0, len(b.list)) { if b.from + i >= taken { sum = sum + b.list[i]; } }
      write(mark(who), b.from + len(b.list));
    }
  }
  let k = join([self(), "/got"], "");
  if exists(k) { sum = sum + read(k); }
  write(k, sum);
  return sum;
}
view fn got(x) { let k = join([self(), "/got"], ""); if exists(k) { return read(k); } return 0; }
view fn double(n) { return 2 * n; }
fn main(x) { return 0; }
`,
  reach: { write: ['{self}/*'] },
  entries: { put: { read: ['{self}/taken/{slot}'], write: ['{self}/box/{slot}/*'] } },
};

/** A program that calls whatever its order says: x is a list of [name:entry, value]; the answers of attempt(). */
export const HAND = {
  source: `// it calls each program its order names, and says how each answered
entry fn go(x) { let out = []; for c in x { let r = attempt(c[0], c[1]); if r.ok { push(out, r.value); } else { push(out, {no: r.reason}); } } return out; }
entry fn ask(names) { let out = []; for name in names { push(out, link(name)); } return out; }
view fn state(name) { return linked(name); }
fn main(x) { return 0; }
`,
  reach: {},
};

/** The declaration of p, of Era version 6, as an order's fields. */
export function declared6(p) {
  const f = { era: 6, source: p.source };
  if (p.reach && Object.keys(p.reach).length) f.reach = p.reach;
  for (const k of ['entries', 'inbox', 'links', 'copies']) if (p[k]) f[k] = p[k];
  return f;
}
export const mine6 = (name, p) => ({ kind: 'install', name, size: 'mine', ...declared6(p) });
export const thing6 = (p, extra = {}) => ({ kind: 'propose', name: p.name, ...declared6(p), ...(p.numbers ? { numbers: p.numbers } : {}), ...extra });
export const rule6 = (p, every = false) => ({ kind: 'propose', size: 'rule', name: p.name, ...declared6(p), ...(every ? { every: true } : {}) });

export const LINK_CHARTER = 'The charter of the link test chain: approve what is possible in reality.\n';
/** The bench of the tests of links: `raw(program, entry, input)` reads a key; the orders of programs of mine in short. */
export class LinkBench extends FaberBench {
  name(i, n = 'm') { return this.pub(i) + '.' + n; }
  install(i, p = MEMBER, n = 'm') { return this.order(this.p(i), mine6(n, p)); }
  /** p_i asks for a link of its program with each name. */
  ask(i, names, n = 'm') { return this.call(i, this.name(i, n), 'ask', names); }
  /** The value a program's reading entry gives at the head. */
  async view(name, entry, input = 0) { const r = await this.a.view(name, entry, JSON.stringify(input)); return r.ending === 0 ? JSON.parse(r.result) : { ending: r.ending, reason: r.reason }; }
  state(i, j) { return this.view(this.name(i), 'state', typeof j === 'number' ? this.name(j) : j); }
  /** What the orders of the last block gave back, run again on nothing: from the node's own receipts only their reasons are kept, so a program writes what a test asks. */
  json(k) { const t = this.a.read(k); return t === undefined || t === null ? null : JSON.parse(t); }
  empty() { return { answers: [], closed: [], refused: [], stand: [], wait: [] }; }
  linksOf(b) { return b.block.links === undefined ? this.empty() : b.block.links; }
}
/** `count` nodes on a chain of version 6 (chain: a newer one) with $FABER, in memory; opts: the genesis's parameters besides; bench: its class. */
export async function linkBench(crypto, { name = 'erafaber-links-test', people = 10, count = 3, day = 2, seeds = [], chain = 6, bench = LinkBench, ...opts } = {}) {
  const keys = await judgeKeys(crypto, people, name + ':author');
  const genesis = makeGenesis(name, keys.author.pub, [faberSeed(chain), ...seeds], { chain, day, charter: LINK_CHARTER, ...opts });
  const storage = new MemoryStorage(), link = new MemoryLink(), nodes = [];
  for (let i = 0; i < count; i++) { const n = await Node.create(i === 0 ? { genesis, signer: keys.author, crypto, storage } : { genesis, crypto }); nodes.push(n); link.join(n); }
  return new bench(crypto, keys, nodes, link, genesis, storage);
}
