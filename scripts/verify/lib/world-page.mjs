// The World on the static site (stage 2 one-world), as the older browser scenarios (site, helper,
// relay, cloud) enter it now that the site has no solo world: a dev/test site (built with
// --dev-founding, or served by serve-site --relay: SITE.worldFounding true, no pin) where the first tab
// founds the World ("Enter the World" = start-local-world, then world-found and its confirm-ok) and
// plays the land it gets; a later tab joins that World (it plays once the World gives it a land, and
// watches it until then: a new land opens every 10 minutes of world time). Elements by data-testid only.

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });

/** The tab plays its land: the World holds one for its key, the HUD is up, connected as that player. */
export const playing = (page, timeout = 20000) => page.waitForFunction(() => {
  const g = window.__game, i = g?.world?.info;
  return !!i && i.phase === 'live' && !!i.land && g.me.id != null && !!g.land && !g.world.watching && !document.getElementById('hud')?.classList.contains('hidden');
}, null, { timeout, polling: 150 }).then(() => true, () => false);

/** The tab is in the World (live, connected as a player or as a watcher). */
export const inWorld = (page, timeout = 20000) => page.waitForFunction(() => {
  const g = window.__game, i = g?.world?.info;
  return !!i && i.phase === 'live' && i.height !== null && (g.world.want === 'player' || g.world.want === 'watch') && !document.getElementById('hud')?.classList.contains('hidden');
}, null, { timeout, polling: 150 }).then(() => true, () => false);

/**
 * "Enter the World" on a dev/test site and found it (the tab finds nobody, waits, is offered
 * world-found; the confirmation is accepted). → {ok, waited, found, ms}
 */
export async function enterAndFound(page, name, { waitMs = 40000, landMs = 20000 } = {}) {
  const t0 = Date.now();
  await page.getByTestId('join-name').fill(name);
  await visible(page, 'start-local-world').click();
  const waited = await visible(page, 'world-found').first().waitFor({ timeout: waitMs }).then(() => true, () => false);
  if (!waited) return { ok: false, waited, found: false, ms: Date.now() - t0, info: await infoOf(page) };
  await visible(page, 'world-found').first().click();
  const asked = await visible(page, 'confirm-ok').first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (asked) await visible(page, 'confirm-ok').first().click();
  const ok = await playing(page, landMs);
  return { ok, waited, found: asked, ms: Date.now() - t0 };
}

/** "Enter the World" of a site where it already runs: → {ok, ms} once the tab is in the World (player or watcher). */
export async function enterWorld(page, name, { timeout = 45000 } = {}) {
  const t0 = Date.now();
  await page.getByTestId('join-name').fill(name);
  await visible(page, 'start-local-world').click();
  const ok = await inWorld(page, timeout);
  return { ok, ms: Date.now() - t0 };
}

export const infoOf = (page) => page.evaluate(() => { const i = window.__game?.world?.info; return i ? { phase: i.phase, role: i.role, height: i.height, land: i.land, via: i.via } : null; }).catch(() => null);
