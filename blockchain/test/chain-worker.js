// The chain in a browser's worker of its own, for engines.mjs: {op: 'head', blocks} runs the 1,000
// blocks of chain-scenario.js authored by one node and answers its head; {op: 'judge'} runs the
// recorded scenario of delivery 4 (judge-scenario.js) on three nodes and answers judgeSummary();
// {op: 'speed', calls, blocks} answers chainSpeed (chain-speed.js); {op: 'rules'} runs the recorded
// scenario of delivery 5 (rules-scenario.js) and answers rulesSummary(); {op: 'faber'} the recorded
// scenario of $FABER (faber-scenario.js), faberSummary(); {op: 'review'} the recorded scenario of review
// (review-scenario.js), reviewSummary(); {op: 'upgrade'} the recorded scenario of improving what exists
// (upgrade-scenario.js), upgradeSummary(); {op: 'messages'} the recorded scenario of programs that meet by reading and
// by message (messages-scenario.js), messagesSummary(); {op: 'links'} that of live links,
// groups and slots (links-scenario.js), linksSummary(); {op: 'copies'} that of a rule with copies (copies-scenario.js), copiesSummary(); {op: 'inbox'} that of an inbox that names its senders (inbox-scenario.js), inboxSummary(). Answers {ok: true, value} or {ok: false, error}.
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { chainHead } from './chain-scenario.js';
import { chainSpeed } from './chain-speed.js';
import { judgeSummary } from './judge-scenario.js';
import { rulesSummary } from './rules-scenario.js';
import { faberSummary } from './faber-scenario.js';
import { reviewSummary } from './review-scenario.js';
import { upgradeSummary } from './upgrade-scenario.js';
import { messagesSummary } from './messages-scenario.js';
import { linksSummary } from './links-scenario.js';
import { copiesSummary } from './copies-scenario.js';
import { inboxSummary } from './inbox-scenario.js';

const OPS = { judge: judgeSummary, rules: rulesSummary, faber: faberSummary, review: reviewSummary, upgrade: upgradeSummary, messages: messagesSummary, links: linksSummary, copies: copiesSummary, inbox: inboxSummary };

self.onmessage = async (e) => {
  const m = e.data;
  try {
    const t0 = performance.now();
    const value = m.op === 'head' ? await chainHead(ed25519, Node, m.blocks) : OPS[m.op] !== undefined ? await OPS[m.op](ed25519) : await chainSpeed(ed25519, m.calls, m.blocks);
    self.postMessage({ ok: true, value, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
