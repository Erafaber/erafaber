// Real-browser check of client/identity.js (scenario `site`): create, sign, verify with net/auth.js (loaded in
// the page), export, forget, import, sign again with the same public key.
// Usage: node scripts/verify/lib/identity-browser.mjs [chromium|firefox ...]   (default: both, skipping missing ones)
//   or import { checkIdentity } and call it with a playwright-core engine.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };

export function staticServer() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/__blank.html') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>identity</title>'); }
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT + path.sep) || !/^\/(client|net)\//.test(p) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
    res.end(fs.readFileSync(f));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

/** Runs the whole flow in a fresh context; returns a list of [name, ok, detail]. Throws on failure. */
export async function checkIdentity(browser, base) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/__blank.html');
  const log = [];
  const ok = (name, cond, detail = '') => { log.push([name, !!cond, detail]); if (!cond) throw new Error(`${name} failed ${detail}`); };

  const first = await page.evaluate(async () => {
    const id = await import('/client/identity.js');
    const auth = (await import('/net/auth.js')).createAuth();
    const pub = await id.loadOrCreate();
    const nonce = auth.newNonce((a) => crypto.getRandomValues(a));
    const { joinText } = await import('/net/auth.js');
    const sig = await id.sign(joinText(location.host, nonce));
    return { pub, nonce, sig, valid: await auth.verifyJoin({ pub, sig, nonce, hostId: location.host }), wrong: await auth.verifyJoin({ pub, sig, nonce: auth.newNonce((a) => crypto.getRandomValues(a)), hostId: location.host }),
      otherHost: await auth.verifyJoin({ pub, sig, nonce, hostId: 'evil.example' }),
      again: await id.publicKeyHex(), exported: await id.hasExported() };
  });
  ok('create: 64-hex public key', /^[0-9a-f]{64}$/.test(first.pub), first.pub);
  ok('sign + verify with net/auth.js', first.valid === true);
  ok('wrong nonce rejected', first.wrong === false);
  ok('signature for another host rejected', first.otherHost === false);
  ok('publicKeyHex is stable', first.again === first.pub);
  ok('not exported yet', first.exported === false);

  // survives a reload (IndexedDB)
  await page.reload();
  const reloaded = await page.evaluate(async () => (await (await import('/client/identity.js')).publicKeyHex()));
  ok('same key after reload', reloaded === first.pub);

  // export -> download
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(async () => { await (await import('/client/identity.js')).exportToFile(); }),
  ]);
  const tmp = path.join(os.tmpdir(), `erafaber-identity-check-${process.pid}-${Date.now()}.json`);
  await download.saveAs(tmp);
  const file = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  fs.rmSync(tmp, { force: true });
  ok('download name', download.suggestedFilename() === 'erafaber-identity.json');
  ok('file content', file.format === 'erafaber-identity' && file.version === 1 && file.publicKey === first.pub && /^[0-9a-f]+$/.test(file.privateKey));
  ok('hasExported after export', await page.evaluate(async () => (await import('/client/identity.js')).hasExported()));

  // forget -> new identity differs
  const afterForget = await page.evaluate(async () => {
    const id = await import('/client/identity.js');
    await id.forget();
    const exportedAfterForget = await id.hasExported();
    return { exportedAfterForget, pub: await id.loadOrCreate() };
  });
  ok('forget clears export flag', afterForget.exportedAfterForget === false);
  ok('a new key after forget', afterForget.pub !== first.pub);

  // import bad files, then the good one
  const imported = await page.evaluate(async (fileText) => {
    const id = await import('/client/identity.js');
    const auth = (await import('/net/auth.js')).createAuth();
    const bad = [];
    for (const t of ['nope', '{}', JSON.stringify({ format: 'erafaber-identity', version: 1, publicKey: 'a'.repeat(64), privateKey: 'zz' })]) {
      try { await id.importFromFile(t); bad.push('accepted'); } catch (e) { bad.push(e.message); }
    }
    const keptAfterBad = await id.publicKeyHex();
    const preview = await id.previewImport(new File([fileText], 'erafaber-identity.json'));
    const pub = await id.importFromFile(new File([fileText], 'erafaber-identity.json'));
    const nonce = auth.newNonce((a) => crypto.getRandomValues(a));
    const { joinText } = await import('/net/auth.js');
    const sig = await id.sign(joinText(location.host, nonce));
    return { bad, keptAfterBad, preview, pub, now: await id.publicKeyHex(), valid: await auth.verifyJoin({ pub, sig, nonce, hostId: location.host }), exported: await id.hasExported() };
  }, JSON.stringify(file));
  ok('bad files rejected, stored key untouched', imported.bad.every((m) => m !== 'accepted') && imported.keptAfterBad === afterForget.pub, imported.bad.join(' | '));
  ok('import restores the original public key', imported.pub === first.pub && imported.now === first.pub && imported.preview === first.pub);
  ok('sign again after import verifies', imported.valid === true);
  ok('imported identity counts as exported', imported.exported === true);

  // and it persists across reload
  await page.reload();
  ok('imported key persists', (await page.evaluate(async () => (await import('/client/identity.js')).publicKeyHex())) === first.pub);
  ok('no page errors', errors.length === 0, errors.join('; '));
  await context.close();
  return log;
}

async function main() {
  const pw = await import('playwright-core');
  const want = process.argv.slice(2);
  const engines = want.length ? want : ['chromium', 'firefox'];
  const { server, base } = await staticServer();
  let failed = false;
  try {
    for (const engine of engines) {
      const dirs = fs.existsSync(path.join(os.homedir(), '.cache/ms-playwright')) ? fs.readdirSync(path.join(os.homedir(), '.cache/ms-playwright')) : [];
      const tries = [];
      if (engine === 'chromium') {
        if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
        for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
          const exe = path.join(os.homedir(), '.cache/ms-playwright', d, 'chrome-linux64/chrome');
          if (fs.existsSync(exe)) tries.push({ executablePath: exe });
        }
        tries.push({});
      } else tries.push({});
      let browser = null, last = null;
      for (const t of tries) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
      if (!browser) { console.log(`${engine}: SKIPPED (${String(last && last.message).split('\n')[0]})`); continue; }
      try {
        const log = await checkIdentity(browser, base);
        console.log(`${engine} ${browser.version()}: ${log.length} checks passed`);
      } catch (e) { failed = true; console.log(`${engine}: FAILED ${e.message}`); }
      await browser.close();
    }
  } finally { server.close(); }
  process.exit(failed ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
