// What could keep a land from being given up, or make that dear (blockchain/CONTRACT.md row 12b): lands crammed with keys, nodes, debts and offers, 24 closings at once, full inboxes, and strangers' orders on a chain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAIMS, LAND, MARKET, PLANS, WILD, WILD_INBOX, MARKET_INBOX } from '../game/lands.js';
import { away, leftOf, sated, worldOf } from './lands-absent.js';
import { twoWorlds } from './lands-claims-bench.js';
import { crammed } from './lands-market.js';

const J = JSON.stringify, sorted = (o) => J(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))));
/** What a rule that runs at every block has, less what a lot drawn in the same block may have had. */
const ROOM = 440000, INBOX = 24000;
/** Blocks until nobody holds these plots and they are free; every message and every run of the rule within its fuel. -> {blocks, rule, message: the most fuel of each} */
function closing(g, plots, { most = 400, turns = () => {}, crowd = () => {} } = {}) {
  const out = { blocks: 0, message: 0, rule: 0, lost: 0 }; let start = null;
  for (let b = 0; b < most; b++) {
    crowd(); g.block(); assert.equal(g.ruled.ending, 0, `${g.ruled.text} line ${g.ruled.line}`); out.rule = Math.max(out.rule, g.ruled.fuel);
    for (const m of g.applied) if (m.from === CLAIMS && m.to !== CLAIMS) { assert.equal(m.ending, 0, `${m.to.slice(0, 20)}: ${m.text}`); out.message = Math.max(out.message, m.fuel); }
    if (start === null && plots.some((p) => !g.owners.has(p))) start = g.height; turns();
    if (plots.every((p) => !g.owners.has(p) && g.read(CLAIMS + '/names')[p] === '')) { out.blocks = g.height - start; return out; }
  }
  throw new Error('not free: ' + J(g.closing()));
}
/** A land whose every key there may be is there: 600 parts and their forms, all rows of every map, fifty blueprints. alive: which part stands. */
function cram(g, p, alive = () => false) {
  const n = g.name(p) + '/', w = [], put = (k, v) => w.push([k, J(v)]);
  for (let c = 0; c < 120; c++) { put(n + 'parts/' + c, Array.from({ length: 5 }, (_, i) => [`p${p}.${5 * c + i}`, 200000, 200000, 5000, 5000, 100000000, 0, alive(5 * c + i) ? 5000 : 0, 5000, false, true])); put(n + 'form/' + c, [1, 2, 3]); }
  for (let c = 0; c < 96; c++) for (const k of ['grid', 'over', 'solid', 'tops']) put(`${n}${k}/${c}`, [1, 2, 3, 4]);
  for (let i = 1; i <= 50; i++) put(`${PLANS}.${g.owners.get(p)}/bp/${i}`, { parts: [] }); put(`${PLANS}.${g.owners.get(p)}/sizes`, { 1: 1 });
  w.push([n + 'land', sorted({ ...g.own(p, 'land'), parts: 600 })]); g.state.apply(w);
}

test('24 lands with every key they may have are given up at once: each run is within its fuel, and all plots are free after some two minutes', { timeout: 60000 }, (t) => {
  for (const [what, alive, times] of [['none of 600 parts stands', () => false, {}], ['the last part stands', (i) => i === 599, { empty: 9, built: 30 }]]) {
    const { g } = worldOf(2, 24, { claim: away(times), num: sated }), held = new Map(g.owners); for (const p of held.keys()) cram(g, p, alive); g.block();
    const r = closing(g, [...held.keys()]); t.diagnostic(what + ' ' + J(r)); assert.ok(r.rule <= ROOM && r.message <= INBOX && r.blocks <= 180, J(r)); for (const [p, who] of held) assert.deepEqual(leftOf(g, who, p), []);
  }
});

test('chain.wild takes back the most nodes a land can have, each changed by a message, with twelve loads owed to each of the others', { timeout: 60000 }, (t) => {
  for (const [count, own] of [[54, (i) => i % 3 === 0], [54, () => false], [61, (i) => i % 2 === 0]]) {
    const { g } = worldOf(2, 24, { claim: away(), num: sated }), p = [...g.owners.keys()][5], n = g.name(p) + '/', nodes = {}, taken = {}, w = [], others = [...g.owners.keys()].filter((q) => q !== p);
    for (let i = 0; i < count; i++) { const id = `n${p}.${String(1000000 + i)}`; nodes[id] = { amount: 3, kind: 'berry_bush', max: 10, n: 1000000 + i, own: own(i), regrow: 0, x: 345678, z: 456789 }; taken[id] = [0, 6043210, 604321]; }
    w.push([n + 'nodes', sorted(nodes)], [n + 'taken', sorted(taken)]); for (const q of others) w.push([`${n}owed/${q}`, J(Array.from({ length: 12 }, (_, i) => [100000 + i, `u${q}.100000${i}`, { iron_ore: 8, sand: 2 }, 345678, 456789, `n${p}.1000000`]))]);
    g.state.apply(w); const r = closing(g, [p], { turns: () => { for (const q of others) g.turn(q); } }); t.diagnostic(count + ' ' + J(r));
    const back = g.read(`${WILD}/${p}/nodes`); assert.equal(Object.keys(back).length, Array.from({ length: count }, (_, i) => own(i)).filter((x) => !x).length); assert.ok(Object.values(back).every((x) => x.amount === 0 && x.by === 604321 && !x.own)); assert.ok(r.message <= INBOX && r.blocks <= 40, J(r));
    for (const q of others) assert.equal(g.read(`${WILD}/${p}/owed/${q}`).length, 12);
  }
});

test('a land with twenty offers of its own and nineteen of another addressed to it, each of twenty kinds of goods: they go back a few a message', { timeout: 60000 }, (t) => {
  const { g, A, B, V } = crammed({ owed: 12 }), who = g.owners.get(B), h = g.height, others = [...g.owners.keys()].filter((q) => q !== B); assert.equal(g.offers({ to: B }).length, 19); assert.equal(g.offers({ of: B }).length, 20);
  g.state.apply([[`${CLAIMS}/open`, String(h - 700000)]]); for (const p of others) g.put(p, 'pace', { ...g.own(p, 'pace'), awake: h + 400 }); g.put(B, 'pace', { ...g.own(B, 'pace'), awake: h - 700000 });
  const mine = g.offers({ to: B }).map((o) => o.by), kept = g.offers().filter((o) => o.by !== B && o.to !== B).length, r = closing(g, [B]); t.diagnostic(J({ ...r, back: mine.length }));
  assert.equal(g.offers({ to: B }).length, 0); assert.equal(g.offers().length, kept); assert.deepEqual(leftOf(g, who, B), []); assert.ok(mine.includes(A) || mine.includes(V)); assert.ok(r.blocks <= 3 * mine.length + 30 && r.message <= INBOX, J(r));
  // two blocks for each offer at the worst: all that 23 others may have open, 460, hold a plot for a quarter of an hour, and they have their goods back
});

test('texts kept for buyers who never take them: as many sellers as titles can wait for hold up no closing, and all go when the last buyer has a copy or no land', { timeout: 60000 }, (t) => {
  const { g } = worldOf(4, 24, { claim: away({ empty: 100000, built: 100000 }), num: sated }), sellers = Array.from({ length: 144 }, (_, i) => (0xb000 + i).toString(16).repeat(16)), w = [[CLAIMS + '/papers', sorted(Object.fromEntries(sellers.map((s) => [s, true])))]], all = [...g.owners.keys()];
  // (six titles a land may wait: `untaken`; each seller once had fifty blueprints that all were bought)
  all.forEach((p, i) => w.push([`${MARKET}/titles/${p}`, J(sellers.slice(6 * i, 6 * i + 6).map((s, k) => [500 + k, s, 50, 1, '3.70']))]));
  for (const s of sellers) w.push([`${PLANS}.${s}/gone`, sorted(Object.fromEntries(Array.from({ length: 50 }, (_, k) => [k + 1, 9])))], [`${PLANS}.${s}/made`, '50'], ...Array.from({ length: 50 }, (_, k) => [`${PLANS}.${s}/bp/${k + 1}`, '{"parts":[]}'])); g.state.apply(w);
  let rule = 0;
  const texts = () => [...g.state.pairs()].filter(([k]) => /^chain\.plans\.b0[0-9a-f]+\/bp\//.test(k)).length, run = (n) => { for (let b = 0; b < n; b++) { g.block(); assert.equal(g.ruled.ending, 0, g.ruled.text); rule = Math.max(rule, g.ruled.fuel); for (const m of g.applied) assert.equal(m.ending, 0, m.text); } };
  run(1500); assert.equal(texts(), 144, 'the one of each that was paid for'); assert.equal(Object.keys(g.read(CLAIMS + '/papers')).length, 144);
  for (const p of all) g.state.apply([[`${MARKET}/titles/${p}`, null]]); run(1500); t.diagnostic(J({ rule })); assert.equal(texts(), 0); assert.equal(g.read(CLAIMS + '/papers'), null); assert.ok(rule <= ROOM);
});

test('messages of every land that fill the inboxes of chain.wild and chain.market in every block do not keep a closing from ending', { timeout: 60000 }, (t) => {
  const { g } = worldOf(4, 24, { claim: away(), num: sated }), all = [...g.owners.keys()], p = all[7], others = all.filter((q) => q !== p); let n = 1e6;
  // (more than the program of a land could send: its orders cost their sender 49,400 a message)
  const crowd = () => { for (const q of others) for (const [to, box] of [[WILD, WILD_INBOX], [MARKET, MARKET_INBOX]]) for (let i = 0; i < box.sender; i++) g.waiting.push({ block: g.height, carry: [], from: g.name(q), number: n++, payer: g.owners.get(q), to, value: '[]' }); };
  const r = closing(g, [p], { crowd, turns: () => { for (const q of others) if (g.owners.has(q)) { const x = g.turn(q); assert.equal(x.ending, 0, x.text); } } }); t.diagnostic(J(r)); assert.ok(r.blocks <= 40, J(r));
});

test('on a chain, strangers that order all they can of the programs a closing needs: it ends in the same blocks', { timeout: 100000 }, async (t) => {
  const ends = [];
  for (const crowded of [false, true]) {
    const { B, block } = await twoWorlds(20, away({ empty: 8, built: 30, every: 4 }), 'erafaber-lands-absent-crowd', { held: 3 }), who = B.pub(1), land = `${LAND}.${who}`, p = B.reader.read(`${CLAIMS}/of/${who}`); let at = 0, free = 0, asked = 0;
    for (let n = 0; n < 60 && !free; n++) {
      const asks = [0, 2].map((i) => [i, `${LAND}.${B.pub(i)}`, 'turn', {}]);
      if (crowded) for (let i = 3; i < 19; i++) for (const [to, entry, x] of [[CLAIMS, 'rename', { name: 'x' }], [CLAIMS, 'again', {}], [land, 'collapse', {}], [land, 'turn', {}], [WILD, 'main', {}], [MARKET, 'main', {}]]) { asks.push([i, to, entry, x]); asked++; }
      const b = await block(asks); if (!at && !B.reader.owners.has(p)) at = b.height; if (at && B.reader.read(CLAIMS + '/names')[p] === '') free = b.height;
    }
    assert.ok(free > 0); ends.push([free - at, asked]);
  }
  t.diagnostic(J(ends)); assert.ok(ends[1][1] > 2000); assert.equal(ends[1][0], ends[0][0]);
});
