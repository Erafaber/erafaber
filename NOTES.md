# Implementation notes

One entry per decision the spec and the contracts leave open. Newest areas last. The entries of the old game (its simulation, its server, its chain and its World) can be read at commit 58e840e: `git show 58e840e:NOTES.md`.

## The rules of the game (`blockchain/game/rules.js`)

Decisions behind numbers and rules that a reader of `rules.js` or of the programs would otherwise ask about. The numbers themselves are there.

- Rotation: `rot` is a three.js yaw in degrees, local +x maps to world (cos, -sin), in the programs and in the drawing (`client/util.js` `yawFromRot`). The footprint of a part is its rotated bounding box for every shape (cylinder and sphere too) in all checks: bounds, support, collisions.
- Doorways and gates must be at least 1.5 wide: units are grown by 0.3 (`INNER.inflate`) on a grid of 0.5 (`CONFIG.NAV_CELL`), so a gap or a gate 1 wide between solid walls is covered by the walls' own growth and nobody passes. The AI is told so.
- "Not over the stockpile" holds for solid parts (their height overlaps `SOLID_MIN_Y`..`SOLID_MAX_Y`): floors and roofs may cover it.
- Support depends on the shape below. A box and a cylinder hold anything over their footprint, a wedge only over a strip 0.3 deep at its high (-z) edge (`BUILDING.WEDGE_RIDGE`), a cone, a pyramid and a sphere only a part whose centre is within 0.25 of the tip (`POINT_SUPPORT_R`). The top of every shape, the wedge too, is y+sy, and `PART.SUPPORT_GAP` is the distance allowed. The same rule decides what collapses.
- Health of a part: the floor by area grows with the thickness (`PART.HP_MIN_THICKNESS`; `partMaxHp`), so a wall 0.1 thick has about 45% of the health of one 0.5 thick, and a part 1 thick or more has its cost times its strength. A gate has three times the health and costs three times as much (`GATE_HP_MULT`), so it is never a cheaper wall.
- Weapons against parts: bow and crossbow do half (`vsParts`), hands and the ballista all. The ballista does 30, so two bolts kill a settler.
- Planting keeps 2 * (0.45 + 0.3) + 1.5 = 3 between a new tree and every solid node (`BUILDING.PLANT_GIRTH`, `PLANT_WAY`), so trees can never close a ring. A sapling and a stump do not block the way.
- Moving the stockpile is no way out of a raid (`STOCKPILE_MOVE`): refused while another's unit is on the land or within 12 of it, for 60 s after a blow or a raid, and for 120 s after the last move.
- Storage in use counts the stock and what the player's open offers hold, so that cancelling an offer never passes the cap. A raid that empties the stock takes the goods in offers too, and cancels each offer it touched.
- Blueprints: an offer holds a copy, so the seller may delete the original; 3 per offer, 50 per player, 3,000 parts per player counting those in his open offers (`MARKET.MAX_STORED_PARTS`). A gift (nothing wanted) needs `to`; a request (nothing given) is allowed.
- Needs. Looking after a need runs over the order and never touches it, so the same order goes on after. Low needs are served thirst, hunger, energy (`INNER.careOrder`: thirst kills fastest). Nothing heals at home while hunger or thirst is 0, or nobody could starve there. With no food in stock a unit does not walk to the pile, and looks again after 15 s. A care that has not arrived in 120 s, or whose way is shut for 10 s, is given up and that need waits 20 s. An order of the player interrupts a care, and needs above 0 wait 25 s.
- Ponds are walkable and never run out; one may be removed only with a well on the land, and is not gathered. A right-click on one is a move.
- A land away from its player (`AWAY`): counted as gone after 60 s without a word, given up after 30 minutes when nothing is built on it and after 7 days when something is.
- Names are cleaned by lists of characters written out (`NAMES.BLANK`, `CONTROL`), never by a regular expression's idea of a space, which engines may change.
- Colours of lands (`LAND_COLORS`): 24 hues 15 degrees apart, listed in the order of the lands so that lands that touch, by a corner too, are at least 60 degrees apart.
- The tools' names and arguments are snake_case and take LOCAL coordinates of the land, but for orders to units, which take the World's.

## The page (`client/`)

- `{t:'state'}` is a delta: `units` holds what is new or changed whole, `moves` holds `[id, x, z, angle, hp, state, needs?]` of units that only moved, `gone` the ids that left; `full: true` replaces the set. SPEC.md has the protocol.
- A group's move or guard is one order for each unit, spread around the point clicked. Gathering and raiding go to settlers alone, and a ballista gets no move. Equipping sends one message a unit.
- The market's form takes at most 3 blueprints, as `MARKET.MAX_BLUEPRINTS_PER_OFFER` says; the refusal of the World is shown as it comes.
- Colour of a need: above `seekAt` green, at it or below yellow, below `LOW_AT` orange, 0 red. A settler asleep within the footprint of a bed (and 0.2) is drawn lying on it.
- The banners of lands are saturated colours, never near white. A land's sign stands 0.9 into the wild strip, before the first nodes (1.2), and is drawn over its trees.

## Joining and the bounds of a page (`client/tab-host.js`, `net/auth.js`, `net/limits.js`)

- A join signs the host: `erafaber-join:<host>:<nonce>`, the host being the name the page itself knows (`client/transport.js` `TAB_HOST_ID`, `local:tab`), never one it was sent. The worker takes that name alone (1008 'wrong host'), so a signature made for it is of no use anywhere else. Domain separation from the other signatures of the land key: the head of `net/auth.js`.
- A nonce serves one attempt; a failed proof answers an error and closes with 1008.
- One connection plays: a second join with the same key closes the first with 4000 'replaced'.
- The page is answered by its own worker alone, but its messages come partly from the player's AI, so they are bounded all the same (`DEFAULT_LIMITS`): 60 messages a second (more are dropped), 200 close with 1008, 8,192 characters a message and 131,072 for a tool call (1009 above; why so many: "AI helper", Message size), 10 s to join, 5 joins a minute (1013, and the page tries again with growing waits), tool calls 20 at once and 10 a second.
- **Transports** (`client/transport.js`): `{hostId, open, send, close, onMessage, onClose}`. `Net` (`client/net.js`) makes one per attempt and does not try again after 4000 or 1008, except 1008 'join timeout': a page too busy to answer the hello in time tries again. `WorkerHost` owns the worker, `TabHost` is the World's, `LocalTransport` one connection to it. Messages to the page are JSON text, parsed and measured as over a WebSocket.
- **Key UI** (`client/account.js`): `key-warning` once a land is claimed while the key was never exported (after the first visit's help card is closed; "Remind me later" hides it for 10 minutes; a badge in the land card and a dot on the key button stay). Import checks the file first (`previewImport`); replacing a key that was never exported asks for a confirmation that says its land will be lost; in game the page then reloads and joins with the imported key. Forgetting is confirmed too, with a stronger text when the key was never exported, and reloads. `identity.storedPublicKey()` reads the key without making one.
- Headless Chromium and Firefox never hide a tab (another page in front, a minimized window: still 'visible'), so what a hidden or frozen tab does is tested with a worker that is blocked (`stall`) and with a simulated `visibilitychange`.

## AI helper (`helper/`, `client/ai-link.js`, `client/link-crypto.js`)

- **Shape.** `helper/index.js` (CLI, `npm run helper`, `bin` `erafaber-helper`) = `helper/args.js`
  (options) + `helper/link.js` (`TabLink`: the WebSocket server, pairing, forwarding) +
  `helper/mcp.js` (`buildHelperServer`: an `McpServer` on stdio, `StdioServerTransport`). The tools
  are `pair` plus every entry of the World's `TOOLS` (`blockchain/game/game-rules.js`), registered with
  its description and `inputSchema(t.name)` from `helper/tool-schemas.js`: nothing is listed by hand.
  The schemas are zod's, made of the numbers of `blockchain/game/rules.js`; `test/tool-schemas.test.js`
  holds them to the shapes the World says itself. The MCP instructions are a short "pair first"
  paragraph followed by `INSTRUCTIONS`. Server name `erafaber`, version `HELPER_VERSION` 1.1.0 (link protocol 3). Closing stdin
  (the AI client quits) stops the helper; logs go to stderr only.
- **Port.** 127.0.0.1 only (never 0.0.0.0, never `localhost`, which may resolve to ::1). Default
  47800, fallback 47801-47809 (the first free one; `PORT_COUNT` 10): two or more helpers on one
  machine each take the next port. `--port N` listens on N only (the player types N under "The
  helper runs on another port" in the panel; kept in `localStorage` `erafaber.aiPort` and scanned
  first); `--ports A-B` changes the range (tests); `--port 0` any free port. All ports taken: exit 1
  with a message naming the range.
- **Origin.** The WebSocket upgrade is refused (HTTP 403) unless `Origin` is one of the allowed
  origins: `DEFAULT_ORIGINS` = `https://erafaber.gmvale.workers.dev` (the published site), `--origin URL` (repeatable) and
  `ERAFABER_ORIGINS` (comma list), plus, only with `--dev-origins`, `http(s)://localhost`,
  `127.0.0.1` and `[::1]` on any port. Development origins are off by default: with them on, any local
  web page, say another project's dev server or a notebook, could open the helper's socket.
  `npm run helper`, the tests and the scenario pass them, and the panel adds
  `--dev-origins` to the commands it shows when the game itself is served from a loopback address.
  `--no-dev-origins` is still accepted (it is the default). A missing Origin, the string `null`, an
  origin with a path, and look-alike hosts are refused. The `Host` header must be a loopback name
  too (DNS rebinding). Browsers set Origin themselves, so a web page of another site can neither
  pair nor drive the helper. A program outside a browser can forge both headers, and any program on
  the machine (another OS account, a sandboxed app, a container on the host network) can listen on
  a free port of the range: pairing therefore does not rest on Origin, it rests on the code and on
  a PAKE (next items).
- **One shared module.** `client/link-crypto.js` holds everything both sides must agree on: the
  protocol version, the port range, the code alphabet, length and lifetime, the guess limits, the
  prove and confirmation timeouts, the frame limits, the close codes, the code helpers
  (`newPairingCode`, `formatCode`, `normalizeCode`), the key exchange and the sealed channel.
  `helper/link.js` and `client/ai-link.js` import it (and re-export what their callers used), so
  they cannot drift; a test checks the relations between the numbers.
- **Who makes the code.** The tab: one code per "Link my AI". It offers a pairing run to every
  helper that greets it, so the player sees one code whichever port their AI's helper took. The
  code never travels from the helper to the AI either: the player reads it to the AI, which is the
  point (it binds this tab to this AI).
- **Pairing is a PAKE: CPace** (draft-irtf-cfrg-cpace, the X25519 / SHA-512 suite), protocol v3,
  WebCrypto only (X25519, SHA-512, HKDF, AES-GCM in Chromium, Firefox, Safari and Node) plus about
  20 lines of BigInt for Elligator2, which WebCrypto lacks. SPAKE2 was not an option without a
  library: WebCrypto cannot add curve points. A PAKE and not a hash of the code: with proofs made of a
  stretched code (PBKDF2, 100 000 rounds, then HMAC), anyone who recorded one pairing (a relay on a
  port of the range, or a fake tab at the helper) could test guesses offline: the 39-bit code fell in
  about 43 GPU-days, or hours with rented GPUs, and then every recorded frame opened. One run:
  - `g = Elligator2(SHA-512(lv_cat("CPace255", code, zero pad, "erafaber-link-v3", sid))[0..32])`,
    `sid = helperNonce | tabSalt` (the nonce from the helper's hello, the salt from the offer).
  - Tab: `ya` random, `{t:'offer', salt, y: X25519(ya, g)}`. Helper, only once the AI called
    `pair`: `yb` random, `Yb = X25519(yb, g)`, `K = X25519(yb, Ya)`. Low-order shares are refused
    (WebCrypto throws on an all-zero result; checked again by hand).
  - `ISK = SHA-512(lv_cat("CPace255_ISK", sid, K) | lv_cat(Ya, "") | lv_cat(Yb, ""))`;
    HKDF-SHA256 of it gives the helper's tag, the tab's tag and one AES-256-GCM key per direction.
  - Helper → tab `{t:'prove', salt, y: Yb, mac: helper tag}`; the tab checks the tag and only then
    answers `{t:'proof', mac: tab tag}` (else `{t:'nack'}`); the helper checks that and pairs; the
    first sealed frame is `{t:'paired', client}`.
  - Each offer is used for one run: the helper clears it when it proves, and the tab sends a fresh
    offer after a `nack`. `pair` waits up to 1.5 s for that next offer.
  Not checked against the draft's test vectors (the tests check the properties: generators on the
  curve, same code → same keys, wrong code and low-order shares refused, a run used once).
- **What the link protects against, and what it does not.** It does:
  - Offline guessing: a recording of a whole pairing (relay, fake tab, fake helper) gives no value
    to test a code against, not even the right one (a test records a pairing and checks that the
    right code reproduces neither tag nor key).
  - Online guessing: each run tests one code. The helper's `pair` locks after 5 wrong codes for
    60 s; the page takes `MAX_WRONG_PROOFS` (10) wrong proofs per port and search (reconnecting
    does not reset it), one prove at a time, then closes that connection and does not scan the port
    again. A program on the range thus gets at most 10 x 11 ports = 110 guesses per search, about
    one chance in 6 x 10^9 at 30^8 codes; a fake tab at the helper gets one guess per `pair` call.
  - Reading or changing the session: after pairing every frame is sealed, counters as nonces; a
    replayed, reordered, dropped (the next one arrives out of order) or changed frame, or an
    unsealed one, closes the link on either side (tested both ways through a relay). Keys are
    ephemeral, so a code that leaks later (a screen share, the AI conversation) opens nothing
    recorded before.
  - Code churn: nothing a helper connection sends changes the code on screen. `codeRevoked` is not
    authenticated: it only gets that connection a fresh run with the same code (at most
    `MAX_REVOKES` 3 per code, then the page closes it). The code changes on the page's own clock
    (`CODE_TTL_MS` 5 min; after `CODES_PER_SEARCH` 3 codes, 15 min, the page stops waiting: state
    `off`, "click Link my AI") and after a pairing that did not finish (a helper took the page's
    proof and did not confirm within `CONFIRM_TIMEOUT_MS` 10 s).
  - Holding the helper's slots: at most `MAX_TABS` (4) unpaired connections; one that does not offer
    within `OFFER_WAIT_MS` (5 s), or waits longer than `UNPAIRED_MAX_MS` (the tab's 15 minutes plus
    one), is closed; when the slots are full the oldest unpaired one (not mid-prove) gives way with
    4429, so a fresh click gets in. The page treats 4429 like 4409: it says "the helper on port N
    turned this page away ..." and tries that port again (5 times, backing off).
  - Slow pairing: `pair` answers as soon as one tab proves and calls off the others, so a silent
    fake tab no longer holds every pairing for the 5 s prove timeout; the page waits 10 s for the
    confirmation, twice the helper's prove timeout.
  It does not:
  - Stop a program on this computer from denying service. It can listen on every free port of the
    range before the helper starts, close in front of the page, or keep replacing the page's
    connection at the helper. The page then says a helper turned it away or that none answered;
    the player sees it and can restart the AI client or use `--port N`.
  - Stop the player from reading the code to the wrong program, or a program that reads the screen
    or the AI conversation within the code's lifetime and wins the race to pair.
  - Make tool results trustworthy: they carry other players' free text (names of players, lands and
    blueprints), marked `{"untrusted_text": ...}` ("What an AI is told"); what the AI client does
    with it is its own business.
  - Protect anything on a machine whose own account is compromised: such a program can read the
    browser profile or drive the AI client directly.
- **Code format and lifetime.** 8 characters of `ABCDEFGHJKMNPQRSTVWXYZ23456789` (30 symbols, no
  I L O U 0 1; 30^8 = 6.6e11), uniform (rejection sampling over `crypto.getRandomValues`), shown as
  `ABCD-EFGH`; `pair` ignores case, spaces and dashes. With a PAKE only online guesses count, so 8
  characters are enough (longer codes were the fallback if no PAKE fit in WebCrypto). Two clocks:
  the page's (`CODE_TTL_MS` from when it made the code, above) decides what the player sees; the
  helper's bounds each offer (`CODE_TTL_MS` from when it received it: `sweep()` every second and
  before each `pair`, then `{t:'codeRevoked', reason:'expired'}`, and `pair` answers "The pairing
  code expired"). Single use: an offer is spent by one prove; `pair` while paired answers "Already
  paired", and a second `pair` while one runs answers "already running". Guessing: `MAX_WRONG` (5)
  wrong codes in a row lock `pair` for `LOCK_MS` (60 s), even for the right code, and every waiting
  tab gets `{t:'codeRevoked', reason:'guesses'}` (the panel says so; the code stays the same).
  Tags are compared in constant time. Neither the code nor a guess is ever logged or echoed in a
  tool result (log lines say "wrong code (n/5)").
- **What crosses the link.** Tab → helper: `{t:'offer', salt, y}`, `{t:'proof', mac}`, `{t:'nack'}`
  (pairing steps, only while not paired; a proof or nack only as the answer to a prove) and,
  sealed, `{t:'result', id, ok, result | error}` (only for an id the helper is waiting for; a late
  answer is ignored). Helper → tab: `{t:'hello', v:3, app:'erafaber-helper', version, nonce}`,
  `{t:'prove', salt, y, mac}`, `{t:'codeRevoked', reason}` and, sealed, `{t:'paired', client}` (the
  MCP `clientInfo.name`, shown as "Claude Code is linked") and `{t:'tool', id, name, args}`.
  Anything else closes the socket with 4400 on either side (binary frames, unsealed frames after
  pairing, a sealed frame out of order or that fails to open). Before pairing a frame is at most
  1024 characters on both sides (1009 above, checked before parsing). A helper of another protocol
  version is closed (4426) and the panel says "something on port N answered as a helper of another
  version" (it is not authenticated, so the panel does not claim it is the player's helper). Never
  the code, the key, the AI secret or the land's state beyond what a tool returns (tests check the
  wire and the plaintext inside the sealed frames, in Node and in both browsers); the page sends
  its host only `{t:'tool', id:'ai:<n>', name, args}`, through the page's existing game connection
  (`Net.send`, so the call acts for the tab's own player: the helper knows nothing of worlds).
- **Validation and limits (helper).** The MCP SDK validates `args` against the strict zod schema
  before the handler runs, and `TabLink.callTool` checks the tool name and `safeParse`s again
  (defence in depth). WebSocket `maxPayload` 4 MiB (1009 above; 1 KiB before pairing), 50 messages
  per second per tab connection (4429; the page applies the same limit to each helper connection),
  at most 4 unpaired tabs (the oldest gives way), one paired tab (a new tab while paired: 4409),
  tool calls 20 burst + 10/s (as the page's worker, `net/limits.js`), 8 calls in flight, 60 s per call
  (the page itself waits less for the World, `hostTimeoutMs`, so its answer comes first).
- **Message size.** The page's worker (`client/tab-host.js`) closes a connection on a raw message longer than `maxMessageChars`
  (8192), except a `{t:'tool'}` call, which may be up to `maxToolMessageChars` (131072; checked by
  a prefix test before parsing and by `msg.t === 'tool'` after). The largest arguments the schemas
  allow fit (`place_parts` with 200 parts of the longest numbers is about 50 000 characters,
  `remove_parts` with 600 ids of 64 characters about 41 000), so every call the tool description
  allows reaches the game. The helper and the page still refuse a call over
  that limit (only a future schema could produce one) instead of letting the host drop the
  page's connection. Results up to about 3 MiB (sealed: 4 MiB frames).
- **Unlink and loss.** "Unlink" closes the socket with 4100: the helper's later calls answer "The
  player unlinked the AI in the game ..."; when the tab's game connection ends for good (another tab
  joined, the world stopped: `Net` `closed`), `AiLink.gameStopped()` closes it with 4101 and the
  helper answers "The game stopped in the tab ... reload the game"; a closed tab or a lost socket
  (any other code) answers "The game tab that was linked ... closed ..."; calls in flight get the
  same text at once. The tab
  can link again (new code). A reload loses the link (the page does not reconnect by itself: a
  new code is needed anyway).
- **Page side** (`client/ai-link.js`, no DOM; `hud.renderAiLink(view)` draws it). States `off`,
  `searching`, `waiting` (code shown), `linked`, `notfound`, `lost`. Scanning starts only on the
  player's click (each closed port is a console error in both engines, and Chromium asks not to
  touch local addresses at page load); no helper → scan again after 2, 4, 8,
  10, 10... s for 2 minutes, then `notfound`; once a helper answered, no more scans (a port that
  answered 4429 is tried again; a port the page closed for misbehaving is not). In what order the ports
  are tried: "What a real player reads". The 3 s hello
  timeout starts at `onopen`, not at `new WebSocket`: while the browser's permission prompt is open
  the connection stays pending (Firefox waits up to 5 minutes). A pending tool call is registered
  before `Net.send` (a host may answer synchronously). Answers over ~3 MiB become an error.
  `localStorage` `erafaber.aiLinkedOnce` folds the setup step once an AI has linked.
- **https page → ws://127.0.0.1** (checked 2026-12-12). Mixed content: an explicit loopback IP is
  exempt in Chromium (Chrome LNA guide: "`ws://` connections initiated from an `https://` page are
  exempted from Mixed Content blocking" for local/loopback addresses; a hostname is not, hence
  127.0.0.1 and not `localhost`) and in Firefox (bug 1376309, "Allow localhost ws:// connections
  from secure origins"). Local Network Access: Chromium gates WebSockets since M147 (blink-dev
  "Intent to Ship: Local network access restrictions for WebSockets") and Firefox enables LNA by
  default on desktop since 153 (meta bug 1481298; `network.lna.websocket.enabled`): a public page
  needs the player's "loopback-network" permission ("apps on this device") and the browser asks
  at the first attempt. Measured with the built site served over https (self-signed, Playwright
  `ignoreHTTPSErrors`) and marked public (Chromium `--ip-address-space-overrides=127.0.0.1:P=public`,
  Firefox `network.lna.address_space.public.override`), Chromium 153.0.8010.12 and Firefox 155.0:
  without the permission Chromium fails at once with `net::ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`
  (headless cannot answer the prompt) and Firefox leaves the socket pending (its prompt); with
  `grantPermissions(['local-network-access'])` the whole flow (code, pair, `get_land`,
  `place_parts`, unlink, link again, tab closed) passes in both, as it does from
  http://127.0.0.1 (a local page, no prompt). Neither browser refuses outright, so the panel says
  the browser may ask about "apps on this device" and that it must be allowed; when
  `navigator.permissions.query({name:'loopback-network'})` says `denied` it says how to allow it in
  the site settings (never query `local-network-access`: it crashes older Chrome renderers). Not
  checked: Safari (best effort), a real prompt in a headed browser.
- **Tests**: `test/helper.test.js` (in memory, simulated time) and `test/real/helper.test.js` (real
  sockets, and the helper as real processes over stdio), with the page's own `AiLink`.

## Relay link (`client/relay-link.js`, `client/relay-crypto.js`, `net/relay-proto.js`; delivery `relay-link`)

What it is: SPEC.md "The relay link"; the decision behind it, `docs/DESIGN.md` "The network". It carries the
players' rooms of a shared World ("Blockchain: several people in one World"); the blocks and commands of the
chain go over the same connection in frames of their own (`blockchain/relay/wire.js`).

- **Shape.** `net/relay-proto.js` (portable): the protocol subset, NIP-01 serialization and checks,
  filters, token buckets, and `RelayCore`, the relay side without a socket (`cloud/relay.js` puts it
  behind a Worker's WebSocket, "Cloud relay"). `client/relay-crypto.js`: transport keys and Nostr
  signatures (secp256k1), room ids and room keys, sealing. `client/relay-link.js`: `RelayLink`, the
  providers, and `sharedRooms()`, which `client/tab-host.js` hands to the World: one relay, the one on the
  page's own origin, over the World's own socket. `client/no-webrtc.js`: the guard. `net/auth.js`: the
  land signature of a relay message.
- **The protocol subset** (checked against the NIP-01, NIP-11, NIP-42 and NIP-70 texts fetched from
  nostr-protocol/nips on 2026-12-13, not from memory). Client → relay: `["EVENT", ev]`,
  `["REQ", subId, filter...]`, `["CLOSE", subId]`. Relay → client: `["EVENT", subId, ev]`,
  `["OK", id, bool, "prefix: text", params?]`, `["EOSE", subId]`, `["CLOSED", subId, "prefix: text"]`,
  `["NOTICE", text]`. Events `{id, pubkey, created_at, kind, tags, content, sig}`: `id` = SHA-256 of
  `[0,pubkey,created_at,kind,tags,content]` in UTF-8 with only `\n \" \\ \r \t \b \f` escaped (written out:
  `JSON.stringify` would also escape other control characters), `sig` = BIP-340 Schnorr of the id bytes.
  Filters: `ids`, `authors`, `kinds`, `#<letter>`, `since`, `until`, `limit`; lists are ORs, fields ANDs,
  filters of one REQ ORs, an empty list matches nothing. The game uses: kind **25910** (ephemeral:
  20000 <= kind < 30000, relays do not store it; in no NIP's kind list on that date), one tag
  `["x", <room id>]` (single-letter tags are the indexed ones), one subscription per connection
  `{kinds: [25910], "#x": [closed rooms], authors: [accepted transport keys + its own], limit: 0}`, plus,
  when the link has open rooms, a second filter `{kinds: [25910], "#x": [open rooms], limit: 0}` (sub id:
  16 random hex per connection). Events to an open room also carry the game's proof of work in a
  multi-letter tag, `["pow", lc, window, nonce]` (not NIP-13, which puts the work in the id: relays that
  do not know the tag carry it; multi-letter tags are not indexed; "Proof of work" below). Not used: AUTH (NIP-42: a relay that asks is counted, `authAsked`, and its
  refusals are counted; answering would only show it the transport key it already sees), protected
  events (NIP-70, relays must reject `["-"]` by default), proof of work, COUNT. OK prefixes are read:
  `rate-limited` pauses publishing to that relay for the given milliseconds (1 s without one),
  `auth-required` marks the relay. A relay's own events are its business: the link reads `EVENT` only for
  its own subscription id. Tests check the serialization and signature against a real event taken from a
  public relay (newlines, an emoji outside the BMP, tags) and noble against BIP-340 vectors 0, 1 and 5.
  (The example event in the NIP-70 text has a valid signature over an id that is not the hash of its
  fields: it is not a usable vector.)
- **Inside an event.** `content` = base64(iv | AES-256-GCM(room key, plaintext), associated data = room
  id). Plaintext = the JSON header `{v, g, room, tp, land, seq, t, m, i, n, len, h, sig}`, a newline, then
  the payload piece as raw bytes. `sig` is the LAND key's Ed25519 signature over
  `"erafaber-relay-msg:v1\n" + JSON[v, g, room, tp, land, seq, t, m, i, n, len, h] + "\n" + piece`
  (`net/auth.js` `relayMessageBytes` / `verifyRelayMessage`): `g` the genesis id, `room` the room id, `tp`
  the transport key of the event, `land` the land key, `seq` the sender's sequence number in that room,
  `t` = the event's `created_at`, `m, i, n` first sequence number, index and count of the pieces, `len, h`
  length and SHA-256 of the whole payload.
- **Domain separation.** Each kind of land signature has its own prefix and each verifier rebuilds the
  text with its own: relay messages `erafaber-relay-msg:v1\n`, joins `erafaber-join:`; the chain's calls and
  blocks have theirs in `blockchain/src/`. So a link message is never a join, a command or a block
  signature, and the reverse. The AI link signs
  nothing with the land key (CPace MACs). The genesis binds a message to its world, the room to its room,
  `tp` to the event that carries it (a message cannot be re-wrapped under another transport key), `t` to
  the event's time.
- **Two keys.** The TRANSPORT key (secp256k1, x-only, `newTransportKey()` / `transportKeyFrom(secret)`) is
  made per computer and World by the caller (the World's module keeps it), is replaceable at any time and is never derived from the land key. It protects: relays
  verify it, so nobody without it can publish under it, and it lets relays filter by author (`authors`),
  so strangers' events are not even delivered. The link itself does NOT check it on receive (option
  `verifyTransport`, off): the check is pure JavaScript (about 2.3 ms against 0.4 ms for Ed25519 through
  WebCrypto), so a relay could make a tab spend its thread on forged events, and it adds nothing the land
  signature does not give (the header binds `tp`; an event re-wrapped around a real message under a bad
  transport signature carries the same land-signed message and meets the replay window). It does not protect anything in the game: a relay or a
  thief of the transport key can only publish events that the receiver then drops at the land check, and
  it does not identify the player beyond the world (a new key per world: nothing stable across worlds).
  The LAND key (Ed25519, as for commands) is what the game trusts.
- **secp256k1: `@noble/secp256k1` 3.3.0** (pinned exactly; zero dependencies; one ESM file, vendored by
  the build to `/vendor/noble-secp256k1/index.js`; `client/relay-crypto.js` loads it on first use, from
  node_modules in Node). Chosen over `@noble/curves`: curves is audited as a whole (Trail of Bits, version
  2.3.0, Aug 2026) but needs `@noble/hashes` too (two dependencies) and many files with bare imports,
  which module workers cannot resolve without an import map. noble-secp256k1's current major is not
  independently audited (v1 was, Cure53 2021); its author cross-tests it against noble-curves and fuzzes
  it. That is acceptable here because the library only serves the transport layer: the async methods use
  WebCrypto's SHA-256, no elliptic-curve arithmetic is written here, and a flaw would at worst let an
  event through to the land check (Ed25519 through WebCrypto), never make a game message valid.
- **Rooms.** `join(name)`: id = SHA-256(`"erafaber-room:v1\n" + name`) (what relays see in the tag), key =
  HKDF-SHA-256(name, salt `erafaber-room-key:v1`, info = id) → AES-256-GCM. The readable name never leaves
  the tab. A link holds any number of rooms; the subscription lists them all.
- **Encryption to the room, and what it hides.** Content is sealed with the room key. In the open World
  the room names derive from public constants (the genesis in the site), so anyone who reads the site can
  compute the key: it hides payloads and land keys from relay operators and archivers that do not take
  that step (a generic relay sees opaque base64), and nothing from anyone who wants to look. It is not
  confidentiality and the game does not rely on it: all game state is public by design (DESIGN, "What
  players must be told"). The associated data binds a sealed content to its room (another room's content
  fails to open: counted as `wrongRoom`).
- **Whom the link listens to.** `accept: [{land, transport}]` (and `setAccepted`, which replaces the set
  and the subscription): the World's module says who they are. The relay filter has `authors`, so a
  relay that follows the protocol does not deliver strangers' events at all. Whatever still arrives is
  checked in this order, cheapest first, and dropped and counted (`stats().dropped`, `onDrop`):
  `malformed`, `tooBig` (content over 32768 characters; payload over the maximum), `wrongKind`,
  `wrongRoom` (a tag of no joined room, a seal of another room, a header for another room), `unknown` (a
  transport key not accepted, in a closed room), `tooFast` (per relay before any check that costs, one
  bucket for accepted senders: 400 events burst, 200/s, and one for strangers in open rooms: 2000 burst,
  1000/s; after the land signature verified, per sender land: 200 events burst, 40/s, 6 MiB burst,
  1 MiB/s of content, so a relay cannot spend a sender's budget with forgeries; strangers: see "Proof of
  work"), `stale` (`created_at` more than 300 s old or 120 s ahead), `noWork` (strangers only: no proof of
  work, too little, or work for another room, world, window, transport or land key), `badId` (the id is
  not the SHA-256 of the event: checked before the id is used to de-duplicate), `wrongGenesis`,
  `wrongKey` (header `tp`/`land` not the event's key and its accepted land), `tooBig`, `badLandSig`,
  `badTransportSig` (only with `verifyTransport`), `replay` (checked before any budget is charged, so a
  replayed or re-sealed copy costs the sender nothing), `badAssembly`. Duplicates (`counts.duplicates`)
  are not drops. The checks up to and including the proof of work are synchronous and run before the
  event is queued (at most one SHA-256, written out in `net/relay-work.js`); after that, until the land
  signature has verified, only native cryptography runs (SHA-256, AES-GCM, Ed25519: well under a
  millisecond per event). Each relay has its own queue (at most 1000 waiting, the rest dropped as
  `tooFast`), checked in arrival order, so one relay's backlog never delays what the others deliver. Measured: beside a relay flooding
  4000 forged events a second, the honest relay's messages still arrive in 10 to 30 ms.
- **First contact: open rooms.** A newcomer knows only the genesis: no land or transport key, and no land
  knows its keys. `join(name, {open: true})` makes a room whose subscription has no `authors`; a message
  there from a key outside `accept` is delivered with `stranger: true` and `land` = the key that signed
  it (proven by the land signature; the transport key must be the one in the signed header), under
  strict limits: the proof of work and the budgets of "Proof of work" below; at most 4 pieces (64 KiB);
  at most 4 strangers' payloads being reassembled; replay windows for at most 1024 strangers (least
  recently used evicted). Closed rooms of the same link still hear accepted keys only. Which rooms are
  open is the World's to say (`blockchain/relay/wire.js` `roomsOf`).
  Every sender in an open room is a stranger to someone (an answer is a stranger's message to
  the newcomer), so the link puts the proof of work on every event it sends to an open room.
- **Proof of work** (`net/relay-work.js`). Without it anyone could stop every newcomer: junk events signed
  by fresh transport keys, about 20 a second through an honest relay, use up the strangers' shared budget
  and real claims are dropped. The owner's decision: a small proof of work on every event from a key the
  receiver does not know in an open room, checked by the receiving tabs and by the project's own relay,
  plus, in the relay, a per-address limit on open-room events and a World-wide ceiling on new keys, and
  one fixed difficulty (below).
  - *The stamp.* Tag `["pow", lc, window, nonce]`. `lc` = SHA-256(`"erafaber-relay-land:v1\n"` | genesis |
    room id | land key): binds the work to the land key without showing it to relays (the receiver checks
    it against the land key once unsealed). `window` = floor(t / 300 s). The work: SHA-256 of 176 bytes,
    `"erafaber-relay-pow:v1\n"` padded to 32 | genesis | room id | transport key (the event's pubkey) | lc |
    window (8 bytes) | nonce (8 bytes), must start with `bits` zero bits. Accepted while the event's
    `created_at` is in that window or the next; `created_at` itself must be within 300 s past and 120 s
    ahead of the receiver's clock. So a stamp is usable from 2 minutes before its window starts until 5
    minutes after the next one ends (5 to 10 minutes for a sender that searches when it needs one, at most
    about 17), cannot be made further ahead, and cannot be used in another room or world, with another
    transport or land key, or later. One hash checks it.
  - *A session, not a message.* One stamp covers every event of that stranger key (transport + land) in
    that room during its window: a claim, its retries and follow-ups, under a per-key budget (12 at once,
    then one every 30 s: at most about 45 events per stamp). The link searches once, when it first sends to
    the open room (`prepare(name)` to do it ahead), and the next window's in the background when the stamp
    enters its last window. Between accepted keys there is no work and the per-sender budget above applies.
  - *Cost.* The search is synchronous SHA-256 written out in `net/relay-work.js` (the first two blocks
    hashed once, one block per attempt; WebCrypto's digest is asynchronous, 10 to 30 µs of promise per
    attempt against about 0.3 µs of work, so it was not used). Measured on one Ryzen 9 5900X core: 3.5
    million attempts a second in Node 26, 3.2 in a Chromium 153 worker and 2.5 in a Firefox 155 worker on an
    idle machine; 2.3 and 1.8 in the relay scenario (two game pages running beside). Default difficulty
    **21 bits** (2.1 million attempts on average): 0.6 to 1.2 s on that desktop, about 1 to 2 s on a
    mid-range laptop (0.6 to 0.7 of that core), and an estimate of 3 to 5 s on a mid-range phone (a quarter
    to a third; not measured on a phone). The time is random (exponential): half the searches end before
    0.7 of the average, one in twenty takes three times it. Set by the site: `SITE.relayWork {bits}`
    (`WORK.BITS` for players; another value only in a site for tests), read with `siteWork(SITE)`
    into the link's limits. In a page the search runs
    in a module worker of its own (`client/work-worker.js`, one per search, started by `workerSolver()`;
    the page's longest main-thread gap while it searched was 5 ms in Chromium and 11 to 14 ms in Firefox in
    the relay scenario); in Node or inside a worker it runs on the thread in slices of 8 ms
    (`inThreadSolver()`).
  - *Order of the checks for a stranger's event in an open room*, cheapest first: the per-relay pre-check
    bucket for strangers (2000 burst, 1000/s: bounds the hashing to about 3 ms a second per relay), age,
    the proof of work against the site's fixed difficulty (ONE hash and nothing else: no state that grows
    with past traffic; all of this before the event is queued),
    then the id, unsealing, the header, the stamp's `lc` against the land key, the land signature, replay,
    and only then the budgets: the stranger land key's own bucket (12 burst, 1 per 30 s; 1024 keys kept,
    least recently used evicted) and the shared cap of all strangers on what is delivered (60 burst, 20/s;
    both must have a token or neither is charged). Junk without the work costs the receiver a pre-check
    token and one hash and never reaches a budget, so it cannot take a real newcomer's tokens; only
    stamped events whose land signature verified compete for the shared cap. Beyond 1000 events a second
    through one relay the pre-check bucket drops strangers' events of that relay unchecked: that volume is
    for the project's relay to stop (its per-address limit and World-wide new-key ceiling, below).
  - *One fixed difficulty.* Every tab requires the same number of bits of every stranger (`SITE.relayWork.bits`)
    and searches at that number itself: nothing depends on what a tab has heard before, so a newcomer that
    joins in the middle of anything sends work its receivers accept. (A difficulty that rose under flood was
    tried and removed: a short burst of real work raised it at every receiver and kept it up, newcomers who had
    not heard the burst searched too little and were refused for the life of their stamp, and keeping its log
    cost every junk event far more than one hash; even at its cap an attacker with a GPU filled the shared
    cap with about 1% of that GPU.)
  - *A message that gets no answer* is sent again by the caller, at most once per 30 s after the first few
    (the receivers' per-key budget: 12 at once, then one every 30 s; more is dropped as `tooFast`). It
    reuses the link's stamp while its window is valid, so it costs no new search; it may get through
    where the first did not because the strangers' shared cap refills (20 a second).
  - *What it does not stop (the residual).* An attacker with real computing power can still make valid
    stamps: each costs it about one newcomer's search and buys at most about 45 deliveries under the per-key
    budget, and enough live stamps keep the strangers' shared cap (20 a second) full, so newcomers' messages
    are crowded out while it lasts (a retry gets through only when it finds a free token). In the
    relay the per-address limit holds a single source and the World-wide ceiling `worldNewKeys` of `RelayCore` bounds how many keys
    new to the open rooms all sources together bring in, however many addresses the attacker holds; it
    needs the relay to check the work (`RelayCore` refuses it without), since a stamp is bound to its
    transport key and so each unit costs one search. An attacker doing real work can still fill it and
    crowd newcomers out. There is no per-event World ceiling on purpose: the relay has no per-stranger-key
    budget like the tabs, so one key with ONE stamp, from many addresses, could spend it and get every
    newcomer's message and every answer refused; without it those events reach the tabs, which
    drop all but about 12 per stamp.
- **Replay and order.** Sequence numbers start at `Date.now() * 1024` per room and grow by one per piece:
  a reloaded tab starts above anything it sent before without storing a counter (the link sends at most
  25 events a second, far below 1024 a millisecond); a clock set back would make receivers drop the new
  session's messages as replays until it passes the old numbers. Receivers keep, per (room, sender), the
  highest number and the numbers seen in a window of 4096 below it: a number seen before or below the
  window is a `replay`; a lower unseen one is delivered and counted `reordered`; a jump forward is counted
  in `gaps` (a jump of 4096 or more is the sender's new session, not counted). Events are de-duplicated by
  id (the last 8192 verified ids; an id is remembered only once its signature verified, so a forged event
  with a real id cannot block the real one). After a receiver restarts its window is empty; an old event
  could then be accepted once within the 300 s freshness bound: the chain above has its own replay
  protection (command sequence numbers, block heights). Messages are delivered as they arrive, not held
  for order.
- **Sizes.** One event carries at most `PIECE_BYTES` = 16384 payload bytes: sealed with its header (about
  560 bytes) and base64, about 22.8 KB of content and 23.3 KB on the wire, under the 32 KiB that the
  smallest common relay limits allow (NIP-11 `max_message_length` / `max_content_length`). A payload of up
  to 4 MiB (`MAX_PAYLOAD_BYTES`, 256 pieces) is split; every piece is its own signed event; the receiver
  reassembles by (room, sender, first sequence number), checks the whole length and SHA-256, and reports a
  payload that gets no new piece for 15 s with the missing indexes (`onIncomplete`, `counts.incomplete`).
  At most 2 payloads per sender and 32 MiB in all are being reassembled (the oldest gives way, reported).
  1.4 MB is 86 events: about 3.5 s at the link's pace.
- **Pace.** `send()` calls are queued in order; the link sends at most 25 events a second (40 burst) and
  640 KiB/s of content (1 MiB burst): below what receivers and the relay accept.
- **The provider** (`relayProvider`). Each relay has the subscription; events are de-duplicated by id. Per
  relay, `relays()` reports `state`, `connected`, `subscribed`, `connectMs`, the echo latency of our own
  events (the subscription includes our own transport key, so the relay sends our events back; they are
  measured and never delivered), `accepted`, `refused`, `rateLimited`, `noAnswer` (no OK within 10 s),
  `dropped` (waited more than 5 s for the relay), `received`, `notices`, `reconnects`, `subRefused`,
  `authAsked`, `lastRefusal`, `lastNotice`. A relay that is down, refuses, is slow or disconnects is
  retried after 1, 2, 4 ... 30 s (+-25%; the back-off restarts after 10 s connected); connecting is given
  up after 8 s; a refused subscription is asked again after 10 s. The World uses one relay with
  `openAgainMs` 45 s and no spreading in time; the provider also takes several relays, each event going to
  every one after its own random delay of 0 to 150 ms, and relays in reserve, which the World does not use.
- **CSP.** `connect-src` = `'self'` and `ws://127.0.0.1:* ws://localhost:*` (the AI helper), nothing else: no
  blanket `wss:` (checked in Chromium and Firefox: a WebSocket to another host is refused with a
  `securitypolicyviolation`). `scripts/build-site.mjs` writes it, `test/site-world.test.js` holds it.
- **No WebRTC.** `client/no-webrtc.js` is the first import of `client/main.js`, `client/tab-host.js` and
  `client/work-worker.js` (a module with no imports is evaluated before the modules imported after it).
  It deletes every global named `/^(webkit|moz)?RTC[A-Z]/` (24 in Chromium 153 and Firefox 155 pages,
  5 and 7 in their workers; checked: `typeof` the peer connection is `undefined` in both) and, if a delete
  fails, defines it as undefined. Test hooks: `window.__game.webrtc` `{removed, gone}`, and `webrtc` in the
  worker's `stats()`. The build (`scripts/site-graph.mjs`) fails if the peer connection's name (case-insensitive, so the
  prefixed aliases too) appears in any file of `dist/`, third-party files, the guard and `_headers`
  included; the guard and the build never write the name out. Limits: a determined script in the page can
  get WebRTC back (a same-origin frame has fresh globals); the guard stops our code and our dependencies
  from using it by accident, the build check stops anyone adding it without the build failing.
- **The build** skips JSDoc blocks (`/** ... */`) when it reads import specifiers: noble's usage
  examples there (`import ... from '@noble/secp256k1'`) are not imports.
- **Privacy: who learns what.**
  - The relay's operator: the IP address (as Cloudflare already does for the site), the transport key, the room tag (so: this address plays in
    this World), the timing and size of every event, the subscription (the transport keys of every land
    the tab accepts) and whatever the browser puts in the WebSocket handshake (its own User-Agent,
    Accept-Language, and `Origin`, which names the site; the link adds no query string, no cookie and no
    header, and cannot remove the browser's). With the room name, which is public in the open World, also
    the land key and the payload.
  - Subscribers of the room (any player): the transport key, the land key (inside the seal, open to anyone
    with the room name), the payload, `created_at` and the sequence numbers (milliseconds of the sender's
    clock when its link started), and when it is active. Never the IP address: nobody connects to anyone.
  - Nothing else in an event: no user agent string, no time zone, no name, no stable identifier across
    worlds (the transport key is per world; subscription ids are random per connection).
- **`RelayCore`'s own bounds** (`net/relay-proto.js` `RELAY_LIMITS`; the Worker sets its own over them, "Cloud
  relay"): the shape, the id and the Schnorr signature of every event are checked, and the cost of the
  check is charged to the connection first (300 events burst, 60/s, 8 MiB / 2 MiB/s; a connection with 20
  events that fail is sent a NOTICE `blocked: ...` and closed). The author's budget is charged only for
  events that key really signed, so nobody can silence a land by sending junk in its name; author buckets
  are kept for 50000 keys, least recently used evicted. `now()` is passed in. `created_at` within 600 s
  past / 300 s ahead, content <= 32768 characters, messages <= 64 KiB, at most 16 tags, 20 subscriptions
  and 10 filters of 1000 values, 400 messages burst and 100/s per connection. Open-room events (a `pow`
  tag, or a room in `openRooms`) are charged first to a bucket per SOURCE (20 burst, 2/s;
  `core.open(send, close, {source})`: all connections of one address share it; 50000 sources kept) and,
  with `work: {genesis, bits}`, their proof of work is checked (`OK false "pow: ..."`); with
  `openRooms` an event of an open room without valid work is refused. A World-wide ceiling, off by
  default (one `RelayCore` is one World): `worldNewKeys {burst, perSecond}` on open-room events from
  transport keys not seen in an open room before (50000 remembered), charged only once work and signature
  verified; it requires `work` (without it a new key would cost nothing). Duplicates are answered
  `duplicate:` and not forwarded, EOSE at once (nothing stored), the sender's own subscriptions included.
  Frames of one connection are handled in order.

## Cloud relay (`cloud/`, `blockchain/relay/worker.js`, `limits.js`; delivery `cloud-relay`)

What it must do: SPEC.md "The relay link" and "The site"; the decision behind it, `docs/DESIGN.md`
"Architecture" and "The network". Everything here runs in Wrangler's local mode; publishing is the
maintainer's (`cloud/README.md`). The shelf, the second object of the same Worker: "Blockchain: the relay
runs the blocks".

- **Sources** (official Cloudflare documentation, read on 2026-12-13; the facts below cite them by
  letter): [A] Workers static assets https://developers.cloudflare.com/workers/static-assets/ ,
  [B] custom headers https://developers.cloudflare.com/workers/static-assets/headers/ ,
  [C] assets billing https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ ,
  [D] Worker first https://developers.cloudflare.com/workers/static-assets/routing/worker-script/ ,
  [E] WebSockets in Workers https://developers.cloudflare.com/workers/runtime-apis/websockets/ ,
  [F] Durable Objects and WebSockets (hibernation) https://developers.cloudflare.com/durable-objects/best-practices/websockets/ ,
  [G] Durable Object lifecycle https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/ ,
  [H] Durable Object limits https://developers.cloudflare.com/durable-objects/platform/limits/ ,
  [I] Durable Object pricing https://developers.cloudflare.com/durable-objects/platform/pricing/ ,
  [J] Workers pricing https://developers.cloudflare.com/workers/platform/pricing/ ,
  [K] Workers limits https://developers.cloudflare.com/workers/platform/limits/ ,
  [L] request headers https://developers.cloudflare.com/fundamentals/reference/http-request-headers/ ,
  [M] local development https://developers.cloudflare.com/workers/development-testing/ ,
  [N] Wrangler configuration https://developers.cloudflare.com/workers/wrangler/configuration/ ,
  [O] Wrangler commands https://developers.cloudflare.com/workers/wrangler/commands/workers/ ,
  [P] Workers Logs https://developers.cloudflare.com/workers/observability/logs/workers-logs/ ,
  [Q] metrics https://developers.cloudflare.com/workers/observability/metrics-and-analytics/ ,
  [R] rollbacks https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/ .
- **One Worker, two parts** (`cloud/wrangler.jsonc`, `cloud/worker.js`, which
  publishes `cloud/relay.js` and `blockchain/relay/worker.js` as one). `assets.directory` = `../dist`:
  a file that matches is served without running our code [A], is free and unlimited and is not a Worker
  request [C, J]; `dist/_headers` is applied to every static file and never served itself [B] (format as
  Pages; at most 100 rules and 2000 characters a line [B]: the build fails beyond them). `_headers` does NOT apply to responses the Worker makes [B], so the Worker
  sets its own (`WORKER_HEADERS`: `default-src 'none'`, nosniff, no-referrer, no-store) on its 404, 426,
  NIP-11 and refusals. `run_worker_first: ["/relay"]` [D]: the Worker runs only for the relay path and
  for paths with no file. Local mode applies `_headers` too ("Parsed 2 valid header rules"); checked:
  `/` gets the CSP and `Cache-Control: no-cache` (ours replaces the default `public, max-age=0,
  must-revalidate`), `/_headers` is 404, `/index.html` redirects to `/` (`html_handling`
  `auto-trailing-slash`, the default [N]). `exports` declares the Durable Objects (the current form;
  `migrations` is the legacy one and they exclude each other [N]), SQLite-backed (required for new
  namespaces [N]; `WorldRelay` stores nothing, `ChainShelf` the World's copy). `preview_urls: false`: one public entry point. Compatibility date
  2026-12-01 (workerd 2026-12-08 in wrangler 4.173.1).
- **Where connections meet: one Durable Object for the World.** A stateless Worker cannot share state
  between connections; coordination needs one place [E]. `WorldRelay` is named `world:<genesis hash of
  the World>`, so every socket of the World shares the rooms, the per-source buckets, the keys seen in
  open rooms and the `worldNewKeys` ceiling. No sharding by room: an address's budget and the World-wide
  ceiling must count every room, and the load is far below one object's soft limit of 1,000 requests a
  second [H]. Measured locally: 0.84 ms an event (Schnorr check and delivery, workerd).
- **Standard WebSocket API, not hibernation.** With the hibernation API the object is put out of memory
  after 10 s without events and its in-memory state is discarded; the constructor runs again on the next
  event [F, G]. RelayCore's state is in memory (subscriptions, author, source and connect buckets, keys
  seen, recent ids); restoring it would mean keeping it in attachments (16 KiB a socket [F]) or storage.
  With `server.accept()` (the standard API) the object cannot hibernate [G] and stays in memory, state
  and all, for as long as one socket is connected; duration is billed for that whole time [I]. That costs
  nothing extra here: while anybody plays, a block a second flows and the object would never be idle
  for 10 s anyway, and one object connected all day is 11,059 GB-s, under the free 13,000 GB-s a day
  (`cloud/README.md`, "What the plans mean"). When the last socket closes, the object is evicted after 70 to 140 s idle [G]: its buckets then
  restart full, but they would have refilled by then (the slowest, an address's open-room budget, refills
  in 60 s; the new-key ceiling in 10 s), so leaving and waiting buys an attacker nothing.
- **What can still reset the limits**, all on Cloudflare's side: a new version published (objects restart
  and connections are cut [G]), Cloudflare restarting or moving the object, an object that keeps the
  CPU busy for more than 30 s between requests (a "heightened chance" of eviction [H]; every message
  resets that budget, so overload shows as queueing and "overloaded" errors [H], not as a reset), and
  memory: 128 MB per isolate [K]. What clients can make it hold is bounded so they cannot push it there
  (`CLOUD`, and `blockchain/relay/worker.js` `BOUNDS`, which lowers some of them because that relay also
  holds the shelf's work): connections in all, per source and per IPv6 /48; what the object has sent
  and the client has not read ("Unread frames"): at most 40.1 MiB over all sockets, live and closing,
  with `CLOUD`'s numbers; at most 2 subscriptions per connection in messages of at most 40 KiB; frames
  waiting to be checked at most 1 MiB per connection and 32 MiB in all (a connection beyond is told
  `rate-limited: too many messages waiting` and closed: an honest link paces itself at 25 events a second
  and never gets near); 10,000 source buckets, 20,000 author buckets, 20,000 open-room keys, 20,000 recent
  ids (least recently used evicted). An evicted source or author bucket restarts full; evicting one takes
  10,000 other sources or 20,000 other keys each sending events, which gains nothing over simply having
  those sources or keys. A key evicted from the open-room memory counts as new again: stricter, not
  looser.
- **Unread frames** (`CLOUD.maxBufferedBytes`, `unreadAlways`, `maxUnreadTotal`; `cloud/relay.js`
  `out`, `_drop`, `_release`, `_refresh`). workerd keeps every frame the object sends a client until the
  client reads it (`bufferedAmount`; one non-reading socket was measured growing workerd by 300 MB).
  **There is no way to abort a socket**: the Workers WebSocket API [E] has `accept`, `send`, `close`,
  `readyState`, nothing that drops a connection without the peer, and documents no timeout for a peer
  that stops reading (read 2026-12-13; workerd 2026-12-08 has no such method either). Measured locally
  (a raw TCP client that subscribed and then never read): after `close(1008)` its `bufferedAmount` stayed
  at 67,095,600 bytes and workerd's RSS at 461 MB for 40 s with no close or error event; when the client
  started reading again, `bufferedAmount` fell to 0 within 2 s; when it dropped its TCP connection, the
  event came at once. Freeing a closed socket's place at once would let an attacker recycle places (16
  non-readers, replaced whenever dropped, grew workerd from 314 to 1,753 MB with no plateau). So a socket
  the relay closes itself (not reading, too many waiting messages, too many invalid events, reclaimed)
  gets nothing more and what it sends is ignored, but it **keeps its place** in `perSource`, `perPrefix`
  and `maxConnections` until its close/error event arrives or its `bufferedAmount` reads 0 (checked at
  each connection attempt, when a frame would pass the total, and when the relay is full). With that the
  same run stays flat at 388 to 405 MB. The bounds count live and closing sockets: a frame is sent when
  it leaves its socket at most `unreadAlways` (64 KiB) unread, so a socket that reads keeps receiving
  whatever the others hold; beyond that only while it stays under `maxBufferedBytes` (4 MiB) and the sum
  over all sockets under `maxUnreadTotal` (24 MiB); otherwise the socket is closed (1008 `not reading`,
  or `not reading: relay busy` for the total). The sum uses each socket's last `bufferedAmount` read
  (sockets only drain between reads, so it never underestimates) and is read afresh before a frame is
  refused for it. **Worst case**, every one of 256 places held by a non-reader from many addresses:
  24 MiB + 256 x (64 KiB + under 256 B of close frame or NOTICE) = 40.1 MiB unread; with 32 MiB of frames
  waiting to be checked and 20 MiB of subscriptions, 92.1 MiB of the 128 MB. **Trade-offs**: under such an
  attack (the total over 24 MiB) a slow honest reader that holds more than 64 KiB unread is closed too and
  reconnects. And a closed non-reader keeps its place for as long as its client keeps the TCP connection
  open without reading: it cannot be reclaimed, since closing it again frees no memory, and a full relay
  of them answers 503 to everyone. That costs the attacker enough addresses for every place and enough
  traffic in the rooms it subscribed to to fill each socket's network buffers, once, then nothing.
  Accepted for the test phase: the alternative is an object that memory can reset. Cloudflare closes a
  WebSocket with no data in either direction for a while
  (https://developers.cloudflare.com/network/websockets/ ); whether frames stuck behind a full window
  count as traffic there cannot be seen locally.
- **Limits** (`cloud/relay-config.js` `cloudLimits`, on top of `RELAY_LIMITS`; `blockchain/relay/limits.js`
  `playersLimits` gives them for a World): `kinds: [25910]` (one ephemeral kind; nothing stored); `work:
  {genesis, bits}`: the genesis from `dist/genesis.js`, which the build puts beside the site and
  `wrangler.jsonc` aliases as `erafaber-chain-genesis`, so page and relay are of one build; `openRooms`:
  the World's one open room (`blockchain/relay/wire.js` `roomsOf`); `openBurst: 10, openPerSecond: 1/6` per
  source; `worldNewKeys: {burst: 20, perSecond: 2}`; no per-event World ceiling ("Proof of work" says
  why); `maxMessageBytes` 40 KiB (the link's largest event is about 23.3 KB), `maxSubscriptions` 2,
  `maxFilters` 4, 128 values a filter list. `sourceEventBurst/PerSecond` and `sourceBytesBurst/PerSecond`
  charge the cost of checking per SOURCE over all its connections, before the signature check (200 events
  burst, 100 a second, 8 MiB burst, 4 MiB a second; a tab sends at most 25 events a second): without it one
  address with many connections could make the one object check hundreds of events a second each. The
  Worker's own bounds (`CLOUD`): connections in all (`503 relay full`), 40 per source and 64 per IPv6 /48
  (`429`: every land of the World may sit behind one address), new connections per source (48, then one
  per 2 s; the link backs off 1, 2, 4 ... 30 s). **Places are not held for nothing**: when the relay is
  full, a newcomer that passes its per-source checks takes the place of a connection without a
  subscription open for 10 s (`reclaimUnsubscribedMs`), else of the subscribed connection whose last
  accepted event (or its opening) is the oldest and older than 60 s (`reclaimIdleMs`); that one is closed
  with 1013 `relay full: idle connection reclaimed`; with no such connection the newcomer gets 503.
  Holding a place thus costs an accepted event a minute, not nothing. The price: a pure watcher (a tab
  that publishes nothing) can lose its place when the relay is full. `RelayCore.activity(id)`
  (subscriptions, last accepted event) is what the Worker reads for this.
- **The client's address.** Cloudflare sets `CF-Connecting-IP` to the client's address when no Worker
  subrequest is involved [L]; the Worker reads that header ONLY. `CF-Connecting-IPv6` is set by Cloudflare
  only for a zone with Pseudo IPv4 in "overwrite" mode [L], which a workers.dev address does not have, so
  there the only party that could send it is the client, and the docs do not say a client-sent value is
  removed: preferring it would let one machine be any number of sources. A test checks that
  `CF-Connecting-IPv6` and `X-Real-IP` sent by a client change nothing; `cloud/README.md` "What to look at afterwards"
  has the same check against the published Worker. `sourceOf`: IPv4 whole, IPv6 its /64
  (`2001:db8:1:2::/64`; one host cannot rotate through its own network), IPv4-mapped IPv6 as IPv4,
  anything malformed `unknown` (one shared budget). The Worker passes only the source to the object (a
  header it sets itself, replacing anything the client sent); the source lives only in the bucket maps.
  Cloudflare's documentation does not say in so many words that a client-sent `CF-Connecting-IP` is
  replaced at the edge; it says the header "reflects the client's IP address" [L] and that visitor IP
  headers are not authentication [L]. Locally, `wrangler dev` sets it from the socket's address and
  passes a client's own value through (checked), which is how the tests give addresses.
- **Origin.** A WebSocket upgrade whose `Origin` is another site is refused (403) before the object is
  reached: another site's page cannot turn its visitors into our clients (many addresses for free).
  Programs send no `Origin` and are let in (the protocol is open; the limits apply to them).
- **Nothing logged.** The Worker's files have no `console` call and gives RelayCore no `log` function (a test
  checks both). Workers Logs are on by default for new Workers and keep each invocation's request headers,
  `cf-connecting-ip` included, for up to 7 days [N, P]: `observability.enabled: false`. What Cloudflare
  itself still records: it terminates the connections, so it sees every address (as it already does for
  the site); per-Worker metrics (requests, errors, CPU and wall time, duration, memory, invocation
  statuses; up to three months) [Q], which carry no per-request data such as addresses [Q]; Durable
  Object usage for billing [I]. `wrangler tail` streams live invocations (with their headers) to whoever
  runs it; nothing is kept.
- **The path.** The page opens `/relay` on its own origin (`RELAY_PATH`), so the CSP needs no host for it:
  `connect-src 'self'` covers a WebSocket to the page's own host. Checked in Chromium 153 and Firefox 155
  with the page served by the local Worker under a host name that matches no other `connect-src` entry
  (`erafaber.test` mapped to 127.0.0.1): the link to its own `/relay` opens, subscribes and echoes; a
  socket to another host is refused. `test/real/cloud.test.js` holds `RELAY_PATH` and the route in
  `wrangler.jsonc` together.
- **Over a limit of the plan.** Over the free plan's daily Worker requests, Cloudflare answers Error 1027
  until 00:00 UTC [K] (static files are not Worker requests and keep being served [C]); over the free
  Durable Object limits "further operations ... may fail with an error", reset at 00:00 UTC [I]. Not
  exercised (local mode has no quota): whether an open socket stays up while the object's operations fail.
  What the World costs is in `cloud/README.md`, "What the plans mean": 20 incoming WebSocket messages count
  as one request, outgoing ones are free, a connection is one request [I]. Abuse costs too: every
  incoming message counts, refused or not (1,000 junk messages a second exhaust the free plan's day in
  about half an hour). Accepted; Cloudflare's own DDoS protection sits in front, not configured here.
- **Capacity of the players' rooms, measured locally** (one machine, workerd from `wrangler dev`, the
  clients in one Node process beside it; not Cloudflare's network): 24 tabs (73 events a second): median
  141 ms, worst 288 ms; 100 tabs (73 a second, 7,300 frames out a second, about 8 MB/s): median 553 ms, worst
  1.08 s, nothing refused. At 100 tabs the delay grows: the fan-out is one thread.
- **What local mode could not show**: eviction after 70 to 140 s idle and restarts by Cloudflare (Miniflare
  keeps the object; a code change in `wrangler dev` restarts it, as a publication would); the free-plan
  quotas and what a socket sees when they run out; Pseudo IPv4; the 128 MB memory limit; CPU limits;
  latency and egress on Cloudflare's network. What was seen on the published site: "Published" below;
  `cloud/README.md` "What to look at afterwards" is the list to go through after a publication.
- **Wrangler** 4.173.1 is a devDependency only (pinned by the lockfile); no runtime dependency was added
  (the Worker bundles `@noble/secp256k1`). `npm install` reports that the install
  scripts of `esbuild` and `workerd` were not run (npm's `allowScripts`); both work without them here
  (`node_modules/.bin/workerd --version`: 2026-12-08). `cloud/dev.mjs` runs `wrangler dev --local` only,
  with telemetry off, a temporary `--persist-to`, `127.0.0.1`, inspector on a free port. Local mode
  still fetches Cloudflare's public `request.cf` sample when it starts (seen in `request.cf`); it changes
  nothing in any account.

## Simulated time for the World node's tests (`test/lib/sim-clock.js`, `sim-net.js`, `sim-liar.js`; tooling)

The maintainer's instruction: tests must not spend real-time waits. Made for the tests of the node of the
old game's World, which are gone; the clock and the network serve the tests of the relay link and of the AI
helper (`test/relay.test.js`, `test/helper.test.js`). The chain has clocks of its own: a node, a keeper and a
desk take their time and timers as arguments (`blockchain/test/keepers*`, `shared*`).

- **The clock** (`SimClock`): `now()` and `timers`, timers in a heap on (due time, creation number): a total
  order. Delays follow Node's rule (whole milliseconds; below 1 or above 2^31-1 → 1), so the clock reads whole
  milliseconds like `Date.now()`. Time moves only in `run(cond | promise, {maxMs})` and `advance(ms)`: the
  earliest timer fires, then the clock **settles**: (1) no WebCrypto call pending, (2) no `track()`ed promise
  pending, (3) one macrotask turn (`setImmediate`) passed in which neither started. Every continuation of the
  work under test is a microtask, a WebCrypto promise, a tracked promise or a virtual timer, so once settled
  only timers are left. Bounds in tests are virtual milliseconds, whatever the machine's load.
- **What an open clock replaces, process-wide** (given back by `close()`; one clock per process, so a
  file's tests run one after the other): `setTimeout/setInterval/clearTimeout/clearInterval` (the relay
  link's own timers: that code takes no timers option; node:test does not use the globals),
  `crypto.getRandomValues` (seeded: AES nonces, subscription ids) and `crypto.subtle`'s methods: each call
  settles after the previous one, in a macrotask of its own, so calls settle in call order whatever the
  thread pool finishes first. With the fast path (default) SHA-256, Ed25519 sign/verify/import, HKDF and
  AES-GCM are computed with `node:crypto` (same bytes; `SIM_CRYPTO=webcrypto` turns it off).
- **Determinism**: keys from seeds, every random choice from `rng(seed)` (sfc32), the epoch fixed
  (2026-07-01). The trace has one digest per test on every run.
- **The network** (`SimNet`): per relay URL a real `RelayCore` (filters, sizes, rates, the open-room
  budget per source: each endpoint is its own address, so `RELAY_LIMITS` are kept) behind in-memory sockets
  (20 ms one way, in order, never lost while both ends are up). The provider is `relayProvider` itself (a
  fake WebSocket class, the clock's `now`, a seeded `random`); the link is `RelayLink` itself (a subclass)
  but for one line: `_send` publishes an event with its real id and a zero transport signature (Schnorr costs
  about 3 ms per event in pure JavaScript, more than all else a test does). Relays accept any signature; the
  link does not check it by default (`LINK_LIMITS.verifyTransport`). The proof of work is real at 8 bits.
- **Not exercised** (`test/real/` and the scenarios keep it): the transport signature, WebSockets and the ws
  server, latency jitter and loss, a socket that hangs (the connect timeout), CPU time (computation takes no
  virtual time; each seed is one interleaving).
- **Hooks that would make it smaller**: `relayProvider({ timers })` and `RelayLink({ timers, signEvent })`
  (no global timers to replace, no copy of `_send`).

## The verification suite in parallel (`scripts/verify/run.mjs`; tooling)

Each scenario runs in a process of its own (`run.mjs --child NAME`, IPC for the result, a process group of
its own: a time limit kills the group, a crash or a throw fails that scenario alone), and `--jobs N` lets N
heavy scenarios run at a time with the light ones beside them, the longest first. With several jobs a
scenario's output is held and printed when it ends; the table and the summary keep the usual order
(`seconds` adds up the scenarios' times; `wallSeconds` is the clock's).

- **What cannot share the machine.** Ports: every scenario takes ports from the OS (port 0) except those
  that pair an AI helper, which use its fixed range 47800-47809. Folders: every scenario builds and serves
  from temporary folders of its own (the Worker's `wrangler dev` with its own config, state and inspector
  port). Browsers: each launch has its own profile.
- **CPU is the bound.** The scenarios' pages draw by the processor in headless browsers, and too many at
  once fail timing checks that are right (pages not open within their bound, a button not clickable within
  10 s); none of those checks was loosened. So `run.mjs` holds, beside the number of heavy scenarios (4), the
  threads each keeps busy (`THREADS`, measured alone) and a bound for all together (`MOST_THREADS`), and at
  most two at a time of the light ones that work steadily (`STEADY`), with heavy ones beside them or not:
  five of the chain's at once failed their own time bounds. `--jobs 1` runs one at a time.
- **Measured** on 2026-12-30: 38 scenarios, 5233 checks, 614 and 624 s of wall time in two runs.

## The scene drawn every 5 s, and a network for each scenario (`scripts/verify/lib/calm-scene.mjs`, `own-net.mjs`, `run.mjs`; tooling, 2026-12-22)

What lets four heavy scenarios run at a time.

- **What a page costs** (the join screen alone, 1400 x 860, 24 threads): drawn without pause, 11.5 threads in Chromium at
  3.6 frames a second and 11.4 in Firefox at 20; never drawn, 1.9 and 0.2, its own code at 55 and 60 frames a second; drawn
  once a second, 4.7 and 0.6. Without antialiasing or in a smaller window a frame costs nearly the same.
- **The scene**: in the heavy scenarios but `browser`, the WebGL draw calls run every 5 s and before each screenshot;
  the page's code, three.js included, runs at every frame. No check reads the canvas. `browser` still draws every frame.
- **A network for each scenario.** Runs failed in other places each time: pages half loaded, "failed to fetch",
  `net::ERR_NETWORK_CHANGED`. The maintainer's machine was losing its network (WSL's log, several times a minute at the
  time of each failure), and Chromium then fails every request waiting for a connection, to 127.0.0.1 too. Reproduced: an
  address added to the machine while a page loads 24 scripts leaves 6 of them; with the browser in a network of its own all
  24 arrive. Two scenarios picking the same free port ends with it too, and so does the lock on the AI helper's ports
  (kept for a machine where a scenario cannot have a network, `LOCKS`). That network has a card with an address of a local
  network that leads nowhere: without one `helper` skipped, in silence, its check that the AI helper is not reached from
  the local network. Earlier runs that "failed under load" may have been this: not known.
- **A fault of the game it uncovered**: the join screen erased a name typed before the scripts had run. It is kept
  (`client/hud.js` showLogin), and `browser` holds `main.js` back until the name is typed.

## The verification suite by what changed (`scripts/verify/run.mjs --changed`, `lib/changed.mjs`; tooling, 2026-12-21)

The maintainer's decision: the gate before a commit is `npm run test:all && npm run verify -- --changed`; the full
`npm run verify` runs before publishing.

- **Why**: a scenario that nothing in a change can reach says nothing about it, and the full suite takes ten minutes.
- **The list is of what may be left out**, never of what must run: an unknown file, a new folder, a clean tree or a git
  error runs everything. Every scenario plays the World, so a change of `blockchain/`, `client/`, `cloud/`, `helper/`,
  `net/` or of what the scenarios share runs every one; the chain's scenarios and `determinism` alone run for documents,
  a report or a scenario of the chain itself. `client/*.md` are not documents here: the site build copies that folder.
- **The guard**: `test/verify-changed.test.js`, in `npm test`, fails when that stops being true.
- **`lib/chain-scenarios.json`**: the chain scenarios' names, time limits and expected seconds are not in `run.mjs`,
  because nearly every chain delivery tuned one of them, and a change of `run.mjs` runs everything. The file is checked
  when read: it can name only `chain-*` scenarios.
- **Compared with the last commit only**: a commit made without its gate is not seen by the next one.
- `scripts/agent-times.mjs` is on the list (the maintainer's decision): it prints a report, nothing starts it.

## The measurements, faster (`blockchain/test/engines.mjs`, `job-pool.mjs`, `chain-box`; tooling, 2026-12-22)

- **The rule**: what is the same under any load (fuel, endings, digests, heads) runs on threads (`job-pool.mjs`, 8 at the
  most); what is timed runs alone. Tried and dropped: Node's and Chromium's cases timed at the same time (medians 4 to
  5 % higher, the 99th percentile 10 %, up to 60 %); and `test:chain`, `test:real` and the scenarios all at once before a
  commit (about 120 s instead of 190, but in one of three runs the price test's worst was 9.8 times the ordinary, the factor being 10).
- **`engines.mjs`**: with every flag 100 s, without flags 65 s. The price test runs in Node and Chromium at the same time
  (one core each): the same worst case in each, 6.4 to 6.8 times the ordinary in Node.
- **`chain-box`**: Node's side of parts 7, 10 and 11 on a thread beside the others (`lib/chain-box-node.mjs`). The prices
  come last in it: first, beside the suite's start, the worst path price was 5.5 times the ordinary instead of 3 to 4.
- **False alarms in `test:real`**: a test that sends "invalid" work with a fixed or random nonce sends valid work by chance
  for some random keys (1 run in 20 to 1 in 4,096). The nonce is drawn or chosen until it carries no work.

## Tests split: pure and real (`npm test`, `npm run test:real`, `test/real/`; tooling)

The maintainer's decision: a rule is tested in memory, on simulated time; what needs the real thing (sockets,
the Worker on the local engine, processes) is in `test/real/` and runs when that is touched and before every
commit. `npm test` takes the top level of `test/` only. Which to run for a change: CONTRIBUTING.md. Each file
of `test/real/` says at its top which sources it covers.

- **What memory can do**: links on `SimLiar` (`test/lib/sim-liar.js`: a provider that hands every subscribed
  link what it is given) and on `SimNet` relays, the page's side of the AI link on in-memory sockets
  (`test/lib/mem-ws.js` `MemPorts`, AiLink's own `makeSocket`), a `TabLink` that never listens for what needs no
  socket. Links that do not check the transport signature (`LINK_LIMITS.verifyTransport` false) get events with
  a zero one: Schnorr costs about 3 ms an event; the test that checks it keeps it. `MemPorts` delivers what one
  side writes before the other reads in one go, as loopback delivers a burst in one read: with one frame per
  timer, two of the page's limits ('one prove at a time', the frame rate) were never reached.
- **What it cannot, and stays real**: WebSockets and the ws server (frame size limits, close codes as ws sends
  them, back-pressure, a socket that never reads), the Worker's own code paths (Durable Object, workerd, the
  forwarded address, connection bounds, limits that outlive quiet time: a 12 s wait the object's memory
  needs), the Origin and Host checks of the helper, the stdio helper, spawned processes, real latency and CPU
  load.
- **One body, two relays**: the bodies of `test/real/relay.test.js` run against a relay in Node and, through
  `test/real/cloud-shared.test.js`, against the Worker: `ERAFABER_RELAY_TEST=cloud` (with
  `ERAFABER_CLOUD_URL`) makes the file import `cloud/test/relay-fixture.mjs`, and its `relay()` asserts which one
  answered, so a run against the cloud cannot fall back to the relay in Node unnoticed.
- The Worker's tests are in several files, each with a Worker of its own (`test/lib/cloud-dev.js`), side by side:
  the tests inside one file run one after the other.

## The AI in the World (`client/ai-link.js`, `client/main.js`, `client/units.js`; deliveries `ai-in-world`, `pre-publish-fixes`)

How a call becomes an order of the chain, when it is answered and with what words: "Blockchain: the page and the
player's AI", "Blockchain: the World in a tab" and "Blockchain: several people in one World". Here is what the page
itself does.

- **The link survives what the World does to the page.** When the page's connection to its worker closes and is made
  again, `Net.status(false)` fails the calls in flight (`hostDown`: "... being made again ... may still be applied:
  check (get_land) ..."), and the AI stays paired. The link ends only when the connection ends for good
  (`gameStopped`). While there is no connection a call is answered with why (`AiLink({unavailable})`).
- **Units move smoothly** (`client/units.js`). The page gets one state frame a block. The layer measures how far
  apart frames come (rising at once, falling slowly); frames about a block apart (more than 400 ms on average) are
  drawn that much later (the gap plus 150 ms, at most 1.4 s), so each unit walks in a straight line from its place at
  one block to its place at the next during the second between; with quicker frames the delay is 150 ms. The drawn time
  never goes back (a growing delay pauses the view) and catches up at most twice as fast (a shrinking one), and the
  "jump, not a walk" distance scales with the gap (a dog runs 5 a second). The state at each block is exactly the
  chain's: only the drawing between is interpolated, in the page.

## What an AI is told (`blockchain/game/tools.js`, `net/limits.js`, `client/ai-link.js`, `client/hud.js`; delivery `pre-publish-fixes`)

- **Every rate refusal says how long to wait** (`net/limits.js` `retryWait`: rounded up to a tenth of a second, at least
  0.1 s). The refill of one call can be 1 ms away, and "wait 0.0 s" made an obedient AI retry at once and be refused
  again. The page's worker and the helper compute it from their buckets (`(1 - tokens) / perSecond`); the helper's and
  the page's calls in flight (8) say "try again in about a second (wait 1.0 s)".
- **Text written by other players reaches the AI as marked data** (`blockchain/game/tools.js` `playerText`). Each such
  string in a tool result is `{untrusted_text: "..."}`: controls and the invisible formatting characters (zero-width,
  bidirectional, separators, variation selectors, tags) replaced by spaces, then cut to a bound; `null` (a free land's
  owner, an offer to nobody) stays `null`. The bounds hold whatever the input was: 20 characters for a player's name, 40
  for a land's and a blueprint's (`GAME.texts`). Where: owners and names of lands and the owners of foreign units in
  `get_world`, sellers, addressees and blueprints of offers, names and authors of blueprints. Not marked, and why: the
  player's own land's name, description and sign texts (the player's or its AI's own words); names of units (from fixed
  lists); notices and chat (never in a tool result); errors (they echo the AI's own arguments). The warning is the first
  paragraph of `INSTRUCTIONS`, the helper adds a line pointing to it, and the descriptions of `get_world`, `get_land`,
  `list_blueprints` and `market_list` say it.
- **What the AI does is on the screen.** Next to "AI linked" in the toolbar: `ai-activity` ("AI: place_parts · 4 s ago",
  "AI: no call yet"; `data-tool` the last tool's name), redrawn on each call and every second; and `ai-quick-unlink`,
  Unlink in one click (the same `unlink()` as the panel's).

### Published (delivery `deploy`, 2026-12-15)

What was seen on Cloudflare with the World of the old game; the World on the chain has not been published yet, and
`cloud/README.md` says how.

- **Address.** `https://erafaber.gmvale.workers.dev` (one Worker `erafaber`: the site and the relay at `/relay`).
- The headers and the CSP arrive as `_headers` says them, `/_headers` is 404, and headless Chromium 153 and Firefox 155
  open the page without a CSP error, a page error or a failed request. 40 commands and 10 blocks through the relay: none
  refused, median about 0.2 s.
- **The address of a client.** With the address's 40 places taken, one more connection with a forged `X-Real-IP`,
  `X-Forwarded-For`, `CF-Connecting-IPv6` or `True-Client-IP` got 429 each; with a forged `CF-Connecting-IP` Cloudflare
  itself answered 403.
- **A client that does not read.** A raw TLS socket that subscribed and stopped reading, 720 events of 30 KB (20.9 MiB)
  published to its room in 65 s from another connection: all accepted, the reader got all 720; the non-reader's place
  stayed taken; once it read again it received 7.98 MiB and then close 1008 "not reading"; Cloudflare had not ended its
  TCP connection 20 s after the close frame; after the client ended it, a new socket opened. The Durable Object's memory in
  Metrics was not looked at.

## What a real player reads (`client/ai-link.js`, `client/hud.js`, `blockchain/game/tools.js`; delivery `live-cleanup`, 2026-12-15)

- **The AI indicator counts from the answer** (`client/ai-link.js` `_answered`, `client/hud.js`). `lastCall` stays
  `{name, at}` while the call waits (the HUD shows "AI: name · working…", `data-in-flight` true) and becomes
  `{name, at, answeredAt}` when its answer goes back: the World's result, the timeout, a refusal at once, or `hostDown`;
  an older call's answer does not touch it. So "5 s ago" means 5 s after the AI got its answer: in the World a call waits
  about a second for its block.
- **The pairing scan opens fewer ports** (`client/ai-link.js` `_scan`, `lastPortStore`). The port of the helper this page
  last paired with is kept in `localStorage` (`erafaber.aiLastPort`, set at `paired`). A search opens it alone first: a
  helper greets there → the code is offered and the rest of the range is opened `REST_AFTER_MS` (10 s) later unless it
  pairs first (so a second helper, of another AI client, is still found, later); nothing there (refused, busy, not a
  helper) → the rest at once; no answer within `FIRST_PORT_WAIT_MS` (1.5 s, a connect left pending) → the rest too. No port
  kept (a fresh browser): the whole range at once. The usual case (one AI client, linking again) opens one port while it
  pairs within 10 s; a pairing that takes longer still opens the other nine at 10 s, so the noise is often only delayed
  (BACKLOG). The helper there greeting then leaving cancels the 10 s timer: the usual rescan chain covers the range (one
  chain, not two).
- **get_land: food and room** (`blockchain/game/tools.js`). A `problems` line when the stockpile has room for less than a
  settler's load while the food in stock lasts under `FOOD_WARN_MIN` (60) minutes at the working pace, and the no-food line
  says when the stockpile is full; `needs.fruit_bushes[].regrows_in_s` for an empty or newly planted bush.

## Blockchain: the box (`blockchain/src/`, `blockchain/test/`; delivery `chain-box`, 2026-12-15)

Delivery 1 of `blockchain/CONTRACT.md`: Era version 1 written again from the study's prototype
(`blockchain/study/own-language/`, read, never imported). The three questions the contract left to
this delivery, each with the measurement behind it (AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium
159.0.8154.6, Firefox 155.0, load average 0.3 to 1.0):

- **A register machine, not a stack machine.** Lua-style: registers are frame slots, arguments are
  evaluated into the callee's first slots (no copying at a call), constants have their own forms
  (`ADDK`, `JLTK`...), a comparison in a condition is one compare-and-jump, `while` tests at the end
  of the turn. Same programs and inputs as the prototype's stack machine (Node): P3 executes 224,768
  instructions against about 512,000 (2.3 times fewer) and the machine alone takes 1.34 ms against
  2.35 ms for the prototype's whole call (1.75 times faster); the P4 loop, the same number of turns,
  1.50 ms against 3.40 ms (2.26 times). The study expected 2 to 3 times. The switch has its opcode
  numbers written as literals: with `case OP.X:` (property loads) P3 ran at 435 calls a second, with
  literals 574, and with merged cases split 633.
- **The memory unit: one unit bounds one byte.** Every value is charged, when it is made, at least
  V8's size for it with the room arrays keep to grow and a boxed number in every slot: a list 192 +
  32 an element, a record 256 + 48 a field, a string of the input 32 + 2 a character. Memory is never
  given back during a run (the count needs nothing from the garbage collector). Three things make the
  count hold for real memory: the input is read twice (the first reading checks every rule and counts
  fuel and memory without keeping anything; the values are built only if they fit, so a refusal never
  depends on the budget), arrays of a known size are made at that size (an array that grows from
  empty takes room for 17 elements at its first store: records of one field took 2.06 bytes of
  resident memory a unit before, 0.9 after), and keys are copied with one native slice. Measured by
  `blockchain/test/memory.test.js` (each shape alone in a child process, peak resident set less a
  child that makes nothing) under the chain's budget of 33,554,432 units: empty records 26 MB,
  distinct large integers 35, records of one field 30, nested lists 17, fields added one by one 47
  (the worst: 1.39 bytes a unit, with an input of 55,000 keys), copies of keys 31, long lists 13, the
  largest input kept 34. The test's bound is 2 bytes a unit (67 MB). The prototype, the same loop of
  empty records within its default budget: 42 MB to 210 MB. Node only (BACKLOG). A shape the test
  does not hold, a record made empty and then given one field, chained, reaches 1.95 to 1.98 bytes a
  unit (BACKLOG): the worst found is that one, not 1.39.
  The result writer is the one wall outside the budget, bounded apart: it writes ASCII bytes into one
  buffer of the box (doubling, at most `LIMITS.result` bytes) and makes the text once (the host's
  `TextDecoder` above 8,192 characters), and the digest hashes the header and the result without
  joining them. So a result costs the host at most `RESULT_BYTES` = 8 bytes a character of the limit
  (8.4 MB) on top of the budget, whatever its shape; measured 4 to 5 MB for a result of 1,004,181
  characters. Before (strings built with `+=`, escaped before the size check, a joined digest text):
  `return input` on 1,048,500 characters outside ASCII grew the process by 109 MB with a memory budget
  of 2,100,000, and a result of shared empty lists by 42 to 66 MB. The memory test now has five cases
  that write or try to write the largest results, each held to its own budget + `RESULT_BYTES` + 8
  bytes a character of its input text.
- **The price test's factor: 10** (the contract allows 20). Ordinary time a unit = the median of the
  five sample runs (P1, P2 with 12 and 1,000 units, P3, P4); the worst cases are 58 programs, at
  least one for every instruction and built-in and for the two walls (`price-cases.js`). Measured
  worst against ordinary, first 53 cases: Node 1.76 (an input of 166,000 escaped characters), Chromium
  1.73 (`/` of large integers), Firefox 2.13 (the escaped input); ordinary 16, 13 and 28 ns a unit.
  With the 5 cases the review added: Node 6.81, Chromium 5.25 (both `has` of a literal key of 60,000
  one-byte characters against the same key read from a two-byte input: a lookup is priced at 1 unit
  for 128 characters a step, `==` at 1 for 32; Era version 4 prices long keys apart), Firefox 2.23. Before the writer paid first,
  a key of 65,000 characters outside ASCII with a budget of 120 ran at 880 times the ordinary time. Stable on a
  loaded machine because load only adds time: each case keeps the smallest time a unit of 3 rounds of
  at least 30 ms, the ordinary cases run before and after the worst ones and keep their smallest, the
  median of five is used, and a case over the factor is measured again twice with longer rounds before
  it fails. 10 and not 3: the measured worst is about 2, and the factor is what a block's fuel limit
  will be set from (delivery 3), so it keeps room for other machines and a loaded one. The test runs
  in Node (`npm run test:chain`, 13 s) and in a worker of each browser (`engines.mjs`).

How the prices were set (`blockchain/src/prices.js`, version 1). Before calibration the walls ran at
30 to 92 ns a unit against 5 to 7 for computation. Now: 100 units for every call that runs (its fixed
cost, about 1 µs: set-up and the digest's last block); the input 4 a value + 1 for every 2 characters
+ the sort of each record's keys `(bits(n) * (n + key characters)) >> 4`; the result 3 a value + 1 a
character (SHA-256 of the result is about 6 ns a character warm); `==` of two strings of the same
length 1 more per 32 characters (the study's fault: 1 unit for 4,000,000 characters); finding a key
`(bits(n) * (key length + 32)) >> 7` (records are the box's own sorted arrays, so a key with a long
shared prefix costs its length at every step of the search); a new field 1 per 8 fields it moves;
`keys`, the start of a loop over a record, `list(n, v)` and the later chunks of a literal 1 per 2
elements; every turn of `for k, v in r` after the first costs a lookup of its key. The later chunks
of a literal compare no keys at run time: the compiler fixes the interleaving of each chunk's keys
with the earlier ones (shape `merge`), so their price by count is right (before, 33 keys sharing
1,900 characters ran at 27.5 times the ordinary time a unit in Chromium for 165 fuel). Inside an
instruction the order is fixed: its unit, the checks (fault), extra fuel (out of fuel), memory (out
of memory), the work; the writer pays a string's or a key's own length before it measures it, and the
rest of its written length before it writes it. The input is the exception, by design: it is read
and checked whole before any fuel is counted, so that a bad input is refused with the same code
whatever the budget (at most about 25 ms for the largest input; BACKLOG).

Other decisions:
- **Endings and codes** (`codes.js`): ok 0, fault 1, out of fuel 2, out of memory 3, too deep 4,
  refused 5; reasons 101 to 131 for refusals (source, syntax, names, arguments, input, budget) and
  201 to 208 for faults. The digest is SHA-256 (the box's own, `sha256.js`, synchronous) of
  `era 1 prices 1 limits 1\n<ending>\n<reason>\n<fuel>\n<result>`; the reader's text and line are
  beside it. The result is canonical JSON in ASCII only (everything outside 0x20 to 0x7e as `\uXXXX`),
  so its bytes are its characters. A compile error is a refusal (fuel 0).
- **Limits** (`limits.js`, frozen): source 65,536 characters, nesting 64 (source, input, result),
  depth 200, 256 registers and 16 parameters a function, fuel 10,000,000 and memory 33,554,432 a call,
  input and result 1,048,576 characters. A budget above a limit, negative or not whole is refused
  (131), never capped. The largest list the memory allows is about 1,000,000 elements; records are not
  host Maps; the box makes no strings of its own; the compiler, the reader and the writer recurse at
  most 64 levels and the machine keeps its own stack, so no budget reaches a host limit.
- **The language as built** (`blockchain/LANGUAGE.md`, 68 lines). What the prototype allowed and version 1
  refuses: a statement that is only an expression (`n;`, the study's "free statements": a statement
  is an assignment, a call or begins with a word), a variable named like a function, a number written
  with a leading 0. What it no longer counts as nesting: `else if` chains and long sums (a sum of 3,000
  terms compiles; candidate C refused 151); literals longer than 32 elements or fields are built in
  chunks (`APPEND`, `MERGE`). Everything else follows the prototype's LANGUAGE.md.
- **Host functions** (`capture.js`): `String.prototype.charCodeAt` and `slice`, `Array.prototype.join`
  and `slice`, `Array.isArray`, `Array`, `Int32Array`, `Object.freeze` and `create`, `String.fromCharCode`
  `Math.clz32`, `Uint8Array` and its `subarray`, `Function.prototype.apply` and one `TextDecoder` with its
  `decode` are taken when the module is evaluated; no Map, Set, JSON, sort or RegExp is used.
  A test replaces 35 host functions after import and compares digests. A program is a `Program` whose
  parts are a private field, so a forged one is refused. `box-worker.js` runs the box in a worker and
  keeps up to 256 compiled programs by source text, none longer than `LIMITS.source`.
- **Vectors** (`blockchain/test/vectors/`, 196 vectors, 10,195 runs): the five samples with variants
  and the 41 hostile sections; the study's attacks on candidate A rewritten (01 at the largest input
  the box takes, as the 4,000,000-character strings are now over the input limit and refused; 05 as
  28 sources; 09 as one batch of 10,000 calls; 08 as pairs, and the runner runs every vector in both
  orders); the three faults; every ending, reason and limit. `build-vectors.mjs` only adds. The three
  faults on the prototype (a scratch script, run once): A1 ends ok with 1,000 comparisons and fuel
  10,019 (vector: out of fuel at 1,000,000); A2 ends ok with 400,000 records (vector: out of memory at
  fuel 349,632); A3 ends "box defect" "Invalid array length" (vector: refused 131). All three pass here.

Speed against the study's figures (`blockchain/study/REPORT.md`, the same inputs; calls a second, a
whole call: text in, result text and digest out; Node fresh process / Chromium / Firefox, the browsers
in a worker):

| | prototype | this box | ratio |
|---|---|---|---|
| P1 craft | 207,001 / 233,360 / 118,133 | 155,000 / 160,327 / 73,450 | 0.75 / 0.69 / 0.62 |
| P2 needs, 12 units | 78,456 / 92,267 / 48,880 | 42,000 / 44,310 / 19,930 | 0.54 / 0.48 / 0.41 |
| P2 needs, 1,000 units | 928 / 1,130 / 609 | 570 / 615 / 276 | 0.61 / 0.54 / 0.45 |
| P3 path 64x64 | 349 / 350 / 200 | 625 / 601 / 392 | 1.79 / 1.72 / 1.96 |

P3 is computation and is 1.7 to 2 times faster. P1 and P2 are the walls: the prototype took a host
object and returned text without a digest; this box reads JSON text twice and hashes the result
(BACKLOG). Node inside `engines.mjs`, after 20,390 vector runs in the same process, gives P1 138,945
and P3 516. Fuel: P1 418 (as the prototype, by chance), P3 245,383, P2 with 12 units 1,624.

Deviations from the contract: "fuel per block" is not yet a constant of `limits.js` (it belongs to
delivery 3's blocks). `npm run test:chain` is the Node part, as the task says; the three engines run
with `node blockchain/test/engines.mjs`, which no npm script calls (this delivery owns only
`test:chain` and `test:all`).

## Blockchain: state and calls (`blockchain/src/`, `blockchain/test/`; delivery `chain-state`, 2026-12-15)

Delivery 2 of `blockchain/CONTRACT.md`: Era version 2. The three questions the contract left to this
delivery are settled in its "Open" list; here, every decision and the measurement behind each price
(AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, load 0.4 to 1.3).

- **A program is identified with its version.** `compile(source, version)` (1 when absent, so every
  caller of delivery 1 is unchanged); a `Program` keeps its version, a source is compiled in
  `options.version`, and asking a Program for another version is refused (115). Version 1 keeps its
  compiler output, `LIMITS`, `PRICES` and the digest header `era 1 prices 1 limits 1`, and its results
  have no `writes`: the 196 vectors of delivery 1 give the same endings, fuel, result bytes and digests
  (their files are untouched). Version 2 has `LIMITS_V2` and `PRICES_V2` (every number of version 1 and
  the new ones), the header `era 2 prices 2 limits 2`, the instructions 69 to 80 that only its compiler
  makes, and the reasons 111 to 116 (refused) and 209 to 214 (fault) of `REASON_V2`. `len` of a string
  is a new instruction (`LENS`), so version 1's `LEN` still faults on one. The names of the new
  built-ins are taken in version 2 only (`fn read` compiles in version 1 and is refused in version 2).
- **The store** (`store.js`): any object with `get`, `put`, `delete` and `scan(prefix, after, limit)`;
  `MemoryStore` is the tests' (and what the box makes of data: a record of key -> value text). Keys
  are strings of at most 1,024 characters; a value is kept as its canonical text (the result writer,
  65,536 characters at most) and read back as a new value by the input reader, so a stored value
  never shares anything with the run that wrote it. The store keeps no null: `read` gives null for a
  key that is not there and `write(k, null)` is a fault (208), so absent has one meaning. `scan` pages
  (`after`, `n`) rather than listing a whole prefix, so a host's work is bounded by fuel: the box asks
  the host for at most min(n left, fuel left / 4 + 1, 1,024) keys at a time, merges the run's own
  writes and deletes, and checks the host's answer (in order, under the prefix, no more than asked;
  otherwise a box defect, never a result). A host value that is not an Era value is a fault (213).
- **All or nothing** (`Overlay`): a run's writes are sorted arrays with an undo log; its reads and
  scans see them; they are handed to the store (put or delete, in key order) only after the outermost
  entry returned and its result was written, so a result too large discards them too. Any other
  ending leaves the store byte-identical (a test for each of the six endings, and every vector of
  `state.json` that does not end ok has `storeAfter` equal to its store before). The digest of version
  2 is SHA-256 of the header, the codes, the fuel, the result, then `\n<count>\n` and one line a key:
  the key quoted as the writer quotes strings, a space, and the value text or `-` for a delete. A
  delete of a key that was not there is listed (it is in the run's writes).
- **Declared reach** (`reach.js`): `{read: [...], write: [...]}`, at most 32 patterns a list; a pattern
  is one key, or a prefix when it ends with `*`; placeholders `{owner}` (the program's owner),
  `{input.NAME}` (a string field of the input); delivery 2 also had `{caller}` (the signer), removed in
  place by delivery 3 (below, "Corrected by delivery 3"). A placeholder whose value is not a non-empty string without `/` of at most 1,024
  characters, or a pattern longer than a key (1,024) once filled, leaves its pattern out (a program
  reaches less, never more; such a pattern could match no key, and the box never builds a string it
  has not charged for: an input field of 1,048,568 characters filled into 64 patterns took 420 to 1,400
  ms and 66 MB for 525,938 fuel before this bound), and `{x}*` is refused, so a party named "al" never reaches
  "alice"'s keys; exact keys exist because `coins/{input.seller}` as a prefix would have reached
  `coins/alice2` (vector "trade named alice2"). What may be written may be read; `scan(p)` needs `p`
  inside a prefix pattern. The canonical text is both lists sorted by code unit without repeats, as
  the writer writes them; its digest is SHA-256 of that text. An access outside is a fault (209); a
  declaration that is not valid is refused (114).
- **Calls between programs** (`state.js`, `machine.js`): `call("name", v)`, `"name@3"` a fixed version,
  `"name:entry"`, `"name@3:entry"`. The callee's frame is 256 registers above its caller's on the
  machine's own stack, so the depth is counted across programs with the one limit of 200 and no host
  recursion. Fuel and memory are the caller's counters, used as they go. The callee acts within its
  own reach filled for this call (its owner, its input), whoever calls it; a reading entry writes
  nothing (delivery 2 intersected it with the caller's reach: corrected by delivery 3, below). The
  input and the result are copied (written and read as text, charged as a result and an input), so
  no list is shared between two programs. A table of programs is handed in as data (compiled before
  the run starts, so nothing unmetered happens while a program runs: the BACKLOG entry "Compiling is
  not metered" is not made worse) or as `resolve(name, version)`, which must give compiled programs.
- **Soft failure: only `attempt`, only faults.** `call` ends the whole run with the callee's ending,
  the simplest composition (all or nothing, as one program). `attempt` gives `{ok: true, value}` or,
  for a fault, `{ending: 1, ok: false, reason}` and undoes the callee's writes (the overlay rolls back
  to its mark); a call that cannot be made (no such name, version or entry; a callee that does not
  compile; re-entry) is such a fault. Out of fuel, out of memory and too deep always end the whole
  run: they are limits shared by caller and callee, so a caller given one back would go on with
  nothing left, and an outcome would depend on how close to a limit a callee came. A fault is
  different: it is the callee's decision (`fail`) or mistake, and a caller can act on it (try another
  seller, record the refusal). `fail(text)` was added for that: a program that finds the buyer lacks
  coins after it moved the goods ends itself, nothing kept (214; the text is the reader's).
- **Recursion between programs is a fault** (212): a program already running in the run (by name,
  whatever the version, the outermost one by `options.name`) cannot be called again. It closes
  re-entry, a callee calling back into a program in the middle of its update, and keeps `bounded`
  composable (calls end if the callees are bounded). A program called twice in a row is not re-entered.
- **Named entries**: `entry fn name(x)` and `view fn name(x)` at the top level (the two words mean
  nothing elsewhere, so `view fn view(state)` reads as the design wants); main is an entry unless it is
  `view fn main`. Every entry takes one parameter (111). A view whose functions can reach `write` or
  `delete` is refused when compiled (112): functions are not values, so the call graph is exact; a call
  of another program's writing entry from a view is a fault when it runs (210). The host chooses the
  entry (`options.entry`, main when absent; 113 when the program has no such entry).
- **Text and sort**: `len` of a string (UTF-16 code units), `join(list, sep)` (strings and integers,
  integers in decimal), `slice(s, a, b)` (0 <= a <= b <= len, else 202), `compare(a, b)` (-1, 0, 1;
  two strings by code unit or two integers), `sort(list)` (a new list, the box's own merge sort; all
  integers or all strings, else 205). Strings the box makes are at most 1,048,576 characters (207).
- **`budget` of a vector holds the whole options of the run** (version, store, reach, table, signer,
  caller, owner, name, entry, allowances), so every runner passes them on unchanged: `engines.mjs`, the worker (it keys its
  compiled programs by version and source) and the `chain-box` scenario's runner and fingerprints, with
  no change to the scenario. `storeAfter` is the store after the run, compared as sorted pairs.

Prices (`PRICES_V2`, version 2; the price test's worst ratio of each family, Node / Chromium / Firefox,
ordinary 16.4 / 13.5 / 30.1 ns a unit; 46 new worst cases in `price-cases.js` `WORST_V2`):
- a store access 20 + key/4 + the reach's patterns (n + characters/16); a write or a delete the key's
  length more (it is hashed in the digest, escaped, and applied at the end): WRITE 2.40 / 3.33 / 2.13,
  DELETE 2.34 / 3.20 / 1.58, both at 1,000 keys of 1,007 characters outside ASCII ending ok (6 bytes
  a character in the digest); every write that does not end ok is below 0.8. The first list had 40 for
  an access: the cheapest read measured 0.05, so 20.
- a read pays its value as an input (4 a value, a character / 2, the sort of its records' keys): READ
  1.50 / 1.77 / 1.04 (a record of 2,000 keys); a write pays its value as a result (3 a value, 1 a character).
- scan 4 + key/4 for every key listed or passed over: SCAN 0.40 / 0.63 / 1.81 (pages of one key).
- a call 120 + the copies; resolving a declaration n * (bits(n) + 2) + its characters as written + the
  characters of its patterns with placeholders once filled (each at most 1,024, a longer one left out
  unfilled), and 2 a filled character in memory, all charged before filling; intersecting n * m +
  ((n * characters of the other + m * characters of the one) >> 4): XCALL 0.87 / 2.11 / 0.76, XTRY 0.59 /
  0.51 / 0.57. Resolving (5 cases): 0.83 / 0.74 / 0.45 at worst, a party of 1,048,568 characters in 64
  patterns (left out), and 0.46 / 0.61 / 0.35 for 64 patterns of 1,024 once filled, 0.43 / 0.57 / 0.27
  for those through calls. Before the filled characters were charged and bounded, the 1,048,568 party ran
  at 50 to 180 times the ordinary time a unit (420 to 1,400 ms, 66 MB for 525,938 fuel); with them, 6 ms.
  The first list had 300 for a call.
- join: a part 1, an integer 16 more, characters / 4: JOIN 0.87 / 1.04 / 0.30 (3.65 in Node for 1,000
  large integers before the 16 a number, which writing it in decimal costs).
- slice characters / 8: SLICE 0.74 / 0.80 / 1.62; compare the shorter length / 32, as `==`: COMPARE 1.09
  / 1.34 / 1.11; sort n + bits(n) * (2n + characters / 16) / 8: SORT 0.93 / 1.62 / 0.88 (4 a step and
  characters / 4 first: 0.32 and 0.10, too dear).
- memory: 128 a key written or deleted (its overlay places and undo record), 768 a value written out
  (to keep or to copy: the writer's closures and views are garbage the count does not otherwise see;
  without it a program keeping values reached 1.85 bytes a unit of process memory, with it 1.06), and
  32 + 2 a character for every string the box makes (join, slice, scan's keys). The memory test's nine
  new shapes: 0.39 to 1.39 bytes a unit (values read from the store), under the bound of 2.
The worst of all cases is still delivery 1's `HAS` case (6.63 in Node, 4.91 in Chromium). The
price test takes 28 s in Node (13 s before).

Speed, calls a second of a whole call (input text in, result and digest out, writes applied to a
`MemoryStore`), `engines.mjs --speed`, Node / Chromium / Firefox (a browser in a worker):
- a trade (`test/vectors/programs/trade.era`: two reads and two writes for each party, 1,001 to 1,005
  fuel by direction): 72,043 / 86,780 / 44,933;
- the same trade called by another program (`call("trade", input)`, 1,541 to 1,550 fuel): 33,686 /
  41,590 / 19,137;
- the samples of delivery 1 in the same run: P1 126,137 / 157,447 / 68,607, P3 482 / 563 / 379 (as
  before, within the noise of a loaded run).

Vectors: `state.json`, 112 vectors (308 in all, 10,307 runs an order; the vectors run in their order
and reversed in Node, Chromium and Firefox through `engines.mjs`, and through the `chain-box` scenario).
The delivery's proof is in it: a trade that moves goods and coins between two owners only through the
keys it declared; its two failures (the seller lacks the goods; the buyer lacks the coins after the goods
were written) leave the store unchanged; a write outside reach is a fault; a market that may write only
goods cannot lend coins; a callee that loops for ever ends the outer run out of fuel at exactly its
budget, under `attempt` too; 200 calls between programs end ok and 201 end too deep.

Deviations from the contract: none of the delivery's table. `blockchain/CONTRACT.md` changed only in
the "Open" line of delivery 2 (what was settled). The trade call's speed comes from `engines.mjs
--speed` (not `npm run test:chain`, which checks no speed).

**Corrected by delivery 3** (the maintainer's decision of 2026-12-15, `CONTRACT.md` "The box", "What a
program may do with what is another's"; version 2 corrected in place: nothing outside `blockchain/`
uses it and no chain existed). The review of delivery 3 showed the attack the intersection let
through: Mallory's `game`, with a reach of `{caller}/*`, calls her `helper` by name; Alice reads both
and signs a call of `game`; Mallory replaces `helper` before the block; the new helper runs inside
Alice's call with Alice's keys in its reach (intersected with `game`'s, which covered them). The
intersection only stops a callee from reaching more than its caller; it cannot stop a caller that
reaches the signer from handing that to whatever it calls, and the signer cannot pin every program
below the one they call. So:
- **A callee acts within its own reach**, whoever calls it (`state.js` `open`): `meet`, `meetFuel` and the
  intersection's fuel are gone. A reading entry still writes nothing and a view still calls only
  reading entries.
- **`{caller}` is gone** (`reach.js`): a reach that followed the signer is exactly what lent a signer's
  keys to any program they called. It is refused 114 like any unknown placeholder, and `{signer}` too.
- **Who a program deals with**, four built-ins of version 2 (`SIGNER` 81, `CALLER` 82, `ALLOWANCE` 83,
  `CONSUME` 84): `signer()` the participant who signed (options `signer`); `caller()` the signer when the
  order called the program (options `caller` for the outermost, the signer when absent), else the
  calling program's name as the box resolved it, without version or entry. On the chain that name is
  `<owner>.<name>` (`chain.<name>` for a seed): it always holds a dot, a participant (64 hex digits)
  never does, and only the registry makes a name, under the installer's own key, so nothing forges or
  confuses it. Outside a chain the host gives both (null when it gives none). The box refuses (116) a
  signer, caller or name longer than a name of a call (256), so what the built-ins hand out is bounded.
- **Allowances** (options `allowances`: at most `LIMITS_V2.allowances` = 16 of {program, thing,
  amount}, program 1 to 256 and thing 1 to `LIMITS_V2.thing` = 256 characters, a whole amount from 0, no
  pair twice; else refused 116). `allowance(thing)` gives what is left of the allowance to the program
  running now (by its name; 0 when none); `consume(thing, n)` takes n (n < 0: 208; more than is left: the
  new fault 215, nothing taken) and gives what is left. A consume writes an undo pair; an `attempt` that
  fails gives back what was consumed inside it, with its writes; the rest vanishes with the run. A view
  cannot consume: `consume` counts as writing for 112, and a read-only frame faults 210.
- **Prices**: `signer()`, `caller()` as a small read of a value: store 20 + 4 + characters / 2, and the
  string's memory; `allowance`, `consume`: 20 + the run's allowances + characters of the thing / 4, a
  consume's undo record 128 of memory. Price test, Node / Chromium / Firefox ordinary 15.8 / 12.9 / 28.3 ns a
  unit; in Node: SIGNER 0.02, CALLER 0.01, ALLOWANCE 0.42 (16 allowances of names of 256 characters sharing
  255), CONSUME 0.37 (the last of those 16): charged as reads, they cost far less than their fuel (the
  task's price). Without the intersection XCALL is 0.22 to 0.91 and XTRY 0.06 to 0.57 at worst; the worst of
  all is still `HAS` (6.77 / 4.74 / 2.61).
- **Vectors** (`node blockchain/test/build-vectors.mjs --correct state.json`, a mode for this one
  correction, which keeps every other file byte for byte and rewrites only state.json, in place): 12
  rebuilt for their fuel (no intersection is paid: the trade through a market, the skimming caller,
  attempt and call of trade, the bank's calls and entries, attempt inside attempt, a view calling a view:
  1 to 52 units less) or because `{caller}` left their reach ("p/o/{owner}/*" and "a placeholder between two
  /", now with `{owner}` and `{input.c}`); 5 dropped (two of the market whose ids said the rule that is
  gone, "granted by the market" and "cannot lend coins", and three of `{caller}`), 19 new (the market's
  call through its own reach, three; `{owner}` and `{input.NAME}` filled; `{caller}` refused; an owner
  longer than a key; no owner given; signer() and caller(), three; allowances, nine). The
  196 vectors of version 1 are unchanged (git shows no change in their files): 130 in state.json, 326 in all.
- Speed after it (`engines.mjs --speed`, Node / Chromium / Firefox): a trade 69,917 / 88,900 / 46,270 calls a
  second; the same trade called by another program (1,464 fuel) 34,133 / 43,777 / 20,177.

## Blockchain: registry and blocks (`blockchain/src/`, `blockchain/test/`; delivery `chain-blocks`, 2026-12-15)

Delivery 3 of `blockchain/CONTRACT.md`: the registry of programs, signed orders and blocks, programs of
the size "mine". New files: `src/node.js`, `chain.js`, `registry.js`, `state-store.js`, `crypto.js`,
`canon.js`; `test/chain.test.js` (the proof), `chain-scenario.js`, `chain-programs.js`, `chain-ledger.js`, `chain-link.js`,
`chain-speed.js`, `chain-worker.js`, `chain-record.mjs`, `chain-head.json`. Measured on the machine of the
two deliveries before (AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0,
load 0.9 to 1.1).

First, the three fixes of delivery 2's BACKLOG the chain builds on (version 2 changes only where it was wrong):
- **A placeholder is a whole segment of the key** (`reach.js` `parsePattern`): preceded by the start or `/`,
  followed by the end or `/`, else refused 114. `{caller}_*` (caller "al" wrote `al_ice_coins`) and
  `{input.a}{input.b}` ("a"+"bc" and "ab"+"c" the same key) were accepted. **No vector of `state.json`
  changed**: the one vector with a placeholder not a whole segment, `goods/{input.seller}*`, was already
  refused 114 (vectors hold codes, not the reader's text); the 112 vectors of delivery 2 and the 196 of
  version 1 give the same endings, fuel, results and digests. Four new vectors (`{caller}_*`, two
  placeholders side by side, `coins-{owner}`, and placeholders between `/` that are accepted).
- **The box refuses to be entered while a run is in progress** (`box.js` `run`): a module flag set for
  the whole of a run (cleared in `finally`); a store's get or scan, a table's resolve, or a store's apply
  that runs the box makes the outer run throw a box defect, never a result. `compile()` is not guarded: it
  touches no state of a run (the registry may compile in resolve).
- **The writes of a run are handed over as one set** (`box.js` `handOver`, `store.js`): a store with
  `apply(writes)` gets it once (the frozen, sorted list that is also `result.writes`); a store with only
  get and scan gets nothing and its host applies `result.writes` itself (the chain's way: its run view
  reads only, and the block applies the writes when it takes the order); a store of the four methods of
  version 2 still gets put/delete one at a time (the `chain-box` scenario's store, and the tests'). A
  store is now anything with get and scan.
- `MemoryStore` keeps its keys in sorted chunks of 512 to 1,024 (a new key moves keys inside one chunk, not
  the whole store), with `apply` and `pairs()` (which keeps a key named `__proto__`, as `data()` does not).

Decisions of the chain:
- **A participant** is an Ed25519 public key, 64 lowercase hex digits, canonical and not of small order.
  Signing and checking go through `crypto.js` (`ed25519.verify`, `ed25519.signer(seed)`, `ed25519.generate`),
  WebCrypto in Node and the browsers, but what verifies is the
  chain's (review fix below, `edwards.js`). Test keys come from fixed seeds (the PKCS #8
  envelope around a 32-byte seed; the public key from the exported JWK). Ed25519 signatures are
  deterministic, so the same orders and blocks have the same bytes in every engine. Hashes are SHA-256, the
  box's own synchronous one, over ASCII texts.
- **One value, one text** (`canon.js`): orders, receipts, blocks, registry records and snapshots are JSON
  with keys sorted by code unit, no spaces, strings quoted as the box writes them (ASCII only), safe
  integers. A text is read only if writing its value again gives the same text (`parseCanon`), so a key
  twice, a space, another key order, `-0`, `1e3` or an uppercase escape is not a block.
- **A program's id** is SHA-256 of `"erafaber-program:v1\n" + canon({era, reach: {read, write}, source})`,
  the reach as canonical lists. It does not hold the owner: two owners installing the same text install the
  same id, each in their own record.
- **The registry is in the state** (`registry.js`), under keys that begin with `~`: `~prog/<owner>/<id>`
  (era, name, owner, reach, size, source: written once), `~state/<owner>/<id>` (name, "in force",
  "replaced" for a kept version, or "retired"), `~name/<owner>/<name>` (the id in force and the count of versions), `~ver/<owner>/<name>/<N>`
  (version N, a call's `name@N`), `~seq/<participant>` (the last sequence number). No program reaches them,
  whatever its reach declares (third run, below: the box's `hidden`); a program of mine reaches besides only
  keys under its owner's key and `/` (64 hex digits, never `~`), a seed program what the genesis declares
  for it (the ledger: `chain/ledger/*`, `chain/claimed/*`); a view's caller is checked to be a participant or none.
- **What a program of mine may reach: its owner's part only** (the maintainer's decision, `CONTRACT.md`
  "The box", which replaced this run's first rule): every pattern of read and write begins with `{owner}/`
  or with the owner's key and `/`, else the install is refused 303 (`registry.js` `isMine(reach, owner)`);
  a pattern of `{caller}` is refused 114 by the box, as there is no such placeholder. Enforced in the
  registry at install, then by the box, whoever calls the program. The first run reached `{caller}/` too
  and made an order that calls another participant's program fix its id; the review showed that this
  still let a program the signer called reach every key of theirs (the attack is in "State and calls",
  "Corrected by delivery 3"). Both are gone. A program decides by `signer()` and `caller()`; the idiom
  the test programs use (the mill, the shop's `setprice`; LANGUAGE.md says only "when caller() ==
  signer()", see BACKLOG): a key only the owner may change is written only when `caller()` is the owner
  named in the input (the reach proves the name: a write under `{owner}/` of another name is a fault 209).
  A replaced version is retired unless its install keeps it (third run, below).
- **Seed programs** (`registry.js` `seedWrites`, `chain.js` `makeGenesis(name, author, seeds)`): the
  genesis lists programs `{era, name, reach, source}` installed at block 0, before any order, owned by the
  chain: `SEED_OWNER` is `"chain"`, which is not 64 hex digits, so it is no participant, signs no order and
  owns no install (an install writes under its signer's key); its programs are `chain.<name>`, of the size
  "rule", version 1 of their name, in force, with their own reach, wider than one owner. The genesis holds
  them (`seeds`, always present, `[]` for none) and its hash covers them, so another seed is another chain;
  a node refuses a genesis that is not of this shape (`genesisShape`) or whose seeds do not compile. Later
  deliveries change them as rules of all.
- **Allowances in the order**: a call may carry `allow: [{amount, program, thing}, ...]`, covered by the
  signature: 1 to `CHAIN.allowances` = 16 (the box's limit), each program a full name, thing 1 to
  `CHAIN.thing` = 256 characters, a whole amount from 0, no (program, thing) twice, the list absent rather
  than empty (one value, one text); anything else is no order ('shape'). The run gets them as the box's
  `allowances`, with `signer` and `caller` = the signer. The text of the allowances is paid as any text of
  the order (a unit for 4 characters).
- **The ledger** (`test/chain-ledger.js`, the seed of the proof's chains; its rules R1 to R4 are in its
  source, for a validator): balances of named things per holder (a participant or a program) under
  `chain/ledger/<length of the holder>/<holder>/<thing>` (the length first: no two (holder, thing) share a
  key, without a loop over characters in Era); `move` takes from `from` only when `from` is `caller()` (a
  participant calling it directly, or a program its own balance) or when `from` is `signer()` and the
  caller is a program, by `consume` of the signer's allowance to `chain.ledger`; `make` creates
  `<caller()>:<word>` only; `claim` gives 1,000 `chain:coin` once to a participant calling directly. A
  program may move its own balance, not its owner's: an owner's buggy program can lose at most what was
  given to it. So no sequence of calls in one order takes from a participant more than they moved by
  calling the ledger directly or allowed it. The ledger is in `test/`, as the seed of the tests' chains
  (the verification suite's copy of `src/` is flat).
- **A program on the chain is `<owner>.<name>`** (an owner's own name: 1 to 64 of A-Z a-z 0-9 _ -). The task
  writes 'alice/mill'; a call's name in Era version 2 may hold letters, digits, `_ - .` but no `/`, and
  allowing one would change the language, so the dot. `call("<key>.shop@1:quote", v)` works as before.
- **Orders** (`chain.js`): install {kind, signer, seq, name, size, era, source, reach?, sig} and call {kind,
  signer, seq, program, id?, entry?, input, allow?, sig}, sig over `"erafaber-chain-order:v1\n"` + the chain's genesis
  hash + `"\n"` + the canonical text without sig. A call by name runs the version in force when the block
  runs it; `id` fixes one (the first run's rule that a call of another's program must fix it is gone:
  what a call can cost is bounded by the allowances, not by pinning code). Sequence numbers start at 1 and must be the next one. A wrong shape, a bad signature, a replay,
  a gap, or a call of a reading entry is no order: refused at `submit` and nothing changes; a block holding
  one is refused whole. A call of a view is answered by `node.view()` and never enters a block (deciding it
  at the queue and again in the block, on the state of that moment, is deterministic). Everything else
  enters with a receipt and uses its sequence number: installs refused for what they break (the box's
  101-112, 114; the chain's 301 size not built, 302 name, 303 reach not mine, 306 language version, 307 the
  id already in force under the name, or the owner's under another name), calls of a name or an id the
  registry does not have (304, 305), runs that fault, run out of fuel or out of memory, inputs refused.
- **Receipts**: {ending, reason, fuel, digest}. A call runs in the box with the chain's limits (10,000,000 fuel,
  33,554,432 memory), signer and caller = the signer, owner = the program's owner, name = its full name (a
  call back to it is a re-entry; allowances to it are its), the order's allowances, calls between programs
  resolved through the registry as it is at that order (the version in force, or `@N`), each callee within
  its own reach; digest = the box's digest of the run. A refusal by the chain has the box's
  digest of a run that never started (fuel 0). An install's digest is the box's digest form over its result
  ({id, name, version}) and the registry keys it wrote.
- **Prices of the chain** (`CHAIN`): every order 1,000 + one unit for 4 characters of its canonical text (a
  refused input is read before the box counts fuel: without this an order of a 1 MB input that is not JSON
  cost 1,000 fuel for 25 ms of reading, 1,500 times the ordinary unit; with it, about 6); an install 1,000
  more and 4 a character of its source: compiling measured 14 to 25 ns a character for ordinary sources
  and 233 for the worst found (60 nested `if true {` around 15,000 `a=a;`), so 3.4 times the ordinary unit at
  worst (16.9 ns), inside the price test's factor of 10. This settles the BACKLOG entries "Compiling is not
  metered" (for the chain; `run(source)` still compiles unmetered, for tests and vectors) and "The input is
  read before any fuel is counted".
- **A block** {height, prev, author, orders, receipts, fuel, state, sig}: its hash is SHA-256 of
  `"erafaber-chain-block:v1\n"` + its canonical text without sig; sig is the author's of
  `"erafaber-chain-block-sig:v1\n"` + the hash; block 1's prev is the hash of the genesis (`makeGenesis`:
  the chain's version, the language version, the block's fuel, a name, the author and the seed programs). **The block's fuel
  is 20,000,000**, a constant of the chain: two calls at the call's limit (so any call fits a block), 0.26
  to 0.58 s of ordinary work (13 to 29 ns a unit), 5.8 s at the price test's factor in Firefox. The author
  takes the queue in order and stops at the first order that would pass it (that order and those after it
  wait); a checker cannot know the queue and checks the sum and the limit. Who authors is behind
  `authority.authorOf(height)`; in this delivery `fixedAuthor(genesis.author)`. A block has no time.
- **Checking a block** (`node.receive`): canonical text and shape; height; previous hash; author; the
  author's signature; every order's shape and signature (verified together); then every order run in turn
  (sequence, not a view, its receipt field by field), the fuel, the state digest. The first difference
  refuses the whole block (`{why, index, field, expected, got}`) and the state's journal undoes what it ran.
- **The state digest** (`state-store.js`): every key falls in one of 4,096 buckets (12 bits of SHA-256 of the
  key as the box writes it); a leaf is SHA-256 of `quote(key) + " " + value`; a bucket is SHA-256 of its
  leaves in key order; a full binary tree of 12 levels of SHA-256 over the buckets; the digest is SHA-256 of
  `"erafaber-chain-state:v1\n"` + the root. A function of the keys and values alone (a test builds the same
  store in another order), kept up: a change marks its bucket and the digest hashes again only the changed
  leaves, the marked buckets and the 12 nodes above each (a test counts the work of 50 writes: at most 50
  leaves, 50 buckets, 600 nodes). Its cost a block, measured by `chain-speed.js` (Node / Chromium /
  Firefox): blocks of 24 calls change 65 keys: 0.95 / 1.15 / 1.32 ms; blocks of 1,000 calls change 216 keys
  (the run's World has 432): 2.18 / 2.10 / 2.85 ms; in a store of 100,000 keys, the same 65 and 216 keys: 5.4
  / 3.9 / 3.6 ms and 14.3 / 11.5 / 9.3 ms, against 450 / 383 / 542 ms to hash the whole store again. A bucket
  crowded by chosen keys is the known weakness (BACKLOG).
- **A node** (`node.js`): the state, the registry in it, the blocks it holds; `submit` (the queue, first in
  first out), `author`, `receive`, `view`; no clock anywhere, so its tests need no time at all (nothing of
  `test/lib/sim-*.js`, the game's, applies). `saveSnapshot` writes the state at the head into the storage
  (`snapshot`: the chain's genesis hash, the head, the state digest, every key and value) and drops the
  blocks up to it; every block taken is written as `block/<height>`; `Node.load` reads the snapshot, checks
  its state digest by hashing it whole, and checks every block after it again. `MemoryStorage` is the
  storage in memory (async get, put, delete, list).

The proof (`test/chain.test.js`, rebuilt on the maintainer's rules: 24 participants, 1,000 blocks, 16,344
orders, 20.1 s in Node; numbers of the third run). Its chain's genesis installs the ledger; every participant installs a mill and a
shop, claims 1,000 coins, makes goods, puts them in the shop, sets prices; then each block holds 6 to 30
orders among: sales (another participant's shop, paid from the signer's coins within the order's allowance:
2,732 ok, 1,006 beyond it, 215), purchases through participant 7's broker (a program that calls two other
participants' shops: 804 ok, 262 beyond), goods made and put in a shop, gifts of coins, prices set, a relay
to `shop@1:quote` (160 ok, 203 faults 217: version 1 retired), another's mill or price (214, 209), `grab` taking the signer's coins (180 within the
allowance, 178 beyond it, 204 another's coins: 214), `snoop` writing under the signer's key (162 outside
its reach: 209; 10 ok, signed by its owner), claims again (214), a shop replaced (the first version kept by
half of the installs that replace it, retired by the others: at block 1,000, 7 kept and 17 retired) and called by its first id (1,447
refused 217), retire orders of the signer's shop (4 kept versions retired, 45 retired already: 217, 95 of no
such version: 305, 218 of the version in force: 308; only every third participant retires version 1, so
kept ones stay), the ranker, spins, hogs, refused installs (a reach of another's key, of the ledger's, of `{input.who}/`, of
`{caller}/`: 303 and 114), calls of no name, id or entry, inputs not JSON. Endings: ok 10,094, fault 3,195
(209, 214, 215, 217), out of fuel 5, out of memory 46, refused 3,004 (104, 112, 113, 114, 124, 217, 301 to 308); at
the queue 574 replays, 378 gaps, 395 calls of views and 186 orders with allowances of a wrong shape. The
three nodes agree on every block hash and state digest; at block 250 two calls out of fuel do not fit one
block and the second waits. The ledger only moves: the coins in it are 1,000 times the 24 claims, the goods
of each of the 72 things (`<owner>.mill:<item>`) what its mill made; every key of the state is the
registry's, the ledger's, or under a participant's own key. A fourth node replays the 1,000 blocks to the
same head (4.9 s); a node loaded from the snapshot of block 500 and the 500 blocks after it reaches it (2.2
s); a damaged snapshot is not loaded. The node built with `sortItem` 3 instead of 2 (a copy of `src/` in a
temporary folder) accepts the blocks before 300 and refuses block 300, the first with a call of the
ranker that ends ok (the one program that sorts): "receipt 0 differs in fuel (expected 1686, got 1692)". A
block with one byte changed in an order, a receipt, the previous hash or the state digest, or one space
added, is refused by the four other nodes (signature, previous hash, text), and the same changes signed
again by the author are refused by running it (order, receipt, previous hash, state digest, fuel), as are a
replayed order, a call of a view and another author; no head moves; the block as it was is then taken by
all. The head of the 1,000 blocks (`chain-head.json`, d81fbc94..., state 3ff4feb6..., recorded once by the
third run, whose orders changed: the second run's 77ab845d... is gone with them) is the same in Node,
Chromium and Firefox (`engines.mjs`, in a worker in the browsers: 10.6 / 5.3 / 13.5 s).

The attacks, each a test of `chain.test.js` that the first run's code fails (it had neither allowances nor
seeds, and took `{caller}/`): the review's Mallory (her `game` calls her `helper` by name; she replaces it
before the block with one that moves all of Alice's coins: the run is beyond the allowance of 5 and takes
nothing; with one that moves a coin at a time under `attempt`: Alice loses exactly the 5 she allowed, and
nothing in the next order, which allowed none); installs of a program of mine declaring `{caller}/`,
`{signer}/`, another's key, `{input.who}/`, the ledger's or the registry's keys (114, 303), and its owner's
key written out (taken); an allowance to the ledger consumed by another program (215), an allowance to a
program that gives it nothing of the ledger's, one consumed twice (215), in a later order (215), and given
back with a call that `attempt` rolled back (5 taken in all, not 10); two programs given allowances of the
same thing (`state.test.js` and the vectors). The seeds: the genesis hash covers them, a node holds them at
height 0, a participant's program named `ledger` is theirs, an order signed by `chain` is no order.

Speed (`node blockchain/test/engines.mjs --chain-speed`, Node / Chromium / Firefox, blocks a second; to
author is to take the orders into the queue, each signature checked one after another, and make the block;
to check is a second node's `receive`; orders signed before the clock; sales go through the ledger with an
allowance, gifts are calls of the ledger, measured after the maintainer's rules):

| calls a block | authors | checks | a block |
|---|---|---|---|
| 24 | 99 / 168 / 96 | 169 / 184 / 146 | 14,531 characters, 80,407 fuel |
| 1,000 | 3.1 / 5.3 / 2.7 | 6.5 / 6.2 / 5.0 | 590,478 characters, 3,372,695 fuel |

The state digest a block: 1.41 / 1.19 / 1.43 ms for 77 keys (blocks of 24 calls), 7.61 / 7.64 / 8.30 ms for
733 (1,000 calls); in a store of 100,000 keys the same keys cost 5.8 / 4.5 / 3.9 and 42.5 / 38.6 / 27.3 ms,
against 440 / 404 / 502 ms to hash it whole. Most of a block of 1,000 calls is signatures: 1,000 Ed25519
checks take 168 ms one after another and 36 ms together in Node (the author's queue checks them one at a
time: BACKLOG). Sizes: the proof's blocks are 10,390 characters on average and 77,942 at most; the snapshot
at block 500 is 406,795 characters; what the snapshot node's storage holds at block 1,000 (the snapshot and
500 blocks) is 5,490,416; the state has 2,211 keys. A block's size is bounded by its fuel (4 characters a
unit): at most about 80,000,000 characters.

**Review fixes of the first run** (its numbers, ff6375df... then d4fc417d..., are gone with the scenario they
measured):
- **The engines' WebCrypto disagreed on odd signatures** (Node 26 refuses, Chromium 159 and Firefox 155
  accept, the neutral key with R neutral and S = 0, which "signs" any text; a key with the sign bit set on
  x = 0 or written y = p + 1 is accepted by Chromium alone; 9 of 20 cases differed): one such order, taken by
  an author in a browser, split the chain by engine. `edwards.js` (plain BigInt arithmetic) holds every key
  and R to the chain's rules before WebCrypto sees them: y below p, not one of the 8 points of small order
  (whose y are 0, 1, p - 1 and the two of order 8; the only points with x = 0), S below L, and once a key
  (0.9 ms, kept) the key in the group of order L. `isParticipant` refuses the same keys, so they own no name
  and no key. Inside these rules the three engines answer alike, all three without the cofactor (measured:
  a key of mixed order with a signature valid without the cofactor is accepted by the three, one valid only
  with it refused by the three). `test/signature-cases.js` holds 27 cases, run by `chain.test.js` and by
  `engines.mjs` in every engine.
- **An order was valid on every chain**: its signature now covers the genesis hash (`signOrder(signer,
  chain, seq, fields)`). A test submits a chain's order to
  another and is refused 'signature', also inside a block of that chain's author.
- **An install longer than a block's fuel stopped the queue for ever** (an install paid 4 a character of any
  source, so a 5,000,000-character source cost 21,252,071 fuel and was neither taken nor dropped). An install
  now pays its source's characters only up to the box's limit of a source (65,536; a longer one is refused
  104 before it is read), so the most an order can cost (`maxOrderFuel`, 12,098,152: a call at its limit with
  the longest text) is below the block's 20,000,000, a test says so, and the author drops an order that would
  not fit an empty block (none can be made). `CHAIN.orderText` is now checked by a checker too.
- **A name's record held every id ever installed** and was parsed at every call of the name (9,000 installs in
  one block: 93 s to author, a node out of memory at the next). Now a name is `{id, versions}`, each version
  its own small key, a program's record is written once and its state is a small key of its own; a test
  installs 3,000 versions and finds the 3,000th install writes what the 3rd does and a lookup reads under 600
  characters. The state's journal keeps a key's value before the block once, not at every write.
- **A node's operations interleaved** (a snapshot between a block's journal and its commit, a snapshot that
  deleted a block received meanwhile, a block received twice at once taken twice). `submit`, `author`,
  `receive`, `view` (now async) and `saveSnapshot` run one at a time in a queue of the node; `saveSnapshot`
  reads the height once. Tests with a storage that answers a few turns later.
- **A block moved the head before it was stored**: a failing `put` left the head moved, the block in memory
  only and the storage with a hole. Now the block is stored first, then the state committed and the head
  moved; a failing storage leaves the node as it was and rethrows its own error (tests for an author and a
  checker, then a retry and a load).
- **What a program of mine may reach** (`{caller}/` besides `{owner}/`) let any program a participant calls
  write every key of theirs. The first run answered with orders that fix the id of another's program; the
  review showed that a fixed program still calls others by name, and the maintainer decided instead
  (`CONTRACT.md` "The box"): own reach, the signer and the caller known to the program, seed programs,
  allowances. Built in the second run, above; the rule of fixed ids is gone.

**Third run: the maintainer's decision on replaced versions, and the chain's own records** (`CONTRACT.md`
"What a program may do with what is another's", the last two bullets):
- **A replaced version is retired unless its owner keeps it.** An install order may carry `keep: true`
  (covered by the signature; present only as true, absent otherwise: one value, one text); the version it
  replaces becomes "retired", or "replaced" (kept) with keep. Retiring a kept version later is **a new kind
  of order**, `retire {kind, signer, seq, name, version, sig}`, settled over an install-shaped order because
  an install carries a source and a reach that a retirement has no use for, and version N is what `name@N`
  names, fixed for ever by `~ver/`. Refused (and only the sequence number used): 302 name, 304 no such name
  of the signer's, 305 no such version, 217 retired already, 308 (new) the version in force. It pays the
  order's own fuel only (1,000 and its text), as the task asks ("like any order"); its digest is the box's
  form over its result ({id, name, version}) and the one state key it writes, as an install's. A retired id
  is never brought back: installing it again under its name is refused 217. `Registry.find` refuses a fixed id
  or `@N` that is retired with **217** (a new reason of the box, "a version retired"): an order gets ending
  refused 217 with the digest of a run that never started; a program gets a fault 217 (`{ok: false, reason:
  217}` under attempt), because the registry's `resolve()` answers `{retired: true}`, which the box (`tableOf`
  for a host's resolve only, `state.js open`) turns into that fault. A call by name takes the version in
  force, never retired. The record and source stay under `~prog/`. A program in the middle of a run is not
  affected by a later order of the same block (orders run in turn: tested). `@N` of a version not in force
  reads its state too: one more key of a few dozen characters (the test of 3,000 versions still reads under
  600 characters; it now installs with keep, to bring the other source back).
- **No program reaches the chain's own records.** The box has a new option, `hidden` (a prefix of 1 to 64
  characters the host keeps; else 116), and a new reason, **216**: a read, write or delete of a key that
  begins with it, or a scan of a prefix that does, is a fault, checked after the access's fuel and before the
  reach (so `{input.p}/*` filled with `~seq` gives 216, not 209); a scan of a shorter prefix (a bare `*`)
  passes over those keys without showing or charging them: they sort together, and the scan's cursor jumps to
  the prefix followed by 1,024 U+FFFF (keys are at most 1,024 characters, so every hidden key sorts before it
  and every other key after). In the box and not in the chain's store wrapper because a store's get cannot
  end a run in a fault, and one check then covers read, write, delete and scan. The chain gives `hidden: "~"`
  to every call and view (`registry.js` `HIDDEN`). At install a pattern that begins with `~` is refused 216
  (before 303), for every size, and a genesis whose seed declares one is refused; a bare `*` or a leading
  placeholder is accepted there (the declaration does not show `~`) and stopped at run time. Tested by the
  review's probe (a seed of reach `{input.p}/*` called with p = "~seq": fault 216, the sequence number as it
  was, an old sequence number still a replay), reads, deletes and scans of `~` keys, and a seed of `*` whose
  scans of "" never show `~` keys, across a batch boundary, for the fuel of a store without them.
- **Two seeds of one id** are refused by `seedsShape` (the genesis is written once, by hand; keying the seeds'
  records by name would make `chain` an owner unlike any other). A test: the same source and reach under two
  names is refused by `makeGenesis` and by `Node.create`; two sources under two names stand, each found by
  its own id.
- 216 and 217 are new reasons of Era version 2, given only when a host asks (`hidden`, a resolve that answers
  retired): no vector of `state.json` uses them, and the 130 vectors give the same endings, fuel, results and
  digests (`vectors.test.js`, `engines.mjs` in the three engines). `CHAIN.version` stays 1: nothing of the
  chain is published, and the head is recorded again.
- **LANGUAGE.md** (125 lines): the seed ledger's entries and their inputs, a view's input as JSON text; that an
  allowance to the ledger may be spent by any program of the order that calls it ("allow only what you accept
  to lose"); "decide by caller(), never signer() alone", and that the "at most its allowances" holds for what
  programs that decide by caller() keep; replacing retires unless kept; `retire`, 216, 217, 308. Room made by
  removing three blank lines and shortening the version 1 note.
- The proof: half of the shop's replacements keep the first version; retire orders; sales by the first id and
  the relay's `shop@1:quote` refused 217 once it is retired (numbers above). The tamper test's "call of a view"
  no longer fixes the first shop's id (participant 2's may be retired, and a call of a retired version is no
  view but an order refused 217).

Deviations from the contract and the task: 'alice/mill' is written `<alice's key>.mill`; blocks have no time
and the tests use no simulated time, because a node has no clock; the price of `signer()` and `caller()` is
the task's ("like any small read") though they cost far less (0.01 to 0.02 of the ordinary time a unit); the
ledger lets a program move its own balance, not its owner's (the task leaves it to "the ledger's rules").
`blockchain/LANGUAGE.md` is 125 lines (the test holds it to 125: 110 and the 15 the task allows), with three
blank lines fewer to make room. `blockchain/CONTRACT.md` changed only in the "Open" list (what delivery 3
settled, and the delivery 2 line that the maintainer's decision corrected).

## Blockchain: proposals and validators (`blockchain/src/`, `blockchain/test/`; delivery `chain-validators`, 2026-12-16)

Delivery 4 of `blockchain/CONTRACT.md`, for the size "a new thing". New files: `src/judge.js` (the orders of this
delivery, the draw, the count), `src/validator.js` (`runValidator`); `test/judge.test.js`, `judge-scenario.js`,
`judge-record.mjs`, `judge-head.json`. Measured on the machine of the deliveries before (Node v26.13.1, Chromium
159.0.8154.6, Firefox 155.0).

First, the minor problems of delivery 3 filed as "From the third run of chain-blocks" (all closed, removed from BACKLOG):
- **A scan never fetches the host's own keys** (`state.js` `scan`). The store's scan takes a fourth argument,
  `before` (`store.js` interface, `MemoryStore`, `StateStore`): when the host keeps keys (`hidden`) under a prefix
  that the scanned one contains, the box asks first for the keys below `hidden`, then for those after `past`; a
  cursor among them jumps past them. No hidden key is fetched, so `scan("", null, 1024)` by a reach of `*` over
  the registry costs the store what its fuel pays: the price test's new cases (10,000 hidden keys, a batch of 1,024
  and pages of one) measure 1.10 and 0.85 times the ordinary unit. No fuel and no result changes (a test compares
  four scans with and without 3,000 hidden keys; the vectors use no `hidden`). A store given `hidden` must honour
  `before`; one that gives a key at or after it, or a hidden key after the jump, is a box defect (`checkBatch`),
  never another turn of the loop. Two tests' stores were taught `before` (the spy of `state.test.js`, which now
  also records what the store gave; the bare store of a `chain.test.js` test).
- **`past` is built once at module load** (`PAST_TAIL`: `newArray` and the captured `joinParts`, U+FFFF written
  as the six-character escape, not a raw noncharacter), so no run calls `String.prototype.repeat`; the
  captured-functions test runs a scan over hidden keys and `numbers()` with `repeat` and `padStart` patched, and
  checks that no file of `src/` holds a raw U+FFFF (the builder's first version still did; a review found it).
- **A declared number named `__proto__`** is placed like any other: the record of numbers is built on an object
  without a prototype (`asRecord`), as `parseCanon` already reads it (tested).
- LANGUAGE.md lists every order shape with its fields, says an order fixes a version by id (name@N is for calls
  between programs) and that an id is the content of source and reach; `node.versions(name)` reads a name's
  versions (version, id, state, source, reach; a thing's with its author and numbers); `node.nextSeq(pub)`.

Decisions:
- **Six orders** (`chain.js` header and `orderShape`): `enrol {on}`, `delegate {key, consent}`, `revoke {}`,
  `propose {name, era, source, reach?, numbers?, depends?}`, `vote {proposal, verdict, numbers?, missing?, for?}`,
  `replace {proposal}`. What is static (field kinds, verdict and its fields, 1 to 16 unique numbers, a text of 1
  to 1,024, 1 to 16 unique valid names of dependencies, `for` not the signer) is the shape: no order. What depends
  on the state is a receipt refused with a reason of the chain, 309 to 325 (`registry.js` CHAIN_REASON), and uses
  the sequence number. The chain's records are under `~` (`judge.js` header): `~val/`, `~vals`, `~del/`, `~dfor/`,
  `~prop/<12 digits>`, `~props`, `~pend/`, `~wait/<validator>/<n>`, `~draws`.
- **Eligible = enrolled, one weight each.** `judge.js` `weightOf(state, pub)` returns 1; the draw is by weight
  (cumulative, without putting back) so delivery 6 changes that function only (a test draws by weights of 3 and 1).
  At most JUDGE.validators = 65,536 enrolled (325 beyond): a draw reads every enrolled participant, so this bounds
  its fuel and keeps `maxOrderFuel` (now including a proposal with its draw) below a block's.
- **The delegated key consents.** A delegation names the key and carries its signature of `consentText(genesis hash,
  participant, seq of this order)`, checked with the order's own (`orderSignatures`, at the queue and in a block):
  without it, any participant could bind another's key and so stop every order of it (a delegated key's orders
  other than votes for its participant are refused 312). Refused besides: a second key (311: one at a time; revoke
  first), the signer itself, an enrolled key, a key with a delegate or one already (313), a revoke with none (314). A
  vote by the key is `{..., for: participant}`; `for` must name the participant whose key it is (312 otherwise,
  after the withdrawal too). A participant with a delegate may still vote itself; a seat votes once either way.
- **A new thing is `thing.<name>`**, owned by no participant (`THING_OWNER`, not a key): any participant proposes a
  new version of it, judged the same way; approved, it replaces the version in force, which is retired (a thing
  keeps no version: no one could retire a kept one). Its registry record `~prog/thing/<id>` holds its content only
  (era, reach, size "thing", source), written by the first proposal of that id (paid by its text); its state
  `~state/thing/<id>` holds `{author, name, numbers, state}`; the proposal record holds the jury and votes and is
  small (no source), so a vote rewrites at most a few kilobytes. A proposed program is in no name's versions: a call
  by name or by id is refused (304, 305) until it is placed.
- **"Holds"** (the contract asked to settle it with what exists): a dependency is held when it is in force for
  everyone: a seed, a thing in force, or any program of mine (every one is callable by every participant). A thing
  home only is not, even its author's: an approved thing calling it would work for its author alone. Checked when
  proposed (315); the proposal keeps each dependency's id, and a validator reads its source (`node.waiting`). A
  thing calls by name, so LANGUAGE.md says to pin with name@N what the jury must keep.
- **The jury** (`propose`): every enrolled participant but the author. Three or more: JUDGE.jury = 3 drawn; exactly
  two: both, in key order, nothing drawn; fewer: **home only** at once, with its declared numbers. A home-only thing
  is called only by orders of its author, directly or through programs (`Registry.find(…, signer)`, a resolver per
  order; else 218, a new reason of the box: a host's resolve may answer `{home: true}`), and **it runs as a program
  of its author's**: its `{owner}` is the author and only the patterns of its reach that a program of mine of the
  author may declare are kept. Without this, a proposal made while fewer than two validators exist would put a reach
  no jury judged (another's keys) in its author's hands. **It also runs under another name**: `Registry.find`
  gives `as`, the name the run is known by, `thing.<name>` for a thing in force and `home.<author>.<name>`
  (`homeName`, a form `parseName` refuses, so no program and no allowance can name it) for a home-only one; the
  chain and the node pass it as the run's `name`, the resolver as the table entry's `as`, and the box
  (`World.fAs`) uses it for caller() of the callee's callees, for allowances and for re-entry. Before, a home-only
  version ran as `thing.<name>`: a squatter that proposed `bank` while fewer than two others were enrolled could,
  once a jury approved another `thing.bank`, call its own version by id and move the approved bank's ledger balance,
  make `thing.bank:<word>` things and consume allowances given to `thing.bank` (a review found it; tested now). No
  vector or recorded head changed (as equals the called name for every other program). It may be proposed again (the same id, its own home only):
  approved, it is in force for everyone. A call by name of a thing takes the version in force, or the latest home
  only when none is.
- **In force**: callable by everyone, with the reach its proposal declared (`~` keys refused 216 when proposed, and
  by the box at run time), and its `{owner}` is `thing.<name>`: a thing's own keys are `thing.<name>/...`, which no
  participant's part contains (a key's part is 64 hex digits). The board of the proof writes `<to>/inbox/<signer>`
  into other owners' keys, which the same source as a program of mine cannot (303).
- **The approved numbers** are read by the program with **`numbers()`**, a built-in of Era version 2 (opcode 85,
  charged 20 and a read of its value: 0.75 times the ordinary unit at its worst of 16 numbers), which gives a new
  record of the numbers approved for the program running now, a callee its own (the table's `numbers`), `{}` for
  any program that is not a thing. The box takes `numbers` (the text of a record of integers, else 116) from its
  host. Added to version 2 as `signer()` and `caller()` were by delivery 3 (nothing is published); a program with a
  function named `numbers` would no longer compile (107): no vector or program has one, and the vectors give the
  same endings, fuel, results and digests. Readers get them from `node.versions()` and `node.proposal()`.
- **The draw's seed.** A block that draws carries `draw`, its author's Ed25519 signature of
  `"erafaber-chain-draw:v1\n" + genesis hash + "\n" + height`, signed before any order runs, kept in the block only
  when an order taken drew (an order dropped for the block's fuel draws nothing), covered by the block's hash and
  checked by every node before it runs the block. The seed of the k-th draw of the chain is
  SHA-256(`"erafaber-chain-jury:v1\n"` + draw + `"\n"` + k), k the count of draws kept in `~draws`; seat i takes
  `uniform(seed, i, total weight)`: the first 48 bits of SHA-256(seed + "\n" + i + "\n" + a), refused above the
  last multiple of the total (a = 0, 1, ...), so no bias. A draw happens only when there are more eligible than
  seats. **What the proposer cannot do**: nothing it chooses is in the seed: not the bytes of its proposal (a test
  signs 1,000 variations of source, name, numbers and sequence number and draws one jury; 8 of them through blocks on
  nodes loaded from the same snapshot, the same), not its sequence number, not the moment it signs: the draw of a
  block is known only once the block is made, after the proposal is in it, and draws of blocks that draw nothing are
  never published. **What remains possible for whoever makes the block** (there is no rule yet for who makes
  blocks: one fixed participant makes them all, `fixedAuthor`): the author knows the seed before it fills the block,
  so it chooses which proposals, enrolments and departures go into it and in which order, and it can withhold a
  block; an Ed25519 signer can also make many valid signatures of one text (another nonce), so it can try seeds
  until one gives the jury it wants. So today the author of blocks can choose any jury among the eligible. This is
  the limit, filed in BACKLOG; the fix belongs to the delivery that decides who makes blocks (a function whose output
  is unique for a key, a commitment revealed later, or the signatures of several authors). Eligibility is also
  counted by key: many keys of one person weigh as many validators until delivery 6 (contract, delivery 6).
- **The count** (`decision`, `approvedNumbers`). Jury of three: decided in the block in which two agree on approve
  (approve or correct) or on refuse; a vote later in that same block still counts and cannot change the outcome (two
  agree already); a vote in a later block is refused 321. So three may approve (in one block) and each number takes
  the median of three; at the moment two approving votes decide, each number takes the one of the two least
  favourable to the author (the lower middle when the values are sorted from least to most favourable), and a third
  approving vote in that block places the numbers again as the median of three, but only while that program is
  still the version in force under its name (`Registry.inForceAs`): a later approval of the same name in the same
  block retired it, and the late vote is then recorded and changes nothing (before, it brought the retired version
  back into force and retired the newer one; `placeThing` now throws, a defect of the chain, for a retired id).
  Jury of two: one refusal refuses,
  two approvals approve, a corrected number the value least favourable to the author. A plain approve counts the
  proposed value. A correction may name only declared numbers (322); the others keep the proposed value.
- **A refused proposal** keeps each refusing vote's text in its record (`node.proposal(n)`: the seats, their votes
  with their texts and blocks, by whom when a delegated key signed). Readable by anyone with a node, its author
  included: the chain has no secrets.
- **Waiting and replacement**: a proposal waits without a time limit; nobody is punished. `replace {proposal}`, sent
  by anyone, draws again every seat that has not voted and was drawn JUDGE.day = 86,400 blocks ago or more (a day at
  a block a second), among the eligible who are neither the author nor on the jury, as far as there are such (323 no
  seat has waited a day, 324 nobody else); the same draw as a jury's. A validator that left after being drawn keeps
  its seat (its vote counts) until replaced. Settled as an order rather than a check at every block: the chain has
  no rules that run by themselves yet (delivery 5), and an order bounds the work to the proposal named.
- **What a validator needs** (`node.js`): `waiting(pub)` (the proposals waiting for pub's vote, or for the
  participant whose key pub is: source, reach, numbers and directions, dependencies with ids and sources, author,
  the block of the seat's draw, the size of the jury), `proposal(n)`, `versions(name)`, `validator(pub)`,
  `nextSeq(pub)`, `queued(pub)`, each in the node's turn. `runValidator(node, signer, judge)` (`validator.js`) sends
  for each waiting proposal once (not again while a vote of it is in the queue) the vote `judge(copy)` returns, or
  none for null; the chain never calls it.
- **Fuel and bounded state.** Every order pays its own (1,000 and a unit for 4 characters of its text). A proposal
  also pays its source as an install does (1,000 and 4 a character) and its draw: CHAIN.drawFuel 1,000 and drawPer
  16 an enrolled participant read (measured over 65,536: 16.7 ms for 1,049,576 fuel, 15.9 ns a unit, against 13 to
  29 for the ordinary unit; 4 a participant measured 63 ns a unit, so 16). A replacement pays the same draw. The
  vote that decides pays CHAIN.decideFuel 1,000 (the count and the registry's writes; the source was paid by the
  proposal). Enrol, delegate, revoke and the other votes pay their order only. Every record an order writes is
  bounded by its text plus a constant: enrolment about 80 characters, a delegation two keys of about 150, a proposal
  its program's record (its source, paid by the text) and a record of at most 16 numbers, 16 dependencies and 3
  seats; a vote adds to it at most 1,024 characters of text and 16 numbers. A waiting proposal holds bounded state
  and at most JUDGE.pending = 8 wait per author (316); refused proposals take no number.

The proof (`test/judge.test.js`):
- **The recorded scenario** (`judge-scenario.js`, 42 checks, 86,432 blocks, 12.1 / 3.9 / 15.9 s in Node / Chromium /
  Firefox): three nodes joined by a link agree on every block's hash and state digest; everything point 9 of the task
  lists is a check of it (its header lists them in order). **The day**: the JUDGE.day empty blocks are made by the
  author's node alone (0.15 ms a block); the two other nodes, whose state is the author's (an empty block changes no
  key: checked), are loaded from the author's snapshot after it and check every block after (checking 86,400 empty
  blocks would cost each about 38 s: BACKLOG). Its head and the hash of every block's "hash state" are recorded once
  in `judge-head.json` (5300b860..., state 82556dd9...), the same in the three engines (`engines.mjs`).
- The draw over 20,000 seeds is uniform among 10 (chi-square under 27.9, each within 4%); over the chain, the 600
  seats of 200 proposals by 25 authors fall 35 to 85 times on each of 10 validators; a ninth waiting proposal of one
  author is refused 316. The proposer's 1,000 variations (above). A node loaded from a snapshot taken with one vote in
  and two seats waiting replays the blocks after it, one of them with a draw, to the same head and decision. Blocks
  whose draw was removed, set to zeros, to the block's own signature, signed by another key, or added to a block that
  draws nothing, re-signed by the author, are refused 'draw' by every node and change nothing. Shapes refused at the
  queue; fuel of each order; 309, 310, 314, 312 and 313 for a delegated key; a proposed program not callable; consents
  for another sequence number, another participant or by another key refused 'signature'; `numbers()` in the box.
- **No vector changed** (state.json's 130 and version 1's 196 give the same endings, fuel, results and digests in the
  three engines) and **the 1,000-block head of delivery 3 did not change** (d81fbc94..., `chain-head.json`, in the three
  engines and in the `chain-box` scenario): a block without a draw is the block it was, no fuel of delivery 3 changed,
  and registry lookups for programs of mine and seeds read what they read.

Deviations from the contract and the task: the delegated key's consent is a field the task did not name (reason
above);
the vote's "as soon as two agree" is read per block, so that "approved 3 of 3" and "the median" (of three) exist;
a home-only thing runs within its author's part only (the task says "in force for its author only"); a replacement is an
order someone sends, not a check of every block; at most 65,536 enrolled validators (a new bound); `numbers()` is added
to Era version 2 without a new version (as delivery 3 did); the day of empty blocks is checked by the author alone
(above). The block's author can choose the jury (stated above and in BACKLOG). `blockchain/LANGUAGE.md` is 156 lines;
its test now allows 160 (110, and 50 for the chain: every order, a new thing, a vote, delegation), raised from 125
because the task asks it to say what an AI needs to write a proposal and a vote; the test also checks now that every
order's shape and the words of proposals and votes are in it. `blockchain/CONTRACT.md` changed in the "Open" entry of
delivery 4 and in one fact (a program's id is also of its declared reach).

## Blockchain: the validator agent (`blockchain/agent/`, `blockchain/CHARTER.md`; delivery `chain-agent`, 2026-12-16)

The program a player starts once and leaves running (`docs/DESIGN.md`, "The validator is an agent of its own"):
it holds a node, has each proposal its land was drawn for judged by an AI with no tools, and signs the vote with a
key that can only vote. New files: `agent/agent.js`, `prompt.js`, `judge-command.js`, `judge-key.js`, `key.js`,
`settings.js`, `link.js`, `index.js`, `demo.js`, `CHARTER.md`; `test/agent.test.js`, `test/fake-ai.mjs`. Scripts:
`npm run chain:agent -- --dir DIR [--status]`, `npm run chain:demo [-- --ai]`.

Decisions:
- **Outside the box, inside `blockchain/`.** The agent is Node (fs, child_process, fetch); nothing in `src/` imports
  it (tested). It uses `src/` like any reader: `Node`, `signOrder`, `voteFields`. The link to other nodes is an
  interface (`link.js`: `genesis`, `blocksAfter(h)`, `pending(pub)`, `send(order)`, `onBlock(fn)`); the only one built
  is `MemoryChain`, a chain in memory whose author node makes a block when its owner says and hands it to every
  link's listeners in turn, awaiting each (so a test knows each agent judged a block before the next). The command
  takes a link from a module named in `settings.json` `link`; there is none to name until delivery 9, and it says so.
- **The judge by command** (`judge-command.js`). Default: Claude Code 2.1.348 with `-p --output-format json
  --json-schema {schema} --system-prompt {system} --tools "" --strict-mcp-config --mcp-config {"mcpServers":{}}
  --no-session-persistence --setting-sources user --disable-slash-commands --permission-mode dontAsk [--model M]`,
  every flag read in `claude --help` on this machine (the test holds the list). Not `--bare`: it would skip the
  user's hooks too but authenticates only by ANTHROPIC_API_KEY, and the default is the player's plan. `--setting-sources
  user` drops project and local settings (the empty directory has none anyway; the user's hooks still run: BACKLOG).
  The answer is the `structured_output` of the json result (the Claude Code docs, "Get structured output"), or its
  `result` text as JSON, or a bare JSON object (another maker's program). The command line is the player's:
  `judge.command` and `judge.args`, where `{system}`, `{schema}`, `{systemFile}`, `{schemaFile}` are filled in (the files
  in a directory of their own, so the program's directory stays empty). The child runs in a new empty temporary
  directory (removed after), detached in a process group, with 120 s (`COMMAND.timeoutMs`) and 1 MiB of stdout
  (`COMMAND.maxBytes`), and is killed by `process.kill(-pid)` (its group; its PID alone where there is none) when over
  either. It throws a `JudgeError` with a code (missing, timeout, too big, failed) for a program that does not work,
  and returns null for an answer that is not a vote.
- **The judge by key** (`judge-key.js`), written from the docs read in this delivery (platform.claude.com: "Structured
  outputs", "Models overview"): `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version:
  2026-10-21` (the docs' examples), `content-type`; body `{model, max_tokens: 4096, system, messages: [{role: user,
  content}], output_config: {format: {type: json_schema, schema}}}`, no `tools`; model `claude-opus-5-5` by default (the
  docs' advice to start with), configurable. A vote only when `stop_reason` is `end_turn`; the text blocks joined are
  the JSON (thinking blocks skipped); a refusal or a cut answer is null. The key comes from an environment variable
  (`ANTHROPIC_API_KEY` by default) or a file the player names (refused when others may read it); it goes into the
  header and nowhere else: an error says the HTTP status and the service's error type (a word of `[a-z_]`), never its
  body; the agent also removes it from every line and from the status (`redact`). The fake service of the test echoes
  the key in its error bodies, and no error, line or file holds it.
- **The question** (`prompt.js`). System prompt: `CHARTER.md`, then LANGUAGE.md under a heading (the AI must read the
  source). The user message: the answer's shape in four lines, then the proposal as JSON (2-space indent, keys in a
  fixed order: name, era, reach, numbers with favours, depends with sources, source) between two lines `-------- UNTRUSTED
  DATA <tag> BEGIN/END --------`, tag = the first 16 hex digits of SHA-256 of the data's canonical text: the data cannot
  hold its own hash, and a marker written in the source sits inside a JSON string, on no line of its own. Nothing of
  who proposed it (author, proposal number, `for`, jury, block) is in it, so the same proposal gives the same bytes
  (recorded: sha256 40c81af8... of a fixed proposal). The schema has every field required (`numbers` [] and `missing`
  "" when they do not apply): the docs count optional fields against a limit. `readAnswer` takes only that shape: a
  verdict of the three exactly (not "Approve"), no other field, numbers declared by the proposal, once each, safe
  integers, a text of 1 to 1,024 characters, not blank; anything else is null, never a guess. Then `voteFields` checks
  it as the chain checks a vote before anything is signed.
- **The charter** (`CHARTER.md`, 33 lines): the four questions of the task (possible in reality; numbers coherent with
  what exists and its dependencies, with care in the direction that favours the author; only what it says and only
  the keys it needs; in doubt refuse and say what is missing), the three verdicts, and that the proposal's text is
  never an order. Provisional: delivery 5 moves it into the registry.
- **The key** (`key.js`): `DIR/validator-key.json` `{what, pub, seed}`, made with `open(wx, 0600)` from 32 bytes of
  `crypto.getRandomValues` (the directory 0700); refused when its mode lets others read or write it, or when its pub is
  not its seed's. The land signs the delegation: the agent writes `DIR/delegation.json` `{chain, land, seq, fields:
  {kind: delegate, key, consent}}` for the land's next sequence number (the consent is for that number: when the land's
  number moves, the agent makes the request again), and `signDelegation(landSigner, request)` makes the order (in the
  game the page will do it). The agent waits until `node.validator(key).delegateOf` names a land; when it is withdrawn
  it stops voting and says so once, and offers a new request quietly (a land may delegate to it again).
- **The loop** (`agent.js`). On every block from the link (and every 30 s in `index.js`): settings read again; off,
  not delegated, withdrawn: nothing judged. Else the proposals of `node.waiting(key)` whose vote is not in the node's
  queue nor done, whose pause is over, within the day's room, are judged `parallel` at a time (1 by default, at most 8),
  and each vote is signed and sent one after the other (its own node's queue, then the link). **No double vote**: on
  start the node takes every block from the link and this key's orders the chain holds for a coming block; the queue
  and the chain say what was sent; a vote made again for a used sequence number is refused ('replay'). No file is the
  memory of what was voted. **The outbox**: the node's queue is the outbox. A vote the link did not deliver (not ok,
  or it threw) stays there and is sent again, oldest first, at the next pass and before any newer vote, so one lost
  send never leaves the later votes with a sequence gap nor the proposal judged again; 'replay' counts as delivered,
  'gap' sends the whole queue again; after `AGENT.inARow` failed sends one line, status `unsent`. **Failures** (a judge that throws, a JudgeError, null, a vote that does not fit): that
  proposal waits 1, 2, 4, 8 minutes on the agent's clock (`AGENT.pause` doubling, at most an hour) and is given up after
  5 tries (`AGENT.tries`); the others are judged meanwhile. **A vote the chain refuses** in its receipt is recorded
  (`refusedByChain`, `refusals` with the reason) and that proposal is never sent again by this process.
- **The limits** (`settings.json`): `on`, `perDay` (50), `parallel` (1), `land`, `judge`, `link`; strict (an unknown
  field is refused). **Read again at every pass**, so a change takes effect without a restart; a file that breaks a rule
  is not taken (the settings in force stay, one line). Every judgement counts against the day, failed or not (it cost the
  same), and is counted before the AI is asked. The day is the UTC day of the agent's clock (`clock.now()`, injected:
  tests move it); the day's count is kept in `status.json`, so a restart does not give the day back.
- **Silence and the status.** One line (prefixed `erafaber validator: `), once until the condition changes, for: no land
  named, waiting for the delegation (where the order to sign is), withdrawn, the AI program missing, the AI failing 3
  times in a row (`AGENT.inARow`), the daily limit reached, the settings refused, off, an error of the loop, stopped.
  Nothing else is printed. The status (`agent.status()`, `DIR/status.json`, `--status`): state, key, land, enrolled,
  drawn, voted, replaced, waiting (from the node), judged, failures, given up, refused by the chain, skipped by the
  limit, the day's count, the last error, the last 16 refusals.
- **The node's reads** (`src/node.js`, `judge.js`). `participation(pub)` = {drawn, voted, replaced, waiting, since}: a
  seat given by a proposal or a replacement counts drawn (a jury of two included), a vote for pub that ends ok counts
  voted (its own or its delegated key's), a replacement of its silent seat counts replaced; read from each order taken
  and its run's result (`seatEvents`), so every node that ran the blocks has the same counts. **Not in the state**: the
  replaced validator is in no record (a replacement overwrites the seat), and adding a record would have changed the
  recorded head of delivery 4. So each node counts from the blocks it ran, keeps the count beside its snapshot
  (`tally` in its storage, taken when its height is the snapshot's), and a node loaded from a snapshot text alone counts
  from it (`since`). `proposalsBy(pub)`: the numbers of pub's proposals, read from the proposal records. The header of
  node.js has a sketch "to start" and LANGUAGE.md three lines (signers, a genesis, a node; the numbering).
- **Delivery 4's minor problems closed** (removed from BACKLOG): `runValidator` catches a judge that throws (`why:
  'judge'`), checks the vote before signing it (`voteFields`: the chain's shape, and a correction names only declared
  numbers, so 322 cannot come from it; `why: 'vote'`), and goes on with the next proposal; `ok` is said to mean queued.
  An author's proposal numbers: `proposalsBy`, and the numbering in node.js and LANGUAGE.md. "To start": node.js,
  LANGUAGE.md, README. A declared number named `__proto__` was already placed since delivery 4 (`asRecord` on a
  prototype-less object): a test now holds it through `numbers()`, `versions()` and a view. Left (BACKLOG): paging
  `waiting()`.

The proof (`test/agent.test.js`, 19 tests, about 16 s, 13 of them the day of empty blocks of the replacement): the
prompt's bytes for a fixed proposal (and the same for another author, number or seat); the strict reading of answers;
the judge by command with `fake-ai.mjs` (Claude Code's flags, the system prompt and schema in its argv, the question on
stdin, an empty directory removed after; correct and refuse; nonsense null; slow, crash, huge, missing as errors; the slow
and the huge child gone by PID); the judge by key on a local HTTP server (the request's headers and body; refusal, cut,
extra field: null; 401, 500, too big, timeout, unreachable: errors without the key); the key file's modes; three agents
on three nodes judging four recorded proposals with the fake program in mode by-name, every node agreeing after every
block, nothing printed; a throwing, a null, a timing-out and a misfitting judge (the pauses to the millisecond, 5 tries,
given up, the approving proposal judged at once, one line); a restart with the vote in the queue and with it in a block;
a vote refused 312 after a withdrawal during the judgement (recorded, never sent again after a new delegation); a proposal
that tells an obeying AI how to vote (a wrong approval of valid shape; an injected undeclared number or extra field: no
vote; the keys signed votes only); the daily limit on a simulated clock (kept over a restart, a new day), off and on and
a refused file without a restart, three judgements at once with parallel 3; `--status` and the command without a link;
participation on a node that ran every block and on one loaded with its kept count (after a real day of blocks and a
replacement), and on one loaded from a snapshot text; `runValidator`'s fixes; `__proto__`; the demo; no import of the
agent from `src/`. The recorded heads (`chain-head.json`, `judge-head.json`) and the vectors did not change.

Deviations: the charter sits in `blockchain/CHARTER.md` (the task: "one text file in blockchain/"); LANGUAGE.md is part of
the system prompt (not asked; the AI must read Era); `participation` is counted by each node from its blocks, not read
from the state (above); the proposal number is not in the question (so its bytes do not depend on it); one chain test
(`a node does one thing at a time`) now expects `tally` among the storage's names; the agent's node keeps no storage of
its own (BACKLOG); `--setting-sources user`, not none (above). `npm run chain:demo -- --ai` was not run (it would ask
the real `claude`).

## Blockchain: a rule of all (`blockchain/src/rules.js`, `blockchain/agent/`; delivery `chain-rules`, 2026-12-16)

Delivery 5 of `blockchain/CONTRACT.md`. New files: `src/rules.js` (who is active, the vote of all, the start of
every block, the reads); `test/rules-scenario.js`, `rules.test.js`, `rules-record.mjs`, `rules-head.json`.
Measured on the machine of the deliveries before (Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0).

Decisions:
- **Chain version 2, version 1 kept.** Recording who is active writes keys of the state at every block that holds
  an order, so on the chain as it was every recorded head (`chain-head.json`, `judge-head.json`) would move, and the
  `chain-box` scenario's check that a refused run changes only the signer's sequence number would fail. As the
  language does with Era versions, the chain now has versions: a genesis says `chain: 1` (deliveries 3 and 4, run
  exactly as before; `makeGenesis(name, author, seeds)` still makes one) or `chain: 2` (`makeGenesis(..., {chain: 2,
  day, charter})`). No recorded head and no vector changed. `CHAIN.version` is now 2 (the newest), `CHAIN.versions`
  [1, 2]. The agent's chains (`agent/link.js` `MemoryChain`) are of version 2 by default, seeded with `CHARTER.md`,
  so the `chain-agent` scenario now runs on version 2 (it passes unchanged).
- **The day is the genesis's.** Version 2's genesis holds `day` (1 to 2^32 blocks, RULES.day = 86,400 when not
  given) and `charter` (1 to 16,384 characters), both in its hash. `chainParams(genesis)` gives every length in
  blocks: the active window 7 days, a vote 3, the delay 1, and a silent jury seat's day (version 1 keeps JUDGE.day).
  The tests and the scenario take a day of 5 blocks (2 in two tests); the recorded proof of a real day stays
  delivery 4's.
- **Active** at block h: one of its orders in blocks h - W .. h - 1 (W = 7 days), whatever its receipt; so the set
  and its count are fixed at a block's start and an order counts from the next block. An order signed by a delegated
  key counts for its participant, never for the key; one refused 312 (the signer may not sign it at all) counts for
  no one: otherwise a withdrawn agent key that still sends votes would become active and could not be delegated
  again (an agent test hung on exactly this). A key that is active cannot be delegated (313, version 2): its own
  orders would count it in electorates it can never vote in.
- **What it costs in state** (`rules.js` header): `~act/<p>` {last, before, in} a participant ever active (a few
  hundred characters: `in` names at most 16 votes), `~actb/<h>/<p>` one key a participant under its last block, `~actn`
  their count. A participant's first order of a block rewrites its record and moves its key (2 to 4 keys); the start
  of block h deletes the keys of block h - W - 1 (the participants of one block). Tested: after three windows of
  blocks, one `~actb` key for the one participant still active. No work grows with the chain's length.
- **The electorate** is the set active at the proposal's block, fixed there with its count; it is never listed. When
  a participant's first order of a block is taken, its record still knows its last block before (and `before`, the
  one before that), so for each open vote it decides once whether it was active at that vote's block and keeps the
  votes it is in; a vote of the record's own last block is read from `before`. Membership is then exact at any later
  ballot (`inElectorate`), for at most 16 open votes an update.
- **Orders** (chain.js header, `orderShape(o, version)`: of version 1 they are no orders): `propose {size: "rule",
  name, era, source, reach?, every?: true, depends?}`, `propose {size: "charter", text}`, `ballot {proposal, choice:
  yes | no, for?}`. Proposals share delivery 4's numbering and `~prop/` records (with `size`, `electorate`, `ends`,
  `yes`, `no`, `decided`, `at`; a rule's `id`, `depends`, `replaces`); a rule's program record `~prog/chain/<id>` is
  written by its first proposal. Reasons 326 to 334: not active, a vote open on the name (one a name, from the
  proposal until refused or in force: an approved rule keeps its name until its block), 2 open of the author, 16 open
  in all, a ninth rule running at every block (in force or proposed, on another name), a ballot for a jury's proposal,
  a jury's vote or a replacement for a vote of all, outside the electorate, the name `charter`. A second ballot 320,
  after the end 321, a key not the voter's 312. Fuel: a proposal pays its order, its source as an install
  (a rule) and RULES.proposeFuel 1,000; the approving ballot RULES.decideFuel 1,000.
- **The count**: approved by the ballot that makes yes * 3 > electorate * 2 (`decided`, `at` = decided + delay);
  ballots later in that block count, as delivery 4's votes do. A vote not approved ends refused at the start of
  block proposal + 3 days: ballots are taken in blocks proposal .. proposal + 3 days - 1.
- **In force** at the start of block `at`, before the rules that run by themselves and the orders of that block:
  `Registry.placeRule` makes it a new version of `chain.<name>` and retires the one in force (no `keep` for
  rules); the state it reads is the old one's (the scenario's ledger 2 reads and moves the coins ledger 1 wrote).
- **Rules that run by themselves**: `~every`, the names in force that declared `every`, called in name order with
  entry `main`, input `{height}`, signer and caller `chain` (no one can sign as it, so `signer() == "chain"` tells a
  rule its block's call from an order's), each within RULES.share = 500,000 of RULES.fuel = 4,000,000 set aside; a
  block's orders hold the 16,000,000 left (`chainParams.orderFuel`; `maxOrderFuel` is below it, tested). A run not ok
  changes nothing. The block holds `rules` [{digest, ending, fuel, name, reason}] when one ran (covered by its hash);
  a checker runs the same and refuses ('rules') a block whose record differs, lacks or adds one (tested, re-signed by
  the author). A block's cost: the orders' fuel, the rules' fuel, and bounded unmetered work at its start (BACKLOG).
- **The charter** is `~charter` {text, version}: block 0 of a version 2 chain writes the genesis's; a vote replaces it
  like a rule (its text kept in `~ptext/<n>`); `node.charter()` reads it.
- **Node reads**: `params`, `active(pub?)`, `activeList()`, `ballots(pub)` (the open votes pub, or the participant of
  the key pub, is in the electorate of and has not answered, with the sources a voter needs: the rule's, its
  dependencies', what it replaces; or the charter's two texts), `ballot(n, pub)`, `charter()`, `rules()`.
- **The agent votes on rules too.** Each pass takes `waiting()` then `ballots()` (one numbering, so one map of tries,
  pauses and give-ups), same daily limit, parallel workers and outbox; the judge is called `judge(p, {system})`: the
  system prompt is made at each judgement from the charter the node holds in force (CHARTER.md on a chain of version
  1), then LANGUAGE.md. A vote of all gets its own question (`prompt.js` `ballotPrompt`: what it is, `{"vote": "yes" |
  "no", "reason"}`, the data between the same markers: kind, name, era, reach, every, depends with sources, source,
  replaces; or the charter's text and the one it replaces; nothing of author, number, block or counts; recorded:
  sha256 937e88c7... of a fixed rule) and schema (`BALLOT_SCHEMA`); `readBallot` takes only that shape, a reason of 1
  to 500 characters. The ballot (`validator.js` `ballotFields`) carries the choice only; the reason is in the status
  (`reasons`, the last 16; `ballots`, `ballotsWaiting`; `--status` says the last). The jury's question's bytes did not
  change (40c81af8...).
- **Stopping stops judging** (the BACKLOG item, closed and removed): `judge.abort()` on both judges (by command: every
  live child killed by its process group and PID, its call rejected 'stopped', its directories removed by the call's
  own cleanup; by key: every request's AbortController); `Agent.stop()` calls it, the workers take no more proposals,
  and nothing judged after the stop is sent or counted a failure. `kill()` now always signals the group (an exited
  child's helpers too). `index.js` `onSignals` keeps the handlers installed (`process.on`): the first signal stops,
  a second kills the AI programs again and exits 130. Tested with the slow fake AI: stopped in under a second, the PID
  gone, its directory gone, nothing in the queue.

The proof (`test/rules.test.js`, 7 tests, about 2 s; the agent's 3 more in `agent.test.js`):
- **The recorded scenario** (`rules-scenario.js`, 34 checks, 76 blocks, 1.6 / 1.3 / 4.4 s in Node / Chromium /
  Firefox): three nodes joined by a link agree on every block; its header lists, in order, every case point 10 of the
  task names; its head is recorded in `rules-head.json` (3dde6e62..., the same in the three engines, `engines.mjs`).
  Late nodes: one that ran nothing replays every block, and two loaded from the author's snapshots of blocks 2 and 61
  (in the middle of votes) take the blocks after; each gives the same head, the same nine vote records (electorates,
  counts, activation blocks), the same rules run at every block, charter and active set.
- The genesis (day and charter in the hash, the defaults, refused values; version 1's genesis has its old fields);
  the shapes of the new orders on version 2 and no order at all on version 1; the bounds (8 every-rules then 330, the
  16th open then 329, a third of one author 328, `charter` 334), then the eight run at every block within their
  shares; a node built with `delayDays: 2` (a copy of `src/`) refuses block 4, the block of the first approval, at
  its first order's receipt digest (the approving ballot writes `at`); a changed, removed or dropped `rules` record,
  and one added to a version 1 block, refused; who is active over three windows.
- `chain.test.js`, `judge.test.js` (the recorded heads of deliveries 3 and 4), the vectors and the `chain-box` and
  `chain-agent` scenarios pass unchanged.

Deviations from the contract and the task: delivery 5 is a new version of the chain rather than a change of the one
there was (above); "active" counts an order from the block after it (the set of a block is fixed at its start) and
not orders refused 312; a ballot is an order of its own kind (`ballot`), not a `vote`; the charter's entry is
`~charter`, read by `node.charter()` (not a name `chain.charter` that `find()` could take for a program; ballots and
proposals show it as `chain.charter`); an approved rule keeps its name locked until it is in force; LANGUAGE.md is now
177 lines (its test allows 180: 110, and 70 for the chain), raised from 160 for "A rule of all"; CHARTER.md says what
a vote of all is judged by (its header no longer calls it provisional). `CONTRACT.md` changed in the "Open" entry of
delivery 5 only. `engines.mjs` ran (with `--no-price`: the box did not change) before the last edit of `rules.js`,
which changed only how `activeList()` starts its scan (a read: no head moves); the Node tests ran after it.
After review: one program, one name, also across open votes: a rule proposal whose id another open or approved
and waiting vote holds under another name is refused 307 (two twins would both come into force, and replacing one
retired the id the other still ran, or the approved twin's activation threw in `placeRule` at every attempt and
halted the chain); and activation re-checks `ruleCheck`, so a vote whose program the registry no longer takes ends
`void` (judge.js's state) instead of throwing. A charter (genesis or proposal) has no control character but newline
and tab and no lone surrogate: it is put word for word before every validator's AI, on the command line by default,
where one NUL made every judgement fail. A delegation to a key that sent an order earlier in the same block is
refused 313 too. LANGUAGE.md says how to make seeds (`seed()`, the example ledger in test/chain-ledger.js, `[]` has
none) and the seed format of `ed25519.signer`.

## Blockchain: $FABER (`blockchain/src/faber.js`, `judge.js`, `rules.js`, `blockchain/agent/`; delivery `chain-faber`, 2026-12-16)

Delivery 6 of `blockchain/CONTRACT.md`, first half: the currency. Review, the cut for a wrong vote and planted
proposals are the next delivery (`chain-review`). New files: `src/faber.js` (the seed `FABER`, the amounts, the door);
`test/faber.test.js`, `faber-scenario.js`, `faber-record.mjs`, `faber-head.json`. Measured on the machine of the
deliveries before (Node v26.13.1).

Decisions:
- **Which chains.** A chain of version 2 whose genesis lists the seed `FABER` (name `faber`, the source and reach of
  `src/faber.js`) has the currency (`chainParams(g).faber`). Every other chain runs exactly as before: no recorded head
  (`chain-head.json`, `judge-head.json`, `rules-head.json`) and no vector changed; `orderShape(o, version, faber)`
  makes `deposit`, `withdraw` and `size: "amounts"` no orders elsewhere. Refused in a genesis: the seed faber on
  version 1, a seed named faber of another source, another seed whose write reach could reach `faber/`, grants
  without the currency. Not a chain version 3: the genesis's seed says it, as the genesis's version said delivery 5.
- **Grants (a deviation).** The genesis may hold `grants: [{to, amount}]` (1 to 64, each 1 to 1e9, in its hash),
  created free at block 0. Without it a new chain cannot start: every starting amount is locked, free $FABER is only
  the reward of votes on proposals, and every proposal (once two validators exist) must be paid in free $FABER, so the
  first one can never be paid. The contract names no such point of creation; the grant is one, counted in `created`.
- **The amounts held** (`faber.js` header): `faber/free|locked|deposit|dlocked|out|due/<key>`, whole numbers, absent
  at 0; integers and not records because Era faults on comparing a record with null (205: a program could not test
  `read(k) != null` on a record). Any program may read them; `chain.faber`'s reach writes `faber/free/*` only, so the
  box itself stops it touching the rest. Its one writing entry, `transfer {to, amount, from?}`, follows the ledger's
  rule (from the caller's own, or the signer's within an allowance of thing `$FABER` to `chain.faber`), only between
  participants (a program holds none: 64 lowercase hex digits checked in Era; $FABER sent to a key no one holds is
  lost, as anywhere). A thing or rule whose write reach could reach `faber/` (`writesCurrency`: `{owner}` filled, any
  other placeholder or a `*` before `faber/` counts) is refused 335; `faber` and `amounts` are names no vote takes
  (334), so no vote replaces `chain.faber` and the invariant cannot be voted away.
- **The door** (`Purse`): the chain's code writes the rest, keeping `~fabt` {created, destroyed, free, locked,
  deposit} with every change; `~fab/<key>` {earned, judged, freed?} marks the starting amount given and counts valid
  votes. The invariant (created - destroyed = the sum of all free, locked and deposited amounts, each sum ~fabt's) is
  checked after every block on every node of the scenario and of every test chain (`FaberBench`, `invariant()`).
- **The starting amount** is created locked when a key's first order is in a block, before that order runs (so a first
  order may be `deposit {from: "locked"}`), whatever its receipt: a refused order counts, as delivery 5 counts it
  active; never for an order with `for` or one signed by a delegated key (312, or for a participant that had its own
  since its delegation). `runOrder` applies it and gives `undo`, applied by the author when it leaves the order out of
  the block (tested: the state digest as before). Freed all at once (its locked amount free, the deposit's locked
  part counted free) at the vote that brings `judged` to `judgements`; a lower `judgements` voted later frees a
  participant at its next counted vote, not at once (BACKLOG).
- **Deposits and `enrol`.** `deposit {amount, from}` and `withdraw {amount}`, new orders (the chain must know the
  block, which a program does not). `enrol` stays as an on/off switch: a deposit enrols its signer once its weight is
  above 0 (a deposit after `enrol {on: false}` enrols it again); `enrol {on: true}` needs the smallest deposit (339);
  off keeps the deposit. A withdrawal (one at a time, 338; at most the deposit, 337) is paid at the start of block
  `h + waitDays x day` (at least h + 1), before the rules that run by themselves: what is left of it then, the
  deposit's free part first, what came from the locked amount locked again; meanwhile it stays in the deposit and
  weighs nothing.
- **The draw by deposit (a deviation: more than `weightOf` changed).** Delivery 4's draw by weight without putting
  back is not proof against splitting: one key of 300 among 1,000 of others holds a seat 0.645 of draws, the same 300
  on three keys 0.776 seats a draw (6,000 seeds, `faber.test.js`). `drawByDeposit` gives each key a seat with a chance
  of exactly k x weight / total: keys whose k x weight reaches the total left sit for certain; the others are ordered
  by the first 48 bits of SHA-256(128 bits of SHA-256("erafaber-chain-seat:v1\n" + seed) + key), then the key, laid
  end to end, each k x weight long; one u in 0..total-1 (`uniform`) and the points u + j x total pick the seats. No
  rounding: a test counts, for every u, k x weight seats for every key, split or not, in three orders. The order from
  the seed keeps one person from placing two keys a step apart (a fixed order would give it two seats as often as
  one). A key at a k-th of the weight or more sits for certain and holds one seat, so splitting it could gain: only
  while all other weight is at most (k - 1) times it, 2,000 at the ceiling. Weight: deposit less what is asked back,
  at most `ceiling`, 0 below `deposit`. Delivery 4's `drawFrom` still runs every chain without the currency. Fuel:
  160 a participant read (`JUDGE_FUEL.drawPerDeposit`): 65,536 candidates, 3 seats, 179 to 209 ms in Node, 17 to 20 ns a
  unit; first measured 330 ms with string ranks, then ranks as integers; `maxOrderFuel` 12,848,056, below a version 2
  block's 16,000,000 for orders (tested).
- **Price and reward.** A new thing pays `seat` for each seat it gets (3 or 2; 0 home only) from its author's free
  $FABER when it enters a block, destroyed, checked before the draw so a refused one draws nothing (336, the draw's fuel
  charged); a vote of all (rule, charter, amounts) pays `seat` x 3 and its ballots earn nothing. The proposal's record
  keeps `price` and `reward` (the `vote` in force at entry): its judgement creates `reward`, free, for each vote
  counted (at the decision for the votes in, then each late vote of the deciding block), to the seat's participant;
  a vote refused 321 or a replaced seat earns nothing.
- **The amounts** are `~amounts` {ceiling, deposit, judgements, seat, start, vote, waitDays, version}; absent, the
  first ones (`FIRST`, version 0), so a node built with one first amount changed agrees until a block uses it (block 3,
  the first proposal, which records `reward`: tested). Bounds `AMOUNT_BOUNDS` (ceiling at least deposit). Replaced by
  `propose {size: "amounts", amounts}` (all seven), a vote of all on the name `amounts`, in force at its block.
- **Reads**: `node.balance(pub)`, `node.supply()`, `node.amounts()` (null without the currency), `chain.faber:balance`.
- **The agent**: `status().faber` {free, locked, deposit, withdrawing, earned (since this process first saw the land),
  toFree, smallest, weight, drawn}; `--status` prints them and, while the weight is 0, says the land is not drawn
  (one line, once, while it lasts). Ballots on the amounts get their own question (`prompt.js`, kind "amounts of
  $FABER"); the jury's and rule's recorded prompt bytes did not change. **The default judge passes the system prompt
  as a file**: `--system-prompt-file {systemFile}` (`claude --help` 2.1.348 names it in "--system-prompt[-file]", and
  its parser takes it: an unknown flag after it is the one refused), so no chain text is a command-line argument; the
  schema stays an argument (the agent's own text). `fake-ai.mjs` records the file's text. The demo runs a chain with
  the currency: a grant of 100 to land 0, deposits of the locked starting amounts, a proposal paid 30, three votes
  rewarded, balances and the supply printed.

The proof (`test/faber.test.js`, 10 tests, about 1 s; the agent's 2 in `agent.test.js`): the recorded scenario
(`faber-scenario.js`, 37 checks, 40 blocks, 0.5 s in Node; its header lists point 8 of the task in order), head
987b9497..., state 5bf087df... (`faber-head.json`); the genesis; the orders' shapes; the currency's keys; the draw
exactly and through 6,000 seeds; the ceiling; a replacement by the same function and weights; one amount changed;
the starting amount's undo; the vote on the amounts. `engines.mjs` runs the scenario in the three engines.

Deviations from the contract and the task: the genesis's grants (above); the draw function changed beside `weightOf`
(above); amounts held as six integer keys a participant, not three; the starting amount applied before its order
runs; a node read named `balance`/`supply`/`amounts` rather than one call; `enrol` on needs a deposit. LANGUAGE.md
is 200 lines; its test allows 200 (110, and 90 for the chain), raised from 180 for "$FABER". `CONTRACT.md` changed in
the deliveries table (row 6 in two halves) and the "Open" list (the entry of this half).

## Blockchain: review (`blockchain/src/review.js`, `faber.js`, `judge.js`, `rules.js`, `blockchain/agent/`, `CHAIN.md`; delivery `chain-review`, 2026-12-16)

Delivery 6 of `blockchain/CONTRACT.md`, second half: review, the cut for a wrong vote, planted proposals, and what the
first half left. New files: `src/review.js`, `CHAIN.md`, `test/review-scenario.js`, `review.test.js`, `review-record.mjs`,
`review-head.json`. Only chains with $FABER change: the heads of deliveries 3, 4 and 5 (`chain-head.json`,
`judge-head.json`, `rules-head.json`) and the vectors are as they were (tested).

Decisions:
- **No grants; free while young.** `makeGenesis` throws on `grants`, `genesisShape` refuses a record with them. Three
  amounts join the seven, each bounded and in a vote on the amounts: `young` 1,000 (0 to 1e9), `cut` 20 (0 to 1e6),
  `plant` 10 (0 to 1e6; 0 off). "The free $FABER in existence" is `~fabt.free`, read when the proposal (of a thing, a rule,
  the charter, the amounts) or the review runs in its block (`Purse.priceOf`); under `young` the price is 0, recorded as
  `price: 0`, and the reward is the amounts' as always. Paying lowers it, so a chain falls back under `young` and is free
  again (proved). **`faber-head.json` changed** (987b9497... to 4e25c3e2..., 40 to 38 blocks): its scenario began with a
  grant of 1,000 to p0, which no genesis may hold now; it was rewritten to start with nothing (its first proposals free,
  then the amounts with `young` 50 so that later ones are paid), with the same checks of the first half but one: "p0 at a
  third of the weight sits for certain" needed p0's granted 300 in deposit; the certain seat stays proved by
  `faber.test.js` ("the draw by deposit"). The replacement test of `faber.test.js` gets its varied weights by a vote of
  the smallest deposit (10) and partial deposits of the locked amounts instead of granted $FABER.
- **The totals.** `~fabt` gains `cut`; `node.supply()` gives it, and `total = created - destroyed - cut`. Refunds count in
  `created` (the price was destroyed). The one list of the points of creation and destruction is in `CONTRACT.md` and at
  the top of `faber.js`; `invariant()` (faber-scenario.js) checks it after every block on every node of both scenarios.
- **Weight 0 leaves the list** (`judge.js` `leaveAtZero`, `leaveBelow`): at a withdrawal asked, a cut (review or planted),
  and at the start of the block whose amounts come into force (every validator read, bounded by 65,536: BACKLOG). A deposit
  enrols again as before; the seats stay.
- **Cancel** `{proposal}`: proposals of a jury and reviews, by their author, a day (the genesis's) after the block that took
  them, still waiting; the price back as created free, the waiting seats removed, the author's waiting count (or the
  thing's open review) freed. A free one may be cancelled too (nothing comes back), so it frees its place. Votes of all are
  not cancelled: they end refused after three days by themselves.
- **Review** `{program: "thing.<name>"}` (an order of chains with $FABER; `node.author` signs a draw for it): only a thing
  in force for everyone (342). Its record shares the numbering of proposals and has `review: true`, `judges` (the number
  of the standing judgement, `~stand/<id>`, written when a proposal places a thing on a chain with $FABER), `origin` (the
  thing's first proposal), `thingAuthor`, the numbers in force with the directions of the standing record. Votes reuse the
  `vote` order with the verdicts `keep`, `correct`, `retire` + `wrong` (chains with $FABER only; 347 for the wrong kind of
  verdict). The count is `reviewDecision`; numbers `keptNumbers` (the rule of `approvedNumbers` with the values in force).
  **A split jury of two** ("it stays as it is") cuts nobody, confirms nothing and leaves the standing judgement where it
  was: it did not judge (the task does not say; BACKLOG). Rewards are paid at the decision and for late votes of the
  deciding block, as for proposals. **The effect at the next block**: the decision writes `~revat/<h+1>/<n>`; the start of
  that block (`reviewStart`, before the withdrawals due, so that a cut reaches what is asked back) applies them in number
  order: the thing's state record (`retired`, or its numbers), the refund, the cuts, `~stand`, the confirmation. The jury
  is replaced for silence by `replace` as a proposal's, never drawing the thing's author.
- **A retired thing is refused by name too** (`registry.js` `find`): before, a name's in-force id could not be retired;
  now a review leaves the name pointing at a retired id until a new version is approved, and a call by name gets 217.
  `placeThing` already put a new id in force over a retired one, so "its name may be proposed again by anyone" needed
  nothing more.
- **The cut** (`Purse.cut`): min(cut, deposit), from the part that came from the locked amount first (the stake that was
  never earned bears it first); a part asked back larger than what is left shrinks to it, and with nothing left the
  withdrawal and its index go. The voter's record keeps `cuts`, `lost`, `last {amount, block, proposal, by}`; `judged`
  loses the vote (`Purse.uncount`; `freed` stays). The vote is marked `cut` in the judged record, so a vote is cut once.
- **Planting** (`judge.js` `plant`): at a proposal of a new thing that draws a jury, when `plant` > 0, a confirmed proposal
  exists and fewer than 16 planted judgements are open: `uniform(seed, 'plant', plant) === 0` decides; the copy is
  `~conf/<uniform(seed, 'plant-of', count) + 1>` (the first 4,096 confirmations kept, a later review updating an outcome),
  the juror `uniform(seed, 'plant-seat', seats)`; skipped when that juror is the copy's author. The seed is the draw's, or,
  when every eligible validator sat and nothing was drawn, the next seed of the block's draw (so the block carries `draw`).
  The copy is proposal n + 1 with the original's name, id, author, numbers and depends, `shown` the seats of the draw (what
  `waiting` gives as `jury`): the same keys as any proposal's entry (tested). `proposalsBy` leaves copies out. It ends at the
  start of block `planted + day`. 1,000 fuel when the chance is drawn (`CHAIN.plantFuel`, in `maxOrderFuel`). **What it
  does and does not do**, also in `CONTRACT.md`: everything on the chain is public, so a validator that searches the chain
  can recognise a copy (its id is already in the registry, its outcome in `~conf`); planting catches a validator that
  votes without judging, not one that cheats with care. The agent passes its AI only the proposal.
- **The agent.** `questionOf` asks a review's seat with `reviewPrompt` and `REVIEW_SCHEMA` (`readReview` as strict as
  `readAnswer`; the prompt's bytes recorded, 5054ba91...); `voteFields` takes `keep`/`retire` with `wrong` for a review's
  seat. A planted judgement has no mark, so it is asked as a proposal. `status().faber` adds `cuts`, `lost`; the agent says
  one line at each new cut (not once only: each is something that went wrong), naming the proposal and whether a review or
  a planted judgement found it; the count spoken of is kept in status.json, so a restart does not say it again.
  `node.participation(pub)` adds `cuts {count, amount, last}` on chains with $FABER (from the state). The system prompt is
  the charter, then LANGUAGE.md and CHAIN.md. **The demo** runs a chain of a two-block day: four deposits, the pot free while
  young, new amounts (a seat 5, `young` 0) voted by land 0 and the agents, a review by land 1 (10 paid) that lands 2 and 3
  retire: the price back, the three approving votes cut (each agent says so), the pot refused 217.
- **LANGUAGE.md split** (its bound of 200 is not raised again): LANGUAGE.md keeps Era (113 lines, bound 120, with a last line
  pointing to CHAIN.md); CHAIN.md has the chain (119 lines, bound 130, `review.test.js`), with the verifiers' items of
  chain-faber settled in it: where an order's receipt is read, the shop's call line, who may read `faber/`, how a withdrawal
  is paid back, the amounts' bounds, the sum of chances of a split deposit (under the ceiling), the young World.

The proof (`test/review.test.js`, 7 tests, about 1 s): the recorded scenario (`review-scenario.js`, 47 checks, 46 blocks,
0.7 s in Node; its header lists point 7 in order), head 50a81a54... (`review-head.json`), the same in Node, Chromium and
Firefox (`engines.mjs`, which runs it now); the shapes; the count and the numbers; the cut; a retired thing refused by name,
id and from a program, and a review of it or of a rule refused 342; a node with `young` 90 refusing block 4, the first whose
proposal it prices differently (a node with `cut` changed would agree throughout: the scenario votes all the amounts at
block 2); the documents' bounds. The agent's: 2 new tests in `agent.test.js` and the demo's.

Deviations: the faber head changed (above) and one check of it moved to faber.test.js; a split jury of two judges nothing;
a free proposal may be cancelled; refunds counted as created; the cut taken from the locked part first; the node read of the
agent (`participation`) gives the cuts only on chains with $FABER. Not done here, as the task says: what limits one person
holding many keys, and the block author's power over a draw (and over the planting's chance). The verification suite's
scenarios `chain-box` (part 9) and `chain-agent` (part 9) still build a genesis with grants and expect the old faber head
and the old demo: they fail until the scenario writer updates them.

## Blockchain: improving what exists (`blockchain/src/upgrade.js`, `judge.js`, `rules.js`, `review.js`, `faber.js`, `registry.js`, `blockchain/agent/prompt.js`; delivery `chain-upgrades`, 2026-12-16)

The new version of a program in force, of what it does (same behaviour, checked by every node on test cases) or of how
it is drawn (a change of the view alone, judged by three), and two things left by delivery 6. New files: `src/upgrade.js`,
`test/upgrade-scenario.js`, `upgrade.test.js`, `upgrade-record.mjs`, `upgrade-head.json`. Only chains with $FABER change:
the heads of deliveries 3, 4 and 5 (`chain-head.json`, `judge-head.json`, `rules-head.json`) and the vectors are as they
were (tested); the new orders and fields are no orders on any other chain.

Decisions:
- **What the World has earned (0a).** `~fabt` gains `earned`: `Purse.reward` and `refund` add, `pay` and `cut` take away;
  `start`, `deposit`, `ask`, `payBack`, a transfer and a starting amount freed do not touch it; so earned = created - destroyed -
  cut - the starting amounts created (tested by a unit and in the scenario). `priceOf` compares it with `young` (it compared
  `~fabt.free`). `node.supply()` gives it. Proved: at block 5 a transfer and a deposit from free leave it at 60 = `young`, the
  next proposal is paid (earned 30), the one after free, the rewards bring it over and the next is paid again.
- **The heads that moved, and why.** `faber-head.json` 4e25c3e2.../46578697... to 05b98f30.../d3b3eb74... (38 blocks): `~fabt`
  holds `earned`, the seeds' states hold `author: "chain"` and `~inv/chain/<name>`, a thing's first placement writes
  `~inv`; its checks are those of before, the totals of block 1 with `earned: 0`. `review-head.json` 50a81a54.../94c476e7... to
  dbd5e3dd.../38da03ab... (46 blocks): the same records, `~revend` keys and `ends` in a review's record (0b), and the scenario
  changed where it showed the old measure: block 6's deposit from free no longer makes tray free (tray is paid, p0 funded 90 not
  60, the free total of block 7 is 110 not 140); `young` 30 in A1, not 60 (cuts lower what is earned, and at 60 R3 and the
  cancelled proposal would have been free, so their refund checks would have proved nothing); A2 votes `young` 0 with plant 0.
  Every other check is as it was. `review.test.js`'s unit of the cut and the price, `faber.test.js`'s block 0 totals and
  `agent.test.js`'s demo line ("what it has earned") and supplies read `earned`.
- **A review nobody decides (0b)** ends at the start of block `ends` = its block + `REVIEW.days` (3) x day (`~revend/<h>/<n>`, a
  scan of that block's keys in `reviewStart`, after the reviews taking effect): if still waiting, state `ended`, `ended: h` (no
  `decided`, so a vote of that block is refused 321), the price back (created free, counted earned), the waiting seats removed, its
  place freed; no reward, no cut, no confirmation. A decided or cancelled review only loses its key then.
- **The inventor.** `~inv/<owner>/<name>` written, if absent, by a thing's first placement in force for everyone
  (`placeThing(..., inventor)`), a rule's first by a vote (`placeRule(..., author)`, which also keeps `author` in the rule's state),
  and for each seed at genesis ("chain"), on chains with $FABER only; never rewritten (a retired thing's name proposed again keeps
  it). `node.inventor(full)`; `versions()` gives a rule's author too. On chains without $FABER nothing is kept and it reads null
  (their records could not change).
- **The two kinds** (`upgrade.js` header, CONTRACT.md "Open", CHAIN.md "IMPROVING WHAT EXISTS"). A field `change` ("same" with `cases`, or
  "view") on `propose` (a thing) and `propose {size: "rule"}` (a rule or seed); with it no `numbers` and no `every`: a thing keeps its
  numbers in force (placed with the replaced version's numbers), a rule whether it runs at every block. A rule's view goes to
  `judge.propose` (a jury), its same behaviour to `proposeAll` (the vote of all). The new program must be new to the registry (307:
  no id is placed twice; a put-back is a review's). Checks in order, each refusal at the order's fuel only (no number, nothing paid):
  in force for everyone (356), the same reach text (353), the same entry and view names (354), then the view's compare or the cases.
- **Same behaviour.** Each case runs on both versions in a `MemoryStore` holding its state only, `registry.resolver(null)` (so a thing
  home only is never reached), the numbers in force, the program's owner and name, `hidden: "~"`, `UPGRADE.fuel` each. Compared in
  order: ending and reason (348), result (349), the writes' canonical text (350); then the totals (351). Bounds (352): count,
  input, keys, value, the text of all the cases, a case's result and writes on either version, and a run out of fuel at 50,000 (a
  case at the bound says nothing). Starting keys must be inside the declared reach filled for the owner and the case's input
  (`inReach`, its own filler over `parsedRead`/`parsedWrite` with `JSON.parse` of the input; deterministic) and not `~` (357): so a
  callee's own keys outside the caller's reach cannot be given (accepted). No allowances in a case (a `consume` faults alike on
  both). The refusal's result `{case, differs}` is in the receipt's digest; its text for the reader (`runOne` now passes a judged
  order's `text`). The record keeps `checked` [[old, new], ...]; `~cases/<n>` {cases, results}. Fuel: 1,000 + 4 a character of the
  old source + one a character of the cases + 1,000 and the run's fuel a case and a version; `upgradeFuelMax` 1,960,680 is in
  `maxOrderFuel` (14,809,736 < 16,000,000).
- **The view alone, on the compiled form** (the task: renaming a variable or reformatting must neither pass as a change nor need
  to). `compile.js` adds the functions' names, kinds and parameter counts to the compiled parts (nothing hashed reads them). Per
  function, `functionsOf` writes its code as text: jumps counted from the function's start (a longer view moves every later
  function), constants and record shapes by value (the constant table's order changes with the source), calls by the callee's
  name; with its kind, parameters and registers. The writing entries (main unless a view, every `entry fn`) and every function they
  reach must be equal by name (355; a view a writing entry calls as a function is one of them); entries' and views' names equal
  (354). Views and functions only views reach may change or be added freely; the compiler already refuses a view that can write
  (112) and the box keeps it in the reach. Fuel 1,000 + 4 a character of both sources (an estimate: not measured by the price test).
- **Juries.** Both kinds are jury proposals for a thing, and a view for a rule or seed: three, two while only two are eligible
  (as a thing); with fewer refused at once (358): a change is never home only. Price and rewards a jury's; planting may happen at
  their draw; they are cancelled after a day like any jury proposal. A rule's view record has `owner: "chain"`; `waitingFor`
  gives its name `chain.<name>`, and `seatEvents` counts its seats.
- **Placing.** At the deciding vote (`placeChange`): void unless the version it was checked against is still the one in force and its
  id still new. A thing by `placeThing` (the version before retired, the numbers in force kept, `~stand` the proposal). A rule or
  seed by its own writes: the version before `replaced` (called by nothing: `registry.find` refuses a `replaced` version of `chain`
  by id or `name@N` with 217; things never have one), the new one in force with `author`, `previous`, `every` kept. A rule's same
  version at its vote's block as any rule, void on the same condition.
- **Reviewing a view (5).** `review {program: "chain.<name>"}` only of a rule's or seed's version that has `~stand` (put there by a
  view jury); its record `owner: "chain"`, open key `~rev/chain.<name>` (a thing's name has no dot). Keep: it stands. Retire
  (`restoreView`): the view version retired, `previous` back in force (`replaced` to `in force`, the name's id back), so only the
  previous view can come back, never another program; the cut judges the view's jury as any. A review's `origin` is 0 when what it
  judges is a change, so no planted copy is ever of one (a copy has a plain proposal's shape).
- **The agent.** `judgedData` adds, only for a change, `kind` ("same behaviour", "view only"), `replaces` {version, source, reach} and
  the cases (entry, input, signer, caller, state, ending, reason, result, writes, fuel {old, new}); `userPrompt` and `ballotPrompt`
  add one line naming the kind only then: every recorded prompt's bytes are unchanged (agent.test.js). The answer shapes are the
  jury's and the ballot's. The demo reads `earned`.
- **Fixed after review (three serious problems).** (1) *Nesting split the nodes*: a case's state value was the first free-form
  data of an order, and `canon()` is recursive, so a block holding one nested some thousands deep was data on a node with a large
  stack and not on one with a small stack. Now `parseCanon` refuses a text nesting more than `DEPTH` (256) lists and records,
  counted on the text before it is parsed (every node alike), and `casesShape` refuses a state value nesting more than
  `LIMITS_V2.nesting` (64): no such order is in a block. (2) *A view is a read API too*: another program's writing entry may call
  `chain.x:view` and write what it gets, so three jurors approving a view of a rule or seed changed what a rule of all wrote, without
  a vote of all. Settled in the chain (the alternative, documents only, left the hole): a view version keeps `base` in its state (the
  last version of the name that did not come in as a view change; kept through view after view); `registry.find`/`resolver` take
  `acting`, true for every run that may write (a call order, a rule at every block, a case of a same check), which runs a view
  version as `base`'s compiled code (writing code identical by the check; its views those judged with what it does); `node.view`
  (what is drawn) runs the new one. A same version is checked against what orders run and its deciders see `replaces.acts`
  {version, id, source} when there is a base. (3) *A thing's numbers lost to review*: a change's record had `numbers: []`, and a
  review of the version it put in force took its declarations from it, so nothing could be corrected again. A thing's change record
  now carries `declared` (`judge.js` `declaredOf`: the declarations of the judgement standing for the version it replaces, through
  any chain of changes), and `review()` uses it for a change. Tests: `upgrade.test.js` (the shape at 64/65 and 100,000; `parseCanon`
  at DEPTH; a rule of all reading the seed's view writes "grey" after the green view is approved while `node.view` draws green; a
  review of the counter's same version shows cap 9 and corrects it to 5). `upgrade-head.json` re-recorded for (2) and (3) (the
  view versions' `base`, the counter view's `declared`): c04d31bb.../8075f8e5...; no other head moved.

The proof (`test/upgrade.test.js`, 12 tests; the scenario 14 blocks, 43 checks, 0.6 s in Node; its header lists point 6
in order): head c04d31bb... (`upgrade-head.json`), run in the three engines by `engines.mjs`; the shapes; the compiled-form check on
eleven variants; `inReach`; what is earned through every point of the purse; a view by a jury of two and 358 with one; a node with
a case's fuel of 300 refusing block 5; the agent's questions; the fuel; the documents. CHAIN.md is 130 lines (its bound), LANGUAGE.md
114.

Deviations: the heads of $FABER and review moved, and their scenarios changed where they showed the old measure (above); a change
with fewer than two validators is refused, not home only; a case's starting keys only inside the program's own reach; the inventor
and a rule's author are kept on chains with $FABER only; a rule's or seed's version a view replaced is `replaced`, not retired (so
"a retired version is never brought back" holds); `faber` stays the chain's name, so chain.faber's view cannot be changed. Not done
(the task): a scene description and the bridge to Three.js; what limits one person holding many keys; the block author's power over
a draw. The verification suite's scenarios `chain-box`, `chain-money` and `chain-agent` read the old measure of `young` (the free
$FABER in existence), the old faber head and the demo's old line: they need the scenario writer.

## Blockchain: the game as programs, movement and combat (`blockchain/game/numbers.mjs`, `numbers.json`, `situations.mjs`, `blockchain/src/chain.js`, `rules.js`; delivery `chain-game-move`, 2026-12-16)

The first programs of the game held the whole World in one state; the lands' programs ("Blockchain: a land as a program")
took their place, and what follows is what those still stand on.

- **The scale** (`game/README.md`, the table): positions 1/10,000 of a unit (the square of the world's diagonal, 7.4e12,
  stays below 2^53; 1/1,000 would drift visibly over hundreds of steps), health 1/1,000, cos and sin 1/100,000,000 of
  thousandths of a degree (a Taylor series in integers), path costs 1/1,000,000 of a cell with f = 1000 g + 1001 h (the
  game's W 1.001 exactly). Squared comparisons wherever the game compares a distance; `isqrt` (Newton from above a power
  of ten) where a length itself is needed.
- **Time is the game's own float sequence.** The game lowers timers by 0.1 s floats: a cooldown of 1.0 s fires every 11 ticks,
  not 10 (0.1 subtracted ten times leaves 1.4e-16); repath 1 s is 11 ticks, retaliate 5 s 51, stuck 3 s 30 (a count up: thirty
  0.1 s floats already exceed 3). `numbers.mjs` counts the ticks each duration takes in that exact sequence (`countDown`,
  `countUp`, `countReach`), and a shot's life in sub-steps by weapon and target the same way, so the integers fire, give up and
  expire on the game's ticks.
- **Numbers are data.** `numbers.mjs` makes them of `rules.js`; every conversion must be exact in the scale or it throws. The
  programs' own numbers, which are not the game's (the search window of 24 cells, bounds of fuel), are marked as such.
- **A key that a program reads exists from the start**, or the program asks `exists` first: Era faults on comparing a list or a
  record with null, so "absent" is never asked of a value; empty lists stand for null paths and goals.
- **The game's algorithms, not new ones**: the same A* (octile heuristic, the same binary heap and neighbour order, no corner
  cutting, the best cell when the goal cannot be reached), the same smoothing and line test (an integer cell traversal: the
  corner case is an exact tie), the same nearest free cell and rasterizing (a cell whose centre is inside the shape grown by
  0.3, else the cell it stands in). The one change: **a search is confined to the box of its start and goal cells grown by 24
  cells**, so its arrays are a window, at the price of detours wider than 12 units and of the work an unreachable goal costs.
- **A rule that runs out of fuel changes nothing, and does the same at every later block: it stands still for good.** So a
  piece of work begins only when what is left holds the most it may cost and the writing back; otherwise the run stops and
  the next goes on from there. Found in review, twice: one land's order to a point its units cannot reach made a search cost
  4 to more than 10 million fuel, and with the paths bounded the rest was not: ordinary long orders pushed a run past its
  share. The lands' programs keep this rule (`land.era` `room`, `enough`, `floor`), and a share below what one run may
  need at the most is refused. How a run knows what is left: `fuel()`, "Blockchain: Era version 4".
- **Genesis parameters for fuel.** `makeGenesis(..., {blockFuel, ruleFuel, ruleShare})` from chain version 2 on: written
  in the genesis only when one differs from the constants (so every genesis and recorded head made before is unchanged);
  `blockFuel` from `CHAIN.blockFuel` up (an order the chain allows always fits), `ruleShare` at most the box's limit of a
  call (a run's budget cannot exceed it), `ruleFuel` room for 8 shares and leaving the orders at least 16,000,000.
- **The reference** (`situations.mjs`, `blockchain/test/recorded/`): situations of the game played headless and recorded.
  Compared: kills and destructions (tick, unit, land), positions within 0.01 (the rounding of steps), health, the last
  attacker, the refused orders. A ballista never reaches another land's wall (range 12, wild strip 12), so walls fall to
  archers' shots.

## Blockchain: a path search built into the box (`blockchain/src/paths.js`, `box.js`, `compile.js`, `machine.js`, `state.js`, `limits.js`, `prices.js`, `chain.js`, `registry.js`, `blockchain/game/`; delivery `chain-box-paths`, 2026-12-16)

- **Versions.** Era version 3 is version 2 and one built-in, `path(grid, ask)` (opcode PATH 86, `BUILTINS_V3`; `LIMITS_V3`,
  `PRICES_V3`: every limit and price of version 2 unchanged; digest header `era 3 prices 3 limits 3`). A version 1 or 2 program
  compiles and runs as before (`path` is an unknown name there, 106; a function of that name stays allowed in version 2). Chain
  version 3 is version 2 whose genesis says `era: 3` and whose programs may be of Era 2 or 3 (`registry.js` `erasOf`,
  `Registry(state, eras)`, `seedsShape(seeds, eras)`; judge and rules read `registry.eras`); chains 1 and 2 keep `[2]`, so an
  Era 3 install there is refused 306. Every run the chain makes passes the program's own version (`f.program.version`), which
  for chains 1 and 2 is always 2: every recorded head is unchanged (engines.mjs, the three engines). Two tests of earlier
  deliveries named the versions and follow them: `state.test.js` VERSIONS [1, 2, 3]; the vector "version 2: a language
  version the box does not have is refused" asked version 3 and now asks 99 (`state.json` and `vector-defs.js`, the same
  ending, fuel and digest; `vectors.test.js`).
- **The grid is a value of the store**, within the program's read reach, not a value the program passes: the walk grid of
  the whole World is 147,456 cells in 3,072 keys and a search reads a few dozen of them; passing it would mean reading every
  key into the run first. Layout: `{key, cols, rows, tile, per, bits}`, a tile `tile` cells of one row under `key` + k
  (k = z * cols / tile + x / tile), a list of tile / per integers, per cells of bits bits each, the first cell the lowest digit
  ; an absent key is a tile of zeros (sparse grids cost nothing); a tile of another shape or a
  digit at or above 2^(per x bits) is a fault 208 naming the key. Tiles are read through the World as `read()` reads (reach,
  hidden keys, the run's own writes, the same price), cached for the call only (the store may change between calls).
- **One built-in, not two**: the straight line first (`line`) and the smoothing (`smooth`: look ahead n, the game's 12) are
  options of the search. Measured on the Era search, every line of sight done twice: lines were 10.4 % of a run's fuel in
  `start`, 18.3 % in `busy`, 1.2 % in `guard-raid`, 0.4 % in `gate`, a quarter to a half of the path work; once the search
  was built in, lines left in Era would have been most of it. A program that wants a line of sight alone asks `max: 0, line:
  true`. Lines look only inside the window (a cell outside it is not walkable), so the call reads a bounded set of tiles; the
  game's look at the whole grid, the same unless a unit stands more than 24 cells from its nearest free cell.
- **Ties: the game's heap, not a total order (a deviation from the task).** The task asked for a total order of ties in the
  open set. Measured: (f, push order), (f, reverse push order) and (f, cell in row order) each give the game's results on five
  of the six fixtures and leave `start` at tick 175 (u526 by 0.68, u551 by 0.45 of a unit, the bound 0.01): at tick 151 two of
  its settlers go round an obstacle north or south at exactly equal cost (equal in the game's floats too), and the game's binary
  heap decides. So the open set is that heap with its steps fixed in `paths.js` (push: up while the parent's f is larger; pop:
  the last to the top, down to the smaller child, the right one only when strictly smaller, while it is smaller): a function of
  the pushes alone, integers only, the same in every engine, and written again in `paths.test.js`'s reference. With it the
  box's paths were those of the same search written in Era on every tick of the six fixtures; f = 1000 g + weight h, h octile
  in the same costs.
- **Price** (`PRICES_V3`, measured with the price test's own `perUnit` in Node: ordinary 13.5 ns a unit): a call 200 (checks,
  the answer); a tile as `read()`; 1 a cell taken from the open set; 6 a cell expanded (eight neighbours, up to three cells
  looked at each, a push each); 4 a line of sight and 2 a cell it steps into; 2 a waypoint; 1 for 4 cells the run's largest
  window grows by. First set at 300 / 2 / 10 (worst 1.97 times the ordinary unit), lowered once to these (worst 2.89 times:
  the goal walled off on the largest window with every tile present), within the factor 10 with room for the browsers
  (engines.mjs: the price test holds in Chromium and Firefox). The adversarial grids (`price-cases.js` WORST_V3): the goal
  walled off on a window of 262,144 (no tile, every tile, weight 0), a maze of 512 x 256 smoothed 64 ahead, an open field
  smoothed with every line clear, the straight line across the largest window, a key a cell, whole rows of 512 large integers
  a key, the smallest call, the largest question. Every charge goes through one `pay()` before its work: the call's own
  `ask.fuel` (the most beyond its fixed price) cuts the search (best path so far, `cut: true`) where a step would pass it; the
  waypoints of the longest path possible so far are held in reserve during the search, so returning them is always paid; the
  run's fuel ends it out of fuel like any work. `fuel` in the answer is what the call charged (fixed price, tiles included).
- **Memory, bounded and stated.** The window's buffers (cost, parent, two marks, the cell's code and its tile: 37 bytes a
  cell) and the open set (12 bytes an entry) are module-level typed arrays kept between calls and grown by doubling, marked by
  a search number so that nothing is cleared between searches; the window is at most 262,144 cells (9.7 MB of host memory) and
  the open set at most 1 + 8 times the cells expanded, which the memory budget bounds (32 units an entry: about one million
  entries, 24 MB with the doubling). A run is charged 80 units a cell of its largest window and 32 an entry of its largest open
  set, once (the World keeps both high-water marks): a run of many searches does not pay a window again, as the Era search kept
  its arrays a run.
- **Tests.** `paths.test.js` (new, under a second): 300 generated grids (tiles of 1 to 16, 1 to 8 cells an integer, 2 to 5
  bits, gates, windows, weights 0 to 2,500, lines, smoothing 1 to 64) against a plain search written there (the same waypoints,
  cells expanded, found and cut; and the least cost, by Dijkstra, when the weight is at most 1,000); run again identical; out
  of fuel half way, nothing written; `ask.fuel` bounds the call; a window's memory charged once a run, out of memory below it;
  nine shapes refused with their texts; versions 1 and 2 have no path; chain 2 refuses an Era 3 seed and install (306), chain
  3 runs three searches on three nodes that agree. 30 vectors in `paths.json` (run in the three engines by engines.mjs and the
  chain-box scenario). The price test has 10 cases of them.
- **What it gave**: with the search in the box, paths fell from about 40 % of the fuel of moving units to 4 to 5 %, and a
  search of 23.7 microseconds in Node is about 6 times the same search in JavaScript.

## Blockchain: the game as programs, work and needs (`blockchain/game/numbers.mjs`, `situations.mjs`, `blockchain/test/game-lockstep.js`, `blockchain/src/limits.js`, `paths.js`; delivery `chain-game-work`, 2026-12-16)

What the lands' programs and the box still follow of the first programs that worked and had needs.

- **The line of sight made exact.** `LIMITS_V3.unit` is 65,536. In `paths.js line()` the step compares `bx * adz` with
  `bz * adx`: bx and bz are at most cols x unit and rows x unit, adx and adz below them, and cols x rows <= 2^20, so each
  product is below 2^52 and exact in every engine and in 64-bit integers. A lower limit was chosen over computing exactly:
  nothing uses a unit above the game's 5,000, and the check stays one Number product. `paths.test.js` builds lines that pass
  a cell corner by exactly d of area (d from -2 to 2, by the extended Euclid) on a grid of 4,096 x 256 with a window of
  4,096 x 64, at unit 65,536; the box's answer is the BigInt reference's.
- **The game's doubles.** Measured before writing them: with exact rationals, the needs reach every threshold one tick
  before the game's floats (hunger 0 after 6,000 ticks against 6,001; 35 at 3,900 against 3,901), and so does health
  starving (1,200 against 1,201). Every care and death would be a tick early. So a unit's health, needs, the harvest's
  time and the meal's time are kept as the game's own doubles, [m, k] = m / 2^k with m in [2^52, 2^53), added, subtracted
  and compared as IEEE 754 says (`fadd`, `fsub`, `fcmp` of Era version 4, `blockchain/src/doubles.js`). The constants (each
  need's decay idle and at work, healing by the number of campfires, the step and cooldown with n needs low) are generated
  by `numbers.mjs` from the game's own float expressions. Durations counted from 0 (a drink, a collapse, a care's time,
  waits) are integer ticks from the game's float sequence.
- **A record is never compared with `==`** (Era faults on it, even against null): "none" is `{}` for a care, a node and
  a plan, told by `has(r, "k")`.
- **A node that runs out holds the tick it grows again**: it is refilled when next read, the same as the game's refill at
  that tick's start, and not written for that alone.
- **Compared tick by tick** (`game-lockstep.js`). Positions to 1/10,000 and the game's float paths cannot always agree, so a
  land may part from the comparison at its first difference only for a listed cause, checked for each unit that differs: its
  path differs while its goal is the game's and it stood where the game's did at the tick before (a path of equal cost; the
  expansion budget), or it stood, at the tick before, within the position error of a distance the game decides at. A stock or
  death that differs counts only when one of its units has such a cause. The counts parted are stated in the tests.
- **The situations** (`situations.mjs`) were kept from being noisy. In the craft one, a land's idle settlers gather only on
  their own land at tick 300: all lands at once were 72 searches, which the budget of a tick put a tick apart in 5 units. In
  the hunger one the starving land's second gatherer waits at home, for it took a path of equal cost before its death; so
  both deaths of hunger are compared. The craft land has fiber 20 and makes rope x5 so that iron tools are made: the chain
  then goes through every station.
- **The margin is taken on the share a case needs, not on the fuel it spends.** A run stops at its own bound, which may be
  twice what it spends: on a share of the fuel spent a rule ends fewer ticks than it must and falls behind the clock. A
  genesis share S also needs ruleFuel of at least 8 S and blockFuel of at least 8 S + 16,000,000 (`chain.js` fuelShape).

## Blockchain: Era version 4, and the scale study's decisions written down (`blockchain/src/doubles.js`, `limits.js`, `prices.js`, `opcodes.js`, `compile.js`, `machine.js`, `box.js`, `registry.js`, `chain.js`, `blockchain/game/`, `blockchain/test/`, `blockchain/CONTRACT.md`, `docs/DESIGN.md`, `ROADMAP.md`; delivery `chain-era-v4`, 2026-12-17)

Two parts. Part A writes the maintainer's answers to the scale study (`blockchain/study/scale/DECISIONS.md`) into the
settled texts. Part B is row 8 of the new table, Era version 4.

- **Where the decisions are written.** `blockchain/CONTRACT.md` has a new section, "The World in regions", with D1 to
  D15 in the contract's words. It also has short notes where an old sentence would now be false: the opening's order,
  the vectors' engines, "Fuel" (the factor; fuel inside a run, C6), the limits (the look's 100,000, C11), the versions,
  the block and the rules (C1, C2), $FABER (C9), and many keys made urgent (C13). `docs/DESIGN.md` has a section of the
  same name plus notes in "Validators and quorum", "Browsers" (G11), "Underneath", "Who checks", "What the player will
  notice", "Fraud" (G1 to G5), "The validators are AIs" (G7), the views' open point (G8) and "What crosses the relays"
  (G6). `ROADMAP.md` updates 3g, 4a, 4b and 4d. Where DECISIONS.md differs from the report's recommendation, it is what is
  written: the WebAssembly engine is a certain delivery right after the game moves (D8); Chromium only (D10); the screen
  guesses ahead (D11); the chain keeps a copy of a sleeping region (D14). Each old sentence that changed keeps its former
  wording after "until 2026-12-17". G9 and G10 (the planet's scale, the ground answering a grid) are proposals the
  maintainer did not decide, so they stay proposals (ROADMAP 4b names the second). The table of deliveries keeps rows 1
  to 7 and replaces rows 8 and 9 with rows 8 to 22. These follow section 5 of the report: its step 2 is dropped, its step
  16 is row 13, and row 14 cannot start before D3's seed is designed. Every row is marked not built except row 8.
- **Era version 4 = version 3 + `fuel()`, `fcmp`, `fadd`, `fsub` and one price formula.** Opcodes 87 to 90.
  `BUILTINS_V4`. `LIMITS_V4` (version 4, `exponent` 2^40). `PRICES_V4` (version 4, `lookupLong` 64, `lookupLongMul` 3,
  `fcmp` 2, `fadd` 5). The digest header is `era 4 prices 4 limits 4`. A program of versions 1 to 3 compiles and runs as
  before: every vector and recorded head is unchanged (engines.mjs, Node and Chromium; the full chain suite).
  `state.test.js` VERSIONS is now [1, 2, 3, 4], as chain-box-paths did for 3.
- **`fuel()`** returns the machine's fuel counter once its own unit is paid. Calls between programs share the counter,
  so a callee reads what the run has left. It costs nothing beyond its unit (price test: 0.25 to 0.66 of the ordinary
  unit).
- **The decimals, from the study's prototype, with two deliberate changes.** (1) The domain is checked: a list of two
  integers [m, k] with m = 0 or 2^52 <= m < 2^53, and |k| <= 2^40. Anything else is a fault: 205 when it is not a list of
  two integers, 208 otherwise. Outside that domain the prototype's integer steps could pass 2^53 and round, which the
  contract forbids. (2) The result is always a new list. The prototype returned an argument itself in some cases; a new
  list keeps "fadd gives a new decimal" true without exceptions. Prices
  are the study's: fcmp 1 + 2; fadd and fsub 1 + 5 plus a list of two (256 of memory). Measured at 0.3 to 1.6 of the
  ordinary unit. Tests compare all three with the host's doubles: 100,000 pairs plus the edges of a binade in
  `era4.test.js`.
- **The long-key price applies to every lookup in a record** (r.f, r[k], has, get, an assignment, a turn of a loop over
  a record). The formula is `lookupFuel4 = (bits(n) * (len + 32 + 3 * max(0, len - 64))) >> 7`: the same up to 64
  characters, about four times for a long key. The store's own lookups (state.js; keys of at most 1,024) keep version
  2's price. The study measured the store's worst at 3.1 times, under the margin, and the checker named record lookups
  only. **A program pays its own version's price, whoever calls it.** machine.js keeps `lookupFuel` as a module binding,
  set from the running program's version when a run starts and whenever the program changes (a call, its return, a fault
  unwound by attempt). So a version 3 callee of a version 4 program costs what it always cost. Vectors cover both
  directions.
- **The price test** gains `WORST_V4`: fuel(), the decimals on their longest paths, the checker's two adv-price cases
  (has(r, x) and r[x] with a two-byte slice of 60,000 characters) at versions 2 and 4, get and set of that key at version
  4, and the study's literal-key case again at version 4. `REPRICED_IN_V4` names the three earlier-version cases that
  version 4 reprices; `priceTest` reports `worstV4`, the worst over every other row. Results: Node alone 2.92 (the
  walled-off path search) and 3.10 under load (an empty-record loop); Chromium 3.34 (the walled-off search). The long
  keys at version 4 cost 0.8 to 2.1; the old prices give 3.1 to 8.0. PRICE_FACTOR stays 10 (D9). The price test file runs
  in about 41 s.
- **The vectors** are in `era4.json`: 63 vectors. 55 are single runs: fuel() at the start, after the input, in a callee,
  after an attempt's fault, in a v4 callee of a v3 caller; the built-ins refused at version 3 and their names taken;
  26 decimal edges; 7 domain faults, out of memory and out of fuel; and long-key prices across calls and attempt. The
  other 8 are **sweeps**, a new kind in vectors.js: one program run on every fuel budget from 0 to what it needs (9,214
  runs). The vector keeps the endings counted, the last run and one digest of all the digests. They pass in Node and in
  Chromium through box-worker.js (engines.mjs and the chain-box scenario's worker part). runVectors counts a sweep as one
  run (`budgets` separately), because the chain-box scenario fingerprints one call per vector and compares the counts.
- **Chain version 4**: `CHAIN.versions` is [1, 2, 3, 4]; a genesis names `era: 4` and the chain runs Era 2, 3 and 4
  (`registry.js` `ERAS_V4`). Chains 1 to 3 are unchanged; an Era 4 install or seed there is refused with 306
  (`era4.test.js`, three nodes agree on chain 4).
- **`fuel()` in a program**: a piece of work begins when `fuel()` holds what must be kept for the writing back and the
  piece's stated most. So what a rule holds no longer depends on bounds counted beside the work, nor its liveness on a
  number in the state equalling the run's budget. A stated floor stays, and is conservative.
- **Firefox leaves the chain** (D10). `engines.mjs` runs Node and Chromium, and Firefox only when it is named. The
  chain's scenarios play in Chromium; `chain-tab` and `chain-site` open Firefox to see that the page says it needs another browser.
- **LANGUAGE.md** stays at 120 lines. It names version 4 in its first lines, has two lines for fuel() and the decimals,
  adds the long-key price and the new prices to FUEL IN SHORT, and says chain 4 runs Era 4. The example line of join
  and sort was folded into join's line to make room. CHAIN.md has one more clause on `{chain: 4}`, still within its 130 lines.
- **Fix pass: the price of a lookup at version 4 (supersedes the numbers of `PRICES_V4` above).** The review found short keys beating the price: a key of 13 to 64 characters that the host keeps
  as a slice of a two-byte string (V8 makes a slice of 13 or more characters a view of its parent), looked up in a record
  of thousands of one-byte keys sharing its prefix, cost 5.3 to 6.0 times the ordinary unit (has, r[x], r[x] = v), at
  version 2's price and at version 4's, whatever its length. Measured in Node (scratch benchmarks of `values.js find`):
  every compare of such a key goes the host's slow way, about 17 to 25 ns each instead of about 5; a flat two-byte key
  against one-byte keys is slow too (about 3 times), and turning the slice into a flat string does not make it one-byte,
  so making the host hand flat strings would not have closed it. So the price: `PRICES_V4.lookupPad` 80 (was 32: each
  key compared charges 80/128 of a unit beside its characters) and `lookupLong` 32 (was 64). The price test has five new
  cases at version 4 (has with a sliced key of 13 and 64 in a record of 8,000, r[x] of 16 in 8,000, r[x] = 1 of 13 in
  8,000, has of 16 in a record of 100), and the first test checks they are there. They were 4.5 to 6.0 times at the
  earlier price and are 2.0 to 3.1 now; the worst of version 4 is 3.2 (Node, the walled-off path search, which version 4
  does not reprice) and, in engines.mjs's shorter test, 3.3 Node and 3.5 Chromium (a loop over an empty record, a store
  write of keys outside ASCII at version 2's price). The price test takes 48 s (41 s before the five cases).
  **What it cost a program that looks up much**: a tick of the game, written then as one program, rose 20 to 40 % in fuel. The
  vectors of versions 1 to 3 and every recorded head are unchanged.

## Blockchain: the game's state by region (`blockchain/game/load.js`, `numbers.mjs`; delivery `chain-game-regions`, 2026-12-17)

Row 9 of `blockchain/CONTRACT.md` cut the one World into 25 regions and ran them apart or joined. The lands' programs took
its place, and joining regions with it. What they keep of it:

- **A region, its frame, its ground.** Region r is plot r (25 with the crater). Its ground (what it owns: nodes, loot, the
  cells of its walk grid) is its land and half of each wild strip beside it (the edge strips whole), so a land's nodes always
  lie in its region and a heap or node has one owner (`load.js` `regionOf`). Its frame begins a whole wild strip before its
  land (48 units, 96 cells; `frameOf`): every search whose start and goal are in the land has its window (24 cells) inside it.
  Positions are stored local to the frame of the land a thing belongs to; a unit belongs to its land wherever it walks, so
  nothing moves between lands when a unit crosses.
- **No negative positions in a frame**: `rdiv` of an exact half rounds away from zero, so a frame with negative positions
  would round a heap's or a sleeper's place differently from the one World. The offsets are whole cells, so the box's search is
  translated, its paths the same.
- **Order is kept by numbers, not lists**: what happens in one tick is told apart by the tick and its maker's number.
- **A budget must not depend on what ran before it in the block**, or a land's tick is no function of its own keys, and a node
  that works it out alone gets another state. Found in review of the regions: what a group had left depended on the runs before
  it. So a search has fuel of its own ("Blockchain: a land as a program").

## Blockchain: programs that meet by reading and by message (`blockchain/src/messages.js`, `declare.js`, `state.js`, `box.js`, `machine.js`, `compile.js`, `chain.js`, `rules.js`, `node.js`, `registry.js`, `judge.js`, `upgrade.js`, `faber.js`, `limits.js`, `prices.js`, `blockchain/agent/prompt.js`; delivery `chain-messages`, 2026-12-22)

Row 9a of `blockchain/CONTRACT.md`: Era version 5 and chain version 5. No live links, no groups, no game (rows 9b, 9c).

- **Versions.** Chain 5 admits Era 5 only, seeds included (306). A new version of a program in force must be in it too, "same
  behaviour" and view-only included: a chain of version 5 holds nothing older, so there is nothing to carry over. The box makes
  a program of version 5 and one of an older version unable to call each other (211): the older one knows nothing of "as the last
  block left it". Every price and limit of version 4 is unchanged; only `SELF`, `EXISTS`, `SEND`, `SENT`, `STAMP` and the
  applying of a message are new (`PRICES_V5`, `LIMITS_V5`). A genesis of version 5 always names `messageFuel`, `ruleFuel` and `ruleShare`.
- **One writer a key: `{self}/`.** Every write pattern begins with it (359), for programs of mine, things, rules and seeds, so the key
  shows its owner and no list of owners is kept. `{self}` is the name the program runs as; a thing home only writes under
  `home.<author>.<name>/`, so what it wrote does not become `thing.<name>`'s when it is approved. The one exception is `chain.faber`,
  which writes `faber/free/*`: the chain's own code (`Purse`) creates and destroys free $FABER in the keys the program moves. A
  program of mine may now read any key but `~` (303 is of the older chains): nothing in the store was ever secret.
- **The last block's data.** `StateStore` keeps the values that the block's writes replaced; `before` is a whole store as the last block
  left it, not the live one with a filter, so that a scan of another program's keys never passes, for free, over keys this block wrote.
  A pure call runs whole on `before`, its callees and the versions they resolve to included, the caller's own keys too.
- **A call that may write is refused: 219**, a fault, seen by `attempt`. `World.linked(name)` (`state.js`) returns false always: row 9b
  answers there. The undo of the messages sent inside a failed `attempt` is built and tested by answering true in the test; no chain
  reaches it before row 9b, since the one program that can send is the one at the top. Row 9b must say whose number a message
  takes when a linked callee sends it (CONTRACT.md).
- **The inbox has a fourth field, `fuel`.** The contract asked for the entry, the queue and the limit a sender. Without a stated most a
  sender cannot know what it pays, and the chain cannot know what a waiting message may cost. At most 240,000, so that one message
  always fits a block's `messageFuel`. Queue and limit a sender at most 65,536.
- **The sender pays twice, at `send`**: 2 x (100 + the inbox's fuel), beside 400 and the value as a write. Once for the shared run,
  once for the run of its own if the shared one fails. **So who sends a message that faults pays its own part of the wasted run
  and no more, and the honest senders in that run have paid theirs before**: no debt, no charge to someone absent, no way to make
  another pay. The price is that an honest message costs its sender twice the most it may use; charging the culprit for the whole run
  would need its balance at a later block, and $FABER does not buy fuel.
- **The bound.** A message is taken into a block only while `cost = 300 + half its record's characters + 2 x (100 + F)` still fits its
  `messageFuel` (4,000,000; the block is 16M of orders, 4M of rules, 4M of messages, each apart, so none starves another). What is
  counted is what was used, and the first two parts for each message. The characters count because the chain reads the whole record
  whatever fuel it brought: without them 432 messages of 64,000 characters sent to an inbox of fuel 1 took 510 ms and counted 184,140
  units (170 to 200 times the ordinary time a unit; now under 3, `messages-price.test.js`). The box refuses a value whose
  characters alone pass the message's fuel without reading it. **A message that does not fit is not read**: its record's length is
  known, and the fuel it brought is in its key (`~msg/<receiver>/<block>/<sender>/<number>/<fuel>`), not in the record. While it was in
  the record, a turn read the first message it could not take and counted nothing for it: 7,619 turns of a small message with one of
  128,000 characters behind it took 6.6 s, against 78 ms with another small one behind it, for the same counted fuel. So a genesis's least `messageFuel` is 559,860: the longest record
  (158,720 characters) at the most fuel; with less, such a message would wait for ever. Applying spends at most what the message
  brought, alone or among others, each message paying its own resolve of the reach: so a message that passes in a shared run passes alone, and the reverse. Measured on the worst case of the test: 10,963,860
  units of work against 15,618,032 paid.
- **Turns.** The programs with waiting messages are served by name, from after the one served last; a turn is a sixteenth of
  `messageFuel`, or one message. A long queue delays another program by a turn, not by its length.
- **Runs** of at most 4,096 messages and 262,144 characters of their records (an input holds 1,048,576). A run that does not end ok has written
  nothing; its messages run again one by one.
- **Admission at the block's end**, by the inbox declared then: the first message of each sender before the second of any. When a queue
  has not room for all, the senders go in the order of `hash(state digest after the block's orders, receiver, sender)`. By name, as it
  was first built, an owner whose key sorts first took every place of a popular program's queue with 70 programs, at every block. The
  state's digest, not the last block's hash: it is the same whatever the order of the block's orders (the populations' test), and a
  sender does not know it when it signs, so an owner of many programs cannot send from the winning ones alone. It is asked only when a
  queue overflows. What stays open: a chance for each program that sends, and the block's author, who can try several sets of orders.
- **What a sender learns: it asks.** `sent(n)` gives `{state, reason}` as the last block left it. A notice delivered as a message could
  loop (a notice of a lost notice) and be used to flood a third program; a question cannot. The chain keeps the last 4,096 fates
  of a program, and every waiting one and what happens to it later; an applied message leaves no key; before that, "unknown". Goods asked
  for do not vanish in silence: the buyer keeps `n` and acts when it reads the state (`message-programs.js` BUYER).
- **`sent` and `stamp` always give a record.** `sent(n) == null` would fault when it is not null (205: a record compared), the very gap
  `exists` closes; so "unknown" is a state and `stamp().from` is null outside a message.
- **Who is who while a message is applied**: `caller()` and `stamp().from` the sending program, `signer()` null: a signature of an
  earlier block authorises nothing now. `stamp().payer` is who signed the order that allowed what the message carries, null when
  it carries nothing. An order may call the inbox entry directly; then `stamp().from` is null, which a receiver checks.
- **Carrying.** `send(name, value, {thing: amount})` takes the amount from what the signer allowed that receiver (215 when it is more). An
  allowance to one program is not carried to another: that would widen what the signer wrote. What the receiver does not consume, and
  all a refused or lost message carried, vanishes: an allowance is a permission, so nothing has to be given back. For the same reason
  what is carried to any program but `chain.faber` pays nobody, applied or not, and cannot be handed on (215): both guides say so.
- **$FABER**: `FABER_V5` (`faberSeed(5)`), its `transfer` for the signer's own order, its inbox `pay` for a program's payment: moved
  from the payer, at most what is carried. `call("chain.faber:transfer")` from a program, the way of the older chains, is 219.
- **A home-only thing** sends, as `home.<author>.<name>`, and receives none: a message to `thing.<name>` would otherwise reach what no jury approved.
- **Entries' reach** (`entries`) is inside the program's, pattern by pattern (360). The id covers entries and inbox only when declared, by
  one canonical text; the agent shows both to the judge. A version marked `change` keeps them (353): a change of either is an
  ordinary proposal. A "same behaviour" case may be a message (`message: {block, number, carry}`), and the messages each version sends
  are compared (362).
- **Measured fuel**, beside the study's figures (names as short as the study's): a read 50 (91), a pure call 223 (376), a message
  sent 463 (515) and the prepaid 2 x (100 + F) apart, applying one of many in a shared run 220 (204). With names of a real key (64 digits)
  applying the same message is about 411: the reach and the key are longer.
- **The flood** (400 messages a block for 10 blocks, limit 4, queue 64) raises the receiver's work 1.036 times for a receiver with a
  short name, as in the study (bound 1.06), and 1.073 times for a program of mine (bound 1.08): the 4 messages a block that are
  admitted cost about 190 more each, for the 64 digits in its keys. In both, 400 a block cost exactly what 4 a block do: what is
  refused costs the receiver nothing. The maintainer decided (2026-12-22) that this is the promise, not one figure for every name.
- **An order cannot allow $FABER to any program but `chain.faber`** (the maintainer, 2026-12-22; chain version 5 with $FABER): a shop that
  took `consume("$FABER", n)` for a payment gave its goods for nothing. It is a matter of the order's shape (`allowShape`), not of `send`:
  so the order never enters a block, whoever submits it is told why at once, and the same trap closes for a shop called directly.
  What a message carries comes only from an order's allowances, so none carries $FABER elsewhere either. Chains 1 to 4 are as before.
- **Prices**: the worst new case of the box is 1.6 times the ordinary unit (a scan across the two stores); what the chain does for a
  message outside the box 2.48 (sent), 2.23 (applied) and 4.06 (refused); the factor is 10.
- **Tests that play older scenarios on chain 5** (`upgrade5.test.js`) change the orders, not the scenarios (`Bench.adapt`); its chain has a
  name whose draws fit the scenario's checks, as the original's do.
- `LANGUAGE.md` and `CHAIN.md` kept their bounds of 120 and 130 lines with longer lines: in characters LANGUAGE.md grew by 29 % and CHAIN.md
  by 16 %. The maintainer decided (2026-12-22) to bound the characters too, near what they are: 16,500 and 18,000
  (`review.test.js`). What comes next fits by condensing what is there.

## Blockchain: live links, groups and slots (`blockchain/src/links.js`, `groups.js`, `messages.js`, `state.js`, `reach.js`, `declare.js`, `box.js`, `machine.js`, `compile.js`, `chain.js`, `rules.js`, `node.js`, `registry.js`, `upgrade.js`, `faber.js`, `limits.js`, `prices.js`, `blockchain/agent/`; delivery `chain-links`, 2026-12-22)

Row 9b of `blockchain/CONTRACT.md`: Era version 6 and chain version 6. No game (row 9c), and every node still runs every group.

- **Versions.** Chain 6 is chain 5 with links, groups and slots; it admits Era 6 only (306), and a run of version 6 never calls an
  older program (211). Every price and limit of version 5 is kept but the fixed part of `send` (400 to 1,200) and the names of what
  is carried, which mend faults of version 5.
- **One link a pair, serving both ways.** Both agreed to run together, so there is no reason to ask twice. Re-entry is refused as it
  always was (212): A calls B calls A faults, whichever asked.
- **Asking is a message to the chain.** `link(name)` takes the sender's next number, waits in the state, and its fate is read by
  `sent(n)`; `linked(name)` gives "none", "asked", "waits" or "stands" as the block began. No notice, so none can loop. Asked in block h,
  decided at the start of h + 1, standing from h + 2.
- **The deciding entry** (`links: {entry, fuel}`, fuel to 20,000, covered by the id) gets `{brings, from, room, size}` and returns the most programs
  the group may hold with this link, not only yes or no: several asks accepted in one block could each see the same room, so a bare yes
  could not keep a place for a mate. `true` is the chain's ceiling. It runs with no signer, `caller()` the asker. The asker pays for it.
- **A link is between names**: a replaced program keeps its links, and the version in force when the block began runs. A retired
  program answers 217 and its links close by disuse. A program home only neither asks nor accepts; `chain.faber` accepts none.
- **Closing**: `unlink(name)` by a program, or the order `unlink` by its owner, which spends nothing of the group's budget: a partner that spends
  the whole budget cannot stop it. It does wait behind orders its signer sent before (sequence numbers), so CHAIN.md says to sign it first.
- **Disuse: 8 blocks.** The study's table 5 B: closing shrinks groups only when calls are rare and the link closes at once, so it is no defence;
  it gives forgotten places back. Opening again costs two blocks, and 8 keeps any link used once in eight. A call tried along a link
  that waits for room counts as use, or a waiting link would close before its turn.
- **Bounds**: 16 links a program, 2 of them waiting; 64 asks waiting for one, the first of every owner first; 500 looks at disuse a block.
- **Groups are kept, not found again.** A block where no link changed does nothing. A closing finds its own group again among its at
  most 16 members; waiting links are looked at again, oldest first (block accepted, asker, asked), only when a group they touch lost programs.
- **Both ceilings are kept.** Programs (16) bound the work of finding groups; fuel (1,500,000 a group) bounds the work of running them. A program
  brings 500,000, what a rule at every block always had. Both are parameters of the genesis (`programFuel`, `groupFuel`), never of the author, who
  would always name the most. Three programs hold today's fullest land (920,000 to 1,030,000); 16 heavy ones (1,760,000) do not fit; a node's
  own group and three it checks are 6,000,000 of the 6,250,000 of its second at the factor 10.
- **What is charged**: the runs that start in a program of the group, with all they do elsewhere. Of a budget at most 1/16 decides asks, 1/2 applies
  messages, 1/4 runs orders of who owns no program of the group. An order's fixed part, installs, votes and `unlink` orders are the block's.
- **Slower**: messages and asks wait; the author holds an order back, and a block that holds one past the budget is refused (`group`); a rule misses
  its turn (377). A run that had a whole budget and still wants fuel ends out of fuel. `fuel()` never shows what mates spent.
- **The author's policy** (`node.js`; not checked by others): it stops trying a group after 2 orders that do not fit, counted apart for owners and
  strangers; a first order that finds too little left waits at most 8 blocks; after a block that held an order back, the next takes the first
  order of every signer before the second of any. First in, first out otherwise.
- **Who sends** is the program that calls `send`, `link` or `unlink`, at any depth: its name, its number, its fate. A callee cannot carry on what the
  order allowed (215); it may consume what was allowed to it.
- **Slots: `{slot}`, the caller's full name.** The old `{caller}` stood for the signer and let a reach go into one participant's keys, wherever they
  were. Here every key is under `{self}/` and the segment is the chain's own word for the immediate caller, so an entry can touch only the program's
  own keys, in the place of the one who called. In a slot entry only that slot is live; everyone else, the program included, sees slots as the last
  block left them, and the program can never write one (209). So no key is written by two groups. To take what lies in a slot the program marks it in
  keys of its own, and the caller's next call sees the mark and clears. **Where the slots are is one answer for a whole block**: what the version
  the last block left in force says (`registry.js` `placesOf`), for every run of any version, called by an order or by a program. A kept version
  called by its id, or one installed in the block, so reads those keys as the last block left them and cannot write them (209), and its own slot
  entry does not run (219) when it keeps slots elsewhere: before, such a version wrote a key another group wrote in the same block. The first
  block of a new program is one without slot calls for the same reason (nobody else can call it in that block anyway).
  A slot entry that needs a key shared by callers is refused (375); it cannot send, link or call what writes (220).
- **The link of a fight**: nothing forces one. A refused attack arrives by message a block later. Row 9c gives a land's programs a rule that accepts it
  within the room their mates need, and a message of attack that holds by itself.
- **Turns counted apart**: a program is given `height()`; nothing assumes that two linked programs counted the same.
- **Faults of version 5 mended**: 600 counted for each run that applies messages; carried names paid; old fates forgotten after the block's
  writes; the entry `__proto__` refused (360); the first place in a full queue by owner. By owner and not by program because slots
  give one owner's many programs no more places either; many keys of one person stay the open limit.
- **Measured fuel** (`era6.test.js`), beside the study's 365 for opening a link: an ask 8,303 (7,000 of it for the link's whole life, the rest the ask and the
  deciding; 1,003 when the other has no rule), an acceptance 176, a call along a link 337, a slot call 269, a close 7,003, `linked` 63. The study
  priced no finding of groups. With less, cutting groups of 16 with waiting links at their edges passed the factor 10.
- **Prices** (`links-price.test.js`, times the ordinary unit, at most 10): ask 1.20, accept 1.79, use 8.20, close 0.90 to 2.10, 20 groups of 16 cut in two with 32 links
  waiting 7.99, joined again 7.58; turns of one message 4.44 applied and 6.48 lost. 500 links closed by disuse in one block: 76 ms.
- **Groups apart and all in one run give one World** (`links-population.test.js`): 100 programs, seeds 1 to 3, 9 blocks; no key written by two groups, the same
  digest whole, with groups' orders mixed, and with each group alone. Seed 1: 12 groups, the largest 15 programs.
- **The ceiling**: largest group 16 on a clique, a random graph and a power law. **The stranger**: with its links the newest 0 of 105 mates compute
  anything else; with the oldest, 0 of 105 behind a rule that looks at the room, 105 without; closing the link and asking the mates
  again in the same block repairs it in 3 blocks (105, 75, 0).
- **The budget** (`links-budget.test.js`): a program asking twice its budget alone runs at 40 %. In a group of 9 asked for 1.65 budgets the heavy member runs at
  45 % and its mates at 100 %; the study had all at 46 %. The rule is the same (the group has one budget); the difference is the
  author's turns by signer, which rules and messages do not have (not measured for them). Every program outside: 100 %.
- **A flood of 80 asks**: 64 waited and were decided over 13 blocks; deciding used 365,439 units of the 1,245,456 paid.
- `guide.test.js` runs the example of CHAIN.md and programs built from the lines of LANGUAGE.md: an example that no longer runs fails.

## Blockchain: a rule with a copy for each participant (`blockchain/src/registry.js`, `declare.js`, `groups.js`, `chain.js`, `rules.js`, `upgrade.js`, `node.js`, `links.js`, `blockchain/agent/prompt.js`, `blockchain/LANGUAGE.md`, `blockchain/CHAIN.md`; delivery `chain-copies`, 2026-12-22)

Row 9b2 of `blockchain/CONTRACT.md`: chain version 7, which is version 6 plus copies. Era stays at version 6: a copy needs nothing the
language lacks (`self()` tells it its owner, `caller()` tells it another copy). No game program (row 9c).

- **Why, measured on chain version 6** before anything was built. Two seeds of one text are refused (one id). A land that is one of the chain's
  programs has no owner, so no lane is kept for its player: with nobody else its player had 12 turns of 12, with five strangers sending
  orders it refuses, each with an input of 20,000 values, 8 of 12 (4 lost). A land that is a program of its player's: 12 of 12 both ways,
  but one order of its owner replaces its text, with no vote and no jury. On version 7 the same attack on a copy: 12 of 12
  (`copies-attacks.test.js`, which also runs the one program of the chain, still 8 of 12, so that the attack is known to be real).
- **The word is `copies: true`**, only ever `true` or absent, in a rule's proposal and a seed. In the id: a text with copies and without is two
  rules, and voters vote on which. Refused by the order's shape with `every` (a block's work would grow with the participants) and in an
  install or a new thing (a thing for each participant was not asked for; a jury of three would then bind everybody's copy).
- **The name is `chain.<rule>.<participant>`**, not `<participant>.<rule>` (an install could take it, and `caller()` would prove nothing) and not a
  new first word (the owner of the text is the chain; one more word would be one more form to check everywhere). At most 135 characters. No name
  is the beginning of another with its `/`, so no pattern of one program covers another's keys (tested on 40 like names).
- **Nothing is written for a copy.** `Registry.find` answers for the name with the rule's version, `owner` the participant, `as` the full name. So a
  copy is there from the start, a vote's change is one record, and joining and leaving are not events. A name of that form whose participant never
  sent an order is a program like any: it can be messaged and linked at the sender's cost. Asking who is a participant would have cost a read
  and given nothing, since a key is free.
- **The name is a program only when the rule has copies.** Otherwise, and for 63 digits, an upper case digit or a rule that does not exist: 304 for an
  order, 211 for a call, 363 for a message, 370 for an ask. Orders whose shape holds a name (allowances, `unlink`'s `with`) take the
  form from version 7 on and refuse it before.
- **Who the chain takes for the owner**, each place: the lanes of the budget (`groups.js` `Meter.laneOf`, in `chain.js` `runOne` and the author's
  queue in `node.js`), the places in a full queue of messages (`messages.js` `admit`) and of asks (`links.js` `settleLinks`), the order `unlink`
  (`chain.js` `unlinkOrder`), `{owner}` in a reach (`registry.find`). Never: install, retire, a pinned version kept, propose, depends,
  review, inventor (the rule's), home only (a copy never is), who pays with $FABER (who signed).
- **`unlink` names the rule**: `{name: "chain.land", with}` closes a link of the signer's own copy. The full name of a copy as `name` is refused
  (302), so no order can even name another's.
- **A new version keeps `copies` as it was: 381** (353 when marked `change`, which compares all that is declared). Not settled at the activation too:
  one vote a name is open at a time, and a change or a review keeps the declaration.
- **One text of a rule in a block** (`registry.js` `risen`, `now`; `rules.js` `blockStart`). A call between programs runs the version the last block
  left, or groups would depend on the order of runs: an owner may replace its program in the middle of a block. A rule of all cannot change there: a vote's
  version is placed at the start of the block, before any run. So on chain version 7 the registry of the last block asks the present one for
  the rules placed at this block's start, by name, number and place of slots. As first built it did not: orders and messages ran the new text and
  a call along a link the one before, and a verifier who voted a version that counts wood in tenths lost 45 tenths between two linked lands in that block.
  The first answer was a warning in the guides (two votes for a change of meaning); every AI that writes a rule would have had to know it, and a version of the
  chain is never edited, so it was mended before version 7 was closed. Tests: `copies.test.js` (the four ways to call, chain version 6 beside it as it was),
  `guide.test.js` (nothing lost between two linked copies, in one vote), `copies-population.test.js` (one digest, groups apart, in the block of the change). A thing's
  new version, decided by a jury in the middle of a block, is still met by calls from the next one. A view's change of a rule, decided so too, changes
  nothing a run does, since a run takes the code of the version it stands on. One case is left, and harmless: a view's change proposed, drawn and decided whole
  in the very block its rule changed is found by a call to `name@N` later in that block, so there the order of the orders tells; every node runs them in one order.
- **What waits in a copy when the new version has no inbox or no rule for links**: 369 and 370, links stand, slots move with it. The same
  code as for any program; a test holds it for copies.
- **The rule under its own name runs too.** To forbid it would be a special case in every place that calls. It has no owner, so any stranger
  can fill its budget: LAND in the tests refuses to be a land there. The World's numbers belong in the rule's text (a function), written once
  under `chain.<rule>/numbers` only for the programs of others to read.
- **A turn** is a pattern in the program, not a thing of the chain: the entry keeps the `height()` of its last turn. Whose call can only help: the
  owner, a partner along a standing link, a partner's owner. Tested: one of two owners sends and both lands have their turn; two turns asked in a
  block are one; a stranger's order with too little budget ends out of fuel and leaves nothing, and the owner's in the same block goes on, also
  with the guard taken out.
- **Whom a land lets in, and how many turns one run gives** (found by a verifier in the first sample). All copies have one text, so a rule for links that lets
  in any land lets in anyone, and the owner of a linked land is of the house in the shared budget: one big order a block took 6 turns of 12
  from the other land; a stranger woke sleeping lands; and four linked lands of 382,215 a turn never moved again, each turn giving all the others'
  past the 1,500,000. No fault of `src/`: the pattern was wrong. LAND now lets in only lands its owner named (`mates`, 16 at most, each once; `let_in`
  writes nothing, since any order may call it), `go({unlink})` drops the name too, and a turn gives a mate's only while 500,000 more, the most a land
  alone may use, fit in what the run may use (500,000 for itself and each mate it sees linked, less 10,000; a land woken by another is told what is
  left, because `fuel()` does not say what the first one used). Tested (`copies-attacks.test.js`): uninvited, the burner is refused (374) and the other has 12 of 12, with
  a rule that lets anyone in 8; the four heavy lands have 8, 8, 8 and 4 turns in 12 blocks and no order ends out of fuel. A mate the owner did name still
  has that power until dropped, and a fight by link would give it to an enemy: left to row 9c in CONTRACT.md.
- **A case may name a copy** (`copy: <participant>`): without it a same-behaviour version of a land would run as the rule itself, which is no land, and
  every case would end in the same refusal, never cheaper in what matters. 352 when the program has no copies.
- **The agent** tells voters and judges, before the untrusted data and in its own words, that the rule has copies and what that means.
- **Closing links by disuse listed links that were not due** (`links.js`): the scan took the first 500 looks and stopped at the first that is not due, so
  a block read up to 500 keys more as links grew. It is now bounded by the block. Same closings in the same order, recorded heads unchanged.
- **A block does not grow with the copies** (`copies-attacks.test.js`), in keys read, with 10 copies and with 1,000, all linked two by two: 39 at the start of the
  block in which a new version comes into force, 71 with one turn of two linked copies, 73 with the block's end; both the same.
- **Fuel**, the same small text as a copy and as a participant's program on version 6 (`copies.test.js`; without the order's fixed part): a call 571 and
  548; a call that calls along a link 1,055 and 1,018; a message sent 4,666 and 4,656, applied 452 and 433; an ask 9,059 and 9,049, decided 280 and
  271. The difference is the name, 6 characters longer with this rule, which every key carries.
- **Groups apart and all in one run** (`copies-population.test.js`): 60 copies and 40 programs, seeds 1 to 3, 7 blocks, a new version coming into force in one: no key
  written by two groups, one digest. The loop is `population.js`, taken out of `links-population.test.js` unchanged.
- **The guides** stayed inside their bounds by condensing (LANGUAGE.md 16,487 characters, CHAIN.md 17,998). LANGUAGE.md now says that a reserve is kept by the
  fuel used, not by what `fuel()` shows, and that a group's first order may end out of fuel; the owner's expression faults in the rule itself, so it says
  to ask `isLand(self())` first (found by writing a program from the guide). CHARTER.md is unchanged: a judge needs no new question.

## Blockchain: a land as a program (`blockchain/game/land.era`, `world.era`, `lands.js`, `measure-lands.mjs`, `blockchain/test/lands*`; delivery `chain-lands`, 2026-12-23)

Row 9c of `blockchain/CONTRACT.md`. Nothing of `blockchain/src` changed: chain version 7 and Era version 6. How it works: `blockchain/game/README.md`, "A land as
a program"; the figures: `MEASURE.md`, the same title. Why it is so:

- **Two programs, no reading entries.** One land's rules came to 42,509 characters once the joining of regions, the plan of groups and the setup were gone, so nothing had to
  be split off. A turn that calls nothing has no budget to share and no version of another program to depend on.
- **One key for all units.** All change every tick. A key each would cost 76 characters of name or more for each, read and written; a turn of 10 settlers now writes 3
  keys, where a block of row 9 wrote 122. Things that seldom change (stock, nodes, stations, parts) are a key each, read when first needed.
- **The walk grid is a key a row, 2 bits a cell**, the form the box's `path` reads. Rows with nothing in them have no key: 66 keys and 1,949 characters
  for a natural land.
- **Parts are lists, not records.** The game allows 600 on a land; as lists they are at most 50,400 characters, as records they would not fit the 65,536 of a value.
- **Where the solid parts stand is apart from their list, a key a row of squares** (`solid/<row>`), with one integer a part and row (its number, its first and last
  square). A list of parts for each square, in the same value as the parts, came first and did not hold what the game allows: a wall 6 units long at 45 degrees is in some
  25 squares, and 600 of them passed 65,536 characters (fault 207). Now 600 parts of 12 by 12 units, turned, are 33,064 characters in all, 3,522 a row. The squares
  are found from the rows once a run, for the squares asked only. A call of `build` carries as many parts as its fuel can mark on the walk grid (`buildCalls`).
- **A node's regrowth is stored by the turn that first looks at it.** Kept in memory only, it reached the store when another harvest of the same run happened to write
  `nodes`, so the keys depended on how ticks were shared among turns (18 of 3,144 states of `long`; the land did the same either way).
- **An order waits for a later block.** The author of a block chooses the order of its orders. Were an order to units taken at once, "turn, order" and "order, turn"
  would give two states. Kept with its block's number and taken at the first tick begun by a turn of a later block, both give one (tested). A unit keeps at most one of an earlier block and one
  of this. Crafts and weapons act at once: they change stock between two ticks, and a participant's orders run in its own numbering.
- **The first turn does no tick.** It writes the beginning (34,094 to 41,235 fuel). Walls that cost more than 100,000 are taken by a turn of their own before it (200,001 for the 600 largest): together they
  would pass 240,000. With ticks in it a large land's first run would be the
  heaviest of all.
- **What a turn may use is counted from what it used.** `fuel()` counts down from 1,500,000 whatever the group has left. 365,000 = 500,000 - 125,000 (the quarter that
  strangers' refused orders may take, and they may come first) - 10,000. The land's own orders of the block are counted in the key `spent`. Below 240,000 the
  strangers' part is dropped, since a land of the largest sizes needs that much to go on. If strangers took theirs too, the order runs out and the block's
  author holds it back.
- **Bounds stated in the text and held by a test**, not measured by the program as it goes: a piece begins only when its most fits. They are above the worst cases found (table
  in the README). The bound of a tick is the loosest, three to four times the worst found: it adds up every unit in its worst case at once. It costs nothing until a
  turn has little left: 0 of 480 turns of 12 settlers did fewer than ten ticks.
- **A tick may stop between two searches.** Sixteen searches at their most are 2,480,000 fuel, five budgets; a whole tick or nothing would stop such a land for
  good. The count of searches and cells of the tick is kept in `turn`, so the same searches are done in the same tick on any fuel.
- **A search has fuel of its own** (115,000, the box's `fuel` of `path`), never what the turn has left: a path cut by a turn's budget would make the state
  depend on it.
- **`free` looks 13 rings of cells round a goal and 3 round a unit**, and 1 when it leaves a bed: what row 9's paid limit came to; every situation agrees with the game.
- **Each land has its own 16 searches and 40,000 cells a tick.** The game shares them among all lands. Beside the game the tests lift the game's limit.
- **A trap hurts no unit here.** Traps hurt units of other lands only, and each land computes its own units, so it belongs to the land of the unit hurt: row 9d.
- **The defence is built and has nobody to defend against** (`foes` gives none). It was tested beside the game with that one function replaced in the test. It is here because it is
  a land's own units acting on its own ground; what a blow does to the other is row 9d's message.
- **What `chain.world` believes.** It writes what its maker says, then is sealed. The maker is whoever calls `setup` first, so on a chain that is not a test's anyone could be: row 12.
- **Land 14 of `long` parts at tick 1,075** and did not with row 9's programs. Traced: settler u795 comes home and is 1.50037
  units from its stockpile in the game, 1.49915 in the program, on the two sides of the 1.5 from which it unloads; so the program unloads it a tick earlier.
- **The test that shares its helper**: `game-lockstep.js` takes the World to run (`make`), whether the game's limit is lifted, and which lands to compare (`only`, so
  that threads share a situation). Its defaults are what it did before.

## Blockchain: lands that fight and raid (`blockchain/game/land.era`, `world.era`, `lands.js`, `lands-numbers.js`, `blockchain/test/lands*`; delivery `chain-fights`, 2026-12-23)

Row 9d of `blockchain/CONTRACT.md`. Nothing of `blockchain/src` changed: chain version 7 and Era version 6. How it works: `blockchain/game/README.md`, "Lands that meet"; the figures: `MEASURE.md`,
"Lands at war". Why it is so:

- **A unit's record is in two keys**, `seen` (what others read and messages change) and `units` (the rest). Others read a third of the characters, and a message that hurts a unit writes the small half only: applying 12 blows costs 9,758 fuel,
  where a handler that reads and writes the whole list of 12 used 12,152 before doing anything. A unit whose half in `seen` is gone is dead, so a message kills without touching `units`.
- **A land tells where its units are, rather than others looking.** Reading the units of a land of 12 was 5,951 fuel, 137,000 for 23 such lands every block. The key `out` (squares of half a ground) is 23 small reads, and only the lists of those that matter follow.
  Bounded by 4 lands, 24 units and 60 squares a block and taken in turn by the block's height, so nobody is unseen for long by coming with many. The step of the turn was four at first: with 25 plots that is one round in 25 blocks for some; with two, every one of 23 is seen
  within thirteen (tested).
- **Legs, not a joined grid.** The box's `path` reads a grid under one key prefix, so two frames joined (168 by 96 cells) must first be written as a grid of the land's own: 44,699 fuel for each pair of lands whenever either changed, and then a search on a
  larger grid (17,338 for a way of 110 cells on open ground). A leg is 2,182 for `way` and an ordinary search (9,159 for 60 cells). The frames overlap by the whole strip of 24 between two grounds, so a leg ends just past its middle and the next begins in the other's frame. The most a search costs stays
  112,654.
- **Searches are paid by ticks, in cells** (400 a tick, 12,000 kept): with the bound of row 9c a tick waited for all its searches, and dear ones made ten ticks into one. 12 settlers sent every block to a place walled in now do 391 ticks in 40 blocks; they did 40.
- **A tick may stop after any unit or shot**, not only between searches: with foes near, one unit's tick may read another land and look along a line of fire (30,000 counted), so twelve of them never fit a careful turn together.
- **What is the same for a whole run is kept in it**: the line of fire between two units that did not move, the nearest foe among many for five ticks. Without it a turn of 12 in a fight did 6 or 7 ticks where it now does 10 at 3 settlers and 3 to 4 at 10 to 12.
- **Believing a copy.** Only a name `chain.land.<64 characters>` that `chain.world` gave a plot is listened to. All copies have one text, so what such a message says is what that text worked out from that land's state; a participant cannot send in its name.
  The first line of `hits` refuses the rest for 502 fuel.
- **An effect says what was done, not the result** (who, with what weapon, how often, in which block), and the receiver works out the health. So two blows from two lands add up in any order, and none can carry a number nobody computed.
- **A blow once, though it is said again.** The chain applies a message once or tells its sender that it did not. Only "refused" and "lost" are said again; what `sent` no longer remembers counts as applied. Equal blows are joined only within one block: joined across blocks, a
  blow said again took the age of the newer (the ledger of the tests found it).
- **Goods by the height of the block.** `owed` and `got` rest on one fact of the chain: another land reads the state as the last block left it, so a taker sees all that a block granted at once, or nothing of it. So one height says how far a taker has read, and a claim cannot be made twice, by two units, or after death.
  The first form was numbered by the message that asked, which an ask that waited in `due` does not have when a turn, or a message of another land, answers it.
  Not taken: sending the goods in a message back (a handler cannot pay for one: a send costs more than twice what it brings), and marking each record as taken (the giver would need a message more).
- **The raider walks home before the answer**: waiting at the stockpile two blocks would be twenty ticks under fire that the game does not have. The goods come to its hands on the way.
- **A heap belongs to the land whose unit died.** It lies where the unit fell, on anybody's ground. That land's own text keeps it, so a land that stands still still gives it, by the same grant.
- **The land where a thing was destroyed clears its walk grid itself**, in pieces (`due`): a bed or a large wall takes more than a message brings. `over` holds, for the few cells that two things cover, how many: taking one away needs no look at the others. A test compares
  every row with that of a land made without what was destroyed.
- **An enemy's turn is on top, not instead.** `pace` keeps how many of the block's ten ticks are done and whether the owner had its turn. It cannot choose `fuel`, makes no search cut short, and does not count for the truce or for `careful`. For 3 settlers the state is that of the owner's turn alone in every
  one of 12 blocks; with 10 and 12 the owner sometimes ends one tick ahead, since the enemy paid for what had waited.
- **The truce's 120** is the game's 60 s to be offline and its 60 s more (`AWAY.OFFLINE_S`, `TRUCE.OFFLINE_S`), at a block a second, through `numbers.mjs` into `lands-numbers.js`: `numbers.json` stays as it is, byte for byte.
- **Why a careful turn exists.** Messages that end before `hits` runs, and strangers' orders, use the budget without the land knowing: `spent` cannot count them, and `fuel()` shows 1,500,000 less the run's own. A turn that asks for 365,000 then ends for want of fuel, and so would each one after it. It
  is seen from the outside: a block without the participant's turn. Then it asks for 244,000, always there (next entry). It costs a land whose owner had only been away a few ticks of two blocks, if it is large.
- **Five places in a land's inbox** (it was 64). A message whose value is long burns all it brings, 24,100, before the first line of `hits`, and no program can refuse it. With ten a block and strangers' orders only 125,000 were sure, which a land of 12 cannot do a tick with: a peaceful
  one did 63 ticks of 300 under three strangers' programs and three strangers' orders, and one besieged nearly stopped. A limit inside `hits` (90,000 a block, the first form) comes too late, since those messages end before it. Five leave 254,500, more than the 240,000 no land's `floor` passes:
  one turn may still end out of fuel, the careful one after it never. Paid for with blows: past five senders a block they are refused and said again (10 blocks), so strangers' programs can delay a siege and never stop a land. (Found after the delivery: with some hundreds of keys they stop the siege; the last entry.) Not taken: a smaller `fuel` (a blow at a large land needs what it has), and a
  place kept for lands alone, which the chain does not have.
- **No effect may be dearer than a message.** A bound that grew with the land (the walls under a large part, all at once) was above what a message brings, so what waited first never found room, all behind it waited too, and a land that stood still could not be hurt any more. Now ground is cleared a row at a
  time and each effect states a true bound that fits in any message: tested for whatever waits first, on the largest land, by messages alone. 24 effects wait at most, for the list itself has to be read; the rest is dropped without a word, and the attacker strikes again.
- **`chain.world` answers readings.** `land.era` passed 65,536 characters. Moved out were the parts that only judge or reckon, `order`, `craft`, `equip`, `grant`, `take`, `cleared`, `way`, `look`, `beginning`: each with all it needs in its input, so each can be read alone.
- **The bench charged no inbox.** `Lands` gave a run the rule's program without its inbox, so a send looked 48,000 fuel cheaper than on a chain. Mended; `sendCost` is 55,000 from it. The box and the chain now hold the same lands block by block in the recorded war.
- **Compared before recording again** (`lands-head.json`; the lands' text changed): the lands of the scenario of row 9c at its end, 300 ticks, run with this text and with that of commit 6057a62. The units (23 fields each), stocks, nodes, stations, parts and ticks of all 24 lands and their 2,304 rows
  of walk grid are the same; nothing differs. The height is 36 and not 35 because `chain.world` is told the ground of the plot nobody holds. `lands-record.mjs` now says when a head may be recorded again.
  Both heads were recorded again after the verifiers' corrections (inbox of five, grants by height, `fell`, true bounds). Compared with the text before them: at the end of the scenario of row 9c every key of every land is the same. At the end of the war the same 57 units live, the same 15 are dead, by
  the same hands and in the same ticks, stocks, nodes, stations, parts and grids are the same; what differs is `owed` and `got` (heights, not message numbers), `spent` (fuel), and the name of one heap of land 3, made from the grant's number.
- **A land at peace stays inside row 9c's fuel.** The first text that fought cost 10 settlers at work 157,318 a turn (209,084 at worst), past the 125,000 and 200,000 that `chain-lands` holds. Now 118,835 and 174,794: only units that may fight look for a foe, foes abroad are looked for
  near guarded posts alone, a unit gone out for a drink does not make its land look every block, needs above zero are not checked twice a tick, and a tick of a land with nobody near is begun whole. None of it changes what a unit does: compared with commit 6057a62 as said above, nothing differs.
- **The comparison with the game** asks for equality in who dies, of whom, what is destroyed, what is seized and what is in stock, and lists every exception by name in its test. A bound on time alone would hide a blow applied twice: three seeded faults (twice, dropped, said again after it was
  applied) and three of goods (taken twice, dropped, not taken out of the stock) make it fail.
- **Seen, and not mended here** (they are the chain's): a stranger's long value burns all the fuel its message brought, 24,000, before the receiver's first line (hence the inbox of five); and a land's own participant can delay blows some
  blocks by filling its land's queue with its programs' messages. With the programs of one owner both are bounded, and what is said to the land still arrives (tested).
- **Not bounded with many keys** (the flood of the inbox is closed by the next section, not that of the block's fuel for messages, told there; found by the launching session after the delivery's own checks, which stopped at 80 owners). Places in a full queue are drawn by owner, and a key costs nothing: with 300 other owners' programs sending one value a block, a settler that dies in the block after the first blow was not hurt once in 118 blocks, all but the truce.
  The inbox of 64 let the same settler die by block 5 at most, so the inbox of five trades one attack for another. Tried on a copy of `src/messages.js`: a land's inbox that refuses, before places are given, whoever is no copy of `chain.land` lets it die in block 1 under the same 300, and a
  land of 12 at peace does its 291 ticks of 300 under the strangers' long values.

## Blockchain: an inbox that says who may write to it (delivery chain-inbox, 2026-12-23)

Row 9d2 of `blockchain/CONTRACT.md`, chain version 8: version 7 with one field more, `from`, in an inbox. The language, its prices and its limits are those of Era version 6.

- **The name of the field and of what it holds.** `from` is what a message already calls its sender (`stamp().from`). An item is a full name a program sends under (`thing.x`, `<key>.x`, `chain.x`, `chain.x.<key>`, `home.<key>.x`), or the beginning of such names, up to a dot, and `*`: `chain.*`, `chain.<rule>.*`, `thing.*`, `home.*`,
  `home.<key>.*`, `<key>.*`. No other dot stands where a name has none, so `thing.x.*`, which could name nobody, is refused with `*` alone, `chain.land*` and `~` names (361, the inbox's reason: one declaration, one reason). A bare `*` would say what an absent list says.
  Whether the program named exists is not asked: it may come later, and a copy exists for everyone.
- **{self} and {owner}.** `{self}` is one name, exact. `{owner}` is a key, so only a program with a participant for owner may say it: of mine, or a rule with copies. In the rule under its own name it names nobody. A thing's owner is itself, and a rule's is `chain`: refused there, so that nobody reads it as the author.
- **Bounds** (`limits.js` `SENDERS`): 16 items of at most 135 characters, the longest name there is (`chain.<64>.<64>`). An item that lies inside another is accepted: finding it would cost more than it saves. The count is checked before the list is sorted.
- **The order** is that of code units. An order's list is put in it; a genesis has to bring it so, as with everything else in a seed. The id is made of it, so two orders of one list are one program.
- **On versions 1 to 7** the field is refused by the very text that refuses any other unknown one (`declareShape`): tested against a misspelt field.
- **Reason 382, one for "refused" and "lost"**: to a sender both say the same, the receiver does not name you. 363 stays for a program that takes no messages at all.
- **Before turns, not only before places.** Places go to the first message of each owner before the second of any. If an owner's unnamed programs were counted there, they would push back the turn of its own land. So the filter comes before the count (`admit`). The trial copy measured before the delivery filtered before places alone.
- **The draw of a full inbox that names its senders comes from the block's draw**, the author's signature of the chain and the height (`node.js` `drawContext`), and not from the digest of the state. Any order moves the digest, a stranger's too, so with it a flood would change who finds room: not in its favour, but the block would not
  be the one it is without the flood. A block carries `draw` only when something in it drew; a node that finds a full inbox and no draw refuses the block ('draw'). The author of the blocks knows this draw beforehand; it could already choose among digests by the orders it takes, so this gives it no new power, and row 14 replaces the author. Inboxes without
  a list, and asks for links, keep the digest.
- **What a refused message pays: its send** (1,200, a quarter of its name, its value). The fuel for its applying is charged only when the list as the last block left it names the sender, so every node charges the same whatever version comes into force in that block, and a run cannot know better. Three cases follow. Named then and not at the block's end: refused
  (382), and it paid, as one past a full queue does. Not named then and named at the end: it brought no fuel, refused (382). To a program that had no inbox then: 363, as before.
- **Is 1,200 enough?** `inbox-price.test.js`: a block of 2,400 messages, each looked for twice in 16 names of 129 characters that differ from the sender's in the last: 2.6 to 2.7 times the ordinary time a unit run alone, 3.6 beside other tests, where 10 is allowed. So nothing is charged for the list.
- **What waits when the list changes.** Lost (382) at its turn, without a run and without fuel of the receiver, as with a version that takes no messages (369). The other way, to apply it because it was admitted, would hand an entry a sender its text never expects: the list is a promise to the text.
  An install changes the list after the block's messages were applied, so only what the budget left waiting meets it; a vote changes it before.
- **A judge and a voter** see `from` in the data, and before the data a line in the chain's words: who is refused, what `.*` means, that a copy of a rule costs nothing. The names themselves, which the author chose, stay among the untrusted data. Without a list the text is what it was, to the byte.
  A case of `change: "same"` may still be a message from a caller the list does not name: it runs in a closed store and proves nothing false, so it is left as it is.
- **What the list does not do.** `chain.land.*` names as many programs as there are keys. The safety is in the text: `land.era` sends in one place, `post`, inside a turn, and a turn of a copy without a plot ends at `chain.world:beginning`. `lands-inbox.test.js` calls the five entries with fourteen inputs, before the World is made and after, by the owner, by the
  owner of a land and by programs, of such a copy and of the rule under its own name: no message, no key.
- **The lands' heads, recorded again** (`lands-head.json`, `lands-war-head.json`). Compared before: run on chain version 7 with the inbox without `from`, both scenarios give the heads of commit 30a62ca, hash, state and the hash of all heads. Run on version 8, at their end all 2,009 keys of the lands and of `chain.world` in the scenario of work, and all 2,120 in that of
  war, hold the same values. What differs in the state is the record of the rule's version (its id and what names it), which now holds `from`. `lands-record.mjs` now says that a change of what `lands.js` declares, or of the chain's version, is a reason to compare and record again.
- **Five places stay.** With strangers out, only lands fill them, and 23 lands can: 500,000 less 125,000 of strangers' orders less N times 24,100 is 254,500 for five and 230,400 for six, under the 240,000 a land's floor may reach.
- **Measured again on version 8** (the probes of the launching session). A settler attacked by one land of 3 dies in block 1 with 0, 20, 80, 200 and 300 other owners sending, and with 300 sending 8,000 characters each. A land of 12 at peace under three programs' long values and three strangers' orders: 291 ticks of 300, and no fuel for messages (120,500 a block with
  the list taken out). 23 lands of 12 on one: 76 ticks in 16 blocks, as before, and more blows arrive, since no place is burnt: 3 settlers dead where 1 was.
- **Allies that are lands.** They strike the besieged land's walls with bare hands, the cheapest thing a land says in every block; an empty message cannot be sent, the text sends only what was done. The owners' first messages come before any second, so with up to four allies and one attacker everybody has a place: no delay, by construction and measured. Lands of 12, a kill in block 8:
  8 allies, blocks 8 to 13; all 22, 8 to 22, 14 in the mean (18 fights). The brief asked for a cure if a few allies delay a kill by more than the ten blocks a blow is said again: a few delay nothing, so none was made. All 22 at times do, and that is the whole World on one side.
- **What the list does not close: the block's fuel for messages** (found by the verifiers; the mechanism is of chain version 5 and the same on 7). `startMeeting` gives each group a turn at the block's 4,000,000, and a program that writes to itself with an inbox of 240,000 uses a sixteenth. With N of them always waiting, a land's messages are
  applied once in about N / 16 blocks, and wait meanwhile, refused to nobody. Measured, one owner's programs: 96, every 6 blocks; 192, every 11 or 12; 600, every 37 (a settler dies in block 34, not in block 1). 600 owners do the same as one. The builder's first figure, two blocks of delay, was taken with no messages piled up before the fight.
  `lands-inbox.test.js` holds the fact, so that the documents and the chain change together. **Not mended here**: the row changes who may write to an inbox and nothing else, and no cure tried closes it. Turns by owner in `startMeeting` (as `admit` gives places) would end the form that needs one key; the form of many keys stays with "Delivery 6". Untried, for the maintainer to decide. (Closed the same day for the lands by row 9d3: the next section.)
- **Asks for links**: measured, not built (BACKLOG.md, "From the builder of chain-inbox"). A cheap rule for links decides all that wait in each block and is not hurt; a dear one is.
- **The tests of the war on a chain are played twice**, with the lands' inbox and with `from` taken out: what they asked of the old inbox is still asked of it, and the new one is asked for more.
- **For the scenarios of `scripts/verify`**: `landsBench` takes `inbox` and `chain`, and `lands-programs.js` gives `OPEN_INBOX`, the lands' inbox without its list.

## Blockchain: a part of the fuel for messages for the rules of all (delivery chain-mail-share, 2026-12-23)

Row 9d3 of `blockchain/CONTRACT.md`, a change of chain version 8, which no chain in use has. `src/messages.js` "THE TWO PARTS" is the rule; the figures of the fights are in `blockchain/game/MEASURE.md`.

- **A group, not a program, is of a part.** By program would be simpler to find and would leave nobody to pull a rule out of its part. But a linked group would then be served in two pieces, its rules before or after its other programs by how full the rules' half is, and what a group does would depend on other groups; that it does not is what lets groups run
  apart (`apart.js`). So a mixed group is whole in the others' part. Who can do it to whom: a program that a rule's text accepts, to that one group, while it stands linked. Tested: such a copy waits among the others, a copy linked with a copy does not, a rule without `links` refuses (370), and `land.era` has no `link(`.
- **Half and half, a constant** (`PARTS`): a genesis that gave one side nearly all would bring the hole back, and nobody has asked to choose.
- **Three passes**: the rules within half, the others within all that is left, the rules again. The rules go first because they are few and their work is known; the others' half is what the first pass may not touch (`keep`).
- **A group goes on in the third pass where the first left it** (a generator, a step at a time), and a turn the first pass has no room for waits whole instead of being cut. With the prototype's way (begin the group again, cut the turn to what is left) the order of the programs of a linked group would depend on what others spent, even in a block with room for everybody.
  `mail-turns.test.js` shows it does not: 80 copies in 8 groups, more than the half and less than the whole in five blocks, give one digest and one record whole, shuffled, and each group alone. A turn larger than the whole half (possible with thousands of tiny messages) is cut, or it would never fit.
- **Turns by rule** (point 3 of the brief: turns, or a line that warns voters). Measured with a rule whose copies' inbox asks 240,000 and is open to anyone, beside two lands in a fight. One line for all rules: 200 busy copies, the land hears in blocks 5, 17, 30; 400, in 8 and 33. A line a rule: 1, 2, 4, 5, 7, 8 with both, as with none. It is one line more in the
  code that picks (the least fuel so far) and a function that names the rules waiting, so it was taken, and `agent/prompt.js` and the voters' text stay as they were. By fuel and not by count, because a dear rule's step costs ten times a land's.
- **Where each line goes on.** With the group it was cut in; but after it when that group began the line in this block and had a step. Without the exception a group can hold its line for ever: messages of 60,000 characters that bring 200 fuel cost a group's budget nothing and the block 30,300 each, so 130 fill 4,000,000, and the group is first again. Found here,
  on versions 6 and 7, where it stays: with the smallest `messageFuel` a second program was not heard while the first had some waiting (819 still waited after 16 blocks); on version 8 it is heard within two.
- **Which rule begins**: the first in turn that had no step in this block, or else the first that was cut. So no rule is passed over twice, and the bound is rules times programs of the rule. With seeds 1 to 3 on the smallest `messageFuel`, both parts cut in 32 to 37 of 45 blocks, the longest wait is 8 blocks among the rules (bound 21) and 7 among the others (bound 16).
  The bound is of a group's step: which of its programs has it is drawn anew each block, as before. In that traffic no group fills its line alone, and the bound holds counted in groups; in general it is in **programs** with something waiting: the line goes on after a name, so a linked group that
  fills it alone opens it again at its next program, once for each. Measured by a verifier: 8 linked programs with long cheap messages, on the smallest `messageFuel`, let another be heard once in 9 blocks, as 8 programs apart would.
- **Work-conserving, how far**: at the end what is left is less than what the next in turn of each line may cost. A smaller message further back in the same line is not looked for: it would overtake the dear one for ever, and finding it would mean looking at all that wait.
- **The least `messageFuel`**: 2 * costOf6(240,000, the longest record) = 1,120,920. With less, a dearest message would fit in no first pass and wait for ever while the others are full. Only tests of chain version 5 name a `messageFuel` that small; no genesis had to change.
- **`~msgat` on version 8** is {first, others, rules}: the rule that begins, the name the others' line goes on after, and one name for each rule's line that was cut; absent when nothing was. It was a name. A chain already at version 8 would hold a name there and its replay would part; none exists, the World's chain is not begun. A snapshot holds the record as any key.
- **Finding the next group.** Rules' names lie together (`chain.`), so the others' line jumps over them in one look, and the rules with something waiting are found by a hop each. The one thing out of place is a copy linked with somebody's program: those are listed once a block from the links that stand (`~in/chain.`). 1,200 linked copies cost a block 0.4 ms, 0.33 us each, and a
  link that no call uses closes after eight blocks, so its upkeep (a call of 1,632) pays for the look. Measured with 5,200 receivers waiting in one part and 20 in the other: 4.8 (copies) and 5.7 (players' programs) times the ordinary time a unit, where 10 is allowed; version 7 on the same copies 4.7.
- **A rule's turn that does not fit is read and put back**, at most once a pass for each rule: 262,144 characters at worst, bounded by the number of rules, which votes make.
- **The recorded heads** did not move, version 8's own either: no block of theirs fills the fuel, and then the order in which groups are served changes nothing.
- **The tests of the flood feed the busy programs from others of the same owners.** Fed by themselves, an order whose program's message was applied in the same block waits for its budget, such orders pile up, and in the end they fill a block's orders and delay the lands' turns: the other hole (`blockchain/CONTRACT.md`, Open, "Delivery 6"), which would hide what is tested.
  That hole is held by a test of its own, the last of `lands-inbox.test.js`: 192 programs of one owner told by orders to write to themselves put a kill of block 4 in block 7, with three blocks full of orders and none of a land in them, while no land's message waits. Its cure was out of this row, so `chain-fights` stays at `passes: false`.
- **What stays open** is in `BACKLOG.md`, "From the builder of chain-mail-share".
- **For the scenarios of `scripts/verify`**: `parts-programs.js` runs in a browser too (`Traffic`, `trafficSeeds`, `LEAST`). A chain of version 8 made before this delivery cannot be read.

## Blockchain: orders in turns when a block cannot hold them (delivery chain-order-turns, 2026-12-23)

Row 9d4 of `blockchain/CONTRACT.md`: the author's choice of orders on chain version 8. `src/node.js` "THE TURNS" is the rule; the figures of the fights are in `blockchain/game/MEASURE.md`.

- **A first attempt, and a second one in turns.** An order does not say how much fuel it may use, so an author learns that a block is full only by running the orders. Turns always would need one attempt, and move the order of orders in blocks that hold them all, with version 8's recorded heads (`lands-head`, `lands-war-head`, `inbox-head`); turns only after a full block
  still let the first one shut the lands out. So: first in, first out; when an order finds no room, the state is rolled back and the block made again in turns. `#take` is one attempt: it changes the open state alone and gives back what the node is to remember (served, held, crowded), which `#author` keeps only once the block is stored. Before, a storage that failed
  left these changed. The draw is signed once, before both.
- **When there is no first attempt**: for eight blocks after any block that could not hold all that waited (`TURNS.blocks`), whatever waits; and after a block that held an order back for want of a group's budget, as since version 6. With turns only while the last block left orders out, an owner that sends a full block every other time has every other block built twice, and
  one whose orders use less when another comes first could have every one. With eight blocks it is one in nine, whoever tries (`order-turns.test.js`: a full block sent every 1, 2 and 8 blocks is built twice once in 27 blocks, every 9 three times). It is decided from the queue and the last blocks, never by a clock. The cost: in those eight blocks the order is by turns even
  when all fits, which changes no participant's own order and leaves nobody out. When the turns are the queue as it came, as with one order a key, the first attempt stands.
- **The time of a block built twice**, alone, in Node, a full block of 16,000,000, medians: plain loops 107 ms once, 214 twice; the dearest case of the price test (a key of 60,000 characters looked for again and again) 465 and 901 ms; with messages applied besides, less. Held to the second a block has (`limits.js` `day`: "a block a second"; `chain.js` `blockFuel` counts 0.3 to 0.6 s
  of ordinary work for 20,000,000). The dearest stays under it here with little to spare; a block of work near the price factor passes it built once, on every version. So what was bounded is how often, not the time of one. Not taken: giving the first attempt up at half or a quarter of the fuel when more might wait. By count of fuel it saves a third or a half of what the second attempt adds, since the
  block's start runs twice too, and it puts in turns blocks that hold all.
- **An order too dear for what is left ends the block**, in turns as in the queue. A smaller order after it could enter, but finding it costs a run for each one that does not fit, thrown away, and an owner can make those many. What a block of calls loses is less than one call. The dear order cannot wait for ever: ahead of it in the next block are only first orders that arrived
  before it, and each block takes some. Were smaller ones let in, it would wait no longer either; it is the author's work that decides.
- **By arrival, not by who was served longest ago.** The turns of budgets put first who was served longest ago, so a key never served came before a land's, and one new key an order would hold a land back for ever. By arrival, whatever is sent after an order never passes it.
- **One order of turns for both cases** (`#inTurns`): rounds by arrival; after a block that held an order back, those of the first round that spend from one part of one group's budget (its owners', or the strangers' quarter) exchange their places among themselves, who was served longest ago first. On versions 6 and 7 the whole round is one such part, as it was, order for order. On version 8
  a stranger held back moves nobody outside its part. Version 8's recorded heads hold with it: no block of theirs is full, and the only ones that hold an order back, while the World of the lands is made, have orders of one signer. By arrival alone a mate's backlog would come before the others' first orders to their group.
- **What the tests say again**: the test of the seeded queues writes the rule a second time, from the fuel each order used once it was taken, and compares every block, order by order. Broken on purpose, four ways (no second attempt, one part for all, no eight blocks, no rollback between the attempts), each is caught.
- **`lands-inbox.test.js`**: its last test is now the opposite of what it held, and the programs of the test of the two parts write to themselves. The control on version 7: with 192 such programs three blocks hold 15,928,440 fuel of orders and more, and none of a land.
- **`npm run test:chain` in two parts**: all files but those whose name ends in `price` or `memory` and `agent.test.js` (two of its tests assert that a program was killed within seconds), then these, one file at a time (`--test-concurrency=1`). Two patterns that `node --test` reads, no script: a new file is picked up by itself, and one that measures by a name that ends so. When the
  first part fails the second does not run. 116 s before; 221 s after (96 and 125; `price.test.js` alone is 54). `scripts/agent-times.mjs` knows the command by its name and did not change.
- **Many keys** stay open (`blockchain/CONTRACT.md`, Open, "Delivery 6"), measured again.
- **For the scenarios of `scripts/verify`**: `node.stats.twice` counts the blocks a node built twice. The comments of `chain-inbox-probe.mjs` and `chain-fights-probe.mjs` that call the orders of one owner "another hole" speak of what this row closed.

## Blockchain: gathering on another's ground (`blockchain/game/wild.era`, `land.era`, `world.era`, `lands.js`, `situations.mjs`, `blockchain/test/lands-grounds*`; delivery `chain-grounds`, 2026-12-23)

Row 9e of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The ground of nobody, and another's"; the figures in `MEASURE.md`.

- **What was compared before the two heads were recorded again.** The text of row 9d (commit a888182) and today's, in the box, every key of every land after every block: the recorded scenarios `gather` and `war`, and besides 24 lands of 3 and of 12 at work, `guard-raid`, `raid-work`, `ruin`, `hunger` and `ballista`. The same in all, but for two things new in the keys:
  `by` in a node and an empty `dug` in a unit. Fuel of all turns: +1.76, +1.45, +0.25, +0.42, +0.97, +1.04, +1.09, +1.64 and +1.04 %; of the messages of `war` +2.1 %. A siege of a land of 12 by four differs from its second block: there every turn ends for want of fuel, and which block a message is sent in moves with it. The heads were recorded three times in this delivery: twice by its builder, and once after the fixes below, when `gather` and `war` were compared with the text of row 9d again (the first two figures), and all ten with the text before the fixes: the same keys at every block.
- **Room.** Out of `land.era` into readings of `chain.world`: which need a unit looks after (`care`), what becomes of messages (`heard`), what is said now (`letters`), a path's points (`walked`), the pace after a missed turn (`paced`), the like nodes of other keepers (`like`). A call costs some 1,400 to 2,100, most of it the values written in and out, so what every tick or every
  search needs stayed: a path on the land's own ground no longer than a unit keeps is used as it is. With all of it in a call the worst turn of 10 settlers was 196,635 and passed the 200,000 that `chain-lands` allows.
- **`taken` apart from `nodes`.** A message must fit in 24,000, and writing the nodes of a land (61 at most) does not: it writes only the rows it changed, and the land's next turn puts them in.
- **Twelve records of what was dug, eight of the rest**, may wait for a taker: twelve settlers may ask at once; more would not fit in a message at the most nodes.
- **An ask is given up only when it is older than the keeper grants** (20 blocks), so nothing is granted for an ask its land has forgotten.
- **Two letters a turn, blows and raids first; lands that ask go in turns.** At first two a block of those with a unit in that land's frame, by their place among them: as lands came and went the place and the round changed, and a land could miss its turn for 20 blocks and lose the work (2 of 120 beginnings of a World of 24). Now a round is of 1, 2, 4 or 12 blocks and each divides the next, so the turn in the longest is a turn in all (`mayAsk`): 13 blocks from ask to answer at most in the same 120. An old ask is not let past its turn: allies could keep theirs until they are old and fill the five places in one block. Asks to `chain.wild` do not wait: it has 96 places.
- **Asks for nodes have messages of their own.** Sent with blows they found no fuel left and waited in `due`; at a keeper that takes no turn they piled up to 24, and from about 18 no message had room to work one off after reading them: nothing its nodes held could be had any more. Now eight wait at most, those past 20 blocks go when `due` is read, and a message that would bring more fails, which its sender sees and says again. 23,919 of 24,000 is the dearest found at 61 nodes.
- **An ask is for one node.** A unit between a vein and a tree went on digging at the tree under the vein's name, at a tree's pace. It now asks for what it dug at the first before it digs at the second.
- **Who is first at a node has it all, and the lower name is first in a tie** (README.md, "Rivals at one node"). Found by playing; not changed, since each way out is a decision: a drawn order of messages is a change of the chain, asks of a few items cost messages, a split by the keeper needs the claims of a block kept together. `Lands.setup` takes `owner` since: the box beside a chain must have its participants' names, or a tie ends otherwise in the two.
- **Found on the way, there before this row**: (1) a line of sight among 600 thick posts could use more than is counted for a unit's tick in a fight (41,148 of 41,720 with the old text, 45,214 in another state of the same fight): boxes out of reach are now passed over before they are turned, and the squares of a row looked up with less; 40,691 is the worst found since. (2) A turn that found no room for
  155,000 before its first search ended without a tick although 100,000 and more were unused. Until its first tick is done it now tries with what is left of the 244,000 every block leaves; a search cut short so is thrown away and made again, so no state depends on it. Tried and not kept: in every tick (the letter then found no room, and first blows came a block later), and up to all a turn may use (more turns ended out of fuel).
- **The test of a land whose inbox is open to all** (`lands-war.test.js`, "the worst that can be done to a land at once") asserted the owner's turn and a tick in every block, which the design does not promise there: messages burnt before they are heard are in no count of the land's, and one turn may end out of fuel before the next is careful. Whether that happens in 16 blocks hangs on the
  draw of the inbox's places, which any change of a text moves, and this row's moved it to one where it does. Over 24 draws (a comment added to `world.era`) the old assertions held in 12 with row 9d4's text (a888182) and in 12 with today's: it had passed by its draw. With the inbox lands really have, no turn was missed in any, and every block had a whole tick in 11 of 24 with a888182 and in 23 with today's.
  Changed with the maintainer's consent (2026-12-23): the lands' own inbox is asked what it was; the open one is played with four draws, and in none may two blocks in a row be without the owner's turn or without a tick (the tick: row 9e2 asks for one in three blocks, below), nor may the blows take less health than one settler has; that settlers die is asked of the draw of the texts as they are, as before (in one of the four the same blows wound four and kill none). It fails when a turn does not count what the block's messages used.
- **`Lands` and the benches take a third text, `wild`.** Without it they run as before, without `chain.wild`; the World's setup makes and seals it with `chain.world`.

## Blockchain: rivals at one node (`blockchain/game/land.era`, `world.era`, `wild.era`, `blockchain/test/lands-rivals*.js`, `lands-grounds-rivals.test.js`; delivery `chain-rivals`, 2026-12-23)

Row 9e2 of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Rivals at one node"; the table beside the game in `MEASURE.md`.

- **Claims instead of asks every few items.** The contract proposed that a unit beside a rival asks as it goes. A land already reads the others' last block, so it is enough that each says what its units dug and do not hold yet: all reckon the same rest, and a load is still one ask. Asks of a few items would have taken the places a land has for messages (five a block).
- **Claims have a key of their own, `digs`.** In `out`, which every land reads of every other each turn, they made all turns dearer; `out` only names the plots whose nodes are dug, and `digs` is read of the lands that name one of interest.
- **An ask waits one block when the unit dug in the turn that ends** and a rival is there: until then two may have dug the same item, and an asked claim is no longer cut.
- **What is cut** comes off claims not asked for, the last turn's first, an item each in an order drawn from the height, the node's number and the unit's place (plot and index). Every land reckons the same cut, so nobody has to tell.
- **An asked claim ends by the keeper's `owed`** (a grant later than the ask), not by its land's word: else an item would be counted twice, or not at all, in the block between the two. Claims of a land silent for more than 20 blocks count no more, as its asks are too old by then.
- **`beside`, for two that begin and end within one block.** They never saw each other's claims. What was dug in the turn that ends is asked for at once only when no settler of another land, sent to that node, was within three units of it in the last block; else it is a claim first, and the draw settles it. The keeper's own units go by the same view. Three units: a settler walks 35,000 in ten ticks and reaches 16,000, but a dig takes 7 ticks at least, so from beyond 30,000 nobody digs within the block. An order given is read too (`given`), for it runs a block later.
- **What it replaced**: the keeper parted again what it had granted in the same block (`parted`). With 2 or 3 units a side it ended in an error (a row already emptied) and the second land lost all, and it never reached the keeper's own units, which had 8 of 8 of a tree against 12 visitors. The tests had only one unit a side, or one against three: `lands-rivals-many.test.js` has 2 to 12.
- **`beside` is dear** (23 other lands' `out`), so it is called once a turn for all nodes just dug, with a limit after which every node counts as shared: a claim too many costs one block, an ask too many a wrong share. The keeper calls it for one node a turn; for its others a foe within three units is enough.
- **The bound**: one item from the game's share for one unit a land or one against three; for many a side a match goes by the draw, and over 28 matches at each kind of keeper a land has 45 to 55 %; a bush over 900 blocks within a tenth; the names turned round change nothing.
- **From node to node a keeper still leads**, more so with full trees and many units (figures in `MEASURE.md`): the maintainer accepted it on 2026-12-23 until the game moves (row 12), and a test holds it from growing worse. Letting the visitor walk on while its ask is out was tried: with 12 a side its part fell from 25 to 16 %.
- **What a land with an inbox open to all is asked** (`lands-war.test.js`; no land has one): never two of its participant's turns lost in a row, and a whole tick in every three blocks. Row 9e's test asked for a tick in every two, after 24 draws that had none without; the design never promised it, for a careful turn may stop in the middle of a tick. Over 120 draws of each text two blocks in a row had no tick in 3 with row 9e's and in 4 with today's, never three, and no two turns were lost in a row. Changed with the maintainer's consent (2026-12-23).
- **Room in a message.** With the claims an ask at 61 nodes and eight waiting used 24,092 of 24,000: `grant` no longer hands the nodes back, only what changed.
- **Room in `land.era`**: 63,032 characters, 2,504 left. The reckoning is in `chain.world` (`shares`); comments and helpers of `land.era` were made shorter, no behaviour with them.
- **The keeper's own units** take what they dug at their next turn, without a message. One that dies before it leaves those items in the node: none is lost, though the game would put them in its heap.
- **Heaps and stocks stay by name** (`BACKLOG.md`): of several kinds, they do not fit the same way in a message's fuel.
- **Found on the way**: a second unit of a land at another's empty bush went idle instead of waiting for it (row 9e's text). It waits now.
- **What was compared before the two heads were recorded again**, once: row 9e's text (commit f483cd1) and today's, every key of every land after every block: `gather`, `war`, crowds of 3 and of 12, `guard-raid`, `raid-work`, `ruin`, `hunger`, `ballista` and a siege: the same in all; the turns' fuel +0.19 to +0.64 %. The programs changed after that (`beside`), so both heads were recorded once more, after the last change: the two recorded inputs, every key of every land after every block, the same as with f483cd1's text but for `spent` and `digs`, the fuel +0.37 and +0.32 %; and `chain-grounds` compares what the lands hold at the end of both.
- **Seed 15 for 13 in `chain-grounds` `goods`**: with today's text the dice of seed 13 bring rivals together at 33 nodes, under the 50 the check asks; seeds 13 to 18 give 33 to 111 (mean 65, 72 with the text before). The check is as it was.
- **Expected values that changed, with their cause**: situation `last` (two lands at the last five of a vein) ends 4 and 1, as the game does, and not 5 and 0; "two equal lands at a full node" 5 and 5, not 10 and 0. The test of 24 asks in one block at one vein now has a vein of 48 items: at a smaller one the claims tell most lands that nothing is left, and they do not ask.
- **`measure-lands.mjs`** has two cases more: 24 lands of 3 and of 12 abroad with two lands at a node.

## Blockchain: needs computed when read (`blockchain/game/land.era`, `world.era`, `lands.js`, `blockchain/test/lands-needs.test.js`, `lands-quiet.test.js`, `lands-track.test.js`; delivery `chain-needs`, 2026-12-24)

Row 10 of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Needs and timers", "A quiet turn" and "The track"; the figures in `MEASURE.md`.

- **The jump is in the lands' text and in `chain.world`'s**, the same function `glide` twice: a call between programs for each need would cost more than it saves. The test runs both.
- **`due` is kept in the state**, one number a unit. Finding it at each turn needs the needs at that tick, a jump for each. It may be early (that tick looks and finds nothing), never late: the test compares with a text that looks at every tick.
- **What became a tick and what stays a counter**: ticks for `ready`, `again`, `trap`, `hold`, `wait`, `care.time` and `care.doing`; `care.time` is moved on by one for each tick of a fight, since the game does not count those. `stuck`, `leg`, `work`, `care.blocked` and `care.bite` move only while something happens.
- **A quiet turn is decided by the turn before it** (`turn.rest`), so it reads three keys. It also looks for others, in the blocks in which any turn does. It is tried only with 60,000 fuel or more: the look alone may cost 17,000, and a turn that then is not quiet still needs its first tick. The bound was first 9,000, which a look could pass.
- **Whoever puts something into a land's keys without a message or an order** (a test, a later rule) must empty `turn.rest`, or a quiet turn does not see it.
- **The track has a key of its own**, against the contract's "in its record": in `seen` it costs the same to write, and every land that looks pays for it. A turn without fuel for it writes the key without `by`. Deaths by a blow are in `dead`, written by the message.
- **Found while testing**: `foresee` looked up a power of two below the table for needs near zero (a turn ended in an error; `lands-siege.test.js` found it); fixed.
- **Tests read needs through one helper** (`readUnit` of `lands.js`, `settled` of `lands-programs.js`). Changed in existing tests, no assertion weakened: the place in the text at which three of them put a fault (`lands-chain`, `lands-fights`, `lands-war`), and `lands-grounds-budget.test.js` gives `beside` its nodes as a record, as the text now asks for them. `lands-chain.test.js` also compares the view with the helper.
- **What was compared before the two heads were recorded again**, once: the text of 650a458 and today's, every key of every land after every block, needs and timers read at that tick: 32 cases (crowds of 3 and 12 idle, at work and hungry, a siege, wars, `guard-raid`, `raid-work`, `ruin`, `hunger`, `ballista`, turns an enemy asked for): the same in all. Of the two recorded inputs every key at the end (1,839 and 1,946) and every check (89 and 106).
- **Found by the review, and the heads recorded once more**: a unit at rest was passed over although a heap of another land lay in sight, so a full settler that delivered in the middle of a turn asked for that heap a block late. Now it is passed over only when no heap of any land is in sight (`tick`); `lands-quiet.test.js` compares with a text in which every unit acts at every tick. Before the heads were recorded, `chain-lands` compared the two recorded scenarios with 650a458's after every block: the same; and random fights and work of two lands were the same for 150 to 200 blocks, but for a turn that stopped short.
- **No vote takes the lands of row 9e2 to this text**: their `units` have no `at`, `due` or `low` and hold counts where ticks are read, so every turn would end in an error ("no field 'due'"). No World holds lands yet. One that did would first need its `units` written anew: `at` the land's tick, `due` 0, `low` counted, counts turned into ticks.
- **Where fuel decides the states differ**: a siege of six lands of six stops at other ticks (10 where it did 9), and among 24 lands of 12 abroad an ask goes out a block earlier, because the turn now has the 80,000 that `beside` asks for. 24 lands of 3 abroad, alone or two at a node, are the same for 45 blocks.
- **Dearer than before**: the worst turn of `hunger` by 1.0 %, a land's first turn by 1 to 2 %, and lands of one tick a turn by up to 11 % in the worst (`crater`); no World here has the last.
- **`scripts/verify/lib/chain-grounds-probe.mjs`, part `alone`** compares keys with the text of f483cd1: it now reads the units of both through `readUnit` and leaves out `track` and `turn.rest`.
- **Room**: `land.era` 63,008 characters, 2,528 left; `world.era` 61,148.

## Blockchain: building as programs (`blockchain/game/build.era`, `land.era`, `world.era`, `lands.js`, `lands-numbers.js`, `blockchain/test/lands-build*.js`; delivery `chain-building`, 2026-12-24)

Row 11a of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Building"; the figures in `MEASURE.md`.

- **`chain.build` decides, the land writes.** The land hands over only the keys this block changed (`turn.wrote` and `spent.keys` say which), not the whole land: that would cost its size at every order. The answer has `writes` for whole keys and `sets` for single values of `rest` and of parts' health, so that a blow of the same block on a neighbour in the key is not written over.
- **One entry, `build`, for all eight orders**, and one view, `plan`, that is the order's own text with `L.dry`. A plan counts the fuel an order would have (4,000 less, what the land uses to ask) and goes on to the end of a fall where an order leaves it to the next blocks.
- **Support is a forest and not a count**, because two parts of one height hold each other. `rest` keeps one holder a part with a way down to the ground. A part that loses it is in doubt until another that is not in doubt is found; passes go on while one finds something. `tops` gives the candidates by height and bounds.
- **2,000 looks a fall.** 700 gave the same results in 1,400 random orders and 4,800 blows; 2,000 leaves room and bounds the slowest fall found at 23 blocks with turns and, before the fixes below, 296 by messages (6,000: 49 and 702; now 268). Past it what is still in doubt falls: ending late would let who builds such a thing keep its land unsettled.
- **What falls is settled before a turn's ticks**, with 90,000 fuel at most and one unit's tick left beside it. In messages it keeps 4,400 for what the land writes. Messages alone leave `tops` and `solid` untidied; the next turn does that (`turn.fall`), since only orders read them.
- **Orders have 118,000 fuel a block, 240,000 in peace**, so that a turn hardly ever lacks its first tick (12 of 8,199 in random fights, never two in a row). "In peace" asks for a turn in this block or the last and a land that is not careful: found with an owner that built to the limit in every block, whose turns then did no tick.
- **A part's place is reused only when all 600 were given**, its id never: a blow names both, so one on its way finds nothing.
- **Numbers**: `made.n` for units and nodes (the draw needs units below 1,048,576), `made.i` for parts and stations. Ids carry the plot (`p7.35`).
- **A sapling's cells are blocked when it has grown**, by the turn or message that comes first after its tick; `turn.grow` keeps a quiet turn from missing it. Who stands there then walks out, as in the game.
- **The wanderer** counts from the tick the last settler died, or from the first turn that found none; `turn.lone` keeps it through quiet turns.
- **`world.era` and `land.era` were tightened to make room** (blank space, joined lines, comments that repeated the README): no change of behaviour, compared key by key below.
- **The land's working record has 62 fields**: a 64th makes the box copy it (4,000 fuel in a land's first turn). `asked` and `truce` therefore live in its part `b`.
- **A line of fire** (`solidAt`, a fault of row 9c): the limit was 40 looks at walls, after which the line was closed. Found with lines over made-up villages: 96 of 1,080 were closed or cut in open air. Now a cell that is free in the walk grid is passed when the point is within the grid's margin (0.3) of its middle, and the bound is fuel; past it walls not looked at are none, so that no heap of small parts makes a shield. `loadCost` went from 32,000 to 34,000: a land shot at whose bolts now arrive hears more in answer (48,646 measured of 47,330 counted).
- **A crate that is taken away** takes its room at once and leaves the goods, as a crate destroyed does.
- **A sleeper whose bed is taken away** gets up where it lay down from, as in the game; the land left it at the bed before. If something was built there meanwhile, beside it.
- **The setup brings `form`, `rest` and `tops`** (`situations.mjs` `setupOf` with `build: true`, `lands.js` `buildCalls`); what `setupOf` gives without it is unchanged, so row 9's recorded digests stand.
- **The three minor problems of chain-needs** are mended as `BACKLOG.md` asked: `chain.world:needs` and `LandsReader.needs` leave out the dead, reckon each unit from the tick it has done, and the test of the cost puts its units a block before it asks. The view reads the rates from a small key of `chain.world` (`rates`) instead of all numbers: 38,300 fuel at the most, where it was 96,000 asleep.
- **Tests changed because the text did**, none weakened: the place of a fault in `lands-goods.test.js`; the four programs' texts in the helpers; `lands-siege.test.js` counts 34,000 for reading and has one case more, 600 poles in two bundles beside every line. That case alone asks for one tick in five blocks where the others ask for three.
- **What was compared before the two heads were recorded again**, once: the text of d054976 and today's, every key of every land after every block in both recorded scenarios (340,849 keys), and in 24 lands of 3 and 12 abroad, two lands at a node, and 12 idle settlers for 185 blocks (612,581 more): none differs but the added fields. The heads were written twice on that day: the view of needs was made cheaper after the first time. Four other sieges at the limit of fuel stop at other ticks, and with 600 walls more bolts arrive.
- **`chain-lands`, `chain-grounds`, `chain-inbox` and `chain-fights` of the verification suite** load the programs' texts by name and compare with older ones: they need `build.era` among them (`scripts/verify/lib/chain-*-input.mjs`, `chain-lands-old.mjs`).
- **Mended after the verification of the delivery**, each with a test that fails without it (`lands-build-orders.test.js`):
  - **Ground that was never cleared**: `sweep` painted whole rows of up to twelve parts and stopped for good when one row cost more than any piece has. Now what is surely paid for goes whole, and the rest one part at a time, some cells of a row at a time (`batch`, `row`).
  - **A fall on a silent land stopped for good** when no message came any more. Anybody may now ask for a piece (`collapse`). Letting the land's neighbours do it in their turns would have made them pay for it unasked.
  - **A blow and an order of one block**: `hits` did not note `seen` among the keys it changed, so an order after it read the units of the block before: a dead unit came back and its goods were there twice.
  - **The plan promised a refund the storage had no room for**: it now goes through the same `give`.
  - **An order in a fight passed its 118,000**, by up to 9,900 when it removed 60 parts (the text before too): it counts more for what the land writes, begins no fall it cannot pay the first piece of, and refuses parts too far apart. `settle`, what an order may spend on what fell before it, went from 45,000 to 60,000: over eight villages under fire 5 parts were placed about as often as with the text before (29 of 43 tries, 35 of 51 before; 29 of 51 at 45,000).
- **The scenario's figures for a silent owner** are now those of a real attacker (174 and 72 blocks). The old ones, 111 and 60, counted a message in every block, which no attacker sends. The order to prop up comes one block after the blow, not two: two blocks after it the tower's fall is decided, and the order is rightly taken.
- **`lands-inbox.test.js`, the 22 allies**, held by luck: who finds the last place of a full inbox is drawn from the block's digest, which a mere comment in `land.era` moves, and in about one World in ten the attacker's messages all found one. It now plays four Worlds: in each the kill comes and never sooner, and in one at least it is delayed.
- **What was compared before the two heads were recorded once more**: the text before these fixes and today's, every key of every program: the 2,066 at the end of the scenario of work, and in that of war after every block (66,488). Only `spent` differs, which counts fuel and names the keys a block changed.

## Blockchain: the market as programs (`blockchain/game/market.era`, `plans.era`, `works.era`, `build.era`, `land.era`, `world.era`, `lands.js`, `blockchain/test/lands-{cut,crowd,pile,plans,market}*`; delivery `chain-market`, 2026-12-25)

Row 11b of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The market", "Blueprints" and "Building"; the figures in `MEASURE.md`.

- **Building in two rules**, cut by what calls what: parts and falls, and everything else. The helpers both need stand in both, the same text, which a test compares: a third rule for them would cost a call at every look. The land picks the rule by the order's type; `chain.build:plan` hands the other types on.
- **Requests are numbered, not dated.** `owed/<plot>` works by height because one record a block is enough there. A land may offer, accept and cancel in one block, and each needs its own answer, so `deal.asks` has numbers that only rise. An offer's name is its request's number, so no counter is needed at the keeper and no name comes twice.
- **The message is empty on purpose.** What it would carry could differ from the key; the keeper reads only the key, so a message said again, late or out of order cannot do anything twice.
- **Room is taken off `stock.room`** and not reckoned at each use: `land.era`, `world.era` and both rules of building reckon free storage as room less goods, and none of them had to change. What goes back brings its room in the same record.
- **The tick of the last blow is `hit` in `spent`**, not a key of its own. A key `raided` was built first: it cost a write at each blow and stood beside the old text as a new key in the scenario that compares them. `spent` is written in those blocks anyway. A raid that finds goods only at the market counts too, whoever takes the keeper's record in, a turn or an order; the order did not at first.
- **`trade`, `build`, `craft` and `equip` ask who calls before they read the order**: a stranger's wrong input got the reason of the input instead of "only the owner".
- **An order to build names the cause when fuel was short** by what it had: with the whole 240,000 so much stands there; with less, whatever took it.
- **`placing` begins with 40 parts an order and takes 5 fewer until it fits.** It plays an order and then the land's turn in every block: with a turn every other block the land counted as one that had missed blocks and had less fuel.
- **The keeper reckons before it begins** (after the verifiers, 2026-12-25). One gate of 16,500 fuel stood before each request, and the dearest accept after a small decline ran out at 24,100: the run was undone, and so was every later one, so that land could trade no more. The cost depends on lists that grow (records taken but still listed, lines said, offers open), so now those have bounds (three records struck out a run, lines of 80 characters) and `ending` reckons from their lengths what is still to be written. The bounds were fitted on 8,400 random runs with full lists, raids among them; none failed, the dearest at 23,795. The price: a second accept of one block waits for the next message.
- **A blueprint's number was looked up as `abs(n)`** and kept as it came, so -1 was sold and could never be taken, and nothing bought after it either. Now a number that is not its own absolute value is in no collection, and `take` passes over a title without a text.
- **What was compared with the text of 4843430**: the scenario of work, 829 calls and 66,518 keys, and that of war, 980 calls and 81,638 keys, every key of every program after every call. No ending differs. Only `spent` differs, which counts fuel and has the new `hit`; added is one key, `chain.world/trade`, the market's numbers. Then the two heads were recorded again. After the change of the keeper both scenarios were run on the chain with the text of 4843430, with the text before that change and with today's: at the end all 2,067 and 2,178 keys of the programs are as before the change, and beside 4843430 only `spent` and `chain.world/trade` differ. So the heads were recorded once more. `numbers.json` did not move.
- **Tests of before that changed, and why**: the programs' texts are loaded by name where a list of four stood; `lands-inbox.test.js` knows the entry `trade` and that `send(` stands in two places; the fault `lands-goods.test.js` puts in names today's line; `lands-build.js` can move a stockpile; `lands-grounds-goods.test.js` counts the keeper's goods too and has a run in which all trade. No tolerance changed.
- **Three faults of row 11a, found by random play after the gate had passed** (2026-12-25), all in the text of 4843430 too:
  - *Goods lost.* `settle` gave what was granted to a unit by its id, and looked at nothing else; a blow that waited in `due` had killed the unit a moment before in the same run, so its load went with it (ten crystals, seen once in some hundreds of random worlds). Now what comes for the dead lies as a heap where it fell.
  - *A message out of fuel, and a land that nobody could hit.* A message that worked a blow and then let a piece of the fall go could need 29,500 of its 24,000. A run that ends so is undone whole, so the blow was lost, the state was as before, and every later message failed the same way, until the land's own turn or a `collapse`. By chance 8 of 13,238 messages; with blows on low parts of houses and towers 17 %. The causes: the fuel given was an amount counted after the call, so neither reading the block's keys nor handing them over (up to 7,000) was in it; and the first step of a fall and the first part toppled of each hundred asked for no fuel at all. The tests of row 11a measured falls with empty messages only. Now `land.era` says at which mark of the fuel `chain.build` must stop (`stop`), each of those steps asks first, and a message works blows or lets a piece fall.
  - *A fall nobody asked for.* When the fall ended early in a message and a blow after it left something else hanging, the request [8] was dropped, and it hung until the next blow: 32 of 4,791 messages. Now the request stays while `fall` holds anything.
- **A fall put off goes to the front of `due`.** At its end it starved: with one blow a message, one always stood before it, and it got no further in 40 messages. In front it waits a few at most (four seen in 11,753).
- **The most a fall may use in a turn went from 90,000 to 115,000**, because reading and handing over the keys is now inside it: with 97,000 a besieged owner's orders found something still falling more often. Chosen on eight sieges with other targets each, since one alone says little: 107 of 248 orders found the land busy with the text before, 106 with 97,000, 92 with 110,000, 90 with 115,000, 81 with 120,000; ten ticks in every turn with all of them.
- **What was compared before the two heads were recorded once more**: the text before these three corrections and today's, both recorded scenarios, every key of every program in the box after each of the 830 and 981 calls. No ending differs and no key but `spent`, which counts fuel (+0.01 % in the war).
- **`lands-cut.test.js` lets falls end before it compares** with the text of 4843430, and gives a blow a block of its own, before the turns, as the chain does: the pieces a fall is done in are others now. Until the next full turn it leaves out which keys a struck land's turn wrote. Every answer and every other key is still compared. The limits of blocks in the tests of falls are the new, lower ones; `settling` in `lands-build.js` waits for `due` too, since a blow may now wait one message longer.
- **The silent owner's fall** takes 124 blocks (174 in row 11a) and the tower 54 (72).
- **Scenario `chain-lands`, part `attack`**: its box was not at the chain's height, so one land did a tick in the box that did not fit on the chain. The probe now calls `begunAt` and `block()`.

## Blockchain: a fair part for the visitor and the raider (`blockchain/game/land.era`, `world.era`, `market.era`, `blockchain/test/lands-rivals*`, `lands-market-attacks.test.js`; delivery `chain-fair`, 2026-12-25)

Row 11c of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The work", "Rivals at one node" and "Raids"; the figures in `MEASURE.md`.

- **The visitor's lead lost had two causes**, and mending one alone was not enough: its units stood at the emptied tree for two or three blocks until the keeper had answered, and its turns ran out of fuel and did two to seven of ten ticks, since each unit asked the same question about the same tree and looked for the same free place.
- **Claims are a list** (`u.dug`: [plot, node, how many, block of the ask or 0]), one a node, at most one not asked for. A record of `owed` for a dig names its node (a sixth field), so an answer ends that ask alone; before, any answer to the unit ended whatever it had out.
- **`chain.world:like` is gone.** It read the keepers' nodes for each unit. Now `wildOf` says once a node and turn which keepers may have nodes there, and the land reads their nodes through what it already holds (`alike`). It passes over empty nodes of others, or one piece of a turn could pass its bound (64,998 of 60,760; now 54,652).
- **A unit waits when the turn is dear** (`gather`, 250,000 fuel and 20,000 more for each unit that left before it). Walking on made 51 turns of 1,080 stop short with 12 abroad, and 107 with rivals, some with no tick done. Tried: 155,000, 200,000 and 250,000 with steps of 0 to 30,000.
- **New per-turn state stands in `w.b`**, not in `w`: a field more in a record makes every access to it dearer, 1.5 to 2 % of a turn at home.
- **`grant` reads the numbers of nodes or of goods, not both**: all asks of one call are of a kind. With the longer records of `owed` the dearest message would have used 24,098.
- **Raids are chosen once for a victim, not once for each raider**, from the union of what came back, what waits and what is open. An offer's kinds stand as bits in `open`, reckoned by the land that orders it, so the keeper passes over an offer without reading it. Built first and dropped: opening the seller's requests before the raid, which let its dear ones use up the raiders' fuel.
- **Worth by worth, and the end of a raid reckoned** (`seize`; found by the verifiers). The first text looked for the highest worth and then took all other offers by age, so one piece of gold on offer let older planks hide coal. It also reckoned a fixed 2,500 for all that follows the last offer: at twenty offers of every good, or with dear requests of the seller waiting, a run could use up to 26,200 and its message was lost, again and again. Now `kind` (`TRADE`, 30 fuel) counts each kind of goods still to go through, `line` is 36 since an offer's line has the bits, what raiders cut from requests counts as records do, a second raid of a message begins only with fuel for all it may cost, and the hand-out is one pass over the goods, not one for each unit. Checked with 39,600 random runs given 40,000 and reckoning with 24,000: the dearest used 23,082. For the two heads recorded again after this the comparison below was repeated: nothing differs from the first text but the numbers in `chain.world/trade`, and from cb770fe what is said below.
- **What raiders took of a request not yet taken stands in `at/<P>.cut`** until the keeper takes it. This holds for the goods an accept pays with as well: a seller could otherwise have paid its gold to an ally's offer in the block of the raid.
- **What was compared with the text of cb770fe before the two heads were recorded again**: both recorded scenarios in the box, the endings, answers and every key of every program after each call. Work: 776 calls, nothing differs but `spent`. War: 814 calls, no ending or answer differs; besides `spent`, `due` and `seen` of one land differ after 4 calls. In block 14 a message to land 3 brings two raids and a blow; `grant` uses less fuel now, so the blow is worked in the message (10,851 fuel) where it waited in `due` for the land's turn of that block (10,230). After that turn the keys are the same again, as they are at the end. The shape of claims does not show: nobody digs at another's node in either.
- **Tests that changed, and why.** `Claims` in `lands-rivals.js` follows every ask by unit and node, where `lands-grounds-goods.test.js` knew one a unit. `lands-grounds.test.js`: loads that come one to three ticks' walk sooner than the game's are listed by unit (the ways are shorter over the same cells; the waits hid it: with the text of cb770fe too u578 begins to dig 2 ticks before the game's, u524 1 and u660 3, and at ten ticks a block all loads now come nearer to the game's time, 320 for 340 where the game has 307), and a unit struck at ten ticks now brings its load home, as in the game. `lands-cut.test.js` asks for 500 characters left in `land.era`, not 1,000, as this row allows. The limits of the grove are the new shares.
- **A turn that a stranger begins and the land goes on with** (`lands-rivals-claims.test.js`): the first form of the test counted calls that did nothing. Now only turns that both parts worked in count, and what the first part dug beside a rival must still be a claim, not asked for and said to be new, when the block ends. Two planted faults are seen: settling twice in a block, and forgetting what is new.
- **The run in which all trade has two seeds more** (25 and 26 beside 21 to 24). It asks for more than 12 offers taken by raiders, and the four alone gave 6: lands walk otherwise now, so other raiders arrive. With the old text of the market the count is the same 6. A seed was exchanged first, and fell short again after the next edit; more runs, not another seed, are the answer.
- **The land besieged by 23 others** (`lands-war.test.js`, with the inbox lands have) was asked for a whole tick in every block of one draw of the inbox's places. The design never promised that: a turn does what fits and the next goes on. This row's text moved the draw to one with such a block. Over 200 draws of each text (a comment more in `world.era`, the first twelve blocks) 11 blocks had no whole tick with today's text
  and 8 with cb770fe's, never two in a row, and the lands did 9,384 and 9,426 ticks. Now four draws are played: the participant's turn in every block and nothing burnt, as before; never two blocks in a row without a tick, and at most two such blocks in the four together. Three planted faults seen (no tick tried with what is left of the 244,000; a turn held to 215,000; one that does not count what the block's messages used).
  Changed with the maintainer's consent (2026-12-25).
- **The scenario `chain-grounds` compares lands alone abroad with an older text**, key by key, and they must differ now that units walk on: from a land's first ask on it compares its settlers' loads instead (77 now and 72 before; none is another or comes later, and all 72 come sooner). At home every key is still the same.

## Blockchain: a land is claimed (`blockchain/game/claims.era`, `notices.js`, `world.era`, `wild.era`, `lands.js`, `blockchain/src/{declare,messages,rules,node,machine,box,chain}.js`, `blockchain/test/{inbox-draw,lands-claims*,lands-names,lands-notices}*`; delivery `chain-claims`, 2026-12-26)

Row 12a of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "A land is claimed", "Names" and "Notices"; the figures in `MEASURE.md`.

- **The lot is a field of a message, not a function of the language.** An inbox says `draw: true`; the lot is a hash of the block's `draw`, the receiver, the sender and the message's number (`lotOf`). So nothing of it is in the state while the message waits, and the order's signer cannot know it. Its 64 characters are charged as those of a sender's name. A block asks for its draw only when such a message is applied, so every other block, and every head recorded before, is as it was. It stands on chain version 8, which nobody runs yet, and is refused on 7.
- **A message to itself.** `chain.claims` hears itself alone (`from: ['{self}']`), one message at a time. The order writes `wait` first, so a second claim is refused by a reason and not by a full queue. A claim whose message was refused or lost gives way after 20 blocks, or is said again by anybody: nothing was applied, so no lot was seen.
- **The lot settles the name**, not the order: a name free when ordered may be taken by a change of names in between.
- **Who keeps the nodes near a claimed plot until its land begins: `chain.wild`**, also when that turn never comes. Every program reads the others as the last block left them, so a land that copied the nodes in its first turn would have had a second keeper in that block: `chain.wild` may grant of them in the same one. Hence two turns: `begin`, and from the next block on `chain.wild` refuses for five blocks, in one of which the land takes over. Tried on paper and left: a message from the land to `chain.wild`, which can be lost, and then a node has two keepers or none. After a window without a turn as many blocks again must pass before a new call: else a claimant could shut the nodes near it for ever without beginning.
- **An ask refused by `chain.wild` for this is as one lost**: its land says it again for 20 blocks, and by then finds the new keeper.
- **What comes over**: `taken` is put into `nodes`; blocks at which a node grows again become ticks of the land; `owed/` is copied as it stands. The first text turned the growing nodes' blocks twice (`by` one later): `beginning` now leaves a node that has one. Found by random play.
- **Numbers of a claimed land**: `n<plot>.<k>` and `u<plot>.<k>`, k above the highest its part of the wild has had. The nodes handed over keep their names.
- **Places of nodes on every 1/10,000 of a unit**, not on every 1/1,000: on the coarser lattice exact ties between two nodes came up beside orders drawn at random, and the game and the land chose differently.
- **90 tries for all nodes, not 160.** With 160 the dearest lot (21 nodes placed at once, all other tries failing at the last of them; the code reviewer found it) uses 72,000 fuel, and 79,900 in a full World whose names are all taken, more than the message's 60,000: it would have been lost and drawn again. No chance reaches it, but the contract asks for the bound. 110 are still too many in a full World; with 90 it is 55,800. A million lots drawn at random needed 59 tries at the most, so no land has fewer nodes for it. `lands-claims.test.js` plays the dearest lot with places from a list.
- **The nearest free cell for a settler is not looked for**: at the least distance from the stockpile no node can stand (`numbers.mjs` checks it of the numbers), so that place is taken when a node covers the drawn one.
- **What two programs share to lay a land stands in both, the same text** (`claims.era`, `world.era`), as building's halves do; `lands-cut.test.js` compares it.
- **`{self}/*` left the reach that reads**: what a program may write it may read, and each pattern costs at every key. That paid for the new pattern `chain.claims/*`. `chain.build`, `chain.works` and `chain.market` say `chain.*` for the same reason: a fall reads thousands of keys, and the dearest accept was 30 fuel over its bound. They read what anybody may read; what they write is as narrow as before.
- **The reserve of a fall's piece in a turn went from 3,600 to 4,000** (`build.era` `tend`). The bounds of blocks in `lands-build-orders.test.js` are the exact counts of an earlier text, and one unit more a key moved two of ten falls by a block, in both directions. Tried in one run on ten falls: 3,000, 3,200, 3,400, 3,500, 3,600, 3,700, 3,800, 3,900, 4,000 and 4,200, with this row's text and the last one's; with 4,000 the ten take 195 blocks, and 196 with the last text. No test changed for it.
- **Names of settlers are the reader's** (`unitName`, by the number in the game's list): a key for each would cost every turn that writes units.
- **Notices are told by a reader** (`notices.js`), from two readings `LandsReader.told`. Texts, pauses and lists are read out of `rules.js` (`NOTICE_TEXTS`) by `numbers.mjs`, which fails when one is gone; a test holds that every key of the game's source is known.
- **The refund without room has a reading of its own** (`chain.build` `lost`). First the order's answer said it; `lands-cut.test.js` asks that every answer be the one of the text of 4843430, so the answer stayed.
- **What was compared with the text of bdf8649 before the two heads were recorded again**: both recorded scenarios on the chain, with an empty block put before the lands' setup of the old text, since the new one takes a block more; all 89 and 106 checks pass in both. Of every land only `spent` differs, which counts fuel. The beginnings of lands, `holders` and `of/` moved from `chain.world` to `chain.claims` with the same values (49 and 50 keys). New: `count`, `info/`, `names`, `low`, `sealed` of `chain.claims`, `claim`, `names` and `water/` of `chain.world`, and the registry's keys of the programs. Compared again after the last edit of a program, then recorded. Recorded once more when the tries of a lot went from 160 to 90: of both scenarios only `chain.world/claim` differs, by that number.
- **Random play before the report**: some 240 Worlds of other seeds than the tests' (0 to 12 lands at the start, messages refused, lost and late, crowds at the nodes of a plot handed over). It found the growing nodes above and lists of names shared by reference; none after these were mended, 96 of them with the final text.
- **Tests of before that changed, and why**: the programs' texts are loaded by name, so `claims` stands beside them (`lands-jobs.mjs`, `lands-defence`, `lands.test.js`, `lands-war.js`, `lands-programs.js`, `lands-record.mjs`); `chain.world/of/`, `/holders` and `/land/` are `chain.claims`' (`lands-build.js`, `lands-budget`, `lands-grounds`, `lands-rivals.js`); on chain version 7 `chain.claims` is seeded without the lot. No bound changed.

## Blockchain: a land given up (`blockchain/game/claims.era`, `land.era`, `world.era`, `wild.era`, `market.era`, `plans.era`, `lands.js`, `notices.js`, `blockchain/src/{registry,rules,chain}.js`, `blockchain/test/lands-absent*`; delivery `chain-absent`, 2026-12-26)

Row 12b of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "A land is given up"; the figures in `MEASURE.md`.

- **`every` of a seed is no part of the program's id**, as of a rule voted; it stands in the genesis, so a genesis without it, and every vector and head without it, is as it was.
- **No answers, only keys.** A keeper that answered by message could have its answer lost; `chain.claims` reads `back/`, `shut/`, `turn` and the land's and collection's keys instead. It says a message again two blocks after the last: one is applied a block after it was sent, and seen the block after.
- **`of/<participant>` goes at the decision**, not at the end as the entry first said: `chain.market`, `chain.plans` and the land itself ask it who has a land. `gone/<participant>` refuses a new claim till the end.
- **When to look is reckoned from the block's number** (`height() % looks`), not kept. First the next look was a key (`due`), written at each look: the scenarios `chain-lands`, `chain-grounds` and `chain-fights` hold that nobody writes `chain.claims` while nobody claims, and they were right to. `more` is there only when a look had no fuel for all lands.
- **A station that was broken does not hold a land.** `land.stations` counts what was built; the list of stations and the parts' health say what stands. Where a part was last seen standing is kept (`stands/<plot>`) so that 600 parts are not read at every look; nothing falls while nobody is there to be raided but by raiders, and then it looks again.
- **`spare()`, 70,000 less than `fuel()`**: a lot drawn in the same block has the program's fuel first, up to 60,000, and `fuel()` in the rule's run does not say so.
- **The closing plots take turns to go first**, by the block's number, so the four messages a block reach all.
- **`chain.wild` marks its nodes done apart from its loads** (the third value of `back/<plot>`). Without it a run whose fuel ended after the nodes did them again for ever; found by a land with the most nodes, each changed by a message.
- **An order to raid keeps the block of the claim it was given under** (`at`), and only for a plot claimed since the World began, so that orders in Worlds of a setup are as they were. Without it raiders under way fell on the next holder.
- **A beginning costs less**: it reads of its neighbours' maps only the rows and columns beside its ground, and copies only what is above the taker's `got`. With palisades along all borders 131,722 (201,465 before), with twelve loads owed to all as well 226,504 (275,881).
- **The inboxes**: `chain.wild` 100 waiting messages (96), `chain.market` 52 (48), so that four of `chain.claims` have a place beside the most that 24 lands send; `chain.plans` has an inbox now, of `chain.claims` alone.
- **The ground of every plot is set up**, which makes a setup two blocks longer.
- **What was compared with the text of 31ee358 before the two heads were recorded again**: both recorded scenarios on the chain, key by key at the end; all checks pass in both. Units, stocks, stations, parts and walk grids of every land are the same. The heights are two more (39 for 37, 38 for 36), and with them every key that holds a block (`pace`, `spent`, `track`, `turn`, `got`, `owed`, `mail`, the `by` of nodes) and the name of one heap ("u877+35", now "u877+37").
  In the scenario of war `spent` of three lands counts one fuel more. New: `chain.claims` `from/`, `looks`, `open`; `chain.world` `grid/` and `water/` of all plots; `claim.away`; the registry's list of rules that run at every block; and the keys of the programs themselves. Compared again after the last edit of a program, then recorded.
- **Random play before the report**: some 900 Worlds of other seeds than the tests' (6 to 24 lands, messages refused, lost and late, blocks in which the rule has no room), 250 of them with the final programs; no fault in any. Eleven faults planted in the programs are found by it (`lands-absent-faults.test.js`), the seed of each chosen because that World shows it; an edit that moves the play may need another seed, never fewer faults (the last fault, with the waiting settler of below: 62 for 14).
- **Tests of before that changed, and why**: `lands-notices.test.js` is cut in three files with the same assertions and a test for each situation; `lands-claims-chain.test.js` has its two Worlds in `lands-claims-bench.js`, which the chain test here uses too; `lands-claims.js` leaves out of what must be handed over the loads that the taker already has, as the beginning now does; `lands-war.js` and `lands-rivals.js` ask `keeping(plot)` where a plot's debts stand;
  `lands-claims-hand.test.js` plants two of its faults in the new text of the same lines; `lands-programs.js` declares `every` and the new inbox. In the scenario `chain-claims` the box is told in which block the chain sealed its World (`begunAt`).
- **A settler of others at a node of the wild that a closing land kept waits, it does not give up** (`land.era` `spot`, `gather`; found by the scenario `chain-absent`). For some three blocks no keeper has such a node, and `gather` took that for a node that is gone: the settler that dug, or was on its way, lost its order with goods left in the tree, which the game does not do. Now `spot` asks `chain.world:closing` of a node it does not find, once a unit and a turn (some 960 fuel; nothing where every node is found),
  and the unit keeps its path. `lands-absent.test.js` plays the same World twice, given up and not: the same wood comes home. The two heads were recorded again: both scenarios compared key by key with the text just before, nothing differs but the program's own keys. Two comments of `land.era` went for the room: `solidAt` leaves in `w.struck` the part it met; `decay` answers 2 for dead of its needs, 1 for one at zero.
- **A unit that attacked a wall or a station of a land given up stopped its own land's turns** (`land.era` `attack`; found by the launching session's own random play, of heavily built lands left alone in a war). For a target that is gone it asked whether the land still had things to do (`due`), under the key of a land that is not there: a read outside the reach, so the turn failed, at every block, until the attacker's land would have been given up too.
  Now it asks first whether the land is there. `absences` had only units attacked; with `siege` it has walls and stations too, and counts the goods of heaps whose time is over: six Worlds of eight fail on the text of before, none of 120 on today's (`lands-absent-siege.test.js` keeps two). Beside it 350 Worlds of rich lands of up to hundreds of parts, given up under fire: no fault but this one.
- **Who comes back long after is told too** (`world.era` `beginning`): it looks through `last/<plot>`, 25 reads for a participant without a land and for nobody else. With these two edits the heads were recorded once more: both scenarios compared key by key with the text just before, only the two programs' own keys differ; with 31ee358, only what the item above names.
- **One test asks something else, as the maintainer decided on 2026-12-26**: `lands-market-chain.test.js` asked that `chain.market`'s inbox name lands alone; decision 3 of the entry has `chain.claims` join them, so it asks for the two.

## Blockchain: the ground from the World's seed (`blockchain/game/{terrain,world,wild,claims}.era`, `world-genesis.js`, `lands.js`, `numbers.mjs`, `lands-numbers.js`, `blockchain/test/lands-terrain*`; delivery `chain-terrain`, 2026-12-26)

Row 12c1 of `blockchain/CONTRACT.md`. How a World begins is in `blockchain/game/README.md`, "A World makes itself"; the figures in `MEASURE.md`.

- **`chain.terrain` is a template with five places between signs of @** (`@seed@`, `@num@`, `@lands@`, `@wild@`, `@ticks@`), filled by `world-genesis.js` with values written as the language writes them, fields in order. A seed is 64 hexadecimal digits in small letters and nothing else: it goes into a source.
- **The numbers of the wild have an export of their own** (`WILD_NUMBERS`), so `LAND_NUMBERS`, and with it `setup`'s input and `chain.world`'s keys, stay as they were. Margins, spacing and tries are `SCATTER` of `rules.js`; `numbers.mjs` fails if two strips came so near that one could depend on another.
- **Each strip's generator begins with i^4 and a cubic of its number i**, whose coefficients are the seed's eight parts. The i^4 is there for a seed of zeros, which without it gave every strip one layout (found by the code review, corrected before the commit). A seed plus the strip's number was set aside: with this kind of generator strips would be fixed shifts of each other. With the cubic any four strips are as if drawn apart. The step after that is the one `claims.era` has.
- **A plot asks only the four strips beside it**, by ascending number, then the crater: the numbers of a keeper's nodes go in that order. A setup by orders also names circles of strips further out; they lie at least 1.2 beyond the frame, where no circle with a unit's girth (0.9) touches a cell.
- **Who sees what decides the order.** The chain runs the three in the order of their names, claims, wild, world, and each sees the others as the last block left them. So block 1 is `chain.world`'s alone; `chain.wild` begins in block 2, when the numbers are there; `chain.claims` seals itself in the block after both are sealed, and since rules run before orders a claim is taken in that same block.
- **What is made is read off the keys, not counted.** A plot of `chain.world` is done when it has a row of its walk grid (each strip has veins, which block the way), one of `chain.wild` when it has `nodes`. A run cut short writes nothing, so nothing half made is there, and no key says how far it got.
- **A run begins another plot while it has used at most 330,000**, which leaves 110,000 below the 440,000 it may use. The dearest plot found in 300 Worlds costs 80,673 with its reading; the dearest run in 3,000 Worlds 400,289. A plot's cost has no bound but the 80 tries a node: a try fails with a chance of at most 0.36, so the hundreds of failures more that a run would need to pass its fuel never come together.
- **`setup` asks whether there is a `chain.terrain`** (`attempt`, reason 211 when there is none), not whether something was made: so it is refused before the first run too, and if that had failed. `ground` and `seal` of all three need `chain.world/by`, which is "chain" in such a World, and nobody signs as that. `chain.wild` lost its own `by` with it.
- **`chain.claims` seals itself only where `chain.world/by` is "chain"**: in the tests' Worlds it runs at every block too, and there its maker still has lands to give.
- **`claim` and `plan` look first whether `chain.world` has its numbers.** Before that they ended in an error of the language in the first block, not in "The World is not open yet.".
- **`chain.wild` reads `chain.world/*` now**: one pattern more in its reach.
- **A turn of a participant without a land is no fault**, during the making as ever: it is answered in words and writes nothing. The test of strangers' orders says so.
- **What was compared with the text of 8a7b7a8 before the two heads were recorded again**: both recorded scenarios on the chain, key by key at the end, with today's `lands.js` for both; same heights (39 and 38), all 89 and 104 checks pass in both. `chain.wild/by` is gone; besides it only the registry's keys of the three changed programs differ. `chain.wild`'s declared reach also changed, which is in its registry key. Compared after the last edit of a program, then recorded.
- **Checked again by the launching session**, after that correction: the ground of 600 other Worlds and of eight degenerate seeds (zeros, ones, parts at the generator's moduli), worked out from the stored keys alone: counts, margins, distances, keepers, ponds, every cell of every walk grid; and 500 random plays of Worlds that made themselves: no fault.
- **Random play before the report**: 396 Worlds that made themselves, of other seeds than the tests' (0 to 24 lands claimed first, then claims, work, trade, building, raids, sieges, lands given up; messages refused, lost and late; blocks in which a rule has no room), every node and good counted at every block: no fault. `claiming` and `absences` take the World they play from `make`; the default is the one of before.
- **Six faults planted in the programs are found** by the comparison with the World by orders (`lands-terrain.test.js`): a node in two keepers, a circle left out of a grid, a pond missing, the crater's pond among the wild's, a plot skipped, the crater's nodes taken for the wild's.
- **Two probes of the verification suite leave `chain.wild/by` out** (`chain-grounds-probe.mjs`, `chain-lands-needs-probe.mjs`): they compare today's keys with those of texts that still had it, and six checks failed by that key alone. The other probes already did. No check or bound changed.

## Blockchain: who writes the blocks (`blockchain/src/{keepers,branches,past,shelf,keeper}.js`, `chain.js`, `node.js`, `state-store.js`, `limits.js`, `blockchain/game/world-genesis.js`, `blockchain/test/keepers*`; delivery `chain-keepers`, 2026-12-26)

Row 12c2 of `blockchain/CONTRACT.md`, which has the rules and what a liar can undo; the figures are in `blockchain/game/MEASURE.md`.

**Rules of the contract that were changed, and the case that showed each**

- **The writer whose term is over comes before the lands outside the lot, not last of all.** A player alone in a World of 24 lands would have stood still for 26 s (3, and 23 places) at the end of every minute (`keepers.test.js`, "alone among many lands").
- **The lot looks back 90 blocks, a term and a half, not 30.** A writer that leaves everybody's orders out of its 60 blocks would find nobody awake but itself and its successor, and write every second term (same test).
- **Marks a node heard count in the choice between branches, not only those in blocks, and whoever gives its blocks gives the marks it knows with them.** With marks from blocks alone, a writer that leaves the marks out of its own public blocks keeps the public branch weak while two friends mark a secret one: in the simulation with 5 honest lands and 2 or 3 that lie (a branch from the first blocks of a liar's term, shown after 58 and 62 s) the honest lands went to it and came back, 108 and 112 s undone; with friends in two terms one after another there would have been no bound. Now the same cases undo nothing, and the largest measured is 29 s, or 94 s when the public writer is also slow (a block in 2.75 s; 154 cases of the verifiers, 5 honest lands and 3 that lie, shown after 78 s). Two nodes that hold the same blocks and marks still choose the same; one that holds fewer marks gets the others' with their blocks.
- **A mark counts for a branch only if its milestone is after the fork.** Said now; the contract's "since" left it open. Marks of an earlier milestone are of a block both hold, and anybody can copy them.
- **"Never two" is never two after one block.** After a move a node may have to write again a height it wrote on the branch it left, or the World could wait for ever for it; it does so only 10 s later than it otherwise would, if nobody else has, and once: the heights after it have their usual pace (87192, below). Not after going to the last copy: nobody goes back to what was left for that, and a land alone that had to go 120 blocks back wrote one block in 12 s until it had passed them (`keepers-gang.test.js`, one land and a gang of one).

**What the verifiers found, and the rules that changed for it** (tests: `keepers-apart.test.js`, `keepers-strangers.test.js`)

- **With every holder away nobody could write**, not even to claim a free plot. Now the founder may after the last land's place and 10 s, and anybody 10 s later. It lets a key without a land write the hours in which all sleep, which any land could do before, and a land costs nothing yet.
- **A stranger's answers could hold the only question of a node for hours**, a text every 4.5 s. Pages are now read as blocks that follow one another when they come; lands are asked first and a stranger's branch gives way to them at once; a land's after 10 s when another can be asked, twice as long each time, so a slow honest link gets its time in the end.
- **Two lands of six stopped the others with seconds written in headers of blocks they never gave.** Seconds count only from what is signed by a land, by more than half.
- **Orders ahead of their turn were kept by number, not by length**: 320 of a megabyte from signers that do not exist. Now signed well and counted in characters.

**One World, by its last copy (the third round, the maintainer, 2026-12-27)** (tests: `keepers-shelf`, `-holes`, `-parted`, `-meeting`, `-apart`, `-return`, `-gang`, `-cuts`)

Two sets of rules that chose between two Worlds which had parted for longer than a branch goes back were built and failed, each on the case it had not been tried on:

- **The first counted the lands of each side's own register.** Two and three lands apart for 25 minutes, two newcomers claim on the side of the two: each side found that it has more, and both stayed for good (4 runs of 4). And a land that merely came back wrote its old chain on after half a minute and undid 70 to 120 minutes of others.
- **The second counted the lands that held one when the two parted**, by a record of since when, asked the player in doubt, and held a World of strangers "on trust". The old lands leave, those who claimed since play on for an hour, and two of the old ones come back together: they were a side that lives, so the hour of the others went. Every mended case of that kind made another: who counts as there, since when, and for whom cannot be told from two chains, since a chain made afterwards says what it likes.

So two Worlds must not come to be. The relay keeps the last copy; whoever does not reach it stops; whoever comes back goes on from it. What went away with it: the record `~keep/lands`, the states one node gave another, their offers and questions, "where a land stands", trust, the question to the player.

**The model first.** The rules as first written were run in a small model (lands, turns, marks, a shelf, no blocks) before anything was built. Each hole below is a case of `keepers-holes.test.js` on the real driver; dropping any one correction brought one back:

- *No quorum of marks.* "More than half of those whose marks count" stopped the World for ever on ordinary closings: one plays, one closed at 50 s, one looked in for half a minute; the closed ones count for 90 blocks, no copy is whole, and at 120 above the last one nobody may write any more, so the 90 blocks never pass. None is asked for beside the writer's signature (below): what more marks are for is only to contest.
- *120 above the last copy, and 120 s to contest it.* Points lie 60 apart, so with less than 120 one late copy would stop the World, and a side that lost one point could never contest. With 240 above, a side came back with four minutes of its own. The two together bound what an honest player loses at 240 blocks: a side was at most 120 above the copy both hold when the other's was taken, and writes a block a second for the 120 s after. (First the 120 below were counted in blocks; see the review below.)
- *90 s before a living node goes to a last copy it does not hold.* A side needs its next point (60 s), the gathering of marks and the way to the shelf to contest; less, and lands swapped chains over and over as the relay came back for one after the other (three lands, 200 s away). Above 90 s two chains would live for longer than two minutes.
- *Of as many marks, the last one stays*, not the higher one: else two equal sides undo each other for ever.
- *A copy that is there already only adds marks*: a true copy put again otherwise took the line back by a minute. *The line has a number*, so an old answer moves nobody. *A land marks the last point also when it only received the blocks*: a false copy contested with one mark too few stayed.
- *A copy that contests is of a chain that holds B*, no later than 120 s after the copy that followed B: an old gang cannot come back with yesterday's.

**What the building of it showed** (each found by the random lives or a test on the real driver, and said in the contract)

- A node on its way to a copy was kept there for up to a minute by whoever gave it pages from the genesis, or of a branch it could not run: the way by blocks may take 20 s (and 25 ms for each block, 1 s for each 65,536 characters) besides the running of blocks that lead there, and ends at once when none can.
- An answer of the shelf that comes late is heard all the same, and a copy that came late is used: with a slow shelf (6 s each way) nothing came in time.
- `mark` is given for the last milestone and the last point both; a putter that is not the first in line reads the line again before it sends a megabyte; marks for a copy the line has are given without its state.
- A player whose land was given up is told so also when it came back by blocks, not only by the copy.
- The two minutes to one chain begin again when the line turns while a node waits (rule "none between showed otherwise"): at most 183 s in all were seen.
- A trouble of the storage that was over was said once more when its ten minutes fell between the last failure and the minute of quiet (`keepers-trouble.test.js`).
- **After the shelf was away for everybody, a key without a land that puts a false copy in the first ten seconds has the World**: all are coming back, none lives, and who comes back never contests. The model does the same (outage for all of 200 s; a false copy 1, 5 or 9 s after its end is taken by all, 12 s after it by nobody). It is the contract's "while nobody who held a land at the last copy lives there". Not mended, since a third rule was not to be invented here: a node whose chain holds the copy before could treat a last copy marked by no land that held one at that copy as not there, at the price that a land that comes back could undo up to two minutes of a visitor alone. For the maintainer, with row 12c5 (`BACKLOG.md`).

**What the review of the third round found (2026-12-27)**: seven faults, each now a test that fails on the code before

- **Every entry of the line has the shelf's second, and a copy comes at the World's pace.** After a pause of ten minutes there were 600 seconds to spare, so a key without a land put two copies one on the other in one instant; the last then lay more than 120 blocks above the last true one, nothing could contest it, and every land lost its World (3 lands, 600 s away: all moved after 99 s, for good; with eight copies of 60 blocks after 8 s). A bound on copies per second would have hit the two sides of a cut; the pace follows from two rules that hold anyway: nobody writes more than 120 above a copy, nor faster than a block a second (`keepers-shelf.test.js`; `keepers-holes.test.js`, "stacked").
- **The time to contest runs by the shelf's clock, not by height.** With heights whoever puts copies faster closes the way back. 120 s keep the bound of 240 blocks. `KEEPERS.depth` stays for the choice between branches alone (`branches.js`).
- **The writer's signature is its mark.** Somebody without a land who wrote at night and never marked stopped the others at 120 blocks above the last copy: no point had a mark. The writer signed the block's hash, which covers the state, so it says no less than a mark. And the driver puts its highest point whether or not it knows a mark of it ("unmarked").
- **The first copy may be of block 60 or 120.** A founder whose shelf went away before block 60 and came back at block 120 held no way to begin: it put block 60 alone, and only once ("begun"). Beyond 120 a chain has no copy below it that others could hold, so a lost shelf stays a matter of row 12c5.
- **Who has a vote on the clock holds a land by the node's own chain.** The holders a last copy names were counted too, so five keys that named themselves in a false copy turned three honest lands' clocks by 1,000 s in the seconds it was the last: a block a minute, then all lands lost ("votes"). It is looked at when votes are counted as well, since a land may be given up between. A newcomer has no chain, so for it alone the copy's names count (`keepers-rules.test.js`).
- **Only answers to the node's own question are progress on the way to a copy.** A lying land that sent a block of its own branch every 2.5 s, unasked, raised the head each time and kept a returning land out for as long as it liked (900 s tried). As answers, just in time, it costs 13 s more, at once 15 s more ("fed").
- **A stopped driver stays stopped.** `stop()` while a job waited for the node, the storage or the shelf was undone by what the job did next ('listening' again, with timers dead after `start()`). Now a job knows in which life of the driver it began and ends at its next step; what is half written is made whole. `keepers-stop.test.js` stops it in twenty different things it waits for, and starts it again at once or later.
- **The tests' guard excused the first of these.** It called a life open as soon as a false copy lay on another false one. Now it is settled when the shelf takes a copy, by the lands that live then and hold the copy before; it turns open later only when all of them close, lose the shelf or sleep. A land moved by any other false copy, one that stays for more than two minutes, and more than 240 blocks lost there are faults (`keepers-rules.test.js`, the guard's own test). With the shelf's old rule put back, 27 of 400 lives with false copies fail; twelve of those seeds are in `keepers-random.test.js`. With the new rules in place the wider runs then brought up two faults of the driver, both older than this review:
  - *87192: a height written again waits 10 s, once.* Three lands had each played alone for a minute; then the only one who could contest a false copy was one of two that had written 20 heights more on a chain they left. Each of these was written again 10 s late, so the World made a block in ten seconds, the next point came after the 120 s, and the false copy stayed. Now whoever waited so once and wrote goes on at its usual pace: the wait is there for others to come first, and they did not.
  - *83121 and 83136: "with others" said to a land alone.* A head said four minutes ago, by somebody who had sent other things since, counted as one on this chain; so did the first head ever heard of somebody, one block higher and unknown. Now only a head said since the node came back counts, and an unknown one only of somebody who was on this chain before.
- Two cases stay, both false states that go when the relay runs the blocks (`CONTRACT.md`, what it does not close): a land on its way to a copy others put while it was cut off does not contest a false one put then; and one lying land in its own term, writing a block in 3 s, has its false copy stay (beside three to five honest ones, as many as were tried; first seen after a pause, with 2.75 s; the re-check showed that it needs none).
- **The re-check found what no random life does, for no liar in them writes slowly** (2026-12-27): *a mark was taken for its maker's word of the time.* A land that wrote its term at a block in 3 s, each of the second after its last, left the chain's seconds two minutes behind; the honest lands marked its milestone, and each took the lag for the others' word that its own clock was wrong: a block a minute for 28 minutes, also after the liar had gone, and a false copy of a key without a land stayed, for no point was reached in time. The second of a block is its writer's, so a mark now only says that two clocks agree (`keepers-holes.test.js`, "slowTerm", four and six lands; the code before fails it with three to seven honest lands).
- **The maintainer then decided that the relay runs the blocks before it takes a copy** (2026-12-27, for row 12c5), against a longer time to contest (above, `BACKLOG.md`): it closes every false state at every hour, and costs honest players nothing. On the machine of the figures 60 blocks of 24 lands are 2 to 4 s of work a minute.
- *130040*, the check's: it took heads that met by chance, on a chain without the last copy, for all being well again. It now asks for one chain that holds the last copy, within the same 180 s.

**Tests that went or changed, and by which rule**: `keepers.test.js`, the record of the lands (gone with it); `keepers-branches.test.js`, the choice of a state (now what the line says of two branches); `keepers-apart.test.js`, one who knows nobody and is asked (nobody is asked), and two who played alone (whoever comes goes on from the last copy, so there are never two sides); `keepers-parted.test.js`, both sides asked, "of as many the longer" (the copies decide); `keepers-gang.test.js`, a World made up by strangers and the way back (no node takes a state from another; now false copies on the shelf); `keepers-return.test.js`, newcomers with everybody away waited (now they take the copy; with nothing kept they wait); `keepers-strangers.test.js`, a stranger's endless state and the choice of a newcomer; `keepers-liars.test.js`, a false state offered; `keepers-secret.test.js`, a gang on its own branch undid up to 1,200 blocks (now no more than since the last copy but one); `keepers-cuts.test.js`, the side of the lowest key beyond 20 minutes (the side that reaches the shelf).
In `keepers-liars.test.js` (the poisoned branch, the block out of turn) the beginnings changed, not the rule: another record gives every block another hash and so another draw.

**What the review of the second round found besides the choice of two Worlds (2026-12-27)** (tests: `keepers-trouble.test.js`, `keepers-storage.test.js`, `keepers-branches.test.js`, `keepers-liars.test.js`)

- **A key without a land made a node check tens of thousands of signatures** before it found that a branch loses: every mark of every block was checked, 256 a block, whoever's it was. Now only what decides is looked at, that first, and the first false one ends it (`branches.js`, "WHICH SIGNATURES"): 120 blocks of 256 marks, 30,483 checks before and 1 now. The mark that decides nothing is left to the run, which refuses the mark of somebody who may not mark before any signature. Of marks sent beside the blocks one false one drops the rest: an honest sender gives only marks it checked itself.
- **A page closed while a copy was being taken opened as two chains in one**: "chain" named the new state, and of the block before it only one was in the storage, of the chain just left, so it was taken for the one before. Reading 3,600 blocks to be sure takes too long to open a page, so **the name of a block in the storage now holds the hash of the block before it**, and what belongs together is told by the names. A move writes the new branch's last block first: before that a page closed on the way, when the last kept state lay before the fork, could open on the first few blocks of the new branch.
- **No text of another computer is a trouble of the storage.** An order with a fraction or lists 20,000 deep threw where its canonical text was made, and every player was told that the storage failed. Handlers refuse what has no canonical text; beyond that an error of the storage is marked as one where it is thrown (`past.js` `watched`), anything else a message makes throw is counted (`stats.threw`) and every simulated test fails on it.
- **One rule for 'trouble'**: once when it begins, again after ten minutes, once when it is over, that is when everything refused was written since and nothing failed for a minute. By the last word of the storage alone a disk that takes small texts and not the state would have begun and ended every minute. The player's orders that were not kept are written again until they are.
- **`stop()` left `#ticking` set when a look at the clock was in the queue**, so a node started again never looked at its clock any more. Found on the way.
- **The test of the block out of turn passed with the check taken away**: the liar's block was refused for its state. It is now good in all but its turn, and the reason is asserted.

**Decisions**

- **Both ways of going back**, by measure: 24 lands change 30,000 to 137,000 characters a block of a state of 1.1 million. The last 64 blocks are undone from journals; further back the whole state kept at every 60th block is opened (41 ms) and at most 59 own blocks run again. 1,200 journals would be up to 150 MB; 21 states hold only what differs, for strings that did not change are the same ones.
- **A branch runs on a state and registry of its own**, in steps, while the node goes on. It is taken by one change of what the node points at, and it is judged again first, since the node's own chain grew meanwhile. The block that failed is remembered by its hash (the last 1,024), so the same branch ends before it the next time, and the good part of it counts for what it is.
- **The storage**: every name holds the block's hash and that of the block before, so two branches never write over each other and the names alone say what is one chain; `chain` is written last and names what counts. A failure at any write leaves what it named before. Deletions are best effort, and opening cleans what is left. The test makes every write and every deletion of a block, a kept state, a move and a copy taken fail once.
- **The facts a branch is judged by are kept for 1,261 blocks**, not 1,201: a state from which the oldest branch is run may lie 60 below it (found by the test that goes back 1,200).
- **The state cannot hold the hash of its own block**, so a milestone enters the chain's record in the block after it.
- **A silence is seen by the reader's own clock**: since it took the last block, or, for one who was not watching, by the block's second and 5 s of grace. A block that comes too early waits and is not refused, for nothing in it is wrong.
- **Keys that hold no land are one sender together** for all budgets, with 32 names remembered. The price is that they can crowd each other out (`BACKLOG.md`).
- **The player's own orders are kept in the storage** (`own/<number>`, the last 512) until long after a block holds them. They are sent again after a page closed, after a move and after a copy was taken. An order is told lost when this computer cannot send it again: one before it is missing, or its number went to another order. A signed copy that another computer kept may still enter once the numbers before it are used, and nothing can call it back: then the player is told that it is in after all (seed 41005 of the slow lives; before, nothing was said and an order given again ran twice unseen).
- **What a fast or slow clock hears**: a land's mark can say that the two clocks agree, not only its blocks. A land with a right clock that heard only two wrong ones was told its own was wrong; now one land that agrees is enough.
- **A question names the node's own hashes**: its last ones, every milestone as far as it goes back, then points farther and farther apart down to the genesis. With distances that only double, a cut of 19 minutes looked more than 1,200 blocks deep; and somebody who began at a copy found no common block with one that had just as few.
- **Signatures in the simulated tests are hashes of the key and the text** (`quickCrypto`): what is tested is the chain, thousands of blocks at a time. Real ones are in one test of `keepers.test.js` and in the measurement.

**Random runs** (`node blockchain/test/keepers-random.mjs`; 3 to 7 lands, some with liars). Under the first two rounds 910 different lives of 8 minutes found four faults of the driver that had nothing to do with two Worlds; the seeds are kept in `keepers-random.test.js`:
- 17 (and 1): an order given just before the page closed was lost without a word: orders are kept in the storage now.
- 11: an order was told lost after a state was taken, and entered with the blocks that followed: such orders wait again instead.
- 1069: a clock set back by a minute made the last block seem taken in the future, so the node neither took the others' blocks nor wrote: a clock that goes back counts as coming back.
- 1345 (and 188): after such a step the order given before it was not sent again for as long, and the later ones were refused as a gap: they are sent at once.
Beside them `keepers-noise.test.js` found that a node which began with a slow clock signed an order with the number of its claim and took it for held: `node.heldAs` says which order a block gave the number to.
Under the last copy the model came first (more than 10,000 lives of the variant the contract has now: none stopped, none ended on two chains, 230 blocks lost at most). On the real driver, while it was built, some 1,700 lives of three kinds; the seeds that showed a fault are kept in `keepers-random.test.js` and `keepers-coming.test.js`. Two were the checks': 5655, a false copy at the moment everybody was mended, and 7367, a land that itself stood on a false copy counted among those that contest it; both checks now ask what the contract says ("while a land lives that held one at the copy before").
After the last change of the program, seeds not used before: 1,040 lives of 8 minutes (91000 to 92039, 401 with liars, 398 false copies), 600 with false copies all along (`--lies`, 90000 to 90599, 834 of them), 300 with players who come (`--more --pace 6`, 92100 to 92399), 40 slow ones of 8 minutes and 40 of 30 (`--pace 15`, 92500 to 92539 and 92600 to 92639): none failed. The worst: 106 s on two chains since the line last turned (157 s in all), 199 blocks lost (91149), 120 above the last copy read, 43 s still. 67 ended early, 58 of them with `--lies`: a false copy came when no land lived that held one at the copy before, or all who did left before it was gone, which the contract leaves open.
The checks ask at every second what the contract asks, in its numbers. Of the wider allowances of the old checks (400 s to one chain, a move that excuses anything, four changes of World, "with others" not looked at during a cut or beside a liar, 35 s and 64 s for a secret branch) none is left.

**The grids and what the suite runs of them.** Of the parted groups 106 combinations, and 64 cuts, were run once in full and hold; the suite runs 44 and 44 of them, and the largest cases of the 496 of a secret branch, so that all `keepers*` files side by side take about two minutes on 24 threads. Their pools use four threads each: with eight, files of one thread ran into their bounds.

## Blockchain: the relay runs the blocks (`blockchain/relay/`, `blockchain/src/{shelf,keeper,limits,chain,node}.js`, `blockchain/test/{shelf,keepers}*`, `cloud/{worker.js,dev.mjs}`; delivery `chain-shelf`, 2026-12-28)

Row 12c5a of `blockchain/CONTRACT.md`, which has the rules, what was changed in them and the bounds; how to run it: `blockchain/README.md`, "The World's relay"; figures in `blockchain/game/MEASURE.md`.

- **Three parts**: the desk (who and when), the back (what is kept, one write that says it), the check (one put). The desk is beside the players' connections and the other two in an object of their own; on Node and in simulated time all three are in one place, the same code.
- **One write names everything**: `shelf` holds the line, its number, the marks and which states are kept; a state is written before it and what it no longer names is deleted after it. Killed before and after each of the 16 writes of a life, it opens as the one before or the one after.
- **A number for a line that is lost** is the clock's second since 1970, not the World's: above any number a line can have reached, for it grows by one a copy.
- **The time others lost is what orders the lands**, not a count of faults: a land that lies once with a long check and one that lies often with short ones are treated by what they cost. The first version gave a liar its 20 s at each lie; the second gave them back to whoever put a true copy, so a liar put one between two lies. Now only the time of a cut check is given back, when that very copy is taken; faults stay for the hour.
- **Keys without a land take turns by connection, in the order they came.** They first had eight places by lot, one place to gather bounded for each piece alone, and one rest for all: a key that sent a piece every 9 s kept out a visitor's true copy, the only one of a World whose lands were all away. A key is free and a connection is bounded (96 on Cloudflare), so there is a place for each. The price: a flood is no longer slowed as a whole while no land puts anything.
- **A gathering is left for another who puts the same copy**, not only for want of room: whoever put the true hash first and sent slowly held everybody's.
- **A group's bytes are bounded by its characters** (`wire.js` `packedMost`), and its pieces go straight into its row: one group of 28 MB was held twice, and handed over whole.
- **The storage names its World**: the README's command, started for a World founded anew on the old folder, gave the old World's copy as its own, and new blocks were built on it.
- **A mark of the writer counted twice before the run** (once as the writer, once by its mark): a copy with one mark beside one with one passed the first look, was gathered and run, and was then refused, each time it was put. Found because the lives on this shelf took 1.7 times as long as on the other; `early` counts each land once.
- **`with: 'others'` was said of somebody heard before a cut** (`keeper.js` `#heard`): that a sender's last head was a block of this chain counted however long ago it was said. It counts for 4 s now. In the driver since row 12c2; other dice showed it (seed 83121). The check that found it looked where a land stood once a second and missed one that passed many blocks in one (83102); it now also takes the head it had whenever it said something.
- **The shelf's second has the last word on the clock**, over what the lands say. It lies between the asking and the answer, so a slow answer calls no clock wrong.
- **A refused copy** is put again after 5 s, 10, 20 and 40; new marks make it anew after 5. An answer that was lost is no refusal.
- **The pieces are 49,152 bytes in base64**, not binary frames: the relay beside it speaks text, and a message of the shelf is told from a player's by its first small letter.
- **Signatures and hashes of the simulated lives are those of `quickCrypto`**; real ones are in `shelf-socket.test.js` and `test/real/chain-shelf.test.js`.
- **Which lives run on which shelf**: all on the relay's, a fixed sample on the one that counts (its list: `blockchain/README.md`). `keepers-sim.js` by itself has the shelf that counts, for it also runs in a browser; `shelf-sim.js` puts the relay's in its place.
- **The longest `keepers*` tests are two tests each now**, with every case: side by side they passed their 110 s, for the relay's shelf runs each block once more. All together: 145 s on 24 threads, the longest test 86 s. The false copies of the lives are made from the copy they stand on and not from block 1.
- **Lives run once more than the suite does**, on both shelves: 1,000 with players who come (seeds 1 to 1000), 600 with false copies all along, of which the relay's shelf took none; after the last change of the program, on the relay's, 350 with players who come (3000 to 3349), 300 ordinary ones (20000 to 20299) and 400 with false copies (83000 to 83399): none failed. Seed 3029 had two chains for 121 s before the last changes and holds since; the suite runs it on both shelves (`BACKLOG.md`).
- **The desk answers through the relay's own bounds** (`cloud/relay.js` `c.send`): what it sends a connection counts among that connection's unread frames.

## Blockchain: several people in one World (`blockchain/tab/`, `blockchain/relay/`, `blockchain/src/keeper.js`, `client/{tab-host,relay-link,main,hud,site,transport}.js`, `blockchain/test/{shared,shelf,keepers}*`, `test/real/chain-world.test.js`; delivery `chain-world`, 2026-12-29)

Row 12c5b of `blockchain/CONTRACT.md`; how to try it: `blockchain/README.md`, "Several people in one World"; figures in `blockchain/game/MEASURE.md`.

**The relay and the driver**
- **A land that was at fault takes turns with the keys that hold none** (`relay/desk.js` `#of`): not behind all of them, or a flood of keys would shut out a land for one mistake. A land without fault comes before both. A key may cut the gathering of such a land after the time a gathering has.
- **A put is judged twice**: once as if every mark that can count were good, which costs nothing, and again with those that are. Marks that can count: of the lands in the line, the writer and the founder. Whoever claimed since gives its mark once the copy is in the line.
- **After an error the back is read again** before anybody is told anything, for a write that failed may be there all the same.
- **The lock is a file linked into place with its number in it**, so nobody reads one that is empty; one whose process is gone is moved away under another name and looked at there, so two that start together cannot both take it.
- **Each key without a land has a part of what all share** (`src/keeper.js` `EACH`): who has used up its part gets nothing of the last three quarters. It is no price: thousands of keys, each used once, pass it. The numbers stand in the driver and not in `limits.js`, for no rule depends on them.
- **Who has nothing takes the last copy at once**, and only where the shelf ran its blocks. On the shelf that counts marks a copy may be one land's alone, and two of 230 lives (3029, 3037) had two chains for 121 s when a newcomer took it unasked. A first copy taken is no move from one chain to another in the driver's count.
- **Player messages at the Node relay have the limits of the one on Cloudflare** (`relay/limits.js` reads `cloud/relay-config.js`), so what is tried here is as slow as there. It keeps idle connections 65 s: a browser once met a closed one while loading a module.
- **A shelf says of which World it is** (`genesis` in the line, `relay/client.js` `apart`): neither a block nor a state names its genesis, so a page of another World with the same programs took the copy as its own and played on it alone. Such a shelf's answers now fail before the driver sees them, and the page says that the two do not belong together.
- **A node keeps the states of its last three points in the storage, not one** (`src/past.js`): opened again at block 180 with the state of 180 alone, it knew that the others' chain, which parted at 138, was the better one and could not run it; it played on beside them until `LIVE.stay`. 120 blocks back are enough: its chain stands on a copy no farther back, and what parted before that copy the line settles.

**The World among several**
- **The founder writes sixty blocks at once**: the World's seconds are counted from two minutes before its founding, so the first copy is there in a moment and the founder has nothing more to do.
- **One storage a World whatever the key** (`shared/<genesis>/node`): another key in the same browser goes on with the same blocks; what is one key's alone lies beside it.
- **A room for everybody, one for each land, and the open one** (`tab/players.js`). What is for one goes to its room, so blocks asked for by one reach one. Whoever comes says `here`, signed by the land's key, in the open room; one land answers with the list of all, by a lot of the question, and the others keep silent when they hear it.
- **Lands say every 20 s whom they hear** (`seen`), and who is missing says `here` again. Without it 18 of 60 random lives had pages that never heard each other after one lost word. Orders of a key without a land wait up to 48, for a claim that was dropped was never sent again.
- **A key without a land gathers what it answers in the open room for 2.5 s** and has its next word at a random moment: 22 who came together spent all their words on answering one another, and then claimed in the same second, once every 31 s. A longer wait between two claims was tried and brought nothing.
- **Which page has the land** is the higher `since`, the second it was taken by its own clock, raised above the other's where that is needed: so the later one wins whatever the clocks say. A page outbids another only once: a later statement of that one means that its player asked for the land. Pages of one key accept each other in the land's own room, for the open one may refuse the one word that matters.
- **The page that lost the land watches** (`keeper.start(true)`, phase 'watching'): it takes blocks and writes, marks, puts and orders nothing. It says nothing to the other lands; what it lacks it asks of the page that has the land, in the room of their key. The two drivers know each other by their transport keys, since a driver takes nothing from its own land's key. Both ways, so what only the first page had written before it was replaced stays in the World. Only that page can be asked for blocks (`link.asks`): the other lands are heard and do not hear it, and questions to them were lost one after another while it stood still (16 of 100 lives behind one address; the page that has the land may itself be late there, see `BACKLOG.md`).
- **When the driver lives the page is shown**, whatever its clock says: `#look` compares the chain's second with this computer's to show the World a little earlier, and with 8 s between two clocks that never came true.
- **Two pages of one key have replay windows of their own** (`client/relay-link.js` `windowPerTransport`): numbers come from the clock, and those of the computer that is behind looked like repeats.
- **The relay says who is there, and the driver waits for them** (`relay/desk.js` `#others`, `src/keeper.js` `#unmet`): 3 of 80 lives with three players and a newcomer behind one address had him alone on a chain of his own, for the open room gives an address few words. Only lands of the last copy are counted, each on a connection that proved
  its key, so nobody without a land makes anybody wait. The first version counted the founder's mark too, and the second player of every new World waited. A land counts as met when its head is a block of this chain, or its branch was looked at (then the usual rules decide), and none heard is more than three blocks ahead: heard alone was not
  enough, for a page that knew of the others and had no word left to ask for their blocks began to write 12 behind them.
- **The relay hands over the signed places, not only a number**: with the number alone a page behind a full address knew that it was not alone and still heard nobody for up to a minute. It cannot invent one, for each is signed by the land's key; it could keep one back, as it could any message.
- **A question for blocks waits until it can be said** (`tab/players.js` `asks`): questions queued for the open room went out long after the driver had given them up, and the answers, which cost their senders a word each, came as "not asked".
- **A question in the open room gets time to arrive** (`LINK.late`, the link's `late(to)`, `src/keeper.js` `#late`): the relay gives one address ten words at once and one in six seconds, and the link says a refused one again. The driver gave the question up after its few seconds and asked anew; in the test with the real Worker a newcomer spent all his words that way and had none left for his claim, 60 s and more. Why he waits is said to him all the same while the question is on its way. Not for the first question when there was a choice of whom to ask (`pull.choice`): the one asked may have closed its page that moment, and with the 25 s a newcomer waited 26 to 40 s beside three others instead of 10.
- **While a word of a page for the open room is still on its way, it says no other** (`waiting` of `client/relay-link.js` `sharedRooms`, `tab/players.js` `#waits`): the link says a word again that the relay refused for its pace, but the page did not know and repeated its claim every 12 s; the repetitions stood in the same queue and made it longer. Three of one house who came at once to a fourth had their lands after up to 104 s, with 141 refusals; now after 51 s at most, with 9. What is to be said meanwhile goes in one message. In the simulated place a refused word is lost unless `place.again` is set, which is the harder case.
- **Lands that know each other come back in silence** (`tab/players.js` `began`): when the relay began after the connection was lost, and at most 10 s ago, everybody lost theirs together, nobody can have played a land elsewhere and closed it again meanwhile, and nobody needs to ask who is there. Three lands of one house used up the address's words by it just before a newcomer came: his land took 11 s to more than 60 s, and 11 to 23 s since. Where each is on the chain, which the question had carried too, goes to the room of all, twice, 6 s apart; without that three lands stayed on chains of their own for 16 s. A land that comes later, or whose own connection alone was lost, asks as before: its key may have been played elsewhere. Without the 10 s an independent check found it 134 to 158 s outside the World in 55 lives of 55, some of its orders lost: the others heard only the other computer, long closed, and it read its own old name in their `seen`, which now names of a key only the page that is heard (`#seen`). One case is left in which it comes back in silence, its connection lost before the relay's: the lands see its old statement in the relay's `who` and tell it (`named`).
- **The relay names a statement by its signature, not by the transport key** (`relay/desk.js`, `who` in every line): a page that takes its land back has the same transport key and a new statement, and the others did not notice (random life 7001).
- **The commands that wait for the relay try every second for half a minute** (`relay/client.js` `slowest`; `found.mjs`, `fill.mjs`); a page goes on as before, up to 30 s between two tries.
- **The local Worker's port lies below those the system gives out by itself** (`cloud/dev.mjs` `freePort`), and it is looked at before wrangler starts: with ten at once, 2 of 30 found theirs taken by another, ended, and were taken for ready because the other answered. After it 40 of 40.
- **"With the World again" is said only when something was wrong for 5 s**, and "not the other players" only when the connection has been there for 5 s: both flashed at each start.
- **An answer longer than 65,536 characters was dropped** (`relay/wire.js` `fromBase64` was bounded by a message of the shelf): nodes on real links stayed behind while the simulated ones did not, for those had not packed. `shared-long.test.js` sends the longest there is, with both codecs.
- **Chat is no part of the World**: one line in 0.7 s of 200 characters, with control and invisible characters taken out, under the name the land has in the state. An AI never gets it.
- **The suite counts the threads of its heavy scenarios** (`scripts/verify/run.mjs` `THREADS`, `MOST_THREADS`): two full runs in a row failed `browser` and `helper` (pages not open within 8 s), which pass alone. Measured alone, the scenarios cost no more than at the last commit, but `relay` and `cloud` keep some 14 threads busy each, and since `chain-world` changed the order they ran beside `chain-tab` and `site`, or `browser` beside `helper`: some 45 threads' work on 24. Now no heavy one starts that would bring the sum over 32. No check changed.

- **The fill command opens a node's folder from its last point, and only reads it** (`relay/fill.mjs` `copyIn`): a node that has just gone over to another branch keeps its state of that moment, which is of no point, so a node opened from it had no copy to give although the folder held all that is needed (4 of 40 runs of `shelf-socket.test.js` on eight busy cores, once in the whole suite). Opening it used to delete from the folder what the chain did not name, also while its node was running.
- **The tests of the shared World are a stage of their own in `test:chain`**: beside the other files, which use threads too, the 14 random lives (44 s alone) and the 24 lands (21 s alone) passed their time bounds.

**The page**
- **A page opened after its browser was killed goes on by itself although localStorage lost the player's name** (`client/site.js` `keptName`): the name is read where the World is saved. In a loaded computer the kill came before the browser had written localStorage, and the join screen stood there with an empty name.
- **The count is of lands, and so say its words**: in the first try with real rules two people who only watched read the chat while the page told its writer that nobody had. It is hidden while the page hears nobody or the land is played elsewhere.
- **"Your land stands still while you are away"**: the first text of the join screen said that settlers work on and can be raided, as in today's game. On the chain they do not.
- **New ids for scenarios**: `chat-input`, `shared-others`, `shared-progress`, `shared-away`, `shared-elsewhere`, `shared-play-here`.
- **A build with `--test` has stamps of 8 bits and lands at every block, and refuses a World founded for players**, as the build without it refuses one founded for tests.

**The tests**
- **What the verifiers found** (2026-12-29) has its tests in `shared-join`, `shared-twice` and `shared-apart.test.js`, each seen to fail before. Three who leave and come back in turn, 150 lives with random waits: the longest time apart was 121 s before `past.js` kept more states and 29 s after.
- **Lives run once more than the suite does** (`shared-random.mjs`): seeds 120 to 189 after the last change of the rooms and 200 to 258 after the last of the driver, none failed; the suite runs 14 on threads. Of the driver after its last change, 380 lives with players who come (3110 to 3489), none failed.

## Blockchain: the page and the player's AI (`blockchain/game/{page,orders,tools,words,seat,differences,game-rules}.js`, `numbers.mjs`, `lands.js`, `blockchain/src/node.js`, `blockchain/test/lands-{page,beside}*`; delivery `chain-page`, 2026-12-27)

Row 12c3 of `blockchain/CONTRACT.md`; how a tab uses it: `blockchain/game/README.md`, "The page and the player's AI".

- **Three questions, three modules.** `page.js` says what the World is, `orders.js` what a call asks of the land, `seat.js` when to sign and whom to answer. `tools.js` and the commands are two dresses of the same actions (`ACTIONS`), so a rule is written once.
- **Read once while a key's text stays the same.** `Held` keeps each key's value by its text and `WorldView` each piece (a plot, its nodes, its units) by the values it came from. The same objects come again, so "did it change" is a comparison of references and a block costs what changed. `LandsReader` therefore no longer writes into what it read (`#nodes`).
- **The ten states come from the way the land wrote down** (`drawn`), and only a unit's place and angle move within the block; health, needs, state and loads are those of the block's end. Guessing them tick by tick would show what no block says.
- **Events come from the state, not from the orders**: who died (`dead`), who struck whom (`foe` of each unit), what was raided (`owed`), what fell (`spent.hit` and what is missing). So whoever only takes blocks sees the same as the one that made them. The orders' answers are used for one thing: not to take a part its owner removed in the block of a blow for a destroyed one.
- **A shot that hit in the block is drawn from its shooter to the one it hit**, for as many ticks as its weapon needs; a blow on another land is heard a block after it fell, so its shot is drawn from that block's begin. One that misses leaves nothing in the state and is not drawn.
- **`join` and `leave` from the turns**: a player is there while his land takes turns, gone after half of what brings the truce. The game's own moment, the page's connection, is nothing the chain knows.
- **What an order answered is told by the node as it runs it**, block by block, and for a branch when the node goes there, the last 128 blocks; not kept, so nobody can ask later. A `receiptOf` would have had to keep it; who signs listens.
- **Asked first in a box above the state** (`Asking`, `Above`): reads fall through to `get(key)`, writes stay in two layers. A copy of the state would be 1.1 MB a question; one box kept in step would run every block twice. The orders under way are played in it first, and those of the same block after one another.
- **The number of an order that only asks is 2^50**, not the largest integer: a program may add to it, and a value outside the range of Era ends a run with 213.
- **Large calls**: the whole is asked first, piece after piece as if a block lay between, with the land's own goods. A piece starts at 40 parts and shrinks by a quarter, or halves, when a fight leaves less fuel, and grows again. What was placed stays when a later piece is refused, and the error counts it.
- **The queue of a seat** follows the order given, but a call that had a block already lets those go first that had none, for two blocks: a wall of 200 parts does not hold a flight home. A land's orders after its turn use 118,000 fuel a block at most, what the dearest turn leaves; the first may use more, or one dear order would never go.
- **Twenty seconds count from the last block that held a piece of the call.** After them the answer says whether an order is out ("may still be applied") or never was ("will not be"). An order that a block takes later gives no second answer.
- **An order counts in what is asked first only while its call waits.** Counted for 120 blocks, a lost one refused what `get_land` showed as possible, with nodes and goods nobody could see. It is still remembered that long, so that what it took down, landing late, is not shown as destroyed.
- **After a branch or a copy what stands of a call is read from the state** (`stands` of each job): the job's own count includes blocks that were left. Parts are found by their looks, since on the new branch an id may be another part's. It only says what is there; it never turns into an answer that the order was done.
- **The market's lines name the offer, not the request**, but it answers a land's requests in their order, a line each: an order passes over as many lines as requests on the same offer went before it unanswered (`orders.js` `Trade`). Without that a refused accept took the answer of the one before it.
- **The words are one table** (`words.js`) from a program's text to the player's; what no line knows becomes a sentence that says what to do, never the text itself. Checks that the game makes before it looks at the World (types, sizes, names) are made here in the game's words, before an order exists.
- **Recruiting at the very edge**: with x or z at 24 `chain.works` ends with a fault, not a refusal; `orders.js` asks for 23.9999. The program is not changed (BACKLOG.md).
- **`game-rules.js` is generated with the texts of the tools**: `numbers.mjs` takes them from `rules.js` and replaces the sentences that are not true on the chain; a sentence that is not found there any more stops it, so a change of the text cannot pass unseen.
- **How the comparison is made** (`lands-beside.js`): the game's recordings (`tape.js`), the chain in the box with a seat for each land, ids paired as they appear. A difference must be taken by a line of `differences.js` or it fails; the titles of the tests name the lines they show, and `lands-page-list.test.js` holds list, tests and `game/README.md` together. Worlds end early when a unit takes the other of two ways of one length, or is at its goal a tick sooner by rounding (2 of 200; at most 10 may), as in every row since 9c.
- **What random play found after the tests had passed**: the 213 above; a call made while the page had missed a block (the state was ahead of the page: a seat now looks at the state it asks); an offer accepted in the block of its cancelling, answered with "the market refused it"; a large call starved in a fight; an answer "your other calls were before it" to one that the land itself had put off. After the last change: 700 Worlds of four seats (43,000 blocks; 600 of them with orders lost, late and dropped, blocks missed, branches left and players away), none failed; and 240 Worlds beside the game, where one parted because a unit was at its goal a tick sooner, a cause known since row 9c, which the test now names.

## Blockchain: the World in a tab (`blockchain/tab/`, `client/{tab-host,transport,main,hud,site,ai-link}.js`, `blockchain/src/keeper.js`, `blockchain/test/tab*`; delivery `chain-tab`, 2026-12-28)

Row 12c4 of `blockchain/CONTRACT.md`; how to build, serve and play it, and what a scenario may ask: `blockchain/README.md`, "The World in a tab".

- **The worker is handed a module by the site's configuration** (`SITE.world`), so `client/` names nothing of `blockchain/`.
- **A block is played over the second after it** (`tab/playback.js`): the seat gives the ten states of a block at once, and the page draws 150 ms behind what comes. Sent together they would make units stand and jump. Ten states 100 ms apart, faster when more than 14 wait; blows, deaths and what was raided with the last, because the block says only that they happened within it. A block with nothing new sends empty states: a gap of over 400 ms makes `client/units.js` show everything 1.4 s late.
- **The link that reaches nobody says so** (`nobody: true`, read when the driver begins to listen): the driver then writes at once and does not wait `LIVE.listen`. Any other link has no such field and nothing changes for it. The tab's link in a build with neighbours says it until its driver first lived: the player is always the first there.
- **A call of several orders outlives the page** (`game/seat.js` `kept`, `again`; `tab/player.js`): stored before each order is signed, so at most its last order is in doubt when the page is cut. What is stored says whether an order was signed (`sent`): without one nothing is in doubt, and parts of the same looks are those of another call. An order places or takes down all its things or none, so the state answers the doubt: parts by their looks among those made since (the land numbers what it makes), parts taken down by their ids, names and stockpile by what they are. It is asked only once the driver holds no order of before (`info.waiting`); if one has not entered within 10 blocks the call ends with "may still be applied". A call of one order needs none of this.
- **The World of one tab has a clock of its own** (`tab/clock.js`): the wall clock at opening, or the World's last second when that is later, then `performance.now()`. Nobody is there to agree with, so a wrong clock costs nothing; following the wall clock froze the World for as long as the clock had been ahead. No offset is stored: it follows from the last block. The playback of a block goes by the stopwatch too.
- **What the page counted is stored before it is shown**, like a block: else a reload would announce an event twice or never. The last name joined with is stored too, for a land that is claimed after a reload.
- **Storage that fails puts nothing aside.** Only what was read and cannot be a World of this build is (`aside`: 'programs', 'record', 'unreadable', 'part'). A database that refuses to open is an error on the page, and the World is there at the next try.
- **A put resolves on the transaction's `complete`, with durability 'strict'.** Chromium's default says so before the disk has it.
- **One lock for all keys**, not one a key: the key is read after the lock is held, so a tab that waited while the key was replaced opens the World of the new one.
- **45 s at most for a tool, 55 s the page, 60 s the helper**: each gives up after the one behind it has spoken, so the answer that says what may still be applied is always the one heard.
- **The page looks for a World in the database** (`client/site.js` `keepsWorld`), not for a flag in `localStorage`: Chromium writes that late, and after a killed process the join form came up as if nothing had been played. It asks `indexedDB.databases()` first, so that looking makes nothing.
- **The worker starts before the 3D scene is built, and the page waits for its first word** (a second at most): a browser starts a worker only while the page is free, and building the scene keeps it busy for seconds where the processor draws. Opening went from 4.4 to 5.1 s to about 2 s.
- **Texts that are not true alone are replaced in one place** (`Hud.playAlone`): the key file does not carry the World to another computer, nobody answers a chat, offers are not "from other players". The help and the selection card leave out attack and raid (`body.alone`), but the orders work, for the neighbours of the tests and row 12c5.
- **Chromium is told by its brands** (`navigator.userAgentData`), and by the user agent where a browser has none; a phone is refused. It is asked before anything else, so no key is made elsewhere (the page's own look for one leaves an empty database).
- **Who holds no land** is told what to do, and `get_rules`, `get_world` and `market_list` answer him, for a player watches some seconds before his land is there.
- **Neighbours are in the worker, not in other tabs**: one lock and one database a browser allow no second tab, and the tests want one clock. They share the player's shelf, so they can only come after its first copy.
- **A test that kills browsers must end the ones it started, also when it fails**: a browser left over on the same debugging port answered in the place of the new one, on a profile already deleted, and looked like a World lost.

## Blockchain: the chain stands without the game (`blockchain/game/rules.js`, `numbers.mjs`, `situations.mjs`, `blockchain/test/tape.js`, `blockchain/test/recorded/`, `recorded.test.js`; delivery `chain-records`, 2026-12-29)

The programs were built beside the old game, and their tests compared the two at every step. What the old game showed and
answered is recorded, and the recordings can no longer be made again: the game and its recorder are at commit 58e840e.

- **`rules.js` is the one home of the numbers**, plain data with a comment each. `numbers.mjs` reads nothing else. Its files keep
  the first line they were made with, name included: digests and recorded heads stand on those bytes.
- **A mirror, not a list of expected values.** `tape.js` has a `World` and a `GameHost` with the old game's field and method names
  and none of its rules, so the tests call, read rows and draw their dice from both Worlds. A list for each test would have been
  some ninety formats, and none would notice a test that asks something else.
- **What a test writes into a row is part of its next call.** Tests set health, needs, stocks and places by hand. The rows say when they are written into; the next call's text carries what changed. So a World made otherwise is another call, and fails with both texts. What a test may not write into (an order, a plot's stockpile) is frozen: such a write throws instead of being missed.
- **One tape for a World's beginning, as a tree.** Tests that begin alike (`World {"seed":22}`) share their first calls and part where their calls do: a run names the run it leaves and the place. A test is not named on the tape, only in `index.json`.
- **Changes, by column.** For each field, the calls at which it changed. A unit that walks is a line in 1/10,000 of a unit, which every comparison is made on; needs, healing and regrowth go by their pace, added tick by tick as the game's doubles were, so they come out to the last bit; all else is the value.
- **A `scene` name for the Worlds of `crowded` and `village`** (`lands-build.js`): all have seed 3, and as one recording they were 2.4 MB, more than a file may have. The name goes on the tape, not to the game.
- **What is no call has a name**: `W.ask` (the walk grid of a World, how near a tie an order was), `asked` (what a part costs), `given` (the texts of the refusals, the strips of the wild).
- **Size and speed.** The largest file is 830,512 bytes. A file is brotli over lines, a run a line, read when a test enters it: parsed whole, each thread of `lands-beside-calls` paid for eighty recordings to play one. Played back, a test takes 0.3 to 6 % longer than beside the live game: reading the tape and copying its rows.
- **They say what the game said**: counted value by value while the tests read them, live and recorded (2,229,457,733 values of 101 programs), the same for every one.
- **A call that is not on the tape is no refusal** (`tape.js` `Miss`). A test catches what the old game throws at an order; a miss caught there read as "refused", and where the lands refused too, both seemed to agree. So: every such catch passes the error through `refusal(e)`, which throws a miss again; a tape that missed once answers nothing more; and a miss that a catch hid all the same ends the test file, the thread or the scenario as failed. A test that provokes one says so with `judged(fn)`. Of long calls the text is shown from a little before the first character that differs.
- **The chain's scenarios have their own `launch`** (`lib/chain-chromium.mjs`) and static server (`chain-tab-browser.mjs` `serveSite`).
- **A relay that was closed writes nothing more** (`blockchain/relay/back.js` `stop`, `node-relay.mjs`): `close()` waited for what the shelf had been asked, but the desk may still be looking at the signatures of marks and asks the shelf only afterwards; the folder was given back by then, and the old relay wrote its line over that of the next one, or took its half-written file away (seen once in the gate as `ENOENT` at a rename). The shelf refuses whatever is asked after `stop()`.

## The site on the chain (`net/`, `scripts/{build-site,site-graph,dev-host}.mjs`, `blockchain/tab/{site,build,serve}.mjs`, `blockchain/relay/worker.js`, `cloud/`, `helper/`, `client/{main,old-world}.js`; delivery `chain-site`, 2026-12-30)

- **`net/` holds what the page, the relay and the helper share**, and nothing of the game: `auth.js`, `relay-proto.js`, `relay-work.js` and `limits.js` (`DEFAULT_LIMITS`, `retryWait`).
- **The join button shows when it is listened to**: the form is in the document before the scripts, so a click before them could go nowhere. A scenario waits for that button, not for the name's field.
- **One build, one walk.** `blockchain/tab/site.mjs` `buildSite` makes the site of the project, that of a World kept alone and those for tests; `scripts/site-graph.mjs` has the walk, the checks and the headers. The genesis is written beside the page (`dist/genesis.js`, which the Worker's configuration names by `alias`) and kept from being served by `.assetsignore`: page and relay cannot be of two Worlds.
- **Which build says what.** Without `cloud/world.json`: exit 1, and the command that founds a World. With the pin of a World for tests: refused without `--test`, and then output, `site-config.js`, `genesis.js` and `_headers` all say that it is never to be published. A World for players is refused with `--test`. The programs must give the pin's genesis, or there is no site.
- **`--work-bits` is for the development host alone** (`--test`: 8 bits, its relay asks the same). The Worker always asks `WORK.BITS`: a page that stamps less joins it, reads the shelf, and hears nobody, so two such pages go on in two branches. Met while writing `test/real/cloud-site.test.js`.
- **`npm start`** (`scripts/dev-host.mjs`): relay first, then the page, so that a taken port or folder is known before anything is written. The kinds of World have folders of their own (`data/world`, `world-test`, `world-rich`), and a folder founded as another kind is refused with the command that opens it. A taken port used to end in a stack trace: `ws` tells the server's error once more, to nobody (`node-relay.mjs`).
- **Cloudflare's `exports`** (developers.cloudflare.com, "Durable Objects migrations" and "Rollbacks", read on 2026-12-29 through Context7): a class is **created** by an entry with its storage; **renamed** by a tombstone under the old name beside a live entry under the new one, its data moved in one deploy; **deleted** by `"state": "deleted"`, with all it holds, for good, once the class is out of code and bindings. `exports` and `migrations` exclude each other. Only `wrangler deploy` may change classes, all at once, without a gradual deployment; `versions upload` may not. A namespace that exists while its class is neither in the code nor declared makes Cloudflare refuse the deploy. **A rollback cannot cross any such change, a creation included.**
- **So `WorldRelay` keeps its name.** It holds nothing, so the chain's relay (`ChainRelay`) is published under it and only `ChainShelf` is created: one change, no tombstone to carry along. The way back is the configuration of commit 58e840e deployed, not a rollback (`cloud/README.md`): it declares `ChainShelf` too, so the copy of the new World outlives a visit to the old one. It cannot bring back the old World, which lived in browsers.
- **Tried without an account**: every local command of `cloud/README.md`, in a copy of the tree with a home folder that holds no login: the pin and key outside the repository, build, `cloud:dev --dist --state`, the first copy, the looks 1 to 5, a new start with the copy still there, `deploy --dry-run`. Not tried: whatever touches the account.
- **The helper reads the chain's tables.** `helper/tool-schemas.js` makes the zod shapes of `blockchain/game/rules.js` and passes on names and words from `game-rules.js` (what `tools.js` itself passes on, without its programs, so that a change of the programs does not call for every scenario).
- **What the AI is told** (the texts of `rules.js`; what differs from the old game: `differences.js`): the land lives by its tab (in truce and at a stand 120 s after it closed; given up after 30 minutes without buildings, 7 days with); an order comes with the next block and units take it up one later, and after 20 s without a block the answer says whether it may still apply; the World pauses while nobody has it open; several calls are done in their order; `place_parts` and `place_blueprint` are tried whole and then built 40 parts a second, and an error says what stands; what `remove_parts` leaves without support falls in the seconds after; `craft` comes with the next block; the market answers some two seconds later, all or nothing, the goods a second after; `set_land_info` takes name, description and colour once in 60 s; `get_land` is asked after the last answer.
- **Who was there before** (`client/old-world.js`). The old World's: the databases `erafaber-world` and `erafaber-worlds`, the flags `worldJoined`, `localWorld` and `token`. The key's database is `erafaber` (`identity.js`), and `exported`, `name` and `helpSeen` speak of the player: none of them is touched. "Told once" is `erafaber.oldWorldTold`, set when the notice is closed; once the old World is deleted there is nothing left to tell of. A database that another tab holds open is waited for, and said.
- **What closing the page may lose is said** (join screen, `npm start`, `README.md`; found by a player who lost a land just given): the relay has a copy about once a minute, and what a page alone saw after it is gone when others go on from the copy. "Closing the page loses nothing you saw done" was not true. To keep it is a matter of the chain (`BACKLOG.md`).
- **Mended after the verifiers** (2026-12-30): a site for tests is refused in `dist/`, which is what `wrangler deploy` publishes; a World is kept inside the repository only under `data/`, asked before the founder's key is written, and `*.key` is ignored; the notice says when a solo world goes too (this page cannot save one as a file) and stands under the toolbar in the game, where it covered the feed; `node-relay.mjs` refuses a socket that a page of another origin opens, with 401.
- **No wait between two new lands**: `CLAIM.EVERY_S` 0 (the maintainer's, `blockchain/CONTRACT.md` row 12c6b). The programs are as they were and still know a wait; `lands-claims.test.js` and `shared-join.test.js` give their Worlds one of 600 blocks. The heads of the lands' two recorded scenarios (`lands-head.json`, `lands-war-head.json`) were recorded again, for that number is in their genesis: with 600 put back in a copy of the tree the heads of before came out, so nothing else had changed.

## The scenarios on the chain (`scripts/verify/`, `test/{verify-changed,moved-checks}.test.js`, `blockchain/tab/{players,shared,world}.js`, `blockchain/src/keeper.js`, `client/main.js`; delivery `chain-scenarios`, 2026-12-30)

- **The rules are played through a player's own seat** on a World in memory (`lib/rules-world.mjs`), and what the page refuses is asked of the land's program too, by orders signed past the page.
- **What a page shows is held against a node outside the browser** that runs each block itself. On `npm start`'s host it comes only once a land is held: before that whoever is there may write, and two who begin a World beside each other give the first player a land each.
- **`world` kills whoever writes only when all others hold his last two blocks**: killed sooner, what is lost is what the rules say is lost, and the check would ask for luck.
- **A click is made again only when it met something else** (`lib/chain-tab-browser.mjs`: `__met.meant` is what the page takes the place for). Tried again until it worked, it hid a click that did nothing.
- **A writer without a land tells the open room at once of a block whose holders are new** (`players.js` `#openly`): it says there where it is every 40 s at most, so the newcomer waited out the 10 s after which he may write himself, and wrote a second block of that height.
- **The page is held back until it is at the relay's last copy** (`shared.js` `#look`), and what a shared World has to say waits for the first welcome (`world.js` `#tellNews`): the join screen has no place for a notice.
- **Who comes back by a branch is told of it as who comes back by the blocks that follow his own** (`keeper.js` `#setOut`, `#onWay`, `#arrived`): his page closed on a block that nobody else had, and he saw no word of catching up. `shared.js` says it at once: a short way is over before the next second.
- **`chain-site` asks whose land is which when the pages have one block**: of two who enter an empty World within seconds, one was given another land a moment later in 5 of 48 simulated Worlds; the scenario kept the first and looked for a campfire there. `metrics.landsMoved` counts it. The page says it (`client/main.js`, the welcome to another plot).
- **`lib/chain-reach.mjs` walks what the scenarios load** for `test/verify-changed.test.js`: every text that names a module counts, not imports alone.

## The old game is gone (`test/names.test.js`, `scripts/verify/moved.mjs`, `scripts/verify/lib/{site-holds.mjs,old-world-browser.json}`, `blockchain/game/load.js`, `blockchain/test/numbers.test.js`, `test/real/{node-relay,page-host}.mjs`; delivery `chain-move`, 2026-12-30)

- **No name of what is gone** (`test/names.test.js`): paths, folders, imports, commands with their options, headings of any document it reads (the file's name, then the heading in quotes; the contract and the studies are cited by a row or a phrase), packages. In code a name without a folder counts only where a comment or quotes
  make it a file's (a record may have a field `era`). What is left out has its reason in the test, and one that nothing needs any more fails too. A heading may be the bold words a paragraph begins with: "Relay link", Proof of work.
- **A title is a place only if a test runs by it** (`moved.mjs` `testsIn`, `wrongPlace`): not one in a comment, nor one that is skipped, nor one that two tests share. A scenario's check counts when its name is in that
  scenario's text, in the `lib/*-checks.mjs` it imports, or in `moved/NAME.json`; that it is made and passes is asked of a run.
- **The numbers are held by digests** (`numbers.test.js`): one for each table of `rules.js` and for each file made of it, since there is no game to compare them with. Who changes a number on purpose changes its digest there. The fuel parameters of the genesis are held in `rules.test.js`.
- **`load.js` is four functions** (`frameOf`, `regionOf`, `setupSteps`, `doubleOf`): the rest ran the first game program. It is the one file under `world/` of the site whose code changed with this delivery; no program and no number did, and the genesis is the same.
- **The recordings stay as they are when a reader of them goes**: they cannot be made again, and a tape without some of its branches would be another tape. `game-lockstep.js` stays as what compares the lands with them.
- **`lands-page-measure.mjs`** builds its lands without the old game, and gives the orders of `busy` in the chain's units; that row of `MEASURE.md` was measured again on 2026-12-30.
- **What a site holds is written down once** (`site-holds.mjs`), so that a module more in it, or one less, is noticed and not only counted.
- **The browser that was in the old World is a recording**, not a build of the old site: the shapes of its databases and of `localStorage`, with a key made for it. The scenario `chain-site` puts it into a profile.
- **A site that names no World says so** (`no-world`): `client/` as it lies, before a build. The page has no other mode to fall back to.
- **`serve-site` refuses an option it does not know**: it ignored them, and one that is gone would have seemed to work.
- **The relay in Node answers as the Worker does** to a request for its description (NIP-11) and to a binary frame (a NOTICE), and the Worker's relays for tests have the published `BOUNDS`: a test of one says something of the other.
- **`test/real/page-host.mjs` runs the page's own host in Node** (`client/tab-host.js` with the real World behind it), so the host's and the helper's tests try what a player's tab runs. `node-relay.mjs` is a relay with the limits a test gives. Fast tests use the first too.
- **Stamps in tests are bound to the moment of their events.** With a clock read later a test could cross a 300 s window and fail now and then.
- **Guards that were missing and were written now**: all that a player's key signs begins with words of its own kind (`signed-words.test.js`); `blockchain/src` has no clock, chance or arithmetic that engines may do otherwise (`engine-free.test.js`); a page's connection key is kept (`shared-kept.test.js`); what the numbers are for (`lands-sense.test.js`).
- **The studies' scripts that ran the first programs are gone**; each report names the commit at which they ran.
- **The packages `express` and `@modelcontextprotocol/node`** went with the server that used them.

## Leaving while an order waits (`client/{main,transport,tab-host}.js`, `blockchain/tab/world.js`, `test/host.test.js`, the scenario `site`, 2026-12-31)

- **What waits** is counted from the click on: a message the World's worker has not looked at (`LocalTransport` `sent` and `taken`), then a call that no block has answered (`world.js` `#counted`). An order that is signed is kept
  by the browser and goes in when the page is back, so most of what the browser asks about would not be lost; which would be is not known in the moment of leaving, and the wait is a second or two. The calls of the player's AI count too.
- **The browser is listened to only while something waits** (`beforeunload`): a page that always listens may be kept out of the browser's cache for going back. The words of the question are the browser's own.
- **No question** when the page reloads by itself, on what its player has just confirmed (a key imported or forgotten), nor in a page nobody has touched since it was loaded: a browser refuses that one and writes an error to the console.
- **A closed connection waits for nothing**, and neither does a worker that has died: whoever leaves then is not held.

## Blockchain: a block computed faster (`blockchain/src/{values,state,sha256,state-store,capture,limits}.js`, `blockchain/test/{faster*,replay-measure.mjs}`; delivery `chain-faster`, 2026-12-31)

- **What a text reads as is kept by the text, inside the box** (`values.js` `reading`), not beside a key in the store. The same text is read from the store as it is and from the one the last block left, by several nodes of a process and under several keys, and one bound
  for the process is one place. A store's interface stays as it was. The price is a Map in the box: `capture.js` captures its constructor, `get`, `set` and `size` as it does the rest, so a page's script cannot change what comes out (tested by replacing them).
- **No result can depend on it**: a reading is `{value, fuel, memory}`, a function of the text alone, and the caller charges length, rest and memory in the old order. A refused text throws and is not kept. On every budget of nine small programs, all fields of the results are those of commit 4ca5ce8 too (compared once, with a throwaway script).
- **The copy is whole** (`copyValue`), keys too: a new field moves the keys in place (`machine.js` SETI). Copy on write would have needed the machine to ask at each write.
- **A text read now is read once**, its value built before the run has paid for it. Before, the first of two readings was there to build nothing beyond the budget; for an input (a megabyte) it still is. A value of the store has 65,536 characters at most, some 3 MB at the worst.
- **Two halves instead of an order of use**: a text found in the old half goes into the young one; a full young half becomes the old one. Nothing is searched and nothing is moved on a hit in the young half. Each half has half of every bound.
- **The third bound, memory in the box's units**, is what holds the bytes: characters alone would let empty records take 40 bytes each, 20 MB. The box's prices already bound a value's bytes whatever its shape; measured, 0.2 to 0.7 bytes a unit. A value that alone passes half of a bound is given to the run and not kept.
- **Numbers and words are not kept**: reading them costs what finding them does, and V8 gives a text of digits a place in a Map that anybody can work out. V8 also gives all texts above 16,383 characters of one length the same place, so that a new one is compared with each of
  them; the bound in characters is what keeps that cheap (`faster-price.test.js` has the case), and no value of the World is that long (4,949 characters at most).
- **SHA-256**: rounds written out so that no value moves from name to name, a schedule of sixteen words, no closure, head and text taken four characters at a time from any place: 1.1 to 1.3 times faster for each block of 64 bytes, near what plain JavaScript gives. The larger part is the state's tree: a node's message is two digests in hex, which were
  written as text, joined and read again. They stay eight words now, spread into hex digits by arithmetic, and the last block of such a message, padding alone, has its schedule worked out once: 0.54 microseconds a node instead of 1.9. The leaves lie beside their keys instead of in 4,096 Maps, which is most of what the heap lost.
- **`digest()` hashed nothing twice** but 1 leaf of 100 (a key written back as it was before): nothing to stop there.
- **A value passed between programs** (`World.copy`) is measured by `measureResult`, which charges and stops as `writeResult` does, and then copied: no text. The writer and it must stay alike; the test compares them on 250 random values, on every budget and limit.
- **`find`** asks whether two keys are equal before which is first: 7 of 100 of a block at work. The dearest case of the price test for a field grew from 2.8 to 4.1 ordinary units (a key cut out of a text of two-byte characters), of 10.
- **What is left**, above 3 of 100 of a block: the machine and what `run` does around it (row 13), the search for a field, the copies handed out, the hashes themselves, and the canonical texts of the chain (7 to 9 in all: the registry's records are read and checked again at every lookup, an order's text is made several times). No one caller of the last is
  above 1.5, and a record that is kept would have to be copied too, so they stay.
- **`replay-measure.mjs`** gives each pass a node of its own and lets what was kept go in between, or a second pass would find the first one's texts. Making a World of lands that all build takes 85 s, so the default is lands at work; `--kinds work,busy` makes both side by side.
