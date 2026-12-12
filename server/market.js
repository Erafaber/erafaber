// Market: offers with escrow and saved blueprints (contract: SPEC.md, "server/market.js").
// Pure game logic; the host (World) provides stock, caps, names and the game time.
// Simulation module: no Node imports, no wall clock (see NOTES.md "Determinism").
import { Emitter } from './emitter.js';
import { cosSinDeg, idCmp, strCmp, trimWs } from './world-geom.js';
import {
  MATERIALS, SHAPES, PART, PART_MATERIALS, partCost, bagValidate, bagHas, bagMissing, bagAdd, bagSub, bagTotal, bagText,
} from './rules.js';

export const MARKET = {
  MAX_OFFERS_PER_PLAYER: 20,
  MAX_BLUEPRINTS_PER_PLAYER: 50,
  MAX_BLUEPRINTS_PER_OFFER: 3,
  // Total blueprint parts a player may keep stored: its own blueprints plus the snapshots held
  // in its open offers. Keeps world.json and the 10 s save small even against a hostile client.
  MAX_STORED_PARTS: 3000,
  NAME_MAX: 40,
};

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const clone = (v) => structuredClone(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function cleanName(name, label) {
  if (typeof name !== 'string') throw new Error(`${label} must be a string`);
  const s = trimWs(name);
  if (!s) throw new Error(`${label} must not be empty`);
  if (s.length > MARKET.NAME_MAX) throw new Error(`${label} must have at most ${MARKET.NAME_MAX} characters`);
  return s;
}

/** Validates untrusted parts, normalizes so the min x/z corner of the footprint is (0,0). */
function cleanParts(parts) {
  if (!Array.isArray(parts) || parts.length === 0) throw new Error('parts must be a non-empty array');
  if (parts.length > PART.MAX_PER_PLOT) throw new Error(`a blueprint can have at most ${PART.MAX_PER_PLOT} parts`);
  const out = [];
  let minX = Infinity, minZ = Infinity;
  parts.forEach((p, i) => {
    const at = `parts[${i}]`;
    if (!p || typeof p !== 'object') throw new Error(`${at} must be an object`);
    if (typeof p.shape !== 'string' || !Object.hasOwn(SHAPES, p.shape)) throw new Error(`${at}.shape is invalid. Valid: ${Object.keys(SHAPES).join(', ')}`);
    if (!PART_MATERIALS.includes(p.material)) throw new Error(`${at}.material is invalid. Valid: ${PART_MATERIALS.join(', ')}`);
    for (const k of ['x', 'y', 'z', 'sx', 'sy', 'sz']) if (!isNum(p[k])) throw new Error(`${at}.${k} must be a finite number`);
    for (const k of ['sx', 'sy', 'sz']) {
      if (p[k] < PART.MIN_SIZE || p[k] > PART.MAX_SIZE) throw new Error(`${at}.${k} must be between ${PART.MIN_SIZE} and ${PART.MAX_SIZE}`);
    }
    const rot = p.rot === undefined || p.rot === null ? 0 : p.rot;
    if (!isNum(rot)) throw new Error(`${at}.rot must be a finite number`);
    if (p.color !== undefined && p.color !== null && !(typeof p.color === 'string' && COLOR_RE.test(p.color))) {
      throw new Error(`${at}.color must be null or "#rrggbb"`);
    }
    const part = {
      shape: p.shape, material: p.material, x: p.x, y: p.y, z: p.z, sx: p.sx, sy: p.sy, sz: p.sz,
      rot, gate: !!p.gate, color: p.color ?? null,
    };
    // Rotated footprint extent (yaw in degrees).
    const cs = cosSinDeg(rot), c = Math.abs(cs.c), s = Math.abs(cs.s);
    const hx = (part.sx * c + part.sz * s) / 2, hz = (part.sx * s + part.sz * c) / 2;
    minX = Math.min(minX, part.x - hx);
    minZ = Math.min(minZ, part.z - hz);
    out.push(part);
  });
  for (const p of out) { p.x = round(p.x - minX); p.z = round(p.z - minZ); }
  return out;
}
const round = (v) => Math.round(v * 1e6) / 1e6;

function costOf(parts) {
  const cost = {};
  for (const p of parts) cost[p.material] = (cost[p.material] || 0) + partCost(p);
  return cost;
}

const summary = (bp) => ({ id: bp.id, name: bp.name, author: bp.author, ownerId: bp.ownerId, partCount: bp.partCount, cost: { ...bp.cost } });
const brief = (bp) => ({ id: bp.id, name: bp.name, partCount: bp.partCount, cost: { ...bp.cost } });

export class Market extends Emitter {
  constructor(host) {
    super();
    this.host = host;
    this.blueprints = new Map();   // id -> blueprint (with parts, ownerId)
    this.offers = new Map();       // id -> internal offer
  }

  changed() { this.emit('change'); }

  // ---- blueprints ----

  saveBlueprint(playerId, name, parts) {
    const n = cleanName(name, 'name');
    const clean = cleanParts(parts);
    if (this.#blueprintsOf(playerId).length >= MARKET.MAX_BLUEPRINTS_PER_PLAYER) {
      throw new Error(`You can keep at most ${MARKET.MAX_BLUEPRINTS_PER_PLAYER} blueprints; delete one first`);
    }
    this.#checkStoredParts(playerId, clean.length);
    const bp = {
      id: this.host.newId('bp'), name: n, author: this.host.getName(playerId), ownerId: playerId,
      parts: clean, partCount: clean.length, cost: costOf(clean),
    };
    this.blueprints.set(bp.id, bp);
    this.changed();
    return clone(bp);
  }

  listBlueprints(playerId) { return this.#blueprintsOf(playerId).map(summary); }

  getBlueprint(playerId, blueprintId) { return clone(this.#ownedBlueprint(playerId, blueprintId)); }

  deleteBlueprint(playerId, blueprintId) {
    const bp = this.#ownedBlueprint(playerId, blueprintId);
    this.blueprints.delete(bp.id);
    this.changed();
  }

  /** Blueprint parts a player keeps stored: own blueprints + snapshots in its open offers. */
  storedParts(playerId) {
    let n = 0;
    for (const b of this.blueprints.values()) if (b.ownerId === playerId) n += b.partCount;
    for (const o of this.offers.values()) if (o.sellerId === playerId) for (const b of o.give.blueprints) n += b.partCount;
    return n;
  }

  #checkStoredParts(playerId, adding) {
    const used = this.storedParts(playerId);
    if (used + adding > MARKET.MAX_STORED_PARTS) {
      throw new Error(`You would store ${used + adding} blueprint parts (max ${MARKET.MAX_STORED_PARTS}, counting blueprints in open offers); delete blueprints or cancel offers first`);
    }
  }

  #blueprintsOf(playerId) { return [...this.blueprints.values()].filter((b) => b.ownerId === playerId); }

  #ownedBlueprint(playerId, id) {
    const bp = typeof id === 'string' ? this.blueprints.get(id) : null;
    if (!bp || bp.ownerId !== playerId) throw new Error(`Blueprint "${id}" not found in your collection`);
    return bp;
  }

  // ---- offers ----

  createOffer(playerId, spec) {
    if (!spec || typeof spec !== 'object') throw new Error('offer must be an object');
    const giveIn = spec.give ?? {};
    if (typeof giveIn !== 'object' || Array.isArray(giveIn)) throw new Error('give must be an object like {"items": {...}, "blueprints": [...]}');
    const items = bagValidate(giveIn.items ?? {}, { allowEmpty: true, label: 'give.items' });
    const bpIds = giveIn.blueprints ?? [];
    if (!Array.isArray(bpIds) || bpIds.length > MARKET.MAX_BLUEPRINTS_PER_OFFER || bpIds.some((x) => typeof x !== 'string')) {
      throw new Error(`give.blueprints must be an array of up to ${MARKET.MAX_BLUEPRINTS_PER_OFFER} blueprint ids`);
    }
    if (new Set(bpIds).size !== bpIds.length) throw new Error('give.blueprints has duplicate ids');
    const wantIn = spec.want ?? {};
    if (typeof wantIn !== 'object' || Array.isArray(wantIn)) throw new Error('want must be an object like {"items": {...}}');
    const want = bagValidate(wantIn.items ?? {}, { allowEmpty: true, label: 'want.items' });

    const giveEmpty = Object.keys(items).length === 0 && bpIds.length === 0;
    const wantEmpty = Object.keys(want).length === 0;
    if (giveEmpty && wantEmpty) throw new Error('An offer needs something in give or in want');

    let toId = null, toName = null;
    if (spec.to !== undefined && spec.to !== null && spec.to !== '') {
      if (typeof spec.to !== 'string') throw new Error('to must be a player name');
      toId = this.host.findPlayerByName(spec.to);
      if (!toId) throw new Error(`Player "${spec.to}" not found`);
      if (toId === playerId) throw new Error('You cannot make an offer to yourself');
      toName = this.host.getName(toId);
    } else if (wantEmpty) {
      throw new Error('A gift (empty want) must be directed to a player with "to"');
    }

    const open = [...this.offers.values()].filter((o) => o.sellerId === playerId).length;
    if (open >= MARKET.MAX_OFFERS_PER_PLAYER) throw new Error(`You already have ${open} open offers (max ${MARKET.MAX_OFFERS_PER_PLAYER}); cancel one first`);

    const bps = bpIds.map((id) => this.#ownedBlueprint(playerId, id));
    if (bps.length) this.#checkStoredParts(playerId, bps.reduce((n, b) => n + b.partCount, 0));
    const stock = this.host.getStock(playerId);
    if (!bagHas(stock, items)) throw new Error(`Not enough stock to escrow: missing ${bagText(bagMissing(stock, items))}`);

    bagSub(stock, items);
    const offer = {
      id: this.host.newId('offer'), sellerId: playerId, sellerName: this.host.getName(playerId),
      give: { items, blueprints: bps.map(clone) }, want: { items: want },
      toId, to: toName, createdAt: typeof this.host.time === 'function' ? this.host.time() : 0,   // game time in seconds
    };
    this.offers.set(offer.id, offer);
    if (Object.keys(items).length) this.host.stockChanged(playerId);
    this.changed();
    return this.#publicOffer(offer);
  }

  acceptOffer(playerId, offerId) {
    const offer = this.#offer(offerId);
    if (offer.sellerId === playerId) throw new Error('You cannot accept your own offer; cancel it instead');
    if (offer.toId && offer.toId !== playerId) throw new Error('This offer is directed to another player');
    const buyerStock = this.host.getStock(playerId);
    const sellerStock = this.host.getStock(offer.sellerId);
    const { items: give } = offer.give, { items: want } = offer.want;

    if (!bagHas(buyerStock, want)) throw new Error(`Not enough stock to accept: missing ${bagText(bagMissing(buyerStock, want))}`);
    // Escrow counts against the owner's storage, so used space = stock + open escrow.
    const buyerAfter = this.usedBy(playerId) - bagTotal(want) + bagTotal(give);
    if (bagTotal(give) > bagTotal(want) && buyerAfter > this.host.getCap(playerId)) {
      throw new Error(`Your storage would overflow (${buyerAfter}/${this.host.getCap(playerId)}); free some space first`);
    }
    const sellerAfter = this.usedBy(offer.sellerId) - bagTotal(give) + bagTotal(want);
    if (bagTotal(want) > bagTotal(give) && sellerAfter > this.host.getCap(offer.sellerId)) {
      throw new Error('The seller has no storage space for what you are paying; the trade cannot complete now');
    }
    if (offer.give.blueprints.length && this.#blueprintsOf(playerId).length + offer.give.blueprints.length > MARKET.MAX_BLUEPRINTS_PER_PLAYER) {
      throw new Error('Your blueprint collection is full; delete some first');
    }
    if (offer.give.blueprints.length) this.#checkStoredParts(playerId, offer.give.blueprints.reduce((n, b) => n + b.partCount, 0));

    // All checks passed: swap.
    bagSub(buyerStock, want);
    bagAdd(buyerStock, give);
    bagAdd(sellerStock, want);
    for (const bp of offer.give.blueprints) {
      const copy = clone(bp);
      copy.id = this.host.newId('bp');
      copy.ownerId = playerId;     // author is preserved
      this.blueprints.set(copy.id, copy);
    }
    this.offers.delete(offer.id);
    this.host.stockChanged(playerId);
    this.host.stockChanged(offer.sellerId);
    this.changed();
    return this.#publicOffer(offer);
  }

  cancelOffer(playerId, offerId) {
    const offer = this.#offer(offerId);
    if (offer.sellerId !== playerId && offer.toId !== playerId) throw new Error('Only the seller or the addressed player can cancel this offer');
    // Escrow already counts against the seller's storage (usedBy), so the refund always fits.
    bagAdd(this.host.getStock(offer.sellerId), offer.give.items);
    this.offers.delete(offer.id);
    if (Object.keys(offer.give.items).length) this.host.stockChanged(offer.sellerId);
    this.changed();
    return this.#publicOffer(offer);
  }

  listOffers() { return [...this.offers.values()].map((o) => this.#publicOffer(o)); }

  // ---- escrow accounting ----

  /** Items a player holds in escrow in their open offers (a bag). */
  escrowOf(playerId) {
    const out = {};
    for (const o of this.offers.values()) if (o.sellerId === playerId) bagAdd(out, o.give.items);
    return out;
  }

  /** Total units a player holds in escrow: they still take room in that player's storage. */
  escrowTotal(playerId) {
    let n = 0;
    for (const o of this.offers.values()) if (o.sellerId === playerId) n += bagTotal(o.give.items);
    return n;
  }

  /** Storage a player is using: stock plus escrow. */
  usedBy(playerId) { return bagTotal(this.host.getStock(playerId)) + this.escrowTotal(playerId); }

  /**
   * A raid on the seller's stockpile: takes up to `max` escrowed units (most valuable first,
   * oldest offers first). Every offer touched is cancelled and the rest of its escrow goes back
   * to the stock. → bag taken
   */
  seizeEscrow(playerId, max) {
    const mine = [...this.offers.values()].filter((o) => o.sellerId === playerId && Object.keys(o.give.items).length)
      .sort((a, b) => (a.createdAt - b.createdAt) || idCmp(a.id, b.id));
    if (!mine.length || !(max > 0)) return {};
    const pool = {};
    for (const o of mine) bagAdd(pool, o.give.items);
    const take = {};
    let room = max;
    for (const k of Object.keys(pool).sort((a, b) => (MATERIALS[b].tier - MATERIALS[a].tier) || (pool[b] - pool[a]) || strCmp(a, b))) {
      if (room <= 0) break;
      const n = Math.min(room, pool[k]);
      take[k] = n; room -= n;
    }
    const left = { ...take };
    const stock = this.host.getStock(playerId);
    for (const o of mine) {
      if (!Object.keys(left).length) break;
      let touched = false;
      for (const k of Object.keys(o.give.items)) {
        const n = Math.min(left[k] || 0, o.give.items[k]);
        if (n > 0) { bagSub(o.give.items, { [k]: n }); bagSub(left, { [k]: n }); touched = true; }
      }
      if (touched) { bagAdd(stock, o.give.items); this.offers.delete(o.id); }
    }
    this.host.stockChanged(playerId);
    this.changed();
    return take;
  }

  /** Forget a player for good (their land was reclaimed): their offers (escrow included), offers addressed to them, their blueprints. */
  dropPlayer(playerId) {
    let n = 0;
    for (const [id, o] of this.offers) if (o.sellerId === playerId || o.toId === playerId) {
      if (o.sellerId !== playerId) bagAdd(this.host.getStock(o.sellerId), o.give.items);   // refund the other seller
      if (o.sellerId !== playerId && Object.keys(o.give.items).length) this.host.stockChanged(o.sellerId);
      this.offers.delete(id); n++;
    }
    for (const [id, bp] of this.blueprints) if (bp.ownerId === playerId) { this.blueprints.delete(id); n++; }
    if (n) this.changed();
  }

  #offer(id) {
    const o = typeof id === 'string' ? this.offers.get(id) : null;
    if (!o) throw new Error(`Offer "${id}" not found (it may have been accepted or cancelled)`);
    return o;
  }

  #publicOffer(o) {
    return {
      id: o.id, sellerId: o.sellerId, sellerName: o.sellerName,
      give: { items: { ...o.give.items }, blueprints: o.give.blueprints.map(brief) },
      want: { items: { ...o.want.items } }, to: o.to, createdAt: o.createdAt,
    };
  }

  // ---- persistence ----

  toJSON() {
    return { blueprints: [...this.blueprints.values()].map(clone), offers: [...this.offers.values()].map(clone) };
  }

  load(data) {
    this.blueprints.clear();
    this.offers.clear();
    for (const bp of data?.blueprints || []) this.blueprints.set(bp.id, clone(bp));
    for (const o of data?.offers || []) this.offers.set(o.id, clone(o));
    this.changed();
  }
}
