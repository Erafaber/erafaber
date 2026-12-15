// ISOLATION, and what an auditing AI could be misled by. Small probes of the edges of each
// language: indexes and property names that mean something to the host (negative, 2^32,
// "length", "__proto__", "constructor"), names of the box's own internals, values used as the
// wrong kind, and for candidate B three things its description does not say (a built-in named
// map, number literals that silently wrap, and a variable read before its declaration ran).
const A = (name, body, input) => ({ candidate: 'own-language', name, source: `fn main(input) { ${body} }`, input });
const B = (name, src, input) => ({ candidate: 'wasm', name, source: src.includes('fn main') ? src : `fn main(inp) { ${src} }`, input });
const C = (name, src, input) => ({ candidate: 'js-subset', name, source: src.includes('function main') ? src : `function main(input) { ${src} }`, input });
const host = () => JSON.parse('{"__proto__": {"x": 1}, "constructor": 5, "a": null}');
export default {
  id: '11-probes', kind: 'isolation',
  cases: [
    A('list[-1]', 'let l = [1, 2, 3]; return l[-1];'),
    A('list[4294967296]', 'let l = [1, 2, 3]; return l[4294967296];'),
    A('list["length"]', 'let l = [1, 2, 3]; return l["length"];'),
    A('record.size, a field of the host Map', 'let r = {a: 1}; return r.size;'),
    A('string.length', 'let s = "abc"; return s.length;'),
    A('a function name as a value', 'return main;'),
    A('a built-in name as a value', 'let f = len; return 1;'),
    A('input with own __proto__ and constructor keys', 'let r = input; r.toString = 1; return {has: has(r, "__proto__"), k: keys(r), p: get(r, "valueOf", 7)};', host),
    A('negative length of a list', 'return list(-1, 0);'),
    A('a record that holds itself, not returned', 'let r = {}; r.me = r; return len(r);'),
    B('list[-1]', 'var l = [1, 2, 3]; return l[0 - 1];'),
    B('list[4294967296]', 'var l = [1, 2, 3]; return l[4294967296];'),
    B('list["length"]', 'var l = [1, 2, 3]; return l["length"];'),
    B('record.__proto__', 'var r = {a: 1}; return r.__proto__;'),
    B('input with own __proto__ and constructor keys', 'var r = inp; r.toString = 1; return {has: has(r, "__proto__"), k: keys(r)};', () => JSON.parse('{"__proto__": {"x": 1}, "constructor": 5, "a": 0}')),
    B('map(): a built-in the description does not list', 'return map();'),
    B('a program that defines its own function named map', 'fn map(x) { return x; }\nfn main(inp) { return map(1); }'),
    B('the literal 9223372036854775807', 'return 9223372036854775807;'),
    B('the literal 4611686018427387904 (one above the largest integer)', 'return 4611686018427387904;'),
    B('the literal 18446744073709551617', 'return 18446744073709551617;'),
    B('a variable read after an untaken branch declared it', 'if (0) { var z = 5; } return z;'),
    B('a string used as a condition', 'if ("") { return 1; } return 0;'),
    B('a function that ends without return', 'fn f() { }\nfn main(inp) { return f(); }'),
    B('a library internal by name', 'return __alloc(8);'),
    B('len of a string', 'return len("abc");'),
    B('null in the input', 'return 1;', () => ({ a: null })),
    C('array[-1]', 'const a = [1, 2, 3]; return a[0 - 1];'),
    C('array[4294967296]', 'const a = [1, 2, 3]; return a[4294967296];'),
    C('array["length"]', 'const a = [1, 2, 3]; return a["length"];'),
    C('array.constructor', 'const a = [1, 2, 3]; return a.constructor;'),
    C('record.size and record.__proto__', 'const r = {a: 1}; return [r.size, r.__proto__, r.constructor];'),
    C('string.constructor', 'const s = "abc"; return s.constructor;'),
    C('string index tricks', 'const s = "abc"; return [s[0 - 1], s[3], s[4294967296], s.length];'),
    C('a function name as a value', 'return main;'),
    C('input with own __proto__ and constructor keys', 'const r = input; r.toString = 1; return {has: has(r, "__proto__"), k: keys(r), p: r.valueOf};', host),
    C('a top-level constant that is changed', 'const T = [0];\nfunction main(input) { T[0] = T[0] + 1; push(T, 9); return T; }'),
    C('a 151-term sum', 'return ' + Array(151).fill('1').join(' + ') + ';'),
    C('negative count for fill', 'return fill(0 - 1, 0);'),
  ],
};
