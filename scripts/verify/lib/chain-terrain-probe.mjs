// A World that makes itself (delivery "chain-terrain", blockchain/CONTRACT.md row 12c1: blockchain/game/terrain.era, world-genesis.js and `main` of world.era, wild.era and claims.era), run the same way in Node and
// in a browser's worker (chain-terrain.mjs). This module imports nothing: it is given the modules. What it finds is judged in chain-terrain-checks.mjs.
//
//   terrainProbe(m, x, parts) -> {ms, made, strangers, play, many}   m: {crypto, chain, faber, link, judge, links, Node, MemoryStorage, lands, numbers, genesis, programs}; x: chain-terrain-input.mjs terrainInputs()
//
// Parts:
//   made        no order at all: a chain of two nodes; one whose author is another; one of the same author and seed again; one of another seed. After every block the runs of the three rules, what is
//               sealed, and whether the first two hold the same keys. The keys of the World at the end, of the first and of the other seed.
//   strangers   a chain beside a quiet one of the same genesis: in each of the first blocks two strangers call setup, ground, seal and main of the World's programs with inputs that are well formed (the box
//               takes the same ones in a World made by orders), and a participant claims: what each order ends with, and which keys are not the quiet chain's.
//   play        three nodes: participants claim, begin, and send one settler to the node of the wild nearest their stockpile and one to the crater, until each has goods of both at home. A node that replays
//               every block, and one from the snapshot of block HALF, in the middle of the making.
//   many        the box: more seeds; the block in which each opens, and its keys.
export const PARTS = ['made', 'strangers', 'play', 'many'];
export const SEEDS = { first: 'chain-terrain 1', other: 'chain-terrain 2', many: ['chain-terrain 3', 'chain-terrain 4', 'chain-terrain 5', 'chain-terrain 6'] };
export const BLOCKS = 9;                      // of a chain on which nobody orders anything
export const TRIED = 7;                       // the blocks in which strangers try
export const HALF = 2;                        // the snapshot in the middle of the making
export const PLAYERS = 4;
export const MOST = 170;                      // blocks of `play`, at most
export const TOOLS = { iron_tools: 1 };       // what a land begins with besides, so that it can dig in the crater (a number of the World)
const J = JSON.stringify;

export async function terrainProbe(m, x, parts = PARTS) {
  const L = m.lands, ed = m.crypto.ed25519, { BUILD, CLAIMS, LAND, MARKET, PLANS, TERRAIN, WILD, WORKS, WORLD } = L, LANDS = m.numbers.LAND_NUMBERS, out = { ms: {} };
  const seedOf = (name) => m.crypto.hash(name), MADE = /^chain\.(claims|terrain|wild|world)\//, GROUND = /^chain\.(terrain|wild|world)\//;
  /** A chain whose genesis is that of a World which makes itself: `author` names the key of who writes its blocks. */
  async function bench({ author = 'chain-terrain author a', count = 1, lands = LANDS, people = 1, seed = SEEDS.first } = {}) {
    const keys = await m.judge.judgeKeys(ed, people, author), storage = new m.MemoryStorage(), link = new m.link.MemoryLink(), nodes = [];
    const genesis = m.chain.makeGenesis('verify terrain', keys.author.pub, [m.faber.faberSeed(8), ...m.genesis.worldSeeds({ texts: x.texts, seed: seedOf(seed), num: x.num, lands })], { chain: 8, day: 2, charter: m.links.LINK_CHARTER });
    for (let i = 0; i < count; i++) { const n = await m.Node.create(i === 0 ? { genesis, signer: keys.author, crypto: ed, storage } : { genesis, crypto: ed }); nodes.push(n); link.join(n); }
    const B = new m.links.LinkBench(ed, keys, nodes, link, genesis, storage);
    B.reader = new L.LandsReader(x.num, (k) => B.a.read(k), new Map()); return B;
  }
  const keysAt = (B, of = MADE, node = B.a) => JSON.parse(node.snapshotText()).pairs.filter(([k]) => of.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const unlike = (a, b) => { const p = new Map(a), q = new Map(b); return [...new Set([...p.keys(), ...q.keys()])].filter((k) => p.get(k) !== q.get(k)); };
  const sealed = (B) => [CLAIMS, WILD, WORLD].filter((n) => B.a.read(n + '/sealed') !== undefined && B.a.read(n + '/sealed') !== null);
  const failed = (B) => B.checks.filter((c) => !c.ok).map((c) => J([c.what, c.got, c.want]).slice(0, 300));

  const run = {
    async made() {
      const A = await bench({ count: 2 }), B = await bench({ author: 'chain-terrain author b' }), again = await bench(), C = await bench({ seed: SEEDS.other }), blocks = [];
      for (let h = 1; h <= BLOCKS; h++) {
        const b = await A.block(), runs = (r) => r.block.rules.map((q) => [q.name, q.ending, q.fuel]); const other = await B.block(); await C.block();
        blocks.push({ height: b.height, orders: b.block.orders.length + other.block.orders.length, runs: runs(b), sameRuns: J(runs(b)) === J(runs(other)), sealed: sealed(A), sealedToo: sealed(B), unlike: unlike(keysAt(A), keysAt(B)).slice(0, 5) });
      }
      const pairs = keysAt(A), other = keysAt(C);
      return { authors: [A.keys.author.pub, B.keys.author.pub], genesis: { a: A.gh, b: B.gh, again: again.gh, other: C.gh }, blocks, second: J(keysAt(A, MADE, A.nodes[1])) === J(pairs), pairs, other, unlike: unlike(pairs, other), failed: [...failed(A), ...failed(B), ...failed(C)] };
    },

    async strangers() {
      const B = await bench({ people: 3 }), quiet = await bench(), who = (i) => B.pub(i), o = { made: '', blocks: [], failed: [] }, firsts = (steps) => steps.filter(([e], i) => steps.findIndex(([f]) => f === e) === i);
      const world = L.worldSteps(x.foreign, { ticks: 10 }), wild = L.wildSteps(x.foreign, { ticks: 10 }), { terrain, ...older } = x.texts;
      // the same orders make a World where the genesis leaves it to orders: so none is refused for what it says
      const box = new L.Lands(older); { const r = box.setup(x.foreign, { ticks: 10 }); o.made = r.ending === 0 && box.read(WILD + '/sealed') && box.read(WORLD + '/sealed') ? 'sealed' : r.text; }
      const all = (i) => [...firsts(world).map(([e, y]) => [WORLD, e, y]), ...firsts(wild).map(([e, y]) => [WILD, e, y]), [CLAIMS, 'land', { plot: 3, owner: who(i), stock: { goods: { wood: 100 }, room: 500 }, nodes: [], units: [], name: 'Mine' }], [CLAIMS, 'seal', {}],
        ...[WORLD, WILD, CLAIMS].map((n) => [n, 'main', { height: B.a.head.height + 1 }]), [TERRAIN, 'main', null]];
      o.entries = all(0).map(([n, e]) => `${n}:${e}`);
      for (let h = 1; h <= TRIED; h++) {
        const plan = await B.view(CLAIMS, 'plan', { name: 'Ann', who: who(2) });
        for (const i of [0, 1]) for (const [name, entry, y] of all(i)) await B.call(i, name, entry, y);
        if (B.a.read(`${CLAIMS}/of/${who(2)}`) === undefined || B.a.read(`${CLAIMS}/of/${who(2)}`) === null) if (!o.blocks.some((b) => b.claim === 0)) await B.call(2, CLAIMS, 'claim', { name: 'Ann' });
        const b = await B.block(); await quiet.block();
        const ends = b.block.orders.map((q, k) => [q.signer ?? q.from ?? '', `${q.program}:${q.entry || 'main'}`, b.reasons[k]]), claim = ends.find(([, e]) => e === CLAIMS + ':claim');
        o.blocks.push({ height: b.height, why: plan.why ?? J(plan), claim: claim ? claim[2] : null, tried: ends.filter((e) => e !== claim).map((e) => e[1]).sort(), let: ends.filter((e) => e !== claim && e[2] === 0).map((e) => e[1]), reasons: [...new Set(ends.filter((e) => e !== claim).map((e) => e[2]))].sort(),
          waiting: B.a.queueLength, unlike: unlike(keysAt(B, GROUND), keysAt(quiet, GROUND)).slice(0, 5), claims: unlike(keysAt(B), keysAt(quiet)).filter((k) => k.startsWith(CLAIMS)).slice(0, 5) });
      }
      o.plot = B.reader.read(`${CLAIMS}/of/${who(2)}`); o.failed = [...failed(B), ...failed(quiet)]; return o;
    },

    async play() {
      const lands = { ...LANDS, claim: { ...LANDS.claim, every: 1, stock: { ...LANDS.claim.stock, ...TOOLS } } }, B = await bench({ count: 3, people: PLAYERS, lands }), g = B.reader, num = x.num, W = num.world, o = { refused: [], twice: [], lost: [], sent: [], plots: [] };
      const who = (i) => B.pub(i), plot = (i) => g.read(`${CLAIMS}/of/${who(i)}`), at = (p, n) => [n.x + (p % W.grid) * W.step, n.z + Math.floor(p / W.grid) * W.step], good = (kind) => num.nt[kind].g;
      const every = () => { const all = new Map(); for (let p = 0; p < W.plots; p++) for (const [id, n] of Object.entries(g.kept(p) || {})) { if (all.has(id)) o.twice.push([B.a.head.height, id]); all.set(id, { ...n, keeper: p }); } return all; };
      const place = ([id, n]) => [id, n.kind, ...at(n.keeper, n), n.own && n.keeper === W.crater, n.max].join(' '); let snapshot = null, first = null, wild = null;
      const jobs = Array.from({ length: PLAYERS }, () => ({})), home = (i) => { const s = g.own(plot(i), 'stock').goods; return jobs[i].wild && jobs[i].crater && ['wild', 'crater'].every((k) => (s[jobs[i][k].good] || 0) > (lands.claim.stock[jobs[i][k].good] || 0)); };
      for (let h = 1; h <= MOST; h++) {
        const opened = g.read(CLAIMS + '/sealed') !== null; if (opened) g.known();
        if (opened && first !== null) for (let i = 0; i < PLAYERS; i++) {
          const p = plot(i); if (p === null) { if (g.claims().waits === null && jobs.slice(0, i).every((_, k) => plot(k) !== null)) await B.call(i, CLAIMS, 'claim', { name: 'P' + i }); continue; }
          const name = `${LAND}.${who(i)}`; await B.call(i, name, 'turn', {}); if (!g.begun(p)) continue;
          const [x0, z0] = g.own(p, 'land').stockpile, units = g.own(p, 'units').sort((a, b) => a.n - b.n);
          for (const [k, u] of [['wild', units[0]], ['crater', units[1]]]) {
            if (!u || u.order.type !== 'idle') continue;
            const q = k === 'wild' ? p : W.crater, list = Object.entries(g.kept(q)).filter(([, n]) => n.amount > 0 && good(n.kind) && (k === 'wild' ? !n.own : n.own && n.kind !== 'iron_vein')).map(([id, n]) => { const [a, b] = at(q, n), dx = a - x0 - (p % W.grid) * W.step, dz = b - z0 - Math.floor(p / W.grid) * W.step; return [dx * dx + dz * dz, id, n.kind]; }).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
            await B.call(i, name, 'order', { units: [u.id], order: { type: 'gather', nodeId: list[0][1], ...(q === p ? {} : { plotId: q }) } }); o.sent.push([h, i, k, list[0][1]]); jobs[i][k] ||= { good: good(list[0][2]), node: list[0][1] };
          }
        }
        const b = await B.block(); b.reasons.forEach((r, k) => { if (r !== 0) o.refused.push([b.height, b.block.orders[k].entry, r]); });
        if (b.height === HALF) { snapshot = B.a.snapshotText(); o.half = [WORLD + '/by', WORLD + '/sealed', WILD + '/sealed'].map((k) => (B.a.read(k) ?? null) !== null); }
        if (g.read(CLAIMS + '/sealed') === null) continue;
        // the nodes the World made: each is there after every block, once, where it was
        g.known(); const all = every(); if (first === null) { first = [...all].map(place); wild = first.map((s) => s.split(' ')[0]); o.opened = b.height; }
        else { const now = new Set([...all].map(place)); for (const s of first) if (!now.has(s) && o.lost.length < 5) o.lost.push([b.height, s]); }
        if (g.owners.size === PLAYERS && jobs.every((_, i) => g.begun(plot(i)) && home(i))) break;
      }
      const all = every(), old = new Set(wild), taken = {}, had = {}, add = (to, k, n) => { if (n) to[k] = (to[k] || 0) + n; };
      for (const [, n] of all) if (n.own && n.keeper === W.crater && good(n.kind)) add(taken, good(n.kind), n.max - n.amount);
      for (let i = 0; i < PLAYERS; i++) {
        const p = plot(i), name = `${LAND}.${who(i)}/`, got = g.read(name + 'got') || {}, s = g.own(p, 'stock').goods; for (const k of ['gold', 'crystal']) { add(had, k, s[k]); for (const u of g.own(p, 'units')) add(had, k, u.carry[k]); }
        for (const r of g.read(`${g.keeping(W.crater)}owed/${p}`) || []) if (r[0] > (got[W.crater] || 0)) for (const k of ['gold', 'crystal']) add(had, k, r[2][k]);
        o.plots.push({ plot: p, pile: at(p, { x: g.own(p, "land").stockpile[0], z: g.own(p, "land").stockpile[1] }), begun: g.begun(p), ticks: g.own(p, 'turn').t, own: [...all].filter(([id, n]) => n.keeper === p && !old.has(id) && id.startsWith(`n${p}.`)).length, jobs: jobs[i], goods: Object.fromEntries(['wild', 'crater'].map((k) => [k, jobs[i][k] ? (s[jobs[i][k].good] || 0) - (lands.claim.stock[jobs[i][k].good] || 0) : null])) });
      }
      o.crater = { taken: { gold: taken.gold || 0, crystal: taken.crystal || 0 }, had: { gold: had.gold || 0, crystal: had.crystal || 0 } }; o.height = B.a.head.height; o.nodes = first.length; o.added = all.size - first.length;
      const before = B.checks.length; await m.programs.lateNodes(ed, B, snapshot, HALF); o.late = B.checks.slice(before).map((c) => [c.what, c.ok]); o.failed = failed(B); o.head = B.a.head.hash; return o;
    },

    async many() {
      return SEEDS.many.map((s) => { const g = new L.Lands({ ...x.texts, terrain: m.genesis.terrainText({ text: x.texts.terrain, seed: seedOf(s), num: x.num }) }), opens = g.begin(); return { seed: s, opens, pairs: [...g.state.pairs()].filter(([k]) => MADE.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)) }; });
    },
  };
  for (const k of parts) { const t0 = performance.now(); out[k] = await run[k](); out.ms[k] = Math.round(performance.now() - t0); }
  // one digest of all that was found but the times
  out.digest = Object.fromEntries(parts.map((k) => [k, m.crypto.hash(J(out[k]))]));
  return out;
}
