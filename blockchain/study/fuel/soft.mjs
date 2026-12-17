// 5a of REPORT.md, the box's checkpoint: the variant `soft` of the box (lib/make-box.mjs). One new built-in of Era:
//
//   commit()   every write and delete this run made so far is kept, whatever ends the run later. Only the outermost
//              program may call it (a callee's commit would keep writes its caller could no longer undo: a fault, 208).
//              Price: a store access (PRICES_V2.store) and its instruction's unit. It gives null.
//
// A run that ends out of fuel or out of memory after a commit ends "cut" (ending 6, its reason the ending it would have
// had): its writes are those made up to its last commit, it has no result, its fuel is what it used (all of its budget
// when fuel ended it). The digest covers the ending, the reason, the fuel and those writes, as every digest does. A
// run that ends ok is as before; a fault after a commit keeps nothing (a mistake is not a limit).
//
// What a program's author does with it: do the work in pieces; after each piece write what it changed and where the
// work stands, then commit(). No piece's worst case is kept back in advance: a piece the fuel cannot pay is undone by
// the box and done again by the next run.
import { variant } from './lib/make-box.mjs';

variant('soft', (f) => {
  f.rep('src/opcodes.js', '  FUEL: 87,', '  COMMIT: 91, // R[a] = commit(): the writes made so far are kept (the study\'s variant soft)\n  FUEL: 87,');
  f.rep('src/compile.js', 'BUILTINS_V4.fuel = [OP.FUEL, 0];', 'BUILTINS_V4.commit = [OP.COMMIT, 0]; BUILTINS_V4.fuel = [OP.FUEL, 0];');
  f.rep('src/compile.js', 'WRITES[OP.WRITE] = true; WRITES[OP.DELETE] = true; WRITES[OP.CONSUME] = true;', 'WRITES[OP.WRITE] = true; WRITES[OP.DELETE] = true; WRITES[OP.CONSUME] = true; WRITES[OP.COMMIT] = true;');
  f.rep('src/codes.js', "'too deep', 'refused']", "'too deep', 'refused', 'cut']");
  f.rep('src/machine.js', "        default: throw new Error('box defect: an instruction the machine does not have');",
    "        case 91: { // COMMIT\n          inWorld = true; w.fuel = fuel; w.mem = mem;\n          w.commit();\n          fuel = w.fuel; mem = w.mem; inWorld = false;\n          R[base + a] = null; break;\n        }\n"
    + "        default: throw new Error('box defect: an instruction the machine does not have');");
  f.rep('src/state.js', '  /** A fault when key is one the host keeps for itself. */',
    "  committed = false; cMark = 0; cLeft = null;\n"
    + "  /** commit(): the writes made so far are kept whatever ends the run later (the outermost program only). */\n"
    + "  commit() {\n"
    + "    if (this.fName.length > 0) throw fault(REASON.badArgument, 'commit() is the outermost program\\'s: a called program cannot keep writes its caller could not undo');\n"
    + "    this.charge(P.store);\n"
    + "    this.committed = true; this.cMark = this.overlay.mark;\n"
    + "    const left = []; for (let i = 0; i < this.aLeft.length; i++) left[i] = this.aLeft[i];\n"
    + "    this.cLeft = left;\n"
    + "  }\n"
    + '  /** A fault when key is one the host keeps for itself. */');
  f.rep('src/box.js', "  if (r.ending !== ENDING.ok) return end(r.ending, r.reason, fuelBudget - r.fuelLeft, r.memory, '', r.text, r.line);",
    "  if ((r.ending === ENDING.outOfFuel || r.ending === ENDING.outOfMemory) && world !== null && world.committed) {\n"
    + "    world.overlay.rollback(world.cMark);\n"
    + "    const ov = world.overlay, kept = [];\n"
    + "    for (let i = 0; i < ov.k.length; i++) kept[i] = freeze([ov.k[i], ov.v[i]]);\n"
    + "    freeze(kept);\n"
    + "    handOver(world.store, kept);\n"
    + "    return end(6, r.ending, fuelBudget - r.fuelLeft, r.memory, '', 'cut after a commit: the writes up to it are kept', r.line, kept);\n"
    + "  }\n"
    + "  if (r.ending !== ENDING.ok) return end(r.ending, r.reason, fuelBudget - r.fuelLeft, r.memory, '', r.text, r.line);");
});

