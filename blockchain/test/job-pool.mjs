// Jobs that do not depend on each other, run at the same time on worker threads of Node: for the measurement scripts
// (test/engines.mjs, game/measure-lands.mjs), whose fuel, endings and digests are the same under any load. What is timed is
// never given to it: with other threads busy a block's time measured half as long again.
//
//   main thread:  const values = await runJobs(new URL('./x-jobs.mjs', import.meta.url), jobs, {threads})
//                 the jobs' values in the jobs' order; the first job that fails stops every thread and is thrown
//   x-jobs.mjs:   serveJobs(async (job) => value)
// Jobs and values are copied between threads (structured clone). Jobs start in their order: the longest first.
import os from 'node:os';
import { Worker, parentPort } from 'node:worker_threads';

/** Half the machine's cores as the system counts them, 8 at the most: the verification suite may run beside them. */
export const THREADS = Math.max(1, Math.min(8, os.availableParallelism() >> 1));

export async function runJobs(file, jobs, { threads = THREADS } = {}) {
  const values = new Array(jobs.length), workers = [];
  let next = 0;
  const thread = () => new Promise((resolve, reject) => {
    const w = new Worker(file);
    workers.push(w);
    const give = () => { if (next >= jobs.length) { resolve(); return; } const i = next++; w.postMessage({ i, job: jobs[i] }); };
    w.on('message', (m) => { if (m.error !== undefined) reject(new Error(m.error)); else { values[m.i] = m.value; give(); } });
    w.on('error', reject);
    w.on('exit', (code) => reject(new Error(`a thread of ${file} stopped (exit ${code}) before its job ended`))); // after resolve: no effect
    give();
  });
  try { await Promise.all(Array.from({ length: Math.min(threads, jobs.length) }, thread)); } finally { await Promise.all(workers.map((w) => w.terminate())); }
  return values;
}

export function serveJobs(run) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, value: await run(job) }); } catch (e) { parentPort.postMessage({ i, error: String((e && e.stack) || e) }); }
  });
}
