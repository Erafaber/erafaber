// What a program of chain version 5 declares beside its source (blockchain/CONTRACT.md row 9a): its reach, the reach
// of an entry that has one of its own, and its inbox. An order of an install or of a proposal, and a seed of a genesis,
// carry them as data; the program's id covers them (registry.js programId) and its validators see them.
//
//   reach    {read: [...], write: [...]}   ONE WRITER A KEY: every pattern it writes begins with "{self}/", the full
//            name the program runs as ("<owner>.<name>"; "home.<author>.<name>" while a thing is home only), so a key
//            says whose it is and no two programs write one (359). The same for programs of mine, things, rules and
//            seeds, with one exception: chain.faber (faber.js) writes faber/free/*, since the chain's own code, which
//            is no program, writes the other keys of faber/ and must share free amounts with it. It reads any key but
//            the chain's own (`~`, 216): what is not its own, as the last block left it.
//   entries  {entry: {read, write}, ...}, optional: the reach of an entry that needs less than the program: each pattern
//            it writes inside one the program writes, each it reads inside one the program reads or writes (360)
//   inbox    {entry, fuel, queue, sender}, optional: the program takes messages (361). entry: the writing entry that
//            applies one, its input the message's value; fuel: what applying one may use at most, which each sender pays
//            when it sends; queue: the most messages that wait for the program; sender: the most it takes from one
//            sender a block. The chain's own bounds: MESSAGES (limits.js).

import { declareReach, REASON_V2 } from './box.js';
import { isRecord, hasFields, sortStrings } from './canon.js';
import { notWithin } from './reach.js';
import { MESSAGES } from './limits.js';

/** What begins every pattern a program of chain version 5 writes. */
export const SELF = '{self}/';
const isList = (l) => l === undefined || (Array.isArray(l) && l.every((x) => typeof x === 'string'));
const isReach = (r) => isRecord(r) && hasFields(r, [], ['read', 'write']) && isList(r.read) && isList(r.write);
const whole = (x, lo, hi) => typeof x === 'number' && x % 1 === 0 && x >= lo && x <= hi;

/** The shape of the fields `entries` and `inbox` of an order or a seed: '' or why not (their meaning: entriesAndInbox). */
export function declareShape(o) {
  if (o.entries !== undefined && (!isRecord(o.entries) || Object.keys(o.entries).length === 0 || !Object.keys(o.entries).every((k) => isReach(o.entries[k])))) return 'entries is a record {entry: {read: [...], write: [...]}} of one entry or more, or absent';
  if (o.inbox !== undefined && (!hasFields(o.inbox, ['entry', 'fuel', 'queue', 'sender']) || typeof o.inbox.entry !== 'string' || ![o.inbox.fuel, o.inbox.queue, o.inbox.sender].every((n) => typeof n === 'number'))) return 'inbox is {entry, fuel, queue, sender}: the name of an entry and three whole numbers';
  return '';
}

/** Does every pattern of a declared reach that writes begin with the program's own name? */
export const writesOwn = (reach) => reach.write.every((p) => p.startsWith(SELF));

/**
 * The entries' reach and the inbox of a declaration, canonical: {entries: {entry: Reach} | null, inbox | null}, or
 * {reason, text}. o: the order or the seed; reach: the program's own, checked; program: compiled. codes: {entries,
 * inbox}, the chain's reasons for each.
 */
export function entriesAndInbox(o, reach, program, codes) {
  const bad = (reason, text) => ({ reason, text });
  let entries = null, inbox = null;
  if (o.entries !== undefined) {
    entries = {};
    for (const name of sortStrings(Object.keys(o.entries))) {
      if (!program.entries.includes(name) && !program.views.includes(name)) return bad(codes.entries, 'the program has no entry ' + name);
      const d = declareReach(o.entries[name], program.version);
      if (!d.ok) return bad(REASON_V2.reachInvalid, d.text);
      const out = notWithin(d.reach, reach);
      if (out !== null) return bad(codes.entries, 'the reach of the entry ' + name + ' is not inside the program\'s: ' + out);
      entries[name] = d.reach;
    }
  }
  if (o.inbox !== undefined) {
    const { entry, fuel, queue, sender } = o.inbox;
    if (!program.entries.includes(entry) || program.views.includes(entry)) return bad(codes.inbox, 'the inbox names an entry of the program that may write');
    if (!whole(fuel, 1, MESSAGES.most) || !whole(queue, 1, MESSAGES.queue) || !whole(sender, 1, MESSAGES.sender)) return bad(codes.inbox, 'an inbox asks 1 to ' + MESSAGES.most + ' fuel a message, a queue of 1 to ' + MESSAGES.queue + ' and 1 to ' + MESSAGES.sender + ' from one sender a block');
    inbox = Object.freeze({ entry, fuel, queue, sender });
  }
  return { entries, inbox };
}

/** The entries' reach and the inbox as the registry's record and a reader hold them: {entries?, inbox?} (absent when none). */
export function declaredData(entries, inbox) {
  const out = {};
  if (entries) { out.entries = {}; for (const k of Object.keys(entries)) out.entries[k] = { read: [...entries[k].read], write: [...entries[k].write] }; }
  if (inbox) out.inbox = { entry: inbox.entry, fuel: inbox.fuel, queue: inbox.queue, sender: inbox.sender };
  return out;
}
