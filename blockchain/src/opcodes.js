// The instructions of the machine, Era versions 1 and 2: a register machine. Every instruction is four
// 32-bit words, [op, a, b, c]; registers are slots of the current function's frame; K is the
// program's table of constants; jump targets are word positions in the code. One instruction is
// one unit of fuel (prices.js). The compiler (compile.js) decides which instructions a program
// is made of, so the compiler is part of the consensus: fuel counts follow from it.

export const OP = Object.freeze({
  MOVE: 0, // R[a] = R[b]
  LOADK: 1, // R[a] = K[b]
  ADD: 2, SUB: 3, MUL: 4, DIV: 5, MOD: 6, // R[a] = R[b] op R[c]
  ADDK: 7, SUBK: 8, MULK: 9, DIVK: 10, MODK: 11, // R[a] = R[b] op K[c], K[c] an integer
  NEG: 12, // R[a] = -R[b]
  NOT: 13, // R[a] = not R[b]
  EQ: 14, NE: 15, LT: 16, LE: 17, GT: 18, GE: 19, // R[a] = R[b] op R[c]
  EQK: 20, NEK: 21, LTK: 22, LEK: 23, GTK: 24, GEK: 25, // R[a] = R[b] op K[c]
  JMP: 26, // jump to a
  JT: 27, JF: 28, // jump to a if R[b] is true (false); a fault if R[b] is not a boolean
  JEQ: 29, JNE: 30, JLT: 31, JLE: 32, JGT: 33, JGE: 34, // jump to a if R[b] op R[c]
  JEQK: 35, JNEK: 36, JLTK: 37, JLEK: 38, JGTK: 39, JGEK: 40, // jump to a if R[b] op K[c]
  JFV: 41, // `and`: jump to a if R[b] is false, keeping it; a fault if not a boolean
  JTV: 42, // `or`: jump to a if R[b] is true, keeping it; a fault if not a boolean
  CHKB: 43, // a fault if R[a] is not a boolean
  MKLIST: 44, // R[a] = [R[b], ... R[b + c - 1]]
  MKREC: 45, // R[a] = the record of shape c (sorted keys) with the values R[b] ... in source order
  GETF: 46, // R[a] = R[b].K[c]
  GETI: 47, // R[a] = R[b][R[c]]
  SETF: 48, // R[a].K[b] = R[c]
  SETI: 49, // R[a][R[b]] = R[c]
  CALL: 50, // R[a] = function b, its frame starting at register c (the arguments are there)
  RET: 51, // return R[a]
  LEN: 52, // R[a] = len(R[b])
  PUSH: 53, // push(R[b], R[c]); R[a] = null
  HAS: 54, // R[a] = has(R[b], R[c])
  GET: 55, // R[a] = get(R[b], R[c & 0xffff], R[c >> 16])
  KEYS: 56, // R[a] = keys(R[b])
  LIST: 57, // R[a] = list(R[b], R[c])
  MIN: 58, MAX: 59, // R[a] = min (max) of R[b], R[c]
  ABS: 60, // R[a] = abs(R[b])
  FORPREP: 61, // range loop: counter a, end a+1, variable a+2; exit to b if a >= a+1
  FORLOOP: 62, // counter + 1; back to b while below the end
  FORLPREP: 63, // list loop: list a, counter a+1, end a+2, variable a+3; exit to b if empty
  FORLLOOP: 64, // next element; back to b while any is left
  FORRPREP: 65, // record loop: record a, keys a+1, counter a+2, key a+3, value a+4; exit to b if empty
  FORRLOOP: 66, // next key and its value; back to b while any is left
  APPEND: 67, // a list literal of more than CHUNK elements: R[a] gets R[b] ... R[b + c - 1] at its end
  MERGE: 68, // a record literal of more than CHUNK fields: R[a] gets the fields of shape c, values from R[b]
  // Era version 2 only (the version 1 compiler never makes them)
  READ: 69, // R[a] = read(R[b])
  WRITE: 70, // write(R[b], R[c]); R[a] = null
  DELETE: 71, // delete(R[b]); R[a] = null
  SCAN: 72, // R[a] = scan(R[b], R[c & 0xffff], R[c >> 16])
  XCALL: 73, // R[a] = call(R[b], R[c]): another program
  XTRY: 74, // R[a] = attempt(R[b], R[c]): another program, its fault given back as a value
  FAIL: 75, // fail(R[b]): the run ends a fault, reason failed
  LENS: 76, // R[a] = len(R[b]): a list, a record or a string
  JOIN: 77, // R[a] = join(R[b], R[c])
  SLICE: 78, // R[a] = slice(R[b], R[c & 0xffff], R[c >> 16])
  COMPARE: 79, // R[a] = compare(R[b], R[c])
  SORT: 80, // R[a] = sort(R[b])
  SIGNER: 81, // R[a] = signer(): the participant who signed the order (null when none)
  CALLER: 82, // R[a] = caller(): the signer, or the name of the program that called this one
  ALLOWANCE: 83, // R[a] = allowance(R[b]): what is left of the thing the signer allowed this program
  CONSUME: 84, // R[a] = consume(R[b], R[c]): takes R[c] of that allowance (a fault when more is asked)
  NUMBERS: 85, // R[a] = numbers(): a new record of the numbers approved for the program running now ({} when none)
  // Era version 3 only (the compilers of versions 1 and 2 never make it)
  PATH: 86, // R[a] = path(R[b], R[c]): a path searched on a grid of the store (paths.js)
  // Era version 4 only (the compilers of versions 1 to 3 never make them)
  FUEL: 87, // R[a] = fuel(): the fuel the run has left, this instruction paid
  FCMP: 88, // R[a] = fcmp(R[b], R[c]): -1, 0 or 1 of two decimals [m, k] (doubles.js)
  FADD: 89, // R[a] = fadd(R[b], R[c]): a new decimal, the sum rounded as IEEE 754 rounds it
  FSUB: 90, // R[a] = fsub(R[b], R[c]): a new decimal, max(0, R[b] - R[c]) rounded as IEEE 754 rounds it
  // Era version 5 only (the compilers of versions 1 to 4 never make them)
  SELF: 91, // R[a] = self(): the full name of the program running now (null when it has none)
  EXISTS: 92, // R[a] = exists(R[b]): is the key there, whatever kind of value it holds
  SEND: 93, // R[a] = send(R[b], R[c & 0xffff], R[c >> 16]): a message to a program; its number
  SENT: 94, // R[a] = sent(R[b]): what became of the program's message of that number ({reason, state}, or null)
  STAMP: 95, // R[a] = stamp(): the chain's stamp of the message being applied ({block, from, number, payer}, or null)
  // Era version 6 only (the compilers of versions 1 to 5 never make them)
  LINK: 96, // R[a] = link(R[b]): asks a program for a live link; the ask's number
  UNLINK: 97, // R[a] = unlink(R[b]): closes the link with a program, or takes back the ask; its number
  LINKED: 98, // R[a] = linked(R[b]): the link with a program as the block began ("none", "asked", "waits" or "stands")
  HEIGHT: 99, // R[a] = height(): the number of the block the run is part of
});

/** Elements or fields of a literal made by one instruction (MKLIST, MKREC, APPEND, MERGE). */
export const CHUNK = 32;

export const OP_NAMES = Object.freeze(Object.keys(OP).sort((x, y) => OP[x] - OP[y]));
export const WIDTH = 4; // words per instruction
