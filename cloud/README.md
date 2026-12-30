# cloud/: the project on Cloudflare Workers

One Worker, `erafaber`, holds the whole published project (`docs/DESIGN.md`, "Architecture" and "The network"):

- **the site**: `dist/`, built by `npm run build:site` for the one World of `cloud/world.json`, served by Cloudflare's
  static assets with the headers of `dist/_headers`. Serving a file runs no code of ours and is free;
- **the relay with its shelf**, at `/relay` on the same origin: `worker.js`, whose code is `blockchain/relay/worker.js`. It
  passes the players' messages, stores none of them and logs nothing; and it keeps the last copy of the World, whose blocks
  it runs before it takes one (`blockchain/README.md`, "The World's relay").

Two Durable Objects: `WorldRelay` (every connection; it keeps nothing) and `ChainShelf` (the copy and the check). Limits, costs
and reasons: `NOTES.md`, "Cloud relay" and "The site on the chain"; `blockchain/game/MEASURE.md`, "The relay runs the blocks".

| File | What it is |
|---|---|
| `wrangler.jsonc`, `worker.js` | what is published |
| `world.json` | which World (`blockchain/tab/pin.js`). **Not there until the maintainer founds it** |
| `relay.js` | the relay that both Workers stand on: connections, bounds, players' messages |
| `relay-config.js` | the relay's limits, the client's address to a source, the headers of the Worker's own answers |
| `dev.mjs` | `npm run cloud:dev`: the Worker on this machine |
| `wrangler.old.jsonc`, `old-worker.js` | the old game's Worker, for its scenarios and tests and for the way back; goes with row 12c6d |
| `test/` | fixtures: `test/real/cloud-shared.test.js` runs the relay's tests against the old Worker through them |

## Run it on this machine

```bash
npm install
npm run cloud:dev                        # a World for tests, in a temporary folder: http://127.0.0.1:8787/
npm run cloud:dev -- --port 8788 --state DIR     # the same World again the next time, kept in DIR
npm run cloud:dev -- --old               # the old game's Worker
```

This is Wrangler's local mode: nothing is sent to a Cloudflare account and no login is needed (Wrangler fetches the public
`request.cf` sample when it starts; its telemetry is switched off). To play while working on the game, `npm start` is quicker.

`node --test test/real/cloud-site.test.js` starts this Worker on a free port, claims a land, and stops and starts it.

## Publishing on the new chain, the first time (the maintainer only)

No agent runs what is marked **account**: it creates or changes things in the Cloudflare account that is logged in on the
machine. Everything else is local. From the repository root, in this order.

**0. Have the Paid plan.** Read "What the plans mean" below first: on the Free plan the relay is expected to fail at its first
block.

**1. Found the World**, once:

```bash
npm ci
node blockchain/relay/found.mjs --out cloud/world.json --new-key ~/erafaber-founder.key
```

- `cloud/world.json` **is committed**: it holds no secret, and the page and the relay are built from it.
- `~/erafaber-founder.key` **is a secret and never goes into the repository** (any path outside it will do). It is written for
  its owner alone (mode 600) and never printed. Keep a second copy offline, such as in a password manager: only this key can
  bring the first copy, and only it can fill the shelf again if Cloudflare ever loses it. It gives no power over the game.
- The file is never written over. A World that nobody has entered may be thrown away: delete both files and found another.
- Found it when the programs are final: a site built with other programs than the World's stops with "another version of the game".

**2. Build and check:**

```bash
npm run test:all && npm run verify       # all green
npm run build:site                       # dist/; it must say "founded for players"
```

**3. Rehearse** with the very files that will be published, on this machine. In one terminal, then in another:

```bash
npm run cloud:dev -- --dist --state /tmp/erafaber-rehearsal
```

```bash
node blockchain/relay/found.mjs --world cloud/world.json --key ~/erafaber-founder.key --relay ws://127.0.0.1:8787/relay
```

Open <http://127.0.0.1:8787/> in Chrome and enter. Nothing done in the rehearsal is in the published World: the two only begin alike.

**4. Look at the bundle, then publish:**

```bash
npx wrangler deploy --config cloud/wrangler.jsonc --dry-run --outdir /tmp/erafaber-bundle    # publishes nothing
npx wrangler whoami                                  # account: the one you are about to publish to
npx wrangler deploy --config cloud/wrangler.jsonc    # account
```

The dry run must list two bindings, `WORLD_RELAY (WorldRelay)` and `CHAIN_SHELF (ChainShelf)`. This deploy replaces the old
site at once and creates `ChainShelf`; it has to be `wrangler deploy` (not `versions upload`, which cannot create a class).

**5. Bring the first copy**, right away: until then the relay holds no World and nobody can enter.

```bash
node blockchain/relay/found.mjs --world cloud/world.json --key ~/erafaber-founder.key --relay wss://erafaber.gmvale.workers.dev/relay
```

It answers "The relay holds the first copy, of block 60: the World is open". Run again, it says that the relay holds the World already.

**6. Look at it** (next section), and commit `cloud/world.json` if you have not yet.

**Later versions** of the page or the relay are steps 2 to 4 with the same `cloud/world.json`. The World goes on: its copy is
in `ChainShelf`, which a deploy does not touch. Never found a second World for a new version.

**The address** is `https://erafaber.gmvale.workers.dev`. It stands in `helper/link.js` `DEFAULT_ORIGINS` (the helper accepts only
the published site's pages): if it ever changes, change it there in the same change.

## What to look at afterwards

With `U=https://erafaber.gmvale.workers.dev`:

1. `curl -sI $U/`: 200, `content-security-policy` with `connect-src 'self' ws://127.0.0.1:* ws://localhost:*` and no other
   host, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`.
2. `for f in _headers genesis.js .assetsignore; do curl -s -o /dev/null -w "$f %{http_code}\n" $U/$f; done`: 404 each.
3. `curl -s $U/site-config.js`: its `genesis` is that of `cloud/world.json`, and nothing in it says TESTS.
4. `curl -s -H 'Accept: application/nostr+json' $U/relay`: `max_message_length` 40960, `max_subscriptions` 2, `restricted_writes` true.
5. `node scripts/measure-relays.mjs --relay wss://erafaber.gmvale.workers.dev/relay --seconds 10`: none refused, echo in tens of
   milliseconds.
6. Enter in Chrome with two profiles: a land for each within a minute; each sees the other. In the developer tools: no error of the CSP, one WebSocket, to `$U/relay`.
7. **The check of a copy**, which is the open question of the plan. Stay in the World for five minutes, close every page, wait a
   minute and open one: it must go on near where it was, not at block 60. In the dashboard, Durable Objects, `ChainShelf`: no
   errors "exceeded CPU time limit". If there are, the relay takes no copy and forgets what everybody saw as soon as all leave:
   change the plan, or go back.
8. Addresses cannot be forged: hold WebSockets to `/relay` from one machine until one is refused with 429 (40 an address), then try
   one more that sends its own `CF-Connecting-IP`, `CF-Connecting-IPv6` and `X-Real-IP`. It must be refused (429, or 403 from Cloudflare). If it
   opens, every limit by address is void: go back.
9. In the dashboard: Observability off; Metrics with requests for `/relay` only; the day's requests and duration against the plan.

## What the plans mean

Computed for one World, all day (`blockchain/game/MEASURE.md`); measured only on Cloudflare's local engine.

| | Free | Paid (5 dollars a month) |
|---|---|---|
| Requests | 100,000 a day: some 17 lands with their page open all day; 24 need some 130,000 | 1 million a month, then a few cents; 24 lands all month some 4 million, 45 cents |
| Seconds awake | 13,000 GB-s a day; the relay takes up to 10,800 while anybody plays, the shelf some 450 | 400,000 GB-s a month; some 337,500 |
| **Computing** | 10 ms a request, and Durable Objects "have the same per invocation CPU limits as any Workers do" (Cloudflare's Durable Objects FAQ). A block takes 28 ms or more to check: **expect the Free plan to fail**, until look 7 above shows otherwise | 30 s a request: a copy of 60 blocks takes 1.7 to 8 |

Over the Free plan's day everybody is turned away until midnight UTC, and the World stands still; it goes on from its last copy or from what a page still holds.
A second Worker with a relay in the same account counts together with this one.

## The way back

**Between two versions of the new site** (both with `ChainShelf`):

```bash
npx wrangler deployments list --config cloud/wrangler.jsonc                                      # account
npx wrangler rollback <version-id> --config cloud/wrangler.jsonc --message "why"                 # account
```

The World stays as it is: a rollback changes code and files, never what a Durable Object holds.

**To the old game.** `wrangler rollback` refuses to go back over the deploy that created `ChainShelf` (Cloudflare: rollbacks cannot
cross a change of the classes). So the old site is built and published again:

```bash
npm run build:site -- --old
npx wrangler deploy --config cloud/wrangler.old.jsonc --dry-run --outdir /tmp/erafaber-old       # publishes nothing
npx wrangler deploy --config cloud/wrangler.old.jsonc                                            # account
```

- That configuration still declares `ChainShelf`, with a class that does nothing, so the new World's copy waits there untouched. **Never
  take `ChainShelf` out of a configuration, nor write `"state": "deleted"` for it**: Cloudflare would refuse the deploy, or delete the copy for good.
- Forward again: `npm run build:site`, then `npx wrangler deploy --config cloud/wrangler.jsonc`. The World goes on from its copy.
- **What it cannot bring back**: the old World lived in its players' browsers alone. Who pressed "Delete the old World from this
  browser" has none; if nobody kept one, it is gone. What was built in the new World is not in the old one.

**When the shelf has lost its copy**, the founder's key gives it another (`blockchain/README.md`, "When the shelf was lost"). It has to come
from a node or relay that holds one: no command takes a copy out of a browser or out of Cloudflare yet.

**To take everything offline**: disable the `workers.dev` route in the dashboard (Settings, Domains & Routes): the copy stays.
`npx wrangler delete` also deletes the World's copy, for good.
