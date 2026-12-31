// The project on Cloudflare Workers: the static site of the World (dist/, served by Cloudflare's static
// assets with dist/_headers, without running this script) plus, at RELAY_PATH ("/relay") on the same
// origin, the World's relay with its shelf. The code is blockchain/relay/worker.js; this file is what
// is published, under the names that cloud/wrangler.jsonc declares. How to run, publish and go back:
// cloud/README.md.
//
// WorldRelay is the name under which the relay's class is live, so the chain's relay carries it; that
// object keeps nothing. ChainShelf keeps the shelf.
export { ChainRelay as WorldRelay, ChainShelf, default } from '../blockchain/relay/worker.js';
