// Three very different worlds, for the tables that must not depend on one mix. Plain module.
export const MIX = {
  // today's game as programs: lands of 4 programs on a grid of neighbours; a clock every program reads; a price list
  // 3 in 10 ask; a market 1 in 10 writes to; mixed work
  village: {
    shape: 'grid', per: 4, land: 4, inter: { read: 4, msg: 2, pure: 1, write: 1 }, act: 0.2,
    globals: [{ role: 'clock', type: 'read', users: 1, kind: 'const' }, { role: 'prices', type: 'pure', users: 0.3, kind: 'const', pub: 200, trig: 'block' }, { role: 'market', type: 'write', users: 0.1, kind: 'const', shared: true, trig: 'call' }],
  },
  // trade: few hubs and many leaves, stores, messages, larger values
  bazaar: {
    shape: 'power', deg: 2, mix: { storeR: 3, storeW: 3, record: 2, text: 2, const: 2, idle: 1 }, inter: { read: 1, msg: 3, pure: 2, write: 3 }, act: 0.3, vs: 200, nk: 32, pl: 200, per: 2, land: 2,
    globals: [{ role: 'market', type: 'write', users: 0.5, kind: 'const', shared: true, trig: 'call' }, { role: 'registry', type: 'pure', users: 0.5, kind: 'storeR', trig: 'call' }],
  },
  // heavy work, little contact
  workshop: {
    shape: 'sparse', deg: 0.3, mix: { path: 3, quad: 2, dec: 2, arith: 2, list: 1 }, inter: { read: 5, msg: 1, pure: 1, write: 0 }, act: 0.1, w: 120, per: 1, land: 1,
    globals: [{ role: 'clock', type: 'read', users: 1, kind: 'const' }],
  },
};
