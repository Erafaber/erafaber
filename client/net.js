// WebSocket connection with automatic reconnection. Protocol: SPEC.md "WebSocket protocol".

const TOKEN_KEY = 'mundo-ia.token';
const NAME_KEY = 'mundo-ia.name';

export const storage = {
  get token() { try { return localStorage.getItem(TOKEN_KEY) || null; } catch { return null; } },
  set token(v) { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch {} },
  get name() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } },
  set name(v) { try { localStorage.setItem(NAME_KEY, v); } catch {} },
  flag(key, v) {
    try {
      if (v === undefined) return localStorage.getItem('mundo-ia.' + key) === '1';
      localStorage.setItem('mundo-ia.' + key, v ? '1' : '0');
    } catch {}
    return false;
  },
};

export class Net {
  constructor(handlers) {
    // handlers: { welcome, state, plot, hp, nodes, land, market, event, error(message), status(connected), closed(code) }
    this.h = handlers;
    this.ws = null;
    this.name = '';
    this.wanted = false;
    this.retry = 0;
    this.joined = false;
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
      // retry is reset only by a welcome: a join refused for rate (close 1013) keeps backing off
      const msg = { t: 'join', name: this.name };
      const token = storage.token;
      if (token) msg.token = token;
      ws.send(JSON.stringify(msg));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      try {
        switch (msg.t) {
          case 'welcome':
            this.joined = true;
            this.retry = 0;
            if (msg.you?.token) storage.token = msg.you.token;
            this.h.status?.(true);
            this.h.welcome?.(msg);
            break;
          case 'state': this.h.state?.(msg); break;
          case 'plot': this.h.plot?.(msg.plot); break;
          case 'hp': this.h.hp?.(msg.hp); break;
          case 'nodes': this.h.nodes?.(msg.nodes); break;
          case 'land': this.h.land?.(msg.land); break;
          case 'market': this.h.market?.(msg.offers); break;
          case 'event': this.h.event?.(msg); break;
          case 'error': this.h.error?.(msg.message || 'Erro desconhecido'); break;
        }
      } catch (err) {
        console.error('handler failed for', msg.t, err);
      }
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      const wasJoined = this.joined;
      this.joined = false;
      // 4000: session opened in another tab; 1008: join refused (e.g. world full). Do not retry.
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
    ws.onerror = () => { /* onclose handles reconnection */ };
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.joined) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  sendChat(text) {
    text = String(text).trim().slice(0, 200);
    if (text) this.send({ t: 'chat', text });
  }
}
