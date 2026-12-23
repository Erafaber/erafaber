// Improving what exists (blockchain/CONTRACT.md, "The chain", "A new version"; docs/DESIGN.md, "Improving what
// exists"): two kinds of proposal of a new version of a program in force, on a chain with $FABER, marked by the
// proposal's `change`. Run by judge.js propose (a thing, and a rule's or a seed's view) and rules.js proposeAll
// (a rule's same behaviour); plain ES module, the same in Node and in a browser; deterministic, integers only.
//
// SAME BEHAVIOUR (change "same", with `cases`): the new version claims to do exactly what the version in force
// does. Each case is {entry, input, signer, caller, state}: the entry called, its input (JSON text), the signer
// and the caller it runs as, and the keys and values it starts from, every key inside the program's declared
// reach (filled for the program's owner and the case's input; never a key of the chain's, `~`: 357). Every node
// runs the version in force and the new one on every case, each in a closed store of the case's own (a
// MemoryStore holding the case's keys and nothing else: nothing of the chain's real state is read, so a case is
// the same on every node and reads nothing its proposer could not read already), calls to other programs
// resolved through the registry as it is at that block (each callee in the same closed store; a thing home
// only is never reached), the numbers in force, within UPGRADE.fuel each. For each case, in order, it compares
// the ending and its reason (348), the result (349), and every key written with its value (350); the first
// that differs refuses the proposal at once, its result {case, differs}. Then the new version must use less
// fuel over all the cases than the version in force (351). The bounds (UPGRADE: the count, an input, the keys
// of a state and each value, the text of all the cases, a case's result and writes, its fuel: a run out of
// fuel at the bound says nothing) refuse with 352. The record keeps `checked`, the fuel of each version on each
// case, and ~cases/<n> {cases, results}: what the deciders see (judge.js waitingFor, rules.js describe).
//
// On chain version 5 (programs that meet by reading and by message) a case is as closed: its store is both the
// program's live keys and what the last block left, so it reads only its own state. What each version sends is
// compared too, message by message (362). A case may carry `message`, {block, number, carry: {thing: amount}}: it is
// then a message to the program's inbox entry, from the case's caller (a program), its payer the case's signer when it
// carries something. The declared reach that must be the same is the entries' and the inbox too (353).
//
// On chain version 6 a case may say `height` (the block it runs in: 0 when absent) and `links`, {program: "asked", "waits"
// or "stands"}, the program's links; what each version asks, closes and calls along a link is compared as what it sends is
// (362); and the rule for links is part of the declared reach that must be the same.
//
// On chain version 7 a case of a rule with copies may say `copy`, a participant: it runs as that participant's copy
// ("chain.<rule>.<participant>", its keys those of that name); without it, under the rule's own name. That the rule has
// copies is part of what must be the same (353).
//
// A CHANGE OF THE VIEW ALONE (change "view"): the new version changes only how the program is drawn. The chain
// compares the two compiled programs: the writing entries (main unless it is a view, every `entry fn`) and
// every function they reach, by calls, directly or through others, must be the same functions (name, kind,
// parameters, registers) with the same code, read with each jump counted from its function's start, each
// constant and each record's shape by value and each function called by name (355); the names of the entries
// and of the views must be the same (354). So renaming a local variable or reformatting such a function changes
// nothing compiled and passes; renaming a function or a parameter's count, a new entry, a helper an entry uses
// changed, do not. A view's body and functions only views reach may differ in anything: a view still only reads
// (the compiler refuses one that can reach write, delete or consume: 112) and only within the declared reach,
// which is the version in force's. It goes to a drawn jury (three, two while only two are eligible) for a
// thing, a rule of all or a seed alike, never to a vote of all.
//
// BOTH: the version replaced must be in force for everyone (356); the declared reach the same (353); the
// entries' names the same (354); the new program is new to the registry (307); with fewer than two eligible
// validators besides the author nothing is placed home only: refused at once (358). No numbers are proposed:
// a thing keeps its numbers in force, a rule whether it runs at every block. Approved, it replaces the version
// in force when it is decided (a rule's same behaviour by the vote of all, one day after); if meanwhile another
// version replaced the one it was checked against, it is void. A rule's or seed's view version leaves the one
// it replaced "replaced" (no call reaches it, 217), so that a review of the view version can put it back.

import { run, ENDING, LIMITS_V2, MemoryStore, Program } from './box.js';
import { canon, parseCanon, isRecord, hasFields, sortStrings } from './canon.js';
import { OP, WIDTH } from './opcodes.js';
import { UPGRADE, LINKS } from './limits.js';
import { CHAIN_REASON as R, KEY, HIDDEN, SEED_OWNER, THING_OWNER, IN_FORCE, REPLACED, RETIRED, fullName, copyName, besideOf } from './registry.js';
import { declaredData } from './declare.js';
import { isParticipant } from './crypto.js';

export const SAME = 'same', VIEW = 'view';
/** The names of the chain's own votes and of the currency: no proposal of any kind takes them (334). */
export const RESERVED = Object.freeze(['amounts', 'charter', 'faber']);

const pad = (n) => { let s = '' + n; while (s.length < 12) s = '0' + s; return s; };
export const UKEY = Object.freeze({ cases: (n) => '~cases/' + pad(n), stand: (id) => '~stand/' + id });
const sortWrites = (w) => w.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const refusal = (reason, fuel, result = '', text = '') => ({ reason, fuel, result, text });

// ---------------------------------------------------------------- shapes (chain.js orderShape)

/** Does value x nest more than `left` lists and records? Stops as soon as it does: never deeper than left + 1. */
function nestsOver(x, left) {
  if (x === null || typeof x !== 'object') return false;
  if (left === 0) return true;
  const vs = Array.isArray(x) ? x : Object.keys(x).map((k) => x[k]);
  for (const v of vs) if (nestsOver(v, left - 1)) return true;
  return false;
}

/**
 * '' when the cases are {entry, input, signer, caller, state} records of strings and a state record without null,
 * each value nesting at most LIMITS_V2.nesting lists and records (a box value's bound), else why not. The other
 * bounds are the check's (352); this one is the order's shape, so that a case nested deeper is in no block. version (of
 * the chain): from 5 on a case may carry `message`, from 6 on `height` and `links`, from 7 on `copy` (the top).
 */
export function casesShape(cases, version = 1) {
  if (!Array.isArray(cases) || cases.length < 1) return 'cases is a list of 1 or more {entry, input, signer, caller, state}';
  const whole = (n) => typeof n === 'number' && n >= 0 && n % 1 === 0 && n <= 9007199254740991, more = version >= 7 ? ['message', 'height', 'links', 'copy'] : version >= 6 ? ['message', 'height', 'links'] : version >= 5 ? ['message'] : [];
  for (const c of cases) {
    if (!hasFields(c, ['caller', 'entry', 'input', 'signer', 'state'], more)) return 'a case is {entry, input, signer, caller, state}' + (more.length ? ' and perhaps ' + more.join(', ') : '');
    if (c.copy !== undefined && !isParticipant(c.copy)) return 'a case\'s copy is a participant: the case runs as its copy of the rule';
    if (c.height !== undefined && !whole(c.height)) return 'a case\'s height is a whole number: the block it runs in';
    if (c.links !== undefined && (!isRecord(c.links) || Object.keys(c.links).length > LINKS.per || !Object.keys(c.links).every((k) => k.length <= LIMITS_V2.target && ['asked', 'waits', 'stands'].includes(c.links[k])))) return 'a case\'s links are {program: "asked", "waits" or "stands"}, at most ' + LINKS.per;
    if (c.message !== undefined) {
      const m = c.message, things = hasFields(m, ['block', 'carry', 'number']) && isRecord(m.carry) ? Object.keys(m.carry) : null;
      if (things === null || !whole(m.block) || !whole(m.number) || things.length > LIMITS_V2.allowances || !things.every((t) => t.length >= 1 && t.length <= LIMITS_V2.thing && whole(m.carry[t]))) return 'a case\'s message is {block, number, carry: {thing: amount}}';
    }
    if (![c.entry, c.input, c.signer, c.caller].every((x) => typeof x === 'string')) return 'a case\'s entry, input (JSON text), signer and caller are strings';
    if (!isRecord(c.state)) return 'a case\'s state is a record of keys and values';
    for (const k of Object.keys(c.state)) {
      if (c.state[k] === null) return 'a value of a case\'s state is not null';
      if (nestsOver(c.state[k], LIMITS_V2.nesting)) return 'a value of a case\'s state nests at most ' + LIMITS_V2.nesting + ' lists and records';
    }
  }
  return '';
}

/** '' when the change fields of a proposal (change, cases; and with a change no numbers or every) are right, else why not. */
export function changeShape(o, version = 1) {
  if (o.change === undefined) return o.cases === undefined ? '' : 'cases go with change: "same"';
  if (o.change !== SAME && o.change !== VIEW) return 'change is "same" (the same behaviour, with cases) or "view" (only how it is drawn)';
  if (o.numbers !== undefined || o.every !== undefined) return 'a new version marked same or view carries no numbers and no every: it keeps the version in force\'s';
  if (o.change === VIEW) return o.cases === undefined ? '' : 'a change of the view carries no cases';
  return casesShape(o.cases, version);
}

// ---------------------------------------------------------------- the compiled form

const JUMP_A = new Set([OP.JMP, OP.JT, OP.JF, OP.JEQ, OP.JNE, OP.JLT, OP.JLE, OP.JGT, OP.JGE, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK, OP.JFV, OP.JTV]);
const JUMP_B = new Set([OP.FORPREP, OP.FORLOOP, OP.FORLPREP, OP.FORLLOOP, OP.FORRPREP, OP.FORRLOOP]);
const CONST_B = new Set([OP.LOADK, OP.SETF]);
const CONST_C = new Set([OP.ADDK, OP.SUBK, OP.MULK, OP.DIVK, OP.MODK, OP.EQK, OP.NEK, OP.LTK, OP.LEK, OP.GTK, OP.GEK, OP.JEQK, OP.JNEK, OP.JLTK, OP.JLEK, OP.JGTK, OP.JGEK, OP.GETF]);
const SHAPE_C = new Set([OP.MKREC, OP.MERGE]);

/**
 * The functions of a compiled program, in source order: [{name, kind ('main' for a main that is no view, else
 * fn, entry or view), params, frame, form, calls}]; form is its code as text, each jump counted from the
 * function's start, each constant and record shape by its value, each function called by its name.
 */
export function functionsOf(program) {
  const p = Program.parts(program), n = p.names.length, out = [];
  for (let i = 0; i < n; i++) {
    const from = p.entries[i], to = i + 1 < n ? p.entries[i + 1] : p.code.length, words = [], calls = [];
    for (let at = from; at < to; at += WIDTH) {
      const op = p.code[at];
      let a = p.code[at + 1], b = p.code[at + 2], c = p.code[at + 3];
      if (JUMP_A.has(op)) a = '@' + (a - from);
      if (JUMP_B.has(op)) b = '@' + (b - from);
      if (CONST_B.has(op)) b = canon(p.K[b]);
      if (CONST_C.has(op)) c = canon(p.K[c]);
      if (SHAPE_C.has(op)) c = canon({ keys: [...p.shapes[c].keys], merge: [...p.shapes[c].merge], order: [...p.shapes[c].order] });
      if (op === OP.CALL) { calls.push(p.names[b]); b = 'fn ' + p.names[b]; }
      words.push(op + ' ' + a + ' ' + b + ' ' + c);
    }
    out.push({ name: p.names[i], kind: i === p.main && p.kinds[i] === 'fn' ? 'main' : p.kinds[i], params: p.params[i], frame: p.frames[i], form: words.join('\n'), calls });
  }
  return out;
}

/** The names of the functions the writing entries reach (themselves included), sorted. */
function writersOf(fns, program) {
  const p = Program.parts(program), byName = new Map(fns.map((f) => [f.name, f])), seen = new Set(), stack = [];
  for (const f of fns) { const e = p.entryMap[f.name]; if (e !== undefined && !e.reads) { seen.add(f.name); stack.push(f.name); } }
  while (stack.length) for (const g of byName.get(stack.pop()).calls) if (!seen.has(g)) { seen.add(g); stack.push(g); }
  return sortStrings([...seen]);
}

/** 0 when the new program differs from the old one only in its views (and what only views reach), else 354 (the entries' names) or 355 (the code of what a writing entry reaches). */
export function viewOnly(oldProgram, newProgram) {
  const po = Program.parts(oldProgram), pn = Program.parts(newProgram);
  if (canon([...po.entryNames]) !== canon([...pn.entryNames]) || canon([...po.viewNames]) !== canon([...pn.viewNames])) return R.entriesDiffer;
  const fo = functionsOf(oldProgram), fn = functionsOf(newProgram), wo = writersOf(fo, oldProgram);
  if (canon(wo) !== canon(writersOf(fn, newProgram))) return R.codeDiffers;
  const theNew = new Map(fn.map((f) => [f.name, f]));
  for (const f of fo) {
    if (!wo.includes(f.name)) continue;
    const g = theNew.get(f.name);
    if (g === undefined || g.kind !== f.kind || g.params !== f.params || g.frame !== f.frame || g.form !== f.form) return R.codeDiffers;
  }
  return 0;
}

const sameEntries = (a, b) => { const pa = Program.parts(a), pb = Program.parts(b); return canon([...pa.entryNames]) === canon([...pb.entryNames]) && canon([...pa.viewNames]) === canon([...pb.viewNames]); };

// ---------------------------------------------------------------- the cases

/** Is `key` inside the declared reach (read or write patterns), filled for `owner`, `self` (the name it runs as) and the case's input (its JSON text)? */
export function inReach(reach, owner, inputText, key, self = null) {
  let input = null;
  try { input = JSON.parse(inputText); } catch { input = null; }
  const valueOf = (x) => {
    if (x.what === 'owner') return owner;
    if (x.what === 'self') return self;
    return input !== null && typeof input === 'object' && !Array.isArray(input) && Object.prototype.hasOwnProperty.call(input, x.field) ? input[x.field] : null;
  };
  for (const list of [reach.parsedRead, reach.parsedWrite]) {
    for (const pat of list) {
      let text = '', ok = true;
      for (const part of pat.parts) {
        if (typeof part === 'string') { text += part; continue; }
        const v = valueOf(part);
        if (typeof v !== 'string' || v.length === 0 || v.includes('/')) { ok = false; break; }
        text += v;
      }
      if (ok && text.length <= LIMITS_V2.key && (pat.prefix ? key.startsWith(text) : key === text)) return true;
    }
  }
  return false;
}

/** What a case runs as: the program in force `v`, or, when the case says so, a participant's copy of it (chain version 7). */
const asCase = (v, c) => (c.copy === undefined ? v : { ...v, as: copyName(v.name, c.copy), owner: c.copy });

/** One case on one version: a run in a closed store of the case's own keys. */
function runCase(registry, program, v, c) {
  const store = new MemoryStore();
  for (const k of sortStrings(Object.keys(c.state))) store.put(k, canon(c.state[k]));
  const o = {
    version: program.version, fuel: UPGRADE.fuel, memory: LIMITS_V2.memory, store,
    reach: v.reach, programs: registry.last.resolver(null, true), signer: c.signer, caller: c.caller, owner: v.owner,
    name: v.as, entry: c.entry, hidden: HIDDEN, numbers: v.numbers,
  };
  if (!registry.meet) return run(program, c.input, o);
  // chain version 5: `before` absent is the same closed store; no message was sent before the case
  o.entries = v.entries; o.own = v.own;
  if (registry.linked) { // chain version 6: the case says the block and the program's links; without them block 0 and none
    o.height = c.height === undefined ? 0 : c.height;
    const links = c.links === undefined ? {} : c.links;
    o.links = (self, name) => (self === v.as && Object.prototype.hasOwnProperty.call(links, name) ? links[name] : name === v.as && links[self] === 'stands' ? 'stands' : 'none');
  }
  if (c.message !== undefined) {
    const carry = sortStrings(Object.keys(c.message.carry)).map((thing) => ({ amount: c.message.carry[thing], thing }));
    o.deliver = [{ block: c.message.block, carry, from: c.caller, fuel: UPGRADE.fuel, number: c.message.number, payer: carry.length ? c.signer : null, value: c.input }];
  }
  return run(program, c.input, o);
}

const writesOf = (r) => canon(r.writes.map((w) => [w[0], w[1]]));
/** What a case sent, as text ('' for nothing, and on an older chain); on chain version 6 what it asked, closed and called along a link too. */
const sentOf = (r) => (r.messages === undefined || (r.messages.length === 0 && (r.used === undefined || r.used.length === 0)) ? '' : canon(r.used === undefined ? r.messages : { messages: r.messages, used: r.used }));

/**
 * The check of a same-behaviour proposal: every case on the version in force `v` ({program, reach, owner, as,
 * numbers}) and on `newProgram`. {fuel, checked: [[old, new], ...], results: [{ending, reason, result, writes}]}
 * or a refusal {reason, fuel, result, text}. fuel: everything it did, which the proposer pays.
 */
export function sameCheck(registry, v, newProgram, cases, oldSource) {
  let fuel = UPGRADE.checkFuel + UPGRADE.sourceChar * oldSource;
  const text = canon(cases).length;
  fuel += text;
  const bound = (why, result = '') => refusal(R.casesBound, fuel, result, why);
  if (cases.length > UPGRADE.cases) return bound('more than ' + UPGRADE.cases + ' cases');
  if (text > UPGRADE.text) return bound('the cases are longer than ' + UPGRADE.text + ' characters');
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i], keys = sortStrings(Object.keys(c.state));
    if (c.input.length > UPGRADE.input) return bound('the input of case ' + i + ' is longer than ' + UPGRADE.input, canon({ case: i }));
    if (keys.length > UPGRADE.keys) return bound('case ' + i + ' starts from more than ' + UPGRADE.keys + ' keys', canon({ case: i }));
    if (c.message !== undefined && (v.inbox === null || v.inbox.entry !== c.entry)) return bound('case ' + i + ' is a message to an entry that is not the program\'s inbox', canon({ case: i }));
    if (c.copy !== undefined && v.copies !== true) return bound('case ' + i + ' runs as a copy, and the program has none', canon({ case: i }));
    const as = asCase(v, c);
    for (const s of [c.signer, c.caller]) if (s.length < 1 || s.length > LIMITS_V2.target) return bound('the signer and the caller of case ' + i + ' are 1 to ' + LIMITS_V2.target + ' characters', canon({ case: i }));
    for (const k of keys) {
      if (canon(c.state[k]).length > UPGRADE.value) return bound('a value of case ' + i + ' is longer than ' + UPGRADE.value, canon({ case: i, key: k }));
      if (k.length > LIMITS_V2.key || k.startsWith(HIDDEN) || !inReach(v.reach, as.owner, c.input, k, as.as)) {
        return refusal(R.caseOutside, fuel, canon({ case: i, key: k }), 'case ' + i + ' starts from a key outside the program\'s declared reach: ' + k.slice(0, 80));
      }
    }
  }
  const checked = [], results = [];
  let oldTotal = 0, newTotal = 0;
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i], as = asCase(v, c), ro = runCase(registry, v.program, as, c), rn = runCase(registry, newProgram, as, c);
    fuel += 2 * UPGRADE.caseFuel + ro.fuel + rn.fuel;
    if (ro.ending === ENDING.outOfFuel || rn.ending === ENDING.outOfFuel) return bound('case ' + i + ' needs more than ' + UPGRADE.fuel + ' fuel on a version', canon({ case: i, differs: 'fuel' }));
    const wo = writesOf(ro), wn = writesOf(rn), so = sentOf(ro), sn = sentOf(rn);
    if (ro.result.length + wo.length + so.length > UPGRADE.output || rn.result.length + wn.length + sn.length > UPGRADE.output) return bound('the result and writes of case ' + i + ' are longer than ' + UPGRADE.output, canon({ case: i }));
    const differs = ro.ending !== rn.ending || ro.reason !== rn.reason ? ['ending', R.differsEnding] : ro.result !== rn.result ? ['result', R.differsResult] : wo !== wn ? ['writes', R.differsWrites] : so !== sn ? ['messages', R.differsMessages] : null;
    if (differs !== null) return refusal(differs[1], fuel, canon({ case: i, differs: differs[0] }), 'case ' + i + ' differs in its ' + differs[0]);
    checked.push([ro.fuel, rn.fuel]);
    oldTotal += ro.fuel; newTotal += rn.fuel;
    const res = { ending: ro.ending, reason: ro.reason, result: ro.result, writes: ro.writes.map((w) => [w[0], w[1]]) };
    if (so !== '') res.messages = ro.messages.map((m) => (m.kind === undefined ? { carry: m.carry, to: m.to, value: m.value } : { carry: m.carry, from: m.from, kind: m.kind, to: m.to, value: m.value }));
    if (ro.used !== undefined && ro.used.length) res.used = ro.used;
    results.push(res);
  }
  if (newTotal >= oldTotal) return refusal(R.notCheaper, fuel, canon({ fuel: [oldTotal, newTotal] }), 'the new version uses ' + newTotal + ' fuel over the cases, the version in force ' + oldTotal + ': not cheaper');
  return { fuel, checked, results };
}

/**
 * The checks of a proposal of `owner`.<o.name> marked o.change, its reach `reach` (declared, canonical) and its
 * compiled `program`, beside: its entries' reach and its inbox (registry.beside): {replaces (the id in force), st
 * (its state), fuel, checked?, results?} or a refusal {reason, fuel, result, text}. The caller checked before that
 * the new id is new to the registry (307).
 */
export function upgradeCheck(registry, owner, o, reach, program, beside) {
  const named = registry.name(owner, o.name);
  const st = named === null ? null : registry.stateOf(owner, named.id);
  if (st === null || st.state !== IN_FORCE) return refusal(R.nothingInForce, UPGRADE.checkFuel);
  const rec = registry.record(owner, named.id);
  if (canon({ read: rec.reach.read, write: rec.reach.write, ...besideOf(rec) }) !== canon({ read: reach.read, write: reach.write, ...declaredData(beside) })) return refusal(R.reachDiffers, UPGRADE.checkFuel);
  const v = registry.find(fullName(owner, o.name), null, 0, null);
  if (o.change === VIEW) {
    const fuel = UPGRADE.checkFuel + UPGRADE.sourceChar * (rec.source.length + o.source.length), why = viewOnly(v.program, program);
    return why ? refusal(why, fuel) : { replaces: named.id, st, fuel };
  }
  if (!sameEntries(v.program, program)) return refusal(R.entriesDiffer, UPGRADE.checkFuel + UPGRADE.sourceChar * rec.source.length);
  // the cases run the version in force as an order runs it (acting: a view version as its base's code, registry.find)
  const r = sameCheck(registry, registry.find(fullName(owner, o.name), null, 0, null, true), program, o.cases, rec.source.length);
  return r.reason !== undefined ? r : { replaces: named.id, st, fuel: r.fuel, checked: r.checked, results: r.results };
}

/** The writes of the cases of proposal n and their results (what the deciders see). */
export const casesWrite = (n, cases, results) => [UKEY.cases(n), canon({ cases, results })];

/** What the deciders see of a same-behaviour proposal n: each case with its ending, reason, result, writes and the fuel of each version. */
export function casesOf(state, n, rec) {
  const t = state.get(UKEY.cases(n));
  if (t === undefined) return [];
  const x = parseCanon(t);
  return x.cases.map((c, i) => ({ ...c, ...x.results[i], fuel: { old: rec.checked[i][0], new: rec.checked[i][1] } }));
}

/**
 * The version a proposal would replace, for its deciders: {version, id, source, reach}; and when that version came
 * in as a change of the view alone, acts: {version, id, source} of the version whose code every order runs for it
 * (registry.find, acting): a same-behaviour version is checked against that, and its views are what orders then see.
 */
export function replacesOf(registry, owner, name, id) {
  const rec = registry.record(owner, id), ids = registry.ids(owner, name) || [], st = registry.stateOf(owner, id);
  const r = { version: ids.indexOf(id) + 1, id, source: rec.source, reach: { read: rec.reach.read, write: rec.reach.write }, ...besideOf(rec) };
  if (st !== null && st.base !== undefined) r.acts = { version: ids.indexOf(st.base) + 1, id: st.base, source: registry.record(owner, st.base).source };
  return r;
}

// ---------------------------------------------------------------- placing

/**
 * The writes that put the approved proposal `rec` (number n) of a change in force when its jury decides (a
 * thing, or a rule's or seed's view), or null (void) when the version it was checked against is no longer the
 * one in force or its program is no longer new. A thing keeps its numbers in force; a rule or seed whether it
 * runs at every block, and the version it replaces becomes "replaced" (a review of the view may put it back).
 * The judgement stands for the new version (~stand), which a review judges.
 */
export function placeChange(registry, rec, n) {
  const owner = rec.owner === undefined ? THING_OWNER : rec.owner;
  const named = registry.name(owner, rec.name), old = named === null ? null : registry.stateOf(owner, named.id);
  if (named === null || named.id !== rec.replaces || old === null || old.state !== IN_FORCE || registry.stateOf(owner, rec.id) !== null) return null;
  const stand = [UKEY.stand(rec.id), canon(n)];
  // a view version keeps `base`: the version whose code every order runs for it (registry.find, acting)
  const base = rec.change !== VIEW ? undefined : old.base !== undefined ? old.base : named.id;
  if (owner === THING_OWNER) {
    const writes = registry.placeThing(rec.id, rec.name, rec.author, old.numbers, false, true), at = KEY.state(THING_OWNER, rec.id);
    if (base !== undefined) for (const w of writes) if (w[0] === at) w[1] = canon({ ...parseCanon(w[1]), base });
    return sortWrites([...writes, stand]);
  }
  const versions = named.versions + 1, now = { author: rec.author, name: rec.name, previous: named.id, state: IN_FORCE };
  if (base !== undefined) now.base = base;
  if (old.every === true) now.every = true;
  return sortWrites([
    [KEY.state(owner, named.id), canon({ ...old, state: REPLACED })], [KEY.state(owner, rec.id), canon(now)],
    [KEY.name(owner, rec.name), canon({ id: rec.id, versions })], [KEY.version(owner, rec.name, versions), canon(rec.id)], stand,
  ]);
}

/**
 * The writes of a review that retires the view version `id` of the rule or seed `name` (review.js conclude):
 * it is retired and the version it replaced is in force again, as it was (its every kept). [] when `id` is no
 * longer the version in force (replaced meanwhile by a vote of all: nothing to put back).
 */
export function restoreView(registry, name, id) {
  const O = SEED_OWNER, named = registry.name(O, name), st = registry.stateOf(O, id);
  if (named === null || named.id !== id || st === null || st.state !== IN_FORCE) return [];
  const writes = [[KEY.state(O, id), canon({ ...st, state: RETIRED })]];
  const prev = st.previous === undefined ? null : registry.stateOf(O, st.previous);
  if (prev !== null && prev.state === REPLACED) writes.push([KEY.state(O, st.previous), canon({ ...prev, state: IN_FORCE })], [KEY.name(O, name), canon({ id: st.previous, versions: named.versions })]);
  return sortWrites(writes);
}
