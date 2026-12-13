// Site configuration. scripts/build-site.mjs replaces this file in dist/ with
// `mode: 'static'`; here (served by the Node development host) the mode is found by asking
// /api/health (client/site.js).
//
// genesis: the constants the chain starts from (sim/chain.js, docs/plan/stage2.md "The chain"):
// the map seed, the start time t0 (ms since 1970; no block may claim a tick beyond the real time
// elapsed since t0) and the id of the first rules version (sim/rule-versions.js). The site build
// copies them into dist/site-config.js. Changing one makes a different World: never change them
// once the World is live (rule changes go through sim/rule-versions.js instead).
//
// relayOpenRooms: the names of the World's OPEN rooms (first contact; docs/plan/stage2.md "Transports"),
// "{genesis}" standing for the World's genesis id. The project's relay function (cloud/worker.js) reads
// them from dist/site-config.js and refuses an event in those rooms without valid proof of work. Empty
// until delivery one-world names its rooms (it adds them here, in the one place the page and the
// relay share); until then the relay treats an event as open-room traffic by its proof-of-work tag.
//
// The relays (SITE.relays) are not set here: the site build writes them into dist/site-config.js (the
// project's relay "/relay" on the site's own origin first, then the public reserve), and the page on
// the Node development host uses client/relay-link.js DEFAULT_RELAYS.
export const SITE = {
  mode: null,
  genesis: {
    seed: 1,
    t0: 1767225600000,   // 2026-01-01T00:00:00Z
    rules: 'c808b471a7d2e70908ec1f64c49a9de61cf19879d1969778ea4bd5b8cd52618d',
  },
  relayOpenRooms: [],
};
