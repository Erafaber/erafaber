// Interface em HTML: entrada, HUD, placar, abates, mensagens, chat, minimapa e painel da IA.
import { plotOrigin, blockColor, plotAt } from './scene.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hud {
  constructor() {
    this.config = null;
    this.worldSize = 156;
    this.plotImgs = new Map(); // id -> canvas 24x24 com a cor do bloco mais alto
    this.plots = new Map();
    this.meId = null;
    this.myPlotId = null;
    this.token = null;
    this.chatOpen = false;
    this.deathUntil = 0;
    this.lastScoreKey = '';
    this.minimap = $('minimap');
    this.mctx = this.minimap.getContext('2d');
    this._setupAiPanel();
  }

  // ---------- entrada ----------
  showLogin(defaultName, hasToken, onSubmit) {
    const input = $('name-input');
    input.value = defaultName || '';
    $('login-resume').textContent = hasToken ? 'Você já tem um personagem salvo neste navegador — entre para continuar de onde parou.' : '';
    $('login').classList.remove('hidden');
    setTimeout(() => input.focus(), 50);
    $('login-form').onsubmit = (e) => {
      e.preventDefault();
      const name = input.value.trim().slice(0, 20);
      if (!name) { $('login-error').textContent = 'Digite um nome.'; return; }
      $('login-error').textContent = 'Conectando…';
      if (this.submitted && name === this.submittedName) return; // já tentando conectar
      this.submitted = true;
      this.submittedName = name;
      onSubmit(name);
    };
  }
  loginError(msg) {
    $('login-error').textContent = msg;
    if (msg !== 'Conectando…') this.submitted = false;
  }
  hideLogin() {
    $('login').classList.add('hidden');
    $('login-error').textContent = '';
    $('hud').classList.remove('hidden');
  }
  get loginVisible() { return !$('login').classList.contains('hidden'); }

  setConnected(ok) {
    $('conn').textContent = 'Reconectando…';
    $('conn').classList.toggle('hidden', ok);
  }
  showBanner(text) {
    $('conn').textContent = text;
    $('conn').classList.remove('hidden');
  }

  // ---------- mundo ----------
  setWorld(world, you) {
    this.config = world.config;
    this.worldSize = world.worldSize;
    this.meId = you.id;
    this.myPlotId = you.plotId;
    this.token = you.token;
    this.plots.clear();
    this.plotImgs.clear();
    for (const p of world.plots) this.setPlot(p);
    this._fillAiPanel();
  }

  setPlot(plot) {
    this.plots.set(plot.id, plot);
    const S = this.config.PLOT_SIZE;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = plot.ownerId ? '#6c9f56' : '#87957a';
    g.fillRect(0, 0, S, S);
    const top = new Map();
    for (const [x, y, z, kind] of plot.blocks || []) {
      const k = x + z * S;
      const cur = top.get(k);
      if (!cur || y >= cur[0]) top.set(k, [y, kind]);
    }
    for (const [k, [y, kind]] of top) {
      g.fillStyle = blockColor(this.config, kind);
      g.globalAlpha = 0.75 + Math.min(1, y / 8) * 0.25;
      g.fillRect(k % S, Math.floor(k / S), 1, 1);
    }
    g.globalAlpha = 1;
    this.plotImgs.set(plot.id, c);
  }

  // ---------- status do jogador ----------
  updateMe(me) {
    if (!me) return;
    const max = this.config?.PLAYER?.MAX_HP || 100;
    const hp = Math.max(0, Math.round(me.hp ?? max));
    $('hp-fill').style.width = `${(100 * hp) / max}%`;
    $('hp-fill').classList.toggle('low', hp / max < 0.3);
    $('hp-text').textContent = `${hp} / ${max}`;
    $('st-kills').textContent = me.kills ?? 0;
    $('st-deaths').textContent = me.deaths ?? 0;
    $('st-score').textContent = me.score ?? 0;
    if ($('me-name').textContent !== me.name) $('me-name').textContent = me.name;
    $('me-swatch').style.background = me.appearance?.color || '#888';
    $('me-plot').textContent = `terreno #${(this.myPlotId ?? 0) + 1}`;

    // onde estou
    const pid = plotAt(this.config, me.x, me.z);
    let loc;
    if (pid < 0) loc = 'Rua (área pública)';
    else {
      const p = this.plots.get(pid);
      if (pid === this.myPlotId) loc = `Seu terreno${p?.title ? ' — ' + p.title : ''}`;
      else if (p?.ownerId) loc = `${p.title || 'Terreno'} · de ${p.ownerName || '?'}`;
      else loc = 'Terreno livre';
    }
    if ($('location').textContent !== '📍 ' + loc) $('location').textContent = '📍 ' + loc;

    // tela de morte
    const dead = me.alive === false;
    $('death').classList.toggle('hidden', !dead);
    if (dead) {
      if (!this.deathUntil) this.deathUntil = performance.now() + (this.config?.PLAYER?.RESPAWN_S || 3) * 1000;
      $('death-timer').textContent = Math.max(1, Math.ceil((this.deathUntil - performance.now()) / 1000));
    } else {
      this.deathUntil = 0;
    }
  }

  setKiller(name) { $('death-by').textContent = name ? `por ${name}` : ''; }

  updateScoreboard(players) {
    const list = [...players].sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (a.deaths - b.deaths));
    let rows = list.slice(0, 8);
    const meIdx = list.findIndex((p) => p.id === this.meId);
    if (meIdx >= 8) rows = [...rows.slice(0, 7), list[meIdx]];
    const key = rows.map((p) => `${p.id}:${p.name}:${p.kills}:${p.deaths}:${p.score}:${p.appearance?.color}`).join('|');
    if (key === this.lastScoreKey) return;
    this.lastScoreKey = key;
    $('score-body').innerHTML = rows.map((p) => `<tr class="${p.id === this.meId ? 'me' : ''}">
      <td><span class="dot" style="background:${esc(p.appearance?.color || '#888')}"></span>${esc(p.name)}</td>
      <td>${p.kills ?? 0}</td><td>${p.deaths ?? 0}</td><td>${p.score ?? 0}</td></tr>`).join('');
  }

  // ---------- feed / mensagens ----------
  killFeed(evt) {
    const el = document.createElement('div');
    const mine = evt.killerId === this.meId || evt.victimId === this.meId;
    el.className = 'kill' + (mine ? ' me' : '');
    el.innerHTML = evt.killerName
      ? `<b class="k">${esc(evt.killerName)}</b><span class="ico">⚔</span><b class="v">${esc(evt.victimName)}</b>`
      : `<b class="v">${esc(evt.victimName)}</b><span class="ico">☠</span>`;
    const feed = $('killfeed');
    feed.prepend(el);
    while (feed.children.length > 5) feed.lastChild.remove();
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 600); }, 6000);
  }

  toast(text, kind = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    const box = $('toasts');
    box.append(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, 4200);
  }

  chatLine(name, text, sys = false) {
    const el = document.createElement('div');
    el.className = 'chat-line' + (sys ? ' sys' : '');
    el.innerHTML = sys ? esc(text) : `<b>${esc(name)}:</b> ${esc(text)}`;
    const log = $('chat-log');
    log.append(el);
    while (log.children.length > 40) log.firstChild.remove();
    setTimeout(() => el.classList.add('faded'), 12000);
  }

  setupChat(onSend) {
    const input = $('chat-input');
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const v = input.value.trim();
        if (v) onSend(v);
        input.value = '';
        this.closeChat();
      } else if (e.key === 'Escape') {
        input.value = '';
        this.closeChat();
      }
    });
    input.addEventListener('blur', () => this.closeChat());
  }
  openChat() {
    this.chatOpen = true;
    $('chat').classList.add('open');
    $('chat-input').focus();
  }
  closeChat() {
    this.chatOpen = false;
    $('chat').classList.remove('open');
    $('chat-input').blur();
  }

  hurt() {
    let el = $('hurt');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hurt';
      Object.assign(el.style, { position: 'fixed', inset: '0', pointerEvents: 'none', transition: 'opacity .35s',
        background: 'radial-gradient(ellipse at center, transparent 55%, rgba(255,30,40,.45))', opacity: '0' });
      document.body.appendChild(el);
    }
    el.style.transition = 'none';
    el.style.opacity = '1';
    requestAnimationFrame(() => { el.style.transition = 'opacity .45s'; el.style.opacity = '0'; });
  }

  // ---------- minimapa ----------
  drawMinimap(players, npcs, meId, camTarget, t) {
    const C = this.config;
    if (!C) return;
    const g = this.mctx;
    const W = this.minimap.width;
    const k = W / this.worldSize;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#3c424c';
    g.fillRect(0, 0, W, W);
    for (const [id, img] of this.plotImgs) {
      const o = plotOrigin(C, id);
      g.drawImage(img, o.x * k, o.z * k, C.PLOT_SIZE * k, C.PLOT_SIZE * k);
      if (id === this.myPlotId) {
        g.strokeStyle = '#39f0c8';
        g.lineWidth = 2;
        g.strokeRect(o.x * k - 1, o.z * k - 1, C.PLOT_SIZE * k + 2, C.PLOT_SIZE * k + 2);
      }
    }
    for (const n of npcs) {
      if (n.alive === false) continue;
      g.fillStyle = n.hostile ? '#ff6b6b' : '#ffd36b';
      g.fillRect(n.x * k - 1.5, n.z * k - 1.5, 3, 3);
    }
    let me = null;
    for (const p of players) {
      if (p.id === meId) { me = p; continue; }
      if (p.alive === false) continue;
      g.fillStyle = p.appearance?.color || '#fff';
      g.beginPath(); g.arc(p.x * k, p.z * k, 3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke();
    }
    if (me) {
      const x = me.x * k, z = me.z * k, a = me.angle || 0;
      g.save();
      g.translate(x, z);
      g.rotate(a);
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#0b0f16';
      g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(6, 0); g.lineTo(-4, -4); g.lineTo(-2, 0); g.lineTo(-4, 4); g.closePath();
      g.fill(); g.stroke();
      g.restore();
      g.strokeStyle = `rgba(255,255,255,${0.35 + 0.25 * Math.sin(t * 4)})`;
      g.beginPath(); g.arc(x, z, 7, 0, Math.PI * 2); g.stroke();
    }
  }

  // ---------- painel "Conectar minha IA" ----------
  _setupAiPanel() {
    $('btn-ai').onclick = () => this.toggleAi(true);
    $('ai-close').onclick = () => this.toggleAi(false);
    $('ai-panel').addEventListener('mousedown', (e) => { if (e.target.id === 'ai-panel') this.toggleAi(false); });
    $('token-toggle').onclick = () => {
      this.tokenRevealed = !this.tokenRevealed;
      this._fillAiPanel();
    };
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
        btn.textContent = ok ? 'Copiado!' : 'Falhou';
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = old; btn.classList.remove('copied'); }, 1400);
      };
    }
  }

  _fillAiPanel() {
    const origin = window.location.origin;
    const url = `${origin}/mcp`;
    const real = this.token || '';
    // o token fica oculto em TODOS os blocos até o jogador pedir "Mostrar"; os botões
    // Copiar sempre copiam o valor real.
    const build = (token) => ({
      token,
      claude: `claude mcp add --transport http mundo-ia ${url} --header "Authorization: Bearer ${token}"`,
      codex: `export MUNDO_IA_TOKEN="${token}"\ncodex mcp add mundo-ia --url ${url} --bearer-token-env-var MUNDO_IA_TOKEN`,
      json: JSON.stringify({ mcpServers: { 'mundo-ia': { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
      urlToken: `${url}?token=${token}`,
    });
    this.copyTexts = build(real);
    const shown = this.tokenRevealed || !real ? this.copyTexts : build(`${real.slice(0, 4)}${'•'.repeat(12)}`);
    $('ai-token').textContent = shown.token;
    $('cmd-claude').textContent = shown.claude;
    $('cmd-codex').textContent = shown.codex;
    $('cmd-json').textContent = shown.json;
    $('url-token').textContent = shown.urlToken;
    $('token-toggle').textContent = this.tokenRevealed ? 'Ocultar' : 'Mostrar';
  }

  toggleAi(show) { $('ai-panel').classList.toggle('hidden', !show); }
  get aiOpen() { return !$('ai-panel').classList.contains('hidden'); }
}
