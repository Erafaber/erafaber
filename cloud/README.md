# cloud/: the project on Cloudflare Workers

One Worker holds the whole published project (`docs/DESIGN.md`, "Architecture" and "The network"):

- **the static site**: `dist/`, built by `npm run build:site`, served by Cloudflare's Workers static
  assets with the headers of `dist/_headers` (Content-Security-Policy and the rest). Serving a file
  does not run any code of ours and is free;
- **the relay function**: `worker.js`, one WebSocket endpoint at `/relay` on the same origin. It runs
  `RelayCore` (`sim/relay-proto.js`, the same code as `scripts/dev-relay.mjs`), passes ephemeral
  events between players, stores nothing, decides nothing about the game and logs nothing.

Every connection of the World meets in ONE Durable Object (`WorldRelay`, named from the World's
genesis id), so rooms and limits are shared. The decisions, the limits and their reasons, the costs
and what Cloudflare records are in `NOTES.md`, "Cloud relay".

The relay of the World on the new chain (`blockchain/relay/worker.js`) is another entry with a configuration of its own. It extends
`WorldRelay` through one line here (`c.send`), is not published yet, and nothing of it is in this Worker.

| File | What it is |
|---|---|
| `wrangler.jsonc` | The Wrangler configuration: assets `../dist`, the Worker first only for `/relay`, the Durable Object, Workers Logs off, no preview URLs |
| `worker.js` | The Worker (`fetch`) and the Durable Object class `WorldRelay` |
| `relay-config.js` | The relay's limits (`cloudLimits`), the Worker's own bounds (`CLOUD`), the client address (`CF-Connecting-IP` only) to a source (`sourceOf`: IPv4 whole, IPv6 by its /64) and a wider group (`prefixOf`: IPv6 /48), headers of the Worker's own answers |
| `dev.mjs` | `npm run cloud:dev`: the Worker on this machine with `wrangler dev --local` |
| `test/` | Test fixtures: `test/real/cloud-shared.test.js` runs the relay tests of `test/real/relay.test.js` against the Worker through them |

## Run it on this machine

```bash
npm install
npm run cloud:dev            # builds dist/, then http://127.0.0.1:8787/ and ws://127.0.0.1:8787/relay
npm run cloud:dev -- --port 8788 --no-build
```

This is Wrangler's local mode: workerd and Miniflare simulate the Worker, the static assets and the
Durable Object on this machine; nothing is sent to a Cloudflare account and no login is needed
(Wrangler still fetches the public `request.cf` sample from Cloudflare when it starts). Telemetry is
switched off (`WRANGLER_SEND_METRICS=false`). The page served there lists `/relay` first, so its
link talks to the local relay.

`node --test test/real/cloud.test.js` starts its own local Worker on a free port, with the test controls
on (`--var ERAFABER_TEST:1`; never in `wrangler.jsonc`), on a site built into a temporary folder.

## Publishing (the maintainer only)

Nothing in this repository publishes by itself and no agent runs these commands. They create or
change things in the Cloudflare account that is logged in on the machine. Run them yourself, in
this order, from the repository root:

```bash
npm ci
npm run test:all && npm run verify      # all green before anything is published
npm run build:site                      # dist/ with the relays: /relay first, then the public reserve
npx wrangler whoami                     # the account you are about to publish to
npx wrangler deploy --config cloud/wrangler.jsonc --dry-run --outdir /tmp/erafaber-bundle
                                        # bundles without publishing: read the size and the bindings it lists
npx wrangler deploy --config cloud/wrangler.jsonc
```

**Before the first `deploy`:** when the account has no `workers.dev` subdomain yet, the first `deploy`
stops and asks, interactively, for one to register. Choose it with care: it is public, it is part of
every address of the site and the relay (`https://erafaber.<your subdomain>.workers.dev`), and the
helper's origin list and the players' saved links depend on it (look at it, or set it, beforehand in
the dashboard: Workers & Pages, Settings, Subdomain).

The first `deploy` creates the Worker `erafaber`, its Durable Object namespace (`WorldRelay`,
SQLite-backed, storing nothing) and the address `https://erafaber.<your subdomain>.workers.dev`.
Each later `deploy` uploads a new version (site and Worker together) and makes it live at once.

**The published address is `https://erafaber.gmvale.workers.dev`** (first `deploy`, 2026-12-15). It stands in `helper/link.js`
`DEFAULT_ORIGINS` (the helper accepts only the published site's pages), in the NOTES.md line about the
helper's published origin and in `docs/plan/stage2.md` ("The AI helper"): if the address ever changes,
change them in one change, run the tests and publish again.

### What to check after publishing

1. `curl -sI https://erafaber.<subdomain>.workers.dev/`: 200, with `content-security-policy`
   (`connect-src 'self' wss://relay.primal.net ...`), `x-content-type-options: nosniff`,
   `referrer-policy: no-referrer`, `permissions-policy`, `cache-control: no-cache`.
2. `curl -s -o /dev/null -w '%{http_code}\n' https://erafaber.<subdomain>.workers.dev/_headers`: 404.
3. `curl -s -H 'Accept: application/nostr+json' https://erafaber.<subdomain>.workers.dev/relay`:
   the NIP-11 document, `max_message_length` 40960, `max_subscriptions` 2, `restricted_writes` true.
4. `node scripts/measure-relays.mjs --relay wss://erafaber.<subdomain>.workers.dev/relay --seconds 10`:
   commands and blocks accepted, none refused (`OK false`), echo in tens of milliseconds.
5. Open the site in Chrome and Firefox: the game starts; in the developer tools, no CSP error in the
   console, and (once the game opens its link, delivery `one-world`) one WebSocket to
   `wss://erafaber.<subdomain>.workers.dev/relay` and none to the reserve relays.
6. Addresses cannot be forged. From one machine, open WebSockets to `/relay` and keep them open until
   one is refused with 429 (`CLOUD.maxConnectionsPerSource` places an address, 40; an open game tab
   behind the same address holds one), then one more that sends forged `CF-Connecting-IP`, `CF-Connecting-IPv6` and `X-Real-IP` headers
   (another address in each). It must be refused (429 from the relay; Cloudflare itself answers 403 to a client-sent
   `CF-Connecting-IP`). If it opens, Cloudflare passes
   client-sent address headers through, every per-address limit is void, and the relay must not stay
   live: roll back (below) and report it.
7. A client that never reads. From one machine, open a raw WebSocket to `/relay` that subscribes to
   kind 25910 and then never reads (as `test/real/cloud.test.js` `rawNonReader`), and publish about 20 MB
   of events it matches from another connection over a minute. Expected: it is closed (1008), and its
   place stays taken (with the address's other places filled, one more gets 429) until its TCP connection ends. Note how
   long Cloudflare keeps such a connection open (the relay frees nothing on a deadline; `NOTES.md`
   "Cloud relay", Unread frames) and whether the Durable Object's memory in Metrics grows with it.
8. In the dashboard (Workers & Pages, `erafaber`): Settings shows Observability off; Metrics shows
   requests for `/relay` only (static files are not Worker requests); Durable Objects shows the
   `WorldRelay` namespace with one object and no stored data. Account home, Workers plan usage: the
   daily requests and Durable Object usage against the free plan (`NOTES.md`, "Cloud relay", Cost).

### Rolling back

```bash
npx wrangler deployments list --config cloud/wrangler.jsonc     # the versions, newest first
npx wrangler rollback <version-id> --config cloud/wrangler.jsonc --message "why"
```

A rollback makes an earlier version (its Worker code and its static assets) live at once; the 100
most recent versions are available. It is refused when the Durable Object declaration (`exports` in
`wrangler.jsonc`) changed between the two versions. The relay holds no data, so rolling back loses
nothing but the connections, which the pages re-open by themselves (or use the reserve meanwhile).
Pages loaded before a rollback may still ask for files of the newer version: reload them.

To take the project offline entirely, disable the `workers.dev` route in the dashboard (Settings,
Domains & Routes) or delete the Worker (`npx wrangler delete --config cloud/wrangler.jsonc`, which
also deletes its Durable Object namespace). Players then keep their worlds in their browsers; with
the site gone nobody can load the game.
