# Roadmap

Each stage ends playable. The reasons behind the choices are in `docs/DESIGN.md`.

## Done

- Land control with settlers, free-form parts, materials, stations and crafting.
- Market with escrow and blueprints; raids, walls, gates, ballistas, truce.
- Hunger, thirst and tiredness; ponds, wells, planting.
- MCP server so each player's own AI can build and run the land.
- Deterministic, portable simulation core: fixed tick, no wall clock, own trigonometry, full
  state saved and hashed. The same scripted game gives the same state hash in Node, after a
  save and load, and in Chromium (`npm run verify`). Firefox and WebKit are not tested yet.

## Stage 2 — static site, the tab is the node

Done and published at <https://erafaber.gmvale.workers.dev> (2026-12-15). The game is a static
site; the whole simulation runs in the tab and is saved in the browser; the player's key is
generated in the browser and can be exported. Tabs exchange signed messages through relays, never
directly: the project's own relay function on Cloudflare, with public relays as a reserve. The game
runs on a chain of signed commands, a block a second. The World is in its test phase: one world of
24 lands for everyone, kept by its players' tabs in turns (`docs/DESIGN.md`, "The test phase of the
World"). The player's AI runs their land inside the World through a helper that the AI client
launches.

## Stage 3 — the World is its programs

`docs/DESIGN.md`, "The World is its programs" and "Open-ended inventions" (decided on
2026-12-15, before the planet). The chain validated by AIs is built apart from the game, in
`blockchain/` (its README has its own order of work: 3b to 3f below are built there, 3g is
the game moving onto it). What exists today is adapted step by step; each step ends playable in
the World as it is:

- **3a. Programs on the player's machine.** The helper becomes an interface for programs the AI
  writes: documented data shapes, events to wait for, one call for what a routine needs. An
  example routine keeps a land fed and working with no message from the player. Nothing of
  the World changes.
- **3b. The study of the box.** Done on 2026-12-15 (`blockchain/study/REPORT.md`): the game's own
  language, interpreted first, a WebAssembly engine later if needed; everything runs in the box
  from the first version. The contract is `blockchain/CONTRACT.md`.
- **3c. The box and the registry.** Programs live in the World's state and every tab runs them
  with fuel. First size: a program of mine, installed by a signed order, acting on my land.
- **3d. A new thing.** An item, a machine, a building as a program with its recipe, its numbers
  and its look (free-form parts); with no jury yet, on the home land only.
- **3e. The validators.** Three lands' AIs drawn by lot receive a proposal through the helper,
  judge it by the charter and vote; 2 of 3; review; $FABER, the reward of those who validate.
- **3f. A rule of all.** The vote of all active lands, more than 2/3, in force at an agreed
  block. The first rule of today moves into the registry and is changed by a vote.
- **3g. Today's game becomes the first programs**, one family at a time (crafting, gathering,
  needs, building, market, combat), the World never stopping. Since the scale study
  (`blockchain/study/scale/`, decided by the maintainer on 2026-12-17) in this order, rows 8 to 13 of
  `blockchain/CONTRACT.md`: Era version 4 (a program reads the fuel it has left, the game's decimal
  arithmetic built in, long keys priced by length; done); the game's state by region (done); needs and
  timers computed when read (done); building as programs (done); the market as programs (done); a fair part for visitors and raiders (row 11c, done); lands claimed by lot, names
  and notices (row 12a, done); a land given up (row 12b, done); the game moves onto the chain (row 12c, cut in six on 2026-12-26: the ground from the World's seed (row 12c1, done), who writes the blocks (row 12c2, done), the World in the page's shapes (row 12c3, done), one tab (row 12c4, done), the relay that keeps the last copy and runs its blocks (row 12c5a, done), several people in one World (row 12c5b, done), the move, in four steps (row 12c6: the chain stands without the game (12c6a, done), the site on the chain (12c6b, done), the scenarios on the chain (12c6c, done), what was there before goes))
  (the test World of 24 lands, every node running every program, Chrome and its family only); then
  the WebAssembly engine, a certain step. On 2026-12-22 the maintainer decided that the World is
  computed by programs and their groups, not by regions of one land (`docs/DESIGN.md`, "The World in
  groups of programs"). It adds rows 9a to 9e2: programs that meet by reading and by message (done), live
  links and groups (done), a copy of a rule for each player (row 9b2, done), a land as a program (done),
  lands that fight and raid by message (done; many keys can still delay a fight: `BACKLOG.md`), an inbox that says who
  may write to it (row 9d2, done), a part of the fuel for messages for the rules of all (row 9d3, done), orders in turns when a block cannot hold them (row 9d4, done), another's ground and the ground of nobody (row 9e, done), rivals at one node (row 9e2, done), in this order and before the needs. The game has not moved.
- **3h. Knowledge and the interface.** The right to make a thing: teaching, studying a specimen,
  reinventing. Interface programs, apart from the player's key.

## Stage 4 — the planet

`docs/DESIGN.md`, "The planet" and "One world, one continuous map". The World becomes planet
Earth at its real size. Each step ends playable:

- **4a. The study.** Scale (a step against a metre, a land against a place), the public data
  sets and their size in a static site, what is habitable, how a tab holds a planet. No code;
  its result is the stage contract. The part on how the World holds N players is done
  (`blockchain/study/scale/`, decided on 2026-12-17, and `blockchain/study/programs/`, decided on
  2026-12-22: groups of programs checked by a jury of 3, `docs/DESIGN.md` "The World in groups of
  programs"); the scale of a step against a metre and the public
  data are not.
- **4b. A planet in one tab.** Real coordinates, the coarse real data, an endless map of
  invisible regions (places of the map: since 2026-12-22 what is computed and saved apart is a group of
  programs, rows 9a to 9e2 of `blockchain/CONTRACT.md`), the ground
  program answering a region's grid (row 22). The player chooses a habitable place and starts
  there. Playable alone.
- **4c. Exploring.** The map starts hidden; settlers travel and reveal it; the explorer's AI
  describes what a place holds according to reality, and other lands' AIs judge the
  description as they judge an invention. Barriers stop settlers.
- **4d. The shared planet.** Groups of programs checked by a jury of 3 drawn by deposit (until
  2026-12-17: cells checked by the nearest lands; until 2026-12-22: regions of one land), its draw out
  of the producer's reach, the cut of the whole deposit for a false result, the common chain as a tree
  of digests; messages between nodes, groups that form and part under a ceiling, groups asleep and
  awake, all of it
  over the real relay (rows 14 to 19 of `blockchain/CONTRACT.md`); trade between lands that are far
  apart. Open: who orders the blocks; one person holding many keys, urgent before it.
- **4e. Genesis of the World.** Formats frozen; the test World of 24 lands is discarded and
  everyone starts on the planet. Transport inventions (boat, cart, clothing for the ice) gain
  their effect. The first version of the explorer page.

## Later

- Relaying through other players, light clients on phones, a second device per player.
- The helper as a validator with the tab closed.
- Explorer search, market and raid history, archive mode.
- Ammunition, armour and area damage.
- Construction time and food variety.
