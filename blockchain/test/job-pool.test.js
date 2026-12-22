// The threads the measurement scripts run their jobs on (job-pool.mjs), on the jobs of engines.mjs (engines-jobs.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runJobs, THREADS } from './job-pool.mjs';

const JOBS = new URL('./engines-jobs.mjs', import.meta.url);
const head = (name) => JSON.parse(fs.readFileSync(new URL(`./${name}-head.json`, import.meta.url), 'utf8')).hash;

test('values come in the jobs\' order whatever ends first, on fewer threads than jobs', async () => {
  const [review, signatures, upgrade, faber] = await runJobs(JOBS, [{ op: 'review' }, { op: 'signatures' }, { op: 'upgrade' }, { op: 'faber' }], { threads: 2 });
  assert.deepEqual([review.value.hash, signatures.value, upgrade.value.hash, faber.value.hash], [head('review'), [], head('upgrade'), head('faber')]);
  assert.ok(THREADS >= 1 && THREADS <= 8);
});

test('a job that fails is thrown, with what it said, and no thread is left; no job is no thread', async () => {
  await assert.rejects(runJobs(JOBS, [{ op: 'signatures' }, { op: 'no such scenario' }, { op: 'signatures' }], { threads: 2 }), /not a function/);
  await assert.rejects(runJobs(new URL('./no-such-jobs.mjs', import.meta.url), [{}]), /no-such-jobs/);
  assert.deepEqual(await runJobs(JOBS, []), []);
});
