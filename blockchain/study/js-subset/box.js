// Study prototype, candidate C: a subset of JavaScript run by our own interpreter.
// Not product code: nothing outside blockchain/study/js-subset/ may import it.
//
//   const program = compile(source);            // throws BoxSyntaxError: the program is refused
//   const r = program.run(input, { fuel, mem, depth });
//   r = { status: 'ok' | 'out of fuel' | 'out of memory' | 'too deep' | 'error',
//         output: canonical JSON text or null, error: text or null, fuel: used, mem: used }
//
// No eval, no Function, no host object is ever handed to a program. Box values are: null, true,
// false, integers (host numbers that are always safe integers, never -0), strings, arrays (host
// arrays the program can touch only through the operations below) and records (host Maps: no
// prototype, so "__proto__" and "constructor" are ordinary keys).

const MAX = 9007199254740991;
const LIMITS = Object.freeze({ source: 65536, nest: 120, depth: 150, output: 1048576, valueDepth: 64 });
export const DEFAULTS = Object.freeze({ fuel: 1000000, mem: 1000000, depth: 2500 });

export class BoxSyntaxError extends Error {}

class Stop {
  constructor(status, message) { this.status = status; this.message = message; }
}
const OOF = new Stop('out of fuel', 'out of fuel');
const OOM = new Stop('out of memory', 'out of memory');
const DEEP = new Stop('too deep', 'too deep');
const fail = (m) => new Stop('error', m);

const KEYWORDS = new Set(['function', 'let', 'const', 'if', 'else', 'while', 'for', 'of', 'return', 'break', 'continue', 'true', 'false', 'null']);
const BANNED = new Set(['var', 'new', 'this', 'class', 'try', 'catch', 'finally', 'throw', 'typeof', 'delete', 'in', 'instanceof', 'async', 'await', 'yield', 'switch', 'case', 'default', 'do', 'import', 'export', 'void', 'with', 'super', 'extends', 'static', 'enum', 'debugger', 'undefined', 'NaN', 'Infinity']);
const BUILTINS = new Map([['len', 1], ['keys', 1], ['has', 2], ['del', 2], ['push', 2], ['pop', 1], ['slice', 3], ['fill', 2], ['min', 2], ['max', 2], ['abs', 1], ['div', 2], ['str', 1], ['type', 1]]);
const PREC = new Map([['||', 1], ['&&', 2], ['===', 3], ['!==', 3], ['<', 4], ['<=', 4], ['>', 4], ['>=', 4], ['+', 5], ['-', 5], ['*', 6], ['%', 6]]);
const NOT_IN = new Map([['==', 'use ==='], ['!=', 'use !=='], ['/', 'integers only: use div(a, b)'], ['**', 'no power operator'], ['=>', 'no arrow functions'], ['&', 'no bitwise operators'], ['|', 'no bitwise operators'], ['^', 'no bitwise operators'], ['~', 'no bitwise operators'], ['`', 'no template strings']]);
const PUNCT3 = ['===', '!==', '...'];
const PUNCT2 = ['<=', '>=', '&&', '||', '+=', '-=', '*=', '++', '--', '=>', '==', '!=', '**'];
const PUNCT1 = '(){}[];,.:?=<>+-*%!/&|^~`';

// ---------------------------------------------------------------- tokens

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0, line = 1;
  const err = (m) => new BoxSyntaxError(`line ${line}: ${m}`);
  const isWord = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || (c >= 48 && c <= 57);
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 10) { line++; i++; continue; }
    if (c === 32 || c === 9 || c === 13) { i++; continue; }
    if (c === 47 && src.charCodeAt(i + 1) === 47) { while (i < n && src.charCodeAt(i) !== 10) i++; continue; }
    if (c === 47 && src.charCodeAt(i + 1) === 42) {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) throw err('comment never ends');
      for (let j = i; j < e; j++) if (src.charCodeAt(j) === 10) line++;
      i = e + 2; continue;
    }
    if (c >= 48 && c <= 57) {
      let j = i;
      while (j < n && src.charCodeAt(j) >= 48 && src.charCodeAt(j) <= 57) j++;
      const text = src.slice(i, j);
      if (j < n && (src.charCodeAt(j) === 46 || isWord(src.charCodeAt(j)))) throw err('numbers are whole decimal integers only');
      if (text.length > 1 && text.charCodeAt(0) === 48) throw err('no leading zero in a number');
      const v = Number(text);
      if (!(v <= MAX)) throw err('number too large');
      toks.push({ t: 'num', v, line }); i = j; continue;
    }
    if (isWord(c)) {
      let j = i;
      while (j < n && isWord(src.charCodeAt(j))) j++;
      toks.push({ t: 'id', v: src.slice(i, j), line }); i = j; continue;
    }
    if (c === 34 || c === 39) {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw err('string never ends');
        const d = src.charCodeAt(j);
        if (d === c) break;
        if (d < 32) throw err('line break or control character inside a string');
        if (d === 92) {
          const e = src[j + 1];
          if (e === 'n') s += '\n'; else if (e === 't') s += '\t'; else if (e === '\\') s += '\\';
          else if (e === '"') s += '"'; else if (e === "'") s += "'";
          else throw err('only \\n \\t \\\\ \\" \\\' escapes exist');
          j += 2; continue;
        }
        s += src[j]; j++;
      }
      toks.push({ t: 'str', v: s, line }); i = j + 1; continue;
    }
    const three = src.substr(i, 3), two = src.substr(i, 2);
    if (PUNCT3.includes(three)) { toks.push({ t: 'p', v: three, line }); i += 3; continue; }
    if (PUNCT2.includes(two)) { toks.push({ t: 'p', v: two, line }); i += 2; continue; }
    if (PUNCT1.includes(src[i])) { toks.push({ t: 'p', v: src[i], line }); i++; continue; }
    throw err(`character ${JSON.stringify(src[i])} is not in the language`);
  }
  toks.push({ t: 'eof', v: 'end of program', line });
  return toks;
}

// ---------------------------------------------------------------- parser (source -> tree)

function parse(src) {
  if (typeof src !== 'string') throw new BoxSyntaxError('source must be text');
  if (src.length > LIMITS.source) throw new BoxSyntaxError('source too long');
  const toks = tokenize(src);
  let p = 0, nest = 0;
  const err = (m, t = toks[p]) => new BoxSyntaxError(`line ${t.line}: ${m}`);
  const isP = (v) => toks[p].t === 'p' && toks[p].v === v;
  const isW = (v) => toks[p].t === 'id' && toks[p].v === v;
  const eatP = (v) => { if (isP(v)) { p++; return true; } return false; };
  const needP = (v) => { if (!eatP(v)) throw err(`expected "${v}" but found "${toks[p].v}"`); };
  const deeper = () => { if (++nest > LIMITS.nest) throw err('nested too deep'); };
  const node = (n, kids) => {
    let d = 0;
    for (const c of kids) if (c && c.d > d) d = c.d;
    n.d = d + 1;
    if (n.d > LIMITS.depth) throw err('nested too deep');
    return n;
  };
  const newName = (what) => {
    const t = toks[p];
    if (t.t !== 'id') throw err(`expected ${what} but found "${t.v}"`);
    if (KEYWORDS.has(t.v) || BANNED.has(t.v)) throw err(`"${t.v}" cannot be a name`);
    if (BUILTINS.has(t.v)) throw err(`"${t.v}" is a built-in function and cannot be redefined`);
    p++;
    return t.v;
  };

  function expr() { deeper(); const e = ternary(); nest--; return e; }
  function ternary() {
    const line = toks[p].line;
    const c = binary(1);
    if (!eatP('?')) return c;
    const a = expr(); needP(':'); const b = expr();
    return node({ k: 'cond', c, a, b, line }, [c, a, b]);
  }
  function binary(min) {
    let a = unary();
    for (;;) {
      const t = toks[p];
      if (t.t !== 'p') break;
      const pr = PREC.get(t.v);
      if (pr === undefined) { if (NOT_IN.has(t.v)) throw err(`"${t.v}" is not in the language: ${NOT_IN.get(t.v)}`); break; }
      if (pr < min) break;
      p++;
      const b = binary(pr + 1);
      a = node({ k: t.v === '&&' ? 'and' : t.v === '||' ? 'or' : 'bin', op: t.v, a, b, line: t.line }, [a, b]);
    }
    return a;
  }
  function unary() {
    const t = toks[p];
    if (isP('!') || isP('-')) {
      p++; deeper();
      const a = unary(); nest--;
      return node({ k: t.v === '!' ? 'not' : 'neg', a, line: t.line }, [a]);
    }
    if (isP('+') || isP('++') || isP('--')) throw err(`a value cannot start with "${t.v}"`);
    return postfix();
  }
  function postfix() {
    let o = primary();
    for (;;) {
      const t = toks[p];
      if (eatP('[')) { const i = expr(); needP(']'); o = node({ k: 'index', o, i, line: t.line }, [o, i]); continue; }
      if (eatP('.')) {
        const w = toks[p];
        if (w.t !== 'id') throw err('expected a property name after "."');
        p++;
        if (isP('(')) throw err(`no methods: write a built-in function instead, e.g. push(a, v) and not a.${w.v}(v)`);
        o = node({ k: 'member', o, name: w.v, line: t.line }, [o]); continue;
      }
      if (isP('(')) throw err('only a function named at top level, or a built-in, can be called');
      return o;
    }
  }
  function primary() {
    const t = toks[p];
    if (t.t === 'num') { p++; return node({ k: 'lit', v: t.v }, []); }
    if (t.t === 'str') { p++; return node({ k: 'lit', v: t.v }, []); }
    if (t.t === 'id') {
      if (t.v === 'true') { p++; return node({ k: 'lit', v: true }, []); }
      if (t.v === 'false') { p++; return node({ k: 'lit', v: false }, []); }
      if (t.v === 'null') { p++; return node({ k: 'lit', v: null }, []); }
      if (t.v === 'function') throw err('functions are declared at top level only; a function is not a value');
      if (t.v === 'undefined') throw err('there is no undefined: use null');
      if (KEYWORDS.has(t.v) || BANNED.has(t.v)) throw err(`"${t.v}" is not in the language here`);
      p++;
      if (eatP('(')) {
        const args = [];
        if (!eatP(')')) { do { args.push(expr()); } while (eatP(',')); needP(')'); }
        return node({ k: 'call', name: t.v, args, line: t.line }, args);
      }
      return node({ k: 'var', name: t.v, line: t.line }, []);
    }
    if (eatP('(')) { const e = expr(); needP(')'); return e; }
    if (eatP('[')) {
      const items = [], kids = [];
      while (!isP(']')) {
        const spread = eatP('...');
        const e = expr(); kids.push(e);
        items.push({ spread, e });
        if (!eatP(',')) break;
      }
      needP(']');
      return node({ k: 'array', items, line: t.line }, kids);
    }
    if (eatP('{')) {
      const items = [], kids = [];
      while (!isP('}')) {
        if (eatP('...')) { const e = expr(); kids.push(e); items.push({ spread: true, e }); }
        else if (eatP('[')) {
          const ke = expr(); needP(']'); needP(':');
          const e = expr(); kids.push(ke, e); items.push({ ke, e });
        } else {
          const w = toks[p];
          if (w.t !== 'id' && w.t !== 'str') throw err('expected a key (a name or a string)');
          p++;
          let e;
          if (eatP(':')) e = expr();
          else {
            if (w.t !== 'id' || KEYWORDS.has(w.v) || BANNED.has(w.v)) throw err('expected ":" after the key');
            e = node({ k: 'var', name: w.v, line: w.line }, []);
          }
          kids.push(e); items.push({ key: w.v, e });
        }
        if (!eatP(',')) break;
      }
      needP('}');
      return node({ k: 'record', items, line: t.line }, kids);
    }
    if (t.t === 'p' && NOT_IN.has(t.v)) throw err(`"${t.v}" is not in the language: ${NOT_IN.get(t.v)}`);
    throw err(`unexpected "${t.v}"`);
  }

  function block() {
    const line = toks[p].line;
    needP('{');
    const body = [];
    while (!isP('}')) {
      if (toks[p].t === 'eof') throw err('a "{" is never closed');
      body.push(statement());
    }
    p++;
    return node({ k: 'block', body, line }, body);
  }
  function simple() {
    const t = toks[p];
    const e = expr();
    const op = toks[p];
    if (op.t === 'p' && (op.v === '=' || op.v === '+=' || op.v === '-=' || op.v === '*=' || op.v === '++' || op.v === '--')) {
      if (e.k !== 'var' && e.k !== 'index' && e.k !== 'member') throw err('this cannot be assigned to');
      p++;
      if (op.v === '++' || op.v === '--') {
        const one = node({ k: 'lit', v: 1 }, []);
        return node({ k: 'assign', target: e, op: op.v === '++' ? '+' : '-', e: one, line: t.line }, [e, one]);
      }
      const v = expr();
      return node({ k: 'assign', target: e, op: op.v === '=' ? null : op.v[0], e: v, line: t.line }, [e, v]);
    }
    if (e.k !== 'call') throw err('a statement must be an assignment or a call', t);
    return node({ k: 'expr', e, line: t.line }, [e]);
  }
  function statement() { deeper(); const s = statement1(); nest--; return s; }
  function statement1() {
    const t = toks[p];
    const line = t.line;
    if (isP('{')) return block();
    if (t.t === 'id') {
      if (t.v === 'let' || t.v === 'const') {
        p++;
        const name = newName('a variable name');
        if (!isP('=')) throw err('a variable must be given a value when it is declared');
        p++;
        const e = expr(); needP(';');
        return node({ k: 'let', name, isConst: t.v === 'const', e, line }, [e]);
      }
      if (t.v === 'if') {
        p++; needP('(');
        const c = expr(); needP(')');
        const a = block();
        let b = null;
        if (isW('else')) { p++; b = isW('if') ? statement() : block(); }
        return node({ k: 'if', c, a, b, line }, [c, a, b]);
      }
      if (t.v === 'while') {
        p++; needP('(');
        const c = expr(); needP(')');
        const body = block();
        return node({ k: 'while', c, body, line }, [c, body]);
      }
      if (t.v === 'for') {
        p++; needP('(');
        if (!isW('let') && !isW('const')) throw err('a for loop starts with "let name = ..." or "const name of ..."');
        p++;
        const name = newName('a variable name');
        if (isW('of')) {
          p++;
          const e = expr(); needP(')');
          const body = block();
          return node({ k: 'forof', name, e, body, line }, [e, body]);
        }
        needP('=');
        const init = expr(); needP(';');
        const c = expr(); needP(';');
        const update = simple(); needP(')');
        const body = block();
        return node({ k: 'for', name, init, c, update, body, line }, [init, c, update, body]);
      }
      if (t.v === 'return') {
        p++;
        if (eatP(';')) return node({ k: 'return', e: null, line }, []);
        const e = expr(); needP(';');
        return node({ k: 'return', e, line }, [e]);
      }
      if (t.v === 'break' || t.v === 'continue') { p++; needP(';'); return node({ k: t.v, line }, []); }
      if (t.v === 'function') throw err('functions are declared at top level only');
      if (BANNED.has(t.v)) throw err(`"${t.v}" is not in the language`);
    }
    const s = simple(); needP(';');
    return s;
  }

  const functions = [], constants = [];
  while (toks[p].t !== 'eof') {
    const line = toks[p].line;
    if (isW('function')) {
      p++;
      const name = newName('a function name');
      needP('(');
      const params = [];
      if (!eatP(')')) { do { params.push(newName('a parameter name')); } while (eatP(',')); needP(')'); }
      functions.push({ name, params, body: block(), line });
    } else if (isW('const')) {
      p++;
      const name = newName('a constant name');
      needP('=');
      const e = expr(); needP(';');
      constants.push({ name, e, line });
    } else throw err('at top level only "function name(...) {...}" and "const NAME = ...;" are allowed');
  }
  return { functions, constants };
}

// ---------------------------------------------------------------- values

const typeOf = (x) => (x === null ? 'null' : typeof x === 'number' ? 'int' : typeof x === 'string' ? 'string' : typeof x === 'boolean' ? 'bool' : Array.isArray(x) ? 'array' : 'record');

// A host JSON value becomes a box value (a copy: the program never holds a host object).
function toBox(v, d) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw fail('input holds a number that is not a safe integer');
    return v + 0;
  }
  if (d >= LIMITS.valueDepth) throw fail('input nested too deep');
  if (Array.isArray(v)) {
    const a = new Array(v.length);
    for (let i = 0; i < v.length; i++) a[i] = toBox(v[i], d + 1);
    return a;
  }
  if (typeof v === 'object') {
    const m = new Map();
    for (const k of Object.keys(v)) m.set(k, toBox(v[k], d + 1));
    return m;
  }
  throw fail('input holds a value that is not JSON');
}

// Canonical text of a host JSON value, in the same form as a program's output (for comparisons).
export function canonical(v) {
  if (v === null || typeof v === 'boolean') return String(v);
  if (typeof v === 'number') { if (!Number.isSafeInteger(v)) throw new Error('not a safe integer'); return String(v + 0); }
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

// ---------------------------------------------------------------- compiler (tree -> closures)

function compileTree(ast) {
  // The meters of the run in progress. One program object runs one call at a time.
  let fuel = 0, mem = 0, depth = 0, depthLimit = 0, ret = null, G = [], outLen = 0;
  const funcs = new Map();
  const globals = new Map();
  const cerr = (line, m) => new BoxSyntaxError(`line ${line}: ${m}`);

  const lookup = (cx, name, line) => {
    for (let i = cx.scopes.length - 1; i >= 0; i--) { const v = cx.scopes[i].get(name); if (v) return v; }
    const g = globals.get(name);
    if (g) return g;
    throw cerr(line, `unknown name "${name}"`);
  };
  const declare = (cx, name, isConst, line) => {
    for (const s of cx.scopes) if (s.has(name)) throw cerr(line, `"${name}" is already declared (no shadowing)`);
    if (globals.has(name) || funcs.has(name)) throw cerr(line, `"${name}" is already declared at top level`);
    const v = { slot: cx.n++, isConst, global: cx.isGlobal };
    cx.scopes[cx.scopes.length - 1].set(name, v);
    return v;
  };

  const num = (x, what) => { if (typeof x !== 'number') throw fail(`${what} needs an integer, got ${typeOf(x)}`); return x; };
  const inRange = (r) => { if (r > MAX || r < -MAX) throw fail('integer out of range'); return r; };
  function add(x, y) {
    if (typeof x === 'number' && typeof y === 'number') { const r = x + y; if (r > MAX || r < -MAX) throw fail('integer out of range'); return r; }
    const tx = typeof x, ty = typeof y;
    if ((tx === 'string' && (ty === 'string' || ty === 'number')) || (tx === 'number' && ty === 'string')) {
      const r = '' + x + y;
      mem -= r.length; if (mem < 0) throw OOM;
      return r;
    }
    throw fail(`cannot add ${typeOf(x)} and ${typeOf(y)}`);
  }
  const ARITH = {
    '+': add,
    '-': (x, y) => inRange(num(x, '"-"') - num(y, '"-"')),
    '*': (x, y) => inRange(num(x, '"*"') * num(y, '"*"') + 0),
    '%': (x, y) => { num(x, '"%"'); if (num(y, '"%"') === 0) throw fail('division by zero'); return x % y + 0; },
  };
  const order = (x, y, op) => {
    if ((typeof x === 'number' && typeof y === 'number') || (typeof x === 'string' && typeof y === 'string')) return;
    throw fail(`"${op}" compares two integers or two strings, got ${typeOf(x)} and ${typeOf(y)}`);
  };
  const bool = (x, what) => { if (x !== true && x !== false) throw fail(`${what} needs true or false, got ${typeOf(x)}`); return x; };
  function readIndex(o, i) {
    if (Array.isArray(o)) { num(i, 'an array index'); return i >= 0 && i < o.length ? o[i] : null; }
    if (o instanceof Map) { if (typeof i !== 'string') throw fail(`a record key is a string, got ${typeOf(i)}`); const v = o.get(i); return v === undefined ? null : v; }
    if (typeof o === 'string') { num(i, 'a string index'); if (i < 0 || i >= o.length) return null; if (--mem < 0) throw OOM; return o[i]; }
    throw fail(`cannot read a property of ${typeOf(o)}`);
  }
  function readMember(o, name) {
    if (o instanceof Map) { const v = o.get(name); return v === undefined ? null : v; }
    if (name === 'length' && (Array.isArray(o) || typeof o === 'string')) return o.length;
    throw fail(`cannot read .${name} of ${typeOf(o)}`);
  }
  function writeIndex(o, i, v) {
    if (Array.isArray(o)) {
      num(i, 'an array index');
      if (i >= 0 && i < o.length) { o[i] = v; return; }
      if (i === o.length) { if (--mem < 0) throw OOM; o.push(v); return; }
      throw fail('array index out of range (an array grows only at its end)');
    }
    if (o instanceof Map) {
      if (typeof i !== 'string') throw fail(`a record key is a string, got ${typeOf(i)}`);
      if (!o.has(i)) { mem -= 1 + (i.length >> 4); if (mem < 0) throw OOM; }
      o.set(i, v); return;
    }
    throw fail(`cannot write a property of ${typeOf(o)}`);
  }
  const arr = (x, what) => { if (!Array.isArray(x)) throw fail(`${what} needs an array, got ${typeOf(x)}`); return x; };
  const rec = (x, what) => { if (!(x instanceof Map)) throw fail(`${what} needs a record, got ${typeOf(x)}`); return x; };
  const charge = (n) => { fuel -= n; if (fuel < 0) throw OOF; mem -= n + 1; if (mem < 0) throw OOM; };
  const sortedKeys = (m) => { const ks = new Array(m.size); let i = 0; for (const k of m.keys()) ks[i++] = k; return ks.sort(); };

  const IMPL = {
    len: (x) => { if (Array.isArray(x) || typeof x === 'string') return x.length; return rec(x, 'len').size; },
    keys: (r) => { rec(r, 'keys'); charge(r.size); return sortedKeys(r); },
    has: (r, k) => { rec(r, 'has'); if (typeof k !== 'string') throw fail('a record key is a string'); return r.has(k); },
    del: (r, k) => { rec(r, 'del'); if (typeof k !== 'string') throw fail('a record key is a string'); return r.delete(k); },
    push: (a, v) => { arr(a, 'push'); if (--mem < 0) throw OOM; a.push(v); return a.length; },
    pop: (a) => { arr(a, 'pop'); return a.length ? a.pop() : null; },
    slice: (a, from, to) => {
      if (!Array.isArray(a) && typeof a !== 'string') throw fail('slice needs an array or a string');
      num(from, 'slice'); num(to, 'slice');
      const lo = from < 0 ? 0 : from > a.length ? a.length : from;
      const hi = to < lo ? lo : to > a.length ? a.length : to;
      charge(hi - lo);
      return a.slice(lo, hi);
    },
    fill: (n, v) => { num(n, 'fill'); if (n < 0) throw fail('fill needs a count of 0 or more'); charge(n); return new Array(n).fill(v); },
    min: (a, b) => (num(a, 'min') < num(b, 'min') ? a : b),
    max: (a, b) => (num(a, 'max') > num(b, 'max') ? a : b),
    abs: (a) => (num(a, 'abs') < 0 ? 0 - a : a),
    // truncating division, exact: (a - a % b) is a multiple of b, so the quotient is an integer
    div: (a, b) => { num(a, 'div'); if (num(b, 'div') === 0) throw fail('division by zero'); return (a - a % b) / b + 0; },
    str: (x) => { if (typeof x === 'string') return x; const s = String(num(x, 'str')); mem -= s.length; if (mem < 0) throw OOM; return s; },
    type: typeOf,
  };

  function cexpr(n, cx) {
    switch (n.k) {
      case 'lit': { const v = n.v; return () => v; }
      case 'var': {
        const v = lookup(cx, n.name, n.line); const slot = v.slot;
        return v.global ? () => G[slot] : (f) => f[slot];
      }
      case 'bin': {
        const a = cexpr(n.a, cx), b = cexpr(n.b, cx), op = n.op;
        switch (op) {
          case '+': return (f) => {
            if (--fuel < 0) throw OOF;
            const x = a(f), y = b(f);
            if (typeof x === 'number' && typeof y === 'number') { const r = x + y; if (r > MAX || r < -MAX) throw fail('integer out of range'); return r; }
            return add(x, y);
          };
          case '-': return (f) => {
            if (--fuel < 0) throw OOF;
            const x = a(f), y = b(f);
            if (typeof x !== 'number' || typeof y !== 'number') throw fail(`"-" needs two integers, got ${typeOf(x)} and ${typeOf(y)}`);
            const r = x - y; if (r > MAX || r < -MAX) throw fail('integer out of range'); return r;
          };
          case '*': { const g = ARITH['*']; return (f) => { if (--fuel < 0) throw OOF; const x = a(f); return g(x, b(f)); }; }
          case '%': { const g = ARITH['%']; return (f) => { if (--fuel < 0) throw OOF; const x = a(f); return g(x, b(f)); }; }
          case '===': return (f) => { if (--fuel < 0) throw OOF; const x = a(f); return x === b(f); };
          case '!==': return (f) => { if (--fuel < 0) throw OOF; const x = a(f); return x !== b(f); };
          case '<': return (f) => { if (--fuel < 0) throw OOF; const x = a(f), y = b(f); if (typeof x !== 'number' || typeof y !== 'number') order(x, y, op); return x < y; };
          case '<=': return (f) => { if (--fuel < 0) throw OOF; const x = a(f), y = b(f); if (typeof x !== 'number' || typeof y !== 'number') order(x, y, op); return x <= y; };
          case '>': return (f) => { if (--fuel < 0) throw OOF; const x = a(f), y = b(f); if (typeof x !== 'number' || typeof y !== 'number') order(x, y, op); return x > y; };
          case '>=': return (f) => { if (--fuel < 0) throw OOF; const x = a(f), y = b(f); if (typeof x !== 'number' || typeof y !== 'number') order(x, y, op); return x >= y; };
        }
        throw cerr(n.line, `unknown operator ${op}`);
      }
      case 'and': { const a = cexpr(n.a, cx), b = cexpr(n.b, cx); return (f) => { if (--fuel < 0) throw OOF; return bool(a(f), '"&&"') ? bool(b(f), '"&&"') : false; }; }
      case 'or': { const a = cexpr(n.a, cx), b = cexpr(n.b, cx); return (f) => { if (--fuel < 0) throw OOF; return bool(a(f), '"||"') ? true : bool(b(f), '"||"'); }; }
      case 'not': { const a = cexpr(n.a, cx); return (f) => { if (--fuel < 0) throw OOF; return !bool(a(f), '"!"'); }; }
      case 'neg': { const a = cexpr(n.a, cx); return (f) => { if (--fuel < 0) throw OOF; return 0 - num(a(f), 'unary "-"'); }; }
      case 'cond': {
        const c = cexpr(n.c, cx), a = cexpr(n.a, cx), b = cexpr(n.b, cx);
        return (f) => { if (--fuel < 0) throw OOF; return bool(c(f), 'a condition') ? a(f) : b(f); };
      }
      case 'index': {
        const o = cexpr(n.o, cx), i = cexpr(n.i, cx);
        return (f) => {
          if (--fuel < 0) throw OOF;
          const x = o(f), y = i(f);
          if (typeof y === 'number' && Array.isArray(x)) return y >= 0 && y < x.length ? x[y] : null;
          return readIndex(x, y);
        };
      }
      case 'member': {
        const o = cexpr(n.o, cx), name = n.name;
        return (f) => {
          if (--fuel < 0) throw OOF;
          const x = o(f);
          if (x instanceof Map) { const v = x.get(name); return v === undefined ? null : v; }
          return readMember(x, name);
        };
      }
      case 'array': {
        const items = n.items.map((it) => ({ spread: it.spread, e: cexpr(it.e, cx) }));
        const count = items.length;
        return (f) => {
          fuel -= 1 + count; if (fuel < 0) throw OOF;
          mem -= 1 + count; if (mem < 0) throw OOM;
          const out = [];
          for (let i = 0; i < count; i++) {
            const v = items[i].e(f);
            if (items[i].spread) { arr(v, '"..." in an array'); charge(v.length); for (let j = 0; j < v.length; j++) out.push(v[j]); } else out.push(v);
          }
          return out;
        };
      }
      case 'record': {
        const items = n.items.map((it) => ({ spread: !!it.spread, key: it.key, ke: it.ke ? cexpr(it.ke, cx) : null, e: cexpr(it.e, cx) }));
        const count = items.length;
        return (f) => {
          fuel -= 1 + count; if (fuel < 0) throw OOF;
          mem -= 1 + count; if (mem < 0) throw OOM;
          const out = new Map();
          for (let i = 0; i < count; i++) {
            const it = items[i];
            if (it.spread) { const v = rec(it.e(f), '"..." in a record'); charge(v.size); for (const [k, x] of v) out.set(k, x); continue; }
            let key = it.key;
            if (it.ke) { key = it.ke(f); if (typeof key !== 'string') throw fail(`a record key is a string, got ${typeOf(key)}`); }
            out.set(key, it.e(f));
          }
          return out;
        };
      }
      case 'call': {
        const args = n.args.map((a) => cexpr(a, cx));
        const na = args.length;
        if (BUILTINS.has(n.name)) {
          if (BUILTINS.get(n.name) !== na) throw cerr(n.line, `${n.name} takes ${BUILTINS.get(n.name)} argument(s)`);
          const g = IMPL[n.name];
          const [a, b, c] = args;
          if (na === 1) return (f) => { if (--fuel < 0) throw OOF; return g(a(f)); };
          if (na === 2) return (f) => { if (--fuel < 0) throw OOF; const x = a(f); return g(x, b(f)); };
          return (f) => { if (--fuel < 0) throw OOF; const x = a(f), y = b(f); return g(x, y, c(f)); };
        }
        const fn = funcs.get(n.name);
        if (!fn) throw cerr(n.line, `unknown function "${n.name}"`);
        if (cx.isGlobal) throw cerr(n.line, 'a top-level constant cannot call a function of the program');
        if (fn.argc !== na) throw cerr(n.line, `${n.name} takes ${fn.argc} argument(s)`);
        return (f) => {
          if (--fuel < 0) throw OOF;
          const nf = new Array(fn.nslots);
          for (let i = 0; i < na; i++) nf[i] = args[i](f);
          depth += fn.weight; if (depth > depthLimit) throw DEEP;
          const c = fn.body(nf);
          depth -= fn.weight;
          if (c === 3) { const v = ret; ret = null; return v; }
          return null;
        };
      }
    }
    throw cerr(n.line || 0, `unknown tree node ${n.k}`);
  }

  // A statement closure returns 0 (go on), 1 (break), 2 (continue) or 3 (return; value in ret).
  function cblock(n, cx, scope) {
    cx.scopes.push(scope || new Map());
    const body = n.body.map((s) => cstmt(s, cx));
    cx.scopes.pop();
    const count = body.length;
    if (count === 1) return body[0];
    return (f) => {
      for (let i = 0; i < count; i++) { const c = body[i](f); if (c !== 0) return c; }
      return 0;
    };
  }
  function cstmt(n, cx) {
    switch (n.k) {
      case 'block': return cblock(n, cx);
      case 'let': {
        const e = cexpr(n.e, cx);
        const slot = declare(cx, n.name, n.isConst, n.line).slot;
        return (f) => { if (--fuel < 0) throw OOF; f[slot] = e(f); return 0; };
      }
      case 'assign': {
        const t = n.target, e = cexpr(n.e, cx), g = n.op ? ARITH[n.op] : null;
        if (t.k === 'var') {
          const v = lookup(cx, t.name, t.line);
          if (v.isConst || v.global) throw cerr(n.line, `"${t.name}" is a constant and cannot be assigned`);
          const slot = v.slot;
          if (!g) return (f) => { if (--fuel < 0) throw OOF; f[slot] = e(f); return 0; };
          return (f) => { if (--fuel < 0) throw OOF; f[slot] = g(f[slot], e(f)); return 0; };
        }
        const o = cexpr(t.o, cx);
        const i = t.k === 'index' ? cexpr(t.i, cx) : null, name = t.name;
        if (t.k === 'member' && !g) return (f) => { if (--fuel < 0) throw OOF; const x = o(f); writeIndex(rec(x, 'writing .' + name), name, e(f)); return 0; };
        return (f) => {
          if (--fuel < 0) throw OOF;
          const x = o(f);
          const key = i ? i(f) : name;
          if (!i) rec(x, 'writing .' + name);
          if (!g) { writeIndex(x, key, e(f)); return 0; }
          const old = readIndex(x, key);
          writeIndex(x, key, g(old, e(f)));
          return 0;
        };
      }
      case 'expr': { const e = cexpr(n.e, cx); return (f) => { if (--fuel < 0) throw OOF; e(f); return 0; }; }
      case 'if': {
        const c = cexpr(n.c, cx), a = cstmt(n.a, cx), b = n.b ? cstmt(n.b, cx) : null;
        if (!b) return (f) => { if (--fuel < 0) throw OOF; return bool(c(f), 'an if condition') ? a(f) : 0; };
        return (f) => { if (--fuel < 0) throw OOF; return bool(c(f), 'an if condition') ? a(f) : b(f); };
      }
      case 'while': {
        const c = cexpr(n.c, cx);
        cx.loops++; const body = cstmt(n.body, cx); cx.loops--;
        return (f) => {
          for (;;) {
            if (--fuel < 0) throw OOF;
            if (!bool(c(f), 'a while condition')) return 0;
            const r = body(f);
            if (r === 1) return 0;
            if (r === 3) return 3;
          }
        };
      }
      case 'for': {
        const init = cexpr(n.init, cx);
        const scope = new Map();
        cx.scopes.push(scope);
        const slot = declare(cx, n.name, false, n.line).slot;
        const c = cexpr(n.c, cx), update = cstmt(n.update, cx);
        cx.loops++; const body = cstmt(n.body, cx); cx.loops--;
        cx.scopes.pop();
        return (f) => {
          if (--fuel < 0) throw OOF;
          f[slot] = init(f);
          for (;;) {
            if (--fuel < 0) throw OOF;
            if (!bool(c(f), 'a for condition')) return 0;
            const r = body(f);
            if (r === 1) return 0;
            if (r === 3) return 3;
            update(f);
          }
        };
      }
      case 'forof': {
        const e = cexpr(n.e, cx);
        const scope = new Map();
        cx.scopes.push(scope);
        const slot = declare(cx, n.name, true, n.line).slot;
        cx.loops++; const body = cstmt(n.body, cx); cx.loops--;
        cx.scopes.pop();
        return (f) => {
          if (--fuel < 0) throw OOF;
          const a = e(f);
          if (!Array.isArray(a)) throw fail(`"for ... of" walks an array, got ${typeOf(a)} (for a record: for (const k of keys(r)))`);
          for (let i = 0; i < a.length; i++) {
            if (--fuel < 0) throw OOF;
            f[slot] = a[i];
            const r = body(f);
            if (r === 1) return 0;
            if (r === 3) return 3;
          }
          return 0;
        };
      }
      case 'return': {
        if (!n.e) return (f) => { if (--fuel < 0) throw OOF; ret = null; return 3; };
        const e = cexpr(n.e, cx);
        return (f) => { if (--fuel < 0) throw OOF; ret = e(f); return 3; };
      }
      case 'break': if (!cx.loops) throw cerr(n.line, 'break outside a loop'); return () => 1;
      case 'continue': if (!cx.loops) throw cerr(n.line, 'continue outside a loop'); return () => 2;
    }
    throw cerr(n.line || 0, `unknown tree node ${n.k}`);
  }

  // names first (so functions may call each other), then bodies
  for (const c of ast.constants) if (ast.functions.some((fn) => fn.name === c.name)) throw cerr(c.line, `"${c.name}" is declared twice`);
  for (const fn of ast.functions) {
    if (funcs.has(fn.name)) throw cerr(fn.line, `function "${fn.name}" is declared twice`);
    funcs.set(fn.name, { name: fn.name, argc: fn.params.length, nslots: 0, weight: fn.body.d + 1, body: null });
  }
  const gcx = { scopes: [new Map()], n: 0, loops: 0, isGlobal: true };
  const ginit = [];
  for (const c of ast.constants) {
    const e = cexpr(c.e, gcx);
    if (globals.has(c.name)) throw cerr(c.line, `"${c.name}" is declared twice`);
    const slot = gcx.n++;
    globals.set(c.name, { slot, isConst: true, global: true });
    ginit.push((f) => { if (--fuel < 0) throw OOF; G[slot] = e(f); });
  }
  for (const fn of ast.functions) {
    const cx = { scopes: [new Map()], n: 0, loops: 0, isGlobal: false };
    for (const prm of fn.params) declare(cx, prm, false, fn.line);
    const info = funcs.get(fn.name);
    info.body = cblock(fn.body, cx, new Map());
    info.nslots = cx.n;
  }
  const main = funcs.get('main');
  if (!main || main.argc !== 1) throw new BoxSyntaxError('a program needs "function main(input) {...}" with one parameter');

  // canonical text of the result: records with sorted keys, no spaces; 1 fuel per value written
  function ser(v, d, out) {
    if (--fuel < 0) throw OOF;
    let s;
    if (v === null) s = 'null';
    else if (v === true) s = 'true';
    else if (v === false) s = 'false';
    else if (typeof v === 'number') s = String(v);
    else if (typeof v === 'string') { fuel -= v.length >> 4; if (fuel < 0) throw OOF; s = JSON.stringify(v); }
    else {
      if (d >= LIMITS.valueDepth) throw fail('result nested too deep (or it holds itself)');
      if (Array.isArray(v)) {
        out.push('[');
        for (let i = 0; i < v.length; i++) { if (i) out.push(','); ser(v[i], d + 1, out); }
        out.push(']');
      } else {
        out.push('{');
        const ks = sortedKeys(v);
        for (let i = 0; i < ks.length; i++) { out.push(i ? ',' : '', JSON.stringify(ks[i]), ':'); outLen += ks[i].length + 4; ser(v.get(ks[i]), d + 1, out); }
        out.push('}');
      }
      outLen += 2;
      if (outLen > LIMITS.output) throw fail('result too large');
      return;
    }
    outLen += s.length + 1;
    if (outLen > LIMITS.output) throw fail('result too large');
    out.push(s);
  }

  function run(input, opts) {
    const o = opts || {};
    const fuelLimit = o.fuel === undefined ? DEFAULTS.fuel : o.fuel;
    const memLimit = o.mem === undefined ? DEFAULTS.mem : o.mem;
    depthLimit = o.depth === undefined ? DEFAULTS.depth : o.depth;
    if (!Number.isSafeInteger(fuelLimit) || fuelLimit < 0 || !Number.isSafeInteger(memLimit) || memLimit < 0) throw new Error('fuel and mem are whole numbers');
    fuel = fuelLimit; mem = memLimit; depth = 0; ret = null; outLen = 0;
    G = new Array(gcx.n);
    let status = 'ok', output = null, error = null;
    try {
      const frame = new Array(main.nslots);
      frame[0] = toBox(input, 0);
      for (let i = 0; i < ginit.length; i++) ginit[i](null);
      depth = main.weight;
      const c = main.body(frame);
      const value = c === 3 ? ret : null;
      const out = [];
      ser(value, 0, out);
      output = out.join('');
    } catch (e) {
      if (e instanceof Stop) { status = e.status; error = e.message; }
      // The limits above are meant to make this unreachable; if the host stack overflows anyway,
      // it is reported and not thrown, but the count is then not the same on every machine.
      // (V8 throws RangeError, SpiderMonkey its own InternalError "too much recursion".)
      else if (e instanceof RangeError || (typeof InternalError === 'function' && e instanceof InternalError)) { status = 'host error'; error = 'host stack overflow'; }
      else throw e;
    }
    ret = null; G = [];
    return { status, output, error, fuel: fuelLimit - (fuel < 0 ? 0 : fuel), mem: memLimit - (mem < 0 ? 0 : mem) };
  }
  return { run, functions: [...funcs.keys()] };
}

export function compile(source) {
  return compileTree(parse(source));
}

// Compile and run in one step; a program that does not compile is a result too.
export function runSource(source, input, opts) {
  let program;
  try { program = compile(source); } catch (e) {
    if (e instanceof BoxSyntaxError) return { status: 'refused', output: null, error: e.message, fuel: 0, mem: 0 };
    throw e;
  }
  return program.run(input, opts);
}
