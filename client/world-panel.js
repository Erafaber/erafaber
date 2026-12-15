// The World panel (delivery one-world; what the page must show: docs/plan/stage2.md "The World's node",
// "For the page (info())" and "Returning to the World" item 8; decisions: NOTES.md "One World on the
// site"). It renders what this tab's node says (client/world-host.js: WorldNode.info() and the chains
// kept aside) in plain words, and offers the player's choices, each after an explicit confirmation:
// "start over", "take my set-aside World back" (only while the tab waits with nobody holding the World,
// after a start over by hand), and "found the World" (only with no pin, on a site whose configuration
// allows it: a dev or test site). Refused counters and other diagnostics are only in the details.
// Every element the verification suite reads has a data-testid (scripts/verify/README.md).
import { $, esc } from './util.js';
import { branchNotice, TEST_PHASE_DETAILS } from '../sim/world-node.js';

const short = (h) => (typeof h === 'string' ? `${h.slice(0, 8)}…` : '?');
const mins = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min` : `${Math.round(m / 6) / 10} h`;
};
const RESUMING_MS = 2500;   // a follower that heard nothing for this long (2.5 blocks): nobody runs the World yet
const FOUND_NOTICE_MS = 8000;   // "the World is founded in this tab" is news for a moment, not a lasting line
const show = (id, on) => $(id).classList.toggle('hidden', !on);
// Plain words on the panel; the technical ones (chain, block, branch, snapshot, keeper) only in Diagnostics.
// "Has the World": has a copy of the World in its browser and a land in it (the panel says so once, when the
// World is asleep). "Runs the World": the one tab, among those with a land, whose turn it is (60 s at a time).
const KIND_WHAT = {
  otherBlock1: 'a copy of another World than the one this site plays',
  tooFarBehind: 'your old copy of the World, from before you were away too long',
  startOver: 'your old copy of the World, from before you started over',
  replaced: 'a World started apart, which this tab left for an older one',
  unreadable: 'your saved copy of the World, which could not be opened',
};

export class WorldPanel {
  /**
   * actions: { confirm({title, text, ok, danger}) → Promise<bool>, startOver(), takeBack(), found() → Promise<{ok, why}> }
   * facts: the test phase's facts (TEST_PHASE_FACTS)
   */
  constructor(actions, facts) {
    this.a = actions;
    this.view = null;
    this.branchSeen = null;
    this.busy = false;
    this.aiLinked = false;
    $('wp-facts').innerHTML = facts.map((f) => `<li>${esc(f)}</li>`).join('');
    // two of the facts in their technical terms: only here, under "About the World" (live-cleanup)
    $('wp-facts-details').innerHTML = TEST_PHASE_DETAILS.map((f) => `<li>${esc(f)}</li>`).join('');
    this._foundTimer = null;
    $('wp-start-over').onclick = () => this._startOver();
    $('wp-take-back').onclick = () => this._takeBack();
    $('wp-found').onclick = () => this._found();
    $('wp-branch-close').onclick = () => { this.branchSeen = this._branchKey(); show('wp-branch', false); };
  }

  /** Whether the player's AI is linked (client/ai-link.js): the panel says what it can do while this tab has no land. */
  setAi(linked) {
    if (this.aiLinked === !!linked) return;
    this.aiLinked = !!linked;
    if (this.view) this._renderAi(this.view.info);
  }

  /**
   * "Connect my AI" (in the toolbar) is there only while this tab plays a land of its own; before that
   * (looking, waiting, syncing, catching up, watching) this line says why it is not available yet and,
   * when an AI is already linked, that it stays linked and what its calls are told meanwhile.
   */
  _renderAi(i) {
    const el = $('wp-ai');
    const playing = i.phase === 'live' && !!i.land;
    const held = playing && !!i.behind?.held;
    let state = '', text = '';
    if (!playing) {
      state = this.aiLinked ? 'linked-waiting' : 'unavailable';
      const now = i.phase === 'live' ? 'you only watch the World until you have a land'
        : i.phase === 'waiting' ? 'the World is asleep until a player who has it comes back'
          : i.phase === 'syncing' ? 'this tab is still downloading the World'
            : 'this tab is not in the World yet';
      text = this.aiLinked
        ? `Your AI stays linked: ${now}, so its calls are refused for now with the reason, and work again once you have a land.`
        : `Connect my AI: your AI can run your land once this tab is in the World with a land of its own (now: ${now}).`;
    } else if (held && this.aiLinked) {
      state = 'linked-held';
      text = 'Your AI stays linked: while this tab catches up its calls are refused with the reason, and they work again in a moment.';
    }
    el.dataset.state = state;
    el.textContent = text;
    show('wp-ai', !!text);
  }

  /** big: the panel is the page (before the World runs here); else a compact strip over the game. */
  setBig(big) { $('world-panel').classList.toggle('big', big); }
  open() { show('world-panel', true); }

  render({ info, asides = [], canFound = false }) {
    if (!info) return;
    this.view = { info, asides, canFound };
    const i = info;
    const panel = $('world-panel');
    if (panel.dataset.phase !== i.phase) panel.scrollTop = 0;   // a new phase: its notices first
    panel.dataset.phase = i.phase;
    panel.dataset.role = i.role;

    // phase and role
    const el = $('wp-phase');
    el.dataset.phase = i.phase;
    el.dataset.role = i.role;
    el.textContent = this._phaseText(i);
    $('wp-dot').className = `wp-dot ${i.phase === 'live' ? 'live' : i.phase === 'waiting' ? 'wait' : i.phase === 'stopped' ? 'off' : 'busy'}`;

    // progress: a newcomer downloading the World, a returning tab catching up
    let progress = '';
    if (i.phase === 'syncing' && i.sync) {
      progress = i.sync.lands
        ? `${i.sync.asking ? 'Downloading the World from' : 'Asking'} one of ${i.sync.lands} player${i.sync.lands === 1 ? '' : 's'} who answered (${i.sync.tried} tried so far)${i.sync.buffered ? `; ${i.sync.buffered} new second${i.sync.buffered === 1 ? '' : 's'} of play heard meanwhile` : ''}.`
        : 'Waiting for the players who have the World to answer.';
    } else if (i.phase === 'looking') {
      progress = i.via?.serving ? 'Asking whether any player has the World open…' : 'Connecting to the game\'s relay (the server that passes messages between players\' tabs)…';
    }
    $('wp-progress').textContent = progress;
    show('wp-progress', !!progress);
    $('wp-progress').dataset.phase = i.phase;

    // lands
    const lands = $('wp-lands');
    if (i.phase === 'live') {
      let t = `Lands: ${i.lands.taken} of ${i.lands.max} taken`;
      if (i.full) t += ' · the World is full';
      else if (i.nextLand && i.nextLand.inMs > 0) t += ` · the next new land opens in about ${mins(i.nextLand.inMs)} of the World's time${i.paused ? ' (its clock waits while the World is paused)' : ''}`;
      else t += ' · a new land can be claimed now';
      if (i.land) t += ` · yours: ${i.land.name || 'your land'} (plot ${i.land.plotId + 1})`;
      lands.textContent = t;
      lands.dataset.taken = String(i.lands.taken);
      lands.dataset.max = String(i.lands.max);
    }
    show('wp-lands', i.phase === 'live');

    // why the player watches
    const sp = $('wp-spectator');
    if (i.phase === 'live' && !i.land && i.spectator) {
      sp.dataset.code = i.spectator.code;
      sp.textContent = i.spectator.code === 'full'
        ? 'You watch the World: all its lands are taken. You can claim one as soon as a land is free (a land left for long returns to the draw).'
        : i.spectator.code === 'wait'
          ? `You watch the World until a new land opens: one new land every 10 minutes of the World's time, the next in about ${mins(i.spectator.inMs ?? 0)}. Your tab claims it for you; the plot is drawn by lot.`
          : 'Your request for a land is on its way; the plot is drawn by lot.';
    } else if (i.phase === 'live' && !i.land) {
      sp.dataset.code = 'none';
      sp.textContent = 'You watch the World; your tab claims a land for you as soon as it may.';
    }
    show('wp-spectator', i.phase === 'live' && !i.land);

    // paused: nobody keeps the World (only a tab with a land keeps it); its clock and the next land wait
    const pz = $('wp-paused');
    if (i.paused) {
      pz.dataset.role = i.role;
      const quiet = mins(i.quietMs ?? 0);
      pz.textContent = i.role === 'follower'
        ? `The World is paused: nothing has moved for ${quiet}. If no other tab runs it, yours takes over in a moment.`
        : `The World is paused: no player with a land has it open right now (nothing has moved for ${quiet}). Nothing moves, and the next new land waits, until one of them comes back; then it goes on by itself.`;
    }
    show('wp-paused', !!i.paused);

    // the player's AI: not available before this tab plays a land
    this._renderAi(i);

    // not founded (no pin), founding (a dev or test site only)
    const notFounded = !i.pin;
    $('wp-not-founded').textContent = canFound
      ? 'The World has not been founded on this site yet. This is a development site: a tab may found one.'
      : 'The World has not been founded on this site yet (or everyone who has it is away). This tab joins it as soon as someone who has it is online.';
    show('wp-not-founded', notFounded && i.phase !== 'live');
    show('wp-found', notFounded && canFound && i.phase === 'waiting');

    // relays: the reserve's operators see the address
    const relay = $('wp-relay');
    let rk = null, rt = '';
    if (i.via?.primary === 'reserve') {
      rk = 'reserve';
      rt = 'The game\'s own relay (the server that passes messages between players\' tabs) does not answer, so this tab reaches the World through public reserve relays: their operators see your IP address.';
    } else if (i.via?.reserveLink && i.role === 'keeper') {
      rk = 'bridge';
      rt = 'While your tab runs the World it also passes it on through public reserve relays, for players who reach only those: their operators see your IP address.';
    } else if (i.via?.reserveLink && i.phase === 'waiting') {
      rk = 'waiting';
      rt = 'While it waits, this tab also listens on public reserve relays (a player who has the World may be there): their operators see your IP address.';
    } else if (i.via?.reserveLink) {
      rk = 'probe';
      rt = 'This tab is also listening on public reserve relays: their operators see your IP address.';
    } else if (i.via && !i.via.serving && i.phase !== 'stopped') {
      rk = 'none';
      rt = 'No relay answers right now: this tab waits for one.';
    }
    relay.dataset.kind = rk || '';
    relay.textContent = rt;
    show('wp-relay', !!rk);

    // behind: catching up; orders wait while held
    const b = i.behind;
    const behind = $('wp-behind');
    if (b) {
      behind.dataset.held = String(!!b.held);
      const left = Number.isInteger(b.target) && b.target > (i.height ?? 0) ? b.target - i.height : 0;
      const target = left ? ` (about ${mins(left * 1000)} of play still to replay)` : '';
      behind.textContent = `This tab is catching up with the World${target}: it replays what happened while it was away, asking the players it hears${b.asking ? ` (${b.asking} asked now)` : ''}.${b.held ? ' Orders are not sent while it catches up: give them again afterwards.' : ''}`;
    }
    show('wp-behind', !!b);

    // too far behind: three forms
    const tf = i.tooFarBehind;
    const tooFar = $('wp-too-far');
    let recommend = false;
    if (tf) {
      const form = tf.failed ? 'failed' : tf.startedOver ? 'startedOver' : tf.playerMayStartOver ? 'playerMayStartOver' : tf.recent ? 'recent' : 'reported';
      tooFar.dataset.form = form;
      const heard = (tf.heard || []).map((h) => `<li>${esc(short(h.land))}: ${h.answer === 'notKept' ? 'no longer has what your tab last saw' : esc(h.answer)} · ${h.registered ? 'a land you knew' : 'not a land you knew'}</li>`).join('');
      let head;
      if (form === 'failed') head = `This tab was away too long to catch up with the World, but its old copy could not be put aside, so nothing changed (${esc(tf.failed)}). It tries again in a minute.`;
      else if (form === 'startedOver') head = tf.startedBy === 'player'
        ? 'You started over: this tab joins the World like a new tab. Your land comes back with your key; your old copy of the World is kept in this browser.'
        : 'This tab was away too long to catch up (the players it heard no longer have what it last saw) and started over like a new tab. Your land comes back with your key; your old copy of the World is kept in this browser.';
      else if (form === 'playerMayStartOver') { head = 'Only players your tab did not know (lands that joined after you left, or strangers) say this tab was away too long to catch up. It keeps its copy of the World. If you believe them, you may start over: your land comes back with your key, and your old copy is kept in this browser.'; recommend = true; }
      else if (form === 'recent') head = 'The players this tab heard no longer have what it last saw, but it played a moment ago, so it keeps its copy. It decides again later.';
      else head = 'This tab was away too long to catch up with the World.';
      tooFar.innerHTML = `<div>${head}</div>${heard ? `<div class="muted">Players heard:</div><ul class="wp-heard">${heard}</ul>` : ''}`;
    }
    show('wp-too-far', !!tf);

    // a deep fork: the other chain parts too far back to follow
    const df = i.deepFork;
    const dfe = $('wp-deep-fork');
    if (df) {
      dfe.dataset.peerIsLand = String(!!df.peerIsLand);
      const at = Number.isInteger(df.forkHeight) ? 'went another way a long time ago' : 'has nothing in common with what this tab still keeps';
      dfe.textContent = `Another player (${df.peerIsLand ? 'a land you know' : 'not a land you know'}, ${short(df.peer)}) shows a version of the World that ${at}: too far back for this tab to switch. This tab keeps its own. If you believe the other is the real World, start over.`;
      recommend = true;
    }
    show('wp-deep-fork', !!df);

    // a move to another branch, and what it lost
    const br = i.lastBranch;
    if (br && this._branchKey() !== this.branchSeen) {
      $('wp-branch-text').textContent = branchNotice(br);
      $('wp-branch').dataset.whole = String(!!br.whole);
    }
    show('wp-branch', !!br && this._branchKey() !== this.branchSeen);

    // set aside
    const sa = i.setAside;
    const sae = $('wp-set-aside');
    if (sa) {
      sae.dataset.kind = sa.kind || '';
      sae.dataset.failed = String(!!sa.failed);
      sae.textContent = sa.failed
        ? `An old copy of the World could not be put aside (${sa.failed}): this tab does not save the World in this browser until it is reloaded.`
        : `Kept in this browser: ${KIND_WHAT[sa.kind] || 'an old copy of the World'}.`;
    }
    show('wp-set-aside', !!sa);

    // take my set-aside World back: only while waiting with nobody holding the World, after a start over by hand
    const back = [...asides].reverse().find((x) => x.kind === 'startOver');
    const canTake = i.phase === 'waiting' && !!back;
    if (canTake) $('wp-take-back-text').textContent = 'Nobody who has the World is online. You can take back the copy you had before you started over: this tab then goes on from it.';
    show('wp-take-back-box', canTake);

    // start over: at any time while this tab holds a chain; next to the notices that recommend it
    const so = $('wp-start-over');
    show('wp-start-over', i.phase === 'live');
    so.classList.toggle('btn-accent', recommend);
    $(recommend ? 'wp-acts-main' : 'wp-acts-more').appendChild(so);

    // about the World: block 1, the facts, diagnostics
    $('wp-block1').textContent = i.block1 ? `This World's fingerprint (block 1): ${i.block1}${i.pin ? ' (the site\'s)' : ''}` : (i.pin ? `The site's World (block 1): ${i.pin}` : 'This World\'s fingerprint (block 1): not known yet');
    if ($('wp-details').open) $('wp-diag').textContent = this._diag(i);
  }

  _branchKey() { const br = this.view?.info?.lastBranch; return br ? JSON.stringify(br) : null; }

  _phaseText(i) {
    switch (i.phase) {
      case 'looking': return 'Looking for the World…';
      case 'waiting': return i.pin
        ? 'The World is asleep: no player who has it (a copy of it in their browser, and a land) is online. You can play as soon as one of them opens the game.'
        : 'Nobody has a World here right now: waiting for a player who has one.';
      case 'syncing': return 'Joining the World: downloading it from another player\'s tab…';
      case 'live':
        // catching up: what the tab shows is old, whatever its role says (the stalled keeper's role is stale)
        if (i.behind) return 'In the World · catching up (replaying what this tab missed)';
        if (i.role === 'keeper') return 'In the World · your tab runs it now (tabs with a land take turns, 60 s each)';
        // a tab that has heard no block since it started (a returning tab, alone or not): it does not know
        // yet who runs the World, so it says neither "another tab runs it" nor "nobody does" (live-cleanup)
        if (i.role === 'follower' && i.blockSinceStart === false) return 'In the World · getting back in step with the World…';
        // the tab that ran the World went silent: nobody runs it yet
        if (i.role === 'follower' && (i.quietMs ?? 0) >= RESUMING_MS) return 'In the World · resuming: no tab runs the World right now; yours takes over in a few seconds if nobody else does';
        if (i.role === 'follower') return 'In the World · another player\'s tab runs it now; yours plays along';
        return 'In the World · watching (you have no land yet)';
      default: return 'Not connected to the World.';
    }
  }

  _diag(i) {
    const d = i.diag || {};
    const links = d.links ? Object.fromEntries(Object.entries(d.links).map(([k, l]) => [k, l ? { usingReserve: l.usingReserve, relays: (l.relays || []).map((r) => `${r.role} ${r.state}${r.subscribed ? ' subscribed' : ''} ${r.url}`) } : null])) : null;
    return JSON.stringify({ phase: i.phase, role: i.role, height: i.height, tick: i.tick, keeper: i.keeper, refused: d.refused, counts: d.counts, out: d.out, store: d.store, links, history: i.history, alarms: i.alarms }, null, 1);
  }

  async _choice(btn, resultId, run, confirm) {
    if (this.busy) return;
    if (!(await this.a.confirm(confirm))) return;
    this.busy = true;
    btn.disabled = true;
    // the result of an earlier choice no longer applies
    for (const id of ['wp-start-over-result', 'wp-take-back-result', 'wp-found-result']) if (id !== resultId) show(id, false);
    const out = $(resultId);
    out.textContent = 'Working…';
    out.dataset.ok = '';
    show(resultId, true);
    let r;
    try { r = await run(); } catch (err) { r = { ok: false, why: String(err?.message || err) }; }
    r = r || { ok: false, why: 'No answer from the World in this tab.' };
    out.dataset.ok = String(!!r.ok);
    out.textContent = r.ok ? `Done: ${r.why}.`.replace('..', '.') : `Nothing changed: ${r.why}`;
    btn.disabled = false;
    this.busy = false;
    // founding is news for a moment: its result goes away by itself (it stayed on the keeper's panel for
    // good; live-cleanup). The other results stay: they say what the player's choice changed.
    if (resultId === 'wp-found-result' && r.ok) {
      clearTimeout(this._foundTimer);
      this._foundTimer = setTimeout(() => { if (out.dataset.ok === 'true') show(resultId, false); }, FOUND_NOTICE_MS);
    }
  }

  _startOver() {
    return this._choice($('wp-start-over'), 'wp-start-over-result', () => this.a.startOver(), {
      title: 'Start over in the World?',
      text: 'This tab puts its copy of the World aside (kept in this browser) and joins again like a new tab, from another player\'s copy. Your land comes back with your key, as the other players\' World has it: the orders you gave since this tab was last in step with them are lost. A new tab can be shown a false World by whoever sends it its first copy.',
      ok: 'Start over', danger: true,
    });
  }

  _takeBack() {
    return this._choice($('wp-take-back'), 'wp-take-back-result', () => this.a.takeBack(), {
      title: 'Take your set-aside World back?',
      text: 'Nobody who has the World is online now. This tab takes back the copy it had before you started over and goes on from it: if nobody else has the World, your tab runs it; when players who have it return, the World\'s rules decide which version goes on.',
      ok: 'Take it back',
    });
  }

  _found() {
    return this._choice($('wp-found'), 'wp-found-result', () => this.a.found(), {
      title: 'Found the World here?',
      text: 'This starts a new World in this tab. Only a development site allows it: the published site has its World already. Keep this browser\'s data: until others join, this tab is the only one that has the World.',
      ok: 'Found the World',
    });
  }
}
