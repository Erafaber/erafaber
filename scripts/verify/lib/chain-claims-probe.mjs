// A land is claimed, names and notices (delivery "chain-claims", blockchain/CONTRACT.md row 12a: blockchain/game/claims.era and notices.js, on chain version 8), run the same
// way in Node and in a browser's worker (chain-claims.mjs). This module imports nothing: it is given the modules. What it finds is judged in chain-claims-checks.mjs.
//
//   claimsProbe(m, x, parts) -> {ms, errors, world, raid, full}   m: {chain, crypto, messages, notices, numbers, Node, MemoryStorage, lands, programs}; x: chain-claims-input.mjs claimsInputs()
//
// Parts:
//   world   three nodes, a World that begins with no land. PEOPLE.claim participants claim, a land every WORLD.every blocks; beside the chain the same lands in the box (lands.js), given
//           the lots of the chain's blocks: what each order ends with, and every key of chain.claims, chain.wild and the lands. One claimant (LATE) misses the window of its first call,
//           one (NEVER) takes no turn. The settlers of a land dig at nodes of the wild near a plot that was just drawn (`visit`); when the first has its load the land there begins, and sends one of its own to such a node.
//           After every block: how many keepers a node has, and all goods but food. Names in a claim and in orders. At a lot: the block without its draw, with others, and one with a draw it
//           does not need. A node from a snapshot taken while a claim waits, and one that replays every block.
//   raid    two nodes, three lands claimed by settlers that are hungry soon and find no food: one raids another; what notices.js tells each after each block.
//   full    the box: 24 claims fill the World, the 25th is refused; every land begins, and the World goes on.
export const PARTS = ['world', 'raid', 'full'];
export const TURN = 10;                                                    // ticks a block
// of the World: blocks between two lands, between two changes of names; blocks played; the blocks in which the first two lands are drawn
export const WORLD = { every: 5, rename: 15, blocks: 95, lots: [9, 15] };
export const PEOPLE = { claim: 7, LATE: 3, NEVER: 5, stranger: 7, maker: 8 };
export const NAMES = ['Ana', '  aNA\t', '', 'a very long name indeed, longer', '"},{"x":1', '__proto__', 'Player 8'];   // what each claimant asks to be called
export const RAID = { blocks: 110, hunger: 36, lots: [7, 9] };                           // hunger: with which the settlers of its lands begin, just above where they look for food
const J = JSON.stringify;

export async function claimsProbe(m, x, parts = PARTS) {
  const L = m.lands, ed = m.crypto.ed25519, CLAIMS = L.CLAIMS, WILD = L.WILD, out = { ms: {}, errors: {} }, G = x.setup.num.world.plots;
  const claimWith = (more) => ({ claim: { ...m.numbers.LAND_NUMBERS.claim, ...more } });
  const plus = (to, bag, times = 1) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k] * times; return to; };
  const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([k, v]) => v !== 0 && k !== 'food').sort((a, b) => (a[0] < b[0] ? -1 : 1)));

  /** Nodes of a chain with the World made and no land in it, and the same in the box; B.play(asks): a block of [participant, program, entry, input] in both. */
  async function empty(name, { people, maker, lands, count, early = null }) {
    const B = await m.programs.landsBench(ed, { texts: x.texts, input: x.setup, name, people, count }), box = new L.Lands(x.texts);
    B.differ = []; B.made = 0;
    const steps = L.worldSteps(x.setup, { ticks: TURN, lands }), all = async () => { while (B.a.queueLength > 0) B.made += (await B.block()).reasons.filter((r) => r !== 0).length; };
    for (const [entry, y] of steps.slice(0, -1)) await B.call(maker, L.WORLD, entry, y);
    await all();
    if (early) await early(B);
    await B.call(maker, L.WORLD, ...steps.at(-1));
    await all();
    for (const [entry, y] of L.claimSteps(x.setup)) await B.call(maker, CLAIMS, entry, y);
    for (const [entry, y] of L.wildSteps(x.setup, { ticks: TURN })) await B.call(maker, WILD, entry, y);
    await all();
    const su = box.setup(x.setup, { lands, ticks: TURN }); if (su.ending !== 0) throw new Error(su.text);
    box.begunAt(B.a.head.height, B.reader.read('chain.claims/open')); B.reader.known();
    B.play = async (asks) => {
      for (const [i, program, entry, y] of asks) await B.call(i, program, entry, y);
      const b = await B.block(), draw = b.block.draw;
      box.lot = (q) => { if (draw === undefined) throw new Error('a lot, and the block carries no draw'); return m.messages.lotOf(draw, CLAIMS, q); };
      box.block();
      const lots = box.applied.filter((a) => a.to === CLAIMS);
      const runs = b.block.orders.map((o, i) => ({ who: B.keys.people.findIndex((k) => k.pub === o.signer), program: o.program, entry: o.entry, ...(o.program.endsWith('.agent') ? { agent: true, ending: b.block.receipts[i].ending, text: '' } : box.call(o.program, o.entry, JSON.parse(o.input), o.signer)) }));
      runs.forEach((r, i) => { if ((r.ending === 0) !== (b.reasons[i] === 0) || box.height !== b.height) B.differ.push([b.height, r.program, r.entry, b.reasons[i], r.text]); });
      B.reader.known();
      return { ...b, runs, lots, drawn: draw !== undefined };
    };
    return { B, box };
  }
  /** What of chain.claims, chain.wild and the lands is not the same on the chain and in the box: names of keys or plots. */
  function unlike(B, box) {
    const pairs = JSON.parse(B.a.snapshotText()).pairs, of = (list) => new Map([...list].filter(([k]) => /^chain\.(claims|wild)\//.test(k) && !k.endsWith('/by')).map(([k, v]) => [k, k.startsWith(WILD) ? v.replace(/"by":\d+/g, '"by":0') : v]));
    const a = of(pairs), b = of(box.state.pairs()), bad = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
    const land = (g, p) => { const l = g.pairs(p); return l.some(([k]) => k === 'turn') ? m.programs.settled(l) : J(l); };
    for (const p of box.owners.keys()) if (land(B, p) !== land(box, p)) bad.push('land ' + p);
    return bad;
  }
  /** All that is kept of nodes and goods, from the keys alone: {nodes: id -> {plot: its keeper's, ...}, twice: ids with two keepers, goods}. Before a claimed land begins its own are where chain.claims wrote them. */
  function kept(B) {
    const g = B.reader, nodes = new Map(), twice = [], goods = {};
    const add = (plot, list) => { for (const [id, n] of Object.entries(list || {})) { if (nodes.has(id)) twice.push(id); nodes.set(id, { plot, ...n }); const good = g.num.nt[n.kind].g; if (good) plus(goods, { [good]: n.amount }); } };
    for (let p = 0; p < G; p++) {
      const begun = g.begun(p), first = g.owners.has(p) && !begun ? g.read(`${CLAIMS}/land/${p}`) : null;
      add(p, g.kept(p));
      if (first) { add(p, first.nodes); plus(goods, first.stock.goods); }
      if (begun) { plus(goods, g.own(p, 'stock').goods); for (const u of g.own(p, 'units')) plus(goods, u.carry); for (const h of g.own(p, 'loot') || []) plus(goods, h.goods); }
      for (const q of g.owners.keys()) if (g.begun(q)) for (const o of (begun ? g.own(p, 'owed/' + q) : g.read(`${WILD}/${p}/owed/${q}`)) || []) if (o[0] > ((g.own(q, 'got') || {})[p] || 0)) plus(goods, o[2]);
    }
    return { nodes, twice, goods: clean(goods) };
  }

  const run = {
    async world() {
      const lands = claimWith({ every: WORLD.every, rename: WORLD.rename }), o = { refused: [], drawn: [], first: [], renames: [], turns: {}, unlike: [], twice: [], goods: [], grew: [], frozen: [], draws: [], forged: null, visit: null, begins: {} };
      const early = async (B) => {
        o.early = { why: JSON.parse((await B.a.view(CLAIMS, 'plan', J({ name: 'Ana', who: B.pub(0) }))).result).why };
        await B.call(0, CLAIMS, 'claim', { name: 'Ana' }); o.early.reasons = (await B.block()).reasons;
      };
      const { B, box } = await empty(x.names.world, { people: 9, maker: PEOPLE.maker, lands, count: 3, early }), g = B.reader, who = (i) => B.pub(i), landOf = (i) => L.LAND + '.' + who(i);
      const plot = (i) => g.read(`${CLAIMS}/of/${who(i)}`), signed = async (b) => { b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b))); return m.canon.canon(b); };
      // the author's block as another node is given it: changed and signed again, before the true one is published
      const author = B.a.author.bind(B.a); let tamper = null;
      B.a.author = async () => { const r = await author(); if (tamper) await tamper(r.text); return r; };
      const other = B.nodes[1], change = async (text, f) => { const b = m.canon.parseCanon(text), was = J(other.head); await f(b); const r = await other.receive(await signed(b)); return [r.ok, r.why || null, J(other.head) === was]; };
      const drawAt = (h, key = B.keys.author) => key.sign(m.chain.drawText(B.gh, h));
      const forge = async (text) => {
        const h = m.canon.parseCanon(text).height, has = m.canon.parseCanon(text).draw !== undefined;
        if (!has && !o.needless) o.needless = await change(text, async (b) => { b.draw = await drawAt(h); });
        if (has && !o.forged) o.forged = { without: await change(text, (b) => { delete b.draw; }), ofAnother: await change(text, async (b) => { b.draw = await drawAt(h - 1); }), ofAParticipant: await change(text, async (b) => { b.draw = await drawAt(h, B.p(1)); }) };
      };
      tamper = forge;
      // a program that claims for its owner
      await B.order(B.p(PEOPLE.stranger), m.links.mine6('agent', { source: 'fn main(x) { return call("chain.claims:claim", {name: "A program"}); }\n', reach: { read: ['chain.*'], write: ['{self}/*'] } }));
      box.block(); o.installed = (await B.block()).reasons; if (box.height !== B.a.head.height) throw new Error('the box is at another block');
      const start = kept(B), wild = new Set(start.nodes.keys()), told = new Set(), changed = new Map(), emptied = new Map(); let goods = start.goods, last = start, snapshot = null, half = null, scene = null;
      const say = (r) => { const t = [r.who, r.entry, r.text]; if (r.ending !== 0 && !told.has(J(t))) { told.add(J(t)); o.refused.push(t); } };
      const frozen = () => JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(WILD + '/'));
      for (let n = 0; n < WORLD.blocks; n++) {
        const asks = [], claims = g.claims(), height = B.a.head.height + 1, count = g.owners.size, renames = [];
        // whose turn to claim it is asks first; the others who have no land ask behind it, to be refused
        if (count < PEOPLE.claim) for (let k = 0; k < PEOPLE.claim; k++) { const i = (count + k) % PEOPLE.claim; if (plot(i) === null || (n < 12 && k < 2)) asks.push([i, CLAIMS, 'claim', { name: NAMES[i] }]); }
        if (n === 1) asks.push([PEOPLE.stranger, CLAIMS, 'claim', { name: 'x'.repeat(41) }], [PEOPLE.stranger, CLAIMS, 'rename', { player: 'Nobody' }], [PEOPLE.stranger, CLAIMS, 'land', { plot: 1 }], [PEOPLE.stranger, CLAIMS, 'lot', who(PEOPLE.stranger)], [PEOPLE.stranger, CLAIMS, 'again', {}]);
        for (let i = 0; i < PEOPLE.claim; i++) {
          const p = plot(i); if (p === null) continue;
          const at = (o.begins[i] || {}).called, hold = i === PEOPLE.NEVER || (scene && scene.owner === i && !scene.go) || (i === PEOPLE.LATE && at !== undefined && height <= at + 6 && !g.begun(p));
          if (!hold) asks.push([i, landOf(i), 'turn', {}]);
        }
        if (n === 40) asks.push([PEOPLE.stranger, 'chain.land.' + who(PEOPLE.NEVER), 'turn', {}]);
        // names: at once, too soon, and when it may be again; and what no text may be
        const name = (i, y) => { renames.push([i, y]); asks.push([i, CLAIMS, 'rename', y]); };
        if (n === 42) name(0, { player: ' PLAYER   3 ', name: ' The <b>Hill</b>\u0007 ', description: 'line\none', color: '#A0b1C2' });
        if (n === 44) { name(0, { player: 'Zed' }); name(1, { color: 'red' }); name(1, { name: '\u0000 ' }); name(1, { name: 'n'.repeat(41) }); name(1, { description: 'd'.repeat(301) }); name(1, { name: 'good', color: '#12345g' }); name(1, { player: '\t' }); name(1, { name: 'n'.repeat(40), description: 'd'.repeat(300) }); }
        if (n === 42 + WORLD.rename - 1) name(0, { player: 'Zed' });
        if (n === 42 + WORLD.rename) name(0, { player: 'Zed' });
        if (n === 46) asks.push([PEOPLE.stranger, who(PEOPLE.stranger) + '.agent', 'main', 0]);
        // the scene: a settler of a land that has begun at a node of the wild beside the plot just drawn; later one of the land that has begun there
        // (the first alone; the others once it digs, so that they still dig when it has its load)
        for (const [k, s] of (scene ? scene.rows : []).entries()) if (!s.sent && (k === 0 || scene.rows[0].digs)) { s.sent = height; asks.push([scene.by, landOf(scene.by), 'order', { units: [s.unit], order: { type: 'gather', nodeId: s.node, plotId: scene.plot } }]); }
        if (scene && !scene.own && g.begun(scene.plot)) {
          // its own settler to a full node that chain.wild kept, the nearest to the stockpile that no visitor was sent to
          const [x0, z0] = g.own(scene.plot, 'land').stockpile, far = Object.entries(g.own(scene.plot, 'nodes')).filter(([id, z]) => !z.own && (z.kind === 'tree' || z.kind === 'rock') && z.amount === z.max && !scene.rows.some((s) => s.node === id)).map(([id, z]) => [Math.hypot(z.x - x0, z.z - z0), id]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
          const u = g.own(scene.plot, 'units')[0].id; Object.assign(scene, { own: u, at: far[0][1] }); asks.push([scene.owner, landOf(scene.owner), 'order', { units: [u], order: { type: 'gather', nodeId: scene.at } }]);
        }

        const waits = claims.waits !== null, free = waits ? g.read(CLAIMS + '/holders').map((w, p) => [w, p]).filter(([w, p]) => w === '' && p !== m.numbers.LAND_NUMBERS.claim.crater).map(([, p]) => p) : null;
        if (waits && snapshot === null && n > 10) { snapshot = B.a.snapshotText(); half = B.a.head.height; }
        const b = await B.play(asks);
        b.runs.forEach(say); for (const r of b.runs) if (r.agent) o.agent = r.ending !== 0;
        o.draws.push([b.drawn, b.lots.length]);
        for (const [i, y] of renames) { const r = b.runs.filter((q) => q.who === i && q.entry === 'rename')[renames.filter((z) => z[0] === i).findIndex((z) => z[1] === y)]; o.renames.push({ i, y, height: b.height, text: r.ending === 0 ? '' : r.text, player: g.player(plot(i)), info: g.info(plot(i)) }); }
        if (b.lots.length) {
          // the plot, reckoned here from the block's own draw by the rule blockchain/CHAIN.md and game/README.md state
          const q = b.block.messages.runs.find((r) => r.to === CLAIMS), i = g.owners.size - 1, p = plot(i), at = g.read(`${CLAIMS}/land/${p}`), lot = m.crypto.hash(['erafaber-chain-lot:v1', b.block.draw, CLAIMS, CLAIMS, String(g.owners.size)].join('\n'));
          o.drawn.push({ i, p, height: b.height, want: free[parseInt(lot.slice(0, 12), 16) % free.length], fuel: b.lots[0].fuel, ran: q !== undefined, next: g.claims().next, name: g.player(p), info: g.info(p), draw: b.block.draw === await drawAt(b.height) });
          o.first.push({ p, nodes: Object.values(at.nodes).map((z) => [z.kind, z.amount, z.max, z.x, z.z, z.own]), units: at.seen.map((u) => [u.x, u.z]), needs: at.units.map((u) => u.needs), goods: at.stock.goods, room: at.stock.room });
          plus(goods, clean(at.stock.goods)); for (const z of Object.values(at.nodes)) { const good = g.num.nt[z.kind].g; if (good) plus(goods, { [good]: z.amount }); }
          if (!scene && i !== PEOPLE.NEVER && i !== PEOPLE.LATE) scene = visit(i, p);
        }
        // what a call of its first turns said
        for (const r of b.runs) if (r.entry === 'turn' && r.ending === 0 && r.who < PEOPLE.claim) {
          const t = o.begins[r.who] || (o.begins[r.who] = {}); if (t.begun !== undefined) { if (r.result.ticks !== TURN) t.few = (t.few || 0) + 1; continue; }
          t.first ??= b.height; if (r.result.begun) t.begun = b.height; else { t.called ??= b.height; if (g.read(landOf(r.who) + '/begin').at === b.height) (t.calls ??= []).push(b.height); }
        }
        // one keeper a node, all goods
        const now = kept(B);
        for (const [id, z] of now.nodes) {
          const w = last.nodes.get(id); if (!w) continue; const { g: good, rg } = g.num.nt[z.kind];
          if (z.amount === 0 && w.amount > 0) emptied.set(id, b.height);
          if (z.amount > w.amount) { if (w.amount > 0 || b.height - (emptied.get(id) ?? b.height) < Math.floor((rg - 1) / TURN)) o.grew.push([b.height, id, w.amount, z.amount]); if (good) plus(goods, { [good]: z.amount - w.amount }); }
        }
        if (now.twice.length) o.twice.push([b.height, now.twice.slice(0, 4)]);
        const gone = [...wild].filter((id) => !now.nodes.has(id)); if (gone.length) o.twice.push([b.height, 'gone', gone.slice(0, 4)]);
        if (J(clean(goods)) !== J(now.goods) && o.goods.length < 3) o.goods.push([b.height, clean(goods), now.goods]);
        last = now;
        // chain.wild writes nothing more of a plot whose land has begun
        const mine = frozen();
        for (const p of g.owners.keys()) if (g.begun(p)) { const t = J(mine.filter(([k]) => k.startsWith(`${WILD}/${p}/`))); if (!changed.has(p)) changed.set(p, t); else if (changed.get(p) !== t) o.frozen.push([b.height, p]); }
        if (scene) watch(b.height, now);
        if (n % 10 === 9) o.unlike.push(...unlike(B, box).map((k) => [b.height, k]));
      }
      /** The nearest land that has begun, its settlers and a node of the wild near plot p for each: trees and rocks, one after another from its stockpile. Null: none is near. */
      function visit(owner, p) {
        const list = Object.entries(g.kept(p) || {}).filter(([, z]) => (z.kind === 'tree' || z.kind === 'rock') && z.amount === z.max), S = x.setup.num.world.step, far = [];
        for (let i = 0; i < PEOPLE.claim; i++) { const q = plot(i); if (q === null || q === p || !g.begun(q) || i === PEOPLE.LATE) continue; const [x0, z0] = g.own(q, 'land').stockpile; for (const [id, z] of list) far.push([Math.hypot(z.x + (p % 5 - q % 5) * S - x0, z.z + (Math.floor(p / 5) - Math.floor(q / 5)) * S - z0), i, id, z.amount]); }
        far.sort((a, b) => a[0] - b[0] || (a[2] < b[2] ? -1 : 1));
        if (!far.length || far[0][0] > 1.5 * S) return null;
        const by = far[0][1], units = g.own(plot(by), 'units'), rows = far.filter((f) => f[1] === by).slice(0, units.length).map(([, , node, amount], k) => ({ unit: units[k].id, node, amount, wild: 0, land: 0, load: 0, digs: false }));
        return { owner, plot: p, by, rows, begun: null, go: false };
      }
      /** What the scene came to: of each visitor's node the goods given while chain.wild kept it and after, the most each settler carried, and how the node was in the block the land began. */
      function watch(height, now) {
        const begun = g.begun(scene.plot), us = g.own(plot(scene.by), 'units'), carried = (u) => Object.values(u.carry).reduce((a, v) => a + v, 0);
        for (const s of scene.rows) {
          const z = now.nodes.get(s.node), u = us.find((q) => q.id === s.unit), gave = s.amount - z.amount;
          if (gave > 0) { if (begun && scene.begun !== null) s.land += gave; else s.wild += gave; }
          s.amount = z.amount; s.load = Math.max(s.load, carried(u)); s.digs = u.dug.some((d) => d[1] === s.node);
          if (begun && scene.begun === null) s.taken = [z.plot === scene.plot, z.own, z.amount, s.digs];
        }
        if (begun && scene.begun === null) scene.begun = height;
        // the land is asked to begin once chain.wild has given the first its load, another still digging
        if (!scene.go && scene.rows[0].wild > 0 && scene.rows.some((s) => s.digs && s.wild === 0)) { scene.go = true; scene.from = height; }
        if (scene.own) { const z = now.nodes.get(scene.at); scene.load = Math.max(scene.load || 0, carried(g.own(scene.plot, 'units').find((q) => q.id === scene.own))); scene.left = [z.amount, z.max, z.plot === scene.plot]; }
      }
      o.visit = scene; o.plots = [...g.owners.keys()]; o.never = { begun: g.begun(plot(PEOPLE.NEVER)), kept: Object.keys(g.kept(plot(PEOPLE.NEVER)) || {}).length }; o.names = g.read(CLAIMS + '/names'); o.wild = wild.size; o.last = last.nodes.size;
      o.plan = JSON.parse((await B.a.view(CLAIMS, 'plan', J({ name: 'zed', who: who(PEOPLE.stranger) }))).result);
      tamper = null; await m.programs.lateNodes(ed, B, snapshot, half);
      return { ...o, half, waited: snapshot !== null, made: B.made, differ: B.differ, failing: B.checks.filter((c) => !c.ok).map((c) => c.what + ' ' + J(c.got).slice(0, 200)), late: B.checks.filter((c) => /^a node/.test(c.what)).length, heads: new Set(B.nodes.map((k) => k.head.hash)).size, head: B.a.head, chain: B.genesis.chain };
    },

    async raid() {
      const dbl = m.load.doubleOf, C = m.numbers.LAND_NUMBERS.claim, { food, ...stock } = C.stock, soon = [...C.needs]; soon[0] = x.soon;
      const { B, box } = await empty(x.names.raid, { people: 4, maker: 3, lands: claimWith({ every: 1, needs: soon, stock }), count: 2 }), g = B.reader, o = { notices: [], raids: [], refused: [], plots: [], carried: 0, lost: {} };
      const plot = (i) => g.read(`${CLAIMS}/of/${B.pub(i)}`), memory = [{}, {}, {}], before = [null, null, null]; let pair = null;
      for (let n = 0; n < RAID.blocks; n++) {
        const asks = [];
        for (let i = 0; i < 3; i++) { if (plot(i) === null) { if (g.owners.size === i && g.claims().waits === null) asks.push([i, CLAIMS, 'claim', { name: ['Ana', 'Ben', 'Cora'][i] }]); } else asks.push([i, 'chain.land.' + B.pub(i), 'turn', {}]); }
        if (!pair && [0, 1, 2].every((i) => plot(i) !== null && g.begun(plot(i)))) {
          const d = (a, b) => Math.hypot(a % 5 - b % 5, Math.floor(a / 5) - Math.floor(b / 5)), all = [[0, 1], [0, 2], [1, 2]].sort((a, b) => d(plot(a[0]), plot(a[1])) - d(plot(b[0]), plot(b[1])));
          pair = all[0]; o.pair = pair; o.stock = g.own(plot(pair[1]), 'stock').goods;
          asks.unshift([pair[0], 'chain.land.' + B.pub(pair[0]), 'order', { units: g.own(plot(pair[0]), 'units').map((u) => u.id), order: { type: 'raid', plotId: plot(pair[1]) } }]);
        }
        const b = await B.play(asks); for (const r of b.runs) if (r.ending !== 0) o.refused.push([b.height, r.entry, r.text]);
        for (let i = 0; i < 3; i++) {
          const p = plot(i); if (p === null) continue;
          const after = g.told(p, b.height), r = m.notices.noticesOf({ memory: memory[i], before: before[i], after, orders: b.runs.filter((q) => q.who === i && q.ending === 0 && q.entry !== 'claim').map((q) => ({ entry: q.entry, input: q.entry === 'order' ? JSON.parse(b.block.orders[b.runs.indexOf(q)].input) : {}, result: q.result })) });
          memory[i] = r.memory; before[i] = after; for (const e of r.list) o.notices.push([i, b.height, e.key, e.text]);
        }
        if (pair) {
          // what the raided land's own keys say it owes the raiders, block by block: the goods of its first notice
          for (const e of g.own(plot(pair[1]), 'owed/' + plot(pair[0])) || []) if (!o.raids.some((r) => r[0] === e[0] && r[1] === e[1])) o.raids.push([e[0], e[1], e[2]]);
          for (const u of g.own(plot(pair[0]), 'units')) o.carried = Math.max(o.carried, Object.values(u.carry).reduce((a, v) => a + v, 0));
        }
      }
      const V = plot(pair[1]); o.left = g.own(V, 'stock').goods; o.gained = g.own(plot(pair[0]), 'stock').goods;
      o.hunger = [0, 1, 2].map((i) => Math.min(...g.own(plot(i), 'units').map((u) => dbl(u.needs[0]))) < RAID.hunger); o.unlike = unlike(B, box);
      return { ...o, made: B.made, differ: B.differ, failing: B.checks.filter((c) => !c.ok).map((c) => c.what), head: B.a.head, chain: B.genesis.chain };
    },

    async full() {
      const g = new L.Lands(x.texts), su = g.setup(x.setup, { lands: claimWith({ every: 0 }), ticks: TURN }), o = { plots: [], bad: [], most: { claim: 0, lot: 0, begin: 0 }, wild: g.nodes().length }; if (su.ending !== 0) throw new Error(su.text);
      const key = (i) => m.crypto.hash('claimant ' + i); g.begunAt(5);
      for (let i = 0; i < G - 1; i++) {
        const r = g.claim(key(i), {}); if (r.ending !== 0) o.bad.push([i, r.text]); o.most.claim = Math.max(o.most.claim, r.fuel);
        g.block(); const l = g.applied.find((a) => a.to === CLAIMS); if (!l || l.ending !== 0) o.bad.push([i, 'the lot', l && l.text]); else o.most.lot = Math.max(o.most.lot, l.fuel);
        o.plots.push(g.read(`${CLAIMS}/of/${key(i)}`));
      }
      o.full = [g.claim(key(G), {}).text, g.claim(key(0), {}).text]; g.block();
      for (const last of [false, true]) { for (const p of g.owners.keys()) { const r = g.turn(p); if (r.ending !== 0 || r.result.begun !== last) o.bad.push([p, r.text || J(r.result)]); if (last) o.most.begin = Math.max(o.most.begin, r.fuel); } g.block(); }
      o.after = []; for (let i = 0; i < 4; i++) { const t = g.tick(); o.after.push([t.ending, t.result.ok]); }
      const all = [...g.owners.keys()].flatMap((p) => Object.keys(g.own(p, 'nodes'))).concat(Object.keys(g.kept(m.numbers.LAND_NUMBERS.claim.crater))); o.nodes = [all.length, new Set(all).size]; o.names = g.read(CLAIMS + '/names');
      return o;
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 5).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}
