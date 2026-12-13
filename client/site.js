// How this page is served, decided once at start-up:
//   'server': by the Node development host (server/index.js): join it over a WebSocket.
//   'static': as a static site (dist/, Cloudflare Workers static assets): no game server, the world runs in
//             this tab (client/host-worker.js).
// scripts/build-site.mjs writes dist/site-config.js with mode 'static'. The source file says
// null, and then the page asks /api/health, which only the Node host answers with JSON
// {ok: true} (a static host answers 404 or its fallback page). No hostname guessing.
import { SITE } from './site-config.js';

export async function detectMode() {
  if (SITE && (SITE.mode === 'static' || SITE.mode === 'server')) return SITE.mode;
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
