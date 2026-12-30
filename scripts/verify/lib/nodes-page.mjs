// One player of scenarios/world.mjs: a process of its own that runs the page's World (blockchain/test/shared-live.js) over the Worker, at an address of its own, and keeps it in a folder. Started by lib/nodes-live.mjs with {address, dir, name, pin, row: of the ground its settler walks, seed, url} as JSON; answers {id, op, ...} with
// {id, ...} or {id, error}:
//   state            where it is and what it tells its player
//   height           of the last block
//   pump {on}        orders without a pause: a settler is sent to one place after another, each place once; sent {all}: how many wait, and what became of each that was not said yet
//   blocks {after}   [[height, hash, the one before, second, writer, ms at which this node held it, the places in it: [land's key, x, z] in 1/10,000], ...] of all it holds
//   texts {after}    the blocks themselves
//   leave            the page is closed: where it was
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { blockHash } from '../../../blockchain/src/chain.js';
import { LivePage } from '../../../blockchain/test/shared-live.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { Folder } from './nodes-past.mjs';

const o = JSON.parse(process.argv[2]), Base = globalThis.WebSocket, EVERY = 700, WIDE = 160, STEP = 0.1; // ms between two orders; places in a row, and units between them
let sends = 0; globalThis.WebSocket = class extends Base { constructor(url) { super(url, { headers: { 'cf-connecting-ip': o.address } }); } send(x) { sends++; super.send(x); } };
const page = await LivePage.make({ data: worldData(o.pin.build), name: o.name, pin: o.pin, seed: o.seed, url: o.url }), held = new Map(), sent = [], events = [];
page.storage = new Folder(o.dir); const from = Date.now(); await page.open(); const { world } = page, { node } = world, loaded = { hash: node.head.hash, height: node.head.height };
setInterval(() => { for (let h = node.head.height; h > 0 && held.get(h)?.hash !== node.hashAt(h) && node.hashAt(h) !== undefined; h--) held.set(h, { at: Date.now(), hash: node.hashAt(h) }); }, 40);
setInterval(() => { const e = world.last; if (e && e !== events.at(-1)?.e) events.push({ e, type: e.type }); }, 20);

let pump = null; const land = () => world.player.seat?.page;
function order() {
  const V = land()?.world, p = land()?.plot; if (V === undefined || p === null) return; const u = V.units(p)[0]; if (!u) return;
  const at = V.origin(p), n = sent.length, x = Math.round(10 * (at.x + 3 + (n % WIDE) * STEP)) / 10, z = Math.round(10 * (at.z + 3 + o.row + Math.floor(n / WIDE))) / 10, s = { at: [x - at.x, z - at.z].map((v) => Math.round(v * 10000)).join(' ') }; sent.push(s);
  page.tool('order_units', { order: { type: 'move', x, z }, unit_ids: [u.id] }).then((a) => { s.ok = a.ok; s.text = a.error; }, (e) => { s.ok = null; s.text = e.message; });
}
const all = async (after, fn) => { const out = []; for (let h = Math.max(after + 1, node.held.from); h <= node.head.height; h++) { const t = await node.block(h); if (t !== undefined) out.push(fn(t, h)); } return out; };
const places = (b) => b.orders.filter((x) => x.entry === 'order').flatMap((x) => { const a = parseCanon(x.input), m = a.order ?? a; return m.type === 'move' ? [[x.signer, m.x, m.z]] : []; });
const ops = {
  state: () => ({ ...page.info, away: page.told?.away ?? null, begun: page.plot !== null && world.player.seat.page.world.reader.begun(page.plot), coming: page.told?.coming ?? null, events: events.map((x) => x.type), first: node.held.from, holders: node.last.holders, land: page.plot, lines: page.lines, loaded, lost: events.filter((x) => x.type === 'order' && x.e.what === 'lost').length, others: page.told?.others ?? 0, second: world.second, sends, since: Date.now() - from, took: node.stats.checked ?? 0, wrote: world.player.keeper.stats.written }),
  height: () => ({ height: node.head.height }),
  pump: ({ on }) => { clearInterval(pump); pump = on ? setInterval(order, EVERY) : null; return {}; },
  // (all: each is said once, so that nobody counts it twice)
  sent: ({ all: taken = false }) => { const waits = sent.filter((s) => s.ok === undefined).length, list = sent.filter((s) => !s.taken); if (taken) for (const s of list) s.taken = true; return { sent: taken ? list : [], waits }; },
  blocks: async ({ after = 0 }) => ({ blocks: await all(after, (t, h) => { const b = parseCanon(t); return [h, blockHash(b), b.prev, b.at, b.author, held.get(h)?.at ?? null, places(b)]; }) }),
  texts: async ({ after = 0 }) => ({ texts: await all(after, (t) => t) }),
  tool: async ({ args, name }) => ({ answer: await page.tool(name, args) }),
  leave: async () => { clearInterval(pump); page.close(); await new Promise((r) => setTimeout(r, 300)); return { hash: node.head.hash, height: node.head.height }; },
};
process.on('message', async ({ id, op, ...x }) => { let r; try { r = await ops[op](x); } catch (e) { r = { error: String(e?.stack ?? e) }; } process.send({ id, ...r }, () => { if (op === 'leave') process.exit(0); }); });
process.on('disconnect', () => process.exit(0)); process.send({ ready: true, pub: page.signer.pub });
