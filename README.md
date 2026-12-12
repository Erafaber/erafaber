# Mundo IA

> "Mundo IA" is a working title. The name is kept in one constant per module and will be renamed.

Mundo IA is a browser open-world strategy game. Each player **controls a land**, not a character: a
small fixed plot of 24 × 24 with natural resources and a few settlers. You give orders to your
settlers. Your **own AI** (Claude Code, Codex or any MCP client) connects to the game server and
designs and builds on your land, runs the economy and trades with the other lands. Lands fight
each other with soldiers, raids and walls. The view is top-down 3D (Three.js).

The game is in version 2 (the rebuild). The rules live in `server/rules.js` and `server/config.js`.

## Design pillars

1. **No blocks.** Structures are free-form parts: shape, size, position, rotation and material.
2. **Everything costs real materials.** Settlers gather wood, stone, clay, ore and more from nodes on the map.
3. **Progression is only real-world logic.** There are no levels, no XP and no artificial unlocks.
   What a land can do depends on what exists on it: tools, then a workbench, a kiln, a furnace and iron.
   Building height depends on the strength of the material, and parts need physical support.
4. **The land is small and fixed.** Trees, workshops, houses and walls compete for the same ground.
5. **Anything can be traded.** Materials, tools, weapons, coins and blueprints (designs made by AIs).
6. **The AI never sends executable code.** Everything is declarative, validated and limited by the server.

## Quick start

Requirements: Node.js with ES modules support (the project uses `"type": "module"`; the SPEC targets Node 26).

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser. Set `PORT` to use another port.

Other settings (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP and WebSocket port. |
| `DATA_FILE` | `data/world.json` | Where the world is saved (saved every 10 s and on shutdown). A version 1 file is renamed to `*.v1.bak` and ignored. |
| `MAX_PLAYERS_PER_IP` | `3` | Players one address may have created that still exist. |
| `NEW_PLAYERS_PER_MINUTE` | `3` | New players one address may create per minute. |
| `IDLE_PLOT_MINUTES` | `30` | Minutes offline after which an empty land may be freed. |
| `IDLE_BUILT_PLOT_DAYS` | `7` | Days offline (real time, kept across restarts) after which a land with parts or stations is freed too. |
| `JOINS_PER_MINUTE_TOKEN` | `5` | Joins (reconnects included) per player token per minute; each join sends the whole world. |
| `JOINS_PER_MINUTE_IP` | `20` | Joins per address per minute. |
| `MAX_CONNECTIONS_PER_IP` | `20` | Open WebSockets per address. |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy or tunnel, so limits use the first `X-Forwarded-For` address. Only enable it when the server is not exposed directly. |

For local tests with several browser profiles on one machine, raise the limits, for example
`MAX_PLAYERS_PER_IP=10 NEW_PLAYERS_PER_MINUTE=10 npm start`.

Lands are not kept forever: an empty land is freed after `IDLE_PLOT_MINUTES` offline, a built one
after `IDLE_BUILT_PLOT_DAYS`. When every land is taken, a new player gets the land of the player
who has been away longest, if that is at least 24 hours. The player, its units, stock, offers and
blueprints are deleted with it.

`npm run dev` restarts the server when files change.

## How to play

1. Type your name and enter the world. You receive a free land (the world holds up to 24 lands).
2. Your land starts with 3 settlers, some trees, rocks, bushes, reeds, clay and sand, and a small stock
   (10 wood, 6 stone, 4 fiber, 10 food).
3. Give orders to your settlers in the game: select them by click or drag-box, then right-click a
   resource to gather it, click the ground to move, right-click an enemy to attack, or click another
   land's stockpile to raid it. Guard and idle buttons are also available.
4. Use the panels (in Portuguese):
   - **Estoque**: stock, capacity and era of your land.
   - **Fabricar**: recipes you can make now and what is missing for the others.
   - **Recrutar**: settlers, guard dogs and ballistas.
   - **Estações**: place workbenches, kilns, furnaces and other stations with a ghost preview.
   - **Mercado**: offers, making and accepting trades, and your blueprints.
   - **Próximos passos**: what your land can make now and the nearest things it cannot.
   - **Conectar minha IA**: your token and the connection commands.
5. Ask your AI to build. Structures appear on your land through the MCP tools.

Your name and token are saved in the browser, so reloading the page brings you back to the same land.

## Connect your AI

The token is your identity: do not share it. The **Conectar minha IA** panel shows the exact
commands with your token (masked until you press "Mostrar"; "Copiar" always copies the real value).
The server URL is the origin of the game page followed by `/mcp`. With the default port:

**Claude Code:**

```bash
claude mcp add --transport http mundo-ia http://localhost:3000/mcp --header "Authorization: Bearer <token>"
```

**Codex CLI:**

```bash
export MUNDO_IA_TOKEN="<token>"
codex mcp add mundo-ia --url http://localhost:3000/mcp --bearer-token-env-var MUNDO_IA_TOKEN
```

**Other MCP clients** (JSON `mcpServers` configuration):

```json
{
  "mcpServers": {
    "mundo-ia": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

If a client cannot send headers, the panel also offers the URL with the token as a query parameter:
`http://localhost:3000/mcp?token=<token>`.

## Example requests for your AI

- "Read my land and tell me what I can build with what I have."
- "Build a wall with a gate around my stockpile, at least 1.5 wide, and two towers at the corners."
- "Make a workbench and a kiln, then craft planks and bricks with what is in stock."
- "Recruit three settlers and send them to gather wood from the nearest trees."
- "Price this house with a dry run first, and tell me what I am missing."
- "Post a market offer: 20 wood for 5 stone, addressed to the player next door."
- "Save my watchtower as a blueprint so I can place it again later."

## Production chain

All numbers come from `server/rules.js`.

**Materials from nodes.** Each node gives one material, and a depleted node regrows after its
regrow time.

| Node | Gives | Amount | Minimum tool | Regrow (s) |
|---|---|---|---|---|
| tree | wood | 8 | none | 150 |
| rock | stone | 10 | none | 240 |
| bush | food | 6 | none | 90 |
| reeds | fiber | 6 | none | 90 |
| clay pit | clay | 12 | none | 200 |
| sand patch | sand | 12 | none | 200 |
| coal vein | coal | 10 | stone tools (tier 1) | 300 |
| iron vein | iron ore | 10 | stone tools (tier 1) | 300 |
| gold vein | gold | 6 | iron tools (tier 2) | 420 |
| crystal node | crystal | 4 | iron tools (tier 2) | 420 |

A better tool in the stockpile makes harvesting faster. Each unit takes
`1.5 / (1 + 0.6 × (tool tier − node tool))` seconds.

**Hand crafting (no station):**

- Stone tools: 3 wood + 3 stone + 2 fiber → 1 stone tools (tier 1).

**Workbench** (Bancada, costs 10 wood + 4 stone):

- Plank: 2 wood → 3 planks.
- Rope: 3 fiber → 1 rope.
- Bow: 3 wood + 2 rope → 1 bow.
- Iron tools: 4 iron + 2 planks + 2 rope → 1 iron tools (tier 2).
- Crossbow: 3 iron + 2 planks + 2 rope → 1 crossbow.

**Kiln** (Olaria, costs 20 stone + 10 clay + 5 wood):

- Brick: 2 clay + 1 wood → 2 bricks.
- Charcoal: 3 wood → 1 coal.

**Furnace** (Fornalha, costs 30 bricks + 10 stone; in practice you need a kiln first):

- Glass: 2 sand + 1 coal → 2 glass.
- Iron: 2 iron ore + 1 coal → 1 iron.
- Coin: 1 gold → 5 coins.

**Other stations:** crate (8 planks, adds 250 storage each), bed (6 planks + 6 fiber, houses one settler),
campfire (6 wood + 4 stone, heals your units nearby), spike trap (3 iron + 2 planks, hurts foreign units
that step on it), sign (2 planks, shows up to 80 characters).

**Units:**

- Settler: 15 food, 60 hp. Needs housing: there are 3 settlers' worth of housing at the start, plus one per bed.
- Guard dog: 10 food. Never leaves its land.
- Ballista: 10 planks + 6 rope + 8 iron. Never moves.
- At most 12 units per land.

**Parts:** cost is the volume of the bounding box times the shape's fill factor times 2 units of material
(at least 1). Materials and their height limits (`MAX_TOP`): fiber 3, clay 4, wood and plank 6,
crystal 6, glass 8, stone, brick and gold 10, iron 16. Hit points are the part cost times the strength
of its material. Parts can be 0.1 to 12 units per side, and a call places up to 200 parts (600 per land).

**Storage:** the stockpile holds 190 units, plus 250 for each crate.

## MCP tools

All tools act on your own land only, with local coordinates from 0 to 24. Units, nodes and orders use
world coordinates (`get_land` gives your land's origin). Inputs are snake_case.

| Tool | Purpose |
|---|---|
| `get_land` | Your land: stock and capacity, tool tier, housing, units and orders, stations, nodes, what can be crafted now and what is missing. |
| `get_rules` | All rules as data, with short explanations. Call it once at the start. |
| `get_world` | Every land (owner, name, era, truce), wild and crater nodes, open market offers. |
| `place_parts` | Place parts atomically. `dry_run` prices a design without changing anything. |
| `remove_parts` | Remove parts by `ids` or by a `box`, with a 50% refund. |
| `build_station` / `remove_station` | Build or remove a station. |
| `craft` | Craft a recipe a given number of times. |
| `recruit` / `dismiss_unit` / `equip_unit` | Recruit, dismiss or arm your units. |
| `order_units` | Give the same order to several units: idle, home, move, guard, gather, attack or raid. |
| `plant_tree` / `remove_node` | Plant a tree or remove a node on your land. |
| `set_land_info` | Name, description, colour and stockpile position of your land. |
| `save_blueprint` / `list_blueprints` / `place_blueprint` | Save a design, list your designs, or place one (rotation in multiples of 90). |
| `market_list` / `market_offer` / `market_accept` / `market_cancel` | Trade for your land. |

The server gives the AI instructions that describe the game and its rules, so the AI calls `get_land`
and `get_rules` first.

## Project layout

```
server/
  config.js     world constants: grid, plot size, wild strips, tick rate, player limit
  rules.js      game rules as data and pure helpers (costs, recipes, shapes, nodes, units)
  nav.js        obstacle grid and A* pathfinding
  market.js     offers with escrow, blueprints
  world.js      world state, simulation, land editing, persistence
  units.js      unit behaviour (orders, combat, raids)
  world-geom.js geometry helpers shared by world and units
  mcp.js        MCP server (tools and instructions for the AI)
  index.js      Express, WebSocket and tick loop
client/         Three.js client (no bundler; HTML, CSS and ES modules)
test/           node:test suites (npm test)
data/           saved world (data/world.json, created on first run)
SPEC.md         contract between modules
NOTES.md        implementation decisions (the "## v2" section is current)
```

## Roadmap

- Accounts and hosting: real player accounts instead of loose tokens, and a public deployment.
- Construction time: parts and stations take time to build, so raids and sieges have a window to happen.
- Food upkeep: settlers and dogs eat food over time.
- More unit types: beyond settlers, dogs and ballistas.
- Sandboxed scripting: custom logic run in an isolated sandbox, keeping the declarative and validated design for everything else.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The project is released under the [MIT License](LICENSE).
