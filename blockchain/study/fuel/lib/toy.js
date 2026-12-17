// The toy tick of 5a (REPORT.md; the box's checkpoint, soft.mjs), the same in Node and in a browser: a tick of n items
// in today's form (the most of an item kept back before it begins) and in the checkpoint's form (commit() an item).
/** A toy tick in two forms, the same work: every item reads its record, works by the item's weight, writes it back. */
const WORK = 'let s = 0; for i in range(0, u.w) { s = s + i % 7; } u.v = u.v + s; u.t = x.t;';
/** Today's way: begin an item only when the fuel left holds the most an item may cost and the writing of where it stands. */
export const TOY_RESERVE = `fn main(x) {
  let c = read("p"); if c == null { c = 0; }
  let n = x.n;
  while c < n {
    if fuel() < x.most + x.res { write("p", c); return c; }
    let k = join(["u/", c], "");
    let u = read(k);
    ${WORK}
    write(k, u); c = c + 1;
  }
  delete("p"); write("t", x.t);
  return c;
}`;
/** The checkpoint's way: no item's most is kept back; an item the fuel cannot pay is undone by the box. */
export const TOY_COMMIT = `fn main(x) {
  let c = read("p"); if c == null { c = 0; }
  let n = x.n;
  while c < n {
    let k = join(["u/", c], "");
    let u = read(k);
    ${WORK}
    write(k, u); c = c + 1; write("p", c);
    commit();
  }
  delete("p"); write("t", x.t);
  return c;
}`;
/** n items, most of them light and a few heavy (weights by a fixed rule: the game's ticks are like this). */
export function toyStore(n) {
  const s = {};
  for (let i = 0; i < n; i++) s['u/' + i] = JSON.stringify({ t: 0, v: 0, w: i % 16 === 7 ? 1500 : 40 + (i * 37) % 90 });
  return s;
}
/**
 * One tick of the toy on a share: runs of `share` fuel until the tick ended. -> {runs, fuel, ended, digests}
 * box: the variant soft's box.js; form: 'reserve' | 'commit'; most: the stated most of an item (reserve).
 */
export function toyTick(box, form, share, { n = 64, most = 0, res = 200, maxRuns = 2000 } = {}) {
  const store = new box.MemoryStore(toyStore(n));
  const p = box.compile(form === 'commit' ? TOY_COMMIT : TOY_RESERVE, 4).program;
  let runs = 0, fuel = 0, ended = false;
  const digests = [];
  while (!ended && runs < maxRuns) {
    const r = box.run(p, JSON.stringify({ most, n, res, t: 1 }), { fuel: share, store, reach: { write: ['*'] } });
    runs++; fuel += r.fuel; digests.push(r.digest);
    if (r.ending !== 0 && r.ending !== 6) return { runs, fuel, ended: false, stuck: r.name, digests };
    if (store.get('t') !== undefined) ended = true;
    else if (r.ending === 6 && r.writes.length === 0) return { runs, fuel, ended: false, stuck: 'no item fits the share', digests };
    else if (r.ending === 0 && r.result === String(store.get('p') === undefined ? -1 : 0) && runs > 1 && r.writes.length <= 1 && fuel / runs < 400) return { runs, fuel, ended: false, stuck: 'no item fits the share', digests };
  }
  return { runs, fuel, ended, digests, state: box.sha256(JSON.stringify(store.pairs())) };
}

/** The toy's table on one box: [share, reserve form, commit form], and one digest of every run's digest. */
export async function toyTable({ base }) {
  const box = await import(base + '/src/box.js');
  const rows = [], all = [];
  const whole = toyTick(box, 'commit', 10000000), wholeR = toyTick(box, 'reserve', 10000000, { most: 13000 });
  for (const share of [2000, 5000, 8000, 12000, 14000, 16000, 20000, 30000, 50000, 100000]) {
    const a = toyTick(box, 'reserve', share, { most: 13000 }), b = toyTick(box, 'commit', share);
    all.push(...a.digests, ...b.digests);
    rows.push({ share, reserve: a.ended ? { runs: a.runs, fuel: a.fuel, same: a.state === whole.state } : null, commit: b.ended ? { runs: b.runs, fuel: b.fuel, same: b.state === whole.state } : null });
  }
  return { rows, whole: whole.fuel, wholeReserve: wholeR.fuel, digest: box.sha256(all.join('\n')) };
}
