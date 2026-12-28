// THE WORLD IN THE TAB (blockchain/CONTRACT.md, "Row 12c4"): a World of the chain that one browser alone keeps, whole: made or opened again, its blocks written by the driver, its player's seat, the claim of a land, the
// messages of the page and the answers to it. Plain ES module: no DOM, no worker, nothing of the game (sim/, client/, server/, helper/). The clock, the timers, chance, the storage, the key and the way to speak are handed in, so
// Node's tests run all of it in simulated time.
//
//   const world = await openWorld({ me, data, storage, clock, timers, random, seed, post, tell })
//     me        {pub, sign(text) -> Promise<sig>}: the player's key, founder of the World
//     data      {charter, num, texts, lands}: what blockchain/tab/build.mjs puts beside the modules. lands: numbers of a claim other than the World's (a build for tests)
//     storage   {get, put, delete, list(prefix)} (store.js): put resolves when what it wrote is safe
//     clock     () -> ms since 1970; timers {setTimeout, clearTimeout}; random () -> [0, 1); seed () -> 64 hexadecimal digits, of a World that is made; stopwatch () -> ms that only ever grow, whatever is done to the clock (clock.js)
//     post      (message): one of SPEC.md for the page that joined
//     tell      (event): {type: 'making', height, of} while the World is being made; {type: 'made'}; {type: 'aside', why, text}: the one kept before could not go on, a new one began; {type: 'warn', text}: what the player must
//               do something about, '' when it is over
//   world.join(name)      a page comes: welcome, state, chain, and from then on what every block changed. Who holds no land watches, and a land is claimed under that name as soon as one can be had
//   world.leave()         it goes; the World goes on
//   world.take(message)   a command or a tool of SPEC.md, of the page that joined
//   world.stats()         figures: height, hash, seconds, what a block takes
//   world.stop()          nothing is written any more
//
// NOTHING THE PLAYER SAW IS LOST. The node stores a block before its head moves, and only then says what is in it (src/node.js listen): every message and every answer comes from there. What the page counted (page.memory) is stored
// before what was counted is shown. So whoever opens the World again, after whatever end, finds at least what he was told; an order he had no answer to may stand in a block or wait (src/keeper.js keeps it) or be gone, once at most.
// A call of several orders is stored before the first of them is signed (player.js), and goes on when the World is opened again: it ends whole, or is refused in words that the player is told.
import { canon } from '../src/canon.js';
import { chainParams, genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { KEEPERS, LIVE } from '../src/limits.js';
import { Node } from '../src/node.js';
import { inWords } from '../src/keeper.js';
import { watched } from '../src/past.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { cleanName } from '../game/orders.js';
import { terrainText, worldGenesis } from '../game/world-genesis.js';
import { WorldClock } from './clock.js';
import { Playback } from './playback.js';
import { Player } from './player.js';
import { TabShelf, parsed, readRecord, under } from './store.js';

/** The blocks in which a World is made (game/README.md, "A World makes itself"). */
const MAKING = 5;
/** Seconds after which a call is answered though it goes on: a call that takes a piece a block has no end of its own, and whoever asked (the page, the AI's helper: 60 s) waits no longer than that. */
export const MOST = 45;
const LONG = `This takes longer than ${MOST} s and is still being done, a part of it in each block: what is left of it may still be applied. Look at get_land in a while to see what stands, and do not ask for it again before that.`;
/** For so long after it was opened the player is told that this computer's clock stood before the World's then. */
const LAG = 60000;
/** A link that reaches nobody: the driver does not listen for others (src/keeper.js). */
export const NOBODY = Object.freeze({ nobody: true, send() {} });

const WHY = Object.freeze({
  part: 'The last part of what this browser had saved of your World cannot be read: the World goes on from a little earlier.',
  programs: 'The World you had in this browser was made by an earlier version of the game and cannot go on in this one. It was put aside, not deleted, and a new World begins.',
  record: 'What this browser had saved of your World cannot be read. It was put aside, not deleted, and a new World begins.',
  unreadable: 'What this browser had saved of your World cannot be read. It was put aside, not deleted, and a new World begins.',
});

/** The World's programs by name, as game/lands.js takes them, and its genesis. */
function begins({ data, founder, seed, t0 }) {
  const { charter, num, texts } = data, lands = { ...LAND_NUMBERS, ...data.lands };
  return { genesis: worldGenesis({ charter, founder, lands, num, seed, t0, texts }), texts: { ...texts, terrain: terrainText({ lands, num, seed, text: texts.terrain }) } };
}

export async function openWorld(o) {
  const storage = watched(o.storage), { me, crypto = ed25519 } = o, { pub } = me, record = await readRecord(storage, pub), aside = [...record.aside], time = new WorldClock(o), put = (n) => under(storage, `of/${pub}/${n}/`), common = { clock: time.now, crypto, signer: me };
  let kept = null, why = aside.length > 0 && record.n === null ? 'record' : null, n = record.n;
  if (n !== null) {
    const own = put(n);
    try {
      const was = parsed(await own.get('genesis') ?? ''), b = begins({ data: o.data, founder: pub, seed: was.seed, t0: was.genesis.t0 });
      if (canon(b.genesis) !== canon(was.genesis)) why = 'programs';
      else kept = { ...b, node: await Node.load({ ...common, genesis: b.genesis, storage: under(own, 'node/') }), own };
    } catch (e) {
      // a storage that does not answer says nothing of the World in it: that is tried again, and nothing is put aside
      if (e?.storage === true) throw e;
      why = 'unreadable'; o.log?.(e);
    }
    if (kept === null) aside.push({ at: o.clock(), n, why });
  }
  if (kept === null) {
    // what a making that was cut short left behind under the next number goes; then the genesis, then the record that names it
    n = Math.max(record.next ?? 1, ...aside.map((x) => x.n + 1)); const own = put(n), seed = o.seed(), b = begins({ data: o.data, founder: pub, seed, t0: time.now() });
    for (const name of await own.list('')) await own.delete(name);
    await own.put('genesis', JSON.stringify({ genesis: b.genesis, seed })); await storage.put('world/' + pub, JSON.stringify({ aside, n }));
    kept = { ...b, node: await Node.create({ ...common, genesis: b.genesis, storage: under(own, 'node/') }), own };
  }
  const world = new TabWorld(o, kept, crypto, time); await world.begin();
  if (why === null && kept.node.stats.damaged) why = 'part';
  if (why !== null) world.tell({ type: 'aside', text: WHY[why], why });
  return world;
}

export class TabWorld {
  #o; #own; #me; #player; #play; #timers; #time; #opened; #lagged = false; #news = []; #out = Promise.resolve(); #timer = null; #kept = ''; #name = ''; #asked = ''; #memory;
  #joined = false; #calls = new Map(); #ids = 0; #claim = null; #said = ''; #warnings = new Map(); #warned = ''; #stopwatch; #took = { block: [], page: [] };
  constructor(o, { genesis, node, own, texts }, crypto, time) {
    this.#o = o; this.#own = own; this.#me = o.me; this.#time = time; this.clock = time.now; this.#timers = o.timers; this.#stopwatch = o.stopwatch; this.#opened = o.stopwatch(); this.node = node; this.genesis = genesis; this.texts = texts;
    this.#play = new Playback({ clock: o.stopwatch, post: (m) => { if (this.#joined) o.post(m); }, timers: o.timers });
    this.shelf = new TabShelf({ on: { chain: genesisHash(genesis), crypto, params: chainParams(genesis) }, second: () => this.second, storage: own });
    this.link = o.link?.(this) ?? NOBODY;
    // what a block takes this computer, with its storage
    const author = node.author.bind(node); node.author = async (x) => { const from = this.#stopwatch(), r = await author(x); if (r.ok) this.#lasted('block', from); return r; };
  }
  get second() { return Math.floor((this.clock() - this.node.params.t0) / 1000); }
  /** Seconds by which this computer's clock stands before the World's last block. */
  get #lag() { return this.node.last.at - Math.floor((this.#o.clock() - this.node.params.t0) / 1000); }
  get player() { return this.#player; }
  #lasted(what, from) { const list = this.#took[what]; list.push(this.#stopwatch() - from); if (list.length > 600) list.shift(); }
  tell(e) { this.#o.tell?.(e); }

  async begin() {
    const { node } = this, text = await this.#own.get('memory'), memory = (text === undefined ? null : parsed(text)) ?? {};
    this.#kept = text ?? ''; this.#memory = memory.page ?? null; this.#asked = typeof memory.name === 'string' ? memory.name : '';
    await this.shelf.open();
    this.#lagged = this.#lag > LIVE.lead;
    // a World played while this computer's clock ran ahead goes on from its own last second, and does not wait until the clock is there
    this.#time.atLeast(node.params.t0 + 1000 * Math.max(node.last.at, this.shelf.now.line[0]?.at ?? 0));
    if (this.shelf.now.line.length === 0) await this.#fill();
    const calls = parsed(await this.#own.get('calls') ?? '');
    this.#player = new Player({
      calls: Array.isArray(calls) ? calls : [], clock: this.clock, keep: (text) => this.#own.put('calls', text), link: this.link, me: this.#me, memory: this.#memory, node, random: this.#o.random, shelf: this.shelf, storage: under(this.#own, 'node/'), texts: this.texts, timers: this.#timers,
      on: { answered: (list) => this.#answered(list), made: () => { this.tell({ type: 'made' }); this.#welcome(); this.#want(); }, said: (what) => this.#saw(what), told: (e) => this.#told(e) },
    });
    if (this.#player.seat === null) this.#making();
    this.#player.start(); this.#tick();
  }
  /** A shelf that is lost beside a node that is whole gets the node's last point again; without it nobody could write on (src/keeper.js mayWrite). */
  async #fill() {
    const { node } = this, { height } = node.head, at = height - (height % KEEPERS.point);
    if (at === 0) return;
    await node.mark(at); const copy = await node.copy(at); if (copy !== null) await this.shelf.put(copy);
  }
  #making() { this.tell({ height: Math.min(MAKING, this.node.head.height), of: MAKING, type: 'making' }); }
  /** Once a second: who waits too long, a clock that stands before the World's. */
  #tick() {
    this.#timer = this.#timers.setTimeout(() => {
      const now = this.clock(), lag = this.#lag;
      if (this.#player.seat === null) this.#making();
      this.#player.second();
      for (const [id, c] of this.#calls) if (c.tool !== undefined && now - c.at >= 1000 * MOST) { this.#calls.delete(id); this.#say({ error: LONG, id: c.tool, ok: false, t: 'toolResult' }); }
      this.#warn('back', this.#lagged && lag > LIVE.lead && this.#stopwatch() - this.#opened < LAG ? `This computer's clock is ${inWords(lag)} behind the World's: it is wrong now, or it ran ahead when you last played. The World goes on all the same. If the clock is wrong, set it right.` : '');
      this.#want(); this.#tick();
    }, 1000);
  }
  stop() { if (this.#timer !== null) this.#timers.clearTimeout(this.#timer); this.#timer = null; this.#play.stop(); this.#player.stop(); }

  // ---------------------------------------------------------------- what the player is told of this computer

  /** What the driver tells that asks something of the player, in his words; the rest is no matter of his: that nobody else is here he knows, and what becomes of an order its answer says. */
  #told(e) {
    if (e.type === 'clock') this.#warn('clock', e.seconds === 0 ? '' : `This computer's clock is ${inWords(Math.abs(e.seconds))} ${e.seconds > 0 ? 'behind' : 'ahead of'} the World's. Set it right.`);
    if (e.type === 'trouble') this.#warn('trouble', e.over ? '' : e.error?.name === 'QuotaExceededError' ? 'This browser has no room left to save the World. Free some space on this computer: the World waits until it can be saved.' : `This browser cannot save the World now (${e.error?.message ?? e.error}). It tries again; if this stays, free some space on this computer or open the page anew.`);
    if (e.type === 'offline') this.#warn('offline', e.over ? '' : 'This browser cannot save the World now, so the World stands still. Free some space on this computer or open the page anew.');
    this.last = e; this.#o.watch?.(e);
  }
  #warn(what, text) { if (text === '') this.#warnings.delete(what); else this.#warnings.set(what, text); const [now = ''] = this.#warnings.values(); if (now !== this.#warned) { this.#warned = now; this.tell({ text: now, type: 'warn' }); } }

  // ---------------------------------------------------------------- the page

  /** The page's messages, in their order, each after what was counted for it is stored. */
  #then(fn) { this.#out = this.#out.then(() => this.#remember()).then(fn).catch((e) => { this.lastError = e; }); }
  async #remember() {
    const seat = this.#player.seat, text = JSON.stringify({ name: this.#asked, page: seat === null ? this.#memory : seat.page.memory });
    if (text === this.#kept) return;
    try { await this.#own.put('memory', text); this.#kept = text; } catch { /* what is counted holds nothing up: it is written with the next block, and the driver says when the storage fails */ }
  }
  #say(m) { this.#then(() => { if (this.#joined) this.#o.post(m); }); }
  /** Who has no land is told that he watches (SPEC.md, `welcome`). */
  #shown(m) { return m.t === 'welcome' && m.you.plotId === null ? { ...m, you: { ...m.you, watching: true } } : m; }
  #saw({ states, messages }) { const from = this.#stopwatch(), list = messages.map((m) => this.#shown(m)); this.#then(() => this.#play.block(states, list)); this.#lasted('page', from); this.#want(); }
  #welcome() { if (!this.#joined || this.#player.seat === null) return; const list = this.#player.open().map((m) => this.#shown(m)); this.#then(() => this.#play.block([], list)); }

  join(name) {
    this.#name = cleanName(name) || 'Player'; this.#joined = true; this.#calls.clear(); this.#said = ''; this.#welcome(); this.#tellNews();
    this.#want();
  }
  leave() { this.#joined = false; this.#calls.clear(); this.#play.stop(); }

  take(m) {
    if (m.t !== 'tool') { const { tool, ...what } = m; this.#call(what, {}); return; }
    const id = (typeof m.id === 'string' && m.id.length <= 64) || Number.isFinite(m.id) ? m.id : null;
    this.#call({ args: m.args, tool: m.name }, { tool: id });
  }
  #call(what, whose) {
    if (this.#player.seat === null) { this.#answer(whose, { error: 'The World is still being made: nothing was done. Ask again in a few seconds.', ok: false }); return; }
    const id = ++this.#ids; this.#calls.set(id, { at: this.clock(), ...whose }); this.#player.call(id, what);
  }
  #answered(list) {
    for (const { id, ...a } of list) {
      if (typeof id === 'string') { this.#news.push(a.ok ? `What was asked before this page was closed is done now: ${a.result.text}.` : `What was asked before this page was closed was not finished. ${a.error.replace(/ \(ids: [^)]*\)/, '')}`); this.#tellNews(); continue; }
      const c = this.#calls.get(id); this.#calls.delete(id);
      if (id === this.#claim) this.#claimed(a); else if (c !== undefined) this.#answer(c, a);
    }
  }
  /** What became of the calls the page was closed on (player.js): nobody waits for their answers any more, so the player is told. */
  #tellNews() { if (this.#joined) for (const text of this.#news.splice(0)) this.#say({ kind: 'notice', playerId: this.#me.pub, t: 'event', text }); }
  /** A tool is answered; a command says only what was wrong with it, for the page shows the rest (SPEC.md, `error`). */
  #answer(c, a) { if (c.tool !== undefined) this.#say({ id: c.tool, t: 'toolResult', ...a }); else if (!a.ok) this.#say({ message: a.error, t: 'error' }); }

  // ---------------------------------------------------------------- the land

  /** Who joined and holds no land claims one, again until he has it; who joined under another name than last time takes that. */
  #want() {
    const seat = this.#player.seat;
    if (!this.#joined || seat === null || this.#claim !== null || this.#player.keeper.info.phase !== 'live') return;
    if (seat.page.plot !== null && (this.#asked === this.#name || !seat.page.world.reader.begun(seat.page.plot))) return;
    this.#asked = this.#name; this.#claim = ++this.#ids; this.#player.call(this.#claim, { name: this.#name, t: 'join' });
  }
  #claimed(a) {
    this.#claim = null;
    if (a.ok || a.error === this.#said) return;
    this.#said = a.error;
    // (the World opens within the blocks in which it is made: nothing to say of that)
    if (!/^The World is not open yet/.test(a.error)) this.#say({ kind: 'notice', playerId: this.#me.pub, t: 'event', text: this.#player.seat.page.plot === null ? `No land for you yet: ${a.error}` : `Your name was not changed: ${a.error}` });
  }

  stats() {
    const f = this.node.last, of = (list) => { const s = [...list].sort((a, b) => a - b); return s.length === 0 ? null : { blocks: s.length, median: s[s.length >> 1], most: s[s.length - 1], p95: s[Math.floor(0.95 * (s.length - 1))] }; };
    return { at: f.at, block: of(this.#took.block), copy: this.shelf.now.line[0]?.height ?? null, genesis: this.node.genesisHash, hash: f.hash, height: f.height, holders: f.holders.length, last: this.last ?? null, page: of(this.#took.page), phase: this.#player.keeper.info.phase, plot: this.#player.seat?.page.plot ?? null, second: this.second, waiting: this.#calls.size, wrong: String(this.lastError ?? this.#player.lastError ?? this.#player.seat?.lastError ?? '') || null };
  }
}
