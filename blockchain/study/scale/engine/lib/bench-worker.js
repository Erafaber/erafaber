// A measurement in a browser's worker of its own (run.mjs): {task, args} in, the answer out, or {failed}.
import { TASKS } from './tasks.js';
self.onmessage = async (e) => {
  try { self.postMessage({ ok: await TASKS[e.data.task](e.data.args) }); } catch (err) { self.postMessage({ failed: String(err && err.stack || err) }); }
};
