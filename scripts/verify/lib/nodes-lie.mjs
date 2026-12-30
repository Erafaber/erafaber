// A land that lies to the relay (scenarios/world.mjs): at the World's next point it puts the true blocks up to there as a copy, the last of them with a state that its orders do not give, signed anew by the land that wrote it.
import { blockHash, readBlock } from '../../../blockchain/src/chain.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { forged } from '../../../blockchain/test/keepers-bench.js';
import { sleep } from './check.mjs';
import { Asker } from './chain-shelf-lib.mjs';
import { until } from './nodes-live.mjs';

const TRY = 500; // ms between two tries: a World that was kept just now is not kept again at once, and the true copy has to wait as well

/** textsTo(after, height): the World's blocks after `after` up to `height`, or null while nobody holds them; signers: every land's, by its key; who: the liar. {height, true: the hash of the block there, why: what the relay said of the lie} */
export async function lieAtNextPoint({ genesis, signers, textsTo, url, who }) {
  const a = await Asker.to(url, who, genesis);
  try {
    const { line: [last] } = await a.read(), point = last.height + KEEPERS.point; let list = null;
    if (await until(async () => { list = await textsTo(last.height, point); return list !== null; }, 90000, 200) === null) throw new Error('the World does not come to block ' + point);
    const real = readBlock(list.at(-1), 9).block, text = await forged(list.at(-1), (b) => ({ state: (b.state[0] === '0' ? '1' : '0') + b.state.slice(1) }), signers.get(real.author)), b = readBlock(text, 9).block;
    const put = { block: b, from: [last.height, last.hash], hash: blockHash(b), marks: [], texts: [...list.slice(0, -1), text] }; let r = await a.put(put);
    for (let i = 0; i < 150 && r.why === 'too soon'; i++) { await sleep(TRY); r = await a.put(put); }
    return { height: point, true: blockHash(real), why: r.why };
  } finally { a.close(); }
}
/** The keys of the lands that asked the relay something lately, over connections of theirs, once there are `many`, or after `most` ms. */
export async function askers({ genesis, many, most, url, who }) {
  const a = await Asker.to(url, who, genesis); let list = [], n = 1e6; a.ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m[0] === 'who' && m[1] === n) list = m[2].map(([key]) => key); });
  try { await until(async () => { a.ws.send(JSON.stringify(['who', ++n])); await sleep(TRY); return list.length >= many; }, most, 500); return list; } finally { a.close(); }
}
/** The hash of the copy of block `height` that the relay names, once it names one of that height or above; null after `most` ms, or when it names none of that height. */
export async function keptAt({ genesis, height, most, url, who }) {
  const a = await Asker.to(url, who, genesis); let line = [];
  try { await until(async () => { ({ line } = await a.read()); return line[0].height >= height; }, most, 500); return line.find((e) => e.height === height)?.hash ?? null; } finally { a.close(); }
}
