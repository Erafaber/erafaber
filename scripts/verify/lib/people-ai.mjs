// What scenarios/ai-world.mjs uses beside people-lib.mjs: what the World's rules answer to a call, worked out without a page, a relay or a helper; and the link between a page and its player's AI: pairing by code, the ports that the page tries, the frames between them, and what the toolbar says of the AI.
import { UNTRUSTED } from '../../../blockchain/game/rules.js';
import { Table } from '../../../blockchain/test/lands-seat.js';
import { madeWorld } from '../../../blockchain/test/lands-terrain.js';
import { RANGE, otherCode, recordSealed, scanSettled, spawnHelper } from './ai-helper.mjs';
import { closePanel, isVisible, until, visible } from './chain-tab-browser.mjs';

export { UNTRUSTED };

// ---------------------------------------------------------------- the rules alone

/** Two small parts of wood side by side, on the ground or on what stands there. */
export const twoParts = (x, z) => [0, 1].map((i) => ({ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: x + i, y: 0, z }));
/** Calls that no land takes: one part, one unit, one offer and one station that are not there. */
export const REFUSED = Object.freeze([['remove_parts', { ids: ['p0.999'] }], ['order_units', { order: { type: 'idle' }, unit_ids: ['u0.999'] }], ['market_accept', { offer_id: '0.999' }], ['craft', { recipe: 'plank' }]]);
/** What two lands that play by the rules alone (blockchain/test/lands-seat.js) answer: the names of an answer's fields for each tool that changes something, the words for each call of REFUSED, and those for a call on another's unit or part. */
export function byTheRules() {
  const { g } = madeWorld(5, 2), T = new Table(g, [...g.owners.values()]), [a, b] = T.seats, plot = a.seat.page.plot, V = a.seat.page.world;
  const ask = (s, tool, args) => { const id = T.call(s, { args, t: 'tool', tool }); for (let i = 0; i < 30 && !s.had.has(id); i++) T.block(); const x = s.had.get(id); if (x === undefined) throw new Error(tool + ' is not answered'); return x; };
  const done = (tool, args) => { const x = ask(a, tool, args); if (!x.ok) throw new Error(`${tool}: ${x.error}`); return x.result; }, no = (tool, args) => { const x = ask(a, tool, args); if (x.ok) throw new Error(tool + ' is not refused'); return x.error; };
  const tree = [...V.nodes(plot).values()].find((n) => n.type === 'tree'), spots = [[3, 3], [21, 3], [3, 21], [21, 21], [6, 12]], keys = {}, field = (tool, args) => { const x = done(tool, args); keys[tool] = Object.keys(x).sort(); return x; };
  let placed = null; for (const [x, z] of spots) { const t = ask(a, 'place_parts', { parts: twoParts(x, z) }); if (t.ok) { placed = t.result; break; } } keys.place_parts = Object.keys(placed).sort();
  field('order_units', { order: { node_id: tree.id, type: 'gather' }, unit_ids: [V.units(plot).find((u) => u.kind === 'settler').id] }); field('craft', { recipe: 'stone_tools' }); const offer = field('market_offer', { give: { items: { wood: 1 } }, want: { items: { stone: 1 } } }); field('market_cancel', { offer_id: offer.id });
  const unit = V.units(b.seat.page.plot)[0].id; let part = null; for (const [x, z] of spots) { const t = ask(b, 'place_parts', { parts: twoParts(x, z) }); if (t.ok) { [part] = t.result.ids; break; } }
  return { keys, not: { part: no('remove_parts', { ids: [part] }).replaceAll(part, '<id>'), unit: no('order_units', { order: { type: 'idle' }, unit_ids: [unit] }).replaceAll(unit, '<id>') }, refused: Object.fromEntries(REFUSED.map(([tool, args]) => [tool, no(tool, args)])) };
}

// ---------------------------------------------------------------- a helper, and the page linked to it

/** A real helper, as an AI client begins it. */
export async function helperOf(name) {
  const h = spawnHelper(name); h.name = name; await h.ready; const is = await h.rpc('initialize', { capabilities: {}, clientInfo: { name, version: '1' }, protocolVersion: '2025-11-25' }); h.instructions = String(is.result?.instructions ?? ''); h.notify('notifications/initialized'); return h;
}
/** A call and how long it took. */
export const timed = async (h, tool, args, ms) => { const from = Date.now(), x = await h.call(tool, args, ms); return { ...x, from, ms: Date.now() - from, said: x.text.slice(0, 200) }; };

/** The link of one player's pages with his helper. codes: every pairing code shown; frames: what went between them, both ways, as it was on the wire; ports: [{at, port}] that his pages tried. */
export class AiLink {
  codes = []; frames = []; ports = []; sealed = [];
  constructor(person, helper) { this.person = person; this.h = helper; }
  get page() { return this.person.page; }
  /** Before a page is linked, after each time it was opened or loaded anew: its frames and what it says are recorded. */
  async watch(opened = true) {
    if (opened) this.page.on('websocket', (s) => { const port = Number(new URL(s.url()).port); if (!RANGE.includes(port)) return; this.ports.push({ at: Date.now(), port }); for (const e of ['framesent', 'framereceived']) s.on(e, ({ payload }) => this.frames.push({ out: e === 'framesent', text: String(payload) })); });
    const is = await recordSealed(this.page); if (is !== true) throw new Error('the frames cannot be recorded: ' + is);
    await this.page.evaluate(() => { const e = document.getElementById('ai-activity'), look = () => { const d = { at: Date.now(), flight: e.dataset.inFlight, shown: !e.classList.contains('hidden'), text: e.textContent, tool: e.dataset.tool }, l = window.__ai.at(-1); if (!l || ['flight', 'shown', 'text', 'tool'].some((k) => l[k] !== d[k])) window.__ai.push(d); }; window.__ai = []; new MutationObserver(look).observe(e, { attributes: true, characterData: true, childList: true, subtree: true }); look(); });
  }
  /** What the page sealed until now is kept: before it is closed or loaded anew. */
  async keep() { this.sealed.push(...await this.page.evaluate(() => window.__sealed?.splice(0) ?? [])); }
  state() { return this.page.evaluate(() => document.querySelector('[data-testid="ai-link-state"]').dataset.state); }
  is(state, ms = 5000) { return until(this.page, (s) => document.querySelector('[data-testid="ai-link-state"]').dataset.state === s, state, ms); }
  /** What the toolbar said of the AI from `from` on. */
  said(from) { return this.page.evaluate((from) => window.__ai.filter((d) => d.at >= from), from); }
  /** The bar as it is: {activity, panel: is the panel open, quick: the button that unlinks, text, tool}. */
  async bar() { const p = this.page, has = async (id) => await visible(p, id).count() > 0, at = await p.evaluate(() => { const e = document.getElementById('ai-activity'); return { text: e.textContent, tool: e.dataset.tool }; }); return { activity: await has('ai-activity'), panel: await has('ai-link-state'), quick: await has('ai-quick-unlink'), ...at }; }
  /** Pairs by the code that the page shows. wrong: another code is tried first; port: the port that the page is to have kept. -> {after: the port it keeps then, before, code, linked, refused, tried: the ports it opened until it was linked} */
  async pair({ port, wrong = false } = {}) {
    const { page } = this, kept = () => page.evaluate(() => localStorage.getItem('erafaber.aiLastPort')); if (port !== undefined) await page.evaluate((p) => localStorage.setItem('erafaber.aiLastPort', String(p)), port);
    const before = await kept(), from = Date.now(); await visible(page, 'btn-connect-ai').click(); await visible(page, 'ai-link-start').first().click(); if (!await isVisible(page, 'ai-pair-code', 15000)) { const state = await this.state(); await closePanel(page); return { linked: false, state }; }
    await scanSettled(page); const code = (await visible(page, 'ai-pair-code').first().textContent()).trim(), again = this.codes.includes(code); this.codes.push(code); let refused = null;
    if (wrong) { const x = await this.h.call('pair', { code: otherCode(code) }); refused = x.isError && await this.state() === 'waiting' ? x.text : null; }
    const x = await this.h.call('pair', { code: code.toLowerCase() }), linked = x.json?.paired === true && await this.is('linked'), tried = [...new Set(this.ports.filter((p) => p.at >= from).map((p) => p.port))]; await closePanel(page);
    return { after: await kept(), again, before, code, linked, refused, said: x.text.slice(0, 160), tried };
  }
}
