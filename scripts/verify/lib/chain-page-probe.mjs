// The World in the shapes the page and the AI know (delivery "chain-page", blockchain/CONTRACT.md row 12c3: blockchain/game/page.js, orders.js, tools.js, words.js, seat.js, and `listen` of src/node.js), run the same
// way in Node and in a browser's worker (chain-page.mjs). It is given the modules and imports only the play (chain-page-play.mjs). What it finds is judged in chain-page-checks.mjs.
//
//   pageProbe(m, x) -> {digest, ms, ...found}   m: {canon, chain, crypto, genesis, lands, page, rules, seat, Node}; x: chain-page-input.mjs pageInputs()
//
// A real World of chain version 9 from its genesis: node A writes for whoever's turn it is, with that land's own key; node B only takes the blocks. Four players claim and play the calls of chain-page-play.mjs,
// each through a Seat at A, real Ed25519 signatures. After every block, for each player whose page is open:
//   - what his seat was told is told by a Page at B too, letter by letter (`follow`);
//   - what the messages alone make (Shown, which is nothing of page.js) is the state a page that comes now reads (`fresh`), and what the keys say themselves (`raw`: units, goods, stations, parts, read here);
//   - the events of a block beside what changed in it (events), and the units that left with no word of their death (left);
//   - the fields of every message and answer (Shapes), the words of others in answers (strangers), and a digest of it all.
import { NAMES, PLAYERS, Shapes, Shown, pagePlay, strangers } from './chain-page-play.mjs';

const J = JSON.stringify, copy = (v) => (v === undefined ? null : JSON.parse(J(v)));
export const WAIT = 20;          // seconds after which a call that no block took has its answer
const MOST = 30, CLAIMS = 'chain.claims', LAND = 'chain.land', STEP = 36, WILD = 12, GRID = 5, GATHERED = ['clay', 'crystal', 'fiber', 'food', 'gold_ore', 'iron_ore', 'sand', 'stone', 'wood'];

/** Where two values part first: 'path: here, there'; '' when they are the same. */
function parts(a, b, path = '') {
  if (a === b) return ''; if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return `${path}: ${String(J(a)).slice(0, 80)}, ${String(J(b)).slice(0, 80)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const r = parts(a[k], b[k], `${path}.${k}`); if (r) return r; } return '';
}

export async function pageProbe(m, x) {
  const t0 = performance.now(), ed = m.crypto.ed25519, key = (name) => ed.signer(m.crypto.hash('verify chain-page ' + name)), people = await Promise.all(NAMES.slice(0, PLAYERS).map((_, i) => key('player ' + i))), founder = await key('founder');
  const digest = (text) => m.crypto.hash(text.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));   // (the chain digests bytes)
  const genesis = m.genesis.worldGenesis({ charter: x.charter, founder: founder.pub, lands: x.lands, num: x.num, seed: x.seed, t0: 1750000000000, texts: x.texts }), gh = m.chain.genesisHash(genesis);
  let writer = founder; const A = await m.Node.create({ crypto: ed, genesis, signer: { get pub() { return writer.pub; }, sign: (text) => writer.sign(text) } }), B = await m.Node.create({ crypto: ed, genesis }), told = {}; A.listen((w) => { told.a = w; }); B.listen((w) => { told.b = w; });
  const texts = new m.lands.Lands({ ...x.texts, terrain: m.genesis.terrainText({ lands: x.lands, num: x.num, seed: x.seed, text: x.texts.terrain }) });
  const out = { blocks: 0, compared: 0, digests: [], entries: {}, events: [], faults: [], follow: [], fresh: [], late: [], log: [], marks: [], notices: [], orders: 0, pieces: [], raided: 0, raw: [], refused: [], rules: {}, sizes: [], told: 0, twice: [], welcomes: 0 }, note = (list, v) => { if (list.length < 8) list.push(v); };
  let second = 0, calls = 0, fault = null, lines = []; const read = (n) => (k) => n.read(k), shapes = new Shapes(Object.keys(JSON.parse(J(m.rules.RULES.MATERIALS))), ['welcome.rules', 'answer get_rules']);
  const players = people.map((who, i) => ({ asked: new Map(), away: false, dead: new Set(), i, left: [], name: NAMES[i], seat: null, shown: new Shown(), who }));

  /** Messages to a player's page, and their fields. */
  const show = (p, list) => { lines.push(J([p.i, list])); for (const msg of copy(list)) { if (msg === null) continue; if (msg.t === 'welcome') { out.welcomes++; if (p.i === 0) out.rules.welcome = msg.rules; } if (msg.t === 'event' && msg.kind === 'notice') note(out.notices, [p.i, msg.playerId === p.who.pub, msg.text]); shapes.add(msg.t === 'event' ? 'event ' + msg.kind : msg.t, msg); p.shown.take([msg]); } };
  /** The events of one block beside what the page shows before and after it: a death told once, a thing destroyed and gone, a truce that changed, nothing twice. */
  function events(p, was, told) {
    const s = p.shown, bad = (what, v) => note(out.events, [A.head.height, p.i, what, v]), of = (k) => told.filter((e) => e.kind === k), killed = of('kill').map((e) => e.unitId), left = [...was.units.keys()].filter((id) => !s.units.has(id)); out.told += told.length;
    for (const e of of('kill')) { const u = was.units.get(e.unitId); if (u && (u.name !== e.unitName || u.plotId !== e.plotId)) bad('told dead by another name', [e, u.name, u.plotId]); }
    for (const id of killed) { if (p.dead.has(id) || s.units.has(id)) bad('told dead, and again or alive', id); p.dead.add(id); } for (const id of left) if (!p.dead.has(id)) p.left.push(id);
    for (const [what, k] of [['part', 'parts'], ['station', 'stations']]) for (const [i, plot] of was.plots.entries()) { const now = new Set(s.plots[i][k].map((x) => x.id)), n = of('destroyed').filter((e) => e.plotId === i && e.what === what).length, lost = plot[k].filter((x) => !now.has(x.id)).length; if (n > lost) bad(`destroyed: ${what}`, [n, lost]); }
    const turned = was.plots.flatMap((o, i) => (o.truce !== s.plots[i].truce && o.ownerId === s.plots[i].ownerId ? [[i, s.plots[i].truce]] : [])), said = of('truce').map((e) => [e.plotId, e.on]); if (J(turned) !== J(said)) bad('truces', [turned, said]);
    const others = told.filter((e) => !['destroyed', 'hit', 'raid'].includes(e.kind)).map(J); if (new Set(others).size !== others.length) bad('told twice', others);
    // (two raiders may take the same in one block: so by the stock of the raided, in goods nobody gathers)
    const taken = {}, had = was.land && was.land.stock, has = s.land && s.land.stock; for (const e of of('raid')) if (e.toPlotId === s.you.plotId) for (const [k, n] of Object.entries(e.items)) taken[k] = (taken[k] || 0) + n;
    for (const [k, n] of Object.entries(taken)) if (!GATHERED.includes(k)) { out.raided++; if ((had[k] || 0) - (has[k] || 0) !== n) bad('raided: ' + k, [n, had[k] || 0, has[k] || 0]); }
  }
  const answered = (p, list) => {
    for (const a of copy(list)) {
      const q = p.asked.get(a.id); lines.push(J(a)); if (!q || q.answer) { out.twice.push([p.i, a.id, q && q.step]); continue; }
      q.answer = { ...a, blocks: out.blocks - q.at }; out.log.push({ blocks: q.answer.blocks, error: a.error ?? null, i: p.i, name: q.call.tool || '/' + q.call.t, ok: a.ok, step: q.step });
      for (const s of strangers(a.ok ? a.result : a.error, p.i)) out.marks.push({ ...s, tool: a.ok ? q.call.tool || '/' + q.call.t : 'refusal' });
      if (!a.ok) continue; if (q.call.tool === 'get_rules') out.rules.answer = a.result; if ('tool' in q.call) shapes.add('answer ' + q.call.tool, a.result);
    }
    if (p.seat.lastError) note(out.faults, String(p.seat.lastError.stack || p.seat.lastError).slice(0, 400));
  };
  const sit = (p, node = A, memory = null) => { const seat = new m.seat.Seat({ get: read(node), memory, texts, who: p.who.pub }), block = seat.page.block.bind(seat.page); seat.page.block = (v) => { p.heard = v; return block(v); }; return seat; };
  const head = (n) => ({ genesis: gh, hash: n.head.hash, height: n.head.height });
  /** What the keys say of the land p holds, read here: a place in 1/10,000 from the corner of the wild before the land. */
  function raw(p) {
    const plot = p.shown.you.plotId; if (plot === null) return; const at = `${LAND}.${p.who.pub}/`, get = (k) => { const t = A.read(at + k); return t === null || t === undefined ? null : JSON.parse(t); }; const seen = get('seen'); if (seen === null) return; out.compared++;
    const place = (v, axis) => v / 1e4 + STEP * (axis === 'x' ? plot % GRID : Math.floor(plot / GRID)), near = (a, b, by = 0.0051) => Math.abs(a - b) <= by, s = p.shown, wrong = (what, a, b) => note(out.raw, [A.head.height, p.i, what, a, b]);
    const units = seen.filter((u) => u.hp[0] > 0), mine = [...s.units.values()].filter((u) => u.plotId === plot); if (J(units.map((u) => u.id).sort()) !== J(mine.map((u) => u.id).sort())) wrong('units', units.map((u) => u.id), mine.map((u) => u.id));
    for (const u of units) { const v = s.units.get(u.id); if (v && !(near(v.x, place(u.x, 'x')) && near(v.z, place(u.z, 'z')) && v.hp === Math.ceil(u.hp[0] * 2 ** -u.hp[1]) && v.ownerId === p.who.pub)) wrong('unit ' + u.id, [v.x, v.z, v.hp], [place(u.x, 'x'), place(u.z, 'z'), u.hp]); }
    const goods = Object.fromEntries(Object.entries(get('stock').goods).filter(([, n]) => n > 0)), d = parts(s.land.stock, goods); if (d) wrong('stock', d);
    const stands = get('stations') || []; if (stands.length !== s.plots[plot].stations.length) wrong('stations', stands.length, s.plots[plot].stations.length); for (const q of stands) { const v = s.plots[plot].stations.find((y) => y.id === q.id); if (!v || v.type !== q.type || !near(v.hp, q.hp / 1e3, 1e-6) || !near(v.x + WILD, q.x / 1e4, 1e-6) || !near(v.z + WILD, q.z / 1e4, 1e-6)) wrong('station ' + q.id, v || null, q); }
    const all = []; for (let c = 0; 5 * c < get('land').parts; c++) all.push(...(get('parts/' + c) || [])); const up = all.filter((q) => q[7] > 0); if (up.length !== s.plots[plot].parts.length) wrong('parts', up.length, s.plots[plot].parts.length); for (const q of up) { const v = s.plots[plot].parts.find((y) => y.id === q[0]); if (!v || !near(v.hp, q[7] / 1e3, 1e-6) || !near(v.maxHp, q[8] / 1e3, 1e-6) || !near(v.sx, (2 * q[3]) / 1e4, 1e-6)) wrong('part ' + q[0], v || null, q); }
  }
  /** The page made of the messages alone beside one that opens now, with what the reader himself counted. */
  function fresh(p) { const now = new Shown().take(copy(new m.page.Page({ get: read(A), memory: copy(p.seat.page.memory), who: p.who.pub }).open(head(A)))), d = parts(p.shown.all, now.all); out.fresh.n = (out.fresh.n || 0) + 1; if (d) note(out.fresh, [A.head.height, p.i, d]); raw(p); }

  async function block() {
    const here = players.filter((p) => p.seat);
    for (const p of here) {
      const n = p.seat.next(second); answered(p, n.answers); if (n.orders.length && p.seat.page.plot !== null && n.orders.some((o) => o.entry === 'turn') && n.orders[0].entry !== 'turn') note(out.faults, 'the turn is not the first order');
      for (const o of n.orders) {
        const order = await m.chain.signOrder(p.who, gh, await A.nextSeq(p.who.pub), { entry: o.entry, input: m.canon.canon(o.input), kind: 'call', program: o.program }), h = m.chain.orderHash(order); p.seat.signed(o.key, h); out.entries[o.entry] = (out.entries[o.entry] || 0) + 1;
        if (fault && fault.i === p.i && o.entry === 'order') { if (fault.kind === 'held') continue; if (fault.kind === 'dropped') { answered(p, p.seat.dropped(h, second)); continue; } }
        const r = await A.submit(order); if (!r.ok) note(out.faults, `${o.entry} is not taken into the queue: ${J(r)}`);
      }
    }
    const holders = A.last.holders || []; writer = people.find((w) => holders.includes(w.pub) && A.waitOf(w.pub) === 1) || founder; const made = await A.author(); if (!made.ok) throw new Error('no block: ' + J(made)); const took = await B.receive(made.text); if (!took.ok) throw new Error('the other node refuses the block: ' + J(took)); second++; out.blocks++;
    const b = JSON.parse(made.text); out.orders += b.orders.length; if (J(told.a) !== J(told.b)) note(out.follow, [b.height, 'what the orders answered']);
    told.a.orders.forEach((o, k) => { if (o.ending !== 0 && b.orders[k].entry === 'turn') note(out.faults, `a turn is refused: ${o.text}`); }); { const n = b.orders.filter((o) => o.entry === 'build' && JSON.parse(o.input).type === 'place'); for (const o of n) out.pieces.push([b.height, players.findIndex((p) => p.who.pub === o.signer), JSON.parse(o.input).parts.length]); }
    for (const p of here) {
      if (fault && fault.i === p.i && fault.kind === 'missed' && !fault.done) { fault.done = true; continue; }
      p.heard = null; const r = p.seat.heard(copy(told.a), second); if (![0, 10].includes(r.states.length)) note(out.faults, 'states: ' + r.states.length); const was = { events: p.shown.events.length, land: p.shown.land, plots: p.shown.plots, units: p.shown.units }; was.units = new Map(was.units); was.plots = [...was.plots]; show(p, r.states); show(p, r.messages); if (!r.messages.some((x) => x && x.t === 'welcome')) events(p, was, p.shown.events.slice(was.events)); out.sizes.push(J(r.states).length + J(r.messages).length);
      // a page at the node that only takes the blocks, told of the same block
      const f = p.follow, g = p.heard ? f.block({ ...copy(p.heard), orders: copy(told.b.orders) }) : { messages: f.open({ hash: B.head.hash, height: B.head.height }), states: [] }; if (J([g.states, g.messages]) !== J([r.states, r.messages])) note(out.follow, [b.height, p.i, parts(copy([r.states, r.messages]), copy([g.states, g.messages]))]);
      fresh(p); answered(p, r.answers);
    }
    out.digests.push(digest(lines.join('\n'))); lines = [];
  }
  const open = (p, memory = null) => { p.seat = sit(p, A, memory); p.follow = new m.page.Page({ get: read(B), memory: copy(memory), who: p.who.pub }); const list = p.seat.open(head(A)), other = p.follow.open(head(B)); if (J(list) !== J(other)) note(out.follow, [A.head.height, p.i, 'opened']); show(p, list); fresh(p); };
  const ask = async (list) => {
    const mine = list.map(([i, step, call]) => { const p = players[i], id = 'c' + ++calls, q = { answer: null, at: out.blocks, call, step }; p.asked.set(id, q); answered(p, p.seat.call(id, copy(call), second)); return q; });
    for (let k = 0; mine.some((q) => !q.answer); k++) { if (k >= MOST) { for (const q of mine) if (!q.answer) out.late.push(q.step); throw new Error('no answer: ' + out.late.join(', ')); } await block(); }
    return mine.map((q) => q.answer);
  };

  while (true) { const holders = A.read(CLAIMS + '/sealed'); if (holders !== null && holders !== undefined) break; if (A.head.height > 12) throw new Error('the World does not open'); writer = founder; const r = await A.author(); if (!r.ok || !(await B.receive(r.text)).ok) throw new Error('the beginning: ' + J(r)); } out.opened = A.head.height;
  for (const p of players) open(p);
  const T = {
    ask, block, chain: true, players, begun: (i) => { const p = players[i].shown.you.plotId; return p !== null && players[i].seat.page.world.reader.begun(p); }, present: (i) => players[i].seat !== null,
    join: (list) => ask(list.map(([i, name]) => [i, 'join', { name, t: 'join' }])),
    leave(i) { const p = players[i]; p.memory = copy(p.seat.page.memory); p.seat = null; }, async back(i) { open(players[i], players[i].memory); },
    async fault(kind, i, call) { fault = { i, kind }; const [r] = await ask([call]); fault = null; await block(); await block(); return r; },
  };
  try { Object.assign(out, await pagePlay(T)); } catch (e) { out.stopped = String(e.stack || e).slice(0, 700); }
  for (const p of players) for (const q of p.asked.values()) if (!q.answer) out.late.push(q.step);
  out.memory = Math.max(...players.map((p) => J(p.seat ? p.seat.page.memory : {}).length)); out.same = A.head.hash === B.head.hash; out.head = A.head.hash; out.height = A.head.height; out.shapes = shapes.at; out.left = players.map((p) => [...new Set(p.left)]); out.freshPages = out.fresh.n || 0; out.fresh = [...out.fresh];
  // one digest of all messages and answers, block by block, and of the rest that was found
  out.digest = digest(J([out.digests, out.log, out.marks, out.shapes, out.head, out.notices])); out.ms = Math.round(performance.now() - t0); return out;
}
