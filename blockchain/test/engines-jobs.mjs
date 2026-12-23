// The chain's recorded scenarios for engines.mjs in Node, a job each on threads of its own (job-pool.mjs), as
// chain-worker.js runs them in a browser's workers: {op, blocks?} in, {ok: true, value, ms} out. Their heads are the
// same whatever else runs.
import { serveJobs } from './job-pool.mjs';
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { chainHead } from './chain-scenario.js';
import { signatureFailures } from './signature-cases.js';
import { judgeSummary } from './judge-scenario.js';
import { rulesSummary } from './rules-scenario.js';
import { faberSummary } from './faber-scenario.js';
import { reviewSummary } from './review-scenario.js';
import { upgradeSummary } from './upgrade-scenario.js';
import { messagesSummary } from './messages-scenario.js';
import { linksSummary } from './links-scenario.js';
import { copiesSummary } from './copies-scenario.js';
import { inboxSummary } from './inbox-scenario.js';

const OPS = { head: (m) => chainHead(ed25519, Node, m.blocks), judge: () => judgeSummary(ed25519), rules: () => rulesSummary(ed25519), faber: () => faberSummary(ed25519), review: () => reviewSummary(ed25519), upgrade: () => upgradeSummary(ed25519), messages: () => messagesSummary(ed25519), links: () => linksSummary(ed25519), copies: () => copiesSummary(ed25519), inbox: () => inboxSummary(ed25519), signatures: () => signatureFailures(ed25519) };

serveJobs(async (m) => {
  const t0 = performance.now(), value = await OPS[m.op](m);
  return { ok: true, value, ms: performance.now() - t0 };
});
