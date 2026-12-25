// A thread's work for the lands-build*.test.js: runs of lands-build.js that do not depend on each other.
import { serveJobs } from './job-pool.mjs';
import * as build from './lands-build.js';

serveJobs(({ run, args }) => build[run](...args));
