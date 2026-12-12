# Roadmap

Each stage ends playable. The reasons behind the choices are in `docs/DESIGN.md`.

## Done

- Land control with settlers, free-form parts, materials, stations and crafting.
- Market with escrow and blueprints; raids, walls, gates, ballistas, truce.
- Hunger, thirst and tiredness; ponds, wells, planting.
- MCP server so each player's own AI can build and run the land.

## Stage 1 — deterministic, portable core

The simulation gives the same result on every machine and runs in a browser as well as in
Node: fixed tick, no wall clock, counted pathfinding budget, own trigonometry, full
serialisation of unit state, storage behind an adapter. A test compares state hashes across
runs and engines.

## Stage 2 — static site, players connect directly

The game is a static site on Cloudflare Pages. One player's tab is the authority and the
others join peer to peer. The player's AI reaches the tab through a helper that the AI
client launches. Keys are generated in the browser and must be exported.

## Stage 3 — ledger of signed commands

Every command is signed and ordered into blocks; every full node re-executes and signs
checkpoints; dual quorum; replay catch-up for returning players. Includes the first
version of the explorer (blocks, lands, invention tree).

## Stage 4 — open-ended inventions

The item list becomes an open tree: proposals, one-step rule, formula stats, peer juries,
judge credits, knowledge as a tradable right (teach, study, reinvent), and the in-game
AI chat.

## Later

- Relaying through other players, light clients on phones, a second device per player.
- The helper as a validator with the tab closed.
- Explorer search, market and raid history, archive mode.
- Ammunition, armour and area damage; discovery of new natural resources.
- Construction time and food variety.
