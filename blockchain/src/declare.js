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
//
// Chain version 6 (row 9b), besides:
//   entries  the reach of an entry may name {slot} (reach.js): a slot entry, which any program may call live without a link;
//            it writes only its caller's slot, so an entry that also writes a key every caller shares is refused (375).
//            The inbox and the rule for links are no slot entries. An entry named __proto__ has no reach of its own (360:
//            version 5 lost it in silence)
//   links    {entry, fuel}, optional: the program takes live links (links.js; absent: every ask is refused, 370). entry:
//            the writing entry that decides an ask; fuel: what deciding one may use at most, the call included, which the
//            asker pays (376)
//
// Chain version 8 (row 9d2):
//   inbox    may say `from` too: the programs whose messages it takes, 1 to SENDERS.from names (absent: anyone's). An item is
//            the full name of a program ("thing.market", "<key>.box", "chain.land", "chain.land.<key>", "home.<key>.<name>" of
//            a thing home only), or a name's beginning, up to a dot, and *: "chain.*", "chain.land.*" (every copy of the rule
//            land and nothing else: a rule's name has no dot), "thing.*", "home.*", "home.<key>.*", "<key>.*". {self} is the
//            program itself; {owner}, in the place of a key, the participant who owns it: of a program of mine and of a
//            rule with copies only (under its own name such a rule has no owner, and the item names nobody). Anything else
//            is refused, an empty list and an item said twice too (361); the canonical order is that of code units. The
//            chain refuses who is not named (382) at the end of the block, before it gives places (messages.js admit).
//            EVERY PARTICIPANT HAS A COPY OF EVERY RULE WITH COPIES, for nothing: "chain.land.*" lets in as many senders as
//            there are keys, and what keeps them out is the text of chain.land, which sends nothing from a copy without a land
//
//   inbox    may say `draw: true` too (row 12a; absent: no): stamp() of a message applied there then has `draw`, 64 hexadecimal
//            characters nobody but the block's author could know when it was sent (messages.js lotOf), and a block that applies one
//            carries its draw. A program sees chance in no other way
//
// Chain version 7 (row 9b2), a rule of all or a seed only:
//   copies   true, or absent: each participant has a copy of the rule, "chain.<rule>.<participant>" (registry.js). It is
//            part of the id, as the rest here is: what the vote approves, and what a judge is shown

import { declareReach, REASON_V2 } from './box.js';
import { isRecord, hasFields, sortStrings } from './canon.js';
import { notWithin, slotsOf } from './reach.js';
import { MESSAGES, SENDERS, LINKS, LIMITS_V6 } from './limits.js';

/** What begins every pattern a program of chain version 5 writes. */
export const SELF = '{self}/';
const isList = (l) => l === undefined || (Array.isArray(l) && l.every((x) => typeof x === 'string'));
const isReach = (r) => isRecord(r) && hasFields(r, [], ['read', 'write']) && isList(r.read) && isList(r.write);
const whole = (x, lo, hi) => typeof x === 'number' && x % 1 === 0 && x >= lo && x <= hi;

/** The names of what any program may declare beside its reach on a chain of `version` (5 or later); `copies` is a rule's and a seed's alone. */
export const besideFields = (version) => (version >= 6 ? ['entries', 'inbox', 'links'] : ['entries', 'inbox']);

/** The shape of the fields `entries`, `inbox`, `links` and `copies` of an order or a seed: '' or why not (their meaning: entriesAndInbox). senders: a chain of version 8 on, where an inbox may say `from` and `draw`. */
export function declareShape(o, senders = false) {
  if (o.entries !== undefined && (!isRecord(o.entries) || Object.keys(o.entries).length === 0 || !Object.keys(o.entries).every((k) => isReach(o.entries[k])))) return 'entries is a record {entry: {read: [...], write: [...]}} of one entry or more, or absent';
  if (senders && o.inbox !== undefined && isRecord(o.inbox) && o.inbox.from !== undefined) {
    if (!isList(o.inbox.from)) return 'the from of an inbox is a list of names of programs';
    const { from, ...inbox } = o.inbox;
    return declareShape({ ...o, inbox }, senders);
  }
  if (senders && o.inbox !== undefined && isRecord(o.inbox) && o.inbox.draw !== undefined) {
    if (o.inbox.draw !== true) return 'the draw of an inbox is true, or absent';
    const { draw, ...inbox } = o.inbox;
    return declareShape({ ...o, inbox }, senders);
  }
  if (o.inbox !== undefined && (!hasFields(o.inbox, ['entry', 'fuel', 'queue', 'sender']) || typeof o.inbox.entry !== 'string' || ![o.inbox.fuel, o.inbox.queue, o.inbox.sender].every((n) => typeof n === 'number'))) return 'inbox is {entry, fuel, queue, sender' + (senders ? ', from?}: the name of an entry, three whole numbers and, if it names its senders, a list of names (and draw: true, or absent)' : '}: the name of an entry and three whole numbers');
  if (o.links !== undefined && (!hasFields(o.links, ['entry', 'fuel']) || typeof o.links.entry !== 'string' || typeof o.links.fuel !== 'number')) return 'links is {entry, fuel}: the name of the entry that decides an ask, and a whole number';
  if (o.copies !== undefined && o.copies !== true) return 'copies is true, or absent (the rule is one program)';
  return '';
}

/** Does every pattern of a declared reach that writes begin with the program's own name? */
export const writesOwn = (reach) => reach.write.every((p) => p.startsWith(SELF));

/**
 * The entries' reach, the inbox and the rule for links of a declaration, canonical: {entries: {entry: Reach} | null,
 * inbox | null, links | null, copies: true | null}, or {reason, text}. o: the order or the seed; reach: the program's own, checked; program:
 * compiled. codes: {entries, inbox, links, slots}, the chain's reasons for each, and names(item, owned), registry.js sendersNamed.
 */
export function entriesAndInbox(o, reach, program, codes) {
  const bad = (reason, text) => ({ reason, text });
  const six = program.version >= 6;
  let entries = null, inbox = null, links = null, slots = null;
  if (o.entries !== undefined) {
    entries = {};
    for (const name of sortStrings(Object.keys(o.entries))) {
      if (!program.entries.includes(name) && !program.views.includes(name)) return bad(codes.entries, 'the program has no entry ' + name);
      if (six && name === '__proto__') return bad(codes.entries, 'an entry named __proto__ has no reach of its own');
      const d = declareReach(o.entries[name], program.version, true);
      if (!d.ok) return bad(REASON_V2.reachInvalid, d.text);
      const out = notWithin(d.reach, reach);
      if (out !== null) return bad(codes.entries, 'the reach of the entry ' + name + ' is not inside the program\'s: ' + out);
      entries[name] = d.reach;
    }
    if (six) {
      slots = slotsOf(entries, LIMITS_V6.slots);
      if (typeof slots === 'string') return bad(codes.slots, slots);
      if (slots !== null) for (const name of Object.keys(slots.entries)) if (program.views.includes(name)) return bad(codes.slots, 'the entry ' + name + ' only reads: it writes no slot');
    }
  }
  const slotted = (name) => slots !== null && slots.entries[name] === true;
  if (o.inbox !== undefined) {
    const { entry, fuel, queue, sender } = o.inbox;
    if (!program.entries.includes(entry) || program.views.includes(entry)) return bad(codes.inbox, 'the inbox names an entry of the program that may write');
    if (!whole(fuel, 1, MESSAGES.most) || !whole(queue, 1, MESSAGES.queue) || !whole(sender, 1, MESSAGES.sender)) return bad(codes.inbox, 'an inbox asks 1 to ' + MESSAGES.most + ' fuel a message, a queue of 1 to ' + MESSAGES.queue + ' and 1 to ' + MESSAGES.sender + ' from one sender a block');
    if (slotted(entry)) return bad(codes.inbox, 'the inbox is no slot entry: what it applies is the program\'s own work');
    inbox = { entry, fuel, queue, sender };
    if (o.inbox.from !== undefined) {
      if (o.inbox.from.length < 1 || o.inbox.from.length > SENDERS.from) return bad(codes.inbox, 'the from of an inbox names 1 to ' + SENDERS.from + ' programs, or is absent (anyone\'s messages)');
      const from = sortStrings(o.inbox.from), owned = o.size === 'mine' || o.copies === true;
      for (let i = 0; i < from.length; i++) {
        if (from[i].length > SENDERS.name || !codes.names(from[i], owned)) return bad(codes.inbox, 'the from of an inbox holds the full name of a program, or its beginning up to a dot and *, and {owner} only where the program has one: not ' + from[i].slice(0, SENDERS.name));
        if (i > 0 && from[i] === from[i - 1]) return bad(codes.inbox, 'the from of an inbox names ' + from[i] + ' twice');
      }
      inbox.from = Object.freeze(from);
    }
    if (o.inbox.draw === true) inbox.draw = true;
    Object.freeze(inbox);
  }
  if (six && o.links !== undefined) {
    const { entry, fuel } = o.links;
    if (!program.entries.includes(entry) || program.views.includes(entry) || slotted(entry)) return bad(codes.links, 'links names an entry of the program that may write and is no slot entry');
    if (!whole(fuel, 1, LINKS.most)) return bad(codes.links, 'deciding an ask for a link takes 1 to ' + LINKS.most + ' fuel');
    links = Object.freeze({ entry, fuel });
  }
  return { entries, inbox, links, copies: o.copies === true ? true : null };
}

/** What a declaration holds beside the reach, as the registry's record and a reader hold it: {entries?, inbox?, links?, copies?} (absent when none). */
export function declaredData({ entries = null, inbox = null, links = null, copies = null } = {}) {
  const out = {};
  if (entries) { out.entries = {}; for (const k of Object.keys(entries)) out.entries[k] = { read: [...entries[k].read], write: [...entries[k].write] }; }
  if (inbox) out.inbox = { ...(inbox.draw === true ? { draw: true } : {}), entry: inbox.entry, ...(inbox.from === undefined ? {} : { from: [...inbox.from] }), fuel: inbox.fuel, queue: inbox.queue, sender: inbox.sender };
  if (links) out.links = { entry: links.entry, fuel: links.fuel };
  if (copies === true) out.copies = true;
  return out;
}
