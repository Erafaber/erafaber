// The World panel (delivery one-world; what the page must show: docs/plan/stage2.md "The World's node",
// "For the page (info())" and "Returning to the World" item 8; decisions: NOTES.md "One World on the
// site"). It renders what this tab's node says (client/world-host.js: WorldNode.info() and the chains
// kept aside) in plain words, and offers the player's choices, each after an explicit confirmation:
// "start over", "take my set-aside World back" (only while the tab waits with nobody holding the World,
// after a start over by hand), and "found the World" (only with no pin, on a site whose configuration
// allows it: a dev or test site). Refused counters and other diagnostics are only in the details.
// Every element the verification suite reads has a data-testid (scripts/verify/README.md).
import { $, esc } from './util.js';

const short = (h) => (typeof h === 'string' ? `${h.slice(0, 8)}…` : '?');
const mins = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min` : `${Math.round(m / 6) / 10} h`;
};
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const KIND_WHAT = {
  otherBlock1: 'a chain of another World than the one this site pins',
  tooFarBehind: 'your chain of the World, too far behind it',
  startOver: 'your chain of the World, set aside when you started over',
  replaced: 'a young World founded apart, which this tab left for an older one',
  unreadable: 'your saved chain of the World, which could not be loaded',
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
      const now = i.phase === 'live' ? 'this tab only watches the World until it has a land'
        : i.phase === 'waiting' ? 'the World is asleep, waiting for a player who holds it'
          : i.phase === 'syncing' ? 'this tab is still downloading the World'
            : 'this tab is not in the World yet';
      text = this.aiLinked
        ? `Your AI stays linked: ${now}, so its calls are refused for now with the reason, and work again once you have a land.`
        : `Connect my AI: your AI can run your land once this tab is in the World with a land of its own (now: ${now}).`;
    } else if (held && this.aiLinked) {
      state = 'linked-held';
      text = 'Your AI stays linked: while this tab catches up its calls are refused with the reason, and work again in a moment.';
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
        ? `${i.sync.asking ? 'Downloading the World from' : 'Asking'} one of ${i.sync.lands} player${i.sync.lands === 1 ? '' : 's'} who answered (${i.sync.tried} tried so far)${i.sync.buffered ? `, ${i.sync.buffered} new block${i.sync.buffered === 1 ? '' : 's'} heard meanwhile` : ''}.`
        : 'Waiting for the players who hold the World to answer.';
    } else if (i.phase === 'looking') {
      progress = i.via?.serving ? 'Asking the relays whether anyone holds the World…' : 'Connecting to a relay…';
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
          : 'Your claim for a land is on its way to the keeper; the plot is drawn by lot.';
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
        ? `The World is paused: no new block for ${quiet}. If nobody else keeps it, your tab takes it over in a moment.`
        : `The World is paused: no player with a land has it open right now (no new block for ${quiet}). Nothing moves, and the next new land waits, until one of them comes back; then it goes on by itself.`;
    }
    show('wp-paused', !!i.paused);

    // the player's AI: not available before this tab plays a land
    this._renderAi(i);

    // not founded (no pin), founding (a dev or test site only)
    const notFounded = !i.pin;
    $('wp-not-founded').textContent = canFound
      ? 'This site has not pinned the World\'s block 1: the World has not been founded yet. This is a development site: a tab may found one (below).'
      : 'This site has not pinned the World\'s block 1: the World has not been founded yet. This tab joins it as soon as someone who holds it is online.';
    show('wp-not-founded', notFounded && i.phase !== 'live');
    show('wp-found', notFounded && canFound && i.phase === 'waiting');

    // relays: the reserve's operators see the address
    const relay = $('wp-relay');
    let rk = null, rt = '';
    if (i.via?.primary === 'reserve') {
      rk = 'reserve';
      rt = 'The game\'s own relay does not answer, so this tab reaches the World through public reserve relays: their operators see your IP address.';
    } else if (i.via?.reserveLink && i.role === 'keeper') {
      rk = 'bridge';
      rt = 'While your tab keeps the World it also relays it through public reserve relays, for players who reach only those: their operators see your IP address.';
    } else if (i.via?.reserveLink && i.phase === 'waiting') {
      rk = 'waiting';
      rt = 'While it waits, this tab also listens on public reserve relays (a player who holds the World may be there): their operators see your IP address.';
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
      const target = Number.isInteger(b.target) && b.target > (i.height ?? 0) ? ` (block ${i.height} of about ${b.target})` : '';
      behind.textContent = `This tab is catching up with the World${target}: it re-runs the blocks it missed, asking the players it hears${b.asking ? ` (${b.asking} asked now)` : ''}.${b.held ? ' Your orders wait: they can be sent again once it has caught up.' : ''}`;
    }
    show('wp-behind', !!b);

    // too far behind: three forms
    const tf = i.tooFarBehind;
    const tooFar = $('wp-too-far');
    let recommend = false;
    if (tf) {
      const form = tf.failed ? 'failed' : tf.startedOver ? 'startedOver' : tf.playerMayStartOver ? 'playerMayStartOver' : tf.recent ? 'recent' : 'reported';
      tooFar.dataset.form = form;
      const heard = (tf.heard || []).map((h) => `<li>${esc(short(h.land))}: ${h.answer === 'notKept' ? 'keeps none of your blocks' : esc(h.answer)} · ${h.registered ? 'a land of your chain' : 'not a land of your chain'}</li>`).join('');
      let head;
      if (form === 'failed') head = `This tab is too far behind the World, but its chain could not be kept aside, so nothing changed (${esc(tf.failed)}). It tries again in a minute.`;
      else if (form === 'startedOver') head = tf.startedBy === 'player'
        ? 'You started over: this tab joins the World like a new tab. Your land comes back with your key; your old chain is kept aside in this browser.'
        : 'This tab was too far behind the World (the players it heard keep none of its blocks) and started over like a new tab. Your land comes back with your key; your old chain is kept aside in this browser.';
      else if (form === 'playerMayStartOver') { head = 'Only keys your chain does not know (lands that joined after you left, or strangers) say this tab is too far behind the World. It keeps its chain. If you believe them, you may start over: your land comes back with your key, and your chain is kept aside.'; recommend = true; }
      else if (form === 'recent') head = 'The players this tab heard keep none of its blocks, but it ran the World a moment ago, so it kept its chain. It decides again later.';
      else head = 'This tab was found too far behind the World.';
      tooFar.innerHTML = `<div>${head}</div>${heard ? `<div class="muted">Players heard:</div><ul class="wp-heard">${heard}</ul>` : ''}`;
    }
    show('wp-too-far', !!tf);

    // a deep fork: the other chain parts too far back to follow
    const df = i.deepFork;
    const dfe = $('wp-deep-fork');
    if (df) {
      dfe.dataset.peerIsLand = String(!!df.peerIsLand);
      const at = Number.isInteger(df.forkHeight) ? `parts from it at block ${df.forkHeight}` : 'shares none of the blocks this tab and that player both still keep';
      dfe.textContent = `Another chain of the World, shown by ${df.peerIsLand ? 'a land of your chain' : 'a key your chain does not know'} (${short(df.peer)}), ${at}: too far back to follow. This tab keeps its own chain. If you believe the other is the real World, start over.`;
      recommend = true;
    }
    show('wp-deep-fork', !!df);

    // a move to another branch, and what it lost
    const br = i.lastBranch;
    if (br && this._branchKey() !== this.branchSeen) {
      $('wp-branch-text').textContent = br.whole
        ? 'This tab moved to an older World founded apart: everything since its block 1 was lost.'
        : `The World moved to another branch: this tab lost its last ${Math.round(br.lostSeconds ?? 0)} s (${br.lostBlocks} block${br.lostBlocks === 1 ? '' : 's'}${br.lostOwnCommands ? `, ${br.lostOwnCommands} of your orders` : ''}).${br.resentOwnCommands ? ` ${br.resentOwnCommands === 1 ? 'One order was' : `${br.resentOwnCommands} orders were`} sent again.` : ''}`;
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
        ? `A saved chain could not be kept aside (${sa.failed}): this tab does not write the World in this browser until it is reloaded.`
        : `Kept aside in this browser: ${KIND_WHAT[sa.kind] || 'a chain'}${Number.isInteger(sa.height) ? ` (block ${sa.height})` : ''}${sa.kind === 'startOver' ? '' : ` (${sa.why})`}.`;
    }
    show('wp-set-aside', !!sa);

    // take my set-aside World back: only while waiting with nobody holding the World, after a start over by hand
    const back = [...asides].reverse().find((x) => x.kind === 'startOver');
    const canTake = i.phase === 'waiting' && !!back;
    if (canTake) $('wp-take-back-text').textContent = `Nobody holding the World is online. You can take back the World you set aside when you started over (block ${back.height ?? '?'}): this tab then continues it as a returning tab.`;
    show('wp-take-back-box', canTake);

    // start over: at any time while this tab holds a chain; next to the notices that recommend it
    const so = $('wp-start-over');
    show('wp-start-over', i.phase === 'live');
    so.classList.toggle('btn-accent', recommend);
    $(recommend ? 'wp-acts-main' : 'wp-acts-more').appendChild(so);

    // about the World: block 1, the facts, diagnostics
    $('wp-block1').textContent = i.block1 ? `Block 1 of this World: ${i.block1}${i.pin ? ' (pinned by the site)' : ''}` : (i.pin ? `Block 1 pinned by the site: ${i.pin}` : 'Block 1: not known yet');
    if ($('wp-details').open) $('wp-diag').textContent = this._diag(i);
  }

  _branchKey() { const br = this.view?.info?.lastBranch; return br ? JSON.stringify(br) : null; }

  _phaseText(i) {
    switch (i.phase) {
      case 'looking': return 'Looking for the World…';
      case 'waiting': return i.pin
        ? 'The World is asleep: waiting for a player who holds it. You can play as soon as one opens the game.'
        : 'Nobody holds a World here right now: waiting for a player who holds it.';
      case 'syncing': return 'Joining the World: downloading it from a player\'s tab…';
      case 'live':
        if (i.role === 'keeper') return 'In the World · your tab keeps it now (it orders the blocks, 60 s at a time)';
        if (i.role === 'follower') return 'In the World · your tab follows the keeper';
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
  }

  _startOver() {
    return this._choice($('wp-start-over'), 'wp-start-over-result', () => this.a.startOver(), {
      title: 'Start over in the World?',
      text: 'This tab sets its chain of the World aside (kept in this browser) and joins the World again like a new tab, from another player\'s copy. Your land comes back with your key. Whatever this tab ran that the World does not have is lost. A new tab can be shown a false World by whoever sends it its first copy.',
      ok: 'Start over', danger: true,
    });
  }

  _takeBack() {
    return this._choice($('wp-take-back'), 'wp-take-back-result', () => this.a.takeBack(), {
      title: 'Take your set-aside World back?',
      text: 'Nobody who holds the World is online now. This tab takes back the chain it set aside when you started over and continues it as a returning tab: if nobody else holds the World it keeps it; when players who hold it return, the World\'s rules decide which chain goes on.',
      ok: 'Take it back',
    });
  }

  _found() {
    return this._choice($('wp-found'), 'wp-found-result', () => this.a.found(), {
      title: 'Found the World here?',
      text: 'This writes block 1 of a new World in this tab. Only a development site allows it: the published site pins its block 1. Keep this browser\'s data: until others join, this tab is the only one that holds the World.',
      ok: 'Found the World',
    });
  }
}
