// (economy) A land just claimed feeds its people: three settlers are sent once to gather and left alone for 30 minutes of the World, on five seeds. Nobody may die, and what they lose to hunger, thirst and
// tiredness is less than 35% of what the same settlers bring home where needs do not fall. The World of the chain in memory, a thread for each play (lib/rules-economy-job.mjs, lib/rules-world.mjs).
import { runJobs } from '../../../blockchain/test/job-pool.mjs';
import { Report } from '../lib/check.mjs';
import { HARVEST, NODES } from '../lib/rules-numbers.mjs';

export const name = 'economy';
export const description = 'three settlers gather 30 minutes of the World alone: nobody dies, self-care < 35% of output';

const SEEDS = [1, 2, 3, 7, 11], MINUTES = 30, MAX_SELF_CARE = 0.35;
const PLAN = ['tree', 'tree', 'rock'];   // nobody picks fruit: the food a land begins with must carry them
const SENT_TO = PLAN.reduce((n, type) => n + NODES[type].amount, 0);   // what the nodes hold to which they are sent

export async function run() {
  const r = new Report(), kinds = ['needs', 'still', 'alone'], jobs = SEEDS.flatMap((seed) => kinds.map((kind) => ({ kind, minutes: MINUTES, plan: PLAN, seed })));
  const got = await runJobs(new URL('../lib/rules-economy-job.mjs', import.meta.url), jobs), rows = [];
  SEEDS.forEach((seed, i) => {
    const [needs, still, alone] = kinds.map((_, k) => got[i * kinds.length + k]), selfCare = still.got > 0 ? 1 - needs.got / still.got : 1;
    rows.push({ seed, ...alone, output: needs.got, outputStill: still.got, selfCarePct: +(100 * selfCare).toFixed(1) });
    r.equal(`seed ${seed}: the plays lasted, in seconds`, [needs, still, alone].map((x) => x.seconds), kinds.map(() => MINUTES * 60));
    r.equal(`seed ${seed}: settlers alive after ${MINUTES} min`, alone.alive, 3);
    r.equal(`seed ${seed}: deaths told to the player`, [...alone.deaths, ...needs.deaths], []);
    r.atLeast(`seed ${seed}: wood+stone gathered`, alone.got, SENT_TO);
    r.ok(`seed ${seed}: with bare hands a piece takes ${HARVEST.BASE_INTERVAL_S} s of harvesting, within a tenth`, Math.abs(still.harvesting / still.got / HARVEST.BASE_INTERVAL_S - 1) < 0.1, [still.harvesting, still.got, still.harvesting / still.got]);
    r.ok(`seed ${seed}: they ate, drank and slept by themselves`, ['drinking', 'eating', 'sleeping'].every((s) => needs.states.some(([k, n]) => k === s && n > 0)), needs.states);
    r.below(`seed ${seed}: self-care share of output`, +selfCare.toFixed(3), MAX_SELF_CARE);
  });
  r.ok('five seeds are five different lands', new Set(rows.map((x) => JSON.stringify([x.got, x.output, x.outputStill]))).size === SEEDS.length, rows);
  r.metric('seeds', rows); r.metric('worstSelfCarePct', Math.max(...rows.map((x) => x.selfCarePct))); r.metric('leastNeed', Math.min(...rows.map((x) => x.least)));
  return r.result();
}
