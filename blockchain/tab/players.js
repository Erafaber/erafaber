// How the players of a shared World reach one another (blockchain/CONTRACT.md, "Row 12c5b", "One connection"): the driver's link (src/keeper.js `link`) on rooms of signed and sealed messages, which are handed in (the game's client/relay-link.js behind client/tab-host.js; a
// test's in simulated time). It says who is listened to, sends what is for one to one, and keeps within what the rooms take of a key without a land. Plain ES module, no DOM, no clock of its own.
//
//   const P = new Players({ clock, codec, crypto, genesis, make, me, on, random, state, timers }); P.secret(text | null); await P.open(); P.send(to, text); P.most(to)
//     make({ genesis, onChange, onMessage, secret })   the rooms: { transport: its public key, up: is it joined to the others now, join(name, {open, listen}), leave(name), send(name, text), setAccepted([{land, transport}]), close(), secret }. onMessage({land, transport, data, stranger})
//     state()   { copy: [the holders the last copy names], coming: is this node not living yet, head: {at, hash, height}, holders: [by this node's own state] }
//     on        { chat(from, text), mine(since), message(from, text) }: said by a land; the same key speaks from another computer, since then; for the driver
//
// WHO IS LISTENED TO. Whoever holds a land by this node's state, and by the last copy too while this node comes back, once its transport key is known: from a statement signed by the land's key (`here`), said by itself in the open room or handed on by another (the list).
// Everybody else only in the open room, with a proof of work for each message and few of them (client/relay-link.js, strangers).
// THE ROOMS (relay/wire.js roomsOf). all: what a land says to everybody. to(key): what is for one alone, so that nobody else is sent the blocks somebody asks for. open: whoever comes says `here` and asks who is there: one land answers with the list of all, the others keep silent
// when they hear it (each has its place in the row, by lot of the question); what a key without a land has to say, and what a land has to say to somebody who cannot know yet that it is one (it claimed its land after the last copy).
// A MESSAGE is a text: 'a' and JSON, or 'z' and the same packed. {here: [transport, since, sig], head: [at, hash, height], ask, list: [[land, transport, since, sig]], m: [text], to: [[key, text, hears]], hears, chat, seen: [short names], want}. seen: whom a land hears, said to all now and then: who is not among them says `here` again, and who lacks one of them asks for the list (want). hears: whoever says it hears the other outside the open room
// ONE KEY TWICE. since: when this page took the land. The higher one has it; what to do then is shared.js's matter. The page that lost it (yield) says nothing to the others any more, and goes on hearing them; its twin, the page that has the land, tells it in the room of
// their key what it knows of the others (list, for want), and answers its driver's questions there: for: the transport key of the page a message is meant for. To the drivers a twin goes by its transport key: the land's own key is each one's own.
import { isRecord } from '../src/canon.js';
import { isHash, isSignature } from '../src/crypto.js';
import { LIVE } from '../src/limits.js';
import { NICK, fromBase64, roomsOf, toBase64 } from '../relay/wire.js';

/** ms, and counts. */
export const LINK = Object.freeze({
  orders: 48, // orders of a key without a land that wait to be said at once
  batch: 40, // what a land says to all within this goes as one message
  openBatch: 150, // and in the open room
  burst: 11, every: 31000, // messages of the open room at once, and ms for one more: a little under what the others take of a key (client/relay-link.js strangerKeyBurst 12, one in 30 s)
  parts: 4, piece: 16384, // pieces of one of them, at most, and their bytes
  justNow: 10, // s after the relay began in which nobody can have opened a land elsewhere, played it and closed it again
  maybe: 6000, // ms a land that comes again waits for the relay's first line before it asks who is there
  behind: 1000, // ms between two looks whether the word before is through
  late: 25000, // ms a word in the open room may take to get there, when others behind the same address have just said much
  again: 12000, // ms before the same order or `hi` goes into the open room again
  headAfter: 2500, // ms a key without a land waits before it says where it is to somebody who came: one message then does for all who came meanwhile
  headEvery: 40000, // and the head of somebody whom not all can know yet
  asked: 4, answers: 60000, // keys without a land that were asked for blocks and are heard outside the open room, and ms for which
  place: 900, answered: 5000, // ms between the places of those who may answer `ask`, and between two answers of one
  asks: [2500, 6000, 15000, 40000, 60000], // ms after which who heard no land asks again
  tell: 20000, unheard: 25000, want: 10000, // ms after which a land says again whom it hears; between two messages of the open room to somebody who does not hear me; between two questions for the list
  heard: 180000, // ms since a key was heard for which its `here` is handed on
  twins: 4, // other pages of the same key that are remembered
  accepted: 116, // keys the relay is asked to pass on, those heard last (cloud/relay-config.js: 128 in a filter)
  lists: 8, list: 64, rooms: 48, peers: 64, inbox: 512, // lists of keys of which this node does not know yet that they hold a land, one a sender; keys in a list; rooms of others kept open; keys without a land that are remembered; messages waiting to be read
  page: 100000, // characters of blocks in an answer that must go through the open room
  small: 600, chars: 3600000, strangerChars: 400000, // a text is packed from so many characters on; of a message unpacked, of a land and of another
});
const whole = (x) => Number.isSafeInteger(x) && x >= 0;
/** A key and its transport key, short: enough to see that two know the same. */
const nick = (land, transport) => land.slice(0, 16) + transport.slice(0, 8);
export const hereText = (genesis, land, transport, since) => 'erafaber here v1\n' + genesis + '\n' + land + '\n' + transport + '\n' + since;

export class Players {
  #before = new Map(); // a land -> its page that another one of the same key replaced: {at, since, sig, transport}
  #shown = false; #showing = null; // does my twin know this page, which watches; the next time it says who it is
  #twins = new Map(); // other pages of my key: their transport key -> when they were heard
  #o; #link = null; #rooms; #me; #peers = new Map(); #accepted = ''; #here = null; #up = false; #quiet = false; #over = false; #inbox = 0; #reading = Promise.resolve();
  #all = []; #allTimer = null; #chats = []; #open = []; #openTimer = null; #asking = false; #left = LINK.burst; #leftAt; #lastOpen = -Infinity; #sentOpen = new Map(); #unsure = -Infinity; #to = new Map(); #joining = new Map(); #askTimer = null; #tries = 0; #answer = null; #answeredAt = -Infinity; #timers = new Set(); #found = false; #lists = new Map();
  since; stats = { dropped: 0, listed: 0, open: 0, sent: 0, tooLong: 0 };
  constructor(o) { this.#o = o; this.#me = o.me.pub; this.#rooms = roomsOf(o.genesis); this.since = o.clock(); this.#leftAt = o.clock(); }
  /** Before open: what the rooms had of an earlier page of this computer, or null. After it, kept: what they have now. */
  secret(text) { this.#secret = text; }
  get kept() { return this.#link?.secret ?? null; }
  #secret = null;
  get up() { return this.#up; }
  /** Where this page is heard, signed by its land's key: [transport key, since, signature], or null before the rooms are open. */
  get here() { return this.#here; }
  /** A list of who is where that the relay gives (relay/wire.js `who`): each entry speaks for itself, by its signature. */
  given(list) { this.#reading = this.#reading.then(() => this.#listed('', list)).catch((e) => { this.lastError = e; }); }
  get transport() { return this.#link?.transport ?? null; }

  async open() {
    const { genesis, make } = this.#o; this.#link = await make({ genesis, onChange: () => this.#changed(), onMessage: (m) => this.#heard(m), secret: this.#secret });
    await this.#sign(); await this.#link.join(this.#rooms.all, {}); await this.#link.join(this.#rooms.to(this.#me), {}); await this.#link.join(this.#rooms.open, { open: true }); if (this.#over) { this.#link.close(); return; } this.#changed(); this.#tell();
  }
  /** A land says now and then whom it hears, so that somebody whose one message in the open room was lost finds out. */
  #tell() { this.#after(LINK.tell * (0.8 + 0.4 * this.#o.random()), () => { this.#tell(); if (this.#quiet) this.#wantAll(); else if (this.#up && this.#land && this.reached > 0) this.#put(this.#rooms.all, { seen: this.#seen }); }); }
  /** Whom this land takes messages from, and where: of a key only the page heard now, so that an older one of it sees that it is not among them. */
  get #seen() { return this.#list().filter(([k, transport]) => k === this.#me || this.#peers.get(k)?.transport === transport).map(([k, transport]) => nick(k, transport)); }
  #saw(from, seen) {
    const now = this.#o.clock(), has = new Set(seen.slice(0, LINK.list).filter((x) => typeof x === 'string'));
    if (!has.has(nick(this.#me, this.transport))) { if (now - this.#lastOpen >= LINK.unheard) { if (this.#land) this.#asking = true; this.#flushSoon(); } return; } // (it asks too: they may know a later page of this key)
    const mine = new Set([...this.#peers].map(([k, p]) => nick(k, p.transport))), old = [...has].some((x) => !mine.has(x) && !x.startsWith(this.#me.slice(0, 16)));
    if (old && now - this.#wanted >= LINK.want) { this.#wanted = now; this.#direct(from, { want: 1 }); }
  }
  #wanted = -Infinity; #toldAt = null; // toldAt: the `since` this page last said in the open room
  close() { this.#over = true; for (const t of this.#timers) this.#o.timers.clearTimeout(t); this.#timers.clear(); this.#link?.close(); }
  #after(ms, fn) { const t = this.#o.timers.setTimeout(() => { this.#timers.delete(t); if (!this.#over) fn(); }, ms); this.#timers.add(t); return t; }
  #stop(t) { if (t !== null) { this.#o.timers.clearTimeout(t); this.#timers.delete(t); } }
  async #sign() { const { since } = this, sig = await this.#o.me.sign(hereText(this.#o.genesis, this.#me, this.#link.transport, since)); if (since === this.since) this.#here = [this.#link.transport, since, sig]; }

  // ---------------------------------------------------------------- who is who

  #known(k) { const s = this.#o.state(); return s.holders.includes(k) || (s.coming && s.copy.includes(k)); }
  /** Do I hold a land by my own state? */
  get #land() { return this.#o.state().holders.includes(this.#me); }
  /** Whom do the rooms take messages from: lands, and whoever was asked for blocks just now, a few. Its answer can be long, and is bounded by the question (src/keeper.js). */
  #hears(k) { return this.#known(k) || this.#o.clock() - (this.#questions.get(k) ?? -Infinity) < LINK.answers; }
  #questions = new Map();
  /** Does this one hear me outside the open room? */
  #sure(to) { return (this.#land && this.#o.state().copy.includes(this.#me)) || this.#peers.get(to)?.knows === true; }
  /** Characters of blocks an answer to it may have. */
  most(to) { return this.#sure(to) || this.#twins.has(to) ? LIVE.pageChars : LINK.page; }
  /** Can it be asked for blocks now? The page that lost the land hears the lands and is not heard by them: only its twin answers it. And a question for the open room waits until one more may be said there: else its answer would come to a question given up long ago. */
  asks(to) { return this.#twins.has(to) || (!this.#quiet && (this.#sure(to) || (this.#budget >= 1 && !this.#waits))); }
  /** Is a word of this page for the open room still on its way, because others behind the same address said much? Another one would only stand behind it, and what is to be said meanwhile goes in one. */
  get #waits() { return this.#link?.waiting > 0; }
  /** ms a question to it may wait on its way: in the open room, whose pace people behind one address share, the relay takes a word again when there is room. */
  late(to) { return this.#sure(to) || this.#twins.has(to) ? 0 : LINK.late; }
  /** Messages this page may say in the open room now. */
  get #budget() { return Math.min(LINK.burst, this.#left + (this.#o.clock() - this.#leftAt) / LINK.every); }
  /** Once a second, and when a land changed hands: whom the rooms take messages from. */
  refresh() {
    if (this.#link === null || this.#over) return; this.#changed();
    // lists that came before this node knew who holds a land
    for (const [from, l] of this.#lists) if (l.some((e) => this.#known(e[0]))) { this.#lists.delete(from); this.#reading = this.#reading.then(() => this.#listed(from, l)).catch((e) => { this.lastError = e; }); }
    const list = [...this.#peers].filter(([k]) => k !== this.#me && this.#hears(k)).sort((a, b) => b[1].heard - a[1].heard).slice(0, LINK.accepted).map(([land, p]) => ({ land, transport: p.transport })).concat([...this.#twins.keys()].map((transport) => ({ land: this.#me, transport }))).sort((a, b) => (a.land + a.transport < b.land + b.transport ? -1 : 1)), text = JSON.stringify(list);
    if (text !== this.#accepted) { this.#accepted = text; this.#link.setAccepted(list); }
  }
  /** How many keys that hold a land can be heard. */
  get reached() { return [...this.#peers.keys()].filter((k) => this.#known(k)).length; }
  async #learn(land, [transport, since, sig], direct) {
    const was = this.#peers.get(land), now = this.#o.clock(); if (was !== undefined && was.transport === transport && was.since >= since) { if (direct) was.heard = now; return; }
    // an older page of the same key, while the newer one was heard just now, or a list that is behind
    if (was !== undefined && since <= was.since && !(direct && now - was.heard > LIVE.heard)) return;
    if (!await this.#o.crypto.verify(land, sig, hereText(this.#o.genesis, land, transport, since))) return;
    // (the page that lost the land is handed on for a while: the one that has it must know it to answer it, and may never have heard it in the open room)
    if (was !== undefined && was.transport !== transport && now - was.heard <= LINK.heard) { this.#before.delete(land); this.#before.set(land, { at: now, since: was.since, sig: was.sig, transport: was.transport }); if (this.#before.size > LINK.lists) this.#before.delete(this.#before.keys().next().value); }
    this.#peers.delete(land); this.#peers.set(land, { heard: direct ? now : was?.heard ?? now, knows: was?.knows === true, since, sig, transport });
    const others = [...this.#peers].filter(([k]) => !this.#known(k)).sort((a, b) => a[1].heard - b[1].heard); for (const [k] of others.slice(0, Math.max(0, others.length - LINK.peers))) this.#peers.delete(k);
    this.refresh();
  }

  // ---------------------------------------------------------------- what comes

  #changed() {
    const up = this.#link !== null && this.#link.up === true && !this.#over; if (up === this.#up) return; this.#up = up;
    // whoever comes, and comes again, says where it is and asks who is there. A land that knows the others and has told them its place waits first for what the relay says of itself (began)
    this.#stop(this.#askTimer); this.#askTimer = null; this.#stop(this.#maybe); this.#maybe = null; if (!up) { this.#downAt = this.#o.clock(); return; }
    this.#tries = 0; if (this.#land && this.reached > 0 && this.#toldAt === this.since && this.#downAt !== null) this.#maybe = this.#after(LINK.maybe, () => { this.#maybe = null; this.#knock(); }); else this.#knock();
    if (this.#maybe !== null && this.#relay.at > this.#downAt) this.began(this.#relay.up); // (its first line can come before the rooms are up)
  }
  #maybe = null; #downAt = null; #relay = { at: -Infinity, up: null }; // the time a land that comes again waits before it asks; when the connection was lost
  /** The relay says that it began `up` s ago. When that was after the connection was lost, and only just now, everybody lost theirs and there was no time to play a land elsewhere: the others know my place and I know theirs, and the few words of the open room are left to those who come. Where each is in the World, which may have been written on apart, is said in the lands' own room: twice, for they do not all come back at once. */
  began(up) {
    const now = this.#o.clock(); this.#relay = { at: now, up }; if (this.#maybe === null) return; this.#stop(this.#maybe); this.#maybe = null; if (!(whole(up) && up <= LINK.justNow && 1000 * up < now - this.#downAt)) { this.#knock(); return; }
    // (the second time also whom it hears: a page whose connection was lost before the relay's, and whose land was played elsewhere until then, sees that it is not among them)
    const tell = (more) => { const { head } = this.#o.state(); if (!this.#quiet && head.height > 0) this.#put(this.#rooms.all, { head: [head.at, head.hash, head.height], here: this.#here, ...more }); }; tell({}); this.#after(LINK.maybe, () => tell({ seen: this.#seen }));
  }
  /** The relay names those who take part (`who` in its line, relay/wire.js). Somebody who is there by a statement that a later one of the same key replaced does not know it, and nobody hears it: it is told in its own room whom this land hears. */
  named(who) {
    if (typeof who !== 'string' || this.#quiet || !this.#land) return; const now = this.#o.clock(), all = new Set(who.match(/.{8}/g) ?? []);
    for (const [k, p] of this.#before) if (all.has(p.sig.slice(0, NICK)) && this.#known(k) && this.#peers.get(k)?.sig !== p.sig && now - (p.told ?? -Infinity) >= LINK.unheard) { p.told = now; this.#direct(k, { seen: this.#seen }); }
  }
  #knock() {
    if (!this.#up || this.#quiet) return; this.#asking = true; this.#flushSoon();
    this.#askTimer = this.#after(LINK.asks[Math.min(this.#tries++, LINK.asks.length - 1)], () => { this.#askTimer = null; const s = this.#o.state(), others = (s.holders.length > 0 ? s.holders : s.copy).some((k) => k !== this.#me); if (this.reached === 0 && !this.#found && others) this.#knock(); });
  }
  #heard(m) {
    if (this.#over || typeof m.data !== 'string' || !isHash(m.land)) return; if (this.#inbox >= LINK.inbox) { this.stats.dropped++; return; }
    this.#inbox++; this.#reading = this.#reading.then(() => this.#read(m)).catch((e) => { this.lastError = e; }).finally(() => { this.#inbox--; });
  }
  async #read({ data, land, stranger, transport }) {
    let x = null; const most = stranger ? LINK.strangerChars : LINK.chars;
    if (data[0] === 'a') x = data; else if (data[0] === 'z') { const b = fromBase64(data.slice(1), most); x = b === null ? null : 'z' + await this.#o.codec.unpack(b, most); }
    try { x = x === null || x.length > most + 1 ? null : JSON.parse(x.slice(1)); } catch { x = null; }
    if (!isRecord(x) || this.#over) { this.stats.dropped++; return; }
    const here = Array.isArray(x.here) && x.here.length === 3 && x.here[0] === transport && isHash(x.here[0]) && whole(x.here[1]) && isSignature(x.here[2]) ? x.here : null;
    // my own key, from elsewhere
    if (land === this.#me) { if (here !== null && transport !== this.transport) await this.#twin(here[1], transport, here[2]); if (!stranger && this.#twins.has(transport)) await this.#ofTwin(transport, x); return; }
    if (here !== null) await this.#learn(land, here, true);
    const p = this.#peers.get(land); if (p !== undefined) p.heard = this.#o.clock();
    if (Array.isArray(x.list)) await this.#listed(land, x.list);
    const { on } = this.#o;
    if (Array.isArray(x.head) && whole(x.head[0]) && isHash(x.head[1]) && whole(x.head[2]) && x.head[2] > 0) on.message(land, 'head\n' + JSON.stringify({ at: x.head[0], hash: x.head[1], height: x.head[2] }));
    if (typeof x.hears === 'boolean' && p !== undefined) p.knows = x.hears;
    if (Array.isArray(x.m)) for (const t of x.m.slice(0, 256)) if (typeof t === 'string') on.message(land, t);
    if (Array.isArray(x.to)) for (const t of x.to.slice(0, 32)) if (Array.isArray(t) && t[0] === this.#me && typeof t[1] === 'string') { if (p !== undefined) p.knows = t[2] === true; if (t[2] !== true) this.#unsure = this.#o.clock(); on.message(land, t[1]); }
    if (!stranger && this.#known(land) && Array.isArray(x.chat)) for (const t of x.chat.slice(0, 4)) if (typeof t === 'string') on.chat(land, t);
    if (x.ask === 1 && !this.#quiet) this.#asked(land);
    if (this.#quiet || stranger || !this.#known(land)) return;
    if (Array.isArray(x.seen)) this.#saw(land, x.seen);
    if (x.want === 1) this.#direct(land, { list: this.#list() });
  }
  async #listed(from, list) {
    // of a list only what can be of use is looked at: lands, and what is newer than what is known
    const now = this.#o.clock(); let n = 0; if (this.#known(from)) this.#found = true; const good = list.slice(0, LINK.list).filter((e) => Array.isArray(e) && e.length === 4 && isHash(e[0]) && isHash(e[1]) && whole(e[2]) && isSignature(e[3])), later = good.filter((e) => e[0] !== this.#me && !this.#known(e[0]));
    if (later.length > 0) { this.#lists.delete(from); this.#lists.set(from, later); if (this.#lists.size > LINK.lists) this.#lists.delete(this.#lists.keys().next().value); }
    for (const e of good) { n++;
      if (e[0] === this.#me) { if (e[1] !== this.transport && now - (this.#twins.get(e[1]) ?? -Infinity) > LINK.answered) await this.#twin(e[2], e[1], e[3]); } else if (this.#known(e[0])) await this.#learn(e[0], e.slice(1), false);
    }
    // somebody answered with as much as I could: I need not
    if (this.#answer !== null && n >= this.#answer.n) { this.#stop(this.#answer.timer); this.#answer = null; }
  }
  /** The keys whose place is known, as they are handed on: those heard lately, and mine. */
  #list() { const now = this.#o.clock(); return [[this.#me, ...this.#here], ...[...this.#peers].filter(([k, p]) => this.#known(k) && now - p.heard <= LINK.heard).map(([k, p]) => [k, p.transport, p.since, p.sig]), ...[...this.#before].filter(([k, p]) => this.#known(k) && now - p.at <= LINK.heard && p.transport !== this.#peers.get(k)?.transport).map(([k, p]) => [k, p.transport, p.since, p.sig])].slice(0, LINK.list); }
  #asked(who) {
    const s = this.#o.state(), now = this.#o.clock(); if (!s.holders.includes(this.#me) || s.coming || this.#answer !== null) return;
    // the places go by the question, so that not always the same land answers
    const row = [...new Set([this.#me, ...[...this.#peers].filter(([k, p]) => this.#known(k) && now - p.heard <= LIVE.heard).map(([k]) => k)])].sort(), from = parseInt(who.slice(0, 8), 16) % row.length, place = (row.indexOf(this.#me) - from + row.length) % row.length;
    const wait = Math.max(place * LINK.place + this.#o.random() * 150, this.#answeredAt + LINK.answered - now);
    this.#answer = { n: this.#list().length, timer: this.#after(wait, () => { this.#answer = null; this.#answeredAt = this.#o.clock(); this.stats.listed++; this.#say({ list: this.#list() }); }) };
  }

  /** What another page of my key says: its blocks, its questions and answers go to the driver as anybody's, so that both come to one chain, and what only the page that lost the land had written is not lost. */
  async #ofTwin(transport, x) {
    if (x.want === 1 && !this.#quiet) this.#put(this.#rooms.to(this.#me), { list: this.#list() });
    if (this.#quiet && (Array.isArray(x.list) || x.for === this.transport)) this.#shown = true;
    if (this.#quiet && Array.isArray(x.list)) await this.#listed(this.#me, x.list);
    if (!Array.isArray(x.m) || (x.for !== undefined && x.for !== this.transport)) return;
    for (const t of x.m.slice(0, 256)) if (typeof t === 'string') this.#o.on.message(transport, t);
  }
  /** A page that watches asks the one that has the land for the list of those it hears. */
  #wantAll() { if (this.#up && this.#quiet && this.#twins.size > 0) this.#put(this.#rooms.to(this.#me), { here: this.#here, want: 1 }); }
  /** Another page of my key, by its own statement: from now on it is heard in my room and need not be lucky in the open one. */
  async #twin(since, transport, sig) {
    if (!await this.#o.crypto.verify(this.#me, sig, hereText(this.#o.genesis, this.#me, transport, since))) return;
    // (one that watches shows itself to a new one, which else would not listen to it)
    if (this.#quiet && !this.#twins.has(transport)) this.#showsItself();
    this.#twins.delete(transport); this.#twins.set(transport, this.#o.clock()); if (this.#twins.size > LINK.twins) this.#twins.delete(this.#twins.keys().next().value); this.refresh(); this.#o.on.mine(since, transport);
  }

  // ---------------------------------------------------------------- what goes

  send(to, text) {
    if (this.#over || this.#link === null) return; const kind = text.slice(0, text.indexOf('\n'));
    if (this.#twins.has(to)) { this.#put(this.#rooms.to(this.#me), { for: to, m: [text] }); return; }
    if (this.#quiet) { if (kind === 'hi' && this.#twins.size > 0) this.#put(this.#rooms.to(this.#me), { m: [text] }); return; }
    if (kind === 'ask' && to !== null) { this.#questions.delete(to); this.#questions.set(to, this.#o.clock()); if (this.#questions.size > LINK.asked) this.#questions.delete(this.#questions.keys().next().value); this.refresh(); }
    if (to !== null) { if (this.#sure(to)) this.#direct(to, { hears: this.#hears(to), m: [text] }); else this.#openly(kind, text, to); return; }
    if (!this.#land) { this.#openly(kind, text); return; }
    this.#all.push(text); this.#allTimer ??= this.#after(LINK.batch, () => this.#flushAll());
    // those who cannot know yet that this is a land hear where it is, and may ask
    const now = this.#o.clock(); if (kind === 'block' && !this.#o.state().copy.includes(this.#me) && now - this.#unsure < 3 * LINK.headEvery && now - this.#lastOpen >= LINK.headEvery) this.#flushSoon();
  }
  chat(text) { if (!this.#land || this.#quiet || !this.#up) return false; this.#chats.push(text); this.#allTimer ??= this.#after(LINK.batch, () => this.#flushAll()); return true; }
  #flushAll() { this.#allTimer = null; const m = this.#all.splice(0), chat = this.#chats.splice(0); if (this.#quiet) return; this.#put(this.#rooms.all, { ...(m.length > 0 ? { m } : {}), ...(chat.length > 0 ? { chat } : {}) }); }
  async #pack(x) { const t = JSON.stringify(x); return t.length < LINK.small ? 'a' + t : 'z' + toBase64(await this.#o.codec.pack(t)); }
  async #put(room, x) { if (!this.#up) return; try { const t = await this.#pack(x); this.stats.sent += t.length; await this.#link.send(room, t); } catch (e) { this.lastError = e; } }
  async #direct(to, x) {
    const name = this.#rooms.to(to); this.#to.delete(name); this.#to.set(name, true); for (const k of this.#to.keys()) { if (this.#to.size <= LINK.rooms) break; this.#to.delete(k); this.#joining.delete(k); this.#link.leave(k); }
    if (!this.#joining.has(name)) this.#joining.set(name, this.#link.join(name, { listen: false })); try { await this.#joining.get(name); } catch (e) { this.lastError = e; return; } await this.#put(name, x);
  }

  /** Something for the open room: what is worth one of the few messages there. */
  #openly(kind, text, to = null) {
    const now = this.#o.clock();
    if (kind === 'mark') return; // of a key without a land it counts for nothing
    // (where it is goes with every message; whoever wants the blocks asks. One that gives somebody a land is said at once: he waits for it, and would write another beside it)
    if (kind === 'block') { if (now - this.#lastOpen >= LINK.headEvery || this.#o.state().holders.some((k) => !this.#landsSaid.includes(k))) this.#flushSoon(); return; }
    // (of many orders the first ones go: those after them wait for them wherever they come)
    if (kind === 'order' && this.#open.filter((x) => x.kind === kind).length >= LINK.orders) return;
    if (kind === 'hi' || kind === 'order') { const key = kind === 'hi' ? kind : text; if (now - (this.#sentOpen.get(key) ?? -Infinity) < LINK.again) return; if (this.#waits && this.#sentOpen.has(key)) { this.#sentOpen.set(key, now); return; } this.#sentOpen.delete(key); this.#sentOpen.set(key, now); if (this.#sentOpen.size > 2 * LINK.orders) this.#sentOpen.delete(this.#sentOpen.keys().next().value); }
    if (kind === 'head' && to !== null) { this.#open = this.#open.filter((x) => !(x.kind === 'head' && x.to === to)); }
    this.#open.push({ kind, text, to }); if (this.#open.length > LINK.orders + 16) this.#open.shift();
    if (kind !== 'head' || this.#land) this.#flushSoon(); else this.#headTimer ??= this.#after(LINK.headAfter * (0.4 + 0.6 * this.#o.random()), () => { this.#headTimer = null; if (this.#open.some((x) => x.kind === 'head')) this.#flushSoon(); });
  }
  #say(more) { this.#more = { ...this.#more, ...more }; this.#flushSoon(); }
  #more = null; #headTimer = null; #landsSaid = []; // who held a land when this page last said in the open room where it is
  #flushSoon() { this.#openTimer ??= this.#after(LINK.openBatch, () => { this.#openTimer = null; this.#flushOpen().catch((e) => { this.lastError = e; }); }); }
  async #flushOpen() {
    if (!this.#up || this.#here === null) return; const now = this.#o.clock(), { head, holders } = this.#o.state();
    this.#left = this.#budget; this.#leftAt = now; if (this.#waits) { this.#openTimer ??= this.#after(LINK.behind, () => { this.#openTimer = null; this.#flushOpen().catch((e) => { this.lastError = e; }); }); return; }
    if (this.#quiet) { if (this.#left >= 1) { this.#left--; this.#lastOpen = now; this.stats.open++; await this.#link.send(this.#rooms.open, await this.#pack({ here: this.#here })); } else this.#openTimer ??= this.#after(Math.ceil((1 - this.#left) * LINK.every), () => { this.#openTimer = null; this.#flushOpen().catch((e) => { this.lastError = e; }); }); return; }
    // `hi` can wait for the next message when few are left. Many who came at once have none left at the same moment: each waits for a time of its own, or all would claim a land in the same block, and one of them get it
    if (this.#left < 3) this.#open = this.#open.filter((x) => x.kind !== 'hi');
    if (this.#left < 1) { if ((this.#open.length > 0 || this.#asking || this.#more !== null) && this.#openTimer === null) this.#openTimer = this.#after(Math.ceil((1 - this.#left + (this.#land ? 0 : this.#o.random())) * LINK.every), () => { this.#openTimer = null; this.#flushOpen().catch((e) => { this.lastError = e; }); }); return; }
    const list = this.#open.splice(0), more = this.#more, ask = this.#asking; this.#more = null; this.#asking = false; let text = '', parts = 0;
    for (;;) {
      const m = list.filter((x) => x.to === null).map((x) => x.text), to = list.filter((x) => x.to !== null).map((x) => [x.to, x.text, this.#hears(x.to)]);
      text = await this.#pack({ here: this.#here, ...(head.height > 0 ? { head: [head.at, head.hash, head.height] } : {}), ...(ask ? { ask: 1 } : {}), ...more, ...(m.length > 0 ? { m } : {}), ...(to.length > 0 ? { to } : {}) }); parts = Math.ceil(text.length / LINK.piece);
      if (parts <= Math.min(LINK.parts, Math.max(1, Math.floor(this.#left))) || list.length === 0) break;
      // too long for the open room: the longest stays behind, for another message if it fits one
      const i = list.reduce((b, x, k) => (x.text.length > list[b].text.length ? k : b), 0), [x] = list.splice(i, 1); this.stats.tooLong++; if (list.length > 0 && x.again !== true) this.#open.push({ ...x, again: true });
    }
    this.#left -= parts; this.#lastOpen = now; this.#landsSaid = holders; this.#toldAt = this.#here[1]; this.stats.open += parts; this.stats.sent += text.length; if (this.#open.length > 0) this.#flushSoon();
    await this.#link.send(this.#rooms.open, text);
  }

  // ---------------------------------------------------------------- one key twice

  /** This page has the land from `since` on, and says so. */
  async take(since) { this.since = since; this.#quiet = false; await this.#sign(); this.#asking = true; this.#flushSoon(); this.#mineToo(); }
  /** Says again since when it has the land: an older page of the same key was heard. */
  insist() { this.#flushSoon(); this.#mineToo(); }
  #mineToo() { if (this.#twins.size > 0 && this.#here !== null) this.#put(this.#rooms.to(this.#me), { here: this.#here }); }
  /** Who has the land hears who watches only once it knows who that is; the watching page then asks for the list. A word in the open room may be lost: it is said again until the other one answers. */
  #showsItself(n = 0) {
    this.#stop(this.#showing); this.#showing = null; if (n === 0) this.#shown = false; if (!this.#quiet || this.#shown) return;
    if (this.#twins.size > 0 || n === 0) { this.#flushSoon(); this.#after(LINK.headAfter / 2, () => this.#wantAll()); } this.#showing = this.#after(LINK.asks[Math.min(n, LINK.asks.length - 1)], () => { this.#showing = null; this.#showsItself(n + 1); });
  }
  /** Another page of the same key has the land: nothing is said to the others any more. */
  yield() { this.#quiet = true; this.#all = []; this.#chats = []; this.#open = []; this.#more = null; this.#asking = false; if (this.#answer !== null) { this.#stop(this.#answer.timer); this.#answer = null; } this.#showsItself(); }
}
