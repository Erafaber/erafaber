// How this page is served, decided once at start-up:
//   'server': by the Node development host (server/index.js): join it over a WebSocket.
//   'static': as a static site (dist/, Cloudflare Workers static assets): no game server, the world runs in
//             this tab (client/host-worker.js).
//   'chain':  as a static site whose World this browser keeps alone (client/tab-host.js): a build of its own,
//             whose site-config.js says where the World's module is (`world`). With `world.shared` it is not kept
//             alone: it is the one World several people share, over /relay on the page's own origin. The published
//             site is 'static'.
// scripts/build-site.mjs writes dist/site-config.js with mode 'static'. The source file says
// null, and then the page asks /api/health, which only the Node host answers with JSON
// {ok: true} (a static host answers 404 or its fallback page). No hostname guessing.
import { SITE } from './site-config.js';

export async function detectMode() {
  if (SITE && ['static', 'server', 'chain'].includes(SITE.mode)) return SITE.mode;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch('/api/health', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    if (r.ok && /json/i.test(r.headers.get('content-type') || '')) {
      const body = await r.json();
      if (body && body.ok === true) return 'server';
    }
  } catch { /* no server */ }
  return 'static';
}

/** Where a World that this browser keeps alone is saved (client/tab-host.js): texts by name in one object store. */
export const TAB_DB = 'erafaber-tab', TAB_TEXTS = 'texts';
/** The one World that several people share, when this build of mode 'chain' names one (its pin: SITE.world.shared), or null: then this browser keeps a World alone. */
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
