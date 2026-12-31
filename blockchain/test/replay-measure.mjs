// node blockchain/test/replay-measure.mjs [--kinds work,busy | --from FILE,FILE] [--engines node,chromium] [--code DIR,DIR] [--lands 24] [--blocks 40] [--passes 3] [--quick]
// How long a node takes to run a block somebody else wrote, as a page and the relay do all the time (blockchain/CONTRACT.md, row 12d): blocks of a World of lands that play, replayed on a node opened from a copy of it, in Node and in a worker of
// the cached Chromium (nothing is downloaded). Says ms a block (median, mean, worst), whether the head is the one that was written down, and the heap with that node in it once its garbage is collected.
//   --kinds   the Worlds made for it, side by side, before anything is timed (shelf-world.mjs: 'work' takes 20 s, 'busy' 85; work alone when absent); --from takes them from files that shelf-world.mjs --out wrote, and replays all their blocks
//   --code    other trees to measure on the same blocks, taking turns with this one: a folder that holds blockchain/ (the commit before a change, say); the bound of row 12d is this tree's median against the first of them
//   --quick   12 blocks of work, one pass and Node alone
// The first pass of a node is said apart: an engine compiles during it. Every pass is a node of its own, with nothing kept from the one before. One node runs at a time and nothing beside it. Fails if a head differs.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const own = fileURLToPath(import.meta.url), HERE = path.resolve(path.dirname(own), '../..'), has = (n) => process.argv.includes(n), arg = (n, d) => (has(n) ? process.argv[process.argv.indexOf(n) + 1] : d);

/** One pass, in whatever engine: `at` is where the modules of blockchain/src are. The node is given back too, so that it is still there when the heap is asked. */
async function replay(at, w) {
  const { Node } = await import(at + 'node.js'), values = await import(at + 'values.js'); values.forgetReadings?.();
  const node = await Node.create({ genesis: w.genesis }), c = await node.copyOf({ block: w.copy.block, marks: [], state: w.copy.state }); if (!c.ok) throw new Error('the copy: ' + JSON.stringify(c).slice(0, 200));
  await node.takeCopy(c); await node.settle({ hash: c.hash, height: c.height }); const ms = [];
  for (const t of w.texts) { const from = performance.now(), r = await node.receive(t); ms.push(performance.now() - from); if (!r.ok) throw new Error('a block: ' + JSON.stringify(r).slice(0, 200)); }
  return { ms, node, same: node.head.hash === w.head.hash && node.head.state === w.head.state };
}

if (has('--one')) { // a pass in a process of its own: --one FILE CODE PASSES
  const [file, code, passes] = process.argv.slice(process.argv.indexOf('--one') + 1), w = JSON.parse(fs.readFileSync(file, 'utf8')), out = []; let last = null;
  for (let i = 0; i < Number(passes); i++) { last = null; last = await replay(pathToFileURL(code).href + '/blockchain/src/', w); out.push({ ms: last.ms, same: last.same }); }
  globalThis.gc(); globalThis.gc(); console.log(JSON.stringify({ heap: process.memoryUsage().heapUsed, height: last.node.head.height, passes: out })); process.exit(0);
}

const quick = has('--quick'), engines = arg('--engines', quick ? 'node' : 'node,chromium').split(','), passes = Number(arg('--passes', quick ? 1 : 3)), blocks = Number(arg('--blocks', quick ? 12 : 40)), codes = [...(has('--code') ? arg('--code').split(',').map((d) => path.resolve(d)) : []), HERE];
const child = (args) => new Promise((done, no) => execFile(process.execPath, args, { maxBuffer: 1 << 28 }, (e, out, err) => (e ? no(new Error(err || e.message)) : done(out)))), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-replay-'));
const mid = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1], mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, one = (x) => x.toFixed(1);
let browser = null, server = null, failed = false;
try {
  const from = performance.now(), worlds = has('--from') ? arg('--from').split(',').map((f) => [path.basename(path.dirname(path.resolve(f))) + '/' + path.basename(f), path.resolve(f)]) : await Promise.all(arg('--kinds', 'work').split(',').map(async (kind) => { const file = path.join(tmp, kind + '.json'); await child([path.join(HERE, 'blockchain/test/shelf-world.mjs'), '--blocks', String(blocks), '--kind', kind, '--lands', arg('--lands', '24'), '--out', file]); return [kind, file]; }));
  if (!has('--from')) console.log(`the Worlds were made in ${((performance.now() - from) / 1000).toFixed(0)} s`);
  const runs = {};
  if (engines.includes('node')) runs['node ' + process.version] = async (file, code) => JSON.parse(await child(['--expose-gc', own, '--one', file, code, String(passes)]));
  if (engines.includes('chromium')) {
    const WORKER = `${replay}\nlet last = null;\nonmessage = async ({ data: { at, passes, world } }) => { try { const w = await (await fetch(world)).json(), out = []; for (let i = 0; i < passes; i++) { last = null; last = await replay(location.origin + at, w); out.push({ ms: last.ms, same: last.same }); } postMessage({ height: last.node.head.height, passes: out }); } catch (e) { postMessage({ failed: String(e.stack || e) }); } };`;
    server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), say = (type, x) => { res.writeHead(200, { 'content-type': type }); res.end(x); }, m = /^\/code(\d+)\/([a-z0-9-]+\.js)$/.exec(p), w = /^\/world(\d+)$/.exec(p);
      if (p === '/') say('text/html', '<!doctype html><title>replay</title>'); else if (p === '/worker.js') say('text/javascript', WORKER); else if (w !== null && worlds[w[1]]) say('application/json', fs.readFileSync(worlds[w[1]][1])); else if (m !== null && codes[m[1]] && fs.existsSync(path.join(codes[m[1]], 'blockchain/src', m[2]))) say('text/javascript', fs.readFileSync(path.join(codes[m[1]], 'blockchain/src', m[2]))); else { res.writeHead(404); res.end(); }
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done)); const base = `http://127.0.0.1:${server.address().port}`, { chromium } = await import('playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright');
    const tries = [process.env.ERAFABER_CHROMIUM, ...(fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => path.join(cache, d, 'chrome-linux64/chrome')) : [])].filter((x) => x && fs.existsSync(x)); let last = null;
    for (const executablePath of [...tries, undefined]) { try { browser = await chromium.launch({ executablePath, headless: true }); break; } catch (e) { last = e; } } if (browser === null) throw last;
    runs['chromium ' + browser.version()] = async (file, code) => {
      const page = await browser.newPage(); page.setDefaultTimeout(600000);
      try {
        await page.goto(base + '/'); const r = await page.evaluate((m) => new Promise((done) => { const w = window.w = new Worker('/worker.js', { type: 'module' }); w.onmessage = (e) => done(e.data); w.onerror = (e) => done({ failed: 'worker: ' + e.message }); w.postMessage(m); }), { at: `/code${codes.indexOf(code)}/`, passes, world: '/world' + worlds.findIndex(([, f]) => f === file) }); if (r.failed) throw new Error(r.failed);
        const cdp = await browser.newBrowserCDPSession(), { targetId } = (await cdp.send('Target.getTargets')).targetInfos.find((x) => x.url === base + '/worker.js'), { sessionId } = await cdp.send('Target.attachToTarget', { flatten: false, targetId });
        const ask = (id, method) => new Promise((done) => { cdp.on('Target.receivedMessageFromTarget', (e) => { const m = JSON.parse(e.message); if (e.sessionId === sessionId && m.id === id) done(m.result); }); cdp.send('Target.sendMessageToTarget', { message: JSON.stringify({ id, method, params: {} }), sessionId }).catch(() => done(null)); });
        await ask(1, 'HeapProfiler.collectGarbage'); return { ...r, heap: (await ask(2, 'Runtime.getHeapUsage'))?.usedSize ?? 0 };
      } finally { await page.close(); }
    };
  }
  for (const [kind, file] of worlds) for (const [engine, go] of Object.entries(runs)) {
    const medians = [];
    for (const code of codes) {
      const r = await go(file, code), rest = (r.passes.length > 1 ? r.passes.slice(1) : r.passes).flatMap((p) => p.ms), same = r.passes.every((p) => p.same); medians.push(mid(rest)); if (!same) failed = true;
      console.log(`${kind}, ${engine}${codes.length > 1 ? ', ' + (code === HERE ? 'this tree' : code) : ''}: ${r.passes[0].ms.length} blocks to ${r.height}, ms a block: median ${one(mid(rest))}, mean ${one(mean(rest))}, worst ${one(Math.max(...rest))}; the first pass ${one(mid(r.passes[0].ms))}, ${one(mean(r.passes[0].ms))}, ${one(Math.max(...r.passes[0].ms))}; ${same ? 'the recorded head' : 'ANOTHER HEAD'}; heap ${one(r.heap / 1048576)} MB`);
    }
    if (codes.length > 1) console.log(`  ${(medians[0] / medians.at(-1)).toFixed(2)} times faster than ${codes[0]}`);
  }
} catch (e) { failed = true; console.log('stopped: ' + e.stack); } finally { await browser?.close(); server?.close(); fs.rmSync(tmp, { force: true, recursive: true }); }
process.exitCode = failed ? 1 : 0;
