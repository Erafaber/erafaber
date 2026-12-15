// Everything the comparison runs in one engine: the attacks, the three market-trade programs,
// the Worker stack probe, the instance count and the speed measurement. The same module in Node
// and in a browser page; `load(name)` returns the text of a file of this folder, `worker()`
// resolves to the result of stack-worker.js.
import { ATTACKS } from './attacks/index.js';
import { tradeCases } from './trade/cases.js';
import { runCase } from './lib.js';
import { speed } from './speed.js';
import { instances } from './instances.js';

export async function suite({ load, worker, parts = ['attacks', 'trade', 'worker', 'instances', 'speed'], heavy = false, instanceCount = 300 }) {
  const out = {};
  if (parts.includes('attacks')) {
    out.attacks = [];
    for (const a of ATTACKS) for (const c of a.cases) { if (!!c.heavy === heavy) out.attacks.push({ attack: a.id, kind: a.kind, ...(await runCase(c, load)) }); }
  }
  if (heavy) return out;
  if (parts.includes('trade')) { out.trade = []; for (const c of tradeCases(load)) out.trade.push(await runCase(c)); }
  if (parts.includes('worker')) { try { out.worker = await worker(); } catch (e) { out.worker = { failed: String(e && e.message) }; } }
  if (parts.includes('instances')) out.instances = await instances(instanceCount, 20);
  if (parts.includes('speed')) out.speed = await speed(load);
  return out;
}
