// The part of scenarios/chain-terrain.mjs about a block computed faster (delivery "chain-faster", blockchain/CONTRACT.md row 12d): what a stored text reads as is kept, and SHA-256 does less work, and the World is the same bit for bit. The site is built
// for the World that cloud/world.json pins (blockchain/tab/site.mjs) and served with its own headers; Chromium's workers run lib/chain-faster-probe.mjs on that site's own modules, a worker for each World and one for the rest, and Node's threads the same on
// blockchain/. What is right does not come from the box: the heads are those the writer of the blocks wrote, the sums node:crypto's, the values worked out in the probe's file by hand.
//   faster(r, {chromium})   adds its checks to the report; chromium: false leaves the browser out. No time is measured (blockchain/test/replay-measure.mjs does)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { pageOf } from '../../../blockchain/tab/serve.mjs';
import { buildSite } from '../../../blockchain/tab/site.mjs';
import { stable } from './check.mjs';
import { launch } from './chain-chromium.mjs';
import { CHANGED, DEEP, PROGRAMS, STORE, SUMS, bytes, throwsOf } from './chain-faster-probe.mjs';

const LIB = path.dirname(fileURLToPath(import.meta.url)), PIN = path.resolve(LIB, '../../../cloud/world.json');
// thresholds
const WORLDS = { busy: { blocks: 40, kind: 'busy', lands: 6 }, work: { blocks: 40, kind: 'work', lands: 8 } }; // several lands that play; busy: they build, trade and raid
const PART_MS = 60000;   // a thread's or a worker's part, at most
const WARM = 100;        // texts kept when the blocks are replayed on what was kept, at least
const ORDERS = 100;      // of players in each World, at least
const BUDGETS = 200;     // budgets of fuel each program is run on, at least

const short = (e) => String(e).split('\n').slice(0, 3).join(' | '), node = (t) => createHash('sha256').update(t, 'latin1').digest('hex');
const inThread = (workerData) => new Promise((resolve) => {
  const w = new NodeWorker(new URL('./chain-faster-node.mjs', import.meta.url), { workerData }), done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); }, timer = setTimeout(() => done({ error: `no answer within ${PART_MS} ms`, ok: false }), PART_MS);
  w.once('message', done); w.once('error', (e) => done({ error: String((e && e.stack) || e), ok: false })); w.once('exit', (code) => done({ error: `the thread ended (${code}) without an answer`, ok: false }));
});
/** In the page: a module worker of its own given `message`. */
const pageWorker = ({ message, ms }) => new Promise((resolve) => {
  const w = new Worker('/verify/chain-faster-worker.mjs', { type: 'module' }), done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); }, timer = setTimeout(() => done({ error: `no answer within ${ms} ms`, ok: false }), ms);
  w.onmessage = (e) => done(e.data); w.onerror = (e) => done({ error: 'worker error: ' + (e.message || 'unknown'), ok: false }); w.postMessage(message);
});

/** What was found in one engine, beside what is right. */
function judge(r, engine, { rest, worlds }, made, pin) {
  for (const [kind, got] of Object.entries(worlds)) {
    const at = `${engine}, blocks of ${WORLDS[kind].lands} lands (${kind})`; if (!got.ok) { r.ok(`${at}: replayed to the end`, false, short(got.error)); continue; } const { heads, kept, thrown } = got.found, want = made[kind].heads;
    for (const [way, what] of [['fresh', 'nothing read before'], ['warm', 'on what the first time kept'], ['thrown', 'all that is kept thrown out again and again']]) { const wrong = want.flatMap((h, i) => (heads[way][i] === h ? [] : [i + 1])); r.ok(`${at}, ${what}: the writer's head and state digest at each of ${want.length} blocks`, wrong.length === 0 && heads[way].length === want.length, { wrong }); }
    r.equal(`${at}: texts kept before the first time`, kept.fresh, 0); r.atLeast(`${at}: ... before the second`, kept.warm, WARM); r.equal(`${at}: times all was thrown out`, thrown, throwsOf(want.length));
  }
  if (!rest.ok) { r.ok(`${engine}: values, sums and the genesis to the end`, false, short(rest.error)); return; }
  const { begins, sums, values } = rest.found, last = { list: ['theirs', { in: [{ a: 1, b: [2, 3] }, [], 4], z: null }, 'mine'], n: 7, who: 'x' }, right = { changed: [CHANGED, DEEP, DEEP], passed: [DEEP, last, DEEP], written: [9, 2, 10, CHANGED, DEEP] }, held = stable(['rec', 'same', 'thing'].map((k) => JSON.parse(STORE[k])));
  r.ok(`${engine}: the large values throw out all that was kept`, values.thrown);
  for (const name of Object.keys(PROGRAMS)) {
    const { fresh, thrown, warm } = values.runs[name], b = values.budgets[name];
    r.equal(`${engine}, a program that changes what it read, deeply (${name}): what it sees`, fresh.result === '' ? fresh.text : JSON.parse(fresh.result), right[name]); r.ok(`${engine}, ${name}: run again, and again after all was thrown out: the same result, fuel, memory, writes and digest`, stable(warm) === stable(fresh) && stable(thrown) === stable(fresh), { fresh, thrown, warm });
    r.ok(`${engine}, ${name}: what another program reads after it is what the store holds`, values.after[name] !== '' && stable(JSON.parse(values.after[name])) === held, values.after[name]);
    r.ok(`${engine}, ${name}: on every budget of fuel (${b.of}, at least ${BUDGETS}; it runs out and it ends) the same whether the texts were read before or not`, b.of >= BUDGETS && b.kinds >= 2 && b.other.length === 0, b);
  }
  r.equal(`${engine}: SHA-256 of ${SUMS.length} lengths (55, 56, 63, 64, 65, 119, 120 and a million among them) that is not node:crypto's`, SUMS.filter((n) => sums.whole[n] !== node(bytes(n))), []); r.equal(`${engine}: splits between head and text that give another`, sums.splits, []); r.equal(`${engine}: texts with a character above 255 refused, of 6`, sums.refused, 6);
  r.equal(`${engine}: the sums of the digest tree`, sums.tree, { list: node(sums.treeOf.join('')), one: node(sums.treeOf[0]), pair: node(sums.treeOf[0]) + node(sums.treeOf.join('')), pairSum: node(node(sums.treeOf[0]) + node(sums.treeOf.join(''))) });
  r.equal(`${engine}: the genesis these programs give, that of cloud/world.json, and none for another seed`, begins, { genesis: pin.genesis, made: pin.genesis, otherIsNot: true });
}

export async function faster(r, { chromium }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-faster-')), site = path.join(dir, 'site'), kinds = Object.keys(WORLDS), ms = {}, from = performance.now(); let browser = null, server = null;
  try {
    const pin = JSON.parse(fs.readFileSync(PIN, 'utf8')); await buildSite({ out: site, pin }); fs.mkdirSync(path.join(site, 'verify'));
    for (const f of ['chain-faster-probe.mjs', 'chain-faster-worker.mjs']) fs.copyFileSync(path.join(LIB, f), path.join(site, 'verify', f)); fs.writeFileSync(path.join(site, 'verify/page.html'), '<!doctype html><meta charset="utf-8"><title>chain-faster</title><link rel="icon" href="data:,">');
    const file = (k) => path.join(site, `verify/${k}.json`), started = chromium ? import('playwright-core').then((pw) => launch(pw.chromium)) : null; started?.catch(() => {}); const restInNode = inThread({ pin });
    const written = await Promise.all(kinds.map((k) => inThread({ file: file(k), make: WORLDS[k] }))); ms.written = Math.round(performance.now() - from); if (started) browser = (await started).browser;
    const bad = written.find((x) => !x.ok); if (bad) { r.ok('Node writes the Worlds down', false, short(bad.error)); judge(r, 'Node', { rest: await restInNode, worlds: {} }, {}, pin); return; }
    const made = Object.fromEntries(kinds.map((k, i) => [k, written[i].found])); r.atLeast('orders of players in each World', Math.min(...kinds.map((k) => made[k].orders)), ORDERS);
    const all = async (ask) => { const [rest, ...worlds] = await Promise.all([ask(null), ...kinds.map(ask)]); return { rest, worlds: Object.fromEntries(kinds.map((k, i) => [k, worlds[i]])) }; };
    const inChromium = async () => {
      server = http.createServer(pageOf(site)); await new Promise((done) => { server.listen(0, '127.0.0.1', done); }); const page = await browser.newPage(), errors = []; page.setDefaultTimeout(PART_MS + 10000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      const answer = await page.goto(`http://127.0.0.1:${server.address().port}/verify/page.html`), policy = answer.headers()['content-security-policy'] ?? ''; return { errors, found: await all((k) => page.evaluate(pageWorker, { message: k === null ? { pin } : { world: `/verify/${k}.json` }, ms: PART_MS })), policy };
    };
    const [here, there] = await Promise.all([all((k) => (k === null ? restInNode : inThread({ file: file(k) }))), chromium ? inChromium() : null]); judge(r, 'Node', here, made, pin);
    if (there !== null) {
      judge(r, 'Chromium', there.found, made, pin); const [a, b] = [here.rest, there.found.rest];
      if (a.ok && b.ok) r.ok('Chromium: the same programs give Node\'s result, fuel, memory, writes and digest, run whole and on every budget', stable([a.found.values.runs, a.found.values.budgets]) === stable([b.found.values.runs, b.found.values.budgets]), { Chromium: b.found.values.budgets, Node: a.found.values.budgets });
      r.ok('Chromium: on the site\'s own files under the site\'s own policy, with no error', /script-src 'self'/.test(there.policy) && !/unsafe-eval/.test(there.policy) && there.errors.length === 0, { errors: there.errors, policy: there.policy });
    }
    const times = (x) => ({ rest: x.rest.found?.ms, ...Object.fromEntries(kinds.map((k) => [k, x.worlds[k].found?.ms])) }); Object.assign(ms, { node: times(here), ...(there ? { chromium: times(there.found) } : {}) });
    r.metric('faster', { budgets: here.rest.found && Object.fromEntries(Object.entries(here.rest.found.values.budgets).map(([k, b]) => [k, b.of])), from: kinds.map((k) => made[k].from), kept: kinds.map((k) => here.worlds[k].found?.kept.warm), ms, orders: kinds.map((k) => made[k].orders) });
  } catch (e) { r.ok('a block computed faster: played to its end', false, short(e?.stack || e)); } finally {
    await browser?.close().catch(() => {}); if (server) { server.closeAllConnections(); await new Promise((done) => { server.close(done); }); } fs.rmSync(dir, { force: true, recursive: true });
  }
}
