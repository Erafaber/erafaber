// People without a page in a shared World, some to a thread (shared-measure.mjs): each comes, claims a land and keeps its settlers gathering. A worker thread: workerData {bits, build, from: how many come before these, names, pin, url}, one every 4 s; it posts {name, plot} when one has a land, and answers {ask: 'stats'} with what each says of itself.
import { parentPort, workerData } from 'node:worker_threads';
import { worldData } from '../tab/data.mjs';
import { LivePage, sleep, until } from './shared-live.js';

const { bits, build, from, names, pin, url } = workerData, data = worldData(build), pages = [];
/** All its settlers dig or pick, each at the nearest thing that is left. */
async function work(p) {
  const r = await p.tool('get_land', {}); if (!r.ok) return; const { nodes, units } = r.result, left = nodes.filter((n) => n.type !== 'pond' && n.amount > 0);
  for (const [i, u] of units.filter((x) => x.kind === 'settler' && (x.order === null || x.order === undefined || x.order.type !== 'gather')).entries()) { const n = left[i % Math.max(1, left.length)]; if (n !== undefined) await p.tool('order_units', { order: { node_id: n.id, type: 'gather' }, unit_ids: [u.id] }); }
}
parentPort.on('message', (m) => { if (m.ask === 'stats') parentPort.postMessage({ stats: pages.map((p) => ({ height: p.info.height, name: p.name, ...p.world.stats(), told: p.told, lines: p.lines.slice(-3) })) }); });
await Promise.all(names.map(async (name, i) => {
  await sleep((from + i) * 4000); const p = await LivePage.make({ bits, data, name, pin, url }); pages.push(p); await p.open(); await until('a land for ' + name, () => p.plot !== null, 300000); parentPort.postMessage({ name, plot: p.plot });
  for (;;) { try { await work(p); } catch (e) { parentPort.postMessage({ error: name + ': ' + e.message }); } await sleep(15000 + Math.random() * 5000); }
}));
