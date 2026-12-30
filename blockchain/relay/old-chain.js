// What cloud/worker.js takes from sim/chain.js, for the chain's relay (wrangler.jsonc `alias`): the name of the World its rooms are for. site.js has put the hash of the chain's genesis in `rules`: it is that. Nothing of the old chain is in this Worker.
export const genesisId = async (genesis) => genesis.rules;
