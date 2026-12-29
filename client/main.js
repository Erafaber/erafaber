// Client entry point: wires network, 3D layers, input (free camera, selection, contextual
// orders, station placement) and the HUD.
// First: remove WebRTC before any other module runs (client/no-webrtc.js; docs/DESIGN.md "The network").
import { REMOVED_RTC, noWebRTC } from './no-webrtc.js';
import * as THREE from 'three';
import { World3D } from './scene.js';
import { LandLayer } from './lands.js';
import { NodeLayer } from './nodes.js';
import { UnitLayer, ORDER_COLORS } from './units.js';
import { Hud } from './hud.js';
import { Net, storage } from './net.js';
import { WebSocketTransport, LocalTransport, TabHost, WorldHost } from './transport.js';
import { WorldPanel } from './world-panel.js';
import { TEST_PHASE_FACTS, callRefusal } from '../sim/world-node.js';
import * as identity from './identity.js';
import { chromiumOnComputer, detectMode, keepsWorld, keptName, SHARED } from './site.js';
import { SITE } from './site-config.js';
import { AiLink, savedPort, loopbackPermission } from './ai-link.js';
import { relayStatus } from './relay-link.js';
import { Account } from './account.js';
import { buildStation } from './models.js';
import { GEO, GAME_NAME, setWorldGeometry, setRules, rules, plotOrigin, yawFromRot, bagTotal, bagHas,
  itemName, nodeName, stationName, unitKindName, stateLabel, esc, bagPlain } from './util.js';

// a World this browser keeps alone and already plays (mode 'chain'): its worker opens it while this page still builds its scene
const keeps = SITE?.mode === 'chain' && chromiumOnComputer() && await identity.storedPublicKey().then(keepsWorld).catch(() => false);
if (keeps && !storage.name) storage.name = await identity.storedPublicKey().then(keptName).catch(() => '');
const early = keeps && storage.name ? new TabHost() : null;
if (early) {
  early.start();
  await early.up;   // a browser starts a worker only while the page is free, and building the scene keeps it busy
}

const w3d = new World3D(document.getElementById('game'));
const lands = new LandLayer(w3d.scene);
const nodes = new NodeLayer(w3d.scene);
const me = { id: null, plotId: null, name: '' };
let joined = false;
let homed = false;    // the first welcome as a player (the camera goes to the land once)
const $id = (id) => document.getElementById(id);
let land = null;
let inspect = null;   // { kind, id, plotId } of a non-unit thing shown in the selection card
let mode = null;      // { type: 'station', station, rot, text } | { type: 'guard' }

const units = new UnitLayer(w3d.scene, document.getElementById('labels'), {
  colorOf: (plotId) => hud.plotColor(plotId),
  nodeType: (id) => nodes.get(id)?.type,
  bedAt,
  targetPos,
});

// ---------- actions from the HUD ----------
const hud = new Hud({
  craft: (recipe, times) => send({ t: 'craft', recipe, times }),
  recruit: (kind) => send({ t: 'recruit', kind }),
  placeStation: (type, text) => startPlacement(type, text),
  market: (msg) => send({ t: 'market', ...msg }),
  home: () => goHome(),
  lookAt: (x, z) => w3d.lookAt(x, z),
  selectIdle: () => {
    const idle = myUnits().filter((u) => u.kind === 'settler' && (!u.order || u.order.type === 'idle'));
    select(idle.map((u) => u.id));
    if (idle[0]) w3d.lookAt(idle[0].x, idle[0].z);
  },
  findNode: (type) => {
    const sp = lands.stockpileWorld(me.plotId) || { x: 0, z: 0 };
    let best = null, bd = Infinity;
    for (const n of nodes.nodes.values()) {
      if (n.type !== type || n.amount <= 0) continue;
      const d = (n.x - sp.x) ** 2 + (n.z - sp.z) ** 2 + (n.plotId === me.plotId ? 0 : 1e4);
      if (d < bd) { bd = d; best = n; }
    }
    if (!best) { hud.toast(`No ${nodeName(type)} available right now.`, 'warn'); return; }
    w3d.lookAt(best.x, best.z);
    units.marker(best.x, best.z, ORDER_COLORS.gather);
    inspect = { kind: 'node', id: best.id };
    if (!units.selected.size) hud.toast(`Select settlers and right-click the ${nodeName(type)}.`);
  },
  selAction: (act, d) => selAction(act, d),
  // water nodes (ponds) on my land, for the "no water" warning
  pondCount: () => {
    let n = 0;
    for (const nd of nodes.nodes.values()) if (nd.plotId === me.plotId && rules()?.NODES?.[nd.type]?.water) n++;
    return n;
  },
  focusUnit: (id, shift) => {
    if (shift) { units.selected.delete(id); return; }
    const v = units.units.get(id);
    if (v) w3d.lookAt(v.x, v.z);
  },
});
hud.setupChat((text) => net.sendChat(text));

function send(obj) {
  if (watching) { hud.toast('You watch the World: you have no land yet.', 'warn'); return; }
  if (!net.send(obj)) hud.toast(MODE === 'server' ? 'No connection to the server.' : 'Not connected to the World right now.', 'err');
}

// ---------- network ----------
// 'server': the page comes from the Node development host, joined over a WebSocket.
// 'static': the static site; this browser's node of the ONE World runs in a worker of this tab
// (client/world-host.js, delivery one-world): the page plays its land there, or watches the World
// while it has none. The solo world is no longer offered on the static site (NOTES.md "One World on
// the site": a solo save stays in this browser, untouched, and can be downloaded).
// 'chain': a build of its own, whose World this browser keeps alone in a worker of this tab (client/tab-host.js): the
// player joins it, watches for the seconds in which his land is drawn, and plays. Built with a World that several people
// share (SITE.world.shared), the same worker plays that one with the others.
const MODE = await detectMode();
const ALONE = MODE === 'chain';
const TOGETHER = ALONE && SHARED !== null;   // the same page on the one World that several people share, over /relay on this origin
let back = ALONE;   // this World gave its land before this page opened
let local = null;   // the WorldHost of this tab (static mode), or its TabHost (chain mode)
let watching = false;          // connected as a watcher of the World (no land)
let want = 'none';             // the connection the World's state asks for: 'none' | 'watch' | 'player'
hud.setAiMode(MODE === 'server' ? 'server' : 'local');

function makeTransport() {
  if (MODE === 'server') {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return new WebSocketTransport(`${proto}//${location.host}/ws`);
  }
  return new LocalTransport(local, { watch: want === 'watch' });
}

const worldPanel = MODE === 'static' ? new WorldPanel({
  confirm: (o) => account.confirm(o),
  startOver: () => local.startOver(),
  takeBack: () => local.takeBack(),
  found: () => local.found(),
}, TEST_PHASE_FACTS) : null;

/** Starts this browser's node of the World (once). */
function startLocal(name) {
  if (local) return local;
  local = new WorldHost();
  local.onStatus = (status, detail) => {
    hud.loginBusy(status === 'busy');
    if (status === 'ready') {
      // the World runs here: its panel is the page until this tab watches or plays
      $id('login').classList.add('hidden');
      worldPanel.setBig(!joined);
      worldPanel.open();
    }
    if (status === 'error') {
      if (!joined) { $id('login').classList.remove('hidden'); hud.loginError(detail); }
      else hud.showBanner(detail);
    }
  };
  local.onSaveError = (message) => hud.toast(`Could not save the World in this browser: ${message}`, 'err');
  local.onWorld = (m) => { worldPanel.render(m); follow(m.info); worldPanel.setAi(aiLink?.state === 'linked'); };
  // plain words (live-cleanup): the World's fingerprint (block 1) is under "About the World", not in a toast
  local.onFounded = () => hud.toast('You founded the World: it runs in this tab now.');
  local.start(name);
  return local;
}

let noted = '';
/** Starts the World this browser keeps alone (once), and joins it when it is open. */
function startTab() {
  if (local) return;
  local = early ?? new TabHost();
  local.onStatus = (status, detail) => {
    hud.loginBusy(status === 'busy');
    if (status === 'busy') document.title = GAME_NAME;
    if (status === 'ready') net.connect(storage.name);
    if (status === 'error') {
      if (!joined) hud.loginError(detail);
      else hud.showBanner(`${detail} Everything you saw done is saved: reload the page to go on.`);
    }
  };
  local.onWorld = ({ info }) => {
    if (!joined && info.making) hud.loginMaking(info.making);
    hud.tabWarn(info.warn);
    if (info.shared) together(info.shared);
    if (info.note && info.note !== noted) hud.tabNote(noted = info.note);   // said once: it comes with every message
  };
  if (local.status === 'idle') { local.start(); return; }
  if (local.info) local.onWorld({ info: local.info });   // what it said before anyone listened
  local.onStatus(local.status, local.detail);
}

/** What a World that several people share tells of itself: how far this page has got, whether the others can be reached, whether the land is played elsewhere. */
function together(s) {
  if (!joined && s.coming) hud.loginComing(s.coming, s.share);
  hud.sharedAway(s.away || (joined ? s.coming : ''));
  hud.sharedElsewhere(joined && s.elsewhere);
  hud.sharedOthers(s.away || s.elsewhere ? null : s.others);   // it hears nobody, or the page that has the land counts them
  if (watching) hud.tabWatching(true, s.land);
}

/** Plays the land when the World holds one for this key, watches while it does not, nothing while it is not here. */
function follow(info) {
  const next = info && info.phase === 'live' && info.height !== null ? (info.land ? 'player' : 'watch') : 'none';
  if (next === want) return;
  want = next;
  // the AI's calls in flight went with the old connection (net.connect/disconnect close it without a
  // word): answered now, retryable; the AI stays paired (delivery ai-in-world)
  aiLink?.hostDown();
  // "Connect my AI" only while this tab plays a land (the World panel says why not, world-ai)
  document.body.classList.toggle('ai-off', next !== 'player');
  if (next !== 'player' && hud.aiOpen) hud.toggleAi(false);
  // no World in this tab now (a start over, a World taken back): its panel is the page again
  worldPanel.setBig(next === 'none' || !joined);
  if (next === 'none') { net.disconnect(); hud.setConnected(true); return; }
  net.connect(storage.name);
}

/** Saves the World's chain of this tab (if any) before the page goes away. */
const saveLocal = () => (local && local.status === 'ready' ? local.save() : Promise.resolve(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveLocal(); });
// beforeunload comes first on a reload or a closed tab: the worker (another thread) saves while the page
// unloads; pagehide is the last chance: the node leaves (a keeper seals and publishes its last block)
// A tab that keeps the World: a closing tab's worker is stopped within milliseconds, and the World's
// chain never restores an unsealed block (sim/chain.js: only sealed blocks), so the ticks and orders of
// its open block would be lost. The page holds its thread for at most UNLOAD_SAVE_MS while the worker
// (another thread) cuts, seals, publishes and writes that block (WorldNode.save); nothing else waits.
const UNLOAD_SAVE_MS = 250;
window.addEventListener('beforeunload', () => {
  const keeping = local?.status === 'ready' && local.info?.role === 'keeper';
  saveLocal();
  if (!keeping) return;
  // (its reply cannot arrive while this thread waits: the wait is a fixed bound, measured at about
  // 10 to 30 ms of work in Chromium and Firefox)
  const end = performance.now() + UNLOAD_SAVE_MS;
  while (performance.now() < end) { /* the worker saves meanwhile */ }
});
window.addEventListener('pagehide', () => { if (local && local.status === 'ready') local.leave(); });
// a page brought back from the back-forward cache: its node left the World at pagehide; start again
window.addEventListener('pageshow', (e) => { if (e.persisted && local) location.reload(); });

let aiLink = null;   // the link to the player's AI through the stdio helper (static site)

// ---------- the chain of the world in this tab (read only; sim/chain.js) ----------
const chain = { height: null, hash: null, genesis: null, alarms: 0, lastAlarm: null, discarded: [] };
hud.bindChainNotices();
function onChain(msg) {
  if (Number.isInteger(msg.height)) { chain.height = msg.height; hud.setChain(msg.height); }
  if (typeof msg.hash === 'string') chain.hash = msg.hash;
  if (typeof msg.genesis === 'string') chain.genesis = msg.genesis;
  if (Number.isInteger(msg.alarms) && msg.alarms > chain.alarms && msg.alarm) {
    chain.alarms = msg.alarms;
    chain.lastAlarm = msg.alarm;
    // the height stays in window.__game.chain.lastAlarm and the World panel's Diagnostics, not in the notice
    hud.chainAlarm(`${msg.alarm.why ? msg.alarm.why.charAt(0).toUpperCase() + msg.alarm.why.slice(1) : 'The world state differs from its chain'}${msg.alarm.height != null ? ` (at ${msg.alarm.height} s of World time)` : ''}. The game goes on; this is reported so it can be looked into.`);
  }
  if (msg.reorg) {
    chain.discarded.push(msg.reorg);
    const s = Math.round(msg.reorg.discardedS);
    hud.chainDiscarded(`Your tab took the other one and lost the last ${s >= 120 ? `${Math.round(s / 60)} minutes` : `${s} seconds`} of play on this side.`);
  }
}

const net = new Net({
  welcome(msg) {
    setRules(msg.rules);
    watching = !!msg.you.watching;
    document.body.classList.toggle('watching', watching);
    me.id = msg.you.id; me.plotId = msg.you.plotId; me.name = storage.name;
    setWorldGeometry(msg.world.worldSize, msg.world.plots.length);
    w3d.buildGround();
    lands.clear();
    lands.setMyPlot(me.plotId);
    hud.setSession(msg);      // plot colours must be known before lands/units are built
    for (const p of msg.world.plots) lands.build(p);
    nodes.setAll(msg.world.nodes);
    units.reset();
    units.setMe(me.id);
    inspect = null;
    setMode(null);
    land = msg.land || null;
    updatePile();
    if (!joined) {
      joined = true;
      hud.hideLogin({ watching });
      worldPanel?.setBig(false);
      w3d.zoom = w3d.zoomTarget = watching ? 70 : 32;
      if (watching) w3d.lookAt(96, 96, true);
    }
    if (MODE === 'static') storage.flag('worldJoined', true);
    if (ALONE) { if (watching) back = false; hud.tabWatching(watching, local.info?.shared?.land); if (local.info?.shared) together(local.info.shared); }
    if (watching) return;
    if (!homed) {
      homed = true;
      hud.helpOnce();   // a spectator who now plays its land: "How to play" (it was not shown while watching)
      w3d.zoom = w3d.zoomTarget = 32;
      goHome(true);
      if (back) hud.toast(TOGETHER ? 'Welcome back to your land!' : 'Welcome back! Your World goes on from where it stood.');
      else hud.toast(MODE === 'static' ? 'Welcome to the World! This is your land. Select your settlers and right-click a tree to gather.' : 'Welcome! This is your land. Select your settlers and right-click a tree to gather.');
    }
    storage.flag('keyless', false);
    account.landClaimed();
  },
  state(msg) { units.push(msg); },
  plot(plot) {
    if (!plot || plot.id == null) return;
    lands.build(plot);
    hud.setPlot(plot);
    if (plot.id === me.plotId) updatePile();
  },
  hp(list) {
    if (!Array.isArray(list)) return;
    for (const item of list) if (Array.isArray(item)) lands.setHp(item[0], item[1], item[2]);
  },
  nodes(list) {
    nodes.apply(list);
    // a pond appeared or was removed: the land card may need to warn about water
    if ((list || []).some((n) => n.removed || rules()?.NODES?.[n.type]?.water)) hud.refresh();
  },
  land(l) { land = l; hud.setLand(l); updatePile(); },
  market(offers) { hud.setOffers(offers); },
  event(evt) {
    hud.event(evt);
    if (evt.kind === 'hit') units.hit(evt);
    if (evt.kind === 'notice' && /under attack|attacked/i.test(evt.text || '')) w3d.shake = 0.3;
  },
  error(message) {
    const text = message === 'WORLD_FULL' ? 'The world is full: there are no free lands.' : message;
    if (!joined) { hud.lastLoginError = text; hud.loginError(text); }
    else hud.toast(text, 'err');
  },
  status(ok) {
    if (joined) hud.setConnected(ok || (MODE === 'static' && want === 'none'));
    if (!ok) aiLink?.hostDown();
  },
  toolResult(msg) { aiLink?.onToolResult(msg); },
  chain(msg) { onChain(msg); },
  closed(code) {
    if (MODE === 'static') {
      // the World's join was refused (no land for this key any more, the key changed in another tab):
      // the World's next state (each second) decides again whether this tab plays or watches. The AI
      // stays paired: its calls in flight fail (retryable) and the next ones are told why (ai-in-world)
      aiLink?.hostDown();
      want = 'none';
      return;
    }
    aiLink?.gameStopped();   // for good (net.js does not retry): the AI link ends with it
    if (code === 4000) hud.showBanner('Connection closed: you joined from another tab. Reload the page to play here.');
    else if (!joined) hud.loginError(hud.lastLoginError || 'Could not join.');
    else hud.showBanner(MODE === 'server' ? 'Connection refused by the server. Reload the page.' : 'The world stopped. Reload the page.');
  },
}, makeTransport, { useLegacyToken: MODE === 'server' });

// ---------- the player's AI (static site: the stdio helper, client/ai-link.js) ----------
// On the Node host the panel shows the HTTP MCP commands instead.
if (MODE !== 'server') {
  aiLink = new AiLink({
    send: (m) => net.send(m),
    // with no game connection (the World not here yet, waiting, syncing): why, in words the AI can act on
    unavailable: () => (ALONE ? 'The World is still being opened in the game tab: nothing was sent. Ask again in a few seconds.' : local && want === 'none' ? callRefusal(local.info)?.message || null : null),
    // a large call takes a piece a block there, and its World answers within 45 s; the helper waits 60 s
    ...(ALONE ? { hostTimeoutMs: 55_000 } : {}),
    onChange: () => {
      hud.renderAiLink(aiLink.view());
      worldPanel?.setAi(aiLink.state === 'linked');
      if (aiLink.state === 'notfound') checkLoopback();
    },
  });
  // Local Network Access (Chromium 147+, Firefox 153+): a public https page needs the player's
  // permission to reach 127.0.0.1. Refused, every attempt fails like a closed port: say so.
  const checkLoopback = async () => {
    const perm = await loopbackPermission();
    hud.setAiBlocked(perm === 'denied'
      ? 'This browser blocks the site from reaching apps on this device, so it cannot find the helper. Allow "Apps on this device" (local network access) in the site settings (the icon left of the address bar), then click Link again.'
      : null);
  };
  hud.bindAiLink({
    async start() {
      await checkLoopback();
      aiLink.start();
    },
    unlink: () => aiLink.unlink(),
    setPort: (n) => savedPort.set(n),
    port: savedPort.get(),
  });
  aiLink.onCall = (c) => hud.renderAiActivity(c);
  hud.renderAiLink(aiLink.view());
}

// ---------- the player's key ----------
const account = new Account({
  hud,
  joinMessage: (text, kind) => hud.loginError(text, kind === 'err' ? '' : 'info'),
  async onImported(pub, { inGame }) {
    storage.flag('keyless', false);
    if (inGame || local) {
      // play the imported key's land: save this tab's world, then come back joined with the new key
      net.disconnect();
      await saveLocal();
      storage.joined = true;
      location.reload();
      return;
    }
    if (ALONE) {
      const has = await keepsWorld(pub).catch(() => false);
      hud.showLogin(storage.name, has, onJoin, { ...loginOpts(), keyless: false });
      hud.loginError(`Key imported (${pub.slice(0, 8)}…). ${TOGETHER ? 'Enter the World to play its land.' : has ? 'Its World is saved in this browser: enter to play it.' : 'This browser holds no World of that key: entering makes a new one.'}`, 'info');
      return;
    }
    hud.showLogin(storage.name, false, onJoin, { ...loginOpts(), keyless: false });
    hud.loginError(`Key imported (${pub.slice(0, 8)}…). ${MODE === 'server' ? 'Enter the world' : 'Open the world'} to play its land.`, 'info');
  },
  async onForgotten() {
    net.disconnect();
    await saveLocal();
    storage.joined = false;
    // the World is not resumed by itself either: the reload shows the join screen with no key (import-key);
    // a key is created only when the player enters the World again (onJoin)
    storage.flag('worldJoined', false);
    storage.flag('keyless', true);
    location.reload();
  },
});
if (ALONE && !TOGETHER) {
  // what the account panel says of the World and of other devices (client/account.js) is not true of a World kept here alone
  const confirm = account.confirm.bind(account);
  account.confirm = (o) => confirm({ ...o, text: o.text.replace('Your land stays in the world. To play it again, here or on another device,', 'Your World stays saved in this browser. To play it again here,') });
}
account.refresh();

function updatePile() {
  if (!land || me.plotId == null) return;
  lands.setPileLevel(me.plotId, land.cap ? bagTotal(land.stock || {}) / land.cap : 0.3);
}

function goHome(instant = false) {
  const sp = lands.stockpileWorld(me.plotId);
  if (sp) w3d.lookAt(sp.x, sp.z + 1, instant);
  else if (me.plotId != null) { const o = plotOrigin(me.plotId); w3d.lookAt(o.x + GEO.PLOT_SIZE / 2, o.z + GEO.PLOT_SIZE / 2, instant); }
}

// ---------- login screen: an empty world in the background ----------
setWorldGeometry(192, 25);
w3d.buildGround();
for (let i = 0; i < 25; i++) lands.build({ id: i, ownerId: null, parts: [], stations: [] });
async function onJoin(name) {
  storage.name = name;
  if (MODE === 'static' || ALONE) {
    // the node signs with the player's key from the worker: it must exist first
    try { await identity.loadOrCreate(); } catch {
      hud.loginError('This browser could not create or read your player identity (it needs WebCrypto Ed25519 and IndexedDB).');
      return;
    }
    if (ALONE) { startTab(); return; }   // it joins when the World is open
    startLocal(name);
    return;   // the World's state decides when to connect (follow)
  }
  net.connect(name);
}
const loginOpts = () => ({ mode: MODE, world: MODE === 'static', hasLocalWorld: false, shared: TOGETHER, keyless: storage.flag('keyless') });
// the static site: the test phase's facts, readable before joining; a solo world of an earlier version, kept
if (MODE === 'static') {
  $id('login-facts-list').innerHTML = TEST_PHASE_FACTS.map((f) => `<li>${esc(f)}</li>`).join('');
  $id('login-facts').classList.remove('hidden');
  if (storage.localWorld) {
    $id('solo-kept').classList.remove('hidden');
    $id('solo-download').onclick = () => downloadSolo().catch((err) => hud.loginError(`The solo world could not be read: ${err.message}`));
  }
}
// a World this browser keeps alone: what it is, readable before joining
const TAB_FACTS = [
  'It is in this browser alone, saved on this computer, and nobody else is in it. Clearing this site\'s data deletes it.',
  'It runs while this tab is open and stands still while it is closed.',
  'Orders take effect a second or two after you give them.',
  'It belongs to the key in this browser: another key has another World.',
  'In a World where other people play, one person may hold several lands.',
];
// the one World that several people share: the same, before joining
const SHARED_FACTS = [
  'There is one World for everyone. The people who are in it keep it going together; nobody owns it.',
  'When everybody has left, the World stands still until somebody comes back.',
  'Closing the page loses nothing you saw done. Your land stands still while you are away, and from two minutes after you left nobody can raid or attack it.',
  'Orders take effect two or three seconds after you give them. An order given in the last seconds before you close the page may be lost.',
  'Other players see your name, your land, your key\'s public part and when you are here. Whoever runs this site also sees your network address.',
  'One person may hold several lands.',
  'Your land belongs to the key in this browser: save the key file.',
];
if (TOGETHER) hud.playShared(SHARED_FACTS);
else if (ALONE) hud.playAlone(TAB_FACTS);
hud.onPlayHere = () => local?.again();
const fits = !ALONE || chromiumOnComputer();
// a World kept here alone is looked for where it is saved: what localStorage was told last may be missing after a crash
const resumed = ALONE ? keeps : MODE === 'server' ? storage.joined : storage.flag('worldJoined');
hud.showLogin(storage.name, resumed, onJoin, loginOpts());
if (!fits) hud.needsBrowser();
// back to the World (or the server) this browser already plays: resume it at once
if (storage.name && resumed) {
  hud.loginError(MODE === 'server' ? 'Connecting…' : 'Opening the World…', 'busy');
  onJoin(storage.name);
}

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

// ---------- helpers ----------
function myUnits() {
  const out = [];
  for (const u of units.latest.units.values()) if (u.ownerId === me.id) out.push(u);
  return out;
}
function selectedUnits() {
  const out = [];
  for (const id of units.selected) { const u = units.latest.units.get(id); if (u) out.push(u); }
  return out;
}
function select(ids, add = false) {
  if (!add) units.selected.clear();
  for (const id of ids) units.selected.add(id);
  if (ids.length) inspect = null;
}

function targetPos(order, unit) {
  if (!order) return null;
  switch (order.type) {
    case 'move': case 'guard': return { x: order.x, z: order.z };
    case 'gather': { const n = nodes.get(order.nodeId); return n ? { x: n.x, z: n.z } : null; }
    case 'raid': return lands.stockpileWorld(order.plotId);
    case 'home': return lands.stockpileWorld(unit.plotId);
    case 'attack': {
      const t = order.target || {};
      if (t.kind === 'unit') { const v = units.units.get(t.id); return v ? { x: v.x, z: v.z } : null; }
      if (t.kind === 'part') return lands.partWorld(t.plotId, t.id);
      if (t.kind === 'station') return lands.stationWorld(t.plotId, t.id);
      return null;
    }
  }
  return null;
}

/** The bed of `plotId` under world (x, z), as { x, z, y (mattress top), yaw }, or null. */
function bedAt(plotId, x, z) {
  const plot = hud.plots.get(plotId);
  const def = rules()?.STATIONS?.bed;
  if (!plot || !def) return null;
  const o = plotOrigin(plotId);
  for (const s of plot.stations || []) {
    if (s.type !== 'bed') continue;
    const yaw = yawFromRot(s.rot);
    // into the bed's frame (three.js yaw: local +x -> world (cos, -sin))
    const dx = x - (o.x + s.x), dz = z - (o.z + s.z);
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (Math.abs(lx) <= def.size[0] / 2 + 0.2 && Math.abs(lz) <= def.size[2] / 2 + 0.2) return { x: o.x + s.x, z: o.z + s.z, y: 0.42, yaw };
  }
  return null;
}

// What is under the cursor → { kind, ..., point }
const _gp = new THREE.Vector3();
function resolveTarget(cx, cy) {
  const ground = w3d.groundAt(cx, cy, _gp);
  const point = ground ? { x: ground.x, z: ground.z } : null;
  const uv = units.pickScreen(cx, cy, w3d);
  if (uv) return { kind: 'unit', unit: uv.data, id: uv.id, point };
  const lootObjs = [...units.loot.values()].map((l) => { l.obj.userData.lootId = l.data.id; return l.obj; });
  const hit = w3d.raycast(cx, cy, [...lands.allPickables(), ...nodes.pickables(), ...lootObjs]);
  if (hit) {
    const o = hit.object;
    const hp = { x: hit.point.x, z: hit.point.z };
    if (o.userData.pickInst && hit.instanceId != null) return { ...o.userData.pickInst[hit.instanceId], point: hp };
    if (o.userData.instNode && hit.instanceId != null) {
      const n = nodes.get(o.userData.instNode[hit.instanceId]);
      if (n) return { kind: 'node', node: n, id: n.id, point: { x: n.x, z: n.z } };
    }
    for (let p = o; p; p = p.parent) {
      if (p.userData.pick) return { ...p.userData.pick, point: hp };
      if (p.userData.lootId) { const l = units.loot.get(p.userData.lootId); if (l) return { kind: 'loot', loot: l.data, id: l.data.id, point: { x: l.data.x, z: l.data.z } }; }
    }
  }
  if (!point) return null;
  // flat nodes (reeds, pits) are easy to miss: snap to a node within 0.8
  let near = null, nd = 0.8 ** 2;
  for (const n of nodes.nodes.values()) { const d = (n.x - point.x) ** 2 + (n.z - point.z) ** 2; if (d < nd) { nd = d; near = n; } }
  if (near) return { kind: 'node', node: near, id: near.id, point: { x: near.x, z: near.z } };
  return { kind: 'ground', point };
}

/** The order a right-click on `t` gives, or null. */
function orderFor(t) {
  if (!t) return null;
  const mine = (pid) => pid === me.plotId;
  switch (t.kind) {
    case 'unit':
      if (t.unit.ownerId !== me.id) return { order: { type: 'attack', target: { kind: 'unit', id: t.id, plotId: t.unit.plotId } }, label: `Attack ${t.unit.name || unitKindName(t.unit.kind)}` };
      return t.point ? { order: { type: 'move', x: t.point.x, z: t.point.z }, label: 'Move' } : null;
    case 'node':
      // water is not harvested: units drink on their own; a right-click just walks there
      if (rules().NODES[t.node.type]?.water) return t.point ? { order: { type: 'move', x: t.point.x, z: t.point.z }, label: `Go to the ${nodeName(t.node.type)}` } : null;
      return { order: { type: 'gather', nodeId: t.id }, label: `Gather ${itemName(rules().NODES[t.node.type]?.gives)}` };
    case 'part':
      if (!mine(t.plotId)) return { order: { type: 'attack', target: { kind: 'part', id: t.id, plotId: t.plotId } }, label: `Attack ${itemName(t.part.material)} ${t.part.gate ? 'gate' : 'part'}` };
      return { order: { type: 'move', x: t.point.x, z: t.point.z }, label: 'Move' };
    case 'station':
      if (!mine(t.plotId)) return { order: { type: 'attack', target: { kind: 'station', id: t.id, plotId: t.plotId } }, label: `Attack ${stationName(t.station.type)}` };
      return { order: { type: 'move', x: t.point.x, z: t.point.z }, label: 'Move' };
    case 'stockpile':
      if (mine(t.plotId)) return { order: { type: 'home' }, label: 'Return to stockpile (deliver)' };
      return { order: { type: 'raid', plotId: t.plotId }, label: `Raid ${hud.landName(t.plotId)}` };
    case 'loot': return { order: { type: 'move', x: t.point.x, z: t.point.z }, label: 'Pick up the loot' };
    case 'ground': return { order: { type: 'move', x: t.point.x, z: t.point.z }, label: 'Move' };
  }
  return null;
}

// Which of the selected units can take an order type.
function capable(list, type) {
  return list.filter((u) => {
    if (u.kind === 'ballista') return type === 'attack' || type === 'guard' || type === 'idle';
    if (u.kind === 'animal') return type !== 'gather' && type !== 'raid';
    return true;
  });
}

function issue(order, list = selectedUnits()) {
  const ok = capable(list, order.type);
  if (!ok.length) {
    hud.toast(order.type === 'gather' || order.type === 'raid' ? 'Only settlers gather and raid.' : 'These units cannot do that (ballistas do not move).', 'warn');
    return false;
  }
  if (order.type === 'move' || order.type === 'guard') {
    // spread a group around the point so they do not all stack
    const n = ok.length;
    if (n > 1) {
      ok.forEach((u, i) => {
        const a = (i / n) * Math.PI * 2, r = 0.6 + 0.25 * Math.floor(i / 6);
        send({ t: 'order', unitIds: [u.id], order: { ...order, x: order.x + Math.cos(a) * r, z: order.z + Math.sin(a) * r } });
      });
      return true;
    }
  }
  send({ t: 'order', unitIds: ok.map((u) => u.id), order });
  return true;
}

function selAction(act, d) {
  const list = selectedUnits();
  switch (act) {
    case 'idle': issue({ type: 'idle' }, list); break;
    case 'home': issue({ type: 'home' }, list); break;
    case 'guard': setMode({ type: 'guard' }); break;
    case 'equip': {
      const w = d.w || null;
      const stock = land?.stock || {};
      let left = w ? stock[w] || 0 : Infinity;
      let n = 0;
      for (const u of list) {
        if (u.kind !== 'settler' || u.weapon === w || left <= 0) continue;
        send({ t: 'equip', unitId: u.id, weapon: w });
        left--; n++;
      }
      if (!n) hud.toast(w ? `No ${itemName(w)} in the stockpile.` : 'Nobody is armed.', 'warn');
      break;
    }
    case 'dismiss': {
      const now = performance.now();
      if (!selAction.pending || now - selAction.pending > 3000) { selAction.pending = now; hud.toast('Click Dismiss again to confirm (the unit leaves for good).', 'warn'); return; }
      selAction.pending = 0;
      for (const u of list) send({ t: 'dismiss', unitId: u.id });
      units.selected.clear();
      break;
    }
    case 'removeStation': send({ t: 'removeStation', id: d.id }); inspect = null; break;
  }
}

// ---------- station placement ----------
// The ghost is drawn over everything (no depth test, late render order): the ground point under
// the cursor may be hidden by a roof or a wall, and the player must still see where it goes.
const GHOST_ON_TOP = { transparent: true, opacity: 0.6, depthWrite: false, depthTest: false };
const ghostOk = new THREE.MeshStandardMaterial({ color: '#5fffb0', emissive: '#1f9a66', ...GHOST_ON_TOP });
const ghostBad = new THREE.MeshStandardMaterial({ color: '#ff5a5f', emissive: '#9a1f24', ...GHOST_ON_TOP });
let ghost = null;

function setMode(m) {
  mode = m;
  if (ghost) {
    w3d.scene.remove(ghost.root);
    ghost.root.traverse((o) => { if (o === ghost.foot || o.isLineSegments) { o.geometry.dispose(); o.material.dispose(); } });
    for (const x of [...(ghost.model.userData.ownMaterials || []), ...(ghost.model.userData.ownTextures || [])]) x.dispose();
    ghost = null;
  }
  if (m?.type === 'station') {
    const def = rules().STATIONS[m.station];
    const root = new THREE.Group();
    const model = buildStation(m.station, { color: hud.plotColor(me.plotId), text: m.text });
    model.traverse((o) => { if (o.isMesh) { o.material = ghostOk; o.castShadow = false; } if (o.isSprite) o.visible = false; });
    root.add(model);
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(def.size[0], def.size[2]).rotateX(-Math.PI / 2), ghostOk.clone());
    foot.position.y = 0.04;
    foot.material.opacity = 0.35;
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(def.size[0], 0.01, def.size[2])), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
    edge.position.y = 0.05;
    root.add(foot, edge);
    foot.renderOrder = 20; edge.renderOrder = 22;
    model.traverse((o) => { if (o.isMesh) o.renderOrder = 21; });
    w3d.scene.add(root);
    ghost = { root, model, foot, ok: false };
    hud.modeHint(`Placing <b>${esc(stationName(m.station))}</b>: click on your land · <kbd>R</kbd> rotates · <kbd>Esc</kbd> cancels`);
    hud.openTab(null);
  } else if (m?.type === 'guard') {
    hud.modeHint('Click the spot the units should <b>guard</b> · <kbd>Esc</kbd> cancels');
  } else hud.modeHint('');
}

function startPlacement(type, text) {
  if (!rules().STATIONS[type]) return;
  setMode({ type: 'station', station: type, rot: 0, text });
}

function placementCheck(lx, lz, type, rot) {
  const R = rules();
  const def = R.STATIONS[type];
  const plot = hud.myPlot;
  if (!plot) return 'no land';
  const turned = rot % 180 !== 0;
  const hw = (turned ? def.size[2] : def.size[0]) / 2, hd = (turned ? def.size[0] : def.size[2]) / 2;
  const S = GEO.PLOT_SIZE;
  if (lx - hw < 0 || lz - hd < 0 || lx + hw > S || lz + hd > S) return 'outside your land';
  if (!bagHas(land?.stock || {}, def.cost)) return 'missing materials';
  const count = (plot.stations || []).filter((s) => s.type === type).length;
  if (count >= def.max) return `limit of ${def.max}`;
  const overlap = (ax, az, ahw, ahd) => Math.abs(ax - lx) < ahw + hw && Math.abs(az - lz) < ahd + hd;
  for (const s of plot.stations || []) {
    const d = R.STATIONS[s.type]?.size || [1, 1, 1];
    const t = (s.rot || 0) % 180 !== 0;
    if (overlap(s.x, s.z, (t ? d[2] : d[0]) / 2, (t ? d[0] : d[2]) / 2)) return `overlaps: ${stationName(s.type)}`;
  }
  for (const p of plot.parts || []) {
    if (!(p.y < R.PART.SOLID_MAX_Y && p.y + p.sy > R.PART.SOLID_MIN_Y)) continue;
    const a = ((p.rot || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    if (overlap(p.x, p.z, (p.sx * c + p.sz * s) / 2, (p.sx * s + p.sz * c) / 2)) return 'overlaps a building';
  }
  const o = plotOrigin(me.plotId);
  for (const n of nodes.nodes.values()) {
    if (n.plotId !== me.plotId) continue;
    const r = R.NODES[n.type]?.water ? (R.NODES[n.type].size || 0) / 2 : R.NODES[n.type]?.radius || 0;
    if (r && overlap(n.x - o.x, n.z - o.z, r, r)) return `overlaps: ${nodeName(n.type)}`;
  }
  if (plot.stockpile && overlap(plot.stockpile.x, plot.stockpile.z, 1.5, 1.5)) return 'overlaps the stockpile';
  return null;
}

function updateGhost(cx, cy) {
  if (!ghost || mode?.type !== 'station') return;
  const p = w3d.groundAt(cx, cy, _gp);
  if (!p) return;
  const o = plotOrigin(me.plotId);
  const lx = Math.round((p.x - o.x) * 2) / 2, lz = Math.round((p.z - o.z) * 2) / 2;
  ghost.lx = lx; ghost.lz = lz;
  ghost.root.position.set(o.x + lx, 0, o.z + lz);
  ghost.root.rotation.y = yawFromRot(mode.rot);
  const why = placementCheck(lx, lz, mode.station, mode.rot);
  ghost.ok = !why;
  ghost.why = why;
  const m = why ? ghostBad : ghostOk;
  ghost.model.traverse((q) => { if (q.isMesh) q.material = m; });
  ghost.foot.material.color.copy(m.color);
}

// ---------- input ----------
const canvas = w3d.renderer.domElement;
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, overCanvas: false };
let drag = null;     // left-drag selection
let panDrag = null;  // middle-drag pan
let lastClick = { t: 0, id: null };
const typing = () => hud.chatOpen || hud.loginVisible || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');

window.addEventListener('keydown', (e) => {
  if (hud.loginVisible) return;
  if (e.key === 'Escape') {
    if (account.open) { account.toggle(false); return; }
    if (hud.aiOpen) { hud.toggleAi(false); return; }
    if (hud.helpOpen) { storage.flag('helpSeen', true); hud.toggleHelp(false); return; }
    if (mode) { setMode(null); return; }
    if (hud.drawerOpen && !typing()) { hud.openTab(null); return; }
    if (typing()) { document.activeElement.blur(); return; }
    units.selected.clear(); inspect = null;
    return;
  }
  if (typing() || hud.aiOpen || account.open) return;
  if (e.key === 'Enter') { e.preventDefault(); keys.clear(); hud.openChat(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); select(myUnits().map((u) => u.id)); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  switch (e.code) {
    case 'KeyH': goHome(); return;
    case 'KeyR': if (mode?.type === 'station') { mode.rot = (mode.rot + 90) % 360; updateGhost(mouse.x, mouse.y); } return;
    case 'KeyG': if (units.selected.size) setMode({ type: 'guard' }); return;
    case 'KeyX': if (units.selected.size) selAction('idle', {}); return;
    case 'KeyB': if (units.selected.size) selAction('home', {}); return;
  }
  keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); drag = null; panDrag = null; $sel().classList.add('hidden'); });
const $sel = () => document.getElementById('selbox');

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // no autoscroll
canvas.addEventListener('wheel', (e) => { e.preventDefault(); w3d.addZoom(Math.sign(e.deltaY) * 0.12); }, { passive: false });
canvas.addEventListener('pointerenter', () => { mouse.overCanvas = true; });
canvas.addEventListener('pointerleave', () => { mouse.overCanvas = false; hud.tooltip(0, 0, null); });

canvas.addEventListener('pointerdown', (e) => {
  if (!joined) return;
  if (hud.chatOpen) hud.closeChat();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  canvas.setPointerCapture?.(e.pointerId);
  if (e.button === 1) { e.preventDefault(); const g = w3d.groundAt(e.clientX, e.clientY); panDrag = g ? { x: g.x, z: g.z } : null; canvas.classList.add('c-pan'); return; }
  if (e.button === 2) { rightClick(e); return; }
  if (e.button !== 0) return;
  if (mode) { modeClick(e); return; }
  drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, moved: false, shift: e.shiftKey };
});

window.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (panDrag) {
    // keep the grabbed ground point under the cursor
    const g = w3d.groundAt(e.clientX, e.clientY);
    if (g) { w3d.pan(panDrag.x - g.x, panDrag.z - g.z); w3d.camTarget.copy(w3d.camGoal); w3d.updateCamera(0); }
    return;
  }
  if (drag) {
    drag.x1 = e.clientX; drag.y1 = e.clientY;
    if (!drag.moved && Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) > 6) drag.moved = true;
    if (drag.moved) {
      const s = $sel();
      s.classList.remove('hidden');
      Object.assign(s.style, { left: `${Math.min(drag.x0, drag.x1)}px`, top: `${Math.min(drag.y0, drag.y1)}px`, width: `${Math.abs(drag.x1 - drag.x0)}px`, height: `${Math.abs(drag.y1 - drag.y0)}px` });
    }
  }
  if (mode?.type === 'station') updateGhost(e.clientX, e.clientY);
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 1 && panDrag) { panDrag = null; canvas.classList.remove('c-pan'); return; }
  if (e.button !== 0 || !drag) return;
  const d = drag;
  drag = null;
  $sel().classList.add('hidden');
  if (d.moved) {
    const ids = units.inRect(d.x0, d.y0, d.x1, d.y1, w3d, (u) => u.ownerId === me.id);
    select(ids, d.shift);
    return;
  }
  leftClick(e, d.shift);
});

function leftClick(e, shift) {
  const t = resolveTarget(e.clientX, e.clientY);
  if (t?.kind === 'unit' && t.unit.ownerId === me.id) {
    const now = performance.now();
    if (lastClick.id === t.id && now - lastClick.t < 350) {
      // double click: every own unit of that kind on screen
      const ids = units.inRect(0, 0, innerWidth, innerHeight, w3d, (u) => u.ownerId === me.id && u.kind === t.unit.kind);
      select(ids, shift);
    } else if (shift) {
      units.selected.has(t.id) ? units.selected.delete(t.id) : units.selected.add(t.id);
      inspect = null;
    } else select([t.id]);
    lastClick = { t: now, id: t.id };
    return;
  }
  lastClick = { t: 0, id: null };
  if (shift) return;
  units.selected.clear();
  inspect = t && t.kind !== 'ground' ? { kind: t.kind, id: t.id, plotId: t.plotId } : null;
}

function rightClick(e) {
  if (mode) { setMode(null); return; }
  const sel = selectedUnits();
  if (!sel.length) {
    const t = resolveTarget(e.clientX, e.clientY);
    if (t && t.kind !== 'ground') { inspect = { kind: t.kind, id: t.id, plotId: t.plotId }; return; }
    hud.toast('Select your units first (click or drag over them).', 'warn');
    return;
  }
  const t = resolveTarget(e.clientX, e.clientY);
  const o = orderFor(t);
  if (!o) return;
  if (issue(o.order, sel)) {
    const p = targetPos(o.order, sel[0]) || t.point;
    if (p) units.marker(p.x, p.z, ORDER_COLORS[o.order.type] || '#fff');
  }
}

function modeClick(e) {
  if (mode.type === 'guard') {
    const p = w3d.groundAt(e.clientX, e.clientY, _gp);
    if (p) { issue({ type: 'guard', x: p.x, z: p.z }); units.marker(p.x, p.z, ORDER_COLORS.guard); }
    setMode(null);
    return;
  }
  if (mode.type === 'station') {
    updateGhost(e.clientX, e.clientY);
    if (!ghost?.ok) { hud.toast(`Cannot place here: ${ghost?.why || '?'}.`, 'warn'); return; }
    const msg = { t: 'station', type: mode.station, x: ghost.lx, z: ghost.lz, rot: mode.rot };
    if (mode.text) msg.text = mode.text;
    send(msg);
    const o = plotOrigin(me.plotId);
    units.marker(o.x + ghost.lx, o.z + ghost.lz, '#5fffb0');
    if (!e.shiftKey) setMode(null);
  }
}

// hover: tooltip with what is under the cursor and what a right-click would do
let hoverAt = 0;
function updateHover(now) {
  if (now - hoverAt < 70) return;
  hoverAt = now;
  if (!joined || !mouse.overCanvas || drag || panDrag || hud.aiOpen) { units.hoverId = null; hud.tooltip(0, 0, null); return; }
  if (mode) {
    hud.tooltip(mouse.x, mouse.y, mode.type === 'station' && ghost && !ghost.ok ? `<span style="color:#ffb0a0">${esc(ghost.why || '')}</span>` : null);
    canvas.className = 'c-move';
    return;
  }
  const t = resolveTarget(mouse.x, mouse.y);
  units.hoverId = t?.kind === 'unit' ? t.id : null;
  const R = rules();
  let html = '';
  if (t && t.kind !== 'ground') {
    if (t.kind === 'unit') html = `<b>${esc(t.unit.name || unitKindName(t.unit.kind))}</b> · ${esc(unitKindName(t.unit.kind))} of ${esc(hud.landName(t.unit.plotId))}<br>${Math.round(t.unit.hp)}/${t.unit.maxHp} health · ${esc(stateLabel(t.unit.state))}`;
    else if (t.kind === 'node' && R.NODES[t.node.type]?.water) html = `<b>${esc(nodeName(t.node.type))}</b> · water that never runs dry<br>your settlers and dogs drink here on their own`;
    else if (t.kind === 'node') { const d = R.NODES[t.node.type]; html = `<b>${esc(nodeName(t.node.type))}</b> · ${t.node.amount}/${t.node.max} ${esc(itemName(d?.gives))}${d?.tool > (land?.toolTier ?? 0) ? `<br><span style="color:#ffb0a0">needs ${esc(itemName(d.tool === 1 ? 'stone_tools' : 'iron_tools'))}</span>` : ''}`; }
    else if (t.kind === 'part') html = `<b>${esc(itemName(t.part.material))}</b>${t.part.gate ? ' · gate' : ''} · ${Math.round(t.part.hp)}/${t.part.maxHp}<br>${esc(hud.landName(t.plotId))}`;
    else if (t.kind === 'station') html = `<b>${esc(stationName(t.station.type))}</b> · ${esc(hud.landName(t.plotId))}`;
    else if (t.kind === 'stockpile') html = `<b>Stockpile</b> · ${esc(hud.landName(t.plotId))}`;
    else if (t.kind === 'loot') html = `<b>Loot</b> · ${esc(bagPlain(t.loot.items))}`;
  }
  const sel = units.selected.size;
  let act = '';
  if (sel && t) {
    const o = orderFor(t);
    if (o && o.label !== 'Move') act = `<span class="act" style="color:${ORDER_COLORS[o.order.type]}">Right-click: ${esc(o.label)}</span>`;
  }
  canvas.className = sel ? (act ? 'c-act' : 'c-move') : (t && t.kind === 'unit' && t.unit.ownerId === me.id ? 'c-act' : '');
  hud.tooltip(mouse.x, mouse.y, html || act ? html + act : null);
}

// ---------- HUD refresh (selection card, minimap, unit list) ----------
let hudAt = 0, mmAt = 0;
function refreshHud(now, t) {
  if (now - hudAt > 220) {
    hudAt = now;
    hud.setMyUnits(myUnits());
    const sel = selectedUnits();
    if (sel.length) hud.renderSelection({ units: sel });
    else if (inspect) {
      const fresh = freshInspect(inspect);
      if (fresh) hud.renderSelection({ inspect: fresh }); else { inspect = null; hud.renderSelection(null); }
    } else hud.renderSelection(null);
  }
  if (now - mmAt > 120) {
    mmAt = now;
    hud.drawMinimap(nodes.nodes, units.latest.units.values(), w3d.viewQuad(), t);
  }
}

function freshInspect(i) {
  switch (i.kind) {
    case 'node': { const n = nodes.get(i.id); return n ? { kind: 'node', node: n } : null; }
    case 'unit': { const u = units.latest.units.get(i.id); return u ? { kind: 'unit', unit: u } : null; }
    case 'part': { const p = hud.plots.get(i.plotId)?.parts?.find((q) => q.id === i.id); return p ? { kind: 'part', part: p, plotId: i.plotId } : null; }
    case 'station': { const s = hud.plots.get(i.plotId)?.stations?.find((q) => q.id === i.id); return s ? { kind: 'station', station: s, plotId: i.plotId } : null; }
    case 'stockpile': return { kind: 'stockpile', plotId: i.plotId };
    case 'loot': { const l = units.latest.loot.get(i.id); return l ? { kind: 'loot', loot: l } : null; }
  }
  return null;
}

// ---------- main loop ----------
let prev = performance.now();
let panelAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  const t = now / 1000;

  if (worldPanel && now - panelAt > 300) {
    // the compact World panel sits under the land card, which grows and shrinks with the stockpile
    panelAt = now;
    const card = $id('land-card');
    const top = joined && !watching && card.offsetParent ? card.offsetTop + card.offsetHeight + 10 : 14;
    if ($id('world-panel').style.top !== `${top}px`) $id('world-panel').style.top = `${top}px`;
  }
  if (joined) {
    // camera pan: keys + screen edges (only while the pointer is over the 3D view)
    let px = 0, pz = 0;
    if (!typing() && !hud.aiOpen) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) pz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) pz += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) px -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) px += 1;
      if (mouse.overCanvas && !drag && document.hasFocus()) {
        const m = 10;
        if (mouse.x <= m) px -= 1; else if (mouse.x >= innerWidth - m) px += 1;
        if (mouse.y <= m) pz -= 1; else if (mouse.y >= innerHeight - m) pz += 1;
      }
    }
    if (px || pz) {
      const speed = w3d.zoom * 0.9 * dt;
      const len = Math.hypot(px, pz);
      w3d.pan((px / len) * speed, (pz / len) * speed);
    }
    updateHover(now);
    refreshHud(now, t);
  } else {
    w3d.lookAt(96 + Math.cos(t * 0.08) * 30, 96 + Math.sin(t * 0.08) * 30, true);
    w3d.zoom = w3d.zoomTarget = 70;
  }
  w3d.updateCamera(dt);
  nodes.update();
  nodes.animate(t);
  units.update(dt, t, w3d);
  lands.animate(dt, t);
  w3d.render();
}
requestAnimationFrame(frame);

document.title = GAME_NAME;
// debug/test hook (read-only views)
window.__game = { w3d, lands, nodes, units, hud, me, select, resolveTarget, placementCheck, mode: MODE, net, account, get aiLink() { return aiLink; },
  get land() { return land; }, get local() { return local; },
  // the World in this tab (static site, read only): info (WorldNode.info() with `diag`), asides (chains
  // kept aside), canFound, watching, and stats() (the worker's figures)
  world: {
    get info() { return local?.info ?? null; }, get asides() { return local?.asides ?? []; }, get canFound() { return !!local?.canFound; },
    get watching() { return watching; }, get want() { return want; },
    stats: () => (local ? local.stats().then((s) => s?.world ?? null) : Promise.resolve(null)),
  },
  // the chain (read only): height, last block hash, genesis id, alarms; exportBlocks() resolves to
  // the kept chain ({format: 'erafaber-chain', genesis, base, blocks, ...}: SPEC.md "Chain"), or
  // null when this page does not run its world (Node development host)
  chain: {
    get height() { return chain.height; }, get hash() { return chain.hash; }, get genesis() { return chain.genesis; },
    get alarms() { return chain.alarms; }, get lastAlarm() { return chain.lastAlarm; }, get discarded() { return chain.discarded.slice(); },
    exportBlocks: () => (local && local.status === 'ready' ? local._request('chain') : Promise.resolve(null)),
    stats: () => (local ? local.stats().then((s) => s?.chain ?? null) : Promise.resolve(null)),
  },
  // the relay link (read only): null until the game opens one (delivery one-world), then its
  // providers, relays (connected, echo latency, accepted, refused), usingReserve, counts and drops
  get relay() { return relayStatus(); },
  // WebRTC removed at start-up (client/no-webrtc.js): the names removed, and whether any is left
  webrtc: { removed: REMOVED_RTC, get gone() { return noWebRTC(); } },
};
