// Command line of the helper (helper/index.js), separate so the tests can import it.
import { DEFAULT_PORTS, DEFAULT_ORIGINS } from './link.js';

/**
 * argv (without node and the script), env → { ports, origins, dev }; throws on a bad option.
 * dev (pages served from localhost / 127.0.0.1 / [::1] on any port) is off unless --dev-origins:
 * any local web page could otherwise open the helper's socket.
 */
export function parseArgs(argv, env = {}) {
  const opts = { ports: DEFAULT_PORTS, origins: [...DEFAULT_ORIGINS], dev: false };
  const portNum = (s) => {
    const n = Number(s);
    if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`bad port ${JSON.stringify(s)}`);
    return n;
  };
  const origin = (s) => {
    let u;
    try { u = new URL(s); } catch { throw new Error(`bad origin ${JSON.stringify(s)}`); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`bad origin ${JSON.stringify(s)}`);
    return u.origin;
  };
  for (const o of String(env.ERAFABER_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)) opts.origins.push(origin(o));
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--port') opts.ports = [portNum(next())];
    else if (a === '--ports') {
      const m = /^(\d+)-(\d+)$/.exec(next());
      if (!m) throw new Error('--ports takes A-B');
      const from = portNum(m[1]), to = portNum(m[2]);
      if (from < 1 || to < from || to - from > 99) throw new Error('--ports: at most 100 ports, A <= B');
      opts.ports = Array.from({ length: to - from + 1 }, (_, k) => from + k);
    } else if (a === '--origin') opts.origins.push(origin(next()));
    else if (a === '--dev-origins') opts.dev = true;
    else if (a === '--no-dev-origins') opts.dev = false;   // the default; kept for old command lines
    else if (a === '--help' || a === '-h') throw new Error('');
    else throw new Error(`unknown option ${a}`);
  }
  return opts;
}
