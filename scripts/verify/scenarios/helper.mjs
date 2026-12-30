// (helper) The player's AI reaches his land through the helper, end to end: two real helpers (`node helper/index.js`, spoken to as an AI client does, JSON-RPC on stdio), every other port of their range held by a program that is none, and
// one page of the World on scripts/dev-host.mjs --test, in Chromium, found by data-testid.
//   tools      listed before any pairing: those of the game's rules (blockchain/game/rules.js), told as they are true in this World (game-rules.js), and `pair`
//   pairing    the code on the page, offered to both helpers and to nobody else; a wrong code, the right one, a second use, the other helper; a program that holds every place of a helper gives way; unlinked, and paired again with a new code
//   play       get_land is what the page shows; a craft and an order are the page's, and the craft is in a block, signed by the land's key; the largest call; wrong arguments
//   strangers  other origins, other hosts, a second tab, the page of another site, the network: refused
//   secrets    what the page sent to the helpers, sealed or not: no code, no private key; no code in the helpers' logs
//   the end    the tab closed is told to the AI; the helpers write only JSON-RPC and end with their stdin
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOLS as TRUE_HERE } from '../../../blockchain/game/game-rules.js';
import { PART, RECIPES, TOOLS } from '../../../blockchain/game/rules.js';
import { MAX_TABS } from '../../../helper/link.js';
import { RANGE, impostor, otherCode, privateKeyHex, recordSealed, scanSettled, spawnHelper, waitRangeFree } from '../lib/ai-helper.mjs';
import { Report } from '../lib/check.mjs';
import { devHost } from '../lib/chain-site-lib.mjs';
import { visible } from '../lib/chain-tab-browser.mjs';
import { Person, freePort } from '../lib/chain-world-lib.mjs';
import { Outside, lists, openPanel, ordersIn, wait } from '../lib/page-lib.mjs';
import { codeOf, framesOf, holds, knock, linkIs, linkState, onNetwork, otherSite, squat, tryFrom } from '../lib/page-link.mjs';

export const name = 'helper';
export const description = 'The AI helper: two real stdio helpers paired with a page of the World by one-time codes, in Chromium; the tools against the World\'s rules, what each refuses, what the page sends, unlinking, a closed tab';

// thresholds
const RANGE_WAIT_MS = 60000;   // another helper on this machine may hold a port of the range for a while
const LAND_MS = 60000;         // from the click to a land
const SETTLED_MS = 20000;      // the page and a node outside it have one World
const FIND_MS = 15000;         // from "Link my AI" to a code
const LINK_MS = 5000;          // from the paired answer to a page that says linked
const SHOWS_MS = 5000;         // from an AI's call answered to the page showing it
const CLIENT = 'Verify AI';
const CODE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const said = (a) => a.text.slice(0, 200);
/** Where the stock that the AI was told is not one that the page showed between before and after: [item]. */
const stockOff = (told, before, after) => [...new Set([before, after, told].flatMap((s) => Object.keys(s)))].filter((k) => { const [v, a, b] = [told, before, after].map((s) => s[k] ?? 0); return v < Math.min(a, b) || v > Math.max(a, b); });

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-helper-')), h = devHost(path.join(tmp, 'dev'), await freePort()), shots = path.join(ctx.outDir || tmp, 'helper'), all = lists(), helpers = [], T0 = Date.now(), m = r.metric('helper', { ms: {} }), lap = (k) => { m.ms[k] = Date.now() - T0; };
  let p = null, out = null, looks = null, fillers = [], other = null, squatters = null, n = 0; fs.mkdirSync(shots, { recursive: true });
  const shot = (label) => p.page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {});
  try {
    // ---------------------------------------------------------------- the page on its way to a land; the helpers meanwhile
    const enter = (async () => { [p] = await Promise.all([Person.make({ all, dir: path.join(tmp, 'profile'), name: 'Ai', origins: [h.url], url: h.url }), h.start()]); m.frames = framesOf(p.context); await p.open(); await p.enter('Ai'); looks = Outside.beside(h, p.page); looks.catch(() => {}); return p.hasLand(LAND_MS); })(); enter.catch(() => {});
    const range = await waitRangeFree(RANGE_WAIT_MS); if (range.busy.length) r.metric('ports held by others', range.busy); for (const label of ['helper A', 'helper B']) { const x = spawnHelper(label); helpers.push(x); await x.ready; } const [A, B] = helpers;
    r.ok('two helpers on one machine listen on two ports of 47800-47809', RANGE.includes(A.port) && RANGE.includes(B.port) && A.port !== B.port, [A.port, B.port]); fillers = await Promise.all(RANGE.filter((x) => x !== A.port && x !== B.port).map(impostor)); r.equal('ports of the rest of the range without a program that is no helper', fillers.filter((f) => !f.wss).map((f) => f.port), []);
    const lan = await onNetwork(A.port); if (lan === null) r.metric('network', 'this machine has no address in a network: not asked there'); else r.ok('the helper is not reachable on this machine\'s address in the network', lan.said !== 'connected', lan);
    for (const x of helpers) { const a = await x.rpc('initialize', { capabilities: {}, clientInfo: { name: x === A ? CLIENT : `${CLIENT} B`, version: '1' }, protocolVersion: '2025-11-25' }); x.notify('notifications/initialized'); r.equal(`${x.label}: initialize server name`, a.result?.serverInfo?.name, 'erafaber'); r.ok(`${x.label}: instructions tell the AI to pair`, /pair/i.test(a.result?.instructions ?? ''), a.result?.instructions?.slice(0, 120)); }
    const tools = new Map(((await A.rpc('tools/list')).result?.tools ?? []).map((t) => [t.name, t])), theirs = (t) => { const { $schema, ...x } = tools.get(t.name)?.inputSchema ?? {}; return x; };
    r.equal('the tools listed before pairing: the World\'s, and pair', [...tools.keys()].sort(), ['pair', ...TOOLS.map((t) => t.name)].sort()); r.equal('tools whose arguments are not the World\'s', TOOLS.filter((t) => sorted(theirs(t)) !== sorted(t.input)).map((t) => t.name), []); r.equal('tools whose description is not the World\'s', TRUE_HERE.filter((t) => tools.get(t.name)?.description !== t.description).map((t) => t.name), []);
    const early = await A.call('get_land'); r.ok('a game tool before pairing answers an error asking to pair', early.isError && /pair/i.test(early.text), said(early)); other = await otherSite(); lap('helpers');
    const joined = await enter; lap('land'); r.ok(`in game within ${LAND_MS} ms of the click`, joined, joined ? '' : await p.text('login-message')); if (!joined) { await shot('no-land'); return r.result(); } const { page } = p; if (await p.shows('key-later', 3000)) await visible(page, 'key-later').click();

    // ---------------------------------------------------------------- pairing
    squatters = await squat(A.port, new URL(h.url).origin, MAX_TABS); r.equal('the sealed-frame recorder is installed', await recordSealed(page), true);
    r.ok('Connect my AI shows how to link one', await openPanel(page, 'btn-connect-ai') !== null && await p.shows('ai-local', 3000)); r.equal('ai-link-state before linking', await linkState(page), 'off'); r.equal('no pairing code before linking', await p.count('ai-pair-code'), 0); r.equal('... and nothing sent to any port of the range', m.frames.length, 0);
    await visible(page, 'ai-link-start').click(); const waiting = await linkIs(page, 'waiting', FIND_MS); r.ok(`the page finds the helpers and shows a code within ${FIND_MS / 1000} s`, waiting, await linkState(page)); if (!waiting) { await shot('no-helper'); return r.result(); }
    const code = await codeOf(page), offered = () => [...new Set(m.frames.filter((f) => f.kind === 'offer').map((f) => f.port))].sort(); r.ok('ai-pair-code shows a code of the form ABCD-EFGH', CODE.test(code), code.replace(/[A-Z0-9]/g, 'X')); r.ok('ai-unlink (Cancel) shown while waiting', await p.shows('ai-unlink', 2000)); await scanSettled(page); await wait(() => offered().length >= 2, 3000); r.equal('the page offered its code to both helpers, and to no other program of the range', offered(), [A.port, B.port].sort()); await shot('code');
    const wrong = await A.call('pair', { code: otherCode(code) }); r.ok('a wrong code is refused', wrong.isError && /wrong|expired/i.test(wrong.text), said(wrong)); r.equal('still waiting after a wrong code', await linkState(page), 'waiting');
    const ok = await A.call('pair', { code: code.toLowerCase() }); r.ok('the right code pairs (case and dash do not matter)', !ok.isError && ok.json?.paired === true, said(ok)); r.ok('pair results never echo the code', !holds(wrong.text + ok.text, code));
    const linked = await linkIs(page, 'linked', LINK_MS); r.ok(`ai-link-state becomes linked within ${LINK_MS / 1000} s`, linked, await linkState(page)); r.ok(`... although ${MAX_TABS} silent connections held every place of helper A (the oldest gave way: 4429)`, linked && squatters.codes().includes(4429), squatters.codes()); squatters.close();
    r.equal('the page knows the AI client by name', await page.evaluate(() => window.__game.aiLink?.client), CLIENT); r.ok('ai-unlink shown once linked', await p.shows('ai-unlink', 2000)); r.equal('ai-pair-code and ai-link-start once linked', [await p.count('ai-pair-code'), await p.count('ai-link-start')], [0, 0]); await shot('linked');
    const again = await A.call('pair', { code }), onB = await B.call('pair', { code }), landB = await B.call('get_land'); r.ok('a second use of the code on the same helper is refused', again.isError, said(again)); r.ok('the code is refused by the other helper (the page dropped it)', onB.isError, said(onB)); r.ok('the other helper still cannot play', landB.isError && /pair/i.test(landB.text), said(landB)); lap('paired');

    // ---------------------------------------------------------------- the land, played by the AI
    const me = await p.see(), land = await A.call('get_land'), now = await p.see(), g = land.json ?? {}; r.ok('get_land through the helper answers', !land.isError && !!g.land, said(land)); r.equal('get_land: same plot as the page', g.land?.id, me.plotId); r.ok('get_land: same stock as the page', Object.keys(g.stock ?? {}).length > 0 && stockOff(g.stock, me.stock, now.stock).length === 0, [me.stock, g.stock, now.stock]); r.equal('get_land: same units as the page', (g.units ?? []).map((u) => u.id).sort(), me.units.map((u) => u.id).sort());
    const had = me.stock.stone_tools ?? 0, craft = await A.call('craft', { recipe: 'stone_tools' }, 25000); r.ok('craft stone_tools through the helper', !craft.isError, said(craft)); r.ok(`the page's stockpile shows the crafted stone_tools within ${SHOWS_MS / 1000} s`, await p.until((x) => (window.__game.land.stock.stone_tools ?? 0) === x, had + RECIPES.stone_tools.out.stone_tools, SHOWS_MS), (await p.see()).stock);
    out = await looks; r.ok('a node outside the browser has the land too', await out.settled(page, SETTLED_MS) !== null, await p.see()); const order = await out.order((o) => o.by === me.id && o.entry === 'craft' && o.done, 8000); r.ok('the craft is an order in a block, signed by this land\'s key and applied, as a node outside the browser has it', !!order?.signed && order.input.recipe === 'stone_tools', order);
    const settler = g.units?.find((u) => u.kind === 'settler'), tree = g.nodes?.find((x) => x.type === 'tree' && x.amount > 0), sent = await A.call('order_units', { order: { node_id: tree?.id, type: 'gather' }, unit_ids: [settler?.id] }, 25000); r.ok('order_units gather through the helper', !sent.isError, said(sent)); r.ok('the page shows the settler\'s new gather order', await p.until(([u, t]) => { const o = window.__game.units.latest.units.get(u)?.order; return o?.type === 'gather' && o.nodeId === t; }, [settler?.id, tree?.id], SHOWS_MS));
    const many = Array.from({ length: PART.MAX_PER_CALL }, (_, i) => ({ material: 'wood', rot: 12.5, shape: 'box', sx: 0.4, sy: 0.4, sz: 0.4, x: 1.25 + (i % 20) * 1.1, y: 0, z: 1.25 + Math.floor(i / 20) * 2.2 })), big = await A.call('place_parts', { dry_run: true, parts: many }, 25000); r.ok(`place_parts dry run with ${many.length} parts, the most of one call, reaches the game`, !/too large|validation/i.test(big.text) && (!big.isError || /parts\[\d+\]/.test(big.text)), said(big)); r.equal('the page stays linked after the large call', await linkState(page), 'linked');

    const was = await p.see(), bad = await A.call('craft', { recipe: 123 }), extra = await A.call('craft', { plot_id: 1, recipe: 'stone_tools' }), none = await A.rpc('tools/call', { arguments: {}, name: 'delete_world' }); r.ok('craft with a number as recipe is refused with a clear error', bad.isError && /recipe|invalid|validation|expected/i.test(bad.text), said(bad)); r.ok('an extra argument (plot_id) is refused with a clear error', extra.isError && /plot_id|unrecognized|invalid|validation/i.test(extra.text), said(extra)); r.ok('an unknown tool is refused', !!none.error || none.result?.isError === true, none);
    await p.until((x) => window.__game.chain.height >= x, was.height + 3, 15000); r.equal('refused calls changed nothing, three blocks later (stone_tools)', (await p.see()).stock.stone_tools ?? 0, was.stock.stone_tools ?? 0); r.equal('... and one craft of this land was applied in all', (await ordersIn(out.node, (o) => o.by === me.id && o.entry === 'craft' && o.done)).length, 1); lap('played');

    // ---------------------------------------------------------------- strangers
    const origin = new URL(h.url).origin, [foreign, alike, silent, host, tab] = await Promise.all([knock(A.port, { Origin: 'https://evil.example' }), knock(B.port, { Origin: 'http://localhost.evil.example' }), knock(B.port, {}), knock(B.port, { Host: 'evil.example', Origin: origin }), knock(A.port, { Origin: origin })]);
    r.equal('a socket with a foreign Origin is refused (paired helper)', foreign, 'HTTP 403'); r.equal('a look-alike Origin is refused (unpaired helper)', alike, 'HTTP 403'); r.equal('a socket with no Origin is refused', silent, 'HTTP 403'); r.equal('a socket with a non-loopback Host is refused', host, 'HTTP 403'); r.equal('while paired, a second tab is closed (4409)', tab, 'closed 4409');
    const theirPage = await (await p.browser.browser.newContext()).newPage(); await theirPage.goto(other.base, { waitUntil: 'load' }); const tries = [await tryFrom(theirPage, A.port), await tryFrom(theirPage, B.port)]; await theirPage.context().close(); for (const [i, who] of ['the paired', 'an unpaired'].entries()) r.ok(`a page from another origin (127.0.0.2) cannot open ${who} helper's socket`, !tries[i].opened && tries[i].messages.length === 0, tries[i]);
    const refused = `refused a connection from origin "${other.base}"`; r.ok('both helpers logged refusing that origin', helpers.every((x) => x.stderr.includes(refused)), refused); const still = await A.call('get_land'); r.ok('the paired link still works after the refused attempts', still.json?.land?.id === me.plotId, said(still)); r.equal('the page is still linked', await linkState(page), 'linked'); lap('strangers');

    // ---------------------------------------------------------------- unlinked, and paired again
    if (!await p.shows('ai-unlink', 1000)) await openPanel(page, 'btn-connect-ai'); await visible(page, 'ai-unlink').first().click(); r.ok('ai-unlink: state off', await linkIs(page, 'off', 3000), await linkState(page)); const off = await wait(async () => { const a = await A.call('get_land'); return a.isError ? a : null; }, 3000); r.ok('after unlink the next call fails saying the player unlinked', /unlink/i.test(off?.text ?? ''), off?.text);
    await visible(page, 'ai-link-start').click(); r.ok('ai-link-start after unlink shows a code again', await linkIs(page, 'waiting', FIND_MS), await linkState(page)); const code2 = await codeOf(page); r.ok('the new code differs from the used one', CODE.test(code2) && code2 !== code); await scanSettled(page); const old = await A.call('pair', { code }); r.ok('the used code is refused after unlink', old.isError, said(old));
    const ok2 = await A.call('pair', { code: code2 }); r.ok('the new code pairs again', !ok2.isError && ok2.json?.paired === true, said(ok2)); r.ok('linked again', await linkIs(page, 'linked', LINK_MS), await linkState(page)); const land2 = await A.call('get_land'); r.ok('get_land works after pairing again', land2.json?.land?.id === me.plotId, said(land2)); await shot('linked-again');

    // ---------------------------------------------------------------- secrets
    const kinds = [...new Set(m.frames.map((f) => f.kind))].sort(), key = await privateKeyHex(page), seed = key?.slice(-64) ?? '', sealed = await page.evaluate(() => window.__sealed), holdsKey = (t) => seed !== '' && t.toLowerCase().includes(seed); m.kinds = kinds; m.sealed = sealed.length;
    r.ok('the page sent the helpers only pairing steps and sealed frames', kinds.includes('s') && kinds.every((k) => ['offer', 'proof', 'nack', 's'].includes(k)), kinds); r.ok('the private key could be read for the check', /^[0-9a-f]{64,}$/.test(key ?? '')); r.equal('... and the page holds no other secret for an AI', await page.evaluate(() => window.__game.me.aiSecret ?? null), null); r.equal('frames to a helper that carry a pairing code or the private key', m.frames.filter((f) => holds(f.text, code, code2) || holdsKey(f.text)).length, 0);
    r.ok('the recorder saw the sealed results', sealed.some((x) => x.includes('"t":"result"')), sealed.length); r.equal('sealed frames whose plain text carries the private key or a pairing code', sealed.filter((x) => holdsKey(x) || holds(x, code, code2)).length, 0); r.ok('neither pairing code appears in the helpers\' stderr', !holds(A.stderr + B.stderr, code, code2));

    // ---------------------------------------------------------------- the end
    r.equal('what went wrong inside the page', (await p.stats()).wrong, null); await p.close(); const gone = await wait(async () => { const a = await A.call('get_land'); return a.isError ? a : null; }, 5000); r.ok('after the tab closes the next call fails saying the tab closed', /closed|lost/i.test(gone?.text ?? ''), gone?.text);
    r.ok('the helpers wrote nothing but JSON-RPC on stdout', helpers.every((x) => !x.stdoutJunk), helpers.map((x) => x.stdoutJunk?.slice(0, 100))); r.equal('requests of the AI that were answered more than once', helpers.flatMap((x) => [...x.answers].filter(([, k]) => k !== 1)), []); r.ok('the helpers are still running', helpers.every((x) => x.exited === null), helpers.map((x) => x.exited));
  } catch (e) { r.ok('played to its end', false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); } finally {
    await Promise.all(helpers.map((x) => x.stop())); squatters?.close(); for (const f of fillers) f.wss?.close(); other?.close(); (await looks?.catch(() => null))?.close(); await p?.gone(); await h.stop(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); m.frames = m.frames?.length; lap('total');
  }
  r.equal('exit codes of the helpers when the AI client closes their stdin', helpers.map((x) => x.exited), [0, 0]); r.equal('console errors, page errors and failed requests', all.problems.slice(0, 10), []); r.equal('what the page\'s policy forbade', all.csp, []); r.equal('requests and sockets to anywhere but the site and the helpers', all.outside.slice(0, 5), []);
  return r.result();
}
/** A value as text, whatever the order of its fields. */
function sorted(x) { return JSON.stringify(x, (k, v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)); }
