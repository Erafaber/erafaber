// A thread's work for the lands-beside*.test.js and lands-page-play.test.js: Worlds that do not depend on each other.
import { serveJobs } from './job-pool.mjs';
import * as beside from './lands-beside.js';
import * as seat from './lands-seat.js';

serveJobs(({ run, args }) => ({ ...beside, ...seat })[run](...args));
