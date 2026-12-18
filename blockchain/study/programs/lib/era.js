// The Era programs of the simulation (Era version 4, the newest). Plain module: Node and a browser worker.
//
// Every program of the population is one of these texts. A text is one KIND of work with the same four doors:
//
//   entry fn step(x)   its own turn, begun by the host: its work, then what the plan of this turn asks of it:
//                      x.r programs whose public value it reads, x.c calls it makes, x.m programs it sends to
//   view  fn ask(x)    another program asks it for a value (pure: it cannot write)
//   entry fn put(x)    another program asks it to change its data (one slot for each caller)
//   entry fn recv(x)   a message is applied (recvAll(x): every message of a block for it, in one run)
//
// A program owns the keys under d/<its name>/ and may write nothing else (its reach: write d/{owner}/*, the owner
// being the program itself here). It may read d/*. No built-in gives a program its own name, so every door is told it
// (x.me, x.to); the reach makes a wrong name a fault (209), so no caller can point a program at another's data.
//
//   d/<p>/s        its state {n: turns done, acc: a number folded from everything it did}; made with the program:
//                  Era cannot ask whether a key holds a record (read(k) == null is a fault, 205, when it does)
//   d/<p>/pub      its public value {v, l: a list of integers, t: a text} (what readers and ask() see)
//   d/<p>/k/<i>    its keys (store work): values of the population's value size
//   d/<p>/u/<who>  a slot for each caller of put() and each sender of a message: an integer
//   d/<p>/in/<id>  a thing another program made for it (a message with x.mk)
//   d/<p>/tot      the count of all put() calls (only the kinds marked SHARED keep it)
//   d/<p>/g/<k>    the tiles of its walk grid (kind path)

const HEAD = `
fn fold(a, v) { return (a * 31 + v % 1000003 + 1000003) % 1000003; }
fn key(p, tail) { return join(["d/", p, "/", tail], ""); }
`;

// work(x, s): the kind's own work, of size x.w; gives an integer. me = x.me.
const WORK = {
  // constant: the same small work whatever x.w
  const: `fn work(x, s) { return s.n % 7 + 1; }`,
  // idle: a program that only waits (step returns before it writes: see STEP)
  idle: `fn work(x, s) { return 0; }`,
  // linear arithmetic
  arith: `fn work(x, s) { let a = s.n + 1; for i in range(0, x.w) { a = (a * 48271 + i) % 2147483647; } return a; }`,
  // quadratic in x.w
  quad: `fn work(x, s) { let a = s.n + 1; for i in range(0, x.w) { for j in range(0, x.w) { a = (a * 48271 + i + j) % 2147483647; } } return a; }`,
  // lists: built, sorted, summed
  list: `fn work(x, s) { let l = []; let a = s.n + 1; for i in range(0, x.w) { a = (a * 48271 + i) % 2147483647; push(l, a % 1000); }
    let o = sort(l); let t = 0; for v in o { t = (t * 3 + v) % 1000003; } return t + len(o); }`,
  // records: keys made, looked up, walked in order
  record: `fn work(x, s) { let r = {}; let a = s.n + 1; for i in range(0, x.w) { a = (a * 48271 + i) % 2147483647; r[join(["field", a % 97], "")] = a % 1000; }
    let t = 0; for k, v in r { t = (t * 3 + v + len(k)) % 1000003; } if has(r, "field5") { t = t + r.field5; } return t; }`,
  // text: joined, sliced, compared, sorted
  text: `fn work(x, s) { let l = []; let a = s.n + 1; for i in range(0, x.w) { a = (a * 48271 + i) % 2147483647; push(l, join(["item-", a % 10000, "-of-", x.me], "")); }
    let all = join(l, ","); let t = len(all); let o = sort(l);
    for i in range(0, len(o)) { let part = slice(o[i], 0, 6); if compare(part, "item-5") < 0 { t = t + 1; } }
    return t; }`,
  // the decimals
  dec: `fn work(x, s) { let a = [4503599627370496 + s.n % 1000, 52]; let b = [6755399441055744, 60]; let c = [0, 0]; let t = 0;
    for i in range(0, x.w) { c = fadd(c, a); c = fsub(c, b); if fcmp(c, a) > 0 { t = t + 1; } }
    return t + c[1] + 1000; }`,
  // store reads: x.w keys read (the keys wrap around the x.nk the program owns)
  storeR: `fn work(x, s) { let t = 0; for i in range(0, x.w) { let v = read(key(x.me, join(["k/", (s.n + i) % x.nk], ""))); t = fold(t, v.v + len(v.l)); } return t; }`,
  // store writes: x.w keys written, each a value of x.vs integers
  storeW: `fn work(x, s) { let t = s.n; for i in range(0, x.w) { t = fold(t, i); write(key(x.me, join(["k/", (s.n + i) % x.nk], "")), {v: t, l: list(x.vs, t % 1000)}); } return t; }`,
  // the built-in path search on the program's own grid (32 by 32 cells, a wall with one gap)
  path: `fn work(x, s) { let t = 0;
    for i in range(0, x.w) {
      let p = path({key: key(x.me, "g/"), cols: 32, rows: 32, tile: 16, per: 8, bits: 5}, {from: [1, 1 + (s.n + i) % 8], to: [30, 30 - (s.n + i) % 5], unit: 1, win: [0, 0, 31, 31], max: 4096});
      t = t + len(p.pts) + p.exp;
    }
    return t; }`,
  // the dearest work a unit of fuel buys that the fuel study found: slices of a wide text sorted (3.5 to 4.3 times the ordinary)
  dear: `fn work(x, s) { let base = read(key(x.me, "wide")); let l = [];
    for i in range(0, 400) { push(l, slice(base.t, (i * 7 + s.n) % 300, (i * 7 + s.n) % 300 + 13)); }
    let t = 0; for i in range(0, x.w) { let o = sort(l); t = t + len(o); }
    return t; }`,
};

// step(x). x: {me, w, nk, vs, pub, pl, att, ml (messages are made as calls of recv), r: [name], c: [{t: "name:entry", x: {...}}], m: [{to, mk}]}
const STEP = (idle) => `
entry fn step(x) {
  let sk = key(x.me, "s");
  let s = read(sk);
  ${idle ? 'if len(x.r) + len(x.c) + len(x.m) == 0 { return {out: []}; }' : ''}
  let acc = work(x, s);
  for r in x.r { let p = read(key(r, "pub")); acc = fold(acc, p.v + len(p.l) + len(p.t)); }
  for c in x.c {
    if x.att { let a = attempt(c.t, c.x); if a.ok { acc = fold(acc, a.value.v + len(a.value.pl)); } else { acc = fold(acc, a.reason); } }
    else { let v = call(c.t, c.x); acc = fold(acc, v.v + len(v.pl)); }
  }
  let out = [];
  for m in x.m {
    let v = {to: m.to, from: x.me, sh: x.me, a: acc, pl: x.pl, mk: m.mk, id: s.n};
    if x.ml { call(join([m.to, ":recv"], ""), v); } else { push(out, {to: m.to, v: v}); }
  }
  s.n = s.n + 1; s.acc = fold(s.acc, acc);
  write(sk, s);
  if x.pub >= 0 { write(key(x.me, "pub"), {v: s.acc, l: list(x.pub, s.n), t: ""}); }
  return {out: out};
}
fn main(input) { return 0; }
`;

// The doors others use. x: {to, from, sh, a, pl, ch: [names], i}. A chain: each calls the next of x.ch.
const DOORS = (shared) => `
view fn ask(x) {
  let p = read(key(x.to, "pub"));
  let v = p.v + len(p.l);
  if x.i < len(x.ch) { let n = call(join([x.ch[x.i], ":ask"], ""), {to: x.ch[x.i], from: x.to, sh: x.sh, a: x.a, pl: x.pl, ch: x.ch, i: x.i + 1}); v = fold(v, n.v); }
  return {v: v, pl: x.pl};
}
entry fn put(x) {
  let k = key(x.to, join(["u/", x.sh], ""));
  let u = read(k);
  if u == null { u = 0; }
  u = fold(u, x.a + len(x.pl));
  ${shared ? 'let tk = key(x.to, "tot"); let t = read(tk); if t == null { t = 0; } write(tk, t + 1);' : ''}
  if x.i < len(x.ch) { let n = call(join([x.ch[x.i], ":put"], ""), {to: x.ch[x.i], from: x.to, sh: x.to, a: u, pl: x.pl, ch: x.ch, i: x.i + 1}); u = fold(u, n.v); }
  write(k, u);
  return {v: u, pl: x.pl};
}
fn take(x) {
  let k = key(x.to, join(["u/", x.from], ""));
  let u = read(k);
  if u == null { u = 0; }
  u = fold(u, x.a + len(x.pl));
  write(k, u);
  if x.mk > 0 { write(key(x.to, join(["in/", x.from, "-", x.id], "")), {by: x.from, l: list(x.mk, x.a % 1000)}); }
  return u;
}
entry fn recv(x) { return {v: take(x), pl: ""}; }
entry fn recvAll(x) { let t = 0; for m in x.ms { t = take(m); } return {v: t, pl: ""}; }
`;

// step(x) of a program that looks after itself (the model switch tryCall; added after the check): every call is made
// with attempt(), and a writing call that is refused (no live link stands: 211) is sent as a message by the program
// itself, in the same turn. x.c: [{t, x, w: true when the call may write}]. The host changes nothing in the plan.
const STEP_TRY = (idle) => `
entry fn step(x) {
  let sk = key(x.me, "s");
  let s = read(sk);
  ${idle ? 'if len(x.r) + len(x.c) + len(x.m) == 0 { return {out: []}; }' : ''}
  let acc = work(x, s);
  for r in x.r { let p = read(key(r, "pub")); acc = fold(acc, p.v + len(p.l) + len(p.t)); }
  let late = [];
  for c in x.c {
    let a = attempt(c.t, c.x);
    if a.ok { acc = fold(acc, a.value.v + len(a.value.pl)); }
    else { acc = fold(acc, a.reason); if c.w { push(late, c.x.to); } }
  }
  let out = [];
  for m in x.m {
    let v = {to: m.to, from: x.me, sh: x.me, a: acc, pl: x.pl, mk: m.mk, id: s.n};
    if x.ml { call(join([m.to, ":recv"], ""), v); } else { push(out, {to: m.to, v: v}); }
  }
  for t in late { push(out, {to: t, v: {to: t, from: x.me, sh: x.me, a: acc, pl: x.pl, mk: 0, id: s.n}}); }
  s.n = s.n + 1; s.acc = fold(s.acc, acc);
  write(sk, s);
  if x.pub >= 0 { write(key(x.me, "pub"), {v: s.acc, l: list(x.pub, s.n), t: ""}); }
  return {out: out};
}
fn main(input) { return 0; }
`;

export const KINDS = Object.keys(WORK);
/** The text of a program of a kind; `shared`: its put() also keeps one count for every caller; `tryCall`: STEP_TRY. */
export function sourceOf(kind, shared = false, tryCall = false) {
  if (!WORK[kind]) throw new Error('no kind ' + kind);
  return HEAD + WORK[kind] + (tryCall ? STEP_TRY : STEP)(kind === 'idle') + DOORS(shared);
}
// The chain's own program that hands a block's messages to their receiver (the model switch isolate; added after the
// check): one run, each message applied by an attempt() of the receiver's recv, so a message that faults is undone
// alone and the others stand. x: {t: "<receiver>:recv", ms: [message]}. It owns nothing and writes nothing.
export const POST_SOURCE = `
entry fn deliver(x) { let ok = 0; for m in x.ms { let a = attempt(x.t, m); if a.ok { ok = ok + 1; } } return {ok: ok}; }
fn main(input) { return 0; }
`;
/** The reach of a program: its own keys to write, every program's data to read. `slot`: it may write only its callers' slots (a hub split by key). */
export const reachOf = (slot = false) => (slot ? { read: ['d/*'], write: ['d/{owner}/u/{input.sh}'] } : { read: ['d/*'], write: ['d/{owner}/*'] });

// The chain's own bookkeeping, as a program, so that its fuel is measured and not guessed: the groups of a block from
// the live links (union and find over lists), given n programs and the links [a, b, a, b, ...] as integers.
export const GROUPS_SOURCE = `
fn find(p, a) { let x = a; while p[x] != x { p[x] = p[p[x]]; x = p[x]; } return x; }
fn main(input) {
  let p = []; for i in range(0, input.n) { push(p, i); }
  let e = input.e; let m = len(e) / 2;
  for i in range(0, m) { let a = find(p, e[2 * i]); let b = find(p, e[2 * i + 1]); if a != b { if a < b { p[b] = a; } else { p[a] = b; } } }
  let groups = 0; for i in range(0, input.n) { if find(p, i) == i { groups = groups + 1; } }
  return {groups: groups};
}`;
// The same bookkeeping done only for the links that changed: one link opened between two groups whose ids are kept.
export const LINK_SOURCE = `
fn main(input) {
  let a = read(join(["g/", input.a], "")); if a == null { a = input.a; }
  let b = read(join(["g/", input.b], "")); if b == null { b = input.b; }
  if a != b { write(join(["g/", input.b], ""), a); let n = read(join(["n/", a], "")); if n == null { n = 1; } write(join(["n/", a], ""), n + 1); }
  return 0;
}`;
