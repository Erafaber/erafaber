// A thread of wire-ask.mjs `stamps`: the proof of work of one key (net/relay-work.js), searched whole.
import { serveJobs } from '../../../blockchain/test/job-pool.mjs';
import { solveWork } from '../../../net/relay-work.js';

serveJobs((job) => solveWork({ ...job, sliceMs: Infinity }));
