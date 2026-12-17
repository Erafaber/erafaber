// Candidate B: Era compiled to JavaScript source. The input is the compiled program of blockchain/src/compile.js (the
// same register code today's machine runs), so the instructions a program is made of, and with them the fuel, are
// those of the contract; each instruction is written out as the JavaScript machine.js runs for it, with the registers
// as local variables of a JavaScript function per Era function, and the engine's own compiler optimises the result.
//
// FUEL is charged a segment at a time: a segment is a straight run of instructions of which only the last may jump,
// call, return, enter the World or charge fuel that depends on its data. A segment of n instructions starts with
//     if (W.fuel < n) { <the same instructions, one unit charged before each, then out of fuel> }  W.fuel -= n;
// so when the fuel holds the segment it costs one comparison, and when it does not the run ends exactly where
// machine.js ends it (a fault of an instruction that still had its unit comes before out of fuel). A fault in the
// middle of a segment gives back the units of the instructions after it (`ref` below), so the fuel left at any
// ending is machine.js's to the unit. Nothing else is counted otherwise: the charges that depend on data use the
// formulas of prices.js on the same values, in the same order (kind, extra fuel, memory, work).
//
// THE TEXT that is evaluated holds nothing a player wrote but string constants, written with JSON.stringify: the
// names of registers, functions and labels are numbers the compiler made. It reaches only the host functions passed
// to it (H): no global name appears in it.

import { OP, WIDTH } from '../../../../src/opcodes.js';
import { LIMITS } from '../../../../src/limits.js';
import { ENDING, REASON, REASON_V2 } from '../../../../src/codes.js';
import { PRICES, copyFuel, moveFuel, lookupFuel } from '../../../../src/prices.js';
import { Rec, find, Stop } from '../../../../src/values.js';

const MAX = 9007199254740991;
const DEPTH = LIMITS.depth, ITEM = PRICES.item, FIELD = PRICES.field;
const STRING_FREE = 1 << PRICES.stringShift;
const isArray = Array.isArray, clz32 = Math.clz32;

// ---------------------------------------------------------------- the run's shared state and the host functions
/** d: the depth of calls (Era functions and programs together), as machine.js counts it. */
const S = { d: 0, top: 0, hw: 0, rv: null };
/** The registers of the large functions (array mode): frames one above the other, as machine.js keeps them. */
const G = [];
for (let i = 0; i < (DEPTH + 2) * LIMITS.slots; i++) G[i] = null;
const kindName = (v) => (v === null ? 'null' : typeof v === 'number' ? 'an integer' : typeof v === 'string' ? 'a string' : typeof v === 'boolean' ? 'a boolean' : isArray(v) ? 'a list' : 'a record');
/** A fault after `ref` instructions of the segment that will not run: their units go back. */
function wk(W, ref, what, v) { W.fuel += ref; return new Stop(ENDING.fault, REASON.wrongKind, what + ', found ' + kindName(v)); }
function wk2(W, ref, what, x, y) { W.fuel += ref; return new Stop(ENDING.fault, REASON.wrongKind, what + ', found ' + kindName(typeof x !== 'number' ? x : y)); }
function wkEq(W, ref, x, y) { W.fuel += ref; return new Stop(ENDING.fault, REASON.wrongKind, '== and != compare integers, strings, booleans and null, found ' + kindName(typeof x === 'object' && x !== null ? x : y)); }
function ft(W, ref, reason, text) { W.fuel += ref; return new Stop(ENDING.fault, reason, text); }
function ovf(W, ref) { W.fuel += ref; return new Stop(ENDING.fault, REASON.overflow, 'integer overflow: the result is outside -9007199254740991 .. 9007199254740991'); }
function oof(W) { W.fuel = 0; return new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
function oom(W, ref) { W.fuel += ref; return new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
function deep() { return new Stop(ENDING.tooDeep, REASON.none, 'more than ' + DEPTH + ' calls inside one another'); }
function noField(W, key) { return new Stop(ENDING.fault, REASON.noField, "no field '" + key + "'"); }
function range(W, key, o) { return new Stop(ENDING.fault, REASON.indexRange, 'index ' + key + ' is outside 0 .. ' + (o.length - 1)); }

/** A new field of record o at position `at` (machine.js SETF, after the lookup). */
function insert(W, o, at, key, v) {
  const ks = o.k, vs = o.v, n = ks.length;
  const moved = moveFuel(n - at);
  if (moved > W.fuel) throw oof(W);
  W.fuel -= moved;
  W.mem += FIELD;
  if (W.mem > W.memBudget) { W.mem -= FIELD; throw oom(W, 0); }
  for (let j = n; j > at; j--) { ks[j] = ks[j - 1]; vs[j] = vs[j - 1]; }
  ks[at] = key; vs[at] = v;
}
/** r[key] = v on a record whose key is a value (machine.js SETI on a record, and SETF). */
function setKey(W, o, key, v, what) {
  if (!(o instanceof Rec)) throw wk(W, 0, what, o);
  if (typeof key !== 'string') throw wk(W, 0, 'a record key must be a string', key);
  const ks = o.k;
  const cost = lookupFuel(ks.length, key.length);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const i = find(ks, key);
  if (i >= 0) { o.v[i] = v; return; }
  insert(W, o, -1 - i, key, v);
}
/** The later fields of a record literal (machine.js MERGE); vals in source order. */
function merge(W, r, s, vals) {
  const m = s.keys.length, n = r.k.length;
  const cost = copyFuel(n + m);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  W.mem += m * FIELD;
  if (W.mem > W.memBudget) { W.mem -= m * FIELD; throw oom(W, 0); }
  const mg = s.merge, t = n + m, k = new Array(t), v = new Array(t), ok = r.k, ov = r.v;
  let i = 0;
  for (let o = 0; o < t; o++) {
    const j = mg[o];
    if (j < 0) { k[o] = ok[i]; v[o] = ov[i]; i++; } else { k[o] = s.keys[j]; v[o] = vals[s.order[j]]; }
  }
  r.k = k; r.v = v;
}
function getIndex(W, o, key) { // GETI
  if (isArray(o)) {
    if (typeof key !== 'number') throw wk(W, 0, 'a list index must be an integer', key);
    if (key < 0 || key >= o.length) throw range(W, key, o);
    return o[key];
  }
  if (!(o instanceof Rec)) throw wk(W, 0, '[ ] needs a list or a record', o);
  if (typeof key !== 'string') throw wk(W, 0, 'a record key must be a string', key);
  const cost = lookupFuel(o.k.length, key.length);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const i = find(o.k, key);
  if (i < 0) throw noField(W, key);
  return o.v[i];
}
function has(W, o, key) {
  if (!(o instanceof Rec)) throw wk(W, 0, 'has needs a record', o);
  if (typeof key !== 'string') throw wk(W, 0, 'a record key must be a string', key);
  const cost = lookupFuel(o.k.length, key.length);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  return find(o.k, key) >= 0;
}
function get(W, o, key, other) {
  if (!(o instanceof Rec)) throw wk(W, 0, 'get needs a record', o);
  if (typeof key !== 'string') throw wk(W, 0, 'a record key must be a string', key);
  const cost = lookupFuel(o.k.length, key.length);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const i = find(o.k, key);
  return i >= 0 ? o.v[i] : other;
}
function keysOf(W, r) {
  if (!(r instanceof Rec)) throw wk(W, 0, 'keys needs a record', r);
  const n = r.k.length;
  const cost = copyFuel(n);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const m = PRICES.list + n * ITEM;
  W.mem += m;
  if (W.mem > W.memBudget) { W.mem -= m; throw oom(W, 0); }
  return r.k.slice();
}
function listOf(W, n, v) {
  if (typeof n !== 'number') throw wk(W, 0, 'list(n, v) needs an integer n', n);
  if (n < 0) throw ft(W, 0, REASON.badArgument, 'list(n, v) needs n of 0 or more');
  if (typeof v === 'object' && v !== null) throw ft(W, 0, REASON.badArgument, 'list(n, v): v must be an integer, a string, a boolean or null');
  const cost = copyFuel(n);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const m = PRICES.list + n * ITEM;
  W.mem += m;
  if (W.mem > W.memBudget) { W.mem -= m; throw oom(W, 0); }
  const l = new Array(n);
  for (let i = 0; i < n; i++) l[i] = v;
  return l;
}
/** The start of `for k, v in r`: the copy of the keys, or null when the record is empty. */
function recLoop(W, r) {
  if (!(r instanceof Rec)) throw wk(W, 0, isArray(r) ? 'a for over a list takes one name: for x in l' : 'for needs a list, a record or a range', r);
  const n = r.k.length;
  const cost = copyFuel(n);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  const m = PRICES.list + n * ITEM;
  W.mem += m;
  if (W.mem > W.memBudget) { W.mem -= m; throw oom(W, 0); }
  return n === 0 ? null : r.k.slice();
}
/** The next turn of `for k, v in r`: the value of key ks[i] (charged as a lookup). */
function recNext(W, r, ks, i) {
  const key = ks[i], n = r.k.length;
  const cost = lookupFuel(n, key.length);
  if (cost > W.fuel) throw oof(W);
  W.fuel -= cost;
  return r.v[n === ks.length ? i : find(r.k, key)];
}
/** call(target, value) and attempt(target, value): another program, compiled the same way, on the host's stack. */
function xcall(W, target, value, attempt) {
  const d = S.d, top = S.top;
  if (d >= DEPTH) throw deep();
  W.enter(target, value, attempt, d);
  if (W.calleeParts === null) { const u = W.unwound; W.unwound = null; return u; }
  const m = moduleOf(W.calleeParts), fn = W.calleeFn, input = W.calleeInput;
  W.calleeParts = null; W.calleeInput = null;
  S.d = d + 1;
  if (!attempt) { const out = W.leave(m(fn, input, W)); S.d = d; return out; }
  try { const out = W.leave(m(fn, input, W)); S.d = d; return out; } catch (e) {
    if (!(e instanceof Stop) || e.ending !== ENDING.fault) throw e;
    W.unwind(e.reason); // this attempt is the innermost one still open: an inner one caught its own faults
    S.d = d; S.top = top;
    return W.unwound;
  }
}
const H = Object.freeze({ S, G, Rec, find, isArray, clz32, wk, wk2, wkEq, ft, ovf, oof, oom, deep, noField, range, insert, setKey, merge, getIndex, has, get, keysOf, listOf, recLoop, recNext, xcall, R: REASON, R2: REASON_V2 });

// ---------------------------------------------------------------- the compiler
const TERM = new Set([OP.EQ, OP.NE, OP.JMP, OP.JT, OP.JF, OP.JEQ, OP.JNE, OP.JLT, OP.JLE, OP.JGT, OP.JGE, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK,
  OP.JFV, OP.JTV, OP.MERGE, OP.GETF, OP.GETI, OP.SETF, OP.SETI, OP.CALL, OP.RET, OP.HAS, OP.GET, OP.KEYS, OP.LIST, OP.FORPREP, OP.FORLOOP, OP.FORLPREP,
  OP.FORLLOOP, OP.FORRPREP, OP.FORRLOOP, OP.READ, OP.WRITE, OP.DELETE, OP.SCAN, OP.XCALL, OP.XTRY, OP.FAIL, OP.JOIN, OP.SLICE, OP.COMPARE, OP.SORT,
  OP.SIGNER, OP.CALLER, OP.ALLOWANCE, OP.CONSUME, OP.NUMBERS, OP.PATH]);
const JUMP_A = new Set([OP.JMP, OP.JT, OP.JF, OP.JEQ, OP.JNE, OP.JLT, OP.JLE, OP.JGT, OP.JGE, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK, OP.JFV, OP.JTV]);
const JUMP_B = new Set([OP.FORPREP, OP.FORLOOP, OP.FORLPREP, OP.FORLLOOP, OP.FORRPREP, OP.FORRLOOP]);
const NO_FALL = new Set([OP.JMP, OP.RET, OP.FAIL]);
/** Instructions of a segment, of a chunk and of a function whose registers are JavaScript locals, at most: every
 * JavaScript function the compiler writes is bounded by them, whatever the program (the engines' own compilers take
 * time and memory that grow faster than a function's size: REPORT.md). */
const SEG = 32, CHUNK = 96, BIG = 400;
/** Registers of a function kept as JavaScript locals, at most: 200 calls of the largest frame (256 registers) pass the
 * host's stack (measured: REPORT.md), so a larger frame lives in the shared array, as today's machine keeps all of them. */
const FRAME = 48;

/** Does the instruction end a segment? (EQK and NEK only when their constant is a string long enough to be charged.) */
function ends(op, kc) {
  if (TERM.has(op)) return true;
  if (op === OP.EQK || op === OP.NEK) return typeof kc === 'string' && kc.length >= STRING_FREE;
  return false;
}

/**
 * The JavaScript source of a compiled program p (compile.js's parts), and what it needs beside H: {text, shapes}.
 * options.ic: a guess of the position of a field kept at each `r.f` (on by default; the result is the same).
 */
export function sourceOf(p, { ic = true, big = BIG, chunkSize = CHUNK, seg = SEG, maxFrame = FRAME } = {}) {
  const code = p.code, K = p.K, nf = p.entries.length, total = code.length / WIDTH;
  const out = [];
  const used = new Set();
  const k = (i) => { const v = K[i]; if (typeof v === 'string') { used.add(i); return 'K' + i; } if (typeof v === 'number') return v < 0 ? '(' + v + ')' : '' + v; return '' + v; };
  const str = (s) => JSON.stringify(s);
  let ics = 0, colds = 0;
  for (let f = 0; f < nf; f++) {
    const first = p.entries[f] / WIDTH, last = (f + 1 < nf ? p.entries[f + 1] / WIDTH : total) - 1;
    const np = p.params[f], frame = p.frames[f];
    // labels: the entry and every jump target
    const label = new Map();
    label.set(first, 0);
    for (let i = first; i <= last; i++) {
      const op = code[i * WIDTH];
      const t = JUMP_A.has(op) ? code[i * WIDTH + 1] / WIDTH : JUMP_B.has(op) ? code[i * WIDTH + 2] / WIDTH : -1;
      if (t >= 0 && !label.has(t)) label.set(t, label.size);
    }
    let array = false, chunk = 0, inChunk = null;
    const r = (n) => (array ? 'G[b + ' + n + ']' : 'r' + n);
    /** A jump to the label of a word: inside the chunk by the switch, to another chunk through the function's loop. */
    const jump = (l) => (inChunk !== null && inChunk.get(l) !== chunk ? `return ${l};` : `pc = ${l}; continue;`);
    const go = (word) => '{ ' + jump(label.get(word / WIDTH)) + ' }';
    /** The JavaScript of instruction i; ref: the units to give back when it faults (the instructions after it in its segment). */
    const instr = (i, ref) => {
      const at = i * WIDTH, op = code[at], a = code[at + 1], b = code[at + 2], c = code[at + 3];
      const num2 = (what, y) => `const x = ${r(b)}, y = ${y}; if (typeof x !== 'number' || typeof y !== 'number') throw wk2(W, ${ref}, ${str(what)}, x, y);`;
      const arith = (what, y, body) => `{ ${num2(what, y)} ${body} }`;
      const sum = (what, y, sign) => arith(what, y, `const v = x ${sign} y; if (v > ${MAX} || v < -${MAX}) throw ovf(W, ${ref}); ${r(a)} = v;`);
      const mul = (y) => arith('* needs integers', y, `const v = x * y; if (v > ${MAX} || v < -${MAX}) throw ovf(W, ${ref}); ${r(a)} = v + 0;`);
      const div = (y) => arith('/ needs integers', y, `if (y === 0) throw ft(W, ${ref}, R.divisionByZero, 'division by zero'); ${r(a)} = (x - x % y) / y + 0;`);
      const mod = (y) => arith('% needs integers', y, `if (y === 0) throw ft(W, ${ref}, R.divisionByZero, 'division by zero'); ${r(a)} = x % y + 0;`);
      const cmp = (y, sign) => arith('< <= > >= need integers', y, `${r(a)} = x ${sign} y;`);
      const jcmp = (y, sign) => arith('< <= > >= need integers', y, `if (x ${sign} y) ${go(a)}`);
      /** The test of == : `same` is set; the charge of two long strings of one length is the machine's. */
      const eq = (y, konst) => {
        let s = `const x = ${r(b)}, y = ${y}; `;
        if (konst === undefined) {
          s += `if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wkEq(W, ${ref}, x, y); `;
          s += `if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= ${STRING_FREE}) { const cost = x.length >> ${PRICES.stringShift}; if (cost > W.fuel) throw oof(W); W.fuel -= cost; } `;
        } else {
          s += `if (typeof x === 'object' && x !== null) throw wkEq(W, ${ref}, x, y); `;
          if (typeof konst === 'string' && konst.length >= STRING_FREE) s += `if (typeof x === 'string' && x.length === ${konst.length}) { if (${konst.length >> PRICES.stringShift} > W.fuel) throw oof(W); W.fuel -= ${konst.length >> PRICES.stringShift}; } `;
        }
        return s + 'const same = x === y;';
      };
      const mem = (units) => `W.mem += ${units}; if (W.mem > W.memBudget) { W.mem -= ${units}; throw oom(W, ${ref}); }`;
      const bool = (what, onTrue, onFalse) => `{ const x = ${r(b)}; if (x === true) ${onTrue} else if (x === false) ${onFalse} else throw wk(W, 0, ${str(what)}, x); }`;
      switch (op) {
        case OP.MOVE: return `${r(a)} = ${r(b)};`;
        case OP.LOADK: return `${r(a)} = ${k(b)};`;
        case OP.ADD: return sum('+ needs integers', r(c), '+');
        case OP.ADDK: return sum('+ needs integers', k(c), '+');
        case OP.SUB: return sum('- needs integers', r(c), '-');
        case OP.SUBK: return sum('- needs integers', k(c), '-');
        case OP.MUL: return mul(r(c));
        case OP.MULK: return mul(k(c));
        case OP.DIV: return div(r(c));
        case OP.DIVK: return div(k(c));
        case OP.MOD: return mod(r(c));
        case OP.MODK: return mod(k(c));
        case OP.NEG: return `{ const x = ${r(b)}; if (typeof x !== 'number') throw wk(W, ${ref}, '- needs an integer', x); ${r(a)} = 0 - x; }`;
        case OP.NOT: return `{ const x = ${r(b)}; if (typeof x !== 'boolean') throw wk(W, ${ref}, 'not needs a boolean', x); ${r(a)} = !x; }`;
        case OP.EQ: return `{ ${eq(r(c))} ${r(a)} = same; }`;
        case OP.NE: return `{ ${eq(r(c))} ${r(a)} = !same; }`;
        case OP.EQK: return `{ ${eq(k(c), K[c])} ${r(a)} = same; }`;
        case OP.NEK: return `{ ${eq(k(c), K[c])} ${r(a)} = !same; }`;
        case OP.JEQ: return `{ ${eq(r(c))} if (same) ${go(a)} }`;
        case OP.JNE: return `{ ${eq(r(c))} if (!same) ${go(a)} }`;
        case OP.JEQK: return `{ ${eq(k(c), K[c])} if (same) ${go(a)} }`;
        case OP.JNEK: return `{ ${eq(k(c), K[c])} if (!same) ${go(a)} }`;
        case OP.LT: return cmp(r(c), '<');
        case OP.LTK: return cmp(k(c), '<');
        case OP.LE: return cmp(r(c), '<=');
        case OP.LEK: return cmp(k(c), '<=');
        case OP.GT: return cmp(r(c), '>');
        case OP.GTK: return cmp(k(c), '>');
        case OP.GE: return cmp(r(c), '>=');
        case OP.GEK: return cmp(k(c), '>=');
        case OP.JLT: return jcmp(r(c), '<');
        case OP.JLTK: return jcmp(k(c), '<');
        case OP.JLE: return jcmp(r(c), '<=');
        case OP.JLEK: return jcmp(k(c), '<=');
        case OP.JGT: return jcmp(r(c), '>');
        case OP.JGTK: return jcmp(k(c), '>');
        case OP.JGE: return jcmp(r(c), '>=');
        case OP.JGEK: return jcmp(k(c), '>=');
        case OP.JMP: return go(a);
        case OP.JT: return bool('a condition must be a boolean', go(a), '{ }');
        case OP.JF: return bool('a condition must be a boolean', '{ }', go(a));
        case OP.JFV: return bool('and / or need booleans', '{ }', go(a));
        case OP.JTV: return bool('and / or need booleans', go(a), '{ }');
        case OP.CHKB: return `{ const x = ${r(a)}; if (typeof x !== 'boolean') throw wk(W, ${ref}, 'and / or need booleans', x); }`;
        case OP.MKLIST: { const items = []; for (let j = 0; j < c; j++) items.push(r(b + j)); return `{ ${mem(PRICES.list + c * ITEM)} ${r(a)} = [${items.join(', ')}]; }`; }
        case OP.APPEND: { let s = `{ ${mem(c * ITEM)} const l = ${r(a)}, at = l.length; `; for (let j = 0; j < c; j++) s += `l[at + ${j}] = ${r(b + j)}; `; return s + '}'; }
        case OP.MKREC: {
          const s = p.shapes[c], n = s.keys.length, ks = [], vs = [];
          for (let j = 0; j < n; j++) { ks.push(str(s.keys[j])); vs.push(r(b + s.order[j])); }
          return `{ ${mem(PRICES.record + n * FIELD)} ${r(a)} = new Rec([${ks.join(', ')}], [${vs.join(', ')}]); }`;
        }
        case OP.MERGE: { const s = p.shapes[c], vs = []; for (let j = 0; j < s.keys.length; j++) vs.push(r(b + j)); return `merge(W, ${r(a)}, SH[${c}], [${vs.join(', ')}]);`; }
        case OP.GETF: {
          const key = K[c], pad = key.length + PRICES.lookupPad;
          let s = `{ const o = ${r(b)}; if (!(o instanceof Rec)) throw wk(W, 0, ${str('.' + key + ' needs a record')}, o); const ks = o.k; `;
          s += `const cost = ((32 - clz32(ks.length)) * ${pad}) >> ${PRICES.lookupShift}; if (cost > W.fuel) throw oof(W); W.fuel -= cost; `;
          if (ic) { const v = 'ic' + ics++; s += `let i = ${v}; if (i >= ks.length || ks[i] !== ${k(c)}) { i = find(ks, ${k(c)}); if (i < 0) throw noField(W, ${k(c)}); ${v} = i; } `; }
          else s += `const i = find(ks, ${k(c)}); if (i < 0) throw noField(W, ${k(c)}); `;
          return s + `${r(a)} = o.v[i]; }`;
        }
        case OP.GETI: return `${r(a)} = getIndex(W, ${r(b)}, ${r(c)});`;
        case OP.HAS: return `${r(a)} = has(W, ${r(b)}, ${r(c)});`;
        case OP.GET: return `${r(a)} = get(W, ${r(b)}, ${r(c & 0xffff)}, ${r(c >> 16)});`;
        case OP.SETI: return `{ const o = ${r(a)}; if (isArray(o)) { const key = ${r(b)}; if (typeof key !== 'number') throw wk(W, 0, 'a list index must be an integer', key); if (key < 0 || key >= o.length) throw range(W, key, o); o[key] = ${r(c)}; } else setKey(W, o, ${r(b)}, ${r(c)}, '[ ] needs a list or a record'); }`;
        case OP.SETF: {
          const key = K[b], pad = key.length + PRICES.lookupPad;
          let s = `{ const o = ${r(a)}; if (!(o instanceof Rec)) throw wk(W, 0, ${str('.' + key + ' needs a record')}, o); const ks = o.k; `;
          s += `const cost = ((32 - clz32(ks.length)) * ${pad}) >> ${PRICES.lookupShift}; if (cost > W.fuel) throw oof(W); W.fuel -= cost; `;
          if (ic) { const v = 'ic' + ics++; s += `let i = ${v}; if (i >= ks.length || ks[i] !== ${k(b)}) { i = find(ks, ${k(b)}); if (i >= 0) ${v} = i; } `; }
          else s += `const i = find(ks, ${k(b)}); `;
          return s + `if (i >= 0) o.v[i] = ${r(c)}; else insert(W, o, -1 - i, ${k(b)}, ${r(c)}); }`;
        }
        case OP.CALL: { const args = []; for (let j = 0; j < p.params[b]; j++) args.push(r(c + j)); return `{ const d = S.d; if (d >= ${DEPTH}) throw deep(); S.d = d + 1; ${r(a)} = f${b}(${args.join(', ')}); S.d = d; }`; }
        case OP.RET: return array ? `{ S.rv = ${r(a)}; return -1; }` : `return ${r(a)};`;
        case OP.LEN: return `{ const x = ${r(b)}; if (isArray(x)) ${r(a)} = x.length; else if (x instanceof Rec) ${r(a)} = x.k.length; else throw wk(W, ${ref}, 'len needs a list or a record', x); }`;
        case OP.LENS: return `{ const x = ${r(b)}; if (isArray(x)) ${r(a)} = x.length; else if (x instanceof Rec) ${r(a)} = x.k.length; else if (typeof x === 'string') ${r(a)} = x.length; else throw wk(W, ${ref}, 'len needs a list, a record or a string', x); }`;
        case OP.PUSH: return `{ const l = ${r(b)}; if (!isArray(l)) throw wk(W, ${ref}, 'push needs a list', l); ${mem(ITEM)} l[l.length] = ${r(c)}; ${r(a)} = null; }`;
        case OP.KEYS: return `${r(a)} = keysOf(W, ${r(b)});`;
        case OP.LIST: return `${r(a)} = listOf(W, ${r(b)}, ${r(c)});`;
        case OP.MIN: return `{ const x = ${r(b)}, y = ${r(c)}; if (typeof x !== 'number' || typeof y !== 'number') throw wk2(W, ${ref}, 'min needs integers', x, y); ${r(a)} = x < y ? x : y; }`;
        case OP.MAX: return `{ const x = ${r(b)}, y = ${r(c)}; if (typeof x !== 'number' || typeof y !== 'number') throw wk2(W, ${ref}, 'max needs integers', x, y); ${r(a)} = x > y ? x : y; }`;
        case OP.ABS: return `{ const x = ${r(b)}; if (typeof x !== 'number') throw wk(W, ${ref}, 'abs needs an integer', x); ${r(a)} = x < 0 ? 0 - x : x; }`;
        case OP.FORPREP: return `{ const i = ${r(a)}, e = ${r(a + 1)}; if (typeof i !== 'number' || typeof e !== 'number') throw wk2(W, 0, 'range needs integers', i, e); if (i >= e) ${go(b)} ${r(a + 2)} = i; }`;
        case OP.FORLOOP: return `{ const i = ${r(a)} + 1; if (i < ${r(a + 1)}) { ${r(a)} = i; ${r(a + 2)} = i; ${jump(label.get(b / WIDTH))} } }`;
        case OP.FORLPREP: return `{ const l = ${r(a)}; if (!isArray(l)) throw wk(W, 0, l instanceof Rec ? 'a for over a record takes two names: for key, value in r' : 'for needs a list, a record or a range', l); const n = l.length; if (n === 0) ${go(b)} ${r(a + 1)} = 0; ${r(a + 2)} = n; ${r(a + 3)} = l[0]; }`;
        case OP.FORLLOOP: return `{ const i = ${r(a + 1)} + 1; if (i < ${r(a + 2)}) { ${r(a + 1)} = i; ${r(a + 3)} = ${r(a)}[i]; ${jump(label.get(b / WIDTH))} } }`;
        case OP.FORRPREP: return `{ const r = ${r(a)}, ks = recLoop(W, r); if (ks === null) ${go(b)} ${r(a + 1)} = ks; ${r(a + 2)} = 0; ${r(a + 3)} = ks[0]; ${r(a + 4)} = r.v[0]; }`;
        case OP.FORRLOOP: return `{ const ks = ${r(a + 1)}, i = ${r(a + 2)} + 1; if (i < ks.length) { const v = recNext(W, ${r(a)}, ks, i); ${r(a + 2)} = i; ${r(a + 3)} = ks[i]; ${r(a + 4)} = v; ${jump(label.get(b / WIDTH))} } }`;
        case OP.READ: return `${r(a)} = W.get(${r(b)});`;
        case OP.WRITE: return `W.put(${r(b)}, ${r(c)}); ${r(a)} = null;`;
        case OP.DELETE: return `W.del(${r(b)}); ${r(a)} = null;`;
        case OP.SCAN: return `${r(a)} = W.scan(${r(b)}, ${r(c & 0xffff)}, ${r(c >> 16)});`;
        case OP.XCALL: return `${r(a)} = xcall(W, ${r(b)}, ${r(c)}, false);`;
        case OP.XTRY: return `${r(a)} = xcall(W, ${r(b)}, ${r(c)}, true);`;
        case OP.FAIL: return `{ const x = ${r(b)}; if (typeof x !== 'string') throw wk(W, 0, 'fail needs a string', x); throw ft(W, 0, R2.failed, x); }`;
        case OP.JOIN: return `${r(a)} = W.join(${r(b)}, ${r(c)});`;
        case OP.SLICE: return `${r(a)} = W.slice(${r(b)}, ${r(c & 0xffff)}, ${r(c >> 16)});`;
        case OP.COMPARE: return `${r(a)} = W.compare(${r(b)}, ${r(c)});`;
        case OP.SORT: return `${r(a)} = W.sort(${r(b)});`;
        case OP.SIGNER: return `${r(a)} = W.signerNow();`;
        case OP.CALLER: return `${r(a)} = W.callerNow();`;
        case OP.ALLOWANCE: return `${r(a)} = W.allowance(${r(b)});`;
        case OP.CONSUME: return `${r(a)} = W.consume(${r(b)}, ${r(c)});`;
        case OP.NUMBERS: return `${r(a)} = W.numbersNow();`;
        case OP.PATH: return `${r(a)} = W.path(${r(b)}, ${r(c)});`;
        default: return extraInstr(op, a, b, c, r, k, ref);
      }
    };
    // the segments: [first, last] instruction of each, a segment at most SEG long
    const segs = [];
    for (let i = first; i <= last;) {
      let j = i;
      while (j < last && j - i + 1 < seg && !ends(code[j * WIDTH], K[code[j * WIDTH + 3]]) && !label.has(j + 1)) j++;
      segs.push([i, j]);
      i = j + 1;
    }
    const size = last - first + 1;
    array = size > big || frame > maxFrame; // a large function keeps its registers in the shared array and is cut into chunks
    // chunks (array mode): runs of segments of at least CHUNK instructions; each starts at a label
    const chunkOf = new Map(); // label -> chunk
    let chunks = [[0, segs.length]];
    if (array) {
      chunks = [];
      let from = 0, count = 0;
      for (let q = 0; q < segs.length; q++) {
        count += segs[q][1] - segs[q][0] + 1;
        if (count >= chunkSize || q === segs.length - 1) { chunks.push([from, q + 1]); from = q + 1; count = 0; }
      }
      for (let c = 0; c < chunks.length; c++) {
        const start = segs[chunks[c][0]][0];
        if (!label.has(start)) label.set(start, label.size);
        const end = segs[chunks[c][1] - 1][1];
        for (let i = start; i <= end; i++) if (label.has(i)) chunkOf.set(label.get(i), c);
      }
    }
    const cold = [];
    for (let c = 0; c < chunks.length; c++) {
      chunk = c; inChunk = array ? chunkOf : null;
      if (array) out.push(`function f${f}_${c}(b, pc) {`);
      else {
        const params = [], locals = [];
        for (let j = 0; j < frame; j++) (j < np ? params : locals).push('r' + j);
        out.push(`function f${f}(${params.join(', ')}) {`);
        if (locals.length) out.push('  let ' + locals.join(', ') + ';');
        out.push('  let pc = 0;');
      }
      out.push('  for (;;) switch (pc) {');
      let dead = false;
      for (let q = chunks[c][0]; q < chunks[c][1]; q++) {
        const [i, j] = segs[q], n = j - i + 1;
        if (label.has(i)) { out.push(`    case ${label.get(i)}:`); dead = false; }
        if (dead) continue;
        if (n === 1) out.push('      if (W.fuel === 0) throw oof(W); W.fuel--;');
        else {
          // the segment the fuel does not hold, out of line: one unit before each instruction, then out of fuel
          const body = [];
          for (let t = i; t < j; t++) body.push('  if (W.fuel === 0) throw oof(W); W.fuel--; ' + instr(t, 0));
          const text = body.join('\n');
          const args = array ? ['b'] : [...new Set(text.match(/\br\d+\b/g) || [])];
          const name = 'c' + colds++;
          cold.push(`function ${name}(${args.join(', ')}) {\n${text}\n  throw oof(W);\n}`);
          out.push(`      if (W.fuel < ${n}) ${name}(${args.join(', ')}); W.fuel -= ${n};`);
        }
        for (let t = i; t <= j; t++) out.push('      ' + instr(t, j - t));
        if (NO_FALL.has(code[j * WIDTH])) dead = true; // what follows runs only from a label
      }
      if (array && !dead && c + 1 < chunks.length) out.push(`      return ${label.get(segs[chunks[c + 1][0]][0])};`);
      out.push('    default: ' + (array ? 'return pc;' : 'throw new Error("box defect: no such label");'), '  }', '}');
    }
    if (array) {
      // the function itself: its frame taken from the shared registers, its chunks run by label
      const table = [];
      for (let l = 0; l < label.size; l++) table.push(`f${f}_${chunkOf.get(l)}`);
      const params = [];
      let fill = '';
      for (let j = 0; j < np; j++) { params.push('a' + j); fill += `G[b + ${j}] = a${j}; `; }
      out.push(`const t${f} = [${table.join(', ')}];`);
      out.push(`function f${f}(${params.join(', ')}) { const b = S.top; S.top = b + ${frame}; if (S.top > S.hw) S.hw = S.top; ${fill}let pc = 0; do { pc = t${f}[pc](b, pc); } while (pc >= 0); S.top = b; const v = S.rv; S.rv = null; return v; }`);
    }
    for (const c of cold) out.push(c);
  }
  const head = ['"use strict";', 'const { S, G, Rec, find, isArray, clz32, wk, wk2, wkEq, ft, ovf, oof, oom, deep, noField, range, insert, setKey, merge, getIndex, has, get, keysOf, listOf, recLoop, recNext, xcall, R, R2, X } = H;', 'let W = null;'];
  for (const i of used) head.push(`const K${i} = ${str(K[i])};`);
  if (ics) { const v = []; for (let i = 0; i < ics; i++) v.push('ic' + i + ' = 0'); head.push('let ' + v.join(', ') + ';'); }
  const table = [];
  for (let f = 0; f < nf; f++) table.push('f' + f);
  const tail = [`const F = [${table.join(', ')}];`, 'const run = function (fn, input, world) { W = world; return F[fn](input); }; run.F = F; return run;'];
  return head.concat(out, tail).join('\n');
}
/** Instructions a later version adds (candidate C's built-ins on this engine): none here. */
let extraInstr = () => { throw new Error('box defect: an instruction the compiler does not have'); };
let extraHost = null;
export function extend(instr, host, terminators) { extraInstr = instr; extraHost = host; for (const op of terminators) TERM.add(op); }

const modules = new WeakMap();
export const stats = { compiled: 0, ms: 0, chars: 0 };
/** The JavaScript function of a compiled program, made once: (fn, input, world) -> the value fn returned. */
export function moduleOf(p, options) {
  let m = modules.get(p);
  if (m === undefined) {
    const t0 = performance.now();
    const text = sourceOf(p, options);
    // the only evaluation of generated text: the compiler's own output, given H and the shapes and nothing else
    m = new Function('H', 'SH', text)(extraHost === null ? { ...H, X: null } : { ...H, X: extraHost }, p.shapes);
    stats.compiled++; stats.ms += performance.now() - t0; stats.chars += text.length;
    modules.set(p, m);
  }
  return m;
}

/** machine.js execute, on the compiled JavaScript: the same arguments, the same answer (but line, always 0). */
const BARE = { fuel: 0, mem: 0, memBudget: 0 };
function clear() { for (let i = 0; i < S.hw; i++) G[i] = null; S.hw = 0; S.rv = null; }
export function makeExecute(options) {
  return function execute(p, input, fuel, memory, memoryBudget, w = null, fn = p.main) {
    const W = w === null ? BARE : w;
    W.fuel = fuel; W.mem = memory; W.memBudget = memoryBudget;
    S.d = 0; S.top = 0;
    try {
      const m = moduleOf(p, options);
      if (w !== null) w.begin(input);
      const value = m(fn, input, W);
      clear();
      return { ending: ENDING.ok, reason: REASON.none, text: '', line: 0, fuelLeft: W.fuel, memory: W.mem, value };
    } catch (e) {
      clear();
      if (!(e instanceof Stop)) throw e; // a defect of the box itself (the host's stack among them): never a result
      return { ending: e.ending, reason: e.reason, text: e.text, line: 0, fuelLeft: e.ending === ENDING.outOfFuel ? 0 : W.fuel, memory: W.mem, value: null };
    }
  };
}
export const execute = makeExecute();
