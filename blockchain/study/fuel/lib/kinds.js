// The kinds of work the price list knows, each with ordinary cases of the game's own sizes (a unit's record of 524
// characters and 33 fields, keys of 14 characters, a region's numbers of 5,349, a walk grid of 96 x 96 cells in tiles
// of 24) and the names of its worst cases in blockchain/test/price-cases.js. Plain ES module, Node and browser.
//
//   KINDS: [{kind, label}]      ORDINARY: [{kind, id, source, input, options, version, fuel}]      kindOf(row of a worst case)
//   kindsRun({ base, samples, ms, rounds }) -> {ordinary (the price test's), kinds: [{kind, cases: [...]}], worst rows}
import { boxOf, perUnit, priceRun } from './bench.js';

const loop = (body, pre = '') => `fn main(input) { ${pre} while true { ${body} } return 0; }`;
const rep = (s, n) => { let out = ''; for (let i = 0; i < n; i++) out += s; return out; };
/** A unit of the game as the region's tick keeps it (blockchain/game: game/0/u/u1064 after 30 ticks of one land working). */
export const UNIT = '{"cc":[0,0,0],"cd":0,"ch":0,"cr":{"ab":false,"ac":9,"bd":"","bf":[],"e":[0,0],"k":"drink","n":1,"ni":"n1063","np":0,"on":true,"si":"","sk":0,"sp":-1,"t":30,"x":211320,"z":182810},"cy":{},"g":[211320,182810],"hp":[8444249301319680,47],"hv":[0,0],"id":"u1064","k":"settler","n":1064,"nd":[[8584986789675016,48],[4503599627370504,47],[4644337115725832,48]],"nr":[],"o":{"t":"idle"},"p":0,"pa":[],"ph":null,"pi":0,"pq":0,"pr":true,"rc":0,"ri":null,"rt":0,"s":"drinking","st":0,"tc":0,"w":0,"wn":[],"wo":{},"x":214712,"z":196540}';
const NODE = '{"a":10,"i":"n1","m":10,"n":1,"p":-1,"rg":0,"t":"coal_vein","x":53500,"z":228560}';
const TILE = '[0,35468083200,0]';
/** A value of the size of the tick's numbers (game/tn, 5,349 characters): records of small numbers, as it is. */
const NUMBERS = (() => { const o = {}; for (let i = 0; i < 40; i++) o['k' + i] = { cd: 10 + i, cj: [10, 15, 25, 42], dd: [4503599627370496, 50], dmg: 4000 + i, lf: { animal: 50, ballista: 40, settler: 47 }, rng: 12000, spd: 0 }; return JSON.stringify(o); })();
const GROUP_INPUT = '{"g0":"0","mb":4000000,"rel":[],"rs":[0],"sh":410000,"t":31}';
const ALL = { write: ['*'] };
const GAME_REACH = { read: ['game/*'], write: ['game/*'] };
const store = () => { const s = { 'game/tn': NUMBERS, 'game/0/n/10': TILE, 'game/0/d/n1': NODE }; for (let i = 0; i < 10; i++) s['game/0/u/u' + (1060 + i)] = UNIT; return s; };
/** A walk grid of 96 x 96 cells, tiles of 24 cells of a row (8 cells an integer, 5 bits), a wall with a gap across it. */
const gridStore = () => {
  const out = {};
  for (let z = 0; z < 96; z++) for (let tc = 0; tc < 4; tc++) {
    const ints = [];
    let any = false;
    for (let i = 0; i < 3; i++) { let v = 0; for (let j = 7; j >= 0; j--) { const x = tc * 24 + i * 8 + j; const c = z === 48 && x !== 70 ? 1 : 0; v = v * 32 + c; if (c) any = true; } ints.push(v); }
    if (any) out['g/' + (z * 4 + tc)] = '[' + ints.join(',') + ']';
  }
  return out;
};
const G96 = '{key: "g/", cols: 96, rows: 96, tile: 24, per: 8, bits: 5}';
const v4 = (c) => ({ version: 4, fuel: 2000000, ...c });

export const KINDS = [
  { kind: 'arith', label: 'arithmetic, comparisons, jumps, loops' },
  { kind: 'fn', label: 'a call of a function of the same program' },
  { kind: 'list', label: 'list operations' },
  { kind: 'record', label: 'record operations (a key looked up)' },
  { kind: 'text', label: 'text (join, slice, compare, ==, sort)' },
  { kind: 'read', label: 'the store: read and scan' },
  { kind: 'write', label: 'the store: write and delete' },
  { kind: 'path', label: 'the path search' },
  { kind: 'decimal', label: 'the decimals' },
  { kind: 'door', label: 'the box\'s door: a run\'s input in, its result out' },
  { kind: 'xcall', label: 'a call of another program (and who, allowances, numbers)' },
];

export const ORDINARY = [
  v4({ kind: 'arith', id: 'small integers: + * / % < ==', source: loop('x = y + z; x = x * 3; x = x / 7; x = x % 11; if x < y { n = n + 1; } b = x == y;', 'let x = 0; let y = 1234; let z = 77; let n = 0; let b = true;') }),
  v4({ kind: 'arith', id: 'a range loop adding', source: loop('for i in range(0, 10) { x = x + i; } x = 0;', 'let x = 0;') }),
  v4({ kind: 'arith', id: 'fuel()', source: loop(rep('x = fuel(); ', 8), 'let x = 0;') }),
  v4({ kind: 'fn', id: 'f(a, b, c) of three small integers', source: 'fn f(a, b, c) { return a + b; }\n' + loop(rep('x = f(1, 2, 3); ', 4), 'let x = 0;') }),
  v4({ kind: 'list', id: 'l[i] read and set, a list of 10', source: loop('x = l[3]; l[4] = x; x = l[7]; l[1] = x; n = len(l);', 'let l = list(10, 5); let x = 0; let n = 0;') }),
  v4({ kind: 'list', id: 'a loop over a list of 10', source: loop('for v in l { x = x + v; } x = 0;', 'let l = list(10, 5); let x = 0;') }),
  v4({ kind: 'list', id: 'a list literal of 3 and a push', source: loop('l = [x, x, x]; push(l, x);', 'let x = 7; let l = [];') }),
  v4({ kind: 'record', id: 'a unit\'s fields read and set (33 fields, keys of 1 or 2 characters)', input: () => UNIT, source: loop('x = u.x; u.x = x; x = u.z; u.st = 0; s = u.s; p = u.p;', 'let u = input; let x = 0; let s = ""; let p = 0;') }),
  v4({ kind: 'record', id: 'has, get and r[k] on a unit', input: () => UNIT, source: loop('b = has(u, "wo"); x = get(u, "z", 0); x = u[k]; b = has(u, "zz");', 'let u = input; let x = 0; let b = true; let k = "x";') }),
  v4({ kind: 'record', id: 'a record literal of 5 fields', source: loop('r = {at: x, i: 0, ph: 0, t: x, wk: x};', 'let x = 7; let r = {};') }),
  v4({ kind: 'record', id: 'a loop over a unit\'s fields', input: () => UNIT, source: loop('for k, v in u { n = n + 1; }', 'let u = input; let n = 0;') }),
  v4({ kind: 'text', id: 'a key of 14 characters joined', source: loop(rep('k = join(["game/", r, "/u/", id], ""); ', 4), 'let r = 0; let id = "u1064"; let k = "";') }),
  v4({ kind: 'text', id: '== and compare of two keys of 14 characters', input: () => '{"a":"game/0/u/u1064","b":"game/0/u/u1065"}', source: loop('b = s == t; c = compare(s, t); b = s != t;', 'let s = input.a; let t = input.b; let b = true; let c = 0;') }),
  v4({ kind: 'text', id: 'a slice of 6 characters of a key', input: () => '"game/0/u/u1064"', source: loop(rep('s = slice(input, 0, 6); ', 4), 'let s = "";') }),
  v4({ kind: 'text', id: 'a sort of 10 small integers', source: loop('s = sort(l);', 'let l = [9, 3, 7, 1, 8, 2, 6, 0, 5, 4]; let s = [];') }),
  v4({ kind: 'read', id: 'a unit read (524 characters)', options: () => ({ store: store(), reach: GAME_REACH }), source: loop('x = read("game/0/u/u1064");', 'let x = 0;') }),
  v4({ kind: 'read', id: 'a tile of the walk grid read (16 characters)', options: () => ({ store: store(), reach: GAME_REACH }), source: loop(rep('x = read("game/0/n/10"); ', 4), 'let x = 0;') }),
  v4({ kind: 'read', id: 'a node read (80 characters)', options: () => ({ store: store(), reach: GAME_REACH }), source: loop(rep('x = read("game/0/d/n1"); ', 2), 'let x = 0;') }),
  v4({ kind: 'read', id: 'the tick\'s numbers read (5,400 characters)', options: () => ({ store: store(), reach: GAME_REACH }), source: loop('x = read("game/tn");', 'let x = 0;') }),
  v4({ kind: 'read', id: 'a key that is not there', options: () => ({ store: store(), reach: GAME_REACH }), source: loop(rep('x = read("game/0/l/7"); ', 4), 'let x = 0;') }),
  v4({ kind: 'read', id: 'a scan of a land\'s 10 units', options: () => ({ store: store(), reach: GAME_REACH }), source: loop('l = scan("game/0/u/", null, 100);', 'let l = [];') }),
  v4({ kind: 'write', id: 'a unit written (524 characters)', options: () => ({ store: store(), reach: GAME_REACH }), input: () => UNIT, source: loop('write("game/0/u/u1064", input);') }),
  v4({ kind: 'write', id: 'a region\'s progress written (40 characters)', options: () => ({ store: store(), reach: GAME_REACH }), source: loop(rep('write("game/0/c", c); ', 2), 'let c = {at: [], i: 0, ph: 0, t: 30, wk: 15940};') }),
  v4({ kind: 'write', id: '10 units written, then ok (the digest of the writes)', fuel: 10000000, options: () => ({ store: store(), reach: GAME_REACH }), input: () => UNIT, source: 'fn main(input) { for i in range(0, 10) { write(join(["game/0/u/u", 1060 + i], ""), input); } return 0; }' }),
  v4({ kind: 'path', id: 'across a land past a wall with a gap (96 x 96 cells, a window of 48 x 96)', options: () => ({ store: gridStore(), reach: { read: ['g/*'] } }), source: `fn main(input) { let g = ${G96}; while true { let r = path(g, {from: [21, 11], to: [61, 181], unit: 2, win: [0, 0, 47, 95], max: 4000, line: true, smooth: 16}); } return 0; }` }),
  v4({ kind: 'path', id: 'a straight walk in the open (the line first)', options: () => ({ store: gridStore(), reach: { read: ['g/*'] } }), source: `fn main(input) { let g = ${G96}; while true { let r = path(g, {from: [21, 11], to: [81, 61], unit: 2, win: [0, 0, 47, 47], max: 4000, line: true, smooth: 16}); } return 0; }` }),
  v4({ kind: 'decimal', id: 'a need decayed and compared (fsub, fcmp)', source: loop('x = fsub(a, b); c = fcmp(x, a); x = fadd(x, b);', 'let a = [8584986789675016, 48]; let b = [4644337115725832, 58]; let x = a; let c = 0;') }),
  v4({ kind: 'door', id: 'a run given a group\'s input, returning a small record', fuel: 10000000, input: () => GROUP_INPUT, source: 'fn main(input) { return {done: true, f: 1, t: input.t}; }' }),
  v4({ kind: 'door', id: 'a run given a unit (524 characters), returning it', fuel: 10000000, input: () => UNIT, source: 'fn main(input) { return input; }' }),
  v4({ kind: 'door', id: 'a run given the numbers (5,400 characters), returning them', fuel: 10000000, input: () => NUMBERS, source: 'fn main(input) { return input; }' }),
  v4({ kind: 'xcall', id: 'a call given a group\'s input, a small record back', options: () => ({ programs: { p: { source: 'fn main(input) { return {done: true, f: 1, t: input.t}; }', era: 4 } } }), input: () => GROUP_INPUT, source: loop('x = call("p", input);', 'let x = 0;') }),
  v4({ kind: 'xcall', id: 'a call given a unit, the unit back', options: () => ({ programs: { p: { source: 'fn main(input) { return input; }', era: 4 } } }), input: () => UNIT, source: loop('x = call("p", input);', 'let x = 0;') }),
  v4({ kind: 'xcall', id: 'caller()', options: () => ({ signer: 'chain', caller: 'chain.game' }), source: loop(rep('x = caller(); ', 4), 'let x = "";') }),
];

const OF = {
  arith: ['MOVE', 'LOADK', 'ADD', 'ADDK', 'MUL', 'DIV', 'MOD', 'NEG', 'LT', 'JLT', 'JMP', 'JFV', 'MIN', 'FORPREP', 'LEN', 'FUEL', 'JEQ'],
  fn: ['CALL'], list: ['MKLIST', 'APPEND', 'PUSH', 'LIST', 'FORLPREP', 'KEYS'], record: ['MKREC', 'MERGE', 'GETF', 'GETI', 'HAS', 'GET', 'SETF', 'SETI', 'FORRPREP'],
  text: ['EQ', 'JOIN', 'SLICE', 'COMPARE', 'SORT', 'LENS'], read: ['READ', 'SCAN'], write: ['WRITE', 'DELETE'], path: ['PATH'], decimal: ['FCMP', 'FADD', 'FSUB'],
  door: ['input', 'result'], xcall: ['XCALL', 'XTRY', 'resolve', 'SIGNER', 'CALLER', 'ALLOWANCE', 'CONSUME', 'NUMBERS', 'FAIL'],
};
/** The kind of a worst case of the price test, from what it names (`of`) and, for l[i], its id. */
export function kindOf(row) {
  const first = row.of.split(' ')[0];
  if ((first === 'GETI' || first === 'SETI') && /element of a list/.test(row.id)) return 'list';
  if (first === 'EQ' && /63 characters/.test(row.id)) return 'text';
  if (first === 'JEQ') return 'text';
  for (const k of Object.keys(OF)) if (OF[k].includes(first)) return k;
  throw new Error('kinds: no kind for ' + row.of);
}

export async function kindsRun({ base = '', samples, ms = 30, rounds = 3, worst = true }) {
  const box = await boxOf(base);
  // the ordinary cases twice: first in a fresh engine, then after every worst case ran (the host's code for the
  // machine's loop has then seen every kind of value, as on a node that runs many programs)
  const fresh = ORDINARY.map((c) => perUnit(box, c, ms, rounds).ns);
  const price = worst ? await priceRun({ base, samples, ms, rounds }) : null;
  const rows = ORDINARY.map((c, i) => ({ kind: c.kind, ...perUnit(box, c, ms, rounds), fresh: fresh[i] }));
  // a case far over the ordinary time is measured again (a short program's first rounds are the host's cold code)
  if (price) for (const r of price.rows) if (r.ratio > 3) {
    const c = (await import('../../../test/price-cases.js'));
    const def = [...c.WORST, ...c.WORST_V2, ...c.WORST_V3, ...c.WORST_V4].find((x) => x.id === r.id);
    for (let k = 0; k < 2; k++) { const again = perUnit(box, def, ms * 2, rounds + 2); if (again.ns < r.ns) { r.ns = again.ns; r.ratio = r.ns / price.ordinary; } }
  }
  return { ordinary: price ? price.ordinary : null, ordinaryRows: price ? price.ordinaryRows : null, rows, worst: price ? price.rows.map((r) => ({ ...r, kind: kindOf(r) })) : null };
}
