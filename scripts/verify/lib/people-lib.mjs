// What scenarios/one-world.mjs and scenarios/ai-world.mjs share: the site and its relay on the Worker's local engine, whose World's first copy is brought when the scenario says so; a node outside every browser that runs each block itself and says what is in it;
// what a page shows of the World; and every word it put before its player.
import net from 'node:net';
import path from 'node:path';
import { bring } from '../../../blockchain/relay/found.mjs';
import { codec } from '../../../blockchain/relay/codec-node.js';
import { parseCanon } from '../../../blockchain/src/canon.js';
import { orderSigText } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { openWorld } from '../../../blockchain/tab/world.js';
import { LivePage } from '../../../blockchain/test/shared-live.js';
import { startCloudDev } from '../../../cloud/dev.mjs';
import { worldIn } from '../../dev-host.mjs';
import { sleep } from './check.mjs';
import { Person } from './chain-world-lib.mjs';

/** Until fn() is true, looked at every 50 ms: its value, or null after `ms`. */
export async function until(fn, ms) { const from = Date.now(); for (;;) { const x = await fn(); if (x) return x; if (Date.now() - from > ms) return null; await sleep(50); } }

// ---------------------------------------------------------------- the World's host

/** The Worker with the site of a World for tests in `dir`, as it is right after it was published: its relay holds no copy of the World until bring(). */
export async function worker(dir) {
  const { genesis, pin, signer } = await worldIn(dir, 'test'), dev = await startCloudDev({ siteDir: path.join(dir, 'site'), state: path.join(dir, 'state'), buildArgs: ['--world', path.join(dir, 'world.json'), '--test'] }), relay = `ws://127.0.0.1:${dev.port}/relay`, ways = [];
  return {
    pin, relay, bring: () => bring({ genesis, signer, url: relay }), close: async () => { for (const w of ways) await w.close(); await dev.close(); },
    /** A player with a browser, a key and an address of his own; words: every text his pages show him (heard()). */
    async person({ all, name, tmp }) {
      const way = await line(dev.port, '127.0.2.' + (ways.length + 1)); ways.push(way); const p = await Person.make({ all, dir: path.join(tmp, 'profile-' + ways.length), name, origins: [way.url], url: way.url });
      p.words = []; p.line = way; await p.context.exposeFunction('__heard', (id, text) => { p.words.push([id, text]); }); await p.context.addInitScript(heard); return p;
    },
  };
}
/** A player's own line to the server on port `to`, page and relay, which comes there from `address`. thin: {after: characters from the relay after which each piece takes `late` ms on its way, both ways} or null; came: the characters that the relay has sent on it since thin was set. */
async function line(to, address) {
  const open = new Set(), l = { came: 0, thin: null }, pass = (a, b, came) => { let due = 0; const on = (fn) => { due = Math.max(due, Date.now() + (l.thin !== null && l.came > l.thin.after ? l.thin.late : 0)); if (due <= Date.now()) fn(); else setTimeout(fn, due - Date.now()); }; a.on('data', (d) => { on(() => { if (!b.destroyed) b.write(d); }); came(d); }); a.on('close', () => on(() => b.destroy())); a.on('error', () => a.destroy()); open.add(a); a.on('close', () => open.delete(a)); };
  const server = net.createServer((a) => { const b = net.connect({ host: '127.0.0.1', localAddress: address, port: to }); let relay = null; pass(a, b, (d) => { relay ??= d.toString('latin1', 0, 11) === 'GET /relay '; }); pass(b, a, (d) => { if (relay) { l.came += d.length; l.seen?.(d.length); } }); }); await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return Object.assign(l, { close: () => new Promise((done) => { server.close(() => done()); for (const s of open) s.destroy(); }), url: `http://127.0.0.1:${server.address().port}/` });
}
/** Before the page's own scripts: every text that the elements in which it speaks to its player ever hold, as they were drawn. */
function heard() {
  const IDS = ['login-error', 'login-facts-list', 'login-progress', 'tab-watching', 'tab-warn', 'tab-note-text', 'shared-away', 'shared-others', 'chain-info', 'chat-log', 'toasts', 'conn', 'help-intro'], last = new Map();
  const look = () => { for (const id of IDS) { const e = document.getElementById(id); if (!e || e.closest('.hidden')) continue; const text = id === 'login-progress' ? String(e.value) : e.innerText.trim(); if (text !== '' && last.get(id) !== text) { last.set(id, text); window.__heard(id, text); } } };
  document.addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document.body, { attributes: true, characterData: true, childList: true, subtree: true }); look(); });
}

// ---------------------------------------------------------------- a node outside the browsers

/** One who only looks: the page's own modules in Node, without a land and without a page. It runs every block it is given, so it takes none whose orders, signatures or state are not right. blocks: height -> {at, author, hash, height, met: when it had it (ms), orders, prev, state}. */
export class Outside {
  blocks = new Map(); errors = []; #world = null; #timer = null; #busy = false;
  async open({ pin, relay }) {
    const { data, rooms, signer, storage } = await LivePage.make({ data: worldData(pin.build), pin, url: relay });
    this.#world = await openWorld({ clock: () => Date.now(), codec, data, log: (e) => this.errors.push(String(e?.message ?? e)), me: { pub: signer.pub, sign: (t) => signer.sign(t) }, post() {}, random: Math.random, seed: () => { throw new Error('no World is made here'); },
      shared: { pin, rooms, socket: { WebSocket: globalThis.WebSocket, url: relay } }, stopwatch: () => performance.now(), storage, tell() {}, timers: { clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms) } });
    this.#world.player.watch(); this.#timer = setInterval(() => { this.#look().catch((e) => this.errors.push(String(e?.message ?? e))); }, 50); return this;
  }
  close() { clearInterval(this.#timer); this.#world?.stop(); }
  get #node() { return this.#world.node; }
  get height() { return this.#node.head.height; }
  get live() { return this.info.phase === 'watching'; }
  get info() { return this.#world.player.keeper.info; }
  /** Who wrote the last block, and how many blocks his term still has. */
  get writer() { return this.#node.last.author; }
  get left() { const { height, turns } = this.#node.last; return turns === null ? 0 : KEEPERS.term - (height + 1 - turns.first); }
  /** The last copy that the relay keeps: its height, or 0. */
  get copy() { return this.info.copy?.height ?? 0; }
  get wrong() { return [...this.errors, ...[this.#world.lastError, this.#world.player.lastError].filter(Boolean).map(String)]; }
  /** What the World as this node computed it says of a player: his land, or null. */
  land(pub) { const V = this.#world.player.seat?.page.world, plot = V === undefined ? undefined : [...V.owners].find(([, who]) => who === pub)?.[0]; return plot === undefined ? null : { parts: V.parts(plot), plot, stations: V.stations(plot), stock: V.goods(plot), units: V.units(plot) }; }
  async #look() {
    if (this.#busy) return; this.#busy = true;
    try {
      const N = this.#node; for (let h = N.head.height; h > 0; h--) { const hash = N.hashAt(h); if (hash === undefined || this.blocks.get(h)?.hash === hash) break; const t = await N.block(h); if (t === undefined) break; const { at, author, orders, prev, state } = parseCanon(t); this.blocks.set(h, { at, author, hash, height: h, met: Date.now(), orders, prev, state }); }
    } finally { this.#busy = false; }
  }
  /** The blocks after `from`, in order. */
  after(from) { return [...this.blocks.values()].filter((b) => b.height > from).sort((a, b) => a.height - b.height); }
  /** The orders that `pub` signed in the blocks after `from`, but those his land gives by itself: [{author, entry, height, input, program, seq, signed: does his signature hold}]. */
  async orders(pub, from = 0, entries = null) {
    const out = []; for (const b of this.after(from)) for (const o of b.orders) if (o.signer === pub && (entries === null ? !OWN.has(o.entry) : entries.includes(o.entry))) out.push({ author: b.author, entry: o.entry, height: b.height, input: o.input, program: o.program, raw: o, seq: o.seq, signed: await ed25519.verify(o.signer, o.sig, orderSigText(o, this.#node.genesisHash)) });
    return out;
  }
}
/** What a land asks for by itself (blockchain/tab/player.js). */
const OWN = new Set(['again', 'collapse', 'take', 'turn']);

// ---------------------------------------------------------------- what a page shows, and what it keeps

/** The land without what goes on by itself (stock, units, height). */
export const whole = ({ genesis, id, parts, plotId, stations }) => ({ genesis, id, parts, plotId, stations });
/** Heights and hashes of the blocks that this browser keeps of the World, as their names in its database say: Map(height -> hash). */
export const kept = async (page) => new Map((await page.evaluate(() => new Promise((done, fail) => { const q = indexedDB.open('erafaber-tab'); q.onerror = () => fail(q.error); q.onsuccess = () => { const k = q.result.transaction('texts').objectStore('texts').getAllKeys(); k.onsuccess = () => { q.result.close(); done(k.result); }; k.onerror = () => fail(k.error); }; })))
  .map((name) => /\/node\/block\/(\d+)-([0-9a-f]{64})-/.exec(name)).filter(Boolean).map((x) => [Number(x[1]), x[2]]).sort((a, b) => a[0] - b[0]));
/** Words of the machinery that no player is to read: a block by its number, a branch, a keeper, a public relay's protocol. */
export const MACHINERY = /\bblocks?\s+(\d+|N)\b|\bbranch(es)?\b|\bkeepers?\b|\bnostr\b|\bIP address/i;
/** A unit of another land, as this page draws it frame by frame for `ms`: [[ms, x, z], ...]. */
export const drawn = (page, id, ms) => page.evaluate(([id, ms]) => new Promise((done) => { const from = performance.now(), out = [], look = () => { const v = window.__game.units.units.get(id), at = performance.now() - from; if (v?.bx !== undefined) out.push([at, v.bx, v.bz]); if (at < ms) window.__raf(look); else done(out); }; look(); }), [id, ms]);
