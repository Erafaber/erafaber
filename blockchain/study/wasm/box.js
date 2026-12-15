// STUDY PROTOTYPE (candidate B: WebAssembly with a fuel meter). Not product code; nothing
// outside blockchain/study/wasm/ may import it.
//
// The registry would keep program SOURCE in the small language below. Every node compiles the
// source to a WebAssembly module with this same compiler, which injects the fuel counters, the
// call-depth counter and the type checks. The module imports nothing, so the program reaches only
// its own linear memory. Runs unchanged in Node and in a browser.
//
// Values are 64-bit words with a tag in the low bits:
//   ...0  integer (63-bit signed, value << 1)      ..01  reference to a list or record (address | 1)
//   ..11  string, as a symbol number (id << 2 | 3); strings are never built by a program
// A list or record is {kind, len, cap, data} (4 words) plus its data; kind 1 = list, 2 = record.

export const PAGES = 256; // linear memory, fixed: 16 MiB, never grows
export const MEM_BYTES = PAGES * 65536;
export const MAX_DEPTH = 200; // nested calls of program functions
export const MAX_OUT_DEPTH = 32; // nesting of the returned value
export const ERRORS = ['trap', 'out of fuel', 'too deep', 'type', 'out of memory', 'index', 'no such key', 'divide by zero'];

// ---------------------------------------------------------------- the built-in library
// Written in the same language in "raw" mode: words are untagged, no checks, and the memory
// intrinsics (__ld, __st, ...) exist. It is metered like any other code.
const PRELUDE = `
fn __alloc(n) {
  var a = __gethp();
  var e = a + n;
  if (e > __lim()) { __trap(4); }
  __sethp(e);
  __burn(n >> 6);
  return a;
}
fn list(n) {
  if (n & 1) { __trap(3); }
  var c = n >> 1;
  if (c < 0 || c > 1048576) { __trap(4); }
  var o = __alloc(32);
  __st(o, 1); __st(o + 8, c); __st(o + 16, c); __st(o + 24, __alloc(c << 3));
  return o | 1;
}
fn map() {
  var o = __alloc(32);
  __st(o, 2); __st(o + 16, 4); __st(o + 24, __alloc(64));
  return o | 1;
}
fn __o(x, kind) {
  if ((x & 7) != 1) { __trap(3); }
  if (kind != 0 && __ld(x - 1) != kind) { __trap(3); }
  return x - 1;
}
fn len(x) { return __ld(__o(x, 0) + 8) << 1; }
fn __find(o, k) {
  if ((k & 3) != 3) { __trap(3); }
  var p = __ld(o + 24);
  var e = p + (__ld(o + 8) << 4);
  while (p < e) { if (__ld(p) == k) { return p; } p = p + 16; }
  return 0;
}
fn has(x, k) { return (__find(__o(x, 2), k) != 0) << 1; }
fn __get(x, i) {
  if ((x & 7) != 1) { __trap(3); }
  var o = x - 1;
  if (__ld(o) == 1) {
    if (i & 1) { __trap(3); }
    var j = i >> 1;
    if (j < 0 || j >= __ld(o + 8)) { __trap(5); }
    return __ld(__ld(o + 24) + (j << 3));
  }
  var p = __find(o, i);
  if (p == 0) { __trap(6); }
  return __ld(p + 8);
}
fn __grow(o, sh) {
  var ncap = __ld(o + 16) << 1;
  if (ncap < 4) { ncap = 4; }
  var d = __alloc(ncap << sh);
  var s = __ld(o + 24);
  var e = s + (__ld(o + 8) << sh);
  var t = d;
  while (s < e) { __st(t, __ld(s)); s = s + 8; t = t + 8; }
  __st(o + 16, ncap);
  __st(o + 24, d);
  return 0;
}
fn __set(x, i, v) {
  if ((x & 7) != 1) { __trap(3); }
  var o = x - 1;
  if (__ld(o) == 1) {
    if (i & 1) { __trap(3); }
    var j = i >> 1;
    if (j < 0 || j >= __ld(o + 8)) { __trap(5); }
    __st(__ld(o + 24) + (j << 3), v);
    return x;
  }
  var p = __find(o, i);
  if (p == 0) {
    var n = __ld(o + 8);
    if (n == __ld(o + 16)) { __grow(o, 4); }
    p = __ld(o + 24) + (n << 4);
    __st(p, i);
    __st(o + 8, n + 1);
  }
  __st(p + 8, v);
  return x;
}
fn push(x, v) {
  var o = __o(x, 1);
  var n = __ld(o + 8);
  if (n == __ld(o + 16)) { __grow(o, 3); }
  __st(__ld(o + 24) + (n << 3), v);
  __st(o + 8, n + 1);
  return x;
}
fn keys(x) {
  var o = __o(x, 2);
  var n = __ld(o + 8);
  var r = list(n << 1);
  var d = __ld(r + 23);
  var p = __ld(o + 24);
  var i = 0;
  while (i < n) { __st(d + (i << 3), __ld(p + (i << 4))); i = i + 1; }
  return r;
}
`;

// ---------------------------------------------------------------- lexer and parser
const KEYWORDS = new Set(['fn', 'var', 'if', 'else', 'while', 'return', 'break', 'continue']);

function lex(src) {
  const re = /(\s+|\/\/[^\n]*)|([A-Za-z_][A-Za-z0-9_]*)|(\d+)|"((?:[^"\\\n]|\\["\\])*)"|(==|!=|<=|>=|&&|\|\||<<|>>|[-+*\/%<>=!&|(){}\[\],;.:])/y;
  const toks = [];
  let line = 1;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    const m = re.exec(src);
    if (!m) throw new Error(`box: line ${line}: unexpected character ${JSON.stringify(src[at])}`);
    if (m[1] !== undefined) { for (const ch of m[1]) if (ch === '\n') line++; continue; }
    if (m[2] !== undefined) toks.push({ t: KEYWORDS.has(m[2]) ? m[2] : 'id', v: m[2], line });
    else if (m[3] !== undefined) toks.push({ t: 'num', v: BigInt(m[3]), line });
    else if (m[4] !== undefined) toks.push({ t: 'str', v: m[4].replace(/\\(["\\])/g, '$1'), line });
    else toks.push({ t: m[5], v: m[5], line });
  }
  toks.push({ t: 'eof', v: 'end of program', line });
  return toks;
}

const PREC = { '||': 1, '&&': 2, '|': 3, '&': 4, '==': 5, '!=': 5, '<': 6, '<=': 6, '>': 6, '>=': 6, '<<': 7, '>>': 7, '+': 8, '-': 8, '*': 9, '/': 9, '%': 9 };

function parse(src) {
  const toks = lex(src);
  let p = 0;
  const fail = (msg) => { throw new Error(`box: line ${toks[p].line}: ${msg}`); };
  const peek = (t) => toks[p].t === t;
  const eat = (t) => { if (!peek(t)) fail(`expected ${t}, found ${toks[p].v}`); return toks[p++].v; };
  const maybe = (t) => (peek(t) ? (p++, true) : false);

  function primary() {
    const tk = toks[p];
    if (maybe('num')) return ['num', tk.v];
    if (maybe('str')) return ['str', tk.v];
    if (maybe('(')) { const e = expr(0); eat(')'); return e; }
    if (maybe('[')) {
      const items = [];
      if (!peek(']')) do items.push(expr(0)); while (maybe(','));
      eat(']');
      return ['list', items];
    }
    if (maybe('{')) {
      const pairs = [];
      if (!peek('}')) do { const k = peek('str') ? eat('str') : eat('id'); eat(':'); pairs.push([k, expr(0)]); } while (maybe(','));
      eat('}');
      return ['rec', pairs];
    }
    if (peek('id')) {
      const name = eat('id');
      if (maybe('(')) {
        const args = [];
        if (!peek(')')) do args.push(expr(0)); while (maybe(','));
        eat(')');
        return ['call', name, args, tk.line];
      }
      return ['var', name, tk.line];
    }
    return fail(`unexpected ${tk.v}`);
  }
  function postfix() {
    let e = primary();
    for (;;) {
      if (maybe('[')) { const i = expr(0); eat(']'); e = ['idx', e, i]; }
      else if (maybe('.')) e = ['idx', e, ['str', eat('id')]];
      else if (peek('(')) fail('only a named function can be called');
      else return e;
    }
  }
  function unary() {
    if (maybe('-')) { const e = unary(); return e[0] === 'num' ? ['num', -e[1]] : ['bin', '-', ['num', 0n], e]; }
    if (maybe('!')) return ['not', unary()];
    return postfix();
  }
  function expr(min) {
    let left = unary();
    for (;;) {
      const op = toks[p].t;
      const pr = PREC[op];
      if (!pr || pr <= min) return left;
      p++;
      const right = expr(pr);
      left = op === '&&' ? ['and', left, right] : op === '||' ? ['or', left, right] : ['bin', op, left, right];
    }
  }
  function block() {
    eat('{');
    const out = [];
    while (!maybe('}')) out.push(stmt());
    return out;
  }
  function stmt() {
    const line = toks[p].line;
    if (maybe('var')) { const name = eat('id'); eat('='); const e = expr(0); eat(';'); return ['var', name, e, line]; }
    if (maybe('if')) {
      eat('('); const c = expr(0); eat(')');
      const then = block();
      let els = null;
      if (maybe('else')) els = peek('if') ? [stmt()] : block();
      return ['if', c, then, els];
    }
    if (maybe('while')) { eat('('); const c = expr(0); eat(')'); return ['while', c, block()]; }
    if (maybe('return')) { const e = expr(0); eat(';'); return ['ret', e]; }
    if (maybe('break')) { eat(';'); return ['break', line]; }
    if (maybe('continue')) { eat(';'); return ['continue', line]; }
    const e = expr(0);
    if (maybe('=')) {
      const v = expr(0); eat(';');
      if (e[0] === 'var') return ['set', e[1], v, line];
      if (e[0] === 'idx') return ['seti', e[1], e[2], v];
      fail('cannot assign to this');
    }
    eat(';');
    return ['expr', e];
  }
  const fns = [];
  while (!peek('eof')) {
    const line = toks[p].line;
    eat('fn');
    const name = eat('id');
    eat('(');
    const params = [];
    if (!peek(')')) do params.push(eat('id')); while (maybe(','));
    eat(')');
    fns.push({ name, params, body: block(), line });
  }
  return fns;
}

// ---------------------------------------------------------------- code generation
const uleb = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (x) => {
  let v = BigInt(x);
  const o = [];
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(b & 0x40)) || (v === -1n && (b & 0x40))) { o.push(b); return o; }
    o.push(b | 0x80);
  }
};
const G_FUEL = 0, G_STATUS = 1, G_DEPTH = 2, G_HP = 3, G_LIM = 4;
const ARITH = { '+': 0x7c, '-': 0x7d, '*': 0x7e, '/': 0x7f, '%': 0x81, '&': 0x83, '|': 0x84, '<<': 0x86, '>>': 0x87 };
const CMP = { '==': 0x51, '!=': 0x52, '<': 0x53, '>': 0x55, '<=': 0x57, '>=': 0x59 };
const INT_FNS = new Set(['len', 'has']);

class Fn {
  constructor(mod, def, raw) {
    this.mod = mod; this.def = def; this.raw = raw;
    this.c = []; this.locals = new Map(); this.nest = 0; this.loops = []; this.seg = null; this.tmp = -1;
    for (const prm of def.params) { if (this.locals.has(prm)) this.fail(def.line, `parameter ${prm} twice`); this.locals.set(prm, this.locals.size); }
    this.nl = def.params.length;
  }
  fail(line, msg) { throw new Error(`box: line ${line} (fn ${this.def.name}): ${msg}`); }
  trap(code) { this.c.push(0x41, code, 0x10, 0); }
  temp() { if (this.tmp < 0) this.tmp = this.nl++; return this.tmp; }
  // A fuel segment: the charge is taken in advance for all the syntax nodes up to the next branch point.
  closeSeg() {
    if (!this.seg) return;
    const { pos, n } = this.seg;
    if (n >= 1 << 27) throw new Error('box: segment too large');
    this.c[pos] = (n & 0x7f) | 0x80; this.c[pos + 1] = ((n >> 7) & 0x7f) | 0x80; this.c[pos + 2] = ((n >> 14) & 0x7f) | 0x80; this.c[pos + 3] = (n >> 21) & 0x7f;
    this.seg = null;
  }
  newSeg() {
    this.closeSeg();
    const c = this.c;
    c.push(0x23, G_FUEL, 0x42);
    this.seg = { pos: c.length, n: 0 };
    c.push(0x80, 0x80, 0x80, 0x00, 0x7d, 0x24, G_FUEL, 0x23, G_FUEL, 0x42, 0, 0x53, 0x04, 0x40);
    this.trap(1);
    c.push(0x0b);
  }
  build() {
    const c = this.c;
    this.newSeg();
    if (!this.raw) {
      c.push(0x23, G_DEPTH, 0x41, 1, 0x6a, 0x24, G_DEPTH, 0x23, G_DEPTH, 0x41, ...sleb(MAX_DEPTH), 0x4b, 0x04, 0x40);
      this.trap(2);
      c.push(0x0b, 0x02, 0x7e);
      this.nest = 1;
    }
    this.block(this.def.body);
    c.push(0x42, 0);
    if (!this.raw) c.push(0x0b, 0x23, G_DEPTH, 0x41, 1, 0x6b, 0x24, G_DEPTH);
    c.push(0x0b);
    this.closeSeg();
    const extra = this.nl - this.def.params.length;
    if (this.nl > 128) this.fail(this.def.line, 'too many variables');
    const body = [...(extra ? [1, ...uleb(extra), 0x7e] : [0]), ...c];
    return [...uleb(body.length), ...body];
  }
  block(stmts) { for (const s of stmts) this.stmt(s); }
  stmt(s) {
    const c = this.c;
    this.seg.n++;
    switch (s[0]) {
      case 'var':
        if (this.locals.has(s[1])) this.fail(s[3], `variable ${s[1]} declared twice`);
        this.val(s[2]);
        this.locals.set(s[1], this.nl);
        c.push(0x21, ...uleb(this.nl++));
        return;
      case 'set':
        if (!this.locals.has(s[1])) this.fail(s[3], `unknown variable ${s[1]}`);
        this.val(s[2]);
        c.push(0x21, ...uleb(this.locals.get(s[1])));
        return;
      case 'seti':
        this.val(s[1]); this.val(s[2]); this.val(s[3]);
        c.push(0x10, ...uleb(this.mod.fn('__set').idx), 0x1a);
        return;
      case 'expr': this.val(s[1]); c.push(0x1a); return;
      case 'ret':
        this.val(s[1]);
        if (this.raw) c.push(0x0f); else c.push(0x0c, ...uleb(this.nest - 1));
        return;
      case 'if':
        this.cond(s[1]);
        c.push(0x04, 0x40); this.nest++;
        this.newSeg(); this.block(s[2]);
        if (s[3]) { c.push(0x05); this.newSeg(); this.block(s[3]); }
        c.push(0x0b); this.nest--;
        this.newSeg();
        return;
      case 'while':
        c.push(0x02, 0x40, 0x03, 0x40); this.nest += 2;
        this.loops.push(this.nest);
        this.newSeg();
        this.cond(s[1]);
        c.push(0x45, 0x0d, 1);
        this.block(s[2]);
        c.push(0x0c, 0, 0x0b, 0x0b);
        this.loops.pop(); this.nest -= 2;
        this.newSeg();
        return;
      case 'break': case 'continue': {
        if (!this.loops.length) this.fail(s[1], `${s[0]} outside a loop`);
        const lvl = this.loops[this.loops.length - 1];
        c.push(0x0c, ...uleb(this.nest - lvl + (s[0] === 'break' ? 1 : 0)));
        return;
      }
    }
  }
  // Compiles an expression; returns 'b' (an i32 truth value), 'n' (a word known to be an integer) or 'v' (any word).
  expr(e) {
    const c = this.c, raw = this.raw;
    this.seg.n++;
    switch (e[0]) {
      case 'num': c.push(0x42, ...sleb(raw ? e[1] : BigInt.asIntN(64, e[1] << 1n))); return 'n';
      case 'str': if (raw) throw new Error('box: no strings in raw mode'); c.push(0x42, ...sleb(BigInt(this.mod.sym(e[1])) * 4n + 3n)); return 'v';
      case 'var':
        if (!this.locals.has(e[1])) this.fail(e[2], `unknown variable ${e[1]}`);
        c.push(0x20, ...uleb(this.locals.get(e[1])));
        return 'v';
      case 'idx': this.val(e[1]); this.val(e[2]); c.push(0x10, ...uleb(this.mod.fn('__get').idx)); return 'v';
      case 'list':
        c.push(0x42, ...sleb(e[1].length * 2), 0x10, ...uleb(this.mod.fn('list').idx));
        e[1].forEach((item, i) => { c.push(0x42, ...sleb(i * 2)); this.val(item); c.push(0x10, ...uleb(this.mod.fn('__set').idx)); });
        return 'v';
      case 'rec':
        c.push(0x10, ...uleb(this.mod.fn('map').idx));
        for (const [k, v] of e[1]) { c.push(0x42, ...sleb(BigInt(this.mod.sym(k)) * 4n + 3n)); this.val(v); c.push(0x10, ...uleb(this.mod.fn('__set').idx)); }
        return 'v';
      case 'not': this.cond(e[1]); c.push(0x45); return 'b';
      case 'and': this.cond(e[1]); c.push(0x04, 0x7f); this.cond(e[2]); c.push(0x05, 0x41, 0, 0x0b); return 'b';
      case 'or': this.cond(e[1]); c.push(0x04, 0x7f, 0x41, 1, 0x05); this.cond(e[2]); c.push(0x0b); return 'b';
      case 'call': return this.call(e);
      case 'bin': {
        const op = e[1];
        if (op === '==' || op === '!=') { this.val(e[2]); this.val(e[3]); c.push(CMP[op]); return 'b'; }
        if (CMP[op]) { this.int(e[2]); this.int(e[3]); c.push(CMP[op]); return 'b'; }
        if ((op === '<<' || op === '>>') && !raw) throw new Error('box: no shift operators');
        this.int(e[2]);
        if (op === '*' && !raw) c.push(0x42, 1, 0x87);
        this.int(e[3]);
        if (op === '/' || op === '%') {
          const t = this.temp();
          c.push(0x21, t, 0x20, t, 0x50, 0x04, 0x40); this.trap(7); c.push(0x0b, 0x20, t);
        }
        c.push(ARITH[op]);
        if (op === '/' && !raw) c.push(0x42, 1, 0x86);
        return 'n';
      }
    }
    throw new Error('box: bad node ' + e[0]);
  }
  call(e) {
    const c = this.c, [, name, args, line] = e;
    if (name.startsWith('__') && !this.raw) this.fail(line, `unknown function ${name}`);
    const need = (n) => { if (args.length !== n) this.fail(line, `${name} takes ${n} argument(s)`); };
    switch (name) {
      case '__ld': need(1); this.val(args[0]); c.push(0xa7, 0x29, 3, 0); return 'v';
      case '__st': need(2); this.val(args[0]); c.push(0xa7); this.val(args[1]); c.push(0x37, 3, 0, 0x42, 0); return 'v';
      case '__trap': need(1); this.trap(Number(args[0][1])); c.push(0x00); return 'v';
      case '__gethp': need(0); c.push(0x23, G_HP); return 'v';
      case '__lim': need(0); c.push(0x23, G_LIM); return 'v';
      case '__sethp': need(1); this.val(args[0]); c.push(0x24, G_HP, 0x42, 0); return 'v';
      case '__burn':
        need(1);
        c.push(0x23, G_FUEL); this.val(args[0]);
        c.push(0x7d, 0x24, G_FUEL, 0x23, G_FUEL, 0x42, 0, 0x53, 0x04, 0x40); this.trap(1); c.push(0x0b, 0x42, 0);
        return 'v';
    }
    const f = this.mod.fn(name);
    if (!f) this.fail(line, `unknown function ${name}`);
    need(f.arity);
    for (const a of args) this.val(a);
    c.push(0x10, ...uleb(f.idx));
    return INT_FNS.has(name) ? 'n' : 'v';
  }
  val(e) {
    const k = this.expr(e);
    if (k === 'b') { this.c.push(0xad); if (!this.raw) this.c.push(0x42, 1, 0x86); return 'n'; }
    return k;
  }
  int(e) { // a word that must be an integer: checked at run time unless known
    if (this.val(e) === 'n' || this.raw) return;
    const t = this.temp();
    this.c.push(0x22, t, 0x20, t, 0xa7, 0x41, 1, 0x71, 0x04, 0x40); this.trap(3); this.c.push(0x0b);
  }
  cond(e) { if (this.expr(e) !== 'b') this.c.push(0x42, 0, 0x52); }
}

const section = (id, bytes) => [id, ...uleb(bytes.length), ...bytes];
const name = (s) => [s.length, ...[...s].map((ch) => ch.charCodeAt(0))];
let preludeAst = null;

/** Compiles program source to { wasm: Uint8Array, strings: string[] }. Throws on a program that is not in the language. */
export function compile(src) {
  if (typeof src !== 'string' || src.length > 65536) throw new Error('box: program too large');
  preludeAst ??= parse(PRELUDE);
  const user = parse(src);
  const fns = new Map();
  const strings = [];
  const symIds = new Map();
  const mod = {
    fn: (n) => fns.get(n),
    sym: (s) => { if (!symIds.has(s)) { symIds.set(s, strings.length); strings.push(s); } return symIds.get(s); },
  };
  const defs = [];
  for (const [list, raw] of [[preludeAst, true], [user, false]]) {
    for (const def of list) {
      if (!raw && def.name.startsWith('__')) throw new Error(`box: line ${def.line}: a name cannot start with __`);
      if (fns.has(def.name)) throw new Error(`box: line ${def.line}: function ${def.name} already exists`);
      if (def.params.length > 8) throw new Error(`box: line ${def.line}: too many parameters`);
      fns.set(def.name, { idx: defs.length + 1, arity: def.params.length });
      defs.push([def, raw]);
    }
  }
  const main = fns.get('main');
  if (!main || main.arity !== 1 || main.idx <= preludeAst.length) throw new Error('box: the program needs fn main(input)');
  const bodies = defs.map(([def, raw]) => new Fn(mod, def, raw).build());
  const types = [[0x60, 1, 0x7f, 0]];
  for (let n = 0; n <= 8; n++) types.push([0x60, n, ...Array(n).fill(0x7e), 1, 0x7e]);
  const trapBody = [0, 0x20, 0, 0x24, G_STATUS, 0x00, 0x0b];
  const exports = [
    [...name('mem'), 2, 0], [...name('fuel'), 3, G_FUEL], [...name('status'), 3, G_STATUS], [...name('depth'), 3, G_DEPTH],
    [...name('hp'), 3, G_HP], [...name('lim'), 3, G_LIM], [...name('main'), 0, ...uleb(main.idx)],
  ];
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [...uleb(types.length), ...types.flat()]),
    ...section(3, [...uleb(defs.length + 1), 0, ...defs.map(([def]) => 1 + def.params.length)]),
    ...section(5, [1, 1, ...uleb(PAGES), ...uleb(PAGES)]),
    ...section(6, [5, 0x7e, 1, 0x42, 0, 0x0b, 0x7f, 1, 0x41, 0, 0x0b, 0x7f, 1, 0x41, 0, 0x0b, 0x7e, 1, 0x42, 8, 0x0b, 0x7e, 1, 0x42, 0, 0x0b]),
    ...section(7, [exports.length, ...exports.flat()]),
    ...section(10, [...uleb(defs.length + 1), ...uleb(trapBody.length), ...trapBody, ...bodies.flat()]),
  ];
  return { wasm: Uint8Array.from(bytes), strings };
}

// ---------------------------------------------------------------- the host side of the box
class Stop extends Error {}

export class Box {
  /** Compiles (if given source) and instantiates. The instance is reused by every run and wiped between runs. */
  static async load(program) {
    const prog = typeof program === 'string' ? compile(program) : program;
    const { instance } = await WebAssembly.instantiate(prog.wasm, {}); // no imports at all
    return new Box(prog, instance);
  }
  constructor(prog, instance) {
    this.x = instance.exports;
    this.u32 = new Uint32Array(this.x.mem.buffer);
    this.base = prog.strings.length;
    this.strings = prog.strings.slice();
    this.symIds = new Map(this.strings.map((s, i) => [s, i]));
    this.used = MEM_BYTES; // bytes to wipe before the next run
    this.lo = 0; this.hi = 0; this.hp = 8; this.lim = 0; this.nodes = 0; this.budget = 0;
  }
  alloc(n) {
    const a = this.hp;
    if (a + n > this.lim) throw new Stop('out of memory');
    this.hp = a + n;
    return a;
  }
  // Writes one input value into the program's memory; leaves its word in this.lo / this.hi.
  enc(v, depth) {
    if (++this.nodes > this.budget) throw new Stop('out of fuel');
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v)) throw new TypeError('box input: numbers must be safe integers');
      const t = v * 2;
      this.lo = t >>> 0; this.hi = Math.floor(t / 4294967296) | 0;
      return;
    }
    if (typeof v === 'string') {
      let id = this.symIds.get(v);
      if (id === undefined) { id = this.strings.length; this.symIds.set(v, id); this.strings.push(v); }
      this.lo = id * 4 + 3; this.hi = 0;
      return;
    }
    if (depth > MAX_OUT_DEPTH || v === null || typeof v !== 'object') throw new TypeError('box input: only integers, strings, lists and records');
    const u = this.u32, isList = Array.isArray(v);
    if (!isList) { const pr = Object.getPrototypeOf(v); if (pr !== Object.prototype && pr !== null) throw new TypeError('box input: only plain records'); }
    const ks = isList ? null : Object.keys(v).sort(); // code-unit order: the same in every engine
    const n = isList ? v.length : ks.length;
    const cap = isList ? n : Math.max(n, 4);
    const o = this.alloc(32);
    const d = this.alloc(cap * (isList ? 8 : 16));
    u[o >> 2] = isList ? 1 : 2; u[(o + 8) >> 2] = n; u[(o + 16) >> 2] = cap; u[(o + 24) >> 2] = d;
    for (let i = 0; i < n; i++) {
      let at = (d >> 2) + (isList ? i * 2 : i * 4);
      if (!isList) { this.enc(ks[i], depth + 1); u[at] = this.lo; u[at + 1] = this.hi; at += 2; }
      this.enc(isList ? v[i] : v[ks[i]], depth + 1);
      u[at] = this.lo; u[at + 1] = this.hi;
    }
    this.lo = o + 1; this.hi = 0;
  }
  // Reads a word back as canonical text: integers in decimal, strings quoted, record keys sorted.
  dec(lo, hi, depth) {
    if (++this.nodes > this.budget) throw new Stop('out of fuel');
    hi |= 0; // words read from memory come unsigned
    if ((lo & 1) === 0) {
      if (hi >= -0x100000 && hi < 0x100000) return String((hi * 4294967296 + lo) / 2);
      return String(((BigInt(hi) << 32n) | BigInt(lo)) >> 1n);
    }
    if ((lo & 3) === 3) return JSON.stringify(this.strings[lo >>> 2]);
    if (depth > MAX_OUT_DEPTH) throw new Stop('bad output');
    const u = this.u32, o = (lo - 1) >>> 2;
    const kind = u[o], n = u[o + 2], d = u[o + 6] >>> 2;
    const parts = [];
    if (kind === 1) {
      for (let i = 0; i < n; i++) parts.push(this.dec(u[d + i * 2], u[d + i * 2 + 1], depth + 1));
      return '[' + parts.join(',') + ']';
    }
    for (let i = 0; i < n; i++) parts.push([this.strings[u[d + i * 4] >>> 2], this.dec(u[d + i * 4 + 2], u[d + i * 4 + 3], depth + 1)]);
    parts.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return '{' + parts.map(([k, t]) => JSON.stringify(k) + ':' + t).join(',') + '}';
  }
  /**
   * Runs main(input) with a fuel budget. Returns { ok: true, out, fuel } (out is canonical text) or
   * { ok: false, err, fuel }. fuel is the amount charged; on 'out of fuel' it is the whole budget.
   */
  run(input, fuel = 1000000, memLimit = MEM_BYTES) {
    const x = this.x;
    this.u32.fill(0, 0, (this.used + 3) >> 2);
    for (let i = this.strings.length - 1; i >= this.base; i--) this.symIds.delete(this.strings[i]);
    this.strings.length = this.base;
    this.hp = 8; this.lim = Math.min(memLimit, MEM_BYTES); this.nodes = 0; this.budget = fuel;
    this.used = MEM_BYTES;
    let err = null, out = null, left = 0;
    try {
      this.enc(input, 0);
      x.fuel.value = BigInt(fuel - this.nodes);
      x.status.value = 0; x.depth.value = 0; x.hp.value = BigInt(this.hp); x.lim.value = BigInt(this.lim);
      let r;
      try {
        r = x.main(BigInt(this.lo));
      } catch (e) {
        const st = x.status.value;
        if (st === 0 && !(e instanceof WebAssembly.RuntimeError)) throw e; // the host failed, not the program
        throw new Stop(ERRORS[st]);
      }
      left = Number(x.fuel.value);
      this.nodes = 0; this.budget = left;
      out = this.dec(Number(BigInt.asUintN(32, r)), Number(BigInt.asIntN(32, r >> 32n)), 0);
      left -= this.nodes;
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      err = e.message;
      left = err === 'out of fuel' ? 0 : Math.max(0, Number(x.fuel.value));
    } finally {
      const hp = Number(x.hp.value);
      this.used = hp >= 8 && hp <= MEM_BYTES ? Math.max(hp, this.hp) : MEM_BYTES;
    }
    return err ? { ok: false, err, fuel: fuel - left } : { ok: true, out, fuel: fuel - left };
  }
}

/** Canonical text of a plain JavaScript value (integers, strings, lists, records), as Box.run writes it. */
export function canonical(v) {
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}
