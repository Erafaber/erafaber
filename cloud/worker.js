// The project on Cloudflare Workers: the static site of the World (dist/, served by Cloudflare's static
// assets with dist/_headers, without running this script) plus, at RELAY_PATH ("/relay") on the same
// origin, the World's relay with its shelf. The code is blockchain/relay/worker.js; this file is what
// is published, under the names that cloud/wrangler.jsonc declares. How to run, publish and go back:
// cloud/README.md.
//
// WorldRelay is the name of the class that has been live since before the World was on the chain: it
// keeps nothing, so the chain's relay takes its place under that name, and only ChainShelf is new.
export { ChainRelay as WorldRelay, ChainShelf, default } from '../blockchain/relay/worker.js';
