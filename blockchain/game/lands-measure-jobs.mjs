// A thread's work for measure-lands.mjs --quick: a case's fuel, bytes and state, the same under any load; its times are not used.
import { serveJobs } from '../test/job-pool.mjs';
import { landsCase } from './lands-core.js';

serveJobs((c) => landsCase(c));
