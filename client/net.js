// Conexão WebSocket com reconexão automática.
// Protocolo: ver SPEC.md, seção "Protocolo WebSocket".

const TOKEN_KEY = 'mundo-ia.token';
const NAME_KEY = 'mundo-ia.name';

export const storage = {
  get token() { try { return localStorage.getItem(TOKEN_KEY) || null; } catch { return null; } },
  set token(v) { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch {} },
  get name() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } },
  set name(v) { try { localStorage.setItem(NAME_KEY, v); } catch {} },
};

export class Net {
  constructor(handlers) {
    this.h = handlers; // { welcome, state, plot, event, error, status(connected:boolean), closed(code, wasJoined) }
    this.ws = null;
    this.name = '';
    this.wanted = false;
    this.retry = 0;
    this.joined = false;
    this.lastInput = null;
    this.lastInputAt = 0;
    this.pendingInput = null;
    this.inputTimer = null;
  }

  connect(name) {
    this.name = name;
    this.wanted = true;
    if (this.ws) { const old = this.ws; this.ws = null; try { old.close(); } catch {} }
    this._open();
  }

  _open() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      const msg = { t: 'join', name: this.name };
      const token = storage.token;
      if (token) msg.token = token;
      ws.send(JSON.stringify(msg));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      switch (msg.t) {
        case 'welcome':
          this.joined = true;
          if (msg.you?.token) storage.token = msg.you.token;
          this.lastInput = null;
          this.h.status?.(true);
          this.h.welcome?.(msg);
          break;
        case 'state': this.h.state?.(msg); break;
        case 'plot': this.h.plot?.(msg.plot); break;
        case 'event': this.h.event?.(msg); break;
        case 'error': this.h.error?.(msg.message || 'Erro desconhecido'); break;
      }
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      const wasJoined = this.joined;
      this.joined = false;
      // 4000: sessão aberta em outra aba; 1008: entrada recusada (ex.: mundo cheio). Não reconectar.
      if (ev.code === 4000 || ev.code === 1008) {
        this.wanted = false;
        this.h.closed?.(ev.code, wasJoined);
        return;
      }
      if (wasJoined) this.h.status?.(false);
      if (!this.wanted) return;
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => { if (this.wanted && this.ws === ws) this._open(); }, delay);
    };
    ws.onerror = () => { /* onclose cuida da reconexão */ };
  }

  _send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.joined) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  // Envia a intenção só quando muda, no máximo 30 vezes por segundo.
  sendInput(input) {
    const key = `${input.mx.toFixed(3)},${input.mz.toFixed(3)},${input.angle.toFixed(2)},${input.fire ? 1 : 0}`;
    if (key === this.lastInput) { this.pendingInput = null; return; }
    const now = performance.now();
    const wait = 1000 / 30 - (now - this.lastInputAt);
    if (wait > 0) {
      this.pendingInput = input;
      if (!this.inputTimer) {
        this.inputTimer = setTimeout(() => {
          this.inputTimer = null;
          if (this.pendingInput) { const p = this.pendingInput; this.pendingInput = null; this.sendInput(p); }
        }, wait);
      }
      return;
    }
    if (this._send({ t: 'input', mx: input.mx, mz: input.mz, angle: input.angle, fire: !!input.fire })) {
      this.lastInput = key;
      this.lastInputAt = now;
    }
  }

  sendChat(text) {
    text = String(text).trim().slice(0, 200);
    if (text) this._send({ t: 'chat', text });
  }
}
