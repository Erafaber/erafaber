// What this site is built for (client/site-config.js, which the build writes: blockchain/tab/site.mjs) and what this browser holds of it. A site names its World in `SITE.world`: with `shared` (its pin) the one World that several
// people share, over /relay on the page's own origin; without it, to try things, a World that this browser keeps alone. Either runs in this tab (client/tab-host.js).
import { SITE } from './site-config.js';

/** Whether this site names a World. One that does not has nothing to enter (client/main.js says so). */
export const NAMES_WORLD = SITE?.mode === 'chain' && !!SITE.world;
/** Where a World that this browser keeps alone is saved (client/tab-host.js): texts by name in one object store. */
export const TAB_DB = 'erafaber-tab', TAB_TEXTS = 'texts';
/** The one World that several people share, when this site names it (its pin: SITE.world.shared), or null: then this browser keeps a World alone. */
export const SHARED = (SITE?.mode === 'chain' && SITE.world?.shared) || null;
/** Whether this browser holds a World of this key; of a World that is shared, whether this key was in it from this browser. Makes nothing: no database, no World. */
export async function keepsWorld(pub) {
  if (!pub || !(await indexedDB.databases()).some((d) => d.name === TAB_DB)) return false;
  return new Promise((resolve) => {
    const req = indexedDB.open(TAB_DB);
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result, done = (is) => { db.close(); resolve(is); };
      try {
        const mine = SHARED ? `shared/${SHARED.genesis}/key/${pub}/` : null;
        const get = db.transaction(TAB_TEXTS).objectStore(TAB_TEXTS).count(mine === null ? 'world/' + pub : IDBKeyRange.bound(mine, mine + '\uffff'));
        get.onsuccess = () => done(get.result > 0);
        get.onerror = () => done(false);
      } catch { done(false); }
    };
  });
}

/** The name under which this key was last in its World from this browser, as the World's own module saves it ("memory"), or ''. localStorage may have lost it when the browser was killed; the World is written through to the disk. */
export async function keptName(pub) {
  const parsed = (text) => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };
  const db = await new Promise((resolve, reject) => { const req = indexedDB.open(TAB_DB); req.onerror = () => reject(req.error); req.onsuccess = () => resolve(req.result); });
  try {
    const get = (name) => new Promise((resolve, reject) => { const req = db.transaction(TAB_TEXTS).objectStore(TAB_TEXTS).get(name); req.onerror = () => reject(req.error); req.onsuccess = () => resolve(req.result ?? 'null'); });
    const own = SHARED ? `shared/${SHARED.genesis}/key/${pub}/` : `of/${pub}/${parsed(await get('world/' + pub)).n}/`;
    const { name } = parsed(await get(own + 'memory'));
    return typeof name === 'string' ? name : '';
  } finally { db.close(); }
}

/** A browser of the Chromium family (Chrome, Edge, Brave, Opera) on a computer: what a World kept in one browser is made for. */
export function chromiumOnComputer(nav = navigator) {
  const d = nav.userAgentData;
  if (d && Array.isArray(d.brands) && d.brands.length) return d.brands.some((b) => b.brand === 'Chromium') && !d.mobile;
  const ua = String(nav.userAgent || '');
  return /\bChrome\/\d+/.test(ua) && !/Mobile|Android/.test(ua);
}
