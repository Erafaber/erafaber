// The compiler of Era, versions 1 and 2: source text -> tokens -> a tree -> instructions of the
// register machine (opcodes.js). Version 2 has the built-ins of the store, of calls between
// programs, of text and of sort, and entries beside main (`entry fn`, `view fn`); a version 1
// program compiles to exactly the instructions it compiled to before version 2 existed. The compiler is consensus code: which instructions it makes decides the
// fuel of every run. It recurses on the host's stack only as deep as the source nests, and the
// source may nest at most LIMITS.nesting levels, so it never reaches the host's limit. Every
// mistake of a source is a refusal with a reason code (codes.js); the reader's text and the line
// travel beside it.

import { LIMITS } from './limits.js';
import { REASON } from './codes.js';
import { OP, CHUNK, WIDTH } from './opcodes.js';
import { charCodeAt, sliceText, joinParts, Int32, freeze, dict } from './capture.js';

/** Appends x to the array a (no host method: a page cannot change what it does). */
const add = (a, x) => { a[a.length] = x; };
/** Removes the last element of the array a. */
const drop = (a) => { a.length = a.length - 1; };
/** A copy of an array of integers as an Int32Array. */
const ints = (a) => { const out = new Int32(a.length); for (let i = 0; i < a.length; i++) out[i] = a[i]; return out; };

const MAX = 9007199254740991;

export class CompileError {
  constructor(reason, text, line) { this.reason = reason; this.text = text; this.line = line; }
}

const KEYWORDS = dict();
for (const w of ['fn', 'let', 'if', 'else', 'while', 'for', 'in', 'range', 'return', 'break', 'continue',
  'and', 'or', 'not', 'true', 'false', 'null']) KEYWORDS[w] = true;
/** The nine built-ins of version 1: name -> [instruction, number of arguments]. */
const BUILTINS = dict();
BUILTINS.len = [OP.LEN, 1]; BUILTINS.push = [OP.PUSH, 2]; BUILTINS.has = [OP.HAS, 2];
BUILTINS.get = [OP.GET, 3]; BUILTINS.keys = [OP.KEYS, 1]; BUILTINS.list = [OP.LIST, 2];
BUILTINS.min = [OP.MIN, 2]; BUILTINS.max = [OP.MAX, 2]; BUILTINS.abs = [OP.ABS, 1];
/** The built-ins of version 2: those of version 1 (len also of a string) and sixteen more. */
const BUILTINS_V2 = dict();
for (const k of ['push', 'has', 'get', 'keys', 'list', 'min', 'max', 'abs']) BUILTINS_V2[k] = BUILTINS[k];
BUILTINS_V2.len = [OP.LENS, 1];
BUILTINS_V2.read = [OP.READ, 1]; BUILTINS_V2.write = [OP.WRITE, 2]; BUILTINS_V2.delete = [OP.DELETE, 1];
BUILTINS_V2.scan = [OP.SCAN, 3]; BUILTINS_V2.call = [OP.XCALL, 2]; BUILTINS_V2.attempt = [OP.XTRY, 2];
BUILTINS_V2.fail = [OP.FAIL, 1]; BUILTINS_V2.join = [OP.JOIN, 2]; BUILTINS_V2.slice = [OP.SLICE, 3];
BUILTINS_V2.compare = [OP.COMPARE, 2]; BUILTINS_V2.sort = [OP.SORT, 1];
BUILTINS_V2.signer = [OP.SIGNER, 0]; BUILTINS_V2.caller = [OP.CALLER, 0];
BUILTINS_V2.allowance = [OP.ALLOWANCE, 1]; BUILTINS_V2.consume = [OP.CONSUME, 2];
BUILTINS_V2.numbers = [OP.NUMBERS, 0];
/** The built-ins of version 3: those of version 2 and the path search (paths.js). */
const BUILTINS_V3 = dict();
for (const k in BUILTINS_V2) BUILTINS_V3[k] = BUILTINS_V2[k];
BUILTINS_V3.path = [OP.PATH, 2];
/** The built-ins of version 4: those of version 3, the fuel the run has left and the decimals (doubles.js). */
const BUILTINS_V4 = dict();
for (const k in BUILTINS_V3) BUILTINS_V4[k] = BUILTINS_V3[k];
BUILTINS_V4.fuel = [OP.FUEL, 0]; BUILTINS_V4.fcmp = [OP.FCMP, 2]; BUILTINS_V4.fadd = [OP.FADD, 2]; BUILTINS_V4.fsub = [OP.FSUB, 2];
/** The built-ins of version 5: those of version 4, the program's own name, a key that is there or not, and messages between programs. */
const BUILTINS_V5 = dict();
for (const k in BUILTINS_V4) BUILTINS_V5[k] = BUILTINS_V4[k];
BUILTINS_V5.self = [OP.SELF, 0]; BUILTINS_V5.exists = [OP.EXISTS, 1];
BUILTINS_V5.send = [OP.SEND, 3]; BUILTINS_V5.sent = [OP.SENT, 1]; BUILTINS_V5.stamp = [OP.STAMP, 0];
/** The built-ins of version 6: those of version 5, live links between programs and the block's number. */
const BUILTINS_V6 = dict();
for (const k in BUILTINS_V5) BUILTINS_V6[k] = BUILTINS_V5[k];
BUILTINS_V6.link = [OP.LINK, 1]; BUILTINS_V6.unlink = [OP.UNLINK, 1]; BUILTINS_V6.linked = [OP.LINKED, 1]; BUILTINS_V6.height = [OP.HEIGHT, 0];
/** The built-ins that change the store, the signer's allowances or a link, or send: none may be reached from a reading entry. */
const WRITES = dict();
WRITES[OP.LINK] = true; WRITES[OP.UNLINK] = true;
WRITES[OP.WRITE] = true; WRITES[OP.DELETE] = true; WRITES[OP.CONSUME] = true; WRITES[OP.SEND] = true;

// ---------------------------------------------------------------- tokens

const INT = 1, STR = 2, ID = 3, PUNCT = 4, EOF = 5;

const isIdStart = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isDigit = (c) => c >= 48 && c <= 57;

function tokenize(src) {
  const T = [], V = [], L = [];
  const n = src.length;
  let i = 0, line = 1;
  const fail = (reason, text) => { throw new CompileError(reason, text, line); };
  while (i < n) {
    const c = charCodeAt(src, i);
    if (c === 10) { line++; i++; continue; }
    if (c === 32 || c === 9 || c === 13) { i++; continue; }
    if (c === 47 && i + 1 < n && charCodeAt(src, i + 1) === 47) { while (i < n && charCodeAt(src, i) !== 10) i++; continue; }
    if (isDigit(c)) {
      let j = i;
      while (j < n && isDigit(charCodeAt(src, j))) j++;
      const d = j < n ? charCodeAt(src, j) : 0;
      if (d === 46 && j + 1 < n && isDigit(charCodeAt(src, j + 1))) fail(REASON.syntax, 'there are no fractions: numbers are integers');
      if (isIdStart(d)) fail(REASON.syntax, 'a number runs into a name');
      if (c === 48 && j - i > 1) fail(REASON.syntax, 'a number does not start with 0');
      if (j - i > 16) fail(REASON.numberTooLarge, 'a number is larger than 9007199254740991');
      let v = 0;
      for (let k = i; k < j; k++) v = v * 10 + (charCodeAt(src, k) - 48);
      if (v > MAX) fail(REASON.numberTooLarge, 'a number is larger than 9007199254740991');
      add(T, INT); add(V, v); add(L, line); i = j; continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n) { const d = charCodeAt(src, j); if (!(isIdStart(d) || isDigit(d))) break; j++; }
      add(T, ID); add(V, sliceText(src, i, j)); add(L, line); i = j; continue;
    }
    if (c === 34) {
      const parts = [];
      let j = i + 1, from = j;
      for (;;) {
        if (j >= n) fail(REASON.syntax, 'a string is not closed');
        const d = charCodeAt(src, j);
        if (d === 34) break;
        if (d === 10) fail(REASON.syntax, 'a string is not closed on its line');
        if (d === 92) {
          const e = j + 1 < n ? charCodeAt(src, j + 1) : 0;
          add(parts, sliceText(src, from, j));
          if (e === 34) add(parts, '"'); else if (e === 92) add(parts, '\\'); else if (e === 110) add(parts, '\n');
          else fail(REASON.syntax, 'a string escape other than \\" \\\\ \\n');
          j += 2; from = j; continue;
        }
        j++;
      }
      add(parts, sliceText(src, from, j));
      add(T, STR); add(V, joinParts(parts, '')); add(L, line); i = j + 1; continue;
    }
    const d = i + 1 < n ? charCodeAt(src, i + 1) : 0;
    if (d === 61 && (c === 61 || c === 33 || c === 60 || c === 62)) { // == != <= >=
      add(T, PUNCT); add(V, sliceText(src, i, i + 2)); add(L, line); i += 2; continue;
    }
    // ( ) { } [ ] , ; : . = < > + - * / %
    if (c === 40 || c === 41 || c === 123 || c === 125 || c === 91 || c === 93 || c === 44 || c === 59 || c === 58 ||
      c === 46 || c === 61 || c === 60 || c === 62 || c === 43 || c === 45 || c === 42 || c === 47 || c === 37) {
      add(T, PUNCT); add(V, sliceText(src, i, i + 1)); add(L, line); i++; continue;
    }
    fail(REASON.syntax, 'a character the language does not have (code ' + c + ')');
  }
  add(T, EOF); add(V, ''); add(L, line);
  return { T, V, L };
}

// ---------------------------------------------------------------- tree

function parse(tokens, BUILTINS, version) {
  const { T, V, L } = tokens;
  let p = 0, nest = 0;
  const fail = (reason, text, line) => { throw new CompileError(reason, text, line === undefined ? L[p] : line); };
  const shown = () => (T[p] === EOF ? 'the end of the source' : "'" + V[p] + "'");
  const isP = (s) => T[p] === PUNCT && V[p] === s;
  const isKw = (w) => T[p] === ID && V[p] === w;
  const eat = (s) => { if (!isP(s)) fail(REASON.syntax, "expected '" + s + "' but found " + shown()); p++; };
  const eatKw = (w) => { if (!isKw(w)) fail(REASON.syntax, "expected '" + w + "' but found " + shown()); p++; };
  const enter = () => { if (++nest > LIMITS.nesting) fail(REASON.sourceTooNested, 'nested deeper than ' + LIMITS.nesting + ' levels'); };
  const leave = () => { nest--; };
  const name = () => {
    if (T[p] !== ID) fail(REASON.syntax, 'expected a name but found ' + shown());
    const w = V[p];
    if (KEYWORDS[w]) fail(REASON.nameTaken, "'" + w + "' is a reserved word");
    if (BUILTINS[w]) fail(REASON.nameTaken, "'" + w + "' is a built-in function");
    p++;
    return w;
  };

  function expr() { enter(); const e = orExpr(); leave(); return e; }
  function chain(kind, next, word) {
    const line = L[p];
    const first = next();
    if (!isKw(word)) return first;
    const terms = [first];
    while (isKw(word)) { p++; add(terms, next()); }
    return { k: kind, terms, line };
  }
  function orExpr() { return chain('or', andExpr, 'or'); }
  function andExpr() { return chain('and', notExpr, 'and'); }
  function notExpr() {
    if (isKw('not')) { const line = L[p]; p++; enter(); const x = notExpr(); leave(); return { k: 'not', x, line }; }
    return cmpExpr();
  }
  const CMP = dict();
  CMP['=='] = 'eq'; CMP['!='] = 'ne'; CMP['<'] = 'lt'; CMP['<='] = 'le'; CMP['>'] = 'gt'; CMP['>='] = 'ge';
  function cmpExpr() {
    const l = addExpr();
    if (T[p] !== PUNCT || !CMP[V[p]]) return l;
    const op = CMP[V[p]], line = L[p];
    p++;
    const r = addExpr();
    if (T[p] === PUNCT && CMP[V[p]]) fail(REASON.syntax, 'comparisons do not chain: use and');
    return { k: 'cmp', op, l, r, line };
  }
  function arith(next, ops) {
    const line = L[p];
    const first = next();
    if (!(T[p] === PUNCT && ops[V[p]])) return first;
    const terms = [first], kinds = [];
    while (T[p] === PUNCT && ops[V[p]]) { add(kinds, ops[V[p]]); p++; add(terms, next()); }
    return { k: 'arith', terms, kinds, line };
  }
  const ADDS = dict(); ADDS['+'] = 'add'; ADDS['-'] = 'sub';
  const MULS = dict(); MULS['*'] = 'mul'; MULS['/'] = 'div'; MULS['%'] = 'mod';
  function addExpr() { return arith(mulExpr, ADDS); }
  function mulExpr() { return arith(unary, MULS); }
  function unary() {
    if (isP('-')) { const line = L[p]; p++; enter(); const x = unary(); leave(); return { k: 'neg', x, line }; }
    return postfix();
  }
  function postfix() {
    const line = L[p];
    const base = primary();
    if (!isP('.') && !isP('[')) return base;
    const steps = [];
    for (;;) {
      if (isP('.')) {
        p++;
        if (T[p] !== ID) fail(REASON.syntax, "expected a field name after '.' but found " + shown());
        add(steps, { field: V[p], line: L[p] }); p++;
      } else if (isP('[')) {
        const l = L[p];
        p++; const index = expr(); eat(']');
        add(steps, { index, line: l });
      } else break;
    }
    return { k: 'path', base, steps, line };
  }
  function args() {
    const out = [];
    eat('(');
    while (!isP(')')) { add(out, expr()); if (!isP(')')) eat(','); }
    p++;
    return out;
  }
  function primary() {
    const t = T[p], line = L[p];
    if (t === INT) { p++; return { k: 'const', v: V[p - 1], line }; }
    if (t === STR) { p++; return { k: 'const', v: V[p - 1], line }; }
    if (isP('(')) { p++; const e = expr(); eat(')'); return e; }
    if (isP('[')) {
      p++;
      const items = [];
      while (!isP(']')) { add(items, expr()); if (!isP(']')) eat(','); }
      p++;
      return { k: 'list', items, line };
    }
    if (isP('{')) {
      p++;
      const keys = [], values = [], seen = dict();
      while (!isP('}')) {
        if (T[p] !== ID && T[p] !== STR) fail(REASON.syntax, 'expected a field name but found ' + shown());
        const key = V[p];
        if (seen[key]) fail(REASON.nameTaken, "field '" + key + "' twice in one record");
        seen[key] = true;
        p++; eat(':');
        add(keys, key); add(values, expr());
        if (!isP('}')) eat(',');
      }
      p++;
      return { k: 'rec', keys, values, line };
    }
    if (t === ID) {
      const w = V[p];
      if (w === 'true') { p++; return { k: 'const', v: true, line }; }
      if (w === 'false') { p++; return { k: 'const', v: false, line }; }
      if (w === 'null') { p++; return { k: 'const', v: null, line }; }
      if (KEYWORDS[w]) fail(REASON.syntax, "unexpected '" + w + "'");
      p++;
      if (isP('(')) {
        const a = args();
        const b = BUILTINS[w];
        if (b && a.length !== b[1]) fail(REASON.argumentCount, w + ' takes ' + b[1] + ' argument(s)', line);
        return { k: 'call', name: w, args: a, line };
      }
      return { k: 'name', name: w, line };
    }
    fail(REASON.syntax, 'unexpected ' + shown());
  }

  function block() {
    enter();
    eat('{');
    const body = [];
    while (!isP('}')) { if (T[p] === EOF) fail(REASON.syntax, "missing '}'"); add(body, statement()); }
    p++;
    leave();
    return body;
  }
  function statement() {
    const line = L[p];
    if (T[p] === ID) {
      const w = V[p];
      if (w === 'let') {
        p++;
        const nl = L[p], n = name();
        eat('='); const e = expr(); eat(';');
        return { k: 'let', name: n, e, line: nl };
      }
      if (w === 'if') {
        const conds = [], blocks = [];
        let otherwise = null;
        p++; add(conds, expr()); add(blocks, block());
        while (isKw('else')) {
          p++;
          if (isKw('if')) { p++; add(conds, expr()); add(blocks, block()); } else { otherwise = block(); break; }
        }
        return { k: 'if', conds, blocks, otherwise, line };
      }
      if (w === 'while') { p++; const cond = expr(); const body = block(); return { k: 'while', cond, body, line }; }
      if (w === 'for') {
        p++;
        const l1 = L[p], n1 = name();
        let n2 = null, l2 = 0;
        if (isP(',')) { p++; l2 = L[p]; n2 = name(); }
        eatKw('in');
        if (isKw('range')) {
          if (n2 !== null) fail(REASON.syntax, 'a for over a range takes one name', l2);
          p++; eat('('); const a = expr(); eat(','); const b = expr(); eat(')');
          return { k: 'forRange', name: n1, nameLine: l1, a, b, body: block(), line };
        }
        const e = expr();
        if (n2 === null) return { k: 'forList', name: n1, nameLine: l1, e, body: block(), line };
        return { k: 'forRec', name: n1, nameLine: l1, name2: n2, name2Line: l2, e, body: block(), line };
      }
      if (w === 'return') {
        p++;
        if (isP(';')) { p++; return { k: 'return', e: null, line }; }
        const e = expr(); eat(';');
        return { k: 'return', e, line };
      }
      if (w === 'break' || w === 'continue') { p++; eat(';'); return { k: w, line }; }
    }
    const target = expr();
    if (isP('=')) {
      p++;
      if (target.k !== 'name' && target.k !== 'path') fail(REASON.syntax, 'cannot assign to this', line);
      const e = expr(); eat(';');
      return { k: 'assign', target, e, line };
    }
    if (target.k !== 'call') fail(REASON.syntax, 'a statement is an assignment, a call, or begins with a word (let, if, ...)', line);
    eat(';');
    return { k: 'callStmt', call: target, line };
  }

  const fns = [];
  while (T[p] !== EOF) {
    const line = L[p];
    // version 2: `entry fn name(x)` and `view fn name(x)` (a reading entry); words only here
    let kind = 'fn';
    if (version >= 2 && (isKw('entry') || isKw('view')) && T[p + 1] === ID && V[p + 1] === 'fn') { kind = V[p]; p++; }
    eatKw('fn');
    const fname = name();
    const params = [], paramLines = [];
    eat('(');
    while (!isP(')')) { add(paramLines, L[p]); add(params, name()); if (!isP(')')) eat(','); }
    p++;
    if (params.length > LIMITS.params) fail(REASON.functionTooLarge, 'more than ' + LIMITS.params + ' parameters', line);
    add(fns, { name: fname, params, paramLines, body: block(), line, kind });
  }
  return fns;
}

// ---------------------------------------------------------------- code

/** Sorts strings by UTF-16 code unit (the order of records); n is small (a literal's chunk). */
function sortedOrder(keys) {
  const idx = [];
  for (let i = 0; i < keys.length; i++) {
    let j = idx.length;
    while (j > 0 && keys[idx[j - 1]] > keys[i]) { idx[j] = idx[j - 1]; j--; }
    idx[j] = i;
  }
  return idx;
}

function generate(fns, BUILTINS, version) {
  const code = [], lines = [], K = [], shapes = [];
  const kIndex = dict();
  const fnIndex = dict();
  for (let i = 0; i < fns.length; i++) {
    const f = fns[i];
    if (fnIndex[f.name] !== undefined) throw new CompileError(REASON.nameTaken, "function '" + f.name + "' is defined twice", f.line);
    fnIndex[f.name] = i;
  }
  const main = fnIndex.main;
  if (main === undefined || fns[main].params.length !== 1) throw new CompileError(REASON.noMain, 'a program needs fn main(input)', 0);
  // the entries: main, and in version 2 every `entry fn` and `view fn` (a view only reads)
  const entryMap = dict(), entryNames = [], viewNames = [];
  for (let i = 0; i < fns.length; i++) {
    const f = fns[i];
    if (i !== main && f.kind === 'fn') continue;
    if (f.params.length !== 1) throw new CompileError(ENTRY_SHAPE, "the entry '" + f.name + "' must take exactly one parameter", f.line);
    entryMap[f.name] = freeze({ fn: i, reads: f.kind === 'view' });
  }

  let line = 0;
  const emit = (op, a, b, c) => { const at = code.length; code[at] = op; code[at + 1] = a; code[at + 2] = b; code[at + 3] = c; add(lines, line); return at; };
  const konst = (v) => {
    const key = v === null ? 'n' : v === true ? 't' : v === false ? 'f' : typeof v === 'number' ? 'i' + v : 's' + v;
    let i = kIndex[key];
    if (i === undefined) { i = K.length; add(K, v); kIndex[key] = i; }
    return i;
  };
  const label = () => ({ at: -1, refs: [] });
  // A jump names its target in word 1 (JMP, JT, J<op>...) or word 2 (the loops); `at` is the instruction.
  const jumpTo = (lab, at, word = 1) => { if (lab.at >= 0) code[at + word] = lab.at; else add(lab.refs, at + word); };
  const place = (lab) => { lab.at = code.length; for (let i = 0; i < lab.refs.length; i++) code[lab.refs[i]] = lab.at; };
  const isInt = (n) => n.k === 'const' && typeof n.v === 'number';
  const isScalarConst = (n) => n.k === 'const';

  const entries = [], frameSizes = [], calls = [], writeLines = [];
  let usesWhile = false;
  // state of the function being generated
  let scopes, top, maxTop, loops, cur;

  const fail = (reason, text, at) => { throw new CompileError(reason, text, at === undefined ? line : at); };
  const alloc = () => {
    const r = top++;
    if (top > maxTop) { maxTop = top; if (maxTop > LIMITS.slots) fail(REASON.functionTooLarge, 'a function needs more than ' + LIMITS.slots + ' registers'); }
    return r;
  };
  const lookup = (n) => { for (let i = scopes.length - 1; i >= 0; i--) { const s = scopes[i][n]; if (s !== undefined) return s; } return -1; };
  const checkFree = (n, at) => {
    if (lookup(n) >= 0) fail(REASON.nameTaken, "'" + n + "' is already defined (a name is defined once)", at);
    if (fnIndex[n] !== undefined) fail(REASON.nameTaken, "'" + n + "' is the name of a function", at);
  };
  const declare = (n, slot, at) => { checkFree(n, at); scopes[scopes.length - 1][n] = slot; };
  const slotOf = (node) => {
    const s = lookup(node.name);
    if (s < 0) fail(REASON.unknownName, "unknown name '" + node.name + "'", node.line);
    return s;
  };

  /** A register that holds the value of node: a variable's own, or a new one. */
  function any(node) {
    if (node.k === 'name') return slotOf(node);
    const t = alloc();
    into(node, t);
    return t;
  }

  /** Code that puts the value of node into register dst (allocated by the caller). */
  function into(node, dst) {
    const mark = top;
    const at = line;
    if (node.line) line = node.line;
    switch (node.k) {
      case 'const': emit(OP.LOADK, dst, konst(node.v), 0); break;
      case 'name': { const s = slotOf(node); if (s !== dst) emit(OP.MOVE, dst, s, 0); break; }
      case 'list': listLiteral(node, dst); break;
      case 'rec': recordLiteral(node, dst); break;
      case 'call': callInto(node, dst); break;
      case 'path': {
        let r = any(node.base);
        const steps = node.steps;
        const t = steps.length > 1 ? alloc() : dst;
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i], target = i === steps.length - 1 ? dst : t;
          line = s.line;
          if (s.field !== undefined) emit(OP.GETF, target, r, konst(s.field));
          else { const m = top; const k = any(s.index); line = s.line; emit(OP.GETI, target, r, k); top = m; }
          r = target;
        }
        break;
      }
      case 'neg': { const r = any(node.x); line = node.line; emit(OP.NEG, dst, r, 0); break; }
      case 'not': { const r = any(node.x); line = node.line; emit(OP.NOT, dst, r, 0); break; }
      case 'arith': {
        let r = any(node.terms[0]);
        const n = node.terms.length;
        const t = n > 2 ? alloc() : dst;
        for (let i = 1; i < n; i++) {
          const target = i === n - 1 ? dst : t;
          const term = node.terms[i], kind = node.kinds[i - 1];
          const m = top;
          if (isInt(term)) {
            line = node.line;
            emit(kind === 'add' ? OP.ADDK : kind === 'sub' ? OP.SUBK : kind === 'mul' ? OP.MULK : kind === 'div' ? OP.DIVK : OP.MODK, target, r, konst(term.v));
          } else {
            const b = any(term);
            line = node.line;
            emit(kind === 'add' ? OP.ADD : kind === 'sub' ? OP.SUB : kind === 'mul' ? OP.MUL : kind === 'div' ? OP.DIV : OP.MOD, target, r, b);
          }
          top = m;
          r = target;
        }
        break;
      }
      case 'cmp': {
        const a = any(node.l);
        line = node.line;
        if (isScalarConst(node.r) && (isInt(node.r) || node.op === 'eq' || node.op === 'ne')) {
          emit(CMPK[node.op], dst, a, konst(node.r.v));
        } else {
          const b = any(node.r);
          line = node.line;
          emit(CMP[node.op], dst, a, b);
        }
        break;
      }
      case 'and': case 'or': {
        const t = alloc();
        const end = label();
        for (let i = 0; i < node.terms.length; i++) {
          into(node.terms[i], t);
          line = node.line;
          if (i < node.terms.length - 1) jumpTo(end, emit(node.k === 'and' ? OP.JFV : OP.JTV, 0, t, 0));
          else emit(OP.CHKB, t, 0, 0);
        }
        place(end);
        emit(OP.MOVE, dst, t, 0);
        break;
      }
      default: fail(REASON.syntax, 'not an expression');
    }
    top = mark;
    line = at;
  }

  const CMP = { eq: OP.EQ, ne: OP.NE, lt: OP.LT, le: OP.LE, gt: OP.GT, ge: OP.GE };
  const CMPK = { eq: OP.EQK, ne: OP.NEK, lt: OP.LTK, le: OP.LEK, gt: OP.GTK, ge: OP.GEK };
  const JCMP = { eq: OP.JEQ, ne: OP.JNE, lt: OP.JLT, le: OP.JLE, gt: OP.JGT, ge: OP.JGE };
  const JCMPK = { eq: OP.JEQK, ne: OP.JNEK, lt: OP.JLTK, le: OP.JLEK, gt: OP.JGTK, ge: OP.JGEK };
  const NEGATE = { eq: 'ne', ne: 'eq', lt: 'ge', ge: 'lt', le: 'gt', gt: 'le' };

  function listLiteral(node, dst) {
    const n = node.items.length;
    const build = n > CHUNK ? alloc() : dst;
    for (let from = 0; from < n || from === 0; from += CHUNK) {
      const count = n - from < CHUNK ? n - from : CHUNK;
      const m = top;
      const first = top;
      for (let i = 0; i < count; i++) alloc();
      for (let i = 0; i < count; i++) { top = first + count; into(node.items[from + i], first + i); }
      line = node.line;
      emit(from === 0 ? OP.MKLIST : OP.APPEND, build, first, count);
      top = m;
      if (n === 0) break;
    }
    if (build !== dst) emit(OP.MOVE, dst, build, 0);
  }

  function recordLiteral(node, dst) {
    const n = node.keys.length;
    const build = n > CHUNK ? alloc() : dst;
    let before = []; // the sorted keys of the earlier chunks: what the record holds when MERGE runs
    for (let from = 0; from < n || from === 0; from += CHUNK) {
      const count = n - from < CHUNK ? n - from : CHUNK;
      const keys = [];
      for (let i = 0; i < count; i++) keys[i] = node.keys[from + i];
      const order = sortedOrder(keys), sorted = [];
      for (let i = 0; i < count; i++) sorted[i] = keys[order[i]];
      // a later chunk: the interleaving of its keys with the earlier ones, fixed here, so that
      // MERGE copies by position and compares no key (-1: the next earlier field, j: new key j)
      const merge = [], all = [];
      if (from > 0) {
        let i = 0, j = 0;
        while (i < before.length || j < count) {
          if (j >= count || (i < before.length && before[i] < sorted[j])) { merge[merge.length] = -1; all[all.length] = before[i++]; }
          else { merge[merge.length] = j; all[all.length] = sorted[j++]; }
        }
      } else for (let i = 0; i < count; i++) all[i] = sorted[i];
      before = all;
      const shape = shapes.length;
      add(shapes, freeze({ keys: freeze(sorted), order: freeze(order), merge: freeze(merge) }));
      const m = top;
      const first = top;
      for (let i = 0; i < count; i++) alloc();
      for (let i = 0; i < count; i++) { top = first + count; into(node.values[from + i], first + i); }
      line = node.line;
      emit(from === 0 ? OP.MKREC : OP.MERGE, build, first, shape);
      top = m;
      if (n === 0) break;
    }
    if (build !== dst) emit(OP.MOVE, dst, build, 0);
  }

  function callInto(node, dst) {
    const b = BUILTINS[node.name];
    if (b) {
      const r = [];
      for (let i = 0; i < node.args.length; i++) r[i] = any(node.args[i]);
      line = node.line;
      if (b[1] === 3) emit(b[0], dst, r[0], r[1] | (r[2] << 16));
      else emit(b[0], dst, r[0] === undefined ? 0 : r[0], r[1] === undefined ? 0 : r[1]);
      if (WRITES[b[0]] && cur.writes === 0) cur.writes = node.line || line || 1;
      return;
    }
    const f = fnIndex[node.name];
    if (f === undefined) fail(REASON.unknownName, "unknown function '" + node.name + "'", node.line);
    if (fns[f].params.length !== node.args.length) fail(REASON.argumentCount, node.name + ' takes ' + fns[f].params.length + ' argument(s)', node.line);
    const first = top;
    for (let i = 0; i < node.args.length; i++) alloc();
    for (let i = 0; i < node.args.length; i++) { top = first + node.args.length; into(node.args[i], first + i); }
    line = node.line;
    emit(OP.CALL, dst, f, first);
    add(cur.calls, f);
  }

  /** Code that jumps to lab when node is `sense` (true or false), and falls through otherwise. */
  function cond(node, lab, sense) {
    const mark = top;
    const at = line;
    if (node.line) line = node.line;
    if (node.k === 'const' && typeof node.v === 'boolean') {
      if (node.v === sense) jumpTo(lab, emit(OP.JMP, 0, 0, 0));
    } else if (node.k === 'not') {
      cond(node.x, lab, !sense);
    } else if (node.k === 'and' || node.k === 'or') {
      // and with sense false, or with sense true: any term decides
      const decides = (node.k === 'and') !== sense;
      const n = node.terms.length;
      if (decides) for (let i = 0; i < n; i++) cond(node.terms[i], lab, sense);
      else {
        const skip = label();
        for (let i = 0; i < n; i++) cond(node.terms[i], i < n - 1 ? skip : lab, i < n - 1 ? !sense : sense);
        place(skip);
      }
    } else if (node.k === 'cmp') {
      const op = sense ? node.op : NEGATE[node.op];
      const a = any(node.l);
      line = node.line;
      if (isScalarConst(node.r) && (isInt(node.r) || op === 'eq' || op === 'ne')) jumpTo(lab, emit(JCMPK[op], 0, a, konst(node.r.v)));
      else { const b = any(node.r); line = node.line; jumpTo(lab, emit(JCMP[op], 0, a, b)); }
    } else {
      const r = any(node);
      line = node.line || line;
      jumpTo(lab, emit(sense ? OP.JT : OP.JF, 0, r, 0));
    }
    top = mark;
    line = at;
  }

  function body(stmts) {
    const mark = top;
    add(scopes, dict());
    for (let i = 0; i < stmts.length; i++) statement(stmts[i]);
    drop(scopes);
    top = mark;
  }

  function loopBody(stmts, loop) { add(loops, loop); body(stmts); drop(loops); }

  function statement(s) {
    const mark = top;
    line = s.line;
    switch (s.k) {
      case 'let': {
        checkFree(s.name, s.line);
        const slot = alloc();
        into(s.e, slot);
        declare(s.name, slot, s.line);
        return; // the variable keeps its register until the end of the block
      }
      case 'assign': {
        if (s.target.k === 'name') { into(s.e, slotOf(s.target)); break; }
        const steps = s.target.steps;
        let r = any(s.target.base);
        const t = steps.length > 1 ? alloc() : -1;
        for (let i = 0; i < steps.length - 1; i++) {
          line = steps[i].line;
          if (steps[i].field !== undefined) emit(OP.GETF, t, r, konst(steps[i].field));
          else { const m = top; const k = any(steps[i].index); line = steps[i].line; emit(OP.GETI, t, r, k); top = m; }
          r = t;
        }
        const last = steps[steps.length - 1];
        if (last.field !== undefined) { const v = any(s.e); line = last.line; emit(OP.SETF, r, konst(last.field), v); } else {
          const k = any(last.index);
          const v = any(s.e);
          line = last.line;
          emit(OP.SETI, r, k, v);
        }
        break;
      }
      case 'callStmt': { const t = alloc(); into(s.call, t); break; }
      case 'if': {
        const end = label();
        for (let i = 0; i < s.conds.length; i++) {
          const next = label();
          cond(s.conds[i], next, false);
          body(s.blocks[i]);
          if (i < s.conds.length - 1 || s.otherwise) { line = s.line; jumpTo(end, emit(OP.JMP, 0, 0, 0)); }
          place(next);
        }
        if (s.otherwise) body(s.otherwise);
        place(end);
        break;
      }
      case 'while': {
        usesWhile = true;
        const top0 = label(), test = label(), exit = label();
        const always = s.cond.k === 'const' && s.cond.v === true;
        if (!always) jumpTo(test, emit(OP.JMP, 0, 0, 0));
        place(top0);
        loopBody(s.body, { exit, next: always ? top0 : test });
        line = s.line;
        if (always) jumpTo(top0, emit(OP.JMP, 0, 0, 0));
        else { place(test); cond(s.cond, top0, true); }
        place(exit);
        break;
      }
      case 'forRange': {
        const idx = alloc(); alloc(); const v = alloc();
        into(s.a, idx); into(s.b, idx + 1);
        line = s.line;
        const exit = label(), next = label(), start = label();
        jumpTo(exit, emit(OP.FORPREP, idx, 0, 0), 2);
        place(start);
        add(scopes, dict()); declare(s.name, v, s.nameLine);
        loopBody(s.body, { exit, next });
        drop(scopes);
        place(next);
        line = s.line;
        jumpTo(start, emit(OP.FORLOOP, idx, 0, 0), 2);
        place(exit);
        break;
      }
      case 'forList': {
        const lst = alloc(); alloc(); alloc(); const v = alloc();
        into(s.e, lst);
        line = s.line;
        const exit = label(), next = label(), start = label();
        jumpTo(exit, emit(OP.FORLPREP, lst, 0, 0), 2);
        place(start);
        add(scopes, dict()); declare(s.name, v, s.nameLine);
        loopBody(s.body, { exit, next });
        drop(scopes);
        place(next);
        line = s.line;
        jumpTo(start, emit(OP.FORLLOOP, lst, 0, 0), 2);
        place(exit);
        break;
      }
      case 'forRec': {
        const rec = alloc(); alloc(); alloc(); const kv = alloc(); const vv = alloc();
        into(s.e, rec);
        line = s.line;
        const exit = label(), next = label(), start = label();
        jumpTo(exit, emit(OP.FORRPREP, rec, 0, 0), 2);
        place(start);
        add(scopes, dict()); declare(s.name, kv, s.nameLine); declare(s.name2, vv, s.name2Line);
        loopBody(s.body, { exit, next });
        drop(scopes);
        place(next);
        line = s.line;
        jumpTo(start, emit(OP.FORRLOOP, rec, 0, 0), 2);
        place(exit);
        break;
      }
      case 'return': {
        if (s.e === null) { const t = alloc(); emit(OP.LOADK, t, konst(null), 0); emit(OP.RET, t, 0, 0); break; }
        const r = any(s.e);
        line = s.line;
        emit(OP.RET, r, 0, 0);
        break;
      }
      case 'break': case 'continue': {
        if (!loops.length) fail(REASON.syntax, s.k + ' outside a loop', s.line);
        const loop = loops[loops.length - 1];
        jumpTo(s.k === 'break' ? loop.exit : loop.next, emit(OP.JMP, 0, 0, 0));
        break;
      }
      default: fail(REASON.syntax, 'not a statement');
    }
    top = mark;
  }

  for (let i = 0; i < fns.length; i++) {
    const f = fns[i];
    cur = { calls: [], writes: 0 };
    add(calls, cur.calls);
    add(entries, code.length);
    scopes = [dict()];
    top = 0; maxTop = 0; loops = [];
    line = f.line;
    for (let j = 0; j < f.params.length; j++) declare(f.params[j], alloc(), f.paramLines[j]);
    body(f.body);
    line = f.line;
    const t = alloc();
    emit(OP.LOADK, t, konst(null), 0);
    emit(OP.RET, t, 0, 0);
    add(frameSizes, maxTop);
    add(writeLines, cur.writes);
  }

  // A reading entry may not reach write, delete or consume through any function it calls (functions are
  // not values, so what a function can call is known here); a call of another program is checked
  // when it runs (fault readOnly when its entry is not a reading one).
  for (let i = 0; i < fns.length; i++) {
    const e = entryMap[fns[i].name];
    if (e === undefined || !e.reads || fns[i].kind === 'fn') continue;
    const seen = new Int32(fns.length), stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const f = stack[stack.length - 1];
      drop(stack);
      if (writeLines[f]) throw new CompileError(VIEW_WRITES, "the reading entry '" + fns[i].name + "' reaches write, delete" + (version >= 6 ? ', consume, send, link or unlink' : version >= 5 ? ', consume or send' : ' or consume') + " (in '" + fns[f].name + "')", writeLines[f]);
      for (let k = 0; k < calls[f].length; k++) { const g = calls[f][k]; if (!seen[g]) { seen[g] = 1; add(stack, g); } }
    }
  }
  for (let i = 0; i < fns.length; i++) if (entryMap[fns[i].name] !== undefined) add(fns[i].kind === 'view' ? viewNames : entryNames, fns[i].name);
  // each function's name, kind (fn, entry, view) and number of parameters, by index: what a chain compares of
  // two versions (blockchain/src/upgrade.js, a change of the view alone)
  const names = [], kinds = [], params = [];
  for (let i = 0; i < fns.length; i++) { add(names, fns[i].name); add(kinds, fns[i].kind); add(params, fns[i].params.length); }

  // Bounded: no while and no function that calls itself, directly or through others. Every for
  // runs over a range or a collection measured before the loop, on a counter the program cannot
  // assign, so such a program always ends. Depth-first search on the program's own stack.
  let recursive = false;
  const state = new Int32(entries.length); // 0 not seen, 1 on the path, 2 done
  for (let s0 = 0; s0 < entries.length && !recursive; s0++) {
    if (state[s0]) continue;
    const stack = [s0], at = [0];
    state[s0] = 1;
    while (stack.length && !recursive) {
      const f = stack[stack.length - 1], i = at[at.length - 1];
      if (i < calls[f].length) {
        at[at.length - 1] = i + 1;
        const g = calls[f][i];
        if (state[g] === 1) recursive = true;
        else if (state[g] === 0) { state[g] = 1; add(stack, g); add(at, 0); }
      } else { state[f] = 2; drop(stack); drop(at); }
    }
  }

  return {
    code: ints(code), lines: ints(lines), K: freeze(K), shapes: freeze(shapes),
    entries: ints(entries), frames: ints(frameSizes), main,
    bounded: !usesWhile && !recursive, instructions: code.length / WIDTH,
    version, entryMap: freeze(entryMap), entryNames: freeze(sortedNames(entryNames)), viewNames: freeze(sortedNames(viewNames)),
    names: freeze(names), kinds: freeze(kinds), params: freeze(params),
  };
}

const sortedNames = (l) => { const out = []; for (let i = 0; i < l.length; i++) { let j = out.length; while (j > 0 && out[j - 1] > l[i]) { out[j] = out[j - 1]; j--; } out[j] = l[i]; } return out; };
const ENTRY_SHAPE = 111, VIEW_WRITES = 112; // codes.js REASON_V2

/** Compiles a source text in language `version` (1 or 2). Returns the parts of a program, or throws CompileError. */
export function compileSource(source, version = 1) {
  if (typeof source !== 'string') throw new CompileError(REASON.sourceNotText, 'the source is not text', 0);
  if (source.length > LIMITS.source) throw new CompileError(REASON.sourceTooLong, 'the source is longer than ' + LIMITS.source + ' characters', 0);
  const B = version >= 6 ? BUILTINS_V6 : version >= 5 ? BUILTINS_V5 : version >= 4 ? BUILTINS_V4 : version >= 3 ? BUILTINS_V3 : version >= 2 ? BUILTINS_V2 : BUILTINS;
  return generate(parse(tokenize(source), B, version), B, version);
}
