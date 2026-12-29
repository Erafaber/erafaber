// (chain-shelf) The relay keeps the last copy of the World and runs its blocks before it takes one (delivery "chain-shelf", blockchain/CONTRACT.md row 12c5a: blockchain/relay/, src/shelf.js, src/keeper.js; chain version 9), on
// Cloudflare's own engine on this computer (`wrangler dev --local` through cloud/dev.mjs): nothing goes to an account. Node only, no browser: the relay has no screen. The World (a register of lands, real Ed25519 keys) began in the
// past, so its first copies wait for nothing. What it speaks to the shelf with is its own (lib/chain-shelf-lib.mjs), by the messages of blockchain/relay/wire.js; what is on the shelf is compared with nodes that ran the blocks here.
//   1. copies: an empty line; a first copy of another than the genesis's author refused; the first, run from the genesis; the second
//   2. a player's messages all through that check, one after the other on two other connections: the longest wait
//   3. lies, each refused with its reason, the line, the number and the last copy as they were: blocks changed on the way; an order changed by the block's writer; a block out of turn and right in all else; at night a key without a land
//      with a state that gives it the only land (the shelf that only counts marks takes that very copy); a block too long; a put too long, in what it says and in what it sends; 512 MB of nothing packed in 0.5 (the engine's memory
//      looked at all the while); another first copy, and the old one again. Each lie is first shown to a node here, which says what is wrong with it, or that nothing else is
//   4. the Worker's processes killed (SIGKILL) in the middle of a check, and in the instant it told of a copy; started again on the same storage each time
//   5. a storage that is lost: two real Keepers wait and write nothing; the old first copy, a statement by another key, of another number, for another copy refused; blockchain/relay/fill.mjs fills it; the statement is of no use again,
//      there or on another lost shelf
//   6. those two then live on it by the computer's clock past a point, which the shelf takes; a third computer with the genesis alone opens from that copy while it hears nobody, then lives with them and gets an order into a block
//   at the end: no process of any Worker is left
// ONLY A PUBLISHED WORKER CAN SHOW: whether the plan's CPU time a call (10 ms on the Free one) lets a piece of work of a second end; the 128 MB, which this engine does not hold anybody to; an object put to sleep or moved to another
// machine in the middle of a check (here it is killed); the two objects on different machines, and the way from a player's home; what a day costs. The scenario says nothing about them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { Report, sleep } from '../lib/check.mjs';
import { Asker, Table, Workers, digestOf, goOn, hashOf, makeWorld, markFor, nightLie, nodeAt, orderChanged, otherBeginning, outOfTurn, players, putOf, tooLong, until } from '../lib/chain-shelf-lib.mjs';
import { blockHash, chainParams, readBlock } from '../../../blockchain/src/chain.js';
import { ed25519, hash } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { shelfTakes } from '../../../blockchain/src/shelf.js';
import { fillText } from '../../../blockchain/relay/wire.js';
import { person } from '../../../blockchain/test/keepers-bench.js';

export const name = 'chain-shelf';
export const description = 'The relay\'s shelf (blockchain, row 12c5a) on Cloudflare\'s local engine: copies taken only after their blocks are run; changed blocks, one out of turn, a false state at night, puts too long and a small text that unpacks to a huge one refused, the line unchanged; players\' messages during a check; the Worker killed in the middle of one and as it tells of a copy; a lost shelf filled by the author\'s statement, once; two real nodes that live on it in real time and a third that opens from the copy';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// thresholds
const BLOCKS = 240, ORDERS = 12;  // of the World written beforehand
const DEAR = Array.from({ length: 12 }, (_, i) => 101 + i);   // blocks of all the fuel a block may use, in the second copy
const AGO_S = 900;                // the World began so long ago
const MESSAGE_MS = 1000;          // a player's message while a check of such blocks runs: at most (0.25 s alone, 0.5 s beside three other scenarios). It waits for one block, not for the check, which must take half as much again to show the difference
const MESSAGE_SHARE = 0.25;       // ... and of the check's own time, whatever the computer
const MESSAGES = 20;              // that came back while the check ran, at least
const SECOND = 2;                 // s between the shelf's second and this computer's
const BOMB = 512 * 1048576;       // bytes the small text unpacks to
const BOMB_MEMORY = 96 * 1048576; // more memory than before it that the engine may hold meanwhile
const WAITING_MS = 20000;         // the two on an empty shelf say that they wait within this
const LIVE_MS = 45000;            // from the filled shelf to the next copy on it: 8 s of listening and the blocks to the point, a second each
const LEFT = 4;                   // blocks they write themselves up to the point
const OPEN_MS = 25000;            // a computer with the genesis alone takes the copy and lives with the others
const HELD_MS = 20000;            // an order of its own is in a block of the others' chain

const run1 = (...args) => new Promise((done) => { execFile(process.execPath, args, { cwd: ROOT, timeout: 30000 }, (e, out, err) => done({ code: e === null ? 0 : e.code ?? 1, text: out + err })); });
const heights = (x) => (x?.line ?? []).map((e) => e.height);

export async function run() {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-shelf-')), ms = {}, t0 = Date.now(), open = new Set();
  r.metric('ms', ms);
  let workers = null, table = null;
  const part = async (name, fn) => { const from = Date.now(); try { await fn(); return true; } catch (e) { r.ok(`${name}: played to its end`, false, String(e?.stack || e).split('\n').slice(0, 5).join(' | ')); return false; } finally { ms[name] = Date.now() - from; } };
  try {
    let W, F, A, B, C, S, w, H;
    const talk = async (signer) => { const a = await Asker.to(w.url, signer, W.gh); open.add(a); return a; }, hush = () => { for (const a of open) a.close(); open.clear(); };
    /** The shelf holds this height, whole: the block and the state that a node here has there. */
    const holds = async (label, a, height) => {
      const l = await a.read(), h = hashOf(W.texts[height - 1]), c = await a.get(h);
      r.ok(`${label}: the last copy is block ${height}, whole`, l.line[0]?.height === height && l.line[0].hash === h && c !== null && c.block === W.texts[height - 1] && c.state === W.points.get(height) && digestOf(c.state) === readBlock(c.block, 9).block.state, { copy: c === null ? null : [c.block.length, c.state.length], heights: heights(l) }); return l;
    };
    const ready = await part('world', async () => {
      W = await makeWorld({ blocks: BLOCKS, dear: DEAR, orders: ORDERS, t0: Date.now() - AGO_S * 1000 }); H = (h) => hashOf(W.texts[h - 1]);
      workers = new Workers(tmp, W.genesis); w = await workers.start('kept');
      [F, A, B, C] = await Promise.all(W.people.map(talk)); S = []; for (let i = 0; i < 5; i++) S.push(await talk(await person(500 + i, ed25519)));
    });
    if (!ready) return r.result();

    // ---------------------------------------------------------------- 1, 2. copies, and the players meanwhile
    let line = null;
    await part('copies', async () => {
      const begun = await F.read(), first = putOf(W, 0, 60, { marks: [await markFor(W, 0, 60, H(60))] });
      r.equal('an empty shelf: its line', begun.line, []); r.atLeast('... and its number, the seconds of its clock', begun.number, Math.floor(t0 / 1000));
      r.atMost('the shelf\'s own second, from this computer\'s s', Math.abs(begun.second - (Date.now() - W.genesis.t0) / 1000), SECOND);
      r.equal('a first copy, marked by the genesis\'s author, put by another', (await A.put(first)).why, 'author');
      const one = await F.put(first); r.equal('the first copy, run from the genesis: refused?', one.why, ''); r.equal('... the number', one.number, begun.number + 1); await holds('the first copy', B, 60);
      const P = await players(w.url, S[4].signer, W.gh);
      try {
        const idle = []; for (let i = 0; i < 20; i++) idle.push(await P.ping());
        const { answer, sent } = await A.putting(putOf(W, 60, 120)); let done = false; answer.then(() => { done = true; }); await sent; const from = performance.now(), late = [];
        while (!done) { const x = await P.ping(); late.push(x); if (x === Infinity) break; }
        const two = await answer, checkMs = Math.round(performance.now() - from); r.metric('messages', { checkMs, dearestFuel: W.fuel, idleLongestMs: +Math.max(...idle).toFixed(1), longestMs: +Math.max(...late).toFixed(1), of: late.length });
        r.equal('the second copy: refused?', two.why, ''); r.equal('... its line', heights(two), [120, 60]); r.equal('... the number', two.number, one.number + 1);
        r.atLeast('the check of the second copy ms', checkMs, 1.5 * MESSAGE_MS); r.atLeast('players\' messages that came back while the check ran', late.filter((x) => x < Infinity).length, MESSAGES); r.atMost('the longest wait of one ms', Math.max(...late), MESSAGE_MS); r.atMost('... of the time of the check', Math.max(...late) / checkMs, MESSAGE_SHARE);
      } finally { P.close(); }
      line = await holds('the second copy', C, 120);
    });

    // ---------------------------------------------------------------- 3. lies
    const told = {}; r.metric('refused', told);
    /** Refused for that reason, and nothing on the shelf moved. */
    const refused = async (label, a, p, why, more) => {
      const x = await a.put(p, more), now = await F.read(); told[label] = x.why; r.equal(`${label}: refused`, x.why, why);
      r.equal(`${label}: the line and its number after it`, [now.line, now.number], [line.line, line.number]);
    };
    /** What a node here says of block `height` when it is this text. */
    const says = async (height, text) => (await (await nodeAt(W, height - 1)).receive(text)).why ?? 'taken';
    await part('lies', async () => {
      const i = 149, way = W.texts.slice(); way[i] = way[i].replace('"input":"1"', '"input":"2"'); if (way[i] === W.texts[i]) throw new Error('nothing was changed');
      await refused('blocks changed on the way', S[0], putOf(W, 120, 180, { texts: way }), 'blocks');
      const mine = await orderChanged(W, 180), mineSays = await says(180, mine); r.ok('an order changed by the block\'s writer: a node here refuses the block', mineSays !== 'taken', mineSays); await refused('an order changed by the block\'s writer', B, putOf(W, 120, 180, { last: mine }), 'false');
      const turn = await outOfTurn(W, 180); r.equal('a block out of turn: at its own time a node takes it', await says(180, turn.fair), 'taken'); const why = await says(180, turn.text); r.equal('... and too early its turn is all that is wrong', why, 'turn'); await refused('a block out of turn', A, putOf(W, 120, 180, { last: turn.text }), 'false');
      const key = S[1].signer, night = await nightLie(W, 180, key), p = putOf(W, 120, 180, { last: night.text }); r.metric('night', { waitS: night.wait });
      r.equal('at night: a node takes the block of a key without a land with its true state', await says(180, night.fair), 'taken'); r.equal('... and with a false one its state is all that is wrong', await says(180, night.text), 'state digest');
      const on = { chain: W.gh, crypto: ed25519, params: chainParams(W.genesis) }, counts = await shelfTakes({ copy: null, line: line.line, number: line.number }, { block: night.text, marks: [], state: night.state }, line.second, on); r.equal('... and the shelf that only counts marks takes that copy', counts.took, true);
      await refused('at night, a key without a land with a false state', S[1], p, 'false'); await refused('... the same again', S[2], p, 'false');
      const { long, short } = await tooLong(W, 180, S[3].signer); r.ok(`a block of ${long.length} characters does not read, one of ${short.length} does`, /at most/.test(readBlock(long, 9).bad ?? '') && readBlock(short, 9).bad === undefined && long.length > KEEPERS.block && short.length < KEEPERS.block, [readBlock(long, 9).bad, readBlock(short, 9).bad]);
      const b = JSON.parse(long); await refused('a block longer than a block may be', S[3], { ...putOf(W, 120, 180), block: b, hash: blockHash(b), texts: [...W.texts.slice(120, 179), long] }, 'blocks');
      const good = putOf(W, 120, 180), says60 = Array.from({ length: 60 }, () => [1, 600000, 100]);
      await refused('a put that says it is longer than allowed', S[2], good, 'too long', { groups: says60 }); await refused('a put of 121 blocks', S[2], putOf(W, 60, 181), 'shape');
      await refused('a put that sends more than it says', S[2], good, 'piece', { body: Buffer.alloc(100), groups: [[60, 90000, 99]] });
      // the small text that unpacks to a huge one: the engine's memory is looked at until it is refused
      const bomb = deflateRawSync(Buffer.alloc(BOMB, 32)), before = workers.memory(w); let most = before, over = false; const watch = (async () => { while (!over) { most = Math.max(most, workers.memory(w)); await sleep(20); } })();
      try { await refused('a small text that unpacks to a huge one', S[0], good, 'blocks', { body: bomb, groups: [[60, bomb.length, bomb.length]] }); await refused('... that says it is packed from fewer characters than it has bytes', S[3], good, 'too long', { body: bomb, groups: [[60, 90000, bomb.length]] }); } finally { over = true; await watch; }
      r.metric('bomb', { bytes: bomb.length, engineBeforeMB: Math.round(before / 1048576), engineMostMB: Math.round(most / 1048576), unpacksTo: BOMB }); r.atMost('... more memory of the engine meanwhile, bytes', most - before, BOMB_MEMORY);
      const other = await otherBeginning(W), h = hashOf(other[59]); await refused('another first copy after the line went on', F, putOf(W, 0, 60, { marks: [await markFor(W, 0, 60, h)], texts: other }), 'names none');
      await refused('the old first copy again: nothing is said against it', F, putOf(W, 0, 60, { marks: [await markFor(W, 0, 60, H(60))] }), ''); await holds('after all the lies', B, 120);
    });

    // ---------------------------------------------------------------- 4. killed
    await part('killed', async () => {
      const { answer, sent } = await C.putting(putOf(W, 120, 180)); let said = null; answer.then((x) => { said = x; }); await sent; for (let k = 0; k < 3; k++) await F.read();
      r.ok('killed in the middle of a check: nothing was told yet', said === null, said); r.atLeast('... processes killed', await workers.kill(w), 2); hush();
      w = await workers.start('kept'); [F, C] = [await talk(W.people[0]), await talk(W.people[3])]; const again = await F.read(), at = again.line[0]?.height;
      r.ok('killed in the middle of a check: the copy told of last, or the one after it', at === 120 || at === 180, heights(again)); r.atLeast('... its number', again.number, line.number); r.equal('... what was below it', again.line.filter((e) => e.height <= 120), line.line);
      await holds('killed in the middle of a check', F, at);
      const taken = await C.put(putOf(W, 120, 180)); await workers.kill(w); hush(); r.equal('the third copy, put again: refused?', taken.why, '');
      w = await workers.start('kept'); [F, C] = [await talk(W.people[0]), await talk(W.people[3])]; const kept = await holds('killed as it told of a copy', F, 180); r.equal('... its line and its number, those it told', [kept.line, kept.number], [taken.line, taken.number]);
      // at the World's pace: nobody can have written block 240 a few seconds after the shelf took block 120
      line = kept; r.equal('a copy sooner than its blocks can have been written: refused', (await C.put(putOf(W, 180, 240))).why, 'too soon'); const now = await F.read(); r.equal('... the line and its number after it', [now.line, now.number], [line.line, line.number]);
    });

    // ---------------------------------------------------------------- 5. lost
    const filled = await part('lost', async () => {
      await workers.kill(w); hush(); const elsewhere = workers.start('lost too'); elsewhere.catch(() => {}); w = await workers.start('lost'); [F, C] = [await talk(W.people[0]), await talk(W.people[3])];
      // the two who live hold more of the World than the last copy
      await goOn(W, KEEPERS.point - LEFT, [1, 2]); table = new Table(W, w.url); const two = []; for (const i of [1, 2]) two.push(await table.sit(i, { node: W.nodes[i] })); const head = two[0].node.head.hash;
      const empty = await F.read(); r.equal('a lost shelf: its line', empty.line, []); r.atLeast('... its number, above any it gave', empty.number, line.number + 1);
      r.equal('the old first copy, put by who kept it', (await C.put(putOf(W, 0, 60, { marks: [await markFor(W, 0, 60, H(60))] }))).why, 'author');
      const said = await until(() => two.every((x) => x.tells.some((e) => e.type === 'waiting')), WAITING_MS); r.ok('two who play are told that they wait', said, two.map((x) => x.tells)); r.equal('... and wrote nothing', two.map((x) => x.node.head.hash), [head, head]);
      const body = deflateRawSync(Buffer.from(W.texts[239] + '\n' + W.points.get(240), 'latin1')), statement = { hash: H(240), height: 240, number: empty.number }, by = (i, s) => W.people[i].sign(fillText(W.gh, s)), sig = await by(0, statement);
      const nothing = async (label, x, why) => { r.equal(label, x.why, why); r.equal(`${label}: the line after it`, x.line, []); };
      await nothing('a statement signed by another land', await F.fill(statement, await by(1, statement), body), 'signature');
      const later = { ...statement, number: empty.number + 1 }; await nothing('a statement for another number', await F.fill(later, await by(0, later), body), 'number');
      await nothing('a statement that names another copy than is sent', await F.fill(statement, sig, deflateRawSync(Buffer.from(W.texts[179] + '\n' + W.points.get(180), 'latin1'))), 'another copy');
      // the maintainer's command
      const file = (n, text, mode = 0o644) => { const f = path.join(tmp, n); fs.writeFileSync(f, text, { mode }); return f; }, seed = hash('erafaber keeper founder'), args = [path.join(ROOT, 'blockchain/relay/fill.mjs'), '--relay', w.url, '--genesis', file('genesis.json', JSON.stringify(W.genesis)), '--key', file('key', seed + '\n', 0o600), '--copy', file('copy.json', JSON.stringify({ block: W.texts[239], state: W.points.get(240) }))];
      const done = await run1(...args); r.ok('relay/fill.mjs fills it, and says no key', done.code === 0 && /block 240/.test(done.text) && !done.text.includes(seed), done.code + ' ' + done.text.replaceAll(seed, '(the key)')); const full = await holds('the filled shelf', C, 240); r.equal('... its line', heights(full), [240]); r.equal('... its number', full.number, empty.number + 1);
      r.equal('the statement used again there', (await F.fill(statement, sig, body)).why, 'not empty');
      // (an empty shelf's number is the second in which it is first asked: this one is asked in a later one, as a shelf lost once more would be)
      await until(() => Date.now() / 1000 >= empty.number + 1, 2000); const v = await elsewhere, o = await Asker.to(v.url, W.people[0], W.gh); open.add(o); await nothing('the statement used on another lost shelf', await o.fill(statement, sig, body), 'number'); o.close(); open.delete(o); await workers.kill(v);
    });

    // ---------------------------------------------------------------- 6. lived on
    if (filled) await part('live', async () => {
      const [a, b] = [table.at.get(1), table.at.get(2)], from = Date.now(), point = 300, top = async () => (await F.read()).line[0].height;
      const took = await until(async () => (await top()) >= point, LIVE_MS, 200); r.metric('nextCopyMs', Date.now() - from); r.ok(`two real nodes write on, by the clock, and the shelf takes block ${point}`, took, { heads: [a.node.head.height, b.node.head.height], tells: [a.tells, b.tells] }); if (!took) return;
      const h = a.node.hashAt(point), got = await F.get(h), here = await b.node.copy(point), l = await F.read(); r.ok('... the block and the state the other node has there', got !== null && here !== null && got.block === here.block && got.state === here.state && b.node.hashAt(point) === h, { block: got?.block === here?.block, state: got?.state === here?.state }); r.equal('... on the line after the filled one', heights(l), [point, 240]);
      const sat = Date.now(), c = await table.sit(3, { alone: true }), opened = await until(() => c.node.hashAt(point) === h, OPEN_MS); r.metric('openedMs', Date.now() - sat);
      r.ok('a third with the genesis alone, hearing nobody, opens from the copy', opened && c.tells.some((e) => e.type === 'missed' && e.height === point), c.tells); r.equal('... and holds no block before it', await c.node.block(point - 1) ?? null, null);
      c.alone = false; const lives = await until(() => c.keeper.info.phase === 'live', OPEN_MS); r.ok('... then lives', lives, c.keeper.info);
      const own = await c.keeper.order({ entry: 'add', input: '1', kind: 'call', program: 'chain.register' }); r.equal('... its order is taken in', own.ok, true);
      const height = await until(async () => { const e = c.tells.find((x) => x.type === 'order' && x.what === 'held' && x.hash === own.hash); return e ? c.node.head.height : null; }, HELD_MS); r.ok('... and is in a block', height !== null, c.tells);
      const one = await until(() => { const m = Math.min(...[a, b, c].map((x) => x.node.head.height)); return m >= (height ?? 0) && new Set([a, b, c].map((x) => x.node.hashAt(m))).size === 1; }, 5000); r.ok('the three are on one chain', one, [a, b, c].map((x) => x.node.head)); r.metric('lived', { blocks: a.node.head.height - (240 + KEEPERS.point - LEFT), head: a.node.head.height });
      r.equal('nobody was told of a wrong clock, trouble or a broken copy', [a, b, c].flatMap((x) => x.tells).filter((e) => ['broken', 'clock', 'trouble'].includes(e.type)), []);
    });
  } finally {
    table?.close(); for (const a of open) a.close(); await workers?.close(); fs.rmSync(tmp, { force: true, recursive: true });
  }
  r.equal('processes of a Worker that are left', workers.left, []); r.metric('seconds', Math.round((Date.now() - t0) / 1000));
  return r.result();
}
