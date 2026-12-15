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
          emitter, world-geom, state-delta, host, tools, auth, chain, commands, rule-versions,
          relay-proto, relay-work, world-chain, world-node)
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
  // clock(): optional, seconds, the clock of the rate windows (default world.time; delivery pre-publish-fixes:
  // the World's tab gives real time, its world stands still while the tab is held or hears no block)
  constructor({ world, auth = null, hostIds = null, limits = {}, log = null, clock = null })

  // A connection is anything that can deliver JSON messages to one client.
  // send(msg) delivers a message object to that client; close(code, reason) drops it.
  // Returns a connection id.
  open({ send, close, remote = null })          // remote: opaque address string for rate limits
  receive(connId, msg)                           // a parsed message from that client (may be async for join)
  closed(connId)                                 // the client went away

  advance(ticks = 1)                             // world.tick() `ticks` times, then flush outgoing messages
  // The caller owns real time: it calls advance() from its own loop. GameHost never reads a clock of its own.
}
export function retryWait(ms) → {ms, text}      // a wait an AI can obey: rounded up to 0.1 s, at least 0.1 s
```

- The client/host protocol is the WebSocket protocol in `SPEC.md`, unchanged, plus:
  - `join` carries the player's identity proof (see Identity) instead of a token.
  - `{t:'tool', id, name, args}` → `{t:'toolResult', id, ok, result | error}`: runs one MCP
    tool for the connection's player through `sim/tools.js`. This is how a helper-linked AI
    acts through a tab.
  - `welcome.you` carries `aiSecret`: a random secret for this player, used as the bearer
    token of the Node server's HTTP MCP endpoint. Never sent to anyone else.
- `GameHost` keeps the per-connection rate limits and validation that `index.js` has today.
  Per-IP limits stay in `server/index.js` (they need the socket). Every rate refusal an AI can get says
  how long to wait (`retryWait`): GameHost's tool bucket, the helper's own bucket and calls in flight
  (`helper/link.js`), the page's calls in flight (`client/ai-link.js`), the World's share and its calls
  waiting (`sim/world-node.js`).

## Tools (`sim/tools.js`)

```js
export const TOOLS = [{ name, description, handler(world, playerId, args) → result object }, ...]
export const INSTRUCTIONS                       // the text that teaches an AI the game
export function callTool(world, playerId, name, args)   // → result; throws Error for the AI
```

The handlers are today's `mcp.js` tool bodies (including `analyze`, `worldOverview`,
`needsReport`). Text written by players reaches the AI marked, bounded and cleaned:
`{untrusted_text}` (`playerText`, `TEXT_MAX`; the fields: `SPEC.md` "MCP"), and `INSTRUCTIONS` starts
with `UNTRUSTED_WARNING` (both MCP servers). Argument *shapes* are validated where zod is available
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
  snapshots travel in closed rooms; what the World's open room carries (a hello, the roster of land and
  transport keys a newcomer then checks against the chain, a claim, a request for a snapshot) is in
  "The World's node" below. The snapshot is
  sent by keepers in a closed room once the newcomer has accepted their keys: no work per piece.

  ```js
  // client/relay-link.js (delivery relay-link; decisions and the protocol subset: NOTES.md "Relay link")
  link = new RelayLink({ provider, genesis, land: {pub, sign(bytes)}, transport: {pub, secret},
                         accept: [{land, transport}], limits?, onMessage, onIncomplete?, onDrop?, onChange?,
                         seqs? })          // seqs: a Map shared by several links of ONE land in this realm: one
                                           // sequence counter per room (else a receiver hearing both drops the
                                           // older link's events as replays; the World's node passes one)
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
    as the page; open rooms from `SITE.relayOpenRooms`, room names with `{genesis}`, filled in by
    `world-node`) and the Worker's own bounds (`CLOUD`: 256 connections, 40 per source, 64 per IPv6 /48 (16 and 32
    until `world-node`: 24 lands and watchers behind one address), new
    connections and waiting frames per source, at most 4 MiB sent and not yet read per connection; when
    full, a place held without a subscription or without an accepted event for 60 s is reclaimed). The
    address is `CF-Connecting-IP` only (`CF-Connecting-IPv6` would be client-sent on workers.dev). A tab the
    relay refuses (429, 503) or reclaims goes to the reserve, where tabs on the own relay do not listen:
    `one-world` must handle that partition (tell the player, or have own-relay tabs listen on the reserve
    too). Sockets use the standard WebSocket API, not hibernation, so the object and
    RelayCore's state stay in memory while anyone is connected. `RelayCore` gained an optional per-source
    budget on the cost of checking every event (`sourceEvent*`, `sourceBytes*`; off in the dev relay). The
    Worker refuses upgrades from another site's `Origin`, logs nothing, and Workers Logs are off.
    `npm run cloud:dev` runs it locally (`wrangler dev --local`); `test/real/cloud-shared.test.js` runs the relay tests
    of `test/real/relay.test.js` against it unchanged. The contract it was built to: run `RelayCore` where all connections of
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
joins the server, on the static site it runs this browser's node of the ONE World in the tab
(`one-world`: "The World on the site" below; the solo world is no longer offered there, and
`LocalHost`/`client/host-worker.js` stay for solo saves and their tests).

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
  host over its existing game connection, so the call acts for the tab's player. On the World's page the
  answer is the one recorded in the block that holds the call ("The World's node", "Calls and their
  answers"; "The World on the site", "The player's AI").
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
`site-config.js` (`mode: 'static'`, the genesis constants, `worldBlock1`, `worldFounding`, `relays`, `relayWork`,
`relayOpenRooms`; the relay function reads the same file) and walks the module graph of the page and of every module
worker it starts (`new Worker(new URL('./x.js', import.meta.url))`; a worker sees no import
map, so a bare import there fails the build). The build needs nothing outside `client/`, `sim/` and
`scripts/`. `--own-relay URL|PATH` replaces the own relay, `--no-own-relay` leaves it out (a site with
the reserve only), `--reserve-relay URL` replaces the reserve. `--dev-founding` (`one-world`) writes
`worldFounding: true` (with no pin a tab may found the World: a dev or test site, never published) and
leaves out the public reserve unless `--reserve-relay` names relays; a production build writes `false`. `node scripts/serve-site.mjs` serves `dist/` locally with the same headers (`--relay`: also a
RelayCore at `/relay`, and `site-config.js` served as a local test site of the World: `worldFounding:
true`, no public reserve; `--no-dev-founding` serves it as built); `npm run cloud:dev` runs the Worker
itself locally, on a test site built into a temporary folder (`--dev-founding`; `--dist`: a production
build of `dist/`). No bundler for the site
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
  static create({ world, genesis, keeper?, landSigner?, keepers?, keeperOk?, upgrades?, makeWorld?, now?, policy?,
                  base?, head?, blocks?, checkpoints?, pending? })   // no base: a new chain from the genesis world
  // pending: saveState().pending saved with the world at the end of the last one; sealed by `keeper` at start-up
  saveState() → {head, pending}   // what a save made now holds, nothing cut or signed (a closing tab); every draft passes checkBlock's form checks
  static anchorFrom(world, genesis) → base                  // a world saved before chains as height 0
  // keeper = {pub, sign(bytes)}: this node orders blocks. landSigner(pub, bytes): signs its own lands' commands.
  // keeperOk(pub, height, seqs): who may sign a block (default: pub in keepers; seqs = the chain state
  // at the end of block height-1). now(): wall-clock ms. policy: the World's rules (sim/world-chain.js
  // worldPolicy(); only with the World's genesis): keeperOk, its commands, an end-of-block rule.
  submit(pub, k, a) → Promise    // keeper: signed, applied at once at the current tick, recorded; else emitted as 'outgoing'
  input(k, a)                    // keeper input (offline {id})
  receiveCommand({c, s})         // keeper: a command from another node, applied at the start of the next tick
  step()                         // keeper: one tick; a block is cut at every whole second
  cut({snapshot}) / sealed()     // close the open block now (null while its last entry is at the current tick) / wait for the signatures
  receiveBlock(block) → {ok, error?, alarm?}   // follower: checked, re-run, alarm on a state mismatch
  adoptBranch(forkHeight, blocks, {onBlock?, onApplied?}) → {ok, discardedTicks, ...}   // move to the winning branch (onBlock(block, seqs) after each re-run block)
  onApplied = (entry, {ok, result | error}) => ...   // read only: after each land command this node applies (keeper) or re-runs (ai-in-world)
  onSigned = ({c, s}) => ...      // read only: one of this node's own commands (submit) is signed, before it is sent or applied (pre-publish-fixes)
  setKeeper(keeper | null)       // the keeper changes; a follower keeps re-running blocks
  scheduleUpgrade(v)             // a solo chain switches rules at its next block
  exportChain() / headData()
  // events: 'block' {block, snapshot?, checkpoint?}, 'alarm', 'reorg', 'outgoing' {c, s}, 'error'
}
```

- **The World's policy** (`world-node`; "The World's node" below): `chooseBranch(a, b, ctx)` also takes
  `ctx.rankOf(keeper)` (equal activity: the branch whose first keeper ranks lower wins) and `ctx.closeTicks`
  (equal activity and heads within closeTicks: the first blocks are compared instead of the last); a
  claim entry is `{at, c, s, d}`, `d` the block keeper's signature over `drawText(gid, s)`; a World
  chain never restores unsealed drafts (`pending`). Without a policy nothing changes for a solo chain.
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

## The World's node (`sim/world-node.js`, `sim/world-chain.js`; delivery `world-node`)

The logic that lets several players' tabs keep ONE World on one chain through the relay link, with no
page and no DOM (it runs unchanged in Node, in a page and in a Web Worker; `sim/` imports nothing from
`client/`: the caller gives the relay link, the keys and the storage). The page on top of it is
`one-world`. Decisions and the test phase's residuals: `NOTES.md` "The World's node".

```js
// sim/world-node.js
node = new WorldNode({ genesis,            // worldGenesis(SITE.genesis): SITE.genesis + name 'world'
  land: {pub, sign(bytes)},                // the land key (Ed25519); in the World it also signs the blocks it keeps
  transport: {pub, secret},                // client/relay-crypto.js, kept by the caller with the World
  name, relays: {own, reserve}, net: {RelayLink, relayProvider, linkLimits?, timing?},   // client/relay-link.js
  store?,                                  // a chain store (below)
  bridge?: 'keeper' | 'never',             // default 'keeper'
  autoClaim?: true, now?, timers?, random?, log?,
  pin?: null | hash,                       // SITE.worldBlock1: the hash of the World's block 1 (below, "Block 1 is pinned")
  founding?: 'auto' | 'never',             // NO PIN only: 'never' waits as with a pin (the page); found() founds when asked
  testOnly?: {termBlocks, landIntervalTicks, findWaitMs, beatMs, beaconMs, silenceMs, closeTicks, reserveFollowMs, wholeSwitchTicks, waitHelloMs,
    recentMs, heardBlockMs, historyBlocks, backWaitMs, holdMs, snapEveryMs, snapPerAskerMs, frozenMs} })   // tests ONLY
await node.start() / await node.stop({save?, abrupt?})
node.submit(k, a) → Promise                // a land command (cmd, tool, touch, join, beat); claims are the node's
                                           // (refused while a returning node catches up: "Returning to the World")
node.call(k, a, {timeoutMs?, quiet?}) → Promise   // ... and its answer: the result or error recorded in the first block of
                                           // this node's chain that holds it (ai-in-world; below "Calls and their answers")
node.callProblem(k, a) → null | {code, message, retryMs}   // why call() would be refused now
callRefusal(info) → null | {code, message, retryMs}        // the same from info(): the page's words for its AI
node.claim()                               // claim now if the World allows (autoClaim does it by itself)
await node.startOver() → {ok, why}         // the page's "start over" ("Returning to the World")
await node.found() → {ok, why, block1?}    // no pin, founding 'never', waiting: the page's "found the World" (a dev or test site)
await node.save()                          // writes what is not saved yet (the page hidden or closing)
node.setRelays({own, reserve})             // other relays (a relay gone; tests make a split this way)
node.info() / node.stats()                 // plain data, below
// events: 'status' (info()), 'role', 'block', 'claim' {ok, plotId, id, height}, 'branch' (lastBranch),
//         'deepFork', 'alarm', 'waiting' {why, since}, 'setAside' (info().setAside), 'founded' {block1, genesis},
//         'tooFarBehind' (info().tooFarBehind)
memoryChainStore()                         // the store in memory; scripts/world-node.mjs dirChainStore(dir) in Node
savedBlock1(store.loaded) → hash | null    // the block 1 a saved chain descends from
// sim/world-chain.js: worldPolicy({testOnly}) → the ChainNode policy; WORLD_RULES; keeperOrder; drawPlot
```

- **Store** (the interface of `client/idb-storage.js` `openChainStore`, without the keeper key):
  `{loaded: {head: {text, chain, first} | null, blocks, checkpoints}, commit({head?, blocks?, checkpoints?,
  pruneBelow?, blocksBelow?}), flush(), close()}`. `head.text` is the world at the END of a sealed block
  (never a world in the middle of a block: a World node does not save unsealed blocks), `head.chain` its
  chain state (`ChainNode.headData()`), `head.first` the World's block 1 when known, `head.liveAt` the
  wall-clock ms when the node last ran a block of the World (so that after a restart it knows whether it
  ran the World a moment ago: "Returning to the World"). `commit` drops checkpoints below `pruneBelow` and
  blocks at or below `blocksBelow` (default `pruneBelow`): the node keeps blocks older than its chain's
  base, the history it serves (`one-world`'s IndexedDB store must do the same). Written every 5 s, at
  `stop()`, and at once after a snapshot was followed. Optional `setAside(why)`: keeps a saved chain the
  node will not continue (another block 1 than the pin; one too far behind; one the player started over
  from; with no pin one given up whole) apart and empties the store (`memoryChainStore` keeps it in
  `store.aside`, `dirChainStore` moves it into `DIR/aside-<ms>-<n>/`; both keep the newest `ASIDE_MAX` =
  3). When it throws, nothing is given up (the node keeps its chain); at start (a chain of another block 1)
  the node then does not write to that store in the session (`info().setAside.failed`). A store without it
  has its blocks and checkpoints dropped, so they never mix with the World's (the page's store for
  `one-world` must have it: else a chain given up is lost).
- **Genesis.** `{...SITE.genesis, name: 'world'}`: the same seed, t0 and rules id as the site, which the
  cloud relay already names its Durable Object from. `SITE.relayOpenRooms = ['erafaber:world:{genesis}:open']`.
- **Rooms** (names; relays see only their hashes):
  | room | kind | who speaks | carries |
  |---|---|---|---|
  | `erafaber:world:<gid>` (main) | closed | registered lands (their transport key on the chain) | `block {b}` (its keeper only), `cmd {c, s}` (its land only), `need {to, from, loc}` |
  | `erafaber:world:<gid>:open` (open) | open: anyone, with the proof of work | anyone | `hello {head}` (`head`: null, or a returning node's `{h, hash}`), `roster {to, head, b1, keeper, lands: [{land, tp}]}` (`b1`: the hash of the sender's block 1), `claim {c, s}` (kind `claim`, or `join` for a new transport key; its land only), `syncReq {to, from, loc}` |
  | `erafaber:world:<gid>:sync:<land>` | closed | registered and provisionally accepted lands | `snap {block, base, blocks, first}`, `blocks {fork, list, more, head}`, `nack {re, why: 'busy' \| 'notKept' \| 'noMore', retryMs?, kept?, head?, b1?, block?}` (answers to that land only) |
  Largest message of each type (characters of JSON; larger is refused unread): hello 512, roster 16 KiB,
  syncReq and need 4 KiB, claim and cmd 161 KiB (a command's limit + 1 KiB), block, blocks, snap and nack
  4 MiB (the link's limit; a `notKept` carries one block). A message of a type that does not belong to its
  room is refused.
- **A node's links share one numbering.** The primary link, the keeper's bridge, the probe and a link
  made by `setRelays` number their events in a room from one counter (`RelayLink` `seqs`): found in
  verification, a receiver that had heard the keeper's bridge while the own relay was down dropped every
  later event of the keeper's primary link as a replay once the relay was back (the link's replay window
  is per room and land), so the keeper was silent to it, others took over and the World forked for good.
- **Every receive path**, cheapest first: the link (signature by the land key, genesis, room, size,
  replay window, per-sender and stranger budgets: "Transports"); then the room, size and type above; then
  the shape; then: a `block` only from the land it names as keeper and only with `h` in (base, head + 1200]
  (out of the window: refused, nothing stored), a held block (same hash) ignored as known, the next block
  through `ChainNode.receiveBlock` (form, keeper, hash, signatures, re-run); any other block (a gap, a
  fork) is dropped while a request is out (`refused.busy`), else its hash and its keeper's signature are
  checked (`refused.badBlock`) before its sender is asked: at most one hash and one signature check per
  4 s per node, and nothing in such a block postpones a takeover (only a block the node RAN counts as
  the keeper's life: "Silence"); a `cmd` or `claim` whose
  sequence number is not above the land's last applied one is refused before its signature is checked;
  answers (`snap`, `blocks`, `nack`) only from the node asked, and of the kind asked (a node that holds a
  chain asks for blocks, a new node for a snapshot). Counted in `stats().refused`.
- **Start: "nobody is there".** A node with a saved chain follows it (below). A node with nothing sends
  `hello` in the open room at 0, 2 and 4 s (then at most once per 30 s), counted from the moment a relay
  serves its link (open and subscribed); a relay that starts serving later (the link moved to the
  reserve) gets the hellos again at 0, 2, 4 s. Nobody is there when NO roster came within `FIND_WAIT_MS` =
  8 s (plus a random 0 to 2 s) of time while a relay served the link and a hello had gone out, and then,
  when own relays served the node, none within 8 s more (counted the same way) on the reserve relays (a
  link to the reserve opened for that, the probe; given up 10 s after its wait when the reserve never
  served), and no roster was heard in the last 2 minutes. A node no relay serves waits. Then, with NO
  pin, the node writes block 1: its claim at tick 0, itself the keeper; with a pin it waits (below).
  With no pin, nodes that found together (or a node that could not see an existing World: a relay down) make
  branches that part at the genesis; they meet through the keepers' rosters (below) and end on one
  chain by the branch rule (see "One chain"); the losers are told what they lost (`branch`).
- **Block 1 is pinned** (the maintainer's decision; `NOTES.md` "Block 1 is pinned"). `SITE.worldBlock1`
  (`client/site-config.js`, next to the genesis; copied into `dist/site-config.js` by the site build) is
  the hash of the World's block 1, `null` until the maintainer founds the World at publication. The page
  passes it as `pin`. With a pin:
  - A node never writes block 1. A node with no saved chain that finds nobody (the looking above, on the
    own relays and the probe) WAITS: `phase` and `role` `'waiting'`, `info().waiting {why: "the World is
    asleep: waiting for a player who holds it", since, hellos}`, event `waiting`. It closes its probe of
    keeps its primary link and, when it has own relays, a link to the reserve (the probe's, or a new
    one), and says `hello` on each at most once per `WAIT_HELLO_MS` = 30 s (the receivers' budget for a
    stranger: one small event per link, with its proof of work, per 30 s per waiting tab, nothing else).
    The reserve link is needed: a holder that the own relay refused lives on the reserve only (a keeper
    bridges only while the own relays serve it), and the two would never meet. Its cost: one more open
    connection per waiting tab, and the reserve's operators see a waiting tab's address (the page of
    `one-world` must say so, as for the keeper's bridge). A holder that returns takes over after 8 s and
    sends its roster in the open room at once; on a roster the waiting node syncs as any newcomer. A
    newcomer that had already looked, tried every land that answered and heard nothing for 2 minutes
    waits again (it does not look again).
  - Every path refuses anything that states another block 1, before other work (counted
    `refused.otherBlock1`): a `roster` whose `b1` is not the pin (before it counts as an answer, before
    the lands it names are listened to, before its sender is asked); a `block` of height 1 with another
    hash; a page of `blocks` from the genesis whose first block has another hash; a `snap` whose block S
    is block 1 with another hash, or whose chain state at S commits another block 1 or none (`'~b1'`,
    below), or that carries another `first`. What is stated is then checked: block S's hash and keeper
    signature, and the state digest of block S, which commits `'~b1'`; every block after S in full.
  - What ties a chain to block 1: from block 2 on, the World's chain state holds `'~b1'`, the hash of
    block 1 (set at the end of block 2 from its `prev`), so every state digest commits to the block 1
    its chain descends from. An established node holds the pinned block 1 (its saved chain was checked
    at start) and moves only by re-running blocks that connect to its chain or by the branch rule from a
    block it holds (`f` >= 1: the same block 1); never by a snapshot ("Returning to the World": a node too
    far behind starts over as a new node, explicitly). A fork at the genesis is refused outright. There is
    no whole switch and no manual move between Worlds: two honest nodes are never in different Worlds, only
    on branches of one chain, where the branch rule applies. A snapshot sent to a node that holds a chain
    is refused unread (`refused.unasked`; `otherBlock1` when it states another block 1).
  - NOT verifiable in this phase: that block S of a snapshot really descends from the pinned block 1.
    `'~b1'` is what block S's keeper signed; a liar with a key of its own can sign a fabricated state
    that states the pin. A fresh node (and a node that started over: the same path) can be shown such a
    false World (DESIGN accepts it) and stays on it: the real World then produces `deepFork` once a land
    of its chain shows it a branch that holds together; the page offers "start over" (`startOver()`).
    Nothing that states another block 1 is accepted by anyone.
  - A saved chain whose block 1 (`savedBlock1`: the head's `'~b1'`, `head.first`, a saved block 1; all
    that are there must agree) is not the pin is not continued: the store's `setAside` keeps it apart,
    `info().setAside {at, block1, height, why}` and event `setAside` report it, and the node starts as
    a fresh node (it syncs into the pinned World, or waits).
  With NO pin (`null`: the World before the maintainer founds it, and every test World: the `--test-*`
  flags or a test's own genesis): founding as above; Worlds founded apart meet through rosters and the
  young-chain rule below decides (a chain given up whole only while it has run at most
  `WHOLE_SWITCH_TICKS`; an older one keeps itself and reports `deepFork` with `forkHeight: 0`). That rule
  exists only for the time before the pin and for tests.
- **Newcomer sync.** On a roster the node listens provisionally (2 min) to the lands it names, collects
  rosters for 0.7 s and asks ONE land that answered for a snapshot (the land named by the most other
  senders' rosters first, at random among equals, the keeper last; at most `MAX_CANDIDATES` = 8 lands
  are kept: a better-named one replaces the least-named one not asked yet, so a stranger with many keys
  cannot make a newcomer wait 10 s per key; among the best-named, one whose roster head is on the chain
  whose live blocks the newcomer already receives counts one more: against a liar with one key among
  honest lands it favours the World's chain, against a liar with as many keys it buys nothing)
  (`syncReq`, open room); none within 10 s, or a snapshot refused: the next; `busy {retryMs}`: the next at
  once, and that land again at its retry time; none left: while a roster
  came in the last 2 minutes, all of them again (at most once per 10 s, with a hello), else hello again
  (looking). With NO pin, rosters hold a node back from founding for at most `HEARD_BLOCK_MS` = 4 min in
  all since the first one (after that a looking node does not go back to syncing for a roster and founds:
  a stranger that sends rosters and never a snapshot that holds together cannot stop the founding for
  ever; a real World met later settles by the young-chain rule). The snapshot (`snap`, in the
  newcomer's sync room) is the world at the end of a sealed block S, that block, the blocks after it and
  the World's block 1 when the sender keeps it. Checked: block S's hash and keeper signature, the keeper
  it names equals the one in the snapshot's chain state, the snapshot's state hash equals block S's
  `state`; then every later block in full (keepers by the rules below, every signature, re-run, state
  hash). NOT checkable in this phase: that block S and its history are the real World's: a liar can
  show a fresh node a consistent false World (DESIGN accepts it; the page says it). Blocks heard while
  the snapshot downloads (at most 2000) are applied after it. Then the node follows live.
- **Cost a stranger can impose.** A node serves at most one snapshot per 15 s in all and one per asker
  per minute, answers a hello at most once per 10 s per asker (the keeper at once, others after 0.2 to
  1.5 s and only while fewer than 3 rosters were seen), one page of blocks (at most 300 blocks or 1 MiB,
  the keeper's at most 64 KiB) per asker per 0.3 s and 256 KiB of pages a second in all, and a `busy`
  answer per asker per 0.3 s at most (a request that comes too early waits up to 1 s for its page, one
  per asker; else `busy {retryMs}`). The link's stranger budgets (12 events per key, then one per 30 s;
  20 a second in all) and the proof of work come first.
- **Keeper rotation.** The World's chain state (in the sequence map, keys `~w`, `~tp:<land>`,
  `~at:<land>`: `SPEC.md` "Chain") holds the keeper, the first height of its term, the term's seed (the
  `prev` of that first block) and pool (the lands with a command in the last 30 s of world time when the
  term began, plus the keeper). A term is `TERM_BLOCKS` = 60 blocks; the next keeper is the first of
  `keeperOrder(pool, seed)` (SHA-256 of `"erafaber-keeper-lot:v1\n" | seed | land`, ascending): known
  60 s ahead, chosen by nobody in the term (the previous keeper's last block fixed the seed and the
  pool: it can bias who keeps after the next keeper by trying variants of its last block, never who
  keeps after itself). Validity (`keeperOk`): any key in an empty World (block 1), else any registered
  land. The chain cannot enforce the rotation in this phase (a keeper's silence cannot be proven, and a
  keeper may be the only one there, as when it wakes a sleeping World). It is enforced by the honest
  nodes (a keeper hands over after the last block of its term unless the lot drew it again; the drawn
  successor takes over at once) and by the branch rule (equal activity: the branch whose first keeper
  ranks first wins: the keeper within its term, then the lot's order, a keeper past its term without the
  lot last).
- **Silence.** A follower that RAN no block for `SILENCE_MS` = 3 s (a block of the keeper that extended
  its head and passed every check; a block that merely arrives, a gap, a block that fails its checks
  postpones nothing: a keeper that sends only blocks nobody can run is silent) takes over when it is the
  first of the term's order other than the silent keeper; the next one 1 s later, and so on (lands
  outside the pool after them; a node whose own relay refused it, on the reserve, after every other
  land). A new keeper cuts its first block after one tick, so the others hear at once that the role is
  taken. Two candidates that both took over make two branches; the branch rule settles them (rank, then
  the first blocks). Measured bound: the takeover block arrives 3 s + 1 s x rank + propagation after the
  silent keeper's last block (test: within 3 s + rank + 2.5 s).
- **Commands across rotation.** A node keeps its own commands until a block holds them (by sequence
  number) and resends them every 3 s and at once when the keeper changes; a new keeper applies its own
  pending commands first, in order. A keeper hands a land's commands to the chain in sequence order and
  holds one that skips a number for up to 2.5 s for the missing one, so a command in flight is not
  overtaken by a later one and lost. The chain applies each sequence number at most once. The
  `checkBlock` budgets hold for every keeper (`ChainNode` is unchanged there).
- **Lands.** At most 24 (`MAX_LANDS`); a new land at most every `LAND_INTERVAL_TICKS` = 10 min of
  world time. A claim is a land command `claim {name, tp}` signed by the newcomer's land key, sent in the
  open room at 0, 3, 6 s, then at most once per 30 s, until a block holds it. The keeper drops a claim
  that would fail (full, too early, a key with a land) and signs `drawText(gid, s)` over the claim's
  signature: the plot is the free plot (ascending ids, the crater excluded) at index `SHA-256("erafaber-
  plot:v1\n" | that signature)[0..6) mod free`. Randomness from players only: the claimant cannot predict
  the keeper's signature; the keeper cannot grind it (Ed25519 is deterministic) and can only refuse or
  delay the claim, or collude with the claimant. A node with no land is a spectator: `info().spectator`
  `{code: 'full' | 'wait' | 'claiming', why, nextAt, inMs}`. A returning owner with its key: its land is on
  the chain; a new transport key is registered by `join {tp}` sent in the open room.
- **Presence.** Every land command records the land's tick (`~at`); a land sends `beat {}` every 10 s.
  At the end of every block, a land with no command for 60 s of world time goes offline (truce
  `TRUCE.OFFLINE_S` later: 120 s after its last heartbeat); a land the world reclaimed leaves the registry.
- **Sleep and wake.** When the last node leaves, no block is made: the World sleeps in every node's
  store. A keeper that stops first cuts, seals and publishes its open block. A node that starts with a
  saved chain waits 8 s for a keeper (the start wait counts from the start: blocks re-run from the store
  above the saved head move no takeover clock), asking (`need`, and a `hello` with its head) for what
  follows its head; when nobody is heard it takes over (any registered land may) and continues from its
  head: block head+1 links to it, starting at its tick. When the World is heard running without it, it
  does not ("Returning to the World"). A node with no saved chain arriving alone when the World exists
  elsewhere cannot know it: with a pin it waits (above); with no pin it writes block 1 of a second branch.
- **One chain.** A block that does not extend the head (a gap, a competing keeper, another branch)
  makes the node ask its sender (`need` in the main room, `syncReq` in the open room when either side is
  not registered) with a locator (its head and 15 blocks before, then 2, 4, 8 ... apart, down to its
  oldest kept block and the one before it); the answer is the blocks after the newest common one (pages),
  or a `nack` ("Returning to the World"). Such blocks have their own request slot: a roster whose head the
  node does not hold makes it ask the roster's sender too, but in another slot (one at a time; a sender
  that did not answer is asked again no sooner than 10 s later), so rosters never make gap or fork blocks
  wait. The common prefix is dropped; then, from a block f >= 1, the lone keeper's rule (a branch whose
  every block one land signed and whose only commands are that land's loses to a longer branch that is
  not such: a returner that took over its old chain alone yields to the World it descends from, on both
  sides alike); then `chooseBranch(ours, theirs, {lands: the lands registered at the fork, rankOf,
  closeTicks: 600})`. The node moves to the winner by itself (`ChainNode.adoptBranch`) and says what it
  lost (`branch`: `{forkHeight, lostBlocks, lostTicks, lostSeconds, lostOwnCommands, winner, whole}`).
  Bound: a fork deeper than `MAX_FORK_BLOCKS` = 1200 blocks (20 min) or than the chain's checkpoints is
  not followed: the node keeps its chain and reports `deepFork {at, forkHeight, ourHeight, peer,
  peerIsLand, why}`, but only when the sender is a land of its chain and the other branch's first block
  holds together (its hash and its keeper's signature, the keeper a land at the fork); a `notKept` answer
  whose oldest kept block holds together, from a land of its chain, at a height the node holds with
  another hash, reports `deepFork` with `forkHeight: null`. A stranger never raises `deepFork` (the page
  offers "start over" on it). With NO pin only:
  if the two block 1s differ (the fork is at the genesis, where no land
  existed: activity 0 on both sides) the rule decides on the heads' ticks (the World that has run longer
  wins) or, within a minute, on the first blocks; the loser installs the winner's snapshot (`whole: true`,
  everything since its block 1 lost) or adopts its blocks. A chain is given up at the genesis only while
  it has run at most `WHOLE_SWITCH_TICKS` = 10 min of world time (nothing at the genesis can be checked:
  a stranger could fabricate an "older" World); an older chain keeps itself and reports `deepFork`
  (`forkHeight: 0`). With no pin, a node that holds a chain and is told `notKept` by a land of another
  block 1 asks it for a snapshot (the young-chain rule above decides; a snapshot it is sent is checked as
  a newcomer's first); otherwise `deepFork`. With a pin a fork at the genesis is refused (above).
- **Returning to the World** (the maintainer's simplification, replacing "Catch-up by snapshot"; decisions,
  numbers and residuals: `NOTES.md` "Returning to the World"). **A node that holds a chain never replaces
  it with a snapshot by itself.** It advances only by re-running blocks that connect to it, or by the
  branch rule from a block it holds ("One chain"). The rules:
  1. **History.** Every node keeps, saves and serves the blocks it ran, as far back as `HISTORY_BLOCKS` =
     21600 (6 hours of the World awake; the World does not advance while it sleeps) and at most
     `HISTORY_CHARS` = 48 MiB, whichever is shorter (`info().history {from, to, chars}`). A player away for
     a normal break re-runs blocks.
  2. **Blocks are obtainable.** A request with a locator (`need`, `syncReq`) is answered by the land it
     names (any land) or, addressed to nobody, by the keeper: a page of the blocks after the newest block
     of the locator it keeps (the asker asks for the next page as soon as one arrives, then runs it; one
     land's pages at a time, a non-keeper's preferred), or an explicit, signed (like every message) `nack`:
     `notKept {kept, head, b1, block}` (it keeps none of the locator's blocks; `kept` the height of its oldest
     kept block, `block` that block), `noMore {head}` (it holds the newest of them and nothing after),
     `busy {retryMs}` (over a budget: "Cost a stranger can impose"). A snapshot request (no locator) gets a
     snapshot or `busy {retryMs}`; a new node asks the next land at once and a busy one again at its retry
     time.
  3. **No takeover while the World is heard (R3).** A node started from its saved chain (or whose timers
     did not run for `FROZEN_MS` = 30 s: a sleeping laptop; a keeper so frozen steps down) is a *returner*
     until it runs a block of the World heard live (another keeper's block that arrived as the World's live
     block and extended its head) or, keeping, a block of its own that holds another land's command. A
     returner is *held* (takes over nothing of its old chain) while it has *evidence* that the World runs
     without it, heard in the last `EVIDENCE_MS` = 60 s. Evidence is **firm** when the returner checked it:
     a block of another land it ran on its own chain (a page that connects, a branch it moved to), or a
     `notKept` signed by a land of its own chain; firm evidence holds it for as long as it keeps coming.
     Every other kind is **unchecked**, because anyone can send it (the pin is public, a stranger's key is
     free, any land can sign a block at any height): a roster of its World (with a pin `b1` is the pin; with
     none the same block 1 as its own, or one of them unknown) whose head is above its own; a block of the
     World it cannot connect (its hash and its keeper's signature checked, at most one per 4 s), whoever
     signed it; a `busy`; a `notKept` from a key its chain does not know; the head stated by a page.
     Unchecked evidence holds a returner only until `BACK_HOLD_MS` = 150 s after the first evidence of this
     return, in all: sending again, or from more keys, renews nothing (a new return, after a restart or a
     frozen tab, starts a new hold). With no evidence (the World asleep), or only unchecked evidence past the
     hold, it takes over after the find wait, as before: a sleeping World always wakes. 150 s is longer than
     the busy patience of R4 (`BACK_BUSY_MAX_MS` = 2 min). A return to a World whose lands all joined after
     it left (none is on its chain: all their answers are unchecked, and a stranger can send the same) is
     only reported by R4, for the player to decide (item 5); the returner keeps its old chain once the hold
     ends, and gets back by the lone keeper's rule (7) when the World's blocks connect, or by the player's
     "start over" when they do not. While held, a returner answers
     no hello, answers snapshot requests `busy`, signs no command (`submit` is refused: "catching up") and
     sends no heartbeat; once it is no longer held (the evidence expired, or only unchecked evidence past the
     hold) it does all of these again.
  4. **Asking.** A returner says `hello {head: {h, hash}}` at start and at most once per 10 s while not
     keeping; it asks, by name and at most 3 at once, the lands it hears (roster senders, keepers of blocks
     it cannot connect, lands that answered) first, then the lands rosters name (only about 3 lands answer
     a hello); lands of its own chain always, at most 16 others. A land that does not answer within 4 s is
     asked again 10 s later, 3 times at most; a busy one at its retry time (1 s at least); one at our head
     (`noMore`) 10 s later; one whose blocks it ran, a second later.
  5. **Too far behind (R4).** Only lands registered on the node's own chain can make it start over by
     itself (the maintainer's decision: a `notKept` from a key the chain does not know is what a stranger
     sends for free). Decided once the evidence was first heard at least `BACK_WAIT_MS` = 10 s ago, no land
     offers blocks that connect (any land, registered or not, whose blocks it ran or whose branch it moved
     to wins), every land of its chain heard was asked and none of them is `busy` (busy answers keep it
     waiting, at most `BACK_BUSY_MAX_MS` = 2 min since the first evidence), and at least one land of its
     chain said `notKept`. Keys its chain does not know neither enable this nor are waited for (still being
     asked, busy or silent, they hold nothing). When ONLY such keys said `notKept` (every land heard
     asked, none busy, no land of its chain said `noMore`), the node **reports and the player decides**: it
     never starts over by itself (`startedOver: false`, `playerMayStartOver: true`); it goes on as its other
     rules say (the hold ends, it takes over its chain and keeps, signs, answers). One such report per
     return (further messages of strangers emit nothing); `info().tooFarBehind` keeps it until the node is
     back in the World (it runs a block of another land, or another land acts in the World it keeps:
     cleared to null), or the player starts over (`playerMayStartOver: false`, `startedOver: true`,
     `startedBy: 'player'`). Reported in `info().tooFarBehind {at, height, hash, heard: [{land, answer,
     kept, head, registered}], unanswered, startedOver, recent, playerMayStartOver, why}` and event
     `tooFarBehind` (`heard`: the lands that answered, `registered`: whether each is a land of this node's
     chain). A node that ran a block of the World in the last
     `RECENT_MS` = 10 min (this session, or before its save: `head.liveAt`; a returner's own blocks after
     it took over its old chain do not count until another land acts in the World it keeps, so a returner
     that kept alone after the hold is not recent) cannot honestly be beyond every land's history: it keeps its chain (`startedOver: false`, `recent: true`), reports, and decides again
     once it is no longer recent. Otherwise it **starts over**: its chain is saved and set aside
     (`store.setAside`, kind `'tooFarBehind'`; when saving or setting aside fails nothing changes, and it
     tries again a minute later), it forgets it (the keys are the caller's and stay) and syncs as a new
     node does, through the same path and the same checks ("Newcomer sync"; the rosters it heard are taken
     again as a new node's; nothing of the old chain is consulted), with the same residual: a new tab can
     be shown a false World. Its land comes back: the key is the caller's, and the World's chain knows the
     land and its transport key (`counts.startedOver`, `counts.synced`).
  6. **`startOver()`** (the page's button, at any time): the same start over, kind `'startOver'`; `{ok:
     false, why}` when the chain could not be set aside (nothing changed).
  7. **A keeper that discovers a longer chain it descends from** steps down and re-runs it (the lone
     keeper's rule, "One chain"); when that chain's blocks are kept nowhere, the `notKept` answers make it
     start over when they come from lands of its chain (its own lone blocks do not make it recent), and
     are reported for the player when they come only from keys its chain does not know.
  8. **What `one-world` must show**: while `info().behind` is set (`{since, returner, held, holdUntil,
     target, heard, asking, offering, busy, notKept, noMore, silent, recent}`), that the tab is catching up
     with the World (and, while `held`, its orders wait); `info().tooFarBehind`: that the tab was too far behind and started over like a
     new one (or, `recent`, that the lands it heard keep none of its blocks although it ran the World a
     moment ago, so it kept its chain), with the lands heard and whether each is a land of its chain; when
     `playerMayStartOver`, that only keys its chain does not know (lands that joined after it left, or
     strangers) say it is too far behind and that the player may start over, next to the "start over"
     button; a "start over" button (`startOver()`), with its result; after a start over by hand that found
     nobody holding the World, a way to take the set-aside World back (built in `one-world`: "The World on the
     site"); `info().setAside` (what was set aside, `kind`,
     `height`, `why`, and `failed` when the store could not); `deepFork` with `peerIsLand`; the
     `TEST_PHASE_FACTS` line about starting over.
- **The partition the cloud relay can cause** (a tab refused or reclaimed goes to the reserve, where
  tabs on the own relay do not listen): with `bridge: 'keeper'` the keeper, while it keeps the World
  and is served by the own relay, also listens and publishes on the reserve relays (a second link):
  blocks, rosters and answers reach the tabs there, their commands and claims reach it. A node keeps its
  reserve link (the probe, an ex-keeper's bridge) while the World's blocks reach it only through it: a
  block on the reserve counts only when no block came on the primary link for 10 s; none for 1 min: the
  link is closed. Cost: the keeper's blocks and
  rosters once more per reserve relay (measured in the test: about 1 event and 1 to 2 KB a second for a
  small World) and its address seen by the reserve's operators during its terms (the page must say so:
  `one-world`). `CLOUD.maxConnectionsPerSource` 40 (was 16), per /48 64 (was 32), `connectBurst` 48 (was
  20): 24 lands and 16 watchers behind one address are not refused; `maxConnections` (256), on which the
  memory bounds rest, is unchanged. `RELAY_LIMITS.maxFilterValues` (1000) needs no change (a subscription
  lists at most 24 lands' and a few provisional transport keys).
- **For the page** (`info()`): `phase` ('looking', 'waiting', 'syncing', 'live', 'stopped'), `role` ('looking',
  'waiting', 'syncing', 'keeper', 'follower', 'spectator', 'stopped'), `pin`, `block1` (the hash of the
  block 1 this node's chain descends from), `waiting` (above, or null; with no pin and `founding: 'never'`
  its `why` is `NOT_FOUNDED_WHY`), `founding` ('pinned', 'auto', 'never'), `sync` (a newcomer's progress
  while syncing: `{since, lands, tried, asking, buffered}`, else null), `setAside` (above, or null), `behind`,
  `tooFarBehind` and `history` ("Returning to the World", or null), `via {primary: 'own' | 'reserve', serving,
  reserveLink, reserveWhy}` (`serving`: a relay serves the primary link now), `height`, `hash`, `tick`, `land {id, plotId, name}`, `lands {taken, max}`, `nextLand {tick,
  inMs}`, `full`, `spectator`, `keeper {pub, termStart, termEnd, next}`, `lastBranch`, `deepFork`, `alarms`,
  `testPhase` (`TEST_PHASE_FACTS`: the facts DESIGN says the player must be told), `quietMs` (live: ms since
  the last block) and `paused` (live, not keeper, no block for `PAUSED_MS`: nobody keeps the World).
- **Calls and their answers** (delivery `ai-in-world`; decisions `NOTES.md` "The AI in the World"). `call(k, a)`
  is `submit` whose caller waits: the result, or the command's error, is the one recorded for it in the first
  block of this node's chain that holds it, as this node computed it by applying it (keeper) or re-running
  that block (follower): `ChainNode.onApplied`, read only, nothing added to the chain, the same on every
  node. Matched by the land's sequence number and the command's signature (known from `ChainNode.onSigned`
  before the command is sent or applied: an entry under its number with any other signature, or held before
  its own was signed, answers "not applied"); answered once. A command no block kept (a keeper change: resent
  as before; a move to another branch, and a frozen keeper's dropped open block: its own commands of the
  discarded blocks, open and unsealed ones included, those on their way, and those signed or applied while
  the move is awaited, go back to `out`, are resent, and the next command is numbered after every one of
  them) is still answered once, from the block that holds it; one whose number another command took, or that a later command of the land overtook, or that
  expired, is answered "not applied". Bounded by `ANSWER_MS` (20 s: "it may still be applied"); a chain object
  replaced (start over, snapshot, take-back) or a stop answers what waits ("whether it was applied is not
  known"). Refused at once (`callRefusal`, `callProblem`): no World here (looking, waiting, syncing, stopped),
  catching up (held), no land (spectator), a command over `MAX_COMMAND_CHARS`, and, for kind `tool` (only the
  AI sends tool calls), beyond `AI_SHARE` (calls 8 at once and 4 a second, arguments 256 KiB at once and 128
  KiB a second; the error gives the time to wait): the player's own commands never wait behind the AI's,
  which stay well under the relay link's sending pace and the chain's per-land budget. The keeper hands a
  land's commands to its chain in sequence order, waiting `GAP_WAIT_MS` only for a number it has neither
  applied nor already handed on (being checked, or in the chain's inbox): calls sent together are answered
  together, from one block.
- **Test-only speed-ups** (`testOnly`): a shorter term, land interval and waits (`one-world` added
  `snapEveryMs` and `snapPerAskerMs`, the snapshot budgets, and `frozenMs`, FROZEN_MS, so the tests that wait
  on them end far from their limits). They change the chain's
  rules, so all nodes of a test use the same; nothing reads them from the site configuration;
  `scripts/world-node.mjs` runs a node given any of them on another genesis (seed `--test-seed`, never the
  site's), with no pin unless one is given.
- **`scripts/world-node.mjs`**: `--relay URL` (own, repeatable), `--reserve URL`, `--dir DIR` (inside the OS
  temp directory; the node's throwaway keys in `DIR/world-node-key.json`), `--name`, `--seconds`,
  `--work-bits`, `--pin HASH` or `--pin-from DIR` (a founded node's directory), `--test-*` (also
  `--test-wait-hello-ms`, `--test-history-blocks`, `--test-recent-ms`, `--test-back-wait-ms`). The pin on the site's World is `SITE.worldBlock1` (`--pin` must equal it when it
  is set); a test World has none unless given. A node that writes block 1 prints `{"event": "founded",
  "block1": hash}` and the hash on stderr. One JSON line per event on stdout (also `tooFarBehind`). As a module:
  `dirChainStore(dir)`, `dirBlock1(dir)`, `nodeKeys(file)`, `inTempDir(p)`.
- **Tested** (`test/world-sim*.test.js` in simulated time; `test/world-runner.test.js` with real relays): the rules; three
  nodes starting together; a lone World meeting the older one; rotation over several terms with commands
  in flight, each applied once; a killed keeper replaced within the bound; a newcomer syncing and
  claiming while others play, a spectator told when the next land opens; the 25th claimant a spectator;
  sleep and wake, a returning node catching up from its saved chain, an owner getting its land back with a
  new transport key; returning ("Returning to the World"): two returners beyond the World's kept history
  starting together (both too far behind, set aside, synced, their lands back, nobody keeping a private
  branch), a returner re-running blocks served by a land that is not the keeper while the keeper answers
  `busy`, a land lying `notKept` (with a fabricated snapshot) while an honest land holds the blocks (the
  honest blocks re-run), a person with two lying lands against a live node that hears no other honest land
  (it takes over and keeps its chain and the World), every land honestly `notKept` (too far behind, set
  aside, synced, land back) and the same with a liar as the only land heard (reported with that one land,
  the old chain kept aside), a node that ran the World a moment ago never found too far behind (and then
  `startOver()` by hand), a returner whose World's lands all joined after it left (reported for the player,
  keeps its chain, never starts over by itself; `startOver()` by hand brings it to the World with its
  land), the sole holder of a sleeping World under a stranger that answers `notKept` (no start over, the
  report, the takeover within the hold, a newcomer gets a land), the same holder after its takeover under
  new stranger keys (keeper stays, one report, `startOver()` by hand still works), a registered liar plus
  strangers (the liar-only residual; strangers neither enable nor delay it), the decision table, a crash-restart keeping the start wait, `deepFork` never raised by a stranger,
  gap blocks asked for while a roster's request is out, a failing set-aside abandoning the move; a split over two relays healing with the smaller side losing its last seconds; a node
  refused by the own relay kept in the World by the keeper's bridge, its traffic measured; such a node
  finding the World by its own hellos once the reserve serves it (no beacon, the product's order of
  hellos and reserve); a probe's reserve link closed while the keeper bridges; a newcomer refused a
  liar's snapshot asking the next land, founding nothing; with no pin a stranger's fabricated snapshot
  (of a World far ahead and of another block 1) refused by live nodes, chain, land and store kept; the own relay down
  and back with the keeper bridging (nothing dropped as a replay, no takeover, no branch); forged,
  oversized, replayed and out-of-window messages from a stranger and from a known land refused before
  any work; the runner in its own process. With a pin: a fresh node alone never founds and waits, its
  hellos within the bound, then joins a returning holder whose World continues from its head; a
  stranger's World of another block 1 (rosters honest and lying, snapshots with and without its block 1,
  pages of blocks from it) refused by a fresh node and by established ones, chain, land and store kept,
  no branch and no deepFork; a saved chain of another block 1 kept aside in its directory, reported, the
  node joining the pinned World fresh (and a store without `setAside` emptied); the runner founding with
  no pin and printing block 1, a runner with `--pin-from` waiting, bad pins refused. Every test checks one chain (the same block at a common height)
  and no state hash alarm; followers at one height have one world state.

## The World on the site (`client/world-host.js`, `client/world-store.js`, `client/world-panel.js`; delivery `one-world`)

The static site has only the World (`docs/DESIGN.md` "One world, one continuous map", "The test phase of the
World"). Decisions and what was measured: `NOTES.md` "One World on the site".

```js
// client/transport.js
local = new WorldHost()                    // the page's node of the World, in a module worker (client/world-host.js)
local.start(name)                          // name: the name of a new land; onStatus('starting' | 'busy' | 'ready' | 'error')
local.onWorld = ({info, asides, canFound}) => ...   // WorldNode.info() (+ diag: refused, counts, links, store), the chains kept aside
await local.startOver() / local.found() / local.takeBack() → {ok, why}
local.save() / local.leave() / local.stats() / local.stall(ms)
new LocalTransport(local, {watch})         // a player's connection (GameHost) or a watcher's (no land)
// client/world-store.js
store = await openWorldStore(gid, {onError?})   // the store contract of "The World's node", in IndexedDB
store.loaded / commit(op) / flush() / close() / setAside(why) / asides() / takeBack(id) / reload() / transportKey(land, make)
```

- **The node in the tab.** The worker runs `WorldNode` with the player's land key (`client/identity.js`
  `signAs`), a transport key kept with the World (`store.transportKey`), the relays of `siteRelays(SITE)` (own
  first, the reserve as fallback), `siteWork(SITE)`, `pin: SITE.worldBlock1` and `founding: 'never'`. One node
  per land per browser: the Web Lock `erafaber:world-node:<land key>` (another tab with the same key says so,
  `single-host`, and takes over when the first closes).
- **The page on the node.** A `GameHost` on the node's chain (`ledger`: the node; it never steps the chain:
  the node keeps or follows) serves the page's connections as the in-tab host did (HUD, scene, orders, tools,
  market, raids, the AI helper); its `join` is the land the World holds for the key, a `touch` never fails a
  read-only tool, a command goes to `node.submit` (refused while the tab is held: "catching up"); since
  `ai-in-world` a tool call that may change the land and an order go to `node.call` and are answered from the
  block that holds them (keeper or follower), a read-only tool sends no command and answers from the tab's
  World unless the tab has no World, no land or is held (then the reason, at once: the worker answers such a
  tool call itself, `receiveFromPage`, before the GameHost, whose rate windows run on real time, `clock`, so a
  held tab or one that hears no block never runs out of them; delivery `pre-publish-fixes`). When the
  node's chain object changes (a snapshot followed, a start over, a World taken back) the GameHost is made
  again and the page's connections are closed with 4001 and reconnect. A player with no land watches: a
  `watch` connection gets the World's static state, state frames, public events and the chain height, never
  a land, and sends nothing (a tool call is answered: no land yet).
- **The store** (`client/world-store.js`; layout: `SPEC.md` "Chain"): the contract of "The World's node"
  ("Store") in one IndexedDB object store: every commit, set-aside and take-back is ONE transaction; `commit`
  drops checkpoints below `pruneBelow` and blocks at or below `blocksBelow` (default `pruneBelow`) by key
  range; a failed commit rejects (reported to the page: a toast) and stays queued, written first with the next
  one; `setAside(why)` moves the whole chain under a new id (`why` the node's `{at, block1, height, hash?, why,
  kind}`), empties the store, keeps the newest `ASIDE_MAX`, and rejects with nothing changed when it fails.
  Tested in Node over the same code with a memory backend (`test/world-store.test.js`); in a browser by the
  verification suite.
- **Founding.** With a pin nobody founds. With none (before the maintainer founds the World, dev and tests)
  the page's node waits like a pinned one (`waiting.why` = `NOT_FOUNDED_WHY`) and the page says the World has
  not been founded; it offers "found the World" (`node.found()`, after a confirmation) only when
  `SITE.worldFounding` is true: `build-site --dev-founding`, `serve-site --relay`, `npm run cloud:dev`; a
  production build writes false. Such dev sites leave out the public reserve, so a World founded for
  development never reaches the public relays.
- **What the page shows** (each with a `data-testid`, `scripts/verify/README.md`): the phase and role, the
  newcomer's progress, lands taken and the next land, why the player watches, the test phase's facts (on the
  join screen and in the panel), the reserve notice (the tab on the reserve, the keeper's bridge, a waiting
  tab listening there), `behind` (orders wait while held), `tooFarBehind` in its forms next to "start over"
  (`startOver()` after a confirmation, with its result), `setAside`, the take-back (below), `deepFork` with
  `peerIsLand`, a move to another branch and what it lost, block 1, that the World is paused (`paused`:
  nobody with a land has it open; its clock and the next land wait), and the refused counters only in a
  details panel.
- **Saving.** `save()` (the page hidden or closing) runs in the node's queue; a keeper first cuts, seals and
  publishes its open block, so a reload loses none of the ticks and orders it ran. A final save writes a
  follower's world as the head only when it stands at the chain's head (not while a hand-over's last block
  is being sealed or a frozen keeper's dropped block is rewound). A saved chain that cannot be loaded at
  start is kept aside (kind `unreadable`) and reported, never pruned.
- **Take my set-aside World back.** Only while the node waits (nobody holding the World heard) and the store
  keeps a chain set aside by a start over by hand: after a confirmation the node stops, `store.takeBack(id)`
  makes that chain the saved chain again (one transaction, only while the store holds none) and a node starts
  on it as a returner (it takes over when nobody holds the World; it re-runs the World's blocks when they
  connect, or the branch rule decides).
- **The partition** ("Transports", "The World's node"): a claim with no answer is resent by the node (0, 3,
  6 s, then every 30 s); a tab the own relay refuses is on the reserve, where the keeper's bridge reaches it;
  the page says so (`world-relay`).
- **The player's AI** (delivery `ai-in-world`; `client/ai-link.js`, "The AI helper"): "Connect my AI" works as on
  the solo page and is shown only while the tab plays a land of its own; before that `world-ai` says why (and,
  with an AI linked, that it stays linked). The link survives the GameHost being made again (4001, `Net`
  reconnects) and a move between watching and playing: calls in flight are answered at once with a retryable
  error (`AiLink.hostDown`), calls made while there is no game connection are told why (`callRefusal`),
  a watcher's connection answers every tool call with the reason. Sizes of the largest call (200 parts):
  `NOTES.md` "The AI in the World". While an AI is linked the toolbar shows its last tool call and how long
  ago (`ai-activity`, updated each second) and an Unlink in one click (`ai-quick-unlink`).
- **A follower's units move smoothly**: its page gets one state frame a block; `client/units.js` draws frames
  that come about a block apart that much later and walks each unit from its place at one block to its place
  at the next (the state at each block is the chain's; only the drawing between is interpolated).
- **A solo world saved by an earlier site** stays in this browser untouched (database `erafaber-worlds`); the
  join screen says so and offers it as a file (`solo-download`). Nothing deletes it.
