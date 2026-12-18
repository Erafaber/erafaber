// The simulation: one population (lib/gen.js) run block by block under a model (a scheduler). Plain module: Node and
// a browser worker. Every program runs in the real box (blockchain/src, or the study's copy `live` of it); every
// fuel count is the box's own. The only clock read is for timings.
//
// A MODEL is a set of switches (MODELS below gives the named ones):
//   box      'today' (blockchain/src as it is) or 'live' (lib/box-live.mjs)
//   group    'all' one run holds everything | 'geo' links and lands | 'links' live links only
//   fresh    true: a read of another's data is live, so a read is a link (today's meaning)
//            false: a program's own data is live; every other key is read as the last block left it
//   msgsLive true: a message is made as a call now, so it is a link; false: it is applied in the next block
//   door     values cross a call without the canonical text          (box live)
//   cache    the group's data is opened once a block, written once    (box live)
//   account  'spent' a run is charged what it spent | 'reserve' a run begins only when its whole share fits and is
//            charged the share | 'room' it begins only when its whole share fits and is charged what it spent
//   carry    a run that passes the budget goes on in the next block (the box's carry-over); false: it is cut,
//            its fuel is lost and it starts again in the next block
//   pureStale an ask() of a program with no live link runs on the last block's data: no link
//   shard    a put() of a hub that writes only its caller's slot is no link
//   quota    messages of one sender applied to one receiver a block, at most (0: no limit)
//   senderPays the fuel of applying a message is charged to its sender's next block
//   batch    the messages of a block for one program are applied in one run (recvAll)
//   inboxCap messages that may wait for one program, at most; one more is dropped (0: no limit)
//   groupCap programs a group may hold (0: no limit). A link that would pass it does not stand (the links are taken in
//            the order of the programs' names), and a writing call along it is sent as a message instead
//   Added after the check (CHECK.md), each off unless named:
//   batchChars a run that applies a block's messages holds at most this many characters of them; the rest go in further
//            runs of the same block (0: one run whatever the size: past the box's input limit that run is refused)
//   isolate  a block's messages are handed over by the chain's own program (era.js POST_SOURCE): each is applied by an
//            attempt() of the receiver's recv, so one that faults is undone alone
//   retry    when a run that applies several messages faults (it changed nothing), each of its messages is applied
//            again in a run of its own
//   tryCall  the programs make every call with attempt() and send a refused writing call as a message themselves
//            (era.js STEP_TRY); the host does not rewrite the plan
//   With batch, quota holds back a sender's messages past the quota, and senderPays charges each sender its share of
//   the run by its count of messages. Under a ceiling the links are taken oldest first (edge.age, 0 when not given),
//   then by name.
//   budget   fuel a block for each program of a group (Infinity: no limit); cap: the most a group may have
//
// What a block is, under every model: (1) the groups are found from the links that stand; (2) each group, in the
// order of its lowest program: the messages waiting for its programs are applied (in the order sent block, sender,
// number), then S rounds, each giving a turn to every program of the group in name order; (3) what the groups wrote
// reaches the store and the messages sent reach their receivers' queues. A program counts its own turns.
import { sourceOf, reachOf, POST_SOURCE } from './era.js';
import { plan, triggered, open, hash01 } from './gen.js';

const BASE = { box: 'live', group: 'links', fresh: false, msgsLive: false, door: true, cache: true, account: 'spent', carry: true, pureStale: false, shard: false, quota: 0, senderPays: false, batch: false, inboxCap: 0, groupCap: 0, budget: Infinity, cap: Infinity, batchChars: 0, isolate: false, retry: false, tryCall: false };
export const MODELS = {
  // 1. today: one run holds everything, in one order
  today: { box: 'today', group: 'all', fresh: true, msgsLive: true },
  // 2. groups by geography: a land is a unit, and anything that touches a neighbour joins the two
  geo: { box: 'today', group: 'geo', fresh: true, msgsLive: true },
  // 3. the proposal
  proposal: {},
  // the proposal's meaning with everything in one run: the reference its digests are compared with
  'proposal-one-run': { group: 'all' },
  // 4. the proposal less one ingredient
  'no-stale-reads': { fresh: true },
  'no-messages': { msgsLive: true },
  'neither': { fresh: true, msgsLive: true },
  'text-kept': { door: false },
  'opened-per-run': { cache: false },
  'reserve-kept': { account: 'reserve' },
  'no-carry': { carry: false },
  // 5. beyond the proposal
  'pure-stale': { pureStale: true },
  'shard': { shard: true },
  'better': { pureStale: true, shard: true },
  'better-one-run': { pureStale: true, shard: true, group: 'all' },
  'capped': { pureStale: true, shard: true, batch: true, groupCap: 16 },
  'capped-one-run': { pureStale: true, shard: true, batch: true, groupCap: 16, group: 'all' },
  // 5f (after the check): 5e with a block's messages in runs of at most 262,144 characters, a run that faults done
  // again a message at a time, links oldest first, and the programs themselves sending a refused writing call as a message
  'safe': { pureStale: true, shard: true, batch: true, batchChars: 262144, retry: true, groupCap: 16, tryCall: true },
  'safe-one-run': { pureStale: true, shard: true, batch: true, batchChars: 262144, retry: true, groupCap: 16, tryCall: true, group: 'all' },
};
export const modelOf = (m) => (typeof m === 'string' ? { name: m, ...BASE, ...MODELS[m] } : { ...BASE, ...(m.base ? MODELS[m.base] : {}), ...m });

const now = () => globalThis.performance.now();
const idOf = (name) => +name.slice(1);
const median = (a) => { if (!a.length) return 0; const s = Array.from(a).sort((x, y) => x - y); return s[s.length >> 1]; };

/** A group's data for one block: what the box's variant `live` asks of its host (lib/box-live.mjs). */
class GroupData {
  constructor(sim, b) {
    const M = sim.M;
    this.sim = sim; this.b = b; this.door = M.door; this.cache = M.cache; this.fresh = M.fresh; this.pureStale = M.pureStale;
    this.top = 0; // the program whose turn it is: a live link is asked of its group
    this.ownMap = new Map(); this.staleMap = new Map(); this.dirty = new Set(); this.text = new Map();
    this.openChars = 0; this.staleChars = 0;
    this.store = {
      get: (k) => { if (!this.cache) { const t = this.text.get(k); if (t !== undefined) return t === null ? undefined : t; } return sim.store.get(k); },
      scan: (p, a, n, bf) => sim.store.scan(p, a, n, bf),
      apply: (w) => { for (let i = 0; i < w.length; i++) this.text.set(w[i][0], w[i][1]); },
    };
  }
  member(name) { const s = this.sim, id = idOf(name); return s.gid[id] === s.gid[this.top] || (s.M.shard && s.pop.progs[id].slot); }
  own(key) { return this.ownMap.get(key); }
  stale(key) { return this.staleMap.get(key); }
  staleText(key) { return this.sim.store.get(key); }
  keep(mine, key, value, chars) { (mine ? this.ownMap : this.staleMap).set(key, value); this.opened(mine, key, chars); }
  opened(mine, key, chars) { if (mine) this.openChars += chars + key.length; else { this.staleChars += chars + key.length; this.sim.noteStale(key, this.b); } }
  apply(writes) { for (let i = 0; i < writes.length; i++) { const w = writes[i]; this.ownMap.set(w[0], w[1] === null ? null : w[1].v); this.dirty.add(w[0]); } }
  /** The group's block ends: what it changed, written once as text. {writes: [[key, text | null]], fuel, chars} */
  flush() {
    const out = []; let fuel = 0, chars = 0;
    if (this.cache) {
      for (const k of this.dirty) {
        const v = this.ownMap.get(k);
        if (v === null) { out.push([k, null]); chars += k.length; continue; }
        const f = this.sim.box.flushText(v);
        fuel += f.fuel + k.length; chars += f.text.length + k.length; out.push([k, f.text]);
      }
    } else for (const [k, t] of this.text) { out.push([k, t]); chars += k.length + (t === null ? 0 : t.length); }
    return { writes: out, fuel, chars };
  }
}

export class Sim {
  /** pop: a population (gen.js); model: a name of MODELS or switches; boxes: {today, live} modules of the box; share: {step, recv} for the account by share. */
  constructor(pop, model, boxes, share = null) {
    this.pop = pop; this.M = modelOf(model); this.box = boxes[this.M.box];
    if (!this.box) throw new Error('no box ' + this.M.box);
    const n = pop.n;
    this.store = new this.box.MemoryStore();
    for (const [k, t] of pop.genesis) this.store.put(k, t);
    this.steps = new Int32Array(n); this.debt = new Float64Array(n); this.billed = new Float64Array(n); /* fuel of applying its messages charged to a sender */ this.pubBlock = new Int32Array(n).fill(-1);
    this.maxStep = new Float64Array(n); this.maxRecv = new Float64Array(n); this.share = share;
    this.inbox = new Map(); this.seq = 0; this.block = 0; this.gid = new Int32Array(n); this.groupsKept = null;
    this.readChars = 0; this.wroteChars = 0;
    // the programs: one compiled text for each kind (and each kind of hub), one reach for all but the slotted hubs
    const compiled = new Map(), R = [this.box.declareReach(reachOf(false)).reach, this.box.declareReach(reachOf(true)).reach];
    this.entries = pop.progs.map((p) => {
      const key = p.kind + (p.shared ? '+' : '');
      let c = compiled.get(key);
      if (!c) { c = this.box.compile(sourceOf(p.kind, p.shared, this.M.tryCall), 4); if (!c.ok) throw new Error('compile ' + key + ': ' + c.text + ' line ' + c.line); compiled.set(key, c); }
      return { program: c.program, reach: R[p.slot ? 1 : 0], owner: p.name };
    });
    this.texts = compiled.size;
    this.post = null;
    if (this.M.isolate) { const c = this.box.compile(POST_SOURCE, 4); if (!c.ok) throw new Error('compile post: ' + c.text); this.post = { program: c.program, reach: this.box.declareReach({ read: [], write: [] }).reach, owner: 'post' }; }
    this.table = { resolve: (name) => { const e = this.entries[idOf(name)]; return e === undefined ? null : e; } };
    // today's box writes a run's result straight to the one store: counted here
    const st = this.store;
    this.counting = { get: (k) => { const t = st.get(k); if (t !== undefined) this.readChars += t.length + k.length; return t; }, scan: (p, a, m, bf) => st.scan(p, a, m, bf), put: (k, t) => { this.wroteChars += k.length + t.length; st.put(k, t); }, delete: (k) => { this.wroteChars += k.length; st.delete(k); } };
    this.age = { sum: 0, n: 0, max: 0 };
  }

  /** The age of a public value read from another group: blocks since its owner last wrote it. Only owners that write it every turn count (for the others an old value is not a stale one). */
  noteStale(key, b) {
    if (!key.endsWith('/pub')) return;
    const o = this.pop.progs[+key.slice(3, 8)];
    if (o.trig !== 'step' || o.kind === 'idle' || o.pub < 0) return;
    const a = b - this.pubBlock[o.id];
    this.age.sum += a; this.age.n++; if (a > this.age.max) this.age.max = a;
  }

  isLink(e) {
    const M = this.M;
    if (e.refused) return false;
    if (e.type === 'write') return !(M.shard && this.pop.progs[e.to].slot);
    if (e.type === 'pure') return M.fresh || !M.pureStale;
    if (e.type === 'read') return M.fresh;
    return M.msgsLive;
  }

  /** The groups of block b from the links that stand: this.gid (the lowest program of each program's group) and the lists. */
  groupsAt(b) {
    const pop = this.pop, n = pop.n, M = this.M;
    if (this.groupsKept !== null && pop.P.churn >= 1) return this.groupsKept;
    const p = new Int32Array(n);
    for (let i = 0; i < n; i++) p[i] = i;
    const find = (x) => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
    const union = (a, c) => { a = find(a); c = find(c); if (a !== c) { if (a < c) p[c] = a; else p[a] = c; } };
    let links = 0;
    const cap = M.groupCap, size = cap > 0 ? new Int32Array(n).fill(1) : null;
    this.refused = cap > 0 ? new Set() : null;
    // under a ceiling: the links that stand, oldest first (edge.age; 0 when not given), then in the order of the names
    let order = null;
    if (cap > 0) {
      order = [];
      for (let id = 0; id < n; id++) { const es = pop.edges[id]; for (let j = 0; j < es.length; j++) if (this.isLink(es[j]) && open(pop, id, j, b)) order.push([es[j].age || 0, id, j]); }
      order.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    }
    const N1 = cap > 0 ? order.length : n;
    for (let q = 0; q < N1; q++) {
      const id = cap > 0 ? order[q][1] : q;
      const es = pop.edges[id];
      for (let j = cap > 0 ? order[q][2] : 0; j < (cap > 0 ? order[q][2] + 1 : es.length); j++) {
        const e = es[j];
        if (!this.isLink(e) || !open(pop, id, j, b)) continue;
        if (cap > 0) {
          // the group this link would make: within the ceiling, or the link does not stand
          const roots = new Set([find(id), find(e.to)]);
          for (const c of e.chain) roots.add(find(idOf(c)));
          let total = 0, low = n;
          for (const r of roots) { total += size[r]; if (r < low) low = r; }
          if (total > cap) { this.refused.add(id * 4096 + j); continue; }
          for (const r of roots) if (r !== low) p[r] = low;
          size[low] = total; links++;
          continue;
        }
        links++; union(id, e.to);
        for (const c of e.chain) union(id, idOf(c));
      }
      if (M.group === 'geo' && id > 0 && pop.progs[id].land === pop.progs[id - 1].land) union(id, id - 1);
    }
    const lists = new Map();
    for (let i = 0; i < n; i++) { const g = find(i); this.gid[i] = g; let l = lists.get(g); if (!l) { l = []; lists.set(g, l); } l.push(i); }
    let groups = [...lists.values()];
    this.linkGroups = groups; this.links = links;
    if (M.group === 'all') { const all = []; for (let i = 0; i < n; i++) all.push(i); groups = [all]; }
    this.groupsKept = groups;
    return groups;
  }

  /** One run of the box: a program's entry on an input text. Gives the box's result. */
  run(gd, id, entry, input, fuel) {
    const e = entry === 'deliver' ? this.post : this.entries[id];
    if (gd !== null) { gd.top = id; return this.box.run(e.program, input, { fuel, store: gd.store, reach: e.reach, programs: this.table, owner: e.owner, name: e.owner, entry, live: gd }); }
    return this.box.run(e.program, input, { fuel, store: this.counting, reach: e.reach, programs: this.table, owner: e.owner, name: e.owner, entry });
  }

  /** A run under the model's account. c: {credit}. Gives {r, f (fuel the group pays), stop, done}. */
  charged(gd, id, entry, input, c, payer) {
    const M = this.M, LIMIT = this.box.LIMITS.fuel;
    if (M.account !== 'spent') {
      const sh = this.share === null ? LIMIT : (entry === 'step' ? this.share.step[id] : this.share.recv[id]);
      if (sh > c.credit) return { r: null, f: 0, stop: true, done: false };
      const r = this.run(gd, id, entry, input, LIMIT);
      const f = M.account === 'reserve' ? sh : r.fuel;
      c.credit -= f;
      return { r, f: r.fuel, stop: false, done: true };
    }
    if (!M.carry && c.credit < LIMIT) {
      const r = this.run(gd, id, entry, input, Math.floor(c.credit));
      if (r.ending === 2) { c.credit = 0; return { r, f: r.fuel, stop: true, done: false }; }
      c.credit -= r.fuel;
      return { r, f: r.fuel, stop: false, done: true };
    }
    const r = this.run(gd, id, entry, input, LIMIT);
    if (payer === -2) return { r, f: r.fuel, stop: false, done: true }; // the caller shares it out
    if (payer >= 0) { this.debt[payer] += r.fuel; this.billed[payer] += r.fuel; return { r, f: r.fuel, stop: false, done: true }; }
    c.credit -= r.fuel;
    if (c.credit < 0) { this.debt[id] += -c.credit; c.credit = 0; return { r, f: r.fuel, stop: true, done: true }; }
    return { r, f: r.fuel, stop: false, done: true };
  }

  runGroup(ids, b, out) {
    const M = this.M, pop = this.pop, P = pop.P, S = P.S, progs = pop.progs;
    const gd = M.box === 'live' ? new GroupData(this, b) : null;
    const G = { size: ids.length, applied: 0, lost: 0, demoted: 0, fuel: 0, flush: 0, runs: 0, faults: 0, turns: 0, inChars: 0, msgChars: 0, open: 0, stale: 0, wrote: 0, ms: 0, first: ids[0] };
    const t0 = now();
    const c = { credit: M.budget === Infinity ? Infinity : Math.min(ids.length * M.budget, M.cap) };
    if (c.credit !== Infinity) for (const id of ids) { const d = this.debt[id]; if (d > 0) { const pay = Math.min(d, c.credit); this.debt[id] = d - pay; c.credit -= pay; } }
    const r0 = this.readChars, w0 = this.wroteChars;
    const note = (id, x, input, isRecv) => {
      G.fuel += x.f; G.runs++; G.inChars += input.length;
      const r = x.r;
      if (isRecv) { if (r.fuel > this.maxRecv[id]) this.maxRecv[id] = r.fuel; } else if (r.fuel > this.maxStep[id]) this.maxStep[id] = r.fuel;
      if (r.ending !== 0) { G.faults++; out.endings[r.ending + ':' + r.reason] = (out.endings[r.ending + ':' + r.reason] || 0) + 1; return; }
      if (!isRecv && r.result.length > 10) { const o = JSON.parse(r.result).out; for (let i = 0; i < o.length; i++) out.msgs.push({ sent: b, from: id, seq: this.seq++, to: idOf(o[i].to), text: JSON.stringify(o[i].v) }); }
    };
    // the messages waiting for the group's programs
    let waiting = null;
    for (const id of ids) { const q = this.inbox.get(id); if (q && q.length) { if (waiting === null) waiting = []; for (const m of q) waiting.push(m); this.inbox.delete(id); } }
    if (waiting !== null) {
      waiting.sort((x, y) => x.sent - y.sent || x.from - y.from || x.seq - y.seq);
      const used = new Map(), away = ids.every((id) => progs[id].away);
      if (M.batch && !away && c.credit > 0) {
        const by = new Map();
        for (const m of waiting) { let l = by.get(m.to); if (!l) { l = []; by.set(m.to, l); } l.push(m); }
        waiting = [];
        for (const to of [...by.keys()].sort((x, y) => x - y)) {
          let all = by.get(to);
          if (M.quota > 0) { const kept = []; for (const m of all) { const qk = m.from * 100000 + m.to, u = used.get(qk) || 0; if (u >= M.quota) { let q = this.inbox.get(m.to); if (!q) { q = []; this.inbox.set(m.to, q); } q.push(m); } else { used.set(qk, u + 1); kept.push(m); } } all = kept; if (!all.length) continue; }
          const chunks = [];
          if (M.batchChars > 0) { let cur = [], nc = 0; for (const m of all) { if (cur.length && nc + m.text.length + 1 > M.batchChars) { chunks.push(cur); cur = []; nc = 0; } cur.push(m); nc += m.text.length + 1; } if (cur.length) chunks.push(cur); } else chunks.push(all);
          for (const l of chunks) {
            const input = M.isolate ? '{"t":"' + progs[to].name + ':recv","ms":[' + l.map((m) => m.text).join(',') + ']}' : '{"to":"' + progs[to].name + '","ms":[' + l.map((m) => m.text).join(',') + ']}';
            const x = this.charged(gd, to, M.isolate ? 'deliver' : 'recvAll', input, c, M.senderPays && M.account === 'spent' ? -2 : -1);
            if (!x.done) { for (const m of l) waiting.push(m); continue; }
            if (M.senderPays && M.account === 'spent') {
              // each sender pays its share of the run, by its count of messages; what is left over is the receiver's
              const cnt = new Map(); for (const m of l) cnt.set(m.from, (cnt.get(m.from) || 0) + 1);
              let paid = 0; for (const [from, k] of cnt) { const sh = Math.floor(x.r.fuel * k / l.length); this.debt[from] += sh; this.billed[from] += sh; paid += sh; }
              c.credit -= x.r.fuel - paid; if (c.credit < 0) { this.debt[to] += -c.credit; c.credit = 0; }
            }
            if (M.retry && x.r.ending === 1) {
              // the run faulted and changed nothing: its messages are applied again, each in a run of its own
              note(to, x, input, true);
              for (const m of l) {
                const y = this.charged(gd, to, 'recv', m.text, c, M.senderPays ? m.from : -1);
                if (y.r.ending === 0) { G.applied++; G.msgChars += m.text.length; out.delay.sum += b - m.sent; out.delay.n++; if (b - m.sent > out.delay.max) out.delay.max = b - m.sent; } else G.lost++;
                note(to, y, m.text, true);
              }
              continue;
            }
            // a run that did not end ok applied nothing: its messages are lost (the check's probe C; they were counted as delivered)
            const okN = x.r.ending !== 0 ? 0 : M.isolate ? JSON.parse(x.r.result).ok : l.length;
            G.applied += okN; G.lost += l.length - okN;
            if (x.r.ending === 0) for (const m of l) { G.msgChars += m.text.length; out.delay.sum += b - m.sent; out.delay.n++; if (b - m.sent > out.delay.max) out.delay.max = b - m.sent; }
            note(to, x, input, true);
          }
        }
      }
      for (const m of waiting) {
        const qk = m.from * 100000 + m.to, u = used.get(qk) || 0;
        if (away || c.credit <= 0 || (M.quota > 0 && u >= M.quota)) { let q = this.inbox.get(m.to); if (!q) { q = []; this.inbox.set(m.to, q); } q.push(m); continue; }
        const x = this.charged(gd, m.to, 'recv', m.text, c, M.senderPays ? m.from : -1);
        if (!x.done) { let q = this.inbox.get(m.to); if (!q) { q = []; this.inbox.set(m.to, q); } q.push(m); continue; }
        used.set(qk, u + 1);
        if (x.r.ending === 0) { G.applied++; G.msgChars += m.text.length; out.delay.sum += b - m.sent; out.delay.n++; if (b - m.sent > out.delay.max) out.delay.max = b - m.sent; } else G.lost++;
        note(m.to, x, m.text, true);
      }
    }
    // the rounds
    if (!ids.every((id) => progs[id].away)) {
      rounds: for (let round = 0; round < S; round++) for (const id of ids) {
        if (c.credit <= 0) break rounds;
        const n = this.steps[id], p = progs[id];
        if (triggered(pop, id, n)) {
          const pl = plan(pop, id, n, b);
          if (M.tryCall) { for (let i = 0; i < pl.c.length; i++) { const w = pl.c[i].t.endsWith(':put'); pl.c[i] = { t: pl.c[i].t, x: pl.c[i].x, w }; if (w && this.refused !== null && this.refused.has(id * 4096 + pl.cj[i])) G.demoted++; } }
          else if (this.refused !== null && this.refused.size) for (let i = pl.c.length - 1; i >= 0; i--) if (this.refused.has(id * 4096 + pl.cj[i]) && pl.c[i].t.endsWith(':put')) { pl.m.push({ to: pl.c[i].x.to, mk: P.mk }); pl.c.splice(i, 1); G.demoted++; }
          const input = JSON.stringify({ me: p.name, w: p.kind === 'quad' ? Math.ceil(Math.sqrt(p.w) * 2) : p.kind === 'path' ? Math.max(1, Math.round(p.w / 20)) : p.w, nk: p.nk, vs: p.vs, pub: p.pub, pl: pl.pl, att: P.att, ml: M.msgsLive, r: pl.r, c: pl.c, m: pl.m });
          const x = this.charged(gd, id, 'step', input, c, -1);
          if (x.r !== null) note(id, x, input, false);
          if (!x.done) break rounds;
        }
        this.steps[id] = n + 1; G.turns++;
      }
    }
    if (gd !== null) { const f = gd.flush(); G.flush = f.fuel; G.fuel += f.fuel; G.wrote = f.chars; G.open = gd.openChars; G.stale = gd.staleChars; G.writes = f.writes; } else { G.open = this.readChars - r0; G.wrote = this.wroteChars - w0; }
    G.ms = now() - t0;
    return G;
  }

  /** One block. Gives its figures. */
  runBlock() {
    const b = this.block, pop = this.pop, M = this.M, S = pop.P.S;
    const t0 = now();
    if (pop.P.churn < 1) this.groupsKept = null;
    const groups = this.groupsAt(b);
    const bookMs = now() - t0;
    const out = { msgs: [], endings: {}, delay: { sum: 0, n: 0, max: 0 } };
    const Gs = [];
    const t1 = now();
    for (const ids of groups) Gs.push(this.runGroup(ids, b, out));
    // what the groups wrote reaches the store; no two groups may have written one key
    let conflicts = 0;
    if (M.box === 'live') {
      const seen = Gs.length > 1 ? new Set() : null;
      for (const G of Gs) { for (const [k, t] of G.writes) { if (seen !== null) { if (seen.has(k)) conflicts++; seen.add(k); } if (t === null) this.store.delete(k); else { this.store.put(k, t); if (k.endsWith('/pub')) this.pubBlock[+k.slice(3, 8)] = b; } } G.writes = null; }
    }
    let dropped = 0;
    for (const m of out.msgs) { let q = this.inbox.get(m.to); if (!q) { q = []; this.inbox.set(m.to, q); } if (M.inboxCap > 0 && q.length >= M.inboxCap) { dropped++; continue; } q.push(m); }
    const ms = now() - t1;
    this.block = b + 1;
    // a node's work: the groups it produces (it owns the lowest program of the group that is not away) and the three it is drawn to run again
    const nodeFuel = new Float64Array(pop.nodes), present = [];
    for (let i = 0; i < pop.nodes; i++) present.push(i);
    let gi = 0;
    for (const ids of groups) {
      const G = Gs[gi++];
      if (G.fuel === 0) continue;
      const first = ids.find((id) => !pop.progs[id].away);
      const prod = first === undefined ? -1 : pop.progs[first].node;
      if (prod >= 0) nodeFuel[prod] += G.fuel;
      const drawn = new Set([prod]);
      for (let k = 0, tries = 0; k < 3 && tries < 40 && drawn.size < pop.nodes; tries++) { const j = Math.floor(hash01(pop.P.seed, b, G.first, 100 + tries) * pop.nodes); if (drawn.has(j)) continue; drawn.add(j); nodeFuel[j] += G.fuel; k++; }
    }
    let applied = 0, lost = 0, demoted = 0, fuel = 0, flush = 0, maxG = 0, runs = 0, faults = 0, open = 0, stale = 0, wrote = 0, turns = 0, inChars = 0, msgChars = 0, active = 0, jurySum = 0, juryMax = 0;
    const sizes = [], jury = [];
    for (const G of Gs) {
      applied += G.applied; lost += G.lost; demoted += G.demoted; fuel += G.fuel; flush += G.flush; if (G.fuel > maxG) maxG = G.fuel; runs += G.runs; faults += G.faults; open += G.open; stale += G.stale; wrote += G.wrote; turns += G.turns; inChars += G.inChars; msgChars += G.msgChars;
      sizes.push(G.size);
      if (G.fuel > 0) { active++; const jb = G.open + G.stale + G.inChars; jury.push(jb); jurySum += jb; if (jb > juryMax) juryMax = jb; }
    }
    let backlog = 0, backlogChars = 0;
    for (const q of this.inbox.values()) { backlog += q.length; for (const m of q) backlogChars += m.text.length; }
    // one run that holds everything has no jury: every node runs all of it
    if (M.group === 'all') nodeFuel.fill(fuel);
    let maxNode = 0; for (let i = 0; i < nodeFuel.length; i++) if (nodeFuel[i] > maxNode) maxNode = nodeFuel[i];
    let sizeMax = 0; for (const s of sizes) if (s > sizeMax) sizeMax = s;
    return {
      b, groups: Gs.length, active, sizeMedian: median(sizes), sizeMax, links: this.links, fuel, flush, maxGroupFuel: maxG, runs, faults, ms, bookMs,
      read: open + stale, stale, wrote, turns, due: pop.n * S, inChars, msgChars, sent: out.msgs.length, juryMedian: median(jury), juryMax, nodeMedian: median(nodeFuel), nodeMax: maxNode,
      delay: out.delay, backlog, backlogChars, conflicts, dropped, demoted, applied, lost, endings: out.endings,
    };
  }

  /** The digest of the World: every key and value, every message waiting, every program's turns. */
  digest() {
    const parts = [];
    for (const [k, v] of this.store.pairs()) parts.push(k + '\n' + v + '\n');
    const ms = [];
    for (const [to, q] of this.inbox) for (const m of q) ms.push([m.sent, m.from, to, m.seq - 0, m.text]);
    ms.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
    // a message's number is the host's own count and depends on the order groups ran in: only its order within a sender is kept
    parts.push('messages\n'); for (const m of ms) parts.push(m[0] + ' ' + m[1] + ' ' + m[2] + ' ' + m[4] + '\n');
    return { state: this.box.sha256(parts.join('')).slice(0, 16), turns: this.box.sha256(Array.from(this.steps).join(',')).slice(0, 8), keys: this.store.size };
  }
}

/**
 * Runs one population under one model for `blocks` blocks and gives the figures of the run: sums and medians over the
 * blocks after the first `warm` (timings), totals over all (counts). `share`: {step, recv} for the account by share.
 */
export function measure(pop, model, boxes, { blocks = 6, warm = 1, share = null, reverse = false } = {}) {
  const sim = new Sim(pop, model, boxes, share);
  if (reverse) { const g = sim.groupsAt.bind(sim); sim.groupsAt = (b) => g(b).slice().reverse(); }
  const rows = [];
  for (let i = 0; i < blocks; i++) rows.push(sim.runBlock());
  const use = rows.slice(Math.min(warm, rows.length - 1));
  const mean = (f) => use.reduce((a, r) => a + f(r), 0) / use.length;
  const max = (f) => use.reduce((a, r) => Math.max(a, f(r)), 0);
  const fuel = mean((r) => r.fuel), ms = median(use.map((r) => r.ms));
  const endings = {};
  for (const r of rows) for (const k of Object.keys(r.endings)) endings[k] = (endings[k] || 0) + r.endings[k];
  const P = pop.P;
  // the speed of each program: turns it had of the turns due
  const due = blocks * P.S;
  let slowest = 1, slowestOther = 1, hostileSpeed = 1, victimSpeed = 1, total = 0, count = 0;
  const hostileIds = pop.progs.filter((p) => p.hostile).map((p) => p.id);
  const hg = new Set(hostileIds.map((id) => sim.gid[id]));
  for (const p of pop.progs) {
    if (p.away) continue;
    const sp = sim.steps[p.id] / due; total += sp; count++;
    if (sp < slowest) slowest = sp;
    if (p.hostile) { if (sp < hostileSpeed) hostileSpeed = sp; } else if (!hg.has(sim.gid[p.id]) && sp < slowestOther) slowestOther = sp;
    if (p.role === 'victim' || (hg.has(sim.gid[p.id]) && !p.hostile)) { if (sp < victimSpeed) victimSpeed = sp; }
  }
  const d = { sum: 0, n: 0, max: 0 };
  for (const r of rows) { d.sum += r.delay.sum; d.n += r.delay.n; if (r.delay.max > d.max) d.max = r.delay.max; }
  const last = rows[rows.length - 1];
  return {
    model: sim.M.name || '', n: pop.n, blocks, S: P.S, texts: sim.texts,
    fuel: Math.round(fuel), flush: Math.round(mean((r) => r.flush)), ms: +ms.toFixed(3), msMin: +Math.min(...use.map((r) => r.ms)).toFixed(3), msMax: +Math.max(...use.map((r) => r.ms)).toFixed(3), ns: fuel ? +(ms * 1e6 / median(use.map((r) => r.fuel))).toFixed(2) : 0,
    bookMs: +median(use.map((r) => r.bookMs)).toFixed(3), links: last.links,
    groups: Math.round(mean((r) => r.groups)), active: Math.round(mean((r) => r.active)), sizeMedian: median(use.map((r) => r.sizeMedian)), sizeMax: max((r) => r.sizeMax),
    maxGroupFuel: Math.round(mean((r) => r.maxGroupFuel)), parallel: +(fuel / Math.max(1, mean((r) => r.maxGroupFuel))).toFixed(2),
    nodeMedian: Math.round(mean((r) => r.nodeMedian)), nodeMax: Math.round(max((r) => r.nodeMax)),
    runs: Math.round(mean((r) => r.runs)), faults: rows.reduce((a, r) => a + r.faults, 0), endings,
    read: Math.round(mean((r) => r.read)), stale: Math.round(mean((r) => r.stale)), wrote: Math.round(mean((r) => r.wrote)), inChars: Math.round(mean((r) => r.inChars)),
    juryMedian: median(use.map((r) => r.juryMedian)), juryMax: max((r) => r.juryMax),
    sent: +mean((r) => r.sent).toFixed(1), msgChars: Math.round(mean((r) => r.msgChars)), delayMean: d.n ? +(d.sum / d.n).toFixed(2) : 0, delayMax: d.max, backlog: last.backlog, backlogChars: last.backlogChars,
    ageMean: sim.age.n ? +(sim.age.sum / sim.age.n).toFixed(2) : 0, ageMax: sim.age.max,
    speed: +(total / Math.max(1, count)).toFixed(4), slowest: +slowest.toFixed(4), slowestOther: +slowestOther.toFixed(4), hostileSpeed: +hostileSpeed.toFixed(4), victimSpeed: +victimSpeed.toFixed(4),
    demoted: Math.round(mean((r) => r.demoted)), conflicts: rows.reduce((a, r) => a + r.conflicts, 0), dropped: rows.reduce((a, r) => a + r.dropped, 0), applied: rows.reduce((a, r) => a + r.applied, 0), lost: rows.reduce((a, r) => a + r.lost, 0), digest: sim.digest(),
    share: { step: Array.from(sim.maxStep), recv: Array.from(sim.maxRecv) },
  };
}
