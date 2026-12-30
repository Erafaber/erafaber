// The Chromium of the chain's scenarios: launch() of scenarios/browser.mjs, kept here too because that file starts the old game's server with it (blockchain/CONTRACT.md, "Row 12c6", 12c6a: the chain's scenarios
// need nothing of the game's rules).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/**
 * A Chromium already on disk (nothing is downloaded): ERAFABER_CHROMIUM (an executable), else
 * Playwright's full Chromium in new headless mode (much faster screenshots of a WebGL page than
 * the headless shell), else the headless shell, else any cached headless shell.
 */
export async function launch(chromium) {
  const tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  tries.push({ channel: 'chromium' }, {});
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const d of fs.readdirSync(cache).filter((n) => n.startsWith('chromium_headless_shell-')).sort().reverse()) {
      const exe = path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(exe)) tries.push({ executablePath: exe });
    }
  } catch { /* no cache folder */ }
  const label = (t) => t.executablePath || (t.channel ? `channel ${t.channel}` : 'headless shell');
  let last;
  for (const t of tries) {
    try { return { browser: await chromium.launch({ headless: true, args: GL_ARGS, ...t }), executablePath: label(t) }; } catch (e) { last = e; }
  }
  throw new Error(`no usable Chromium (tried ${tries.map(label).join(', ')}): ${last?.message?.split('\n')[0]}`);
}
