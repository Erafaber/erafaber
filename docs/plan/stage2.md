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
  the page's own server), the host key from the invite for a peer world. The host refuses a
  `host` that is not one of its own `hostIds`. This stops a malicious host from relaying another
  world's nonce to a victim and forwarding the victim's signature there.
- `sim/auth.js`: `createAuth()` → `{ newNonce(rng) , verifyJoin({pub, sig, nonce, hostId}) → Promise<boolean> }`
  using `globalThis.crypto.subtle` (present in Node and browsers). The `World` stores the
  public key where it stored the token (`player.token` becomes `player.pub`; it is not a
  secret and is part of the hashed state).

## Transports (`client/transport.js` and friends)

```js
// What client/net.js talks to. Three implementations.
transport = { open(): Promise<void>, send(msg), close(), onMessage: fn, onClose: fn }
```
- `WebSocketTransport(url)`: the Node development host.
- `LocalTransport()`: a `GameHost` in a Web Worker in this tab (`client/host-worker.js`),
  persisting to IndexedDB (`client/idb-storage.js`, same interface as `memoryStorage`).
- `PeerTransport(invite)`: a `GameHost` in another player's tab, over a peer link.
  The peer link itself is behind a small interface with two providers: `trystero`
  (WebRTC, public signalling relays) and `broadcast` (BroadcastChannel between tabs of the
  same browser: for tests and local demos, no network).

The worker drives ticks from its own timer with bounded catch-up; a hidden or throttled
tab simply falls behind and catches up (the simulation is deterministic and fast).

## The AI helper (`helper/`)

A stdio MCP server the AI client launches (`node helper/index.js`, later `npx erafaber-helper`).
It listens on `127.0.0.1` only. The open tab connects to it (`client/ai-link.js`) and
shows a one-time pairing code; the player tells their AI the code; the AI calls the
helper's `pair` tool; from then on every game tool call is forwarded to the tab as a
`tool` message and the result returned. The helper checks the `Origin` of the tab, never
sees the player's key, and refuses anything that is not a known tool.

## Site build

`node scripts/build-site.mjs` writes `dist/`: `client/`, `sim/`, the Three.js build and
other browser dependencies under `vendor/`, and a `_headers` file for Cloudflare Pages
with a Content-Security-Policy (`script-src 'self'`, `connect-src` allowing `wss:` for
signalling and `ws://127.0.0.1:*` / `ws://localhost:*` for the helper, `object-src 'none'`,
`base-uri 'none'`, `frame-ancestors 'none'`). `node scripts/serve-site.mjs` serves `dist/`
locally with the same headers. No bundler.
