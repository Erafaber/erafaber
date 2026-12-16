#!/usr/bin/env node
// The validator agent as a command (blockchain/README.md, "Your validator"):
//
//   node blockchain/agent/index.js --dir DIR            starts it (npm run chain:agent -- --dir DIR)
//   node blockchain/agent/index.js --dir DIR --status   prints what it did, from DIR/status.json
//
// The first start makes the vote-only key and settings.json in DIR. To run it needs a chain to join:
// settings.json "link" names a module (a path, absolute or from DIR) whose connect({dir}) gives the link
// (agent/link.js). The game's network is joined by delivery 9; until then there is none to name, and the
// command says so. It then runs until stopped (Ctrl-C), silent while things go well; it looks at the
// proposals at every block and every LOOK_MS, so a pause after a failure, a new day and a changed
// settings file take effect without a restart.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Agent, prepare, readStatus } from './agent.js';
import { readSettings } from './settings.js';

export const LOOK_MS = 30000;

const USAGE = 'usage: node blockchain/agent/index.js --dir DIR [--status]';

/** The status as a few lines for the player. */
export function statusLines(s) {
  if (s === null) return ['no status yet: the validator has not run in this directory'];
  const f = s.faber || null;
  const note = f !== null
    ? (f.weight === 0 ? ' (the land\'s deposit is below the smallest deposit, ' + f.smallest + ' $FABER: it is never drawn until it deposits more)' : s.enrolled ? '' : ' (the land is not enrolled: it is never drawn until it enrols)')
    : s.enrolled ? '' : ' (the land is not enrolled: it is never drawn until it enrols)';
  const out = [
    'validator ' + s.state + (s.for ? ' for the land ' + s.for + note : '') + ', its key ' + s.key,
    'drawn ' + s.drawn + ', voted ' + s.voted + ', replaced for silence ' + s.replaced + ', seats waiting ' + s.waiting + ' (the chain\'s records)',
    'judged ' + s.judged + ', failures ' + s.failures + ', given up ' + s.gaveUp + ', votes refused by the chain ' + s.refusedByChain + ', skipped by the daily limit ' + s.skippedByLimit,
    'today ' + s.today.used + ' of ' + s.today.limit + ' judgements',
  ];
  if (f !== null) out.push('$FABER of the land: free ' + f.free + ', locked ' + f.locked + ', deposit ' + f.deposit + (f.withdrawing ? ' (' + f.withdrawing + ' of it asked back)' : '') + '; earned ' + f.earned + ' since the validator started; ' + (f.toFree > 0 ? f.toFree + ' judgement(s) still to free the starting amount' : 'the starting amount is free') + (f.cuts ? '; ' + f.cuts + ' vote(s) found wrong and cut, ' + f.lost + ' $FABER taken from the deposit' : ''));
  if (s.ballots || s.ballotsWaiting) out.push('votes of all: ' + (s.ballots || 0) + ' ballot(s) sent, ' + (s.ballotsWaiting || 0) + ' waiting' + (s.reasons && s.reasons.length ? '; the last: ' + s.reasons[s.reasons.length - 1].choice + ' on ' + s.reasons[s.reasons.length - 1].name + ', "' + String(s.reasons[s.reasons.length - 1].reason).slice(0, 120) + '"' : ''));
  if (s.unsent > 0) out.push(s.unsent + ' vote(s) signed and waiting to reach the chain (sent again at every pass)');
  if (s.lastError) out.push('last error: ' + s.lastError.text);
  return out;
}

export async function main(argv, { out = (l) => process.stdout.write(l + '\n'), err = (l) => process.stderr.write(l + '\n'), connect = null } = {}) {
  const i = argv.indexOf('--dir');
  if (i < 0 || !argv[i + 1] || argv.some((a) => a.startsWith('--') && a !== '--dir' && a !== '--status')) { err(USAGE); return { code: 64 }; }
  const dir = path.resolve(argv[i + 1]);
  if (argv.includes('--status')) { for (const l of statusLines(readStatus(dir))) out(l); return { code: 0 }; }
  const made = await prepare(dir);
  if (made.created) out('a vote-only key was made in ' + path.join(dir, 'validator-key.json') + ': keep it to yourself; settings are in ' + path.join(dir, 'settings.json'));
  const r = readSettings(dir);
  if (!r.settings) { err('settings.json is not taken: ' + r.why); return { code: 65 }; }
  let link;
  if (connect) link = await connect({ dir });
  else if (r.settings.link !== null) {
    const mod = await import(pathToFileURL(path.resolve(dir, r.settings.link)).href);
    link = await mod.connect({ dir });
  } else {
    err('no chain to join: settings.json names no "link" (the game\'s network is joined by a later version); the key and the settings are ready');
    return { code: 2 };
  }
  const agent = await Agent.start({ dir, link, log: err });
  const timer = setInterval(() => agent.pass(), LOOK_MS);
  const stop = async (why) => { clearInterval(timer); await agent.stop(why); };
  return { code: null, agent, stop, abort: () => agent.abort() };
}

/**
 * What a signal does (the handler stays installed): the first one stops the agent (the judgements running
 * are aborted, their AI programs killed by PID) and ends the process; a second one before that is done
 * kills the AI programs again and ends the process at once.
 */
export function onSignals(r, { exit = (c) => process.exit(c), on = (sig, fn) => process.on(sig, fn) } = {}) {
  let stopping = false;
  for (const sig of ['SIGINT', 'SIGTERM']) {
    on(sig, async () => {
      if (stopping) { r.abort(); exit(130); return; }
      stopping = true;
      await r.stop('by ' + sig);
      exit(0);
    });
  }
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const r = await main(process.argv.slice(2));
  if (r.code !== null) process.exit(r.code);
  onSignals(r);
}
