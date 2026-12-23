// A thread's work for measure-lands.mjs --quick: a case's fuel, bytes and state, the same under any load; its times are not used. {foes, n, walled}: a
// siege; {messages: true}: a message by its effects (lands-war-cases.mjs).
import { serveJobs } from '../test/job-pool.mjs';
import { landsCase } from './lands-core.js';
import { messageCases, siegeCase } from './lands-war-cases.mjs';

serveJobs((c) => (c.messages ? messageCases() : c.foes ? siegeCase(c) : landsCase(c)));
