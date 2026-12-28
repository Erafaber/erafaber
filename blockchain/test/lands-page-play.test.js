// Worlds played at random by several seats (blockchain/CONTRACT.md, "Row 12c3"): they claim, build, trade, raid, change names, stay away and come back; orders are lost, late and dropped, blocks missed, branches
// left. At every block: each call answered once, every message of its shape, and the page made of the messages alone the same as the state read anew (lands-seat.js Table). A fixed sample of what is searched wide by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const JOBS = new URL('./lands-beside-jobs.mjs', import.meta.url), TROUBLE = { away: 1, branch: 3, drop: 2, late: 8, lose: 2, miss: 2 };
const plays = (from, n, more) => runJobs(JOBS, Array.from({ length: n }, (_, i) => ({ args: [from + i, more], run: 'played' }))), sum = (got, k) => got.reduce((n, r) => n + r[k], 0);

for (const [name, from, more] of [['all goes well', 1000, {}], ['orders lost, late and dropped, blocks missed, branches left, players away', 2000, { trouble: TROUBLE }]]) test(`forty Worlds in which ${name}`, async (t) => {
  const got = await plays(from, 40, more); assert.deepEqual(got.filter((r) => r.error), []); t.diagnostic(`${sum(got, 'blocks')} blocks, ${sum(got, 'branches')} branches, ${sum(got, 'calls')} calls: ${sum(got, 'ok')} taken, ${sum(got, 'errors')} refused`);
  assert.equal(sum(got, 'answers'), sum(got, 'calls')); assert.ok(sum(got, 'ok') > 500 && sum(got, 'errors') > 200); if (more.trouble) assert.ok(sum(got, 'branches') > 20);
});
