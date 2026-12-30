// A thread of scenarios/determinism.mjs: lib/rules-det-play.mjs on Node's own blockchain/. job {inputs, options}: play(); {inputs, storage, blocks}: goOn().
import * as canon from '../../../blockchain/src/canon.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { MemoryStorage, Node } from '../../../blockchain/src/node.js';
import * as genesis from '../../../blockchain/game/world-genesis.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as page from '../../../blockchain/game/page.js';
import * as seat from '../../../blockchain/game/seat.js';
import { serveJobs } from '../../../blockchain/test/job-pool.mjs';
import { goOn, play } from './rules-det-play.mjs';

const m = { canon, chain, crypto, genesis, lands, MemoryStorage, Node, page, seat };
serveJobs(({ blocks, inputs, options, storage }) => (blocks ? goOn(m, inputs, storage, blocks) : play(m, inputs, options)));
