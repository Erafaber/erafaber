# Erafaber

Erafaber is a maker of ages. You run a small fixed plot of land, not a character. A few settlers
work it, and your own AI (Claude Code, Codex or any MCP client) connects to the game and designs,
builds, crafts and trades for you. Nothing is unlocked by levels or XP: what your land can do
depends only on what exists on it, so progress follows real-world logic (tools, then a workbench,
a kiln, a furnace, iron). The view is top-down 3D (Three.js) in the browser.

## Where the project stands

**Play it:** <https://erafaber.gmvale.workers.dev>. There is one World for everyone, in its test
phase: 24 lands around a public crater. It has no game server. The page is a static site, the whole
simulation runs in each player's browser tab, the players' tabs take turns writing a chain of signed
orders that every tab re-executes, and they talk only through a relay that stores nothing. The World
lives in its players' tabs: while every tab that holds it is closed, it sleeps. The join screen
lists what the test phase means for a player.

**Built today:** settlers with hunger, thirst and tiredness, free-form parts, stations and crafting,
a market with escrow and blueprints, raids, walls, gates, ballistas and truce, a Three.js client, a
key generated in the browser, and a small helper through which each player's own AI runs their land
([Connect your AI](#connect-your-ai)). The Node server in this repository (`npm start`) is the
development host: the same simulation on one machine, for working on the game.

**Planned, not built:** the World as its programs (everything the game does is a program written
by a player's AI, approved by other players' AIs and run by every player's computer, so players
develop the game together), and after that the map as planet Earth. See [ROADMAP.md](ROADMAP.md) for the
order and [docs/DESIGN.md](docs/DESIGN.md) for the decisions and the reasons.

## Design pillars

1. **You control a land, not a character.**
2. **No blocks.** Structures are free-form parts: shape, size, position, rotation and material.
3. **Everything costs real materials**, gathered by settlers from nodes on the map.
4. **Progression is only real-world logic.** No levels, no XP, no artificial unlocks. Building
   height depends on the strength of the material, and parts need physical support.
5. **The land is small and fixed.** Trees, workshops, houses and walls compete for the same ground.
6. **Anything can be traded:** materials, tools, weapons, coins and blueprints (designs made by AIs).
7. **The AI never sends executable code.** Everything is declarative, validated and limited by the server.

## Quick start

To play, open the published address above. To work on the game, run the development host.

Requirements: Node.js with ES modules support (the project uses `"type": "module"`).

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser. Set `PORT` to use another port. `npm run dev`
restarts the server when files change.

Settings (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP and WebSocket port. |
| `DATA_FILE` | `data/world.json` | Where the world is saved (every 10 s and on shutdown). A version 1 file is renamed to `*.v1.bak` and ignored. |
| `MAX_PLAYERS_PER_IP` | `3` | Players one address may have created that still exist. |
| `NEW_PLAYERS_PER_MINUTE` | `3` | New players one address may create per minute. |
| `IDLE_PLOT_MINUTES` | `30` | Minutes offline after which an empty land (no parts, no stations) may be freed. Stored in the world (applied at startup). |
| `IDLE_BUILT_PLOT_DAYS` | `7` | Days offline (real time, kept across restarts) after which a land with parts or stations is freed too. |
| `JOINS_PER_MINUTE_TOKEN` | `5` | Joins (reconnects included) per player key per minute; each join sends the whole world. |
| `PUBLIC_HOSTS` | (none) | Comma-separated names browsers use to reach the server (`example.com`, `192.168.1.5:3000`). A join signs the address the browser opened, and the server accepts only these plus `localhost`, `127.0.0.1` and `[::1]` at its port. Set it whenever players connect by any other address. |
| `JOINS_PER_MINUTE_IP` | `20` | Joins per address per minute. |
| `MAX_CONNECTIONS_PER_IP` | `20` | Open WebSockets per address. |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy or tunnel, so limits use the first `X-Forwarded-For` address. Only enable it when the server is not exposed directly. |

For local tests with several browser profiles on one machine, raise the limits, for example
`MAX_PLAYERS_PER_IP=10 NEW_PLAYERS_PER_MINUTE=10 npm start`.

Lands are not kept forever. When every land is taken, a new player gets the land of the player who
has been away longest, if that is at least 24 hours. The player, units, stock, offers and blueprints
are deleted with it.

## How to play

1. Type your name and enter the world. You receive a free land (the world holds up to 24 lands).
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
   - **Connect my AI**: your token and the connection commands.
6. Ask your AI to build. Structures appear on your land through the MCP tools.

Your name and token are saved in the browser (`localStorage`), so reloading the page brings you back
to the same land.

## Connect your AI

The token is your identity: do not share it. The **Connect my AI** panel shows the exact commands
with your token (masked until you reveal it; copying always copies the real value). The server URL
is the origin of the game page followed by `/mcp`. With the default port:

**Claude Code:**

```bash
claude mcp add --transport http erafaber http://localhost:3000/mcp --header "Authorization: Bearer <token>"
```

**Codex CLI:**

```bash
export ERAFABER_TOKEN="<token>"
codex mcp add erafaber --url http://localhost:3000/mcp --bearer-token-env-var ERAFABER_TOKEN
```

**Other MCP clients** (JSON `mcpServers` configuration):

```json
{
  "mcpServers": {
    "erafaber": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

If a client cannot send headers, use the URL with the token as a query parameter:
`http://localhost:3000/mcp?token=<token>`.

### Connect your AI to the static site (the World runs in your tab)

On the static site (`npm run build:site`, then `npm run serve:site`, or the published site) your
tab is your node of the one World, so there is no web address an AI can call. Your AI client
starts a small **helper** on your computer instead, and the tab links to it after you give your
AI a one-time pairing code. The helper only forwards game tool calls: your key never leaves the
browser.

1. **Add the helper to your AI client** (once). Today it runs from a copy of this repository
   (Node.js required); an `npx` form comes when the helper is published.

   ```bash
   git clone https://github.com/Erafaber/erafaber.git
   cd erafaber
   npm install
   claude mcp add erafaber -- node "$PWD/helper/index.js"     # Claude Code
   codex mcp add erafaber -- node "$PWD/helper/index.js"      # Codex CLI
   ```

   Playing on a copy of the game served from your own computer (`npm run serve:site`,
   `http://127.0.0.1:...`)? Add `--dev-origins` at the end of those commands: by default the helper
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

In the World, **Connect my AI** appears once your tab has a land of its own (the World panel says why
before that). A call that changes your land is an order of the land like your clicks: it is answered
once the World's next block holds it, about a second later, whether your tab keeps the World or
follows it; read-only calls answer at once. While the tab has no land, waits for the World or catches
up, your AI is told so and when to try again; your AI may send a few changing calls a second (the
rest of your land's budget is kept for your own orders), and it stays linked when the World changes
in the tab.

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

All numbers come from `sim/rules.js` and `sim/config.js`.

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
(600 per land). Hit points come from `partMaxHp` in `sim/rules.js`.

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

The server gives the AI instructions that describe the game and its rules, so the AI calls `get_land`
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
sim/              the simulation: runs unchanged in Node and in a browser (no Node imports, no DOM)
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
  relay-proto.js  the relay protocol (a Nostr subset) shared by the page, the dev relay and the Worker
  tools.js        the AI's tools, shared by the development host and the tab
server/           Node development host
  mcp.js          MCP server (tools and instructions for the AI)
  storage.js      fileStorage (node:fs); re-exports memoryStorage
  index.js        Express, WebSocket and tick loop
client/           Three.js client and the in-tab host of the World (no bundler; HTML, CSS and ES modules)
helper/           stdio MCP helper: links the player's AI client to their open game tab
cloud/            the Cloudflare Worker: the static site and the relay at /relay (cloud/README.md)
test/             node:test suites (npm test); test/real/ needs real relays, the local Worker or the helper (npm run test:real)
scripts/verify/   end-to-end verification suite (npm run verify)
docs/DESIGN.md    design decisions and the reasons behind them
data/             the development host's saved world (data/world.json, created on first run)
SPEC.md           contract between modules
NOTES.md          implementation decisions
BACKLOG.md        known minor problems
ROADMAP.md        what comes next, in order
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Known minor problems that are good first tasks are in
[BACKLOG.md](BACKLOG.md). The project is released under the [MIT License](LICENSE).

## Static site and hosting

`npm run build:site` writes `dist/` (the client, `sim/`, the Three.js files under `vendor/`,
`site-config.js` and a `_headers` file with the Content-Security-Policy). `npm run serve:site` serves it
at http://127.0.0.1:4173 (`--port N` to change, `--host 0.0.0.0` to show it to the LAN) with the same
headers. No bundler. `dist/` is not committed.

The static site has only **the World**: one world of 24 lands for everyone, in its test phase,
kept by the players' own tabs. Opening the site joins it through the relays (the project's own relay
first, public relays as a reserve); your tab keeps a copy of the World's chain in the browser, and
your land comes back with your key. The page shows where the tab stands (looking, waiting for a
player who holds the World, joining, in the World as keeper, follower or watcher), the test phase's
facts, and when the public relays' operators see your address. A solo world saved by an earlier
version stays in your browser, untouched, and can be downloaded from the join screen. The Node
development host (`npm start`) still runs its own world, as before.

Until the maintainer founds the World at publication (its block 1 is then pinned in
`client/site-config.js`), nobody founds it on a production build. To try the World on your own
computer, use a local test site, where a tab may found it:

```bash
npm run build:site && npm run serve:site -- --relay   # a local relay at /relay; open the page in two browser profiles
npm run cloud:dev                                     # or the project's Worker itself, on a test build in a temporary folder
```

(`node scripts/build-site.mjs --dev-founding` builds such a test site; never publish it.)

The project is published as ONE Cloudflare Worker (`cloud/`): the static site (`dist/`, served by
Cloudflare's static assets with `dist/_headers`) and, on the same origin at `/relay`, the relay
function through which players' tabs exchange signed messages. It only passes messages: it stores
nothing, decides nothing about the game and logs nothing. Public Nostr relays are the reserve when it
cannot be reached; the page tells the player when it uses them, because their operators then see the
player's address. It is published at `https://erafaber.gmvale.workers.dev`, the free `workers.dev`
address, for now.

```bash
npm run cloud:dev    # the Worker on this machine (wrangler dev --local): http://127.0.0.1:8787/
```

Publishing is done by the maintainer only, with the commands, the checks and the rollback in
[cloud/README.md](cloud/README.md). Costs, limits and what Cloudflare records: `NOTES.md`, "Cloud
relay".
