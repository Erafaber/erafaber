// What the page does only for the old game: loaded by client/main.js, by one import() at its start, when the page is the old one's (client/site.js detectMode 'server' or 'static'), and never by the site of the new World, whose build
// does not hold this file nor what only it reaches (scripts/build-site.mjs). It goes with the old game.
//   'server': the page comes from the Node development host (server/index.js), joined over a WebSocket.
//   'static': the old static site (scripts/build-site.mjs --old); this browser's node of the ONE World runs in a worker of this tab (client/world-host.js, delivery one-world): the page plays its land there, or watches the World while it
//             has none. A solo world of an earlier version stays in this browser, untouched, and can be downloaded.
//   const old = await openOldPage(mode)     puts the old markup and rules into the page: before the interface is made (client/hud.js binds what it finds)
//   old.bind(page)                          page: what of client/main.js it uses, each as it is now: {hud, net, account, chain, joined, watching, aiLink, want, local} (it sets the last two)
import { TEST_PHASE_FACTS, callRefusal } from '../sim/world-node.js';
import * as identity from './identity.js';
import { storage } from './net.js';
import { LocalTransport } from './transport.js';
import { WebSocketTransport, WorldHost } from './old-transport.js';
import { relayStatus } from './relay-link.js';
import { WorldPanel } from './world-panel.js';
import { $, esc } from './util.js';

/** What the join screen says (client/hud.js showLogin `words`). */
const WORDS = {
  server: {
    busy: null, enter: null, explain: '', opening: 'Connecting…',
    keyless: 'This browser has no key now. Import your key file to get your land back; entering without it gives you a new land.',
    resume: 'You already have a land saved in this browser: join to pick up where you left off.',
  },
  static: {
    busy: ['Your land is open in another tab of this browser.', 'One tab at a time plays a land in the World. Switch to that tab, or close it: this tab takes over as soon as it is closed.'],
    enter: 'Enter the World', opening: 'Opening the World…',
    explain: 'There is one World for everyone, kept by the players\' own tabs: this tab joins it through a relay and keeps a copy in this browser. Your land is drawn by lot.',
    keyless: 'This browser has no key now. Import your key file to get your land back; entering without it gives you a new land.',
    resume: 'You have been in the World with this browser: enter to pick up where you left off.',
  },
};

export async function openOldPage(mode) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/old-page.css';
  await new Promise((done) => { css.onload = css.onerror = done; document.head.append(css); });
  $('start-local').insertAdjacentHTML('beforebegin', HTML.joinButton);
  $('local-explain').insertAdjacentHTML('afterend', HTML.solo);
  $('minimap-wrap').insertAdjacentHTML('afterend', HTML.notices);
  $('tab-note').insertAdjacentHTML('afterend', HTML.panel);
  $('ai-local').insertAdjacentHTML('afterend', HTML.server);
  $('login-facts-title').textContent = 'The World is in its test phase: what to know';
  return new OldPage(mode);
}

class OldPage {
  constructor(mode) { this.mode = mode; this.page = null; this.panel = null; this.panelAt = 0; }
  get server() { return this.mode === 'server'; }

  bind(page) {
    this.page = page;
    const { hud } = page;
    hud.words = WORDS[this.mode];
    $('join-button').classList.toggle('hidden', !this.server);
    for (const b of document.querySelectorAll('[data-chain-close]')) b.addEventListener('click', () => $(b.dataset.chainClose).classList.add('hidden'));
    $('ai-local').classList.toggle('hidden', this.server);
    $('ai-server').classList.toggle('hidden', !this.server);
    if (this.server) {
      // the panel shows the HTTP MCP endpoint of the Node host instead of the helper
      $('token-toggle').onclick = () => { hud.tokenRevealed = !hud.tokenRevealed; hud._fillAiPanel(); };
      hud.fillAi = () => this._fillAi(hud);
      hud._fillAiPanel();
      return;
    }
    this.panel = new WorldPanel({
      confirm: (o) => page.account.confirm(o),
      startOver: () => page.local.startOver(),
      takeBack: () => page.local.takeBack(),
      found: () => page.local.found(),
    }, TEST_PHASE_FACTS);
    this._saveBeforeLeaving();
  }

  // ---------- what the page asks ----------
  get notSent() { return this.server ? 'No connection to the server.' : 'Not connected to the World right now.'; }
  get opening() { return WORDS[this.mode].opening; }
  get stopped() { return this.server ? 'Connection refused by the server. Reload the page.' : 'The world stopped. Reload the page.'; }
  get imported() { return `${this.server ? 'Enter the world' : 'Open the world'} to play its land.`; }
  get greeting() { return this.server ? null : 'Welcome to the World! This is your land. Select your settlers and right-click a tree to gather.'; }
  /** This browser already plays: the page goes back in at once. */
  get resumed() { return this.server ? storage.joined : storage.flag('worldJoined'); }
  /** No connection is wanted now (the World is not here yet): nothing is said of it. */
  get quiet() { return !this.server && this.page.want === 'none'; }
  /** Why the AI's calls have no game to go to, in words it can act on; null: there is one. */
  get unavailable() { return this.page.local && this.page.want === 'none' ? callRefusal(this.page.local.info)?.message || null : null; }
  get relay() { return relayStatus(); }

  transport() {
    if (this.server) {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      return new WebSocketTransport(`${proto}//${location.host}/ws`);
    }
    return new LocalTransport(this.page.local, { watch: this.page.want === 'watch' });
  }

  /** The join screen: the test phase's facts, readable before joining; a solo world of an earlier version, kept. */
  openLogin() {
    if (this.server) return;
    $('login-facts-list').innerHTML = TEST_PHASE_FACTS.map((f) => `<li>${esc(f)}</li>`).join('');
    $('login-facts').classList.remove('hidden');
    if (!storage.localWorld) return;
    $('solo-kept').classList.remove('hidden');
    $('solo-download').onclick = () => downloadSolo().catch((err) => this.page.hud.loginError(`The solo world could not be read: ${err.message}`));
  }

  async join(name) {
    if (this.server) { this.page.net.connect(name); return; }
    // the node signs with the player's key from the worker: it must exist first
    try { await identity.loadOrCreate(); } catch {
      this.page.hud.loginError('This browser could not create or read your player identity (it needs WebCrypto Ed25519 and IndexedDB).');
      return;
    }
    this._start(name);   // the World's state decides when to connect (_follow)
  }

  /** The first welcome: the World panel makes room. */
  entered() { this.panel?.setBig(false); }
  welcomed() { if (!this.server) storage.flag('worldJoined', true); }
  /** Forgotten key: the World is not resumed by itself. */
  forgotten() { storage.flag('worldJoined', false); }
  linked(on) { this.panel?.setAi(on); }

  /** The host ended the connection for good; → whether that is dealt with here. */
  closed() {
    if (this.server) return false;
    // the World's join was refused (no land for this key any more, the key changed in another tab):
    // the World's next state (each second) decides again whether this tab plays or watches. The AI
    // stays paired: its calls in flight fail (retryable) and the next ones are told why (ai-in-world)
    this.page.aiLink?.hostDown();
    this.page.want = 'none';
    return true;
  }

  /** What the chain of the old World says beside its height: a check that failed, play that was discarded. */
  onChain(msg) {
    const { chain } = this.page;
    if (Number.isInteger(msg.alarms) && msg.alarms > chain.alarms && msg.alarm) {
      chain.alarms = msg.alarms;
      chain.lastAlarm = msg.alarm;
      // the height stays in window.__game.chain.lastAlarm and the World panel's Diagnostics, not in the notice
      notice('chain-alarm', `${msg.alarm.why ? msg.alarm.why.charAt(0).toUpperCase() + msg.alarm.why.slice(1) : 'The world state differs from its chain'}${msg.alarm.height != null ? ` (at ${msg.alarm.height} s of World time)` : ''}. The game goes on; this is reported so it can be looked into.`);
    }
    if (msg.reorg) {
      chain.discarded.push(msg.reorg);
      const s = Math.round(msg.reorg.discardedS);
      notice('chain-discarded', `Your tab took the other one and lost the last ${s >= 120 ? `${Math.round(s / 60)} minutes` : `${s} seconds`} of play on this side.`);
    }
  }

  frame(now) {
    if (!this.panel || now - this.panelAt <= 300) return;
    // the compact World panel sits under the land card, which grows and shrinks with the stockpile
    this.panelAt = now;
    const card = $('land-card');
    const top = this.page.joined && !this.page.watching && card.offsetParent ? card.offsetTop + card.offsetHeight + 10 : 14;
    if ($('world-panel').style.top !== `${top}px`) $('world-panel').style.top = `${top}px`;
  }

  // ---------- the node of the old World in this tab ----------
  /** Starts this browser's node of the World (once). */
  _start(name) {
    const { page } = this, { hud } = page, { panel } = this;
    if (page.local) return;
    const local = page.local = new WorldHost();
    local.onStatus = (status, detail) => {
      hud.loginBusy(status === 'busy');
      if (status === 'ready') {
        // the World runs here: its panel is the page until this tab watches or plays
        $('login').classList.add('hidden');
        panel.setBig(!page.joined);
        panel.open();
      }
      if (status === 'error') {
        if (!page.joined) { $('login').classList.remove('hidden'); hud.loginError(detail); }
        else hud.showBanner(detail);
      }
    };
    local.onSaveError = (message) => hud.toast(`Could not save the World in this browser: ${message}`, 'err');
    local.onWorld = (m) => { panel.render(m); this._follow(m.info); panel.setAi(page.aiLink?.state === 'linked'); };
    // plain words (live-cleanup): the World's fingerprint (block 1) is under "About the World", not in a toast
    local.onFounded = () => hud.toast('You founded the World: it runs in this tab now.');
    local.start(name);
  }

  /** Plays the land when the World holds one for this key, watches while it does not, nothing while it is not here. */
  _follow(info) {
    const { page } = this, { hud } = page;
    const next = info && info.phase === 'live' && info.height !== null ? (info.land ? 'player' : 'watch') : 'none';
    if (next === page.want) return;
    page.want = next;
    // the AI's calls in flight went with the old connection (net.connect/disconnect close it without a
    // word): answered now, retryable; the AI stays paired (delivery ai-in-world)
    page.aiLink?.hostDown();
    // "Connect my AI" only while this tab plays a land (the World panel says why not, world-ai)
    document.body.classList.toggle('ai-off', next !== 'player');
    if (next !== 'player' && hud.aiOpen) hud.toggleAi(false);
    // no World in this tab now (a start over, a World taken back): its panel is the page again
    this.panel.setBig(next === 'none' || !page.joined);
    if (next === 'none') { page.net.disconnect(); hud.setConnected(true); return; }
    page.net.connect(storage.name);
  }

  /** Saves the World's chain of this tab (if any) before the page goes away. */
  save() { const { local } = this.page; return local && local.status === 'ready' ? local.save() : Promise.resolve(true); }
  _saveBeforeLeaving() {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.save(); });
    // beforeunload comes first on a reload or a closed tab: the worker (another thread) saves while the page
    // unloads; pagehide is the last chance: the node leaves (a keeper seals and publishes its last block)
    // A tab that keeps the World: a closing tab's worker is stopped within milliseconds, and the World's
    // chain never restores an unsealed block (sim/chain.js: only sealed blocks), so the ticks and orders of
    // its open block would be lost. The page holds its thread for at most UNLOAD_SAVE_MS while the worker
    // (another thread) cuts, seals, publishes and writes that block (WorldNode.save); nothing else waits.
    const UNLOAD_SAVE_MS = 250;
    window.addEventListener('beforeunload', () => {
      const { local } = this.page, keeping = local?.status === 'ready' && local.info?.role === 'keeper';
      this.save();
      if (!keeping) return;
      // (its reply cannot arrive while this thread waits: the wait is a fixed bound, measured at about
      // 10 to 30 ms of work in Chromium and Firefox)
      const end = performance.now() + UNLOAD_SAVE_MS;
      while (performance.now() < end) { /* the worker saves meanwhile */ }
    });
    window.addEventListener('pagehide', () => { const { local } = this.page; if (local && local.status === 'ready') local.leave(); });
  }

  // ---------- "Connect my AI" on the Node host ----------
  _fillAi(hud) {
    const url = `${window.location.origin}/mcp`;
    const real = hud.me.aiSecret || '';
    // the token stays masked in every block until "Show"; Copy always copies the real value
    const build = (token) => ({
      token,
      claude: `claude mcp add --transport http erafaber ${url} --header "Authorization: Bearer ${token}"`,
      codex: `export ERAFABER_TOKEN="${token}"\ncodex mcp add erafaber --url ${url} --bearer-token-env-var ERAFABER_TOKEN`,
      json: JSON.stringify({ mcpServers: { 'erafaber': { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
      urlToken: `${url}?token=${token}`,
    });
    hud.copyTexts = build(real);
    const shown = hud.tokenRevealed || !real ? hud.copyTexts : build(`${real.slice(0, 4)}${'•'.repeat(12)}`);
    $('ai-token').textContent = shown.token;
    $('cmd-claude').textContent = shown.claude;
    $('cmd-codex').textContent = shown.codex;
    $('cmd-json').textContent = shown.json;
    $('url-token').textContent = shown.urlToken;
    $('token-toggle').textContent = hud.tokenRevealed ? 'Hide' : 'Show';
  }
}

function notice(id, text) { $(`${id}-text`).textContent = text; $(id).classList.remove('hidden'); }

/** The solo world an earlier version of the site saved in this browser, as a file (it stays saved here too). */
async function downloadSolo() {
  const { openChainStore } = await import('./idb-storage.js');
  const id = storage.localWorld;
  const st = await openChainStore(id);
  const { head, blocks, checkpoints } = st.loaded;
  await st.close();
  const file = { format: 'erafaber-solo-world', version: 1, worldId: id, note: 'A solo world of an earlier version of Erafaber, as this browser saved it (client/idb-storage.js openChainStore).', head, blocks, checkpoints };
  const blob = new Blob([JSON.stringify(file) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `erafaber-solo-world-${id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ---------- its markup ----------
const HTML = {
  joinButton: `
        <button id="join-button" class="btn btn-accent btn-big" type="submit" data-testid="join-button">Enter the world</button>
`,
  solo: `
      <!-- a solo world saved by an earlier version of the site: kept, never deleted -->
      <div id="solo-kept" class="login-note notice hidden" data-testid="solo-kept">
        <span>This browser keeps a solo world from an earlier version of the game. The site now has only the World, shared by everyone, so the solo world no longer opens here; it stays saved in this browser, unchanged.</span>
        <button type="button" class="btn btn-small" id="solo-download" data-testid="solo-download">Download my solo world</button>
      </div>
`,
  notices: `
    <!-- chain notices: the state hash alarm, and the play discarded by a move to another branch (plain words: live-cleanup) -->
    <div id="chain-alarm" class="chain-notice panel hidden" data-testid="chain-alarm" role="alert">
      <div class="cn-body"><b>World check failed.</b> <span id="chain-alarm-text"></span></div>
      <button class="close" data-chain-close="chain-alarm" aria-label="Close">×</button>
    </div>
    <div id="chain-discarded" class="chain-notice panel hidden" data-testid="chain-discarded" role="alert">
      <div class="cn-body"><b>Two versions of the World met.</b> <span id="chain-discarded-text"></span></div>
      <button class="close" data-chain-close="chain-discarded" aria-label="Close">×</button>
    </div>
`,
  panel: `
  <!-- The World (static site, delivery one-world): what this tab's node says, and the player's choices (client/world-panel.js) -->
  <div id="world-panel" class="panel world-panel hidden" data-testid="world-panel">
    <div class="wp-head"><span id="wp-dot" class="wp-dot"></span><span id="wp-phase" data-testid="world-phase"></span></div>
    <div id="wp-progress" class="wp-line muted hidden" data-testid="world-progress"></div>
    <div id="wp-lands" class="wp-line hidden" data-testid="world-lands"></div>
    <div id="wp-spectator" class="wp-note hidden" data-testid="world-spectator"></div>
    <div id="wp-paused" class="wp-note warn hidden" data-testid="world-paused" role="status"></div>
    <div id="wp-not-founded" class="wp-note hidden" data-testid="world-not-founded"></div>
    <button id="wp-found" class="btn btn-accent btn-small hidden" data-testid="world-found">Found the World here</button>
    <div id="wp-found-result" class="wp-result hidden" data-testid="world-found-result" role="status"></div>
    <div id="wp-relay" class="wp-note warn hidden" data-testid="world-relay"></div>
    <div id="wp-behind" class="wp-note hidden" data-testid="world-behind" role="status"></div>
    <div id="wp-too-far" class="wp-note warn hidden" data-testid="world-too-far" role="alert"></div>
    <div id="wp-deep-fork" class="wp-note warn hidden" data-testid="world-deep-fork" role="alert"></div>
    <div id="wp-branch" class="wp-note hidden" data-testid="world-branch" role="alert"><span id="wp-branch-text"></span> <button class="close" id="wp-branch-close" aria-label="Close">×</button></div>
    <div id="wp-set-aside" class="wp-note hidden" data-testid="world-set-aside"></div>
    <div id="wp-take-back-box" class="wp-note hidden">
      <span id="wp-take-back-text"></span>
      <button id="wp-take-back" class="btn btn-small" data-testid="world-take-back">Take my set-aside World back</button>
    </div>
    <div id="wp-take-back-result" class="wp-result hidden" data-testid="world-take-back-result" role="status"></div>
    <div id="wp-ai" class="wp-note muted hidden" data-testid="world-ai" data-state=""></div>
    <div id="wp-acts-main" class="wp-acts"></div>
    <div id="wp-start-over-result" class="wp-result hidden" data-testid="world-start-over-result" role="status"></div>
    <details id="wp-more" class="wp-more">
      <summary data-testid="world-more">About the World</summary>
      <div id="wp-block1" class="wp-line mono" data-testid="world-block1"></div>
      <div class="wp-line muted">The World's test phase, in plain words:</div>
      <ul id="wp-facts" data-testid="world-facts"></ul>
      <div class="wp-line muted">Two of them in technical terms:</div>
      <ul id="wp-facts-details" data-testid="world-facts-details"></ul>
      <div id="wp-acts-more" class="wp-acts"><button id="wp-start-over" class="btn btn-small hidden" data-testid="world-start-over">Start over…</button></div>
      <details id="wp-details" data-testid="world-details">
        <summary>Diagnostics</summary>
        <pre id="wp-diag" class="code" data-testid="world-diagnostics"></pre>
      </details>
    </details>
  </div>
`,
  server: `
      <div id="ai-server">
      <p class="muted">Your AI runs <b>your land</b> through the game's MCP server: it designs and builds houses, walls and towers from free-form parts, crafts, gives orders to settlers and trades. Use the AI secret below: it lets an AI act for your land, so do not share it. (Your identity is the key saved in this browser: keep its export file safe.)</p>

      <div class="field">
        <div class="field-head"><span>Your AI secret</span>
          <span><button class="btn btn-small" id="token-toggle">Show</button>
          <button class="btn btn-small" data-copy="token">Copy</button></span></div>
        <code id="ai-token" class="code"></code>
      </div>

      <div class="field">
        <div class="field-head"><span>Claude Code</span><button class="btn btn-small" data-copy="claude">Copy</button></div>
        <pre id="cmd-claude" class="code"></pre>
      </div>

      <div class="field">
        <div class="field-head"><span>Codex CLI</span><button class="btn btn-small" data-copy="codex">Copy</button></div>
        <pre id="cmd-codex" class="code"></pre>
        <div class="hint">Codex reads the token from an environment variable (<code>--bearer-token-env-var</code>). Keep the <code>export</code> in your shell.</div>
      </div>

      <div class="field">
        <div class="field-head"><span>Other MCP clients (<code>mcpServers</code> JSON)</span><button class="btn btn-small" data-copy="json">Copy</button></div>
        <pre id="cmd-json" class="code"></pre>
        <div class="hint">If your client does not accept headers, use the URL with the token: <code id="url-token"></code></div>
      </div>
      </div>
`,
};
