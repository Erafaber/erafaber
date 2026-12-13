// Site configuration. scripts/build-site.mjs replaces this file in dist/ with
// `mode: 'static'`; here (served by the Node development host) the mode is found by asking
// /api/health (client/site.js).
//
// genesis: the constants the chain starts from (sim/chain.js, docs/plan/stage2.md "The chain"):
// the map seed, the start time t0 (ms since 1970; no block may claim a tick beyond the real time
// elapsed since t0) and the id of the first rules version (sim/rule-versions.js). The site build
// copies them into dist/site-config.js. Changing one makes a different World: never change them
// once the World is live (rule changes go through sim/rule-versions.js instead).
export const SITE = {
  mode: null,
  genesis: {
    seed: 1,
    t0: 1767225600000,   // 2026-01-01T00:00:00Z
    rules: 'c808b471a7d2e70908ec1f64c49a9de61cf19879d1969778ea4bd5b8cd52618d',
  },
};
