// Nothing the player saw done is lost (blockchain/CONTRACT.md, "Row 12c4", "Saved and opened again"): a player joins, builds (once 200 parts in one call, which takes several blocks), crafts, sends his settlers and trades while his World is made and for a minute after, past a point at which
// the whole state and the shelf's copy are written. The browser then dies at every single write of that life in turn, with that write not done; it is opened again from what was written before.
// Every write is one case; they are shared among the files that call this, which run side by side: the life is the same in each.
import assert from 'node:assert/strict';
import { many } from './lands-seat.js';
import { Browser, MortalStorage, RICH } from './tab-lib.js';

/** A storage as a page has it: each write takes a while, one after another, and is logged when it is done with how much the page had been told by then. */
class SlowStorage extends MortalStorage {
  log = []; #turn = Promise.resolve();
  constructor(B, ms) { super(); this.B = () => B(); this.ms = ms; }
  #slow(name, text) {
    const done = this.#turn.then(() => new Promise((r) => { this.B().timers.setTimeout(r, this.ms); })).then(() => { if (text === null) this.all.delete(name); else this.all.set(name, text); this.log.push({ name, text, told: this.B().page.length }); });
    this.#turn = done; return done;
  }
  put(name, text) { return this.#slow(name, text); }
  delete(name) { return this.#slow(name, null); }
}
const ROPES = (goods) => (goods.rope || 0) - RICH.lands.claim.stock.rope;
/** Parts of the one call that takes several blocks. */
const BIG = 200;

/** The writes k of that life with k % of === part. */
export async function diesAtEvery(t, part, of) {
  let B; const storage = new SlowStorage(() => B, 12); B = new Browser({ data: RICH, storage });
  const w = await openIn(B); w.join('Ada'); const asked = [];
  const ask = (name, args, more) => { const id = 'c' + asked.length; asked.push({ args, id, name, ...more }); w.take({ args, id, name, t: 'tool' }); };
  // before the World is made, while the land is drawn, then a call every second or two
  ask('get_land', {}); await B.until(() => B.of('welcome').some((m) => m.you.plotId !== null)); ask('craft', { recipe: 'rope' }); await B.until(() => w.player.seat.page.world.reader.begun(B.mirror.you.plotId));
  const spots = many({ seat: w.player.seat }, 60 + BIG), large = spots.splice(60), whole = (seat) => { const there = new Map(); for (const q of seat.page.world.parts(seat.page.plot)) { const k = q.x.toFixed(3) + ' ' + q.z.toFixed(3); there.set(k, (there.get(k) || 0) + 1); } const n = large.map((q) => there.get(q.x.toFixed(3) + ' ' + q.z.toFixed(3)) || 0); assert.ok(n.every((x) => x <= 1), 'twice'); return n.reduce((s, x) => s + x, 0); }, [u] = [...B.mirror.units.values()], tree = [...B.mirror.nodes.values()].find((n) => n.type === 'tree' && n.plotId === B.mirror.you.plotId); let spot = 0;
  ask('order_units', { order: { node_id: tree.id, type: 'gather' }, unit_ids: [u.id] }); w.take({ t: 'order', unitIds: [[...B.mirror.units.keys()][1]], order: { type: 'guard', x: tree.x, z: tree.z } });
  for (let s = 0; w.node.head.height < 66; s++) { if (spot < 8) ask('place_parts', { parts: spots.slice(spot, spot += 1) }); if (s === 2) ask('craft', { recipe: 'rope' }); if (s === 4) ask('market_offer', { give: { items: { stone: 1 } }, want: { items: { wood: 1 } } }); if (s === 6) ask('set_land_info', { description: 'Mine' }); if (s === 9) ask('place_parts', { parts: large }, { big: true }); await B.run(1300); }
  await B.run(4000); const { log } = storage, page = [...B.page], name = B.storage; B.close(); assert.equal(name, storage); assert.ok(asked.filter((a) => page.some((x) => x.m.t === 'toolResult' && x.m.id === a.id && x.m.ok)).length >= 10); assert.ok(page.some((x) => x.m.t === 'toolResult' && x.m.ok && x.m.id === asked.find((a) => a.big).id)); assert.ok(log.some((x) => x.name.includes('/point/')) && log.some((x) => x.name.endsWith('/shelf')));
  const all = new Map(); let least = Infinity, late = 0, cases = 0, cut = 0;
  for (const [k, x] of log.entries()) {
    if (k > 0) { const y = log[k - 1]; if (y.text === null) all.delete(y.name); else all.set(y.name, y.text); }
    if (k % of !== part) continue; cases++;
    const told = page.slice(0, x.told).map((p) => p.m), C = new Browser({ data: RICH, seed: 'again ' + k }); C.storage.all = new Map(all); C.clock.now = B.clock.now + 60000;
    const v = await openIn(C), height = Math.max(0, ...told.filter((m) => m.t === 'chain').map((m) => m.height)), last = told.filter((m) => m.t === 'chain').at(-1); assert.ok(v.node.head.height >= height, `write ${k} (${x.name}): block ${height} was shown, and the World is at ${v.node.head.height}`); least = Math.min(least, v.node.head.height - height);
    if (last) { assert.equal(v.node.hashAt(height), last.hash); assert.equal(v.node.genesisHash, told.find((m) => m.genesis).genesis); } assert.deepEqual(C.told.filter((e) => e.type === 'aside' || e.type === 'warn'), [], `write ${k}`);
    const under = [...all].some(([name, text]) => name.endsWith('/calls') && text !== '[]');
    if (under) { cut++; v.join('Ada'); await C.run(14000); assert.equal(whole(v.player.seat), BIG, `write ${k} (${x.name}): the large call ends whole`); assert.ok(v.node.head.height >= height + 10); }
    else if (k % 3 === 0 || k < 8 || k > log.length - 6) { late++; v.join('Ada'); await C.run(4500); assert.ok(v.node.head.height >= height + 2, 'it goes on'); }
    const { seat } = v.player, p = seat?.page.plot ?? null, answers = new Map(told.filter((m) => m.t === 'toolResult' && m.ok).map((m) => [m.id, m.result])); if (told.some((m) => m.t === 'welcome' && m.you.plotId !== null)) assert.ok(p !== null, 'the land he was shown');
    if (p !== null) {
      const parts = seat.page.world.parts(p), goods = seat.page.world.goods(p);
      for (const a of asked) { const r = answers.get(a.id); if (a.big) { const n = whole(seat); assert.ok(n === BIG || (n === 0 && !r), `write ${k}: ${n} of ${BIG} stand`); } else if (a.name === 'place_parts') { const here = parts.filter((q) => Math.abs(q.x - a.args.parts[0].x) < 1e-3 && Math.abs(q.z - a.args.parts[0].z) < 1e-3).length; assert.ok(here <= 1, 'twice'); if (r) { assert.equal(here, 1, `write ${k}: ${a.id} was answered`); assert.ok(parts.some((q) => q.id === r.ids[0])); } } if (r && a.name === 'market_offer') assert.equal(seat.page.world.offers().filter((o) => o.id === r.id).length, 1); if (r && a.name === 'set_land_info') assert.equal(seat.page.world.plot(p).description, 'Mine'); }
      const ropes = asked.filter((a) => a.name === 'craft'), done = ropes.filter((a) => answers.has(a.id)).length; assert.ok(ROPES(goods) >= done && ROPES(goods) <= ropes.length, `${done} ropes were answered, ${ROPES(goods)} are there`); assert.ok(seat.page.world.offers().length <= 1);
    }
    assert.equal(v.stats().wrong, null); C.close();
  }
  assert.ok(cut >= 5); t.diagnostic(`${log.length} writes, ${cases} of them here, ${late} of those played on after, ${cut} in the middle of a call of several blocks; the World is ${least} blocks above what was shown at least`);
}
/** Opened while its clock runs (a storage that takes its time needs that). */
async function openIn(B) { let w = null, bad = null; B.open().then((x) => { w = x; }, (e) => { bad = e; }); for (let i = 0; w === null; i++) { if (bad) throw bad; if (i > 5000) throw new Error('it does not open'); await B.run(20); await new Promise((r) => { setImmediate(r); }); } return w; }
