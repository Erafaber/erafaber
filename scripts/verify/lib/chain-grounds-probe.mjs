// Units that gather on another's ground and on the ground of nobody (delivery "chain-grounds", blockchain/CONTRACT.md row 9e: chain.land,
// chain.world and chain.wild on chain version 8), run the same way in Node and in a browser's worker (chain-grounds.mjs). This module imports
// nothing: the caller hands it the chain's modules and the inputs. It judges nothing: it returns what lib/chain-grounds-checks.mjs checks, and
// everything it returns but `ms` must be equal in every engine. The count of goods, of grants and of waits is its own, not that of blockchain/test.
//
//   await groundsProbe(m, x, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {chain, crypto, Node, MemoryStorage, StateStore, lands (game/lands.js), programs (test/lands-programs.js), links (test/link-programs.js)};
// x: lib/chain-grounds-input.mjs groundsInputs()
//
//   wide      24 lands of 3 on two nodes, each settler beside a node somebody else keeps: another land's, the crater's, the wild's of either keeper. After every
//             block all goods, nodes among them; what each settler brought home. A block with grants changed by its author; a replay; a late node from a
//             snapshot taken between a grant and its taking
//   beside    the made situations `wilds` and `crater` on two nodes, ten ticks a block, against the real game: each load, and when it came home
//   last      two lands at the last five items of a vein of the crater, and two at those of a tree of a third land's
//   truce     a land stands still while another's settlers work on its ground and in the wild it keeps; orders on each side of the truce
//   goods     24 lands in the box that gather everywhere, raid and strike, orders drawn by a seeded generator, messages refused, lost and late on
//             purpose, lands that stand still: all goods, every node and every grant, after each block's messages and after its turns
//   turns     the World of `wide` in the box, begun at different heights: how long each ask waits, and whether each is said before it is given up
//   besieged  a land attacked by another while the settlers of the 22 others stand on its ground: idle, and all gathering there while programs of
//             strangers send it asks too
//   vein      the settlers of 24 lands ask for the last items of one vein of the crater in one block; alone, and with strangers who write to
//             chain.wild by dear orders and by programs
// On every chain, after every block (`written`): which keys of lands, chain.world and chain.wild changed, and whether that program had a run that may.
// And of rivals (delivery "chain-rivals", row 9e2), what each of several lands has of one node:
//   rivals    six matches in one World on two nodes, each beside the same in the real game: two equal rivals at a node of nobody's, of another land's and at the keeper's own,
//             one settler against three, one that comes 20 ticks later and one 50; then again with the participants of each two exchanged. A block with one rival's
//             share changed by its author; a replay; a late node from a snapshot taken while the asks of two rivals are out
//   pairs     29 nodes of 1 to 6 items with two lands at each, in the box, at two heights, each with the order of the names both ways round: what the lower and the higher had
//   bushes    two bushes for 900 blocks, beside the real game
//   alone     each settler alone at its node, abroad and at home: the keys of every land and of chain.wild with today's text and with that of the commit before, abroad until a land's
//             first ask; from there on each settler's loads
//   grove     (delivery "chain-fair", row 11c) a keeper's ground full of trees, its settlers and a visitor's, 1, 3, 6 and 12 a side, in the box, each match played in the real game too: what each
//             has; and 12 a side with the programs of the commit before, whose units stand at an emptied tree until its keeper has answered
export const PARTS = ['wide', 'beside', 'last', 'truce', 'goods', 'turns', 'besieged', 'vein', 'rivals', 'pairs', 'bushes', 'alone', 'grove'];
export const TURN = 10, TRUCE = 3;                                    // TRUCE: blocks, in the situations, in the game and here
export const WIDE = { blocks: 42, forgeFrom: 8 };
export const EXTRA = 12;                                              // blocks played past the last tick of a situation, for what is on its way
export const GOODS = { runs: [{ seed: 11, fate: { refused: 2, lost: 2, late: 3 }, some: null }, { seed: 12, fate: { refused: 3, lost: 3, late: 0 }, some: [1, 6, 7, 8, 13, 17], blocks: 120 },
  // rivals: every settler of a neighbourhood goes to the first two nodes of a plot. The dice say how often they meet: of seeds 13 to 18, at 33 to 111 nodes
  { seed: 15, fate: { refused: 2, lost: 2, late: 3 }, some: null, rivals: true }], blocks: 60 };
// heights: of the World's beginning (at 48 and 82 an ask was never said, when this was written); round: the blocks in which 23 other lands have had a turn, two a block, and the answer two later
export const TURNS = { heights: [48, 82, 10, 14, 30, 60, 90, 110], blocks: 60, round: 14 };
export const BESIEGED = { V: 6, A: 7, blocks: 30, strangers: 8, each: 3 };
// blocks: until the third round of asks is answered (the units ask, go on to the next vein and ask there)
export const VEIN = { blocks: 19, strangers: 10, long: 8000 };
// quiet: the blocks a land has looked round before the first order
export const RIVALS = { blocks: 22, quiet: 2 };
// hard: the same nodes once more, all of one item, messages refused, lost and late on purpose: only the goods are asked. With this height and seed two asks of one block meet
// several times: the second finds the node empty and gets nothing
export const PAIRS = { heights: [1, 40], blocks: 24, hard: { at: 23, seed: 23, fate: { refused: 2, lost: 2, late: 3 } } };
export const BUSHES = { blocks: 900, food: 20 };
export const ALONE = { wide: 40, busy: 40 };
// sizes: settlers a side; places: [keeper, visitor]; starts: [the height a match begins at, which goes into the draw, and which of the keeper's trees they begin round]; quiet: blocks before the
// first order; before: the size played again with the programs of the commit before
export const GROVE = { sizes: [1, 3, 6, 12], places: [[6, 7], [8, 7], [3, 1]], starts: [[1, 0], [2, 2], [3, 4]], amount: 8, blocks: 30, quiet: 5, before: 12 };

const J = JSON.stringify, PREFIX = 'chain.land.';
const FULL = [7036874417766400, 46];     // 100 as the lands keep it

export async function groundsProbe(m, x, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, L = m.lands, out = { ms: {}, errors: {} }, texts = x.texts, WILD = L.WILD;
  const good = (what, r) => { if (r.ending !== 0) throw new Error(`${what}: ended ${r.ending} ${r.text} (line ${r.line})`); return r; };
  const plus = (to, bag, times = 1) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k] * times; return to; };
  const sum = (bag) => Object.values(bag).reduce((a, n) => a + n, 0);
  const plotsOf = (g) => Array.from({ length: g.num.world.plots }, (_, p) => p);
  const owedBy = (g, p, q) => (g.owners.has(p) ? g.own(p, 'owed/' + q) : g.read(`${WILD}/${p}/owed/${q}`)) || [];
  const gotOf = (g, q, p) => (g.own(q, 'got') || {})[p] || 0;
  // A unit's claims (since delivery chain-fair): u.dug is [[plot, node, how many it dug there, the block it asked for them in or 0], ...]
  const dugBy = (u) => u.dug.reduce((n, d) => n + d[2], 0), askedBy = (u) => u.dug.filter((d) => d[3] > 0);
  /** What was granted and not taken: [keeper's plot, taker's plot, [height, unit, goods, x, z, the node of what was dug]]. */
  const untaken = (g) => plotsOf(g).flatMap((p) => [...g.owners.keys()].flatMap((q) => owedBy(g, p, q).filter((o) => o[0] > gotOf(g, q, p)).map((o) => [p, q, o])));

  // ---- goods: stocks, loads, weapons held, heaps, what is granted and not taken yet, and what is left in every node, each once

  const unitsOf = (g) => new Map([...g.owners.keys()].flatMap((p) => g.own(p, 'units').map((u) => [u.id, { ...u, plot: p, bag: plus(u.weapon > 0 ? { [g.num.wpn[u.weapon]]: 1 } : {}, u.carry) }])));
  /** g.kept(p), read again only when the text of either of its two keys is another. */
  const keptBy = new WeakMap();
  function keptOf(g, p) {
    if (!keptBy.has(g)) keptBy.set(g, new Map());
    const at = g.owners.has(p) ? g.name(p) : `${WILD}/${p}`, last = keptBy.get(g).get(p), now = [g.get(at + '/nodes'), g.get(at + '/taken')];
    if (last && last.now[0] === now[0] && last.now[1] === now[1]) return last.nodes;
    const nodes = g.kept(p) || {};
    keptBy.get(g).set(p, { now, nodes });
    return nodes;
  }
  function nodesOf(g) {
    const all = new Map();
    for (const p of plotsOf(g)) for (const [id, n] of Object.entries(keptOf(g, p))) { if (all.has(id)) throw new Error('two keepers of ' + id); all.set(id, { ...n, plot: p }); }
    return all;
  }
  /**
   * step(where): compares all goods with those at the step before, less what the game's death drop destroys, plus what grew. A node grows only from nothing, whole and not
   * before its time: `least` blocks after it was seen empty. taken: what nodes gave, by good
   */
  function counter(g) {
    const goodOf = (n) => g.num.nt[n.kind].g;
    const look = () => { const all = {}, nodes = nodesOf(g), units = unitsOf(g); for (const p of g.owners.keys()) { plus(all, g.own(p, 'stock').goods); for (const h of g.own(p, 'loot') || []) plus(all, h.goods); } for (const u of units.values()) plus(all, u.bag); for (const [, , o] of untaken(g)) plus(all, o[2]); for (const n of nodes.values()) if (goodOf(n)) plus(all, { [goodOf(n)]: n.amount }); return { all, nodes, units }; };
    let was = look();
    const empty = new Map(), c = { bad: [], steps: 0, dead: 0, grown: 0, begun: sum(was.all), taken: {}, nodes: was.nodes.size };
    const say = (...what) => { if (c.bad.length < 8) c.bad.push(what); };
    c.step = (where) => {
      const now = look(), want = { ...was.all };
      if (now.nodes.size !== c.nodes) say(where, 'nodes', now.nodes.size);
      for (const [id, u] of was.units) if (!now.units.has(id)) { c.dead++; for (const [k, v] of Object.entries(u.bag)) want[k] -= v - Math.floor((v * g.num.loot.drop) / 1000); }
      for (const [id, n] of now.nodes) {
        const o = was.nodes.get(id), k = goodOf(n);
        if (!Number.isInteger(n.amount) || n.amount < 0 || n.amount > n.max) say(where, id, 'holds', n.amount, 'of', n.max);
        let had = o.amount;
        if (n.amount > o.amount || (n.amount === 0 && o.amount === 0 && (n.regrow !== o.regrow || n.by !== o.by))) {
          const since = empty.get(id), least = Math.floor((g.num.nt[n.kind].rg - 1) / TURN);
          if (o.amount > 0) say(where, id, 'grew with', o.amount, 'left');
          if (since !== undefined && g.height - since < least) say(where, id, 'grew after', g.height - since, 'blocks of', least);
          had = n.max; c.grown++;
          if (k) plus(want, { [k]: n.max });
        }
        if (n.amount === 0 && had > 0) empty.set(id, g.height);
        if (k && had > n.amount) plus(c.taken, { [k]: had - n.amount });
      }
      for (const u of now.units.values()) {
        const load = sum(u.carry) + dugBy(u);
        if (!(load <= g.num.units[u.kind].carry)) say(where, u.id, 'holds and dug', load);
        // one claim a node, and only the last of them not asked for
        if (new Set(u.dug.map((d) => d[1])).size !== u.dug.length || u.dug.slice(0, -1).some((d) => !(d[3] > 0))) say(where, u.id, 'claims', J(u.dug));
      }
      const off = [...new Set([...Object.keys(want), ...Object.keys(now.all)])].filter((k) => (want[k] || 0) !== (now.all[k] || 0));
      if (off.length) say(where, Object.fromEntries(off.map((k) => [k, (now.all[k] || 0) - (want[k] || 0)])));
      was = now; c.steps++;
    };
    c.result = () => ({ bad: c.bad, steps: c.steps, dead: c.dead, grown: c.grown, begun: c.begun, taken: c.taken });
    return c;
  }
  /**
   * Every grant against the asks said: said(entries) after a block's turns, look() before it. A unit has one ask out for each node and one for goods: what is granted it for a node is once, for that ask,
   * from the keeper asked, no more than it says it dug and within 20 blocks.
   */
  function granted(g) {
    const asks = new Map(), seen = new Set(), c = { granted: 0, abroad: {}, wrong: [] };
    c.look = () => {
      for (const p of plotsOf(g)) for (const q of g.owners.keys()) for (const o of owedBy(g, p, q)) {
        const k = [p, q, o[0], o[1], o[5] || ''].join(' '), ask = asks.get(o[1] + ' ' + (o[5] || ''));
        if (seen.has(k)) continue;
        seen.add(k);
        if (ask && ask.e[0] !== 7) continue;       // a raid's, or a heap's
        c.granted++;
        const who = g.owners.has(p) ? 'lands' : 'nobody';
        c.abroad[who] = (c.abroad[who] || 0) + 1;
        if ((!ask || ask.paid || ask.e[6] !== p || sum(o[2]) > ask.e[3] || o[0] - ask.e[5] > 20) && c.wrong.length < 8) c.wrong.push([k, o[2], ask ? ask.e : null]);
        if (ask) ask.paid = true;
      }
    };
    c.said = (entries) => { for (const e of entries) if (e[0] === 3 || e[0] === 4 || e[0] === 7) { const id = e[2] + ' ' + (e[0] === 7 ? e[1] : ''), o = asks.get(id); if (!o || o.e[0] !== e[0] || o.e[5] !== e[5]) asks.set(id, { e, paid: false }); } };
    c.result = () => ({ granted: c.granted, abroad: c.abroad, wrong: c.wrong });
    return c;
  }
  /**
   * What each settler brings home: a load that was in its hands, with what its land took for it of keepers' grants since (one that waits at the stockpile puts it down in the same turn), and is no longer,
   * while it lives. asks: when it asked a keeper for what it dug at a node; waits: how long each ask was out; open(): who has one out.
   */
  function loads(g) {
    const held = new Map(), c = { brought: {}, asks: {}, waits: [] }, out = new Map(), taken = new Map();
    c.look = (at) => {
      const came = new Map();
      for (const q of g.owners.keys()) for (const p of plotsOf(g)) {
        const to = gotOf(g, q, p), from = taken.get(q + ' ' + p) || 0;
        if (to > from) for (const o of owedBy(g, p, q)) if (o[0] > from && o[0] <= to) came.set(o[1], plus({ ...(came.get(o[1]) || {}) }, o[2]));
        taken.set(q + ' ' + p, to);
      }
      for (const p of g.owners.keys()) for (const u of g.own(p, 'units')) {
        const was = plus({ ...(held.get(u.id) || {}) }, came.get(u.id) || {}), mine = askedBy(u);
        if (sum(was) > 0 && sum(u.carry) === 0) (c.brought[u.id] ||= []).push([was, at]);
        held.set(u.id, u.carry);
        for (const [id, w] of [...out]) if (w.unit === u.id && !mine.some((d) => d[1] === w.node && d[3] === w.block)) { c.waits.push([p, u.id, at, at - w.at]); out.delete(id); }
        for (const d of mine) { const id = [u.id, d[1], d[3]].join(' '); if (!out.has(id)) { out.set(id, { unit: u.id, node: d[1], block: d[3], at }); (c.asks[u.id] ||= []).push(at); } }
      }
    };
    c.open = () => [...new Set([...out.values()].map((w) => w.unit))];
    return c;
  }
  /** Settlers whose land has asked a keeper for what they dug and has no answer yet, by node: [[node, [[plot, unit, items, the block it was asked in], ...]], ...]. */
  const asking = (g) => { const by = new Map(); for (const p of g.owners.keys()) for (const u of g.own(p, 'units')) for (const d of askedBy(u)) by.set(d[1], [...(by.get(d[1]) || []), [p, u.id, d[2], d[3]]]); return [...by]; };
  /** Items of a match's good that came into each settler's hands, counted as lib/chain-grounds-input.mjs counts the game's: of(units) of them all. */
  function hands(g, matches) {
    const held = new Map(), all = new Map(), goodOf = new Map(matches.flatMap((q) => q.sides.flatMap((z) => z.units.map((id) => [id, q.good]))));
    return {
      look: () => { for (const p of g.owners.keys()) for (const u of g.own(p, 'units')) { const n = u.carry[goodOf.get(u.id)] || 0; all.set(u.id, (all.get(u.id) || 0) + Math.max(0, n - (held.get(u.id) || 0))); held.set(u.id, n); } },
      of: (units) => units.reduce((a, id) => a + (all.get(id) || 0), 0),
    };
  }

  // ---- chains

  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + J(c.got));
  const ends = (b) => b.block.receipts.map((r) => (r.ending === 0 ? 0 : r.reason || 'ended ' + r.ending));
  const mailOf = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
  /** Names of the programs of the World whose keys a block changed though none had a run that may: a land, an order of its participant or a message; chain.wild, a message; chain.world and chain.claims, never. */
  function watcher(B) {
    const keys = () => new Map(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(PREFIX) || k.startsWith('chain.world/') || k.startsWith(L.CLAIMS + '/') || k.startsWith(WILD + '/')));
    let before = keys();
    const w = { strange: [], byMessage: 0, wild: 0 };
    w.look = (b) => {
      const now = keys(), may = new Set(mailOf(b).runs.filter((r) => r.ending === 0).map((r) => r.to)), own = new Set();
      b.block.orders.forEach((o, i) => { if (b.block.receipts[i].ending === 0 && o.program === PREFIX + o.signer) own.add(o.program); });
      const names = new Set();
      for (const k of new Set([...before.keys(), ...now.keys()])) if (before.get(k) !== now.get(k)) names.add(k.slice(0, k.indexOf('/')));
      for (const n of names) { if (own.has(n)) continue; if (n !== 'chain.world' && n !== L.CLAIMS && may.has(n)) { if (n === WILD) w.wild++; else w.byMessage++; } else if (w.strange.length < 8) w.strange.push([b.height, n]); }
      before = now;
    };
    return w;
  }
  /** A chain of two nodes with the default budgets, the World made, chain.world and chain.wild sealed, every land begun; watched from here on. lands: numbers of the lands changed (a shorter truce); swap: pairs of plots whose participants, and so whose names, change places. */
  async function chainOf(name, input, { people = 0, lands = {}, before = null, swap = [] } = {}) {
    const held = input.owners.filter((o) => o !== '').length, B = await P.landsBench(ed, { texts, input, count: 2, people: held + 1 + people, name: 'verify grounds ' + name });
    if (swap.length) {
      const who = new Map(swap.flatMap(([a, b]) => [[a, B.plots.indexOf(b)], [b, B.plots.indexOf(a)]]));
      B.of = (p) => who.get(p) ?? B.plots.indexOf(p);
      B.reader = new L.LandsReader(input.num, (k) => B.a.read(k), new Map(B.plots.map((p) => [p, B.pub(B.of(p))])));
    }
    B.made = 0;
    // the lands a block after the World: chain.claims reads what chain.world holds as the last block left it
    for (const [entry, y] of L.worldSteps(input, { ticks: TURN, lands })) await B.call(held, L.WORLD, entry, y);
    while (B.a.queueLength > 0) B.made += ends(await B.block()).filter((r) => r !== 0).length;
    for (const [entry, y] of L.claimSteps(input, { owner: (p) => B.pub(B.of(p)) })) await B.call(held, L.CLAIMS, entry, y);
    for (const [entry, y] of L.wildSteps(input, { ticks: TURN })) await B.call(held, WILD, entry, y);
    while (B.a.queueLength > 0) B.made += ends(await B.block()).filter((r) => r !== 0).length;
    await B.turns();
    B.made += ends(await B.block()).filter((r) => r !== 0).length;
    if (before) await before(B, held + 1);
    B.watched = watcher(B);
    B.texts = [];
    const block = B.block.bind(B);
    B.block = async (whole = block) => { const b = await whole(); B.watched.look(b); return b; };
    return B;
  }
  const ended = (B) => ({ chain: B.genesis.chain, made: B.made, failing: failing(B), strange: B.watched.strange, byMessage: B.watched.byMessage, wild: B.watched.wild, head: B.a.head });
  /** The messages that wait for a program after a block: what was said to it in this one, and is applied at the start of the next. */
  const waiting = async (B, name) => (await B.a.messages(name)).first.map((q) => [q.from, typeof q.value === 'string' ? JSON.parse(q.value) : q.value]);
  const askEntries = async (B) => { const list = []; for (const n of [WILD, ...B.plots.map((p) => B.name(p))]) for (const [, v] of await waiting(B, n)) if (Array.isArray(v)) list.push(...v); return list; };
  /** Another node given the blocks after its own: null, or [height, why]. */
  const follow = async (B, node) => { for (let h = node.head.height + 1; h <= B.a.head.height; h++) { const r = await node.receive(await B.a.blockText(h)); if (!r.ok) return [h, r.why]; } return null; };
  const alike = (B, node) => J(node.head) === J(B.a.head) && node.snapshotText() === B.a.snapshotText();

  /**
   * A block whose author first signs others: as its own, but for grants of it changed (what), and but for the record of a keeper's run. Then the true one. pick(grants of this block, as
   * untaken gives them): [[grant, how much more of each good], ...] or null, not this block. o.forged: null until it is done
   */
  function forging(B, o, what, pick) {
    /** Signed again as the forged ones are, the true block is the author's to the letter. */
    const signed = async (b) => { const z = { ...b }; delete z.sig; return (await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(z)))) === b.sig; };
    return async () => {
      const g = B.reader, before = J(B.nodes[1].head), text = (await B.a.author()).text, h = B.a.head.height, other = B.nodes[1], b = JSON.parse(text);
      const changes = o.forged === null ? pick(untaken(g).filter(([, , r]) => r[0] === h)) : null;
      if (changes) {
        const pairs = JSON.parse(B.a.snapshotText()).pairs, now = new Map(pairs);
        const digest = (list) => m.StateStore.fromPairs(list).digest(), sign = async (y) => { const z = { ...y }; delete z.sig; z.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(z))); return m.chain.blockText(z); };
        for (const [[p, q, r], by] of changes) {
          const key = g.owners.has(p) ? `${B.name(p)}/owed/${q}` : `${WILD}/${p}/owed/${q}`;
          now.set(key, J(JSON.parse(now.get(key)).map((z) => (z[0] === r[0] && z[1] === r[1] ? [z[0], z[1], Object.fromEntries(Object.entries(z[2]).map(([w, v]) => [w, v + by])), ...z.slice(3)] : z))));
        }
        o.forged = { digest: digest(pairs) === b.state, rows: [] };
        const runs = b.messages.runs.map((z, i) => (i === 0 ? { ...z, digest: m.crypto.hash('another grant') } : z));
        for (const [say, y] of [[what, { ...b, state: digest(pairs.map(([w]) => [w, now.get(w)])) }], ['the record of the keeper\'s run changed', { ...b, messages: { ...b.messages, runs } }]]) {
          const got = await other.receive(await sign(y));
          o.forged.rows.push([say, got.ok, got.why || '', J(other.head) === before]);
        }
      }
      const got = await other.receive(text);
      if (o.forged !== null && o.forged.honest === undefined) o.forged.honest = [await signed(b), got.ok && J(other.head) === J(B.a.head)];
      if (!got.ok) throw new Error('the other node refused a block: ' + got.why);
      return { height: h, reasons: b.receipts.map((z) => z.reason), block: b };
    };
  }

  /** A made situation on a chain, its lands alone held, for its ticks and some blocks more; quiet(n): the plot whose participant sends nothing in block n; each(n, B): after it. */
  async function play(name, { quiet = () => -1, each = null, opts = {} } = {}) {
    const s = x.situations[name], B = await chainOf(name, s.setup, opts), g = B.reader, c = counter(g), l = loads(g), k = granted(g), o = { late: 0, refused: [], rows: [] }, blocks = s.ticks / TURN + EXTRA, seen = new Set();
    l.look(0);
    for (let n = 0; n < blocks; n++) {
      for (const q of s.orders[n * TURN] || []) await B.ask(q.plot, 'order', { units: q.units, order: q.order });
      const awake = B.plots.filter((p) => p !== quiet(n)), was = awake.map((p) => B.tick(p));
      await B.turns(awake);
      const b = await B.block();
      for (const r of ends(b)) if (r !== 0) o.refused.push([n, r]);
      awake.forEach((p, i) => { if (B.tick(p) !== was[i] + TURN) o.late++; });
      c.step(n + 1); l.look((n + 1) * TURN); k.look(); k.said(await askEntries(B));
      for (const [p, q, r] of untaken(g)) { const id = J([p, q, r[0], r[1]]); if (!seen.has(id)) { seen.add(id); o.rows.push([p, q, r[1], r[2], n + 1]); } }
      if (each) await each(n, B);
    }
    const units = Object.fromEntries(B.plots.flatMap((p) => g.own(p, 'units').map((u) => [u.id, { plot: p, ask: u.ask, dug: u.dug.length, carry: u.carry, order: u.order.type, state: u.state }])));
    return { ...o, B, brought: l.brought, asks: l.asks, waits: l.waits, open: l.open(), goods: c.result(), grants: k.result(), units, stock: Object.fromEntries(B.plots.map((p) => [p, g.own(p, 'stock').goods])), nodes: Object.fromEntries([...nodesOf(g)].map(([id, n]) => [id, n.amount])) };
  }
  const shown = ({ B, nodes, ...o }) => ({ ...o, nodes: m.crypto.hash(J(nodes)), ...ended(B) });

  const run = {
    async wide() {
      const { setup, orders } = x.wide, B = await chainOf('wide', setup), g = B.reader, all = nodesOf(g), kindOf = {}, o = { refused: 0, forged: null, late: null, sent: {}, home: {}, ticks: 0 };
      for (const q of orders) {
        const n = all.get(q.order.nodeId), held = g.owners.has(n.plot);
        kindOf[q.units[0]] = n.own ? (held ? 'another land\'s ground' : 'the crater') : held ? 'the wild a land keeps' : 'the wild nobody\'s keeper has';
        o.sent[kindOf[q.units[0]]] = (o.sent[kindOf[q.units[0]]] || 0) + 1;
        await B.ask(q.plot, 'order', { units: q.units, order: q.order });
      }
      const c = counter(g), l = loads(g), k = granted(g), begun = Object.fromEntries(B.plots.map((p) => [p, sum(g.own(p, 'stock').goods)])), first = {}, open = [];
      let snapshot = null;
      l.look(0);
      const lying = forging(B, o, 'a grant of one more', (fresh) => (fresh.length > 0 ? [[fresh[0], 1]] : null));
      for (let n = 1; n <= WIDE.blocks; n++) {
        await B.turns();
        const b = n >= WIDE.forgeFrom && o.forged === null ? await B.block(lying) : await B.block();
        o.refused += ends(b).filter((r) => r !== 0).length;
        c.step(n); l.look(n * TURN); k.look(); k.said(await askEntries(B));
        const now = untaken(g);
        if (snapshot === null && now.length >= 3 && now.some(([p]) => !g.owners.has(p)) && now.some(([p]) => g.owners.has(p))) { snapshot = { text: B.a.snapshotText(), height: b.height, digest: m.crypto.hash(J(now)) }; open.push(...now); }
      }
      o.ticks = [...new Set(B.plots.map((p) => B.tick(p) - setup.tick))].sort((a, b) => a - b);
      for (const [id, list] of Object.entries(l.brought)) { const w = kindOf[id]; if (w) { first[id] = list; const h = (o.home[w] ||= { settlers: 0, goods: 0 }); h.settlers++; h.goods += list.reduce((a, [bag]) => a + sum(bag), 0); } }
      // what a stock has more is what its settlers put down
      o.stocks = B.plots.map((p) => [p, sum(g.own(p, 'stock').goods) - begun[p], g.own(p, 'units').reduce((a, u) => a + (l.brought[u.id] || []).reduce((d, [bag]) => d + sum(bag), 0), 0)]).filter(([, a, b]) => a !== b);
      const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
      const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage });
      const from = late.head.height;
      o.replay = [await follow(B, fresh), alike(B, fresh)];
      o.late = { from, at: snapshot.height, open: open.length, wild: open.filter(([p]) => !g.owners.has(p)).length, after: B.a.head.height - from, refused: await follow(B, late), same: alike(B, late), taken: open.filter(([p, q, r]) => gotOf(g, q, p) >= r[0]).length };
      return { ...o, waits: l.waits, goods: c.result(), grants: k.result(), loads: m.crypto.hash(J(first)), ...ended(B) };
    },

    async beside() {
      const o = {};
      for (const name of ['wilds', 'crater']) {
        const r = await play(name), s = x.situations[name];
        o[name] = { ...shown(r), loads: s.lands.flatMap((p) => Object.entries(r.units).filter(([, u]) => u.plot === p).map(([id]) => id)).map((id) => [id, s.brought[id] || [], r.brought[id] || []]), game: s.stock };
      }
      return o;
    },

    async last() {
      const s = x.situations.last, at = [...new Set(s.orders[0].map((q) => q.order.nodeId))], r = await play('last');
      const plotOf = Object.fromEntries(s.orders[0].map((q) => [q.order.nodeId, q.order.plotId]));
      return { ...shown(r), sent: s.orders[0].map((q) => [q.units[0], q.order.nodeId]), left: at.map((id) => r.nodes[id]), at, plotOf, game: Object.fromEntries(Object.entries(s.brought)) };
    },

    async truce() {
      const s = x.situations.truce, V = s.truce.plot, from = s.truce.from / TURN, o = { V, from, rows: [], orders: {} }, own = s.orders[0][0], wild = s.orders[0][1], A = own.plot;
      const r = await play('truce', { opts: { lands: { truce: TRUCE } }, quiet: (n) => (n >= from ? V : -1), each: async (n, B) => {
        const g = B.reader, us = g.own(A, 'units'), dug = (id) => dugBy(us.find((z) => z.id === id)), kept = g.kept(V);
        o.rows.push([n, B.a.head.height - g.own(V, 'pace').awake, kept[own.order.nodeId].amount, kept[wild.order.nodeId].amount, dug(own.units[0]), dug(wild.units[0])]);
      } });
      // the third settler of A, told to go to each when the land has long been in truce
      const { B } = r, third = B.reader.own(A, 'units').map((u) => u.id).find((id) => id !== own.units[0] && id !== wild.units[0]);
      for (const [what, q] of [['its own ground', own], ['the wild it keeps', wild]]) { await B.ask(A, 'order', { units: [third], order: q.order }); o.orders[what] = ends(await B.block()); }
      return { ...shown(r), ...o, home: r.brought[wild.units[0]] || [], ownHome: r.brought[own.units[0]] || [], game: s.brought };
    },

    async goods() {
      const o = {};
      for (const { seed, fate: F, some, rivals = false, blocks = GOODS.blocks } of GOODS.runs) {
        const roll = dice(seed), g = new L.Lands(texts), input = some === null ? x.busy : { ...x.busy, owners: x.busy.owners.map((w, p) => (some.includes(p) ? w : '')), units: x.busy.units.filter((u) => some.includes(u[3])) };
        // shared, own: nodes at which units of several lands had dug, each block, and those of them with one of the keeper's own; several, keepers: units with asks out at several nodes, and of several keepers
        const seen = { applied: 0, refused: 0, lost: 0, late: 0, slept: 0, orders: 0, no: 0, several: 0, keepers: 0,...(rivals ? { shared: 0, own: 0 } : {}) };
        good('the World', g.setup(input, { ticks: TURN }));
        const plots = [...g.owners.keys()], every = plotsOf(g), asleep = new Map(), few = (nodes) => Object.fromEntries(Object.entries(nodes).map(([id, n]) => [id, n.amount > 0 ? { ...n, amount: Math.min(n.max, 1 + roll(6)) } : n]));
        for (const p of plots) {
          g.put(p, 'stock', { goods: { iron_tools: 1 }, room: 5000 });
          g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, needs: u.needs.map(() => FULL), weapon: roll(3) ? 0 : 1, carry: {} })));
        }
        for (const p of every) { if (g.owners.has(p)) g.put(p, 'nodes', few(g.own(p, 'nodes'))); else if (g.kept(p)) g.state.apply([[`${WILD}/${p}/nodes`, J(sorted(few(g.kept(p))))]]); }
        g.block();
        g.fate = fateOf(roll, F, seen);
        const c = counter(g), k = granted(g);
        const near = (p) => { const list = every.filter((q) => Math.abs((q % 5) - (p % 5)) + Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) <= 1); return list[roll(list.length)]; };
        for (let n = 0; n < blocks; n++) {
          for (const p of plots) {
            if (roll(45) === 0) asleep.set(p, n + 3 + roll(20));
            for (const u of g.own(p, 'units')) if ((u.order.type === 'idle' && roll(2)) || roll(35) === 0) {
              const q = near(p), foes = q !== p && g.owners.has(q) ? g.own(q, 'units') : [], list = Object.entries(g.kept(q) || {}).filter(([, z]) => g.num.nt[z.kind].g), w = roll(12);
              const order = w === 0 && foes.length ? { type: 'raid', plotId: q } : w === 1 && foes.length ? { type: 'attack', target: { id: foes[roll(foes.length)].id, kind: 'unit', plotId: q } } : w === 2 || !list.length ? { type: 'home' } : { type: 'gather', nodeId: list[roll(rivals ? Math.min(2, list.length) : list.length)][0], plotId: q };
              // one is refused when a raid took the land's tools, or in a truce
              seen[g.call(g.name(p), 'order', { units: [u.id], order }, g.owners.get(p)).ending === 0 ? 'orders' : 'no']++;
            }
          }
          g.block();
          c.step([g.height, 'messages']); k.look();
          for (const p of plots) { if ((asleep.get(p) || 0) > n) { seen.slept++; continue; } good('a turn', g.turn(p)); }
          c.step([g.height, 'turns']);
          if (rivals) {
            const by = new Map();
            for (const p of plots) for (const u of g.own(p, 'units')) for (const d of u.dug) by.set(d[1], (by.get(d[1]) || { at: d[0], who: new Set() })).get(d[1]).who.add(p);
            for (const { at, who } of by.values()) if (who.size > 1) { seen.shared++; if (who.has(at)) seen.own++; }
          }
          for (const p of plots) for (const u of g.own(p, 'units')) { const l = askedBy(u); if (l.length > 1) { seen.several++; if (new Set(l.map((d) => d[0])).size > 1) seen.keepers++; } }
          k.said(g.waiting.filter((q) => q.block === g.height).flatMap((q) => JSON.parse(q.value)));
        }
        o[seed] = { seen, goods: c.result(), grants: k.result(), state: g.state.digest() };
      }
      return o;
    },

    // whose turn it is to ask at a land goes by the height and by who is near: the World of `wide` in the box, begun at different heights
    async turns() {
      const rows = [];
      for (const at of TURNS.heights) {
        const g = new L.Lands(texts), row = { at, asks: 0, longest: 0, over: 0, unsaid: [] }, open = new Map(), said = new Set();
        good('the World', g.setup(x.wide.setup, { ticks: TURN }));
        g.begunAt(at);
        for (const q of x.wide.orders) good('an order', g.order(q.plot, q.units, q.order));
        for (let n = 1; n <= TURNS.blocks; n++) {
          g.block();
          for (const p of g.owners.keys()) good('a turn', g.turn(p));
          for (const q of g.waiting) if (q.block === g.height) for (const e of JSON.parse(q.value)) if (e[0] === 7) said.add([e[2], e[1], e[5]].join(' '));
          for (const p of g.owners.keys()) for (const u of g.own(p, 'units')) {
            const mine = askedBy(u);
            for (const [id, [unit, h, q, node, dug]] of [...open]) {
              if (unit !== u.id || mine.some((d) => d[1] === node && d[3] === h)) continue;
              open.delete(id);
              row.asks++; row.longest = Math.max(row.longest, g.height - h);
              if (g.height - h > TURNS.round) row.over++;
              if (!said.has(id)) row.unsaid.push({ unit, land: p, keeper: q, node, dug, asked: h, dropped: g.height, left: g.kept(q)[node].amount });
            }
            for (const d of mine) { const id = [u.id, d[1], d[3]].join(' '); if (!open.has(id)) open.set(id, [u.id, d[3], d[0], d[1], d[2]]); }
          }
        }
        rows.push(row);
      }
      return { rows };
    },

    // V's three stand on their ground, with a thick wall; A's three, armed, strike them and then the wall. The settlers of all 22 others stand by nodes that V keeps
    async besieged() {
      const { V, A, blocks, strangers, each } = BESIEGED, base = x.crowd, W = base.num.world, corner = [(V % 5) * W.step + W.wild, Math.floor(V / 5) * W.step + W.wild], inV = (r) => Math.floor(r[3] / W.step) === V % 5 && Math.floor(r[4] / W.step) === Math.floor(V / 5);
      const onIt = (r) => r[3] >= corner[0] && r[4] >= corner[1] && r[3] < corner[0] + W.plot && r[4] < corner[1] + W.plot;
      const nodes = base.rs.filter((r) => inV(r) && onIt(r) && r[5] > 0 && base.num.nt[r[2]].g), count = new Map(), jobs = [];
      const units = base.units.map((u) => {
        const v = [...u], p = u[3], i = count.get(p) || 0;
        count.set(p, i + 1);
        v[7] = p === A ? 2 : 0;
        const to = p === V ? [30000 + i * 12000, 200000] : p === A ? [80000 + i * 9000, 160000] : null;
        if (to) { v[4] = corner[0] + to[0]; v[5] = corner[1] + to[1]; } else { const r = nodes[(p * 5 + i) % nodes.length]; v[4] = r[3] + 13000; v[5] = r[4]; jobs.push([p, u[0], r[0]]); }
        return v;
      });
      const wall = ['p1', corner[0] + 300000 - W.wild, corner[1] + 180000 - W.wild, 30000, 6000, 0, 20000, 0, 400000000, 400000000, false];
      const setup = { ...base, units, plots: base.plots.filter((q) => q.p !== V).concat({ p: V, pa: [wall], st: [] }).sort((a, b) => a.p - b.p) };
      const attack = (id, kind) => ({ type: 'attack', target: { id, kind, plotId: V } });
      const SPAM = { source: 'entry fn go(x) { let out = []; for i in range(0, x.n) { push(out, send(x.to, x.v, null)); } return out; }\nfn main(x) { return 0; }\n', reach: {} };
      const scene = async (flood) => {
        let first = 0;
        const B = await chainOf('besieged', setup, { people: strangers, before: async (C, i0) => { first = i0; for (let i = i0; i < i0 + strangers; i++) await C.order(C.p(i), m.links.mine6('spam', SPAM)); C.made += ends(await C.block()).filter((r) => r !== 0).length; } });
        const g = B.reader, name = B.name(V), l = loads(g), c = counter(g), s = { hp: [], dead: [], blows: [], ticks: [], places: [], asks: 0, refused: 0, turned: {}, wrong: [], calls: 0 };
        if (flood) for (const [p, u, nodeId] of jobs) await B.ask(p, 'order', { units: [u], order: { type: 'gather', nodeId, plotId: V } });
        l.look(0);
        for (let n = 1; n <= blocks; n++) {
          if (flood) for (let i = first; i < first + strangers; i++) await B.call(i, B.pub(i) + '.spam', 'go', { n: each, to: name, v: [[7, jobs[0][2], jobs[0][1], 9, 1, B.a.head.height, V]] });
          const alive = g.own(V, 'units').map((u) => u.id), idle = g.own(A, 'units').filter((u) => u.order.type === 'idle' && !(g.own(A, 'given') || {})[u.id]).map((u) => u.id);
          if (idle.length) await B.ask(A, 'order', { units: idle, order: alive.length ? attack(alive[0], 'unit') : attack('p1', 'part') });
          const was = [V, A].map((p) => B.tick(p));
          await B.turns();
          const b = await B.block(), mail = mailOf(b);
          for (const [i, r] of ends(b).entries()) if (r !== 0) s.wrong.push([n, b.block.orders[i].entry, r]);
          s.calls += b.block.orders.filter((q, i) => q.program.endsWith('.spam') && b.block.receipts[i].ending === 0).length;
          c.step(n); l.look(n);
          s.ticks.push(...[V, A].map((p, i) => B.tick(p) - was[i]));
          s.hp.push([g.own(V, 'parts')[0][7], g.own(V, 'units').map((u) => u.hp)]);
          for (const d of g.own(V, 'dead') || []) if (!s.dead.some((q) => q[0] === d[1])) s.dead.push([d[1], d[4], n]);
          const wait = await waiting(B, name);
          s.blows.push(wait.filter(([f]) => f === B.name(A)).flatMap(([, v]) => v).filter((e) => e[0] < 3).map((e) => [e[0], e[1], e[2], e[3], e[4]]));
          s.asks += wait.filter(([f, v]) => f.startsWith(PREFIX) && v.some((e) => e[0] === 7)).length;
          s.places.push(wait.length);
          s.refused += mail.refused.filter((q) => q.to === name && q.from.startsWith(PREFIX)).length;
          for (const q of mail.refused) if (!q.from.startsWith(PREFIX)) s.turned[q.reason] = (s.turned[q.reason] || 0) + 1;
        }
        return { ...s, waits: l.waits.map(([p, , , k]) => [p, k]), open: l.open().length, lands: new Set(l.waits.map(([p]) => p)).size, goods: c.result(), ...ended(B) };
      };
      return { calm: await scene(false), storm: await scene(true), jobs: jobs.length };
    },

    async vein() {
      const { blocks, strangers, long } = VEIN, { setup, orders } = x.vein, junk = Array(long).fill(1);
      const SPAM = { source: 'entry fn go(x) { for i in range(0, 4) { send(x.to, x.v, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} };
      const scene = async (loud) => {
        let first = 0;
        const B = await chainOf('vein', setup, { people: strangers, before: async (C, i0) => { first = i0; for (let i = i0; i < i0 + strangers; i++) await C.order(C.p(i), m.links.mine6('spam', SPAM)); C.made += ends(await C.block()).filter((r) => r !== 0).length; } });
        const g = B.reader, l = loads(g), c = counter(g), s = { state: [], said: [], heard: [], refused: 0, theirs: 0, fuel: 0, wrong: 0 }, node = orders[0].order.nodeId, max = g.kept(12)[node];
        for (const q of orders) await B.ask(q.plot, 'order', { units: q.units, order: q.order });
        l.look(0);
        for (let n = 1; n <= blocks; n++) {
          if (loud) for (let i = first; i < first + strangers; i++) {
            await B.call(i, B.pub(i) + '.spam', 'go', { to: WILD, v: [[7, node, orders[0].units[0], 9, 1, B.a.head.height, 12]] });
            for (const [entry, y] of [['seal', junk], ['ground', { nodes: junk, plot: 12, t: 0, ticks: TURN }], ['asks', [[7, node, orders[0].units[0], 9, 1, 1, 12]]]]) await B.call(i, WILD, entry, y);
          }
          await B.turns();
          const b = await B.block(), mail = mailOf(b), runs = mail.runs.filter((q) => q.to === WILD);
          c.step(n); l.look(n);
          s.heard.push(runs.reduce((a, q) => a + q.count, 0));
          s.said.push((await B.a.messages(WILD)).count);
          s.fuel = Math.max(s.fuel, ...runs.map((q) => q.fuel));
          s.refused += mail.refused.filter((q) => q.to === WILD && !q.from.startsWith(PREFIX)).length;
          b.block.orders.forEach((q, i) => { if (q.program === WILD) { s.theirs++; if (b.block.receipts[i].ending === 0) s.wrong++; } else if (q.program.startsWith(PREFIX) && b.block.receipts[i].ending !== 0) s.wrong++; });
          s.state.push(m.crypto.hash(J(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(PREFIX) || k.startsWith(WILD + '/')))));
        }
        const gold = B.plots.reduce((a, p) => a + (g.own(p, 'stock').goods.gold || 0) + g.own(p, 'units').reduce((d, u) => d + (u.carry.gold || 0), 0), 0) + untaken(g).reduce((a, [, , r]) => a + (r[2].gold || 0), 0);
        return { ...s, first: max.amount, gold, each: [...new Set(B.plots.map((p) => g.own(p, 'units').map((u) => u.carry.gold || 0)).flat())], waits: l.waits.map(([p, , , k]) => [p, k]), open: l.open().length, goods: c.result(), ...ended(B) };
      };
      return { quiet: await scene(false), loud: await scene(true) };
    },

    // the matches of x.rivals, all in one World, on two chains: in the second the first two sides of each have each other's participants
    async rivals() {
      const { setup, matches } = x.rivals, { blocks, quiet } = RIVALS;
      const scene = async (swap) => {
        const B = await chainOf('rivals', setup, { swap }), g = B.reader, c = counter(g), l = loads(g), k = granted(g), had = hands(g, matches), s = { refused: 0, late: 0, forged: null, shared: 0, asks: {} }, open = [];
        // one item of what two lands were granted of one node in one block, given to one for the other
        const lying = forging(B, s, 'an item of one rival\'s share given to the other', (fresh) => {
          for (const a of fresh) { const b = fresh.find((q) => q[0] === a[0] && q[1] !== a[1] && q[2][3] === a[2][3] && q[2][4] === a[2][4]); if (b) return [[a, 1], [b, -1]]; }
          return null;
        });
        let snapshot = null;
        l.look(0);
        for (let n = 1; n <= quiet + blocks; n++) {
          for (const q of matches) for (const z of q.sides) if (z.at === (n - 1 - quiet) * TURN) await B.ask(z.plot, 'order', { units: z.units, order: z.order });
          const was = B.plots.map((p) => B.tick(p));
          await B.turns();
          const b = swap.length || s.forged !== null ? await B.block() : await B.block(lying);
          s.refused += ends(b).filter((r) => r !== 0).length;
          B.plots.forEach((p, i) => { if (B.tick(p) !== was[i] + TURN) s.late++; });
          c.step(n); l.look(n * TURN); k.look(); had.look();
          const said = await askEntries(B);
          k.said(said);
          for (const e of said) if (e[0] === 7) (s.asks[e[2]] ||= new Set()).add(e[1] + ' ' + e[5]);
          const out = asking(g).filter(([, list]) => new Set(list.map(([p]) => p)).size > 1);
          s.shared += out.length;
          if (snapshot === null && out.length > 0) { snapshot = { text: B.a.snapshotText(), height: b.height }; open.push(...out.flatMap(([node, list]) => list.map(([p, id, , at]) => [p, id, node, at]))); }
        }
        const kept = nodesOf(g), rows = matches.map((q) => ({ say: q.say, lower: B.name(q.sides[0].plot) < B.name(q.sides[1].plot) ? 0 : 1, had: q.sides.map((z) => had.of(z.units)), left: kept.get(q.node).amount, asks: q.sides.map((z) => z.units.map((id) => s.asks[id]?.size || 0)), waits: q.sides.flatMap((z) => z.units).filter((id) => l.open().includes(id)).length }));
        const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
        const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage }), from = late.head.height;
        return {
          rows, refused: s.refused, late: s.late, shared: s.shared, forged: s.forged, waits: l.waits, goods: c.result(), grants: k.result(), replay: [await follow(B, fresh), alike(B, fresh)],
          lateNode: { from, at: snapshot.height, open: open.length, after: B.a.head.height - from, refused: await follow(B, late), same: alike(B, late), answered: open.filter(([p, id, node, at]) => { const u = g.own(p, 'units').find((v) => v.id === id); return u && !askedBy(u).some((d) => d[1] === node && d[3] === at); }).length }, ...ended(B),
        };
      };
      return { given: await scene([]), swapped: await scene(matches.map((q) => q.sides.slice(0, 2).map((z) => z.plot))) };
    },

    // many nodes in the box, two lands at each; the same World again with the order of all names turned round, so that the lower of each two is the other
    async pairs() {
      const { setup, orders, pairs } = x.pairs, plots = setup.owners.map((o, p) => (o === '' ? -1 : p)).filter((p) => p >= 0), names = plots.map((p) => L.holderOf(p)), up = [...names].sort();
      const o = { rows: [], bad: [], steps: 0, lower: 0, higher: 0, wrong: [], hard: null }, H = PAIRS.hard, items = new Map(pairs.map(([id]) => [id, 1]));
      const ones = { ...setup, rs: setup.rs.map((r) => (items.has(r[0]) ? [...r.slice(0, 5), 1, ...r.slice(6)] : r)) };
      for (const [at, turned, fate] of [...PAIRS.heights.flatMap((h) => [[h, false, null], [h, true, null]]), [H.at, false, H.fate]]) {
        const g = new L.Lands(texts), owner = (p) => { const own = names[plots.indexOf(p)]; return turned ? up[up.length - 1 - up.indexOf(own)] : own; };
        good('the World', g.setup(fate ? ones : setup, { ticks: TURN, owner }));
        g.begunAt(at);
        const seen = { applied: 0, refused: 0, lost: 0, late: 0 };
        if (fate) g.fate = fateOf(dice(H.seed), fate, seen);
        const c = counter(g), k = granted(g), had = new Map();
        for (const q of orders) good('an order', g.order(q.plot, q.units, q.order));
        for (let n = 1; n <= PAIRS.blocks; n++) {
          g.block();
          for (const q of g.applied) if (q.ending !== 0) throw new Error('a message: ' + q.text);
          c.step([at, turned, n, 'messages']); k.look();
          for (const [p, q, r] of untaken(g)) if (r[0] === g.height) { const key = r[5] + ' ' + r[1]; had.set(key, (had.get(key) || 0) + sum(r[2])); }
          for (const p of plots) good('a turn', g.turn(p));
          c.step([at, turned, n, 'turns']);
          k.said(g.waiting.filter((q) => q.block === g.height).flatMap((q) => JSON.parse(q.value)));
        }
        const kept = nodesOf(g);
        if (fate) { const r = c.result(); o.hard = { seen, bad: r.bad, steps: r.steps, wrong: k.result().wrong, granted: k.result().granted }; continue; }
        for (const [id, items, , ...two] of pairs) {
          const [a, b] = two.map(([, u]) => had.get(id + ' ' + u) || 0), first = g.name(two[0][0]) < g.name(two[1][0]);
          o.rows.push([at, turned, id, items, a, b, kept.get(id).amount]);
          o.lower += first ? a : b; o.higher += first ? b : a;
        }
        const r = c.result();
        o.bad.push(...r.bad); o.steps += r.steps; o.wrong.push(...k.result().wrong);
      }
      return o;
    },

    // a bush of nobody's and a keeper's own, one settler of two lands at each, for many growths; every stock begins each block with as much food, in the game and here
    async bushes() {
      const { setup, matches } = x.bushes, g = new L.Lands(texts), o = { late: 0, bad: [], rows: matches.map((q) => ({ say: q.say, given: 0, had: q.sides.map(() => 0) })) };
      good('the World', g.setup(setup, { ticks: TURN }));
      const plots = [...g.owners.keys()], of = (q) => g.kept(q.keeper)[q.node], was = matches.map(of);
      for (const q of matches) for (const z of q.sides) good('an order', g.order(z.plot, z.units, z.order));
      for (let n = 1; n <= BUSHES.blocks; n++) {
        for (const p of plots) { const s = g.own(p, 'stock'); g.put(p, 'stock', { ...s, goods: { ...s.goods, food: BUSHES.food } }); }
        g.block();
        const rows = untaken(g).filter(([, , r]) => r[0] === g.height);
        for (const p of plots) if (good('a turn', g.turn(p)).result.ticks < TURN) o.late++;
        // what the bush gave, what it lost, and all it holds when it grew: granted in this block, and the rest its keeper's own unit's
        matches.forEach((q, i) => {
          const now = of(q), then = was[i], grew = now.amount > then.amount || (now.amount === 0 && then.amount === 0 && (now.regrow !== then.regrow || now.by !== then.by));
          if (grew && then.amount !== 0) o.bad.push([n, q.say, then.amount, now.amount]);
          let rest = (grew ? now.max : then.amount) - now.amount;
          o.rows[i].given += rest;
          q.sides.forEach((z, j) => { const got = rows.filter(([p, , r]) => p === q.keeper && z.units.includes(r[1])).reduce((a, [, , r]) => a + sum(r[2]), 0); o.rows[i].had[j] += got; rest -= got; });
          const own = q.sides.findIndex((z) => z.plot === q.keeper);
          if (own >= 0 && rest > 0) o.rows[i].had[own] += rest; else if (rest !== 0) o.bad.push([n, q.say, 'of nobody', rest]);
          was[i] = now;
        });
      }
      return { ...o, state: g.state.digest() };
    },

    // from tree to tree on a keeper's ground: x.grove.setup with what each match changes of it
    async grove() {
      const { setup, matches } = x.grove, amounts = (rs, trees) => rs.map((r) => (r[0] in trees ? [...r.slice(0, 5), trees[r[0]], ...r.slice(6)] : r));
      // old: the programs of the commit before; their claims have another shape, so what each side has is all that is asked of them
      const match = (q, old = null) => {
        const g = new L.Lands(old || texts), [keeper, visitor] = q.sides.map((z) => z.plot), o = { n: q.n, had: [0, 0], late: 0, onward: 0, failed: [] };
        good('the World', g.setup({ ...setup, ...q.set, rs: amounts(setup.rs, q.trees) }, { ticks: TURN }));
        g.begunAt(q.start);
        const c = old ? null : counter(g), k = old ? null : granted(g);
        for (let n = 1; n <= GROVE.quiet + GROVE.blocks; n++) {
          if (n === GROVE.quiet + 1) for (const z of q.sides) { const r = g.order(z.plot, z.units, z.order); if (r.ending !== 0) o.failed.push([n, r.text]); }
          g.block();
          for (const a of g.applied) if (a.ending !== 0) o.failed.push([n, a.text]);
          if (!old) { c.step([q.n, keeper, q.start, n, 'messages']); k.look(); }
          for (const r of owedBy(g, keeper, visitor)) if (r[0] === g.height) o.had[1] += r[2].wood || 0;
          for (const p of g.owners.keys()) if (good('a turn', g.turn(p)).result.ticks < TURN) o.late++;
          if (old) continue;
          c.step([q.n, keeper, q.start, n, 'turns']);
          k.said(g.waiting.filter((w) => w.block === g.height).flatMap((w) => JSON.parse(w.value)));
          // the visitor's units with an ask out that are on their way or at work at another tree
          for (const u of g.own(visitor, 'units')) if (askedBy(u).length && u.order.type === 'gather' && !u.loaded && !u.dug.some((d) => d[1] === u.order.node && d[3] > 0)) o.onward++;
        }
        // the keeper's own have what is theirs without being granted it: counted in their hands and on their land's stock
        o.had[0] = (g.own(keeper, 'stock').goods.wood || 0) + g.own(keeper, 'units').reduce((n, u) => n + (u.carry.wood || 0), 0) - (setup.stock[keeper].wood || 0);
        return old ? o.had : { ...o, goods: c.result(), grants: k.result(), state: g.state.digest() };
      };
      return { rows: matches.map((q) => match(q)), before: { n: GROVE.before, rows: matches.filter((q) => q.n === GROVE.before).map((q) => match(q, x.grove.before)) } };
    },

    // who has a node alone: the lands of the commit before and today's, side by side in the box: abroad, each settler at a node with more than it can carry off, and at home
    async alone() {
      const o = {}, rich = { ...x.wide.setup, rs: x.wide.setup.rs.map((r) => (r[5] > 0 ? [...r.slice(0, 5), 40, 40, ...r.slice(7)] : r)) };
      for (const [say, setup, orders, blocks] of [['abroad', rich, x.wide.orders, ALONE.wide], ['at home', x.busy, [], ALONE.busy]]) {
        const fuel = [0, 0], differ = [], both = [x.before, texts].map((t) => { const g = new L.Lands(t); good('the World', g.setup(setup, { ticks: TURN })); for (const q of orders) good('an order', g.order(q.plot, q.units, q.order)); return g; });
        // asked: the programs whose states may part, for a land's unit goes on while its ask is out since delivery chain-fair, where it stood: a land from its first ask on, and chain.wild from the
        // first of any. From then on what each settler brings home is compared, and when
        const asked = new Set(), home = both.map((g) => { const l = loads(g); l.look(0); return l; });
        let keys = 0, asks = 0, same = 0;
        for (let n = 1; n <= blocks; n++) {
          both.forEach((g, i) => { g.block(); for (const p of g.owners.keys()) fuel[i] += good('a turn', g.turn(p)).fuel; });
          asks += both[1].waiting.reduce((a, q) => a + JSON.parse(q.value).filter((e) => e[0] === 7).length, 0);
          // (chain.wild/by: its maker, of the texts before delivery chain-terrain: since then it is that of chain.world)
          const [was, now] = both.map((g) => new Map([...g.state.pairs()].filter(([k]) => k.startsWith(PREFIX) || (k.startsWith(WILD + '/') && k !== WILD + '/by')).map(([k, v]) => [k, without(k, v, g, L)]).filter(([, v]) => v !== null)));
          keys = Math.max(keys, now.size);
          for (const k of new Set([...was.keys(), ...now.keys()])) { if (asked.has(k.slice(0, k.indexOf('/')))) continue; if (was.get(k) === now.get(k)) same++; else if (differ.length < 8) differ.push([n, k]); }
          home.forEach((l) => l.look(n));
          for (const p of both[1].owners.keys()) if (both[1].own(p, 'units').some((u) => askedBy(u).length)) { asked.add(both[1].name(p)); asked.add(WILD); }
        }
        // [settler, which load, the load and its block with the text before, today's]: another load, or one that comes later or not at all
        const [was, now] = home.map((l) => l.brought), worse = Object.entries(was).flatMap(([id, l]) => l.map((q, i) => [id, i, q, (now[id] || [])[i] || null])).filter(([, , a, b]) => b === null || J(sorted(a[0])) !== J(sorted(b[0])) || b[1] > a[1]);
        const count = (all) => Object.values(all).reduce((n, l) => n + l.length, 0), sooner = Object.entries(was).flatMap(([id, l]) => l.map((q, i) => q[1] - (now[id]?.[i]?.[1] ?? Infinity))).filter((d) => d > 0).length;
        o[say] = { blocks, differ, keys, same, asks, fuel, brought: [count(was), count(now)], worse: worse.slice(0, 8), sooner };
      }
      return o;
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}

/** What becomes of each message (Lands.fate): of ten so many refused, lost and late, as `roll` says; seen counts them. */
function fateOf(roll, F, seen) {
  return () => { const n = roll(10), what = n < F.refused ? 'refused' : n < F.refused + F.lost ? 'lost' : n < F.refused + F.lost + F.late ? 'late' : 'applied'; seen[what]++; return what; };
}
/** Numbers from 0 below n, the same for the same seed (mulberry32). */
function dice(seed) {
  let a = seed >>> 0;
  return (n) => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
}
/**
 * What a land or chain.wild keeps under a key, less what the text of delivery chain-rivals keeps besides: `digs` and `dug` of `out` (what its units dug of others' nodes), who emptied a node
 * (`taken`, from the fourth on), when an ask was made for what is dug (the text before kept only that it was); null for the fuel used (`spent`, `pace`).
 * And less what the text of delivery chain-needs keeps besides (`track`, `rest` of `turn`); its units, which keep needs and timers as they were at a tick (`at`), are read at
 * the tick they have done, as the text before kept them. And less what the text of delivery chain-building keeps besides, for who builds: the keys `made`, `signs`, `fall`, `form/`, `rest/`
 * and `tops/`, the fields `wrote`, `lone` and `grow` of `turn` and `solids` of `land`. g: the box the key is in; L: game/lands.js.
 */
function without(k, v, g, L) {
  if (/\/(digs|spent|pace|track)$/.test(k) || /^chain\.land\.[^/]+\/(made|signs|fall|(form|rest|tops)\/\d+)$/.test(k)) return null;
  const y = JSON.parse(v);
  if (k.endsWith('/out')) delete y.dug;
  else if (k.endsWith('/turn')) for (const f of ['rest', 'wrote', 'lone', 'grow']) delete y[f];
  else if (k.endsWith('/land')) delete y.solids;
  else if (k.endsWith('/units')) {
    const turn = g.read(k.replace(/units$/, 'turn'));
    const units = y.map((u) => (u.at === undefined ? u : L.readUnit(u, L.tickOf(turn, u))));
    // today's claims are a list; the text before had one, [plot, node, how many], and `ask` said that it was asked for
    for (const u of units) if (Array.isArray(u.dug[0])) { u.ask = u.ask || u.dug.some((d) => d[3] > 0); u.dug = u.dug.length === 1 ? u.dug[0].slice(0, 3) : u.dug; } else u.dug = u.dug.slice(0, 3);
    return JSON.stringify(sorted(units));
  }
  // today what was granted of a node names it
  else if (/\/owed\/\d+$/.test(k)) return JSON.stringify(y.map((o) => o.slice(0, 5)));
  else if (k.endsWith('/taken')) for (const id of Object.keys(y)) y[id] = y[id].slice(0, 3);
  else return v;
  return JSON.stringify(y);
}
/** The same value with the names of every record in order, as the box writes it. */
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
  return v;
}
