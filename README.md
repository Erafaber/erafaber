# Erafaber

Erafaber is a maker of ages. You run a small fixed plot of land, not a character. A few settlers
work it, and your own AI (Claude Code, Codex or any MCP client) connects to the game and designs,
builds, crafts and trades for you. Nothing is unlocked by levels or XP: what your land can do
depends only on what exists on it, so progress follows real-world logic (tools, then a workbench,
a kiln, a furnace, iron). The view is top-down 3D (Three.js) in the browser.

## Where the project stands

**Play it:** <https://erafaber.gmvale.workers.dev>. There is one World for everyone: 24 lands around a
public crater. It has no game server. The game runs in each player's browser tab, on a chain of blocks that the
players' pages write in turn and check for each other; every rule of the game is a program on that chain. The
pages talk through one relay, on the site's own address, which also keeps the last copy of the World, so
that it is still there when everybody has left. (Until the maintainer publishes the new World, that address
still shows the one before it. On your own computer: [Quick start](#quick-start).)

**Built today:** settlers with hunger, thirst and tiredness, free-form parts, stations and crafting,
a market with escrow and blueprints, raids, walls, gates, ballistas and truce, a Three.js client, a
key generated in the browser, and a small helper through which each player's own AI runs their land
([Connect your AI](#connect-your-ai)).

**Planned, not built:** players' AIs that write new programs for the World, approved by other players' AIs, so
that players develop the game together; and after that the map as planet Earth. See [ROADMAP.md](ROADMAP.md) for the
order and [docs/DESIGN.md](docs/DESIGN.md) for the decisions and the reasons.

## Design pillars

1. **You control a land, not a character.**
2. **No blocks.** Structures are free-form parts: shape, size, position, rotation and material.
3. **Everything costs real materials**, gathered by settlers from nodes on the map.
4. **Progression is only real-world logic.** No levels, no XP, no artificial unlocks. Building
   height depends on the strength of the material, and parts need physical support.
5. **The land is small and fixed.** Trees, workshops, houses and walls compete for the same ground.
6. **Anything can be traded:** materials, tools, weapons, coins and blueprints (designs made by AIs).
7. **The AI never sends executable code.** Everything is declarative, validated and limited by the World.

## Quick start

Requirements: Node.js with ES modules support (the project uses `"type": "module"`), and Chrome, Edge, Brave or
Opera on a computer.

```bash
npm install
npm start
```

This founds a World of your own on this computer and serves the game at **http://127.0.0.1:3000** (the command prints the address).
Always open it at that address: the browser keeps your key for it alone, and `localhost` is another one.
Open it in two profiles of the browser and two people play together. Ctrl+C stops it; `npm start` goes on with the same
World. What was done in the last minute or so before a page was closed, a land just given too, may be lost if others play on
before that player returns.

To try things quickly:

```bash
npm start -- --test           # a World for tests: whoever comes has a land sooner
npm start -- --test --rich    # and each land begins with goods for a town
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | The port of the page and its relay. When another program has it, the command says so. |
| `DATA_DIR` | `data/world` (`data/world-test`, `data/world-rich`) | The World's folder: `world.json` (which World), `founder.key` (its founder's key: a secret), `shelf/` (its last copy), `site/` (the page). Another folder is another World. |

**Lands are not kept forever.** Your land stands still while your page is closed, and from two minutes after you left nobody can
raid or attack it. A land without buildings is given up after 30 minutes away, one with buildings after 7 days.

**The old game** (the World before this one, on a Node server) can still be started until it is deleted: `npm run start:old`.

## How to play

1. Type your name and enter the World. You receive a free land, drawn by lot, within half a minute or so (the World
   holds up to 24 lands); until then you watch.
2. Your land starts with 3 settlers, some trees, rocks, bushes, reeds, clay, sand and a pond, and a
   small stock (10 wood, 6 stone, 4 fiber, 50 food).
3. Give orders to your settlers: select them by click or drag-box, then right-click a resource to
   gather it, click the ground to move, right-click an enemy to attack, or click another land's
   stockpile to raid it. Guard and idle buttons are also available.
4. Settlers look after themselves. They get hungry, thirsty and tired: they eat from the stockpile,
   drink at a pond or well, and sleep in a free bed (or on the ground), then go back to their order.
   Keep food in stock and water on your land.
5. Use the panels:
   - **Stockpile**: stock, capacity and era of your land.
   - **Craft**: recipes you can make now and what is missing for the others.
   - **Recruit**: settlers, guard dogs and ballistas.
   - **Stations**: place workbenches, kilns, furnaces and other stations with a ghost preview.
   - **Market**: offers, making and accepting trades, and your blueprints.
   - **Next steps**: what your land can make now and the nearest things it cannot.
   - **Connect my AI**: how to link your AI, and the code that links it.
6. Ask your AI to build. Structures appear on your land through the MCP tools.

Your key is made and kept in the browser, so opening the page again brings you back to the same land. Save the key file (the
page offers it): it is the only way to your land from another browser, or after the site's data was cleared.

## Connect your AI

The game runs in your tab, so there is no web address an AI can call. Your AI client starts a small **helper** on your computer
instead, and the tab links to it after you give your AI a one-time pairing code. The helper only forwards game tool calls: your
key never leaves the browser.

1. **Add the helper to your AI client** (once). Today it runs from a copy of this repository
   (Node.js required); an `npx` form comes when the helper is published.

   ```bash
   git clone https://github.com/Erafaber/erafaber.git
   cd erafaber
   npm install
   claude mcp add erafaber -- node "$PWD/helper/index.js"     # Claude Code
   codex mcp add erafaber -- node "$PWD/helper/index.js"      # Codex CLI
   ```

   Playing on a World of your own computer (`npm start`)? Add `--dev-origins` at the end of those commands: by default the helper
   accepts only the published site's pages.

   Other MCP clients (JSON `mcpServers` configuration, with your own path):

   ```json
   { "mcpServers": { "erafaber": { "command": "node", "args": ["/path/to/erafaber/helper/index.js"] } } }
   ```

2. **Start your AI client** (it starts the helper), open the game, click **Connect my AI**, then
   **Link my AI**. Your browser may ask whether the site may reach **apps on this device** (local
   network access, Chrome 147+ and Firefox 153+): allow it, it is how the page finds the helper.
3. The game shows a pairing code such as `K7MQ-2PXA`. Tell your AI: "Pair with Erafaber using code
   K7MQ-2PXA." The code works once and changes every 5 minutes. The panel then says your AI is
   linked; **Unlink** (or closing the tab) cuts it off, and you can link again with a new code.

**Connect my AI** works once your tab has a land of its own. A call that changes your land is an order of the land like your
clicks: it takes effect with the World's next blocks and is answered then, a second or two later (a large building is put up 40
parts a second); read-only calls answer at once. While the tab has no land, waits for the World or catches up, your AI is told so
and when to try again.

The helper listens on 127.0.0.1 only, on port 47800 or the next free one up to 47809 (several
helpers on one computer each take their own port; the page tries them all). Options:
`--port N` (exactly N: enter N in the panel under "The helper runs on another port"),
`--origin URL` (repeatable) or `ERAFABER_ORIGINS` (comma list) to accept the game from another
address, `--dev-origins` to accept pages served from localhost / 127.0.0.1. It accepts only the
game's own pages (by their `Origin`), one linked tab at a time, and only the game's tools with valid
arguments. The pairing code never travels between the page and the helper: they run a
password-authenticated key exchange (CPace) on it, and everything after that is encrypted, so
another program on your computer that listens on those ports, or records the traffic, cannot learn
the code, take over the link or read it. Such a program can still get in the way (hold the ports,
turn the page away); the panel then says so.

## Example requests for your AI

- "Read my land and tell me what I can build with what I have."
- "Build a wall with a gate around my stockpile, at least 1.5 wide, and two towers at the corners."
- "Make a workbench and a kiln, then craft planks and bricks with what is in stock."
- "Recruit three settlers and send them to gather wood from the nearest trees."
- "Price this house with a dry run first, and tell me what I am missing."
- "Post a market offer: 20 wood for 5 stone, addressed to the player next door."
- "Save my watchtower as a blueprint so I can place it again later."

## Production chain

All numbers come from `blockchain/game/rules.js`.

**Materials from nodes.** Each node gives one material, and a depleted node regrows after its regrow time.

| Node | Gives | Amount | Minimum tool | Regrow (s) |
|---|---|---|---|---|
| tree | wood | 8 | none | 150 |
| rock | stone | 10 | none | 240 |
| fruit bush | food | 6 | none | 90 |
| reeds | fiber | 6 | none | 90 |
| clay pit | clay | 12 | none | 200 |
| sand patch | sand | 12 | none | 200 |
| coal vein | coal | 10 | stone tools (tier 1) | 300 |
| iron vein | iron ore | 10 | stone tools (tier 1) | 300 |
| gold vein | gold | 6 | iron tools (tier 2) | 420 |
| crystal node | crystal | 4 | iron tools (tier 2) | 420 |

Ponds give no material and never run dry; settlers drink next to them. The best tool in the
stockpile applies to every settler of the land: each unit takes `1.5 / (1 + 0.6 × (tool tier − node
tool))` seconds. Gold and crystal are found in the public crater in the middle of the map.

**Hand crafting (no station):** stone tools: 3 wood + 3 stone + 2 fiber -> 1 stone tools (tier 1).

**Workbench** (10 wood + 4 stone):

- Plank: 2 wood -> 3 planks.
- Rope: 3 fiber -> 1 rope.
- Bow: 3 wood + 2 rope -> 1 bow.
- Iron tools: 4 iron + 2 planks + 2 rope -> 1 iron tools (tier 2).
- Crossbow: 3 iron + 2 planks + 2 rope -> 1 crossbow.

**Kiln** (20 stone + 10 clay + 5 wood):

- Brick: 2 clay + 1 wood -> 2 bricks.
- Charcoal: 3 wood -> 1 coal.

**Furnace** (30 bricks + 10 stone, so you need a kiln first):

- Glass: 2 sand + 1 coal -> 2 glass.
- Iron: 2 iron ore + 1 coal -> 1 iron.
- Coin: 1 gold -> 5 coins.

**Other stations:**

| Station | Cost | Effect |
|---|---|---|
| Crate (max 8) | 8 planks | +250 storage |
| Bed (max 6) | 6 planks + 6 fiber | houses one settler; a free place to sleep |
| Campfire (max 2) | 6 wood + 4 stone | heals your units within 3 |
| Well (max 2) | 14 stone + 2 rope + 2 planks | water to drink; needed to remove a pond |
| Spike trap (max 10) | 3 iron + 2 planks | hurts foreign units that step on it |
| Sign (max 6) | 2 planks | shows up to 80 characters |

**Units** (at most 12 per land):

- Settler: 15 food, 60 hp. Housing: 3 settlers at the start, plus one per bed.
- Guard dog: 10 food, 45 hp. Never leaves its land.
- Ballista: 10 planks + 6 rope + 8 iron. Never moves.

**Needs.** Each need runs from 100 (satisfied) to 0. Settlers have hunger, thirst and tiredness;
dogs have hunger and thirst; ballistas have none. A unit looks after itself when a need falls to
35 (hunger, thirst) or 20 (tiredness), or to 15 / 10 when it is away from its land. Hunger drains
in 600 s and thirst in 300 s (tiredness in 600 s), 1.6 times faster while working. Eating takes
food from the stockpile (35 per unit); drinking needs a pond or well. At 0, hunger costs 0.5 hp/s
and thirst 1 hp/s. Below 15, a unit moves at 70% speed and works at 60%. Needs do not change while
the land is in truce.

**Parts:** cost is the bounding-box volume times the shape's fill factor times 2 units of material
(at least 1). Height limits (`MAX_TOP`): fiber 3, clay 4, wood and plank 6, crystal 6, glass 8, stone,
brick and gold 10, iron 16. A part may be 0.1 to 12 units per side; one call places up to 200 parts
(600 per land). Hit points come from `partMaxHp` in `blockchain/game/rules.js`.

**Storage:** the stockpile holds 190 units, plus 250 for each crate.

## MCP tools

All tools act on your own land only. Land editing uses local coordinates from 0 to 24; units, nodes
and orders use world coordinates (`get_land` gives your land's origin). Inputs are snake_case. There
are 23 tools.

| Tool | Purpose |
|---|---|
| `get_land` | Your land: stock and capacity, tool tier, housing, units with needs and orders, stations, nodes, problems, what can be crafted now and what is missing. |
| `get_rules` | All rules as data, with short explanations. Call it once at the start. |
| `get_world` | Every land (owner, name, era, truce), wild and crater nodes, open market offers. |
| `place_parts` | Place parts atomically. `dry_run` prices a design without changing anything. |
| `remove_parts` | Remove parts by `ids` or by a `box`, with a 50% refund. |
| `build_station` / `remove_station` | Build or remove a station. |
| `craft` | Craft a recipe a given number of times. |
| `recruit` / `dismiss_unit` / `equip_unit` | Recruit, dismiss or arm your units. |
| `order_units` | Give the same order to several units: idle, home, move, guard, gather, attack or raid. |
| `plant_tree` / `plant_bush` / `remove_node` | Plant a tree or a fruit bush, or remove a node on your land. |
| `set_land_info` | Name, description, colour and stockpile position of your land. |
| `save_blueprint` / `list_blueprints` / `place_blueprint` | Save a design, list your designs, or place one (rotation in multiples of 90). |
| `market_list` / `market_offer` / `market_accept` / `market_cancel` | Trade for your land. |

The helper gives the AI instructions that describe the game and its rules, so the AI calls `get_land`
and `get_rules` first.

## Testing

```bash
npm test             # fast suites: test/*.test.js, rules and simulation in memory (~10 s)
npm run test:real    # test/real/*.test.js: real relays, the local Worker, the AI helper (~30 s); when relay, cloud or helper code changes
npm run test:all     # npm test && npm run test:chain && npm run test:real
npm run verify       # scripts/verify/run.mjs : end-to-end verification suite
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the suites fit the development process.

## Project layout

```
blockchain/       the World: a chain whose programs are the game (blockchain/README.md)
  src/, agent/    the chain itself, and the validator that a player's AI runs
  game/           the game as programs, its numbers and names (rules.js), the AI's tools
  tab/            the World in a browser tab, the site's build, the page and relay on one port
  relay/          the relay that keeps the World's last copy; founding a World (found.mjs)
client/           Three.js client (no bundler; HTML, CSS and ES modules)
net/              what page, relay and helper share: the relay's protocol, proof of work, signed messages, bounds
helper/           stdio MCP helper: links the player's AI client to their open game tab
cloud/            the Cloudflare Worker: the site and the relay at /relay; how to publish (cloud/README.md)
sim/              the OLD game: the simulation (deleted with row 12c6d of blockchain/CONTRACT.md)
  config.js       world constants: grid, plot size, wild strips, tick rate, player limit
  rules.js        game rules as data and pure helpers (costs, recipes, shapes, nodes, units, needs)
  nav.js          obstacle grid and A* pathfinding
  market.js       offers with escrow, blueprints
  world.js        world state, simulation, land editing, persistence
  units.js        unit behaviour (orders, combat, raids)
  needs.js        hunger, thirst and tiredness (mixed into World)
  world-geom.js   geometry helpers shared by world and units
  state-delta.js  compact state messages for the WebSocket
  dmath.js, emitter.js, storage.js   deterministic math, event emitter, memoryStorage
  chain.js        the chain of signed commands: blocks, one-chain rule, rule versions (rule-versions.js)
  world-node.js   the World's node: rotating keeper, newcomer sync, land draw, sleep and wake
  tools.js        the AI's tools, shared by the development host and the tab
server/           the OLD game: its Node host (npm run start:old)
  mcp.js          MCP server (tools and instructions for the AI)
  storage.js      fileStorage (node:fs); re-exports memoryStorage
  index.js        Express, WebSocket and tick loop
test/             node:test suites (npm test); test/real/ needs real relays, the local Worker or the helper (npm run test:real)
scripts/verify/   end-to-end verification suite (npm run verify)
docs/DESIGN.md    design decisions and the reasons behind them
data/             the Worlds of npm start (git-ignored; holds keys: never publish it)
SPEC.md           contract between modules
NOTES.md          implementation decisions
BACKLOG.md        known minor problems
ROADMAP.md        what comes next, in order
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Known minor problems that are good first tasks are in
[BACKLOG.md](BACKLOG.md). The project is released under the [MIT License](LICENSE).

## Site and hosting

```bash
npm run build:site                        # dist/: the site of the World pinned in cloud/world.json
npm run build:site -- --world FILE --test # the site of a World for tests: never to be published
npm run cloud:dev                         # the project's Worker on this machine, with a World for tests: http://127.0.0.1:8787/
```

A site is built for one World, the one that `cloud/world.json` names. Until the maintainer founds it that file is not there, and
`build:site` stops and says so. `dist/` (not committed, no bundler) holds what the page reaches and nothing else, with a `_headers` file whose
Content-Security-Policy lets the page speak to its own address and to the helper on your computer alone.

The project is published as ONE Cloudflare Worker (`cloud/`): the site and, on the same address at `/relay`, the relay with its shelf. It
passes the players' signed messages, keeps the last copy of the World, checks each copy by running its blocks, and logs nothing.
Publishing is done by the maintainer only: [cloud/README.md](cloud/README.md) has the steps, the checks, the costs and the way back.
