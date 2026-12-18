// What was run again after the check (CHECK.md), to decide which rules stand. From the repository root:
//
//   node blockchain/study/programs/recheck.mjs NAME [--quick]      NAME: hub poison bigmarket squat flood safe scale toy
//
// Node only. Fuel, counts and digests only: nothing here is timed, so nothing here is noisy (a second run prints the
// same figures). Each prints its table and writes blockchain/study/programs/results/recheck-NAME[-quick].txt. The
// probes hub, poison, bigmarket, squat and flood begin with the checker's own cases (CHECK.md, appendix), so their
// first rows are the checker's figures again; the rows after are the rules restated.
import fs from 'node:fs';
import path from 'node:path';
import './lib/box-live.mjs';
import { ensure, CHAIN, STUDY } from './lib/make-box.mjs';
import { population } from './lib/gen.js';
import { Sim, measure } from './lib/sim.js';
import { MIX } from './lib/mixes.js';

const QUICK = process.argv.includes('--quick');
const today = await import(CHAIN + '/src/box.js');
const live = await import(ensure('live') + '/src/box.js');
const boxes = { today, live };
const advised = (mix) => ({ ...mix, globals: (mix.globals || []).map((g) => (g.type === 'write' && g.shared ? { ...g, type: 'msg' } : g)) });
const fmt = (x) => (typeof x !== 'number' ? String(x) : Number.isInteger(x) ? x.toLocaleString('en-US') : x.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const pct = (x) => (x * 100).toFixed(x < 0.1 ? 1 : 0) + ' %';
function table(title, head, rows) {
  const body = rows.map((r) => r.map((v) => (v === undefined || v === null ? '' : fmt(v))));
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => '| ' + cells.map((c, i) => c.padEnd(w[i])).join(' | ') + ' |';
  return '\n' + title + '\n' + line(head) + '\n' + line(w.map((n) => '-'.repeat(n))) + '\n' + body.map(line).join('\n') + '\n';
}
/** Wraps a sim so that the runs that apply messages to one program are counted: {applied, lost, largest, fuel, runs}. */
function watch(sim, id) {
  const w = { applied: 0, lost: 0, largest: 0, fuel: 0, runs: 0, endings: {} }, orig = sim.run.bind(sim);
  sim.run = (gd, pid, entry, input, fuel) => {
    const r = orig(gd, pid, entry, input, fuel);
    if (pid === id && (entry === 'recv' || entry === 'recvAll' || entry === 'deliver')) {
      const k = entry === 'recv' ? 1 : JSON.parse(input).ms.length;
      const ok = r.ending !== 0 ? 0 : entry === 'deliver' ? JSON.parse(r.result).ok : k;
      // with retry, the messages of a run of several that faulted are applied again one by one: not lost yet
      w.applied += ok; if (!(sim.M.retry && entry === 'recvAll' && r.ending === 1)) w.lost += k - ok; w.runs++; w.fuel += r.fuel; if (input.length > w.largest) w.largest = input.length;
      if (r.ending !== 0) w.endings[r.ending + ':' + r.reason] = (w.endings[r.ending + ':' + r.reason] || 0) + 1;
    }
    return r;
  };
  return w;
}
const BATCH = { base: 'better', batch: true, name: 'one run a block' };
const SAFE = { base: 'better', batch: true, batchChars: 262144, isolate: true, name: 'runs of at most 262,144 characters, each message under attempt()' };
const RETRY = { base: 'better', batch: true, batchChars: 262144, retry: true, name: 'runs of at most 262,144 characters; a run that faults is done again a message at a time' };
const ONE = { base: 'better', name: 'one run a message' };
const P = {};

// ---- a hub that every program messages: where each way of applying a block's messages stops (the check's probe D)
P.hub = () => {
  const rows = [];
  const cases = QUICK ? [[500, 0], [1400, 0]] : [[500, 0], [1000, 0], [1400, 0], [3000, 0], [300, 200], [500, 200], [1000, 200]];
  for (const [n, pl] of cases) {
    const pop = population({ n, S: 10, seed: 1, shape: 'isolated', mix: { const: 1 }, trig: { step: 1 }, act: 1, pl, globals: [{ role: 'hub', type: 'msg', users: 1, kind: 'const', trig: 'call' }] });
    for (const model of [BATCH, RETRY, SAFE, ONE]) {
      const sim = new Sim(pop, model, boxes), w = watch(sim, 0);
      let sent = 0, nodeMax = 0;
      for (let b = 0; b < 3; b++) { const r = sim.runBlock(); sent += r.sent; if (b > 0 && r.nodeMax > nodeMax) nodeMax = r.nodeMax; }
      rows.push([n, pl, n * 10, model.name, w.applied, w.lost, w.largest, w.runs / 2, w.applied ? Math.round(w.fuel / w.applied) : '', Math.round(w.fuel / 2), pct(w.fuel / 2 / 6250000)]);
    }
  }
  return table('A hub every program messages every turn (10 turns a block), 3 blocks: the 2 blocks in which messages are applied',
    ['senders', 'payload', 'messages a block', 'how they are applied', 'applied', 'lost', 'largest input, characters', 'runs a block', 'fuel a message applied', 'the hub\'s applying, fuel a block', 'of a second at the factor 10 (16 ns)'], rows);
};

// ---- one message a block that faults in the receiver (the check's probe C), and a second kind of bad message
P.poison = () => {
  const rows = [];
  const bad = { 'none': null, 'its `to` names another program (209)': (pop, att, b) => ({ to: pop.progs[pop.G + 1].name, from: pop.progs[att].name, sh: pop.progs[att].name, a: 1, pl: '', mk: 0, id: b }),
    'a text where a number is due': (pop, att, b, market) => ({ to: pop.progs[market].name, from: pop.progs[att].name, sh: pop.progs[att].name, a: 'x', pl: '', mk: 0, id: b }) };
  for (const model of [BATCH, ONE, SAFE, RETRY]) for (const kind of Object.keys(bad)) {
    const pop = population({ n: 100, S: 10, seed: 1, ...advised(MIX.village) });
    const market = pop.progs.find((p) => p.role === 'market').id, att = pop.G + 50;
    const sim = new Sim(pop, model, boxes), w = watch(sim, market);
    for (let b = 0; b < 8; b++) {
      if (bad[kind]) { let q = sim.inbox.get(market); if (!q) { q = []; sim.inbox.set(market, q); } q.push({ sent: b - 1, from: att, seq: sim.seq++, to: market, text: JSON.stringify(bad[kind](pop, att, b, market)) }); }
      sim.runBlock();
    }
    const slots = sim.store.pairs().filter(([k]) => k.startsWith('d/' + pop.progs[market].name + '/u/')).length;
    rows.push([model.name, kind, w.applied, w.lost, Object.keys(w.endings).map((k) => k + ' x' + w.endings[k]).join(' ') || 'none', slots, w.fuel]);
  }
  return table('The market of `village` written by message, 100 programs, 8 blocks; one bad message a block',
    ['how messages are applied', 'the bad message', 'messages the market applied', 'lost', 'runs that did not end ok', 'the market\'s slots at the end', 'fuel of applying, 8 blocks'], rows);
};

// ---- `bazaar` with one market most programs trade on (the check's probe H)
P.bigmarket = () => {
  const rows = [];
  for (const [n, users] of QUICK ? [[300, 1]] : [[300, 0.5], [3000, 0.5], [3000, 1]]) {
    const mix = { ...MIX.bazaar, globals: [{ role: 'market', type: 'write', users, kind: 'const', shared: true, trig: 'call' }, MIX.bazaar.globals[1]] };
    for (const [label, model, m] of [['5d', { base: 'better', batch: true, name: '5d' }, advised(mix)], ['5e', 'capped', mix], ['5f', 'safe', mix], ['5f, the market by message', 'safe', advised(mix)]]) {
      const pop = population({ n, S: 10, seed: 1, ...m });
      const sim = new Sim(pop, model, boxes), mk = pop.progs.find((x) => x.role === 'market').id, w = watch(sim, mk);
      let nodeMax = 0, sizeMax = 0, mg = 0; const ends = {};
      const og = sim.runGroup.bind(sim); sim.runGroup = (ids, b, out) => { const G = og(ids, b, out); if (ids.includes(mk) && G.fuel > mg) mg = G.fuel; return G; };
      for (let b = 0; b < 3; b++) { const r = sim.runBlock(); nodeMax = Math.max(nodeMax, r.nodeMax); sizeMax = Math.max(sizeMax, r.sizeMax); for (const k of Object.keys(r.endings)) ends[k] = (ends[k] || 0) + r.endings[k]; }
      rows.push([n, users, label, sizeMax, nodeMax, w.applied, w.lost, w.largest, mg, pct(mg / 6250000), Object.keys(ends).map((k) => k + ' x' + ends[k]).join(' ') || 'none']);
    }
  }
  return table('`bazaar` with its market used by more programs, 3 blocks',
    ['programs', 'market users', 'model', 'largest group', 'busiest node', 'messages the market applied', 'lost', 'largest input', 'the market\'s group, fuel in its dearest block', 'of a second at the factor 10 (16 ns)', 'runs that did not end ok'], rows);
};

// ---- a stranger who links to one member of each of 15 groups (the check's probe B)
function squatPop(squat, age) {
  const pop = population({ n: 16 * 8, S: 10, seed: 1, shape: 'clique', size: 8, inter: { write: 1 }, act: 0.5, mix: { const: 1 }, trig: { step: 1 }, globals: [{ role: 'squat', type: 'write', users: 0, kind: 'const' }] });
  if (squat) for (let c = 0; c < 15; c++) pop.edges[0].push({ to: pop.G + c * 8, type: 'write', chain: [], j: pop.edges[0].length, age });
  return pop;
}
P.squat = () => {
  const rows = [];
  const B = 40000;
  const cases = [['5b, no ceiling', 'better', 0], ['5e, at most 16; the stranger\'s links are the oldest', 'capped', -1], ['5f, at most 16; the stranger\'s links are the oldest', 'safe', -1], ['5f, at most 16; the stranger\'s links are the newest', 'safe', 1],
    ['5b and a group has at most 16 budgets of 40,000', { base: 'better', budget: B, cap: 16 * B, name: 'x' }, 0]];
  for (const [label, model, age] of cases) {
    const A = new Sim(squatPop(false, age), model, boxes), Bq = new Sim(squatPop(true, age), model, boxes);
    let dA = 0, dB = 0, lA = 0, lB = 0, nB = 0; const ends = {};
    for (let b = 0; b < 5; b++) { const ra = A.runBlock(), rb = Bq.runBlock(); dA += ra.demoted; dB += rb.demoted; lA = Math.max(lA, ra.sizeMax); lB = Math.max(lB, rb.sizeMax); nB = Math.max(nB, rb.nodeMax); for (const k of Object.keys(rb.endings)) ends[k] = (ends[k] || 0) + rb.endings[k]; }
    const pop = Bq.pop; let mates = 0, changed = 0, far = 0, farChanged = 0, slow = 1, acc = 0, accChanged = 0;
    for (let i = 1; i < pop.n; i++) {
      const k = 'd/' + pop.progs[i].name + '/s', loc = i - pop.G, same = A.store.get(k) === Bq.store.get(k);
      if (loc >= 120) { far++; if (!same) farChanged++; continue; }
      if (loc % 8 === 0) { acc++; if (!same) accChanged++; continue; } // a member that accepted the stranger
      mates++; if (!same) changed++;
      const sp = Bq.steps[i] / 50; if (sp < slow) slow = sp;
    }
    rows.push([label, lA + ' / ' + lB, dA + ' / ' + dB, changed + ' of ' + mates, accChanged + ' of ' + acc, farChanged + ' of ' + far, pct(slow), nB, pct(Bq.steps[0] / 50), Object.keys(ends).map((k) => k + ' x' + ends[k]).join(' ') || 'none']);
  }
  return table('16 groups of 8 that make writing calls to each other, 5 blocks; a stranger asks one member of each of 15 groups for a live link, and they accept',
    ['model', 'largest group: without / with the stranger', 'refused calls sent as messages: without / with', 'mates who never linked to it whose state differs', 'members who accepted it', 'the untouched 16th group', 'slowest mate, turns had', 'busiest node, with', 'the stranger\'s turns', 'runs that did not end ok'], rows);
};

// ---- a flood of 400 messages a block on one program (the check's probe E)
P.flood = () => {
  const rows = [], BH = 150000;
  const base = { n: 100, S: 10, seed: 1, ...advised(MIX.village) };
  const rules = [['nothing', {}], ['one run a block', { batch: true }], ['one run a block; the sender pays its share', { batch: true, senderPays: true }], ['one run a message; the sender pays', { senderPays: true }],
    ['4 a sender a block, at most 64 waiting, the sender pays (one run a message)', { quota: 4, inboxCap: 64, senderPays: true }],
    ['40 a sender a block, at most 256 waiting, the sender pays (one run a message)', { quota: 40, inboxCap: 256, senderPays: true }],
    ['4 a sender a block, at most 64 waiting, the receiver pays (one run a message)', { quota: 4, inboxCap: 64 }],
    ['runs of at most 262,144 characters with retry; 4 a sender a block; at most 64 waiting; the sender pays its share', { batch: true, batchChars: 262144, retry: true, quota: 4, inboxCap: 64, senderPays: true }]];
  const vid = population({ ...base, hostile: { flood: 40 } }).progs.find((p) => p.role === 'victim').id;
  for (const [label, m] of rules) {
    const out = [];
    for (const flood of [0, 40]) {
      const pop = population({ ...base, hostile: flood ? { flood } : {} });
      const sim = new Sim(pop, { base: 'better', budget: BH, name: label, ...m }, boxes);
      const by = new Float64Array(pop.n), og = sim.runGroup.bind(sim);
      sim.runGroup = (ids, b, o) => { const G = og(ids, b, o); if (ids.length === 1) by[ids[0]] += G.fuel; return G; };
      let dropped = 0, backlog = 0;
      for (let b = 0; b < 10; b++) { const r = sim.runBlock(); dropped += r.dropped; backlog = r.backlog; }
      const fl = pop.progs.find((p) => p.hostile === 'flood');
      out.push({ billed: fl ? sim.billed[fl.id] : 0, att: fl ? by[fl.id] : 0, vic: by[vid], vs: sim.steps[vid] / 100, as: fl ? sim.steps[fl.id] / 100 : 1, dropped, backlog, alone: sim.gid[vid] === vid });
    }
    const [q, f] = out;
    rows.push([label, q.vic, f.vic, f.att, f.billed, +((f.vic - q.vic) / Math.max(1, f.att)).toFixed(2), pct(f.vs), pct(f.as), f.backlog, f.dropped]);
  }
  return table('One program sends 40 messages a turn (400 a block) to one other; 100 programs of `village`, 150,000 fuel a block each, 10 blocks; the fuel of the two programs\' own groups',
    ['the rule', 'victim\'s fuel, no flood', 'victim\'s fuel, flooded', 'attacker\'s own fuel', 'billed to the attacker for the applying', 'victim\'s extra / attacker\'s own', 'victim\'s turns', 'attacker\'s turns', 'messages waiting at the end', 'dropped'], rows);
};

// ---- the restated model (5f) against 5e on the three mixes and three seeds; the same World in groups and in one run
P.safe = () => {
  const rows = []; let same = 0, all = 0;
  // the row of 5f for the main table of the report: the cases of the sweep `models` (300 programs of `village`, seed 1, 6 blocks)
  const mrows = [];
  for (const [label, model] of [['5e', 'capped'], ['5f', 'safe']]) {
    const r = measure(population({ n: QUICK ? 100 : 300, S: 10, seed: 1, ...MIX.village }), model, boxes, { blocks: 6 });
    mrows.push([label, r.fuel, r.groups, r.sizeMax, r.parallel, r.nodeMedian, r.nodeMax, pct(r.nodeMax / 6250000), r.read, r.wrote, r.juryMedian, r.juryMax, r.demoted, r.faults]);
  }
  const main = table('The cases of the sweep `models` (`village`, seed 1, 6 blocks)', ['model', 'fuel a block', 'groups', 'largest', 'groups at once', 'a node: median fuel', 'busiest', 'of a second at the factor 10 (16 ns a unit)', 'bytes read a block', 'written', 'a juror is handed: median', 'most', 'refused calls sent as messages, a block', 'runs that did not end ok'], mrows);
  for (const mix of Object.keys(MIX)) for (const seed of QUICK ? [1] : [1, 2, 3]) {
    const params = { n: QUICK ? 100 : 300, S: 10, seed, ...MIX[mix] };
    const pop = population(params);
    const e = measure(pop, 'capped', boxes, { blocks: 3 }), f = measure(pop, 'safe', boxes, { blocks: 3 }), o = measure(pop, 'safe-one-run', boxes, { blocks: 3 });
    const adv = measure(population({ ...params, ...advised(MIX[mix]) }), 'safe', boxes, { blocks: 3 });
    all++; if (f.digest.state === o.digest.state && f.digest.turns === o.digest.turns) same++;
    rows.push([mix, seed, e.fuel, f.fuel, +(f.fuel / e.fuel).toFixed(3), e.sizeMax + ' / ' + f.sizeMax, e.nodeMax, f.nodeMax, e.demoted + ' / ' + f.demoted, f.lost, Object.keys(f.endings).map((k) => k + ' x' + f.endings[k]).join(' ') || 'none', f.digest.state === o.digest.state ? 'equal' : 'DIFFER', adv.sizeMax, adv.nodeMax, adv.demoted]);
  }
  return table('5e (the host turns a refused call into a message) against 5f (the program does it with attempt(); messages in runs of at most 262,144 characters with retry; links oldest first), 3 blocks',
    ['mix', 'seed', 'fuel a block: 5e', '5f', '5f / 5e', 'largest group: 5e / 5f', 'busiest node: 5e', '5f', 'refused calls sent as messages, a block: 5e / 5f', 'messages lost, 5f', 'runs that did not end ok, 5f', '5f in groups = 5f in one run', '5f, shared hubs by message: largest', 'busiest node', 'refused calls a block'], rows)
    + `\n5f in groups and 5f with everything in one run: the same state and turns on ${same} of ${all} populations.\n`
    + main;
};

// ---- sizes under 5f
P.scale = () => {
  const rows = [];
  for (const n of QUICK ? [100, 1000] : [100, 1000, 10000]) for (const [label, model] of [['5e', 'capped'], ['5f', 'safe']]) {
    const r = measure(population({ n, S: 10, seed: 1, ...MIX.village }), model, boxes, { blocks: n >= 10000 ? 2 : 5 });
    rows.push([n, label, r.fuel, r.groups, r.sizeMax, r.nodeMax, pct(r.nodeMax / 6250000), r.demoted, r.lost, r.juryMax]);
  }
  return table('`village`, 4 programs a node', ['programs', 'model', 'fuel a block', 'groups', 'largest', 'busiest node, fuel', 'of a second at the factor 10 (16 ns a unit)', 'refused calls sent as messages, a block', 'messages lost', 'a juror is handed at most'], rows);
};

// ---- the checker's toy of the rules (plain JavaScript, not the box): goods in a message, an items program, a price
P.toy = () => {
  function world() {
    const store = new Map(), inbox = [], outbox = [];
    return { store, inbox, block(progs) {
      const ms = inbox.splice(0).sort((a, b) => a.b - b.b || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) || a.n - b.n);
      const own = new Map(store);
      const ctx = (me) => ({ mine: (k) => own.get(me + '/' + k), set: (k, v) => own.set(me + '/' + k, v), read: (p, k) => store.get(p + '/' + k), send: (to, v) => outbox.push({ to, from: me, v, n: outbox.length }) });
      for (const m of ms) progs[m.to].recv(ctx(m.to), m.from, m.v);
      for (const name of Object.keys(progs).sort()) progs[name].step(ctx(name));
      for (const [k, v] of own) store.set(k, v);
      const b = this.b = (this.b || 0) + 1;
      for (const m of outbox.splice(0)) inbox.push({ ...m, b });
    } };
  }
  let t = '\nThe checker\'s toy of the rules (not the box)\n';
  { const w = world(); w.store.set('S/swords', 1); let sent = false;
    const buyer = { step() {}, recv(c, from, v) { if (v.give === 'sword' && w.store.get(from + '/swords') >= 1) c.set('swords', (c.mine('swords') || 0) + 1); } };
    const progs = { S: { step(c) { if (!sent) { c.send('B1', { give: 'sword' }); c.send('B2', { give: 'sword' }); sent = true; } }, recv() {} }, B1: buyer, B2: buyer };
    for (let i = 0; i < 3; i++) w.block(progs);
    t += 'goods carried in a message, checked by a read: swords made ' + ((w.store.get('B1/swords') || 0) + (w.store.get('B2/swords') || 0)) + ', the seller still has ' + w.store.get('S/swords') + '\n'; }
  { const w = world(); w.store.set('I/S', 1); let sent = false; const log = [];
    const items = { step() {}, recv(c, from, v) { const have = c.mine(from) || 0; if (have >= 1) { c.set(from, have - 1); c.set(v.to, (c.mine(v.to) || 0) + 1); c.send(from, { ok: v.to }); } else c.send(from, { refused: v.to }); } };
    const progs = { I: items, S: { step(c) { if (!sent) { c.send('I', { to: 'B1' }); c.send('I', { to: 'B2' }); sent = true; } }, recv(c, f, v) { log.push(JSON.stringify(v) + '@' + w.b); } }, B1: { step() {}, recv() {} }, B2: { step() {}, recv() {} } };
    for (let i = 0; i < 4; i++) w.block(progs);
    t += 'the swords owned by one items program: B1 ' + (w.store.get('I/B1') || 0) + ', B2 ' + (w.store.get('I/B2') || 0) + ', S ' + w.store.get('I/S') + ', answers ' + log.join(' ') + '\n'; }
  { const w = world(); w.store.set('M/price', 100); const fills = [];
    const progs = { M: { step(c) { c.set('price', c.mine('price') + 10); }, recv(c, from, v) { fills.push({ paid: v.pay, inForce: c.mine('price') }); } }, B: { step(c) { if (w.b === 3) c.send('M', { pay: c.read('M', 'price') }); }, recv() {} } };
    for (let i = 0; i < 6; i++) w.block(progs);
    t += 'a price read, then an order: price seen ' + fills[0].paid + ', in force when applied ' + fills[0].inForce + '\n'; }
  return t;
};

const name = process.argv[2];
if (!P[name]) { console.log('recheck: ' + Object.keys(P).join(', ')); process.exit(1); }
const t0 = Date.now();
const text = `# recheck ${name}${QUICK ? ' (quick)' : ''}: node ${process.version}\n` + P[name]() + `\n(${((Date.now() - t0) / 1000).toFixed(0)} s)\n`;
console.log(text);
fs.mkdirSync(path.join(STUDY, 'results'), { recursive: true });
fs.writeFileSync(path.join(STUDY, 'results', 'recheck-' + name + (QUICK ? '-quick' : '') + '.txt'), text);
