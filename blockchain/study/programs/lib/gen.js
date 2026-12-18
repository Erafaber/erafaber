// The generator: from a seed and parameters, a population of programs with their data, the graph of who interacts
// with whom and how, and for every turn of every program the plan of what it does. Plain module: Node and a browser
// worker. Nothing here uses chance but the seeded generator below, and nothing reads a clock.
//
//   population(params) -> {P, n, progs: [{id, name, kind, shared, slot, trig, phase, w, nk, vs, pub, node, land, role, hostile}],
//                          edges: [[{to, type, chain, j}]] (out-edges of each program), genesis: [[key, text]], nodes}
//   open(pop, id, j, b)       is that edge's link standing at block b?
//   wanted(pop, id, j, b)     does the program want to use it in block b? (a link stands for P.ttl blocks after)
//   plan(pop, id, n, b)       the turn n of a program at block b: {r, c, m} as the program's step() takes them
//                             (and cj: the edge of each call of c)
//   triggered(pop, id, n)     does the program run by itself at its turn n?
//
// Edge types: read (the other's public value), msg (a message), pure (a call of its ask()), write (a call of its put()).

/** mulberry32: a seeded generator of numbers in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A number in [0, 1) from integers: the same for the same integers, with no state. */
export function hash01(a, b = 0, c = 0, d = 0) {
  let h = (a ^ 0x9E3779B9) >>> 0;
  for (const x of [b, c, d]) { h = Math.imul(h ^ (x >>> 0), 0x85EBCA6B) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35) >>> 0; h ^= h >>> 16; }
  return (h >>> 0) / 4294967296;
}

export const DEFAULTS = Object.freeze({
  seed: 1, n: 100,
  // kinds of work: weights (lib/era.js WORK)
  mix: { const: 2, arith: 2, list: 1, record: 1, text: 1, dec: 1, storeR: 1, storeW: 1, path: 1, quad: 1, idle: 2 },
  w: 40, // the size of a turn's work (linear kinds); quad takes its square root times 2; path takes w / 20 searches
  nk: 8, // keys a store program owns (few: 8; many: 256)
  vs: 4, // integers in a kept value (small: 4; large: 4,000, about 16,000 characters)
  pub: 2, // integers in a program's public value, written every turn (-1: never written after the start)
  pl: 0, // characters of the payload that crosses with every call and message (0; 100; 10,000; 500,000)
  mk: 0, // integers in the thing a message makes for its receiver (0: none): data made by one, owned by another
  // when a program runs by itself: weights
  trig: { step: 6, block: 2, rare: 1, call: 1 },
  S: 10, // turns a block
  rare: 16, // a rare program runs once in this many blocks
  // the graph
  shape: 'sparse', // isolated pairs chain star clique grid sparse dense power
  deg: 1, // out-edges a program (sparse: 1 on average; dense: 8; power: per program, to hubs)
  size: 4, // programs a chain or a clique
  hubs: 1, // hubs of a star
  inter: { read: 1, msg: 1, pure: 1, write: 1 }, // kinds of interaction: weights of an edge's type
  act: 0.5, // how often a program uses an edge at a turn
  depth: 1, // calls inside one another along a call edge (1: the callee calls nobody)
  cycle: false, // the last of a chain calls the first again (the box refuses it: 212)
  att: false, // calls made with attempt()
  churn: 1, // a link is wanted in a block with this chance (1: always; below: links open and close)
  period: 1, // blocks a draw of `churn` lasts
  ttl: 1, // blocks a link stands after the last block it was wanted in (1: only while wanted)
  // programs everyone uses: [{role, type: read|msg|pure|write, users: share of the programs, shared, slot, kind, trig}]
  globals: [],
  per: 1, // programs a node (a player's machine) owns
  land: 1, // programs a land holds (the unit of the model by geography)
  // hostile programs, each one program added after the others: {puller: links asked, flood: messages a turn,
  // dear: work size, big: true, over: the size of its work, pullerW: the size of the puller's work}
  hostile: {},
  away: 0, // share of the nodes that are away (their programs are run by nobody)
  accept: true, // does a program accept a live link a stranger (the hostile puller) asks for? false: the link does not stand
});

const pick = (r, weights) => {
  const ks = Object.keys(weights); let total = 0;
  for (const k of ks) total += weights[k];
  let x = r() * total;
  for (const k of ks) { x -= weights[k]; if (x < 0) return k; }
  return ks[ks.length - 1];
};
export const nameOf = (i) => 'p' + String(i).padStart(5, '0');
const text = (v) => JSON.stringify(v);

export function population(params) {
  const P = { ...DEFAULTS, ...params };
  const r = rng(P.seed * 7919 + 13);
  const progs = [], edges = [];
  const add = (o) => { const id = progs.length; progs.push({ id, name: nameOf(id), kind: 'const', shared: false, slot: false, trig: 'step', phase: 0, w: P.w, nk: P.nk, vs: P.vs, pub: P.pub, pl: P.pl, role: '', hostile: '', ...o }); edges.push([]); return id; };
  // programs everyone uses come first (the lowest names), then the others
  for (const g of P.globals) add({ role: g.role, kind: g.kind || 'const', shared: !!g.shared, slot: !!g.slot, trig: g.trig || 'step', pub: g.pub === undefined ? P.pub : g.pub });
  const G = progs.length;
  for (let i = 0; i < P.n; i++) add({ kind: pick(r, P.mix), trig: pick(r, P.trig), phase: Math.floor(r() * P.rare) });
  const n0 = progs.length;
  const type = () => pick(r, P.inter);
  const link = (a, b, t) => { if (a !== b && !edges[a].some((e) => e.to === b && e.type === t)) edges[a].push({ to: b, type: t, chain: [] }); };
  const N = P.n, at = (i) => G + i;
  switch (P.shape) {
    case 'isolated': break;
    case 'pairs': for (let i = 0; i + 1 < N; i += 2) { link(at(i), at(i + 1), type()); link(at(i + 1), at(i), type()); } break;
    case 'chain': for (let i = 0; i < N; i++) if ((i + 1) % P.size !== 0 && i + 1 < N) link(at(i), at(i + 1), type()); break;
    case 'star': for (let i = P.hubs; i < N; i++) link(at(i), at(i % P.hubs), type()); break;
    case 'clique': for (let i = 0; i < N; i++) { const c = i - (i % P.size); for (let j = c; j < c + P.size && j < N; j++) if (j !== i) link(at(i), at(j), type()); } break;
    case 'grid': { const side = Math.ceil(Math.sqrt(N)); for (let i = 0; i < N; i++) { const x = i % side; if (x + 1 < side && i + 1 < N) { link(at(i), at(i + 1), type()); link(at(i + 1), at(i), type()); } if (i + side < N) { link(at(i), at(i + side), type()); link(at(i + side), at(i), type()); } } break; }
    case 'sparse': case 'dense': { const d = P.shape === 'dense' ? Math.max(P.deg, 8) : P.deg; for (let i = 0; i < N; i++) { let k = Math.floor(d); if (r() < d - k) k++; for (let j = 0; j < k; j++) link(at(i), at(Math.floor(r() * N)), type()); } break; }
    case 'power': for (let i = 0; i < N; i++) for (let j = 0; j < P.deg; j++) { const u = r(); link(at(i), at(Math.floor(N * u * u * u * u)), type()); } break;
    default: throw new Error('no shape ' + P.shape);
  }
  for (let gi = 0; gi < G; gi++) { const g = P.globals[gi]; for (let i = 0; i < N; i++) if (r() < (g.users === undefined ? 1 : g.users)) link(at(i), gi, g.type); }
  // hostile programs
  const H = P.hostile || {};
  if (H.puller) { const id = add({ kind: 'arith', hostile: 'puller', w: H.pullerW || P.w }); for (let j = 0; j < H.puller; j++) link(id, at(Math.floor(r() * N)), 'write'); if (!P.accept) for (const e of edges[id]) e.refused = true; }
  if (H.flood) { const id = add({ kind: 'const', hostile: 'flood' }); const victim = at(Math.floor(r() * N)); progs[victim].role = 'victim'; for (let j = 0; j < H.flood; j++) edges[id].push({ to: victim, type: 'msg', chain: [] }); }
  if (H.dear) add({ kind: 'dear', hostile: 'dear', w: H.dear });
  if (H.big) { const id = add({ kind: 'storeW', hostile: 'big', pub: 9000, vs: 9000, nk: 4, w: 4, pl: 400000 }); const v = at(Math.floor(r() * N)); link(id, v, 'pure'); link(id, v, 'read'); link(v, id, 'read'); }
  if (H.over) add({ kind: 'arith', hostile: 'over', w: H.over });
  // chains of calls: along a call edge, each callee calls the next (its own first call edge of the same type)
  for (let a = 0; a < progs.length; a++) for (const e of edges[a]) {
    e.j = edges[a].indexOf(e);
    if ((e.type !== 'pure' && e.type !== 'write') || P.depth <= 1) continue;
    const seen = new Set([a, e.to]); let cur = e.to;
    while (e.chain.length < P.depth - 1) {
      const nx = edges[cur].find((x) => x.type === e.type && !seen.has(x.to));
      if (!nx) break;
      e.chain.push(progs[nx.to].name); seen.add(nx.to); cur = nx.to;
    }
    if (P.cycle) e.chain.push(progs[a].name);
  }
  for (const p of progs) { p.node = Math.floor(p.id / P.per); p.land = Math.floor(p.id / P.land); }
  const nodes = progs.length ? progs[progs.length - 1].node + 1 : 0;
  const awayNodes = new Set();
  for (let i = 0; i < nodes; i++) if (hash01(P.seed, 77, i) < P.away) awayNodes.add(i);
  for (const p of progs) p.away = awayNodes.has(p.node);
  // the data each program starts with
  const genesis = [];
  for (const p of progs) {
    const d = 'd/' + p.name + '/';
    genesis.push([d + 's', '{"acc":0,"n":0}']);
    genesis.push([d + 'pub', text({ l: new Array(Math.max(p.pub, 0)).fill(0), t: '', v: p.id })]);
    if (p.kind === 'storeR' || p.kind === 'storeW') for (let i = 0; i < p.nk; i++) genesis.push([d + 'k/' + i, text({ l: new Array(p.vs).fill(i % 1000), v: i })]);
    if (p.kind === 'path') for (let z = 0; z < 32; z++) for (let tc = 0; tc < 2; tc++) {
      const ints = [];
      for (let i = 0; i < 2; i++) { let v = 0; for (let j = 7; j >= 0; j--) { const x = tc * 16 + i * 8 + j; v = v * 32 + (z === 16 && x < 28 ? 1 : 0); } ints.push(v); }
      genesis.push([d + 'g/' + (z * 2 + tc), text(ints)]);
    }
    if (p.kind === 'dear') { let t = ''; for (let i = 0; i < 320; i++) t += i % 40 === 0 ? '\\u0101' : String.fromCharCode(97 + (i * 7) % 26); genesis.push([d + 'wide', '{"t":"' + t + '"}']); }
  }
  genesis.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { P, n: progs.length, progs, edges, genesis, nodes, G, n0 };
}

/** Does the program want to use its edge j in block b? */
export function wanted(pop, id, j, b) { const P = pop.P; return P.churn >= 1 || hash01(P.seed, id * 64 + j, Math.floor(b / P.period), 5) < P.churn; }
/** Is the link of that edge standing at block b: wanted now or in one of the ttl - 1 blocks before? */
export function open(pop, id, j, b) {
  const P = pop.P;
  if (P.churn >= 1) return true;
  for (let k = 0; k < P.ttl && b - k >= 0; k++) if (wanted(pop, id, j, b - k)) return true;
  return false;
}
export function triggered(pop, id, n) {
  const p = pop.progs[id], S = pop.P.S;
  if (p.trig === 'step') return true;
  if (p.trig === 'block') return n % S === 0;
  if (p.trig === 'rare') return n % (S * pop.P.rare) === p.phase * S;
  return false;
}
let PAYLOADS = new Map();
const payload = (n) => { let s = PAYLOADS.get(n); if (s === undefined) { s = 'x'.repeat(n); PAYLOADS.set(n, s); } return s; };
/**
 * The plan of a program's turn n at block b: whom it reads, calls and sends to. `ml`: messages are made as calls
 * (the models without messages). The lists hold only edges wanted in this block; whether a link stands is the
 * scheduler's (a call along a link that does not stand faults in the box).
 */
export function plan(pop, id, n, b) {
  const P = pop.P, p = pop.progs[id], es = pop.edges[id], r = [], c = [], m = [], cj = [];
  const pl = payload(p.pl);
  for (let j = 0; j < es.length; j++) {
    const e = es[j];
    if (!wanted(pop, id, j, b)) continue;
    if (p.hostile !== 'flood' && hash01(P.seed, id * 64 + (j & 63), n, 9) >= P.act) continue;
    const to = pop.progs[e.to].name;
    if (e.type === 'read') r.push(to);
    else if (e.type === 'msg') m.push({ to, mk: P.mk });
    else { c.push({ t: to + (e.type === 'pure' ? ':ask' : ':put'), x: { to, from: p.name, sh: p.name, a: n, pl, ch: e.chain, i: 0 } }); cj.push(j); }
  }
  return { r, c, m, pl, cj };
}
