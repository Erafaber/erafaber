// What the relay's shelf holds, and the one check that is under way (blockchain/CONTRACT.md, "Row 12c5a"): the line and its number, the state of the last copy and of those another may still go on from, each made here by running the blocks. The desk (desk.js) asks
// it, one thing at a time. On Cloudflare it is an object of its own (worker.js); in the Node relay and in simulated time it is called directly.
//   const B = new Back({clock: () => ms, codec, crypto, genesis, pause, storage, bounds})     pause: gives everything else its turn between two blocks, and lets the clock of a Worker move
//   await B.open()                   {copy: {body, hash, marks} or null, line, number}
//   await B.begin(head, marks, came) a put to be checked: its head (wire.js), the good marks that came with it, the second it was put in; what was under way before is dropped. await B.give(k, bytes): its groups, one after the other
//   await B.step(wanted, marks)      one piece of work: {done: false, ran} while there is more; {done: true, bad, fault} refused in the blocks; {done: true, why, took, copy, line, number}: judged. {lost: true}: there is nothing under way (it was put to sleep)
//                                    wanted: the hashes of the copies that puts which wait go on from: their states stay; marks: all that came meanwhile
//   await B.drop()                   the check is left
//   await B.marks(hash, marks)       good marks of a copy of the line are counted: {line, number}
//   await B.fill(statement, sig, body)   an empty line begins with the copy the maintainer's statement names: {why} or {copy, line, number}
//
// IN THE STORAGE ({get, put, delete, list}, texts and bytes by name; a put resolves when it is safe)
//   shelf         {chain: the genesis hash of its World, kept: [hashes whose states are there], line, marks: of the last copy, number}: one write, and the last: the shelf is what it says
//   copy/<hash>   a copy's bytes (wire.js)
// So a shelf stopped between any two writes opens as the one before or the one after, whole, and what neither names is deleted. A storage of another World is not opened, and nothing in it is changed: one storage for each World. Nobody is told of a copy before that write is done. A storage with nothing in it, or whose last copy does not read, begins an empty
// line whose number is its clock's seconds, or one more than what is written there: the number never goes down.
import { canon, hasFields, isRecord, parseCanon } from '../src/canon.js';
import { chainParams, genesisHash } from '../src/chain.js';
import { isHash } from '../src/crypto.js';
import { markText } from '../src/keepers.js';
import { contestable, judge, readCopy, readLine } from '../src/shelf.js';
import { SHELF } from './bounds.js';
import { Check } from './check.js';
import { fillText, isMarks, isNumber, isStatement } from './wire.js';

const byLand = (a, b) => (a.land < b.land ? -1 : 1), sorted = (list) => [...new Set(list)].sort();

export class Back {
  #clock; #codec; #crypto; #genesis; #pause; #storage; #bounds; #on; #turn = Promise.resolve(); #opened = null; #stopped = false;
  #now = null; // {kept, line, marks, number}
  #check = null; // {came, check, head, marks, phase}
  constructor({ bounds = SHELF, clock, codec, crypto, genesis, pause = async () => {}, storage }) {
    this.#bounds = bounds; this.#clock = clock; this.#codec = codec; this.#crypto = crypto; this.#genesis = genesis; this.#pause = pause; this.#storage = storage;
    this.#on = { chain: genesisHash(genesis), crypto, params: chainParams(genesis) };
  }
  get second() { return Math.floor((this.#clock() - this.#on.params.t0) / 1000); }
  /** One thing at a time, each after the storage was read. */
  #inTurn(fn) { if (this.#stopped) return Promise.reject(new Error('the relay was stopped')); const p = this.#turn.then(async () => { this.#opened ??= this.#read(); try { await this.#opened; } catch (e) { this.#opened = null; throw e; } return fn(); }); this.#turn = p.then(() => {}, () => {}); return p; }

  // ---------------------------------------------------------------- the storage

  async #read() {
    const S = this.#storage, text = await S.get('shelf'), x = typeof text === 'string' ? parseCanon(text) : null, line = isRecord(x) ? readLine(x) : null, { chain } = this.#on;
    if (isRecord(x) && isHash(x.chain) && x.chain !== chain) throw new Error('this storage holds the shelf of another World: of the genesis ' + x.chain + ', not ' + chain + '. Each World needs a storage of its own; nothing in this one was changed');
    let now = line !== null && hasFields(x, ['chain', 'kept', 'line', 'marks', 'number']) && Array.isArray(x.kept) && isMarks(x.marks) ? x : null;
    // (a line that begins with the genesis, as the tests make one, has no copy there)
    if (now !== null && now.line.length > 0 && now.line[0].height > 0 && (await this.#copyAt(now.line[0].hash)) === null) now = null;
    if (now === null) { now = { chain, kept: [], line: [], marks: [], number: Math.max(Math.floor(this.#clock() / 1000), isNumber(x?.number) ? x.number + 1 : 0) }; await S.put('shelf', canon(now)); }
    this.#now = now;
    for (const name of await S.list('copy/')) if (!now.kept.includes(name.slice(5))) await this.#gone(name.slice(5));
  }
  async #gone(hash) { try { await this.#storage.delete('copy/' + hash); } catch { /* deleted when it is opened again */ } }
  async #copyAt(hash) {
    const body = await this.#storage.get('copy/' + hash), text = body === undefined || typeof body === 'string' ? null : await this.#codec.unpack(body, this.#bounds.copyChars), cut = text === null ? -1 : text.indexOf('\n');
    return cut < 0 ? null : { block: text.slice(0, cut), body, state: text.slice(cut + 1) };
  }
  /** The shelf from here on: a new copy's bytes first, if any, then what names it. A write that fails may be there all the same: the storage is read again before anything else is done. */
  async #write(next, body = null) {
    try { if (body !== null) await this.#storage.put('copy/' + next.line[0].hash, body); await this.#storage.put('shelf', canon(next)); } catch (e) { this.#opened = null; throw e; }
    const was = this.#now; this.#now = next;
    for (const hash of was.kept) if (!next.kept.includes(hash)) await this.#gone(hash);
  }
  /** Which states stay beside the line `line`. */
  #kept(line, wanted) { const open = contestable(line, this.second).map((e) => e.hash), had = [...this.#now.kept, line[0].hash]; return line.filter((e) => e.height > 0 && had.includes(e.hash) && (open.includes(e.hash) || wanted.includes(e.hash))).map((e) => e.hash); }
  #said() { return { line: this.#now.line, number: this.#now.number }; }

  /** What was asked of it is done and written, and nothing after this is: the storage may be another relay's from here on. */
  stop() { this.#stopped = true; return this.#turn; }
  open() { return this.#inTurn(async () => { const { line, marks } = this.#now, c = line.length === 0 || line[0].height === 0 ? null : await this.#storage.get('copy/' + line[0].hash); return { copy: c === null ? null : { body: c, hash: line[0].hash, marks }, ...this.#said() }; }); }

  // ---------------------------------------------------------------- the check

  begin(head, marks, came) { return this.#inTurn(async () => { this.#check = { came, check: null, groups: [], head, marks, phase: 'look' }; }); }
  give(k, bytes) { return this.#inTurn(async () => { const c = this.#check; if (c === null || c.groups.length !== k) return false; c.groups.push(bytes); return true; }); }
  drop() { return this.#inTurn(async () => { this.#check = null; }); }
  step(wanted = [], marks = null) {
    return this.#inTurn(async () => {
      const c = this.#check, from = this.#clock(), B = this.#bounds, end = (x) => { this.#check = null; return { done: true, ...x }; };
      if (c === null || c.groups.length !== c.head.groups.length) return { lost: true };
      if (marks !== null) c.marks = marks;
      c.check ??= new Check({ codec: this.#codec, crypto: this.#crypto, genesis: this.#genesis, groups: c.groups, head: c.head, held: B.held, past: B.past });
      try {
        for (let n = 0; n === 0 || (n < B.stepBlocks && this.#clock() - from < B.step); n++) {
          await this.#pause();
          if (c.phase === 'look') { const r = await c.check.look(); if (r.bad) return end(r); if (r.done) c.phase = 'open'; }
          else if (c.phase === 'open') {
            const [height, hash] = c.head.from, kept = height === 0 ? null : await this.#copyAt(hash);
            if ((height > 0 && kept === null) || !(await c.check.open(kept))) return end({ took: false, why: 'names none', ...this.#said() });
            c.phase = 'run';
          } else { const r = await c.check.run(); if (r.bad) return end(r); if (r.done) return end(await this.#judged(c, wanted)); }
        }
        return { done: false, ran: c.check.ran };
      } catch (e) { this.#check = null; throw e; }
    });
  }
  async #judged({ came, check, marks: all }, wanted) {
    const c = await check.copy(), who = new Set([...c.holders, c.writer]), marks = all.filter((m) => who.has(m.land)).sort(byLand), marked = sorted([c.writer, ...marks.map((m) => m.land)]);
    const j = judge(this.#now.line, { ...c, marked }, this.second, this.#on.params.author, came);
    if (j.line === null) return { took: false, why: j.why, ...this.#said() };
    const body = await this.#codec.pack(c.text + '\n' + c.state);
    await this.#write({ ...this.#now, kept: this.#kept(j.line, wanted), line: j.line, marks, number: this.#now.number + 1 }, body);
    return { copy: { body, hash: c.hash, marks }, took: true, why: j.why, ...this.#said() };
  }

  marks(hash, marks) {
    return this.#inTurn(async () => {
      const N = this.#now, i = N.line.findIndex((e) => e.hash === hash), e = N.line[i], more = i < 0 ? [] : marks.filter((m) => e.holders.includes(m.land) && !e.marked.includes(m.land));
      if (more.length === 0) return this.#said();
      const x = { ...e, marked: sorted([...e.marked, ...more.map((m) => m.land)]) };
      await this.#write({ ...N, line: N.line.map((y) => (y === e ? x : y)), marks: i === 0 ? [...N.marks, ...more].sort(byLand) : N.marks });
      return { marks: this.#now.marks, ...this.#said() };
    });
  }

  fill(statement, sig, body) {
    return this.#inTurn(async () => {
      const N = this.#now, no = (why) => ({ why, ...this.#said() }), { chain, params } = this.#on;
      if (!isStatement(statement)) return no('shape');
      if (N.line.length > 0) return no('not empty');
      if (statement.number !== N.number) return no('number');
      if (!(await this.#crypto.verify(params.author, sig, fillText(chain, statement)))) return no('signature');
      const text = await this.#codec.unpack(body, this.#bounds.fillChars), cut = text === null ? -1 : text.indexOf('\n');
      if (cut < 0) return no('unpacked');
      const c = await readCopy({ block: text.slice(0, cut), marks: [], state: text.slice(cut + 1) }, this.#on);
      if (!c.ok) return no(c.why);
      if (c.hash !== statement.hash || c.height !== statement.height) return no('another copy');
      if (c.at > this.second) return no('future');
      const entry = { at: c.at, hash: c.hash, height: c.height, holders: c.holders, marked: c.marked, taken: this.second };
      await this.#write({ ...N, kept: [c.hash], line: [entry], marks: [], number: N.number + 1 }, body);
      return { copy: { body, hash: c.hash, marks: [] }, why: '', ...this.#said() };
    });
  }
  /** Of these marks of the block `hash` of `height`, those signed well. */
  static async good(marks, height, hash, { chain, crypto }) { const text = markText(chain, height, hash), ok = await Promise.all(marks.map((m) => crypto.verify(m.land, m.sig, text))); return marks.filter((m, i) => ok[i]); }
}
