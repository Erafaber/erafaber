// The variant `live` of the box: what the proposal needs from the box, each switched on by the host for a run
// (options.live, the group's data for this block; absent: today's box exactly).
//
//   live.door    values cross a call between programs as a copy of the value, without the canonical text
//                (blockchain/study/fuel/door.mjs: 2 a value, 1 for 8 characters)
//   live.cache   the group's data is opened once a block: a key read is parsed from its text the first time
//                (today's price), and copied as a value after that; a write keeps a copy of the value, and the
//                text is written once, by the host, when the group's block ends (the host charges it: sim.js flush)
//   live.fresh   false: a program's own data is live and every other key is read as the last block left it
//                (live.staleText); true: every key is live (the meaning of today's box, for a group that holds
//                everything its programs touch)
//   live.member(name)  is this program in the group (a live link)? A call that may write, to a program that is not,
//                is a fault (211). A reading entry: without live.pureStale it is a call like any other (a live link, or
//                a fault); with live.pureStale it always runs here on the last block's data (everything it and its
//                callees read is stale), whether or not the two programs are in one group: what a program computes
//                must not depend on who else happens to be linked.
//   live.own(key), live.stale(key)  the value opened before (undefined: not yet; null: no such key)
//   live.keep(mine, key, value, chars), live.opened(mine, key, chars), live.apply(writes)
import { variant } from './make-box.mjs';

export const DOOR = Object.freeze({ value: 2, charsShift: 3 });

variant('live', (f) => {
  const S = 'src/state.js';
  f.rep(S, '  pathCells = 0; pathHeap = 0;\n', '  pathCells = 0; pathHeap = 0;\n  L = null; own = EMPTY_SET; sf = false; fOwn = []; fSf = [];\n');
  f.rep(S, '    this.write = this.topRo ? EMPTY_SET : r.write;\n    this.ro = this.topRo;\n', '    this.write = this.topRo ? EMPTY_SET : r.write;\n    this.ro = this.topRo;\n    this.own = r.write; this.sf = false;\n');
  // read(key)
  f.rep(S, "    const i = find(ov.k, key);\n    if (i >= 0) return ov.v[i] === null ? null : this.parse(ov.v[i], true);\n    const text = this.store.get(key);\n    if (text === undefined || text === null) return null;\n    return this.parse(text, false);\n  }",
    `    const i = find(ov.k, key);
    if (i >= 0) { const x = ov.v[i]; return x === null ? null : typeof x === 'string' ? this.parse(x, true) : this.dup(x.v, L2.value); }
    const L = this.L;
    if (L === null) {
      const text = this.store.get(key);
      if (text === undefined || text === null) return null;
      return this.parse(text, false);
    }
    const mine = L.fresh || (!this.sf && holds(this.own, key));
    if (L.cache) {
      const e = mine ? L.own(key) : L.stale(key);
      if (e !== undefined) return e === null ? null : this.dup(e, L2.value);
      const text = mine ? this.store.get(key) : L.staleText(key);
      if (text === undefined || text === null) { L.keep(mine, key, null, 0); return null; }
      const v = this.parse(text, false);
      L.keep(mine, key, doorCopy(v, 0), text.length);
      return v;
    }
    const text = mine ? this.store.get(key) : L.staleText(key);
    if (text === undefined || text === null) return null;
    L.opened(mine, key, text.length);
    return this.parse(text, false);
  }

  /** A value copied as a value (a call's input or result, a key opened before, a write): counted as it is copied. */
  dup(value, limit) {
    DOOR_N = 0; DOOR_C = 0; DOOR_M = 0; DOOR_T = 0;
    const out = doorCopy(value, 0);
    if (DOOR_T > limit) throw fault(REASON.resultTooLarge, 'a value is longer than ' + limit + ' characters');
    this.charge(DOOR_N * ${DOOR.value} + (DOOR_C >> ${DOOR.charsShift}));
    this.alloc(DOOR_M);
    return out;
  }`);
  // the path search's read
  f.rep(S, "    const i = find(ov.k, key);\n    const ours = i >= 0, text = ours ? ov.v[i] : this.store.get(key);\n    if (text === undefined || text === null) return null;\n",
    `    const i = find(ov.k, key);
    const ours = i >= 0, L = this.L;
    let text, keepAs = 0;
    if (ours) { text = ov.v[i]; if (text !== null && typeof text !== 'string') { if (!pay(1)) return undefined; return text.v; } }
    else if (L === null) text = this.store.get(key);
    else {
      const mine = L.fresh || (!this.sf && holds(this.own, key));
      if (L.cache) {
        const e = mine ? L.own(key) : L.stale(key);
        if (e !== undefined) { if (e === null) return null; if (!pay(1)) return undefined; return e; }
        text = mine ? this.store.get(key) : L.staleText(key);
        if (text === undefined || text === null) { L.keep(mine, key, null, 0); return null; }
        keepAs = mine ? 1 : 2;
      } else {
        text = mine ? this.store.get(key) : L.staleText(key);
        if (text !== undefined && text !== null) L.opened(mine, key, text.length);
      }
    }
    if (text === undefined || text === null) return null;
`);
  f.rep(S, "    if (!pay(r.fuel - first)) return undefined;\n    this.alloc(r.memory);\n    return readInput(text, true).value;\n",
    "    if (!pay(r.fuel - first)) return undefined;\n    this.alloc(r.memory);\n    const built = readInput(text, true).value;\n    if (keepAs !== 0) L.keep(keepAs === 1, key, built, text.length);\n    return built;\n");
  f.rep(S, "    this.alloc(P.entry + (text === null ? 0 : stringMemory(text.length)));", "    this.alloc(P.entry + (text === null || typeof text !== 'string' ? 0 : stringMemory(text.length)));");
  f.rep(S, "    this.writable(key, 'write');\n", "    this.writable(key, 'write');\n    if (this.L !== null && this.L.cache) { this.set(key, { v: this.dup(value, L2.value) }); return; }\n");
  // a call between programs
  f.rep(S, "  copy(value, limit) {\n    let w;", "  copy(value, limit) {\n    if (this.L !== null && this.L.door) return this.dup(value, limit);\n    let w;");
  f.rep(S, "    const ctx = { owner: c.owner, input: value };\n    this.fill(c.reach, ctx);\n    const own = resolve(c.reach, ctx);",
    "    const LL = this.L;\n    if (LL !== null && !LL.fresh && (this.sf || !LL.member(as)) && (!e.reads || !LL.pureStale)) throw fault(REASON.noProgram, \"no live link with '\" + name + \"'\");\n"
    + "    const ctx = { owner: c.owner, input: value };\n    this.fill(c.reach, ctx);\n    const own = resolve(c.reach, ctx);");
  f.rep(S, "    this.fName[f] = name; this.fRead[f] = rs; this.fWrite[f] = ws; this.fRo[f] = this.ro;\n", "    this.fName[f] = name; this.fRead[f] = rs; this.fWrite[f] = ws; this.fRo[f] = this.ro; this.fOwn[f] = this.own; this.fSf[f] = this.sf;\n");
  f.rep(S, "    this.read = own.read; this.write = e.reads ? EMPTY_SET : own.write; this.ro = e.reads;\n", "    this.read = own.read; this.write = e.reads ? EMPTY_SET : own.write; this.ro = e.reads;\n    this.own = own.write; if (LL !== null && !LL.fresh && !this.sf && (!LL.member(as) || (LL.pureStale && e.reads))) this.sf = true;\n");
  f.rep(S, "    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f];\n", "    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f]; this.own = this.fOwn[f]; this.sf = this.fSf[f];\n", 2);
  f.rep(S, "    this.fNumbers.length = f; this.fAs.length = f;\n", "    this.fNumbers.length = f; this.fAs.length = f; this.fOwn.length = f; this.fSf.length = f;\n");
  f.append(S, `
let DOOR_N = 0, DOOR_C = 0, DOOR_M = 0, DOOR_T = 0;
/**
 * A value copied as a value: lists and records made anew, counted as it goes (values, characters for the price,
 * memory, and DOOR_T: the characters its canonical text would take, never fewer, for the limits of size; a character
 * outside ASCII is counted once where the text takes six, so a text of them may pass a limit by up to six times:
 * a real box counts them as the writer does).
 */
function doorCopy(v, depth) {
  DOOR_N++; DOOR_T++;
  if (v === null || typeof v === 'boolean') { DOOR_C += 4; DOOR_T += 5; return v; }
  if (typeof v === 'number') { DOOR_C += 8; const a = v < 0 ? 0 - v : v; DOOR_T += a < 10 ? 1 : a < 100 ? 2 : a < 1000 ? 3 : a < 10000 ? 4 : a < 1000000 ? 6 : a < 1000000000 ? 9 : 17; return v; }
  if (typeof v === 'string') { DOOR_C += v.length; DOOR_T += v.length + 2; DOOR_M += stringMemory(v.length); return v; }
  if (depth >= LIMITS.nesting) throw fault(REASON.resultTooDeep, 'a value nested deeper than ' + LIMITS.nesting);
  if (isArray(v)) {
    const n = v.length, out = newArray(n);
    DOOR_M += listMemory(n);
    for (let i = 0; i < n; i++) out[i] = doorCopy(v[i], depth + 1);
    return out;
  }
  const n = v.k.length, k = newArray(n), vs = newArray(n);
  DOOR_M += recordMemory(n);
  for (let i = 0; i < n; i++) { const key = v.k[i]; k[i] = key; DOOR_C += key.length; DOOR_T += key.length + 3; vs[i] = doorCopy(v.v[i], depth + 1); }
  return new Rec(k, vs);
}`);
  const B = 'src/box.js';
  f.rep(B, "allowances, hidden, numbers);\n", "allowances, hidden, numbers);\n    world.L = o && o.live ? o.live : null;\n");
  f.rep(B, "  handOver(world.store, writes);\n  return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);",
    "  if (world.L !== null && world.L.cache) { world.L.apply(writes); return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0); }\n"
    + "  handOver(world.store, writes);\n  return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);");
  // the canonical text of a value, and its price as a result, for the host that writes a group's data once a block
  f.append(B, `
/** flushText(value): {text, fuel}: the canonical text of a value the box holds and what writing it costs as a result. */
export function flushText(value) { const BIG = 9007199254740991; const w = writeResult(value, BIG, LIMITS_V2.value); return { text: w.text, fuel: BIG - w.fuelLeft }; }`);
});
