// The player's key in the interface: the warning that insists on an export once a land is
// claimed, the account panel (export, import, forget), the import button of the join screen,
// and a small confirmation dialog. The key itself lives in client/identity.js.
import * as identity from './identity.js';
import { $, esc } from './util.js';

const SNOOZE_MS = 10 * 60 * 1000;   // "Remind me later" hides the warning this long

// 64 hex characters as two lines of four groups
const groups = (hex) => (hex || '').match(/.{1,8}/g)?.map((g, i) => (i === 4 ? '\n' : i ? ' ' : '') + g).join('') || '';

export class Account {
  /**
   * hud: for toasts. onImported(pub, {inGame}) after a key was imported; onForgotten() after the
   * key was removed (the caller saves and reloads). joinMessage(text, kind) writes on the join screen.
   */
  constructor({ hud, onImported, onForgotten, joinMessage }) {
    this.hud = hud;
    hud.onHelpChange = () => this._updateWarning();
    this.onImported = onImported;
    this.onForgotten = onForgotten;
    this.joinMessage = joinMessage;
    this.inGame = false;
    this.exported = null;   // null = unknown
    this.pub = null;
    this.snoozedUntil = 0;
    this._confirm = null;
    this._setup();
    setInterval(() => this._updateWarning(), 30000);
  }

  _setup() {
    const file = $('key-file');
    file.onchange = () => {
      const f = file.files?.[0];
      file.value = '';
      if (f) this._import(f);
    };
    for (const b of document.querySelectorAll('[data-key-action]')) {
      b.onclick = () => {
        const a = b.dataset.keyAction;
        if (a === 'export') this.exportKey();
        else if (a === 'import') $('key-file').click();
        else if (a === 'forget') this.forgetKey();
        else if (a === 'later') { this.snoozedUntil = Date.now() + SNOOZE_MS; this._updateWarning(); }
        else if (a === 'open') this.toggle(true);
      };
    }
    $('btn-account').onclick = () => this.toggle(!this.open);
    $('account-close').onclick = () => this.toggle(false);
    $('account-panel').addEventListener('mousedown', (e) => { if (e.target.id === 'account-panel') this.toggle(false); });
    $('confirm-ok').onclick = () => this._answer(true);
    $('confirm-cancel').onclick = () => this._answer(false);
    $('confirm').addEventListener('mousedown', (e) => { if (e.target.id === 'confirm') this._answer(false); });
    // the dialog takes Escape and Enter before the game does
    window.addEventListener('keydown', (e) => {
      if (!this._confirm) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this._answer(false); }
    }, true);
  }

  // ---------- state ----------

  /** Reads the key's state from identity.js and redraws. */
  async refresh() {
    try {
      this.pub = await identity.storedPublicKey();
      this.exported = this.pub ? await identity.hasExported() : false;
    } catch {
      this.pub = null; this.exported = null;
    }
    this._render();
  }

  /** A land is ours in this world (welcome received): from now on the key must be saved. */
  async landClaimed() {
    this.inGame = true;
    await this.refresh();
  }

  get open() { return !$('account-panel').classList.contains('hidden'); }

  toggle(show) {
    $('account-panel').classList.toggle('hidden', !show);
    const card = document.querySelector('#account-panel .ai-card');
    if (show) card.setAttribute('data-testid', 'panel'); else card.removeAttribute('data-testid');
    $('acct-msg').textContent = '';
    this._updateWarning();
    if (show) this.refresh();
  }

  _render() {
    const saved = this.exported === true;
    $('acct-pub').textContent = this.pub ? groups(this.pub) : 'No key in this browser yet: one is made when you first enter a world.';
    const st = $('acct-status');
    st.textContent = !this.pub ? 'No key' : saved ? 'Saved to a file' : 'Not saved yet';
    st.className = `badge ${saved ? 'yes' : 'no'}`;
    $('acct-export').disabled = !this.pub;
    $('acct-forget').disabled = !this.pub;
    $('btn-account').classList.toggle('alert', this.inGame && this.exported === false);
    this._updateWarning();
  }

  _updateWarning() {
    const need = this.inGame && this.exported === false;
    $('key-badge').classList.toggle('hidden', !need);
    // never while the account panel is open (it says the same, with the same buttons), nor
    // on top of the first-visit help card: one thing at a time
    const show = need && !this.open && !this.hud.helpOpen && Date.now() >= this.snoozedUntil;
    $('key-warning').classList.toggle('hidden', !show);
    $('hud').classList.toggle('kw-on', show);
  }

  // ---------- actions ----------

  async exportKey() {
    try {
      await identity.exportToFile();
      this.hud.toast('Key file saved (erafaber-identity.json). Keep it private and somewhere safe: it is your land.');
    } catch (err) {
      console.error('export failed', err);
      this.hud.toast('Could not save the key file.', 'err');
    }
    await this.refresh();
  }

  async _import(file) {
    const say = (text, kind = '') => {
      if (this.inGame) { if (this.open) $('acct-msg').textContent = text; this.hud.toast(text, kind); }
      else this.joinMessage?.(text, kind);
    };
    let pub;
    try { pub = await identity.previewImport(file); } catch (err) { say(err.message, 'err'); return; }
    const current = await identity.storedPublicKey().catch(() => null);
    if (current === pub) {
      await identity.markExported();
      await this.refresh();
      say('That key is already the one in this browser.');
      return;
    }
    if (current && !(await identity.hasExported().catch(() => false))) {
      const ok = await this.confirm({
        title: 'Replace the key in this browser?',
        text: 'This browser holds a different key that was never saved to a file. Importing replaces it, and the land of that key will be lost for good.',
        ok: 'Replace it', danger: true,
      });
      if (!ok) return;
    } else if (current && this.inGame) {
      const ok = await this.confirm({
        title: 'Play with the imported key?',
        text: 'The page reloads and you play the land of the imported key. The current key stays in the file you saved.',
        ok: 'Switch keys',
      });
      if (!ok) return;
    }
    try { await identity.importFromFile(file); } catch (err) { say(err.message, 'err'); return; }
    await this.refresh();
    this.onImported?.(pub, { inGame: this.inGame });
  }

  async forgetKey() {
    await this.refresh();
    if (!this.pub) return;
    const ok = await this.confirm(this.exported ? {
      title: 'Forget the key in this browser?',
      text: 'Your land stays in the world. To play it again, here or on another device, import the key file you saved.',
      ok: 'Forget the key', danger: true,
    } : {
      title: 'Forget a key that was never saved?',
      text: 'You have not saved this key to a file. Without it nobody can ever play this land again. Save the key file first, unless you mean to give the land up.',
      ok: 'Forget it anyway', danger: true,
    });
    if (!ok) return;
    try { await identity.forget(); } catch (err) {
      console.error('forget failed', err);
      this.hud.toast('Could not remove the key.', 'err');
      return;
    }
    this.onForgotten?.();
  }

  // ---------- confirmation dialog ----------

  /** → Promise<boolean>. */
  confirm({ title, text, ok = 'OK', cancel = 'Cancel', danger = false }) {
    if (this._confirm) this._answer(false);
    $('confirm-title').textContent = title;
    $('confirm-text').innerHTML = esc(text);
    $('confirm-ok').textContent = ok;
    $('confirm-ok').className = `btn ${danger ? 'btn-danger-solid' : 'btn-accent'}`;
    $('confirm-cancel').textContent = cancel;
    $('confirm').classList.remove('hidden');
    setTimeout(() => $('confirm-cancel').focus(), 30);
    return new Promise((resolve) => { this._confirm = resolve; });
  }

  _answer(v) {
    const r = this._confirm;
    this._confirm = null;
    $('confirm').classList.add('hidden');
    r?.(v);
  }
}
