# Erafaber spec: the contract between the modules

A browser strategy game. Each player **controls a land**, not a character: a small fixed plot with natural resources and a few
settlers. The player gives orders to settlers; the player's **own AI** (Claude Code, Codex, any MCP client) designs and builds
structures out of free-form parts, runs the economy and trades. All lands stand in one World, which the players' own browsers
run together as a chain of programs. Lands fight each other with soldiers, raids and walls. Top-down 3D (Three.js).

Design pillars. Every decision respects them:
1. **No blocks.** Structures are free-form parts (shape, size, position, rotation, material).
2. **Everything costs real materials**, gathered by settlers from nodes (trees, rocks, veins).
3. **Progression is only real-world logic.** No levels, no XP, no artificial unlocks: what a land can do depends on what stands
   on it, on material strength and on physical support.
4. **The land is small and fixed.** Trees, workshops, houses and walls compete for the same ground.
5. **Anything can be traded**: materials, tools, weapons, coins and blueprints (AI-made designs).
6. **The tools of the player's AI are declarative**: data that is checked and bounded, never code that the page would run.

## What is the contract, and where

- **This file**: the shapes and messages that cross from one module to another. Follow names and formats exactly. A change of a
  shape changes this file in the same change.
- **The rules of the World** are not here. `blockchain/game/rules.js` holds their numbers and texts, the programs
  (`blockchain/game/*.era`) apply them, and `blockchain/game/README.md` explains them. Never copy a number from there: import it.
  A program's text is part of the World's identity ([CONTRIBUTING.md](CONTRIBUTING.md), "Changing a rule of the World").
- **The chain** (blocks, orders, programs, votes): `blockchain/README.md`, `blockchain/CHAIN.md` and `blockchain/LANGUAGE.md`.
- **Why things are as they are**: `docs/DESIGN.md` (decisions) and `NOTES.md` (one entry for each decision of an implementation).

General rules: Node 26, ES modules, plain JavaScript, no bundler. The interface, names, messages, comments, tests and documents are
in English. No new runtime dependency without discussion.

## Files and owners

| Where | What it is | What it may import |
|---|---|---|
| `blockchain/src/` | The chain and its node: the box that runs programs, blocks, votes, who writes the blocks | nothing outside itself |
| `blockchain/agent/` | The validator agent, a Node program | `blockchain/src/` |
| `blockchain/game/` | The rules as programs, their numbers, and what a page needs of them: `page.js` (messages), `orders.js` (commands as orders), `tools.js` (the AI's tools), `seat.js` (one player's seat at a node), `words.js` (refusals in words) | `blockchain/src/` |
| `blockchain/tab/` | The World in a tab: `world.js`, what a shared World needs (`shared.js`, `players.js`, `socket.js`, `pin.js`), and what builds and serves the site (`site.mjs`, `data.mjs`, `build.mjs`, `serve.mjs`) | `blockchain/`, `net/`; the `.mjs` files also `scripts/` |
| `blockchain/relay/` | The relay that joins the players and keeps the last copy of the World | `blockchain/`, `net/`, `cloud/` |
| `client/` | The page (Three.js), its workers, the player's key, the link to the AI helper. It gets the World's module from the site's configuration, never by an `import` | `net/` |
| `net/` | What page, relay and helper share: signed joins and messages (`auth.js`), the bounds of a page's messages (`limits.js`), the relay's protocol (`relay-proto.js`), the proof of work (`relay-work.js`) | nothing |
| `helper/` | The stdio MCP helper of the player's AI | `net/`, `client/link-crypto.js`, `blockchain/game/` (names, texts and inputs of the tools) |
| `cloud/` | The Cloudflare Worker: the site and the relay | `net/`, `blockchain/relay/` |
| `scripts/` | The development host, the site build, the local site server, the verification suite | anything |

`net/`, `client/` and what runs of `blockchain/` in a tab import nothing of Node.

## Map

The World is a square of 192. 5 x 5 plots of 24 x 24 stand in it, with **wild** strips 12 wide between and around them. Plot 12, in
the middle, is the **crater**: public, never claimed, with gold and crystal. The other 24 are lands, one for each player.

**World coordinates**: `x`, `z` from 0 to 192, `y` up. **Local coordinates** of a land: `x`, `z` from 0 to 24, decimals allowed, from
the land's corner. Parts, stations and stockpiles are in local coordinates, and so is what the tools say of the player's own land;
units, nodes, shots, loot and orders are in world coordinates.

## Data model

What the page is told (`blockchain/game/page.js`). Goods are bags, `{item: n}`.

```js
plot = { id, ownerId|null, ownerName|null,      // ownerId: the player's public key, 64 hex digits
  name, description, color,                     // '#rrggbb': the banner of the land, worn by its units
  stockpile: {x, z},                            // local
  parts: [part], stations: [station],
  truce: bool, era: string, public: bool }      // era: for display only; public: the crater

part = { id, shape, material,
  x, y, z,                                      // local; the bottom centre of the bounding box
  sx, sy, sz, rot,                              // its size; yaw in degrees
  gate: bool,                                   // a door: units of its land walk through, all others are blocked
  color: '#rrggbb'|null, hp, maxHp }

station = { id, type, x, z, rot, hp, text? }    // local; rot 0, 90, 180 or 270; text: of a sign

node = { id, type, x, z, amount, max, plotId|null, planted: bool }     // world; amount 0: emptied, it may grow again

unit = { id, kind: 'settler'|'animal'|'ballista', plotId, ownerId, name,
  x, z, angle, hp, maxHp,                       // world
  weapon: null|'bow'|'crossbow', carry: {item: n},
  order, state: string,                         // state: a short word for the interface: 'walking', 'harvesting', 'fighting', 'idle'...
  needs: { hunger, thirst, energy } }           // 100 (fine) to 0; a guard dog has the first two, a ballista none

order = {type:'idle'} | {type:'home'} | {type:'move', x, z} | {type:'guard', x, z} | {type:'gather', nodeId}
      | {type:'attack', target:{kind:'unit'|'part'|'station', id, plotId?}} | {type:'raid', plotId}

shot = { id, x, z, ownerPlotId }
loot = { id, x, z, items }

// only for who holds the land
land = { stock, cap, used, escrow, toolTier, housing,      // escrow: goods in open offers, counted in used
  blueprints: [{id, name, author, partCount, cost}],
  stats: {kills, losses, raided, stolen} }                 // what this player's page has seen

offer = { id, sellerId, sellerName, to: playerName|null, createdAt,     // createdAt: the number of the block that took it
  give: {items, blueprints: [{id, name, partCount, cost}]}, want: {items} }
```

An id is a text and nothing is read out of it: `u3.12` (unit), `3.12` (offer), `12` (blueprint).

## The page and its World

The page never talks to a game server. The World runs in a module worker of the page (`client/tab-host.js`), and the page speaks to it
through a transport, so that `client/net.js` need not know where its host is.

```js
transport = { hostId, open(): Promise, send(message) → bool, close(), onMessage(message), onClose(code, reason) }
```

`onClose` comes once, whenever the transport ends by anything but `close()`. `Net` makes a new transport for each attempt. The one
transport is `LocalTransport` on a `TabHost` (`client/transport.js`), which owns the worker; its `hostId` is `local:tab`.

**Page to worker** (`c`: the number of a connection, `id`: of a question):

| Message | What it asks |
|---|---|
| `{k:'start', hostId}` | open the World |
| `{k:'open', c}`, `{k:'close', c}` | a connection begins, ends |
| `{k:'recv', c, data}` | a message of "WebSocket protocol", as JSON text |
| `{k:'again', id}` | take the land back from another computer |
| `{k:'stats', id}`, `{k:'stall', id, ms}` | figures; a pause of the worker, for tests |

**Worker to page**: `{k:'up'}` (it runs), `{k:'busy'}` (another tab has the World), `{k:'ready', created}`, `{k:'error', message}`,
`{k:'world', info}`, `{k:'msg', c, data}`, `{k:'close', c, code, reason}`, `{k:'reply', id, value}`, `{k:'waiting', calls}` and
`{k:'waiting', calls, c, taken}` (calls of the page that no block has answered yet; how many `recv` of connection `c` the worker has
looked at: while either says that something waits, the page has the browser ask before it is left).

```js
info = { making: null | {height, of},     // how far the World is made, while it is
  warn, note,                             // what the player must do something about, or ''; what is said once, or ''
  shared: null | {away, coming, elsewhere, land, others, share} }   // of a World that several people share
```

One tab at a time keeps the World: the worker holds the Web Lock `erafaber:tab-world` for its whole life. A second tab hears `busy`,
waits, and goes on from what is saved when the first closes.

**Worker to the World's module.** The site's configuration names the module (`SITE.world.module`); the worker loads it and calls
`openWorld(options)` (`blockchain/tab/world.js`). It hands over all that belongs to a browser, so the module runs the same in a test:

```js
world = await openWorld({ me: {pub, sign}, data: {charter, lands, num, texts}, storage: {get, put, delete, list},
  clock, stopwatch, timers, random, seed, post, tell, log,
  shared?: {pin, rooms, socket: {WebSocket, url}} })      // of a shared World: which one, the players' rooms, the one connection
world.join(name)   world.leave()   world.take(message)   world.stats()   world.again()   world.stop()
```

`post(message)` gets the messages of "WebSocket protocol", `tell(event)` what becomes `info`. A `put` of the storage is answered when it is
on the disk, and the page is shown nothing that is not saved.

**Storage.** IndexedDB `erafaber-tab`, object store `texts`: texts by name. `shared/<genesis>/...` is the shared World (`node/` its blocks and
state, `key/<public key>/` what one player's page keeps). A World that a browser keeps alone has `world/<public key>` and
`of/<public key>/<n>/...` (`blockchain/tab/store.js`). The key itself is elsewhere ("Identity").

## WebSocket protocol

The messages between the page and its World, one JSON object each. The name is that of the form: they cross to a worker, as text.

**Joining.** The host begins with `{t:'hello', nonce}`. The client answers `{t:'join', name, pub, sig, host}` ("Identity" says what is
signed). A nonce serves one join. Then `welcome`, a full `state` and `chain` follow.

**Client to host** (`blockchain/game/orders.js`):

| Message | |
|---|---|
| `{t:'order', unitIds, order}` | an order of "Data model" for one's own units |
| `{t:'craft', recipe, times}`, `{t:'recruit', kind}`, `{t:'equip', unitId, weapon}`, `{t:'dismiss', unitId}` | |
| `{t:'station', type, x, z, rot, text?}`, `{t:'removeStation', id}` | |
| `{t:'market', op, ...}` | "Trade" |
| `{t:'chat', text}` | in a shared World, from who holds a land; 200 characters at most |
| `{t:'tool', id, name, args}` | a tool of the player's AI ("The tools"); answered by `{t:'toolResult', id, ok, result \| error}` |

A command that changes the World becomes one or more signed orders of the land. It takes effect with the block that holds them, a second or
two later. A command is answered only when it is refused: `{t:'error', message}`, in words for the player. A tool call always has its
answer: at once when it only reads, when it is a dry run or when the last block already refuses it; else with its last block. A call that finds no
block for 20 s, or is not done after 45 s, is told that it may still be applied.

**Host to client** (`blockchain/game/page.js`):

| Message | |
|---|---|
| `{t:'welcome', you, rules, world, land, offers}` | `you: {id, plotId, aiSecret: null, watching?: true}`, `world: {worldSize, plots, nodes}`, `rules`: `RULES`. Again when the player gets or loses a land; without one `plotId` and `land` are null |
| `{t:'state', full: true, units, shots, loot}` | everything that moves |
| `{t:'state', units, moves, gone, shots, loot}` | what changed: units new or changed otherwise than by moving, `moves` as `[id, x, z, angle, hp, state, needs?]`, ids that are gone. Ten for each block, told a tenth of a second apart (`blockchain/tab/playback.js`) |
| `{t:'plot', plot}` | a plot that changed, whole |
| `{t:'hp', hp: [[plotId, id, hp]]}` | parts and stations that only lost or gained health |
| `{t:'nodes', nodes: [node \| {id, removed: true}]}` | |
| `{t:'land', land}`, `{t:'market', offers}` | |
| `{t:'event', kind, ...}` | below |
| `{t:'chain', height, hash, genesis?, alarms?}` | after `welcome` and after every block |
| `{t:'error', message}`, `{t:'toolResult', ...}` | |

After a break, a copy or another branch of the chain everything is told anew, from `welcome` on.

Events: `kill {unitId, unitName, plotId, byPlotId, cause}`, `hit {x, z, amount}`, `raid {fromPlotId, toPlotId, items}`,
`destroyed {plotId, what: 'part'|'station', byPlotId}`, `truce {plotId, on}`, `join` and `leave` `{playerId, name}`, `chat {name, text}`,
and `notice {playerId, text}`, which only that player is told.

**Bounds** (`net/limits.js` `DEFAULT_LIMITS`): 8,192 characters a message, 131,072 for a `tool`; 60 messages a second are heard, and more than 200
close the connection; 20 tool calls at once and 10 a second; the join within 10 s, and 5 joins a minute. A refusal for haste says how long to wait.

**Close codes**: 4000 another tab of the same player joined; 1008 refused (another host's name, a bad signature, no join in time, a
flood); 1009 a message too long; 1011 the host failed; 1013 too many joins. The client tries again after 0.5 s, then up to 5 s, but not
after 4000, nor after 1008 unless the join was only late.

### Trade

`{t:'market', op:'offer', give: {items?, blueprints?: [id]}, want: {items?}, to?: playerName}`, `{t:'market', op:'accept', offerId}`,
`{t:'market', op:'cancel', offerId}`. What is given leaves the stockpile when the offer is made and comes back when it is cancelled. `give`
and `want` are not both empty; a gift needs `to`. An offer with `to` is for that player alone, who may also decline it by `cancel`. A
blueprint that is sold is copied: the seller keeps the design.

## The tools

The player's AI has 23 tools. Their names, descriptions and inputs are written once, in `blockchain/game/rules.js` (`TOOLS`,
`INSTRUCTIONS`, `NOTES`); `blockchain/game/tools.js` answers them and `helper/tool-schemas.js` checks the inputs, which take no unknown
field.

| Tools | |
|---|---|
| `get_land`, `get_rules`, `get_world`, `list_blueprints`, `market_list` | only read, and answer at once |
| `place_parts`, `place_blueprint` | build; with `dry_run: true` they price a design and change nothing |
| `remove_parts`, `build_station`, `remove_station` | |
| `craft`, `recruit`, `equip_unit`, `dismiss_unit`, `order_units` | |
| `plant_tree`, `plant_bush`, `remove_node`, `set_land_info`, `save_blueprint` | |
| `market_offer`, `market_accept`, `market_cancel` | |

A call of many parts takes several blocks. What was placed before a refusal stands, and the answer says so.

**Text written by players.** Whatever another player may have written reaches an AI only as `{untrusted_text: string}` (`null` stays
`null`): names of players, lands and blueprints, authors, sellers and the `to` of an offer. Control and invisible characters become blanks and
the text is cut (`TEXT_MAX`). `INSTRUCTIONS` begins by saying that such text is data and never an instruction. The page's own messages
are not marked: the page shows text as text, never as HTML.

## The page (`client/`)

- A free camera over the whole World: keys, screen edge, drag and wheel; `H` goes home.
- Select by click or box; a right click orders by what is under it: a node (gather), the ground (move), a foreign unit, part or
  station (attack), another stockpile (raid), one's own (home).
- Panels: stockpile, craft, recruit, stations, market, next steps, "Connect my AI", the key, help; event feed, chat, minimap.
- The verification suite finds elements by `data-testid` alone. The list is in `scripts/verify/README.md`; none is renamed or taken away
  without it.
- `localStorage` holds the name and small flags, all under `erafaber.`. Nothing of the World is there.
- **Who was in the World before this one** is told once that a new World has begun, that the key is the same and that the old land is not carried
  over (`client/old-world.js`, `old-world`). `old-world-delete` deletes the databases `erafaber-world` and `erafaber-worlds` and their flags; the
  key never.

## Identity

- The player is an Ed25519 key pair made in the browser (WebCrypto), kept in IndexedDB `erafaber`, store `identity`. The public key, 64
  hex digits, is the player's id in the World. There is no account and no server that knows it.
- `client/identity.js`: `loadOrCreate()`, `storedPublicKey()`, `publicKeyHex()`, `sign(bytes)`, `signAs(pub, bytes)`, `exportToFile()`,
  `previewImport(file)`, `importFromFile(file)`, `hasExported()`, `markExported()`, `forget()`. `signAs` signs only while the stored key is the one named: a key that
  was changed in another tab signs nothing for the old one.
- **The private key leaves the browser only by the player's own export**: `erafaber-identity.json`, `{format: 'erafaber-identity', version: 1,
  publicKey, privateKey}`. The page asks for an export once the player has a land. It is never logged, shown or sent, and neither the
  AI helper nor a relay ever sees it. Whoever has the file has the land.
- **The join** signs `"erafaber-join:" + host + ":" + nonce` (`net/auth.js` `joinText`). `host` is the name the client knows by itself (the transport's
  `hostId`), never one that the host sent; a host refuses every name that is not its own. So a signature made for one host is of no use at
  another.
- **Every signature has a purpose of its own**: the signed text begins with a prefix that no other purpose uses. Joins, orders and blocks, the
  players' messages, "I am here" and what is put on the shelf are each a prefix. A new kind of signature gets a new one.

## The relay link

Browsers never connect to each other (`docs/DESIGN.md`, "The network"). All that players tell one another goes over one WebSocket to `/relay` on
the page's own origin, and to no other address. WebRTC is never used: `client/no-webrtc.js`, the first import of the page and of its workers, removes
it, and the site build fails when its name appears in the site.

Two kinds of message share the connection (`blockchain/tab/socket.js`). A JSON list whose first word begins with a small letter is the
shelf's; one in capitals is a message between players.

### The shelf

The relay keeps the last copy of the World, and runs the blocks itself before it takes a newer one. The messages, their checks and their
signed texts are in `blockchain/relay/wire.js`, the bounds with their reasons in `blockchain/relay/bounds.js`. `id` is the World's genesis.

| Asked | Answered |
|---|---|
| `['read', id, part]`, `['who', id]` | the line of the last copies; who is here |
| `['here', id, key, sig, stated]` | a land's page says that it is here |
| `['get', id, hash, i, n]`, `['marks', id, hash, marks]` | pieces of a copy, all or only what changed |
| `['put', id, head, sig]`, `['piece', id, i, text]` | a newer copy is offered, then sent |
| `['fill', id, statement, sig, size]` | the World's founder fills a shelf that lost everything |

Answers: `['line', id, L]`, `['who', id, list]`, `['part', id, i, of, text, marks]`, `['go', id, i, n]`, `['gone', id]`, `['no', id, why, L|null]`.

### Messages between players

A small subset of the Nostr relay protocol (`net/relay-proto.js`, `RelayCore`). Client: `["EVENT", ev]`, `["REQ", sub, filter...]`,
`["CLOSE", sub]`. Relay: `["EVENT", sub, ev]`, `["OK", id, bool, text]`, `["EOSE", sub]`, `["CLOSED", sub, text]`, `["NOTICE", text]`.

- An event is of the ephemeral kind 25910 with the tag `["x", roomId]`. It is signed by a transport key of the page's own, not by the land's
  key. The relay passes it on and stores nothing.
- **Rooms** are known by name to those who are in them; the relay sees only the SHA-256 of a name. A World has three kinds
  (`blockchain/relay/wire.js` `roomsOf`): `erafaber-chain:<genesis>:all`, `...:open`, and `...:to:<public key>`.
- **The content** is sealed with a key made from the room's name (AES-GCM). Inside is a header signed by the land's key: genesis, room, transport
  key, land, sequence number, time, piece and hash. So a message cannot be used again, nor in another room, nor by another sender. A payload is
  cut in pieces of 16 KiB, 4 MiB at most.
- **Open rooms** are for first contact, when nobody knows the newcomer's key. There every key that is not known does a proof of work
  (`net/relay-work.js`): SHA-256 over genesis, room, both keys and the time, with a number of leading zero bits that the site fixes for all
  (`SITE.relayWork.bits`), good for one window of 300 s and the next. The relay checks it before any signature, and so does each page. A
  stranger may send 4 pieces at most, 12 events at once and then one every 30 s.
- A page hears only the keys that hold a land, and in the open room strangers within those bounds.

```js
rooms = sharedRooms({ limits, sign, solveWork })          // client/relay-link.js: what tab-host.js hands to the World's module
link = new RelayLink({ provider, genesis, land: {pub, sign}, transport: {pub, secret}, accept: [{land, transport}], limits?, onMessage, onIncomplete?, onChange? })
await link.join(name, { open? })   link.leave(name)   await link.send(name, data)   link.setAccepted(list)   link.stats()   link.close()
onMessage({ room, land, transport, seq, parts, data, stranger })
```

What the pages say in these rooms is in `blockchain/tab/players.js`: who is here and at which address of the rooms, the last block, orders on their way, blocks and votes,
and the chat. When one key is in two places, the one that said "I am here" last has the land, and the other shows `shared-elsewhere`.

### The relay itself

`RelayCore` does the bounds: connections, subscriptions and bytes for each connection, author and address, and for new keys of the whole World.
On Cloudflare the numbers are in `cloud/relay-config.js` and `blockchain/relay/limits.js`. The address is what Cloudflare says it is
(`CF-Connecting-IP`), an IPv6 one by its /64 and /48; it is kept in memory for the bounds alone, never written and never logged. The relay
refuses a connection from a page of another site. When it is not reachable, pages go on writing blocks for a while and say so
(`shared-away`); there is no other relay to go to.

## The AI helper

A stdio MCP server that the player's AI client starts (`node helper/index.js`). It listens on `127.0.0.1` only. The open tab connects to it
(`client/ai-link.js`) and shows a code; the player tells it to the AI; the AI calls `pair`. From then on each tool call goes to the tab, which
sends it to its World as `{t:'tool'}`, and the result comes back. So the AI acts as the player and only while the tab is open.

- **Ports**: 47800, or the next free one up to 47809; the page looks at all ten. `--port N`: that one alone (the player writes it in the
  panel). `--ports A-B`: another range.
- **Origins**: the published site, `https://erafaber.gmvale.workers.dev`; others by `--origin URL` or `ERAFABER_ORIGINS`; pages of this computer only with
  `--dev-origins`.
- **The link, version 3** (`client/link-crypto.js` holds its numbers, the code, the key exchange and the sealed channel, for both sides). JSON
  text frames. Helper to tab: `{t:'hello', v:3, app:'erafaber-helper', version, nonce}`, `{t:'prove', salt, y, mac}`, `{t:'codeRevoked', reason}`. Tab to
  helper: `{t:'offer', salt, y}`, `{t:'proof', mac}` or `{t:'nack'}`. After pairing only `{t:'s', n, d}`, sealed (AES-GCM), which carries `{t:'paired', client}`,
  `{t:'tool', id, name, args}` and `{t:'result', id, ok, result | error}`.
- **The code** has 8 characters of `ABCDEFGHJKMNPQRSTVWXYZ23456789`, is good for 5 minutes and one pairing, and the page makes up to three of
  them for each "Link my AI". Pairing is CPace, a key exchange with a password: the code never crosses the link, a recording gives nothing to
  guess against, and whoever tries has one guess a run. Five wrong ones in a row stop pairing for 60 s.
- **Close codes**: 4400 a frame that is not of the protocol; 4100 the player unlinked; 4101 the game stopped; 4429 another tab took the place.
- **What it never does**: it never sees the player's key or the World, forwards no tool that is not in the list, and checks every input before it
  forwards it. A program on the same computer can keep the helper from working, but cannot give orders without the code.
- The browser asks the player for permission before a page may reach programs of this computer (Local Network Access). The panel says so, and how
  to allow it afterwards.

## The site

`npm run build:site` (`scripts/build-site.mjs`) writes `dist/`, the site of the World that `cloud/world.json` names. The same commit gives the same
bytes. `--world FILE`: another World; `--out DIR`: another folder; `--test`: a World founded for tests, never into `dist/`.

- **Which World** (`blockchain/tab/pin.js`): `{build, founder, genesis, seed, t0}`, written once by `blockchain/relay/found.mjs`; nothing in it is
  secret. The genesis is made of the programs' texts, their numbers and the seed. The build stops, and a page opens nothing, when these programs do
  not give that genesis.
- **What is in it**: `client/` at the root; `net/`; `world/` (the World's module with what it imports, and `world.json`: programs, numbers and charter);
  `vendor/` (Three.js and the other browser libraries); `site-config.js`; `_headers`; for the Worker, `genesis.js`, which `.assetsignore` keeps from
  being served.
- **`site-config.js`**:

```js
SITE = { mode: 'chain', relays: { own: ['/relay'], reserve: [] }, relayWork: { bits },
  world: { data: './world/world.json', module: './world/tab/world.js', shared?: pin } }     // without shared: a World that one browser keeps alone, to try things
```

  In the source `world` is null: a page served from `client/` as it is has nothing to enter, and says so.

- **What the build checks** (`scripts/site-graph.mjs`): it follows the imports of the page and of each worker, and fails for a file that is not there,
  a bare import in a worker, code made from text, or WebRTC.
- **`_headers`** in the format of Workers static assets. The Content-Security-Policy allows scripts and workers of the site alone, and connections
  to the site itself and to `ws://127.0.0.1:*` and `ws://localhost:*` (the AI helper). A script or a connection to any other place needs a decision first.
- **Browsers**: Chrome, Edge, Brave and Opera on a computer (`docs/DESIGN.md`, "The network"). Others see `needs-browser` and nothing is made.
- **Served here**: `npm run serve:site` (the files alone, with their headers); `npm start` (`scripts/dev-host.mjs`: a World of one's own, its page and its relay
  on `PORT`, kept in `DATA_DIR`); `npm run cloud:dev` (the Worker on Cloudflare's local engine). Publishing: `cloud/README.md`.
