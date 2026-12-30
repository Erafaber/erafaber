// A WORLD THAT SEVERAL PEOPLE SHARE, in one of their pages (blockchain/CONTRACT.md, "Row 12c5b"): what world.js needs in the place of what a World kept alone has: the relay's shelf, the players' link, this computer's own clock, and what the player is told of all that.
// Plain ES module: no DOM, no worker, nothing of the game (sim/, client/); the socket, the rooms, the clock, the timers, chance, the storage and the key are handed in, so Node's tests run all of it in simulated time.
//
//   openWorld({ ...as world.js, shared: { pin, socket: { WebSocket, url }, rooms } })
//     pin       which World (pin.js). The genesis is made again from this build's own programs: when its hash is not the pinned one an error says so in plain words, nothing is stored and nobody is asked anything
//     socket    the one connection, to the relay; opened again by itself for as long as the page lives
//     rooms     ({ WebSocket, genesis, me, onChange, onMessage, secret, url }) -> the rooms players.js asks for, over a socket of that class. secret: what an earlier page of this computer had (rooms.secret), or null
//   tell gets, besides what world.js says of it, { type: 'shared', away, coming, elsewhere, land, others, share }, whenever one of them changes:
//     coming    in words how far this page has got, '' once the World is shown; share: 0..1 of the blocks it missed, or null
//     away      in words that the place that joins the players does not answer and what that means now, or ''
//     elsewhere the same key plays from another computer: this page goes on showing the World, and writes and orders nothing until world.again()
//     others    how many lands were heard in the last minute; land: why the player has none yet and when the next opens, or ''
//   world.again()    this page takes the land back; world.take({t: 'chat', text}) says something to who is there
//
// WHAT IS KEPT, in one storage: shared/<genesis>/node/... the World, one whatever the key; shared/<genesis>/key/<key>/... what is one key's alone (memory, calls, its last orders, the rooms' secret).
//
// NOTHING IS SAID TO BE WELL while it is not known to be: while the shelf does not answer, while the clock is wrong, while the place that joins them is empty; and who is alone is told that nobody else is there.
import { genesisHash } from '../src/chain.js';
import { inWords } from '../src/keeper.js';
import { KEEPERS, LIVE } from '../src/limits.js';
import { Node } from '../src/node.js';
import { connected } from '../relay/client.js';
import { codec as web } from '../relay/codec-web.js';
import { Players } from './players.js';
import { pinned } from './pin.js';
import { SharedSocket } from './socket.js';
import { under } from './store.js';

/** ms. silent: without an answer of the relay (it is asked every LIVE.poll); closed: without a connection; taking: in which a page that came goes over one that had the land; still: a chain that grows no more is all there is to get; stood: seconds a World nobody was in stood still that are worth a word; word: that something was said to be wrong before its end is worth one. */
const WAITS = Object.freeze({ closed: 4000, insist: 4000, silent: 22000, stood: 180, still: 2500, taking: 15000, word: 5000 });
/** Of what a player says to the others: characters of a line, ms between two of one land (today's: sim/host.js), and lines that wait to be shown. */
export const CHAT = Object.freeze({ chars: 200, gap: 700 });
const STRANGE = 'This version of the game and the World that is kept at this address do not belong together: it is another World than the one this page was made for. Nothing of it was opened and nothing was changed. Reload the page; if this stays, whoever runs this site has to build it anew.';
export const APART = 'This version of the game and the World it was made for do not belong together: the World was founded with other programs than these. Nothing was opened and nothing was changed. Reload the page; if this stays, whoever runs this site has to build it anew.';
const ELSEWHERE = 'Your land is being played on another computer (or in another browser) now. Nothing was done here: choose "Play here" to take it back.';

/** Phases of a driver that has come to where the World is. */
const LIVES = new Set(['live', 'watching']);
const UNMET = Object.freeze({ before: 'The place that joins the players has just started again. This page waits for those who were in the World before, less than a minute, so that you do not play on alone and lose what you did.', there: 'Others are in the World now, but this page does not hear them yet. It waits until it does, two or three minutes at most, so that you do not play on alone and lose what you did.' });
const SLOW = /^(No block has held|Your claim (is on its way|was taken))/;
const cleanLine = (text) => (typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').trim().slice(0, CHAT.chars) : '');

/** {genesis, node, own, texts, why, with}: what world.js goes on from. */
export async function openShared(o, storage, crypto) {
  const { pin } = o.shared, b = pinned(pin, o.data); if (b === null) throw new Error(APART);
  const all = under(storage, `shared/${pin.genesis}/`), own = under(all, `key/${o.me.pub}/`), kept = under(all, 'node/'), common = { clock: o.clock, crypto, genesis: b.genesis, signer: o.me, storage: kept }; let node = null, why = null;
  if ((await kept.get('chain')) !== undefined || (await kept.list('block/')).length > 0) {
    try { node = await Node.load(common); if (node.stats.damaged) why = 'part'; } catch (e) { if (e?.storage === true) throw e; o.log?.(e); why = 'lost'; for (const name of await kept.list('')) await kept.delete(name); }
  }
  node ??= await Node.create(common);
  return { ...b, node, own, why: why === null ? null : { text: why === 'part' ? 'The last part of what this browser had saved of the World cannot be read: it is taken again from the others.' : 'What this browser had saved of the World cannot be read: it is taken again as it was last kept.', why }, with: new Shared(o, { crypto, genesis: genesisHash(b.genesis), node, own }) };
}

class Shared {
  #o; #node; #world = null; #link; #said = ''; #answered; #closed; #everAnswered = false; #mode = 'taking'; #since; #highest = 0; #against = new Set(); #insisted = -Infinity; #grew; #land = ''; #waiting = ''; #slept = true; #news = []; #heardChat = new Map(); #lastChat = -Infinity; #from = null; #away = ''; #height = 0; #own; #live = false; #awayFrom = 0; #first; #upAt;
  hold = true; players; socket; shelf; link; lastError = null;
  constructor(o, { crypto, genesis, node, own }) {
    this.#o = o; this.#node = node; this.#own = own; const now = o.clock(), codec = o.codec ?? web; this.#answered = now; this.#closed = now; this.#since = now; this.#grew = now; this.#upAt = now; this.#height = node.head.height; this.#first = node.head.height === 0;
    this.time = Object.freeze({ atLeast() {}, now: o.clock });
    this.socket = new SharedSocket({ WebSocket: o.shared.socket.WebSocket, clock: o.clock, url: o.shared.socket.url });
    const signer = { get pub() { return o.me.pub; }, sign: (x) => o.me.sign(x) }; this.#link = connected({ WebSocket: this.socket.Shelf, codec, node: () => node, signer, timers: o.timers, url: o.shared.socket.url });
    const S = this.#link.shelf, noted = async (p) => { const r = await p, long = o.clock() - this.#answered; this.#answered = o.clock(); this.#everAnswered = true; if (Array.isArray(r?.line)) { this.shelf.now = r; this.players.began(r.up); this.players.refresh(); this.players.named(r.who); this.#meet(r.who); if (long > LIVE.away) this.#cutOff(r.line[0]); } return r; };
    this.shelf = { get: (h) => noted(S.get(h)), now: { line: [], number: -1 }, put: (c) => noted(S.put(c)), read: (part) => noted(this.socket.ready().then(() => S.read(part, this.players.here))), runs: true };
    this.players = new Players({ clock: o.clock, codec, crypto, genesis, make: (x) => o.shared.rooms({ ...x, WebSocket: this.socket.Players, me: o.me, url: o.shared.socket.url }), me: o.me, random: o.random, timers: o.timers,
      on: { chat: (from, text) => this.#chat(from, text), message: (from, text) => { this.#world?.player.keeper.take(from, text); }, mine: (since, transport) => this.#mine(since, transport) },
      state: () => { const f = node.last; return { coming: !LIVES.has(this.#world?.player.keeper.info.phase), copy: this.shelf.now.line[0]?.holders ?? [], head: { at: f.at, hash: f.hash, height: f.height }, holders: f.holders }; } });
    this.link = Object.freeze({ asks: (to) => this.players.asks(to), late: (to) => this.players.late(to), most: (to) => this.players.most(to), send: (to, text) => this.players.send(to, text) });
  }
  /** The relay names somebody whom this page was not told of: it asks who, and where he is heard. */
  #meet(who) {
    if (typeof who !== 'string' || this.#asking) return; const all = who.match(/.{8}/g) ?? []; if (all.every((x) => this.#met.has(x))) return;
    this.#asking = true; this.#link.shelf.who().then((list) => { this.#met = new Set(all); this.players.given(list); }).catch((e) => { this.lastError = e; }).finally(() => { this.#asking = false; });
  }
  #met = new Set(); #asking = false;
  get #now() { return this.#o.clock(); }
  get #second() { return Math.floor((this.#now - this.#node.params.t0) / 1000); }
  /** The driver waits for the shelf. (Asked each time: one that begins anew, when the land changed pages or the computer slept, says nothing of what was before.) */
  get #offline() { return this.#world?.player.keeper.info.phase === 'offline'; }
  get elsewhere() { return this.#mode === 'elsewhere'; }

  begin(world) {
    this.#world = world; this.#rooms().catch((e) => { this.lastError = e; this.#o.log?.(e); });
  }
  async #rooms() { const text = await this.#own.get('rooms'), P = this.players, make = P.open.bind(P); P.secret(typeof text === 'string' && /^[0-9a-f]{64}$/.test(text) ? text : null); await make(); if (P.kept !== null && P.kept !== text) await this.#own.put('rooms', P.kept).catch(() => {}); }
  stop() { this.players.close(); this.#link.close(); }

  // ---------------------------------------------------------------- what the player is told

  /** Said once, as a line of what happened. */
  #note(text) { this.#world.news(text); }
  told(e) {
    const W = this.#world;
    switch (e.type) {
      case 'waiting': this.#waiting = e.text; W.warn('waiting', this.hold ? '' : e.text); return;
      case 'broken': this.#note(e.text); return;
      case 'offline': this.second(); return;
      case 'live': {
        this.#waiting = ''; W.warn('waiting', ''); this.#from = null; this.#live = true;
        // (nothing holds the World back any more, whatever this computer's clock makes of the seconds of its blocks: #look asks only for whoever still comes)
        if (this.hold) { this.hold = false; W.show(); }
        // (only who opened the page, or comes to a World in which nobody is, is told how long it stood)
        const stood = this.#second - this.#node.last.at; if (e.with === 'nobody' && stood >= WAITS.stood && this.#slept) this.#note(`Everybody had left: the World stood still for ${inWords(stood)}, and goes on now.`); this.#slept = false; return;
      }
      // (said at once: a short way is over before the next second)
      case 'behind': this.#from = e.share; if (this.hold) this.second(); return;
      case 'back': this.#from = null; this.#slept = false; if (!(this.#first && !this.#live) && (e.seconds >= 60 || e.gone)) this.#note(e.text); return;
      case 'branch': if (e.gone || e.lost > 0 || e.blocks > 5) this.#note(e.text); return;
      // (who was never here from this browser missed nothing)
      case 'missed': this.#from = null; if (!(this.#first && !this.#live) && e.height > 0 && (e.gone || e.alone !== null || e.seconds > 0)) this.#note(`${e.text} What this page counts (kills, what was carried off) goes on from here: what happened in between is not in it.`); return;
      case 'clock': W.warn('clock', e.seconds === 0 ? '' : e.text); return;
      case 'unkept': W.warn('unkept', e.over ? '' : e.text); return;
      case 'order': if (e.what === 'lost' && e.answered) this.#note(e.text); return;
      default:
    }
  }
  /** Why the player has no land; '' when he has one. While nobody who holds one is here, whoever writes in their place has to wait for them at every block. */
  land(text) { this.#land = !SLOW.test(text) ? text : this.#world.player.keeper.info.heard.length === 0 ? 'Nobody who holds a land is here now, so the World goes on slowly until yours is there: that takes a minute or two.' : 'Your land is still being drawn: it takes a little longer than usual.'; return this.#land; }

  /** The relay answers after a time without it. The World went on without this page when the last copy is none of its chain's: then this page comes back as one that was closed does, and does not play on for a while beside the others. */
  #cutOff(last) { if (last !== undefined && this.#node.head.height > 0 && this.#node.hashAt(last.height) !== last.hash && LIVES.has(this.#world?.player.keeper.info.phase)) { const { keeper } = this.#world.player; this.#o.timers.setTimeout(() => keeper.wake(), 1); } }
  /** Does this page hold as many blocks above the last copy as there may be? */
  #full(i) { return i.phase === 'live' && i.above !== null && i.above >= KEEPERS.above; }
  /** Is the last copy that is kept one of this page's chain? */
  get #with() { const last = this.shelf.now.line[0]; return last === undefined || this.#node.hashAt(last.height) === last.hash || last.height > this.#node.head.height; }

  /** Once a second. */
  second() {
    const now = this.#now, W = this.#world, i = W.player.keeper.info, S = this.socket;
    if (S.open) this.#closed = null; else this.#closed ??= now;
    // a connection on which nothing comes any more though it was asked: given up, and opened again
    if (S.open && now - Math.max(S.heard, this.#answered) > WAITS.silent + 5000) S.drop();
    if (this.#mode === 'taking' && now - this.#since > WAITS.taking && this.players.up) this.#mode = 'mine';
    if (this.players.up || !S.open) this.#upAt = now;
    this.players.refresh(); this.#look(i, now);
    const gone = now - this.#answered > WAITS.silent || (this.#closed !== null && now - this.#closed >= WAITS.closed && this.#everAnswered), alone = !gone && S.open && this.#everAnswered && now - this.#upAt > WAITS.word && now - this.#since > 20000;
    const away = this.hold ? '' : this.#link.shelf.apart ? STRANGE : this.elsewhere ? (this.#offline || gone ? 'The place that joins the players does not answer: this page shows the World as it was when it last did, and tries again by itself.' : '')
      : this.#full(i) && this.#with ? 'The place that keeps the World has not taken yet what was played last: until it has, no order can be given.' : this.#offline ? 'The place that joins the players does not answer: the World waits for it, and no order can be given until it is back. This page tries again by itself.'
      : gone ? 'The place that joins the players does not answer. The World goes on here for some two minutes at most, without the others: what you order now may not stand. This page tries again by itself.'
      : i.unmet !== '' && i.phase === 'listening' ? UNMET[i.unmet] + ' No order can be given before that.'
      : i.unmet !== '' && i.phase === 'live' ? 'Others are in the World now, but this page does not hear them: what you order now may not stand. It tries again by itself.'
      : i.phase === 'listening' && this.#waiting === '' && this.#live ? 'This page is joining the others again: what you order waits until it has.'
      : i.phase === 'live' && !this.#with ? 'The others went on without this page: what you order now may not stand until it is with them again, within two minutes.'
      : alone ? 'This page reaches the place that keeps the World, but not the other players: what you order now may not stand. It tries again by itself.' : '';
    // (what lasted a moment is over without a word)
    if (this.#away === '' && away !== '') this.#awayFrom = now;
    if (this.#away !== '' && away === '' && now - this.#awayFrom >= WAITS.word && !this.elsewhere && !this.hold) this.#note('This page is with the World again: it goes on with whoever is there.');
    this.#away = away;
    const coming = this.hold ? this.#coming(i, gone) : '', e = { away, coming, elsewhere: this.elsewhere, land: this.hold || this.#node.last.holders.includes(this.#o.me.pub) ? '' : this.#land, others: i.phase === 'stopped' ? 0 : i.heard.length, share: this.hold ? this.#from : null, type: 'shared' }, text = JSON.stringify(e);
    if (text !== this.#said) { this.#said = text; W.tell(e); }
  }
  /** Is the page to show the World now? Not while blocks run by the hundred, nor before this node is at the last copy and has what the others have. */
  #look(i, now) {
    if (i.height !== this.#height) { this.#height = i.height; this.#grew = now; }
    const was = this.hold;
    if (i.phase === 'behind' && i.target - i.height > 60) this.hold = true;
    else if (this.hold && i.height > 0 && i.phase !== 'stopped') this.hold = !(LIVES.has(i.phase) || (i.above !== null && i.height >= (i.copy?.height ?? 0) && i.height >= i.target - 2 && (this.#second - i.at <= 6 || now - this.#grew >= WAITS.still)));
    if (was && !this.hold) this.#world.show();
  }
  #coming(i, gone) {
    const top = this.shelf.now.line[0];
    if (this.#link.shelf.apart) return STRANGE;
    if (this.#waiting !== '') return this.#waiting;
    if (gone || (!this.#everAnswered && this.#now - this.#since > 8000)) return 'The place that joins the players does not answer: this page waits for it and tries again by itself.';
    if (!this.#everAnswered || top === undefined) return 'Looking for the World…';
    if (this.#from !== null) return `Catching up with the World: ${Math.floor(100 * this.#from)}% of what was missed.`;
    const old = Math.max(0, this.#second - top.at), when = old < 180 ? 'people were in it just now' : `it was last kept ${inWords(old)} ago`;
    if (i.unmet !== '') return UNMET[i.unmet];
    if (i.above === null) return `The World is there (${when}). Taking it as it was last kept…`;
    return 'The World is here: asking who else is in it…';
  }

  // ---------------------------------------------------------------- chat

  /** Something the player says to who is there: '' or why not. */
  chat(text) {
    const line = cleanLine(text), now = this.#now; if (line === '') return '';
    if (this.elsewhere) return ELSEWHERE;
    if (!this.#node.last.holders.includes(this.#o.me.pub)) return 'Only who holds a land can speak here: you can once you have one.';
    if (now - this.#lastChat < CHAT.gap) return 'Slow down with the chat.';
    if (this.#away !== '' || !this.players.chat(line)) return 'Nobody can hear you now: this page does not reach the other players.';
    this.#lastChat = now; this.#line(this.#o.me.pub, line); if (this.#world.player.keeper.info.heard.length === 0) this.#note('No other land is played now, so nobody heard that but who may be watching the World.');
    return '';
  }
  #chat(from, text) {
    const now = this.#now, line = cleanLine(text), was = this.#heardChat.get(from) ?? { at: now, left: 5 }; was.left = Math.min(5, was.left + (now - was.at) / CHAT.gap); was.at = now; this.#heardChat.set(from, was); if (this.#heardChat.size > 256) this.#heardChat.delete(this.#heardChat.keys().next().value);
    if (line === '' || was.left < 1 || this.hold) return; was.left--; this.#line(from, line);
  }
  #line(from, text) { const name = this.#world.nameOf(from); if (name !== null) this.#world.say({ kind: 'chat', name, t: 'event', text }); }

  // ---------------------------------------------------------------- one key twice

  /** Another page of this key says that it has the land since then. The later one has it: who came, or asked for the land back, goes over whatever was there, once for each page (a clock may be behind the other's): when that one says a later time after that, its player asked for the land back. */
  #mine(since, transport) {
    this.#highest = Math.max(this.#highest, since); if (this.elsewhere) return;
    if (since < this.players.since || (since === this.players.since && transport < this.players.transport)) { if (this.#now - this.#insisted >= WAITS.insist) { this.#insisted = this.#now; this.players.insist(); } return; }
    if (this.#mode === 'taking' && !this.#against.has(transport) && this.#against.size < 2) { this.#against.add(transport); this.players.take(this.#highest + 1).catch((e) => { this.lastError = e; }); return; }
    this.#mode = 'elsewhere'; this.players.yield(); this.#world.halt(ELSEWHERE); this.second();
  }
  again() { if (!this.elsewhere) return; this.#mode = 'taking'; this.#since = this.#now; this.players.take(Math.max(this.#now, this.#highest + 1)).catch((e) => { this.lastError = e; }); this.#world.player.start(); this.second(); }
  /** Why something that is asked is not even tried, or ''. While this node may not write, what is there can still be looked at. */
  refusal({ args, tool }) { const i = this.#world.player.keeper.info; return this.elsewhere ? ELSEWHERE : this.#link.shelf.apart ? STRANGE + ' No order can be given.' : (this.#offline || this.#full(i) || (i.unmet !== '' && i.phase === 'listening')) && !(typeof tool === 'string' && (/^(get|list)_|^market_list$/.test(tool) || args?.dry_run === true)) ? (this.#offline ? 'The place that joins the players does not answer, and until it does' : i.phase === 'listening' ? 'This page does not hear yet those who are in the World, and until it does' : 'The place that keeps the World has not taken yet what was played last, and until it has') + ' no order can be given. Nothing was done: ask again when the World goes on.' : ''; }

  stats() { const i = this.#world.player.keeper.info; return { away: this.#away, connected: this.socket.open, elsewhere: this.elsewhere, joined: this.players.up, link: this.players.stats, others: i.heard.length, reached: this.players.reached, traffic: this.socket.stats }; }
}
