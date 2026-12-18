// The sweeps of the study. From the repository root:
//
//   node blockchain/study/programs/run.mjs --sweep NAME[,NAME] [--quick] [--engines node,chromium] [--list]
//
// Each sweep prints its table and writes blockchain/study/programs/results/NAME[-quick].txt (and .json, every figure of
// every run, with --json). One at a time:
// they time things. Fuel, digests and bytes are the same in every run and in both engines (the sweep `equal` checks it);
// milliseconds move (each sweep says how it is timed). --quick is a smaller form of the same sweep.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import './lib/box-live.mjs';
import './lib/box-resume.mjs';
import { ensure, CHAIN, STUDY, urlOf } from './lib/make-box.mjs';
import { job } from './lib/job.js';
import { MIX } from './lib/mixes.js';
import { withChromium, arg, flag } from './lib/browser.mjs';
import { KINDS, sourceOf, reachOf, GROUPS_SOURCE, LINK_SOURCE } from './lib/era.js';
import { population, open as linkOpen } from './lib/gen.js';

const QUICK = flag('--quick');
const fmt = (x) => (typeof x !== 'number' ? String(x) : Number.isInteger(x) ? x.toLocaleString('en-US') : x.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const pct = (x) => (x * 100).toFixed(x < 0.1 ? 1 : 0) + ' %';
/** Hubs that keep one count for all their callers are written to by message instead (the programs are changed, not only the rules). */
const advised = (mix) => ({ ...mix, globals: (mix.globals || []).map((g) => (g.type === 'write' && g.shared ? { ...g, type: 'msg' } : g)) });

function table(title, cols, rows) {
  const head = cols.map((c) => c[0]);
  const body = rows.map((r) => cols.map((c) => { const v = typeof c[1] === 'function' ? c[1](r) : r[c[1]]; return v === undefined || v === null ? '' : fmt(v); }));
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => '| ' + cells.map((c, i) => c.padEnd(w[i])).join(' | ') + ' |';
  return '\n' + title + '\n' + line(head) + '\n' + line(w.map((n) => '-'.repeat(n))) + '\n' + body.map(line).join('\n') + '\n';
}

// ------------------------------------------------------------------ the sweeps
const SW = {};
const ALL = ['today', 'geo', 'neither', 'proposal', 'proposal-one-run', 'text-kept', 'opened-per-run', 'pure-stale', 'better', 'better-one-run'];

SW.equal = {
  about: 'The same final state where the model says it must: digests of the World under every scheduler, three seeds, both engines.',
  engines: ['node', 'chromium'],
  cases() {
    const n = QUICK ? 60 : 120, pops = {
      'calls only, sparse': { shape: 'sparse', deg: 1.5, inter: { pure: 1, write: 1 } },
      'no interaction': { shape: 'isolated' },
      'all four kinds, sparse': { shape: 'sparse', deg: 1.5 },
      'all four, grid': { shape: 'grid', per: 4, land: 4 },
      'all four, power law, chains of 4': { shape: 'power', deg: 2, depth: 4 },
      'links that open and close': { shape: 'sparse', deg: 2, churn: 0.4, ttl: 2 },
      'village': MIX.village, 'bazaar': MIX.bazaar, 'workshop': MIX.workshop,
      'village, a slotted market': { ...MIX.village, globals: [{ role: 'market', type: 'write', users: 0.3, slot: true, trig: 'call' }] },
    };
    const out = [];
    for (const seed of QUICK ? [1] : [1, 2, 3]) for (const pn of Object.keys(pops)) {
      const params = { n, S: 4, seed, ...pops[pn] };
      for (const m of ALL) out.push({ label: m, params, model: m, blocks: 5, tag: { pop: pn, seed } });
      out.push({ label: 'proposal, groups in reverse order', params, model: 'proposal', blocks: 5, reverse: true, tag: { pop: pn, seed } });
      out.push({ label: 'shard', params, model: 'shard', blocks: 5, tag: { pop: pn, seed } });
      for (const m of ['capped', 'capped-one-run']) out.push({ label: m, params, model: { base: m, groupCap: 6, name: m }, blocks: 5, tag: { pop: pn, seed } });
    }
    return out;
  },
  report(R) {
    const by = new Map();
    for (const r of R.node) { const k = r.tag.pop + ' / seed ' + r.tag.seed; if (!by.has(k)) by.set(k, {}); by.get(k)[r.label] = r; }
    const ch = new Map();
    if (R.chromium) for (const r of R.chromium) ch.set(r.tag.pop + ' / seed ' + r.tag.seed + '/' + r.label, r);
    const rows = [];
    let engineSame = 0, engineAll = 0;
    for (const [k, m] of by) {
      const d = (x) => m[x].digest.state + m[x].digest.turns;
      for (const l of Object.keys(m)) { const c = ch.get(k + '/' + l); if (c) { engineAll++; if (c.digest.state === m[l].digest.state && c.fuel === m[l].fuel && c.digest.turns === m[l].digest.turns) engineSame++; } }
      rows.push({ pop: k,
        fresh: d('today') === d('geo') && d('geo') === d('neither') ? 'equal' : 'DIFFER',
        stale: d('proposal') === d('proposal-one-run') && d('proposal') === d('text-kept') && d('proposal') === d('opened-per-run') && d('proposal') === d('proposal, groups in reverse order') ? 'equal' : 'DIFFER',
        cross: d('today') === d('proposal') ? 'equal' : 'differ',
        better: d('better') === d('better-one-run') && d('better') === d('pure-stale') ? 'equal' : (d('better') === d('better-one-run') ? 'equal (not to pure-stale)' : 'DIFFER'),
        bp: d('better') === d('proposal') ? 'equal' : 'differ', cap: d('capped') === d('capped-one-run') ? 'equal' : 'DIFFER', capl: m.capped.sizeMax, shard: d('shard') === d('proposal') ? 'equal' : 'differ',
        t: m.today.digest.state.slice(0, 8), p: m.proposal.digest.state.slice(0, 8), bt: m.better.digest.state.slice(0, 8), faults: m.proposal.faults + m.today.faults + m.better.faults + m.capped.faults, conflicts: m.better.conflicts + m.shard.conflicts,
      });
    }
    return table('Digests of the World after 5 blocks (Node). "today = geo = neither": one meaning (reads live, messages as calls), three ways to run it, two boxes. "proposal family": the proposal, the same in one run, with the text kept, opened every run, and with its groups run in reverse order.',
      [['population / seed', 'pop'], ['today = geo = neither', 'fresh'], ['proposal family', 'stale'], ['today = proposal', 'cross'], ['better = better in one run', 'better'], ['better = proposal', 'bp'], ['a ceiling of 6 = the same in one run', 'cap'], ['its largest group', 'capl'], ['shard = proposal', 'shard'], ['today', 't'], ['proposal', 'p'], ['better', 'bt'], ['faults', 'faults'], ['keys written by two groups', 'conflicts']], rows)
      + (R.chromium ? `\nChromium against Node: the same state digest, turns and fuel in ${engineSame} of ${engineAll} runs.\n` : '');
  },
};

const MAIN_COLS = [['scheduler', 'label'], ['fuel a block', 'fuel'], ['of it written once', 'flush'], ['ms a block', 'ms'], ['ns a unit', 'ns'], ['groups', 'groups'], ['size: median', 'sizeMedian'], ['largest', 'sizeMax'], ['groups at once (fuel / largest group)', 'parallel'],
  ['a node: median', 'nodeMedian'], ['worst', 'nodeMax'], ['worst node, of the second at 10', (r) => pct(r.nodeMax * r.ns * 10 / 1e9)], ['read a block', 'read'], ['written', 'wrote'], ['a juror is handed: median', 'juryMedian'], ['most', 'juryMax'], ['read age, blocks: mean', 'ageMean'], ['max', 'ageMax'], ['message delay', 'delayMean'], ['calls sent as messages, a block', 'demoted'], ['faults', 'faults']];
const mainModels = (mix) => [
  ['1 today', 'today', mix], ['2 by geography', 'geo', mix], ['3 the proposal', 'proposal', mix],
  ['4a without stale reads', 'no-stale-reads', mix], ['4b without messages', 'no-messages', mix], ['4c the text kept at calls', 'text-kept', mix], ['4d data opened every run', 'opened-per-run', mix],
  ['5a pure calls on last block\'s data', 'pure-stale', mix], ['5b and hubs split by key', 'better', mix], ['5c and messages in one run', { base: 'better', batch: true, name: 'better+batch' }, mix],
  ['5d and shared hubs written by message', { base: 'better', batch: true, name: 'better+batch' }, advised(mix)],
  ['5e 5c and a group holds at most 16', 'capped', mix],
];

SW.models = {
  about: 'The comparison of schedulers on the mix "village" (today\'s game as programs). Timed: the median block of 5 after one of warm-up; the first rows of a process run on colder code.',
  engines: ['node', 'chromium'],
  cases() { const n = QUICK ? 100 : 300; return [['warm-up', 'today', MIX.village], ['warm-up', 'proposal', MIX.village]].concat(mainModels(MIX.village)).map(([label, model, mix]) => ({ label, params: { n, S: 10, seed: 1, ...mix }, model, blocks: 6 })); },
  report(R) {
    let t = table('Node', MAIN_COLS, R.node.filter((r) => r.label !== 'warm-up'));
    if (R.chromium) t += table('Chromium (fuel, groups and bytes are the same; time differs)', [['scheduler', 'label'], ['fuel a block', 'fuel'], ['ms a block', 'ms'], ['ms: least', 'msMin'], ['most', 'msMax'], ['ns a unit', 'ns'], ['worst node, of the second at 10', (r) => pct(r.nodeMax * r.ns * 10 / 1e9)]], R.chromium.filter((r) => r.label !== 'warm-up'));
    return t;
  },
};

SW.mix = {
  about: 'The main table on three very different mixes and three seeds: which conclusions hold and which flip. Node; fuel and structure only (times are in `models` and `scale`).',
  engines: ['node'],
  cases() {
    const out = [], n = QUICK ? 100 : 300;
    for (const mix of Object.keys(MIX)) for (const seed of QUICK ? [1] : [1, 2, 3]) for (const [label, model, m] of mainModels(MIX[mix])) out.push({ label, params: { n, S: 10, seed, ...m }, model, blocks: 3, tag: { mix, seed } });
    return out;
  },
  report(R) {
    const rows = [], today = new Map();
    for (const r of R.node) if (r.label === '1 today') today.set(r.tag.mix + r.tag.seed, r);
    for (const r of R.node) { const t = today.get(r.tag.mix + r.tag.seed); rows.push({ ...r, mix: r.tag.mix, seed: r.tag.seed, rel: +(r.fuel / t.fuel).toFixed(3), share: pct(r.sizeMax / r.n), nrel: +(r.nodeMax / t.fuel).toFixed(3), rrel: +(r.read / Math.max(1, t.read)).toFixed(3) }); }
    return table('Three mixes, three seeds', [['mix', 'mix'], ['seed', 'seed'], ['scheduler', 'label'], ['fuel a block', 'fuel'], ['against today', 'rel'], ['groups', 'groups'], ['largest group', 'sizeMax'], ['of all programs', 'share'], ['groups at once', 'parallel'], ['worst node', 'nodeMax'], ['worst node against today\'s node', 'nrel'], ['bytes read against today', 'rrel'], ['a juror is handed at most', 'juryMax'], ['calls sent as messages', 'demoted'], ['ns a unit', 'ns'], ['faults', 'faults']], rows);
  },
};

SW.shapes = {
  about: 'How groups grow with each shape of graph and each kind of interaction. Proposal; then with pure calls on the last block\'s data. Every edge used half the turns.',
  engines: ['node'],
  cases() {
    const n = QUICK ? 200 : 1000, out = [];
    const shapes = [['isolated', {}], ['pairs', {}], ['chains of 8', { shape: 'chain', size: 8 }], ['one hub (star)', { shape: 'star', hubs: 1 }], ['10 hubs', { shape: 'star', hubs: 10 }], ['cliques of 4', { shape: 'clique', size: 4 }], ['cliques of 16', { shape: 'clique', size: 16 }], ['grid of neighbours', { shape: 'grid' }],
      ['random, 0.5 edges a program', { shape: 'sparse', deg: 0.5 }], ['random, 1', { shape: 'sparse', deg: 1 }], ['random, 2', { shape: 'sparse', deg: 2 }], ['random, 8 (dense)', { shape: 'dense', deg: 8 }], ['power law, 1', { shape: 'power', deg: 1 }], ['power law, 2', { shape: 'power', deg: 2 }]];
    const inters = [['read only', { read: 1 }], ['message only', { msg: 1 }], ['pure call only', { pure: 1 }], ['writing call only', { write: 1 }], ['the four mixed', { read: 1, msg: 1, pure: 1, write: 1 }]];
    for (const [sn, sp] of shapes) for (const [iname, inter] of inters) {
      if (sn === 'isolated' && iname !== 'read only') continue;
      const params = { n, S: 2, seed: 1, mix: { const: 1, arith: 1 }, trig: { step: 1 }, shape: sn, ...sp, inter };
      for (const m of ['geo', 'proposal', 'pure-stale']) out.push({ label: m, params, model: m, blocks: 3, tag: { shape: sn, inter: iname } });
    }
    return out;
  },
  report(R) {
    const by = new Map();
    for (const r of R.node) { const k = r.tag.shape + '|' + r.tag.inter; if (!by.has(k)) by.set(k, { shape: r.tag.shape, inter: r.tag.inter }); by.get(k)[r.label] = r; }
    const rows = [...by.values()].map((m) => ({ shape: m.shape, inter: m.inter, gg: m.geo.groups, gm: m.geo.sizeMax, pg: m.proposal.groups, pmed: m.proposal.sizeMedian, pm: m.proposal.sizeMax, pp: m.proposal.parallel, sg: m['pure-stale'].groups, sm: m['pure-stale'].sizeMax, sp: m['pure-stale'].parallel, f: m.proposal.faults + m.geo.faults + m['pure-stale'].faults }));
    return table(`Groups of ${R.node[0].n} programs`, [['shape', 'shape'], ['interaction', 'inter'], ['by geography: groups', 'gg'], ['largest', 'gm'], ['proposal: groups', 'pg'], ['median', 'pmed'], ['largest', 'pm'], ['at once', 'pp'], ['pure calls stale: groups', 'sg'], ['largest', 'sm'], ['at once', 'sp'], ['faults', 'f']], rows);
  },
};

SW.work = {
  about: 'Kinds of work inside a program, alone (no interaction), 10 turns a block: what each costs, and what opening the data once a block buys. 30 programs of one kind. Timed: median block of 5; a kind\'s ns a unit moves by about 10 % between runs.',
  engines: ['node', 'chromium'],
  cases() {
    const out = [], n = QUICK ? 20 : 30;
    const add = (name, p) => { for (const m of ['today', 'proposal']) out.push({ label: m, params: { n, S: 10, seed: 1, shape: 'isolated', trig: { step: 1 }, ...p }, model: m, blocks: 6, tag: { name } }); };
    out.push({ label: 'warm-up', params: { n, S: 10, seed: 1, shape: 'isolated' }, model: 'today', blocks: 4, tag: { name: 'warm-up' } }, { label: 'warm-up', params: { n, S: 10, seed: 1, shape: 'isolated' }, model: 'proposal', blocks: 4, tag: { name: 'warm-up' } });
    for (const k of ['const', 'idle', 'arith']) for (const m of ['today', 'proposal']) out.push({ label: 'warm-up', params: { n, S: 10, seed: 1, shape: 'isolated', trig: { step: 1 }, mix: { [k]: 1 } }, model: m, blocks: 6, tag: { name: 'warm-up' } });
    for (const k of KINDS) if (k !== 'dear') add(k, { mix: { [k]: 1 } });
    add('arith, 4 times the work', { mix: { arith: 1 }, w: 160 });
    add('quad, 4 times the work size', { mix: { quad: 1 }, w: 160 });
    add('storeR: 256 keys, small values, 40 read a turn', { mix: { storeR: 1 }, nk: 256 });
    add('storeR: 8 keys of 16,000 characters', { mix: { storeR: 1 }, vs: 4000 });
    add('storeW: 8 keys of 16,000 characters, 8 written a turn', { mix: { storeW: 1 }, vs: 4000, w: 8 });
    add('storeW: 256 keys, small values, 40 written a turn', { mix: { storeW: 1 }, nk: 256 });
    add('const, a public value of 4,000 integers written every turn', { mix: { const: 1 }, pub: 4000 });
    add('dear (slices of a wide text sorted)', { mix: { dear: 1 }, w: 4 });
    add('arith, run once a block', { mix: { arith: 1 }, trig: { block: 1 } });
    add('arith, run once in 16 blocks', { mix: { arith: 1 }, trig: { rare: 1 } });
    add('arith, run only when called', { mix: { arith: 1 }, trig: { call: 1 } });
    return out;
  },
  report(R) {
    const mk = (rows) => { const by = new Map(); for (const r of rows) { if (r.label === 'warm-up') continue; if (!by.has(r.tag.name)) by.set(r.tag.name, { name: r.tag.name }); by.get(r.tag.name)[r.label] = r; } return [...by.values()]; };
    const cols = [['kind of work', 'name'], ['runs a block', (m) => m.today.runs], ['today: fuel a run', (m) => Math.round(m.today.fuel / Math.max(1, m.today.runs))], ['proposal: fuel a run', (m) => Math.round(m.proposal.fuel / Math.max(1, m.proposal.runs))], ['proposal / today', (m) => (m.today.fuel ? +(m.proposal.fuel / m.today.fuel).toFixed(2) : '')],
      ['today: ns a unit', (m) => m.today.ns], ['proposal: ns a unit', (m) => m.proposal.ns], ['today: microseconds a run', (m) => +(m.today.ms * 1000 / Math.max(1, m.today.runs)).toFixed(1)], ['proposal', (m) => +(m.proposal.ms * 1000 / Math.max(1, m.proposal.runs)).toFixed(1)], ['today: bytes read a block', (m) => m.today.read], ['proposal', (m) => m.proposal.read], ['today: written', (m) => m.today.wrote], ['proposal', (m) => m.proposal.wrote]];
    return table('Node', cols, mk(R.node)) + (R.chromium ? table('Chromium', cols.slice(0, 9), mk(R.chromium)) : '');
  },
};

SW.calls = {
  about: 'One interaction of each kind, then calls between programs: depth, fan-out and fan-in, the size of what crosses, cycles. A chain carries its route (a list of names) in every call, so its cost grows with the square of its depth. Today (text at the door), the proposal with the text kept, the proposal. Each row: the block\'s fuel less the same population with no calls (act 0), a call. Timed as `work`.',
  engines: ['node', 'chromium'],
  cases() {
    const out = [];
    const add = (name, p, models = ['today', 'text-kept', 'proposal']) => { for (const m of models) for (const act of [0, 1]) out.push({ label: m, params: { n: 64, S: 4, seed: 1, mix: { const: 1 }, trig: { step: 1 }, ...p, act }, model: m, blocks: QUICK ? 3 : 4, tag: { name, act } }); };
    add('warm-up', { shape: 'pairs', inter: { write: 1 } }, ['today', 'proposal']);
    add('pairs, a read of the other\'s public value', { shape: 'pairs', inter: { read: 1 } });
    add('pairs, a message', { shape: 'pairs', inter: { msg: 1 } });
    add('pairs, pure call, nothing carried', { shape: 'pairs', inter: { pure: 1 } });
    add('pairs, writing call, nothing carried', { shape: 'pairs', inter: { write: 1 } });
    for (const pl of [100, 10000, 400000]) add('pairs, pure call, ' + fmt(pl) + ' characters there and back', { shape: 'pairs', inter: { pure: 1 }, pl, n: pl > 10000 ? 8 : 64 });
    for (const d of [2, 5, 20, 60]) add('a chain of ' + d + ' calls inside one another (writing)', { shape: 'chain', size: 64, inter: { write: 1 }, depth: d });
    add('a chain of 150 inside one another', { n: 200, S: 1, shape: 'chain', size: 200, inter: { write: 1 }, depth: 150 });
    add('a chain of 250 inside one another (past the limit of 200)', { n: 300, S: 1, shape: 'chain', size: 300, inter: { write: 1 }, depth: 250 });
    for (const k of [4, 16, 64]) add('fan-out and fan-in: cliques of ' + k + ' (each calls ' + (k - 1) + ', writing)', { shape: 'clique', size: k, inter: { write: 1 } });
    add('fan-in: 63 call one hub (writing, one count for all)', { shape: 'star', hubs: 1, inter: { write: 1 } });
    add('a cycle: A calls B calls A, call()', { shape: 'pairs', inter: { write: 1 }, depth: 2, cycle: true });
    add('a cycle: A calls B calls A, attempt()', { shape: 'pairs', inter: { write: 1 }, depth: 2, cycle: true, att: true });
    return out;
  },
  report(R) {
    const mk = (rows) => { const by = new Map(); for (const r of rows) { if (r.tag.name === 'warm-up') continue; if (!by.has(r.tag.name)) by.set(r.tag.name, { name: r.tag.name }); by.get(r.tag.name)[r.label + r.tag.act] = r; } return [...by.values()]; };
    const calls = (m) => m.today1.runs; // every program makes one call a turn (a chain's last none): about one a run
    const per = (m, k) => Math.round((m[k + '1'].fuel - m[k + '0'].fuel) / Math.max(1, calls(m)));
    const us = (m, k) => +((m[k + '1'].ms - m[k + '0'].ms) * 1000 / Math.max(1, calls(m))).toFixed(1);
    const cols = [['the call', 'name'], ['runs that call, a block', calls], ['fuel a calling run, more than with no call: today', (m) => per(m, 'today')], ['text kept', (m) => per(m, 'text-kept')], ['proposal', (m) => per(m, 'proposal')], ['microseconds: today', (m) => us(m, 'today')], ['text kept', (m) => us(m, 'text-kept')], ['proposal', (m) => us(m, 'proposal')], ['largest group (proposal)', (m) => m.proposal1.sizeMax], ['how runs ended, not ok (ending:reason, today)', (m) => JSON.stringify(m.today1.endings)], ['proposal', (m) => JSON.stringify(m.proposal1.endings)]];
    return table('Node', cols, mk(R.node)) + (R.chromium ? table('Chromium', cols.slice(0, 8), mk(R.chromium)) : '');
  },
};

SW.scale = {
  about: 'Sizes: 10 to 10,000 programs of the mix "village", 4 programs a node. Where one node stops fitting its second. Timed: the median block after one of warm-up (at 10,000: the second block of two, one run).',
  engines: ['node', 'chromium'],
  cases() {
    const out = [];
    const models = [['1 today', 'today', MIX.village], ['2 by geography', 'geo', MIX.village], ['3 the proposal', 'proposal', MIX.village], ['5b better', 'better', MIX.village], ['5d better, shared hubs by message', { base: 'better', batch: true, name: 'better+batch' }, advised(MIX.village)], ['5e better, a group holds at most 16', 'capped', MIX.village]];
    for (const [label, model, mix] of models.slice(0, 3)) out.push({ label: 'warm-up', params: { n: 200, S: 10, seed: 1, ...mix }, model, blocks: 4, tag: { n: 0 } });
    for (const n of QUICK ? [10, 100, 1000] : [10, 100, 1000, 10000]) for (const [label, model, mix] of models) out.push({ label, params: { n, S: 10, seed: 1, ...mix }, model, blocks: n >= 10000 ? 2 : 5, tag: { n } });
    return out;
  },
  report(R) {
    const cols = [['programs', (r) => r.tag.n], ['scheduler', 'label'], ['fuel a block', 'fuel'], ['ms a block', 'ms'], ['ns a unit', 'ns'], ['finding the groups, ms', 'bookMs'], ['groups', 'groups'], ['largest', 'sizeMax'], ['groups at once', 'parallel'], ['a node: median fuel', 'nodeMedian'], ['worst', 'nodeMax'], ['worst node: ms (fuel times ns)', (r) => +(r.nodeMax * r.ns / 1e6).toFixed(1)], ['of the second at the factor 10', (r) => pct(r.nodeMax * r.ns * 10 / 1e9)], ['fits', (r) => (r.nodeMax * r.ns * 10 / 1e9 <= 1 ? 'yes' : r.nodeMax * r.ns * 2 / 1e9 <= 1 ? 'by time only' : 'no')], ['a juror is handed at most', 'juryMax']];
    const live = (rows) => rows.filter((r) => r.label !== 'warm-up');
    return table('Node', cols, live(R.node)) + (R.chromium ? table('Chromium', cols, live(R.chromium)) : '');
  },
};

SW.nodes = {
  about: 'Programs a node owns, 1 to 100, at 1,000 programs of the mix "village" with its hubs by message (land = what a node owns). Node; fuel only.',
  engines: ['node'],
  cases() { const out = []; for (const per of [1, 4, 20, 100]) for (const [label, model] of [['2 by geography', 'geo'], ['3 the proposal', 'proposal'], ['5 better', { base: 'better', batch: true, name: 'better+batch' }]]) out.push({ label, params: { n: QUICK ? 200 : 1000, S: 10, seed: 1, ...advised(MIX.village), per, land: per }, model, blocks: 3, tag: { per } }); return out; },
  report(R) { return table('Node', [['programs a node', (r) => r.tag.per], ['scheduler', 'label'], ['nodes', (r) => Math.ceil(r.n / r.tag.per)], ['fuel a block', 'fuel'], ['groups', 'groups'], ['largest', 'sizeMax'], ['a node: median fuel', 'nodeMedian'], ['worst', 'nodeMax'], ['worst node, of the second at 10 (14 ns a unit)', (r) => pct(r.nodeMax * 14 * 10 / 1e9)]], R.node); },
};

const B = 40000; // a program's budget a block in the budget sweep: 10 turns of its ordinary programs spend 3,000 to 27,000
const BH = 150000; // and in the sweep of hostile programs, whose mix holds store and path work (up to 88,000 a block)
SW.budget = {
  about: `Over the budget. 40 programs that share nothing live, each with ${fmt(B)} fuel a block, and one more whose work does not fit: (a) every turn a little too much, (b) one turn larger than a block's budget. Then the same heavy program inside a group of 9 (it asked 8 others for live links and they accepted). Speed: turns had of turns due, over 12 blocks.`,
  engines: ['node'],
  cases() {
    const out = [], base = { n: 40, S: 10, seed: 1, shape: 'isolated', mix: { const: 2, arith: 2, list: 1, record: 1, text: 1, dec: 1, idle: 1 }, trig: { step: 1 } };
    const models = [['spent, carried over (the proposal)', { budget: B }], ['spent, not carried: a run that does not fit is cut and starts again', { carry: false, budget: B }], ['room for the whole share before a run begins, charged what it spent', { account: 'room', budget: B, calib: true }], ['the whole share reserved and charged (today)', { account: 'reserve', budget: B, calib: true }]];
    const cases = [['nobody over', {}], ['(a) every turn 5 % too much (4,200 a turn)', { hostile: { over: 930 } }], ['(a) every turn twice too much (8,000)', { hostile: { over: 1880 } }], ['(b) one turn of 2.5 budgets (100,000)', { hostile: { over: 24880 } }],
      ['in a group of 9: twice its own budget (8,000 a turn); the group\'s 9 budgets hold it', { hostile: { over: 1880, puller: 8 } }], ['in a group of 9: 12 budgets a block (48,000 a turn)', { hostile: { over: 11880, puller: 8 } }], ['in a group of 9: one turn of 2.5 of the group\'s budgets (900,000)', { hostile: { over: 224880, puller: 8 } }]];
    for (const [cn, cp] of cases) for (const [mn, m] of models) {
      const params = { ...base, ...cp };
      // in a group: the heavy program is the puller itself
      if (cp.hostile && cp.hostile.puller) params.hostile = { puller: cp.hostile.puller, pullerW: cp.hostile.over };
      const { calib, ...mm } = m;
      out.push({ label: mn, params, model: { name: mn, ...mm }, blocks: 12, warm: 0, calib: !!calib, tag: { c: cn } });
    }
    return out;
  },
  report(R) { return table('Node', [['case', (r) => r.tag.c], ['how the budget is counted', 'label'], ['fuel a block', 'fuel'], ['the heavy program: speed', (r) => pct(r.hostileSpeed)], ['the programs in its group', (r) => (r.sizeMax > 1 ? pct(r.victimSpeed) : '')], ['the slowest program of any other group', (r) => pct(r.slowestOther)], ['all programs, mean', (r) => pct(r.speed)], ['runs that did not end ok', (r) => JSON.stringify(r.endings)]], R.node); },
};

SW.hostile = {
  about: 'Hostile programs against 100 programs of the mix "village" (hubs by message), each program with a budget of 150,000 a block. Node; 10 blocks.',
  engines: ['node'],
  cases() {
    const out = [], base = { n: 100, S: 10, seed: 1, ...advised(MIX.village) }, better = { base: 'better', budget: BH };
    const add = (c, what, params, model, extra = {}) => out.push({ label: what, params: { ...base, ...params }, model: { name: what, ...better, ...model }, blocks: 10, warm: 0, tag: { c }, ...extra });
    add('nobody hostile', 'better', {}, {});
    add('pulls others in: asks 50 for a live link, then works 2.5 budgets a turn', 'they all accept', { hostile: { puller: 50, pullerW: 93600 } }, {});
    add('pulls others in: asks 50 for a live link, then works 2.5 budgets a turn', 'nobody accepts a stranger', { hostile: { puller: 50, pullerW: 93600 }, accept: false }, {});
    add('pulls others in: asks 50 for a live link, then works 2.5 budgets a turn', 'they accept; a group has at most 8 budgets', { hostile: { puller: 50, pullerW: 93600 } }, { cap: 8 * BH });
    add('pulls others in: asks 50 for a live link, then works 2.5 budgets a turn', 'they accept; a group holds at most 16 programs', { hostile: { puller: 50, pullerW: 93600 } }, { groupCap: 16, batch: true });
    for (const [w, m] of [['nothing done', {}], ['at most 4 of one sender applied a block', { quota: 4 }], ['the sender pays the applying', { senderPays: true }], ['one run for all of a block', { batch: true }], ['4 a sender a block, at most 64 waiting, the sender pays', { quota: 4, inboxCap: 64, senderPays: true }]]) add('floods: 40 messages a turn to one program', w, { hostile: { flood: 40 } }, m);
    add('dearest work: slices of a wide text sorted', 'better', { hostile: { dear: 8 } }, {});
    add('largest values: 36,000 characters kept, 400,000 carried by a call', 'better', { hostile: { big: true } }, {});
    add('3 nodes in 10 away', 'nothing done', { away: 0.3 }, {});
    add('3 nodes in 10 away', 'at most 64 waiting for a program', { away: 0.3 }, { inboxCap: 64 });
    return out;
  },
  report(R) { return table('Node', [['the hostile program', (r) => r.tag.c], ['the rule', 'label'], ['fuel a block', 'fuel'], ['ns a unit', 'ns'], ['largest group', 'sizeMax'], ['its speed', (r) => pct(r.hostileSpeed)], ['its group or victim', (r) => pct(r.victimSpeed)], ['slowest program outside its group', (r) => pct(r.slowestOther)], ['all, mean', (r) => pct(r.speed)], ['messages a block', 'sent'], ['waiting at the end', 'backlog'], ['characters', 'backlogChars'], ['dropped', 'dropped'], ['delay: mean', 'delayMean'], ['max', 'delayMax'], ['read age: max', 'ageMax'], ['worst node', 'nodeMax'], ['a juror is handed at most', 'juryMax'], ['not ok', (r) => JSON.stringify(r.endings)]], R.node); },
};

SW.improve = {
  about: 'Changes of the model, each measured on the interaction that hurts. Node; fuel and structure.',
  engines: ['node'],
  cases() {
    const out = [], n = QUICK ? 100 : 300, iso = { n, S: 10, seed: 1, shape: 'isolated', mix: { const: 1, arith: 1, record: 1 }, trig: { step: 1 }, act: 0.5 };
    const add = (part, c, what, params, model, extra = {}) => out.push({ label: what, params, model: typeof model === 'string' ? model : { name: what, ...model }, blocks: QUICK ? 3 : 5, tag: { part, c }, ...extra });
    // A. a program everyone uses
    const hub = (g) => ({ ...iso, globals: [{ role: 'hub', kind: 'const', users: 1, ...g }] });
    add('A', 'a clock or price list all use', 'read as the last block left it', hub({ type: 'read' }), 'proposal');
    add('A', 'a clock or price list all use', 'asked by a pure call: a live link', hub({ type: 'pure' }), 'proposal');
    add('A', 'a clock or price list all use', 'asked by a pure call, run on the last block\'s data', hub({ type: 'pure' }), 'pure-stale');
    add('A', 'a market all write to', 'a writing call, one count for all: a live link', hub({ type: 'write', shared: true, trig: 'call' }), 'proposal');
    add('A', 'a market all write to', 'a writing call into the caller\'s own slot: a live link', hub({ type: 'write', slot: true, trig: 'call' }), 'proposal');
    add('A', 'a market all write to', 'the same, the hub split by key', hub({ type: 'write', slot: true, trig: 'call' }), 'shard');
    add('A', 'a market all write to', 'split by key, but it keeps one count for all', hub({ type: 'write', slot: true, shared: true, trig: 'call' }), 'shard');
    add('A', 'a market all write to', 'by message, one run a message', hub({ type: 'msg', trig: 'call' }), 'proposal');
    add('A', 'a market all write to', 'by message, one run a block', hub({ type: 'msg', trig: 'call' }), { batch: true });
    // B. links that close by themselves: neighbours on a grid who call each other (writing) in 1 block of 20, 5 or 2
    for (const churn of [0.05, 0.2, 0.5]) for (const ttl of [1, 4, 16, 1000]) add('B', 'grid, a writing call wanted in ' + pct(churn) + ' of the blocks', ttl === 1000 ? 'a link never closes' : 'a link closes ' + (ttl - 1) + ' blocks after its last use', { ...iso, shape: 'grid', inter: { write: 1 }, churn, ttl, act: 1 }, 'proposal', { blocks: 24, warm: 16 });
    // C. messages batched: dense messages
    for (const d of [1, 8]) for (const b of [false, true]) add('C', 'every program sends to ' + d + ' others every other turn', b ? 'one run for all the messages of a block' : 'one run a message', { ...iso, shape: 'dense', deg: d, inter: { msg: 1 }, ...(d === 1 ? { shape: 'sparse' } : {}) }, { batch: b });
    // D. a ceiling that is a cost: cliques of k that call each other, a budget a program, a group has at most 8 budgets
    for (const k of [4, 16, 64]) for (const [w, m] of [['no ceiling: a group has its programs\' budgets', { budget: B }], ['a group has at most 8 budgets: it slows, nobody is refused', { budget: B, cap: 8 * B }]]) add('D', 'cliques of ' + k + ' with live links', w, { ...iso, n: 128, shape: 'clique', size: k, inter: { write: 1 }, act: 0.1 }, m, { blocks: 8, warm: 0 });
    // E. a group holds at most G programs; a writing call along a link that does not stand goes as a message
    for (const [sn, sp] of [['random, 2 writing calls a program', { shape: 'sparse', deg: 2 }], ['random, 8', { shape: 'dense', deg: 8 }], ['power law, 2', { shape: 'power', deg: 2 }]]) for (const g of [0, 4, 16, 64]) add('E', sn, g === 0 ? 'no ceiling' : 'a group holds at most ' + g, { ...iso, ...sp, inter: { write: 1 } }, { base: 'better', batch: true, groupCap: g });
    return out;
  },
  report(R) { return table('Node', [['', (r) => r.tag.part], ['the interaction', (r) => r.tag.c], ['the model', 'label'], ['fuel a block', 'fuel'], ['groups', 'groups'], ['largest', 'sizeMax'], ['groups at once', 'parallel'], ['worst node', 'nodeMax'], ['runs a block', 'runs'], ['read age', 'ageMean'], ['message delay', 'delayMean'], ['calls sent as messages', 'demoted'], ['speed, mean', (r) => pct(r.speed)], ['slowest', (r) => pct(r.slowest)], ['not ok', (r) => JSON.stringify(r.endings)], ['keys written by two groups', 'conflicts']], R.node); },
};

// ------------------------------------------------------------------ sweeps that are not populations under models
/** The chain's own bookkeeping as Era programs, in the real box: finding the groups, opening a link; against the work. */
async function book() {
  const box = await import(CHAIN + '/src/box.js');
  const g = box.compile(GROUPS_SOURCE, 4).program, l = box.compile(LINK_SOURCE, 4).program;
  const rows = [];
  for (const n of QUICK ? [100, 1000] : [100, 1000, 10000, 30000]) {
    const pop = population({ n, seed: 1, S: 10, ...MIX.village });
    for (const which of ['every interaction a link (by geography)', 'live links only (the proposal)', 'pure calls and split hubs out (better)']) {
      const e = [];
      for (let id = 0; id < pop.n; id++) for (const x of pop.edges[id]) { const live = x.type === 'write' || x.type === 'pure'; if (which[0] === 'e' || (which[0] === 'l' && live) || (which[0] === 'p' && x.type === 'write' && !pop.progs[x.to].slot)) e.push(id, x.to); }
      const t0 = performance.now();
      const r = box.run(g, JSON.stringify({ n: pop.n, e }), {});
      rows.push({ n: pop.n, which, links: e.length / 2, ending: r.name, fuel: r.fuel, ms: +(performance.now() - t0).toFixed(2), perProgram: +(r.fuel / pop.n).toFixed(1), groups: r.ending === 0 ? JSON.parse(r.result).groups : '' });
    }
  }
  const store = new box.MemoryStore();
  let lf = 0;
  for (let i = 0; i < 100; i++) lf = Math.max(lf, box.run(l, JSON.stringify({ a: 'p' + i, b: 'p' + (i + 1) }), { store, reach: { read: ['g/*', 'n/*'], write: ['g/*', 'n/*'] } }).fuel);
  // a message's own cost, and a turn's, from the mix village under `better`
  const bases = { today: CHAIN, live: ensure('live') };
  const [m1, m0] = await job({ bases, cases: [{ label: 'msg', params: { n: 200, S: 10, seed: 1, shape: 'sparse', deg: 1, inter: { msg: 1 }, mix: { const: 1 }, trig: { step: 1 }, act: 1 }, model: 'proposal', blocks: 4 }, { label: 'none', params: { n: 200, S: 10, seed: 1, shape: 'sparse', deg: 1, inter: { msg: 1 }, mix: { const: 1 }, trig: { step: 1 }, act: 0 }, model: 'proposal', blocks: 4 }] });
  const [v] = await job({ bases, cases: [{ label: 'village', params: { n: 1000, S: 10, seed: 1, ...advised(MIX.village) }, model: { base: 'better', batch: true }, blocks: 3 }] });
  const perMsg = Math.round((m1.fuel - m0.fuel) / m1.sent);
  let t = table('Finding the groups of a block as an Era program run in the real box (union and find over the links that stand), mix "village"', [['programs', 'n'], ['which links', 'which'], ['links', 'links'], ['ended', 'ending'], ['fuel', 'fuel'], ['fuel a program', 'perProgram'], ['groups found', 'groups'], ['ms (one run)', 'ms']], rows);
  t += `\nOne link opened, kept as a key (the groups kept between blocks, only the change paid): ${fmt(lf)} fuel (the worst of 100, measured).\n`;
  t += `A message: ${fmt(perMsg)} fuel more than no message (sent in a result, applied in a run of its own; measured on 200 programs that each send one a turn: ${fmt(m1.fuel)} against ${fmt(m0.fuel)} a block, ${fmt(m1.sent)} messages).\n`;
  t += `The mix "village" at 1,000 programs under "better": ${fmt(v.fuel)} fuel a block of work, ${fmt(v.links)} live links, ${fmt(v.groups)} groups, ${fmt(v.sent)} messages a block.\n`;
  const r1000 = rows.find((r) => r.n === 1003 && r.which[0] === 'p') || rows.find((r) => r.which[0] === 'p' && r.n > 500);
  if (r1000) t += `Finding its groups from nothing every block: ${fmt(r1000.fuel)} fuel, ${pct(r1000.fuel / v.fuel)} of the work, done by every node (derived). Kept between blocks: only the links that change.\n`;
  return { text: t, data: { rows, link: lf, perMsg, village: v } };
}

/** The box's real carry-over (the fuel study's `resume`) on the generated programs: each turn whole, and again in slices. */
async function resume() {
  const dir = ensure('resume'), box = await import(dir + '/src/box.js');
  const pop = population({ n: QUICK ? 24 : 60, seed: 1, S: 4, shape: 'clique', size: 4, inter: { read: 1, pure: 1, write: 1 }, act: 0.7, depth: 3, hostile: { dear: 2 } });
  const { plan, triggered } = await import('./lib/gen.js');
  const entries = pop.progs.map((p) => ({ program: box.compile(sourceOf(p.kind, p.shared), 4).program, reach: reachOf(false), owner: p.name }));
  const table_ = { resolve: (name) => entries[+name.slice(1)] || null };
  const rows = [];
  for (const q of [1, 7, 64, 1000, 4096]) {
    const A = new box.MemoryStore(), Bs = new box.MemoryStore();
    for (const [k, t] of pop.genesis) { A.put(k, t); Bs.put(k, t); }
    let runs = 0, same = 0, slices = 0, fuel = 0;
    for (let n = 0; n < (QUICK ? 3 : 6); n++) for (const p of pop.progs) {
      if (!triggered(pop, p.id, n)) continue;
      const pl = plan(pop, p.id, n, 0);
      const input = JSON.stringify({ me: p.name, w: p.kind === 'quad' ? 13 : p.kind === 'path' ? 2 : p.w, nk: p.nk, vs: p.vs, pub: p.pub, pl: pl.pl, att: false, ml: true, r: pl.r, c: pl.c, m: pl.m });
      const o = (store) => ({ store, reach: entries[p.id].reach, programs: table_, owner: p.name, name: p.name, entry: 'step' });
      const whole = box.run(entries[p.id].program, input, o(A));
      const h = box.start(entries[p.id].program, input, o(Bs));
      let r = h.step ? h.step(q) : h, s = 1;
      while (r.suspended) { r = h.step(q); s++; if (q === 1 && s > 3000000) break; }
      runs++; slices += s; fuel += whole.fuel;
      if (r.digest === whole.digest && r.fuel === whole.fuel && r.memory === whole.memory && r.ending === whole.ending) same++;
    }
    const d = (st) => box.sha256(st.pairs().map((x) => x[0] + '\n' + x[1]).join('\n')).slice(0, 12);
    rows.push({ q, runs, same, slices, fuel, a: d(A), b: d(Bs) });
  }
  return { text: table(`The box's carry-over on the generated programs (${pop.n} programs of every kind in cliques of 4 with reads, pure and writing calls 3 deep): each turn in one run, and again given its fuel a slice at a time`, [['slice, fuel', 'q'], ['runs', 'runs'], ['the same ending, fuel, memory, result and writes', 'same'], ['slices', 'slices'], ['fuel in all', 'fuel'], ['the store after: one run', 'a'], ['in slices', 'b']], rows), data: rows };
}
const SPECIAL = { book, resume };

// ------------------------------------------------------------------ main
async function main() {
  const names = arg('--sweep', '').split(',').filter(Boolean);
  if (flag('--list') || !names.length) { console.log('sweeps: ' + Object.keys(SW).concat(Object.keys(SPECIAL)).join(', ')); for (const k of Object.keys(SW)) console.log('  ' + k + ': ' + SW[k].about); return; }
  const want = arg('--engines', 'node,chromium').split(',');
  fs.mkdirSync(path.join(STUDY, 'results'), { recursive: true });
  const live = ensure('live');
  for (const name of names) {
    const t0 = Date.now();
    let text, data;
    const head = `# ${name}${QUICK ? ' (quick)' : ''}: node ${process.version}, ${os.cpus()[0].model.trim()}, load ${os.loadavg()[0].toFixed(2)}\n`;
    if (SPECIAL[name]) { const r = await SPECIAL[name](); text = head + r.text; data = r.data; }
    else {
      const sw = SW[name];
      if (!sw) throw new Error('no sweep ' + name);
      const cases = sw.cases(), R = {};
      if (want.includes('node')) { R.node = await job({ bases: { today: CHAIN, live }, cases }); R.node.forEach((r, i) => { r.tag = cases[i].tag || {}; }); }
      if (want.includes('chromium') && sw.engines.includes('chromium')) {
        await withChromium({}, async (call, version) => { R.chromium = await call('/study/programs/lib/job.js', 'job', { bases: { today: '', live: urlOf('live') }, cases }); R.version = version; });
        R.chromium.forEach((r, i) => { r.tag = cases[i].tag || {}; });
      }
      if (!R.node) R.node = R.chromium;
      text = head + sw.about + '\n' + (R.version ? 'Chromium ' + R.version + '\n' : '') + sw.report(R);
      data = R;
    }
    text += `\n(${((Date.now() - t0) / 1000).toFixed(0)} s)\n`;
    console.log(text);
    const f = path.join(STUDY, 'results', name + (QUICK ? '-quick' : ''));
    fs.writeFileSync(f + '.txt', text);
    if (flag('--json')) fs.writeFileSync(f + '.json', JSON.stringify(data));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
