// A thread's work for lands.test.js: some of the 24 lands of a situation, each a copy of chain.land run alone, beside the real
// game (game-lockstep.js), a tick a turn. What it gives back is copied between threads.
import fs from 'node:fs';
import { serveJobs } from './job-pool.mjs';
import { lockstep } from './game-lockstep.js';
import { Lands } from '../game/lands.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
serveJobs(({ name, only }) => {
  const programs = { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') };
  const r = lockstep(name, { make: () => new Lands(programs), lifted: true, only });
  const stocks = only.map((p) => [p, r.g.stock(p)]), bows = r.g.units().values().filter((u) => u.w === 1).map((u) => u.p).toArray();
  return { name, parted: r.parted, compared: r.compared, kills: r.kills, states: [...r.states], cares: [...r.cares], crafts: r.crafts, orders: r.orders, stocks, bows };
});
