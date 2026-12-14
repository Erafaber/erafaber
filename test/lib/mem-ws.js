// WebSockets in memory on virtual time (test/lib/sim-clock.js), for the page's side of the AI link
// (client/ai-link.js AiLink, which takes makeSocket): loopback ports where a test listens, and the
// page's sockets to them, without TCP.
//
//   const ports = new MemPorts(clock, { latencyMs: 1 })
//   const srv = ports.listen(47800, (ws) => { ws.on('message', (text) => ...); ws.send(text); })
//   new AiLink({ makeSocket: (url) => ports.socket(url), ... })
//   srv.close()                                   // closes its sockets (1006) and stops listening
//
// The page's socket is a browser WebSocket as AiLink uses it: readyState (0 connecting, 1 open,
// 2 closing, 3 closed), onopen, onmessage({data}), onerror, onclose({code, reason}), send(text),
// close(code, reason). The listening side is a `ws` server socket as the tests use it: on('message',
// fn(text)), on('close', fn(code, reason)), send(text), close(code, reason), terminate(), readyState.
// Frames take latencyMs one way, in order; what one side writes before the other side reads arrives
// together, handled one frame after the other in one go (as a burst over loopback comes in one read:
// a socket's handler sees frame 2 before the asynchronous work frame 1 started has finished). A port
// nobody listens on fails as a refused connection does (onerror, then onclose 1006). A close by either side reaches both with its code (no code:
// 1005); terminate() ends both with 1006. Not modelled: frame size limits, back-pressure, the HTTP
// upgrade (Origin and Host checks), which are the real helper's (test/real/helper.test.js).
export class MemPorts {
  constructor(clock, { latencyMs = 1 } = {}) {
    this.clock = clock;
    this.latencyMs = latencyMs;
    this.servers = new Map();
  }

  later(fn) { this.clock.timers.setTimeout(fn, this.latencyMs); }

  /** A one-way pipe: frames written before the reader's next read are delivered together, in order. */
  pipe(deliver) {
    const queue = [];
    let scheduled = false;
    return (text) => {
      queue.push(text);
      if (scheduled) return;
      scheduled = true;
      this.later(() => { scheduled = false; for (const t of queue.splice(0)) deliver(t); });
    };
  }

  /** A listener on `port`: onConnection(ws) for each socket the page opens to it. → {port, sockets, close()} */
  listen(port, onConnection) {
    if (this.servers.has(port)) throw new Error(`port ${port} is taken`);
    const srv = { port, sockets: new Set(), onConnection, close: () => { for (const s of [...srv.sockets]) s.terminate(); this.servers.delete(port); } };
    this.servers.set(port, srv);
    return srv;
  }

  /** The page's socket to ws://127.0.0.1:<port>. */
  socket(url) {
    const port = Number(new URL(url).port);
    const net = this;
    const page = {
      url, readyState: 0, onopen: null, onmessage: null, onerror: null, onclose: null, peer: null, up: null,
      send(text) {
        if (page.readyState !== 1) throw new Error('WebSocket is not open');
        page.up(String(text));
      },
      close(code = 1005, reason = '') {
        if (page.readyState >= 2) return;
        if (page.readyState === 0) { page.readyState = 3; net.later(() => page.onclose?.({ code: 1006, reason: '' })); return; }
        page.readyState = 2;
        const peer = page.peer;
        net.later(() => { peer._ended(code, reason); page._ended(code, reason); });
      },
      _ended(code, reason) {
        if (page.readyState === 3) return;
        page.readyState = 3;
        page.onclose?.({ code, reason });
      },
    };
    this.later(() => {
      const srv = this.servers.get(port);
      if (!srv || page.readyState !== 0) {
        if (page.readyState === 0) { page.readyState = 3; page.onerror?.({}); page.onclose?.({ code: 1006, reason: '' }); }
        return;
      }
      const ws = serverSocket(this, srv, page);
      page.peer = ws;
      page.up = this.pipe((t) => { if (ws.readyState === 1) ws._emit('message', t); });
      srv.sockets.add(ws);
      page.readyState = 1;
      page.onopen?.({});
      srv.onConnection(ws);
    });
    return page;
  }
}

function serverSocket(net, srv, page) {
  const handlers = { message: [], close: [] };
  const down = net.pipe((t) => { if (page.readyState === 1) page.onmessage?.({ data: t }); });
  const ws = {
    readyState: 1,
    on(name, fn) { (handlers[name] ||= []).push(fn); return ws; },
    once(name, fn) { const f = (...a) => { handlers[name] = handlers[name].filter((x) => x !== f); fn(...a); }; return ws.on(name, f); },
    _emit(name, ...args) { for (const fn of [...(handlers[name] || [])]) fn(...args); },
    send(text) {
      if (ws.readyState !== 1) return;
      down(String(text));
    },
    close(code = 1005, reason = '') {
      if (ws.readyState !== 1) return;
      ws.readyState = 2;
      net.later(() => { page._ended(code, reason); ws._ended(code, reason); });
    },
    terminate() {
      if (ws.readyState === 3) return;
      ws.readyState = 2;
      net.later(() => { page._ended(1006, ''); ws._ended(1006, ''); });
    },
    _ended(code, reason) {
      if (ws.readyState === 3) return;
      ws.readyState = 3;
      srv.sockets.delete(ws);
      ws._emit('close', code, reason);
    },
  };
  return ws;
}
