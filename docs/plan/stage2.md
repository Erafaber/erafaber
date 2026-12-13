# Stage 2 — static site, players connect directly

Goal: the game is a static site. The browser tab is the node: it runs the simulation and
either hosts a world or joins one hosted by another tab. The Node server stays as a
development host and for the tests. `docs/DESIGN.md` has the reasons; this file is the
contract for the agents building the stage. `docs/plan/features.json` tracks the
deliveries (`passes` is set to true only after the verification suite covers and passes it).

## Layout

```
sim/      the simulation and everything that must run in both Node and a browser.
          No Node imports, no DOM. (world, units, needs, market, nav, rules, config, dmath,
          emitter, world-geom, state-delta, host, tools, auth)
server/   the Node development host: index.js (HTTP, WebSocket), mcp.js (HTTP MCP endpoint),
          storage.js (file storage), tool-schemas.js (zod schemas of the MCP tools)
client/   the browser client: rendering, HUD, transports, the in-tab host worker
helper/   the stdio MCP helper an AI client launches to reach an open tab
scripts/  verify suite, site build, static dev server
dist/     build output (not committed): the static site
```

## GameHost (`sim/host.js`)

Everything `server/index.js` does today between a socket and the `World`, without the
socket. One implementation serves the Node server, the in-tab worker and remote peers.

```js
export class GameHost {
  // world: a World. auth: see sim/auth.js (null = accept any join, for tests).
  // hostIds: required with auth: the names this host answers to, as clients sign them
  // (array, or a function returning one). limits: { maxMsgPerSecond, ... }.  log(text): optional.
  constructor({ world, auth = null, hostIds = null, limits = {}, log = null })

  // A connection is anything that can deliver JSON messages to one client.
  // send(msg) delivers a message object to that client; close(code, reason) drops it.
  // Returns a connection id.
  open({ send, close, remote = null })          // remote: opaque address string for rate limits
  receive(connId, msg)                           // a parsed message from that client (may be async for join)
  closed(connId)                                 // the client went away

  advance(ticks = 1)                             // world.tick() `ticks` times, then flush outgoing messages
  // The caller owns real time: it calls advance() from its own loop. GameHost never uses a clock.
}
```

- The client/host protocol is the WebSocket protocol in `SPEC.md`, unchanged, plus:
  - `join` carries the player's identity proof (see Identity) instead of a token.
  - `{t:'tool', id, name, args}` → `{t:'toolResult', id, ok, result | error}`: runs one MCP
    tool for the connection's player through `sim/tools.js`. This is how a helper-linked AI
    acts through a tab.
  - `welcome.you` carries `aiSecret`: a random secret for this player, used as the bearer
    token of the Node server's HTTP MCP endpoint. Never sent to anyone else.
- `GameHost` keeps the per-connection rate limits and validation that `index.js` has today.
  Per-IP limits stay in `server/index.js` (they need the socket).

## Tools (`sim/tools.js`)

```js
export const TOOLS = [{ name, description, handler(world, playerId, args) → result object }, ...]
export const INSTRUCTIONS                       // the text that teaches an AI the game
export function callTool(world, playerId, name, args)   // → result; throws Error for the AI
```

The handlers are today's `mcp.js` tool bodies (including `analyze`, `worldOverview`,
`needsReport`). Argument *shapes* are validated where zod is available
(`server/tool-schemas.js`, used by `server/mcp.js` and by `helper/`); the handlers and the
`World` validate values, as they do today.

## Identity (`sim/auth.js`, `client/identity.js`)

- The player's identity is an Ed25519 key pair generated in the browser (WebCrypto),
  stored in IndexedDB as a non-extractable-by-default pair plus an explicit export.
- `client/identity.js`: `loadOrCreate()`, `publicKeyHex()`, `sign(bytes) → hex`,
  `exportToFile()` / `importFromFile(file)` (a small JSON file; the game insists on an
  export when a land is first claimed), `forget()`.
- Join: the host sends `{t:'hello', nonce}` when a connection opens; the client answers
  `{t:'join', name, pub, sig, host}` where `sig` signs `"erafaber-join:" + host + ":" + nonce`
  (`joinText(host, nonce)`). `host` is the host the client believes it joins, known on its own
  and never taken from the host: the `host` of the WebSocket URL it opened (`location.host` for
  the page's own server), `local:<worldId>` for the world in the tab. The host refuses a
  `host` that is not one of its own `hostIds`. This stops a malicious host from relaying another
  world's nonce to a victim and forwarding the victim's signature there.
- `sim/auth.js`: `createAuth()` → `{ newNonce(rng) , verifyJoin({pub, sig, nonce, hostId}) → Promise<boolean> }`
  using `globalThis.crypto.subtle` (present in Node and browsers). The `World` stores the
  public key where it stored the token (`player.token` becomes `player.pub`; it is not a
  secret and is part of the hashed state).

## Transports (`client/transport.js` and friends)

```js
// What client/net.js talks to. Three implementations.
transport = { hostId, open(): Promise<void>, send(msg) → bool, close(), onMessage(msg), onClose(code, reason) }
```
- `hostId`: the name the join signs (see Identity), known by the client on its own.
  `onMessage` gets parsed message objects. `onClose` fires once when the transport ends for any
  reason other than `close()` (a failed `open()` included). `Net` makes a fresh transport per
  connection attempt (`new Net(handlers, makeTransport)`).
- `WebSocketTransport(url)`: the Node development host. `hostId` = the URL's host.
- `LocalTransport(localHost)`: a connection to the `GameHost` in a Web Worker of this tab
  (`client/host-worker.js`). `LocalHost(worldId)` owns the worker (one per page, shared by its
  connections): `start()`, `ready`, `onStatus(status, detail)` ('starting', 'busy', 'ready',
  'error'), `save()`, `stats()`. `hostId` = `local:<worldId>`; the worker's `GameHost` has real
  auth and answers to that name only. Messages cross the worker boundary as JSON text, like a
  WebSocket. The world is saved through `client/idb-storage.js`: `await openIdbStorage(key)`
  loads the save into memory, then `read()` / `write(text)` / `backup(suffix)` behave like
  `memoryStorage` (synchronous for `World`), with atomic single-writer writes to IndexedDB in
  the background and `flush()`.
- `RelayLink` (`client/relay-link.js`): how tabs reach each other. Tabs never connect to each
  other directly (`docs/DESIGN.md`, "The network"): every message goes through a relay, and
  WebRTC must not be initialised anywhere (the page and the workers remove
  `RTCPeerConnection`; the site build fails if the name appears in `dist/`). A link joins
  *rooms* by name (hashes, never readable names) and may hold several at once. Two providers
  behind one interface: `broadcast` (BroadcastChannel between tabs of one browser: tests and
  the verification suite, no network) and `relay` (WebSocket to relays that speak a small
  subset of the Nostr relay protocol: ephemeral events, subscriptions as rooms). The same
  provider talks to the project's relay function on Cloudflare and, as a reserve, to public
  relays; the page tells the player when it is on the reserve, because those operators see
  the player's address. Every message is signed by a land key with domain separation (never
  usable as a join or in another room), bounded in size and rate, and messages from keys the
  chain does not know are not listened to, except in *open* rooms: first contact (a newcomer
  knows only the genesis, so its claim and the answer to it cannot come from known keys). An open
  room hears any key, flags its messages `stranger: true` (the sender is the land key that signed
  it, nothing more), requires a proof of work of every key it does not know (below), and holds
  strangers to small payloads (at most 4 pieces, 64 KiB) and to budgets charged only once the work and
  the land signature have verified: per stranger land key (12 events at once, then one every 30 s) and,
  all strangers together, on what is delivered (60 burst, 20 a second). Blocks, commands and
  snapshots travel in closed rooms; `one-world` decides what an open room carries (a claim, the
  current list of land and transport keys a newcomer then checks against the chain). The snapshot is
  sent by keepers in a closed room once the newcomer has accepted their keys: no work per piece.

  ```js
  // client/relay-link.js (delivery relay-link; decisions and the protocol subset: NOTES.md "Relay link")
  link = new RelayLink({ provider, genesis, land: {pub, sign(bytes)}, transport: {pub, secret},
                         accept: [{land, transport}], limits?, onMessage, onIncomplete?, onDrop?, onChange? })
  await link.join(name, {open?}) → roomId  // several rooms; relays see only roomId = SHA-256 of the name;
                                           // open: also hears keys outside accept (first contact)
  await link.prepare(name) → stamp         // an open room's proof of work, searched ahead (send does it anyway)
  link.leave(name)
  await link.send(name, data) → {seq, parts, ids}   // string or bytes, up to 4 MiB, split in 16 KiB pieces
  link.setAccepted([{land, transport}])    // whom it listens to (the relay subscription filters by authors)
  link.stats() / link.close()
  onMessage({room, roomId, land, transport, seq, parts, data, relay, stranger})
  onIncomplete({room, roomId, land, first, count, missing})   // a split payload that cannot complete
  provider = broadcastProvider() | relayProvider({own: [urls], reserve: [urls]})   // usingReserve(), relays()
  limits = siteWork(SITE)                  // the site's fixed difficulty: SITE.relayWork {bits} (build-site --work-bits)
  solveWork = defaultSolver()              // a page: a worker (client/work-worker.js); elsewhere: this thread in slices
  relayStatus()                            // window.__game.relay: the newest open link's stats(), or null
  // client/relay-crypto.js: newTransportKey(), transportKeyFrom(secret), roomFromName(name)
  // sim/relay-work.js: WORK, landCommit, checkStamp(ev, genesis, roomId), solveWork
  // sim/auth.js: relayMessageBytes(header, piece), verifyRelayMessage(header, piece, sig)
  ```
  - The wire: one Nostr event per piece (NIP-01 subset in `sim/relay-proto.js`): ephemeral kind 25910, tag
    `["x", roomId]`, signed by the sender's transport key (secp256k1, per world, replaceable, registered
    next to the land key: `one-world`); its content, sealed with the room key, holds a header signed by the
    land key over `"erafaber-relay-msg:v1\n"` + genesis, room, transport key, sequence number, time, piece
    numbers, payload hash, followed by the piece. In an open room the event also has the tag
    `["pow", lc, window, nonce]` (the proof of work; NIP-13 is not used).
  - The proof of work (`sim/relay-work.js`; NOTES.md "Proof of work"): SHA-256 of
    domain | genesis | room id | transport key | lc | window | nonce with `bits` leading zero bits, where
    lc = SHA-256(domain | genesis | room id | land key) and window = floor(t / 300 s); valid while the
    event's `created_at` is in that window or the next. Bound to the world, the room, both keys and a
    recent time; one hash checks it. One stamp covers a stranger key's session in that room (its claim,
    retries and follow-ups) for its window. The difficulty is FIXED by the site, the same for every tab
    (`SITE.relayWork.bits`, default 21: about 1 to 2 s on a mid-range laptop, in a worker); nothing in the
    link depends on having heard earlier traffic. Order of the checks for a stranger's event: per-relay
    pre-check bucket, age, the proof of work (ONE hash and nothing else; all three before queueing), then
    id, unseal, header, the stamp bound to the land key, land signature, replay, then the per-stranger-key
    bucket and the shared cap on what is delivered.
  - The relays: `dist/site-config.js` `relays: {own, reserve}` (written by the site build; own = `["/relay"]`,
    the project's relay function on the site's own origin, which `siteRelays(SITE)` resolves against the
    page's address); the reserve is used only while no own relay serves. The CSP's `connect-src` lists
    exactly the reserve hosts (and any other own relay given as a URL) plus the helper's loopback ports; the
    same-origin relay is covered by `'self'` ("Site build" below says the same).
  - Receiving costs native cryptography only until a land signature has verified (id hash, unseal,
    Ed25519): a relay can fabricate events naming an accepted key and a joined room, so the link does not
    run the pure-JavaScript Schnorr check on receive (relays do; the land signature binds the transport
    key), and each relay has its own queue and budget. The relay (`RelayCore`) charges an author's budget
    only for events that key really signed, and charges the cost of checking to the connection; open-room
    events (a `pow` tag, or a room in `limits.openRooms`) also to a per-SOURCE bucket, the source being what
    the caller of `core.open(send, close, {source})` names (`scripts/dev-relay.mjs`: the socket's address);
    with `limits.work = {genesis, bits}` it checks their proof of work itself (`OK false "pow: ..."`); with
    `limits.worldNewKeys` (`{burst, perSecond}`, off by default; `scripts/dev-relay.mjs --world-new-keys
    B,S`) it holds a World-wide ceiling, one `RelayCore` being one World, on open-room events from
    transport keys not seen in its open rooms before, whatever their addresses, charged only once the work
    and the signature verified (`OK false "rate-limited: too many new keys in open rooms of this World"`).
    It requires `limits.work` (the constructor and `--world-new-keys` without `--genesis` refuse it): a
    stamp is bound to its transport key and the relay checks it against the key that signed, so each unit
    of the ceiling costs an attacker one search; without the work checked a new key would cost nothing.
    There is deliberately no per-EVENT World ceiling: the relay has no per-stranger-key budget like the
    tabs (12 at once, then one per 30 s), only a per-author bucket of 60 events a second, so one key with
    one stamp could spend such a ceiling from many addresses and get every newcomer's claim and every
    keeper's answer refused; without one, those events reach the tabs, which drop all but about 12 per
    stamp.
  - What `cloud-relay` does with it (`cloud/`; decisions, costs and what local mode could not show:
    NOTES.md "Cloud relay"): ONE Cloudflare Worker serves `dist/` as static assets (with `dist/_headers`)
    and, at `/relay` on the same origin, passes every WebSocket to ONE Durable Object per World
    (`WorldRelay`, named from the World's genesis id) that runs `RelayCore` with `cloud/relay-config.js`
    `cloudLimits` (the World genesis and `SITE.relayWork.bits` read from the same `dist/site-config.js`
    as the page; open rooms from `SITE.relayOpenRooms`, room names with `{genesis}`, which `one-world` fills
    in) and the Worker's own bounds (`CLOUD`: 256 connections, 16 per source, 32 per IPv6 /48, new
    connections and waiting frames per source, at most 4 MiB sent and not yet read per connection; when
    full, a place held without a subscription or without an accepted event for 60 s is reclaimed). The
    address is `CF-Connecting-IP` only (`CF-Connecting-IPv6` would be client-sent on workers.dev). A tab the
    relay refuses (429, 503) or reclaims goes to the reserve, where tabs on the own relay do not listen:
    `one-world` must handle that partition (tell the player, or have own-relay tabs listen on the reserve
    too). Sockets use the standard WebSocket API, not hibernation, so the object and
    RelayCore's state stay in memory while anyone is connected. `RelayCore` gained an optional per-source
    budget on the cost of checking every event (`sourceEvent*`, `sourceBytes*`; off in the dev relay). The
    Worker refuses upgrades from another site's `Origin`, logs nothing, and Workers Logs are off.
    `npm run cloud:dev` runs it locally (`wrangler dev --local`); `test/cloud.test.js` runs the relay tests
    of `test/relay.test.js` against it unchanged. The contract it was built to: run `RelayCore` where all connections of
    the World meet (for example one Durable Object for the World), so every socket of a source shares its bucket,
    and pass as `source` the client's address from `CF-Connecting-IP` (IPv4 whole, IPv6 its /64, so one
    host cannot rotate through its block), never logged or stored beyond the bucket map (least recently
    used, `maxSources`); configure `openRooms` with the World's open room id(s) and `work: {genesis of the
    World, bits: SITE.relayWork.bits}`, so its relay refuses open-room events without valid work before
    the signature check and limits join requests per address (`openBurst` / `openPerSecond`: start with 10
    burst and one per 6 s, tune from what keepers' answers need); answer `rate-limited` with the wait. A
    per-address limit alone does not stop someone holding many addresses from bringing in key after key, so
    it must also set `worldNewKeys` (start with 20 burst, 2 a second: newcomers and the keepers who answer
    them are few), tuned from what joins need; and no per-event World ceiling (see above). What remains
    (accepted): an attacker doing real work, one search per key, can still fill the new-key ceiling and
    the tabs' shared cap for strangers and so crowd newcomers out while it keeps searching; keys already
    in are bounded only per author and per address. The reserve relays do none of this: there the tabs'
    own checks are the only defence (NOTES.md "Proof of work", the residual).
  - Why this part grew: `one-world` builds on this interface, so it is written into the contract. Open rooms
    were added after review: without them the second player of the World could not join through it. The
    proof of work was added after the next review: without it anyone could fill the strangers' shared
    budget with junk from fresh keys and stop every newcomer. `one-world` must resend a claim that gets no
    answer: a few seconds apart at first, then at most once per 30 s (the receivers' per-key budget is 12
    at once, then one every 30 s). A retry may reuse the stamp while its window is valid (`send` does: the
    link searches again only when the window has passed), and needs nothing the newcomer could have missed:
    the difficulty is the site's, not learned from the room.

The worker drives ticks from its own timer with bounded catch-up; a hidden or throttled
tab simply falls behind and catches up (the simulation is deterministic and fast). One tab
hosts a given world at a time (Web Lock `erafaber:world:<worldId>`; a second tab says so and
takes over when the first closes).

The page knows how it is served from `site-config.js` (`client/site-config.js` says `mode: null`
and the page asks `/api/health`; the site build writes `mode: 'static'`): on the Node host it
joins the server, on the static site it hosts its world in the tab.

## The AI helper (`helper/`)

A stdio MCP server the AI client launches (`node helper/index.js`, later `npx erafaber-helper`).
It listens on `127.0.0.1` only. The open tab connects to it (`client/ai-link.js`) and
shows a one-time pairing code; the player tells their AI the code; the AI calls the
helper's `pair` tool; from then on every game tool call is forwarded to the tab as a
`tool` message and the result returned. The helper checks the `Origin` of the tab, never
sees the player's key, and refuses anything that is not a known tool.

- Ports: 47800, else the next free one up to 47809 (the page scans that range); `--port N` for
  exactly N (the player enters N in the panel), `--ports A-B` for another range.
- Origins: the published site (`https://erafaber.pages.dev` in the code today; the `deploy`
  delivery replaces it with the real `workers.dev` address),
  `--origin URL` / `ERAFABER_ORIGINS`, and loopback development pages only with `--dev-origins`.
- Link protocol v3 (JSON text frames; `client/link-crypto.js` is the one module both sides import
  for the protocol's numbers, the code, the key exchange and the sealed channel): helper → tab
  `{t:'hello', v:3, app:'erafaber-helper', version, nonce}`, `{t:'prove', salt, y, mac}`,
  `{t:'codeRevoked', reason}`; tab → helper `{t:'offer', salt, y}`, `{t:'proof', mac}` |
  `{t:'nack'}`; after pairing only sealed frames `{t:'s', n, d}` (AES-GCM) carrying `{t:'paired',
  client}`, `{t:'tool', id, name, args}` and `{t:'result', id, ok, result | error}`. Anything else
  closes the link (4400). The tab closes with 4100 when the player unlinks and 4101 when its game
  stopped. The page makes the code and offers a pairing run to every helper it finds. Pairing is
  CPace (a PAKE over X25519): the code never crosses the link, a recording of a pairing gives
  nothing to test guesses against offline, an active attacker gets one guess per run (limited on
  both sides), and the session keys are ephemeral. What it does not protect against (a local
  program denying service, a player reading the code to the wrong program): `NOTES.md` "AI helper".
- Code: 8 characters of `ABCDEFGHJKMNPQRSTVWXYZ23456789`, 5 minutes on the tab's clock (3 codes
  per "Link my AI", then the tab stops waiting), single use; 5 wrong codes in a row lock pairing for
  60 s; nothing a helper connection sends changes the code on screen.
- Tools: `pair` plus `sim/tools.js` `TOOLS` with the descriptions and `server/tool-schemas.js`
  schemas, validated before forwarding. The tab sends `{t:'tool', id:'ai:<n>', name, args}` to its
  host over its existing game connection, so the call acts for the tab's player.
- Message size: GameHost accepts a `{t:'tool'}` message up to `maxToolMessageChars` (128 KiB;
  other messages stay at 8192), so every call the schemas allow (`place_parts` with 200 parts)
  is forwarded whole, as on the Node host.
- Browsers: an https page may open `ws://127.0.0.1` (mixed-content exemption for loopback IPs in
  Chromium and Firefox); Local Network Access (Chromium 147+, Firefox 153+) makes the browser ask
  the player for the "apps on this device" permission first. The panel says so, and says how to
  allow it when the permission is denied. Details and sources: `NOTES.md` "AI helper".

## Site build

`node scripts/build-site.mjs` writes `dist/`, the static-assets directory of the project's
Cloudflare Worker (`cloud/wrangler.jsonc`; Cloudflare Pages became part of Workers): `client/`, `sim/`,
the Three.js build and other browser dependencies under `vendor/`, and a `_headers` file (the format
Workers static assets apply to every file they serve; at most 100 rules and 2000 characters a line,
which the build checks) with a Content-Security-Policy (`script-src 'self'`, `connect-src 'self'` plus
exactly the relay hosts of the configuration (no blanket `wss:`; the project's own relay is the path
`/relay` on the site's origin and needs no host; see RelayLink above) and `ws://127.0.0.1:*` /
`ws://localhost:*` for the helper, `object-src 'none'`,
`base-uri 'none'`, `frame-ancestors 'none'`, `worker-src 'self'`). It also writes
`site-config.js` (`mode: 'static'`, the genesis constants, `relays`, `relayWork`, `relayOpenRooms`; the
relay function reads the same file) and walks the module graph of the page and of every module
worker it starts (`new Worker(new URL('./x.js', import.meta.url))`; a worker sees no import
map, so a bare import there fails the build). The build needs nothing outside `client/`, `sim/` and
`scripts/`. `--own-relay URL|PATH` replaces the own relay, `--no-own-relay` leaves it out (a site with
the reserve only), `--reserve-relay URL` replaces the reserve. `node scripts/serve-site.mjs` serves `dist/` locally with the same headers (`--relay`: also a
RelayCore at `/relay`); `npm run cloud:dev` runs the Worker itself locally. No bundler for the site
(Wrangler bundles the Worker).

## The chain (`sim/chain.js`, delivery `chain-core`)

The solo game runs on its own chain; `relay-link` and `one-world` build on the same module
unchanged. Formats: `SPEC.md` "Chain". Decisions: `NOTES.md` "The chain".

```js
// sim/chain.js (portable: no Node, no DOM, no wall clock; WebCrypto for SHA-256 and Ed25519)
genesisId({seed, t0, rules, name}) → Promise<hex>        // name 'world' | 'solo:<worldId>'
soloGenesis(SITE.genesis, worldId)                       // the genesis of a world of one browser
signCommand(c, sign) / verifyCommand(c, s, gid)          // land commands, domain "erafaber-command:v1\n"
chooseBranch(a, b, {nowMs, t0, lands}) → 'a' | 'b'       // the one-chain rule (pure)
replayChain(exported, {makeWorld, now?}) → {node, world, results, alarms}

class ChainNode extends Emitter {
  static create({ world, genesis, keeper?, landSigner?, keepers?, keeperOk?, upgrades?, makeWorld?, now?,
                  base?, head?, blocks?, checkpoints?, pending? })   // no base: a new chain from the genesis world
  // pending: saveState().pending saved with the world at the end of the last one; sealed by `keeper` at start-up
  saveState() → {head, pending}   // what a save made now holds, nothing cut or signed (a closing tab); every draft passes checkBlock's form checks
  static anchorFrom(world, genesis) → base                  // a world saved before chains as height 0
  // keeper = {pub, sign(bytes)}: this node orders blocks. landSigner(pub, bytes): signs its own lands' commands.
  // keeperOk(pub, height): who may sign a block (default: pub in keepers). now(): wall-clock ms.
  submit(pub, k, a) → Promise    // keeper: signed, applied at once at the current tick, recorded; else emitted as 'outgoing'
  input(k, a)                    // keeper input (offline {id})
  receiveCommand({c, s})         // keeper: a command from another node, applied at the start of the next tick
  step()                         // keeper: one tick; a block is cut at every whole second
  cut({snapshot}) / sealed()     // close the open block now (null while its last entry is at the current tick) / wait for the signatures
  receiveBlock(block) → {ok, error?, alarm?}   // follower: checked, re-run, alarm on a state mismatch
  adoptBranch(forkHeight, blocks) → {ok, discardedTicks, ...}   // move to the winning branch
  setKeeper(keeper | null)       // the keeper changes; a follower keeps re-running blocks
  scheduleUpgrade(v)             // a solo chain switches rules at its next block
  exportChain() / headData()
  // events: 'block' {block, snapshot?, checkpoint?}, 'alarm', 'reorg', 'outgoing' {c, s}, 'error'
}
```

- **Commands.** Everything a player or their AI changes is a command signed by the land's key:
  joins, the WebSocket commands, tool calls that change the world, a `touch` for read-only tool
  calls. Going offline is a keeper input. `GameHost({ledger: node})` turns its messages into
  commands; without a ledger (the Node development host) it acts directly, as before.
- **The keeper** orders commands into blocks. In the solo game the tab is always its keeper,
  with a keeper key made for the world and kept with it (`keeper:<worldId>` in IndexedDB); the
  player's land key (`client/identity.js` `signAs`) signs the player's commands in the worker.
  `one-world` passes its own `keeperOk` (the rotation by lot), calls `setKeeper` when the role
  passes, forwards `'outgoing'` commands to the keeper and blocks to followers through
  `relay-link`, and gives `chooseBranch` the lands that existed at the fork.
- **What the keeper may put in a block.** Every block a keeper cuts passes `checkBlock`: land
  commands fill at most `MAX_BLOCK_ENTRIES - KEEPER_INPUT_RESERVE` entries and `BLOCK_CHARS_BUDGET`
  characters, and one land at most `MAX_LAND_ENTRIES` entries and `MAX_LAND_CHARS` per block; what
  does not fit waits in the inbox for a later tick (bounded in all and per land), and the keeper's
  own `submit` is refused. `one-world` keeps these budgets; a keeper rotation must not lift them.
- **Role changes and blocks in flight.** `receiveBlock` re-checks, after its asynchronous
  signature checks, that the node is still a follower, that the block still follows the head and
  that the world is at its first tick; otherwise `{ok: false, error: 'the chain moved'}` (or 'this
  node is the keeper') and nothing changes. `one-world` may call `setKeeper` at any time.
- **Clock.** The chain advances only while a keeper runs it; a closed tab's world sleeps. No block
  reaches a tick beyond the real time since `t0`; followers allow 5 s of clock skew.
- **Rules.** `sim/rule-versions.js`: a version takes effect at an agreed height (the World: its
  `heights.world`; a solo chain: the block after its keeper started with the new code) and every
  node switches there, running the version's `upgrade(world)`. `rulesVersion(world)` lets code keep
  the old behaviour before the switch.
- **Storage (worker).** `client/idb-storage.js` `openChainStore(worldId)`: the head snapshot and its
  chain state, the blocks, the checkpoints and the pruning are written in one transaction, every
  5 s and when the page is hidden or closes. A save the page asks for (hidden, closing) is written
  at once, with nothing cut, hashed or signed first: the world as it is plus the unsigned blocks,
  the open block included (`pending`), signed at the next start-up. Every block or draft a keeper
  makes (cut, a save's drafts, the drafts sealed at start-up) passes the follower's checks (one
  function, `checkBlock`'s form part): an entry is applied before the tick after it, so the block
  that holds an entry recorded at the current tick ends after that tick (a save's open block one
  tick past the saved world: the start-up runs it; `cut()` waits for the next step). History kept: the last 3 checkpoints (one every 600
  blocks, 10 min) and every block after the oldest (20 to 30 min); older blocks are pruned. Start-up
  loads the head snapshot (no replay). A `{v: 1, text}` save from before chains becomes height 0
  (the anchor) of a new chain: nothing is lost.
- **Page.** Read only: `chain-height` (block height under the minimap), `chain-alarm` (the state
  hash alarm), `chain-discarded` (minutes discarded by a move to another branch). Test hooks:
  `window.__game.chain` `{height, hash, genesis, alarms, lastAlarm, discarded, exportBlocks(),
  stats()}`; `local.stats().chain`.
