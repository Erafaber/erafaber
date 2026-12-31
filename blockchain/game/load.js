// What the lands' programs and what is compared with them share about places and numbers: a plot's frame, the ground of a point, a
// World's setup cut into the grounds of its plots, and a decimal of the programs as the number it stands for. Plain ES module, the same in
// Node and in a browser.

// ---------------------------------------------------------------- the World's frames (world coordinates in the scale)

/** Region r's frame: its corner in world coordinates (the land's corner less a wild strip). */
export function frameOf(num, r) {
  const W = num.world;
  return { x: (r % W.grid) * W.step, z: Math.floor(r / W.grid) * W.step, w: W.plot + 2 * W.wild };
}
/** The region whose ground holds a point (the land and half of each wild strip beside it). */
export function regionOf(num, x, z) {
  const W = num.world, ax = (v) => Math.min(W.grid - 1, Math.max(0, Math.floor((v - W.wild / 2) / W.step)));
  return ax(z) * W.grid + ax(x);
}
/**
 * A World as situations.mjs setupOf gives it (world coordinates), cut into regions, one a plot: what stands on its ground and what reaches into its frame, in the
 * coordinates of that frame: {regions: [{r, o: its owner, sp: the stockpile, units, stock, nodes, wn: water, shapes: what blocks the way, plots: [{p, pa, st}]}]}.
 */
export function setupSteps(input) {
  const num = input.num, R = num.world.plots, inf = num.nav.inflate, cell = num.nav.cell;
  const meets = (f, x, z, ext) => x + ext >= f.x - cell && x - ext < f.x + f.w + cell && z + ext >= f.z - cell && z - ext < f.z + f.w + cell;
  const rs = input.rs || [];
  const water = rs.filter((n) => num.nt[n[2]].wa);
  const regions = [];
  for (let r = 0; r < R; r++) {
    const f = frameOf(num, r), lx = (v) => v - f.x, lz = (v) => v - f.z;
    const plots = [];
    for (const pl of input.plots) {
      const own = pl.p === r;
      const pa = pl.pa.filter((a) => own || meets(f, a[1], a[2], Math.hypot(a[3], a[4]) / 2 + inf)).map((a) => [a[0], lx(a[1]), lz(a[2]), ...a.slice(3)]);
      const st = pl.st.map((a, i) => ({ a, i })).filter(({ a }) => own || meets(f, a[2], a[3], Math.hypot(num.stations[a[1]].sx, num.stations[a[1]].sz) / 2 + inf));
      // a station keeps its place in its land's list (its order is the game's: beds and traps are looked at in it)
      if (own) plots.push({ p: pl.p, pa, st: st.map(({ a }) => [a[0], a[1], lx(a[2]), lz(a[3]), a[4], a[5]]) });
      else if (pa.length || st.length) plots.push({ p: pl.p, pa, st: st.map(({ a }) => [a[0], a[1], lx(a[2]), lz(a[3]), a[4], a[5]]) });
    }
    regions.push({
      r, o: input.owners[r], sp: [lx(input.sp[r][0]), lz(input.sp[r][1])],
      units: input.units.filter((u) => u[3] === r).map((u) => [...u.slice(0, 4), lx(u[4]), lz(u[5]), ...u.slice(6)]),
      stock: (input.stock && input.stock[r]) || {},
      nodes: rs.filter((n) => regionOf(num, n[3], n[4]) === r).map((n) => [n[0], n[1], n[2], lx(n[3]), lz(n[4]), ...n.slice(5)]),
      wn: water.map((n) => [n[0], lx(n[3]), lz(n[4]), n[7]]),
      shapes: input.nodes.filter((n) => meets(f, n[0], n[1], n[2] + inf)).map((n) => [lx(n[0]), lz(n[1]), n[2]]),
      plots,
    });
  }
  return { regions };
}

/** A decimal of the programs, [m, k]: the double it stands for, exact. */
export const doubleOf = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);
