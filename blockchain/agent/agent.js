// The validator agent (docs/DESIGN.md, "The validator is an agent of its own"): a small program the
// player starts once and leaves running. It holds a node of the chain, and on every new block has each
// proposal its land was drawn for judged by an AI with no tools (judge-command.js, judge-key.js), and
// signs the vote with a key of its own that can only vote (key.js). It is outside the box: it uses Node
// (files, child processes, fetch); nothing of it is imported by blockchain/src.
//
//   const agent = await Agent.start({dir, link, judge?, clock?, log?, crypto?, env?})
//     dir: the player's directory: validator-key.json (made on the first start), settings.json (made with
//          the defaults, settings.js), status.json (written by the agent), delegation.json (while it waits)
//     link: how blocks and orders travel (link.js); judge: a judge function in place of the settings' one
//          (the demo's scripted judges, tests); clock: {now() -> ms} (the day of the daily limit);
//     log(line): where the agent's few lines go (stderr by default)
//   agent.status()      what it did: {state, key, for, enrolled (is the land a validator), drawn, voted, replaced, waiting, judged, refusedByChain,
//                       failures, skippedByLimit, gaveUp, today: {day, used, limit}, lastError, refusals, height, unsent; on a chain
//                       with $FABER faber: {free, locked, deposit, withdrawing, earned (since this agent started), toFree
//                       (judgements still missing to free the starting amount), smallest, weight, drawn}}
//   await agent.pass()  one look at the proposals now (a new block or a timer calls it; it never runs twice at once)
//   await agent.stop(why?)
//
// WHAT IT REMEMBERS. Nothing that prevents a double vote is in a file: the chain and the node's queue
// are the memory. On start the node takes every block from the link and the orders of this key the
// chain holds for a coming block; a proposal whose vote is in the queue or in a block is not judged
// again, and a vote signed twice for one sequence number is refused by the chain ('replay'). The
// status file keeps the counts (and the day's judgements, so a restart does not reset the daily limit).
//
// THE OUTBOX. A signed vote goes into this node's queue first, then to the chain. The queue is the
// outbox: a vote the link did not deliver (it answered not ok, or threw) stays there and is sent again,
// oldest first, at the next pass and before any newer vote, so a lost send never leaves the key's later
// votes with a gap in their sequence numbers. 'replay' from the chain means it holds that vote already
// (delivered); 'gap' means the chain lost one it held, and every vote of the queue is sent again.
// After AGENT.inARow failed sends in a row, one line says that the chain cannot be reached; status
// `unsent` counts the votes waiting to be delivered.
//
// SILENCE. Nothing is printed while things go well. One line, once until it changes, when: the land has
// not delegated yet (where its order to sign is), the delegation was withdrawn, the AI program is
// missing, the AI failed AGENT.inARow times in a row, the daily limit is reached, the settings file is
// refused, the validator is turned off, it stops.
//
// A JUDGEMENT. A proposal is judged when its seat waits for the land's vote, its vote is not in the queue
// and it is not done. A judge that throws, runs out of time or answers what is not a vote is a failure:
// that proposal is tried again after a pause that doubles (AGENT.pause, up to AGENT.pauseMax, on the
// agent's clock) and given up after AGENT.tries; the other proposals are judged meanwhile. A vote the
// chain refuses in its receipt is recorded (refusals) and not sent again. Every judgement counts
// against the daily limit, failed or not (it cost the player the same).
//
// A VOTE OF ALL (delivery 5). Beside the seats of juries, node.ballots(key) gives the open votes of all
// (a rule, or the charter) the land is in the electorate of and has not answered. Each is judged once by
// the same judge, with the same limits, pauses and outbox; the answer is yes or no with a short reason,
// which stays in the status (`reasons`, the last AGENT.refusals) and never reaches the chain: the ballot
// carries the choice only. The system prompt is made at each judgement from the charter the node holds
// in force (a chain of version 1 has none: CHARTER.md), then LANGUAGE.md and CHAIN.md.
//
// REVIEWS AND PLANTED JUDGEMENTS (delivery 6, second half). A review's seat (node.waiting(): review: true)
// is judged by the same judge with the review's question (keep, correct, retire with what is wrong); a
// planted judgement comes as any proposal and is judged as one: the agent cannot tell it apart and gives
// its AI nothing more than the proposal. On a chain with $FABER the status shows the cuts of the land's
// votes (faber.cuts, faber.lost), and the agent says one line each time the land's deposit is cut.
//
// STOPPING. stop() ends the pass at once: the judgements running are aborted (judge.abort(): each AI
// program is killed by its PID, a request to the service aborted), no more are started, and nothing
// judged after the stop is sent.

import fs from 'node:fs';
import path from 'node:path';
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { signOrder, readBlock, reasonText } from '../src/chain.js';
import { voteFields, ballotFields } from '../src/validator.js';
import { loadKey, delegationRequest } from './key.js';
import { readSettings, writeDefaults, DEFAULTS } from './settings.js';
import { systemPrompt, isBallot, REASON_MAX } from './prompt.js';
import { commandJudge } from './judge-command.js';
import { keyJudge, readKey, redact } from './judge-key.js';

export const AGENT = Object.freeze({
  tries: 5, // judgements of one proposal that fail before it is given up
  pause: 60000, // ms before a failed proposal is tried again, doubled at each failure
  pauseMax: 3600000, // ms, at most
  inARow: 3, // failures in a row before the agent says so
  day: 86400000, // ms of the daily limit's day (UTC days of the agent's clock)
  refusals: 16, // the chain's refusals of votes kept in the status
});
export const STATUS_FILE = 'status.json', DELEGATION_FILE = 'delegation.json';
const PREFIX = 'erafaber validator: ';

/** The charter and the description of the language and of the chain (LANGUAGE.md, then CHAIN.md), read from blockchain/. */
export function readTexts() {
  const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  return { charter: read('CHARTER.md'), language: read('LANGUAGE.md').trimEnd() + '\n\n' + read('CHAIN.md') };
}

/** The judge the settings name: {judge, secrets}. Throws (a text without any key) when it cannot be made. */
export function judgeFrom(j, { env = process.env } = {}) {
  const t = readTexts(), system = systemPrompt(t.charter, t.language);
  if (j.kind === 'key') {
    const key = readKey({ env, keyEnv: j.keyEnv, keyFile: j.keyFile });
    return { judge: keyJudge({ system, key, model: j.model, url: j.url, timeoutMs: j.timeoutSeconds * 1000, maxBytes: j.maxBytes }), secrets: [key] };
  }
  return { judge: commandJudge({ system, command: j.command, args: j.args, model: j.model, timeoutMs: j.timeoutSeconds * 1000, maxBytes: j.maxBytes }), secrets: [] };
}

/** The status file of a directory, or null. */
export function readStatus(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, STATUS_FILE), 'utf8')); } catch { return null; }
}

/** The key and the settings of a directory, made when they are not there: {signer, created, settingsMade}. */
export async function prepare(dir, { crypto = ed25519 } = {}) {
  const k = await loadKey(dir, { crypto });
  return { signer: k.signer, created: k.created, settingsMade: writeDefaults(dir) };
}

const copy = (x) => JSON.parse(JSON.stringify(x));
const COUNTS = ['judged', 'refusedByChain', 'failures', 'skippedByLimit', 'gaveUp', 'ballots'];

export class Agent {
  #dir; #link; #node = null; #signer; #clock; #log; #env; #crypto;
  #fixedJudge; #judge = null; #judgeText = null; #secrets = [];
  #settings = DEFAULTS; #settingsText = undefined;
  #status; #tries = new Map(); #done = new Map(); #inFlight = new Set(); #skipped = new Set();
  #said = new Set(); #inARow = 0; #delegated = false; #request = null;
  #running = null; #again = false; #stopped = false; #unsubscribe = null;
  #texts = null; // CHARTER.md (for a chain without a charter of its own) and LANGUAGE.md
  #turn = Promise.resolve(); // signing and sending, one vote at a time
  #delivered = new Set(); // sequence numbers of this key's queued votes the chain holds
  #sendFails = 0; // failed sends in a row
  #earned = null; // {land, at}: what the land's votes had earned when this agent first saw it ($FABER)
  #cutsSeen = null; // {land, count}: the land's cuts the agent has spoken of (or found on its first look)

  constructor(o) {
    this.#dir = o.dir; this.#link = o.link; this.#fixedJudge = o.judge || null;
    this.#clock = o.clock || { now: () => Date.now() };
    this.#log = o.log || ((line) => process.stderr.write(line + '\n'));
    this.#env = o.env || process.env; this.#crypto = o.crypto || ed25519;
  }

  static async start(o) {
    const a = new Agent(o);
    await a.#begin();
    return a;
  }

  get pub() { return this.#signer.pub; }
  get node() { return this.#node; }
  status() { return copy(this.#status); }

  async #begin() {
    const p = await prepare(this.#dir, { crypto: this.#crypto });
    this.#signer = p.signer;
    const old = readStatus(this.#dir) || {};
    this.#status = { state: 'starting', key: this.#signer.pub, for: null, enrolled: false, drawn: 0, voted: 0, replaced: 0, waiting: 0, ballotsWaiting: 0, today: { day: null, used: 0, limit: DEFAULTS.perDay }, lastError: null, refusals: [], reasons: [], height: 0, unsent: 0 };
    for (const k of COUNTS) this.#status[k] = Number.isSafeInteger(old[k]) ? old[k] : 0;
    if (old.today && Number.isSafeInteger(old.today.day) && Number.isSafeInteger(old.today.used)) this.#status.today = { day: old.today.day, used: old.today.used, limit: DEFAULTS.perDay };
    if (Array.isArray(old.refusals)) this.#status.refusals = old.refusals.slice(-AGENT.refusals);
    if (Array.isArray(old.reasons)) this.#status.reasons = old.reasons.slice(-AGENT.refusals);
    this.#texts = readTexts();
    if (old.lastError && typeof old.lastError.text === 'string' && Number.isFinite(old.lastError.at)) this.#status.lastError = { at: old.lastError.at, text: old.lastError.text.slice(0, 500) };
    // the cuts it spoke of before a restart are not said again
    if (old.faber && typeof old.for === 'string' && Number.isSafeInteger(old.faber.cuts)) this.#cutsSeen = { land: old.for, count: old.faber.cuts };
    this.#loadSettings();
    this.#node = await Node.create({ genesis: this.#link.genesis, crypto: this.#crypto });
    await this.#catchUp();
    for (const o of await this.#link.pending(this.#signer.pub)) if ((await this.#node.submit(o)).ok) this.#delivered.add(o.seq);
    this.#unsubscribe = this.#link.onBlock((text) => this.#onBlock(text));
    await this.pass();
  }

  // ---------------------------------------------------------------- blocks

  async #catchUp() {
    for (const text of await this.#link.blocksAfter(this.#node.head.height)) {
      const r = await this.#node.receive(text);
      if (!r.ok) { this.#error('a block of the chain was refused by this node: ' + r.why); return; }
      if (!r.known) this.#read(text);
    }
  }

  async #onBlock(text) {
    if (this.#stopped) return;
    const r = await this.#node.receive(text);
    if (r.ok) { if (!r.known) this.#read(text); } else if (r.why === 'height' && r.got > r.expected) await this.#catchUp();
    else this.#error('a block of the chain was refused by this node: ' + r.why);
    await this.pass();
  }

  /** The block's receipts of this key's votes: a vote the chain refused is recorded, and not sent again. */
  #read(text) {
    const b = readBlock(text).block;
    for (let i = 0; i < b.orders.length; i++) {
      const o = b.orders[i];
      if (o.signer !== this.#signer.pub || (o.kind !== 'vote' && o.kind !== 'ballot') || b.receipts[i].reason === 0) continue;
      this.#status.refusedByChain++;
      this.#status.refusals.push({ proposal: o.proposal, reason: b.receipts[i].reason, text: reasonText(b.receipts[i].reason), height: b.height });
      if (this.#status.refusals.length > AGENT.refusals) this.#status.refusals.shift();
      this.#done.set(o.proposal, 'refused by the chain');
    }
  }

  // ---------------------------------------------------------------- a pass

  pass() {
    if (this.#running) { this.#again = true; return this.#running; }
    this.#running = (async () => {
      try {
        do { this.#again = false; await this.#once(); } while (this.#again && !this.#stopped);
      } catch (e) {
        this.#error('the validator met an error: ' + (e && e.message));
        this.#sayOnce('error', 'the validator met an error and goes on: ' + (e && e.message));
      } finally { this.#running = null; }
    })();
    return this.#running;
  }

  async #once() {
    if (this.#stopped) return;
    this.#loadSettings();
    const s = this.#settings, st = this.#status, now = this.#clock.now();
    const day = Math.floor(now / AGENT.day);
    if (st.today.day !== day) { st.today = { day, used: 0, limit: s.perDay }; this.#skipped.clear(); this.#said.delete('limit'); }
    st.today.limit = s.perDay;
    st.height = this.#node.head.height;
    if (!s.on) {
      st.state = 'off';
      this.#sayOnce('off', 'the validator is off (settings.json "on": false): the land\'s seats wait for it');
      return this.#save();
    }
    this.#said.delete('off');
    const v = await this.#node.validator(this.#signer.pub);
    if (v.delegateOf === null) {
      if (this.#delegated) {
        st.state = 'withdrawn';
        this.#sayOnce('withdrawn', 'the land withdrew the delegation of this key: it votes no more (the land may delegate to it again)');
      } else st.state = 'waiting for delegation';
      await this.#offerDelegation(s);
      return this.#save();
    }
    if (!this.#delegated || st.state === 'withdrawn' || st.state === 'waiting for delegation') { this.#request = null; fs.rmSync(path.join(this.#dir, DELEGATION_FILE), { force: true }); }
    this.#delegated = true; this.#said.delete('withdrawn'); this.#said.delete('delegation');
    st.for = v.delegateOf; st.state = 'on';
    await this.#inTurn(() => this.#flush()); // the votes not delivered yet go first
    let judge;
    try { judge = this.#judgeFor(s); } catch (e) {
      this.#error(e.message);
      this.#sayOnce('judge', 'no judge: ' + e.message);
      return this.#save();
    }
    this.#said.delete('judge');
    // the seats of juries, then the votes of all (proposals share one numbering)
    const waiting = [...await this.#node.waiting(this.#signer.pub), ...await this.#node.ballots(this.#signer.pub)];
    const sent = new Set((await this.#node.queued(this.#signer.pub)).filter((o) => o.kind === 'vote' || o.kind === 'ballot').map((o) => o.proposal));
    const ready = waiting.filter((p) => {
      if (sent.has(p.proposal) || this.#done.has(p.proposal) || this.#inFlight.has(p.proposal)) return false;
      const t = this.#tries.get(p.proposal);
      return t === undefined || now >= t.next;
    });
    const room = Math.max(0, s.perDay - st.today.used);
    const take = ready.slice(0, room), over = ready.slice(room);
    for (const p of over) if (!this.#skipped.has(p.proposal)) { this.#skipped.add(p.proposal); st.skippedByLimit++; }
    if (over.length) this.#sayOnce('limit', 'the daily limit of ' + s.perDay + ' judgements is reached: ' + over.length + ' proposal(s) wait for the next day');
    await this.#save();
    let next = 0;
    const worker = async () => { while (next < take.length && !this.#stopped) await this.#judgeOne(take[next++], judge); };
    const workers = [];
    for (let i = 0; i < Math.min(s.parallel, take.length); i++) workers.push(worker());
    await Promise.all(workers);
    if (this.#stopped) return;
    const part = await this.#node.participation(st.for);
    st.drawn = part.drawn; st.voted = part.voted; st.replaced = part.replaced; st.waiting = part.waiting;
    st.ballotsWaiting = (await this.#node.ballots(this.#signer.pub)).length;
    st.enrolled = (await this.#node.validator(st.for)).enrolled; // the land enrols with its own key: this one only votes
    if (this.#node.params.faber) await this.#money(st);
    await this.#turn;
    st.unsent = (await this.#node.queued(this.#signer.pub)).filter((o) => !this.#delivered.has(o.seq)).length;
    return this.#save();
  }

  async #judgeOne(p, judge) {
    const n = p.proposal, st = this.#status;
    this.#inFlight.add(n);
    try {
      st.today.used++;
      await this.#save(); // counted before the AI is asked: a crash does not give the day back
      const ballot = isBallot(p);
      let v = null, why = null, code = null;
      try {
        v = await judge(copy(p), { system: await this.#system() });
        if (v === null || v === undefined) why = 'the AI answered something that is not a ' + (ballot ? 'ballot' : 'vote');
      } catch (e) { why = (e && e.message) || 'the judge failed'; code = e && e.code; }
      if (this.#stopped) return; // stopped meanwhile: nothing judged now is sent
      if (why === null) {
        const f = ballot ? ballotFields(p, v, this.#signer.pub) : voteFields(p, v, this.#signer.pub);
        if (f.why !== undefined) why = 'the AI\'s ' + (ballot ? 'ballot' : 'vote') + ' does not fit the proposal: ' + f.why;
        else {
          await this.#send(n, f.fields);
          st.judged++; this.#tries.delete(n); this.#inARow = 0; this.#said.delete('failing'); this.#said.delete('missing');
          if (ballot) {
            st.ballots++;
            st.reasons.push({ proposal: n, name: p.name, choice: v.choice, reason: redact(String(v.reason || ''), this.#secrets).slice(0, REASON_MAX) });
            if (st.reasons.length > AGENT.refusals) st.reasons.shift();
          }
          return;
        }
      }
      this.#failed(n, why, code);
    } finally { this.#inFlight.delete(n); }
  }

  /**
   * $FABER (a chain with the currency): the land's free, locked and deposited amounts, what its votes earned
   * since this agent started, the judgements still missing to free its starting amount; one line, once,
   * while the land's deposit is below the smallest deposit (the land is not drawn). The reward goes to the
   * land: this key can only vote.
   */
  async #money(st) {
    const b = await this.#node.balance(st.for), a = await this.#node.amounts();
    if (this.#earned === null || this.#earned.land !== st.for) this.#earned = { land: st.for, at: b.earned };
    st.faber = { free: b.free, locked: b.locked, deposit: b.deposit, withdrawing: b.withdrawing, earned: b.earned - this.#earned.at, toFree: b.toFree, smallest: a.deposit, weight: b.weight, drawn: b.weight > 0 && st.enrolled, cuts: b.cuts, lost: b.lost };
    // a cut of the land's deposit: one line each time (it is something going wrong: the AI voted the other way of a review or of a planted judgement)
    if (this.#cutsSeen === null || this.#cutsSeen.land !== st.for) this.#cutsSeen = { land: st.for, count: b.cuts };
    else if (b.cuts > this.#cutsSeen.count) {
      const last = (await this.#node.participation(st.for)).cuts.last, more = b.cuts - this.#cutsSeen.count;
      this.#cutsSeen.count = b.cuts;
      const how = last.by === last.proposal ? ' (a planted judgement)' : ' (found by review ' + last.by + ')';
      this.#say('the land\'s deposit was cut: ' + (more > 1 ? more + ' of its votes were found wrong, the last on proposal ' : 'its vote on proposal ') + last.proposal + how + (more > 1 ? '' : ' was found wrong') + ', ' + last.amount + ' $FABER taken; the deposit is now ' + b.deposit + ', ' + b.lost + ' $FABER lost in all');
    }
    if (b.weight === 0) this.#sayOnce('deposit', 'the land\'s deposit (' + (b.deposit - b.withdrawing) + ' $FABER, less what it asked back) is below the smallest deposit (' + a.deposit + '): the land is not drawn until it deposits more');
    else this.#said.delete('deposit');
  }

  /** The system prompt of a judgement now: the charter the node holds in force (CHARTER.md on a chain of version 1), then LANGUAGE.md. */
  async #system() {
    const c = await this.#node.charter();
    return systemPrompt(c === null ? this.#texts.charter : c.text, this.#texts.language);
  }

  #failed(n, why, code) {
    const st = this.#status;
    st.failures++; this.#inARow++;
    this.#error('proposal ' + n + ': ' + why);
    const t = this.#tries.get(n) || { n: 0, next: 0 };
    t.n++;
    if (t.n >= AGENT.tries) { this.#tries.delete(n); this.#done.set(n, 'given up'); st.gaveUp++; } else {
      t.next = this.#clock.now() + Math.min(AGENT.pause * 2 ** (t.n - 1), AGENT.pauseMax);
      this.#tries.set(n, t);
    }
    if (code === 'missing') this.#sayOnce('missing', why + ': no judgement until it is there');
    else if (this.#inARow >= AGENT.inARow) this.#sayOnce('failing', 'the AI failed ' + this.#inARow + ' times in a row; the last: ' + why);
  }

  /** Signs one vote, after the one before it, into this node's queue (the outbox), then delivers the outbox. */
  #send(n, fields) {
    return this.#inTurn(async () => {
      const seq = await this.#node.nextSeq(this.#signer.pub);
      const o = await signOrder(this.#signer, this.#node.genesisHash, seq, fields);
      const mine = await this.#node.submit(o);
      if (!mine.ok) { this.#error('this node did not take the vote of proposal ' + n + ': ' + mine.why); this.#done.set(n, 'not taken'); return; }
      await this.#flush();
    });
  }

  #inTurn(fn) {
    const p = this.#turn.then(fn);
    this.#turn = p.then(() => {}, () => {});
    return p;
  }

  /** Sends this key's queued votes the chain does not hold yet, oldest first; stops at the first failure. */
  async #flush() {
    const queued = await this.#node.queued(this.#signer.pub);
    const seqs = new Set(queued.map((o) => o.seq));
    for (const s of [...this.#delivered]) if (!seqs.has(s)) this.#delivered.delete(s); // in a block now
    for (const o of queued) {
      if (this.#delivered.has(o.seq)) continue;
      let r;
      try { r = await this.#link.send(o); } catch (e) { r = { ok: false, why: (e && e.message) || 'the link failed' }; }
      if (!r || typeof r !== 'object') r = { ok: false, why: 'the link gave no answer' };
      if (r.ok || r.why === 'replay') { this.#delivered.add(o.seq); this.#sendFails = 0; this.#said.delete('unreachable'); continue; }
      if (r.why === 'gap') this.#delivered.clear(); // the chain lost a vote it held: all are sent again
      this.#sendFails++;
      this.#error('the chain did not take the vote of proposal ' + o.proposal + ': ' + r.why + ' (it waits in this node and is sent again)');
      if (this.#sendFails >= AGENT.inARow) this.#sayOnce('unreachable', 'the chain cannot be reached (' + r.why + '): ' + (queued.length - this.#delivered.size) + ' vote(s) wait in this node and are sent again');
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- settings, judge, delegation

  #loadSettings() {
    const r = readSettings(this.#dir);
    if (r.text === this.#settingsText) return;
    this.#settingsText = r.text;
    if (r.settings) { this.#settings = r.settings; this.#said.delete('settings'); return; }
    this.#sayOnce('settings', 'settings.json is not taken (' + r.why + '): the settings in force stay');
  }

  #judgeFor(s) {
    if (this.#fixedJudge !== null) return this.#fixedJudge;
    const text = JSON.stringify(s.judge);
    if (text === this.#judgeText && this.#judge !== null) return this.#judge;
    this.#judge = null; this.#judgeText = text;
    const j = judgeFrom(s.judge, { env: this.#env });
    this.#secrets = j.secrets;
    this.#judge = j.judge;
    return this.#judge;
  }

  async #offerDelegation(s) {
    if (s.land === null) { this.#sayOnce('land', 'settings.json names no land: set "land" to the land\'s public key, and the land will be given its delegation to sign'); return; }
    this.#said.delete('land');
    const seq = await this.#node.nextSeq(s.land);
    if (this.#request && this.#request.seq === seq && this.#request.land === s.land) return;
    this.#request = await delegationRequest(this.#signer, this.#node.genesisHash, s.land, seq);
    const file = path.join(this.#dir, DELEGATION_FILE);
    fs.writeFileSync(file + '.tmp', JSON.stringify(this.#request, null, 2) + '\n');
    fs.renameSync(file + '.tmp', file);
    if (!this.#delegated) this.#sayOnce('delegation', 'waiting for the land\'s delegation: the land signs the order in ' + file + ' (key.js signDelegation) and sends it');
  }

  /** The delegation the land is asked to sign now, or null. */
  get request() { return this.#request === null ? null : copy(this.#request); }

  // ---------------------------------------------------------------- lines and the status

  #say(line) { this.#log(PREFIX + redact(line, this.#secrets)); }
  #sayOnce(key, line) { if (this.#said.has(key)) return; this.#said.add(key); this.#say(line); }
  #error(text) { this.#status.lastError = { at: this.#clock.now(), text: redact(text, this.#secrets).slice(0, 500) }; }

  async #save() {
    const file = path.join(this.#dir, STATUS_FILE);
    fs.writeFileSync(file + '.tmp', redact(JSON.stringify(this.#status, null, 2), this.#secrets) + '\n');
    fs.renameSync(file + '.tmp', file);
  }

  /** Aborts every judgement running now (each AI program killed by its PID, each request aborted). */
  abort() {
    for (const j of [this.#fixedJudge, this.#judge]) if (j && typeof j.abort === 'function') { try { j.abort(); } catch { /* the judge's own trouble */ } }
  }

  async stop(why = 'it was stopped') {
    if (this.#stopped) return;
    this.#stopped = true;
    if (this.#unsubscribe) this.#unsubscribe();
    this.abort();
    if (this.#running) await this.#running;
    await this.#turn;
    this.#status.state = 'stopped';
    this.#say('stopped: ' + why);
    await this.#save();
  }
}
