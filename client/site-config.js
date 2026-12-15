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
// The World (sim/world-node.js, docs/plan/stage2.md "The World's node"): its genesis is these same
// constants with the name 'world' (worldGenesis(SITE.genesis)); the cloud relay names its Durable
// Object from that id. A solo world's genesis is the same constants with 'solo:<worldId>'.
//
// relayOpenRooms: the names of the World's OPEN rooms (first contact; docs/plan/stage2.md "Transports"),
// "{genesis}" standing for the World's genesis id. The project's relay function (cloud/worker.js) reads
// them from dist/site-config.js and refuses an event in those rooms without valid proof of work. The
// World has one (sim/world-node.js OPEN_ROOM): a newcomer's hello and claim, the rosters that answer
// them, requests for a snapshot. Its blocks, commands and snapshots travel in closed rooms.
//
// worldBlock1: the hash of the World's block 1, PINNED (docs/plan/stage2.md "Block 1 is pinned"). It sits
// next to the genesis because together they name the one World: the genesis says what block 1 starts
// from, the pin says which block 1 it is. null until the maintainer founds the World at publication (the
// founding ceremony, NOTES.md "Block 1 is pinned"); then the hash scripts/world-node.mjs (or the founding
// tab) printed is written here, the site is rebuilt and published. With a pin no node ever writes block 1
// and every node refuses a chain, snapshot, roster or block of another block 1. Never change it once set:
// a new pin is a new World.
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
  worldBlock1: '1bb4a218dca5c0c46792c0a946ddbbe0ec13a76194823286cbee2bd9ea27e89c',
  // worldFounding: the page offers "found the World" (with no pin only). false here and in a production
  // build; true only in a dev or test site (scripts/build-site.mjs --dev-founding, serve-site --relay,
  // npm run cloud:dev). With a pin nobody founds, whatever this says.
  worldFounding: false,
  relayOpenRooms: ['erafaber:world:{genesis}:open'],
};
