// A World of `n` lands that play by their seats (game/seat.js) on chain version 9, for the shelf that runs the blocks (blockchain/CONTRACT.md, "Row 12c5a"): its genesis, a copy of it at a point and the blocks after it.
//   const w = await playedWorld({ blocks, kind, lands })     {copy, from, genesis, largest: the longest block's characters, orders, texts: the blocks after the copy, people}
//     kind: 'quiet' (lands that only take their turns), 'work' (settlers gather, calls of every sort), 'busy' (every land builds 200 parts at a time, saves and places blueprints, trades, raids its neighbours)
//   node blockchain/test/shelf-world.mjs [--kind K] [--lands N] [--blocks N] [--out FILE]     says its figures, and writes it down
import fs from 'node:fs';
import { canon } from '../src/canon.js';
import { genesisHash, orderHash, signOrder } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { KEEPERS } from '../src/limits.js';
import { Node } from '../src/node.js';
import { sha256 } from '../src/sha256.js';
import { Seat } from '../game/seat.js';
import { worldGenesis } from '../game/world-genesis.js';
import { claimNumbers } from './lands-claims.js';
import { drawnCall } from './lands-seat.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, madeOf, seedOf } from './lands-terrain.js';
import { dice } from './lands-war.js';
import { T0 } from './keepers-bench.js';

const charter = fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8');
const RICH = { brick: 600, clay: 600, coin: 400, fiber: 800, food: 900, glass: 400, gold: 300, iron: 600, plank: 900, rope: 400, stone: 900, wood: 2000 };
/** Twenty-five small parts side by side, the k-th such row of a land. */
const row = (k) => Array.from({ length: 25 }, (_, i) => ({ color: '#a1b2c3', material: 'wood', rot: 15, shape: 'box', sx: 0.213, sy: 0.213, sz: 0.213, x: (k % 2 === 0 ? 0.71 : 12.71) + 0.413 * i, y: 0, z: 0.713 + 0.517 * Math.floor(k / 2) }));

export async function playedWorld({ blocks = 60, kind = 'work', lands = 24, log = () => {}, real = null } = {}) {
  const people = await Promise.all(Array.from({ length: lands }, (_, i) => ed25519.signer(sha256('person ' + i)))), founder = await ed25519.signer(sha256('founder')), busy = kind === 'busy';
  const num = busy ? { ...NUM, store: { ...NUM.store, base: 20000 } } : NUM, numbers = { ...LAND_NUMBERS, ...claimNumbers({ every: 1, rename: 20, ...(busy ? { stock: RICH } : {}) }), ...(busy ? { truce: 1 } : {}) };
  const genesis = worldGenesis({ charter, founder: founder.pub, lands: numbers, num, seed: seedOf(4), t0: real ?? T0, texts: ALL_TEXTS }), gh = genesisHash(genesis), box = madeOf(seedOf(4), { more: { lands: numbers, num } }), rnd = dice(77);
  let now = founder, last = null, id = 0, sec = 0, orders = 0, largest = 0; const A = await Node.create({ genesis, signer: { get pub() { return now.pub; }, sign: (t) => now.sign(t) } }), first = []; A.listen((x) => { last = x; });
  const write = async () => { const h = A.last.holders; now = h.length > 0 ? people.find((p) => h.includes(p.pub) && A.waitOf(p.pub) === 1) ?? founder : founder; const r = await A.author(); if (!r.ok) throw new Error(JSON.stringify(r)); largest = Math.max(largest, r.text.length); first.push(r.text); return r; };
  for (let i = 0; i < 6; i++) await write();
  const seats = people.map((who) => { const s = { built: 0, busy: 0, papers: 0, seat: new Seat({ get: (k) => A.read(k), texts: box, who: who.pub }), who }; s.seat.open({ genesis: gh, hash: A.head.hash, height: A.head.height }); return s; }), errors = new Map();
  const heard = (s, answers) => { s.busy -= answers.length; for (const a of answers) if (!a.ok) { const e = a.error.slice(0, 90); errors.set(e, (errors.get(e) || 0) + 1); } }, ask = (s, what) => { s.busy++; heard(s, s.seat.call('c' + ++id, what, sec)); };
  const block = async () => {
    for (const s of seats) { const n = s.seat.next(sec); heard(s, n.answers); for (const o of n.orders) { const x = await signOrder(s.who, gh, await A.nextSeq(s.who.pub), { entry: o.entry, input: canon(o.input), kind: 'call', program: o.program }), r = await A.submit(x); if (!r.ok) throw new Error(JSON.stringify(r)); s.seat.signed(o.key, orderHash(x)); orders++; } }
    const b = await write(); sec++; for (const s of seats) heard(s, s.seat.heard(last, sec).answers); return b;
  };
  for (let g = 0; g < 40 * lands + 40 && seats.some((s) => s.seat.page.plot === null); g++) { for (const [i, s] of seats.entries()) if (s.seat.page.plot === null && s.busy === 0) ask(s, { name: 'Player ' + i, t: 'join' }); await block(); }
  log('all hold a land at ' + A.head.height);
  let from = null, copy = null; const texts = [];
  while (texts.length < blocks) {
    if (kind !== 'quiet') for (const [i, s] of seats.entries()) {
      const V = s.seat.page.world, p = s.seat.page.plot;
      if (sec % 10 === i % 10) { const nodes = [...V.nodes(p).values()].filter((n) => n.amount > 0 && ['tree', 'rock', 'bush'].includes(n.type)); V.units(p).forEach((u, k) => { if (nodes.length > 0 && u.order.type !== 'gather') ask(s, { args: { order: { nodeId: nodes[k % nodes.length].id, type: 'gather' }, unit_ids: [u.id] }, tool: 'order_units' }); }); }
      if (busy && s.busy === 0) {
        const have = V.parts(p);
        if (have.length < 300 && s.built < 80) for (let k = 0; k < 8; k++) ask(s, { args: { parts: row(s.built++) }, tool: 'place_parts' });
        else if (s.papers < 2) { s.papers++; ask(s, { args: { name: 'All of it ' + s.papers }, tool: 'save_blueprint' }); } else if (have.length > 0) { ask(s, { args: { ids: have.map((q) => q.id) }, tool: 'remove_parts' }); } else { const own = Object.keys(V.reader.blueprints(p)); s.built = 0; if (own.length > 0) ask(s, { args: { blueprint_id: own[0], x: 12, z: 12 }, tool: 'place_blueprint' }); }
        const units = V.units(p).slice(0, 2).map((u) => u.id); if (units.length > 0 && sec % 12 === 0) ask(s, { args: { order: { type: 'move', x: 24 * (sec % 8) + 5, z: 12 }, unit_ids: units }, tool: 'order_units' });
      }
      if (rnd(busy ? 3 : 5) === 0) ask(s, drawnCall(rnd, s.seat, ['Player 0', 'player 1']));
    }
    const b = await block();
    if (from === null && A.head.height % KEEPERS.point === 0 && (A.head.height > 200 || lands < 24)) { from = A.head.height; copy = await A.copy(from); } else if (from !== null) texts.push(b.text);
  }
  return { copy, errors, first, from, genesis, head: A.head, largest, orders, people, texts };
}

const [, file, ...args] = process.argv;
if (file !== undefined && import.meta.url.endsWith('/' + file.split('/').pop())) {
  const of = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d), t = performance.now(), w = await playedWorld({ blocks: Number(of('--blocks', 120)), kind: of('--kind', 'work'), lands: Number(of('--lands', 24)), log: console.log }), sizes = w.texts.map((x) => x.length).sort((a, b) => a - b);
  console.log(JSON.stringify({ from: w.from, largest: w.largest, median: sizes[sizes.length >> 1], ms: Math.round(performance.now() - t), orders: w.orders, sizes: sizes.slice(-8), state: w.copy.state.length }), [...w.errors].sort((a, b) => b[1] - a[1]).slice(0, 12));
  if (of('--out', '') !== '') fs.writeFileSync(of('--out', ''), JSON.stringify({ copy: w.copy, genesis: w.genesis, head: w.head, texts: w.texts }));
}
