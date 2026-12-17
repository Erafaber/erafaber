// 5b of REPORT.md, carry-over as a service of the box: the variant `resume` (lib/make-box.mjs). A run is given its
// whole budget (the most it may ever use: fuel() still tells what is left of it) and is run a slice at a time:
//
//   const h = start(program, input, options)     as run(), version 2 and later; options.fuel is the whole budget
//   h.step(q)  -> {suspended: true, used} when the slice of q fuel is used and the budget is not, else run()'s result
//
// A slice ends before the first instruction it cannot pay in full; what it did not use is carried to the next. The
// machine keeps the fuel and the memory it had when the instruction began and puts them back, so the instruction is
// begun again whole: nothing of it was done (prices.js: the fuel of an instruction is charged before its work). The
// suspended run is the machine's registers and return stack, the values they reach and the run's writes so far.
// Everything the box keeps outside the registers is recorded at the start of every instruction (the fuel, the memory,
// the path search's window and open set): the check found a slice that ended on the path instruction's own unit
// (CHECK.md P3; 7-attacks.mjs --part resume runs it on resume0 and on resume).
// Here it stays in memory, in this process: handing it to another machine (a juror, a node that joins) needs a
// canonical text of it that keeps which values are one and the same list or record; h.size() counts what that text
// would hold. Nothing here writes that text.
import { variant } from './lib/make-box.mjs';

function build(f, fixed) {
  const M = 'src/machine.js';
  f.rep(M, 'export function execute(p, input, fuel, memory, memoryBudget, w = null, fn = p.main) {\n  let cur = p, code = p.code, K = p.K, shapes = p.shapes, entries = p.entries, frames = p.frames;\n  let mem = memory, pc = entries[fn], base = 0, depth = 0, hw = frames[fn];',
    '/** The fuel of the budget beyond the slice the machine is running (fuel() adds it). */\nlet REST = 0;\n'
    + 'export function execute(p, input, fuel, memory, memoryBudget, w = null, fn = p.main, H = null) {\n  let cur = p, code = p.code, K = p.K, shapes = p.shapes, entries = p.entries, frames = p.frames;\n  let mem = memory, pc = entries[fn], base = 0, depth = 0, hw = frames[fn];\n  let fuelAt = fuel, memAt = mem, started = false, begun = false, pcAt = 0, phAt = 0;\n  REST = H === null ? 0 : H.rest;');
  f.rep(M, '  lookupFuel = lookupOf(p);\n  R[0] = input;\n  for (;;) {\n  try {\n    if (w !== null) {\n      inWorld = true; w.fuel = fuel; w.mem = mem; w.memBudget = memoryBudget;\n      if (pending === null) w.begin(input);',
    '  lookupFuel = lookupOf(p);\n  R[0] = input;\n'
    + '  if (H !== null && H.saved !== null) { // a suspended run: its registers, its return stack and where it stood\n'
    + '    const s = H.saved; H.saved = null;\n'
    + '    for (let i = 0; i < s.R.length; i++) R[i] = s.R[i];\n'
    + '    for (let i = 0; i < s.depth; i++) { retPc[i] = s.retPc[i]; retBase[i] = s.retBase[i]; retDst[i] = s.retDst[i]; retParts[i] = s.retParts[i]; }\n'
    + '    cur = s.cur; code = cur.code; K = cur.K; shapes = cur.shapes; entries = cur.entries; frames = cur.frames;\n'
    + '    pc = s.pc; base = s.base; depth = s.depth; hw = s.hw; boundary = s.boundary; mem = s.mem; lookupFuel = lookupOf(cur); started = s.begun; begun = s.begun;\n'
    + '    w.pathCells = s.pathCells; w.pathHeap = s.pathHeap;\n'
    + '  }\n'
    + '  for (;;) {\n  try {\n    if (w !== null) {\n      inWorld = true; w.fuel = fuel; w.mem = mem; w.memBudget = memoryBudget;\n      if (started) started = false;\n      else if (pending === null) { w.begin(input); begun = true; }');
  f.rep(M, "    for (;;) {\n      if (fuel === 0) throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel');\n      fuel--;",
    "    for (;;) {\n      fuelAt = fuel; memAt = mem;" + (fixed ? " if (w !== null) { pcAt = w.pathCells; phAt = w.pathHeap; }" : "") + "\n      if (fuel === 0) throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel');\n      fuel--;");
  f.rep(M, 'case 87: R[base + a] = fuel; break; // FUEL', 'case 87: R[base + a] = fuel + REST; break; // FUEL');
  f.rep(M, "    if (e instanceof Stop && e.ending === ENDING.fault && w !== null && w.recoverable) { pending = e; continue; }",
    "    if (e instanceof Stop && e.ending === ENDING.fault && w !== null && w.recoverable) { pending = e; continue; }\n"
    + "    if (e instanceof Stop && e.ending === ENDING.outOfFuel && H !== null && H.rest > 0 && pending === null) {\n"
    + "      // the slice is used and the budget is not: the run is kept as it stood when this instruction began\n"
    + "      const keep = [];\n      for (let i = 0; i < hw; i++) { keep[i] = R[i]; R[i] = null; }\n"
    + "      H.saved = { R: keep, retPc: retPc.slice(0, depth), retBase: retBase.slice(0, depth), retDst: retDst.slice(0, depth), retParts: retParts.slice(0, depth), cur, pc, base, depth, hw, boundary, begun, mem: memAt, pathCells: code[pc] === 86 ? pcAt : w.pathCells, pathHeap: code[pc] === 86 ? phAt : w.pathHeap };\n"
    + "      for (let i = 0; i <= DEPTH; i++) retParts[i] = null;\n"
    + "      return { ending: -1, reason: 0, text: 'suspended', line: 0, fuelLeft: fuelAt, memory: memAt, value: null };\n"
    + "    }");
  // the path search keeps the run's largest window and open set (their memory is charged once): what they were when
  // the instruction began is what a suspended run keeps
  f.rep(M, "          inWorld = true; w.fuel = fuel; w.mem = mem;\n          R[base + a] = w.path(R[base + b], R[base + c]);", "          inWorld = true; w.fuel = fuel; w.mem = mem;" + (fixed ? "" : " pcAt = w.pathCells; phAt = w.pathHeap;") + "\n          R[base + a] = w.path(R[base + b], R[base + c]);");
  // box.js: a run begun, stepped a slice at a time and ended as run() ends it
  f.append('src/box.js', `
/**
 * start(program, input, options): a run of version 2 or later that is given its fuel a slice at a time (the study's
 * variant resume). options as run()'s; options.fuel is the whole budget. Gives {step(q), size()} or run()'s result
 * when nothing can run (refused, out of fuel before the program starts).
 */
export function start(program, input = 'null', options = undefined) {
  const o = options || {};
  const fuelBudget = o.fuel !== undefined ? o.fuel : LIMITS.fuel, memoryBudget = o.memory !== undefined ? o.memory : LIMITS.memory;
  const parts = Program.parts(program);
  if (parts === null || parts.version < 2) throw new Error('start: a compiled program of version 2 or later');
  const version = parts.version, end = version === 2 ? ended2 : version === 3 ? ended3 : ended4;
  const e = parts.entryMap[o.entry !== undefined ? o.entry : 'main'];
  if (e === undefined) return end(ENDING.refused, REASON_V2.noEntry, 0, 0, '', 'no such entry');
  const d = declare(o.reach);
  if (!d.ok) return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', d.text);
  const allowances = allowancesOf(o.allowances);
  let store = o.store;
  if (store === undefined || store === null) store = new MemoryStore(); else if (!isStore(store)) store = new MemoryStore(store);
  const name = (k) => (typeof o[k] === 'string' ? o[k] : null);
  const world = new World(store, tableOf(o.programs), name('signer'), typeof o.caller === 'string' ? o.caller : name('signer'), name('owner'), name('name'), d.reach, e.reads, allowances, o.hidden !== undefined && o.hidden !== null ? o.hidden : null, numbersOf(o.numbers));
  let read;
  try { read = readInput(input, false); } catch (x) { if (!(x instanceof Stop)) throw x; return end(x.ending, x.reason, 0, 0, '', x.text); }
  const inFuel = PRICES.call + read.fuel;
  if (inFuel > fuelBudget) return end(ENDING.outOfFuel, REASON.none, fuelBudget, 0, '', 'out of fuel before the program starts');
  if (read.memory > memoryBudget) return end(ENDING.outOfMemory, REASON.none, inFuel, 0, '', 'out of memory while copying the input in');
  const value = readInput(input, true).value;
  // left: the budget not yet given to a slice; carry: what the last slice did not use; mem: the memory used so far
  const H = { rest: 0, saved: null };
  let left = fuelBudget - inFuel, carry = 0, mem = read.memory, done = null, slices = 0;
  const step = (q) => {
    if (done !== null) return done;
    if (running) throw new Error('box defect: the box was entered while a run is in progress');
    const give = q < left ? q : left;
    left -= give; H.rest = left;
    running = true;
    let r;
    try { r = execute(parts, value, carry + give, mem, memoryBudget, world, e.fn, H); } finally { running = false; }
    slices++;
    if (r.ending === -1) { carry = r.fuelLeft; mem = r.memory; return { suspended: true, slices }; }
    if (r.ending !== ENDING.ok) { done = end(r.ending, r.reason, fuelBudget - r.fuelLeft - left, r.memory, '', r.text, r.line); return done; }
    let w;
    try { w = writeResult(r.value, r.fuelLeft + left); } catch (x) {
      if (!(x instanceof Stop)) throw x;
      done = end(x.ending, x.reason, fuelBudget - x.fuelLeft, r.memory, '', x.text, 0); return done;
    }
    const ov = world.overlay, writes = [];
    for (let i = 0; i < ov.k.length; i++) writes[i] = freeze([ov.k[i], ov.v[i]]);
    freeze(writes);
    handOver(world.store, writes);
    done = end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);
    return done;
  };
  /** What a suspended run holds: the values its registers reach (each list and record once), the characters their
   * canonical text would take, and its writes so far. */
  const size = () => {
    const s = H.saved;
    if (s === null) return null;
    const seen = new Set();
    let values = 0, chars = 0, shared = 0;
    const walk = (v) => {
      values++;
      if (v === null || typeof v === 'boolean') { chars += 4; return; }
      if (typeof v === 'number') { chars += String(v).length; return; }
      if (typeof v === 'string') { chars += v.length + 2; return; }
      if (seen.has(v)) { shared++; chars += 8; return; }
      seen.add(v);
      if (isArray(v)) { chars += 2 + v.length; for (let i = 0; i < v.length; i++) walk(v[i]); return; }
      chars += 2;
      for (let i = 0; i < v.k.length; i++) { chars += v.k[i].length + 4; walk(v.v[i]); }
    };
    let regs = 0;
    for (let i = 0; i < s.R.length; i++) if (s.R[i] !== null && s.R[i] !== undefined) { regs++; walk(s.R[i]); }
    const ov = world.overlay;
    let wchars = 0;
    for (let i = 0; i < ov.k.length; i++) wchars += ov.k[i].length + (ov.v[i] === null ? 0 : ov.v[i].length);
    return { registers: regs, depth: s.depth, values, chars, shared, objects: seen.size, writes: ov.k.length, writeChars: wchars };
  };
  return { step, size };
}`);
  // the loader: a group's tick given its share a slice at a time (the same options as its run)
  f.rep('game/load.js', "import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';", "import { run, compile, ENDING, LIMITS_V2, start } from '../src/box.js';");
  f.rep('game/load.js', '  /** A path as the tick would plan it now',
    "  groupTickSliced(rs, t, rel, q, sizes = null) {\n"
    + "    const sh = Math.min(this.num.region.cap, rs.length * this.read('game/cfg').sh);\n"
    + "    const h = start(this.#region, canon(groupInput(rs, t, sh, rel, this.num.region.grid)), {\n"
    + "      fuel: sh, memory: LIMITS_V2.memory, store: { get: (k) => this.#state.get(k), scan: (p, a, n, b) => this.#state.scan(p, a, n, b) },\n"
    + "      reach: REGION_REACH, programs: this.#table, signer: SEED, caller: SEED, owner: SEED, name: 'chain.' + REGION_NAME, entry: 'tick', hidden: HIDDEN,\n"
    + "    });\n"
    + "    const t0 = performance.now();\n"
    + "    let r = h.step ? h.step(q) : h, slices = 1;\n"
    + "    while (r.suspended) { if (sizes) sizes.push(h.size()); r = h.step(q); slices++; }\n"
    + "    const ms = performance.now() - t0;\n"
    + "    if (r.ending === ENDING.ok) this.#state.apply(r.writes);\n"
    + "    return { ending: r.ending, fuel: r.fuel, digest: r.digest, memory: r.memory, slices, ms, text: r.text, result: r.ending === ENDING.ok ? parseCanon(r.result) : null };\n"
    + "  }\n"
    + "  /** A path as the tick would plan it now");
}
// resume: the fixed one. resume0: as it was first written and checked (CHECK.md P3): the path search's window was
// recorded inside the path instruction, after its unit was charged, so a slice that ended on that unit kept a stale one.
variant('resume', (f) => build(f, true));
variant('resume0', (f) => build(f, false));
