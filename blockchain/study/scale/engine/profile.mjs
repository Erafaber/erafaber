// node blockchain/study/scale/engine/profile.mjs [--lands 10] [--n 10]
// Where the fuel of the game's tick goes, by instruction and by function (the rule's runs only, w(a) or w(b)):
// today's machine with counters (lib/machine-count.js). Fuel that is not an instruction's (the call, the input, the
// result written) is the difference to the run's fuel.
import { GAME, workSetup } from './setups.mjs';
import { execute, COUNT } from './lib/machine-count.js';
import { execute as plain } from '../../../src/machine.js';
import { OP_NAMES } from '../../../src/opcodes.js';
import { makeBox } from './lib/boxx.js';
import { workCase } from './lib/world.js';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const per = +arg('--lands', 10), n = +arg('--n', 10);
// the lands' orders run on the plain machine: only the rule (the program whose main is the tick) is counted
let counting = false;
const box = makeBox((p, ...rest) => (counting ? execute(p, ...rest) : plain(p, ...rest)));
const real = box.run;
const g = workCase({ box: { compile: box.compile, run: (p, i, o) => { counting = o.entry === 'main'; return real(p, i, o); } }, game: GAME, setup: workSetup(per), n, ticks: 200, share: 10000000 });
const fuel = g.runs.reduce((a, x) => a + x.fuel, 0);
let instr = 0, counted = 0;
for (let i = 0; i < 128; i++) { instr += COUNT.byOp[i]; counted += COUNT.fuelByOp[i]; }
console.log(`w ${per} a land, ${n} tick(s) a block, 200 ticks: fuel of the rule ${fuel}; instructions ${instr} (${(100 * instr / fuel).toFixed(1)} % of the fuel); fuel charged inside instructions ${counted} (${(100 * counted / fuel).toFixed(1)} %); the rest is the call, the input and the result`);
const group = { 'record field read (GETF)': ['GETF'], 'record field write (SETF)': ['SETF'], 'list or key index (GETI SETI GET HAS)': ['GETI', 'SETI', 'GET', 'HAS'], 'calls (CALL RET)': ['CALL', 'RET'],
  'moves and constants (MOVE LOADK)': ['MOVE', 'LOADK'], 'store read (READ)': ['READ'], 'store write (WRITE)': ['WRITE'], 'path search (PATH)': ['PATH'], 'text (JOIN SLICE COMPARE SORT)': ['JOIN', 'SLICE', 'COMPARE', 'SORT'],
  'literals (MKLIST MKREC APPEND MERGE LIST KEYS)': ['MKLIST', 'MKREC', 'APPEND', 'MERGE', 'LIST', 'KEYS'], 'loops (FOR*)': ['FORPREP', 'FORLOOP', 'FORLPREP', 'FORLLOOP', 'FORRPREP', 'FORRLOOP'] };
const seen = new Set(Object.values(group).flat());
const arithmetic = [], jumps = [], other = [];
for (const name of OP_NAMES) { if (seen.has(name)) continue; if (/^(ADD|SUB|MUL|DIV|MOD|NEG|MIN|MAX|ABS)/.test(name)) arithmetic.push(name); else if (/^(J|EQ|NE|LT|LE|GT|GE|NOT|CHKB)/.test(name)) jumps.push(name); else other.push(name); }
group['arithmetic'] = arithmetic; group['comparisons and jumps'] = jumps; group['other (LEN PUSH ...)'] = other;
const rows = Object.entries(group).map(([k, ops]) => { let c = 0, f = 0; for (const o of ops) { const i = OP_NAMES.indexOf(o); c += COUNT.byOp[i]; f += COUNT.fuelByOp[i]; } return [k, c, f]; }).sort((a, b) => b[2] - a[2]);
console.log('| what | instructions run | fuel | of the rule\'s fuel |\n|---|---|---|---|');
for (const [k, c, f] of rows) console.log(`| ${k} | ${c} | ${f} | ${(100 * f / fuel).toFixed(1)} % |`);
console.log('\nfuel by function (its own instructions, the store it reads and writes included), the 16 largest:');
for (const [k, f] of [...COUNT.fuelByFn].sort((a, b) => b[1] - a[1]).slice(0, 16)) console.log(`  ${k} ${f} (${(100 * f / fuel).toFixed(1)} %)`);
