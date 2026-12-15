// Runs the host-stack probe of attacks/07-host-stack.js inside a Worker (a browser Worker, or a
// Node worker thread) and posts the result: a Worker's stack is not the page's stack.
import { probe } from './attacks/07-host-stack.js';
let result;
try { result = probe(); } catch (e) { result = { failed: String(e && e.message) }; }
if (typeof self !== 'undefined' && typeof self.postMessage === 'function') self.postMessage(result);
else (await import('node:worker_threads')).parentPort.postMessage(result);
