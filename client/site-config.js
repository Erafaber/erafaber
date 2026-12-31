// Which World this site is for. The build writes this file (blockchain/tab/site.mjs; its shape: SPEC.md "The site"): the World's module and texts, its pin
// when several people share it, the relay and the work that relay asks for. Here, in the source, no World is named: a page served from this folder has nothing to enter and says so (client/main.js).
export const SITE = { mode: 'chain', relays: { own: [], reserve: [] }, relayWork: {}, world: null };
