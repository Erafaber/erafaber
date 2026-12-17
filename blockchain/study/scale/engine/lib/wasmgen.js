// Candidate A: Era compiled to WebAssembly, a prototype of a PART of the language. The input is the compiled program
// of blockchain/src/compile.js (the instructions today's machine runs), so the fuel is the contract's; each Era
// function becomes a WebAssembly function whose registers are its locals.
//
// WHAT IS COVERED: integers, booleans, null, string constants (compared, never made), lists (literals of up to 32,
// push, index, len, for), records made by a literal of up to 32 fields (a field read, a field set that exists), all
// arithmetic and comparisons, and / or / not, if, while, for over a range and over a list, calls, min, max, abs.
// NOT COVERED (compile() answers {ok: false}): the store and every other built-in of versions 2 and 3, calls between
// programs, records indexed by a value, has, get, keys, for over a record, a new field on a record, list(n, v),
// literals of more than 32, strings of 32 characters or more, and an input or a result that is not an integer.
//
// VALUES are 64-bit words in linear memory and in locals, as f64: an integer is the double itself (so +, -, * and the
// overflow test are bit for bit the JavaScript box's; / and % are done in i64, exact); everything else is a NaN with
// a tag and a 32-bit payload (null, a boolean, a string's number, the address of a list or of a record). No float
// operation ever sees or makes a NaN: a kind test comes first, so no engine's NaN bits can show.
// FUEL: the segments of lib/jsgen.js: `if (fuel < n) { the same instructions, a unit before each; out of fuel }
// fuel -= n`. MEMORY is counted in the box's units (prices.js) and never passes the linear memory (a unit bounds a byte).
// The module imports one thing, the box's linear memory (one for every program), and exports its entries and counters.

import { OP, WIDTH } from '../../../../src/opcodes.js';
import { LIMITS } from '../../../../src/limits.js';
import { ENDING, REASON } from '../../../../src/codes.js';
import { PRICES } from '../../../../src/prices.js';

const MAXI = 9007199254740991;
const TAG = { null: 0x7ff80001, bool: 0x7ff80002, list: 0x7ff80003, rec: 0x7ff80004, str: 0x7ff80005 };
const bitsOf = (tag, payload) => (BigInt(tag) << 32n) | BigInt(payload >>> 0);
const NULL = bitsOf(TAG.null, 0), FALSE = bitsOf(TAG.bool, 0), TRUE = bitsOf(TAG.bool, 1);
const PAGES = 640, HEAP = 65536; // 40 MiB of linear memory; the first 64 KiB hold the shapes of the record literals
const G = { fuel: 0, mem: 1, budget: 2, depth: 3, hp: 4, status: 5 }, GLOBALS = 6;
const ST = { fault: (r) => 1000 + r, oof: 2000, oom: 3000, deep: 4000, host: 9000 };
const SEG = 32;

export class Unsupported { constructor(text) { this.text = text; } }
const no = (what) => { throw new Unsupported(what); };

// ---------------------------------------------------------------- a small assembler
const uleb = (n, out) => { do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); };
const sleb = (n, out) => { for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { out.push(b); return; } out.push(b | 0x80); } };
const sleb64 = (n, out) => { for (;;) { const b = Number(n & 0x7fn); n >>= 7n; if ((n === 0n && !(b & 0x40)) || (n === -1n && (b & 0x40))) { out.push(b); return; } out.push(b | 0x80); } };
const f64bytes = (x) => [...new Uint8Array(new Float64Array([x]).buffer)];
class Body {
  constructor() { this.b = []; this.depth = 0; }
  op(...xs) { for (const x of xs) this.b.push(x); return this; }
  i32(n) { this.b.push(0x41); sleb(n | 0, this.b); return this; }
  i64(n) { this.b.push(0x42); sleb64(BigInt.asIntN(64, n), this.b); return this; }
  f64(x) { this.b.push(0x44, ...f64bytes(x)); return this; }
  get(i) { this.b.push(0x20); uleb(i, this.b); return this; }
  set(i) { this.b.push(0x21); uleb(i, this.b); return this; }
  tee(i) { this.b.push(0x22); uleb(i, this.b); return this; }
  gget(i) { this.b.push(0x23); uleb(i, this.b); return this; }
  gset(i) { this.b.push(0x24); uleb(i, this.b); return this; }
  block() { this.b.push(0x02, 0x40); this.depth++; return this; }
  loop() { this.b.push(0x03, 0x40); this.depth++; return this; }
  if() { this.b.push(0x04, 0x40); this.depth++; return this; }
  else() { this.b.push(0x05); return this; }
  end() { this.b.push(0x0b); this.depth--; return this; }
  br(d) { this.b.push(0x0c); uleb(d, this.b); return this; }
  brIf(d) { this.b.push(0x0d); uleb(d, this.b); return this; }
  call(f) { this.b.push(0x10); uleb(f, this.b); return this; }
  load32(off = 0) { this.b.push(0x28, 2); uleb(off, this.b); return this; }
  store32(off = 0) { this.b.push(0x36, 2); uleb(off, this.b); return this; }
  loadF(off = 0) { this.b.push(0x2b, 3); uleb(off, this.b); return this; }
  storeF(off = 0) { this.b.push(0x39, 3); uleb(off, this.b); return this; }
  /** value bits (i64) of the f64 on the stack; a value from bits */
  bits() { this.b.push(0xbd); return this; }
  val() { this.b.push(0xbf); return this; }
  konst(bits) { return this.i64(bits).val(); }
  /** the tag (high 32 bits, i32) and the payload (low 32 bits, i32) of the f64 on the stack */
  tag() { this.b.push(0xbd); this.i64(32n); this.b.push(0x88, 0xa7); return this; }
  ptr() { this.b.push(0xbd, 0xa7); return this; }
  /** ends the run: status, the units of the instructions that will not run given back */
  stop(status, ref = 0) {
    if (status === ST.oof) this.i32(0).gset(G.fuel);
    else if (ref) this.gget(G.fuel).i32(ref).op(0x6a).gset(G.fuel);
    return this.i32(status).gset(G.status).op(0x00);
  }
}
const I = { eqz: 0x45, eq: 0x46, ne: 0x47, lts: 0x48, ltu: 0x49, gts: 0x4a, gtu: 0x4b, les: 0x4c, ges: 0x4e, geu: 0x4f, clz: 0x67, add: 0x6a, sub: 0x6b, mul: 0x6c, and: 0x71, or: 0x72, xor: 0x73, shl: 0x74, shrs: 0x75, shru: 0x76 };
const L = { eq: 0x51, ne: 0x52, divs: 0x7f, rems: 0x81, or: 0x84, xor: 0x85, shru: 0x88, extu: 0xad, truncF: 0xb0 };
const F = { eq: 0x61, ne: 0x62, lt: 0x63, gt: 0x64, le: 0x65, ge: 0x66, abs: 0x99, add: 0xa0, sub: 0xa1, mul: 0xa2, convU: 0xb8, convL: 0xb9, truncI: 0xaa };

const TERM = new Set([OP.JMP, OP.JT, OP.JF, OP.JEQ, OP.JNE, OP.JLT, OP.JLE, OP.JGT, OP.JGE, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK, OP.JFV, OP.JTV,
  OP.GETF, OP.GETI, OP.SETF, OP.SETI, OP.CALL, OP.RET, OP.FORPREP, OP.FORLOOP, OP.FORLPREP, OP.FORLLOOP]);
const JUMP_A = new Set([OP.JMP, OP.JT, OP.JF, OP.JEQ, OP.JNE, OP.JLT, OP.JLE, OP.JGT, OP.JGE, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK, OP.JFV, OP.JTV]);
const JUMP_B = new Set([OP.FORPREP, OP.FORLOOP, OP.FORLPREP, OP.FORLLOOP]);
const NO_FALL = new Set([OP.JMP, OP.RET]);

/** The WebAssembly module of a compiled program p: its bytes. Throws Unsupported. */
export function moduleBytes(p) {
  const code = p.code, K = p.K, nf = p.entries.length, total = code.length / WIDTH;
  // string constants: numbered in the order of their text, so that equal texts are equal numbers
  const strings = [...new Set(K.filter((v) => typeof v === 'string').concat(...p.shapes.map((s) => s.keys)))].sort();
  for (const s of strings) if (s.length >= (1 << PRICES.stringShift)) no('a string of 32 characters or more');
  const sid = new Map(strings.map((s, i) => [s, i]));
  // the shapes of the record literals: their sorted keys as numbers, in the first page
  const shapeAt = [], data = [];
  for (const s of p.shapes) {
    shapeAt.push(8 + data.length * 4);
    for (const k of s.keys) data.push(sid.get(k));
  }
  if (8 + data.length * 4 > HEAP) no('too many record shapes');
  const FN = { alloc: nf, find: nf + 1, push: nf + 2 };
  const bodies = [], types = [];
  let ics = 0;
  const kval = (b, i) => { const v = K[i]; if (typeof v === 'number') b.f64(v); else if (v === null) b.konst(NULL); else if (v === true) b.konst(TRUE); else if (v === false) b.konst(FALSE); else b.konst(bitsOf(TAG.str, sid.get(v))); };
  for (let f = 0; f < nf; f++) {
    const first = p.entries[f] / WIDTH, last = (f + 1 < nf ? p.entries[f + 1] / WIDTH : total) - 1;
    const np = p.params[f], frame = p.frames[f];
    // locals: the registers (f64), then scratch: two f64, an i64, four i32 and the label
    const T0 = frame, T1 = frame + 1, B0 = frame + 2, P0 = frame + 3, P1 = frame + 4, P2 = frame + 5, P3 = frame + 6, PC = frame + 7;
    const label = new Map();
    label.set(first, 0);
    for (let i = first; i <= last; i++) {
      const op = code[i * WIDTH];
      const t = JUMP_A.has(op) ? code[i * WIDTH + 1] / WIDTH : JUMP_B.has(op) ? code[i * WIDTH + 2] / WIDTH : -1;
      if (t >= 0 && !label.has(t)) label.set(t, label.size);
    }
    const order = [...label.entries()].sort((x, y) => x[0] - y[0]); // labels by position: the blocks close in this order
    const pos = new Map(order.map(([at], i) => [at, i]));
    const b = new Body();
    let top = 0; // the depth of the loop, to branch back to it
    const jump = (word) => { b.i32(pos.get(word / WIDTH)).set(PC).br(b.depth - top); };
    /** Leaves 1 on the stack when both locals are numbers. */
    const nums = (x, y) => { b.get(x).get(x).op(F.eq); if (y !== undefined) b.get(y).get(y).op(F.eq, I.and); };
    const needNums = (x, y, ref) => { nums(x, y); b.op(I.eqz).if().stop(ST.fault(REASON.wrongKind), ref).end(); };
    const boolOf = () => { b.op(L.extu).i64(FALSE).op(L.or).val(); }; // i32 0 / 1 -> false / true
    const charge = (units, ref) => { b.gget(G.mem).i32(units).op(I.add).tee(P3).gget(G.budget).op(I.gtu).if().stop(ST.oom, ref).end().get(P3).gset(G.mem); };
    const instr = (i, ref) => {
      const at = i * WIDTH, op = code[at], a = code[at + 1], bb = code[at + 2], c = code[at + 3];
      /** y: the second operand in local T1 (a register or a constant that is a number) */
      const operand = (isK) => { if (isK) { if (typeof K[c] !== 'number') no('a constant that is not an integer in arithmetic'); b.f64(K[c]).set(T1); return T1; } return c; };
      const arith = (isK, fop) => {
        const y = operand(isK);
        needNums(bb, isK ? undefined : y, ref);
        b.get(bb).get(y).op(fop).tee(T0).op(F.abs).f64(MAXI).op(F.gt).if().stop(ST.fault(REASON.overflow), ref).end();
        b.get(T0);
        if (fop === F.mul) b.f64(0).op(F.add);
        b.set(a);
      };
      const divmod = (isK, lop) => {
        const y = operand(isK);
        needNums(bb, isK ? undefined : y, ref);
        b.get(y).f64(0).op(F.eq).if().stop(ST.fault(REASON.divisionByZero), ref).end();
        b.get(bb).op(L.truncF).get(y).op(L.truncF).op(lop).op(F.convL).set(a);
      };
      const cmp = (isK, fop, asJump) => {
        const y = operand(isK);
        needNums(bb, isK ? undefined : y, ref);
        b.get(bb).get(y).op(fop);
        if (asJump) { b.if(); jump(a); b.end(); } else { boolOf(); b.set(a); }
      };
      /** leaves i32: are R[bb] and the other operand the same value (a fault when one is a list or a record) */
      const same = (isK) => {
        const obj = (x) => { b.get(x).tag().i32(TAG.list).op(I.sub).i32(2).op(I.ltu).if().stop(ST.fault(REASON.wrongKind), ref).end(); };
        obj(bb);
        if (isK) { b.get(bb).bits(); kval(b, c); b.bits().op(L.eq); } else { obj(c); b.get(bb).bits().get(c).bits().op(L.eq); }
      };
      const isBool = (x) => { b.get(x).bits().i64(1n).op(L.shru).i64(FALSE >> 1n).op(L.eq); };
      const condJump = (x, onTrue) => { // JT, JTV jump when true; JF, JFV when false; a fault when not a boolean
        isBool(x); b.op(I.eqz).if().stop(ST.fault(REASON.wrongKind), 0).end();
        b.get(x).bits().i64(onTrue ? TRUE : FALSE).op(L.eq).if(); jump(a); b.end();
      };
      /** the list in register x: its address in P0 (a fault when it is not a list) */
      const listOf = (x, r, index = false) => {
        if (index) b.get(x).tag().i32(TAG.rec).op(I.eq).if().stop(ST.host + 1).end(); // r[key] on a record: not covered, never a wrong answer
        b.get(x).tag().i32(TAG.list).op(I.ne).if().stop(ST.fault(REASON.wrongKind), r).end().get(x).ptr().set(P0);
      };
      /** the index in register x within the list at P0: left in P1 */
      const indexOf = (x) => {
        nums(x); b.op(I.eqz).if().stop(ST.fault(REASON.wrongKind), 0).end();
        b.get(x).f64(0).op(F.lt).get(x).get(P0).load32(0).op(F.convU).op(F.ge).op(I.or).if().stop(ST.fault(REASON.indexRange), 0).end();
        b.get(x).op(F.truncI).set(P1);
      };
      /** the record in register x: its address in P0, the position of key in P1 (the lookup charged; a guess kept a place) */
      const field = (x, key) => {
        b.get(x).tag().i32(TAG.rec).op(I.ne).if().stop(ST.fault(REASON.wrongKind), 0).end().get(x).ptr().set(P0);
        const pad = key.length + PRICES.lookupPad;
        b.i32(32).get(P0).load32(0).op(I.clz, I.sub).i32(pad).op(I.mul).i32(PRICES.lookupShift).op(I.shru).tee(P2).gget(G.fuel).op(I.gtu).if().stop(ST.oof).end();
        b.gget(G.fuel).get(P2).op(I.sub).gset(G.fuel);
        const g = GLOBALS + 2 * ics++;
        b.get(P0).load32(4).tee(P2).gget(g).op(I.eq).if().gget(g + 1).set(P1).else();
        b.get(P2).get(P0).load32(0).i32(sid.get(key)).call(FN.find).tee(P1).i32(0).op(I.lts).if().stop(ST.fault(REASON.noField), 0).end();
        b.get(P2).gset(g).get(P1).gset(g + 1).end();
      };
      switch (op) {
        case OP.MOVE: b.get(bb).set(a); break;
        case OP.LOADK: kval(b, bb); b.set(a); break;
        case OP.ADD: arith(false, F.add); break;
        case OP.ADDK: arith(true, F.add); break;
        case OP.SUB: arith(false, F.sub); break;
        case OP.SUBK: arith(true, F.sub); break;
        case OP.MUL: arith(false, F.mul); break;
        case OP.MULK: arith(true, F.mul); break;
        case OP.DIV: divmod(false, L.divs); break;
        case OP.DIVK: divmod(true, L.divs); break;
        case OP.MOD: divmod(false, L.rems); break;
        case OP.MODK: divmod(true, L.rems); break;
        case OP.NEG: needNums(bb, undefined, ref); b.f64(0).get(bb).op(F.sub).set(a); break;
        case OP.NOT: isBool(bb); b.op(I.eqz).if().stop(ST.fault(REASON.wrongKind), ref).end().get(bb).bits().i64(1n).op(L.xor).val().set(a); break;
        case OP.EQ: same(false); boolOf(); b.set(a); break;
        case OP.NE: same(false); b.op(I.eqz); boolOf(); b.set(a); break;
        case OP.EQK: same(true); boolOf(); b.set(a); break;
        case OP.NEK: same(true); b.op(I.eqz); boolOf(); b.set(a); break;
        case OP.JEQ: same(false); b.if(); jump(a); b.end(); break;
        case OP.JNE: same(false); b.op(I.eqz).if(); jump(a); b.end(); break;
        case OP.JEQK: same(true); b.if(); jump(a); b.end(); break;
        case OP.JNEK: same(true); b.op(I.eqz).if(); jump(a); b.end(); break;
        case OP.LT: cmp(false, F.lt, false); break;
        case OP.LTK: cmp(true, F.lt, false); break;
        case OP.LE: cmp(false, F.le, false); break;
        case OP.LEK: cmp(true, F.le, false); break;
        case OP.GT: cmp(false, F.gt, false); break;
        case OP.GTK: cmp(true, F.gt, false); break;
        case OP.GE: cmp(false, F.ge, false); break;
        case OP.GEK: cmp(true, F.ge, false); break;
        case OP.JLT: cmp(false, F.lt, true); break;
        case OP.JLTK: cmp(true, F.lt, true); break;
        case OP.JLE: cmp(false, F.le, true); break;
        case OP.JLEK: cmp(true, F.le, true); break;
        case OP.JGT: cmp(false, F.gt, true); break;
        case OP.JGTK: cmp(true, F.gt, true); break;
        case OP.JGE: cmp(false, F.ge, true); break;
        case OP.JGEK: cmp(true, F.ge, true); break;
        case OP.JMP: jump(a); break;
        case OP.JT: case OP.JTV: condJump(bb, true); break;
        case OP.JF: case OP.JFV: condJump(bb, false); break;
        case OP.CHKB: isBool(a); b.op(I.eqz).if().stop(ST.fault(REASON.wrongKind), ref).end(); break;
        case OP.MKLIST: {
          charge(PRICES.list + c * PRICES.item, ref);
          const cap = c < 4 ? 4 : c;
          b.i32(16).call(FN.alloc).set(P0).i32(cap * 8).call(FN.alloc).set(P1);
          b.get(P0).i32(c).store32(0).get(P0).i32(cap).store32(4).get(P0).get(P1).store32(8);
          for (let j = 0; j < c; j++) b.get(P1).get(bb + j).storeF(j * 8);
          b.get(P0).op(L.extu).i64(bitsOf(TAG.list, 0)).op(L.or).val().set(a);
          break;
        }
        case OP.MKREC: {
          const s = p.shapes[c], n = s.keys.length;
          charge(PRICES.record + n * PRICES.field, ref);
          b.i32(8 + n * 8).call(FN.alloc).set(P0).get(P0).i32(n).store32(0).get(P0).i32(shapeAt[c]).store32(4);
          for (let j = 0; j < n; j++) b.get(P0).get(bb + s.order[j]).storeF(8 + j * 8);
          b.get(P0).op(L.extu).i64(bitsOf(TAG.rec, 0)).op(L.or).val().set(a);
          break;
        }
        case OP.GETF: field(bb, K[c]); b.get(P0).get(P1).i32(3).op(I.shl, I.add).loadF(8).set(a); break;
        case OP.SETF: field(a, K[bb]); b.get(P0).get(P1).i32(3).op(I.shl, I.add).get(c).storeF(8); break;
        case OP.GETI: listOf(bb, 0, true); indexOf(c); b.get(P0).load32(8).get(P1).i32(3).op(I.shl, I.add).loadF(0).set(a); break;
        case OP.SETI: listOf(a, 0, true); indexOf(bb); b.get(P0).load32(8).get(P1).i32(3).op(I.shl, I.add).get(c).storeF(0); break;
        case OP.CALL:
          b.gget(G.depth).i32(LIMITS.depth).op(I.ges).if().stop(ST.deep).end().gget(G.depth).i32(1).op(I.add).gset(G.depth);
          for (let j = 0; j < p.params[bb]; j++) b.get(c + j);
          b.call(bb).set(a).gget(G.depth).i32(1).op(I.sub).gset(G.depth);
          break;
        case OP.RET: b.get(a).op(0x0f); break;
        case OP.LEN: b.get(bb).tag().tee(P2).i32(TAG.list).op(I.sub).i32(2).op(I.geu).if().stop(ST.fault(REASON.wrongKind), ref).end().get(bb).ptr().load32(0).op(F.convU).set(a); break;
        case OP.PUSH: listOf(bb, ref); charge(PRICES.item, ref); b.get(P0).get(c).call(FN.push).konst(NULL).set(a); break;
        case OP.MIN: case OP.MAX: needNums(bb, c, ref); b.get(bb).get(c).get(bb).get(c).op(op === OP.MIN ? F.lt : F.gt).op(0x1b).set(a); break;
        case OP.ABS: needNums(bb, undefined, ref); b.get(bb).op(F.abs).set(a); break;
        case OP.FORPREP: needNums(a, a + 1, 0); b.get(a).get(a + 1).op(F.ge).if(); jump(bb); b.end().get(a).set(a + 2); break;
        case OP.FORLOOP: b.get(a).f64(1).op(F.add).tee(T0).get(a + 1).op(F.lt).if().get(T0).set(a).get(T0).set(a + 2); jump(bb); b.end(); break;
        case OP.FORLPREP:
          listOf(a, 0);
          b.get(P0).load32(0).tee(P1).op(I.eqz).if(); jump(bb); b.end();
          b.f64(0).set(a + 1).get(P1).op(F.convU).set(a + 2).get(P0).load32(8).loadF(0).set(a + 3);
          break;
        case OP.FORLLOOP:
          b.get(a + 1).f64(1).op(F.add).tee(T0).get(a + 2).op(F.lt).if().get(T0).set(a + 1);
          b.get(a).ptr().load32(8).get(T0).op(F.truncI).i32(3).op(I.shl, I.add).loadF(0).set(a + 3); jump(bb); b.end();
          break;
        default: no('instruction ' + op);
      }
    };
    // the function: a loop of blocks, one a label, entered through a table by the label's number
    b.loop(); top = b.depth;
    for (let q = order.length - 1; q >= 0; q--) b.block();
    b.get(PC).op(0x0e); uleb(order.length, b.b); for (let q = 0; q <= order.length; q++) uleb(q < order.length ? q : 0, b.b); // br_table
    let dead = true;
    for (let i = first; i <= last;) {
      if (label.has(i)) { b.end(); dead = false; }
      let j = i;
      while (j < last && j - i + 1 < SEG && !TERM.has(code[j * WIDTH]) && !label.has(j + 1)) j++;
      const n = j - i + 1;
      if (!dead) {
        if (n === 1) b.gget(G.fuel).op(I.eqz).if().stop(ST.oof).end().gget(G.fuel).i32(1).op(I.sub).gset(G.fuel);
        else {
          b.gget(G.fuel).i32(n).op(I.ltu).if();
          for (let t = i; t < j; t++) { b.gget(G.fuel).op(I.eqz).if().stop(ST.oof).end().gget(G.fuel).i32(1).op(I.sub).gset(G.fuel); instr(t, 0); }
          b.stop(ST.oof).end().gget(G.fuel).i32(n).op(I.sub).gset(G.fuel);
        }
        for (let t = i; t <= j; t++) instr(t, j - t);
        if (NO_FALL.has(code[j * WIDTH])) dead = true;
      }
      i = j + 1;
    }
    b.op(0x00).end(); // the loop's end is never reached: a function ends by a return
    b.op(0x00, 0x0b); // unreachable, end of the function
    if (b.depth !== 0) throw new Error('wasmgen defect: unbalanced blocks');
    const locals = [];
    const decl = [[frame - np + 2, 0x7c], [1, 0x7e], [5, 0x7f]];
    uleb(decl.length, locals);
    for (const [count, type] of decl) { uleb(count, locals); locals.push(type); }
    bodies.push(locals.concat(b.b));
    types.push(np);
  }
  // ---- an entry for the host: e(f)(isNull, x) calls f(null) or f(x) (a NaN that crossed the host is not passed in)
  const entries = [];
  for (let f = 0; f < nf; f++) if (p.params[f] === 1) entries.push(f);
  const FN_ENTRY = nf + 3;
  // ---- the three functions of the box itself
  { // alloc(bytes) -> address
    const b = new Body();
    b.gget(G.hp).set(1).gget(G.hp).get(0).op(I.add).tee(2).i32(PAGES * 65536).op(I.gtu).if().stop(ST.host).end().get(2).gset(G.hp).get(1).op(0x0b);
    bodies.push([1, 2, 0x7f].concat(b.b));
  }
  { // find(keys, n, key) -> position or -1: a binary search of the sorted numbers
    const b = new Body(), lo = 3, hi = 4, mid = 5;
    b.get(1).set(hi).block().loop().get(lo).get(hi).op(I.geu).brIf(1);
    b.get(lo).get(hi).op(I.add).i32(1).op(I.shru).set(mid);
    b.get(0).get(mid).i32(2).op(I.shl, I.add).load32(0).get(2).op(I.lts).if().get(mid).i32(1).op(I.add).set(lo).else().get(mid).set(hi).end().br(0).end().end();
    b.get(lo).get(1).op(I.ltu).if().get(0).get(lo).i32(2).op(I.shl, I.add).load32(0).get(2).op(I.eq).if().get(lo).op(0x0f).end().end().i32(-1).op(0x0b);
    bodies.push([1, 3, 0x7f].concat(b.b));
  }
  { // push(list address, value): the room doubled when full
    const b = new Body(), len = 2, cap = 3, dat = 4, nd = 5;
    b.get(0).load32(0).set(len).get(0).load32(4).set(cap).get(0).load32(8).set(dat);
    b.get(len).get(cap).op(I.eq).if().get(cap).i32(1).op(I.shl).set(cap).get(cap).i32(3).op(I.shl).call(FN.alloc).set(nd);
    b.get(nd).get(dat).get(len).i32(3).op(I.shl).op(0xfc, 0x0a, 0x00, 0x00).get(nd).set(dat).get(0).get(cap).store32(4).get(0).get(dat).store32(8).end();
    b.get(dat).get(len).i32(3).op(I.shl, I.add).get(1).storeF(0).get(0).get(len).i32(1).op(I.add).store32(0).op(0x0b);
    bodies.push([1, 4, 0x7f].concat(b.b));
  }
  for (const f of entries) { const b = new Body(); b.get(0).if().konst(NULL).call(f).op(0x0f).end().get(1).call(f).op(0x0b); bodies.push([0].concat(b.b)); }
  // ---- the module
  const out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const section = (id, bytes) => { out.push(id); uleb(bytes.length, out); for (const x of bytes) out.push(x); };
  const vec = (items) => { const o = []; uleb(items.length, o); for (const it of items) for (const x of it) o.push(x); return o; };
  const maxParams = Math.max(...types);
  const typeList = [];
  for (let n = 0; n <= maxParams; n++) { const t = [0x60]; uleb(n, t); for (let j = 0; j < n; j++) t.push(0x7c); t.push(1, 0x7c); typeList.push(t); } // (f64 x n) -> f64
  const T_ALLOC = typeList.length; typeList.push([0x60, 1, 0x7f, 1, 0x7f]);
  const T_FIND = typeList.length; typeList.push([0x60, 3, 0x7f, 0x7f, 0x7f, 1, 0x7f]);
  const T_PUSH = typeList.length; typeList.push([0x60, 2, 0x7f, 0x7c, 0]);
  const T_ENTRY = typeList.length; typeList.push([0x60, 2, 0x7f, 0x7c, 1, 0x7c]);
  section(1, vec(typeList));
  { const m = [1, 1, 0x65, 1, 0x6d, 2, 1]; uleb(PAGES, m); uleb(PAGES, m); section(2, m); } // the one import: the box's memory ("e" "m"), its size fixed, shared by every program
  section(3, vec(types.map((n) => { const o = []; uleb(n, o); return o; }).concat([[T_ALLOC], [T_FIND], [T_PUSH]], entries.map(() => [T_ENTRY]))));
  { const g = []; const count = GLOBALS + 2 * ics; uleb(count, g); for (let i = 0; i < count; i++) g.push(0x7f, 1, 0x41, 0, 0x0b); section(6, g); }
  {
    const e = [];
    const name = (s) => { const o = []; uleb(s.length, o); for (const ch of s) o.push(ch.charCodeAt(0)); return o; };
    const ex = [];
    for (const [k, v] of Object.entries(G)) ex.push([...name(k), 3, v]);
    entries.forEach((f, i) => { const o = name('f' + f); o.push(0); uleb(FN_ENTRY + i, o); ex.push(o); });
    section(7, vec(ex));
  }
  section(10, vec(bodies.map((b) => { const o = []; uleb(b.length, o); return o.concat(b); })));
  return { bytes: new Uint8Array(out), shapes: new Int32Array(data) };
}

/** A probe of the host's stack: a function of `locals` f64 locals that calls itself n deep with no limit of its own. */
export function probeBytes(locals) {
  const b = new Body();
  for (let i = 1; i < locals; i += 16) b.get(0).set(i);
  b.get(0).f64(0).op(F.eq).if().f64(0).op(0x0f).end().get(0).f64(1).op(F.sub).call(0).get(locals - 1).op(F.add).op(0x0b);
  const body = [1]; uleb(locals - 1, body); body.push(0x7c);
  const code = body.concat(b.b), out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const section = (id, bytes) => { out.push(id); uleb(bytes.length, out); for (const x of bytes) out.push(x); };
  section(1, [1, 0x60, 1, 0x7c, 1, 0x7c]); section(3, [1, 0]); section(7, [1, 1, 0x66, 0, 0]);
  const c = [1]; uleb(code.length, c); section(10, c.concat(code));
  return new Uint8Array(out);
}

/**
 * What the integer check costs: one loop, n turns of s = s + i; p = s * 12345; q = p / 7; s = q % 1000003, written
 * three ways: 'f64' integers as doubles (the prototype: + - * in f64 with |r| > 2^53 - 1 a fault, / and % through
 * i64), 'i64' integers as i64 with the same faults (the sum's range by one unsigned comparison, the product's by the
 * double product of the operands first), 'raw' i64 with no check (wrapping: not Era). Exports f64(n), i64(n), raw(n).
 */
export function intBenchBytes() {
  const bodies = [];
  { // f64: locals 0 n, 1 s, 2 i, 3 t
    const b = new Body();
    b.block().loop().get(2).get(0).op(F.ge).brIf(1);
    b.get(1).get(2).op(F.add).tee(3).op(F.abs).f64(MAXI).op(F.gt).if().op(0x00).end().get(3).set(1);
    b.get(1).f64(12345).op(F.mul).tee(3).op(F.abs).f64(MAXI).op(F.gt).if().op(0x00).end().get(3).f64(0).op(F.add).set(1);
    b.get(1).op(L.truncF).i64(7n).op(L.divs).op(F.convL).set(1);
    b.get(1).op(L.truncF).i64(1000003n).op(L.rems).op(F.convL).set(1);
    b.get(2).f64(1).op(F.add).set(2).br(0).end().end().get(1).op(0x0b);
    bodies.push([1, 3, 0x7c].concat(b.b));
  }
  for (const checked of [true, false]) { // i64: locals 0 n (f64), 1 s, 2 i, 3 t (i64), 4 nn (i64)
    const b = new Body(), M = 9007199254740991n;
    b.get(0).op(L.truncF).set(4).block().loop().get(2).get(4).op(0x59).brIf(1); // i64.ge_s
    b.get(1).get(2).op(0x7c).set(3); // i64.add
    if (checked) b.get(3).i64(M).op(0x7c).i64(2n * M).op(0x56).if().op(0x00).end(); // (r + MAX) >u 2 MAX
    b.get(3).set(1);
    if (checked) b.get(1).op(F.convL).f64(12345).op(F.mul).op(F.abs).f64(MAXI).op(F.gt).if().op(0x00).end();
    b.get(1).i64(12345n).op(0x7e).set(1); // i64.mul
    b.get(1).i64(7n).op(L.divs).set(1).get(1).i64(1000003n).op(L.rems).set(1);
    b.get(2).i64(1n).op(0x7c).set(2).br(0).end().end().get(1).op(F.convL).op(0x0b);
    bodies.push([1, 4, 0x7e].concat(b.b));
  }
  const out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const section = (id, bytes) => { out.push(id); uleb(bytes.length, out); for (const x of bytes) out.push(x); };
  section(1, [1, 0x60, 1, 0x7c, 1, 0x7c]); section(3, [3, 0, 0, 0]);
  section(7, [3, 3, 0x66, 0x36, 0x34, 0, 0, 3, 0x69, 0x36, 0x34, 0, 1, 3, 0x72, 0x61, 0x77, 0, 2]);
  const c = [3]; for (const body of bodies) { uleb(body.length, c); for (const x of body) c.push(x); }
  section(10, c);
  return new Uint8Array(out);
}

const instances = new WeakMap();
/** The box's one linear memory, for every program (a run starts from an empty heap), and the program whose shapes are in it. */
let memory = null, words = null, loaded = null;
export const stats = { compiled: 0, ms: 0, bytes: 0 };
function instanceOf(p) {
  let x = instances.get(p);
  if (x === undefined) {
    const t0 = performance.now();
    const { bytes, shapes } = moduleBytes(p);
    if (memory === null) { memory = new WebAssembly.Memory({ initial: PAGES, maximum: PAGES }); words = new Int32Array(memory.buffer, 8, (HEAP - 8) >> 2); }
    x = { ...new WebAssembly.Instance(new WebAssembly.Module(bytes), { e: { m: memory } }).exports, shapes };
    stats.compiled++; stats.ms += performance.now() - t0; stats.bytes += bytes.length;
    instances.set(p, x);
  }
  return x;
}
/** machine.js execute for the covered part: the input and the result are integers; a program outside the part throws Unsupported. */
export function execute(p, input, fuel, memory, memoryBudget, w = null, fn = p.main) {
  if (typeof input !== 'number' && input !== null) throw new Unsupported('an input that is not an integer or null');
  const x = instanceOf(p);
  if (loaded !== x) { words.set(x.shapes); loaded = x; } // the record shapes of this program, at the bottom of the memory
  x.fuel.value = fuel; x.mem.value = memory; x.budget.value = memoryBudget > 0x7fffffff ? 0x7fffffff : memoryBudget; x.depth.value = 0; x.hp.value = HEAP; x.status.value = 0;
  let value;
  try { value = input === null ? x['f' + fn](1, 0) : x['f' + fn](0, input); } catch (e) {
    const s = x.status.value;
    if (s === ST.host + 1) throw new Unsupported('a record indexed by a value');
    if (s === 0 || s >= ST.host) throw e; // the host's own limit (its stack), or a defect: never a result
    const ending = Math.floor(s / 1000), reason = s % 1000;
    return { ending, reason, text: '', line: 0, fuelLeft: ending === ENDING.outOfFuel ? 0 : x.fuel.value, memory: x.mem.value, value: null };
  }
  if (value !== value) throw new Unsupported('a result that is not an integer');
  return { ending: ENDING.ok, reason: REASON.none, text: '', line: 0, fuelLeft: x.fuel.value, memory: x.mem.value, value };
}
