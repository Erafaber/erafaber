// (determinism) The World is the same wherever it is played: twenty minutes of seven players on a real node of the chain, every order and block signed (lib/rules-det-play.mjs says what they do), and after every block the
// digest of the whole state, the answers of its orders and all that every page is told, compared between:
//   two runs in Node; one in which the node ends three times, once with shots in flight, and another goes on from what it stored; one in Chromium's worker, on the same files as they are served
//   and a node in Node that opens what Chromium's had stored in the middle of the play, and takes the blocks after it
// Where two runs part, both are played again up to there and the first block, key and place in it are named (`parting`); that this finds a difference is tried on one: a goal of one unit, 0.0001 off.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJobs } from '../../../blockchain/test/job-pool.mjs';
import { LAND } from '../../../blockchain/game/lands.js';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { detInputs } from '../lib/rules-det-input.mjs';
import { NUDGE_AT, SAVE_AT, SECONDS, parted } from '../lib/rules-det-play.mjs';

export const name = 'determinism';
export const description = 'Same World and orders: the same state, block by block, in two runs, on a node started again, and in Chromium';

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../lib'), BOX = path.resolve(LIB, '../../../blockchain'), JOB = new URL('../lib/rules-det-job.mjs', import.meta.url);
const PLAY_MS = 120000;   // a play in Chromium, at most
const SERVED = /^\/(src\/[A-Za-z0-9._/-]+\.(js|json)|game\/[a-z-]+\.js)$/, OWN = ['rules-det-play.mjs', 'rules-det-worker.mjs'];

/** The first block at which two runs are not the same, or null. what: 1 the state, 2 what was answered and told. */
function firstApart(a, b, what = [1, 2]) { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i]?.[0] !== b[i]?.[0] || what.some((k) => a[i][k] !== b[i][k])) return (a[i] ?? b[i])[0]; return null; }
/** Both are played again up to that block: which keys of the state are not the same there, the first place in the first of them, and whether the block before it was the same. runs: options -> a play. */
async function parting(runs, height) {
  const at = { capture: [height - 1, height], until: height }, [a, b] = await Promise.all(runs.map((run) => run(at))), before = parted(a.captures[height - 1] ?? [], b.captures[height - 1] ?? []);
  return { height, before: before === null, ...(parted(a.captures[height] ?? [], b.captures[height] ?? []) ?? { keys: [], only: 'what is answered or told' }) };
}

/** A page of Chromium in which plays run: {run(options), errors, refused, version, close()}. */
async function inChromium(inputs) {
  const refused = [], errors = [], body = JSON.stringify(inputs), srv = http.createServer((req, res) => {
    const at = decodeURIComponent(new URL(req.url, 'http://x').pathname), send = (type, text) => { res.writeHead(200, { 'cache-control': 'no-store', 'content-type': type }); res.end(text); }, file = path.join(BOX, at);
    if (at === '/') send('text/html', '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>determinism</title>'); else if (at === '/inputs.json') send('application/json', body); else if (OWN.includes(at.slice(1))) send('text/javascript', fs.readFileSync(path.join(LIB, at.slice(1))));
    else if (SERVED.test(at) && !at.includes('..') && fs.existsSync(file)) send(at.endsWith('.json') ? 'application/json' : 'text/javascript', fs.readFileSync(file)); else { refused.push(at); res.writeHead(404); res.end(); }
  });
  await new Promise((done) => { srv.listen(0, '127.0.0.1', done); }); let browser = null; const close = async () => { await browser?.close().catch(() => {}); srv.closeAllConnections(); await new Promise((done) => { srv.close(done); }); };
  try {
    browser = (await launch((await import('playwright-core')).chromium)).browser; const page = await browser.newPage(); page.setDefaultTimeout(PLAY_MS + 10000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    const run = async (options) => {
      const x = await page.evaluate(([options, ms]) => new Promise((done) => { const w = new Worker('/rules-det-worker.mjs', { type: 'module' }), end = (v) => { clearTimeout(t); w.terminate(); done(v); }, t = setTimeout(() => end({ error: `no answer in ${ms} ms`, ok: false }), ms); w.onmessage = (e) => end(e.data); w.onerror = (e) => end({ error: 'worker: ' + e.message, ok: false }); w.postMessage(options); }), [options, PLAY_MS]);
      if (!x.ok) throw new Error(x.error); return x.played;
    };
    return { close, errors, refused, run, version: browser.version() };
  } catch (e) { await close(); throw e; }
}

export async function run(ctx) {
  const r = new Report(), inputs = detInputs(), node = async (options) => (await runJobs(JOB, [{ inputs, options }], { threads: 1 }))[0], withBrowser = ctx?.browser !== false && engineOn('chromium'); let chromium = null;
  /** Two runs are the same to the last block, and say the same; else where they part. */
  const alike = async (what, a, b, runs) => { const at = firstApart(a.heads, b.heads); r.ok(`${what}: the same state, answers and messages after all ${a.heads.length} blocks`, at === null && a.heads.length === b.heads.length, at === null ? [a.heads.length, b.heads.length] : await parting(runs, at)); r.ok(`${what}: every call has the same answer`, JSON.stringify(a.log) === JSON.stringify(b.log), a.log.map((l, i) => [l, b.log[i]]).find(([p, q]) => p !== q)); };
  try {
    const nudged = { nudge: true }, page = withBrowser ? (async () => { chromium = await inChromium(inputs); return chromium.run({ save: SAVE_AT }); })().catch((e) => ({ error: String(e?.message ?? e).split('\n')[0] })) : null;
    const saved = (o) => node({ ...o, restart: true }), [a, b, c, n] = await Promise.all([node({ blocks: true, save: SAVE_AT }), node({}), saved({}), node({ ...nudged, until: 90 })]); r.metric('kinds', a.kinds); r.metric('care', a.care); r.metric('orders', a.orders); r.metric('log', a.log.filter((l) => !/clears/.test(l)));

    // the play did what it is for
    const did = (...what) => { const no = what.filter((w) => !a.log.some((l) => l.includes(` ${w}`) && l.endsWith(': ok'))); return [no.length === 0, no.map((w) => a.log.filter((l) => l.includes(w)))]; }, stands = (k) => a.kinds[k] ?? 0;
    r.equal('seconds played', a.seconds, SECONDS); r.ok('gathering ordered', ...did('A gathers wood', 'A picks fruit', 'C goes to the wild', 'A gathers again')); r.ok('crafting by hand and at a workbench', ...did('A crafts stone tools by hand', 'A crafts planks', 'A crafts a bow'));
    r.ok('building parts and stations, planting and taking down', ...did('A builds a wall and a gate', 'A builds a workbench', 'C builds a campfire', 'A builds a bed', 'A plants a tree', 'A takes a part down', 'C takes its fire down', 'A moves its stockpile')); r.ok('recruiting a settler and a dog, one sent away', ...did('A recruits a settler', 'A recruits a dog', 'A sends a settler away'));
    r.ok('trades: goods, gifts, a blueprint, an offer taken back', ...did('A accepts', 'C accepts the food', 'B takes the gift', 'D buys the blueprint', 'D builds from it', 'E thinks better of it')); r.ok('a gift addressed in capitals with a space behind reaches its player', ...did('C gives to D by his name in capitals, a space behind', 'D takes the gift'));
    r.equal('names that would trick a store or a comparison', a.names, ['Ana', 'Beto', 'Caio', 'aaaaaaaaaaaaaaaa bbb', 'AAAAAAAAAAAAAAAA 2', '\u0264', '\uA7CB', 'ANA 2', 'ddddddddddddddddddd']); r.ok('parts turned to just under and just over a full circle', ...did('A builds a wall and a gate'));
    r.equal('idle lands of F and G given up by the World itself', a.held.map((l) => ['\u0264', '\uA7CB'].map((x) => l.includes(x))), [[true, true], [false, false]]); r.equal('... and the others kept', a.held[1].length, 5);
    r.atLeast('combat hits', stands('hit'), 10); r.atLeast('kills', stands('kill'), 1); r.atLeast('raids that stole goods', stands('raid'), 1); r.atLeast('truce on/off events', stands('truce'), 2); r.ok('a raid in truce is refused', a.log.some((l) => /B raids C in truce: .*in truce/.test(l)));
    r.ok('needs: eat, drink and sleep trips happened', ['eat', 'drink', 'sleep'].every((k) => a.care[k] > 0), a.care); r.equal('the state changes with every block', new Set(a.heads.map((h) => h[1])).size, a.heads.length);

    // the tool that names a difference, on one that was made
    const at = firstApart(a.heads, n.heads), d = at === null ? null : await parting([node, (o) => node({ ...o, ...nudged })], at); r.metric('nudge', d);
    r.ok('a goal of one unit 0.0001 off: the block it entered with, the key and the place are named', d !== null && d.before && at > a.from + NUDGE_AT && at <= a.from + NUDGE_AT + 3 && d.keys.some((k) => k.startsWith(LAND + '.')) && Math.abs(d.first?.a - d.first?.b) === 1, d);

    await alike('Node and Node', a, b, [node, node]);
    r.equal('the node ended and started again: times', c.points.length, 3); r.ok('... with the same head as before it, each time, and the same blocks behind it', c.points.every((p) => p.same), c.points); r.ok('... once with shots in flight', c.points.some((p) => p.shots > 0), c.points); await alike('A node started again', a, c, [node, saved]);

    if (page === null) { r.metric('engines', 'none (--no-browser or --engine)'); return r.result(); }
    const p = await page; r.metric('engines', { chromium: chromium?.version ?? p.error }); r.ok('Chromium: the play goes to its end', !p.error, p.error); if (p.error) return r.result();
    r.equal('Chromium: every module of the chain comes as it is; asked for beside them', chromium.refused, []); await alike('Chromium and Node', a, p, [node, chromium.run]); r.equal('Chromium and Node: the same trips for needs', p.care, a.care);
    r.ok('Chromium: what its node stored is byte for byte what Node\'s did', JSON.stringify(p.save) === JSON.stringify(a.save), [p.save.storage, a.save.storage].map((s) => s.length));
    const [on] = await runJobs(JOB, [{ blocks: a.blocks, inputs, storage: p.save.storage }], { threads: 1 }).catch((e) => [{ error: e.message.slice(0, 300), heads: [], start: [] }]), rest = a.heads.filter((h) => h[0] > a.save.height); r.equal('... a node in Node opens it at the same state', on.start, [a.save.height, a.save.state]); r.ok(`... and is the same after each of the ${rest.length} blocks that follow`, on.heads.length === rest.length && firstApart(rest, on.heads, [1]) === null, on.error ?? firstApart(rest, on.heads, [1]));
    r.equal('Chromium: no page errors', chromium.errors, []);
  } catch (e) { r.ok('the plays go to their end', false, String(e?.stack ?? e).slice(0, 700)); } finally { await chromium?.close(); }
  return r.result();
}
