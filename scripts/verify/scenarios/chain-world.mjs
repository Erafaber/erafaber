// (chain-world) Several people in one World of the chain, through the relay (delivery "chain-world", blockchain/CONTRACT.md row 12c5b: blockchain/tab/, blockchain/relay/, client/tab-host.js; chain version 9). The REAL page, each player in a browser context of its own
// (own storage, own key), in a Chromium and at an address of its own as on several computers (../lib/chain-world-lib.mjs), found by data-testid, clicked on its canvas, read through window.__game. Two Worlds at once:
//   THE FIRST, of the command the README names, `build.mjs --shared --serve --test --rich`: the World founded, the relay and the page on one port
//     1. three join one after another, each a land of its own     2. one block at each height, in all pages and in a node outside the browser that computes each state's digest itself; looked at again after every part
//     3. a station placed by a click is in the others' pages in time; chat, and a name and a line with markup in them stay text; the real AI helper linked in one page offers goods, another page accepts by a click
//     4 and 9. while keys without a land flood the rooms, one sends what the relay must refuse and one puts false copies: one page closes, the others go on, it comes back to its land and what it had built
//     7. the key exported by one page and imported in another context: the later one plays, the other says so and orders nothing, until its player asks for the land back
//     6. the relay's process killed and the same command given again: said in every page, and then they go on without a reload     5. all closed, one opened again
//     8. a page that pins another genesis, and one with a changed program: they ask nobody anything, make nothing and say why. A page of another World at this relay gets nothing of it
//   THE SECOND, for players (no --test, the real stamps and rules), by the commands apart: found.mjs, node-relay.mjs, build.mjs --shared FILE: one lands there, closes the page, and opens it when the first World is done: what stood is there, and the page says how long the World slept
//   10. what the builds hold. Without a browser that alone, and the commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Report, engineOn, sleep } from '../lib/check.mjs';
import { RANGE, impostor, scanSettled, spawnHelper, waitRangeFree } from '../lib/ai-helper.mjs';
import { chromiumPath, closePanel, placeStation, visible } from '../lib/chain-tab-browser.mjs';
import { Person, command, computer, files, freePort, front, serving, strangers } from '../lib/chain-world-lib.mjs';

export const name = 'chain-world';
export const description = 'Several people in one World of the chain through the relay (blockchain, row 12c5b), the real page in Chromium, a context for each: found, join, orders, chat, trade, the AI helper, leave and come back, the relay killed, one key twice, builds that do not fit, strangers who flood and lie, a World that slept; what the builds hold';

// thresholds
const FIRST_MS = 60000;       // from the click to a land for who is alone in a new World (README: within half a minute; more beside other scenarios)
const LAND_MS = 40000;        // ... for who comes when others are there (README: some twelve seconds)
const SEEN_MS = 3000;         // an order given in one page is on the others (the contract)
const EFFECT_MS = 6000;       // what goes two ways: an offer taken and paid
const BACK_MS = 20000;        // from opening the page again to the land
const AWAY_MS = 30000;        // the relay is gone: every page says so (the contract)
const AGAIN_MS = 60000;       // the relay is there again: every page plays on (the link tries again after 1, 2, 4 ... 30 s)
const TWIN_MS = 20000;        // the later page of one key plays, the earlier one says so
const BLOCKS = 0.8;           // blocks a second, at least, while strangers flood
const SLEPT_S = 185;          // the page tells of a World that stood still for 180 s or more (blockchain/tab/shared.js WAITS.stood)
const ONE_MS = 15000;         // the pages come to one block within this
const BRANCH = 20;            // blocks of a branch that some page was on before it went over to the others', at most
const SAME = 20;              // heights compared between pages, at least, in all
const NAMES = ['<i>Ana</i>', 'Bea', 'Cy'], LINE = 'hello <img src=x onerror="window.__xss=1"> <b>you</b>';
const PLAIN_WORDS = (t) => t.length > 12 && !/\b(chain\.\w+|undefined|null|NaN|\[object|error \d{2,3})\b/i.test(t);

const text = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8'), configOf = async (dir) => (await import(pathToFileURL(path.join(dir, 'site-config.js')).href)).SITE;

/** What the three builds hold, and what they do not. */
async function builds(r, { player, seeds, site, test }) {
  const own = (f) => /\.(js|json|html)$/.test(f) && !f.startsWith('vendor/'), [s, p, t] = [files(site), files(player), files(test)], [is, was, plain] = [await configOf(player), await configOf(test), await configOf(site)];
  r.equal('files of the site\'s own build that hold something of the chain', s.filter((f) => /^world\/|\.era$|CHARTER/.test(f) || (own(f) && /blockchain|world\/tab|chain\.(claims|region|plans|works)\b/i.test(text(site, f)))), []); r.equal('... its mode, and a World\'s module', [plain.mode, plain.world ?? null], ['static', null]);
  r.equal('the shared World\'s build beside the site\'s: other files outside world/', p.filter((f) => !f.startsWith('world/') && (!s.includes(f) || text(player, f) !== text(site, f))), ['.assetsignore', '_headers', 'genesis.js', 'site-config.js']);
  r.equal('relays in its configuration', is.relays, { own: ['/relay'], reserve: [] }); r.equal('the World it pins, whose numbers', [is.mode, is.world.shared.build, is.world.module], ['chain', 'game', './world/tab/world.js']);
  const hooks = (dir, list) => list.filter((f) => /neighbours|test/.test(f.replace(/^vendor\/.*/, '')) || (own(f) && /class Beside|=== 'beside'/.test(text(dir, f)))); r.equal('files of the build without --test that hold a test\'s neighbours or tests', hooks(player, p), []);
  r.equal('numbers of the World that it changed, and stamps made cheap', [JSON.parse(text(player, 'world/world.json')).lands, is.relayWork.bits], [{}, plain.relayWork.bits]);
  r.ok('... the build with --test changes both, so the check looks for the right thing', JSON.parse(text(test, 'world/world.json')).lands.claim?.every === 1 && was.relayWork.bits < plain.relayWork.bits && was.world.shared.build === 'rich', was.relayWork);
  r.equal('files of the pages that hold a founder\'s key', [[player, p], [test, t]].flatMap(([dir, list]) => list.filter((f) => seeds.some((x) => text(dir, f).includes(x)))), []);
}

/** The World for players by the commands apart. → {relay, found, ...} */
async function second(r, tmp) {
  const dir = path.join(tmp, 'second'), W = path.join(dir, 'world.json'), K = path.join(dir, 'founder.key'), shelf = path.join(dir, 'shelf'), port = await freePort(), site = path.join(dir, 'site'), url = `ws://127.0.0.1:${port}/relay`; fs.mkdirSync(dir);
  const made = await command('blockchain/relay/found.mjs', '--out', W, '--new-key', K), pin = JSON.parse(fs.readFileSync(W, 'utf8')), seed = fs.readFileSync(K, 'utf8').trim();
  r.ok('found.mjs founds a World', made.code === 0 && pin.build === 'game', made.text); r.equal('... its key: for its owner alone; fields of FILE', [fs.statSync(K).mode & 0o777, Object.keys(pin).sort()], [0o600, ['build', 'founder', 'genesis', 'seed', 't0']]);
  const twice = await command('blockchain/relay/found.mjs', '--out', W, '--key', K); r.ok('... once: not over the same FILE', twice.code !== 0 && /founded once/.test(twice.text) && JSON.parse(fs.readFileSync(W, 'utf8')).genesis === pin.genesis, twice.text);
  const start = () => serving(/The World [0-9a-f]+ at /, 'blockchain/relay/node-relay.mjs', '--genesis', W, '--dir', shelf, '--port', String(port)), relay = await start();
  try {
    const first = await command('blockchain/relay/found.mjs', '--world', W, '--key', K, '--relay', url); r.ok('its founder brings the first copy to the relay', first.code === 0 && /block 60/.test(first.text), first.text);
    const other = await command('blockchain/relay/node-relay.mjs', '--genesis', W, '--dir', shelf, '--port', String(await freePort())); r.ok('a second relay on the same folder is refused in words', other.code !== 0 && /used by another relay/.test(other.text), other.text);
    r.equal('commands that printed the key', [made, twice, first, other, { text: relay.text() }].filter((x) => x.text.includes(seed)).length, 0);
    const built = await command('blockchain/tab/build.mjs', '--out', site, '--shared', W); r.ok('the page of that World is built', built.code === 0, built.text);
  } catch (e) { await relay.kill(); throw e; }
  return { file: W, port, relay, seed, site };
}

/** Everything played in Chromium. */
async function play(r, { first, outDir, tmp, two }) {
  const m = { ms: {} }, T0 = Date.now(), shots = path.join(outDir, 'chain-world'), all = { csp: [], outside: [], problems: [], sockets: [] }, fronts = [], fakes = [], people = []; let n = 0, H = null, G = null, same = 0; const branches = new Map();
  fs.mkdirSync(shots, { recursive: true }); r.metric('play', m); r.metric('chromium', chromiumPath());
  const shot = async (p, label) => { if (p?.page) { await Promise.race([p.page.evaluate(() => window.__drawScene?.()).catch(() => {}), sleep(3000)]); await p.page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {}); } };
  const person = async (name, at = null) => { let to = at; if (at === null) { const c = await computer(first.port, '127.0.1.' + (people.length + 1)); fronts.push(c); to = c.url; } const p = await Person.make({ all, dir: path.join(tmp, 'profile-' + people.length), name, origins: [to], url: to }); people.push(p); return p; };
  const part = async (name, fn) => { const from = Date.now(); try { await fn(); return true; } catch (e) { r.ok(`${name}: played to its end`, false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); for (const p of people) await shot(p, 'broken-' + p.name.replace(/\W/g, '')); return false; } finally { m.ms[name] = Date.now() - from; } };
  /** Two logs of height -> hash. A page that went over to the other of two branches is told of its new head alone, so what it was told before may differ for a while: that is a branch, noted with its length. {compared, one: the same block at the last height both have, three below the lower head} */
  const beside = (a, b, who) => { const top = Math.min(...[a, b].map((l) => Math.max(...Object.keys(l).map(Number)))) - 3, both = Object.keys(a).map(Number).filter((h) => h <= top && b[h] !== undefined).sort((x, y) => x - y); let from = null, run = 0; for (const h of both) { if (a[h] !== b[h]) { from ??= h; run++; } if ((a[h] === b[h] || h === both.at(-1)) && run > 0) { branches.set(who + ' ' + from, run); from = null; run = 0; } } return { compared: both.length, one: both.length > 0 && a[both.at(-1)] === b[both.at(-1)] }; };
  /** One World: all these pages come to the same block at a common height, within `ms`; every height that two of them were told of is compared. */
  const agree = async (list, what, ms = ONE_MS) => { const from = Date.now(); let logs, c, one; do { logs = await Promise.all(list.map((p) => p.heads())); c = 0; one = true; for (let i = 0; i < logs.length; i++) for (let k = i + 1; k < logs.length; k++) { const x = beside(logs[i], logs[k], `${what}: ${list[i].name}, ${list[k].name}:`); c += x.compared; one &&= x.one; } if (!one) await sleep(250); } while (!one && Date.now() - from < ms); same += c; r.ok(`${what}: all pages have the same block at a common height`, one, logs.map((l) => Object.entries(l).slice(-6))); };
  /** Is all well in these pages: each hears the others, the World goes on, none says that anything is wrong. */
  const well = async (list, others, ms) => { const l = await Promise.all(list.map((p) => p.until((k) => { const s = window.__game.local.info.shared; return !!window.__game.land && s?.away === '' && !s.elsewhere && s.coming === '' && s.others === k; }, others, ms))); return l.every(Boolean); };
  const goods = (p) => p.page.evaluate(() => ({ glass: window.__game.land.stock.glass ?? 0, rope: window.__game.land.stock.rope ?? 0 })), whole = ({ genesis, id, parts, plotId, stations }) => ({ genesis, id, parts, plotId, stations: stations.map(({ id, type, x, z }) => ({ id, type, x, z })) });
  const others = (list, me) => list.filter((p) => p !== me);
  /** A station placed by a click in p's page: ms until each of `list` shows it. */
  const places = async (p, type, list) => {
    const { plotId, stations } = await p.see(), had = stations.filter((s) => s.type === type).length; for (const q of list) await q.awaits('station', ([plot, type, had]) => (window.__game.hud.plots.get(plot)?.stations ?? []).filter((s) => s.type === type).length > had, [plotId, type, had]);
    const [stood, said] = await placeStation(p.page, type, EFFECT_MS), at = await p.page.evaluate(() => window.__met?.at ?? NaN); await p.page.keyboard.press('Escape'); await closePanel(p.page); if (!stood) return { said, seen: [] };
    return { seen: await Promise.all(list.map((q) => q.since('station', at, 2 * EFFECT_MS))) };
  };
  let A, C, D, E, X; const early = {};
  try {
    // ---------------------------------------------------------------- the second World: one comes, before all else, and leaves
    const F = await front(two.site, two.port); fronts.push(F); E = await person('Eva', F.url);
    const eva = part('the World for players', async () => {
      await E.open(); await E.enter('Eva'); const land = await E.hasLand(FIRST_MS + 30000); m.evaMs = Date.now() - E.clicked; r.ok('the World for players: a land, with real stamps', land, E.page && await E.page.evaluate(() => [window.__said, window.__game.local?.info])); if (!land) return;
      r.equal('... its answer to a test\'s question for neighbours', await E.page.evaluate(() => Promise.race([window.__game.local._request('beside', { what: { do: 'list' } }).then((x) => ['answered', x]), window.__game.local.stats().then(() => new Promise((done) => setTimeout(done, 500, 'none')))])), 'none');
      let put; for (let i = 0; i < 30 && !put?.ok; i++) { put = await E.tool('place_parts', { parts: [{ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: 8, y: 0, z: 8 + (i % 3) }] }); if (!put.ok) await sleep(500); } r.ok('... she builds', put?.ok, put);
      await E.until(() => window.__game.hud.plots.get(window.__game.me.plotId).parts.length === 1, null, EFFECT_MS); early.eva = whole(await E.see()); early.height = await E.height(); await E.close(); early.closed = Date.now();
    });

    // ---------------------------------------------------------------- 1. three come
    const joined = await part('join', async () => {
      [A, X, C] = [await person(NAMES[0]), await person(NAMES[1]), await person(NAMES[2])]; m.landMs = [];
      for (const p of [A, X, C]) {
        await p.open(); r.ok(`${p.name}: the join screen offers the World and its facts`, await p.shows('start-local-world', 20000) && await p.shows('world-facts', 5000));
        if (p === A) { const facts = await p.text('world-facts'); r.ok('the facts: one World, what others see, several lands, what closing the page does', [/one World for everyone/i, /see your name/i, /several lands/i, /Closing the page/i].every((x) => x.test(facts)), facts); r.ok('... and that the last minute before it, a land just given too, may be lost', /last minute[^.]*a land just given[^.]*may be lost if others play on before/i.test(facts) && !/loses nothing/i.test(facts), facts); r.equal('buttons to found a World', await p.count('world-found'), 0); await shot(p, 'join'); }
        await p.enter(p.name); const land = await p.hasLand(p === A ? FIRST_MS : LAND_MS); m.landMs.push(Date.now() - p.clicked); r.ok(`${p.name}: a land`, land, await p.page.evaluate(() => [window.__said, window.__game.local?.info])); if (!land) throw new Error('no land for ' + p.name); p.land = (await p.see()).plotId;
        if (p === A) { G = strangers(first.file, `ws://127.0.0.1:${first.port}/relay`, (await A.see()).id, first.bits); early.watch = G.ask('watch').then(() => '', (e) => e.message); }
      }
      r.atMost('from the click to the land of the first ms', m.landMs[0], FIRST_MS); r.atMost('... of those who came to others ms', Math.max(...m.landMs.slice(1)), LAND_MS);
      r.equal('three lands', new Set([A, X, C].map((p) => p.land)).size, 3); r.ok('each hears the two others, and none says that anything is wrong', await well([A, X, C], 2, 40000), await Promise.all([A, X, C].map((p) => p.page.evaluate(() => window.__game.local.info.shared)))); r.ok('the page says how many are played', /^2 other lands/.test(await A.text('shared-others')));
      r.ok('a node outside the browser looks on', await early.watch === '', await early.watch);
    });
    if (!joined) return;
    const three = [A, X, C];
    for (const p of three) if (await p.shows('key-warning', 500)) await visible(p.page, 'key-later').click();

    // ---------------------------------------------------------------- 3. orders, chat, a trade, the AI
    await part('orders and chat', async () => {
      const s = await places(A, 'crate', [X, C]); m.seenMs = s.seen; r.equal('a crate placed by a click is seen by', s.seen.filter((x) => x !== null).length, 2); r.atMost('... in the others\' pages after ms', Math.max(...s.seen.map((x) => x ?? Infinity)), SEEN_MS); if (s.said) r.metric('refused', s.said);
      await A.page.keyboard.press('Enter'); r.ok('Enter opens the chat', await A.shows('chat-input', 3000)); const heard = ([name, line]) => window.__log.some((l) => l.k === 'event' && l.m.kind === 'chat' && l.m.name === name && l.m.text === line); for (const p of [X, C]) await p.awaits('chat', heard, [A.name, LINE]);
      await A.page.getByTestId('chat-input').fill(LINE); const from = Date.now(); await A.page.keyboard.press('Enter'); m.chatMs = await Promise.all([X, C].map((p) => p.since('chat', from, EFFECT_MS))); r.atMost('a line said in one page is heard in the others after ms', Math.max(...m.chatMs.map((x) => x ?? Infinity)), SEEN_MS);
      for (const p of [X, C]) { const feed = p.page.getByTestId('event-feed'); r.ok(`${p.name} reads name and line as they were written`, (await feed.innerText()).includes(`${A.name}: ${LINE}`), (await feed.innerText()).slice(-300)); r.equal('... elements that they made in the feed, and what they ran', [await feed.locator('img, i').count(), await p.page.evaluate(() => window.__xss ?? null)], [0, null]); }
      await shot(X, 'chat'); await agree(three, 'after the first orders');
    });
    await G.ask('flood'); const flood = { at: Date.now(), height: await A.height() };
    await part('the AI and a trade', async () => {
      const free = await waitRangeFree(10000); r.equal('ports of the helper that others hold', free.busy, []); H = spawnHelper('chain-world'); await H.ready; for (const p of RANGE) if (p !== H.port) { const f = await impostor(p); if (f.wss) fakes.push(f.wss); }
      await H.rpc('initialize', { capabilities: {}, clientInfo: { name: 'Verify AI chain-world', version: '1' }, protocolVersion: '2025-11-25' }); H.notify('notifications/initialized');
      await visible(X.page, 'btn-connect-ai').click(); await visible(X.page, 'ai-link-start').first().click(); r.ok('a pairing code on the screen', await X.shows('ai-pair-code', 15000)); await scanSettled(X.page); const pair = await H.call('pair', { code: (await visible(X.page, 'ai-pair-code').first().textContent()).trim() }); r.ok('the helper pairs with it', !pair.isError, pair.text.slice(0, 200)); await closePanel(X.page);
      const land = await H.call('get_land'), world = await H.call('get_world'); r.equal('get_land is that player\'s', land.json?.land?.plotId ?? land.json?.land?.id, X.land); const names = []; JSON.stringify(world.json, (k, v) => { if (typeof v === 'string' && v.includes(A.name)) names.push([k, v]); return v; }); r.ok('get_world: the name with markup comes marked as another\'s text, and as nothing else', names.length > 0 && names.every(([k]) => k === 'untrusted_text'), names);
      const [hers, his] = [await goods(X), await goods(C)], offer = await H.call('market_offer', { give: { items: { glass: 4 } }, want: { items: { rope: 6 } } }, 20000), id = offer.json?.offer?.id ?? offer.json?.id; r.ok('the AI offers 4 glass for 6 rope', !offer.isError && !!id, offer.text.slice(0, 200));
      r.ok('another page shows the offer', await C.until((id) => window.__game.hud.offers.some((o) => o.id === id), id, EFFECT_MS)); await visible(C.page, 'btn-market').click(); await C.shows('panel', 3000); await shot(C, 'market'); await visible(C.page, 'panel').locator(`[data-act="accept"][data-id="${id}"]`).click();
      const has = ([g, p]) => { const s = window.__game.land.stock; return (s.glass ?? 0) === g && (s.rope ?? 0) === p; }; r.ok('accepted by a click: the goods are here', await C.until(has, [his.glass + 4, his.rope - 6], EFFECT_MS), [his, await goods(C)]); r.ok('... and there', await X.until(has, [hers.glass - 4, hers.rope + 6], EFFECT_MS), [hers, await goods(X)]); await closePanel(C.page);
      r.ok('no page shows the offer any more', (await Promise.all(three.map((p) => p.until(() => window.__game.hud.offers.length === 0, null, EFFECT_MS)))).every(Boolean)); await H.stop(); H = null;
    });

    // ---------------------------------------------------------------- 4 and 9. one leaves and comes back, while strangers do what they can
    await part('leave and come back in a flood', async () => {
      const s = await places(C, 'crate', [A, X]); m.floodSeenMs = s.seen; r.atMost('in the flood an order is in the others\' pages after ms', s.seen.length ? Math.max(...s.seen.map((x) => x ?? Infinity)) : NaN, SEEN_MS); if (s.said) r.metric('refusedInFlood', s.said);
      const was = whole(await C.see()); await agree(three, 'in the flood'); await C.close(); const h = await A.height(); r.ok('one page closed: the two others go on', (await Promise.all([A, X].map((p) => p.until((h) => window.__game.chain.height >= h + 5, h, 15000)))).every(Boolean));
      const from = Date.now(); await C.open(); r.ok('opened again it is played', await C.hasLand(BACK_MS)); m.backMs = Date.now() - from; r.atMost('from opening the page to the land ms', m.backMs, BACK_MS); r.equal('... the same land, and what was built', whole(await C.see()), was); r.ok('all hear one another again', await well(three, 2, 40000), await Promise.all(three.map((p) => p.page.evaluate(() => window.__game.local.info.shared))));
      // until a false copy was put at a height where one is taken: each minute has one
      const { blocks } = await G.ask('blocks'); const till = Date.now() + 65000 - (Date.now() - flood.at); let lies = 0; while (lies === 0 && Date.now() < till) { lies = first.serve.text().split('\n').filter((l) => /refused a copy/.test(l)).length; await sleep(200); }
      const { blocks: now } = await G.ask('blocks'), seconds = (Date.now() - flood.at) / 1000, grew = await A.height() - flood.height, { out } = await G.ask('stop'); m.flood = { ...out, blocks: grew, copies: out.copies.length, lies: out.copies.filter(([p]) => p).map(([, why]) => why), seconds };
      r.atLeast('what the strangers said in the rooms', out.sent, 100); r.atLeast('... and beside them', out.junk, 500); r.equal('what went wrong with the strangers themselves', out.errors, []); r.atLeast('false copies put', out.copies.length, 3); r.atLeast('... at a height where the relay takes one', m.flood.lies.length, 1); r.equal('... taken, or in the relay\'s line', out.copies.filter(([, why, there]) => why === '' || there), []);
      r.atLeast('blocks a second in the flood', grew / seconds, BLOCKS); const mirror = Object.fromEntries(Object.entries({ ...blocks, ...now }).map(([h, [hash]]) => [h, hash])); let compared = 0; for (const p of three) { const x = beside(mirror, await p.heads(), `the node outside, ${p.name}:`); compared += x.compared; r.ok(`the node outside the browser has ${p.name}'s blocks`, x.one); }
      r.atLeast('... compared; it computed the digest of the state after each', compared, SAME); r.equal('... digests in them', Object.values(now).every(([, digest]) => /^[0-9a-f]{64}$/.test(digest)), true);
      for (const p of three) { const ev = await p.events(), s = await p.stats(); r.equal(`${p.name}: words of strangers shown, what went wrong inside, holders`, [ev.filter((e) => /STRANGER/.test(JSON.stringify(e))).length, s.wrong, s.holders, s.shared.elsewhere], [0, null, 3, false]); } r.equal('warnings on the pages', (await Promise.all(three.flatMap((p) => ['tab-warn', 'shared-away', 'chain-alarm'].map((id) => p.count(id))))).filter(Boolean), []);
      await agree(three, 'after the flood');
    });
    await eva;

    // ---------------------------------------------------------------- 7. one key in two places
    await part('one key twice', async () => {
      const was = whole(await A.see()), key = path.join(tmp, 'ana.key'); await visible(A.page, 'btn-account').click(); const [file] = await Promise.all([A.page.waitForEvent('download'), visible(A.page, 'export-key').first().click()]); await file.saveAs(key); await A.page.keyboard.press('Escape');
      D = await person('Ana again'); await D.open(); const [chooser] = await Promise.all([D.page.waitForEvent('filechooser'), visible(D.page, 'import-key').first().click()]); await chooser.setFiles(key); await D.until(() => window.__said.some((t) => /^Key imported/.test(t)), null, 5000); await D.enter(A.name);
      r.ok('the key imported in another browser: that one plays the land', await D.hasLand(BACK_MS)); r.ok('the earlier page says that the land is played elsewhere', await A.shows('shared-elsewhere', TWIN_MS)); m.twinMs = Date.now() - D.clicked; r.equal('... the same land', whole(await D.see()), was); await shot(A, 'elsewhere');
      const order = async (p, z) => p.tool('place_parts', { parts: [{ material: 'plank', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: 5, y: 0, z }] }), no = await order(A, 5); r.ok('it orders nothing, and says why', !no.ok && /another computer/.test(no.error) && PLAIN_WORDS(no.error), no);
      const yes = await firstOk(() => order(D, 5)); r.ok('the later page orders', yes.ok, yes); r.ok('... once, for all to see', await X.until(([p, n]) => window.__game.hud.plots.get(p).parts.length === n, [A.land, was.parts.length + 1], EFFECT_MS));
      r.ok('the earlier page goes on showing the World: what the later one did there is in it', await A.until(([p, n]) => window.__game.hud.plots.get(p).parts.length === n, [A.land, was.parts.length + 1], TWIN_MS)); const h = await A.height(); await sleep(6000); const [here, there] = await Promise.all([A.height(), D.height()]); r.ok('... and its blocks go on beside the later page\'s', here >= h + 3 && there - here <= 3, { before: h, here, there });
      await visible(A.page, 'shared-play-here').click(); r.ok('its player asks for the land back: this page has it, the other says so', await D.shows('shared-elsewhere', TWIN_MS) && await A.until(() => window.__game.local.info.shared.elsewhere === false && window.__game.local.info.shared.away === '', null, TWIN_MS)); r.equal('... said in this one any more', await A.count('shared-elsewhere'), 0);
      const again = await firstOk(() => order(A, 7)), not = await order(D, 9); r.ok('it orders again, and the other does not', again.ok && !not.ok, [again, not]); r.ok('no order twice, none lost', await X.until(([p, n]) => window.__game.hud.plots.get(p).parts.length === n, [A.land, was.parts.length + 2], EFFECT_MS)); await D.close(); r.ok('the three hear one another', await well(three, 2, 30000)); await agree(three, 'after one key twice');
    });

    // ---------------------------------------------------------------- 8. builds that do not fit
    await part('builds that do not fit', async () => {
      const make = async (name, change) => { const dir = path.join(tmp, name); fs.cpSync(first.site, dir, { recursive: true }); change(dir); const f = await front(dir, first.port); fronts.push(f); const p = await person(name, f.url); await p.open(); return { f, p }; }, edit = (dir, file, a, b) => { const t = text(dir, file); if (t.split(a).length !== 2) throw new Error(`${file}: ${a} is not there once`); fs.writeFileSync(path.join(dir, file), t.replace(a, () => b)); };
      const { genesis } = JSON.parse(fs.readFileSync(first.file, 'utf8')), list = [await make('another genesis', (dir) => edit(dir, 'site-config.js', genesis, 'ab'.repeat(32))), await make('a changed program', (dir) => { const w = JSON.parse(text(dir, 'world/world.json')); w.texts.market += '\n'; fs.writeFileSync(path.join(dir, 'world/world.json'), JSON.stringify(w)); })];
      // a page that fits its own World, at the relay of this one
      const before = (await A.stats()).holders, stray = await front(two.site, first.port); fronts.push(stray); const S = await person('of another World', stray.url); await S.open(); await S.enter('Stray');
      for (const { f, p } of list) { await p.enter('Nobody'); r.ok(`${p.name}: the page says that game and World do not belong together`, await p.until(() => /do not belong together/.test(window.__said.at(-1)), null, 15000), await p.page.evaluate(() => window.__said)); r.equal('... connections to the relay, land', [f.asked, await p.page.evaluate(() => window.__game.me.plotId ?? null)], [0, null]); r.ok('... the join screen stays', await p.shows('join-name', 2000));
        r.equal('... Worlds stored', await p.page.evaluate(async () => { const all = await indexedDB.databases(); if (!all.some((d) => d.name === 'erafaber-tab')) return 0; return new Promise((done) => { const q = indexedDB.open('erafaber-tab'); q.onsuccess = () => { const k = q.result.transaction('texts').objectStore('texts').getAllKeys(); k.onsuccess = () => done(k.result.length); k.onerror = () => done(-1); }; q.onerror = () => done(-1); }); }), 0); await shot(p, 'does-not-fit'); await p.close(); }
      await sleep(Math.max(0, S.clicked + 10000 - Date.now())); r.ok('a page of another World at this relay says on its screen that the two do not belong together', /do not belong together/.test(await S.text('login-message')), await S.text('login-message')); r.equal('... land, height', await S.page.evaluate(() => [window.__game.me.plotId ?? null, window.__game.chain?.height ?? 0]), [null, 0]); m.stray = await S.page.evaluate(() => { const { shared, warn } = window.__game.local.info ?? {}; return [window.__said.at(-1), shared?.coming, shared?.away, warn]; }); r.ok('... and it does not go on as if all were well', !await S.page.evaluate(() => window.__game.me.id !== null) && m.stray[0].length > 12, m.stray); await shot(S, 'of-another-world'); await S.close(); r.equal('holders in this World', (await A.stats()).holders, before);
    });

    // ---------------------------------------------------------------- 6. the relay killed and started again
    await part('the relay away and back', async () => {
      const was = await Promise.all(three.map(async (p) => whole(await p.see()))); for (const p of three) { p.expected = true; await p.page.evaluate(() => { window.__same = true; }); await p.awaits('away', () => [...document.querySelectorAll('[data-testid="shared-away"]')].some((e) => e.offsetParent !== null && e.textContent.length > 20)); }
      const from = Date.now(); await first.serve.kill(); m.toldMs = await Promise.all(three.map((p) => p.since('away', from, AWAY_MS + 5000))); r.atMost('the relay killed: every page says so after ms', Math.max(...m.toldMs.map((x) => x ?? Infinity)), AWAY_MS); r.ok('... in words: the World waits, and an order may not stand', /does not answer/.test(await A.text('shared-away')) && /order/.test(await A.text('shared-away')), await A.text('shared-away')); r.equal('... none says how many others are played', await A.count('shared-others'), 0); await shot(A, 'away');
      first.serve = await first.start(); const at = Date.now(); r.ok('the same command goes on with the same World', !/took the copy of block 60 /.test(first.serve.text()), first.serve.text().slice(-300)); r.ok('without a reload every page plays on with the others', await well(three, 2, AGAIN_MS), await Promise.all(three.map((p) => p.page.evaluate(() => window.__game.local.info.shared)))); m.againMs = Date.now() - at; const back = await X.height(); r.ok('... and come to one block with them', (await Promise.all(three.map((p) => p.until((h) => window.__game.chain.height >= h + 4, back, AGAIN_MS)))).every(Boolean)); await agree(three, 'the relay back', AGAIN_MS - (Date.now() - at)); m.oneMs = Date.now() - at;
      for (const p of three) p.expected = false; r.equal('pages that were loaded anew', (await Promise.all(three.map((p) => p.page.evaluate(() => window.__same ?? false)))).filter((x) => !x).length, 0); r.equal('nobody\'s land changed', await Promise.all(three.map(async (p) => whole(await p.see()))), was);
      const s = await places(X, 'crate', others(three, X)); m.afterMs = s.seen; r.atMost('an order then is in the others\' pages after ms', s.seen.length ? Math.max(...s.seen.map((x) => x ?? Infinity)) : NaN, SEEN_MS); await agree(three, 'after the relay was away');
    });

    // ---------------------------------------------------------------- 5. all closed, one opened again
    await part('all closed, one opened', async () => {
      const was = whole(await X.see()), height = await X.height(), lands = await X.page.evaluate(() => [...window.__game.hud.plots.values()].filter((p) => p.ownerId).map((p) => [p.id ?? p.plotId, p.ownerId, p.stations.length, p.parts.length])); for (const p of three) await p.close(); const old = X.log; await sleep(3000);
      const from = Date.now(); await X.open(); r.ok('one opened again is played, alone', await X.hasLand(LAND_MS)); m.aloneMs = Date.now() - from; r.equal('its land and what was built', whole(await X.see()), was); r.equal('all lands, and what stands on them', await X.page.evaluate(() => [...window.__game.hud.plots.values()].filter((p) => p.ownerId).map((p) => [p.id ?? p.plotId, p.ownerId, p.stations.length, p.parts.length])), lands);
      r.atLeast('its height, against what was seen', (await X.stats()).height, height); r.ok('the World goes on', await X.until((h) => window.__game.chain.height > h + 3, height, 60000)); r.ok('it says that nobody else is there', /^No other land/.test(await X.text('shared-others')), await X.text('shared-others')); r.equal('blocks it had seen that are others now', Object.entries(await X.heads()).filter(([h, hash]) => old?.[h] !== undefined && old[h] !== hash && h <= height - 3), []); await shot(X, 'alone'); await X.close();
    });

    // ---------------------------------------------------------------- the second World: it slept
    if (early.closed) await part('a World that slept', async () => {
      await sleep(Math.max(0, early.closed + 1000 * SLEPT_S - Date.now())); const from = Date.now(); await E.open(); r.ok('opened after three minutes it is played', await E.hasLand(FIRST_MS)); m.sleptBackMs = Date.now() - from; const said = () => window.__log.some((l) => l.k === 'event' && /stood still for \d+ minutes/.test(l.m.text));
      r.ok('the page says that the World stood still, and for how long', await E.until(said, null, FIRST_MS), (await E.events()).slice(-5)); r.ok('... on the screen', /stood still for/.test(await E.text('event-feed'))); r.equal('her land and what she had built', whole(await E.see()), early.eva); r.ok('the World goes on', await E.until((h) => window.__game.chain.height > h + 3, early.height, 60000)); r.equal('what went wrong inside', (await E.stats()).wrong, null); await shot(E, 'slept'); await E.close();
    });
    m.branches = [...branches]; r.atMost('the longest branch that a page left again, blocks', Math.max(0, ...branches.values()), BRANCH); m.compared = same; r.atLeast('heights compared between pages', same, SAME);
    r.equal('console errors, page errors and failed requests', all.problems.slice(0, 10), []); r.equal('requests and sockets to anywhere but the page\'s origin (and the helper\'s ports)', all.outside.slice(0, 5), []); r.equal('what the page\'s policy forbade', all.csp, []);
    r.equal('players whose socket to /relay was not seen', three.concat(E).map((p) => p.name).filter((x) => !all.sockets.some(([who, to]) => who === x && /\/relay$/.test(to))), []); r.equal('sockets of workers to elsewhere', all.sockets.filter(([, to]) => !/^ws:\/\/127\.0\.0\.1:\d+\/relay$/.test(to)), []);
  } finally {
    m.totalMs = Date.now() - T0; G?.kill(); await Promise.all(people.map((p) => p.gone())); await H?.stop(); for (const w of fakes) { for (const c of w.clients) c.terminate(); w.close(); } for (const f of fronts) await f.close();
  }
}
/** An order right after the land changed hands may be asked for again: until it is taken, some seconds. */
async function firstOk(ask) { let x; for (let i = 0; i < 20; i++) { x = await ask(); if (x.ok) return x; await sleep(300); } return x; }

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-world-')), first = { bits: 8, dir: path.join(tmp, 'first') }; let two = null;
  try {
    first.port = await freePort(); first.file = path.join(first.dir, 'world.json'); first.site = path.join(first.dir, 'site');
    first.start = () => serving(/To play:/, 'blockchain/tab/build.mjs', '--out', first.dir, '--shared', '--serve', '--test', '--rich', '--port', String(first.port));
    const site = path.join(tmp, 'site'), [serve, w, own] = await Promise.all([first.start(), second(r, tmp), command('scripts/build-site.mjs', '--old', '--out', site)]); first.serve = serve; two = w;
    r.ok('the command founds a World, brings its first copy and serves it', /took the copy of block 60 /.test(serve.text()), serve.text().slice(-400)); r.equal('the site\'s own build', own.code, 0);
    await builds(r, { player: two.site, seeds: [two.seed, fs.readFileSync(path.join(first.dir, 'founder.key'), 'utf8').trim()], site, test: first.site });
    const policy = (await fetch(`http://127.0.0.1:${first.port}/`)).headers.get('content-security-policy') ?? ''; r.ok('the page is served with the site\'s policy', /script-src 'self'/.test(policy) && !/unsafe-eval/.test(policy) && /worker-src 'self'/.test(policy), policy);
    if (ctx.browser !== false && engineOn('chromium')) await play(r, { first, outDir: ctx.outDir || tmp, tmp, two });
  } finally { await first.serve?.kill(); await two?.relay.kill(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); }
  return r.result();
}
