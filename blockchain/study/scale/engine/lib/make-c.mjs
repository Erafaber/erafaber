// node blockchain/study/scale/engine/lib/make-c.mjs
// Writes the study's "Era version 4" beside this file, from the box's own sources (never edited there):
//   compile-c.js  blockchain/src/compile.js and four built-ins more: fuel(), fcmp(a, b), fadd(a, b), fsub(a, b)
//   machine-c.js  blockchain/src/machine.js and their four instructions (87 .. 90)
// Version 4 is version 3 and these; a program of version 1 to 3 compiles to the instructions it compiles to today.
// PRICES (the study's proposal, measured in REPORT.md): fuel() the instruction's unit; fcmp 1 + 2; fadd and fsub
// 1 + 5 and the memory of a list of two (256) for the list they return, a new one or not.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '../../../../src');
const must = (s, a, b) => { if (!s.includes(a)) throw new Error('make-c: the source no longer has: ' + a.slice(0, 60)); return s.replace(a, b); };
const HEAD = '// MADE BY make-c.mjs from blockchain/src (do not edit by hand): the study\'s Era version 4.\n';

let c = fs.readFileSync(path.join(src, 'compile.js'), 'utf8').replaceAll("from './", "from '../../../../src/");
c = must(c, "/** The built-ins that change the store", `/** The study's version 4: version 3 and fuel(), fcmp, fadd, fsub (instructions 87 .. 90). */
const BUILTINS_V4 = dict();
for (const k in BUILTINS_V3) BUILTINS_V4[k] = BUILTINS_V3[k];
BUILTINS_V4.fuel = [87, 0]; BUILTINS_V4.fcmp = [88, 2]; BUILTINS_V4.fadd = [89, 2]; BUILTINS_V4.fsub = [90, 2];
/** The built-ins that change the store`);
c = must(c, "const B = version >= 3 ? BUILTINS_V3", "const B = version >= 4 ? BUILTINS_V4 : version >= 3 ? BUILTINS_V3");
fs.writeFileSync(path.join(here, 'compile-c.js'), HEAD + c);

let m = fs.readFileSync(path.join(src, 'machine.js'), 'utf8').replaceAll("from './", "from '../../../../src/");
m = must(m, "import { isArray, Int32, copyArray }", "import { fcmp, fadd, fsub } from './doubles.js';\nimport { isArray, Int32, copyArray }");
m = must(m, "        default: throw new Error('box defect: an instruction the machine does not have');", `        case 87: R[base + a] = fuel; break; // FUEL: what the run has left, this instruction paid
        case 88: { // FCMP
          const x = R[base + b], y = R[base + c];
          if (2 > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= 2;
          R[base + a] = fcmp(x, y); break;
        }
        case 89: case 90: { // FADD, FSUB
          const x = R[base + b], y = R[base + c];
          if (5 > fuel) { fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
          fuel -= 5;
          mem += 256;
          if (mem > memoryBudget) { mem -= 256; throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory'); }
          R[base + a] = code[pc] === 89 ? fadd(x, y) : fsub(x, y); break;
        }
        default: throw new Error('box defect: an instruction the machine does not have');`);
fs.writeFileSync(path.join(here, 'machine-c.js'), HEAD + m);
console.log('written: compile-c.js, machine-c.js');
