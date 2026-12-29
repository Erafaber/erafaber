// HTML interface: join screen, land card, toolbar + drawer panels (Next steps, Craft,
// Recruit, Stations, Market), selection/inspection card, event feed + chat, minimap,
// help card and the "Connect my AI" panel.
import { $, esc, bagChips, bagPlain, bagTotal, bagTimes, itemName, itemColor, stationName, nodeName, unitKindName,
  stateLabel, ORDER_LABEL, GEO, plotOrigin, rules, GAME_NAME, needKinds, needLevel, NEED_COLOR, NEED_ICON } from './util.js';
import { landInfo, nextSteps, needTips, catalog, howToGet, stationWhy, kindLabel } from './advisor.js';
import { storage } from './net.js';

const TABS = { steps: 'Next steps', craft: 'Craft', recruit: 'Recruit', stations: 'Stations', market: 'Market' };
const KIND_ICON = { settler: 'C', animal: 'G', ballista: 'B' };
// Same limit as MARKET.MAX_BLUEPRINTS_PER_OFFER in sim/market.js (the server checks it too).
const MAX_BLUEPRINTS_PER_OFFER = 3;

export class Hud {
  constructor(actions) {
    this.a = actions;
    this.me = { id: null, plotId: null, aiSecret: null, name: '' };
    this.plots = new Map();
    this.land = null;
    this.offers = [];
    this.myUnits = [];
    this.tab = null;
    this.chatOpen = false;
    this.prevStock = {};
    this.offerForm = { give: [{ item: '', n: 1 }], want: [{ item: '', n: 1 }], bps: new Set(), to: '' };
    this.minimap = $('minimap');
    this.mctx = this.minimap.getContext('2d');
    this.plotImgs = new Map();
    this._drawerKey = '';
    this._selKey = '';
    this._setupAiPanel();
    this._setupToolbar();
    this._setupHelp();
    this._setupMinimap();
  }

  // ---------- login ----------
  /**
   * opts.mode: 'server' (join the page's own server: "Enter the world") or 'static' (start or
   * open the world hosted in this browser: "Start a world in this browser").
   * opts.mode 'chain': enter the World this browser keeps alone; the texts that speak of others are replaced (playAlone).
   * With opts.shared: the one World that several people share (playShared).
   * opts.hasLocalWorld: this browser already has a world. opts.keyless: the key was forgotten
   * here, so entering makes a new land unless a key file is imported first.
   */
  showLogin(defaultName, hasLand, onSubmit, opts = {}) {
    const input = $('name-input');
    const alone = opts.mode === 'chain' && !opts.shared;
    const local = opts.mode === 'static' || opts.mode === 'chain';
    if (!input.value) input.value = defaultName || '';   // the form is there before the scripts: what was typed stays
    $('join-button').classList.toggle('hidden', local);
    $('start-local').classList.toggle('hidden', !local);
    // opts.world (the static site since delivery one-world): the one World, shared by everyone
    const world = local && (!!opts.world || !!opts.shared);
    $('start-local').textContent = world || alone ? 'Enter the World' : local && opts.hasLocalWorld ? 'Open my world' : 'Start a world in this browser';
    $('local-explain').classList.toggle('hidden', !local);
    $('local-explain').textContent = world
      ? 'There is one World for everyone, kept by the players\' own tabs: this tab joins it through a relay and keeps a copy in this browser. Your land is drawn by lot.'
      : opts.hasLocalWorld
        ? 'Your world is saved in this browser and runs in this tab. Playing with other people arrives soon.'
        : 'The whole world runs in this tab and is saved in this browser. Playing with other people arrives soon.';
    if (alone) {
      $('local-explain').textContent = 'This World is yours alone: it runs in this tab and is saved in this browser. Your land is drawn by lot.';
      $('login-busy').querySelector('b').textContent = 'Your World is open in another tab of this browser.';
      $('login-busy').querySelector('span').textContent = 'One tab at a time keeps it. Switch to that tab, or close it: this tab goes on with your World as soon as it is closed.';
    }
    if (world) {
      $('login-busy').querySelector('b').textContent = 'Your land is open in another tab of this browser.';
      $('login-busy').querySelector('span').textContent = 'One tab at a time plays a land in the World. Switch to that tab, or close it: this tab takes over as soon as it is closed.';
    }
    if (opts.shared) $('local-explain').textContent = 'There is one World for everyone. Your land is drawn by lot, and this page keeps the World going together with the pages of the others.';
    $('login-resume').classList.toggle('notice', !!opts.keyless);
    $('login-resume').textContent = opts.keyless
      ? (alone ? 'This browser has no key now. Import your key file to get your World back, which is still saved in this browser; entering without it makes a new World.' : 'This browser has no key now. Import your key file to get your land back; entering without it gives you a new land.')
      : hasLand ? (alone ? 'Your World is saved in this browser: enter to pick up where you left off.' : world ? 'You have been in the World with this browser: enter to pick up where you left off.' : local ? 'Your land is waiting: open the world to pick up where you left off.' : 'You already have a land saved in this browser: join to pick up where you left off.') : '';
    $('login').classList.remove('hidden');
    setTimeout(() => input.focus(), 50);
    $('login-form').onsubmit = (e) => {
      e.preventDefault();
      const name = input.value.trim().slice(0, 20);
      if (!name) { this.loginError('Enter a name.'); return; }
      this.loginError(world || alone ? 'Opening the World…' : local ? 'Starting the world…' : 'Connecting…', 'busy');
      if (this.submitted && name === this.submittedName) return;
      this.submitted = true;
      this.submittedName = name;
      onSubmit(name);
    };
  }
  /**
   * A World this browser keeps alone (site mode 'chain'): what the page says of others, of relays or of taking the land to
   * another device is not true here, so it says something else. facts: the lines of the join screen.
   */
  playAlone(facts) {
    this.alone = true;
    document.body.classList.add('alone');
    const say = (id, text) => { $(id).textContent = text; };
    say('login-tagline', 'Command a small land: your settlers gather, your AI builds.');
    say('login-facts-title', 'This World: what to know');
    $('login-facts-list').innerHTML = facts.map((f) => `<li>${esc(f)}</li>`).join('');
    $('login-facts').classList.remove('hidden');
    say('login-foot-text', 'to play the World of another key saved in this browser');
    $('help-intro').innerHTML = 'You command a <b>land</b>, not a character. Your settlers gather materials; with them you craft and build. Your AI (through MCP) designs and raises the buildings. An order takes effect a second or two after you give it.';
    $('account-intro').innerHTML = 'Your World belongs to a secret key kept in this browser, not to a name or an account. Another key has another World, and each stays saved here. The key file gives this World back to you if the key is replaced or forgotten in this browser; <b>it does not carry the World to another computer</b>. A lost key cannot be recovered or reset: keep the file private.';
    $('key-warning-text').innerHTML = 'There is no account and no password. A secret key in this browser is what makes this World yours. If the key is lost, <b>nobody can give the World back</b>. Save the key file and keep it private.';
    $('chain-info').title = 'How long the World has run, in seconds of its own time: it moves only while this tab is open.';
    $('tab-note-close').onclick = () => $('tab-note').classList.add('hidden');
  }
  /** The one World that several people share (site mode 'chain' with a World pinned). facts: the lines of the join screen. */
  playShared(facts) {
    $('login-facts-title').textContent = 'This World: what to know';
    $('login-facts-list').innerHTML = facts.map((f) => `<li>${esc(f)}</li>`).join('');
    $('login-facts').classList.remove('hidden');
    $('help-intro').innerHTML = 'You command a <b>land</b>, not a character. Your settlers gather materials; with them you craft, build and defend. Your AI (through MCP) designs and raises the buildings. An order takes effect two or three seconds after you give it. <kbd>Enter</kbd> talks to whoever is in the World now.';
    $('chain-info').title = 'How long the World has run, in seconds of its own time: it moves only while somebody is in it.';
    $('tab-note-close').onclick = () => $('tab-note').classList.add('hidden');
    $('shared-play-here').onclick = () => { $('shared-play-here').disabled = true; this.onPlayHere?.(); };
  }
  /** How far this page has got on the way into the World (share: 0..1 of what it missed, or null). */
  loginComing(text, share) { this.loginError(text, 'busy'); $('login-progress').classList.toggle('hidden', share === null); $('login-progress').value = share ?? 0; }
  /** The others cannot be reached, or not all of them, and what that means now ('' when all is well). */
  sharedAway(text) { $('shared-away').textContent = text; $('shared-away').classList.toggle('hidden', !text); }
  /** The same key plays on another computer: nothing is done here until the player asks for the land back. */
  sharedElsewhere(on) { $('shared-elsewhere').classList.toggle('hidden', !on); if (!on) $('shared-play-here').disabled = false; }
  sharedOthers(n) { $('shared-others').classList.toggle('hidden', n === null); $('shared-others').textContent = n === 0 ? 'No other land is played now' : n === 1 ? '1 other land is played now' : `${n} other lands are played now`; }
  /** This World does not open in this browser: said in the place of the form. */
  needsBrowser() {
    for (const id of ['login-form', 'login-facts', 'local-explain', 'login-resume']) $(id).classList.add('hidden');
    document.querySelector('#login .login-foot').classList.add('hidden');
    $('login-needs').classList.remove('hidden');
  }
  /** The World is still being made: {height, of}. */
  loginMaking({ height, of }) { this.loginError(`The World is being made: ${Math.min(of, height + 1)} of ${of}…`, 'busy'); }
  /** What the player must do something about ('' when it is over), and what is said once. */
  tabWarn(text) { $('tab-warn').textContent = text; $('tab-warn').classList.toggle('hidden', !text); }
  tabNote(text) { $('tab-note-text').textContent = text; $('tab-note').classList.toggle('hidden', !text); }
  tabWatching(on, why = '') { $('tab-watching').textContent = why ? `You are watching the World. ${why}` : 'You are watching the World while a plot is drawn for you. Your land is there in a few seconds.'; $('tab-watching').classList.toggle('hidden', !on); }

  /** A line under the join form. kind: '' (error), 'busy' (in progress), 'info'. */
  loginError(msg, kind = '') {
    const el = $('login-error');
    el.textContent = msg;
    el.classList.toggle('info', kind === 'info' || kind === 'busy');
    if (kind !== 'busy') this.submitted = false;
  }
  /** The world is hosted by another tab of this browser: say so (and that this tab will take over). */
  loginBusy(on) {
    $('login-busy').classList.toggle('hidden', !on);
    $('login-resume').classList.toggle('hidden', on);
    if (on) $('login-error').textContent = '';
  }
  /** watching: the player has no land yet (the World's spectator): "How to play" waits until it plays one. */
  hideLogin({ watching = false } = {}) {
    $('login').classList.add('hidden');
    $('login-error').textContent = '';
    $('login-progress').classList.add('hidden');
    this.loginBusy(false);
    $('hud').classList.remove('hidden');
    if (!watching) this.helpOnce();
  }
  /** "How to play" (it speaks to a land owner), the first time this browser plays a land. */
  helpOnce() { if (!storage.flag('helpSeen') && !this.helpOpen) this.toggleHelp(true); }
  get loginVisible() { return !$('login').classList.contains('hidden'); }
  setConnected(ok) { $('conn').textContent = 'Reconnecting…'; $('conn').classList.toggle('hidden', ok); }

  // ---------- the chain (read only) ----------
  /** Under the minimap: the chain's height, shown as the World's time in seconds (a block a second; plain words, live-cleanup). */
  setChain(height) {
    $('chain-height').textContent = String(height);
    $('chain-info').classList.remove('hidden');
  }
  /** The state hash alarm: this tab computed another world than the one its chain records. */
  chainAlarm(text) {
    $('chain-alarm-text').textContent = text;
    $('chain-alarm').classList.remove('hidden');
  }
  /** The world moved to another branch of its chain: what this player saw last was discarded ("Two versions of the World met"). */
  chainDiscarded(text) {
    $('chain-discarded-text').textContent = text;
    $('chain-discarded').classList.remove('hidden');
  }
  bindChainNotices() {
    for (const b of document.querySelectorAll('[data-chain-close]')) b.addEventListener('click', () => $(b.dataset.chainClose).classList.add('hidden'));
  }
  showBanner(text) { $('conn').textContent = text; $('conn').classList.remove('hidden'); }

  // ---------- data ----------
  setSession(msg) {
    this.me = { id: msg.you.id, plotId: msg.you.plotId, aiSecret: msg.you.aiSecret, name: storage.name };
    this.plots.clear();
    this.plotImgs.clear();
    for (const p of msg.world.plots || []) this.setPlot(p, false);
    this.land = msg.land || null;
    this.offers = msg.offers || [];
    this._fillAiPanel();
    this.refresh();
  }
  setPlot(plot, refresh = true) {
    this.plots.set(plot.id, plot);
    this._plotImage(plot);
    if (refresh && plot.id === this.me.plotId) this.refresh();
  }
  setLand(land) { this.land = land; this.refresh(); }
  setOffers(offers) { this.offers = offers || []; this.refresh(); }
  setMyUnits(units) {
    const key = units.map((u) => `${u.id}:${u.kind}:${u.state}:${u.order?.type}`).join('|');
    this.myUnits = units;
    if (key !== this._unitsKey) { this._unitsKey = key; this.refresh(); }
  }
  get myPlot() { return this.plots.get(this.me.plotId); }
  info() { return landInfo(rules(), this.land, this.myPlot, this.myUnits, { ponds: this.a.pondCount?.() ?? null }); }

  landName(plotId) {
    if (plotId === this.me.plotId) return 'your land';
    if (plotId === GEO.CRATER) return 'the Crater';
    const p = this.plots.get(plotId);
    if (!p) return plotId == null || plotId < 0 ? 'the wilds' : `land #${plotId + 1}`;
    return p.name || (p.ownerName ? `${p.ownerName}'s land` : `land #${plotId + 1}`);
  }
  plotColor(plotId) { return this.plots.get(plotId)?.color || '#cccccc'; }

  refresh() {
    if (!rules() || !this.myPlot) return;
    this._renderLand();
    this._renderDrawer();
    const n = this.offers.filter((o) => o.sellerId !== this.me.id).length;
    $('market-count').textContent = n;
    $('market-count').classList.toggle('hidden', !n);
  }

  // ---------- land card ----------
  _renderLand() {
    const R = rules(), plot = this.myPlot, info = this.info();
    $('land-swatch').style.background = plot.color || '#888';
    const nm = plot.name || `${plot.ownerName || this.me.name || '?'}'s land`;
    if ($('land-name').textContent !== nm) $('land-name').textContent = nm;
    $('land-era').textContent = `${plot.era || 'Gathering'}${plot.truce ? ' · truce' : ''}`;
    const frac = info.cap ? info.used / info.cap : 0;
    $('cap-fill').style.width = `${Math.min(100, frac * 100).toFixed(1)}%`;
    $('cap-fill').classList.toggle('full', frac >= 0.9);
    $('cap-text').textContent = `${info.used}/${info.cap}`;
    const keys = Object.keys(info.stock).filter((k) => info.stock[k] > 0)
      .sort((a, b) => (R.MATERIALS[a]?.tier ?? 9) - (R.MATERIALS[b]?.tier ?? 9) || itemName(a).localeCompare(itemName(b)));
    const html = keys.length ? keys.map((k) => `<div class="stock-item${itemName(k).length > 13 ? ' wide' : ''}${(info.stock[k] > (this.prevStock[k] || 0) && this._stockInit) ? ' flash' : ''}" title="${esc(itemName(k))}"><i style="background:${esc(itemColor(k))}"></i><span>${esc(itemName(k))}</span><b>${info.stock[k]}</b></div>`).join('')
      : '<div class="stock-empty muted">Stockpile empty: send settlers to gather.</div>';
    const key = keys.map((k) => k + info.stock[k]).join();
    if (key !== this._stockKey) { $('stock-grid').innerHTML = html; this._stockKey = key; }
    this.prevStock = { ...info.stock };
    this._stockInit = true;
    const tool = info.toolTier >= 2 ? 'iron' : info.toolTier >= 1 ? 'stone' : 'hands';
    $('st-tool').innerHTML = `Tools: <b>${tool}</b>`;
    $('st-house').innerHTML = `Settlers: <b>${info.settlers}/${info.housing}</b>`;
    $('st-units').innerHTML = `Units: <b>${info.units}/${R.UNITS.MAX_PER_LAND}</b>`;
    // single most useful next step
    const ns = nextSteps(R, info, this.myUnits);
    const warns = needTips(R, info, this.myUnits);
    let goal = '';
    if (warns.length) goal = warns.map((w) => `<div class="need-warn">${NEED_ICON[w.need] || ''}<span>${esc(w.text)}</span></div>`).join('');
    else if (ns.tips[0]) goal = esc(ns.tips[0].text);
    else if (ns.later[0]) {
      const c = ns.later[0];
      const miss = c.reasons[0]?.text || (c.missingList[0] ? `missing ${c.missingList[0].amount} ${itemName(c.missingList[0].item)} (${c.missingList[0].how.text})` : '');
      goal = `${kindLabel(c)} <b>${esc(c.name)}</b>: ${esc(miss)}`;
    }
    const gh = goal ? `<div class="lbl">${warns.length ? 'Attention' : 'Next step'}</div>${goal}` : '';
    if (gh !== this._goalKey) { $('next-goal').innerHTML = gh; this._goalKey = gh; }
    $('next-goal').classList.toggle('warn', warns.length > 0);
  }

  // ---------- toolbar / drawer ----------
  _setupToolbar() {
    for (const b of document.querySelectorAll('#toolbar [data-tab]')) b.onclick = () => this.openTab(this.tab === b.dataset.tab ? null : b.dataset.tab);
    $('drawer-close').onclick = () => this.openTab(null);
    $('next-goal').onclick = () => this.openTab('steps');
    $('btn-home').onclick = () => this.a.home();
    $('drawer-body').addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      if (el.tagName === 'A') e.preventDefault();
      this._act(el.dataset.act, el.dataset);
    });
    $('drawer-body').addEventListener('focusout', () => setTimeout(() => { if (this._drawerPending) this._renderDrawer(); }, 0));
  }

  openTab(tab) {
    this.tab = tab;
    for (const b of document.querySelectorAll('#toolbar [data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    $('drawer').classList.toggle('hidden', !tab);
    markPanel($('drawer'), !!tab);
    $('drawer-title').textContent = tab ? TABS[tab] : '';
    this._drawerKey = '';
    this._renderDrawer();
  }
  get drawerOpen() { return !!this.tab; }

  _renderDrawer() {
    if (!this.tab || !rules() || !this.myPlot) return;
    const body = $('drawer-body');
    const ae = document.activeElement;
    if (ae && body.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) { this._drawerPending = true; return; }
    this._drawerPending = false;
    const html = this['_tab_' + this.tab]();
    if (html === this._drawerKey) return;
    const scroll = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = scroll;
    this._drawerKey = html;
    if (this.tab === 'market') this._bindMarketForm();
  }

  _act(act, d) {
    switch (act) {
      case 'craft': this.a.craft(d.id, Number(d.times) || 1); break;
      case 'recruit': this.a.recruit(d.id); break;
      case 'station': {
        const text = d.id === 'sign' ? ($('sign-text')?.value || '').trim().slice(0, 80) : undefined;
        if (d.id === 'sign' && !text) { this.toast('Type the sign text first.', 'warn'); $('sign-text')?.focus(); return; }
        this.a.placeStation(d.id, text);
        break;
      }
      case 'tab': this.openTab(d.id); break;
      case 'selectIdle': this.a.selectIdle(); break;
      case 'accept': this.a.market({ op: 'accept', offerId: d.id }); break;
      case 'cancel': this.a.market({ op: 'cancel', offerId: d.id }); break;
      case 'offer': this._submitOffer(); break;
      case 'addGive': this.offerForm.give.push({ item: '', n: 1 }); this._drawerKey = ''; this._renderDrawer(); break;
      case 'addWant': this.offerForm.want.push({ item: '', n: 1 }); this._drawerKey = ''; this._renderDrawer(); break;
      case 'gatherHint': this.a.findNode(d.node); break;
    }
  }

  _card(c, info, { showAct = true } = {}) {
    const R = rules();
    const have = info.stock;
    let acts = '';
    if (showAct) {
      if (c.kind === 'recipe') {
        const max = Math.max(1, Math.min(bagTimes(have, c.cost), 99));
        acts = `<button class="btn btn-small${c.ok ? ' btn-accent' : ''}" data-act="craft" data-id="${c.id}" data-times="1" ${c.ok ? '' : 'disabled'}>Make 1</button>`
          + (c.ok && max > 1 ? `<button class="btn btn-small" data-act="craft" data-id="${c.id}" data-times="${max}">Make ${max}</button>` : '');
      } else if (c.kind === 'station') {
        acts = `<button class="btn btn-small${c.ok ? ' btn-accent' : ''}" data-act="station" data-id="${c.id}" ${c.ok ? '' : 'disabled'}>Place</button>`;
      } else {
        acts = `<button class="btn btn-small${c.ok ? ' btn-accent' : ''}" data-act="recruit" data-id="${c.id}" ${c.ok ? '' : 'disabled'}>Recruit</button>`;
      }
    }
    const reasons = [];
    if (c.noStation) reasons.push(`needs a <b>${esc(stationName(c.station))}</b> on your land`);
    if (c.maxed && c.kind === 'station') reasons.push(`limit of ${c.max} per land`);
    if (c.maxed && c.kind === 'recruit') reasons.push(`limit of ${R.UNITS.MAX_PER_LAND} units`);
    if (c.noHouse) reasons.push(`no housing left (${info.settlers}/${info.housing}): build a <b>${esc(stationName('bed'))}</b>`);
    if (c.full) reasons.push('does not fit in the stockpile');
    const how = Object.keys(c.missing || {}).map((k) => {
      const h = howToGet(R, info, k);
      const sold = this.offers.some((o) => o.sellerId !== this.me.id && (o.give?.items?.[k] || 0) > 0);
      return `<div class="how">Missing <b>${c.missing[k]} ${esc(itemName(k))}</b>: ${esc(h.text)}${sold ? ' · <a href="#" data-act="tab" data-id="market" style="color:var(--accent)">for sale on the Market</a>' : ''}${h.kind === 'gather' && !h.blocked && R.START.NODES[h.nodeType] ? ` <button class="btn btn-small" data-act="gatherHint" data-node="${h.nodeType}">show</button>` : ''}</div>`;
    }).join('');
    const tag = c.kind === 'station' ? `<span class="tag2">${c.have}/${c.max}</span>` : c.kind === 'recipe' && c.station ? `<span class="tag2">${esc(stationName(c.station))}</span>` : c.kind === 'recipe' ? '<span class="tag2">by hand</span>' : '';
    return `<div class="card ${c.ok ? 'ok' : 'off'}">
      <div class="card-head"><span class="name">${esc(c.name)}</span>${tag}</div>
      ${c.why ? `<div class="why">${esc(c.why)}</div>` : ''}
      <div class="row"><span class="lbl">costs</span>${bagChips(c.cost, have)}</div>
      ${c.out ? `<div class="row"><span class="lbl">yields</span>${bagChips(c.out)}</div>` : ''}
      ${reasons.map((r) => `<div class="reason">${r}</div>`).join('')}${how}
      <div class="acts">${acts}</div></div>`;
  }

  _tab_steps() {
    const R = rules(), info = this.info();
    const ns = nextSteps(R, info, this.myUnits);
    let h = '';
    if (ns.tips.length) {
      h += '<div class="sec">Right now</div>';
      h += ns.tips.map((t) => `<div class="tip${t.warn ? ' warn' : ''}${t.need ? ' need-tip' : ''}">${t.need ? NEED_ICON[t.need] || '' : ''}${esc(t.text)}${t.action === 'selectIdle' ? '<br><button class="btn btn-small" data-act="selectIdle">Select idle</button>' : ''}${t.action === 'tab' ? `<br><button class="btn btn-small" data-act="tab" data-id="${esc(t.tab)}">View stations</button>` : ''}${t.node && R.START.NODES[t.node] ? `<br><button class="btn btn-small" data-act="gatherHint" data-node="${esc(t.node)}">show ${esc(nodeName(t.node))}</button>` : ''}</div>`).join('');
    }
    h += '<div class="sec">You can do now</div>';
    h += ns.now.length ? ns.now.map((c) => this._card(c, info)).join('') : '<div class="muted" style="font-size:12.5px;margin-bottom:8px">Nothing yet: gather more materials.</div>';
    h += '<div class="sec">Closest next goals</div>';
    h += ns.later.map((c) => this._card(c, info)).join('');
    h += `<div class="hint" style="margin-top:10px">Buildings (houses, walls, towers) are made by your AI from free-form parts that cost materials from the stockpile. The <a href="#" data-act="tab" data-id="market" style="color:var(--accent)">Market</a> trades whatever you lack.</div>`;
    return h;
  }

  _tab_craft() {
    const R = rules(), info = this.info();
    const all = catalog(R, info).filter((c) => c.kind === 'recipe');
    const groups = [null, ...Object.keys(R.STATIONS).filter((s) => Object.values(R.RECIPES).some((r) => r.station === s))];
    return groups.map((st) => {
      const list = all.filter((c) => (c.station || null) === st);
      const has = !st || info.count(st) > 0;
      const head = st ? `<div class="st-group-head"><span>${esc(stationName(st))}</span><span class="badge ${has ? 'yes' : 'no'}">${has ? 'built' : 'not built'}</span></div>`
        : '<div class="st-group-head"><span>By hand</span></div>';
      const build = !has ? `<div class="tip warn" style="margin-bottom:7px">Build a ${esc(stationName(st))} to craft these items. <button class="btn btn-small" data-act="tab" data-id="stations">View stations</button></div>` : '';
      return `<div class="st-group">${head}${build}${list.map((c) => this._card(c, info)).join('')}</div>`;
    }).join('');
  }

  _tab_recruit() {
    const R = rules(), info = this.info();
    const list = catalog(R, info).filter((c) => c.kind === 'recruit');
    const stats = (id) => {
      const u = R.UNITS[id];
      const atk = u.attack || (id === 'settler' ? R.WEAPONS[0] : null);
      return `<div class="row"><span class="lbl">health</span>${u.hp} · <span class="lbl" style="margin-left:6px">speed</span>${u.speed || 'fixed'}${u.carry ? ` · <span class="lbl" style="margin-left:6px">carries</span>${u.carry}` : ''}${atk ? ` · <span class="lbl" style="margin-left:6px">damage</span>${atk.damage}` : ''}</div>`;
    };
    const intro = `<div class="tip">You have <b>${info.units}/${R.UNITS.MAX_PER_LAND}</b> units and <b>${info.settlers}/${info.housing}</b> settlers with housing. Settlers with a <b>${esc(itemName('bow'))}</b> or <b>${esc(itemName('crossbow'))}</b> become soldiers (select them and use Equip).</div>`;
    return intro + list.map((c) => this._card(c, info).replace('<div class="acts">', stats(c.id) + '<div class="acts">')).join('');
  }

  _tab_stations() {
    const R = rules(), info = this.info();
    const list = catalog(R, info).filter((c) => c.kind === 'station');
    let intro = '<div class="tip">Pick a station and click on your land to place it (<kbd>R</kbd> rotates, <kbd>Esc</kbd> cancels). To remove one, click it and use Remove.</div>';
    for (const w of needTips(R, info, this.myUnits)) if (w.need !== 'hunger') intro += `<div class="tip warn need-tip">${NEED_ICON[w.need] || ''}${esc(w.text)}</div>`;
    return intro + list.map((c) => {
      let h = this._card(c, info);
      const size = R.STATIONS[c.id].size;
      h = h.replace('<div class="acts">', `<div class="row"><span class="lbl">size</span>${size[0]}×${size[2]}</div>${c.id === 'sign' ? '<input id="sign-text" class="text-in" maxlength="80" placeholder="Sign text">' : ''}<div class="acts">`);
      return h;
    }).join('');
  }

  _tab_market() {
    const R = rules(), info = this.info();
    const offers = [...this.offers].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const myName = this.me.name;
    const offerHtml = (o) => {
      const mine = o.sellerId === this.me.id;
      const toMe = o.to && o.to.toLowerCase() === (myName || '').toLowerCase();
      const canAccept = !mine && (!o.to || toMe);
      const giveItems = o.give?.items || {};
      const bps = o.give?.blueprints || [];
      const want = o.want?.items || {};
      const acts = [];
      if (canAccept) acts.push(`<button class="btn btn-small btn-accent" data-act="accept" data-id="${esc(o.id)}" ${Object.keys(want).length && !Object.keys(want).every((k) => (info.stock[k] || 0) >= want[k]) ? 'disabled title="You do not have what is asked"' : ''}>Accept</button>`);
      if (mine) acts.push(`<button class="btn btn-small btn-danger" data-act="cancel" data-id="${esc(o.id)}">Cancel</button>`);
      else if (toMe) acts.push(`<button class="btn btn-small btn-danger" data-act="cancel" data-id="${esc(o.id)}">Decline</button>`);
      return `<div class="offer${mine ? ' mine' : ''}">
        <div class="who">${mine ? 'Your offer' : `From <b>${esc(o.sellerName)}</b>`}${o.to ? ` · only for <b>${esc(o.to)}</b>` : ''}</div>
        <div class="row"><span class="lbl">gives</span>${Object.keys(giveItems).length ? bagChips(giveItems) : ''}${bps.map((b) => `<span class="chip" title="Blueprint: ${b.partCount} parts, cost ${esc(bagPlain(b.cost))}">▣ ${esc(b.name)}</span>`).join('')}${!Object.keys(giveItems).length && !bps.length ? '<span class="muted">nothing</span>' : ''}</div>
        <div class="row"><span class="lbl">wants</span>${Object.keys(want).length ? bagChips(want, mine ? null : info.stock) : '<span class="muted">nothing (a gift)</span>'}</div>
        ${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}</div>`;
    };
    const others = offers.filter((o) => o.sellerId !== this.me.id), mine = offers.filter((o) => o.sellerId === this.me.id);
    const f = this.offerForm;
    const stockKeys = Object.keys(info.stock).filter((k) => info.stock[k] > 0);
    const allKeys = Object.keys(R.MATERIALS);
    const opt = (keys, sel, withQty) => `<option value="">— item —</option>` + keys.map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(itemName(k))}${withQty ? ` (${info.stock[k]})` : ''}</option>`).join('');
    const bps = this.land?.blueprints || [];
    return `<div class="sec">Open offers (${others.length})</div>
      ${others.length ? others.map(offerHtml).join('') : `<div class="muted" style="font-size:12.5px">${this.alone ? 'No offers.' : 'No offers from other players.'}</div>`}
      <div class="sec" style="margin-top:12px">Your offers (${mine.length})</div>
      ${mine.length ? mine.map(offerHtml).join('') : '<div class="muted" style="font-size:12.5px">You have no open offers.</div>'}
      <div class="sec" style="margin-top:12px">New offer</div>
      <div class="card">
        <div class="why">Offered items leave your stockpile and are held until ${this.alone ? 'the offer is accepted' : 'someone accepts'} or you cancel.</div>
        <div class="row"><span class="lbl">You give</span></div>
        ${f.give.map((r, i) => `<div class="form-row"><select data-f="give" data-i="${i}">${opt(stockKeys, r.item, true)}</select><input type="number" min="1" max="100000" value="${r.n}" data-f="giveN" data-i="${i}"></div>`).join('')}
        <button class="btn btn-small" data-act="addGive">+ item</button>
        ${bps.length ? `<div class="row" style="margin-top:6px"><span class="lbl">Blueprints (up to ${MAX_BLUEPRINTS_PER_OFFER})</span></div>${bps.map((b) => `<label class="form-row" style="font-size:12px"><input type="checkbox" data-f="bp" value="${esc(b.id)}" ${f.bps.has(b.id) ? 'checked' : ''}> ${esc(b.name)} <span class="muted">(${b.partCount} parts)</span></label>`).join('')}` : ''}
        <div class="row" style="margin-top:8px"><span class="lbl">You ask</span></div>
        ${f.want.map((r, i) => `<div class="form-row"><select data-f="want" data-i="${i}">${opt(allKeys, r.item, false)}</select><input type="number" min="1" max="100000" value="${r.n}" data-f="wantN" data-i="${i}"></div>`).join('')}
        <button class="btn btn-small" data-act="addWant">+ item</button>
        ${this.alone ? '' : `<div class="row" style="margin-top:8px"><span class="lbl">Only for (optional)</span></div>
        <input class="text-in" data-f="to" maxlength="20" placeholder="player name" value="${esc(f.to)}">`}
        <div class="acts"><button class="btn btn-accent" data-act="offer">Post offer</button></div>
      </div>
      <div class="sec" style="margin-top:12px">Your blueprints (${bps.length})</div>
      ${bps.length ? bps.map((b) => `<div class="card"><div class="card-head"><span class="name">▣ ${esc(b.name)}</span><span class="tag2">${b.partCount} parts</span></div><div class="row"><span class="lbl">costs</span>${bagChips(b.cost, info.stock)}</div><div class="why">by ${esc(b.author || '?')} · ask your AI to build it</div></div>`).join('')
        : '<div class="muted" style="font-size:12.5px">Blueprints are buildings saved by your AI (or bought). They can be sold here.</div>'}`;
  }

  _bindMarketForm() {
    const f = this.offerForm;
    for (const el of $('drawer-body').querySelectorAll('[data-f]')) {
      const upd = () => {
        const i = Number(el.dataset.i);
        switch (el.dataset.f) {
          case 'give': f.give[i].item = el.value; break;
          case 'giveN': f.give[i].n = Math.max(1, Math.floor(Number(el.value) || 1)); break;
          case 'want': f.want[i].item = el.value; break;
          case 'wantN': f.want[i].n = Math.max(1, Math.floor(Number(el.value) || 1)); break;
          case 'bp':
            if (!el.checked) { f.bps.delete(el.value); break; }
            if (!f.bps.has(el.value) && f.bps.size >= MAX_BLUEPRINTS_PER_OFFER) {
              el.checked = false;
              this.toast(`At most ${MAX_BLUEPRINTS_PER_OFFER} blueprints per offer.`, 'warn');
              break;
            }
            f.bps.add(el.value);
            break;
          case 'to': f.to = el.value.trim(); break;
        }
      };
      el.addEventListener('input', upd);
      el.addEventListener('change', upd);
    }
  }

  _submitOffer() {
    const f = this.offerForm;
    const bag = (rows) => { const o = {}; for (const r of rows) if (r.item && r.n > 0) o[r.item] = (o[r.item] || 0) + r.n; return o; };
    const gi = bag(f.give), wi = bag(f.want), bps = [...f.bps];
    const has = (o) => Object.keys(o).length > 0;
    if (!has(gi) && !bps.length && !has(wi)) { this.toast('Choose what to give and/or what to ask for.', 'warn'); return; }
    if (!has(wi) && !f.to) { this.toast('A gift (asking for nothing) needs a recipient.', 'warn'); return; }
    const give = {}, want = {};
    if (has(gi)) give.items = gi;
    if (bps.length) give.blueprints = bps;
    if (has(wi)) want.items = wi;
    const msg = { op: 'offer', give, want };
    if (f.to) msg.to = f.to;
    this.a.market(msg);
    this.offerForm = { give: [{ item: '', n: 1 }], want: [{ item: '', n: 1 }], bps: new Set(), to: '' };
    this._drawerKey = '';
    setTimeout(() => this._renderDrawer(), 0);
  }

  // ---------- selection / inspection ----------
  renderSelection(sel) {
    const el = $('selection');
    if (!sel) { if (this._selKey) { el.classList.add('hidden'); this._selKey = ''; } return; }
    const html = sel.units ? this._selUnits(sel.units) : this._inspect(sel.inspect);
    if (html === this._selKey) return;
    this._selKey = html;
    el.innerHTML = html;
    el.classList.remove('hidden');
    for (const b of el.querySelectorAll('[data-sact]')) b.onclick = () => this.a.selAction(b.dataset.sact, b.dataset);
    for (const b of el.querySelectorAll('[data-uid]')) b.onclick = (e) => this.a.focusUnit(b.dataset.uid, e.shiftKey);
  }

  _selUnits(units) {
    const R = rules();
    const settlers = units.filter((u) => u.kind === 'settler');
    const stock = this.land?.stock || {};
    const rows = units.slice(0, 12).map((u) => {
      const f = u.maxHp ? Math.max(0, u.hp / u.maxHp) : 1;
      const carry = bagTotal(u.carry || {});
      const st = u.state === 'blocked' || u.state === 'full';
      const extra = u.weapon ? ` · ${esc(itemName(u.weapon))}` : '';
      return `<div class="su" data-uid="${esc(u.id)}" title="Click to center; Shift+click removes from selection">
        <div class="ico" style="background:${esc(this.plotColor(u.plotId))}">${KIND_ICON[u.kind] || '?'}</div>
        <div class="info"><div class="nm">${esc(u.name || unitKindName(u.kind))}${extra}</div>
        <div class="st${st ? ' bad' : ''}">${u.order?.type && u.order.type !== 'idle' ? `${esc(ORDER_LABEL[u.order.type] || u.order.type)} · ` : ''}${esc(stateLabel(u.state))}${carry ? ` · carrying ${carry}` : ''}</div>
        <div class="hp"><div style="width:${(f * 100).toFixed(0)}%;background:${f < 0.3 ? '#ff5a4a' : f < 0.6 ? '#f2c23a' : '#5fe08a'}"></div></div>${needBars(u)}</div></div>`;
    }).join('');
    const more = units.length > 12 ? `<span class="muted">+${units.length - 12}</span>` : '';
    const acts = [
      `<button class="btn btn-small" data-sact="idle" title="Stop (X)">Stop</button>`,
      `<button class="btn btn-small" data-sact="guard" title="Guard a spot (G)">Guard…</button>`,
      `<button class="btn btn-small" data-sact="home" title="Return to the stockpile (B)">Return</button>`,
    ];
    if (settlers.length) {
      for (const w of ['bow', 'crossbow']) {
        if (!R.MATERIALS[w]) continue;
        const need = settlers.filter((u) => u.weapon !== w).length;
        const have = stock[w] || 0;
        acts.push(`<button class="btn btn-small" data-sact="equip" data-w="${w}" ${need && have ? '' : 'disabled'} title="${have ? `${have} in stockpile` : `No ${esc(itemName(w))} in the stockpile: craft it at the ${esc(stationName(R.RECIPES[w]?.station || 'workbench'))}`}">Equip ${esc(itemName(w))} (${have})</button>`);
      }
      if (settlers.some((u) => u.weapon)) acts.push('<button class="btn btn-small" data-sact="equip" data-w="">Unarm</button>');
    }
    acts.push(`<button class="btn btn-small btn-danger" data-sact="dismiss" title="Dismiss for good">Dismiss</button>`);
    return `<div class="sel-head"><span class="t">${units.length === 1 ? esc(units[0].name || unitKindName(units[0].kind)) : `${units.length} units`}</span>
      <span class="muted">${units.length === 1 ? esc(unitKindName(units[0].kind)) : [...new Set(units.map((u) => unitKindName(u.kind)))].join(', ')}</span></div>
      <div class="sel-units">${rows}${more}</div>
      <div class="sel-acts">${acts.join('')}</div>
      <div class="sel-hint">Right-click: <span class="ord gather">resource → gather</span><span class="ord move">ground → move</span><span class="ord attack">enemy → attack</span><span class="ord raid">foreign stockpile → raid</span><span class="ord home">your stockpile → return</span></div>`;
  }

  _inspect(t) {
    const R = rules();
    if (!t) return '';
    const row = (k, v) => `<div class="inspect-row"><span class="muted">${k}</span>${v}</div>`;
    if (t.kind === 'node' && R.NODES[t.node.type]?.water) {
      const n = t.node;
      return `<div class="sel-head"><span class="t">${esc(nodeName(n.type))}</span><span class="muted">water</span></div>
        ${row('Water:', 'never runs dry')}${row('Where:', esc(n.plotId == null ? 'the wilds' : this.landName(n.plotId)))}
        <div class="sel-hint">Settlers and dogs come to drink here on their own when thirsty${n.plotId != null && n.plotId !== this.me.plotId ? ' (only those of this land)' : ''}.</div>`;
    }
    if (t.kind === 'node') {
      const n = t.node, def = R.NODES[n.type] || {};
      const need = def.tool > (this.land?.toolTier ?? 0);
      return `<div class="sel-head"><span class="t">${esc(nodeName(n.type))}</span><span class="muted">${n.planted ? 'planted' : ''}</span></div>
        ${row('Gives', `${bagChips({ [def.gives]: n.amount })} of ${n.max}`)}
        ${n.amount <= 0 ? row('Depleted:', `regrows within ${def.regrowS}s`) : ''}
        ${def.tool ? row('Tool:', need ? `<span style="color:#ffb0a0">needs ${esc(itemName(def.tool === 1 ? 'stone_tools' : 'iron_tools'))}</span>` : 'ok') : ''}
        ${row('Where:', esc(n.plotId == null ? 'the wilds' : this.landName(n.plotId)))}
        <div class="sel-hint">Select settlers and right-click here to <span class="ord gather">gather</span></div>`;
    }
    if (t.kind === 'part') {
      const p = t.part;
      const mine = t.plotId === this.me.plotId;
      return `<div class="sel-head"><span class="t">${esc(itemName(p.material))}${p.gate ? ' · gate' : ''}</span><span class="muted">${esc(p.shape)} ${p.sx}×${p.sy}×${p.sz}</span></div>
        ${row('Health:', `${Math.round(p.hp)}/${p.maxHp}`)}${row('Of:', esc(this.landName(t.plotId)))}
        ${p.gate ? row('Gate:', 'only the owner\'s units can pass') : ''}
        <div class="sel-hint">${mine ? 'Parts are placed and removed by your AI.' : 'With units selected, right-click to <span class="ord attack">attack</span> this part.'}</div>`;
    }
    if (t.kind === 'station') {
      const s = t.station, def = R.STATIONS[s.type] || {};
      const mine = t.plotId === this.me.plotId;
      return `<div class="sel-head"><span class="t">${esc(stationName(s.type))}</span><span class="muted">${esc(this.landName(t.plotId))}</span></div>
        ${row('Health:', `${Math.round(s.hp)}/${def.hp}`)}${row('Function:', esc(stationWhy(R, s.type)))}
        ${s.text ? row('Text:', esc(s.text)) : ''}
        ${mine ? `<div class="sel-acts"><button class="btn btn-small btn-danger" data-sact="removeStation" data-id="${esc(s.id)}">Remove (refunds ${Math.round(R.PART.REFUND * 100)}%)</button></div>`
          : '<div class="sel-hint">With units selected, right-click to <span class="ord attack">attack</span>.</div>'}`;
    }
    if (t.kind === 'stockpile') {
      const mine = t.plotId === this.me.plotId;
      const info = this.info();
      return `<div class="sel-head"><span class="t">Stockpile</span><span class="muted">${esc(this.landName(t.plotId))}</span></div>
        ${mine ? row('Used:', `${info.used}/${info.cap}`) + '<div class="sel-hint">Settlers deliver here. Right-click with units selected: <span class="ord home">return</span></div>'
          : '<div class="sel-hint">With settlers selected, right-click to <span class="ord raid">raid</span>: they grab what they can carry and come back.</div>'}`;
    }
    if (t.kind === 'unit') {
      const u = t.unit;
      return `<div class="sel-head"><span class="t">${esc(u.name || unitKindName(u.kind))}</span><span class="muted">${esc(unitKindName(u.kind))} · ${esc(this.landName(u.plotId))}</span></div>
        ${row('Health:', `${Math.round(u.hp)}/${u.maxHp}`)}${row('Doing:', esc(stateLabel(u.state)))}${u.weapon ? row('Weapon:', esc(itemName(u.weapon))) : ''}
        ${needKinds(u).length ? `<div class="inspect-needs">${needBars(u)}</div>` : ''}
        ${bagTotal(u.carry || {}) ? row('Carrying:', bagChips(u.carry)) : ''}
        <div class="sel-hint">With units selected, right-click to <span class="ord attack">attack</span>.</div>`;
    }
    if (t.kind === 'loot') {
      return `<div class="sel-head"><span class="t">Loot on the ground</span></div>${row('Contains:', bagChips(t.loot.items))}<div class="sel-hint">Settlers passing by pick it up (if they have room).</div>`;
    }
    return '';
  }

  // ---------- tooltip / mode hint ----------
  tooltip(x, y, html) {
    const el = $('tooltip');
    if (!html) { el.classList.add('hidden'); return; }
    if (html !== this._tipHtml) { el.innerHTML = html; this._tipHtml = html; }
    el.classList.remove('hidden');
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.min(window.innerWidth - w - 8, x + 16)}px`;
    el.style.top = `${Math.min(window.innerHeight - h - 8, y + 18)}px`;
  }
  modeHint(text) {
    $('mode-hint').classList.toggle('hidden', !text);
    if (text) $('mode-hint').innerHTML = text;
  }

  // ---------- feed / chat / toasts ----------
  toast(text, kind = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    const box = $('toasts');
    box.append(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, 4200);
  }

  feed(html, cls = 'evt') {
    const el = document.createElement('div');
    el.className = 'chat-line ' + cls;
    el.innerHTML = html;
    const log = $('chat-log');
    log.append(el);
    while (log.children.length > 40) log.firstChild.remove();
    setTimeout(() => el.classList.add('faded'), 14000);
  }
  chatLine(name, text) { this.feed(`<b>${esc(name)}:</b> ${esc(text)}`, ''); }

  event(evt) {
    const sw = (pid) => `<span class="sw" style="background:${esc(this.plotColor(pid))}"></span>`;
    const me = this.me.plotId;
    switch (evt.kind) {
      case 'kill': {
        const mineDied = evt.plotId === me, mineKilled = evt.byPlotId === me;
        const cause = CAUSE_TEXT[evt.cause];
        if (cause) {
          this.feed(`${sw(evt.plotId)}<b style="color:#fff">${esc(evt.unitName || 'Unit')}</b> (${esc(this.landName(evt.plotId))}) died ${cause}`, `evt ${mineDied ? 'bad' : ''}`);
          // no toast here: the server's death notice (with the advice) is already shown as one
          break;
        }
        this.feed(`${sw(evt.plotId)}<b style="color:#fff">${esc(evt.unitName || 'Unit')}</b> (${esc(this.landName(evt.plotId))}) fell${evt.byPlotId != null ? ` in combat with ${esc(this.landName(evt.byPlotId))}` : ''}`, `evt ${mineDied ? 'bad' : mineKilled ? 'good' : ''}`);
        if (mineDied) this.toast(`${evt.unitName || 'A unit'} died.`, 'err');
        break;
      }
      case 'raid': {
        const items = bagPlain(evt.items);
        const cls = evt.toPlotId === me ? 'bad' : evt.fromPlotId === me ? 'good' : '';
        this.feed(`${sw(evt.fromPlotId)}${esc(cap(this.landName(evt.fromPlotId)))} raided ${esc(items)} from ${esc(this.landName(evt.toPlotId))}`, `evt ${cls}`);
        if (evt.toPlotId === me) this.toast(`Your land was raided: ${items}`, 'err');
        break;
      }
      case 'destroyed':
        this.feed(`${sw(evt.plotId)}${evt.what === 'station' ? 'A station' : 'A part'} of ${esc(this.landName(evt.plotId))} was destroyed`, `evt ${evt.plotId === me ? 'bad' : ''}`);
        break;
      case 'notice':
        if (!evt.playerId || evt.playerId === this.me.id) { this.toast(evt.text, 'warn'); this.feed(esc(evt.text), 'evt warn'); }
        break;
      case 'join': if (evt.playerId !== this.me.id) this.feed(`${esc(evt.name)} joined the world.`, 'sys'); break;
      case 'leave': this.feed(`${esc(evt.name)} left.`, 'sys'); break;
      case 'truce':
        this.feed(`${sw(evt.plotId)}${esc(cap(this.landName(evt.plotId)))} ${evt.on ? 'entered truce (owner away)' : 'left truce'}`, 'evt');
        break;
      case 'chat': this.chatLine(evt.name, evt.text); break;
    }
  }

  setupChat(onSend) {
    const input = $('chat-input');
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = input.value.trim(); if (v) onSend(v); input.value = ''; this.closeChat(); }
      else if (e.key === 'Escape') { input.value = ''; this.closeChat(); }
    });
    input.addEventListener('blur', () => this.closeChat());
  }
  openChat() { if (this.alone) return; this.chatOpen = true; $('chat').classList.add('open'); $('chat-input').focus(); }
  closeChat() { this.chatOpen = false; $('chat').classList.remove('open'); $('chat-input').blur(); }

  // ---------- help ----------
  _setupHelp() {
    const close = () => { storage.flag('helpSeen', true); this.toggleHelp(false); };
    $('help-close').onclick = close;
    $('help-ok').onclick = close;
    $('btn-help').onclick = () => this.toggleHelp($('help-card').classList.contains('hidden'));
  }
  toggleHelp(show) {
    $('help-card').classList.toggle('hidden', !show);
    markPanel($('help-card'), show);
    this.onHelpChange?.(show);
  }
  get helpOpen() { return !$('help-card').classList.contains('hidden'); }

  // ---------- minimap ----------
  _setupMinimap() {
    const go = (e) => {
      const r = this.minimap.getBoundingClientRect();
      const k = GEO.SIZE / r.width;
      this.a.lookAt((e.clientX - r.left) * k, (e.clientY - r.top) * k);
    };
    let drag = false;
    this.minimap.addEventListener('pointerdown', (e) => { drag = true; go(e); this.minimap.setPointerCapture(e.pointerId); });
    this.minimap.addEventListener('pointermove', (e) => { if (drag) go(e); });
    this.minimap.addEventListener('pointerup', () => { drag = false; });
    this.minimap.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _plotImage(plot) {
    const S = GEO.PLOT_SIZE, px = 4;
    const c = document.createElement('canvas');
    c.width = c.height = S * px;
    const g = c.getContext('2d');
    const crater = plot.public || plot.id === GEO.CRATER;
    g.fillStyle = crater ? '#7d7266' : plot.ownerId ? '#78ad58' : '#97a283';
    g.fillRect(0, 0, S * px, S * px);
    const R = rules();
    for (const p of plot.parts || []) {
      g.save();
      g.translate(p.x * px, p.z * px);
      g.rotate(-((p.rot || 0) * Math.PI) / 180);
      g.fillStyle = p.color || R?.MATERIALS?.[p.material]?.color || '#999';
      g.globalAlpha = p.y > 1.6 ? 0.55 : 0.95;
      g.fillRect((-p.sx / 2) * px, (-p.sz / 2) * px, p.sx * px, p.sz * px);
      g.restore();
    }
    g.globalAlpha = 1;
    for (const s of plot.stations || []) {
      const size = R?.STATIONS?.[s.type]?.size || [1, 1, 1];
      g.save();
      g.translate(s.x * px, s.z * px);
      g.rotate(-((s.rot || 0) * Math.PI) / 180);
      g.fillStyle = '#5a3d22';
      g.fillRect((-size[0] / 2) * px, (-size[2] / 2) * px, size[0] * px, size[2] * px);
      g.restore();
    }
    if (plot.ownerId && plot.stockpile) {
      g.fillStyle = '#c9a66b';
      g.beginPath(); g.arc(plot.stockpile.x * px, plot.stockpile.z * px, 1.4 * px, 0, 7); g.fill();
    }
    g.strokeStyle = crater ? '#ffd76a' : plot.ownerId ? plot.color || '#fff' : 'rgba(255,255,255,.25)';
    g.lineWidth = plot.id === this.me.plotId ? 10 : 6;
    g.strokeRect(0, 0, S * px, S * px);
    this.plotImgs.set(plot.id, c);
  }

  drawMinimap(nodes, units, viewQuad, t) {
    const g = this.mctx, W = this.minimap.width, k = W / GEO.SIZE;
    g.fillStyle = '#58743f';
    g.fillRect(0, 0, W, W);
    for (const [id, img] of this.plotImgs) {
      const o = plotOrigin(id);
      g.drawImage(img, o.x * k, o.z * k, GEO.PLOT_SIZE * k, GEO.PLOT_SIZE * k);
    }
    const R = rules();
    for (const n of nodes.values()) {
      g.fillStyle = n.amount > 0 ? (R?.MATERIALS?.[R.NODES[n.type]?.gives]?.color || '#fff') : 'rgba(0,0,0,.25)';
      if (n.type === 'tree' && n.amount > 0) g.fillStyle = '#2f6a2c';
      if (R?.NODES?.[n.type]?.water) { g.fillStyle = '#3f9be0'; g.beginPath(); g.arc(n.x * k, n.z * k, Math.max(2.5, (R.NODES[n.type].size || 1.6) * 0.5 * k), 0, 7); g.fill(); continue; }
      g.fillRect(n.x * k - 1.5, n.z * k - 1.5, 3, 3);
    }
    for (const u of units) {
      const mine = u.ownerId === this.me.id;
      g.fillStyle = this.plotColor(u.plotId);
      g.beginPath(); g.arc(u.x * k, u.z * k, mine ? 3.4 : 2.8, 0, 7); g.fill();
      g.strokeStyle = mine ? '#ffffff' : 'rgba(0,0,0,.7)'; g.lineWidth = mine ? 1.5 : 1; g.stroke();
    }
    if (viewQuad.length === 4) {
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2;
      g.beginPath();
      viewQuad.forEach((p, i) => (i ? g.lineTo(p.x * k, p.z * k) : g.moveTo(p.x * k, p.z * k)));
      g.closePath(); g.stroke();
    }
  }

  // ---------- "Connect my AI" ----------
  _setupAiPanel() {
    $('btn-ai').onclick = () => this.toggleAi(true);
    $('ai-close').onclick = () => this.toggleAi(false);
    $('ai-panel').addEventListener('mousedown', (e) => { if (e.target.id === 'ai-panel') this.toggleAi(false); });
    $('token-toggle').onclick = () => { this.tokenRevealed = !this.tokenRevealed; this._fillAiPanel(); };
    for (const btn of document.querySelectorAll('[data-copy]')) {
      btn.onclick = async () => {
        const text = this.copyTexts?.[btn.dataset.copy] || '';
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch {
          const ta = document.createElement('textarea');
          ta.value = text; document.body.appendChild(ta); ta.select();
          try { ok = document.execCommand('copy'); } catch {}
          ta.remove();
        }
        const old = btn.textContent;
        btn.textContent = ok ? 'Copied!' : 'Failed';
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = old; btn.classList.remove('copied'); }, 1400);
      };
    }
  }
  /** 'server': the HTTP MCP endpoint of the Node host; 'local': the world runs in this tab (the stdio helper). */
  setAiMode(mode) {
    this.aiMode = mode;
    $('ai-local').classList.toggle('hidden', mode !== 'local');
    $('ai-server').classList.toggle('hidden', mode === 'local');
    this._fillAiPanel();
  }
  /** Wires the "Link my AI" block (client/ai-link.js): actions { start(), unlink(), setPort(n | null), port }. */
  bindAiLink(actions) {
    this.aiLinkActions = actions;
    $('ai-link-start').onclick = () => actions.start();
    $('ai-unlink').onclick = () => actions.unlink();
    $('ai-quick-unlink').onclick = () => actions.unlink();
    // "AI: get_land · 3 s ago", kept current while an AI is linked
    if (!this._aiTicker) this._aiTicker = setInterval(() => this.renderAiActivity(), 1000);
    const input = $('ai-port');
    if (actions.port) input.value = String(actions.port);
    input.onchange = () => {
      const n = Number(input.value);
      actions.setPort(Number.isInteger(n) && n > 0 && n < 65536 ? n : null);
    };
  }
  /** Draws the link state: view = AiLink.view() { state, note, code, client, port }. */
  renderAiLink(view) {
    const prev = this.aiLinkState;
    this.aiLinkState = view.state;
    this._aiView = view;
    const who = view.client ? esc(view.client) : 'Your AI';
    const TEXT = {
      off: 'Not linked.',
      searching: 'Looking for the helper on this computer… Start your AI client if it is not running (it starts the helper). If the browser asks whether this site may reach apps on this device, allow it.',
      waiting: 'Helper found. Give your AI the pairing code below.',
      linked: `<b>${who} is linked</b> to this tab (helper on port ${esc(view.port)}). It can now run your land.`,
      notfound: 'No helper answered. Check that your AI client is running with the helper added (step 1), and that the browser may reach apps on this device, then try again.',
      lost: 'The link to your AI was lost.',
    };
    const el = $('ai-link-state');
    el.dataset.state = view.state;
    el.innerHTML = `${TEXT[view.state] || esc(view.state)}${view.note ? `<div class="hint">${esc(view.note)}</div>` : ''}${this.aiBlocked && view.state !== 'linked' ? `<div class="hint warn">${esc(this.aiBlocked)}</div>` : ''}`;
    $('ai-pair-box').classList.toggle('hidden', view.state !== 'waiting');
    $('ai-pair-code').textContent = view.code || '';
    $('ai-pair-code-inline').textContent = view.code || '';
    const busy = view.state === 'searching' || view.state === 'waiting';
    $('ai-link-start').classList.toggle('hidden', view.state === 'linked' || busy);
    $('ai-link-start').textContent = view.state === 'off' ? 'Link my AI' : 'Link again';
    $('ai-unlink').classList.toggle('hidden', !(view.state === 'linked' || busy));
    $('ai-unlink').textContent = view.state === 'linked' ? 'Unlink' : 'Cancel';
    const btn = $('btn-ai');
    btn.classList.toggle('linked', view.state === 'linked');
    btn.textContent = view.state === 'linked' ? '✦ AI linked' : '✦ Connect my AI';
    $('ai-quick-unlink').classList.toggle('hidden', view.state !== 'linked');
    this.renderAiActivity(view.lastCall ?? null);
    if (prev && prev !== view.state) {
      if (view.state === 'linked') {
        storage.flag('aiLinkedOnce', true);
        this.toast(`${view.client || 'Your AI'} is linked: it can now run your land.`);
      }
      else if (prev === 'linked' && view.state === 'lost') this.toast('Your AI is no longer linked: its helper stopped.', 'warn');
    }
  }
  /**
   * By the AI linked button: the last game tool the linked AI used and how long ago its answer went back
   * ("AI: place_parts · 4 s ago"), "working…" while that call waits for its answer (in the World, for its
   * block: about a second), or that it has not called one yet. lastCall: AiLink's {name, at, answeredAt?}
   * (undefined: keep the last one). The time counts from the answer (live-cleanup: it counted from the
   * call, so "just now" stood while the call waited and "5 s ago" came 3 s after the answer).
   */
  renderAiActivity(lastCall) {
    if (lastCall !== undefined) this._aiLast = lastCall;
    const el = $('ai-activity');
    const linked = this.aiLinkState === 'linked';
    el.classList.toggle('hidden', !linked);
    if (!linked) return;
    const c = this._aiLast;
    el.dataset.tool = c ? c.name : '';
    if (!c) { el.textContent = 'AI: no call yet'; el.classList.remove('fresh'); return; }
    el.dataset.inFlight = String(!Number.isFinite(c.answeredAt));
    if (!Number.isFinite(c.answeredAt)) { el.innerHTML = `AI: <b>${esc(c.name)}</b> · working…`; el.classList.add('fresh'); return; }
    const s = Math.max(0, Math.floor((Date.now() - c.answeredAt) / 1000));
    const ago = s < 2 ? 'just now' : s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
    el.innerHTML = `AI: <b>${esc(c.name)}</b> · ${ago}`;
    el.classList.toggle('fresh', s < 3);
  }
  /** A line about the browser's permission to reach the helper (null = none). */
  setAiBlocked(text) { this.aiBlocked = text; if (this._aiView) this.renderAiLink(this._aiView); }
  _fillAiPanel() {
    if (this.aiMode === 'local') {
      // the helper runs from a clone of the repository until it is published (then: npx)
      const helper = '"$PWD/helper/index.js"';
      // a game served from this computer (serve:site, development) needs --dev-origins: the helper
      // accepts only the published site's pages unless told otherwise
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
      const dev = local ? ' --dev-origins' : '';
      this.copyTexts = {
        clone: 'git clone https://github.com/Erafaber/erafaber.git\ncd erafaber\nnpm install',
        claude: `claude mcp add erafaber -- node ${helper}${dev}`,
        codex: `codex mcp add erafaber -- node ${helper}${dev}`,
        json: JSON.stringify({ mcpServers: { erafaber: { command: 'node', args: ['/path/to/erafaber/helper/index.js', ...(local ? ['--dev-origins'] : [])] } } }, null, 2),
      };
      $('cmd-local-clone').textContent = this.copyTexts.clone;
      $('cmd-local-claude').textContent = this.copyTexts.claude;
      $('cmd-local-codex').textContent = this.copyTexts.codex;
      $('cmd-local-json').textContent = this.copyTexts.json;
      return;
    }
    const url = `${window.location.origin}/mcp`;
    const real = this.me.aiSecret || '';
    // the token stays masked in every block until "Show"; Copy always copies the real value
    const build = (token) => ({
      token,
      claude: `claude mcp add --transport http erafaber ${url} --header "Authorization: Bearer ${token}"`,
      codex: `export ERAFABER_TOKEN="${token}"\ncodex mcp add erafaber --url ${url} --bearer-token-env-var ERAFABER_TOKEN`,
      json: JSON.stringify({ mcpServers: { 'erafaber': { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
      urlToken: `${url}?token=${token}`,
    });
    this.copyTexts = build(real);
    const shown = this.tokenRevealed || !real ? this.copyTexts : build(`${real.slice(0, 4)}${'•'.repeat(12)}`);
    $('ai-token').textContent = shown.token;
    $('cmd-claude').textContent = shown.claude;
    $('cmd-codex').textContent = shown.codex;
    $('cmd-json').textContent = shown.json;
    $('url-token').textContent = shown.urlToken;
    $('token-toggle').textContent = this.tokenRevealed ? 'Hide' : 'Show';
  }
  toggleAi(show) {
    // once an AI has been linked from this browser, the one-time setup step starts folded
    if (show && this.aiMode === 'local') $('ai-setup').open = !storage.flag('aiLinkedOnce');
    $('ai-panel').classList.toggle('hidden', !show);
    markPanel(document.querySelector('#ai-panel .ai-card'), show);
  }
  get aiOpen() { return !$('ai-panel').classList.contains('hidden'); }
}

// Only the panel that is open carries data-testid="panel" (tests address "whichever panel is open").
function markPanel(el, open) { if (open) el.setAttribute('data-testid', 'panel'); else el.removeAttribute('data-testid'); }

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const CAUSE_TEXT = { hunger: 'of hunger', thirst: 'of thirst' };

/** Three small bars (Hunger, Thirst, Tiredness), coloured by severity; '' for units without needs. */
function needBars(u) {
  const R = rules();
  const kinds = needKinds(u);
  if (!kinds.length) return '';
  return `<div class="needs">${kinds.map((k) => {
    const v = Math.max(0, Math.min(100, u.needs[k]));
    const lvl = needLevel(k, v);
    const name = R.NEEDS[k]?.name || k;
    const tip = `${name}: ${Math.round(v)}/100${lvl === 'zero' ? (k === 'energy' ? ' (collapsed)' : ' (losing health)') : lvl === 'low' ? ' (slowed)' : lvl === 'seek' ? ' (will look after it)' : ''}`;
    return `<div class="need ${lvl}" title="${esc(tip)}"><span>${esc(name)}</span><div class="nb"><div style="width:${v.toFixed(0)}%;background:${NEED_COLOR[lvl]}"></div></div></div>`;
  }).join('')}</div>`;
}
export { GAME_NAME };
