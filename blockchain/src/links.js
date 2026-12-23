// Live links between programs and the groups they make (blockchain/CONTRACT.md row 9b): chain version 6. Two programs that a
// link joins call each other's writing entries live, in one run (state.js open); without one a program changes another by
// a message (messages.js) or by a slot entry (reach.js). Plain ES module, the same in Node and in a browser;
// deterministic. Used by messages.js, which decides the asks at the start of a block and settles the links at its end.
//
// THE LIFE OF A LINK. One link joins two programs, whoever asked, and serves writing calls both ways: both agreed.
//   asked     link(name), sent as a message is, under the asker's next number; it waits for the other from the end of the
//             block (one ask between two programs at a time; LINKS.asks wait for one program)
//   decided   at the start of the next block, by a run of the other's rule (`links`, declare.js), which sees {brings,
//             from, room, size}: who asks, how many programs would come with it (0: it is in the group already), the places
//             left in this program's group and the programs in it now. Its answer is the most programs the group may hold
//             with this link in it (true: the chain's ceiling; 0, false, null and anything else: refused, 374). A program
//             that accepts a stranger gives its mates' places away: that is what the answer is for, and the chain keeps to it
//             whatever else is accepted in the same block
//   stands    from the next block, when the two groups together hold no more than the answer and GROUPS.programs; else
//   waits     for room, in line: both sides read it (linked(name)), a call along it is refused (219). At most LINKS.waits
//             a program: one let in past them that finds no room is refused (373)
//   closed    by either side (unlink), by the owner of a program of theirs (the order unlink: it needs nothing of the group's
//             budget, so a partner that spends all of it cannot stop it), or by itself after LINKS.idle blocks without a
//             writing call along it (one refused because the link waits counts: who goes on asking keeps its place)
// Everything takes effect at the end of a block (settle): the links that stand are the same through a whole block.
//
// THE CEILING. The links that stand are kept, not computed again: a newcomer never takes the place of one that stands. A
// link that waits is looked at again only when a group of one of its sides lost programs, all such links together with
// the block's new ones, the oldest first: by the block it was accepted in, then the asker, then the asked. So a block in
// which no link changed does nothing for groups, and one that changed is paid by who asked for it (prices.js `open`): what
// it can cost is bounded by GROUPS.programs members of LINKS.per links each.
//
// DISUSE. Reopening a link costs two blocks of messages, so closing at once would make a link used now and then cost more
// than it gives (the study, table 5 B: links used in 5 % of blocks or fewer are all that closing helps). LINKS.idle blocks
// keep every link used in one block of eight or more, and give the places of a forgotten one back within them.
//
//   ~ask/<asked>/<block>/<asker>/<number>/<fuel>   0: a waiting ask, and the fuel it brought
//   ~asks/<asked>                 how many wait for it (absent: none)
//   ~asked/<asker>/<asked>        {block, fuel, number} of the ask that waits
//   ~link/<a>/<b>                 a < b: {at: the block it was accepted in, from: who asked, look, most, used}
//   ~live/<a>/<b>, ~live/<b>/<a>  0: it stands
//   ~room/<a>/<b>, ~room/<b>/<a>  0: it waits for room
//   ~idle/<block>/<a>/<b>         0: at the end of that block (`look`) its disuse is looked at

import { canon, parseCanon, hasFields } from './canon.js';
import { isHash } from './crypto.js';
import { LINKS, GROUPS } from './limits.js';
import { CHAIN_REASON as R } from './registry.js';
import { GKEY, membersOf, ownerOf } from './groups.js';

const pad = (n, width) => { let s = '' + n; while (s.length < width) s = '0' + s; return s; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const LKEY = Object.freeze({
  ask: (to, block, from, n, fuel) => '~ask/' + to + '/' + pad(block, 12) + '/' + from + '/' + pad(n, 16) + '/' + fuel,
  asksOf: (to) => '~ask/' + to + '/',
  asks: (to) => '~asks/' + to,
  waiting: '~asks/',
  asked: (from, to) => '~asked/' + from + '/' + to,
  link: (a, b) => '~link/' + (a < b ? a + '/' + b : b + '/' + a),
  live: (a, b) => '~live/' + a + '/' + b,
  room: (a, b) => '~room/' + a + '/' + b,
  idle: (block, a, b) => '~idle/' + pad(block, 12) + '/' + (a < b ? a + '/' + b : b + '/' + a),
  idles: '~idle/',
});
const HERE = '0';
const num = (store, key) => { const t = store.get(key); return t === undefined ? 0 : parseCanon(t); };

/** linked(name) of the program `self`, in `store`: "none", "asked" (its own ask waits), "waits" (for room) or "stands". */
export function linkState(store, self, name) {
  if (store.get(LKEY.live(self, name)) !== undefined) return 'stands';
  if (store.get(LKEY.room(self, name)) !== undefined) return 'waits';
  return store.get(LKEY.asked(self, name)) !== undefined ? 'asked' : 'none';
}

/** The programs `kind` (LKEY.live or LKEY.room) joins with `name`, sorted: at most LINKS.per. */
const matesOf = (state, kind, name) => { const p = kind(name, ''); return state.scan(p, null, LINKS.per + 1).map((k) => k.slice(p.length)); };
const linksOf = (state, name) => matesOf(state, LKEY.live, name).length + matesOf(state, LKEY.room, name).length;

/** The asks that wait for `to`, oldest first: [{key, block, from, number, fuel}]. */
export function asksFor(state, to, most = LINKS.asks) {
  const p = LKEY.asksOf(to);
  return state.scan(p, null, most).map((key) => { const [block, from, number, fuel] = key.slice(p.length).split('/'); return { key, block: Number(block), from, fuel: Number(fuel), number: Number(number) }; });
}
/** The writes that take a waiting ask out. */
export const askOut = (state, to, x) => { const n = num(state, LKEY.asks(to)) - 1; return [[x.key, null], [LKEY.asked(x.from, to), null], [LKEY.asks(to), n > 0 ? canon(n) : null]]; };

/** What a rule's answer allows: the most programs of the group with the link in it, 0 when it refuses. */
export function answerOf(text) {
  if (text === 'true') return GROUPS.programs;
  const n = /^[0-9]{1,15}$/.test(text) ? Number(text) : 0;
  return n < 2 ? 0 : Math.min(n, GROUPS.programs);
}

/** The groups of `members` once links between them were closed: the parts that still hold together, each sorted. */
function partsOf(state, members) {
  const left = new Set(members), parts = [];
  for (const m of members) {
    if (!left.has(m)) continue;
    const part = [m];
    left.delete(m);
    for (let i = 0; i < part.length; i++) for (const o of matesOf(state, LKEY.live, part[i])) if (left.has(o)) { left.delete(o); part.push(o); }
    parts.push(part.sort(byText));
  }
  return parts;
}

/**
 * The end of block h: the links accepted at its start, the closes, the disuse, then what may stand, then the new asks.
 * accepted: [{from, number, to, most}]; closes, asks: [{from, number, to, fuel}] (a close of an owner's order: number 0);
 * used: [[a, b]]. rankFor(to) -> (owner) -> text: the order in which owners find room among asks past the bound. Applies its
 * writes; gives {closed: [{a, b, reason}], refused: [{from, number, reason, to}], stand, wait: [[a, b]] (what began to
 * stand, what began to wait), admitted: the asks that wait now}.
 */
export function settleLinks(state, registry, h, { accepted, closes, asks, used }, rankFor) {
  const closed = [], refused = [], stand = [], admitted = [], broken = new Map(), dropped = new Set();
  // the links let in at this block's start, by "a/b": [a, b, the ask]; nothing says yet whether they stand or wait
  const fresh = new Map(), freshOf = new Map();
  const set = (k, v) => state.apply([[k, v]]);
  const recOf = (a, b) => { const t = state.get(LKEY.link(a, b)); return t === undefined ? null : parseCanon(t); };
  // the groups, read once each while links are looked at (kept right by up() and by the parts below)
  const known = new Map(), groupOf = (name) => { let g = known.get(name); if (g === undefined) { g = membersOf(state, name); for (const m of g) known.set(m, g); } return g; };
  const pair = (a, b) => (a < b ? [a, b] : [b, a]);
  const sent = (a, b) => byText(a.from, b.from) || a.number - b.number || byText(a.to, b.to);
  const refuse = (m, reason) => refused.push({ from: m.from, number: m.number, reason, to: m.to });
  const drop = (a, b, reason) => {
    if (state.get(LKEY.live(a, b)) !== undefined) { const g = membersOf(state, a); broken.set(g[0], g); }
    state.apply([[LKEY.link(a, b), null], [LKEY.live(a, b), null], [LKEY.live(b, a), null], [LKEY.room(a, b), null], [LKEY.room(b, a), null]]);
    const [lo, hi] = pair(a, b);
    closed.push({ a: lo, b: hi, reason });
    fresh.delete(lo + '/' + hi);
  };
  const had = (m) => linksOf(state, m) + (freshOf.get(m) || 0);

  for (const x of [...accepted].sort(sent)) {
    if (had(x.from) >= LINKS.per || had(x.to) >= LINKS.per) { refuse(x, R.tooManyLinks); continue; }
    state.apply([[LKEY.link(x.from, x.to), canon({ at: h, from: x.from, look: h + LINKS.idle, most: x.most, used: h })], [LKEY.idle(h + LINKS.idle, x.from, x.to), HERE]]);
    const p = pair(x.from, x.to);
    fresh.set(p.join('/'), [...p, x]);
    for (const m of p) freshOf.set(m, (freshOf.get(m) || 0) + 1);
  }
  for (const [a, b] of used) {
    const r = recOf(a, b);
    if (r !== null && r.used !== h) set(LKEY.link(a, b), canon({ ...r, used: h }));
  }
  const asking = new Map(); // the block's asks, by who and whom
  if (closes.length) for (const m of asks) { const k = m.from + '/' + m.to; if (!asking.has(k)) asking.set(k, []); asking.get(k).push(m); }
  for (const x of [...closes].sort(sent)) {
    let found = false;
    if (recOf(x.from, x.to) !== null) { drop(x.from, x.to, R.closedBySide); found = true; }
    const t = state.get(LKEY.asked(x.from, x.to));
    if (t !== undefined) {
      const w = parseCanon(t);
      state.apply(askOut(state, x.to, { key: LKEY.ask(x.to, w.block, x.from, w.number, w.fuel), from: x.from }));
      refuse({ from: x.from, number: w.number, to: x.to }, R.closedBySide);
      found = true;
    }
    for (const m of asking.get(x.from + '/' + x.to) || []) if (m.number < x.number && !dropped.has(m)) { dropped.add(m); refuse(m, R.closedBySide); found = true; }
    if (!found && x.number > 0) refuse(x, R.nothingToClose);
  }
  // the oldest first, at most LINKS.looks a block: links left to close together (their opening paid for it, over many
  // blocks) are closed over some blocks, and one that is due stands until its turn; those not due are not even listed
  for (const key of state.scan(LKEY.idles, null, LINKS.looks, LKEY.idles + pad(h + 1, 12))) {
    const [block, a, b] = key.slice(LKEY.idles.length).split('/'), look = Number(block);
    set(key, null);
    const r = recOf(a, b);
    if (r === null || r.look !== look) continue; // closed meanwhile (and perhaps opened again, with a look of its own)
    const due = r.used + LINKS.idle;
    if (due <= h) drop(a, b, R.closedByDisuse);
    else state.apply([[LKEY.link(a, b), canon({ ...r, look: due })], [LKEY.idle(due, a, b), HERE]]);
  }

  const name = (list, id) => { const text = canon(id); for (const m of list) set(GKEY.in(m), text); };
  // the groups that lost a link, found again among their own programs alone; the links that wait at their edges may stand now
  const tries = new Map([...fresh].map(([k, p]) => [k, [p[0], p[1]]]));
  for (const members of broken.values()) {
    const parts = partsOf(state, members);
    for (const part of parts) for (const m of part) known.set(m, part);
    if (parts.length === 1) continue;
    if (parts[0].length === 1) set(GKEY.group(members[0]), null);
    for (const part of parts) {
      if (part.length === 1) { set(GKEY.in(part[0]), null); continue; }
      set(GKEY.group(part[0]), canon(part));
      if (part[0] !== members[0]) name(part, part[0]);
    }
    // a link whose two groups are together over the ceiling now stays so in this block: groups only grow from here
    for (const m of members) for (const o of matesOf(state, LKEY.room, m)) {
      if (groupOf(m) !== groupOf(o) && groupOf(m).length + groupOf(o).length > GROUPS.programs) continue;
      const p = pair(m, o);
      tries.set(p.join('/'), p);
    }
  }
  const line = [];
  for (const [a, b] of tries.values()) { const r = recOf(a, b); if (r !== null) line.push({ a, b, r, to: r.from === a ? b : a }); }
  line.sort((x, y) => x.r.at - y.r.at || byText(x.r.from, y.r.from) || byText(x.to, y.to));
  const up = (a, b, r) => {
    if (!fresh.delete(a + '/' + b)) state.apply([[LKEY.room(a, b), null], [LKEY.room(b, a), null]]);
    state.apply([[LKEY.live(a, b), HERE], [LKEY.live(b, a), HERE], [LKEY.link(a, b), canon({ ...r, used: h })]]);
    stand.push([a, b]);
  };
  for (const { a, b, r } of line) {
    const ga = groupOf(a), gb = groupOf(b), one = ga === gb;
    if (!one && ga.length + gb.length > Math.min(GROUPS.programs, r.most)) continue;
    if (state.get(LKEY.live(a, b)) !== undefined) continue; // it stands already, with one that joined its two groups
    up(a, b, r);
    if (one) continue;
    const all = [...ga, ...gb].sort(byText);
    // the group keeps the name of the one that held its first program: the other's programs are named again
    const [keeps, joins] = all[0] === ga[0] ? [ga, gb] : [gb, ga];
    if (joins.length > 1) set(GKEY.group(joins[0]), null);
    set(GKEY.group(all[0]), canon(all));
    name(keeps.length === 1 ? all : joins, all[0]);
    for (const m of all) known.set(m, all);
    // a link that waited between two programs that are now in one group takes no place: it stands with this one
    // (each such link has an end in either)
    const [few, rest] = ga.length < gb.length ? [ga, gb] : [gb, ga];
    for (const m of few) for (const o of matesOf(state, LKEY.room, m)) if (rest.includes(o)) { const [lo, hi] = pair(m, o); up(lo, hi, recOf(m, o)); }
  }
  // of those let in now that found no room, the newest past the places in line of either side are refused
  const wait = [], waiting = new Map(), waitsOf = (m) => { let n = waiting.get(m); if (n === undefined) n = matesOf(state, LKEY.room, m).length; return n; };
  for (const { a, b } of line) {
    const f = fresh.get(a + '/' + b);
    if (f === undefined) continue;
    if (waitsOf(a) >= LINKS.waits || waitsOf(b) >= LINKS.waits) { set(LKEY.link(a, b), null); refuse(f[2], R.tooManyLinks); continue; }
    waiting.set(a, waitsOf(a) + 1); waiting.set(b, waitsOf(b) + 1);
    state.apply([[LKEY.room(a, b), HERE], [LKEY.room(b, a), HERE]]);
    wait.push([a, b]);
  }

  const boxes = new Map(), turns = new Map();
  for (const m of [...asks].sort(sent)) {
    if (dropped.has(m)) continue;
    const f = m.from.startsWith('home.') ? null : registry.find(m.to, null, 0, null, true);
    if (m.from === m.to) refuse(m, R.linkedAlready);
    else if (f === null || f.reason !== undefined || f.links === null || m.fuel === 0) refuse(m, R.noLinks);
    else if (recOf(m.from, m.to) !== null || state.get(LKEY.asked(m.from, m.to)) !== undefined || state.get(LKEY.asked(m.to, m.from)) !== undefined) refuse(m, R.linkedAlready);
    else if (linksOf(state, m.from) >= LINKS.per || linksOf(state, m.to) >= LINKS.per) refuse(m, R.tooManyLinks);
    else {
      set(LKEY.asked(m.from, m.to), canon({ block: h, fuel: m.fuel, number: m.number }));
      if (!boxes.has(m.to)) boxes.set(m.to, []);
      const owner = ownerOf(m.from) || m.from, k = m.to + '/' + owner, n = turns.get(k) || 0;
      turns.set(k, n + 1);
      boxes.get(m.to).push({ m, owner, n });
    }
  }
  for (const [to, box] of [...boxes].sort((a, b) => byText(a[0], b[0]))) {
    let count = num(state, LKEY.asks(to));
    if (count + box.length > LINKS.asks) { const rank = rankFor(to); box.sort((a, b) => a.n - b.n || byText(rank(a.owner), rank(b.owner)) || sent(a.m, b.m)); }
    for (const { m } of box) {
      if (count >= LINKS.asks) { set(LKEY.asked(m.from, to), null); refuse(m, R.tooManyAsks); continue; }
      count++;
      set(LKEY.ask(to, h, m.from, m.number, m.fuel), HERE);
      admitted.push(m);
    }
    set(LKEY.asks(to), count > 0 ? canon(count) : null);
  }
  const pairs = (a, b) => byText(a[0], b[0]) || byText(a[1], b[1]);
  closed.sort((x, y) => byText(x.a, y.a) || byText(x.b, y.b));
  refused.sort((x, y) => sent(x, y) || x.reason - y.reason);
  return { closed, refused, stand: stand.sort(pairs), wait: wait.sort(pairs), admitted };
}

/** The block's record of its links, or undefined when there is nothing to say. */
export const linksRecord = (answers, s) => (answers.length + s.closed.length + s.refused.length + s.stand.length + s.wait.length === 0 ? undefined
  : { answers, closed: s.closed, refused: s.refused, stand: s.stand, wait: s.wait });

const whole = (n) => typeof n === 'number' && n >= 0 && n % 1 === 0;
const isText = (x) => typeof x === 'string';
const isPair = (x) => Array.isArray(x) && x.length === 2 && x.every(isText);
const isAnswer = (x) => hasFields(x, ['digest', 'ending', 'from', 'fuel', 'number', 'reason', 'to']) && isHash(x.digest) && isText(x.from) && isText(x.to) && [x.ending, x.fuel, x.number, x.reason].every(whole);
/** Is x a block's record of its links? */
export const isLinksRecord = (x) => hasFields(x, ['answers', 'closed', 'refused', 'stand', 'wait']) && [x.answers, x.closed, x.refused, x.stand, x.wait].every(Array.isArray)
  && x.answers.every(isAnswer) && x.closed.every((c) => hasFields(c, ['a', 'b', 'reason']) && isText(c.a) && isText(c.b) && whole(c.reason))
  && x.refused.every((c) => hasFields(c, ['from', 'number', 'reason', 'to']) && isText(c.from) && isText(c.to) && whole(c.number) && whole(c.reason)) && x.stand.every(isPair) && x.wait.every(isPair)
  && x.answers.length + x.closed.length + x.refused.length + x.stand.length + x.wait.length > 0;

// ---------------------------------------------------------------- reads (node.js)

/** The link of two programs at the head: {state, at?, from?, most?, used?} (state as linkState says of `a`). */
export function linkOf(state, a, b) {
  const t = state.get(LKEY.link(a, b)), out = { state: linkState(state, a, b) };
  if (t !== undefined) { const r = parseCanon(t); out.at = r.at; out.from = r.from; out.most = r.most; out.used = r.used; }
  return out;
}
/** What joins a program with others: {stands, waits: [name], asks: [{block, from, fuel, number}] waiting for it, group: [name]}. */
export const linksOfProgram = (state, name) => ({
  asks: asksFor(state, name).map((x) => ({ block: x.block, from: x.from, fuel: x.fuel, number: x.number })),
  group: membersOf(state, name), stands: matesOf(state, LKEY.live, name), waits: matesOf(state, LKEY.room, name),
});
