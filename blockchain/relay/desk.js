// The desk of the relay's shelf (blockchain/CONTRACT.md, "Row 12c5a"): who asks and who puts, what each may make it hold or do, and whose copy is run next. It holds the line and the last copy packed, answers readings by itself, gathers the blocks of a put within
// bounds, and hands them to what checks and keeps them (back.js), one check at a time, a piece of work at a time. Plain ES module: clock, timers, chance and the way to answer are handed in; the same in simulated time, in the Node relay and on Cloudflare.
//   const D = new Desk({back, clock, crypto, genesis, random: () => 0..1, timers, token: () => a text never given before, bounds}); await D.open()
//   const guest = D.guest((text) => ..., shut)     a connection; guest.hear(text) what came over it (wire.js); guest.gone(). shut(): it asks and sends far more than it may: it is to be closed
//
// WHOSE TURN IT IS. A put is signed by its key over a number given to that connection, so nobody puts in another's name. First come the lands that hold one at the copy it goes on from, and the genesis's author; then all other keys, the writer of the copy's own block
// among them: a key costs nothing, and anybody can write and sign a false block with one.
//   Keys without a land take turns by connection, not by key: one put of each connection waits, and they go in the order they came (SHELF.strangers places: as many as there are connections). One of them gathers at a time, for SHELF.gather in all
// when another waits, however its pieces come; what was cut goes behind those who wait. After a copy that is refused that connection rests, and the others do not. So one waits for a turn of each connection that came before it, and for none that came later.
//   Among lands: those whose blocks were never refused nor their check cut lately first, by the time they lost others so far; then who came first. One put of each key waits: a new one takes its place. The same copy put by several is one put, gathered
// from one of them and run once, with everybody's marks.
//   A check is cut at once when a land waits and it is of a key without one; and when another land's is ready and it has run for longer than SHELF.check, twice as long each time that copy was cut: longer by what the other made others lose before, and shorter by
// what its own did. So a land that lies has SHELF.check once, and not each time it lies. A gathering that leaves no room for another's is cut in the same way after SHELF.gather, and so is one whose copy
// another land also puts: that one is then asked for it (at once, when a key without a land was sending). What was cut waits again behind the others, and is asked for anew.
//   What others lost by a land is forgotten after SHELF.forgive and not when a copy is taken: whoever lies could put the true copy beside others' and be as new. Only the time of a check that was cut is given back, when that very copy is taken: it was true.
//   Blocks that are refused: the copy's hash is remembered, all who put it are not listened to for a while, longer each time (SHELF.again), and stand behind the others until SHELF.forgive has gone by. Pieces that do not make the copy they
// were said to be are the fault of the one who sent them; the next who put the same copy is asked. No fault: what is refused only by the line as it is by now.
import { isRecord } from '../src/canon.js';
import { blockSigText, chainParams, genesisHash } from '../src/chain.js';
import { isHash, isSignature } from '../src/crypto.js';
import { early } from '../src/shelf.js';
import { Back } from './back.js';
import { SHELF } from './bounds.js';
import { Gathered, bytesOfHead, fillText, fromBase64, headShape, isMarks, isNumber, isStatement, pieceAt, piecesOf, putText, toBase64 } from './wire.js';

const LAND = 0, KEY = 1;
const before = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

export class Desk {
  #back; #clock; #crypto; #random; #timers; #token; #bounds; #on;
  #line = []; #number = 0; #copy = null; // {body, hash, marks}
  #jobs = new Map(); // hash -> {came, cuts, gathered, givers: [{by, g, head, id, n, rank, slow: times it was cut as it sent}], hash, marks, paid: land -> ms it was charged for checks of it, sender, since, state: 'waits' | 'gathers' | 'ready' | 'runs'}
  #lands = new Map(); // key -> {at, fails, lost: ms others lost by it, until}
  #false = new Set(); #running = null; #n = 0; #timer = null; #fill = null; #over = false; #work = null;
  stats = { checks: 0, cut: 0, refused: 0, took: 0 };
  constructor({ back, bounds = SHELF, clock, crypto, genesis, random, timers, token }) {
    this.#back = back; this.#bounds = bounds; this.#clock = clock; this.#crypto = crypto; this.#random = random; this.#timers = timers; this.#token = token;
    this.#on = { chain: genesisHash(genesis), crypto, params: chainParams(genesis) };
  }
  /** The relay is being closed: nothing more begins, and the check that runs is left. */
  async stop() { this.#over = true; this.#timers.clearTimeout(this.#timer); await this.#work; }
  async open() { const x = await this.#back.open(); this.#now(x); this.#copy = x.copy; return this; }
  #now({ line, number }) { this.#line = line; this.#number = number; }
  get second() { return Math.floor((this.#clock() - this.#on.params.t0) / 1000); }
  /** For whoever looks after it, and the tests. */
  get info() { return { copy: this.#copy?.hash ?? null, line: this.#line, number: this.#number, waiting: [...this.#jobs.values()].map((j) => ({ givers: j.givers.length, hash: j.hash, state: j.state })) }; }
  /** Bytes it holds of what is being put. */
  get held() { let n = this.#fill?.gathered.bytes ?? 0; for (const j of this.#jobs.values()) n += j.gathered?.bytes ?? 0; return n; }

  // ---------------------------------------------------------------- a connection

  guest(send, shut = () => {}) {
    const g = { at: this.#clock(), left: this.#bounds.burst, nonce: null, on: true, over: 0, rest: 0, shut, send: (x) => { if (g.on) send(JSON.stringify(x)); } };
    return Object.freeze({
      hear: (text) => this.#hear(g, text),
      gone: () => { g.on = false; if (this.#fill?.g === g) this.#fill = null; for (const j of [...this.#jobs.values()]) for (const p of j.givers.filter((x) => x.g === g)) this.#leaves(j, p); this.#turn(); },
    });
  }
  #may(g, cost) {
    const now = this.#clock(); g.left = Math.min(this.#bounds.burst, g.left + (Math.max(0, now - g.at) * this.#bounds.rate) / 1000); g.at = now;
    if (g.left < cost) { if (++g.over > this.#bounds.over) { g.over = 0; g.shut(); } return false; }
    g.left -= cost; return true;
  }
  #said(g) { g.nonce ??= this.#token(); return { line: this.#line, nonce: g.nonce, number: this.#number, second: this.second }; }
  async #hear(g, text) {
    let id = null;
    try {
      if (typeof text !== 'string' || text.length > this.#bounds.message) return;
      const m = JSON.parse(text);
      if (!Array.isArray(m) || !isNumber(m[1])) return;
      const [what, , ...x] = m; id = m[1];
      if (what === 'piece') { this.#piece(g, id, x[0], x[1]); return; }
      if (!this.#may(g, what === 'read' || what === 'get' ? 1 : this.#bounds.putCost)) { g.send(['no', id, 'too many', null]); return; } // (a line is long: it is not said for nothing)
      if (what === 'read') g.send(['line', id, this.#said(g)]);
      else if (what === 'get') this.#get(g, id, ...x);
      else if (what === 'marks') await this.#marks(g, id, x[0], x[1]);
      else if (what === 'put') await this.#put(g, id, x[0], x[1]);
      else if (what === 'fill') await this.#filling(g, id, x[0], x[1], x[2]);
    } catch (e) { this.lastError = e; if (id !== null) g.send(['no', id, 'unreadable', this.#said(g)]); }
  }
  #get(g, id, hash, i, n) {
    const c = this.#copy;
    if (c === null || c.hash !== hash) { g.send(['gone', id]); return; }
    const of = piecesOf(c.body.length);
    if (!isNumber(i) || !isNumber(n)) return;
    for (let k = i; k < Math.min(of, i + Math.min(n, this.#bounds.gets)); k++) g.send(['part', id, k, of, toBase64(pieceAt(c.body, k)), k === 0 ? c.marks : null]);
  }
  async #marks(g, id, hash, marks) {
    const e = this.#line.find((x) => x.hash === hash), more = e === undefined || !isMarks(marks) ? [] : marks.filter((m) => e.holders.includes(m.land) && !e.marked.includes(m.land));
    const good = more.length === 0 ? [] : await Back.good(more, e.height, hash, this.#on);
    if (good.length > 0) { const r = await this.#back.marks(hash, good); this.#now(r); if (this.#copy?.hash === hash && r.marks !== undefined && this.#line[0]?.hash === hash) this.#copy = { ...this.#copy, marks: r.marks }; }
    g.send(['line', id, this.#said(g)]);
  }

  // ---------------------------------------------------------------- a put

  #standing(key) {
    const now = this.#clock(), s = this.#lands.get(key);
    if (s !== undefined && now - s.at > this.#bounds.forgive) { this.#lands.delete(key); return undefined; }
    return s;
  }
  async #put(g, id, head, sig) {
    const no = (why) => g.send(['no', id, why, this.#said(g)]), { chain, crypto, params } = this.#on, shape = headShape(head);
    if (shape !== '' || !isSignature(sig)) { no(shape || 'shape'); return; }
    if (g.nonce === null || head.nonce !== g.nonce) { no('nonce'); return; }
    g.nonce = null;
    if (!(await crypto.verify(head.by, sig, putText(chain, head)))) { no('signature'); return; }
    const known = this.#line.find((e) => e.hash === head.hash);
    if (known !== undefined) { await this.#marks(g, id, head.hash, head.marks); return; }
    const from = this.#line.find((e) => e.hash === head.from[1]), land = head.by === params.author || (from?.holders.includes(head.by) ?? false);
    if (!(await crypto.verify(head.writer, head.written, blockSigText(head.hash)))) { no('writer'); return; }
    const rank = land ? LAND : KEY;
    // an empty line begins with what the genesis's author puts itself: nobody else brings an old first copy back
    if (this.#line.length === 0 && head.by !== params.author) { no('author'); return; }
    const marks = await Back.good(land ? head.marks : head.marks.slice(0, this.#bounds.strangerMarks), head.height, head.hash, this.#on), came = this.second;
    const why = early(this.#line, head, [head.writer, ...marks.map((m) => m.land), ...(this.#jobs.get(head.hash)?.marks.keys() ?? [])], came, this.#on);
    if (why !== '') { no(why); return; }
    if (this.#false.has(head.hash)) { no('false'); return; }
    if (land && (this.#standing(head.by)?.until ?? 0) > this.#clock()) { no('wait'); return; }
    if (!g.on) return;
    // one put of a key waits, and of a connection's keys without a land; the new one stands where the old one stood, unless that one was being gathered: its time would begin again
    let n = Infinity, slow = 0;
    for (const j of [...this.#jobs.values()]) for (const p of j.givers.filter((x) => x.by === head.by || (rank === KEY && x.rank === KEY && x.g === g))) { if (j.hash !== head.hash && j.state === 'runs') continue; slow = Math.max(slow, p.slow); if (j.sender !== p) n = Math.min(n, p.n); if (p.g !== g || p.id !== id) p.g.send(['no', p.id, 'another', this.#said(p.g)]); this.#leaves(j, p, j.hash === head.hash); }
    let job = this.#jobs.get(head.hash);
    if (job === undefined) {
      if (rank !== LAND) {
        const others = [...this.#jobs.values()].filter((j) => j.state !== 'runs' && this.#rank(j)[0] !== LAND);
        if (others.length >= this.#bounds.strangers) this.#ends(others[Math.floor(this.#random() * others.length)], 'too many');
      }
      job = { came, cuts: 0, gathered: null, givers: [], hash: head.hash, marks: new Map(), paid: new Map(), sender: null, since: 0, state: 'waits' };
      this.#jobs.set(head.hash, job);
    }
    for (const m of marks) if (job.marks.size < this.#bounds.marks) job.marks.set(m.land, m);
    job.givers.push({ by: head.by, g, head: { ...head, marks: [] }, id, n: n === Infinity ? this.#n++ : n, rank, slow });
    this.#turn();
  }
  /** One who put a copy is no more there: another who did is asked for it. again: it puts it anew. */
  #leaves(j, p, again = false) {
    j.givers = j.givers.filter((x) => x !== p);
    if (j.sender === p && j.state === 'gathers') { j.sender = null; j.gathered = null; j.state = 'waits'; }
    if (j.givers.length === 0 && !again && j.state !== 'runs') this.#jobs.delete(j.hash);
  }
  /** What one waits by: whose put it is, what others lost by it, when it came. */
  #of(p) { return [p.rank, p.rank === LAND ? (this.#standing(p.by)?.lost ?? 0) : 0, p.n]; }
  /** Of all who put a copy, the best by that; of those who may be asked for it now, and are not `but`: or null. */
  #best(j, but = null) { const now = this.#clock(); let best = null; for (const p of j.givers) if (p !== but && p.g.rest <= now && (best === null || before(this.#of(p), this.#of(best)))) best = p; return best; }
  #rank(j) { let best = [KEY, 0, Infinity]; for (const p of j.givers) { const r = this.#of(p); if (before(r, best)) best = r; } return best; }
  #ends(j, why) { this.#jobs.delete(j.hash); for (const p of j.givers) p.g.send(why === null ? ['line', p.id, this.#said(p.g)] : ['no', p.id, why, this.#said(p.g)]); }
  /** Others lost `ms` by what this one put; fault: its blocks were refused. */
  #charge(p, ms, fault) {
    if (p.rank !== LAND) { if (fault) p.g.rest = Math.max(p.g.rest, this.#clock() + this.#bounds.rest * Math.max(ms, 1000 / this.#bounds.rest)); return; }
    const now = this.#clock(), s = this.#standing(p.by) ?? { at: now, fails: 0, lost: 0, until: 0 };
    s.at = now; s.lost += Math.max(1, ms);
    if (fault) { s.until = now + Math.min(this.#bounds.againMost, this.#bounds.again * 2 ** Math.min(20, s.fails)); s.fails++; }
    this.#lands.set(p.by, s);
  }

  // ---------------------------------------------------------------- the turns

  /** Looks at who waits: at everything that changes it, and every SHELF.tick while anybody does. */
  #turn() {
    if (this.#over) return;
    const now = this.#clock(), B = this.#bounds, held = (j) => j.state === 'gathers' || j.state === 'ready';
    // has `p`, whose put stands at `rank`, had its time since `since`, for one who waits by `r`?
    const long = (rank, p, since, r) => (rank !== r[0] ? rank > r[0] : now - since >= (rank === LAND ? r[1] + B.gather * 2 ** Math.min(10, p.slow) - this.#of(p)[1] : B.gather));
    const cut = (j, rank) => { const p = j.sender; j.sender = null; j.gathered = null; j.state = 'waits'; this.stats.cut++; if (p.rank !== rank) return; p.slow++; if (rank === LAND) this.#charge(p, now - j.since, false); else p.n = this.#n++; };
    for (const j of [...this.#jobs.values()]) {
      if (j.state !== 'gathers') continue;
      const p = j.sender, q = this.#best(j, p);
      if (now - j.heard > B.stall) { this.#charge(p, now - j.since, true); this.#leaves(j, p); p.g.send(['no', p.id, 'too slow', this.#said(p.g)]); } else if (q !== null && long(p.rank, p, j.since, this.#of(q))) cut(j, q.rank);
    }
    const all = [...this.#jobs.values()].map((j) => ({ j, r: this.#rank(j) })).sort((a, b) => (before(a.r, b.r) ? -1 : 1)), at = all.filter(({ j }) => held(j));
    let room = B.room - (this.#running?.bytes ?? 0) - (this.#fill === null ? 0 : B.bytes), places = B.gathers; for (const { j } of at) { room -= j.bytes; places--; }
    for (const { j, r } of all) {
      if (j.state !== 'waits' || !this.#jobs.has(j.hash) || j.givers.length === 0) continue;
      const p = this.#best(j); if (p === null) continue;
      const bytes = bytesOfHead(p.head), free = (o) => { room += o.j.bytes; places++; cut(o.j, r[0]); };
      if (r[0] !== LAND) {
        // one gathers at a time; what is gathered is run in its turn
        const o = at.find((x) => x.r[0] !== LAND && held(x.j));
        if (o !== undefined && (o.j.state === 'ready' || !long(o.r[0], o.j.sender, o.j.since, r) || bytes > room + o.j.bytes)) continue;
        if (o !== undefined) free(o);
      } else if (bytes > room || places <= 0) for (const o of [...at].reverse()) {
        // no room: whoever stands behind it goes, and who took it for too long
        if (bytes <= room && places > 0) break;
        if (held(o.j) && long(o.r[0], o.j.sender, o.j.since, r)) free(o);
      }
      if (bytes > room || places <= 0) continue;
      room -= bytes; places--;
      j.state = 'gathers'; j.sender = p; j.bytes = bytes; j.gathered = new Gathered(p.head.groups.map((x) => x[2])); j.since = now; j.heard = now; at.push({ j, r });
      p.g.send(['go', p.id, 0, Math.min(B.window, j.gathered.of)]);
    }
    if (this.#running === null) { const next = all.find(({ j }) => j.state === 'ready'); if (next !== undefined) this.#work = this.#run(next.j); }
    if (this.#timer === null && (this.#jobs.size > 0 || this.#fill !== null)) this.#timer = this.#timers.setTimeout(() => { this.#timer = null; if (this.#fill !== null && this.#clock() - this.#fill.heard > B.stall) this.#fill = null; this.#turn(); }, B.tick);
  }
  #piece(g, id, i, text) {
    const f = this.#fill;
    if (f !== null && f.g === g && f.id === id) { if (this.#gathers(g, id, f, i, text) === 'done') this.#filled(f); return; }
    for (const j of this.#jobs.values()) {
      if (j.state !== 'gathers' || j.sender.g !== g || j.sender.id !== id) continue;
      const p = j.sender, r = this.#gathers(g, id, j, i, text);
      if (r === 'bad') { this.#charge(p, this.#clock() - j.since, true); this.#leaves(j, p); g.send(['no', id, 'piece', this.#said(g)]); }
      if (r === 'done') j.state = 'ready';
      if (r !== '') this.#turn();
      return;
    }
    this.#may(g, 1); // nobody asked for it: it was cut meanwhile, or never asked for
  }
  #gathers(g, id, x, i, text) {
    if (x.gathered.put(i, fromBase64(text)) !== '') return 'bad';
    x.heard = this.#clock();
    if (x.gathered.done) return 'done';
    if (x.gathered.got % this.#bounds.window === 0) g.send(['go', id, x.gathered.got, Math.min(this.#bounds.window, x.gathered.of - x.gathered.got)]);
    return '';
  }
  /** Is the check that runs to be left for another? */
  #yields(j, since) {
    const mine = this.#rank(j), waits = [...this.#jobs.values()].filter((x) => x.state === 'ready').map((x) => this.#rank(x));
    return waits.some((r) => r[0] === LAND ? mine[0] !== LAND || mine[1] + this.#clock() - since > r[1] + this.#bounds.check * 2 ** Math.min(10, j.cuts) : mine[0] !== LAND && this.#clock() - since > this.#bounds.check * 2 ** Math.min(10, j.cuts));
  }
  async #run(j) {
    const p = j.sender, since = this.#clock(), groups = p.head.groups.length, spent = () => this.#clock() - since;
    this.#running = j; j.state = 'runs'; this.stats.checks++;
    let r = null, cut = false;
    try {
      await this.#back.begin(p.head, [...j.marks.values()], j.came);
      for (let k = 0; k < groups; k++) await this.#back.give(k, j.gathered.take(k));
      j.gathered = null;
      for (;;) {
        r = await this.#back.step([...this.#jobs.values()].flatMap((x) => x.givers.map((y) => y.head.from[1])), [...j.marks.values()]);
        if (r.lost || r.done) break;
        if (this.#over || this.#yields(j, since)) { cut = true; await this.#back.drop(); break; }
      }
    } catch (e) { this.lastError = e; r = { error: true }; }
    this.#running = null; j.sender = null; j.gathered = null;
    if (r.done && r.line !== undefined) this.#now(r);
    if (r.took) { this.#copy = r.copy; this.stats.took++; for (const [key, ms] of j.paid) { const s = this.#standing(key); if (s !== undefined) { s.lost = Math.max(0, s.lost - ms); if (s.lost === 0 && s.fails === 0) this.#lands.delete(key); } } }
    if (cut || r.lost) {
      j.state = 'waits'; j.cuts++; this.stats.cut++;
      // (r.ran: its blocks were read, and are those of that hash)
      if (cut && this.#rank(j)[0] === LAND) { const ms = Math.max(1, spent()); for (const x of j.givers) { this.#charge(x, ms, false); if (x.rank === LAND && r.ran > 0) j.paid.set(x.by, (j.paid.get(x.by) ?? 0) + ms); } } else if (cut && spent() > this.#bounds.check) for (const x of j.givers) x.n = this.#n++;
      if (j.givers.length === 0) this.#jobs.delete(j.hash); else if (j.cuts > 12) this.#ends(j, 'too long');
    } else if (r.error) this.#ends(j, 'storage');
    else if (r.bad && r.fault === 'giver') {
      this.stats.refused++; this.#charge(p, spent(), true); j.state = 'waits';
      if (j.givers.includes(p)) { this.#leaves(j, p, true); p.g.send(['no', p.id, 'blocks', this.#said(p.g)]); }
      if (j.givers.length === 0) this.#jobs.delete(j.hash);
    } else if (r.bad) {
      this.stats.refused++; this.lastRefusal = { hash: j.hash, height: r.height, why: r.bad };
      this.#false.add(j.hash); if (this.#false.size > this.#bounds.false) this.#false.delete(this.#false.values().next().value);
      for (const x of j.givers.includes(p) ? j.givers : [p, ...j.givers]) this.#charge(x, spent(), true);
      this.#ends(j, 'false');
    } else this.#ends(j, r.took ? null : r.why);
    this.#turn();
  }

  // ---------------------------------------------------------------- a lost shelf

  async #filling(g, id, statement, sig, size) {
    const no = (why) => g.send(['no', id, why, this.#said(g)]), B = this.#bounds;
    if (!isStatement(statement) || !isSignature(sig) || !isRecord(size) || !isNumber(size.bytes) || size.bytes === 0 || size.bytes > B.bytes) { no('shape'); return; }
    if (this.#line.length > 0) { no('not empty'); return; }
    if (statement.number !== this.#number) { no('number'); return; }
    if (!(await this.#crypto.verify(this.#on.params.author, sig, fillText(this.#on.chain, statement)))) { no('signature'); return; }
    if (this.#fill !== null) this.#fill.g.send(['no', this.#fill.id, 'another', this.#said(this.#fill.g)]);
    const now = this.#clock();
    this.#fill = { g, gathered: new Gathered([size.bytes]), heard: now, id, sig, statement };
    g.send(['go', id, 0, Math.min(B.window, this.#fill.gathered.of)]); this.#turn();
  }
  async #filled(f) {
    this.#fill = null;
    try {
      const r = await this.#back.fill(f.statement, f.sig, f.gathered.take(0)); this.#now(r);
      if (r.why === '') { this.#copy = r.copy; f.g.send(['line', f.id, this.#said(f.g)]); } else f.g.send(['no', f.id, r.why, this.#said(f.g)]);
    } catch (e) { this.lastError = e; f.g.send(['no', f.id, 'storage', this.#said(f.g)]); }
  }
}
