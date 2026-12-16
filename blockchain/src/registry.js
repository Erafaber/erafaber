// The registry of programs: part of the chain's state, kept in the same store as the programs'
// keys, under keys that begin with `~` (HIDDEN), which no program reaches whatever its reach
// declares: a declaration with a pattern that begins with `~` is refused (216) at install and in a
// genesis, and the box is run with `hidden: "~"`, so a read, write, delete or scan of such a key is
// a fault (216) and a scan of a shorter prefix never shows one (a placeholder filled with "~seq"
// included). A program of mine reaches besides only keys that begin with its owner, a participant
// of 64 hex digits, and a `/` (isMine below); a seed program what the genesis declares for it.
//
// A version replaced by an install is retired unless the install says keep: true; its owner may
// retire a kept version later (a retire order); a retired version is never called (217, by id or
// by name@N, from an order or a program) nor installed again, and its record stays to be read.
//
// Seed programs are installed at block 0 from the genesis (installSeeds): owned by the chain itself,
// SEED_OWNER ("chain"), which is not a key (not 64 hex digits): no one can sign an order with it,
// so no install can replace them (an install writes under its signer's own names only); later
// deliveries change them as rules of all. Their size is "rule" and their reach is their own,
// which may be wider than one owner.
//
//   ~prog/<owner>/<id>     {era, name, owner, reach: {read, write}, size, source}: written once, when
//                          the owner first installs the id, and never again
//   ~state/<owner>/<id>    {name, state}: state "in force", "replaced" (kept: it may still be
//                          called by id or name@N) or "retired" (never called again)
//   ~name/<owner>/<name>   {id, versions}: the id in force under the name and how many installs
//                          the name has had
//   ~ver/<owner>/<name>/N  the id of version N of the name (a call's "name@N"), kept for ever
//   ~seq/<participant>     the last sequence number of the participant's orders (chain.js)
// Every record is small but the program's own, and an install or a call reads and writes the same
// few keys whatever the name's history: a name with thousands of versions costs what a new one
// costs (an install writes its own source once, and four keys of a few dozen characters).
//
// A program's id is SHA-256 of one canonical text of its language version, its source and its
// declared reach (programId). A participant names their programs with their own names ([A-Za-z0-9_-],
// 1 to 64 characters); on the chain, and in a call between programs, a program is
// "<owner>.<name>": the owner's public key, a dot, the name (the box's names of calls have no `/`).

import { compile, declareReach, ENDING, LIMITS_V2, REASON_V2 } from './box.js';
import { canon, parseCanon } from './canon.js';
import { hash, isParticipant, isHash } from './crypto.js';

/** The sizes of program; only "mine" is installed by an order in this version of the chain ("rule": the seed programs). */
export const SIZES = Object.freeze(['mine', 'thing', 'rule']);
/** The language versions the chain runs. */
export const ERAS = Object.freeze([2]);

/** The reasons the chain adds to the box's (an ending refused, 5). */
export const CHAIN_REASON = Object.freeze({
  sizeNotBuilt: 301, // an install of a size other than mine (not built in this version), or no size
  badName: 302, // a participant's own name that is not 1 to 64 of A-Z a-z 0-9 _ -
  reachNotMine: 303, // a program of mine that declares a pattern outside its owner's part ({owner}/ or the owner's key and /)
  noName: 304, // a call of a name that is not in the registry
  noId: 305, // a call with a fixed id that is not one of the name's
  eraUnknown: 306, // a language version the chain does not run
  alreadyInstalled: 307, // the id is in force under this name already, or is the owner's under another name
  notKept: 308, // a retire order of the version in force (only a kept version is retired)
});
/** The prefix of the chain's own keys (the registry, the sequence numbers): no program reaches them. */
export const HIDDEN = '~';
export const CHAIN_REASON_TEXT = Object.freeze({
  301: 'only programs of the size mine are installed in this version of the chain',
  302: 'a name is 1 to 64 of A-Z a-z 0-9 _ -',
  303: 'every pattern of a program of mine begins with {owner}/ or its owner\'s key and a /',
  304: 'no program under that name',
  305: 'that id is not one of the name\'s',
  306: 'the chain does not run that language version',
  307: 'that program is already in force under this name, or is under another name of its owner',
  308: 'the version in force is not retired: only a kept version is',
});

export const KEY = Object.freeze({
  seq: (pub) => '~seq/' + pub,
  name: (owner, name) => '~name/' + owner + '/' + name,
  version: (owner, name, n) => '~ver/' + owner + '/' + name + '/' + n,
  program: (owner, id) => '~prog/' + owner + '/' + id,
  state: (owner, id) => '~state/' + owner + '/' + id,
});

const LOCAL = /^[A-Za-z0-9_-]{1,64}$/;
export const isLocalName = (x) => typeof x === 'string' && LOCAL.test(x);
/** The owner of the seed programs: the chain itself, not a key anyone can sign with (not 64 hex digits). */
export const SEED_OWNER = 'chain';
/** The name of a program on the chain: "<owner>.<name>" (a participant's key, or "chain" for a seed program). */
export const fullName = (owner, name) => owner + '.' + name;
/** {owner, name} of "<owner>.<name>", or null. */
export function parseName(full) {
  if (typeof full !== 'string') return null;
  if (full.startsWith(SEED_OWNER + '.')) { const name = full.slice(SEED_OWNER.length + 1); return isLocalName(name) ? { owner: SEED_OWNER, name } : null; }
  if (full.length < 66 || full.charCodeAt(64) !== 46) return null;
  const owner = full.slice(0, 64), name = full.slice(65);
  return isParticipant(owner) && isLocalName(name) ? { owner, name } : null;
}

/** The id of a program: SHA-256 of the canonical text of its language version, its declared reach and its source. */
export const programId = (era, reach, source) => hash('erafaber-program:v1\n' + canon({ era, reach: { read: reach.read, write: reach.write }, source }));

/**
 * Does a declaration reach only what a program of mine may: every pattern under its owner's part,
 * `{owner}/...` or `<owner's key>/...`? Nothing of anyone else, the signer included, whoever calls it.
 */
export function isMine(reach, owner) {
  const lists = [reach.read, reach.write];
  for (let w = 0; w < 2; w++) for (let i = 0; i < lists[w].length; i++) {
    const p = lists[w][i];
    if (!p.startsWith('{owner}/') && !p.startsWith(owner + '/')) return false;
  }
  return true;
}

/** Does a declaration name the chain's own keys (a pattern that begins with HIDDEN)? Refused for every size. */
export function namesHidden(reach) {
  const lists = [reach.read, reach.write];
  for (let w = 0; w < 2; w++) for (let i = 0; i < lists[w].length; i++) if (lists[w][i].startsWith(HIDDEN)) return true;
  return false;
}

/**
 * Checks the seed programs of a genesis: a list of {era, name, reach: {read, write}, source}, each
 * compiling and of a valid reach that names none of the chain's own keys, names unique, and no two
 * of one id (the same source and reach under two names would write one record). '' when they are,
 * else why not.
 */
export function seedsShape(seeds) {
  if (!Array.isArray(seeds)) return 'the seed programs are a list';
  const names = new Set(), ids = new Set();
  for (const s of seeds) {
    if (s === null || typeof s !== 'object' || Object.keys(s).sort().join(',') !== 'era,name,reach,source') return 'a seed program is {era, name, reach, source}';
    if (!ERAS.includes(s.era) || !isLocalName(s.name) || names.has(s.name) || typeof s.source !== 'string') return 'a seed program has a language version the chain runs, a name of its own and a source';
    names.add(s.name);
    const d = declareReach(s.reach);
    if (!d.ok || d.reach.text !== canon({ read: s.reach.read, write: s.reach.write })) return 'a seed program\'s reach is valid and canonical {read, write}';
    if (namesHidden(d.reach)) return 'the seed program ' + s.name + ' names the chain\'s own keys (' + HIDDEN + ')';
    if (!compile(s.source, s.era).ok) return 'the seed program ' + s.name + ' does not compile';
    const id = programId(s.era, d.reach, s.source);
    if (ids.has(id)) return 'the seed program ' + s.name + ' has the id of another seed (the same source and reach)';
    ids.add(id);
  }
  return '';
}

/** A seed program as the genesis holds it: its reach canonical. */
export function seed(name, source, reach, era = 2) {
  const d = declareReach(reach);
  if (!d.ok) throw new Error('the reach of the seed program ' + name + ': ' + d.text);
  return Object.freeze({ era, name, reach: Object.freeze({ read: d.reach.read, write: d.reach.write }), source });
}

/** The fuel of an install, its fixed part and its source (the work of compiling it). */
export const installFuel = (base, perChar, source) => base + perChar * (typeof source === 'string' ? source.length : 0);

/** The states of a program under its name. */
export const IN_FORCE = 'in force', REPLACED = 'replaced', RETIRED = 'retired';

const refusedInstall = (reason) => ({ ending: ENDING.refused, reason, result: '', writes: [] });

export class Registry {
  /** state: the chain's store (get and scan). */
  constructor(state) {
    this.state = state;
    this.compiled = new Map(); // id -> {program, reach}
  }

  #get(key) { const t = this.state.get(key); return t === undefined ? null : parseCanon(t); }
  /** A name's record {id, versions}, or null. */
  name(owner, name) { return this.#get(KEY.name(owner, name)); }
  /** The id of version n of a name, or null. */
  version(owner, name, n) { return this.#get(KEY.version(owner, name, n)); }
  /** Every id installed under a name, in order (version 1 first): for tests and readers, not for runs. */
  ids(owner, name) {
    const r = this.name(owner, name);
    if (r === null) return null;
    const out = [];
    for (let n = 1; n <= r.versions; n++) out.push(this.version(owner, name, n));
    return out;
  }
  record(owner, id) { return this.#get(KEY.program(owner, id)); }
  /** {name, state} of an owner's program, or null. */
  stateOf(owner, id) { return this.#get(KEY.state(owner, id)); }

  /** The compiled program and reach of an owner's id (compiled once a node, as it was when installed). */
  ready(owner, id) {
    let c = this.compiled.get(id);
    if (c === undefined) {
      const rec = this.record(owner, id);
      const p = compile(rec.source, rec.era);
      if (!p.ok) throw new Error('chain defect: a program of the registry does not compile');
      c = { program: p.program, reach: declareReach(rec.reach).reach };
      this.compiled.set(id, c);
    }
    return c;
  }

  /**
   * The program a call names: full name, and a fixed id or a version (0: the one in force).
   * {owner, name, id, program, reach} or {reason} (304, 305; 217 for a fixed version that is
   * retired: the caller gets the version it asked for or nothing, never another).
   */
  find(full, id, version) {
    const n = parseName(full);
    if (n === null) return { reason: CHAIN_REASON.noName };
    const rec = this.name(n.owner, n.name);
    if (rec === null) return { reason: CHAIN_REASON.noName };
    let at;
    if (id !== undefined && id !== null) {
      const st = typeof id === 'string' && /^[0-9a-f]{64}$/.test(id) ? this.stateOf(n.owner, id) : null;
      if (st === null || st.name !== n.name) return { reason: CHAIN_REASON.noId };
      if (st.state === RETIRED) return { reason: REASON_V2.retired };
      at = id;
    } else if (version) {
      if (version > rec.versions) return { reason: CHAIN_REASON.noId };
      at = this.version(n.owner, n.name, version);
      if (at !== rec.id && this.stateOf(n.owner, at).state === RETIRED) return { reason: REASON_V2.retired };
    } else at = rec.id;
    const c = this.ready(n.owner, at);
    return { owner: n.owner, name: n.name, id: at, program: c.program, reach: c.reach };
  }

  /** The table calls between programs resolve through (box.js tableOf): the registry as it is now. */
  resolver() {
    return {
      resolve: (name, version) => {
        const f = this.find(name, null, version);
        if (f.reason === REASON_V2.retired) return { retired: true };
        return f.reason !== undefined ? null : { program: f.program, reach: f.reach, owner: f.owner };
      },
    };
  }

  /**
   * An install by `signer` (the fields of chain.js's install order): {ending, reason, result,
   * writes}. Refused (and nothing written) when the size is not mine, the language version is not
   * one the chain runs, the name is not valid, the reach is not valid or not mine, the source does
   * not compile or breaks a limit, or the program is already there or retired; otherwise the
   * program goes in force under the name, and the one in force before is retired, or kept
   * ("replaced": still callable by id or name@N) when the order says keep: true.
   */
  install(signer, o) {
    if (o.size !== 'mine') return refusedInstall(CHAIN_REASON.sizeNotBuilt);
    if (!ERAS.includes(o.era)) return refusedInstall(CHAIN_REASON.eraUnknown);
    if (!isLocalName(o.name)) return refusedInstall(CHAIN_REASON.badName);
    const d = declareReach(o.reach);
    if (!d.ok) return refusedInstall(REASON_V2.reachInvalid);
    if (namesHidden(d.reach)) return refusedInstall(REASON_V2.hiddenKey);
    if (!isMine(d.reach, signer)) return refusedInstall(CHAIN_REASON.reachNotMine);
    if (o.source.length > LIMITS_V2.source) return refusedInstall(REASON_V2.sourceTooLong);
    const c = compile(o.source, o.era);
    if (!c.ok) return refusedInstall(c.reason);
    const id = programId(o.era, d.reach, o.source);
    const named = this.name(signer, o.name);
    if (named !== null && named.id === id) return refusedInstall(CHAIN_REASON.alreadyInstalled);
    const mine = this.stateOf(signer, id);
    if (mine !== null && mine.name !== o.name) return refusedInstall(CHAIN_REASON.alreadyInstalled);
    if (mine !== null && mine.state === RETIRED) return refusedInstall(REASON_V2.retired); // never brought back
    const versions = named === null ? 1 : named.versions + 1;
    const writes = [];
    if (named !== null) writes.push([KEY.state(signer, named.id), canon({ name: o.name, state: o.keep === true ? REPLACED : RETIRED })]);
    // the program's own record is written once: installed again under its name later, only its state changes
    if (mine === null) writes.push([KEY.program(signer, id), canon({ era: o.era, name: o.name, owner: signer, reach: { read: d.reach.read, write: d.reach.write }, size: 'mine', source: o.source })]);
    writes.push([KEY.state(signer, id), canon({ name: o.name, state: IN_FORCE })]);
    writes.push([KEY.name(signer, o.name), canon({ id, versions })]);
    writes.push([KEY.version(signer, o.name, versions), canon(id)]);
    if (!this.compiled.has(id)) this.compiled.set(id, { program: c.program, reach: d.reach });
    // the writes in key order, as the box hands a run's writes
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return { ending: ENDING.ok, reason: 0, result: canon({ id, name: fullName(signer, o.name), version: versions }), writes };
  }

  /**
   * A retire order by `signer` of version o.version of its name o.name: {ending, reason, result,
   * writes}. Refused when the name is not valid (302) or not the signer's (304), the version is
   * not one of the name's (305), is retired already (217) or is the version in force (308);
   * otherwise its state becomes retired, for ever. Its record and source stay.
   */
  retire(signer, o) {
    if (!isLocalName(o.name)) return refusedInstall(CHAIN_REASON.badName);
    const named = this.name(signer, o.name);
    if (named === null) return refusedInstall(CHAIN_REASON.noName);
    if (o.version > named.versions) return refusedInstall(CHAIN_REASON.noId);
    const id = this.version(signer, o.name, o.version);
    if (id === named.id) return refusedInstall(CHAIN_REASON.notKept);
    if (this.stateOf(signer, id).state === RETIRED) return refusedInstall(REASON_V2.retired);
    const writes = [[KEY.state(signer, id), canon({ name: o.name, state: RETIRED })]];
    return { ending: ENDING.ok, reason: 0, result: canon({ id, name: fullName(signer, o.name), version: o.version }), writes };
  }

  /**
   * The writes that install the genesis's seed programs at block 0 (seedsShape checked them): each
   * owned by SEED_OWNER, of the size "rule", version 1 of its name, in force.
   */
  seedWrites(seeds) {
    const writes = [];
    for (const s of seeds) {
      const d = declareReach(s.reach);
      const id = programId(s.era, d.reach, s.source);
      writes.push([KEY.program(SEED_OWNER, id), canon({ era: s.era, name: s.name, owner: SEED_OWNER, reach: { read: d.reach.read, write: d.reach.write }, size: 'rule', source: s.source })]);
      writes.push([KEY.state(SEED_OWNER, id), canon({ name: s.name, state: IN_FORCE })]);
      writes.push([KEY.name(SEED_OWNER, s.name), canon({ id, versions: 1 })]);
      writes.push([KEY.version(SEED_OWNER, s.name, 1), canon(id)]);
    }
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return writes;
  }
}

export { isHash };
