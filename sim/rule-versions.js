// Versions of the simulation rules, and how a chain switches from one to the next without a
// reset (docs/DESIGN.md "The test phase of the World": "Rule fixes do not reset the World").
// NOTES.md "The chain" says what a contributor must do to change a rule.
//
// - A version is identified by an id: SHA-256 of "erafaber-rules:v1\n<v>\n" + the fingerprint of
//   the rule data (CONFIG, RULES, RECLAIM, STOCKPILE_MOVE as canonical JSON). The genesis of a
//   chain names the id of the version it starts with; every block names the version in force.
// - A new version takes effect at an agreed block height. For the World that height is written
//   here (`heights.world`), in the code every node runs; a solo chain (one node only) records the
//   height at which its keeper switched in its own chain data (sim/chain.js `upgrades`).
// - At the switch, before the first tick of that block, every node runs the version's
//   `upgrade(world)` (a deterministic change of saved state, e.g. a rule number that lives in the
//   state) and from then on rulesVersion(world) answers the new number, so code whose behaviour
//   changed can keep the old behaviour for the blocks before the switch:
//       if (rulesVersion(this) >= 2) { new rule } else { old rule }
// - The version in force is chain state, not world state: it is kept per World object here (a
//   WeakMap, set by the chain) and committed by every block (`rules`) and by the chain's state
//   digest. A World outside any chain (the Node development host, tests) runs the latest rules.
//
// Portable: no Node, no DOM, no clock, no crypto (sim/chain.js hashes the fingerprint).
import { CONFIG } from './config.js';
import { RULES } from './rules.js';
import { RECLAIM, STOCKPILE_MOVE, canonicalJson } from './world.js';

export const RULES_DOMAIN = 'erafaber-rules:v1\n';

/** The rule data as canonical JSON (functions left out). Its hash is part of a version's id. */
export function rulesFingerprint() {
  return canonicalJson({ config: CONFIG, rules: RULES, reclaim: RECLAIM, stockpileMove: STOCKPILE_MOVE });
}

/**
 * Every version, oldest first. `id`: rulesId(v) of the code that introduced it (test/chain.test.js
 * checks that the newest id matches the code). `heights.world`: block height of the World at which
 * it takes effect (absent until agreed). `upgrade(world)`: optional state change at the switch.
 */
export const RULE_VERSIONS = Object.freeze([
  Object.freeze({
    v: 1,
    id: 'c808b471a7d2e70908ec1f64c49a9de61cf19879d1969778ea4bd5b8cd52618d',
    heights: Object.freeze({ world: 0 }),
    note: 'Stage 2 rules: the first version of the chain.',
  }),
]);

export const LATEST_RULES = RULE_VERSIONS[RULE_VERSIONS.length - 1].v;

const inForce = new WeakMap();   // World -> rules version set by its chain

/** The rules version in force for this world (the latest when no chain set one). */
export const rulesVersion = (world) => inForce.get(world) ?? LATEST_RULES;

/** Sets the version in force without running upgrades (a chain loading a snapshot). */
export function setRulesVersion(world, v) {
  if (!Number.isInteger(v) || v < 1) throw new Error('setRulesVersion: bad version');
  inForce.set(world, v);
}

/** The entry of version v in `versions`, or null. */
export const versionEntry = (v, versions = RULE_VERSIONS) => versions.find((e) => e.v === v) || null;
/** The entry whose id is `id`, or null. */
export const versionById = (id, versions = RULE_VERSIONS) => versions.find((e) => e.id === id) || null;

/**
 * Switches the world from its version to `to`, running the upgrade of every version in between,
 * in order. Deterministic: every node does the same at the same tick.
 */
export function upgradeWorld(world, to, versions = RULE_VERSIONS) {
  const from = rulesVersion(world);
  if (to === from) return;
  if (!(to > from)) throw new Error(`rules cannot go back from version ${from} to ${to}`);
  for (const e of versions) {
    if (e.v > from && e.v <= to) e.upgrade?.(world);
  }
  inForce.set(world, to);
}
