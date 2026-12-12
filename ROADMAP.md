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

Done: the game is a static site; the whole simulation runs in the tab and is saved in the
browser; the player's key is generated in the browser and can be exported; the player's AI
reaches the tab through a helper that the AI client launches.

Left, in this order (`docs/plan/features.json`): the link between tabs through relays, with
no direct connection; the relay function on Cloudflare with public relays as a reserve; the
solo game running on its own chain of signed commands; the World in its test phase (one world
of 24 lands for everyone, `docs/DESIGN.md`, "The test phase of the World"); the player's AI
inside the World; the site published.

## Stage 3 — one world, one continuous map

One world for everyone, with no server and no visible borders (`docs/DESIGN.md`, "One world,
one continuous map"). Each step ends playable:

- **3a. An endless map in one tab.** Invisible cells, the rule for what crosses a cell line,
  reach of 3 plots, a hash and a save per cell. Playable alone.
- **3b. A small test world** (49 cells, every tab runs all of it): order blocks stamped by the
  checkers, heartbeats, signed results per cell, the 2-minute pending bag, fraud proofs with
  punishment and clean-up, the land lottery. Playable with no host, raids across cell lines.
- **3c. An unbounded test world.** 7×7 cells per tab, anchors signed by the players, snapshots
  as an alarm, free camera.
- **3d. Genesis of the World.** Formats frozen, test worlds discarded. World trade and the first
  version of the explorer.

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
