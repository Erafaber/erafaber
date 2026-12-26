// The machine of Era, versions 1 and 2: a register machine with its own stack of frames. It runs
// a compiled program (compile.js) on one value and counts fuel and memory with the prices of
// prices.js. It never calls itself: a program's calls, and in version 2 its calls of other
// programs, are frames of its own stack (at most LIMITS.depth in all), so the host's stack is
// never reached. The only host code it calls is the store's (state.js, for version 2).

import { LIMITS } from './limits.js';
import { ENDING, REASON, REASON_V2 } from './codes.js';
import { stringFuel, lookupFuel as lookupFuelV1, lookupFuel4, moveFuel, copyFuel, listMemory, recordMemory, stringMemory, whoFuel, PRICES, PRICES_V4 } from './prices.js';
import { Rec, find, Stop, newArray } from './values.js';
import { isArray, Int32, copyArray } from './capture.js';
import { checkDecimals, fcmp, fadd, fsub } from './doubles.js';

const MAX = 9007199254740991;
/**
 * The price of finding a key in a record is the running program's own version's (Era version 4 charges long keys
 * more: prices.js PRICES_V4): set when a run starts and whenever the program running changes (a call between programs,
 * its return, an attempt's fault unwound), so a program of version 1 to 3 costs what it cost, whoever calls it.
 */
let lookupFuel = lookupFuelV1;
const lookupOf = (parts) => (parts.version >= 4 ? lookupFuel4 : lookupFuelV1);
/** Era version 4: fuel of fcmp, of fadd and fsub, and the memory of the new decimal fadd and fsub make. */
const FCMP_FUEL = PRICES_V4.fcmp, FADD_FUEL = PRICES_V4.fadd, DECIMAL_MEM = listMemory(2);

// One register file and one return stack for every run: a run never reads a register it did not
// write (the compiler's scopes make sure of it), and the registers a run used are cleared after it.
const SIZE = (LIMITS.depth + 2) * LIMITS.slots;
const R = [];
for (let i = 0; i < SIZE; i++) R[i] = null;
const retPc = new Int32(LIMITS.depth + 1), retBase = new Int32(LIMITS.depth + 1), retDst = new Int32(LIMITS.depth + 1);
/** At the depth of a call between programs: the caller's program (version 2). */
const retParts = [];
for (let i = 0; i <= LIMITS.depth; i++) retParts[i] = null;
/** Registers of a frame: a called program's frame starts this far above its caller's. */
const SLOTS = LIMITS.slots;

const kindName = (v) => (v === null ? 'null' : typeof v === 'number' ? 'an integer' : typeof v === 'string' ? 'a string'
  : typeof v === 'boolean' ? 'a boolean' : isArray(v) ? 'a list' : 'a record');
const wrongKind = (what, v) => new Stop(ENDING.fault, REASON.wrongKind, what + ', found ' + kindName(v));
const fault = (reason, text) => new Stop(ENDING.fault, reason, text);
const OVERFLOW = 'integer overflow: the result is outside -9007199254740991 .. 9007199254740991';
const EQ_KINDS = '== and != compare integers, strings, booleans and null';
const CMP_KINDS = '< <= > >= need integers';
const BOOL_KINDS = 'and / or need booleans';
const DEPTH = LIMITS.depth, ITEM = PRICES.item, FIELD = PRICES.field;
/** Strings shorter than this compare with no extra fuel (stringFuel is 0 for them). */
const STRING_FREE = 1 << PRICES.stringShift;

/** Fuel and memory of the 64 characters of a lot, and of the record that has it. */
const LOT_FUEL = whoFuel(64) - whoFuel(0), LOT_MEM = recordMemory(5) + stringMemory(64) - recordMemory(4);
/** stamp() of a message whose receiver's inbox says `draw` (chain version 8, messages.js lotOf): its `draw` beside the rest. s: what stampNow gave, which says the sender of the message being applied alone. */
function lotted(w, s) {
  const d = w.stamp === null || s.v[1] === null ? undefined : w.stamp.draw;
  if (d === undefined) return s;
  w.charge(LOT_FUEL); w.alloc(LOT_MEM);
  const k = newArray(5), v = newArray(5);
  k[0] = 'block'; k[1] = 'draw'; k[2] = 'from'; k[3] = 'number'; k[4] = 'payer'; v[0] = s.v[0]; v[1] = d; v[2] = s.v[1]; v[3] = s.v[2]; v[4] = s.v[3];
  return new Rec(k, v);
}

/**
 * Runs program p (the parts compileSource returned) on the box value `input`.
 * fuel: units left before the run (the input's copy already charged); memory: units used so far;
 * memoryBudget: the most memory the run may use. w: the run's World (state.js) for version 2,
 * null for version 1; fn: the function to start in (the entry the host chose; main when absent).
 * Returns {ending, reason, text, line, fuelLeft, memory, value}: value is set when ending is ok.
 */
export function execute(p, input, fuel, memory, memoryBudget, w = null, fn = p.main) {
  let cur = p, code = p.code, K = p.K, shapes = p.shapes, entries = p.entries, frames = p.frames;
  let mem = memory, pc = entries[fn], base = 0, depth = 0, hw = frames[fn];
  // the depth at which a RET returns to another program (version 2), -1 when none
  let boundary = -1, inWorld = false, pending = null;
  // Era version 6: what fuel() adds to what is left, when the host gives a run less than its limit (World.shown); 0 before
  const shown = w === null ? 0 : w.shown;
  lookupFuel = lookupOf(p);
  R[0] = input;
  for (;;) {
  try {
    if (w !== null) {
      inWorld = true; w.fuel = fuel; w.mem = mem; w.memBudget = memoryBudget;
      if (pending === null) w.begin(input);
      else { // a fault inside attempt(): back to its caller, which gets {ending, ok: false, reason}
        const e = pending;
        pending = null;
        const d = w.unwind(e.reason);
        depth = d; pc = retPc[d]; base = retBase[d];
        cur = retParts[d]; code = cur.code; K = cur.K; shapes = cur.shapes; entries = cur.entries; frames = cur.frames;
        lookupFuel = lookupOf(cur);
        R[base + retDst[d]] = w.unwound;
        boundary = w.boundary();
      }
      fuel = w.fuel; mem = w.mem; inWorld = false;
    }
    for (;;) {
      if (fuel === 0) throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel');
      fuel--;
      const a = code[pc + 1], b = code[pc + 2], c = code[pc + 3];
      // The cases are the numbers of opcodes.js, written out so that the switch is a jump table.
      switch (code[pc]) {
        case 0: R[base + a] = R[base + b]; break; // MOVE
        case 1: R[base + a] = K[b]; break; // LOADK
        case 2: { // ADD
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('+ needs integers', typeof x !== 'number' ? x : y);
          const r = x + y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r; break;
        }
        case 7: { // ADDK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('+ needs integers', typeof x !== 'number' ? x : y);
          const r = x + y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r; break;
        }
        case 3: { // SUB
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('- needs integers', typeof x !== 'number' ? x : y);
          const r = x - y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r; break;
        }
        case 8: { // SUBK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('- needs integers', typeof x !== 'number' ? x : y);
          const r = x - y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r; break;
        }
        case 4: { // MUL
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('* needs integers', typeof x !== 'number' ? x : y);
          const r = x * y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r + 0; break; // + 0 turns -0 into 0
        }
        case 9: { // MULK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('* needs integers', typeof x !== 'number' ? x : y);
          const r = x * y;
          if (r > MAX || r < -MAX) throw fault(REASON.overflow, OVERFLOW);
          R[base + a] = r + 0; break; // + 0 turns -0 into 0
        }
        case 5: { // DIV
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('/ needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw fault(REASON.divisionByZero, 'division by zero');
          R[base + a] = (x - x % y) / y + 0; break; // exact: x % y is exact and the rest divides evenly
        }
        case 10: { // DIVK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('/ needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw fault(REASON.divisionByZero, 'division by zero');
          R[base + a] = (x - x % y) / y + 0; break; // exact: x % y is exact and the rest divides evenly
        }
        case 6: { // MOD
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('% needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw fault(REASON.divisionByZero, 'division by zero');
          R[base + a] = x % y + 0; break;
        }
        case 11: { // MODK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('% needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw fault(REASON.divisionByZero, 'division by zero');
          R[base + a] = x % y + 0; break;
        }
        case 12: { // NEG
          const x = R[base + b];
          if (typeof x !== 'number') throw wrongKind('- needs an integer', x);
          R[base + a] = 0 - x; break;
        }
        case 13: { // NOT
          const x = R[base + b];
          if (typeof x !== 'boolean') throw wrongKind('not needs a boolean', x);
          R[base + a] = !x; break;
        }
        case 14: { // EQ
          const x = R[base + b], y = R[base + c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          R[base + a] = same; break;
        }
        case 15: { // NE
          const x = R[base + b], y = R[base + c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          R[base + a] = !same; break;
        }
        case 20: { // EQK
          const x = R[base + b], y = K[c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          R[base + a] = same; break;
        }
        case 21: { // NEK
          const x = R[base + b], y = K[c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          R[base + a] = !same; break;
        }
        case 29: { // JEQ
          const x = R[base + b], y = R[base + c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          if (same) { pc = a; continue; } break;
        }
        case 30: { // JNE
          const x = R[base + b], y = R[base + c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          if (!same) { pc = a; continue; } break;
        }
        case 35: { // JEQK
          const x = R[base + b], y = K[c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          if (same) { pc = a; continue; } break;
        }
        case 36: { // JNEK
          const x = R[base + b], y = K[c];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw wrongKind(EQ_KINDS, typeof x === 'object' && x !== null ? x : y);
          if (typeof x === 'string' && typeof y === 'string' && x.length === y.length && x.length >= STRING_FREE) {
            const cost = stringFuel(x.length);
            if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
            fuel -= cost;
          }
          const same = x === y;
          if (!same) { pc = a; continue; } break;
        }
        case 16: { // LT
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x < y; break;
        }
        case 22: { // LTK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x < y; break;
        }
        case 31: { // JLT
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x < y) { pc = a; continue; } break;
        }
        case 37: { // JLTK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x < y) { pc = a; continue; } break;
        }
        case 17: { // LE
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x <= y; break;
        }
        case 23: { // LEK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x <= y; break;
        }
        case 32: { // JLE
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x <= y) { pc = a; continue; } break;
        }
        case 38: { // JLEK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x <= y) { pc = a; continue; } break;
        }
        case 18: { // GT
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x > y; break;
        }
        case 24: { // GTK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x > y; break;
        }
        case 33: { // JGT
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x > y) { pc = a; continue; } break;
        }
        case 39: { // JGTK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x > y) { pc = a; continue; } break;
        }
        case 19: { // GE
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x >= y; break;
        }
        case 25: { // GEK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          R[base + a] = x >= y; break;
        }
        case 34: { // JGE
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x >= y) { pc = a; continue; } break;
        }
        case 40: { // JGEK
          const x = R[base + b], y = K[c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind(CMP_KINDS, typeof x !== 'number' ? x : y);
          if (x >= y) { pc = a; continue; } break;
        }
        case 26: pc = a; continue; // JMP
        case 27: { // JT
          const x = R[base + b];
          if (x === true) { pc = a; continue; }
          if (x !== false) throw wrongKind('a condition must be a boolean', x);
          break;
        }
        case 28: { // JF
          const x = R[base + b];
          if (x === false) { pc = a; continue; }
          if (x !== true) throw wrongKind('a condition must be a boolean', x);
          break;
        }
        case 41: { // JFV
          const x = R[base + b];
          if (x === false) { pc = a; continue; }
          if (x !== true) throw wrongKind(BOOL_KINDS, x);
          break;
        }
        case 42: { // JTV
          const x = R[base + b];
          if (x === true) { pc = a; continue; }
          if (x !== false) throw wrongKind(BOOL_KINDS, x);
          break;
        }
        case 43: { // CHKB
          const x = R[base + a];
          if (typeof x !== 'boolean') throw wrongKind(BOOL_KINDS, x);
          break;
        }
        case 44: { // MKLIST
          mem += listMemory(c);
          if (mem > memoryBudget) { mem -= listMemory(c); throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          const l = newArray(c);
          for (let i = 0; i < c; i++) l[i] = R[base + b + i];
          R[base + a] = l; break;
        }
        case 67: { // APPEND
          mem += c * ITEM;
          if (mem > memoryBudget) { mem -= c * ITEM; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          const l = R[base + a], at = l.length;
          for (let i = 0; i < c; i++) l[at + i] = R[base + b + i];
          break;
        }
        case 45: { // MKREC
          const s = shapes[c], n = s.keys.length;
          mem += recordMemory(n);
          if (mem > memoryBudget) { mem -= recordMemory(n); throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          const k = newArray(n), v = newArray(n);
          for (let i = 0; i < n; i++) { k[i] = s.keys[i]; v[i] = R[base + b + s.order[i]]; }
          R[base + a] = new Rec(k, v); break;
        }
        case 68: { // MERGE: the later fields of a literal, none of them in the record yet
          const s = shapes[c], m = s.keys.length, r = R[base + a], n = r.k.length;
          const cost = copyFuel(n + m);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          mem += m * FIELD;
          if (mem > memoryBudget) { mem -= m * FIELD; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          // the interleaving was fixed by the compiler (the record holds exactly the earlier chunks)
          const merge = s.merge, t = n + m, k = newArray(t), v = newArray(t), ok = r.k, ov = r.v;
          let i = 0;
          for (let o = 0; o < t; o++) {
            const j = merge[o];
            if (j < 0) { k[o] = ok[i]; v[o] = ov[i]; i++; } else { k[o] = s.keys[j]; v[o] = R[base + b + s.order[j]]; }
          }
          r.k = k; r.v = v; break;
        }
        case 46: { // GETF
          const o = R[base + b], key = K[c];
          if (!(o instanceof Rec)) throw wrongKind('.' + key + ' needs a record', o);
          const cost = lookupFuel(o.k.length, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          const i = find(o.k, key);
          if (i < 0) throw fault(REASON.noField, "no field '" + key + "'");
          R[base + a] = o.v[i]; break;
        }
        case 47: { // GETI
          const o = R[base + b], key = R[base + c];
          if (isArray(o)) {
            if (typeof key !== 'number') throw wrongKind('a list index must be an integer', key);
            if (key < 0 || key >= o.length) throw fault(REASON.indexRange, 'index ' + key + ' is outside 0 .. ' + (o.length - 1));
            R[base + a] = o[key]; break;
          }
          if (!(o instanceof Rec)) throw wrongKind('[ ] needs a list or a record', o);
          if (typeof key !== 'string') throw wrongKind('a record key must be a string', key);
          const cost = lookupFuel(o.k.length, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          const i = find(o.k, key);
          if (i < 0) throw fault(REASON.noField, "no field '" + key + "'");
          R[base + a] = o.v[i]; break;
        }
        case 54: { // HAS
          const o = R[base + b], key = R[base + c];
          if (!(o instanceof Rec)) throw wrongKind('has needs a record', o);
          if (typeof key !== 'string') throw wrongKind('a record key must be a string', key);
          const cost = lookupFuel(o.k.length, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          R[base + a] = find(o.k, key) >= 0; break;
        }
        case 55: { // GET
          const o = R[base + b], key = R[base + (c & 0xffff)];
          if (!(o instanceof Rec)) throw wrongKind('get needs a record', o);
          if (typeof key !== 'string') throw wrongKind('a record key must be a string', key);
          const cost = lookupFuel(o.k.length, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          const i = find(o.k, key);
          R[base + a] = i >= 0 ? o.v[i] : R[base + (c >> 16)]; break;
        }
        case 49: { // SETI on a list; on a record it goes on as SETF
          const o = R[base + a];
          if (isArray(o)) {
            const key = R[base + b];
            if (typeof key !== 'number') throw wrongKind('a list index must be an integer', key);
            if (key < 0 || key >= o.length) throw fault(REASON.indexRange, 'index ' + key + ' is outside 0 .. ' + (o.length - 1));
            o[key] = R[base + c]; break;
          }
        }
        // falls through
        case 48: { // SETF, and SETI on a record
          const field = code[pc] === 48;
          const o = R[base + a], key = field ? K[b] : R[base + b], v = R[base + c];
          if (!(o instanceof Rec)) throw wrongKind(field ? '.' + key + ' needs a record' : '[ ] needs a list or a record', o);
          if (typeof key !== 'string') throw wrongKind('a record key must be a string', key);
          const ks = o.k, n = ks.length;
          const cost = lookupFuel(n, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          const i = find(ks, key);
          if (i >= 0) { o.v[i] = v; break; }
          const at = -1 - i;
          const moved = moveFuel(n - at);
          if (moved > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= moved;
          mem += FIELD;
          if (mem > memoryBudget) { mem -= FIELD; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          const vs = o.v;
          for (let j = n; j > at; j--) { ks[j] = ks[j - 1]; vs[j] = vs[j - 1]; }
          ks[at] = key; vs[at] = v; break;
        }
        case 50: { // CALL
          if (depth >= DEPTH) throw new Stop(ENDING.tooDeep, REASON.none, 'more than ' + DEPTH + ' calls inside one another');
          retPc[depth] = pc + 4; retBase[depth] = base; retDst[depth] = a;
          depth++;
          base += c;
          pc = entries[b];
          const end = base + frames[b];
          if (end > hw) hw = end;
          continue;
        }
        case 51: { // RET
          const v = R[base + a];
          if (depth === 0) {
            for (let i = 0; i < hw; i++) R[i] = null;
            if (w !== null) for (let i = 0; i <= DEPTH; i++) retParts[i] = null;
            return { ending: ENDING.ok, reason: REASON.none, text: '', line: 0, fuelLeft: fuel, memory: mem, value: v };
          }
          if (depth - 1 === boundary) { // back to the program that called this one
            inWorld = true; w.fuel = fuel; w.mem = mem;
            const out = w.leave(v);
            fuel = w.fuel; mem = w.mem; inWorld = false;
            depth--;
            pc = retPc[depth]; base = retBase[depth];
            cur = retParts[depth]; code = cur.code; K = cur.K; shapes = cur.shapes; entries = cur.entries; frames = cur.frames;
            lookupFuel = lookupOf(cur);
            retParts[depth] = null;
            boundary = w.boundary();
            R[base + retDst[depth]] = out;
            continue;
          }
          depth--;
          pc = retPc[depth]; base = retBase[depth];
          R[base + retDst[depth]] = v;
          continue;
        }
        case 52: { // LEN
          const x = R[base + b];
          if (isArray(x)) R[base + a] = x.length;
          else if (x instanceof Rec) R[base + a] = x.k.length;
          else throw wrongKind('len needs a list or a record', x);
          break;
        }
        case 53: { // PUSH
          const l = R[base + b];
          if (!isArray(l)) throw wrongKind('push needs a list', l);
          mem += ITEM;
          if (mem > memoryBudget) { mem -= ITEM; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          l[l.length] = R[base + c];
          R[base + a] = null; break;
        }
        case 56: { // KEYS
          const r = R[base + b];
          if (!(r instanceof Rec)) throw wrongKind('keys needs a record', r);
          const n = r.k.length;
          const cost = copyFuel(n);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          mem += listMemory(n);
          if (mem > memoryBudget) { mem -= listMemory(n); throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          R[base + a] = copyArray(r.k); break;
        }
        case 57: { // LIST
          const n = R[base + b], v = R[base + c];
          if (typeof n !== 'number') throw wrongKind('list(n, v) needs an integer n', n);
          if (n < 0) throw fault(REASON.badArgument, 'list(n, v) needs n of 0 or more');
          if (typeof v === 'object' && v !== null) throw fault(REASON.badArgument, 'list(n, v): v must be an integer, a string, a boolean or null');
          const cost = copyFuel(n);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          mem += listMemory(n);
          if (mem > memoryBudget) { mem -= listMemory(n); throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          const l = newArray(n);
          for (let i = 0; i < n; i++) l[i] = v;
          R[base + a] = l; break;
        }
        case 58: { // MIN
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('min needs integers', typeof x !== 'number' ? x : y);
          R[base + a] = x < y ? x : y; break;
        }
        case 59: { // MAX
          const x = R[base + b], y = R[base + c];
          if (typeof x !== 'number' || typeof y !== 'number') throw wrongKind('max needs integers', typeof x !== 'number' ? x : y);
          R[base + a] = x > y ? x : y; break;
        }
        case 60: { // ABS
          const x = R[base + b];
          if (typeof x !== 'number') throw wrongKind('abs needs an integer', x);
          R[base + a] = x < 0 ? 0 - x : x; break;
        }
        case 61: { // FORPREP
          const i = R[base + a], e = R[base + a + 1];
          if (typeof i !== 'number' || typeof e !== 'number') throw wrongKind('range needs integers', typeof i !== 'number' ? i : e);
          if (i >= e) { pc = b; continue; }
          R[base + a + 2] = i; break;
        }
        case 62: { // FORLOOP
          const i = R[base + a] + 1;
          if (i < R[base + a + 1]) { R[base + a] = i; R[base + a + 2] = i; pc = b; continue; }
          break;
        }
        case 63: { // FORLPREP
          const l = R[base + a];
          if (!isArray(l)) throw wrongKind(l instanceof Rec ? 'a for over a record takes two names: for key, value in r' : 'for needs a list, a record or a range', l);
          const n = l.length;
          if (n === 0) { pc = b; continue; }
          R[base + a + 1] = 0; R[base + a + 2] = n; R[base + a + 3] = l[0]; break;
        }
        case 64: { // FORLLOOP
          const i = R[base + a + 1] + 1;
          if (i < R[base + a + 2]) { R[base + a + 1] = i; R[base + a + 3] = R[base + a][i]; pc = b; continue; }
          break;
        }
        case 65: { // FORRPREP
          const r = R[base + a];
          if (!(r instanceof Rec)) throw wrongKind(isArray(r) ? 'a for over a list takes one name: for x in l' : 'for needs a list, a record or a range', r);
          const n = r.k.length;
          const cost = copyFuel(n);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
          mem += listMemory(n);
          if (mem > memoryBudget) { mem -= listMemory(n); throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          if (n === 0) { pc = b; continue; }
          const ks = copyArray(r.k);
          R[base + a + 1] = ks; R[base + a + 2] = 0; R[base + a + 3] = ks[0]; R[base + a + 4] = r.v[0]; break;
        }
        case 66: { // FORRLOOP
          const ks = R[base + a + 1], i = R[base + a + 2] + 1;
          if (i < ks.length) {
            const r = R[base + a], key = ks[i], n = r.k.length;
            const cost = lookupFuel(n, key.length);
          if (cost > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= cost;
            R[base + a + 2] = i; R[base + a + 3] = key;
            R[base + a + 4] = r.v[n === ks.length ? i : find(r.k, key)]; // no field is ever removed
            pc = b; continue;
          }
          break;
        }
        // ---- Era version 2: the store, calls between programs, text and sort (state.js)
        case 69: { // READ
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.get(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 70: { // WRITE
          inWorld = true; w.fuel = fuel; w.mem = mem;
          w.put(R[base + b], R[base + c]);
          fuel = w.fuel; mem = w.mem; inWorld = false;
          R[base + a] = null; break;
        }
        case 71: { // DELETE
          inWorld = true; w.fuel = fuel; w.mem = mem;
          w.del(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false;
          R[base + a] = null; break;
        }
        case 72: { // SCAN
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.scan(R[base + b], R[base + (c & 0xffff)], R[base + (c >> 16)]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 73: case 74: { // XCALL, XTRY: another program, in a frame above this one
          if (depth >= DEPTH) throw new Stop(ENDING.tooDeep, REASON.none, 'more than ' + DEPTH + ' calls inside one another');
          inWorld = true; w.fuel = fuel; w.mem = mem;
          w.enter(R[base + b], R[base + c], code[pc] === 74, depth);
          fuel = w.fuel; mem = w.mem; inWorld = false;
          if (w.calleeParts === null) { R[base + a] = w.unwound; w.unwound = null; break; } // attempt() of a call that could not be made
          retPc[depth] = pc + 4; retBase[depth] = base; retDst[depth] = a; retParts[depth] = cur;
          boundary = depth;
          depth++;
          base += SLOTS;
          cur = w.calleeParts; code = cur.code; K = cur.K; shapes = cur.shapes; entries = cur.entries; frames = cur.frames;
          lookupFuel = lookupOf(cur);
          pc = entries[w.calleeFn];
          const end = base + frames[w.calleeFn];
          if (end > hw) hw = end;
          R[base] = w.calleeInput;
          w.calleeParts = null; w.calleeInput = null;
          continue;
        }
        case 75: { // FAIL
          const x = R[base + b];
          if (typeof x !== 'string') throw wrongKind('fail needs a string', x);
          throw fault(REASON_V2.failed, x);
        }
        case 76: { // LENS
          const x = R[base + b];
          if (isArray(x)) R[base + a] = x.length;
          else if (x instanceof Rec) R[base + a] = x.k.length;
          else if (typeof x === 'string') R[base + a] = x.length;
          else throw wrongKind('len needs a list, a record or a string', x);
          break;
        }
        case 77: { // JOIN
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.join(R[base + b], R[base + c]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 78: { // SLICE
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.slice(R[base + b], R[base + (c & 0xffff)], R[base + (c >> 16)]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 79: { // COMPARE
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.compare(R[base + b], R[base + c]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 80: { // SORT
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.sort(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 81: case 82: { // SIGNER, CALLER
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = code[pc] === 81 ? w.signerNow() : w.callerNow();
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 83: { // ALLOWANCE
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.allowance(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 84: { // CONSUME
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.consume(R[base + b], R[base + c]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 85: { // NUMBERS
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.numbersNow();
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 86: { // PATH (Era version 3)
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.path(R[base + b], R[base + c]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        // ---- Era version 4: the fuel left, the decimals (doubles.js)
        case 87: R[base + a] = fuel + shown; break; // FUEL: what the run has left of its limit, this instruction's unit paid
        case 88: { // FCMP
          const x = R[base + b], y = R[base + c];
          checkDecimals(x, y, 'fcmp');
          if (FCMP_FUEL > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= FCMP_FUEL;
          R[base + a] = fcmp(x, y); break;
        }
        case 89: case 90: { // FADD, FSUB
          const x = R[base + b], y = R[base + c], plus = code[pc] === 89;
          checkDecimals(x, y, plus ? 'fadd' : 'fsub');
          if (FADD_FUEL > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= FADD_FUEL;
          mem += DECIMAL_MEM;
          if (mem > memoryBudget) { mem -= DECIMAL_MEM; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          R[base + a] = plus ? fadd(x, y) : fsub(x, y); break;
        }
        // ---- Era version 5: the program's own name, a key that is there, messages between programs (state.js)
        case 91: { // SELF
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.selfNow();
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 92: { // EXISTS
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.exists(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 93: { // SEND
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.send(R[base + b], R[base + (c & 0xffff)], R[base + (c >> 16)]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 94: { // SENT
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = w.sentNow(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 95: { // STAMP
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = lotted(w, w.stampNow());
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        // ---- Era version 6: live links between programs, the block's number (state.js)
        case 96: case 97: case 98: { // LINK, UNLINK, LINKED
          inWorld = true; w.fuel = fuel; w.mem = mem;
          R[base + a] = code[pc] === 96 ? w.ask(R[base + b]) : code[pc] === 97 ? w.unlink(R[base + b]) : w.linkedNow(R[base + b]);
          fuel = w.fuel; mem = w.mem; inWorld = false; break;
        }
        case 99: R[base + a] = w.height; break; // HEIGHT
        default: throw new Error('box defect: an instruction the machine does not have');
      }
      pc += 4;
    }
  } catch (e) {
    if (inWorld) { fuel = w.fuel; mem = w.mem; inWorld = false; }
    if (e instanceof Stop && e.ending === ENDING.fault && w !== null && w.recoverable) { pending = e; continue; }
    for (let i = 0; i < hw; i++) R[i] = null;
    if (w !== null) for (let i = 0; i <= DEPTH; i++) retParts[i] = null;
    if (!(e instanceof Stop)) throw e; // a defect of the box itself: never a result
    return { ending: e.ending, reason: e.reason, text: e.text, line: cur.lines[pc >> 2], fuelLeft: e.ending === ENDING.outOfFuel ? 0 : fuel, memory: mem, value: null };
  }
  }
}
