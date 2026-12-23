// Programs of Era version 5 that meet by reading and by message (blockchain/CONTRACT.md row 9a), and the bench of a
// chain of version 5 the tests of messages drive. Plain ES module, the same in Node and in a browser.

import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis } from '../src/chain.js';
import { faberSeed } from '../src/faber.js';
import { seed } from '../src/registry.js';
import { MemoryLink } from './chain-link.js';
import { judgeKeys } from './judge-scenario.js';
import { FaberBench } from './faber-scenario.js';

const KEYS = 'fn key(kind, x) { return join([self(), "/", kind, "/", x], ""); }\n';
const OWN = { write: ['{self}/*'] };

/**
 * A keeper of goods: one program holds who owns each thing (so none is given twice). Its owner names a price; whoever
 * wants a thing sends {item, limit}, and the first gets it while the price is within its limit.
 */
export const KEEPER = {
  source: `// a keeper of goods: the only program that writes who owns a thing
${KEYS}view fn owner(item) { let k = key("own", item); if exists(k) { return read(k); } return null; }
view fn price(item) { let k = key("price", item); if exists(k) { return read(k); } return null; }
entry fn stock(x) {
  if caller() != slice(self(), 0, 64) { fail("only the owner of this program names a price"); }
  write(key("price", x.item), x.price);
  return price(x.item);
}
entry fn take(x) {
  let p = price(x.item);
  if p == null { fail("no such thing"); }
  if owner(x.item) != null { fail("it is sold"); }
  if x.limit < p { fail("the price is above the limit"); }
  write(key("own", x.item), stamp().from);
  return 0;
}
fn main(x) { return 0; }
`,
  reach: OWN,
  entries: { stock: { read: [], write: ['{self}/price/*'] }, take: { read: ['{self}/price/*'], write: ['{self}/own/*'] } },
  inbox: { entry: 'take', fuel: 2000, queue: 64, sender: 4 },
};
/** Its messages ask a keeper for a thing; learn() finds out, in a later block, what became of one. */
export const BUYER = {
  source: `// a buyer: it reads a price, asks by message, and learns later whether it got the thing
${KEYS}fn at(n) { return key("ask", join([n], "")); }
entry fn buy(x) {
  let seen = call(join([x.keeper, ":price"], ""), x.item);
  let n = send(x.keeper, {item: x.item, limit: x.limit}, null);
  write(at(n), {item: x.item, seen: seen});
  return n;
}
entry fn learn(n) {
  let r = sent(n);
  if r.state == "waiting" { return r; }
  let a = read(at(n));
  delete(at(n));
  if r.state == "applied" { write(key("mine", a.item), a.seen); }
  return r;
}
entry fn pushy(x) {
  let r = attempt(join([x.keeper, ":stock"], ""), {item: x.item, price: 0});
  if r.ok { return "written"; }
  return [r.reason, send(x.keeper, {item: x.item, limit: 0}, null)];
}
fn main(x) { return 0; }
`,
  reach: { read: ['{self}/ask/*'], write: ['{self}/*'] },
};
/** It is paid by message: the amount the signer allowed chain.faber travels with it; the thing is given once the payment was applied. */
export const PAID = {
  source: `// a shop paid in $FABER: buy asks chain.faber to move what the order allowed; collect gives the cup when it was moved
${KEYS}entry fn buy(x) {
  let n = send("chain.faber", {amount: x.amount, to: slice(self(), 0, 64)}, {"$FABER": x.amount});
  write(key("due", signer()), n);
  return n;
}
entry fn collect(x) {
  let k = key("due", signer());
  if not exists(k) { fail("nothing was bought"); }
  let r = sent(read(k));
  if r.state == "waiting" { fail("not paid yet"); }
  delete(k);
  if r.state == "applied" { write(key("cup", signer()), 1); }
  return r;
}
fn main(x) { return 0; }
`,
  reach: OWN,
};
/** A thing for all: what others ask of it, it takes as messages. x.bad: a message that faults; x.spin: one that never ends. */
export const BELL = {
  name: 'bell',
  source: `// a bell: whoever sends {n} rings it n times
${KEYS}view fn rings(who) { let k = key("by", who); if exists(k) { return read(k); } return 0; }
entry fn ring(x) {
  if has(x, "bad") { fail("a bad message"); }
  if has(x, "spin") { while true { } }
  let k = key("by", stamp().from);
  let n = 0;
  if exists(k) { n = read(k); }
  write(k, n + x.n);
  return 0;
}
fn main(x) { return numbers().tone; }
`,
  reach: OWN,
  numbers: [{ favours: 'higher', name: 'tone', value: 3 }],
  entries: { ring: { read: [], write: ['{self}/by/*'] } },
  inbox: { entry: 'ring', fuel: 2000, queue: 1000, sender: 1000 },
};
/** A rule of all that runs at every block and rings the bell. */
export const TICK = {
  name: 'tick',
  source: `// tick: rings the bell at every block
fn main(x) { write(join([self(), "/at"], ""), x.height); send("thing.bell", {n: 1}, null); return x.height; }
`,
  reach: { write: ['{self}/at'] },
};
/** A program that sends whatever its order says: x is a list of [name, value, times]. */
export const SENDER = {
  source: `// it sends each value to its program as many times as the order says
entry fn send_all(x) { let n = 0; for i in range(0, len(x)) { let e = x[i]; for j in range(0, e[2]) { n = send(e[0], e[1], null); } } return n; }
view fn told(n) { return sent(n); }
fn main(x) { return 0; }
`,
  reach: {},
};

/** The declaration of p, of Era version 5, as an order's fields. */
export function declared(p) {
  const f = { era: 5, source: p.source };
  if (p.reach && Object.keys(p.reach).length) f.reach = p.reach;
  if (p.entries) f.entries = p.entries;
  if (p.inbox) f.inbox = p.inbox;
  return f;
}
export const installMine = (name, p) => ({ kind: 'install', name, size: 'mine', ...declared(p) });
export const proposeThing5 = (p, extra = {}) => ({ kind: 'propose', name: p.name, ...declared(p), ...(p.numbers ? { numbers: p.numbers } : {}), ...extra });
export const proposeRule5 = (p, every = false) => ({ kind: 'propose', size: 'rule', name: p.name, ...declared(p), ...(every ? { every: true } : {}) });

export const MESSAGE_CHARTER = 'The charter of the message test chain: approve what is possible in reality.\n';
/** `count` nodes on a chain of version 5 with $FABER, in memory; opts: the genesis's parameters besides. chain: 6 or 7 plays the same orders on a chain of that version, each program declared of Era version 6. */
export async function messageBench(crypto, { name = 'erafaber-messages-test', people = 10, count = 3, day = 2, seeds = [], chain = 5, ...opts } = {}) {
  const keys = await judgeKeys(crypto, people, name + ':author'), era = Math.min(chain, 6);
  const genesis = makeGenesis(name, keys.author.pub, [faberSeed(chain), ...seeds.map((s) => (chain === 5 ? s : seed(s.name, s.source, s.reach, era, { entries: s.entries, inbox: s.inbox })))], { chain, day, charter: MESSAGE_CHARTER, ...opts });
  const storage = new MemoryStorage(), link = new MemoryLink(), nodes = [];
  for (let i = 0; i < count; i++) { const n = await Node.create(i === 0 ? { genesis, signer: keys.author, crypto, storage } : { genesis, crypto }); nodes.push(n); link.join(n); }
  const B = new FaberBench(crypto, keys, nodes, link, genesis, storage);
  if (chain !== 5) B.adapt = (f) => (f.era === undefined ? f : { ...f, era });
  return B;
}
