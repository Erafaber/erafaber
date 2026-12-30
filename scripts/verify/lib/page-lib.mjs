// What scenarios/browser.mjs, site.mjs and helper.mjs share: the World of scripts/dev-host.mjs --test behind one player's page, looked at from outside the browser (a node with the founder's key, or the blocks that the browser itself keeps,
// run again in Node), and the clicks that the three make on the page.
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { orderSigText } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { MemoryStorage, Node } from '../../../blockchain/src/node.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { pinned } from '../../../blockchain/tab/pin.js';
import { LivePage } from '../../../blockchain/test/shared-live.js';
import { TAB_DB, TAB_TEXTS } from '../../../client/site.js';
import { sleep } from './check.mjs';
import { closePanel, isVisible, landOf, met, pickUnit, putOff, treeInView, until, visible } from './chain-tab-browser.mjs';
import { pinOf } from './chain-site-lib.mjs';

/** The work that dev-host.mjs --test asks for a stamp. */
const BITS = 8;
/** The buttons that open a panel. */
export const PANEL_BUTTONS = ['btn-next-steps', 'btn-craft', 'btn-recruit', 'btn-stations', 'btn-market', 'btn-connect-ai', 'btn-help'];
export const lists = () => ({ csp: [], outside: [], problems: [], sockets: [] });
/** Asks until fn() gives something, `ms` at most: that, or the last it gave. */
export async function wait(fn, ms) { const till = Date.now() + ms; for (;;) { const x = await fn(); if (x || Date.now() > till) return x; await sleep(100); } }

// ---------------------------------------------------------------- the World, from outside the browser

/** The orders of a node's blocks that `want` takes, oldest first (one that a full block turned away is there too, and its page signs another): {by, done: applied, ending: [ending, reason] of its receipt, entry, height, input, program, seq, signed: by that key, checked here}. */
export async function ordersIn(node, want = () => true) {
  const out = [];
  for (let height = node.head.height; height > 0; height--) {
    const text = await node.block(height); if (text === undefined) break; const b = parseCanon(text);
    for (const [i, o] of [...b.orders.entries()].reverse()) {
      if (o.kind !== 'call') continue; const x = { by: o.signer, done: b.receipts[i].ending === 0, ending: [b.receipts[i].ending, b.receipts[i].reason], entry: o.entry, height, input: JSON.parse(o.input), program: o.program, seq: o.seq };
      if (want(x)) out.unshift({ ...x, signed: await ed25519.verify(o.signer, o.sig, orderSigText(o, node.genesisHash)) });
    }
  }
  return out;
}
/** A gather order of `by` for this unit and node. */
export const gathers = ({ by, tree, unit }) => (o) => o.by === by && o.entry === 'order' && o.input.order?.type === 'gather' && canon(o.input).includes(JSON.stringify(tree)) && o.input.units.includes(unit);

/**
 * A node of the host's World outside the browser: it runs every block itself, holds no land and writes nothing. It comes once a land is held: before that whoever is there may write (blockchain/src/limits.js KEEPERS.nobody), and two who begin a
 * World beside each other give the first player a land each, one of which goes.
 */
export class Outside {
  static async beside(h, page) {
    if (!await wait(async () => (await page.evaluate(() => window.__game.local?.stats()))?.holders > 0, 90000)) throw new Error('nobody holds a land');
    const pin = pinOf(h), o = new Outside(); o.page = await LivePage.make({ bits: BITS, data: worldData(pin.build), name: 'outside', pin, url: h.url.replace('http', 'ws') + 'relay' });
    await o.page.open(); o.page.world.leave();   // nobody's page: it asks for no land
    return o;
  }
  get node() { return this.page.node; }
  get world() { return this.page.world.player.seat.page.world; }
  /** What it knows of the land of `pub`: {goods, name, nodes, parts, plot, units}, or null. */
  land(pub) { const V = this.world, plot = [...V.owners].find(([, who]) => who === pub)?.[0]; return plot === undefined ? null : { goods: V.goods(plot), name: this.page.nameOf(pub), parts: V.parts(plot), plot, units: V.units(plot) }; }
  /** The land that the page shows, once this node has it too: {id, plotId, ...} of the page, or null. */
  settled(page, ms) { return wait(async () => { const me = await landOf(page); return me && this.land(me.id)?.plot === me.plotId ? me : null; }, ms); }
  /** The first order that `want` takes, waited for. */
  async order(want, ms) { return (await wait(async () => (await ordersIn(this.node, want))[0], ms)) ?? null; }
  close() { this.page.close(); }
}

// ---------------------------------------------------------------- the World, as the browser keeps it

/** Every text that this browser keeps of Worlds: [[name, text]]. */
export const textsOf = (page) => page.evaluate(async ([db, store]) => {
  const d = await new Promise((done, fail) => { const q = indexedDB.open(db); q.onsuccess = () => done(q.result); q.onerror = () => fail(q.error); }), s = d.transaction(store).objectStore(store), all = (q) => new Promise((done, fail) => { q.onsuccess = () => done(q.result); q.onerror = () => fail(q.error); });
  const [names, texts] = await Promise.all([all(s.getAllKeys()), all(s.getAll())]); d.close(); return names.map((n, i) => [n, texts[i]]);
}, [TAB_DB, TAB_TEXTS]);
/** The node that these texts are, opened in Node from the oldest state among them: every block after it is run again, its signatures, orders and state checked. from: the height of that state; refused: whether a block was. */
export async function rerun(texts, pin) {
  const of = `shared/${pin.genesis}/node/`, storage = new MemoryStorage(); for (const [name, text] of texts) if (name.startsWith(of)) await storage.put(name.slice(of.length), text);
  const chain = parseCanon(await storage.get('chain')), oldest = [...chain.points].sort((a, b) => a.height - b.height)[0]; await storage.put('chain', canon({ ...chain, points: [oldest] }));
  const node = await Node.load({ clock: () => Date.now(), crypto: ed25519, genesis: pinned(pin, worldData(pin.build)).genesis, storage });
  return { from: oldest.height, node, refused: !!node.stats.damaged || node.stats.refused > 0 };
}

// ---------------------------------------------------------------- the page

/** How far the page looks from the stockpile of its player's land. */
export const lookingOff = (page) => page.evaluate(() => { const g = window.__game, pile = g.lands.stockpileWorld(g.me.plotId), at = g.w3d.camGoal; return pile === null ? null : Math.round(Math.hypot(at.x - pile.x, at.z - pile.z)); });

/** An own settler chosen by a click, and a tree of the land right-clicked. → {tree, unit}, once the page shows him gathering there; else what was missing. A click is made again when it met something else, or when the page answered it in words that the land is still being prepared: one that met the settler or the tree and did nothing is the end. */
export async function gatherByClicks(page, ms, chosen = async () => {}) {
  let last = 'nothing was tried'; const mine = () => page.evaluate(() => [...window.__game.units.latest.units.values()].filter((u) => u.ownerId === window.__game.me.id && u.kind === 'settler').map((u) => u.id));
  await wait(async () => (await mine()).length > 0, 15000);   // (a land just given is there some seconds before its people)
  for (let i = 0; i < 4; i++) {
    const ids = await mine(), unit = ids[i % ids.length]; if (unit === undefined) return { missing: 'no settler' };
    if (!await pickUnit(page, unit)) { const m = await met(page); last = { met: m, notSelected: unit, of: ids }; if (m?.meant?.id === unit) break; continue; }
    await chosen(); const tree = await treeInView(page); if (tree === null) { last = 'no tree in view'; await page.keyboard.press('Escape'); await sleep(300); continue; }
    const before = await page.evaluate(() => window.__log.length); await page.mouse.click(tree.sx, tree.sy, { button: 'right' });
    if (await until(page, ([id, node]) => { const o = window.__game.units.latest.units.get(id)?.order; return o?.type === 'gather' && o.nodeId === node; }, [unit, tree.id], ms)) return { tree: tree.id, unit };
    last = await page.evaluate(([unit, tree, before]) => ({ met: window.__met, order: window.__game.units.latest.units.get(unit)?.order ?? null, said: window.__log.slice(before).filter((l) => l.k === 'error').map((l) => l.m).slice(-3), tree, unit }), [unit, tree.id, before]); if (last.met?.meant?.id === tree.id && !await putOff(page, last.met)) break; await page.keyboard.press('Escape');
  }
  return { missing: last };
}
/** Opens the panel of a button. → its text, or null when none opened. */
export async function openPanel(page, button) { await visible(page, button).click(); return await isVisible(page, 'panel', 3000) ? visible(page, 'panel').first().innerText() : null; }
/** Closes it by Escape. → panels still open */
export async function shutPanel(page) { await closePanel(page); return visible(page, 'panel').count(); }
