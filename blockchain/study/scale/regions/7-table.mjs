// node blockchain/study/scale/regions/7-table.mjs [--k 3] [--epoch 60]
// "N players -> the work of one node" for the three ways of checking (REPORT.md, "6"), DERIVED from the measured
// rows of results/cost-10.json (6-cost.mjs: one region of 1 and of 24 lands of 10 working settlers, 10 ticks a block)
// and from one thing measured here: the time to check one signed digest (blockchain/src/crypto.js ed25519.verify and
// the SHA-256 of its text), which is what the common chain costs a node for each region that posts a digest.
//   (a) everyone runs everything: N lands in one run (linear in N from the run of 24);
//   (b) a jury: a node runs its own region (one land) and, drawn by deposit, re-executes k regions' blocks for every
//       block it produces (k jurors a region and as many regions as nodes: k regions a node on average);
//   (b') the same jury checking one block in ten, picked after the digest is fixed;
//   (c) optimistic: a node runs its own region; a wrong digest is run again only when someone objects.
// Each also pays the common chain: one signed digest a region and an epoch, checked by every node (flat), or only
// those of its own branch of a tree of regions (4 at each of the levels above it).
import fs from 'node:fs';
import path from 'node:path';
import { ed25519, hash } from '../../../src/crypto.js';
import { here, f0, f2, arg, machine, median } from './lib.mjs';

const k = Number(arg('--k', '3')), epoch = Number(arg('--epoch', '60'));
const cost = JSON.parse(fs.readFileSync(path.join(here, 'results', 'cost-10.json'), 'utf8'));
const { PRICE_FACTOR } = await import('../../../src/prices.js');
const { LIMITS_V2 } = await import('../../../src/box.js');

// one signed digest checked: measured (Node; the browsers use the same WebCrypto call)
const key = await ed25519.signer(hash('study of regions, a producer'));
const posts = [];
for (let i = 0; i < 200; i++) { const text = JSON.stringify({ digest: hash('state ' + i), epoch: i, region: 123456789012 + i }); posts.push([text, await key.sign(text)]); }
const times = [];
for (let r = 0; r < 5; r++) { const t0 = performance.now(); for (const [text, sig] of posts) { hash(text); if (!(await ed25519.verify(key.pub, sig, text))) throw new Error('verify'); } times.push((performance.now() - t0) / posts.length); }
const vMs = median(times), postBytes = posts[0][0].length + 128 + 64;
console.log(machine());
console.log(`one signed digest of a region checked (SHA-256 of its text and ed25519.verify): ${vMs.toFixed(3)} ms (median of 5 passes of 200, ${Math.min(...times).toFixed(3)} to ${Math.max(...times).toFixed(3)}); its size ${postBytes} bytes; an epoch is ${epoch} blocks; a jury is ${k}`);

const Ns = [3, 30, 300, 3000, 30000, 1000000];
for (const [engine, t] of Object.entries(cost.engines)) {
  const one = t[1], all = t[24];
  if (!one || !all) continue;
  const budget = t.margin.budget; // fuel a second within the price test's margin, by this engine's time of a unit
  const per = { share: all.share / 24, fuel: all.fuelMedian / 24, ms: all.ms / 24 };
  const slow = Math.max(...[1, 4, 9, 24].filter((l) => t[l]).map((l) => t[l].ns)), low = 1e9 / (slow * PRICE_FACTOR);
  console.log(`\n${engine}: one-land regions a node holds within the margin: ${Math.floor(budget / one.share)} by the time of a unit on the region of 9 (${t[9] ? t[9].ns.toFixed(1) : '-'} ns), ${Math.floor(low / one.share)} by the slowest time of a unit this engine showed on any row (${slow.toFixed(1)} ns: ${f0(low)} fuel a second); the verdicts below use the first`);
  console.log(`${engine}: within the margin ${f0(budget)} fuel a second; a region of one land needs a share of ${f0(one.share)} and ${f2(one.ms)} ms a block; 24 lands in one run ${f0(all.share)} and ${f2(all.ms)} ms`);
  console.log('| N players | (a) everyone runs everything: share, ms a block | (b) own region + jury of ' + k + ' every block: share, ms | (b\') jury on 1 block in 10 | (c) optimistic: own region | the common chain, every digest checked by all: ms a second, bytes a second | the common chain as a tree (own branch only) |');
  console.log('|---|---|---|---|---|---|---|');
  const verdict = (share, ms) => (share > LIMITS_V2.fuel && share === share ? 'beyond the box\'s limit of a call' : share > budget ? 'beyond the margin' : ms * 2 > 1000 ? 'beyond a second' : 'holds');
  for (const N of Ns) {
    const a = { share: per.share * N, ms: per.ms * N };
    const jurors = Math.min(k, N - 1);
    const b = { share: one.share * (1 + jurors), ms: one.ms * (1 + jurors) };
    const b2 = { share: one.share * (1 + jurors), ms: one.ms * (1 + jurors / 10) };
    const c = { share: one.share, ms: one.ms };
    const flat = { ms: (N / epoch) * vMs, bytes: (N / epoch) * postBytes };
    let levels = 0;
    for (let n = N; n > 1; n = Math.ceil(n / 4)) levels++;
    const tree = { ms: (4 * levels / epoch) * vMs, bytes: (4 * levels / epoch) * postBytes };
    console.log(`| ${f0(N)} | ${f0(a.share)}, ${f2(a.ms)}: ${verdict(a.share, a.ms)} | ${f0(b.share)}, ${f2(b.ms)}: ${verdict(b.share, b.ms)} | ${f0(b2.share)} at the worst block, ${f2(b2.ms)} on average: ${verdict(b2.share, b2.ms)} | ${f0(c.share)}, ${f2(c.ms)}: ${verdict(c.share, c.ms)} | ${f2(flat.ms)}, ${f0(flat.bytes)}${flat.ms > 500 ? ': beyond a second' : ''} | ${tree.ms.toFixed(3)} ms, ${f0(tree.bytes)} bytes (${levels} levels) |`);
  }
}
console.log(`\nverdicts: "beyond the margin" when the share is above the fuel a second the price test's margin allows in that engine (a share filled with work ${PRICE_FACTOR} times slower than ordinary must still fit a second); "beyond a second" when twice the measured milliseconds pass 1,000; "beyond the box's limit" above ${f0(LIMITS_V2.fuel)} fuel a call.`);
