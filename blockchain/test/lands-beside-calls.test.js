// All 23 tools and all commands, many times each, valid and not, in the game and on the chain (blockchain/CONTRACT.md, "Row 12c3"): what is taken and refused, the answers field by field, and the state both pages
// show, read anew and made of the messages alone. What is not the same must be a line of game/differences.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { FAULTS } from './lands-beside.js';
import { TOOLS } from '../game/tools.js';
import { COMMANDS } from '../../sim/commands.js';

const JOBS = new URL('./lands-beside-jobs.mjs', import.meta.url), jobs = (list) => runJobs(JOBS, list.map(([seed, more]) => ({ args: [seed, more], run: 'compared' })));

test('the same calls to both, in random order: the same answers and the same World (lines: angle, created, names, needs, regrows, rules, secret, seller, several, spot, target, twice, unknown)', async (t) => {
  const got = await jobs(Array.from({ length: 200 }, (_, i) => [i + 1, {}])), sum = (f) => got.reduce((n, r) => n + f(r), 0), lines = new Set(got.flatMap((r) => r.lines)); assert.deepEqual(got.filter((r) => r.bad.length).map((r) => [r.seed, r.bad[0]]), []);
  const kinds = new Map(); for (const r of got) for (const [k, [a, b]] of Object.entries(r.kinds)) kinds.set(k, [(kinds.get(k) || [0, 0])[0] + a, (kinds.get(k) || [0, 0])[1] + b]);
  assert.ok(sum((r) => r.parted) <= 10, 'few Worlds part at two ways as long'); t.diagnostic(`${sum((r) => r.parted)} parted at two ways as long; ${sum((r) => r.calls)} calls, ${sum((r) => r.turns)} turns of three lands; taken/refused: ${[...kinds].sort().map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}`);
  for (const name of [...TOOLS.map((x) => x.name), ...Object.keys(COMMANDS).map((c) => '/' + c), '/join']) { const [a = 0, b = 0] = kinds.get(name) || []; assert.ok(a + b >= 40, `${name} is asked often: ${a + b}`); if (!['/dismiss', 'place_blueprint'].includes(name)) assert.ok(a >= 5, `${name} is taken: ${a}`); }
  for (const id of ['angle', 'created', 'names', 'needs', 'regrows', 'rules', 'secret', 'seller', 'several', 'spot', 'target', 'twice', 'unknown']) assert.ok(lines.has(id), `a case shows the line "${id}"`);
});

test('faults put in on purpose are found', async () => {
  for (const fault of Object.keys(FAULTS)) { const got = await jobs(Array.from({ length: 16 }, (_, i) => [i + 1, { fault }])); assert.ok(got.some((r) => r.bad.length), fault); }
});
