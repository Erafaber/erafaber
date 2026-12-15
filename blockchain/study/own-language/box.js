// The box, candidate A: "Era", a small language of the game, compiled to bytecode and run by a
// stack machine that charges one unit of fuel per instruction. A STUDY PROTOTYPE: nothing outside
// this folder may import it. Plain ES module, no imports, the same file in Node and in a browser.
//
// Values inside the box: integer (a JS number that is a safe integer), boolean, null, string,
// list (JS Array), record (JS Map: no prototype chain a program could reach). A program never
// holds a host object, a host function or a float.

export const LIMITS = Object.freeze({
  source: 65536, // characters of source
  nesting: 64, // syntactic nesting, and nesting of input and result values
  slots: 250, // local variables of one function, hidden loop slots included
  params: 16,
  depth: 200, // call depth; one more call is the result "too deep"
  fuel: 1000000, // default budget of one run
  memory: 1 << 20, // default budget of cells (one list element or record field = one cell)
  output: 1 << 20, // characters of canonical result
});

const KEYWORDS = new Set(['fn', 'let', 'if', 'else', 'while', 'for', 'in', 'range', 'return', 'break',
  'continue', 'and', 'or', 'not', 'true', 'false', 'null']);
const BUILTINS = new Map([['len', [0, 1]], ['push', [1, 2]], ['has', [2, 2]], ['get', [3, 3]],
  ['keys', [4, 1]], ['list', [5, 2]], ['min', [6, 2]], ['max', [7, 2]], ['abs', [8, 1]]]);

const CONST = 0, LOAD = 1, STORE = 2, POP = 3, ADD = 4, SUB = 5, MUL = 6, DIV = 7, MOD = 8, NEG = 9,
  NOT = 10, EQ = 11, NE = 12, LT = 13, LE = 14, GT = 15, GE = 16, JMP = 17, JF = 18, JFK = 19,
  JTK = 20, MKLIST = 21, MKREC = 22, GETF = 23, GETI = 24, SETF = 25, SETI = 26, CALL = 27,
  RET = 28, BUILTIN = 29, FORR = 30, INCJ = 31, CHKB = 32;

const MAXINT = 9007199254740991;

class Trap {
  constructor(error, detail) { this.error = error; this.detail = detail || ''; }
}
class CompileError {
  constructor(detail, line) { this.detail = detail; this.line = line; }
}

// ---------------------------------------------------------------- tokens

function tokenize(src) {
  const T = [], V = [], L = [];
  let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 10) { line++; i++; continue; }
    if (c === 32 || c === 9 || c === 13) { i++; continue; }
    if (c === 47 && src.charCodeAt(i + 1) === 47) { while (i < n && src.charCodeAt(i) !== 10) i++; continue; }
    if (c >= 48 && c <= 57) {
      let j = i;
      while (j < n && src.charCodeAt(j) >= 48 && src.charCodeAt(j) <= 57) j++;
      const cj = src.charCodeAt(j);
      if (cj === 46 && src.charCodeAt(j + 1) >= 48 && src.charCodeAt(j + 1) <= 57) throw new CompileError('no fractions: numbers are integers', line);
      if ((cj >= 65 && cj <= 90) || (cj >= 97 && cj <= 122) || cj === 95) throw new CompileError('bad number', line);
      if (j - i > 16) throw new CompileError('number too large', line);
      const v = Number(src.slice(i, j));
      if (!Number.isSafeInteger(v)) throw new CompileError('number too large', line);
      T.push('int'); V.push(v); L.push(line); i = j; continue;
    }
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95) {
      let j = i + 1;
      for (; j < n; j++) {
        const d = src.charCodeAt(j);
        if (!((d >= 65 && d <= 90) || (d >= 97 && d <= 122) || d === 95 || (d >= 48 && d <= 57))) break;
      }
      T.push('id'); V.push(src.slice(i, j)); L.push(line); i = j; continue;
    }
    if (c === 34) {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw new CompileError('unterminated string', line);
        const d = src.charCodeAt(j);
        if (d === 34) break;
        if (d === 10) throw new CompileError('unterminated string', line);
        if (d === 92) {
          const e = src[j + 1];
          if (e === '"' || e === '\\') s += e; else if (e === 'n') s += '\n';
          else throw new CompileError('bad escape in string', line);
          j += 2; continue;
        }
        s += src[j]; j++;
      }
      T.push('str'); V.push(s); L.push(line); i = j + 1; continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=') { T.push(two); V.push(two); L.push(line); i += 2; continue; }
    const ch = src[i];
    if ('(){}[],;:.=<>+-*/%'.includes(ch)) { T.push(ch); V.push(ch); L.push(line); i++; continue; }
    throw new CompileError('unexpected character ' + JSON.stringify(ch), line);
  }
  T.push('eof'); V.push(''); L.push(line);
  return { T, V, L };
}

// ---------------------------------------------------------------- compiler

/** Compiles a source text. Returns {ok:true, program} or {ok:false, error:'compile error', detail, line}. */
export function compile(source) {
  try {
    if (typeof source !== 'string') throw new CompileError('source must be a string', 0);
    if (source.length > LIMITS.source) throw new CompileError('source too long', 0);
    return { ok: true, program: compileSource(source) };
  } catch (e) {
    if (e instanceof CompileError) return { ok: false, error: 'compile error', detail: e.detail, line: e.line };
    throw e;
  }
}

function compileSource(source) {
  const { T, V, L } = tokenize(source);
  let p = 0;
  const code = [], lines = [], consts = [], constIndex = new Map();
  const fns = new Map(); // name -> {index, entry, nparams, nslots, calls:Set, line}
  const fnList = [];
  const callSites = []; // {at, name, nargs, line}
  let usesWhile = false;
  let nest = 0;
  // state of the function being compiled
  let scopes = [], nslots = 0, loops = [], cur = null;

  const err = (m, line) => { throw new CompileError(m, line === undefined ? L[p] : line); };
  const is = (t) => T[p] === t;
  const isKw = (w) => T[p] === 'id' && V[p] === w;
  const eat = (t) => { if (T[p] !== t) err(`expected '${t}' but found '${V[p] || 'end of file'}'`); p++; };
  const eatKw = (w) => { if (!isKw(w)) err(`expected '${w}' but found '${V[p] || 'end of file'}'`); p++; };
  const emit = (op, a, b) => { code.push(op, a | 0, b | 0); lines.push(L[p > 0 ? p - 1 : 0]); return code.length - 3; };
  const here = () => code.length;
  const konst = (v) => {
    const key = (v === null ? 'n' : typeof v === 'string' ? 's' + v : typeof v === 'number' ? 'i' + v : 'b' + v);
    let i = constIndex.get(key);
    if (i === undefined) { i = consts.length; consts.push(v); constIndex.set(key, i); }
    return i;
  };
  const enter = () => { if (++nest > LIMITS.nesting) err('too nested'); };
  const leave = () => { nest--; };
  const newSlot = () => { if (nslots >= LIMITS.slots) err('too many variables in one function'); return nslots++; };
  const lookup = (name) => {
    for (let i = scopes.length - 1; i >= 0; i--) { const s = scopes[i].get(name); if (s !== undefined) return s; }
    return -1;
  };
  const declare = (name, line) => {
    if (KEYWORDS.has(name)) err(`'${name}' is a reserved word`, line);
    if (BUILTINS.has(name)) err(`'${name}' is a built-in function`, line);
    if (lookup(name) >= 0) err(`'${name}' is already defined (no shadowing)`, line);
    const s = newSlot();
    scopes[scopes.length - 1].set(name, s);
    return s;
  };
  const name = () => { if (T[p] !== 'id') err(`expected a name but found '${V[p] || 'end of file'}'`); return V[p++]; };

  // expressions, by precedence: or < and < not < comparison < + - < * / % < unary - < postfix
  function expr() { enter(); orExpr(); leave(); }
  function orExpr() {
    andExpr();
    while (isKw('or')) { p++; const j = emit(JTK, 0, 0); andExpr(); emit(CHKB, 0, 0); code[j + 1] = here(); }
  }
  function andExpr() {
    notExpr();
    while (isKw('and')) { p++; const j = emit(JFK, 0, 0); notExpr(); emit(CHKB, 0, 0); code[j + 1] = here(); }
  }
  function notExpr() {
    if (isKw('not')) { p++; enter(); notExpr(); leave(); emit(NOT, 0, 0); return; }
    cmpExpr();
  }
  function cmpExpr() {
    addExpr();
    const t = T[p];
    const op = t === '==' ? EQ : t === '!=' ? NE : t === '<' ? LT : t === '<=' ? LE : t === '>' ? GT : t === '>=' ? GE : -1;
    if (op < 0) return;
    p++; addExpr(); emit(op, 0, 0);
    const u = T[p];
    if (u === '==' || u === '!=' || u === '<' || u === '<=' || u === '>' || u === '>=') err('comparisons do not chain: use and');
  }
  function addExpr() {
    mulExpr();
    while (is('+') || is('-')) { const op = is('+') ? ADD : SUB; p++; mulExpr(); emit(op, 0, 0); }
  }
  function mulExpr() {
    unary();
    while (is('*') || is('/') || is('%')) { const op = is('*') ? MUL : is('/') ? DIV : MOD; p++; unary(); emit(op, 0, 0); }
  }
  function unary() {
    if (is('-')) { p++; enter(); unary(); leave(); emit(NEG, 0, 0); return; }
    postfix();
  }
  function postfix() {
    primary();
    for (;;) {
      if (is('.')) { p++; const f = name(); emit(GETF, konst(f), 0); } else if (is('[')) { p++; expr(); eat(']'); emit(GETI, 0, 0); } else return;
    }
  }
  function primary() {
    const t = T[p], line = L[p];
    if (t === 'int') { emit(CONST, konst(V[p++]), 0); return; }
    if (t === 'str') { emit(CONST, konst(V[p++]), 0); return; }
    if (t === '(') { p++; expr(); eat(')'); return; }
    if (t === '[') {
      p++; let n = 0;
      while (!is(']')) { expr(); n++; if (!is(']')) eat(','); }
      p++; emit(MKLIST, n, 0); return;
    }
    if (t === '{') {
      p++; let n = 0; const seen = new Set();
      while (!is('}')) {
        let k;
        if (T[p] === 'id' || T[p] === 'str') k = V[p++]; else err('expected a field name');
        if (seen.has(k)) err(`field '${k}' twice in one record`);
        seen.add(k);
        emit(CONST, konst(k), 0); eat(':'); expr(); n++;
        if (!is('}')) eat(',');
      }
      p++; emit(MKREC, n, 0); return;
    }
    if (t === 'id') {
      const w = V[p++];
      if (w === 'true') { emit(CONST, konst(true), 0); return; }
      if (w === 'false') { emit(CONST, konst(false), 0); return; }
      if (w === 'null') { emit(CONST, konst(null), 0); return; }
      if (KEYWORDS.has(w)) err(`unexpected '${w}'`, line);
      if (is('(')) {
        p++; let n = 0;
        while (!is(')')) { expr(); n++; if (!is(')')) eat(','); }
        p++;
        const b = BUILTINS.get(w);
        if (b) {
          if (n !== b[1]) err(`${w} takes ${b[1]} argument(s)`, line);
          emit(BUILTIN, b[0], n);
        } else {
          callSites.push({ at: emit(CALL, 0, n), name: w, nargs: n, line });
          cur.calls.add(w);
        }
        return;
      }
      const s = lookup(w);
      if (s < 0) err(`unknown name '${w}'`, line);
      emit(LOAD, s, 0); return;
    }
    err(`unexpected '${V[p] || 'end of file'}'`);
  }

  function block() {
    enter(); eat('{'); scopes.push(new Map());
    while (!is('}')) { if (is('eof')) err('missing }'); statement(); }
    p++; scopes.pop(); leave();
  }
  function statement() {
    const line = L[p];
    if (T[p] === 'id') {
      const w = V[p];
      if (w === 'let') {
        p++; const nameLine = L[p]; const n = name(); eat('='); expr(); eat(';');
        emit(STORE, declare(n, nameLine), 0); return;
      }
      if (w === 'if') { ifStatement(); return; }
      if (w === 'while') {
        p++; usesWhile = true;
        const top = here(); expr(); const j = emit(JF, 0, 0);
        const loop = { breaks: [], continues: [] }; loops.push(loop);
        block(); loops.pop();
        emit(JMP, top, 0);
        code[j + 1] = here();
        for (const b of loop.breaks) code[b + 1] = here();
        for (const c of loop.continues) code[c + 1] = top;
        return;
      }
      if (w === 'for') { forStatement(); return; }
      if (w === 'return') {
        p++;
        if (is(';')) emit(CONST, konst(null), 0); else expr();
        eat(';'); emit(RET, 0, 0); return;
      }
      if (w === 'break' || w === 'continue') {
        p++; eat(';');
        if (!loops.length) err(`${w} outside a loop`, line);
        const loop = loops[loops.length - 1];
        (w === 'break' ? loop.breaks : loop.continues).push(emit(JMP, 0, 0));
        return;
      }
    }
    // assignment or expression statement
    const start = here();
    expr();
    if (is('=')) {
      p++;
      const last = here() - 3, op = code[last], a = code[last + 1];
      if (op === LOAD && last === start) { code.length = last; lines.pop(); expr(); emit(STORE, a, 0); } else if (op === GETF) { code.length = last; lines.pop(); expr(); emit(SETF, a, 0); } else if (op === GETI) { code.length = last; lines.pop(); expr(); emit(SETI, 0, 0); } else err('cannot assign to this', line);
      eat(';'); return;
    }
    eat(';'); emit(POP, 0, 0);
  }
  function ifStatement() {
    eatKw('if'); expr(); const j = emit(JF, 0, 0); block();
    if (isKw('else')) {
      p++; const k = emit(JMP, 0, 0); code[j + 1] = here();
      if (isKw('if')) { enter(); ifStatement(); leave(); } else block();
      code[k + 1] = here();
    } else code[j + 1] = here();
  }
  function forStatement() {
    eatKw('for');
    const l1 = L[p]; const n1 = name(); let n2 = null, l2 = 0;
    if (is(',')) { p++; l2 = L[p]; n2 = name(); }
    eatKw('in');
    scopes.push(new Map());
    const idx = newSlot(), end = newSlot();
    let vis, lst = -1, v2 = -1;
    if (isKw('range')) {
      if (n2 !== null) err('for over a range takes one name', l2);
      p++; eat('('); expr(); emit(STORE, idx, 0); eat(','); expr(); emit(STORE, end, 0); eat(')');
      vis = declare(n1, l1);
    } else {
      lst = newSlot();
      expr();
      if (n2 !== null) { // record: its keys, sorted, are taken once
        const rec = newSlot();
        emit(STORE, rec, 0); emit(LOAD, rec, 0); emit(BUILTIN, 4, 1); emit(STORE, lst, 0);
        v2 = rec;
      } else emit(STORE, lst, 0);
      emit(LOAD, lst, 0); emit(BUILTIN, 9, 1); emit(STORE, end, 0); // 9: length of a list, a list required
      emit(CONST, konst(0), 0); emit(STORE, idx, 0);
      vis = idx;
    }
    const top = here();
    const f = emit(FORR, idx | (end << 8) | (vis << 16), 0);
    if (lst >= 0) {
      const x = declare(n1, l1);
      emit(LOAD, lst, 0); emit(LOAD, idx, 0); emit(GETI, 0, 0); emit(STORE, x, 0);
      if (n2 !== null) {
        const y = declare(n2, l2);
        emit(LOAD, v2, 0); emit(LOAD, x, 0); emit(GETI, 0, 0); emit(STORE, y, 0);
      }
    }
    const loop = { breaks: [], continues: [] }; loops.push(loop);
    block(); loops.pop();
    const inc = emit(INCJ, idx, top);
    code[f + 2] = here();
    for (const b of loop.breaks) code[b + 1] = here();
    for (const c of loop.continues) code[c + 1] = inc;
    scopes.pop();
  }

  while (!is('eof')) {
    const line = L[p];
    eatKw('fn');
    const fname = name();
    if (KEYWORDS.has(fname) || BUILTINS.has(fname)) err(`'${fname}' is reserved`, line);
    if (fns.has(fname)) err(`function '${fname}' defined twice`, line);
    cur = { name: fname, index: fnList.length, entry: here(), nparams: 0, nslots: 0, calls: new Set(), line };
    fns.set(fname, cur); fnList.push(cur);
    scopes = [new Map()]; nslots = 0; loops = [];
    eat('(');
    while (!is(')')) { const pl = L[p]; declare(name(), pl); cur.nparams++; if (!is(')')) eat(','); }
    p++;
    if (cur.nparams > LIMITS.params) err('too many parameters', line);
    block();
    emit(CONST, konst(null), 0); emit(RET, 0, 0);
    cur.nslots = nslots;
  }
  for (const c of callSites) {
    const f = fns.get(c.name);
    if (!f) err(`unknown function '${c.name}'`, c.line);
    if (f.nparams !== c.nargs) err(`${c.name} takes ${f.nparams} argument(s)`, c.line);
    code[c.at + 1] = f.index;
  }
  const main = fns.get('main');
  if (!main || main.nparams !== 1) err('a program needs fn main(input)', 0);
  // Bounded class: no while and no recursion, so every loop runs over a range or a collection
  // whose length was taken before the loop started: such a program always ends.
  let recursive = false;
  const state = new Map();
  const visit = (f) => {
    state.set(f.name, 1);
    for (const callee of f.calls) {
      const s = state.get(callee);
      if (s === 1) recursive = true; else if (s === undefined) visit(fns.get(callee));
    }
    state.set(f.name, 2);
  };
  for (const f of fnList) if (!state.has(f.name)) visit(f);
  return {
    code: Int32Array.from(code), lines, consts,
    entry: fnList.map((f) => f.entry), nslots: fnList.map((f) => f.nslots), main: main.index,
    bounded: !usesWhile && !recursive,
    instructions: code.length / 3,
  };
}

// ---------------------------------------------------------------- run

/**
 * Runs a compiled program on a JSON-like input. Returns
 *   {ok:true,  out: canonical JSON text of the result, fuel: units used}
 *   {ok:false, error: 'out of fuel' | 'out of memory' | 'too deep' | 'fault', detail, line, fuel}
 * Never throws for anything a program or an input does.
 */
export function run(program, input, opts) {
  const fuelLimit = opts && opts.fuel !== undefined ? opts.fuel : LIMITS.fuel;
  const memLimit = opts && opts.memory !== undefined ? opts.memory : LIMITS.memory;
  const code = program.code, consts = program.consts, entries = program.entry, slots = program.nslots;
  let fuel = fuelLimit, mem = 0, pc = -1;

  const spend = (n) => { fuel -= n; if (fuel < 0) { fuel = 0; throw new Trap('out of fuel'); } };
  const alloc = (n) => { mem += n; if (mem > memLimit) throw new Trap('out of memory'); };

  function intake(v, depth) { // host JSON-like value -> box value, charged like any other work
    spend(1);
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') { if (!Number.isSafeInteger(v)) throw new Trap('fault', 'input holds a number that is not an integer'); return v + 0; }
    if (typeof v === 'string') { alloc(1 + (v.length >> 3)); return v; }
    if (depth >= LIMITS.nesting) throw new Trap('fault', 'input too deep');
    if (Array.isArray(v)) {
      alloc(1 + v.length);
      const out = new Array(v.length);
      for (let i = 0; i < v.length; i++) out[i] = intake(v[i], depth + 1);
      return out;
    }
    if (typeof v === 'object') {
      const ks = Object.keys(v);
      alloc(1 + ks.length);
      const out = new Map();
      for (let i = 0; i < ks.length; i++) out.set(ks[i], intake(v[ks[i]], depth + 1));
      return out;
    }
    throw new Trap('fault', 'input holds a value that is not data');
  }

  let outLen = 0;
  function emitOut(parts, s) { outLen += s.length; if (outLen > LIMITS.output) throw new Trap('fault', 'result too large'); parts.push(s); }
  function write(v, depth, parts) { // canonical text: record keys sorted by code unit, no spaces
    spend(1);
    if (v === null) return emitOut(parts, 'null');
    if (v === true) return emitOut(parts, 'true');
    if (v === false) return emitOut(parts, 'false');
    if (typeof v === 'number') return emitOut(parts, String(v));
    if (typeof v === 'string') { spend(v.length >> 5); return emitOut(parts, JSON.stringify(v)); }
    if (depth >= LIMITS.nesting) throw new Trap('fault', 'result too deep');
    if (Array.isArray(v)) {
      emitOut(parts, '[');
      for (let i = 0; i < v.length; i++) { if (i) emitOut(parts, ','); write(v[i], depth + 1, parts); }
      return emitOut(parts, ']');
    }
    const ks = Array.from(v.keys()).sort();
    spend(ks.length);
    emitOut(parts, '{');
    for (let i = 0; i < ks.length; i++) {
      spend(ks[i].length >> 5);
      emitOut(parts, (i ? ',' : '') + JSON.stringify(ks[i]) + ':');
      write(v.get(ks[i]), depth + 1, parts);
    }
    return emitOut(parts, '}');
  }

  const typeName = (v) => (v === null ? 'null' : typeof v === 'number' ? 'integer' : typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'boolean' : Array.isArray(v) ? 'list' : 'record');
  const badType = (what, v) => new Trap('fault', `${what}: found ${typeName(v)}`);

  try {
    const stack = [];
    const retPc = [], retBase = [];
    let base = 0, depth = 0;
    stack[0] = intake(input, 0);
    let sp = slots[program.main];
    pc = entries[program.main];
    for (;;) {
      if (fuel <= 0) throw new Trap('out of fuel');
      fuel--;
      const a = code[pc + 1];
      switch (code[pc]) {
        case CONST: stack[sp++] = consts[a]; break;
        case LOAD: stack[sp++] = stack[base + a]; break;
        case STORE: stack[base + a] = stack[--sp]; break;
        case POP: sp--; break;
        case ADD: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('+ needs integers', typeof x !== 'number' ? x : y);
          const r = x + y;
          if (r > MAXINT || r < -MAXINT) throw new Trap('fault', 'integer overflow');
          stack[sp - 1] = r; break;
        }
        case SUB: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('- needs integers', typeof x !== 'number' ? x : y);
          const r = x - y;
          if (r > MAXINT || r < -MAXINT) throw new Trap('fault', 'integer overflow');
          stack[sp - 1] = r; break;
        }
        case MUL: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('* needs integers', typeof x !== 'number' ? x : y);
          const r = x * y;
          if (r > MAXINT || r < -MAXINT) throw new Trap('fault', 'integer overflow');
          stack[sp - 1] = r + 0; break; // + 0 turns -0 into 0
        }
        case DIV: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('/ needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw new Trap('fault', 'division by zero');
          stack[sp - 1] = (x - x % y) / y + 0; break; // exact: x % y is exact, the rest divides evenly
        }
        case MOD: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('% needs integers', typeof x !== 'number' ? x : y);
          if (y === 0) throw new Trap('fault', 'division by zero');
          stack[sp - 1] = x % y + 0; break;
        }
        case NEG: {
          const x = stack[sp - 1];
          if (typeof x !== 'number') throw badType('- needs an integer', x);
          stack[sp - 1] = 0 - x; break;
        }
        case NOT: {
          const x = stack[sp - 1];
          if (typeof x !== 'boolean') throw badType('not needs a boolean', x);
          stack[sp - 1] = !x; break;
        }
        case EQ: case NE: {
          const y = stack[--sp], x = stack[sp - 1];
          if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) throw new Trap('fault', '== compares integers, strings, booleans and null only');
          stack[sp - 1] = (x === y) === (code[pc] === EQ); break;
        }
        case LT: case LE: case GT: case GE: {
          const y = stack[--sp], x = stack[sp - 1];
          if (typeof x !== 'number' || typeof y !== 'number') throw badType('< <= > >= need integers', typeof x !== 'number' ? x : y);
          const op = code[pc];
          stack[sp - 1] = op === LT ? x < y : op === LE ? x <= y : op === GT ? x > y : x >= y; break;
        }
        case JMP: pc = a; continue;
        case JF: {
          const x = stack[--sp];
          if (x === false) { pc = a; continue; }
          if (x !== true) throw badType('a condition must be a boolean', x);
          break;
        }
        case JFK: {
          const x = stack[sp - 1];
          if (x === false) { pc = a; continue; }
          if (x !== true) throw badType('and needs booleans', x);
          sp--; break;
        }
        case JTK: {
          const x = stack[sp - 1];
          if (x === true) { pc = a; continue; }
          if (x !== false) throw badType('or needs booleans', x);
          sp--; break;
        }
        case CHKB: {
          const x = stack[sp - 1];
          if (typeof x !== 'boolean') throw badType('and / or need booleans', x);
          break;
        }
        case MKLIST: {
          alloc(1 + a);
          const l = new Array(a);
          sp -= a;
          for (let i = 0; i < a; i++) l[i] = stack[sp + i];
          stack[sp++] = l; break;
        }
        case MKREC: {
          alloc(1 + a);
          const r = new Map();
          sp -= 2 * a;
          for (let i = 0; i < a; i++) r.set(stack[sp + 2 * i], stack[sp + 2 * i + 1]);
          stack[sp++] = r; break;
        }
        case GETF: {
          const o = stack[sp - 1];
          if (!(o instanceof Map)) throw badType(`.${consts[a]} needs a record`, o);
          const v = o.get(consts[a]);
          if (v === undefined) throw new Trap('fault', `no field '${consts[a]}'`);
          stack[sp - 1] = v; break;
        }
        case GETI: {
          const k = stack[--sp], o = stack[sp - 1];
          if (Array.isArray(o)) {
            if (typeof k !== 'number') throw badType('a list index must be an integer', k);
            if (k < 0 || k >= o.length) throw new Trap('fault', 'index out of range');
            stack[sp - 1] = o[k];
          } else if (o instanceof Map) {
            if (typeof k !== 'string') throw badType('a record key must be a string', k);
            const v = o.get(k);
            if (v === undefined) throw new Trap('fault', `no field '${k}'`);
            stack[sp - 1] = v;
          } else throw badType('[ ] needs a list or a record', o);
          break;
        }
        case SETF: {
          const v = stack[--sp], o = stack[--sp];
          if (!(o instanceof Map)) throw badType(`.${consts[a]} needs a record`, o);
          if (!o.has(consts[a])) alloc(1);
          o.set(consts[a], v); break;
        }
        case SETI: {
          const v = stack[--sp], k = stack[--sp], o = stack[--sp];
          if (Array.isArray(o)) {
            if (typeof k !== 'number') throw badType('a list index must be an integer', k);
            if (k < 0 || k >= o.length) throw new Trap('fault', 'index out of range');
            o[k] = v;
          } else if (o instanceof Map) {
            if (typeof k !== 'string') throw badType('a record key must be a string', k);
            if (!o.has(k)) alloc(1);
            o.set(k, v);
          } else throw badType('[ ] needs a list or a record', o);
          break;
        }
        case CALL: {
          if (depth >= LIMITS.depth) throw new Trap('too deep');
          depth++;
          retPc.push(pc + 3); retBase.push(base);
          base = sp - code[pc + 2];
          sp = base + slots[a];
          pc = entries[a];
          continue;
        }
        case RET: {
          const v = stack[sp - 1];
          if (depth === 0) {
            const parts = [];
            write(v, 0, parts);
            return { ok: true, out: parts.join(''), fuel: fuelLimit - fuel };
          }
          depth--;
          sp = base;
          base = retBase.pop();
          pc = retPc.pop();
          stack[sp++] = v;
          continue;
        }
        case BUILTIN: {
          switch (a) {
            case 0: { // len
              const x = stack[sp - 1];
              if (Array.isArray(x)) stack[sp - 1] = x.length; else if (x instanceof Map) stack[sp - 1] = x.size; else throw badType('len needs a list or a record', x);
              break;
            }
            case 9: { // the list of a for loop
              const x = stack[sp - 1];
              if (!Array.isArray(x)) throw badType(x instanceof Map ? 'for over a record takes two names: for key, value in record' : 'for needs a list, a record or a range', x);
              stack[sp - 1] = x.length; break;
            }
            case 1: { // push
              const v = stack[--sp], l = stack[sp - 1];
              if (!Array.isArray(l)) throw badType('push needs a list', l);
              alloc(1); l.push(v); stack[sp - 1] = null; break;
            }
            case 2: { // has
              const k = stack[--sp], r = stack[sp - 1];
              if (!(r instanceof Map)) throw badType('has needs a record', r);
              if (typeof k !== 'string') throw badType('a record key must be a string', k);
              stack[sp - 1] = r.has(k); break;
            }
            case 3: { // get
              const d = stack[--sp], k = stack[--sp], r = stack[sp - 1];
              if (!(r instanceof Map)) throw badType('get needs a record', r);
              if (typeof k !== 'string') throw badType('a record key must be a string', k);
              const v = r.get(k);
              stack[sp - 1] = v === undefined ? d : v; break;
            }
            case 4: { // keys, sorted by code unit
              const r = stack[sp - 1];
              if (!(r instanceof Map)) throw badType('keys (and for key, value in) need a record', r);
              spend(r.size); alloc(1 + r.size);
              stack[sp - 1] = Array.from(r.keys()).sort(); break;
            }
            case 5: { // list(n, v)
              const v = stack[--sp], n = stack[sp - 1];
              if (typeof n !== 'number') throw badType('list needs a length', n);
              if (typeof v === 'object' && v !== null) throw new Trap('fault', 'list(n, v): v must be an integer, a string, a boolean or null');
              if (n < 0) throw new Trap('fault', 'list needs a length of 0 or more');
              spend(n); alloc(1 + n);
              const l = new Array(n);
              for (let i = 0; i < n; i++) l[i] = v;
              stack[sp - 1] = l; break;
            }
            case 6: case 7: { // min, max
              const y = stack[--sp], x = stack[sp - 1];
              if (typeof x !== 'number' || typeof y !== 'number') throw badType('min / max need integers', typeof x !== 'number' ? x : y);
              stack[sp - 1] = a === 6 ? (x < y ? x : y) : (x > y ? x : y); break;
            }
            default: { // abs
              const x = stack[sp - 1];
              if (typeof x !== 'number') throw badType('abs needs an integer', x);
              stack[sp - 1] = x < 0 ? 0 - x : x; break;
            }
          }
          break;
        }
        case FORR: {
          const i = stack[base + (a & 255)], e = stack[base + ((a >> 8) & 255)];
          if (typeof i !== 'number' || typeof e !== 'number') throw badType('range needs integers', typeof i !== 'number' ? i : e);
          if (i >= e) { pc = code[pc + 2]; continue; }
          stack[base + (a >> 16)] = i; break;
        }
        case INCJ: stack[base + a]++; pc = code[pc + 2]; continue;
        default: throw new Trap('fault', 'bad instruction');
      }
      pc += 3;
    }
  } catch (e) {
    if (e instanceof Trap) {
      const r = { ok: false, error: e.error, detail: e.detail, line: pc >= 0 ? program.lines[pc / 3] : 0, fuel: fuelLimit - fuel };
      return r;
    }
    // Anything else is a defect of the box itself; a production box must make this unreachable.
    return { ok: false, error: 'box defect', detail: String(e && e.message), line: 0, fuel: fuelLimit - fuel };
  }
}

/** The text that is hashed for a run: the canonical result (or the failure) plus the fuel used. */
export function receipt(r) {
  return r.ok ? `ok|${r.fuel}|${r.out}` : `${r.error}|${r.fuel}|${r.detail}|${r.line}`;
}
